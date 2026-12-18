import Foundation

var count = 0
func check(_ condition:Bool,_ description:String) {
    if !condition { fatalError("FAIL: "+description) }
    count += 1
    print("PASS: "+description)
}
let file = try Data(contentsOf: URL(fileURLWithPath:CommandLine.arguments[1]))
let input = try Workspace.read(file)
check(input.items.count == 8 && !input.items.contains { $0.sample == true || $0.source != nil }, "browser transfer excludes samples and external events")
let now = Day.date("2026-12-15",at:"12:00")!
var phone = Workspace.examples(now:now).merging(input,now:now)
check(phone.name == "Test" && phone.preferences.compact && phone.preferences.hidden == [4] && !phone.preferences.motion, "first import copies profile and preferences")
check(phone.list(.note).first?.body == "First\nCafé ☕️" && phone.list(.note).first?.pinned == true, "notes and pins survive transfer")
check(phone.list(.event).first?.end == "12:00", "event times decode")
let manual = phone.list(.goal)[0]
let linked = phone.list(.goal)[1]
check(manual.progress(in:phone.items) == (5,12), "desktop numeric strings")
check(linked.progress(in:phone.items) == (1,2), "linked goal progress")
var task = phone.list(.reminder)[0]
task.done = true
phone.put(task)
check(linked.progress(in:phone.items) == (2,2), "completion updates a linked goal")
let merged = phone.merging(input,now:now)
check(merged.items.count == 8 && merged.list(.reminder)[0].complete, "repeat import keeps phone changes")
let restored = try Workspace.read(JSONEncoder().encode(merged))
check(restored.items == merged.items, "round-trip persistence")
phone.remove(linked)
check(phone.list(.reminder).allSatisfy { $0.goal == nil },"goal removal preserves tasks and clears links")
var invalid = input
invalid.items.append(input.items[0])
check((try? Workspace.read(JSONEncoder().encode(invalid))) == nil,"reject duplicate IDs")
invalid = input
invalid.items[0].date = "2026-02-30"
check((try? Workspace.read(JSONEncoder().encode(invalid))) == nil,"reject invalid dates")
check(!phone.list(.alarm)[1].enabled,"expired one-time alarms stay off")
let friday = Day.date("2026-03-06",at:"10:00")!
let monday = phone.list(.alarm)[0].nextAlarm(after:friday)!
check(Day.key(monday) == "2026-03-09" && Day.time(monday) == "07:30","weekday scheduling across DST")
let week = Day.week(Day.date("2027-01-03")!)
check(Day.key(week[0]) == "2026-12-28" && Day.key(week[6]) == "2027-01-03","week navigation across years")
var timer = Focus()
timer.toggle(now:now)
check(timer.display(now.addingTimeInterval(61)) == "23:59","elapsed focus time")
timer.toggle(now:now.addingTimeInterval(61))
check(timer.display(now.addingTimeInterval(80)) == "23:59","pause")
timer.toggle(now:now.addingTimeInterval(90))
check(timer.display(now.addingTimeInterval(95)) == "23:54","resume")
var reminder = Item(kind:.reminder,title:"Pickup",date:"2026-12-16",time:"14:45")
reminder.prepare(now:now)
let requests = AlertPlan.make(phone.items+[reminder],timer:timer,now:now)
check(requests.count == 2 && Set(requests.map(\.id)).count == 2, "only focus and reminder use notifications")
check(!requests.contains{$0.kind=="Alarm"},"alarms never use ordinary notifications")
timer.reset(45)
check(!timer.running && timer.display(now) == "45:00","duration reset")
check(AlertPlan.make(Workspace.examples(now:now).items,timer:timer,now:now).isEmpty,"examples do not alert")

let start = Day.date("2026-12-16",at:"10:30")!
let shared = Item(id:"copy1",kind:.event,title:"Private review",date:"2026-12-16",time:"10:30",end:"11:00",
                  source:"Work",calendarID:"work-id",eventKey:"occ1",starts:start.milliseconds,ends:start.addingTimeInterval(1800).milliseconds)
func plan(_ rules:[Routine],_ items:[Item] = [shared],work:String? = "work-id",after:Date = now) -> [Run] {
    RoutinePlan.make(rules,items:items,work:work,timer:Focus(),now:after)
}
var head = Routine.templates[0]
let alarm = Routine.templates[1]
check(Routine.templates.count == 30,"template catalog")
check(plan([head],work:nil).isEmpty && plan([head],work:"other").isEmpty,"no implicit work calendar")
check(plan([head])[0].date == start.addingTimeInterval(-900),"work meeting lead time")
check(!plan([head])[0].notification.title.contains("Private"),"titles excluded by default")
head.includeTitle = true
head.keyword = "REVIEW"
check(plan([head])[0].notification.title.contains("Private review"),"matching and title opt-in")
let events = plan([head,alarm])
check(events.count == 4 && Set(events.map(\.id)).count == 4,"stacked rules and repeated alarm identifiers")
check(events.map(\.date) == [-15,-2,-1,0].map { start.addingTimeInterval(Double($0)*60) },"alarm spacing")
var moved = shared
moved.starts = start.addingTimeInterval(3600).milliseconds
check(plan([head],[moved])[0].id == events[0].id && plan([head],[moved])[0].date == start.addingTimeInterval(2700),"rescheduled event replaces notification")
check(plan([head],[]).isEmpty && plan([head],after:start).isEmpty,"cancelled or past event suppressed")
var another = shared
another.id = "copy2"
check(plan([head],[shared,another]).count == 1,"multi-day segments deduplicated")
another.eventKey = "occ2"
check(plan([head],[shared,another]).count == 2,"recurring meetings retain separate triggers")
let one = Routine.event(shared)
check(plan([one],[shared,another]).count == 1,"this occurrence only")
var allDay = shared
allDay.time = nil
check(plan([head],[allDay]).isEmpty,"all-day events excluded by default")
head.allDay = true
check(Day.time(plan([head],[allDay])[0].date) == "08:45","all-day custom anchor")
head.days = [2]
check(plan([head]).isEmpty,"weekday filters")
let clock = Routine(name:"Routine",trigger:.clock,action:.notify,clock:"08:15",days:[2,3,4,5,6])
check(plan([clock],after:friday)[0].date == Day.date("2026-03-09",at:"08:15"),"weekday clock across DST")
var taskRule = Routine(name:"Deadline",trigger:.task,action:.notify,offset:-120,priority:"High")
reminder.priority = "High"
check(Day.time(plan([taskRule],[reminder])[0].date) == "12:45","two-hour task warning")
reminder.done = true
check(plan([taskRule],[reminder]).isEmpty,"completed task drops warning")
let restoredRules = try JSONDecoder().decode([Routine].self,from:JSONEncoder().encode([head,alarm,one]))
check(restoredRules == [head,alarm,one],"workflow settings survive relaunch")
check(Workspace(items:[shared]).personal.items.isEmpty,"no calendar metadata in backups")
head = events[0].routine
let atTick = events[0].date.addingTimeInterval(0.4)
let waiting = RoutinePlan.make([head,alarm],items:[shared],work:"work-id",timer:Focus(),now:atTick,pending:events)
check(waiting.first?.date == events[0].date,"calendar refresh before tick keeps a due alert")
check(RoutinePlan.make([head,alarm],items:[],work:"work-id",timer:Focus(),now:atTick,pending:events).isEmpty,"cancelled event drops even a pending alert")
check(RoutinePlan.make([head,alarm],items:[shared],work:"work-id",timer:Focus(),now:atTick,pending:Array(events.dropFirst())).count == 3,"consumed alert stays consumed")

let wire=try JSONDecoder().decode([String:String].self,from:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[2])))
let blank=DeviceState(workspace:Workspace())
let synced=try SyncRecords.receive(wire,before:SyncRecords.encode(blank),revision:7,api:"demo",current:blank)
check(synced.workspace.items.count==5 && synced.routines?.count==30,"desktop items and every workflow template arrive together")
check(synced.workspace.list(.goal)[0].value==2 && synced.workspace.list(.alarm)[0].recurrence=="Daily","numeric goals and alarm repeat settings")
check(synced.workCalendar==String(repeating:"a",count:64) && synced.workOnly==true && synced.calendarMode=="Agenda","portable calendar preferences")
check(!synced.alerts && !synced.calendars && !wire.values.joined().contains("Not in sync"),"permissions, examples and unselected events stay local")
check(synced.routines?.first(where:{$0.name=="Weekly review"})?.days==[6],"Friday retains its weekday across platforms")
check(synced.timer.end?.milliseconds==1800000000000 && synced.workspace.preferences.compact,"focus and layout sync")
check(synced.workspace.name=="Test" && synced.noteMode=="List" && synced.taskOrder=="Priority" && synced.shortcut=="Mod+Shift+K","profile and desktop settings arrive together")
let encoded=try SyncRecords.encode(synced)
let feed=synced.feeds![synced.workCalendar!]!
check(feed.items.first?.title=="Synced meeting" && feed.items.first?.source=="Work","desktop feed arrives as read-only events without calendar access")
check(feed.items.first?.calendarID==synced.workCalendar && !synced.calendars,"remote work filter requires no local permission")
check(CalendarFeed(feed.source,items:feed.items,publisher:feed.publisher)==feed,"iPhone calendar round trip")
let removedFeed=try SyncRecords.receive(wire.filter{!$0.key.hasPrefix("c:")},before:encoded,revision:8,api:"demo",current:synced)
check(removedFeed.feeds?.isEmpty==true && removedFeed.workspace.items.count==5,"cloud calendar removal leaves personal items intact")
let clean=SyncRecords.request(encoded,cursor:synced.cursor!)
check(clean.changes.isEmpty,"sync does not echo received changes")
var editing=synced
editing.workspace.items.removeAll{$0.id=="t1"}
editing.workspace.put(Item(id:"n1",kind:.note,title:"Typing",date:"2026-12-16"))
let raced=try SyncRecords.receive(wire,before:encoded,revision:8,api:"demo",current:editing)
let retry=try SyncRecords.request(SyncRecords.encode(raced),cursor:raced.cursor!)
check(retry.changes.count==2 && retry.changes["i:t1"]=="null" && retry.changes["i:n1"]!.contains("Typing"),"in-flight edits and deletes remain queued")
let offline=try JSONDecoder().decode(DeviceState.self,from:JSONEncoder().encode(raced))
let resumed=try SyncRecords.request(SyncRecords.encode(offline),cursor:offline.cursor!)
check(retry.changes==resumed.changes,"offline changes survive relaunch")
let oldState=try JSONDecoder().decode(DeviceState.self,from:JSONEncoder().encode(blank))
check(oldState.cloudActive==nil && oldState.cursor==nil,"existing local workspaces remain unpaired")
let ask=DaylineRequest.fallback
for phrase in ["On Dayline, set a task for 5 PM to clean dishes.", "In Day Line set a task for 5 p.m. to clean dishes", "Set a task to clean dishes at 5 PM in Dayline", "Remind me at 5 PM to clean dishes"] {
    let plan=ask(phrase)
    check(plan?.action == .reminder && plan?.title=="clean dishes" && plan?.start.map(Day.time)=="17:00","task and time: "+phrase)
}
for answer in ["clean dishes at 5 PM","for 5 PM to clean dishes","5 PM to clean dishes"] {
    let plan=DaylineRequest.task(answer,allowAnswer:true)
    check(plan?.title=="clean dishes" && plan?.start.map(Day.time)=="17:00","task reply: "+answer)
}
check(DaylineRequest.task("5 PM",allowAnswer:true)==nil,"ask again for missing title")
check(DaylineRequest.task("buy a gift for Sam at 5 PM",allowAnswer:true)?.title=="buy a gift for Sam","keep title prepositions")
check(ask("On Dayline, don't set a task for 5pm to clean dishes")==nil,"reject negated task")
check(ask("Block off Friday at 2 PM for a half hour to plan the trip")?.number==30,"flexible event duration")
check(ask("give me 20 minutes to focus")?.number==20,"freeform focus")
check(ask("Remind me in 20 minutes to call Mom")?.title=="call Mom","relative reminder title")
check(ask("Remind me in 20 minutes to call Mom")?.start != nil,"relative reminder time")
check(ask("Schedule lunch tomorrow at noon for 45 minutes")?.number==45,"noon event")
check(ask("log 3 for my reading goal")?.action == .addProgress,"goal increment")
check(ask("set the target of my steps goal to 50")?.title=="steps","change goal target")
check(ask("jot down call Sam tomorrow")?.title=="call Sam tomorrow","note preserves date")
check(ask("don't schedule lunch tomorrow")==nil,"reject negative request")
check(synced.workColors?["tentative"]=="#123abc" && feed.items.first?.availability=="tentative","work palette and availability travel together")
var workBlock=shared
workBlock.title="Out of Office"
workBlock.availability="busy"
check(WorkStatus.resolve(workBlock,work:"work-id") == .away,"exact Outlook status overrides generic busy")
let busyRules=[30,5].map { minutes in
    var rule=Routine.templates[1]
    rule.id="busy-\(minutes)"
    rule.scope="work.busy"
    rule.repeats=1
    rule.offset = -minutes
    return rule
}
check(plan(busyRules,[workBlock]).isEmpty,"away stays silent")
workBlock.title="Busy"
check(plan(busyRules,[workBlock]).map(\.date)==[-1800,-300].map{start.addingTimeInterval(Double($0))},"two alarms for a busy block")
workBlock.availability="tentative"
check(plan(busyRules,[workBlock]).isEmpty,"status change drops alarms")
check(ask("Hey Siri, ask Dayline to take a note to wash the dishes")?.title=="wash the dishes","Siri note example")
var routed=DeviceState(workspace:Workspace(name:"Test"))
routed.registerPhone()
let here=routed.calendarPublisher!
let otherDevice=UUID().uuidString
routed.devices?[otherDevice]="Mac"
check(routed.destinations(nil,existing:false)==[here],"creation selects only this phone")
var clockAlarm=Item.draft(.alarm,day:now)
clockAlarm.title="Morning"
clockAlarm.recurrence="Weekdays"
clockAlarm.targets=[otherDevice]
clockAlarm.prepare(now:now)
routed.workspace.put(clockAlarm)
check(AlarmOccurrence.queue(routed,runs:[],now:now).isEmpty,"Mac-only alarm is silent on phone")
routed.routines=busyRules
routed.routines?[0].targets=[otherDevice]
let reloaded=try SyncRecords.decode(SyncRecords.encode(routed),into:routed)
check(reloaded.workspace.items.first?.targets==[otherDevice] && reloaded.routines?.contains{$0.targets==[otherDevice]}==true,"alarm and workflow targets survive editing on phone")
clockAlarm.targets=[otherDevice,here]
routed.workspace.put(clockAlarm)
let queue=AlarmOccurrence.queue(routed,runs:[],now:now)
check(queue.count==30 && queue.allSatisfy{!Day.calendar.isDateInWeekend($0.date)},"upcoming system alarms skip weekends")
routed.signal(queue[0].key,stop:true,now:now)
check(AlarmOccurrence.queue(routed,runs:[],now:now).first?.key==queue[1].key,"remote stop leaves next occurrence intact")
let bursts=plan([alarm]).map(AlarmOccurrence.init)
check(Set(bursts.map(\.key)).count==1,"dismissal covers all repeats of the same workflow alarm")
check(synced.workspace.list(.alarm).first?.tone=="Dayline17" && synced.routines?.first(where:{$0.action == .alarm})?.tone=="Dayline49","ringtone selection survives desktop sync")
clockAlarm.tone="Dayline20"
routed.workspace.put(clockAlarm)
check(AlarmOccurrence.queue(routed,runs:[],now:now).first?.tone=="Dayline20","alarm queue uses the selected ringtone")
var multi=alarm
multi.scope="source"
multi.sourceID="work-id"
multi.sourceIDs=["work-id","other"]
multi.offset = -10
multi.extraOffsets=[-5,10]
multi.tone="Dayline50-max"
multi.repeats=1
let intervals=plan([multi])
check(intervals.map(\.date)==[-600.0,-300,600].map{start.addingTimeInterval($0)},"independent before and after intervals")
check(Set(intervals.map{AlarmOccurrence($0).key}).count==3,"intervals dismiss independently")
var alternate=shared
alternate.calendarID="other"
check(plan([multi],[alternate]).count==3,"secondary calendar included")
alternate.calendarID="unselected"
check(plan([multi],[alternate]).isEmpty,"unselected calendar ignored")
multi.extraOffsets=[-8]
multi.repeats=3
check(plan([multi]).map(\.sequence)==[0,1,0,1,2],"overlap gives priority to next interval")
multi.days=[]
check(plan([multi]).isEmpty,"clearing weekdays prevents all runs")
routed.routines=[multi]
var combined=busyRules[0]
combined.scope="source"
combined.sourceID="work.busy"
combined.sourceIDs=["work.busy","work.tentative","social"]
check(plan([combined],[workBlock]).count==1,"tentative matches combined work statuses")
var block=workBlock
block.availability="free"
check(plan([combined],[block]).isEmpty,"unselected work status is excluded")
block.calendarID="social"
check(plan([combined],[block]).count==1,"other selected calendars are independent of work status")
block.calendarID="unselected"
block.availability="busy"
check(plan([combined],[block]).isEmpty,"work status is scoped to work calendar")
let syncedIntervals=try SyncRecords.decode(SyncRecords.encode(routed),into:routed)
check(syncedIntervals.routines==[multi],"sync preserves calendar list, zero days, intervals and sound volume")
let priorEvents=CalendarSnapshot([shared,shared],now:now)
let emptyEvents=CalendarSnapshot([],now:now)
check(priorEvents.changes(from:emptyEvents)==["added"],"one alert for repeated calendar rows")
check(emptyEvents.changes(from:priorEvents)==["removed"],"one alert when event disappears")
check(CalendarSnapshot([workBlock],now:now).changes(from:priorEvents)==["changed"],"availability or title change detected")
routed.calendarAlerts=["dayline":["changed","added"]]
routed.calendarBanners=true
let prefsCopy=try SyncRecords.decode(SyncRecords.encode(routed),into:DeviceState(workspace:Workspace()))
check(prefsCopy.calendarAlerts==routed.calendarAlerts && prefsCopy.calendarBanners==nil,"sync filters but keep system opt-in on this device")
print("\(count) phone model checks passed")
