import AppIntents
import Foundation

enum VoiceError:LocalizedError {
    case locked,invalid(String)
    var errorDescription:String? {
        switch self {
        case .locked: return "Open Dayline and sign in or unlock it first."
        case .invalid(let text): return text
        }
    }
}
@MainActor private func workspace() async throws -> Store {
    let store=Store.shared
    while store.checking { try await Task.sleep(for:.milliseconds(120)) }
    guard store.login != nil,!store.locked else { throw VoiceError.locked }
    return store
}
@MainActor private func saveVoice(_ item:Item,in store:Store) throws {
    var copy=item
    copy.prepare()
    if let issue=copy.problem { throw VoiceError.invalid(issue) }
    store.put(copy)
    guard store.data.items.contains(copy) else { throw VoiceError.invalid("Couldn’t save that change.") }
}
struct AddDaylineNote:AppIntent {
    static var openAppWhenRun:Bool { true }
    static var authenticationPolicy:IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static var title:LocalizedStringResource="Capture a note"
    @Parameter(title:"Note",requestValueDialog:"What should I write down?") var text:String
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store=try await workspace()
        var item=Item.draft(.note,day:.now)
        let content=DaylineRequest.noteText(text) ?? text.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !content.isEmpty else { throw $text.needsValueError("What would you like to save?") }
        item.title=String(content.prefix(65))
        item.body=content
        try saveVoice(item,in:store)
        return .result(dialog:"Note saved.")
    }
}
struct AddDaylineTask:AppIntent {
    static var openAppWhenRun:Bool { true }
    static var authenticationPolicy:IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static var title:LocalizedStringResource="Add a reminder"
    @Parameter(title:"Reminder",requestValueDialog:"What should I remind you about, and when?") var text:String
    @Parameter(title:"Due") var due:Date?
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store=try await workspace()
        let parsed=DaylineRequest.task(text,allowAnswer:true)
        guard let title=due == nil ? parsed?.title : text.trimmingCharacters(in:.whitespacesAndNewlines), !title.isEmpty else {
            throw $text.needsValueError("What’s the task? Try clean dishes at 5 PM.")
        }
        let date=due ?? parsed?.start
        var item=Item.draft(.reminder,day:date ?? .now)
        item.title=title
        if let date {
            guard date > .now else { throw $text.needsValueError("Please include a future time.") }
            item.time=Day.time(date)
        }
        try saveVoice(item,in:store)
        let when=date?.formatted(date:.abbreviated,time:.shortened) ?? "today, without an alert"
        return .result(dialog:"Saved \(title) for \(when).")
    }
}
struct AddDaylineEvent:AppIntent {
    static var openAppWhenRun:Bool { true }
    static var authenticationPolicy:IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static var title:LocalizedStringResource="Schedule an event"
    @Parameter(title:"Title",requestValueDialog:"What’s the event?") var name:String
    @Parameter(title:"Start",requestValueDialog:"When does it start?") var start:Date
    @Parameter(title:"Minutes",default:60,inclusiveRange:(1,1440)) var minutes:Int
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store=try await workspace()
        let end=start.addingTimeInterval(Double(minutes)*60)
        guard Day.key(start)==Day.key(end) else { throw VoiceError.invalid("Choose an event that ends the same day.") }
        var event=Item.draft(.event,day:start)
        event.title=name;event.time=Day.time(start);event.end=Day.time(end)
        try saveVoice(event,in:store)
        return .result(dialog:"Added \(name) to your Dayline calendar.")
    }
}
struct AddDaylineGoal:AppIntent {
    static var openAppWhenRun:Bool { true }
    static var authenticationPolicy:IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static var title:LocalizedStringResource="Create a goal"
    @Parameter(title:"Goal",requestValueDialog:"What’s your goal?") var name:String
    @Parameter(title:"Target",inclusiveRange:(1,1000000),requestValueDialog:"What number are you aiming for?") var target:Int
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store=try await workspace()
        var goal=Item.draft(.goal,day:.now)
        goal.title=name;goal.target=target
        try saveVoice(goal,in:store)
        return .result(dialog:"Created \(name) with a target of \(target).")
    }
}
struct UpdateDaylineGoal:AppIntent {
    static var openAppWhenRun:Bool { true }
    static var authenticationPolicy:IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static var title:LocalizedStringResource="Update goal progress"
    @Parameter(title:"Goal",requestValueDialog:"Which goal?") var name:String
    @Parameter(title:"Progress",inclusiveRange:(0,1000000),requestValueDialog:"What should the progress be now?") var progress:Int
    @Parameter(title:"New target") var target:Int?
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store=try await workspace()
        let matches=store.goals.filter{$0.title.localizedCaseInsensitiveContains(name)}
        let exact=matches.filter{$0.title.localizedCaseInsensitiveCompare(name) == .orderedSame}
        let choices=exact.isEmpty ? matches:exact
        guard choices.count==1,var goal=choices.first else { throw VoiceError.invalid("Please use a unique goal name.") }
        guard !goal.linked else { throw VoiceError.invalid("This goal tracks completed tasks.") }
        goal.value=progress;goal.target=target ?? goal.target
        try saveVoice(goal,in:store)
        return .result(dialog:"\(goal.title) is now at \(progress).")
    }
}
struct DaylineFocus:AppIntent {
    static var openAppWhenRun:Bool { true }
    static var authenticationPolicy:IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static var title:LocalizedStringResource="Start a focus timer"
    @Parameter(title:"Minutes",default:25,inclusiveRange:(1,180)) var minutes:Int
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store=try await workspace()
        store.change { $0.timer.reset(minutes); $0.timer.toggle() }
        guard store.timer.running else { throw VoiceError.invalid("Couldn’t start the timer.") }
        return .result(dialog:"Started \(minutes) minutes of focus.")
    }
}
struct DaylineShortcuts:AppShortcutsProvider {
    static var appShortcuts:[AppShortcut] {
        AppShortcut(intent:AskDayline(),phrases:["Ask \(.applicationName)","Tell \(.applicationName)","Talk to \(.applicationName)","Quick capture in \(.applicationName)","Plan my day with \(.applicationName)","Use \(.applicationName)","\(.applicationName) assistant","Add something to \(.applicationName)"],shortTitle:"Ask Dayline",systemImageName:"waveform")
        AppShortcut(intent:AddDaylineNote(),phrases:[
            "\(.applicationName) note",
            "Ask \(.applicationName) to take a note",
            "Take a note in \(.applicationName)",
            "Take a note on \(.applicationName)",
            "Save a note in \(.applicationName)",
            "Note in \(.applicationName)",
            "Write this down in \(.applicationName)"
        ],shortTitle:"Take a note",systemImageName:"note.text")
        AppShortcut(intent:AddDaylineTask(),phrases:[
            "\(.applicationName) task",
            "On \(.applicationName) set a task",
            "In \(.applicationName) set a task",
            "Set a task in \(.applicationName)",
            "Set a task on \(.applicationName)",
            "Add a task in \(.applicationName)",
            "Add a task to \(.applicationName)",
            "Create a task in \(.applicationName)",
            "Remind me in \(.applicationName)",
            "New reminder in \(.applicationName)"
        ],shortTitle:"Add task",systemImageName:"checkmark.circle")
        AppShortcut(intent:AddDaylineEvent(),phrases:["Schedule in \(.applicationName)","Add an event in \(.applicationName)","Add to my \(.applicationName) calendar"],shortTitle:"Add event",systemImageName:"calendar")
        AppShortcut(intent:AddDaylineGoal(),phrases:["New goal in \(.applicationName)","Create a goal in \(.applicationName)"],shortTitle:"Create goal",systemImageName:"target")
        AppShortcut(intent:UpdateDaylineGoal(),phrases:["Update my goal in \(.applicationName)","Log progress in \(.applicationName)","Change my \(.applicationName) goal"],shortTitle:"Update goal",systemImageName:"chart.bar")
        AppShortcut(intent:DaylineFocus(),phrases:["Focus with \(.applicationName)","Start a timer in \(.applicationName)","Start focus in \(.applicationName)"],shortTitle:"Start focus",systemImageName:"timer")
    }
}

struct AskDayline:AppIntent {
    static var openAppWhenRun:Bool { true }
    static var authenticationPolicy:IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static var title:LocalizedStringResource="Ask Dayline"
    static var description=IntentDescription("Turn a spoken request into a note, reminder, event, goal change or focus timer.")
    private func confirm(_ dialog:IntentDialog) async throws {
        if #available(iOS 18.0,*) {
            try await requestConfirmation(dialog:dialog)
        } else {
            try await requestConfirmation(result:.result(dialog:dialog))
        }
    }
    @Parameter(title:"Request",requestValueDialog:"What would you like Dayline to do?")
    var request:String

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store=try await workspace()
        let owner=store.login?.id
        func checkOwner() throws {
            guard store.login?.id==owner,!store.locked else { throw VoiceError.locked }
        }
        guard let plan=await DaylineRequest.interpret(request) else {
            throw $request.needsValueError("Try one request, like remind me to call Sam tomorrow at 4 PM.")
        }
        try checkOwner()
        if plan.action == .focus {
            let minutes=plan.number ?? 25
            guard (1...180).contains(minutes) else {throw VoiceError.invalid("Choose 1 to 180 minutes.")}
            let old=store.timer
            let verb=old.running ? "Replace the current timer with":"Start"
            try await confirm("\(verb) \(minutes) minutes of focus?")
            try checkOwner()
            guard old.end==store.timer.end else {throw VoiceError.invalid("Your timer changed. Try again.")}
            store.change { $0.timer.reset(minutes);$0.timer.toggle() }
            guard store.timer.running && store.timer.minutes==minutes else {throw VoiceError.invalid("Couldn’t start the timer.")}
            return .result(dialog:"Focus started.")
        }
        let title=plan.title.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !title.isEmpty else { throw $request.needsValueError("Please include a title.") }
        var item:Item
        var preview:String
        var original:Item?
        switch plan.action {
        case .note:
            item=Item.draft(.note,day:.now)
            item.title=String(title.prefix(65));item.body=title
            preview="Save this note? "+title
        case .reminder:
            item=Item.draft(.reminder,day:plan.start ?? .now)
            item.title=title
            preview="Add “"+title+"” for today without an alert?"
            if let date=plan.start {
                guard date > .now else {throw $request.needsValueError("Please include a future time.")}
                item.time=Day.time(date)
                preview="Remind you to "+title+" on "+date.formatted(date:.abbreviated,time:.shortened)+"?"
            }
        case .event:
            guard let start=plan.start else {throw $request.needsValueError("Include the event and its start time.")}
            let minutes=plan.number ?? 60
            guard (1...1440).contains(minutes) else {throw VoiceError.invalid("Choose a duration within one day.")}
            let end=start.addingTimeInterval(Double(minutes)*60)
            guard Day.key(start)==Day.key(end) else {throw VoiceError.invalid("Choose an event that ends the same day.")}
            item=Item.draft(.event,day:start)
            item.title=title;item.time=Day.time(start);item.end=Day.time(end)
            preview="Schedule “"+title+"” in Dayline on "+start.formatted(date:.abbreviated,time:.shortened)+" for \(minutes) minutes?"
        case .createGoal,.setProgress,.addProgress,.setTarget:
            guard let n=plan.number,(0...1000000).contains(n) else {throw $request.needsValueError("Tell me the goal and a number.")}
            if plan.action == .createGoal {
                item=Item.draft(.goal,day:.now);item.title=title;item.target=n
                preview="Create goal “"+title+"” with target \(n)?"
            } else {
                let matches=store.goals.filter{$0.title.localizedCaseInsensitiveContains(title)}
                let exact=matches.filter{$0.title.localizedCaseInsensitiveCompare(title) == .orderedSame}
                let choices=exact.isEmpty ? matches:exact
                guard choices.count==1,let goal=choices.first,!goal.linked else {
                    throw VoiceError.invalid("Use the unique name of a manual goal.")
                }
                original=goal;item=goal
                if plan.action == .setTarget {item.target=n}
                else {item.value=plan.action == .addProgress ? (goal.value ?? 0)+n:n}
                preview="Set “"+goal.title+"” to \(item.value ?? 0) out of \(item.target ?? 0)?"
            }
        case .focus: throw VoiceError.invalid("Try again.")
        }
        if let issue=item.problem {throw VoiceError.invalid(issue)}
        try await confirm("\(preview)")
        try checkOwner()
        if let original,!store.goals.contains(original){throw VoiceError.invalid("Your goal changed. Please try again.")}
        try saveVoice(item,in:store)
        return .result(dialog:"Saved in Dayline.")
    }
}
