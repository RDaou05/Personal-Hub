import SwiftUI

struct Editor:View {
    @Environment(\.dismiss) var dismiss
    @EnvironmentObject var store:Store
    @EnvironmentObject var nav:Router
    @State var item:Item
    @State private var deleting = false
    @State private var error:String?
    @State private var workflow:Routine?
    var existing:Bool { store.data.items.contains { $0.id == item.id } }
    func clock(_ field: WritableKeyPath<Item,String?>) -> Binding<Date> {
        Binding(get:{ Day.date("2026-01-15",at:item[keyPath:field]) ?? .now },
                set:{ item[keyPath:field] = Day.time($0) })
    }
    func selection(_ title:String,_ field:WritableKeyPath<Item,String?>,_ values:[String]) -> some View {
        Picker(title,selection:Binding(get:{ item[keyPath:field] ?? values[0] },set:{ item[keyPath:field] = $0 })) {
            ForEach(values,id:\.self) { Text($0) }
        }
    }
    var dateField:some View {
        DatePicker("Date",selection:Binding(get:{Day.date(item.date) ?? .now},set:{item.date = Day.key($0)}),displayedComponents:.date)
    }
    @ViewBuilder var controls:some View {
        switch item.kind {
        case .event:
            dateField
            DatePicker("Starts",selection:clock(\.time),displayedComponents:.hourAndMinute)
            DatePicker("Ends",selection:clock(\.end),displayedComponents:.hourAndMinute)
            selection("Calendar",\.category,["Personal","Work","Health"])
        case .note:
            TextEditor(text:Binding(get:{item.body ?? ""},set:{item.body=$0})).frame(minHeight:185)
                .accessibilityLabel("Note body")
                .overlay(alignment:.topLeading) {
                    if (item.body ?? "").isEmpty {
                        Text("Write a note…").foregroundStyle(.secondary).padding(.top,8).padding(.leading,5)
                            .allowsHitTesting(false).accessibilityHidden(true)
                    }
                }
            Toggle("Pin note",isOn:Binding(get:{item.pinned == true},set:{item.pinned=$0}))
            HStack {
                ForEach(["plain","lime","violet","orange","sky","rose"],id:\.self) { color in
                    Button { item.color = color } label: {
                        Circle().fill(Color.swatch(color)).frame(width:28,height:28)
                            .overlay { if (item.color ?? "plain") == color { Image(systemName:"checkmark").bold().foregroundStyle(Color.ink) } }
                            .frame(maxWidth:.infinity,minHeight:44)
                    }.accessibilityLabel(color).buttonStyle(.plain)
                }
            }
        case .reminder:
            dateField
            Toggle("Timed alert",isOn:Binding(get:{item.deadline != nil},set:{item.time=$0 ? Day.time(.now.addingTimeInterval(3600)):nil}))
            if item.deadline != nil {
                DatePicker("Time",selection:clock(\.time),displayedComponents:.hourAndMinute)
            }
            selection("Priority",\.priority,["Medium","Low","High"])
            Picker("Update goal",selection:Binding(get:{item.goal ?? ""},set:{item.goal=$0})) {
                Text("None").tag("")
                ForEach(store.goals.filter(\.linked)) { Text($0.title).tag($0.id) }
            }
            Toggle("Completed",isOn:Binding(get:{item.complete},set:{item.done=$0}))
        case .goal:
            selection("Track by",\.mode,["Manual","Reminders"])
            if item.linked {
                Text("Link tasks from the reminder editor. Completed tasks update this goal automatically.")
                    .font(.footnote).foregroundStyle(.secondary)
            } else {
                LabeledContent("Completed") {
                    TextField("0",value:$item.value,format:.number).keyboardType(.numberPad).multilineTextAlignment(.trailing)
                }
                LabeledContent("Target") {
                    TextField("10",value:$item.target,format:.number).keyboardType(.numberPad).multilineTextAlignment(.trailing)
                }
            }
        case .alarm:
            DatePicker("Time",selection:clock(\.time),displayedComponents:.hourAndMinute).datePickerStyle(.wheel)
            ToneLink(tone:$item.tone)
            selection("Repeat",\.recurrence,["Once","Daily","Weekdays"])
            Toggle("Enabled",isOn:Binding(get:{item.enabled},set:{item.on=$0}))
        }
    }
    var body:some View {
        NavigationStack {
            Form {
                if let source = item.source {
                    Section("Read only · "+source) {
                        Text(item.title)
                        if let status=WorkStatus(rawValue:item.availability ?? "") { Label(status.label,systemImage:status.glyph).foregroundStyle(status.tint(item.color)) }
                        Text(item.date ?? "")
                        Text(Day.clock(item.time)+(item.end.map{" – "+Day.clock($0)} ?? ""))
                    }
                } else {
                    Section {
                        TextField("Title",text:$item.title,axis:.vertical).font(.headline)
                        controls
                    }
                    if item.kind == .alarm { AlarmDevices(targets:$item.targets,existing:existing) }
                    if !store.device.alerts && item.kind == .reminder && item.deadline != nil {
                        Text("Enable notifications in Library → Settings & transfer for alerts outside Dayline.").font(.footnote).foregroundStyle(.secondary)
                    }
                    if let error { Text(error).foregroundStyle(.red) }
                    if existing {
                        Button("Delete "+item.kind.rawValue.lowercased(),role:.destructive) { deleting = true }
                    }
                }
                if item.kind == .event && (existing || item.source != nil) {
                    Section("Event alerts") {
                        if item.sample == true {
                            Text("Save this example as a personal event first.").foregroundStyle(.secondary)
                        } else {
                            ForEach(store.routines.filter { $0.trigger.event && $0.accepts(item,work:store.device.workCalendar) }) { rule in
                                Button { workflow = rule } label: { WorkflowLabel(rule:rule,accessory:"chevron.right") }
                            }
                            Button("Add reminder or alarm",systemImage:"bell.badge") { workflow = Routine.event(item) }
                        }
                    }
                } else if item.kind == .event {
                    Text("Save the event, then open it to set reminders or alarms.").font(.footnote)
                }
            }
            .sheet(item:$workflow) { rule in RoutineEditor(rule:rule) }
            .navigationTitle(item.source != nil ? "Calendar event":(existing ? "Edit ":"New ")+item.kind.rawValue.lowercased())
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.cancellationAction) { Button(item.source == nil ? "Cancel":"Done") { dismiss() } }
                if item.source == nil {
                    ToolbarItem(placement:.confirmationAction) {
                        Button("Save") {
                            if let problem = item.problem { error = problem; return }
                            let completed = item.kind == .reminder && item.complete && store.reminders.first(where: { $0.id == item.id })?.complete == false
                            let old=store.data.items.first{$0.id==item.id}
                            if item.kind == .alarm {
                                item.targets=store.device.destinations(item.targets,existing:existing)
                                if item.targets?.isEmpty==true { error="Select a device.";return }
                            }
                            if item.kind != .alarm || !item.enabled || old?.enabled != true || old?.time != item.time || old?.recurrence != item.recurrence {item.prepare()}
                            store.put(item)
                            if completed { store.completed(item) }
                            if item.kind == .event { nav.day = Day.date(item.date) ?? .now }
                            dismiss()
                        }
                    }
                }
            }
            .confirmationDialog("Delete this item?",isPresented:$deleting,titleVisibility:.visible) {
                Button("Delete",role:.destructive) { store.delete(item); dismiss() }
            }
        }.modifier(Alerts())
    }
}
