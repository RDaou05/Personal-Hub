import SwiftUI
import AppIntents
import UniformTypeIdentifiers

struct WorkspaceFile:FileDocument {
    static let readableContentTypes:[UTType] = [.json]
    let data:Workspace
    init(_ workspace:Workspace) { data = workspace.personal }
    init(configuration:ReadConfiguration) throws {
        data = try Workspace.read(configuration.file.regularFileContents ?? Data())
    }
    func fileWrapper(configuration:WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents:try JSONEncoder().encode(data))
    }
}
struct SettingsScreen:View {
    @EnvironmentObject var store:Store
    @State private var name = ""
    @State private var importing = false
    @State private var exporting = false
    @State private var pending:Workspace?
    @State private var remove = false
    @State private var calendarPrompt = false
    let labels = ["Schedule","Focus timer","Reminders","Goals","Notes"]
    var body:some View {
        Form {
            Section {
                NavigationLink { SyncSettings() } label: {
                    LabeledContent("Account & security",value:store.login == nil ? "Sign in":store.syncStatus)
                }
            }
            Section {
                NavigationLink("Siri & Shortcuts") {
                    List {
                        Section("Capture a note") {
                            SiriTipView(intent:AddDaylineNote())
                            Text("Say “Siri, Dayline note.” Pause for the question, then say “Wash the dishes.”")
                            Text("If Siri can’t find the app, open Shortcuts below and run Take a note in Dayline once. You can also add the shortcut to the Action button.")
                                .foregroundStyle(.secondary)
                        }
                        Section("Add a task with Siri") {
                            SiriTipView(intent:AddDaylineTask())
                            Text("1. Say “Siri, Dayline task” and wait for the question.")
                            Text("2. Say “Clean dishes at 5 PM.”")
                            Text("Siri listens for a shortcut name first. If Siri misses it, say “Siri, run Ask Dayline” and wait before dictating the whole request.")
                                .foregroundStyle(.secondary)
                        }
                        Section("Ask Dayline") {
                            SiriTipView(intent:AskDayline())
                            Text("Say “Ask Dayline”, then tell Siri what you need in your own words. You’ll see a preview before anything changes.")
                            Text("Try “block off Friday at 2 PM for a half hour to plan the trip” or “give me 20 minutes to focus.”")
                            ShortcutsLink()
                            Button("Refresh Siri shortcuts") {
                                DaylineShortcuts.updateAppShortcutParameters()
                                store.message="Requested a shortcut refresh. You can also open Shortcuts and search for Ask Dayline."
                            }
                        }
                        Section("Other phrases") {
                            Label("Take a note in Dayline",systemImage:"note.text")
                            Label("Remind me in Dayline",systemImage:"checkmark.circle")
                            Label("Schedule in Dayline",systemImage:"calendar")
                            Label("New goal in Dayline",systemImage:"target")
                            Label("Log progress in Dayline",systemImage:"chart.bar")
                            Label("Focus with Dayline",systemImage:"timer")
                        }
                        Text("Answer Siri’s follow-up questions. For a reminder, include a time like “call Sam tomorrow at 3 PM.” Focus defaults to 25 minutes. Customize durations and phrases in Shortcuts.")
                        Text("Events go into Dayline’s calendar. Goal updates set the current total for manual goals.")
                    }.navigationTitle("Siri & Shortcuts")
                }
            }
            Section("Profile") {
                HStack {
                    TextField("Display name",text:$name)
                    Button("Save") {
                        store.change { $0.workspace.name = name.trimmingCharacters(in:.whitespacesAndNewlines) }
                    }.disabled(name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || name == store.data.name)
                }
                Toggle("Animate focus timer",isOn:Binding(get:{store.data.preferences.motion},set:{ enabled in
                    store.change { $0.workspace.preferences.motion = enabled }
                }))
            }
            Section("Today") {
                ForEach(labels.indices,id:\.self) { i in
                    let hidden = store.data.preferences.hidden
                    Toggle(labels[i],isOn:Binding(get:{ !hidden.contains(i) },set:{ enabled in
                        store.change {
                            if enabled { $0.workspace.preferences.hidden.removeAll { $0 == i } }
                            else { $0.workspace.preferences.hidden.append(i) }
                        }
                    })).disabled(hidden.count == labels.count-1 && !hidden.contains(i))
                }
            }
            Section {
                NavigationLink("Calendar sync & work calendar") { WorkCalendar() }
                LabeledContent("Calendar",value:store.calendarStatus)
                if store.device.calendars {
                    Button("Refresh events") { store.refreshCalendars() }
                    Button("Stop local reads",role:.destructive) { store.disableCalendars() }
                } else {
                    Button("Read iPhone calendars") { calendarPrompt = true }
                }
            } header: { Text("Connections") } footer: {
                Text("Read-only display of iCloud, Google and other calendars set up on this iPhone. Choose calendars to sync in Calendar sync & work calendar. Other calendars stay local.")
            }
            Section {
                NavigationLink("Calendar notifications"){CalendarNotificationSettings(delivery:store.calendarDelivery)}
                LabeledContent("Notifications",value:store.notificationStatus)
                if store.device.alerts { Button("Stop notifications") { store.disableAlerts() } }
                else { Button("Enable notifications") { Task { await store.enableAlerts() } } }
            } footer: {
                Text("Optional local notifications for workflows, timed reminders and focus sessions. These can be delayed or silenced by iOS. Up to 60 upcoming triggers are scheduled.")
            }
            Section {
                Button("Import Dayline file") { importing = true }
                Button("Export personal items") { exporting = true }
                if store.data.items.contains(where: { $0.sample == true }) {
                    Button("Remove examples",role:.destructive) { remove = true }
                }
            } header: { Text("Transfer") } footer: {
                Text("Export JSON from desktop Settings, then choose the file here. Transfer is manual. Files contain plain text, including notes. Store them privately.")
            }
        }
        .refreshable { await store.refreshWorkspace() }
        .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
        .onAppear { name = store.data.name }
        .onChange(of:store.data.name) { old,new in
            if name==old || name.trimmingCharacters(in:.whitespacesAndNewlines)==new { name=new }
        }
        .confirmationDialog("Remove example data?",isPresented:$remove,titleVisibility:.visible) {
            Button("Remove examples",role:.destructive) { store.change { $0.workspace = $0.workspace.personal } }
        }
        .alert("Read calendars?",isPresented:$calendarPrompt) {
            Button("Continue") { Task { await store.enableCalendars() } }
            Button("Cancel",role:.cancel) {}
        } message: { Text("iOS requires full access to read events. Dayline only reads, including hidden calendars, from two months ago through the next year.") }
        .fileExporter(isPresented:$exporting,document:WorkspaceFile(store.data),contentType:.json,defaultFilename:"Dayline-"+Day.key()) { result in
            if case let .failure(error) = result { store.message = error.localizedDescription }
        }
        .fileImporter(isPresented:$importing,allowedContentTypes:[.json]) { result in
            do {
                let url = try result.get()
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                let data = try Data(contentsOf:url,options:.mappedIfSafe)
                pending = try Workspace.read(data)
            } catch { store.message = error.localizedDescription }
        }
        .alert("Import personal items?",isPresented:Binding(get:{ pending != nil },set:{ if !$0 { pending = nil } }),presenting:pending) { file in
            Button("Cancel",role:.cancel) {}
            Button("Import") {
                store.change { $0.workspace = $0.workspace.merging(file) }
                name = store.data.name
            }
        } message: { file in
            let current = store.data.personal
            let count = current.merging(file).items.count - current.items.count
            Text("Add \(count) items from \(file.name). Keep existing phone items, skip \(file.personal.items.count-count) duplicates and remove examples. Imported alarms and reminders may trigger alerts." + (current.items.isEmpty ? " Use the imported name and preferences." : ""))
        }
    }
}
