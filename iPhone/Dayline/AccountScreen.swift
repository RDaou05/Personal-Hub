import SwiftUI
import LocalAuthentication
import AuthenticationServices

struct AccountLock:View {
    @EnvironmentObject var store:Store
    @State private var busy=false
    var body:some View {
        VStack(spacing:22){
            Brand().fill(Color.lime).frame(width:48,height:48)
            Text("Dayline is locked").font(.title2.bold())
            Button("Unlock with Face ID",systemImage:"faceid"){
                busy=true
                Task {
                    defer { busy=false }
                    do {
                        try await store.account.authenticate()
                        store.locked=false
                        store.resume()
                        store.sync.start()
                    } catch {}
                }
            }.buttonStyle(.borderedProminent).foregroundStyle(Color.ink)
            Button("Sign out") { store.account.signOut() }
        }.disabled(busy).canvasBackground()
    }
}

struct SyncSettings:View {
    @EnvironmentObject var store:Store
    @State private var remember=false
    @State private var mfa:Bool?
    @State private var passkeys:Int?
    @State private var busy=false
    @State private var error=""
    @State private var secret=""
    @State private var code=""
    @State private var importing=false
    @State private var disabling=false

    func run(_ job:@escaping () async throws -> Void){
        busy=true
        error=""
        Task { @MainActor in
            defer { busy=false }
            do { try await job() }
            catch let issue as ASWebAuthenticationSessionError where issue.code == .canceledLogin {}
            catch { self.error="Couldn’t complete this step. Check your connection and try again. If your session expired, sign in again." }
        }
    }
    func signIn(_ action:String){
        run {
            try await store.account.signIn(action,remember:store.login?.remember ?? remember)
            if action=="passkey" { try await loadSecurity() }
        }
    }
    func loadSecurity() async throws {
        let info=try await store.account.api("GetUser")
        mfa=(info["UserMFASettingList"] as? [String] ?? []).contains("SOFTWARE_TOKEN_MFA")
        let keys=try await store.account.api("ListWebAuthnCredentials")
        passkeys=(keys["Credentials"] as? [[String:Any]] ?? []).count
    }
    func updateMFA(_ enabled:Bool) {
        run {
            if enabled {
                let result=try await store.account.api("VerifySoftwareToken",["UserCode":code])
                guard result["Status"] as? String=="SUCCESS" else { throw SyncFailure.invalid }
            }
            _=try await store.account.api("SetUserMFAPreference",["SoftwareTokenMfaSettings":["Enabled":enabled,"PreferredMfa":enabled]])
            secret=""
            code=""
            mfa=enabled
        }
    }
    var entrance:some View {
        VStack(spacing:0) {
            Color.clear.frame(height:310).overlay {
                Image("Horizon").resizable().scaledToFill()
            }.clipped()
            .overlay {
                LinearGradient(colors:[.clear,Color.ink],startPoint:UnitPoint(x:0.5,y:0.64),endPoint:.bottom)
            }.overlay(alignment:.topLeading) {
                HStack(spacing:9){
                    Brand().fill(Color.lime).frame(width:30,height:30)
                    Text("Dayline").font(.title2.bold()).tracking(-0.7)
                    Spacer()
                    TimelineView(.everyMinute){ ctx in
                        Text(ctx.date,format:.dateTime.weekday(.abbreviated).month(.abbreviated).day()).font(.subheadline.weight(.medium)).monospacedDigit()
                    }
                }.padding(22).padding(.top,55).shadow(color:.black.opacity(0.55),radius:5)
            }
            VStack(alignment:.leading,spacing:14){
                Text("Welcome back").font(.largeTitle.bold()).tracking(-1.3)
                Text("Sign in to Dayline").foregroundStyle(.secondary).padding(.top,-9).padding(.bottom,12)
                ForEach(Backend.providers,id:\.self) { provider in
                    let google=provider=="Google"
                    Button { signIn(provider) } label: {
                        HStack(spacing:10) {
                            if google {
                                Canvas { ctx,size in
                                    for (a,b,color) in [(0,46,0),(46,155,1),(155,207,2),(207,315,3)] {
                                        var path=Path()
                                        path.addArc(center:CGPoint(x:10,y:10),radius:8,startAngle:.degrees(Double(a)),endAngle:.degrees(Double(b)),clockwise:false)
                                        ctx.stroke(path,with:.color([Color.blue,.green,.yellow,.red][color]),lineWidth:3.5)
                                    }
                                    ctx.fill(Path(CGRect(x:10,y:8.5,width:9.6,height:3.4)),with:.color(.blue))
                                }.frame(width:20,height:20)
                            } else { Image(systemName:"apple.logo").font(.title3) }
                            Text(google ? "Sign in with Google":"Sign in with Apple")
                        }.font(.headline).frame(maxWidth:.infinity,minHeight:54)
                            .foregroundStyle(google ? Color.black:Color.white)
                            .background(google ? Color.white:Color.black,in:RoundedRectangle(cornerRadius:16))
                            .overlay(RoundedRectangle(cornerRadius:16).stroke(Color.white.opacity(0.15)))
                    }
                }
                if !Backend.providers.isEmpty {
                    HStack { Rectangle().frame(height:1);Text("or").font(.footnote);Rectangle().frame(height:1) }
                        .foregroundStyle(Color.muted.opacity(0.6))
                }
                Button { signIn("login") } label: {
                    Label("Email or passkey",systemImage:"person.badge.key").font(.headline)
                        .frame(maxWidth:.infinity,minHeight:54).foregroundStyle(Color.ink)
                        .background(Color.lime,in:RoundedRectangle(cornerRadius:16))
                }
                Toggle("Remember me",isOn:$remember).font(.subheadline).padding(.vertical,6)
                if !error.isEmpty { Text(error).font(.footnote).foregroundStyle(Color.apricot) }
                HStack {
                    Text("New to Dayline?").foregroundStyle(.secondary)
                    Button("Create account"){signIn("signup")}.fontWeight(.semibold)
                }.font(.subheadline).frame(maxWidth:.infinity).padding(.top,10)
            }.padding(.horizontal,26).padding(.bottom,20)
        }
    }
    @ViewBuilder func signedIn(_ login:Login)->some View {
        Section {
            Label(login.email,systemImage:"person.crop.circle.fill").font(.headline)
            LabeledContent("Device sync",value:store.syncStatus)
            if store.device.cloudActive==true {
                Button("Sync now"){Task { await store.refreshWorkspace() }}
                Button("Pause sync"){store.sync.pause()}
            } else { Button("Resume sync"){store.sync.enable()} }
            if store.hasLocalWorkspace { Button("Import local workspace"){importing=true} }
        } footer:{ Text("Calendar access and notification permissions stay on this device.") }
        Section("Sign-in security") {
            if let mfa {
                if mfa { Button("Disable authenticator MFA",role:.destructive){disabling=true} }
                else if secret.isEmpty {
                    Button("Enable authenticator MFA"){
                        run {
                            let info=try await store.account.api("AssociateSoftwareToken")
                            guard let key=info["SecretCode"] as? String else { throw SyncFailure.invalid }
                            secret=key
                        }
                    }
                } else {
                    Text("Enter this private key in a time-based authenticator app. Then enter its six-digit code here.").font(.footnote)
                    Text(secret).font(.body.monospaced()).textSelection(.enabled).privacySensitive()
                    TextField("Six-digit code",text:$code).keyboardType(.numberPad).textContentType(.oneTimeCode)
                    Button("Verify and enable"){ updateMFA(true) }.disabled(code.count != 6)
                    Button("Cancel"){ secret="";code="" }
                }
            }
            Button {signIn("passkey")} label:{
                LabeledContent("Add passkey",value:passkeys.map{"\($0) saved"} ?? "")
            }
            Toggle("Lock Dayline with Face ID",isOn:Binding(get:{login.biometric},set:{ flag in
                run { try await store.account.lockSetting(flag) }
            }))
            Button("Sign in again"){signIn("login")}
        }
        Section {
            Button("Sign out",role:.destructive){store.account.signOut()}
        } footer: {
            Text(login.remember ? "This iPhone remembers your account.":"Your session ends when the app exits.")
        }
    }
    var body:some View {
        Group {
            if let login=store.login {
                Form {
                    if !error.isEmpty { Text(error).font(.footnote).foregroundStyle(Color.apricot) }
                    signedIn(login)
                }
            } else {
                GeometryReader { geo in
                    ScrollView { entrance }.ignoresSafeArea(edges:.top)
                }.canvasBackground()
            }
        }.disabled(busy)
            .navigationTitle("Account & security").navigationBarTitleDisplayMode(.inline)
            .overlay { if busy { ProgressView().padding().background(.regularMaterial,in:Circle()) } }
            .task {
                if store.login != nil {
                    do { try await loadSecurity() } catch { self.error="Security settings unavailable. Try signing in again." }
                }
            }
            .confirmationDialog("Turn off authenticator MFA?",isPresented:$disabling,titleVisibility:.visible) {
                Button("Disable MFA",role:.destructive){ updateMFA(false) }
            }
            .confirmationDialog("Copy personal items and workflows from this iPhone’s local workspace to "+(store.login?.email ?? "")+"?",isPresented:$importing,titleVisibility:.visible) {
                Button("Import local workspace"){run {try store.importLocal()}}
            }
    }
}
