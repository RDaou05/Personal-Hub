import Foundation

enum Kind: String, Codable, CaseIterable, Identifiable {
    case event = "Event", reminder = "Reminder", note = "Note", goal = "Goal", alarm = "Alarm"
    var id: String { rawValue }
    var symbol: String {
        switch self {
        case .event: "calendar"
        case .reminder: "checkmark.circle"
        case .note: "note.text"
        case .goal: "target"
        case .alarm: "alarm"
        }
    }
}

enum Day {
    static var calendar: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.firstWeekday = 2
        cal.timeZone = .current
        return cal
    }
    static func key(_ d: Date = .now) -> String {
        let c = calendar.dateComponents([.year,.month,.day], from: d)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
    static func time(_ d: Date) -> String {
        String(format: "%02d:%02d", calendar.component(.hour, from:d), calendar.component(.minute, from:d))
    }
    static func date(_ key: String?, at time: String? = nil) -> Date? {
        guard let key, key.count == 10 else { return nil }
        let parts = key.split(separator:"-").compactMap { Int($0) }
        let clock = (time ?? "12:00").split(separator:":").compactMap { Int($0) }
        guard parts.count == 3, clock.count == 2, (1...9999).contains(parts[0]),
              (0...23).contains(clock[0]), (0...59).contains(clock[1]) else { return nil }
        let d = calendar.date(from: DateComponents(year:parts[0], month:parts[1], day:parts[2], hour:clock[0], minute:clock[1]))
        guard let d, Day.key(d) == key else { return nil }
        return d
    }
    static func add(_ n: Int, to d: Date) -> Date {
        calendar.date(byAdding:.day, value:n, to:d) ?? d
    }
    static func week(_ date: Date) -> [Date] {
        let offset = (calendar.component(.weekday, from:date) + 5) % 7
        return (0..<7).map { add($0-offset, to:date) }
    }
    static func label(_ key: String?) -> String {
        guard let d = date(key) else { return "" }
        if calendar.isDateInToday(d) { return "Today" }
        if calendar.isDateInTomorrow(d) { return "Tomorrow" }
        if calendar.isDateInYesterday(d) { return "Yesterday" }
        return d.formatted(.dateTime.month(.abbreviated).day())
    }
    static func clock(_ time: String?) -> String {
        guard let time, let d = date("2026-01-15",at:time) else { return "All day" }
        return d.formatted(date:.omitted,time:.shortened)
    }
}

// Portable item fields match the desktop export. Alert instants use Unix milliseconds.
struct Item: Identifiable, Codable, Hashable {
    var id = UUID().uuidString
    var kind: Kind
    var title: String
    var date: String?
    var time: String?
    var end: String?
    var category: String?
    var priority: String?
    var done: Bool?
    var goal: String?
    var body: String?
    var pinned: Bool?
    var color: String?
    var mode: String?
    var value: Int?
    var target: Int?
    var icon: String?
    var on: Bool?
    var recurrence: String?
    var next: Double?
    var alertAt: Double?
    var sample: Bool?
    // Only populated for EventKit display rows. Rejected on file import.
    var source: String?
    var calendarID:String?
    var eventKey:String?
    var starts:Double?
    var ends:Double?
    var tone:String?
    var targets:[String]?
    var availability:String?

    enum CodingKeys: String, CodingKey {
        case id,kind,title,date,time,end,category,priority,done,goal,body,pinned,color,mode,value,target,icon,on,next,alertAt,sample,source
        case recurrence = "repeat"
        case calendarID,eventKey,starts,ends,availability,tone,targets
    }
    static func draft(_ kind:Kind, day:Date) -> Item {
        let key = Day.key(day)
        switch kind {
        case .event: return Item(kind:kind,title:"",date:key,time:"09:00",end:"10:00",category:"Personal")
        case .reminder: return Item(kind:kind,title:"",date:key,priority:"Medium")
        case .note: return Item(kind:kind,title:"",date:Day.key(),color:"plain")
        case .goal: return Item(kind:kind,title:"",mode:"Manual",value:0,target:10,icon:"Goals")
        case .alarm: return Item(kind:kind,title:"",time:"07:00",on:true,recurrence:"Once")
        }
    }
    var complete: Bool { done == true }
    var enabled: Bool { on == true }
    var linked: Bool { mode == "Reminders" }
    var deadline: Date? {
        guard let time, !time.isEmpty else { return nil }
        return Day.date(date,at:time)
    }
    func nextAlarm(after now: Date) -> Date? {
        guard let time, let today = Day.date(Day.key(now),at:time) else { return nil }
        var result = today > now ? today : Day.add(1,to:today)
        while recurrence == "Weekdays" && [1,7].contains(Day.calendar.component(.weekday,from:result)) {
            result = Day.add(1,to:result)
        }
        return result
    }
    func progress(in items:[Item]) -> (Int,Int) {
        if !linked { return (value ?? 0,target ?? 1) }
        let tasks = items.filter { $0.kind == .reminder && $0.goal == id }
        return (tasks.filter(\.complete).count,tasks.count)
    }
    mutating func prepare(now: Date = .now) {
        title = title.trimmingCharacters(in:.whitespacesAndNewlines)
        sample = nil
        switch kind {
        case .note: date = Day.key(now)
        case .alarm: next = enabled ? nextAlarm(after:now)?.milliseconds : nil
        case .reminder: alertAt = !complete ? deadline.flatMap { $0 > now ? $0.milliseconds : nil } : nil
        default: break
        }
    }
    var problem: String? {
        if title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty { return "Enter a title." }
        if id.isEmpty || id.count > 256 || source != nil || calendarID != nil || eventKey != nil || starts != nil || ends != nil || availability != nil { return "Invalid local record." }
        if [.event,.reminder,.note].contains(kind) && Day.date(date) == nil { return "Choose a valid date." }
        for t in [time,end].compactMap({$0}) where !t.isEmpty {
            guard let d = Day.date("2026-01-15",at:t), Day.time(d) == t else { return "Invalid time." }
        }
        switch kind {
        case .event:
            if (time ?? "").isEmpty || (end ?? "") <= (time ?? "") { return "End time must follow start time." }
        case .alarm:
            if let next, !(0...253402300799000).contains(next) { return "Invalid alarm date." }
            if (time ?? "").isEmpty || !["Once","Daily","Weekdays"].contains(recurrence ?? "") { return "Invalid alarm." }
        case .goal:
            if !linked && ((target ?? 0) < 1 || (value ?? -1) < 0 || (value ?? 0) > (target ?? 0)) { return "Use a positive target and a count from zero to your target." }
        default: break
        }
        return nil
    }
}

extension Date {
    var milliseconds: Double { timeIntervalSince1970 * 1000 }
    init(milliseconds: Double) { self.init(timeIntervalSince1970: milliseconds / 1000) }
}
struct Preferences: Codable {
    var hidden:[Int] = []
    var motion = true
    var compact = false
}
struct Workspace: Codable {
    var version = 1
    var name = "Roni"
    var items:[Item] = []
    var preferences = Preferences()

    func list(_ k:Kind) -> [Item] { items.filter { $0.kind == k } }
    mutating func remove(_ item:Item) {
        items.removeAll { $0.id == item.id }
        if item.kind == .goal {
            for i in items.indices where items[i].goal == item.id { items[i].goal = nil }
        }
    }
    mutating func put(_ item:Item) {
        if let i = items.firstIndex(where: { $0.id == item.id }) {
            if item.kind != .note { items[i] = item; return }
            items.remove(at:i)
        }
        items.insert(item,at:0)
    }
    static func read(_ data:Data) throws -> Workspace {
        guard data.count <= 20_000_000 else { throw TransferError.invalid }
        let input = try JSONDecoder().decode(Workspace.self,from:data)
        guard input.version == 1, !input.name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              input.items.count <= 25000, Set(input.items.map(\.id)).count == input.items.count,
              input.items.allSatisfy({ $0.problem == nil }),
              input.preferences.hidden.allSatisfy({ (0...4).contains($0) }),
              Set(input.preferences.hidden).count < 5 else { throw TransferError.invalid }
        return input
    }
    var personal: Workspace {
        var result = self
        result.items.removeAll { $0.sample == true || $0.source != nil }
        return result
    }
    // Additive transfer. An existing phone ID always wins, even after repeated imports.
    func merging(_ incoming:Workspace, now:Date = .now) -> Workspace {
        var result = personal
        if result.items.isEmpty {
            result.name = incoming.name
            result.preferences = incoming.preferences
        }
        let ids = Set(result.items.map(\.id))
        let additions = incoming.personal.items.filter { !ids.contains($0.id) }
        for var item in additions {
            if item.kind == .alarm || item.kind == .reminder {
                if item.recurrence == "Once", let next = item.next, next <= now.milliseconds { item.on = false }
                let keepInstant = item.kind == .alarm && item.enabled && item.recurrence == "Once" && item.next != nil
                if !keepInstant { item.prepare(now:now) }
            }
            result.items.append(item)
        }
        return result
    }
    static func examples(now:Date = .now) -> Workspace {
        let day = Day.key(now)
        var items:[Item] = [
            Item(kind:.event,title:"Team standup",date:day,time:"09:00",end:"09:30",category:"Work"),
            Item(kind:.event,title:"Design review",date:day,time:"11:00",end:"12:00",category:"Work"),
            Item(kind:.event,title:"Lunch with Alex",date:day,time:"13:00",end:"14:00",category:"Personal"),
            Item(kind:.event,title:"Gym session",date:day,time:"18:30",end:"19:30",category:"Health"),
            Item(kind:.event,title:"Project planning",date:Day.key(Day.add(1,to:now)),time:"10:00",end:"11:00",category:"Work"),
            Item(kind:.reminder,title:"Send project proposal",date:day,time:"10:00",priority:"High"),
            Item(kind:.reminder,title:"Pick up groceries",date:day,time:"16:00",priority:"Medium"),
            Item(kind:.reminder,title:"Book dentist appointment",date:day,priority:"Low"),
            Item(kind:.reminder,title:"Water the plants",date:day,priority:"Low",done:true),
            Item(kind:.goal,title:"Read 24 books",mode:"Manual",value:16,target:24,icon:"Book"),
            Item(kind:.goal,title:"Run 100 km",mode:"Manual",value:42,target:100,icon:"Run"),
            Item(kind:.goal,title:"Learn Spanish",mode:"Manual",value:28,target:40,icon:"Globe"),
            Item(kind:.note,title:"Weekend ideas",date:day,body:"Hike the ridge trail, try the new coffee shop downtown.",color:"lime"),
            Item(kind:.note,title:"Project brainstorm",date:day,body:"Explore a simpler onboarding flow.",color:"violet")
        ]
        for i in items.indices { items[i].sample = true }
        return Workspace(items:items)
    }
}

enum TransferError: LocalizedError {
    case invalid
    var errorDescription: String? { "Choose a valid Dayline v1 workspace under 20 MB with at most 25,000 items." }
}
struct Focus: Codable {
    var minutes = 25
    var left = 1500
    var end:Date?
    var running:Bool { end != nil }
    func remaining(_ now:Date) -> Int { end.map { max(0,Int(ceil($0.timeIntervalSince(now)))) } ?? left }
    func display(_ now:Date) -> String {
        let t = remaining(now)
        return String(format:"%02d:%02d",t/60,t%60)
    }
    mutating func toggle(now:Date = .now) {
        if running { left = remaining(now); end = nil }
        else { end = now.addingTimeInterval(TimeInterval(left == 0 ? minutes*60 : left)) }
    }
    mutating func reset(_ duration:Int? = nil) {
        minutes = duration ?? minutes
        end = nil
        left = minutes * 60
    }
}

struct AlertPlan {
    let id: String
    let kind: String
    let title: String
    let components: DateComponents
    let repeats: Bool
    var sound = true

    static func make(_ items:[Item],timer:Focus,now:Date) -> [AlertPlan] {
        var result:[AlertPlan] = []
        func once(_ date: Date, _ id:String, _ kind:String, _ title:String) {
            guard date > now else { return }
            var parts = Day.calendar.dateComponents([.year,.month,.day,.hour,.minute,.second],from:date)
            parts.calendar = Day.calendar
            result.append(AlertPlan(id:id,kind:kind,title:title,components:parts,repeats:false))
        }
        if let end = timer.end { once(end,"focus","Focus","Session complete") }
        for x in items where x.sample != true {
            if x.kind == .reminder, !x.complete, let ms = x.alertAt {
                once(Date(milliseconds:ms),"task-"+x.id,"Reminder",x.title)
            }
        }
        return result
    }
}

enum WorkStatus:String,CaseIterable {
    case busy,tentative,away,free,elsewhere,unknown
    var scope:String { "work."+rawValue }
    var label:String {
        switch self {
        case .elsewhere: return "Working elsewhere"
        case .unknown: return "Other"
        default: return rawValue.capitalized
        }
    }
    var hex:String {
        switch self {
        case .busy: return "#ff8d95"
        case .free: return "#75e4ac"
        case .away: return "#bb9aff"
        case .tentative: return "#ffc46b"
        case .elsewhere: return "#6ed9e3"
        case .unknown: return "#83c3ff"
        }
    }
    static func resolve(_ item:Item,work:String?) -> WorkStatus? {
        guard let id=item.calendarID,item.source != nil,work==nil || work==id else {return nil}
        let title=item.title.lowercased().split(whereSeparator:{" -_".contains($0)}).joined(separator:" ")
        switch title {
        case "busy":
            if work != nil,let specific=WorkStatus(rawValue:item.availability ?? ""),specific != .unknown {return specific}
            return .busy
        case "free": return .free
        case "away","out of office","out of the office","oof","ooo","unavailable": return .away
        case "tentative": return .tentative
        case "working elsewhere","working remotely": return .elsewhere
        default: return work==nil ? nil:WorkStatus(rawValue:item.availability ?? "") ?? .unknown
        }
    }
}
