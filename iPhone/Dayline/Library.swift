import SwiftUI

struct GoalRing:View {
    var value:Int
    var total:Int
    var color:Color
    var body:some View {
        let ratio = Double(value)/Double(max(1,total))
        ZStack {
            Circle().stroke(Color(white:0.24),lineWidth:7)
            Circle().trim(from:0,to:min(1,ratio))
                .stroke(color,style:StrokeStyle(lineWidth:7,lineCap:.round))
                .rotationEffect(.degrees(-90)).animation(.easeInOut(duration:0.32),value:ratio)
            Text(ratio,format:.percent.precision(.fractionLength(0))).font(.subheadline.bold()).minimumScaleFactor(0.65)
        }.frame(width:68,height:68)
    }
}

struct GoalSummary:View {
    @EnvironmentObject var store:Store
    var body:some View {
        NavigationLink { Goals() } label: {
            VStack(alignment:.leading,spacing:18) {
                HStack {
                    Heading(title:"Goals",icon:"target")
                    Spacer()
                    Image(systemName:"arrow.up.right").foregroundStyle(Color.muted)
                }
                if store.goals.isEmpty { Text("Set a goal").foregroundStyle(Color.lime) }
                HStack {
                    ForEach(Array(store.goals.prefix(3).enumerated()),id:\.element.id) { i,g in
                        let (n,t) = g.progress(in:store.data.items)
                        VStack(spacing:10) {
                            GoalRing(value:n,total:t,color:Color.palette[i])
                            Text(g.title).font(.caption.weight(.medium)).lineLimit(2).multilineTextAlignment(.center)
                        }.frame(maxWidth:.infinity)
                    }
                }
            }.padding(18).panel()
        }.buttonStyle(.plain)
    }
}

struct Goals:View {
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    var body:some View {
        ScrollView {
            if store.goals.isEmpty { ContentUnavailableView("No goals",systemImage:"target",description:Text("Tap + to create a goal.")) }
            LazyVStack(spacing:14) {
                ForEach(Array(store.goals.enumerated()),id:\.element.id) { i,goal in
                    let (n,t) = goal.progress(in:store.data.items)
                    let color = Color.palette[i % Color.palette.count]
                    VStack(spacing:14) {
                        Button { nav.editing = goal } label: {
                            HStack(spacing:18) {
                                GoalRing(value:n,total:t,color:color)
                                VStack(alignment:.leading,spacing:6) {
                                    Text(goal.title).font(.headline)
                                    Text("\(n) / \(t)"+(goal.linked ? " reminders":"")).foregroundStyle(Color.muted)
                                }
                                Spacer()
                                Image(systemName:"pencil").foregroundStyle(Color.muted)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        if goal.linked {
                            Button {
                                var task = Item.draft(.reminder,day:.now)
                                task.goal = goal.id
                                nav.editing = task
                            } label: { Label("Link new reminder",systemImage:"plus") }
                        } else {
                            Stepper("Progress",value:Binding(get:{n},set:{ v in
                                if let current = store.goals.first(where:{$0.id == goal.id}) {
                                    store.advance(current,by:v-n)
                                }
                            }),in:0...max(1,t)).font(.subheadline)
                        }
                    }.padding(19).panel()
                }
            }.padding()
        }.refreshable { await store.refreshWorkspace() }.navigationTitle("Goals").canvasBackground().addItem(.goal)
    }
}

struct Alarms:View {
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    var body:some View {
        List {
            Section {
                ForEach(store.data.list(.alarm)) { alarm in
                    HStack {
                        Button { nav.editing = alarm } label: {
                            VStack(alignment:.leading,spacing:4) {
                                Text(Day.clock(alarm.time)).font(.system(.largeTitle,design:.rounded,weight:.medium))
                                Text(alarm.title).font(.headline)
                                Text((alarm.recurrence ?? "Once")+(alarm.enabled ? alarm.next.map { " · "+Day.label(Day.key(Date(milliseconds:$0))) } ?? "" : " · Off"))
                                    .font(.caption).foregroundStyle(.secondary)
                            }.frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,6).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        Toggle(alarm.title,isOn:Binding(get:{alarm.enabled},set:{ _ in store.toggle(alarm) })).labelsHidden()
                    }
                }
                Button { nav.add(.alarm) } label: { Label("Add alarm",systemImage:"plus") }
            } footer: {
                Text("Tap an alarm to choose where it rings. Open Dayline on each device to register it with sync.")
            }.listRowBackground(Color.card)
            Section("This phone"){ AlarmAccess() }.listRowBackground(Color.card)
            Section("My devices"){
                ForEach((store.device.devices ?? [:]).keys.sorted(),id:\.self){ id in
                    LabeledContent((store.device.devices?[id] ?? "")+" · "+id.prefix(4).uppercased(),value:id==store.device.calendarPublisher ? "This phone":"")
                }
            }.listRowBackground(Color.card)
            NavigationLink("Alert settings") { SettingsScreen() }.listRowBackground(Color.card)
        }.canvasBackground().refreshable { await store.refreshWorkspace() }.navigationTitle("Alarms")
    }
}

struct FindScreen:View {
    @EnvironmentObject var store:Store
    @EnvironmentObject var nav:Router
    @State private var query = ""
    var body:some View {
        let hits = (store.data.items+store.events).filter { item in
            let text = [item.title,item.body,item.date,item.kind.rawValue,item.source,item.category].compactMap{$0}.joined(separator:" ")
            return query.isEmpty || text.localizedCaseInsensitiveContains(query)
        }
        List(hits) { item in
            Button { nav.editing = item } label: {
                Label {
                    VStack(alignment:.leading) {
                        Text(item.title).lineLimit(2).foregroundStyle(.white)
                        Text([item.kind.rawValue, item.date.map { Day.label($0) }].compactMap{$0}.joined(separator:" · "))
                            .font(.caption).foregroundStyle(Color.muted)
                    }
                } icon:{ Image(systemName:item.kind.symbol) }
            }.listRowBackground(Color.card)
        }.overlay { if hits.isEmpty { ContentUnavailableView.search } }
            .canvasBackground().navigationTitle("Search")
            .searchable(text:$query,placement:.navigationBarDrawer(displayMode:.always))
    }
}

struct Library:View {
    @EnvironmentObject var store:Store
    @EnvironmentObject var nav:Router
    var body:some View {
        let compact = store.data.preferences.compact
        let active = store.data.list(.alarm).filter(\.enabled).count
        ScrollView {
            VStack(alignment:.leading,spacing:19) {
                HStack(spacing:16) {
                    Text("Library").font(.system(size:38,weight:.semibold)).tracking(-1.6)
                    Spacer()
                    NavigationLink { FindScreen() } label: { Image(systemName:"magnifyingglass").frame(width:38,height:44) }
                        .accessibilityLabel("Search")
                    NavigationLink { SettingsScreen() } label: { Image(systemName:"slider.horizontal.3").frame(width:38,height:44) }
                        .accessibilityLabel("Settings and transfer")
                }.foregroundStyle(.white).padding(.top,10)
                NavigationLink { Workflows() } label: {
                    HStack(spacing:12) {
                        Image(systemName:"square.stack.3d.up").foregroundStyle(Color.lime)
                        Text("Workflows").font(.headline)
                        Spacer()
                        Text("\(store.routines.filter(\.enabled).count) active").foregroundStyle(Color.muted).font(.caption)
                        Image(systemName:"chevron.right").font(.caption)
                    }.padding(17).panel()
                }.buttonStyle(.plain)
                HStack(spacing:12) {
                    NavigationLink { Goals() } label:{
                        shelf("Goals","\(store.goals.count) total","target",.lavender)
                    }
                    NavigationLink { Alarms() } label:{
                        shelf("Alarms","\(active) active","alarm",.sky)
                    }
                }
                Button { nav.focus = true } label: {
                    HStack {
                        Image(systemName:"timer")
                        Text("Focus timer").fontWeight(.semibold)
                        Spacer()
                        TimelineView(.periodic(from:.now,by:1)) { t in
                            Text(store.timer.display(t.date)).font(.title3.weight(.medium)).monospacedDigit()
                        }
                        Image(systemName:"arrow.up.right").font(.footnote.bold())
                    }.foregroundStyle(Color.ink).padding(.horizontal,17).padding(.vertical,13).panel(.lime)
                }
                HStack {
                    Text("Notes").font(.title2.weight(.semibold))
                    Text("\(store.notes.count)").font(.subheadline).foregroundStyle(Color.muted)
                    Spacer()
                    Button { store.change { $0.workspace.preferences.compact.toggle(); $0.noteMode=$0.workspace.preferences.compact ? "List":"Grid" } } label: {
                        Image(systemName:compact ? "square.grid.2x2":"list.bullet").frame(width:44,height:44)
                    }.accessibilityLabel(compact ? "Grid view":"List view")
                    CreateButton(kind:.note).frame(width:36,height:44)
                }.foregroundStyle(.white)
                if store.notes.isEmpty { Text("Tap + to write a note.").foregroundStyle(Color.muted) }
                LazyVGrid(columns:Array(repeating:GridItem(.flexible(),spacing:12),count:compact ? 1:2),spacing:12) {
                    ForEach(store.notes) { note in
                        Paper(note:note,compact:compact)
                    }
                }
                NavigationLink { SettingsScreen() } label:{
                    HStack {
                        Label("Settings & transfer",systemImage:"gearshape")
                        Spacer()
                        Image(systemName:"chevron.right").font(.caption)
                    }.foregroundStyle(.white).padding(17).panel()
                }
            }.padding(.horizontal,20).padding(.bottom)
        }.refreshable { await store.refreshWorkspace() }.canvasBackground().toolbar(.hidden,for:.navigationBar)
    }
    func shelf(_ title:String,_ subtitle:String,_ icon:String,_ color:Color) -> some View {
        VStack(alignment:.leading,spacing:5) {
            HStack {
                Image(systemName:icon).font(.title2)
                Spacer()
                Image(systemName:"arrow.up.right")
            }.padding(.bottom,14)
            Text(title).font(.title3.bold()).tracking(-0.5)
            Text(subtitle).font(.caption.weight(.medium))
        }.padding(17).foregroundStyle(Color.ink).panel(color)
    }
}

struct Paper:View {
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    let note:Item
    let compact:Bool
    var body:some View {
        let accent = Color.swatch(note.color)
        VStack(alignment:.leading,spacing:0) {
            HStack {
                Circle().fill(accent).frame(width:8,height:8)
                Text(Day.label(note.date)).font(.caption).foregroundStyle(Color.muted)
                Spacer(minLength:0)
                Button {
                    var updated = note
                    updated.pinned = updated.pinned != true
                    store.put(updated)
                } label: {
                    Image(systemName:note.pinned == true ? "pin.fill":"pin")
                        .foregroundStyle(note.pinned == true ? .lime:Color.muted)
                        .frame(width:40,height:44)
                }.accessibilityLabel(note.pinned == true ? "Unpin":"Pin")
            }
            Button { nav.editing = note } label:{
                VStack(alignment:.leading,spacing:8) {
                    Text(note.title).font(.system(.title3,design:.serif,weight:.semibold)).lineLimit(2)
                    Text(note.body ?? "").font(.subheadline).foregroundStyle(Color.muted).lineLimit(compact ? 2:4)
                }.frame(maxWidth:.infinity,minHeight:compact ? 56:135,alignment:.topLeading)
                    .contentShape(Rectangle())
            }.buttonStyle(.plain)
        }.padding(.horizontal,15).padding(.bottom,15).panel()
    }
}
