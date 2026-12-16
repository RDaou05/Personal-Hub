import Foundation
import SwiftUI
import EventKit
import UserNotifications
import AudioToolbox
import CryptoKit

@MainActor
final class Store: ObservableObject {
    @Published private(set) var device: DeviceState
    @Published private(set) var events: [Item] = []
    @Published var syncStatus = "Off"
    lazy var sync = CloudLink(store:self)
    @Published var message: String?
    @Published var calendarStatus = "Off"
    @Published var notificationStatus = "Off"
    @Published private(set) var sources:[CalendarChoice] = []
    @Published private(set) var planned:[Run] = []
    var routines:[Routine] { device.routines ?? [] }
    var work:CalendarChoice? { sources.first { $0.id == device.workCalendar } }
    private var file: URL
    @Published var login:Login?
    @Published var locked=false
    @Published var checking=false
    lazy var account=Account(store:self)
    func switchTo(_ next:Login?){
        sync.stop()
        scheduling?.cancel()
        if login?.id != next?.id {
            UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
            UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        }
        events=[]; sources=[]; planned=[]; message=nil
        calendarStatus="Off"; notificationStatus="Off"; eventStore=nil
        login=next
        syncStatus=next==nil ? "Signed out":"Connecting…"
        guard let next else {
            device=DeviceState(workspace:Workspace(name:"Dayline"))
            return
        }
        let filename="Dayline-"+next.id+".json"
        file=URL.applicationSupportDirectory.appending(path:filename)
        unreadable=false
        do {
            if FileManager.default.fileExists(atPath:file.path) {
                device=try JSONDecoder().decode(DeviceState.self,from:Data(contentsOf:file))
            } else {
                device=DeviceState(workspace:Workspace(name:"Dayline"))
            }
            device.cloudActive=device.cloudActive != false
            if !locked {
                resume()
                if device.cloudActive==true { sync.start() }
                else { syncStatus="Paused" }
            }
        } catch {
            unreadable=true
            device=DeviceState(workspace:Workspace())
            message="This workspace could not be opened. The saved copy has been preserved."
        }
    }
    var hasLocalWorkspace:Bool {
        FileManager.default.fileExists(atPath:URL.applicationSupportDirectory.appending(path:"Dayline.json").path)
    }
    func importLocal() throws {
        guard login != nil, !locked else { throw SyncFailure.rejected }
        let url=URL.applicationSupportDirectory.appending(path:"Dayline.json")
        let local=try JSONDecoder().decode(DeviceState.self,from:Data(contentsOf:url))
        change {
            let existing=Set(($0.routines ?? []).map(\.id))
            $0.routines=($0.routines ?? [])+(local.routines ?? []).filter{!existing.contains($0.id)}
            $0.workspace=$0.workspace.merging(local.workspace)
            $0.workCalendar=local.workCalendar ?? $0.workCalendar
            $0.calendarMode=local.calendarMode ?? $0.calendarMode
            $0.workOnly=local.workOnly ?? $0.workOnly
        }
    }
    private var unreadable = false
    private var eventStore: EKEventStore?
    private var scheduling: Task<Void,Never>?
    private var lastFetch = Date.distantPast

    var data:Workspace { device.workspace }
    var timer:Focus { device.timer }
    var reminders:[Item] {
        data.list(.reminder).sorted { a,b in
            if a.complete != b.complete { return !a.complete }
            let aKey = (a.date ?? "") + (a.time.flatMap { $0.isEmpty ? nil : $0 } ?? "24:00")
            let bKey = (b.date ?? "") + (b.time.flatMap { $0.isEmpty ? nil : $0 } ?? "24:00")
            return aKey < bKey
        }
    }
    var notes:[Item] { data.list(.note).sorted { $0.pinned == true && $1.pinned != true } }
    var goals:[Item] { data.list(.goal) }
    func schedule(_ date:Date) -> [Item] {
        let key = Day.key(date)
        return (data.list(.event)+events).filter { $0.date == key }.sorted { ($0.time ?? "") < ($1.time ?? "") }
    }

    static let shared=Store()
    init() {
        let dir = URL.applicationSupportDirectory
        file = dir.appending(path:"Dayline.json")
        device=DeviceState(workspace:Workspace(name:"Dayline"))
        try? FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        account.restore()
    }
    private func persist(_ next:DeviceState) throws {
        try JSONEncoder().encode(next).write(to:file,options:[.atomic,.completeFileProtectionUnlessOpen])
    }
    func change(_ block:(inout DeviceState)->Void) {
        guard login != nil, !locked else { return }
        var result = device
        block(&result)
        do {
            guard !unreadable else { throw CocoaError(.fileReadCorruptFile) }
            try persist(result)
            device = result
            scheduleNotifications()
            if device.cloudActive == true { sync.changed() }
        } catch { message = "Changes could not be saved. " + error.localizedDescription }
    }
    func applySync(_ result:DeviceState) throws {
        guard !unreadable,device.cloudActive == true else { throw SyncFailure.unavailable }
        try persist(result)
        device = result
        scheduleNotifications()
    }
    func put(_ item:Item) { change { $0.workspace.put(item) } }
    func delete(_ item:Item) {
        change {
            $0.workspace.remove(item)
            $0.routines?.removeAll { rule in rule.scope == "event" && rule.eventID == item.id }
        }
    }
    func toggle(_ item:Item) {
        var x = item
        if x.kind == .alarm { x.on = !x.enabled; x.prepare() }
        else {
            x.done = !x.complete
            if x.sample != true { x.prepare() }
        }
        put(x)
        if x.complete && !item.complete && item.sample != true { completed(x) }
    }
    func advance(_ goal:Item, by amount:Int) {
        var x = goal
        let n = goal.value ?? 0
        if amount > 0 && n >= (goal.target ?? 0) { return }
        x.value = max(0,n + amount)
        x.sample = nil
        put(x)
    }
    func tick(_ now:Date) {
        let due = planned.prefix { $0.date <= now }
        if !due.isEmpty {
            planned.removeFirst(due.count)
            perform(due.filter { now.timeIntervalSince($0.date) < 90 })
            scheduleNotifications()
        }
        if device.calendars && now.timeIntervalSince(lastFetch) >= 300 { refreshCalendars() }
        var alerts:[String] = []
        var result = device
        if timer.running && timer.remaining(now) == 0 {
            result.timer.toggle(now:now)
            alerts.append("Focus session complete")
        }
        for (i,item) in data.items.enumerated() where item.sample != true {
            if item.kind == .alarm, item.enabled, let next = item.next, next <= now.milliseconds {
                result.workspace.items[i].on = item.recurrence != "Once"
                result.workspace.items[i].prepare(now:now)
                alerts.append(item.title)
            }
            if item.kind == .reminder, !item.complete, let due = item.alertAt, due <= now.milliseconds {
                result.workspace.items[i].alertAt = nil
                alerts.append(item.title)
            }
        }
        if !alerts.isEmpty {
            change { $0 = result }
            if !unreadable {
                report(alerts.joined(separator:"\n"))
                AudioServicesPlaySystemSound(1007)
            }
        }
    }

    // Permission requests only originate from explicit user actions.
    func enableCalendars() async {
        let store = EKEventStore()
        do {
            guard try await store.requestFullAccessToEvents() else {
                calendarStatus = "Access not granted"
                return
            }
            eventStore = store
            change { $0.calendars = true }
            refreshCalendars()
        } catch { message = error.localizedDescription }
    }
    func disableCalendars() {
        events = []
        sources = []
        eventStore = nil
        change { $0.calendars = false }
        calendarStatus = "Off"
    }
    func refreshCalendars() {
        guard device.calendars else { return }
        guard EKEventStore.authorizationStatus(for:.event) == .fullAccess else {
            disableCalendars()
            calendarStatus = "Access unavailable"
            return
        }
        let store = eventStore ?? EKEventStore()
        eventStore = store
        lastFetch = .now
        let calendar = Day.calendar
        let today = calendar.startOfDay(for:.now)
        let start = calendar.date(byAdding:.month,value:-2,to:today)!
        let end = calendar.date(byAdding:.year,value:1,to:today)!
        let predicate = store.predicateForEvents(withStart:start,end:end,calendars:nil)
        func opaque(_ key:String) -> String {
            SHA256.hash(data:Data(key.utf8)).map { String(format:"%02x",$0) }.joined()
        }
        let available = store.calendars(for:.event)
        func shared(_ c:EKCalendar) -> String {
            let provider = c.source.title
            let name = c.title
            return opaque("dayline-v1|\(c.source.sourceType.rawValue)|\(provider)|\(name)".lowercased().precomposedStringWithCanonicalMapping)
        }
        let grouped = Dictionary(grouping:available,by:shared)
        var aliases = [String:String]()
        for (id,group) in grouped where group.count == 1 {
            aliases[opaque(group[0].calendarIdentifier)] = id
        }
        func sourceKey(_ c:EKCalendar) -> String {
            let local = opaque(c.calendarIdentifier)
            return aliases[local] ?? local
        }
        sources = available.map {
            CalendarChoice(id:sourceKey($0),name:$0.title,provider:$0.source.title)
        }.sorted { $0.label < $1.label }
        var imported:[Item] = []
        for event in store.events(matching:predicate) where event.status != .canceled {
            guard let from = event.startDate, let to = event.endDate else { continue }
            let calendarID = sourceKey(event.calendar)
            let occurrence = event.hasRecurrenceRules || event.isDetached ? (event.occurrenceDate ?? from).timeIntervalSince1970 : 0
            let old = opaque("\(opaque(event.calendar.calendarIdentifier))|\(event.eventIdentifier ?? event.calendarItemIdentifier)|\(occurrence)")
            let external = event.calendarItemExternalIdentifier ?? event.eventIdentifier ?? event.calendarItemIdentifier
            let key = opaque("\(calendarID)|\(external)|\(occurrence)")
            aliases[old] = key
            var d = max(start,calendar.startOfDay(for:from))
            repeat {
                let next = Day.add(1,to:d)
                let time = event.isAllDay ? nil : Day.time(max(from,d))
                let finish = event.isAllDay || to >= next ? nil : Day.time(to)
                let item = Item(id:key+Day.key(d),kind:.event,title:event.title ?? "Busy",date:Day.key(d),
                                time:time,end:finish,source:event.calendar.title,calendarID:calendarID,
                                eventKey:key,starts:from.milliseconds,ends:to.milliseconds)
                imported.append(item)
                d = next
            } while d < to && d < end
        }
        events = imported
        let migrated = routines.map { original in
            var rule = original
            if let id = rule.eventID, let shared = aliases[id] { rule.eventID = shared }
            if let id = rule.sourceID, let shared = aliases[id] { rule.sourceID = shared }
            return rule
        }
        let workID = device.workCalendar.map { aliases[$0] ?? $0 }
        if workID != device.workCalendar || migrated != routines {
            change { $0.workCalendar = workID; $0.routines = migrated }
        }
        calendarStatus = "Updated " + Date.now.formatted(date:.omitted,time:.shortened)
        scheduleNotifications()
    }
    func enableAlerts() async {
        do {
            let ok = try await UNUserNotificationCenter.current().requestAuthorization(options:[.alert,.sound])
            guard ok else { notificationStatus = "Notifications not allowed"; return }
            change { $0.alerts = true }
        } catch { message = error.localizedDescription }
    }
    func disableAlerts() {
        change { $0.alerts = false }
        scheduling?.cancel()
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
        notificationStatus = "Off"
    }
    func refreshWorkspace() async {
        guard login != nil,!locked else { return }
        if device.calendars { refreshCalendars() }
        guard device.cloudActive==true else {
            message="Sync is paused. Resume it in Account & security."
            return
        }
        await sync.refresh()
        if login != nil && !locked && !["Live","Catching up"].contains(syncStatus) {
            message="Couldn’t refresh. "+syncStatus
        }
    }
    func resume() {
        guard login != nil, !locked else { return }
        // iOS handles queued notifications while suspended. Do not replay them.
        planned = []
        refreshCalendars()
        tick(.now)
        scheduleNotifications()
    }
    func scheduleNotifications() {
        planned = RoutinePlan.make(routines,items:data.items+events,work:device.workCalendar,timer:timer,now:.now,pending:planned)
        guard device.alerts else { return }
        scheduling?.cancel()
        scheduling = Task {
            let center = UNUserNotificationCenter.current()
            let auth = await center.notificationSettings().authorizationStatus
            guard !Task.isCancelled else { return }
            guard [.authorized,.provisional,.ephemeral].contains(auth) else {
                notificationStatus = "Notifications not allowed"
                return
            }
            var requests:[(Date,UNNotificationRequest)] = []
            let entries = AlertPlan.make(data.items,timer:timer,now:.now) + planned.filter { $0.routine.action.alert }.prefix(60).map(\.notification)
            for entry in entries {
                let content = UNMutableNotificationContent()
                content.title = "Dayline · " + entry.kind
                content.body = entry.title
                if entry.sound { content.sound = .default }
                let trigger = UNCalendarNotificationTrigger(dateMatching:entry.components,repeats:entry.repeats)
                if let date = trigger.nextTriggerDate() {
                    requests.append((date,UNNotificationRequest(identifier:entry.id,content:content,trigger:trigger)))
                }
            }
            let wanted = requests.sorted { $0.0 < $1.0 }.prefix(60).map { $0.1 }
            let pending = await center.pendingNotificationRequests()
            guard !Task.isCancelled else { return }
            let ids = Set(wanted.map(\.identifier))
            center.removePendingNotificationRequests(withIdentifiers:pending.map(\.identifier).filter { !ids.contains($0) })
            do {
                for request in wanted {
                    guard !Task.isCancelled else { return }
                    try await center.add(request)
                }
                if !Task.isCancelled {
                    notificationStatus = requests.count >= 60 ? "Next 60 triggers scheduled" : "On · \(wanted.count) scheduled"
                }
            } catch { notificationStatus = error.localizedDescription }
        }
    }
}

extension Store {
    func preview(_ rules:[Routine]) -> [Run] {
        RoutinePlan.make(rules,items:data.items+events,work:device.workCalendar,timer:timer,now:.now)
    }
    func saveRoutine(_ rule:Routine) {
        var updated = routines.filter { $0.id != rule.id }
        updated.insert(rule,at:0)
        change { $0.routines = updated }
    }
    func completed(_ item:Item) {
        let now = Date.now
        let rules = routines.filter { $0.trigger == .complete && $0.enabled && $0.days.contains(Day.calendar.component(.weekday,from:now)) && $0.accepts(item,work:nil) }
        perform(rules.map { Run(routine:$0,date:now,key:item.id,subject:item.title) })
    }
    func report(_ text:String) {
        message = [message,text].compactMap { $0 }.joined(separator:"\n")
    }
    func perform(_ runs:[Run]) {
        var messages:[String] = []
        var sound = false
        var result = device
        var changed = false
        for run in runs {
            let rule = run.routine
            switch rule.action {
            case .notify,.alarm:
                messages.append(run.body)
                sound = sound || rule.action == .alarm || rule.sound
            case .note,.reminder:
                let note = rule.action == .note
                var item = Item.draft(note ? .note:.reminder,day:.now)
                if rule.trigger != .manual && rule.trigger != .complete {
                    item.id = "auto-"+rule.id+"-"+String(run.key.prefix(64))+"-"+String(Int(run.date.timeIntervalSince1970.rounded(.down)))
                    if result.workspace.items.contains(where:{$0.id == item.id}) { continue }
                }
                item.title = note ? rule.name:run.body
                if note { item.body = run.body }
                item.prepare()
                result.workspace.put(item)
                changed = true
                messages.append((note ? "Note created · ":"Task created · ") + item.title)
            case .timer:
                if result.timer.running || (result.timer.left > 0 && result.timer.left != result.timer.minutes*60) {
                    messages.append("Current focus session kept.")
                } else {
                    result.timer.reset(rule.minutes)
                    result.timer.toggle()
                    changed = true
                    messages.append("Focus started · \(rule.minutes) min")
                }
            case .shortcut,.link:
                // Only the explicit Run button in Workflows may open Shortcuts.
                break
            }
        }
        if changed { change { $0 = result } }
        if !messages.isEmpty { report(messages.joined(separator:"\n")) }
        if sound { AudioServicesPlaySystemSound(1007) }
    }
}
