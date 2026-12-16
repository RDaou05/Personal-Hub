import Foundation

struct CalendarChoice:Identifiable,Hashable {
    let id:String
    let name:String
    let provider:String
    var label:String { name + " · " + provider }
}

enum Signal:String, Codable, CaseIterable {
    case start = "Event starts", end = "Event ends", task = "Task due", complete = "Task completed"
    case clock = "Time of day", focus = "Focus ends", manual = "Run by hand"
    var event:Bool { self == .start || self == .end }
    var timed:Bool { event || self == .task }
    var group:String {
        if event { return "Calendar" }
        switch self {
        case .task,.complete,.focus: return "Tasks & focus"
        case .clock: return "Daily & weekly"
        default: return "On demand"
        }
    }
}
enum Effect:String, Codable, CaseIterable {
    case notify = "Notification", alarm = "Alarm", reminder = "Create task", note = "Create note"
    case timer = "Start focus", shortcut = "Run Apple Shortcut", link = "Open website"
    var alert:Bool { self == .notify || self == .alarm }
    var icon:String {
        switch self {
        case .notify: "bell"
        case .alarm: "alarm"
        case .reminder: "checkmark.circle"
        case .note: "square.and.pencil"
        case .timer: "timer"
        case .shortcut: "square.stack.3d.up"
        case .link: "link"
        }
    }
}

struct Routine:Identifiable,Codable,Equatable {
    var id = UUID().uuidString
    var name:String
    var trigger:Signal
    var action:Effect
    var scope = "all"
    var offset = -15
    var clock = "09:00"
    var text = ""
    var priority = "Any"
    var days = [1,2,3,4,5,6,7]
    var minutes = 25
    var keyword = ""
    var includeTitle = false
    var allDay = false
    var enabled = true
    var sound = true
    var repeats = 3
    var eventID:String?
    var sourceID:String?
    var extraOffsets:[Int]?
    var sourceIDs:[String]?
    var tone:String?
    var targets:[String]?

    static var templates:[Routine] { [
        Routine(name:"Meeting heads-up", trigger:.start, action:.notify, scope:"work", offset:-15, clock:"09:00", text:"Get ready for your meeting"),
        Routine(name:"Join on time", trigger:.start, action:.alarm, scope:"work", offset:-2, clock:"09:00", text:"Time to join"),
        Routine(name:"Prepare a brief", trigger:.start, action:.reminder, scope:"work", offset:-60, clock:"09:00", text:"Review agenda and gather documents"),
        Routine(name:"Meeting notes", trigger:.start, action:.note, scope:"work", offset:0, clock:"09:00", text:"Attendees\n\nDecisions\n\nAction items"),
        Routine(name:"Send follow-up", trigger:.end, action:.reminder, scope:"work", offset:10, clock:"09:00", text:"Send a recap and assign next steps"),
        Routine(name:"Take a break", trigger:.end, action:.notify, scope:"work", offset:0, clock:"09:00", text:"Step away from your screen"),
        Routine(name:"Leave on time", trigger:.start, action:.alarm, scope:"all", offset:-45, clock:"09:00", text:"Time to head out"),
        Routine(name:"Tomorrow’s events", trigger:.start, action:.notify, scope:"all", offset:-1440, clock:"09:00", text:"Check tomorrow’s plans"),
        Routine(name:"Appointment prep", trigger:.start, action:.reminder, scope:"Personal", offset:-120, clock:"09:00", text:"Pack documents and check travel time"),
        Routine(name:"Pack gym kit", trigger:.start, action:.notify, scope:"Health", offset:-30, clock:"09:00", text:"Grab water and gym gear"),
        Routine(name:"Deadline warning", trigger:.task, action:.notify, scope:"all", offset:-60, clock:"09:00", text:"Task due soon"),
        Routine(name:"Urgent deadline", trigger:.task, action:.alarm, scope:"all", offset:-5, clock:"09:00", text:"High-priority task due soon", priority:"High"),
        Routine(name:"Log a win", trigger:.complete, action:.note, scope:"all", offset:0, clock:"09:00", text:"What helped?\n\nWhat comes next?"),
        Routine(name:"Next small step", trigger:.complete, action:.notify, scope:"all", offset:0, clock:"09:00", text:"Choose your next task"),
        Routine(name:"Focus debrief", trigger:.focus, action:.note, scope:"all", offset:0, clock:"09:00", text:"What moved forward?\n\nNext session"),
        Routine(name:"Stretch after focus", trigger:.focus, action:.notify, scope:"all", offset:0, clock:"09:00", text:"Stand up and stretch"),
        Routine(name:"Plan the day", trigger:.clock, action:.note, scope:"all", offset:0, clock:"08:00", text:"Top three priorities\n\nAppointments\n\nOne thing to defer", days:[2,3,4,5,6]),
        Routine(name:"Morning focus", trigger:.clock, action:.timer, scope:"all", offset:0, clock:"09:00", text:"Deep work", days:[2,3,4,5,6]),
        Routine(name:"Hydration break", trigger:.clock, action:.notify, scope:"all", offset:0, clock:"11:00", text:"Refill your water bottle"),
        Routine(name:"Lunch break", trigger:.clock, action:.alarm, scope:"all", offset:0, clock:"12:30", text:"Step away for lunch", days:[2,3,4,5,6]),
        Routine(name:"Inbox review", trigger:.clock, action:.reminder, scope:"all", offset:0, clock:"15:30", text:"Triage messages and flag replies", days:[2,3,4,5,6]),
        Routine(name:"Work shutdown", trigger:.clock, action:.notify, scope:"all", offset:0, clock:"17:30", text:"Save your work and plan tomorrow", days:[2,3,4,5,6]),
        Routine(name:"Evening journal", trigger:.clock, action:.note, scope:"all", offset:0, clock:"21:00", text:"Highlights\n\nWhat I learned\n\nTomorrow"),
        Routine(name:"Weekly review", trigger:.clock, action:.reminder, scope:"all", offset:0, clock:"16:00", text:"Review open tasks and goal progress", days:[6]),
        Routine(name:"Wind down", trigger:.clock, action:.alarm, scope:"all", offset:0, clock:"22:30", text:"Charge devices and prepare for sleep"),
        Routine(name:"Deep work", trigger:.manual, action:.timer, scope:"all", offset:0, clock:"09:00", text:"Focus for 50 minutes", minutes:50),
        Routine(name:"Quick reset", trigger:.manual, action:.timer, scope:"all", offset:0, clock:"09:00", text:"Focus for 10 minutes", minutes:10),
        Routine(name:"Decision log", trigger:.manual, action:.note, scope:"all", offset:0, clock:"09:00", text:"Context\n\nAlternatives\n\nDecision\n\nNext steps"),
        Routine(name:"Capture an errand", trigger:.manual, action:.reminder, scope:"all", offset:0, clock:"09:00", text:"Check my errands"),
        Routine(name:"Phone shortcut",trigger:.manual,action:.shortcut,text:"")
    ] }
    static func event(_ item:Item) -> Routine {
        Routine(name:"Event reminder",trigger:.start,action:.notify,scope:"event",text:"Upcoming event",allDay:item.time == nil,eventID:item.eventKey ?? item.id)
    }
    var workStatus:WorkStatus? { WorkStatus.allCases.first { $0.scope==scope } }
    var calendarIDs:[String] { sourceIDs ?? [sourceID].compactMap{$0} }
    var intervals:[Int] { Set([offset]+(extraOffsets ?? []).filter{(-43200...43200).contains($0)}).sorted() }
    static func intervalLabel(_ value:Int)->String {
        let n=abs(value)
        let amount=n%60==0 ? "\(n/60)h":"\(n)m"
        return n==0 ? "On time":amount+(value<0 ? " before":" after")
    }
    var description:String {
        var parts = [trigger.rawValue]
        if trigger.timed {
            parts.append(intervals.map(Self.intervalLabel).joined(separator:", "))
        }
        if trigger.event { parts.append(workStatus.map{"Work · "+$0.label} ?? ["event":"One event","all":"All calendars","work":"Work calendar","source":"\(calendarIDs.count) selected","local":"Dayline"][scope] ?? scope) }
        if trigger == .clock { parts.append(Day.clock(clock)) }
        if trigger != .manual && days.isEmpty {parts.append("No days selected")}
        parts.append(action.rawValue)
        return parts.joined(separator:" · ")
    }
    func accepts(_ x:Item,work:String?) -> Bool {
        guard x.sample != true, keyword.isEmpty || x.title.localizedCaseInsensitiveContains(keyword) else { return false }
        if trigger.event {
            guard x.kind == .event, allDay || !(x.time ?? "").isEmpty else { return false }
            if let workStatus {
                return work != nil && x.calendarID==work && WorkStatus.resolve(x,work:work)==workStatus
            }
            switch scope {
            case "work": return work != nil && x.calendarID == work
            case "source":
                if x.source == nil {return calendarIDs.contains("local") || calendarIDs.contains("local:"+(x.category ?? ""))}
                if let work, x.calendarID==work, WorkStatus.allCases.contains(where:{calendarIDs.contains($0.scope)}) {
                    guard let status=WorkStatus.resolve(x,work:work) else { return false }
                    return calendarIDs.contains(status.scope)
                }
                return calendarIDs.contains(x.calendarID ?? "")
            case "event": return eventID == (x.eventKey ?? x.id)
            case "local": return x.source == nil
            case "all": return true
            default: return x.source == nil && x.category == scope
            }
        }
        return x.kind == .reminder && (priority == "Any" || x.priority == priority)
    }
}
struct Run:Identifiable,Equatable {
    let routine:Routine
    let date:Date
    var key:String
    var subject:String?
    var sequence = 0
    var interval = 0
    var id:String { "flow-\(routine.id)-\(key)-\(sequence)-\(interval)" }
    var body:String {
        [routine.text.isEmpty ? routine.name:routine.text,routine.includeTitle ? subject:nil].compactMap{$0}.joined(separator:" · ")
    }
    var notification:AlertPlan {
        var parts = Day.calendar.dateComponents([.year,.month,.day,.hour,.minute,.second],from:date)
        parts.calendar = Day.calendar
        parts.timeZone = Day.calendar.timeZone
        return AlertPlan(id:id,kind:routine.action.rawValue,title:body,components:parts,repeats:false,sound:routine.action == .alarm || routine.sound)
    }
}
enum RoutinePlan {
    static func make(_ rules:[Routine],items:[Item],work:String?,timer:Focus,now:Date,pending:[Run] = []) -> [Run] {
        let cal = Day.calendar
        var runs:[String:Run] = [:]
        // Retain unconsumed runs if a refresh lands just before the next tick.
        var waiting:[String:Date] = [:]
        for run in pending.prefix(while: { $0.date <= now }) where now.timeIntervalSince(run.date) < 90 {
            waiting[run.id] = run.date
        }
        func add(_ rule:Routine,_ base:Date,_ key:String,_ subject:String? = nil) {
            guard rule.days.contains(cal.component(.weekday,from:base)) else { return }
            let intervals=rule.trigger.timed ? rule.intervals:[0]
            let count = rule.action == .alarm && (rule.trigger.timed || rule.trigger == .clock) ? max(1,min(rule.repeats,5)):1
            for (index,offset) in intervals.enumerated() {
                for i in 0..<count {
                    // A new interval takes precedence over a repeat at the same minute.
                    if index+1<intervals.count && offset+i >= intervals[index+1] { break }
                    let when=base.addingTimeInterval(Double(offset+i)*60)
                    guard when > now || !waiting.isEmpty else {continue}
                    let run=Run(routine:rule,date:when,key:key,subject:subject,sequence:i,interval:offset)
                    if when > now || waiting[run.id] == when { runs[run.id] = run }
                }
            }
        }
        for rule in rules where rule.enabled {
            switch rule.trigger {
            case .manual,.complete: break
            case .focus:
                if let end = timer.end { add(rule,end,"focus") }
            case .clock:
                for i in 0..<62 {
                    let day = Day.key(Day.add(i,to:now))
                    if let date = Day.date(day,at:rule.clock) { add(rule,date,day) }
                }
            case .start,.end,.task:
                for item in items where rule.accepts(item,work:work) {
                    if rule.trigger == .task && item.complete { continue }
                    let base:Date?
                    if rule.trigger.event && (item.time ?? "").isEmpty {
                        let start = item.starts.map { Day.key(Date(milliseconds:$0)) } ?? item.date
                        base = Day.date(start,at:rule.clock)
                    } else if rule.trigger == .end {
                        base = item.ends.map(Date.init(milliseconds:)) ?? Day.date(item.date,at:item.end)
                    } else {
                        base = item.starts.map(Date.init(milliseconds:)) ?? item.deadline
                    }
                    if let base { add(rule,base,item.eventKey ?? item.id,item.title) }
                }
            }
        }
        return runs.values.sorted { $0.date == $1.date ? $0.id < $1.id : $0.date < $1.date }
    }
}

struct AlarmOccurrence:Equatable {
    let key:String
    let date:Date
    let tone:String?
    let body:String
    init(_ item:Item,_ date:Date){
        key="i.\(item.id).\(Int(date.timeIntervalSince1970))"
        self.date=date
        tone=item.tone
        body=item.title
    }
    init(_ run:Run){
        key="r.\(run.routine.id).\(run.key).\(Int(run.date.timeIntervalSince1970)-60*run.sequence)"
        date=run.date
        tone=run.routine.tone
        body=run.body
    }
    static func queue(_ state:DeviceState,runs:[Run],now:Date)->[AlarmOccurrence] {
        var result=runs.filter{$0.routine.action == .alarm && state.routes($0.routine.targets) && $0.date > now}.map(AlarmOccurrence.init)
        for item in state.workspace.list(.alarm) where item.enabled && item.sample != true && state.routes(item.targets) {
            guard let next=item.next else {continue}
            var date=Date(milliseconds:next)
            for _ in 0..<30 {
                if date>now {result.append(AlarmOccurrence(item,date))}
                guard item.recurrence != "Once",let later=item.nextAlarm(after:max(now,date)) else {break}
                date=later
            }
        }
        return Array(result.filter{state.stops?[$0.key]==nil}.sorted{$0.date<$1.date}.prefix(30))
    }
}

extension DeviceState {
    func routes(_ targets:[String]?)->Bool { targets?.contains(calendarPublisher ?? "") ?? true }
    func destinations(_ selection:[String]?,existing:Bool)->[String] {
        selection ?? (existing ? (devices ?? [:]).keys.sorted():[calendarPublisher].compactMap{$0})
    }
    mutating func registerPhone(){
        if calendarPublisher==nil {calendarPublisher=UUID().uuidString}
        devices=(devices ?? [:]).merging([calendarPublisher!:"iPhone"]){_,new in new}
    }
    mutating func signal(_ key:String,stop:Bool=false,now:Date = .now) {
        let ms=now.milliseconds.rounded()
        stops=(stops ?? [:]).filter{ms-$0.value<172800000}
        fires=(fires ?? [:]).filter{ms-$0.value<120000}
        if stop { stops?[key]=ms }
        else if stops?[key]==nil && fires?[key]==nil {fires?[key]=ms}
    }
}
