import Foundation
import CryptoKit

struct DeviceState: Codable {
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
    let schema=2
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
    var offset,repeats,minutes:Int
    var enabled,includeTitle,allDay,sound:Bool
    var days:[Int]
    init(_ r:Routine){
        id=r.id; name=r.name; trigger=String(describing:r.trigger); action=String(describing:r.action)
        scope=r.scope; clock=r.clock; body=r.text; priority=r.priority; keyword=r.keyword
        eventID=r.eventID; sourceID=r.sourceID
        offset=r.offset; repeats=r.repeats; minutes=r.minutes
        enabled=r.enabled; includeTitle=r.includeTitle; allDay=r.allDay; sound=r.sound
        days=r.days.map { $0-1 }
    }
    func local() throws -> Routine {
        guard let signal=Signal.allCases.first(where:{String(describing:$0)==trigger}),
              let effect=Effect.allCases.first(where:{String(describing:$0)==action}),
              (-43200...43200).contains(offset), (1...5).contains(repeats), (1...180).contains(minutes),
              days.allSatisfy({(0...6).contains($0)}),
              ![Effect.link,.shortcut].contains(effect) || signal == .manual else { throw SyncFailure.invalid }
        return Routine(id:id,name:name,trigger:signal,action:effect,scope:scope,offset:offset,clock:clock,text:body,
            priority:priority,days:days.map{$0+1},minutes:minutes,keyword:keyword,includeTitle:includeTitle,
            allDay:allDay,enabled:enabled,sound:sound,repeats:repeats,eventID:eventID,sourceID:sourceID)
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
        if let code=state.shortcut { values["shortcut"]=try json(code) }
        if let order=state.taskOrder { values["taskOrder"]=try json(order) }
        if let mode=state.noteMode { values["noteMode"]=try json(mode) }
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
            case "workOnly": next.workOnly=try read(Bool.self)
            case "calendarMode": next.calendarMode=try read(String.self)
            case "work":
                let id=try read(String.self)
                next.workCalendar=id.isEmpty ? nil:id
            case "timer":
                let timer=try read(WireTimer.self)
                next.timer=Focus(minutes:timer.minutes,left:timer.left,end:timer.end>0 ? Date(milliseconds:timer.end):nil)
            default:
                if k.hasPrefix("i:"){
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
