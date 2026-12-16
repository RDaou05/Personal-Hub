import SwiftUI

struct ProgressArc:View {
    let done:Int
    let total:Int
    var small = false
    var body:some View {
        let fraction = Double(done)/Double(max(total,1))
        ZStack {
            Canvas { ctx,size in
                let radius = min(size.width/2,size.height/1.46)-2
                ctx.translateBy(x:size.width/2,y:radius+1)
                let segments = small ? 28:60
                for i in 0...segments {
                    let angle = Double(i)/Double(segments)
                    var tick = ctx
                    tick.rotate(by:.degrees(-115+230*angle))
                    let h:CGFloat = small ? 5:(i%5 == 0 ? 14:10)
                    let color = (angle < fraction || fraction == 1) ? Color.lime : Color(white:i%5 == 0 ? 0.4:0.27)
                    tick.fill(Path(roundedRect:CGRect(x:small ? -0.9:-1.2,y:-radius,width:small ? 1.8:2.4,height:h),cornerRadius:1),with:.color(color))
                }
            }
            Text(fraction,format:.percent.precision(.fractionLength(0)))
                .font(.system(size:small ? 10:29,weight:.semibold)).tracking(small ? -0.35:-1.3)
                .monospacedDigit().offset(y:small ? 4:14)
                .contentTransition(.numericText())
        }.accessibilityElement(children:.ignore).accessibilityLabel("\(done) of \(total) complete")
    }
}

struct PriorityMark:View {
    let priority:String
    var body:some View {
        let level = priority == "High" ? 3:priority == "Medium" ? 2:1
        let color = level == 3 ? Color(red:1,green:0.56,blue:0.52):level == 2 ? Color.apricot:Color.sky
        HStack(alignment:.bottom,spacing:2.2) {
            ForEach(1...3,id:\.self) { i in
                RoundedRectangle(cornerRadius:1).fill(i<=level ? color:Color(white:0.28)).frame(width:3,height:CGFloat(i)*4+1)
            }
        }.accessibilityLabel(priority+" priority")
    }
}
struct TaskRow:View {
    @EnvironmentObject var store:Store
    @EnvironmentObject var nav:Router
    let item:Item
    var body:some View {
        let overdue = !item.complete && (item.date ?? "") < Day.key()
        let goal = store.goals.first { $0.id == item.goal }
        HStack(spacing:0) {
            Button { store.toggle(item) } label: {
                Image(systemName:item.complete ? "checkmark.circle.fill":"circle")
                    .font(.system(size:22,weight:.regular)).foregroundStyle(item.complete ? Color.lime:Color.muted)
                    .frame(width:40,height:52,alignment:.leading).contentShape(Rectangle())
            }.accessibilityLabel((item.complete ? "Reopen ":"Complete ")+item.title)
            Button { nav.editing = item } label: {
                HStack {
                    VStack(alignment:.leading,spacing:5) {
                        Text(item.title).font(.body.weight(.medium)).tracking(-0.25).strikethrough(item.complete)
                            .foregroundStyle(item.complete ? Color.muted:.white).lineLimit(3)
                        HStack(spacing:5) {
                            if item.deadline != nil { Image(systemName:"bell").imageScale(.small) }
                            Text(Day.label(item.date)+(item.deadline == nil ? "" : " · "+Day.clock(item.time)))
                            if let goal { Image(systemName:"target");Text(goal.title) }
                        }.font(.caption).lineLimit(1).foregroundStyle(overdue ? Color(red:1,green:0.59,blue:0.56):Color.muted)
                    }
                    Spacer(minLength:4)
                    if !item.complete { PriorityMark(priority:item.priority ?? "Medium") }
                }.padding(.vertical,13).contentShape(Rectangle())
            }
        }.buttonStyle(.plain).sensoryFeedback(.success,trigger:item.complete) { !$0 && $1 }
    }
}
struct Reminders:View {
    @EnvironmentObject var store:Store
    @EnvironmentObject var nav:Router
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var filter = "All"
    @State private var priority = "Any"
    var sortPriority:Bool { store.device.taskOrder=="Priority" }
    @State private var collapsed:Set<String> = []
    @State private var title = ""
    @FocusState private var entering:Bool
    var visible:[Item] {
        store.reminders.filter { x in
            if priority != "Any" && x.priority != priority { return false }
            switch filter {
            case "Open": return !x.complete
            case "Today": return x.date == Day.key()
            case "Done": return x.complete
            default: return true
            }
        }
    }
    private func create() {
        let text = title.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        var x = Item.draft(.reminder,day:.now)
        x.title = text
        if priority != "Any" { x.priority = priority }
        store.put(x)
        if store.data.items.contains(where:{$0.id == x.id}) {
            title = ""
            collapsed.removeAll()
            if filter == "Done" { filter = "All" }
        }
    }
    var header:some View {
        HStack {
            Text("Tasks").font(.system(size:36,weight:.semibold)).tracking(-1.6)
            Spacer()
            Menu {
                Picker("Group by",selection:Binding(get:{sortPriority},set:{ flag in
                    store.change { $0.taskOrder=flag ? "Priority":"Due date" }
                    collapsed.removeAll()
                })) {
                    Text("Due date").tag(false)
                    Text("Priority").tag(true)
                }
                Picker("Priority",selection:$priority) {
                    ForEach(["Any","High","Medium","Low"],id:\.self) { Text($0) }
                }
            } label: {
                Image(systemName:"slider.horizontal.3").foregroundStyle(priority == "Any" ? .white:Color.lime)
                    .frame(width:44,height:44)
            }.accessibilityLabel("Group and filter tasks")
            Button { nav.add(.reminder) } label: {
                Image(systemName:"plus").font(.headline).foregroundStyle(Color.ink)
                    .frame(width:39,height:39).background(Color.lime,in:Circle())
            }.accessibilityLabel("New task")
        }.padding(.top,8)
    }
    var overview:some View {
        let all = store.reminders
        let done = all.filter(\.complete).count
        let late = all.filter { !$0.complete && ($0.date ?? "") < Day.key() }.count
        return HStack(spacing:18) {
            ProgressArc(done:done,total:all.count).frame(width:125,height:92)
            VStack(alignment:.leading,spacing:6) {
                Text("\(all.count-done) open").font(.title2.weight(.semibold)).tracking(-0.6)
                Text("\(done) of \(all.count) completed").foregroundStyle(Color.muted).font(.subheadline)
                Text(late>0 ? "\(late) overdue":"Nothing overdue").font(.caption.weight(.medium))
                    .foregroundStyle(late>0 ? Color(red:1,green:0.59,blue:0.56):Color.lime)
            }.minimumScaleFactor(0.78)
            Spacer(minLength:0)
        }.padding(.horizontal,18).padding(.vertical,18)
            .background(Color.card,in:RoundedRectangle(cornerRadius:16))
            .animation(reduce ? nil:.snappy,value:done)
    }
    var filters:some View {
        HStack(spacing:0) {
            ForEach(["All","Today","Open","Done"],id:\.self) { option in
                Button { filter = option;collapsed.removeAll() } label: {
                    Text(option).font(.subheadline.weight(.medium)).foregroundStyle(filter == option ? .white:Color.muted)
                        .frame(maxWidth:.infinity,minHeight:44)
                        .overlay(alignment:.bottom) { if option == filter { Capsule().fill(Color.lime).frame(height:2) } }
                }.accessibilityAddTraits(filter == option ? .isSelected:[])
            }
        }.background(alignment:.bottom) { Divider() }
    }
    @ViewBuilder func group(_ key:String,items:[Item]) -> some View {
        let closed = collapsed.contains(key)
        let label = Day.date(key).map { Day.calendar.isDateInToday($0) || Day.calendar.isDateInTomorrow($0) ? Day.label(key):$0.formatted(.dateTime.weekday(.wide)) } ?? key
        Button {
            if closed { collapsed.remove(key) } else { collapsed.insert(key) }
        } label: {
            HStack(spacing:9) {
                Image(systemName:closed ? "chevron.right":"chevron.down").font(.caption.bold()).foregroundStyle(Color.muted)
                Text(label).font(.headline).tracking(-0.35)
                if let d = Day.date(key) { Text(d,format:.dateTime.month(.abbreviated).day()).font(.subheadline).foregroundStyle(Color.muted) }
                Spacer()
                Text("\(items.count)").font(.subheadline).foregroundStyle(Color.muted)
            }.frame(minHeight:44).contentShape(Rectangle())
        }.buttonStyle(.plain)
        if !closed {
            ForEach(items) { item in TaskRow(item:item); Divider().padding(.leading,40) }
        }
    }
    var body:some View {
        let items = visible
        let groups = Dictionary(grouping:items.filter { !$0.complete }) { item in
            sortPriority ? (item.priority ?? "Medium"):(item.date ?? "")
        }
        let keys = sortPriority ? ["High","Medium","Low"]:groups.keys.sorted()
        ScrollView {
            LazyVStack(alignment:.leading,spacing:0) {
                header.padding(.bottom,18)
                overview
                filters.padding(.vertical,14)
                if priority != "Any" {
                    Button("Clear \(priority.lowercased()) priority filter",systemImage:"xmark.circle") { priority = "Any" }
                        .font(.footnote).padding(.bottom,12)
                }
                HStack(spacing:12) {
                    Image(systemName:"plus").foregroundStyle(Color.lime)
                    TextField("Add a task for today…",text:$title).focused($entering).onSubmit(create)
                    Button { create() } label: {
                        Image(systemName:"return").frame(width:36,height:44)
                    }.disabled(title.trimmingCharacters(in:.whitespaces).isEmpty).accessibilityLabel("Add task")
                }.padding(.leading,14).padding(.trailing,4).background(Color.card,in:RoundedRectangle(cornerRadius:11))
                    .overlay(RoundedRectangle(cornerRadius:11).strokeBorder(entering ? Color.lime:Color(white:0.22)))
                    .padding(.bottom,17)
                ForEach(keys,id:\.self) { key in
                    if let rows = groups[key] { group(key,items:rows) }
                }
                if items.contains(where:\.complete) { group("Completed",items:items.filter(\.complete)).padding(.top,6) }
                if items.isEmpty { ContentUnavailableView("No matching tasks",systemImage:"checkmark.circle") }
            }.padding(.horizontal,21).padding(.bottom)
        }.scrollDismissesKeyboard(.interactively).refreshable { await store.refreshWorkspace() }.canvasBackground().toolbar(.hidden,for:.navigationBar)
    }
}
