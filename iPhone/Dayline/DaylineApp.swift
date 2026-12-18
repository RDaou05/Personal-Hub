import SwiftUI
import AppIntents
import Combine
import EventKit
import UserNotifications

final class ReminderPresentation:NSObject,UNUserNotificationCenterDelegate {
    static let shared=ReminderPresentation()
    func userNotificationCenter(_ center:UNUserNotificationCenter,willPresent notification:UNNotification) async -> UNNotificationPresentationOptions {
        [.banner,.list,.sound]
    }
}

@main
struct DaylineApp: App {
    @UIApplicationDelegateAdaptor(CalendarPushDelegate.self) private var pushDelegate
    init() { UNUserNotificationCenter.current().delegate=ReminderPresentation.shared; DaylineShortcuts.updateAppShortcutParameters() }
    @StateObject private var store = Store.shared
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            Group {
                if store.checking {
                    ProgressView("Checking account…").canvasBackground()
                } else if store.login == nil {
                    SyncSettings()
                } else if store.locked {
                    AccountLock()
                } else {
                    Shell()
                }
            }
                .id(store.login?.id ?? "signed-out")
                .environmentObject(store)
                .preferredColorScheme(.dark)
                .tint(.lime)
                #if DEBUG && targetEnvironment(simulator)
                .task {
                    let mode=ProcessInfo.processInfo.environment["DAYLINE_SCREEN"]
                    if mode=="swipe-test" {
                        try? await Task.sleep(for:.seconds(1))
                        await store.alarmDisplay.testSwipe()
                        return
                    }
                    guard mode=="alarm" else {return}
                    try? await Task.sleep(for:.seconds(1))
                    store.alarmDisplay.present("preview",title:"Morning routine",play:false){store.alarmDisplay.hide()}
                }
                #endif
                .onReceive(Timer.publish(every:1,on:.main,in:.common).autoconnect()) {
                    if phase == .active && store.login != nil && !store.locked { store.tick($0) }
                }
                .onReceive(Timer.publish(every:60,on:.main,in:.common).autoconnect()) { _ in
                    if phase == .active && store.login != nil && !store.locked && store.device.cloudActive != true {
                        Task { _=try? await store.account.token() }
                    }
                }
                .onReceive(NotificationCenter.default.publisher(for:.EKEventStoreChanged)
                    .debounce(for:.seconds(1),scheduler:RunLoop.main)) { _ in
                    if phase == .active && store.login != nil && !store.locked && store.device.calendars { store.refreshCalendars() }
                }
                .onChange(of:phase,initial:true) { _,next in
                    if next == .background {
                        store.alarmDisplay.conceal()
                        if !store.alarmDisplay.isPlaying || store.login?.biometric==true { store.sync.stop() }
                        if store.login?.biometric==true { store.locked=true }
                        return
                    }
                    guard next == .active && store.login != nil && !store.locked else { return }
                    store.resume()
                    if store.device.cloudActive == true { store.sync.start() }
                }
        }
    }
}

enum Area { case today, calendar, tasks, library }

@MainActor final class Router: ObservableObject {
    @Published var tab: Area = .today
    @Published var day = Date.now
    @Published var editing: Item?
    @Published var focus = false
    init() {
        #if DEBUG && targetEnvironment(simulator)
        // Reproducible view checks without accounts or simulator permission changes.
        switch ProcessInfo.processInfo.environment["DAYLINE_SCREEN"] {
        case "calendar": tab = .calendar
        case "tasks": tab = .tasks
        case "library": tab = .library
        default: break
        }
        #endif
    }

    func add(_ kind:Kind) {
        editing = Item.draft(kind,day:kind == .event ? day : .now)
    }
}

struct Shell: View {
    @StateObject private var nav = Router()
    @EnvironmentObject private var store: Store
    var body: some View {
        VStack(spacing:0) {
            TabView(selection:$nav.tab) {
            NavigationStack { Today() }.toolbar(.hidden,for:.tabBar).tag(Area.today)
            NavigationStack { Planner() }.toolbar(.hidden,for:.tabBar).tag(Area.calendar)
            NavigationStack { Reminders() }.toolbar(.hidden,for:.tabBar).tag(Area.tasks)
            NavigationStack { Library() }.toolbar(.hidden,for:.tabBar).tag(Area.library)
            }.clipped()
            Dock().fixedSize(horizontal:false,vertical:true)
        }
        .sheet(item:$nav.editing) { item in
            Editor(item:item)
                .presentationDragIndicator(.visible)
                .presentationCornerRadius(28)
        }
        .fullScreenCover(isPresented:$nav.focus) { FocusScreen() }
        .modifier(Alerts())
        .environmentObject(nav)
        .onReceive(NotificationCenter.default.publisher(for:.NSCalendarDayChanged)) { _ in
            nav.day = .now
        }
    }
}

struct Alerts: ViewModifier {
    @EnvironmentObject private var store:Store
    func body(content:Content) -> some View {
        content.alert("Dayline",isPresented:Binding(get:{store.message != nil},set:{if !$0 { store.message = nil }})) {
            Button("Dismiss") { store.message = nil }
        } message: { Text(store.message ?? "") }
    }
}

extension Color {
    static let lime = Color(red:0.805,green:0.978,blue:0.40)
    static let ink = Color(red:0.053,green:0.054,blue:0.057)
    static let card = Color(red:0.123,green:0.124,blue:0.134)
    static let lavender = Color(red:0.768,green:0.702,blue:1)
    static let sky = Color(red:0.51,green:0.77,blue:1)
    static let apricot = Color(red:1,green:0.71,blue:0.48)
    static let muted = Color(red:0.66,green:0.67,blue:0.71)
    static let palette:[Color] = [.lime,.lavender,.apricot,.sky,.pink]
    static func swatch(_ key:String?) -> Color {
        switch key {
        case "lime": .lime
        case "violet": .lavender
        case "orange": .apricot
        case "sky": .sky
        case "rose": .pink
        default: .muted
        }
    }
}

extension View {
    func panel(_ fill:Color = .card) -> some View {
        background(fill,in:RoundedRectangle(cornerRadius:23,style:.continuous))

    }
    func canvasBackground() -> some View {
        scrollContentBackground(.hidden).background(Color.ink.ignoresSafeArea())
    }
    func addItem(_ kind:Kind) -> some View {
        toolbar { ToolbarItem(placement:.topBarTrailing) { CreateButton(kind:kind) } }
    }
}

struct CreateButton: View {
    @EnvironmentObject var nav: Router
    var kind: Kind?
    var body: some View {
        if let kind {
            Button { nav.add(kind) } label: { Image(systemName:"plus") }
                .accessibilityLabel("New "+kind.rawValue.lowercased())
        } else {
            Menu {
                ForEach(Kind.allCases) { kind in
                    Button { nav.add(kind) } label: { Label(kind.rawValue,systemImage:kind.symbol) }
                }
            } label: {
                Image(systemName:"plus").font(.system(size:24,weight:.medium)).foregroundStyle(Color.ink)
                    .frame(width:52,height:52).background(Color.lime,in:Circle())
            }.menuOrder(.fixed).accessibilityLabel("Create")
        }
    }
}

struct Heading:View {
    let title:String
    let icon:String
    var body:some View {
        Label(title,systemImage:icon)
            .font(.headline)
            .foregroundStyle(.white)
    }
}

struct Brand:Shape {
    func path(in rect:CGRect) -> Path {
        var p = Path()
        p.move(to:CGPoint(x:4,y:12))
        p.addLine(to:CGPoint(x:8,y:4))
        p.addArc(center:CGPoint(x:22,y:20),radius:16,startAngle:.degrees(-90),endAngle:.zero,clockwise:false)
        p.addArc(center:CGPoint(x:22,y:20),radius:8,startAngle:.zero,endAngle:.degrees(-90),clockwise:true)
        p.closeSubpath()
        p.move(to:CGPoint(x:0,y:24))
        p.addLine(to:CGPoint(x:4,y:16))
        p.addArc(center:CGPoint(x:20,y:20),radius:4,startAngle:.degrees(-90),endAngle:.degrees(90),clockwise:false)
        p.closeSubpath()
        p.move(to:CGPoint(x:4,y:36))
        p.addLine(to:CGPoint(x:8,y:28))
        p.addArc(center:CGPoint(x:22,y:20),radius:8,startAngle:.degrees(90),endAngle:.degrees(30),clockwise:true)
        p.addArc(center:CGPoint(x:22,y:20),radius:16,startAngle:.degrees(15),endAngle:.degrees(90),clockwise:false)
        p.closeSubpath()
        return p.applying(CGAffineTransform(scaleX:rect.width/38,y:rect.height/40))
    }
}
