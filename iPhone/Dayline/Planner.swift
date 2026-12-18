import SwiftUI

struct DayStrip:View {
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    var body:some View {
        let selected = Day.key(nav.day)
        let busy = Set((store.data.list(.event)+store.events).compactMap(\.date))
        HStack(spacing:3) {
            ForEach(Day.week(nav.day),id:\.self) { day in
                let key = Day.key(day)
                let active = key == selected
                Button {
                    nav.day = day
                } label: {
                    VStack(spacing:5) {
                        Text(day,format:.dateTime.weekday(.abbreviated))
                            .font(.caption.weight(.medium))
                            .foregroundStyle(active ? Color.ink : Color.muted)
                        Text(day,format:.dateTime.day()).font(.headline)
                        Circle().fill(active ? Color.ink : Color.lime).frame(width:4,height:4)
                            .opacity(busy.contains(key) ? 1:0)
                    }
                    .lineLimit(1).minimumScaleFactor(0.75)
                    .frame(maxWidth:.infinity).padding(.vertical,9)
                    .foregroundStyle(active ? Color.ink : .white)
                    .background(active ? Color.lime : .clear,in:RoundedRectangle(cornerRadius:14))
                    .contentShape(Rectangle())
                }.accessibilityLabel(day.formatted(date:.complete,time:.omitted))
                    .accessibilityAddTraits(active ? .isSelected:[])
            }
        }.gesture(DragGesture(minimumDistance:30).onEnded { gesture in
            if abs(gesture.translation.width) > abs(gesture.translation.height) {
                nav.day = Day.add(gesture.translation.width < 0 ? 7 : -7,to:nav.day)
            }
        })
    }
}
struct Agenda:View {
    var workID:String? = nil
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    var body:some View {
        let rows = store.schedule(nav.day).filter { workID == nil || $0.calendarID == workID }
        if rows.isEmpty {
            Text(workID == nil ? "No events scheduled":"No work events").foregroundStyle(Color.muted).frame(minHeight:75)
        }
        ForEach(rows) { item in
            Button { nav.editing = item } label: {
                EventRow(item:item,last:item.id == rows.last?.id)
            }.buttonStyle(.plain)
        }
    }
}
struct EventRow:View {
    let item:Item
    let last:Bool
    var look:(Color,String) {
        if let status=WorkStatus(rawValue:item.availability ?? ""), item.source != nil {
            return (status.tint(item.color),status.glyph)
        }
        if item.source != nil { return (.sky,"calendar") }
        if item.category == "Health" { return (.lime,"dumbbell") }
        if item.category == "Personal" { return (.apricot,"person.2") }
        if item.title.localizedCaseInsensitiveContains("design") { return (.sky,"diamond") }
        return (.lavender,"video")
    }
    var body:some View {
        let (color,symbol) = look
        let start = item.time.flatMap { Day.date("2026-01-15",at:$0) }
        let end = item.end.flatMap { Day.date("2026-01-15",at:$0) }
        HStack(spacing:14) {
            VStack(alignment:.leading,spacing:3) {
                Text(start.map { d in
                    let hour = Day.calendar.component(.hour,from:d)
                    let minute = Day.calendar.component(.minute,from:d)
                    return String(format:"%d:%02d",hour % 12 == 0 ? 12 : hour % 12,minute)
                } ?? "All day")
                    .font(.system(size:18,weight:.semibold)).tracking(-0.5).lineLimit(1).minimumScaleFactor(0.65)
                if let start {
                    Text(Day.calendar.component(.hour,from:start) < 12 ? "AM":"PM").font(.caption2.weight(.medium)).foregroundStyle(Color.muted)
                }
            }.frame(width:52,alignment:.leading)
            Image(systemName:symbol).font(.system(size:18,weight:.semibold))
                .foregroundStyle(Color.ink).frame(width:43,height:43)
                .background(color,in:RoundedRectangle(cornerRadius:14))
            VStack(alignment:.leading,spacing:5) {
                Text(item.title).font(.system(.body,weight:.semibold)).tracking(-0.3).lineLimit(2)
                let duration = start.flatMap { s in end.map { e in
                    Duration.seconds(e.timeIntervalSince(s)).formatted(.units(allowed:[.hours,.minutes],width:.abbreviated))
                }}
                Text([item.source ?? item.category,item.availability.flatMap{WorkStatus(rawValue:$0)?.label}.flatMap{$0.lowercased()==item.title.lowercased() ? nil:$0},duration].compactMap{$0}.joined(separator:"  ·  "))
                    .font(.caption).foregroundStyle(Color.muted).lineLimit(1)
            }
            Spacer(minLength:0)
            Image(systemName:"chevron.right").font(.caption.weight(.medium)).foregroundStyle(Color.muted)
        }
        .frame(minHeight:62).contentShape(Rectangle())
        .overlay(alignment:.bottom) { if !last { Divider().offset(y:5) } }
    }
}

struct Planner:View {
    var workOnly:Bool { store.device.workOnly ?? false }
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    private var first:Date {
        Day.calendar.date(from:Day.calendar.dateComponents([.year,.month],from:nav.day))!
    }
    func step(_ n:Int) {
        nav.day = Day.calendar.date(byAdding:.month,value:n,to:nav.day) ?? .now
    }
    var body:some View {
        let workID = workOnly ? store.work?.id:nil
        ScrollView {
            VStack(alignment:.leading,spacing:19) {
                HStack {
                    Text(nav.day,format:.dateTime.month(.wide)).font(.system(size:34,weight:.semibold)).tracking(-1.4)
                    Text(nav.day,format:.dateTime.year()).font(.system(size:32,design:.serif)).italic().foregroundStyle(Color.lime)
                    Spacer()
                    ForEach([-1,1],id:\.self) { n in
                        Button { step(n) } label: {
                            Image(systemName:n<0 ? "chevron.left":"chevron.right")
                                .frame(width:39,height:39).foregroundStyle(.white).background(Color.card,in:Circle())
                        }.accessibilityLabel(n<0 ? "Previous month":"Next month")
                    }
                }.lineLimit(1).minimumScaleFactor(0.65).padding(.top,9)
                Picker("Calendar view",selection:Binding(get:{store.device.calendarMode ?? "Month"},set:{ mode in store.change { $0.calendarMode=mode } })) {
                    Text("Month").tag("Month")
                    Text("Agenda").tag("Agenda")
                }.pickerStyle(.segmented)
                if store.work != nil {
                    Picker("Show",selection:Binding(get:{workOnly},set:{ flag in store.change { $0.workOnly=flag } })) {
                        Text("All calendars").tag(false)
                        Text("Work only").tag(true)
                    }.pickerStyle(.segmented)
                }
                if store.device.calendarMode == "Agenda" {
                    MonthAgenda(first:first,workID:workID)
                } else {
                    MonthGrid(first:first,workID:workID)
                        .gesture(DragGesture(minimumDistance:36).onEnded { g in
                            if abs(g.translation.width)>abs(g.translation.height) { step(g.translation.width<0 ? 1:-1) }
                        })
                    HStack {
                        Text(nav.day,format:.dateTime.weekday(.wide).month(.abbreviated).day()).font(.headline)
                        Spacer()
                        Button("Today") { nav.day = .now }.font(.subheadline.weight(.medium))
                    }
                    VStack(spacing:10) { Agenda(workID:workID) }
                }
                NavigationLink { CalendarNotificationSettings(delivery:store.calendarDelivery) } label: {
                    Label("Calendar notifications",systemImage:"bell.badge").font(.footnote.weight(.medium)).frame(maxWidth:.infinity,minHeight:44)
                }
                NavigationLink { WorkCalendar() } label: {
                    Label(store.device.calendars ? "Calendars · "+store.calendarStatus : "Teams & work calendar",systemImage:"link")
                        .font(.footnote.weight(.medium)).frame(maxWidth:.infinity,minHeight:44)
                }
            }.padding(.horizontal,20)
        }.refreshable { await store.refreshWorkspace() }.canvasBackground().toolbar(.hidden,for:.navigationBar)
    }
}

struct MonthAgenda:View {
    let first:Date
    var workID:String?
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store

    var body:some View {
        let month=Day.key(first).prefix(7)
        let visible=(store.data.list(.event)+store.events).filter {
            $0.date?.prefix(7)==month && (workID == nil || workID == $0.calendarID)
        }
        let groups=Dictionary(grouping:visible,by:{$0.date ?? ""})
        HStack {
            Text("\(visible.count) entries").foregroundStyle(Color.muted)
            Spacer()
            Button("Today") { nav.day = .now }
        }
        if groups.isEmpty { Text("No events this month").foregroundStyle(Color.muted) }
        LazyVStack(alignment:.leading,spacing:12) {
            ForEach(groups.keys.sorted(),id:\.self) { key in
                if let date=Day.date(key) {
                    Button {
                        nav.day=date
                        store.change { $0.calendarMode="Month" }
                    } label: {
                        Text(date,format:.dateTime.weekday(.wide).month(.abbreviated).day())
                            .font(.headline).padding(.top,8)
                    }
                    let rows=(groups[key] ?? []).sorted { ($0.time ?? "") < ($1.time ?? "") }
                    ForEach(rows) { event in
                        Button { nav.editing=event } label: {
                            EventRow(item:event,last:event.id==rows.last?.id)
                        }.buttonStyle(.plain)
                    }
                }
            }
        }
    }
}

struct MonthGrid:View {
    let first:Date
    var workID:String? = nil
    @EnvironmentObject var nav:Router
    @EnvironmentObject var store:Store
    var body:some View {
        let start = Day.week(first)[0]
        let rows = Day.calendar.isDate(Day.add(35,to:start),equalTo:first,toGranularity:.month) ? 6:5
        let visible = (store.data.list(.event)+store.events).filter { workID == nil || $0.calendarID == workID }
        let schedule = Dictionary(grouping:visible,by:{$0.date ?? ""})
        LazyVGrid(columns:Array(repeating:GridItem(.flexible(),spacing:1),count:7),spacing:3) {
            ForEach(Day.week(first),id:\.self) { d in
                Text(d,format:.dateTime.weekday(.abbreviated)).font(.caption.weight(.medium)).foregroundStyle(Color.muted).padding(.bottom,8)
            }
            ForEach(0..<(7*rows),id:\.self) { i in
                let day = Day.add(i,to:start)
                let events = schedule[Day.key(day)] ?? []
                let active = Day.calendar.isDate(day,inSameDayAs:nav.day)
                let other = !Day.calendar.isDate(day,equalTo:first,toGranularity:.month)
                Button { nav.day = day } label: {
                    VStack(spacing:4) {
                        Text(day,format:.dateTime.day()).font(.system(size:16,weight:.medium))
                            .foregroundStyle(active ? Color.ink:other ? Color(white:0.49):Day.calendar.isDateInToday(day) ? Color.lime:.white)
                        HStack(spacing:2) {
                            ForEach(events.prefix(3)) { x in
                                Circle().fill(active && x.availability==nil ? Color.ink:EventRow(item:x,last:true).look.0).frame(width:4,height:4)
                            }
                        }.frame(height:4)
                    }.frame(maxWidth:.infinity,minHeight:44)
                        .background(active ? Color.lime:Color.card,in:RoundedRectangle(cornerRadius:13))
                }.accessibilityLabel(day.formatted(date:.complete,time:.omitted)+", \(events.count) events")
                    .accessibilityAddTraits(active ? .isSelected:[])
            }
        }.padding(.vertical,17).padding(.horizontal,9).panel()
    }
}
