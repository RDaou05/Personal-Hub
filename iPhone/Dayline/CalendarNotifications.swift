import SwiftUI
import UserNotifications
import CryptoKit

final class CalendarPushDelegate:NSObject,UIApplicationDelegate {
    func application(_ application:UIApplication,didRegisterForRemoteNotificationsWithDeviceToken token:Data) {
        let value=token.map {String(format:"%02x",$0)}.joined()
        Store.shared.calendarDelivery.register(value)
    }
    func application(_ application:UIApplication,didFailToRegisterForRemoteNotificationsWithError error:Error) {
        Store.shared.calendarDelivery.status="Push unavailable · alerts on refresh"
    }
}

@MainActor final class CalendarDelivery:ObservableObject {
    unowned let store:Store
    @Published var status="Off"
    private var registration:Task<Void,Never>?
    private var token:String?
    private var active=false
    private var generation=UUID()
    private var snapshots=[String:CalendarSnapshot]()
    init(store:Store){self.store=store}

    private static func post(_ token:String,access:String,enabled:Bool) async throws {
        let api=AccountTransport(api:Backend.api,stream:Backend.stream,token:access)
        var req=URLRequest(url:api.endpoint,timeoutInterval:15)
        req.httpMethod="POST"
        req.setValue("Bearer "+access,forHTTPHeaderField:"Authorization")
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.httpBody=try JSONSerialization.data(withJSONObject:["push":["token":token,"enabled":enabled]])
        let (data,response)=try await URLSession.shared.data(for:req)
        guard (response as? HTTPURLResponse)?.statusCode==200,
              (try JSONDecoder().decode([String:Bool].self,from:data))["active"]==enabled else {throw SyncFailure.unavailable}
    }
    func reset(){
        active=false
        generation=UUID()
        registration?.cancel()
        snapshots.removeAll()
        token=nil
        status="Off"
    }
    func stop(access:String?=nil){
        let old=token
        reset()
        UIApplication.shared.unregisterForRemoteNotifications()
        guard let old else {return}
        let owner=store.login?.id
        Task {
            do{
                let auth:String
                if let access {auth=access}
                else {guard owner==store.login?.id else{return};auth=try await store.account.token()}
                try await Self.post(old,access:auth,enabled:false)
            }catch{}
        }
    }
    func enable() async {
        let owner=store.login?.id
        do {
            let allowed=try await UNUserNotificationCenter.current().requestAuthorization(options:[.alert,.sound])
            guard owner==store.login?.id else{return}
            guard allowed else{status="Allow notifications in iPhone Settings";return}
            store.change{$0.calendarBanners=true}
            resume()
        } catch {status="Could not enable notifications"}
    }
    func resume(){
        guard store.device.calendarBanners==true,store.login != nil,!store.locked else{return}
        if store.device.cloudActive==true {
            if !active {status="Connecting to Apple…"}
            UIApplication.shared.registerForRemoteNotifications()
        }else {status="Alerts on refresh"}
        check()
    }
    func register(_ token:String){
        guard let owner=store.login?.id,store.device.cloudActive==true,store.device.calendarBanners==true else{return}
        self.token=token
        let id=UUID()
        generation=id
        registration?.cancel()
        registration=Task {
            do{
                let auth=try await store.account.token()
                guard store.login?.id==owner,generation==id else{return}
                try await Self.post(token,access:auth,enabled:true)
                guard generation==id else{return}
                active=true
                status="Push connected"
            }catch{
                guard generation==id else{return}
                active=false
                status="Alerts on refresh · push unavailable"
            }
        }
    }
    func check(){
        guard store.device.calendarBanners==true,!store.locked,store.login != nil else{return}
        let prefs=store.device.calendarAlerts ?? [:]
        var updated=[String:CalendarSnapshot]()
        for (id,enabled) in prefs where !enabled.isEmpty {
            let local=id=="dayline"
            if !local && !store.sources.contains(where:{$0.id==id}) {continue}
            let rows=local ? store.data.list(.event):store.rawCalendarEvents.filter{$0.calendarID==id}
            let snapshot=CalendarSnapshot(rows)
            updated[id]=snapshot
            guard let old=snapshots[id] else{continue}
            if active && store.device.cloudActive==true && (local || store.activeFeeds[id] != nil) {continue}
            let changes=snapshot.changes(from:old).filter{enabled.contains($0)}
            if changes.isEmpty {continue}
            let content=UNMutableNotificationContent()
            content.title=changes.count==1 ? "Event "+changes[0]:"Calendar updates"
            content.body=changes.count==1 ? "Your calendar was updated.":"\(changes.count) calendar changes"
            content.threadIdentifier="calendar"
            content.sound = .default
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier:"calendar-"+UUID().uuidString,content:content,trigger:nil))
        }
        snapshots=updated
    }
}

struct CalendarNotificationSettings:View {
    @EnvironmentObject private var store:Store
    @ObservedObject var delivery:CalendarDelivery
    private var choices:[CalendarChoice] {
        [CalendarChoice(id:"dayline",name:"Dayline",provider:"")]+store.sources
    }
    var body:some View {
        Form {
            Section {
                Toggle("Notify on this iPhone",isOn:Binding(get:{store.device.calendarBanners==true},set:{on in
                    if on {Task {await delivery.enable()}}
                    else {delivery.stop();store.change{$0.calendarBanners=false}}
                }))
                Text(delivery.status).font(.footnote).foregroundStyle(.secondary)
                if store.device.calendarBanners==true {
                    Button("Check notification access"){Task{await delivery.enable()}}
                }
            } footer:{
                Text("Dayline and shared calendars can send push alerts when changes sync. Local calendars update while Dayline is active. Meeting names stay private.")
            }
            Section {
                ForEach(choices){source in
                    let selected=store.device.calendarAlerts?[source.id] ?? []
                    DisclosureGroup {
                        ForEach(["added","changed","removed"],id:\.self){kind in
                            Toggle("Event "+kind,isOn:Binding(get:{
                                store.device.calendarAlerts?[source.id]?.contains(kind)==true
                            },set:{on in
                                store.change {state in
                                    var prefs=state.calendarAlerts ?? [:]
                                    var flags=(prefs[source.id] ?? []).filter{$0 != kind}
                                    if on {flags.append(kind)}
                                    prefs[source.id]=flags.isEmpty ? nil:flags
                                    state.calendarAlerts=prefs
                                }
                            }))
                        }
                    } label:{
                        VStack(alignment:.leading,spacing:4){
                            Text(source.id=="dayline" ? source.name:source.label)
                            Text(selected.isEmpty ? "Off":selected.map{$0.capitalized}.joined(separator:" · ")).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            } header:{Text("Calendars")} footer:{Text("Selections sync across your account. Existing events are silent. Allow notifications on each device.")}
        }.navigationTitle("Calendar notifications").navigationBarTitleDisplayMode(.inline)
    }
}
