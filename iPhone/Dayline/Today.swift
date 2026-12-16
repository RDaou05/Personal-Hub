import SwiftUI

struct Dock:View {
    @EnvironmentObject private var nav:Router
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Namespace private var active
    func tab(_ area:Area,_ name:String,_ icon:String) -> some View {
        let selected = nav.tab == area
        return Button {
            withAnimation(reduce ? nil:.snappy(duration:0.28)) { nav.tab = area }
        } label: {
            VStack(spacing:5) {
                Image(systemName:icon).font(.system(size:20,weight:.medium)).frame(height:23)
                    .symbolVariant(selected ? .fill:.none)
                Text(name).font(.system(size:10.5,weight:.semibold)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth:.infinity,minHeight:56)
            .foregroundStyle(selected ? Color.lime : Color.muted)
            .background(alignment:.top) {
                if selected {
                    Capsule().fill(Color.lime).frame(width:18,height:2).offset(y:-7)
                        .matchedGeometryEffect(id:"selection",in:active)
                }
            }.contentShape(Rectangle())
        }.accessibilityAddTraits(selected ? .isSelected:[])
    }
    var body:some View {
        HStack(spacing:2) {
            tab(.today,"Today","square.grid.2x2")
            tab(.calendar,"Calendar","calendar")
            CreateButton().padding(.horizontal,9)
            tab(.tasks,"Tasks","checklist")
            tab(.library,"Library","books.vertical")
        }
        .sensoryFeedback(.selection,trigger:nav.tab)
        .padding(.horizontal,12).padding(.top,7)
        .background(Color(red:0.086,green:0.087,blue:0.093).ignoresSafeArea(edges:.bottom))
        .overlay(alignment:.top) { Divider() }
    }
}

struct ShelfTitle:View {
    let title:String
    let count:String
    var body:some View {
        HStack(spacing:8) {
            Text(title).font(.title3.bold()).tracking(-0.6).foregroundStyle(.white)
            Text(count).font(.subheadline).foregroundStyle(Color.muted)
            Spacer()
            Image(systemName:"arrow.up.right").foregroundStyle(Color.muted)
        }.frame(minHeight:44)
    }
}


// Layered silhouettes share the desktop calendar's palette.
struct Horizon:View {
    var body:some View {
        Canvas { context,size in
            let w = size.width, h = size.height
            let rect = CGRect(origin:.zero,size:size)
            context.fill(Path(rect),with:.linearGradient(Gradient(colors:[.ink,Color(red:0.17,green:0.21,blue:0.20),Color(red:0.28,green:0.34,blue:0.31)]),startPoint:.zero,endPoint:CGPoint(x:0,y:h)))
            let sun = min(w*0.22,h*0.35)
            context.fill(Path(ellipseIn:CGRect(x:w*0.78-sun/2,y:h*0.45,width:sun,height:sun)),with:.color(Color(red:0.85,green:0.98,blue:0.62)))
            for i in 0..<29 {
                let point = CGPoint(x:CGFloat((i*73)%101)/101*w,y:CGFloat((i*i*29)%97)/160*h)
                context.fill(Path(ellipseIn:CGRect(origin:point,size:CGSize(width:1.2,height:1.2))),with:.color(Color(white:0.69)))
            }
            func ridge(_ heights:[CGFloat],_ color:Color,_ seed:CGFloat) {
                var path = Path()
                path.move(to:CGPoint(x:0,y:h))
                for j in 0..<Int(w+2) {
                    let x = CGFloat(j)
                    let index = x/w*CGFloat(heights.count-1)
                    let i = min(heights.count-2,Int(index))
                    let base = heights[i]+(heights[i+1]-heights[i])*(index-CGFloat(i))
                    let ripple = sin(x*0.19+seed)*1.4 + cos(x*0.08+seed)*2.5 + sin(x*1.81)*0.63
                    path.addLine(to:CGPoint(x:x,y:base*h+ripple))
                }
                path.addLine(to:CGPoint(x:w,y:h))
                path.closeSubpath()
                context.fill(path,with:.color(color))
            }
            ridge([0.83,0.88,0.85,0.82,0.86,0.74,0.68,0.60,0.67,0.59,0.5],Color(red:0.49,green:0.54,blue:0.43),2)
            ridge([0.81,0.82,0.83,0.88,0.82,0.75,0.81,0.73,0.70,0.53,0.40],Color(red:0.31,green:0.39,blue:0.32),3)
            ridge([0.74,0.78,0.85,0.89,0.92,0.88,0.84,0.79,0.76,0.63,0.54],Color(red:0.20,green:0.27,blue:0.24),5)
            ridge([0.85,0.86,0.88,0.92,0.95,0.93,0.87,0.84,0.81,0.77,0.66],Color(red:0.125,green:0.17,blue:0.16),1)
            ridge([0.90,0.96,0.97,0.96,0.99,0.96,0.94,0.93,0.9,0.81,0.77],.ink,4)
        }.accessibilityHidden(true)
    }
}

struct Today:View {
    @EnvironmentObject private var store:Store
    @EnvironmentObject private var nav:Router
    func visible(_ i:Int) -> Bool { !store.data.preferences.hidden.contains(i) }
    private var greeting:String {
        let h = Day.calendar.component(.hour,from:.now)
        return h < 12 ? "Good morning" : h < 18 ? "Good afternoon":"Good evening"
    }
    var mast:some View {
        VStack(alignment:.leading,spacing:0) {
            HStack(spacing:8) {
                Brand().fill(Color.lime).frame(width:26,height:27)
                Text("Dayline").font(.system(size:20,weight:.bold)).tracking(-0.7)
                Spacer()
                NavigationLink { Workflows() } label: {
                    Image(systemName:"square.stack.3d.up").frame(width:38,height:44)
                }.accessibilityLabel("Workflows")
                NavigationLink { FindScreen() } label: {
                    Image(systemName:"magnifyingglass").frame(width:38,height:44)
                }.accessibilityLabel("Search")
                NavigationLink { SettingsScreen() } label: {
                    Text(String(store.data.name.prefix(1)).uppercased()).font(.subheadline.bold()).foregroundStyle(Color.ink)
                        .frame(width:33,height:33).background(Color.lavender,in:Circle())
                        .frame(width:40,height:44)
                }.accessibilityLabel("Settings and transfer")
            }.padding(.top,3)
            Spacer(minLength:18)
            Button { nav.day = .now } label: {
                VStack(alignment:.leading,spacing:4) {
                    Text(Day.calendar.isDateInToday(nav.day) ? greeting+", "+store.data.name:"Return to today")
                        .font(.subheadline.weight(.medium)).foregroundStyle(Color(white:0.84)).lineLimit(1)
                    Text(nav.day,format:.dateTime.weekday(.wide)).font(.system(size:37,weight:.semibold)).tracking(-1.65)
                    Text(nav.day,format:.dateTime.month(.wide).day())
                        .font(.system(size:28,design:.serif)).tracking(-0.65)
                }.frame(maxWidth:230,alignment:.leading).lineLimit(1).minimumScaleFactor(0.74)
            }
            Spacer(minLength:46)
        }.frame(minHeight:212).padding(.horizontal,21).foregroundStyle(.white)
        .background { Horizon().ignoresSafeArea(edges:.top) }
    }
    var body:some View {
        ScrollView {
            mast
            VStack(spacing:20) {
                if visible(0) { DayStrip() }
                if visible(1) || visible(2) {
                    HStack(spacing:16) {
                        if visible(1) { FocusStrip() }
                        if visible(1) && visible(2) { Divider().frame(height:34) }
                        if visible(2) {
                            let items = store.reminders
                            Button { nav.tab = .tasks } label: {
                                HStack(spacing:10) {
                                    ProgressArc(done:items.filter(\.complete).count,total:items.count,small:true).frame(width:46,height:36)
                                    VStack(alignment:.leading,spacing:2) {
                                        Text("Tasks").font(.subheadline.weight(.medium))
                                        Text("\(items.filter { !$0.complete }.count) open").font(.caption).foregroundStyle(Color.muted)
                                    }
                                }.frame(maxWidth:.infinity,minHeight:48)
                            }
                        }
                    }.padding(.horizontal,14).padding(.vertical,9).background(Color.card,in:RoundedRectangle(cornerRadius:14))
                        .buttonStyle(.plain)
                }
                if visible(0) { DailyPlan() }
                if visible(2) {
                    VStack(spacing:0) {
                        Button { nav.tab = .tasks } label: { ShelfTitle(title:"Tasks",count:"\(store.reminders.filter { !$0.complete }.count) open") }
                        if store.reminders.isEmpty { Button("Add a task") { nav.add(.reminder) }.frame(minHeight:48) }
                        ForEach(store.reminders.prefix(5)) { item in TaskRow(item:item); Divider() }
                    }
                }
                if visible(3) { GoalSummary() }
                if visible(4) {
                    VStack(spacing:0) {
                        Button { nav.tab = .library } label: { ShelfTitle(title:"Notes",count:"\(store.notes.count)") }
                        if store.notes.isEmpty { Button("New note") { nav.add(.note) }.frame(minHeight:48) }
                        ForEach(store.notes.prefix(3)) { item in
                            Button { nav.editing = item } label: {
                                VStack(alignment:.leading,spacing:4) {
                                    HStack {
                                        if item.pinned == true { Image(systemName:"pin.fill").foregroundStyle(Color.lime) }
                                        Text(item.title).font(.system(.title3,design:.serif)).lineLimit(1)
                                        Spacer()
                                        Text(Day.label(item.date)).font(.caption).foregroundStyle(Color.muted)
                                    }
                                    Text(item.body ?? "").font(.subheadline).foregroundStyle(Color.muted).lineLimit(1)
                                }.padding(.vertical,11).contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            Divider()
                        }
                    }
                }
                NavigationLink { SettingsScreen() } label: {
                    Label(store.data.items.contains { $0.sample == true } ? "Customize · Includes examples":"Customize Today",systemImage:"slider.horizontal.3")
                        .font(.footnote).foregroundStyle(Color.muted).frame(minHeight:44)
                }
            }.padding(.horizontal,21).padding(.bottom,22)
        }.refreshable { await store.refreshWorkspace() }.canvasBackground().toolbar(.hidden,for:.navigationBar)
    }
}
struct FocusStrip:View {
    @EnvironmentObject var store:Store
    @EnvironmentObject var nav:Router
    var body:some View {
        HStack(spacing:9) {
            Button { store.change { $0.timer.toggle() } } label: {
                Image(systemName:store.timer.running ? "pause.fill":"play.fill")
                    .font(.subheadline).foregroundStyle(Color.ink).frame(width:38,height:38).background(Color.lime,in:Circle())
                    .frame(width:44,height:44)
            }.accessibilityLabel(store.timer.running ? "Pause focus":"Start focus")
            Button { nav.focus = true } label: {
                VStack(alignment:.leading,spacing:1) {
                    Text("Focus").font(.caption).foregroundStyle(Color.muted)
                    TimelineView(.periodic(from:.now,by:1)) { t in
                        Text(store.timer.display(t.date)).monospacedDigit().font(.system(size:21,weight:.medium))
                    }
                }.frame(minHeight:44)
            }.accessibilityLabel("Expand focus timer")
        }.lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth:.infinity)
    }
}

struct DailyPlan:View {
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    var body:some View {
        let items = store.schedule(nav.day)
        VStack(spacing:10) {
            HStack {
                Button { nav.tab = .calendar } label: {
                    HStack {
                        Text("Schedule").foregroundStyle(.white).font(.title3.bold()).tracking(-0.55)
                        Text("\(items.count)").foregroundStyle(Color.muted)
                    }.frame(minHeight:44)
                }
                Spacer()
                ForEach([-1,1],id:\.self) { n in
                    Button { nav.day = Day.add(n*7,to:nav.day) } label: {
                        Image(systemName:n<0 ? "chevron.left":"chevron.right").font(.subheadline.weight(.medium)).foregroundStyle(Color.muted).frame(width:32,height:44)
                    }.accessibilityLabel(n<0 ? "Previous week":"Next week")
                }
                Button { nav.add(.event) } label: { Image(systemName:"plus").frame(width:36,height:44) }.accessibilityLabel("Add event")
            }
            if items.contains(where:{$0.time != nil}) { TimeScale(items:items) }
            Agenda()
        }
    }
}
struct TimeScale:View {
    let items:[Item]
    func minutes(_ t:String) -> Int { (Int(t.prefix(2)) ?? 0)*60+(Int(t.suffix(2)) ?? 0) }
    var body:some View {
        VStack(spacing:5) {
            Canvas { context,size in
                for i in 0..<96 {
                    let active = items.first { item in
                        guard let from = item.time else { return false }
                        return minutes(from) < 15*(i+1) && (item.end.map(minutes) ?? 1440) > 15*i
                    }
                    let color = active.map { EventRow(item:$0,last:true).look.0 } ?? Color(white:i%4 == 0 ? 0.46:0.27)
                    let height:CGFloat = active != nil ? 21:i%4 == 0 ? 13:8
                    let w = size.width/96
                    context.fill(Path(CGRect(x:w*CGFloat(i),y:21-height,width:max(1,w-1.45),height:height)),with:.color(color))
                }
            }.frame(height:21)
            HStack { Text("12 AM"); Spacer();Text("6 AM");Spacer();Text("Noon");Spacer();Text("6 PM");Spacer();Text("12 AM") }
                .foregroundStyle(Color.muted).font(.caption2)
        }.padding(.bottom,5).accessibilityHidden(true)
    }
}
