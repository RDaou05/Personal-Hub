import SwiftUI

struct WorkCalendar: View {
    @EnvironmentObject var store:Store
    @State private var confirm = false
    @State private var removing:CalendarChoice?
    var body:some View {
        Form {
            Section("Share from work") {
                Label("Teams & Outlook",systemImage:"calendar.badge.plus").font(.headline)
                Text("Share your work calendar with your personal email in Outlook, using the sharing options your employer allows. Accept the invitation in your personal mailbox.")
                Text("Check that the shared calendar appears in Apple Calendar on this device. If the invitation includes a private ICS subscription link, you can use Calendars → Add Calendar → Add Subscription Calendar in Apple Calendar. Keep that link private.")
                Text("A file import is a snapshot. Subscriptions can lag behind changes. Dayline sees only the details your organization shares.")
                    .foregroundStyle(.secondary)
            }.font(.subheadline)
            Section {
                NavigationLink("Calendar notifications"){CalendarNotificationSettings(delivery:store.calendarDelivery)}
                NavigationLink("Colors & alarms") { WorkPreferences() }
                LabeledContent("Calendar access",value:store.calendarStatus)
                if !store.sources.isEmpty {
                    Picker("Work calendar",selection:Binding(get:{store.work?.id ?? ""},set:{ id in
                        store.change { $0.workCalendar = id.isEmpty ? nil:id }
                    })) {
                        Text("Select a calendar").tag("")
                        ForEach(store.sources) { source in
                            Text(source.label).tag(source.id)
                        }
                    }.pickerStyle(.navigationLink)
                    if store.device.workCalendar != nil && store.work == nil {
                        Text("Your previous selection is unavailable. Select it again once it appears in Apple Calendar.").foregroundStyle(Color.apricot)
                    }
                    if let work = store.work {
                        let count = Set(store.events.filter { $0.calendarID == work.id }.compactMap(\.eventKey)).count
                        LabeledContent("Work events in range",value:"\(count)")
                    }
                }
                if store.device.calendars {
                    Button("Refresh events") { store.refreshCalendars() }
                    Button("Stop local reads",role:.destructive) { store.disableCalendars() }
                } else {
                    Button("Read iPhone calendars") { confirm = true }
                }
            } footer: {
                Text("Your selection targets Work workflows. Use Work only in Calendar to check your selection. Dayline only reads. Open the app to refresh events and reschedule alerts after changes.")
            }
            Section {
                if store.sources.isEmpty { Text("Read calendars above or sync one from another device.") }
                ForEach(store.sources) { source in
                    let feed=store.activeFeeds[source.id]
                    VStack(alignment:.leading,spacing:5) {
                        Text(source.label)
                        if let feed {
                            Text(feed.publisher == store.device.calendarPublisher ? (store.device.calendars ? "From this iPhone":"Local reads stopped"):"From another device").font(.caption).foregroundStyle(.secondary)
                            Button("Remove cloud copy",role:.destructive) { removing=source }
                        } else {
                            Button("Sync calendar") { store.shareCalendar(source,enabled:true) }
                        }
                    }.disabled(store.device.cloudActive != true)
                }
            } header:{ Text("Calendar sync") } footer:{
                Text("Sync calendar names, providers, event titles and times to your Dayline account. Share only calendars you’re allowed to copy. Stopping local reads keeps the latest cloud copy.")
            }
            .confirmationDialog("Remove this calendar from Dayline on every device? The original calendar stays intact.",isPresented:Binding(get:{removing != nil},set:{if !$0 {removing=nil}}),presenting:removing){ source in
                Button("Remove cloud copy",role:.destructive){store.shareCalendar(source,enabled:false)}
            }
            NavigationLink("Configure workflows") { Workflows() }
        }.navigationTitle("Work calendar").navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("iOS requires full calendar access. Dayline reads all event calendars and never writes to them.",isPresented:$confirm,titleVisibility:.visible) {
            Button("Continue") { Task { await store.enableCalendars() } }
        }
    }
}

struct Workflows:View {
    @EnvironmentObject private var store:Store
    @Environment(\.openURL) private var openURL
    @State private var editing:Routine?
    @State private var query = ""
    @State private var tab = "My workflows"
    @State private var pending:Routine?
    func launch(_ rule:Routine) {
        guard rule.trigger == .manual && rule.enabled else { return }
        if rule.action == .link {
            guard let url=URL(string:rule.text),url.scheme=="https",url.host != nil,url.user==nil,url.password==nil else { return }
            openURL(url)
        } else if rule.action == .shortcut {
            var url = URLComponents(string:"shortcuts://run-shortcut")
            url?.queryItems = [URLQueryItem(name:"name",value:rule.text)]
            if let link = url?.url { openURL(link) { ok in if !ok { store.report("Shortcuts could not open.") } } }
        } else {
            store.perform([Run(routine:rule,date:.now,key:"manual")])
        }
    }
    var body:some View {
        List {
            Section {
                NavigationLink { WorkCalendar() } label: {
                    Label(store.work?.name ?? "Set up work calendar",systemImage:"calendar.badge.checkmark")
                }
                if store.device.alerts { LabeledContent("Notifications",value:store.notificationStatus) }
                else {
                    Button { Task { await store.enableAlerts() } } label: { Label("Enable notifications",systemImage:"bell") }
                }
            } footer: {
                Text("Alerts work inside Dayline. Enable notifications to receive scheduled alerts outside the app. Device sync shares saved workflows. Permissions stay on this device.")
            }
            Picker("View",selection:$tab) {
                ForEach(["My workflows","Templates","Upcoming"],id:\.self) { Text($0) }
            }.pickerStyle(.segmented).listRowBackground(Color.clear).listRowInsets(EdgeInsets())
            if tab == "Templates" {
                let templates = Routine.templates.filter { query.isEmpty || ($0.name+" "+$0.description).localizedCaseInsensitiveContains(query) }
                ForEach(["Calendar","Tasks & focus","Daily & weekly","On demand"],id:\.self) { category in
                    let choices = templates.filter { $0.trigger.group == category }
                    if !choices.isEmpty {
                        Section(category) {
                            ForEach(choices,id:\.name) { rule in
                                Button { editing = rule } label: { WorkflowLabel(rule:rule,accessory:"plus") }
                            }
                        }
                    }
                }
                if templates.isEmpty { Text("No matching templates") }
            } else if tab == "Upcoming" {
                Section("Next planned runs") {
                    if store.planned.isEmpty { Text("No upcoming runs. Check your calendar source, schedule and filters.").foregroundStyle(.secondary) }
                    ForEach(store.planned.prefix(30)) { run in
                        VStack(alignment:.leading,spacing:5) {
                            Text(run.routine.name).font(.headline)
                            Text(run.date,format:.dateTime.weekday(.abbreviated).month().day().hour().minute())
                                .foregroundStyle(Color.lime).font(.subheadline)
                            Text(run.body).foregroundStyle(.secondary).font(.caption)
                        }
                    }
                }
            } else {
                if store.routines.isEmpty {
                    Section {
                        Text("Build a routine").font(.title2.weight(.semibold))
                        Text("Get a heads-up before meetings, plan a focus session or create a follow-up task. Choose a template to customize it before saving.")
                            .foregroundStyle(.secondary)
                        Button("Explore \(Routine.templates.count) templates") { tab = "Templates" }
                    }
                }
                ForEach(store.routines.filter { query.isEmpty || $0.name.localizedCaseInsensitiveContains(query) }) { rule in
                    HStack {
                        Button { editing = rule } label: { WorkflowLabel(rule:rule) }.buttonStyle(.plain)
                        if rule.trigger == .manual {
                            Button { pending = rule } label: { Image(systemName:"play.fill").frame(width:40,height:44) }
                                .buttonStyle(.borderless).disabled(!rule.enabled).accessibilityLabel("Run "+rule.name)
                        } else {
                            Toggle("Enabled",isOn:Binding(get:{rule.enabled},set:{ on in
                                var copy = rule
                                copy.enabled = on
                                store.saveRoutine(copy)
                            })).labelsHidden()
                        }
                    }
                }
                if !store.routines.isEmpty { Button("Browse templates") { tab = "Templates" } }
            }
        }
        .refreshable { await store.refreshWorkspace() }
        .navigationTitle("Workflows").searchable(text:$query,prompt:"Search workflows and templates")
        .toolbar { Button("Create workflow",systemImage:"plus") { editing = Routine(name:"",trigger:.start,action:.notify,repeats:1) } }
        .sheet(item:$editing) { rule in RoutineEditor(rule:rule) { query = ""; tab = "My workflows" } }
        .confirmationDialog("Run \(pending?.name ?? "")?",isPresented:Binding(get:{pending != nil},set:{if !$0 { pending = nil }}),titleVisibility:.visible,presenting:pending) { rule in
            Button(rule.action == .shortcut ? "Run shortcut “\(rule.text)”":rule.action == .link ? "Open "+rule.text:"Run now") { launch(rule) }
        }
    }
}
struct WorkflowLabel:View {
    let rule:Routine
    var accessory:String?
    var body:some View {
        HStack(spacing:12) {
            Image(systemName:rule.action.icon).foregroundStyle(Color.lime).frame(width:23)
            VStack(alignment:.leading,spacing:4) {
                Text(rule.name).font(.body.weight(.medium)).foregroundStyle(.white)
                Text(rule.description).font(.caption).foregroundStyle(Color.muted)
            }
            Spacer()
            if let accessory { Image(systemName:accessory).font(.footnote) }
        }.padding(.vertical,4).contentShape(Rectangle())
    }
}

private struct IntervalDraft:Identifiable {
    let id=UUID()
    var hours:Bool
    var after:Bool
    var amount:String
    init(_ offset:Int) {
        hours=offset != 0 && offset % 60 == 0
        after=offset > 0
        amount=String(abs(offset)/(hours ? 60:1))
    }
    var value:Int? {
        guard let n=Int(amount),(0...(hours ? 720:43200)).contains(n) else {return nil}
        return n*(hours ? 60:1)*(after ? 1:-1)
    }
}
private struct IntervalFields:View {
    @Binding var rows:[IntervalDraft]
    var body:some View {
        ForEach($rows){ $row in
            HStack(spacing:4){
                TextField("0",text:$row.amount).keyboardType(.numberPad).frame(minWidth:38)
                    .accessibilityLabel("Interval")
                Picker("Unit",selection:$row.hours) {
                    Text("Min").tag(false)
                    Text("Hours").tag(true)
                }.labelsHidden()
                Picker("Direction",selection:$row.after) {
                    Text("Before").tag(false)
                    Text("After").tag(true)
                }.labelsHidden()
                if rows.count>1 {
                    Button(role:.destructive) {
                        let id=row.id
                        rows.removeAll{$0.id==id}
                    } label:{ Image(systemName:"minus.circle").frame(width:32,height:40) }
                    .buttonStyle(.borderless).accessibilityLabel("Remove interval")
                }
            }
        }
        Button("Add interval",systemImage:"plus.circle"){
            let values=rows.compactMap(\.value)
            var minutes=[-5,-10,-15,-30,-60,0,5].first{!values.contains($0)} ?? -1
            while values.contains(minutes) {minutes -= 1}
            rows.append(IntervalDraft(minutes))
        }
        ScrollView(.horizontal) {
            HStack {
                ForEach([0,5,10,15,30,60,120,1440],id:\.self) { n in
                    Button(n == 0 ? "On time":n < 60 ? "\(n)m":"\(n/60)h") {
                        if !rows.isEmpty {rows[rows.count-1]=IntervalDraft(-n)}
                    }.buttonStyle(.bordered)
                }
            }
        }.scrollIndicators(.hidden)
        let values=rows.compactMap(\.value)
        if values.count != rows.count || Set(values).count != rows.count {
            Text("Choose different intervals up to 30 days.").font(.footnote).foregroundStyle(.orange)
        } else {
            Text("Presets set the last interval. Each interval runs independently.").font(.footnote).foregroundStyle(.secondary)
        }
    }
}


struct RoutineEditor:View {
    @EnvironmentObject private var store:Store
    @Environment(\.dismiss) var dismiss
    @State var rule:Routine
    var onSave:()->Void = {}
    @State private var remove = false
    @State private var rows=[IntervalDraft]()
    private var offsets:[Int] {rows.compactMap(\.value)}
    var wasAlarm:Bool { store.routines.contains{$0.id==rule.id && $0.action == .alarm} }
    var existing:Bool { store.routines.contains { $0.id == rule.id } }
    var valid:Bool {
        if rule.action == .alarm && rule.targets?.isEmpty==true {return false}
        if rule.name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty { return false }
        if rule.trigger.timed && (rows.isEmpty || offsets.count != rows.count || Set(offsets).count != rows.count) {return false}
        if rule.trigger.event && rule.scope == "source" && rule.calendarIDs.isEmpty { return false }
        if rule.action == .link {
            guard let url=URL(string:rule.text) else { return false }
            return rule.trigger == .manual && url.scheme=="https" && url.host != nil && url.user==nil && url.password==nil
        }
        return rule.action != .shortcut || (!rule.text.isEmpty && rule.trigger == .manual)
    }
    var time:Binding<Date> { Binding(get:{Day.date(Day.key(),at:rule.clock) ?? .now},set:{rule.clock = Day.time($0)}) }
    var prepared:Routine {
        var copy = rule
        copy.targets=rule.action == .alarm ? store.device.destinations(rule.targets,existing:wasAlarm):nil
        if rule.trigger.timed,let first=offsets.first {copy.offset=first}
        copy.extraOffsets=rule.trigger.timed && offsets.count>1 ? Array(offsets.dropFirst()):nil
        if !rule.trigger.event || copy.scope != "event" { copy.eventID = nil }
        let selected=rule.trigger.event && copy.scope=="source" ? rule.calendarIDs:[]
        copy.sourceID=selected.first
        copy.sourceIDs=selected.count>1 ? selected:nil
        if !rule.trigger.event { copy.scope = "all" }
        return copy
    }
    private var calendarChoices:[CalendarChoice] {
        var options=[CalendarChoice]()
        if let work=store.work {
            options.append(CalendarChoice(id:work.id,name:"Work · All statuses",provider:"Local"))
        }
        for status in WorkStatus.allCases {
            options.append(CalendarChoice(id:status.scope,name:"Work · "+status.label,provider:"Local"))
        }
        options += store.sources.filter{$0.id != store.work?.id}
        options.append(CalendarChoice(id:"local",name:"Dayline · All categories",provider:"Local"))
        for category in ["Personal","Work","Health"] {
            options.append(CalendarChoice(id:"local:"+category,name:"Dayline · "+category,provider:"Local"))
        }
        for id in rule.calendarIDs where !options.contains(where:{$0.id==id}) {
            options.append(CalendarChoice(id:id,name:"Unavailable calendar",provider:String(id.prefix(6))))
        }
        return options
    }
    private func selectCalendar(_ id:String,on:Bool) {
        var ids=rule.calendarIDs.filter{$0 != id}
        if on {
            if id==store.work?.id {ids.removeAll{$0.hasPrefix("work.")}}
            if id.hasPrefix("work.") {ids.removeAll{$0==store.work?.id}}
            if id=="local" {ids.removeAll{$0.hasPrefix("local:")}}
            if id.hasPrefix("local:") {ids.removeAll{$0=="local"}}
            ids.append(id)
        }
        rule.sourceIDs=ids
    }
    @ViewBuilder var calendar:some View {
        Picker("Calendar",selection:$rule.scope) {
            if rule.eventID != nil { Text("This occurrence").tag("event") }
            Text("Work calendar").tag("work")
            ForEach(WorkStatus.allCases,id:\.self) { status in Text("Work · "+status.label).tag(status.scope) }
            Text("All calendars").tag("all")
            Text("Selected calendars").tag("source")
            Text("Dayline only").tag("local")
            ForEach(["Personal","Work","Health"],id:\.self) { Text("Dayline · "+$0) }
        }
        if rule.scope == "work" || rule.workStatus != nil { Text(store.work?.label ?? "Waiting for work calendar setup.").foregroundStyle(.secondary) }
        if rule.scope != "source" {
            Button("Choose multiple calendars",systemImage:"calendar.badge.plus") {
                if rule.calendarIDs.isEmpty {
                    if rule.workStatus != nil {rule.sourceIDs=[rule.scope]}
                    else if rule.scope=="work" {rule.sourceIDs=[store.work?.id].compactMap{$0}}
                    else if rule.scope=="local" {rule.sourceIDs=["local"]}
                    else if ["Personal","Work","Health"].contains(rule.scope) {rule.sourceIDs=["local:"+rule.scope]}
                }
                rule.scope="source"
            }
            if rule.scope=="event" {
                Text("Switching to multiple calendars replaces this filter.").font(.footnote).foregroundStyle(.secondary)
            }
        } else {
            if !rule.calendarIDs.isEmpty {
                Text("\(rule.calendarIDs.count) selected · Match any calendar below").font(.footnote).foregroundStyle(.secondary)
            }
            Text(store.work?.label ?? "Select your work calendar in Settings to activate status filters.").font(.footnote).foregroundStyle(.secondary)
            ForEach(calendarChoices) { source in
                Toggle(source.provider=="Local" ? source.name:source.label,isOn:Binding(get:{
                    rule.calendarIDs.contains(source.id)
                },set:{ on in
                    selectCalendar(source.id,on:on)
                }))
            }
            if store.sources.isEmpty {Text("Add external calendars in Calendar sync & work calendar.").font(.footnote).foregroundStyle(.secondary)}
            if rule.calendarIDs.isEmpty {Text("Select one or more calendars.").font(.footnote).foregroundStyle(.secondary)}
        }
        Toggle("Include all-day events",isOn:$rule.allDay)
        if rule.allDay {
            DatePicker("First day reference time",selection:time,displayedComponents:.hourAndMinute)
            Text("All-day events have no start time. Intervals use this time on the first day only.").font(.footnote).foregroundStyle(.secondary)
        }
    }
    @ViewBuilder var timing:some View {
        if rule.trigger.timed { IntervalFields(rows:$rows) }
        if rule.trigger == .clock { DatePicker("Run at",selection:time,displayedComponents:.hourAndMinute) }
        if rule.trigger != .manual {
            HStack {
                ForEach([2,3,4,5,6,7,1],id:\.self) { n in
                    let on = rule.days.contains(n)
                    Button {
                        if on { rule.days.removeAll { $0 == n } } else { rule.days.append(n) }
                    } label: {
                        Text(Day.calendar.veryShortWeekdaySymbols[n-1]).font(.subheadline.weight(.medium))
                            .frame(maxWidth:.infinity,minHeight:38).background(on ? Color.lime:Color.card,in:Circle()).foregroundStyle(on ? Color.ink:Color.muted)
                    }.buttonStyle(.plain).accessibilityLabel(Day.calendar.weekdaySymbols[n-1]).accessibilityAddTraits(on ? .isSelected:[])
                }
            }
        }
    }
    var body:some View {
        NavigationStack {
            Form {
                Section("Workflow") {
                    TextField("Name",text:$rule.name)
                    Toggle("Enabled",isOn:$rule.enabled)
                    Picker("When",selection:$rule.trigger) {
                        ForEach(Signal.allCases,id:\.self) { Text($0.rawValue) }
                    }.onChange(of:rule.trigger) { _,new in
                        if new == .focus && rule.action == .timer { rule.action = .notify }
                        if new != .manual && [Effect.shortcut,.link].contains(rule.action) { rule.action = .notify; rule.text = "" }
                    }
                    if rule.trigger.event { calendar }
                    if rule.trigger == .complete || rule.trigger == .task {
                        Picker("Priority",selection:$rule.priority) { ForEach(["Any","High","Medium","Low"],id:\.self) { Text($0) } }
                    }
                    if rule.trigger.timed || rule.trigger == .complete {
                        TextField("Title contains (optional)",text:$rule.keyword)
                        Text("Match part of a title, ignoring capitalization. Leave blank to allow any title.").font(.footnote).foregroundStyle(.secondary)
                    }
                }
                if rule.trigger != .manual { Section("Timing") {
                    timing
                    if rule.days.isEmpty {Text("No days selected. This workflow will not run.").font(.footnote).foregroundStyle(.orange)}
                } }
                Section("Action") {
                    Picker("Do",selection:$rule.action) {
                        ForEach(Effect.allCases.filter { (rule.trigger == .manual || ![Effect.link,.shortcut].contains($0)) && (rule.trigger != .focus || $0 != .timer) },id:\.self) { Text($0.rawValue) }
                    }
                    if rule.action == .timer {
                        Stepper("Focus for \(rule.minutes) min",value:$rule.minutes,in:1...180)
                    } else {
                        TextField(rule.action == .shortcut ? "Exact shortcut name":rule.action == .link ? "Public HTTPS address":rule.action == .alarm ? "Alarm message (defaults to workflow name)":"Message or content",text:$rule.text,axis:.vertical)
                        if rule.trigger.timed || rule.trigger == .complete {
                            Toggle("Append matching title to message",isOn:$rule.includeTitle)
                        }
                        if rule.action == .alarm && (rule.trigger.timed || rule.trigger == .clock) {
                            Stepper(rule.repeats == 1 ? "No repeat attempts":"\(rule.repeats) attempts, 1 min apart",value:$rule.repeats,in:1...5)
                        }
                        if rule.action == .alarm && rule.repeats>1 && (rule.trigger.timed || rule.trigger == .clock) {
                            Text("Dismiss to cancel repeat attempts for this interval. Other intervals still ring.").font(.footnote).foregroundStyle(.secondary)
                        }
                        if rule.action == .notify { Toggle("Sound",isOn:$rule.sound) }
                    }
                }
                if rule.action == .alarm {
                    Section {ToneLink(tone:$rule.tone)}
                    AlarmDevices(targets:$rule.targets,existing:wasAlarm)
                }
                Section {
                    if rule.trigger != .manual && rule.days.isEmpty {Text("No scheduled runs")} else if valid && rule.enabled, let next = store.preview([prepared]).first {
                        LabeledContent("Next run",value:next.date.formatted(date:.abbreviated,time:.shortened))
                    } else if !rule.enabled {
                        Text("Paused").foregroundStyle(.secondary)
                    } else if rule.trigger != .manual && rule.trigger != .complete {
                        Text("No upcoming match. Examples never run.").foregroundStyle(.secondary)
                    }
                    if rule.action.alert {
                        Text(rule.action == .alarm ? "Dismiss to stop this occurrence on connected devices.":"Background delivery needs notifications enabled. Alerts can be silenced by Focus or Silent mode.").font(.footnote)
                    } else if rule.action != .shortcut {
                        Text("Dayline needs to be open for this action. Created tasks and notes are saved locally and can appear in exports.").font(.footnote)
                    }
                }
                if existing { Button("Delete workflow",role:.destructive) { remove = true } }
            }.navigationTitle(existing ? "Edit workflow":"New workflow").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement:.confirmationAction) { Button("Save") { store.saveRoutine(prepared);onSave();dismiss() }.disabled(!valid) }
            }
            .onAppear {
                if rows.isEmpty {rows=([rule.offset]+(rule.extraOffsets ?? [])).map(IntervalDraft.init)}
            }
            .confirmationDialog("Delete this workflow?",isPresented:$remove,titleVisibility:.visible) {
                Button("Delete",role:.destructive) { store.change { $0.routines?.removeAll { $0.id == rule.id } };dismiss() }
            }
        }
    }
}

extension WorkStatus {
    func tint(_ hex:String?) -> Color {
        let value=Int((hex ?? self.hex).dropFirst(),radix:16) ?? 0x83c3ff
        return Color(.sRGB,red:Double(value>>16)/255,green:Double(value>>8 & 255)/255,blue:Double(value & 255)/255)
    }
    var glyph:String {
        switch self {
        case .busy: "briefcase.fill"
        case .tentative: "clock"
        case .free: "checkmark"
        case .away: "arrow.up.right"
        case .elsewhere: "globe"
        case .unknown: "calendar"
        }
    }
}

struct WorkPreferences:View {
    @EnvironmentObject private var store:Store
    @State private var editing:Routine?
    func tint(_ status:WorkStatus) -> Binding<Color> {
        Binding(get:{status.tint(store.device.workColors?[status.rawValue])},set:{ color in
            var r:CGFloat=0,g:CGFloat=0,b:CGFloat=0,a:CGFloat=0
            guard UIColor(color).getRed(&r,green:&g,blue:&b,alpha:&a) else {return}
            let rgb=[r,g,b].map{Int((min(1,max(0,$0))*255).rounded())}
            var colors=store.device.workColors ?? [:]
            colors[status.rawValue]=String(format:"#%02x%02x%02x",rgb[0],rgb[1],rgb[2])
            store.change { $0.workColors=colors }
        })
    }
    var body:some View {
        Form {
            Section {
                AlarmAccess()
                if store.work==nil { Text("Select your work calendar first to schedule alarms.") }
                Text("Use Add interval for multiple alerts on the same event. Create separate workflows for different weekdays, messages, sounds or title filters.").font(.footnote).foregroundStyle(.secondary)
            } footer:{
                Text("Reopen Dayline to refresh changes and upcoming alarms.")
            }
            ForEach(WorkStatus.allCases,id:\.self) { status in
                Section {
                    ColorPicker(selection:tint(status),supportsOpacity:false) {
                        Label(status.label,systemImage:status.glyph)
                    }
                    ForEach(store.routines.filter{($0.scope==status.scope || ($0.scope=="source" && $0.calendarIDs.contains(status.scope))) && $0.action == .alarm && $0.trigger.event}) { rule in
                        Button { editing=rule } label:{
                            VStack(alignment:.leading){
                                Text(rule.name)
                                Text((rule.enabled ? "":"Paused · ")+rule.description).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                    if store.work != nil {
                        HStack {
                            ForEach([5,30,0],id:\.self) { n in
                                Button(n==0 ? "Custom":"\(n) min") {
                                    editing=Routine(name:status.label+" · Work alarm",trigger:.start,action:.alarm,scope:status.scope,
                                        offset:n==0 ? -15 : -n,text:status.label+" · Work calendar",repeats:1)
                                }.buttonStyle(.bordered).accessibilityLabel(n==0 ? "Custom alarm":"Alarm \(n) minutes before")
                            }
                        }
                    }
                }
            }
            Button("Reset colors") { store.change { $0.workColors=[:] } }
        }.navigationTitle("Colors & alarms").navigationBarTitleDisplayMode(.inline)
        .sheet(item:$editing) { RoutineEditor(rule:$0) }
    }
}
