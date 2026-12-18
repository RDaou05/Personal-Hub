import Foundation
import CryptoKit

// One independently replaceable, read-only calendar per account source.
struct CalendarFeed: Codable, Equatable {
    struct Row: Codable, Equatable {
        var eventKey,title,date,time,end:String
        var starts,ends:Double
        var availability:String?
    }
    var id,name,provider,publisher:String
    var events:[Row]

    init(_ source:CalendarChoice,items:[Item],publisher:String) {
        id=source.id; name=source.name; provider=source.provider; self.publisher=publisher
        var seen=Set<String>()
        events=items.compactMap { item -> Row? in
            guard item.calendarID==source.id,let key=item.eventKey,let date=item.date,
                  let start=item.starts,let end=item.ends,seen.insert(key+date).inserted else { return nil }
            return Row(eventKey:key,title:String(item.title.unicodeScalars.prefix(500)),date:date,
                       time:item.time ?? "",end:item.end ?? "",starts:start,ends:end,availability:item.availability)
        }.sorted { ($0.date,$0.eventKey) < ($1.date,$1.eventKey) }
    }
    var source:CalendarChoice { CalendarChoice(id:id,name:name,provider:provider) }
    var items:[Item] {
        events.map { row in
            Item(id:row.eventKey+row.date,kind:.event,title:row.title,date:row.date,
                 time:row.time.isEmpty ? nil:row.time,end:row.end.isEmpty ? nil:row.end,
                 source:name,calendarID:id,eventKey:row.eventKey,starts:row.starts,ends:row.ends,availability:row.availability)
        }
    }
}

struct DeviceState: Codable {
    var calendarAlerts:[String:[String]]?
    var calendarBanners:Bool?
    var feeds:[String:CalendarFeed]?
    var calendarPublisher:String?
    var workspace: Workspace
    var timer = Focus()
    var alerts = false
    var calendars = false
    var workCalendar:String?
    var routines:[Routine]?
    var shortcut:String?
    var taskOrder:String?
    var noteMode:String?
    var workOnly:Bool?
    var devices:[String:String]?
    var stops:[String:Double]?
    var fires:[String:Double]?
    var workRinging:Bool?
    var workColors:[String:String]?
    var calendarMode:String?
    var cloudActive:Bool?
    var cursor:SyncCursor?
}

struct SyncCursor:Codable {
    var api:String
    var revision = 0
    var base:[String:String] = [:]
}

struct SyncRequest:Encodable {
    let schema=5
    let calendarNotifications=true
    var full=false
    let revision:Int
    let changes:[String:String]
}
struct SyncReply:Decodable {
    let revision:Int
    let values:[String:String]?
}
enum SyncFailure:Error { case invalid, rejected, full, unavailable, stale }

// Keep phone storage compatible and translate the browser's Sunday-based weekday numbers.
private struct WireRule:Codable {
    var id,name,trigger,action,scope,clock,body,priority,keyword:String
    var eventID,sourceID:String?
    var extraOffsets:[Int]?
    var sourceIDs:[String]?
    var tone:String?
    var targets:[String]?
    var offset,repeats,minutes:Int
    var enabled,includeTitle,allDay,sound:Bool
    var days:[Int]
    init(_ r:Routine){
        id=r.id; name=r.name; trigger=String(describing:r.trigger); action=String(describing:r.action)
        scope=r.scope; clock=r.clock; body=r.text; priority=r.priority; keyword=r.keyword
        extraOffsets=r.extraOffsets; sourceIDs=r.sourceIDs; tone=r.tone; targets=r.targets; eventID=r.eventID; sourceID=r.sourceID
        offset=r.offset; repeats=r.repeats; minutes=r.minutes
        enabled=r.enabled; includeTitle=r.includeTitle; allDay=r.allDay; sound=r.sound
        days=r.days.map { $0-1 }
    }
    func local() throws -> Routine {
        guard let signal=Signal.allCases.first(where:{String(describing:$0)==trigger}),
              let effect=Effect.allCases.first(where:{String(describing:$0)==action}),
              (-43200...43200).contains(offset), (1...5).contains(repeats), (1...180).contains(minutes),
              extraOffsets?.allSatisfy({(-43200...43200).contains($0)}) != false,
              days.allSatisfy({(0...6).contains($0)}),
              ![Effect.link,.shortcut].contains(effect) || signal == .manual else { throw SyncFailure.invalid }
        return Routine(id:id,name:name,trigger:signal,action:effect,scope:scope,offset:offset,clock:clock,text:body,
            priority:priority,days:days.map{$0+1},minutes:minutes,keyword:keyword,includeTitle:includeTitle,
            allDay:allDay,enabled:enabled,sound:sound,repeats:repeats,eventID:eventID,sourceID:sourceID,extraOffsets:extraOffsets,sourceIDs:sourceIDs,tone:tone,targets:targets)
    }
}
private struct WireTimer:Codable {
    let minutes,left:Int
    let end:Double
}
enum SyncRecords {
    typealias Map=[String:String]
    static func encode(_ state:DeviceState) throws -> Map {
        let encoder=JSONEncoder()
        encoder.outputFormatting = [.sortedKeys,.withoutEscapingSlashes]
        func json<T:Encodable>(_ v:T) throws -> String { String(decoding:try encoder.encode(v),as:UTF8.self) }
        let prefs=state.workspace.preferences
        let timer=state.timer
        var values=try ["name":json(state.workspace.name),"motion":json(prefs.motion),"hidden":json(prefs.hidden),
                        "compact":json(prefs.compact),"work":json(state.workCalendar ?? ""),
                        "workOnly":json(state.workOnly ?? false),"calendarMode":json(state.calendarMode ?? "Month"),
                        "timer":json(WireTimer(minutes:timer.minutes,left:timer.left,end:timer.end?.milliseconds.rounded() ?? 0))]
        for (id,label) in state.devices ?? [:] { values["d:"+id]=try json(label) }
        for (id,at) in state.stops ?? [:] { values["s:"+id]=try json(at) }
        for (id,at) in state.fires ?? [:] { values["f:"+id]=try json(at) }
        if let alerts=state.calendarAlerts { values["calendarAlerts"]=try json(alerts) }
        if let colors=state.workColors { values["workColors"]=try json(colors) }
        if let code=state.shortcut { values["shortcut"]=try json(code) }
        if let order=state.taskOrder { values["taskOrder"]=try json(order) }
        if let mode=state.noteMode { values["noteMode"]=try json(mode) }
        for feed in (state.feeds ?? [:]).values { values["c:"+feed.id]=try json(feed) }
        for var item in state.workspace.personal.items {
            item.sample=nil
            values["i:"+item.id]=try json(item)
        }
        for rule in state.routines ?? [] { values["r:"+rule.id]=try json(WireRule(rule)) }
        return values
    }
    static func marks(_ values:Map) -> Map {
        values.mapValues { Data(SHA256.hash(data:Data($0.utf8))).base64EncodedString() }
    }
    static func request(_ values:Map,cursor:SyncCursor) -> SyncRequest {
        let current=marks(values)
        var changes=Map()
        for k in Set(current.keys).union(cursor.base.keys) where current[k] != cursor.base[k] {
            changes[k]=values[k] ?? "null"
        }
        return SyncRequest(revision:cursor.revision,changes:changes)
    }
    static func decode(_ values:Map,into state:DeviceState) throws -> DeviceState {
        var next=state
        next.feeds=[:]; next.devices=[:]; next.stops=[:]; next.fires=[:]
        let decoder=JSONDecoder()
        var items=[Item](),rules=[Routine]()
        for (k,raw) in values {
            let data=Data(raw.utf8)
            func read<T:Decodable>(_ type:T.Type) throws -> T { try decoder.decode(type,from:data) }
            switch k {
            case "name": next.workspace.name=try read(String.self)
            case "motion": next.workspace.preferences.motion=try read(Bool.self)
            case "hidden": next.workspace.preferences.hidden=try read([Int].self)
            case "compact": next.workspace.preferences.compact=try read(Bool.self)
            case "shortcut": next.shortcut=try read(String.self)
            case "taskOrder": next.taskOrder=try read(String.self)
            case "noteMode": next.noteMode=try read(String.self)
            case "calendarAlerts": next.calendarAlerts=try read([String:[String]].self)
            case "workColors": next.workColors=try read([String:String].self)
            case "workOnly": next.workOnly=try read(Bool.self)
            case "calendarMode": next.calendarMode=try read(String.self)
            case "work":
                let id=try read(String.self)
                next.workCalendar=id.isEmpty ? nil:id
            case "timer":
                let timer=try read(WireTimer.self)
                next.timer=Focus(minutes:timer.minutes,left:timer.left,end:timer.end>0 ? Date(milliseconds:timer.end):nil)
            default:
                if k.hasPrefix("d:"){ next.devices?[String(k.dropFirst(2))]=try read(String.self) }
                else if k.hasPrefix("s:"){ next.stops?[String(k.dropFirst(2))]=try read(Double.self) }
                else if k.hasPrefix("f:"){ next.fires?[String(k.dropFirst(2))]=try read(Double.self) }
                else if k.hasPrefix("c:"){
                    let feed=try read(CalendarFeed.self)
                    guard "c:"+feed.id==k else { throw SyncFailure.invalid }
                    next.feeds?[feed.id]=feed
                } else if k.hasPrefix("i:"){
                    let item=try read(Item.self)
                    guard "i:"+item.id==k,item.problem==nil,item.sample != true else { throw SyncFailure.invalid }
                    items.append(item)
                } else if k.hasPrefix("r:"){
                    let rule=try read(WireRule.self).local()
                    guard "r:"+rule.id==k else { throw SyncFailure.invalid }
                    rules.append(rule)
                } else { throw SyncFailure.invalid }
            }
        }
        let order=Dictionary(uniqueKeysWithValues:state.workspace.items.enumerated().map{($0.element.id,$0.offset)})
        let ids=Set(items.map(\.id))
        items.sort { (order[$0.id] ?? -1) < (order[$1.id] ?? -1) }
        next.workspace.items=items+state.workspace.items.filter { $0.sample==true && !ids.contains($0.id) }
        next.routines=rules.sorted{$0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending}
        return next
    }
    static func receive(_ values:Map,before:Map,revision:Int,api:String,current:DeviceState) throws -> DeviceState {
        let latest=try encode(current)
        let incoming=try decode(values,into:current)
        var merged=try encode(incoming)
        let cursor=SyncCursor(api:api,revision:revision,base:marks(merged))
        // Edits made during the round trip are sent immediately after this response.
        for k in Set(latest.keys).union(before.keys) where latest[k] != before[k] { merged[k]=latest[k] }
        var result=try decode(merged,into:current)
        result.cursor=cursor
        return result
    }
}

struct CalendarSnapshot {
    private var rows=[String:Item]()
    private let from,until:Double
    init(_ events:[Item],now:Date = .now){
        let day=Day.calendar.startOfDay(for:now)
        from=Day.calendar.date(byAdding:.month,value:-2,to:day)!.milliseconds
        until=Day.calendar.date(byAdding:.year,value:1,to:day)!.milliseconds
        for x in events where x.sample != true && x.kind == .event {
            let id=x.eventKey ?? x.id
            if rows[id]==nil {rows[id]=x}
        }
    }
    func changes(from old:CalendarSnapshot)->[String] {
        var result=[String]()
        for id in Set(rows.keys).union(old.rows.keys){
            switch(old.rows[id],rows[id]){
            case (nil,let x?):
                if (x.starts ?? 0)<old.until {result.append("added")}
            case (let x?,nil):
                if (x.ends ?? .infinity)>from {result.append("removed")}
            case (let a?,let b?):
                let different=a.title != b.title || a.starts != b.starts || a.ends != b.ends || a.availability != b.availability
                let local=a.eventKey==nil && (a.date != b.date || a.time != b.time || a.end != b.end || a.body != b.body || a.category != b.category)
                if different || local || (a.time ?? "").isEmpty != (b.time ?? "").isEmpty {result.append("changed")}
            default: break
            }
        }
        return result
    }
}
