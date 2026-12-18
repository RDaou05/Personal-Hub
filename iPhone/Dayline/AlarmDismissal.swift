import CryptoKit
import Foundation
import Security
import UIKit

// This key can only derive individual stop tickets. The account keychain item
// still requires unlock and the normal sync path still respects Face ID.
@MainActor enum AlarmDismissal {
    private static func query(_ owner:String)->[String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:"local.dayline.personalhub.alarm-stop",
         kSecAttrAccount as String:owner]
    }
    static func forget(_ owner:String){
        SecItemDelete(query(owner) as CFDictionary)
    }
    private static func seed(_ owner:String,create:Bool)->SymmetricKey? {
        var request=query(owner)
        request[kSecReturnData as String]=true
        var object:CFTypeRef?
        let result=SecItemCopyMatching(request as CFDictionary,&object)
        if result==errSecSuccess,let data=object as? Data {return SymmetricKey(data:data)}
        guard create,result==errSecItemNotFound else {return nil}
        let key=SymmetricKey(size:.bits256)
        var attributes=query(owner)
        attributes[kSecValueData as String]=key.withUnsafeBytes {Data($0)}
        attributes[kSecAttrAccessible as String]=kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        guard SecItemAdd(attributes as CFDictionary,nil)==errSecSuccess else {return nil}
        return key
    }
    private static func ticket(_ id:String,_ key:SymmetricKey)->String {
        HMAC<SHA256>.authenticationCode(for:Data(id.utf8),using:key).map{String(format:"%02x",$0)}.joined()
    }
    static func grants(_ ids:Set<String>,owner:String)->[String:String] {
        guard !ids.isEmpty,let key=seed(owner,create:true) else{return [:]}
        var result=[String:String]()
        for id in ids {
            result[id]=SHA256.hash(data:Data(ticket(id,key).utf8)).map{String(format:"%02x",$0)}.joined()
        }
        return result
    }
    private static func send(_ auth:String,body:Data,field:String) async -> Bool {
        let url=AccountTransport(api:Backend.api,stream:Backend.stream,token:"").endpoint
        var req=URLRequest(url:url,timeoutInterval:5)
        req.httpMethod="POST"
        req.setValue(auth,forHTTPHeaderField:"Authorization")
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.httpBody=body
        guard let (data,response)=try? await URLSession.shared.data(for:req),
              (response as? HTTPURLResponse)?.statusCode==200,
              let reply=try? JSONDecoder().decode([String:Bool].self,from:data) else{return false}
        return reply[field]==true
    }
    static func register(_ grants:[String:String],access:String) async -> Bool {
        guard let body=try? JSONEncoder().encode(["alarmGrants":grants]) else{return false}
        return await send("Bearer "+access,body:body,field:"registered")
    }
    static func dismiss(_ id:String,owner:String) async {
        let defaults=UserDefaults.standard
        let pendingKey="explicitDismissals."+owner
        var pending=defaults.dictionary(forKey:pendingKey) as? [String:Double] ?? [:]
        pending[id]=Date.now.milliseconds.rounded()
        defaults.set(pending,forKey:pendingKey)
        let store=Store.shared
        if store.login?.id==owner && !store.locked {store.consumeDismissals()}
        if let key=seed(owner,create:false) {
            let auth="Dismiss "+ticket(id,key)
            for _ in 0..<2 {
                if await send(auth,body:Data("{}".utf8),field:"dismissed"){return}
                if Task.isCancelled {break}
                try? await Task.sleep(for:.milliseconds(300))
            }
        }
        if store.login?.id==owner && !store.locked && store.device.cloudActive==true {
            await store.sync.refresh()
        }
    }
}
