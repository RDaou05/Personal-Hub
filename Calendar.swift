import EventKit
import Foundation
import CryptoKit

func opaque(_ key:String) -> String {
    SHA256.hash(data:Data(key.utf8)).map { String(format:"%02x",$0) }.joined()
}

let store = EKEventStore()
let permission = DispatchSemaphore(value: 0)
if CommandLine.arguments.contains("--authorized-only") {
    permission.signal()
} else if #available(macOS 14, *) {
    store.requestFullAccessToEvents { _, _ in permission.signal() }
} else {
    store.requestAccess(to: .event) { _, _ in permission.signal() }
}
guard permission.wait(timeout: .now() + 75) == .success,
      EKEventStore.authorizationStatus(for: .event).rawValue == 3 else {
    print("{\"denied\":true}")
    exit(0)
}
let calendar = Calendar.current
let now = calendar.startOfDay(for: Date())
let start = calendar.date(byAdding: .month, value: -2, to: now)!
let end = calendar.date(byAdding: .year, value: 1, to: now)!
let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
let date = DateFormatter()
date.locale = Locale(identifier: "en_US_POSIX")
date.dateFormat = "yyyy-MM-dd"
let time = DateFormatter()
time.locale = date.locale
time.dateFormat = "HH:mm"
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
let calendars = available.map { c in
    ["id":sourceKey(c),"name":c.title,"provider":c.source.title]
}
var rows = [[String:Any]]()
for event in store.events(matching: predicate) where event.status != .canceled {
    let availability:String
    switch event.availability {
    case .busy: availability="busy"
    case .free: availability="free"
    case .tentative: availability="tentative"
    case .unavailable: availability="away"
    default: availability="unknown"
    }
    let calendarID = sourceKey(event.calendar)
    let occurrence = event.hasRecurrenceRules || event.isDetached ? (event.occurrenceDate ?? event.startDate).timeIntervalSince1970 : 0
    let old = opaque("\(opaque(event.calendar.calendarIdentifier))|\(event.eventIdentifier ?? event.calendarItemIdentifier)|\(occurrence)")
    let external = event.calendarItemExternalIdentifier ?? event.eventIdentifier ?? event.calendarItemIdentifier
    let eventKey = opaque("\(calendarID)|\(external)|\(occurrence)")
    aliases[old] = eventKey
    var day = max(start, calendar.startOfDay(for: event.startDate))
    repeat {
        let next = calendar.date(byAdding: .day, value: 1, to: day)!
        rows.append(["title":event.title ?? "Busy", "date":date.string(from: day),
                     "time":event.isAllDay ? "" : time.string(from: max(event.startDate, day)),
                     "end":event.isAllDay || event.endDate >= next ? "" : time.string(from: event.endDate),
                     "source":event.calendar.title, "kind":"Event","availability":availability,"calendarID":calendarID,"eventKey":eventKey,
                     "starts":event.startDate.timeIntervalSince1970*1000,"ends":event.endDate.timeIntervalSince1970*1000])
        day = next
    } while day < event.endDate && day < end
}
let data = try JSONSerialization.data(withJSONObject: ["events":rows,"calendars":calendars,"aliases":aliases])
FileHandle.standardOutput.write(data)
