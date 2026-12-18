import AuthenticationServices
import CryptoKit
import LocalAuthentication
import SwiftUI
import Security

struct Login:Codable {
    var id:String
    var email:String
    var refresh:String
    var remember:Bool
    var biometric=false
}

private enum Keyring {
    static var query:[String:Any] { [kSecClass as String:kSecClassGenericPassword,
        kSecAttrService as String:"local.dayline.personalhub.accounts",kSecAttrAccount as String:"login"] }
    static func save(_ login:Login) throws {
        if !login.remember { forget();return }
        let attrs:[String:Any]=[kSecValueData as String:try JSONEncoder().encode(login),
                              kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status=SecItemUpdate(query as CFDictionary,attrs as CFDictionary)
        if status==errSecItemNotFound { status=SecItemAdd(query.merging(attrs){$1} as CFDictionary,nil) }
        guard status==errSecSuccess else { throw SyncFailure.unavailable }
    }
    static func read() -> Login? {
        var q=query
        q[kSecReturnData as String]=true
        var result:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess,let data=result as? Data else { return nil }
        return try? JSONDecoder().decode(Login.self,from:data)
    }
    static func forget(){ SecItemDelete(query as CFDictionary) }
}

private func url64(_ data:Data)->String {
    data.base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
}
private func randomString()->String { url64(SymmetricKey(size:.bits256).withUnsafeBytes { Data($0) }) }

@MainActor final class Account:NSObject,ASWebAuthenticationPresentationContextProviding {
    unowned let store:Store
    private var browser:ASWebAuthenticationSession?
    private var access=""
    private var expiry=Date.distantPast
    private let root="https://"+Backend.domain
    private let callback="daylinehub://auth/callback"
    init(store:Store){ self.store=store }
    func presentationAnchor(for session:ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
    }
    func restore(){
        guard let login=Keyring.read() else { return }
        store.checking=true
        Task {
            defer { store.checking=false }
            do {
                let value=try await refreshAccess(login)
                let profile=try await api("GetUser",using:value)
                let attrs=profile["UserAttributes"] as? [[String:String]] ?? []
                guard attrs.contains(where:{$0["Name"]=="sub" && $0["Value"]==login.id}) else { return }
                store.locked=login.biometric
                store.switchTo(login)
            } catch { access=""; expiry = .distantPast }
        }
    }
    private func oauth(_ fields:[String:String],revoke:Bool=false) async throws -> [String:Any] {
        var req=URLRequest(url:URL(string:root+(revoke ? "/oauth2/revoke":"/oauth2/token"))!)
        req.httpMethod="POST"
        req.setValue("application/x-www-form-urlencoded",forHTTPHeaderField:"Content-Type")
        let safe=CharacterSet.alphanumerics.union(CharacterSet(charactersIn:"-._~"))
        let form=fields.merging(["client_id":Backend.client]){$1}.map { k,v in k+"="+v.addingPercentEncoding(withAllowedCharacters:safe)! }.joined(separator:"&")
        req.httpBody=Data(form.utf8)
        let (data,response)=try await URLSession.shared.data(for:req)
        if (response as? HTTPURLResponse)?.statusCode==400,
           let refresh=fields["refresh_token"],
           let error=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
           error["error"] as? String=="invalid_grant" {
            if store.login?.refresh==refresh { signOut() }
            else if Keyring.read()?.refresh==refresh { Keyring.forget() }
        }
        guard (response as? HTTPURLResponse)?.statusCode==200 else { throw SyncFailure.rejected }
        if revoke { return [:] }
        guard let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any] else { throw SyncFailure.invalid }
        return obj
    }
    func token() async throws -> String {
        guard let login=store.login,!store.locked else { throw SyncFailure.rejected }
        if expiry > Date.now.addingTimeInterval(100) { return access }
        return try await refreshAccess(login)
    }
    private func refreshAccess(_ login:Login) async throws -> String {
        let result=try await oauth(["grant_type":"refresh_token","refresh_token":login.refresh])
        guard let value=result["access_token"] as? String,store.login?.refresh==login.refresh || store.checking else { throw SyncFailure.rejected }
        access=value
        expiry=Date.now.addingTimeInterval(TimeInterval(result["expires_in"] as? Int ?? 900))
        return value
    }
    func api(_ action:String,_ fields:[String:Any]=[:],using value:String?=nil) async throws -> [String:Any] {
        var req=URLRequest(url:URL(string:"https://cognito-idp.us-east-1.amazonaws.com/")!)
        req.httpMethod="POST"
        req.setValue("application/x-amz-json-1.1",forHTTPHeaderField:"Content-Type")
        req.setValue("AWSCognitoIdentityProviderService."+action,forHTTPHeaderField:"X-Amz-Target")
        var input=fields
        if let value { input["AccessToken"]=value } else { input["AccessToken"]=try await token() }
        req.httpBody=try JSONSerialization.data(withJSONObject:input)
        let (data,response)=try await URLSession.shared.data(for:req)
        guard (response as? HTTPURLResponse)?.statusCode==200 else { throw SyncFailure.rejected }
        return try JSONSerialization.jsonObject(with:data) as? [String:Any] ?? [:]
    }
    func signIn(_ action:String,remember:Bool) async throws {
        let verifier=randomString(), state=randomString()
        let challenge=url64(Data(SHA256.hash(data:Data(verifier.utf8))))
        var params=["response_type":"code","redirect_uri":callback,"client_id":Backend.client,"state":state,
            "scope":"openid email aws.cognito.signin.user.admin","code_challenge":challenge,"code_challenge_method":"S256"]
        if Backend.providers.contains(action) { params["identity_provider"]=action }
        let path=action=="signup" ? "/signup":action=="passkey" ? "/passkeys/add":"/oauth2/authorize"
        var url=URLComponents(string:root+path)!
        url.queryItems=params.map { URLQueryItem(name:$0.key,value:$0.value) }
        let result:URL=try await withCheckedThrowingContinuation { continuation in
            let session=ASWebAuthenticationSession(url:url.url!,callbackURLScheme:"daylinehub") { returned,error in
                if let returned { continuation.resume(returning:returned) }
                else { continuation.resume(throwing:error ?? SyncFailure.invalid) }
            }
            session.presentationContextProvider=self
            session.prefersEphemeralWebBrowserSession=true
            browser=session
            if !session.start() { continuation.resume(throwing:SyncFailure.unavailable) }
        }
        browser=nil
        let fields=URLComponents(url:result,resolvingAgainstBaseURL:false)?.queryItems ?? []
        guard result.host=="auth",result.path=="/callback",fields.first(where:{$0.name=="state"})?.value==state,
              let code=fields.first(where:{$0.name=="code"})?.value else { throw SyncFailure.invalid }
        let tokens=try await oauth(["grant_type":"authorization_code","code":code,"redirect_uri":callback,"code_verifier":verifier])
        guard let token=tokens["access_token"] as? String,let refresh=tokens["refresh_token"] as? String else { throw SyncFailure.invalid }
        let profile=try await api("GetUser",using:token)
        let attrs=profile["UserAttributes"] as? [[String:String]] ?? []
        guard let sub=attrs.first(where:{$0["Name"]=="sub"})?["Value"],UUID(uuidString:sub) != nil,
              let email=attrs.first(where:{$0["Name"]=="email"})?["Value"],
              store.login==nil || store.login?.id==sub else { throw SyncFailure.invalid }
        let login=Login(id:sub,email:email,refresh:refresh,remember:remember,biometric:store.login?.biometric ?? false)
        try Keyring.save(login)
        access=token
        expiry=Date.now.addingTimeInterval(TimeInterval(tokens["expires_in"] as? Int ?? 900))
        store.switchTo(login)
    }
    func signOut(){
        let old=store.login
        if store.device.calendarBanners==true {store.calendarDelivery.stop(access:access)}
        access=""
        expiry = .distantPast
        Keyring.forget()
        store.locked=false
        store.switchTo(nil)
        if let old { Task { _=try? await oauth(["token":old.refresh],revoke:true) } }
    }
    func authenticate() async throws {
        let context=LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,error:nil),
              try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,localizedReason:"Unlock your Dayline account") else { throw SyncFailure.unavailable }
    }
    func lockSetting(_ enabled:Bool) async throws {
        guard var login=store.login else { return }
        try await authenticate()
        login.biometric=enabled
        try Keyring.save(login)
        store.login=login
    }
}
