import SwiftUI

// Draw the Dayline timer as a stack of elliptical cross sections, back to front.
struct Filaments:View {
    @Environment(\.accessibilityReduceMotion) private var reduce
    @EnvironmentObject var store:Store
    var printStyle = false
    private static let circle = (0...54).map { n -> (Double,Double) in
        let t = Double(n)*2*Double.pi/54
        return (cos(t),sin(t))
    }
    var body:some View {
        let still = reduce || !store.data.preferences.motion
        TimelineView(.animation(minimumInterval:1/15,paused:still)) { timeline in
            let phase = still ? 0.65 : 0.75+0.78*sin(timeline.date.timeIntervalSinceReferenceDate/7.4)
            Canvas(opaque:false,rendersAsynchronously:true) { context,size in
                let unit = min(size.width,size.height)/3.45
                context.translateBy(x:size.width/2,y:size.height/2)
                context.rotate(by:.radians(-0.99+0.32*cos(phase*0.65)))
                context.scaleBy(x:unit,y:unit)
                let tilt = 0.88+0.12*sin(phase)
                let ca = cos(tilt), sa = sin(tilt)
                var sections:[(Double,Path,Double)] = []
                let count = printStyle ? 116 : 154
                for n in 0..<count {
                    let t = 2*Double.pi*Double(n)/Double(count)
                    let r = 0.98+0.13*sin(3*(t+phase*0.24))
                    let z = 0.3*sin(2*t+phase)+0.12*cos(3*t-phase)
                    let twist = 1.5*t+0.8*phase
                    let cs = cos(twist), sn = sin(twist)
                    let x = cos(t), y = sin(t)
                    var path = Path()
                    for (j,point) in Self.circle.enumerated() {
                        let u = 0.66*point.0, v = 0.32*point.1
                        let radius = r+u*cs-v*sn
                        let depth = z+u*sn+v*cs
                        let p = CGPoint(x:radius*x,y:radius*y*ca-depth*sa)
                        if j == 0 { path.move(to:p) } else { path.addLine(to:p) }
                    }
                    sections.append((r*y*sa+z*ca,path,t))
                }
                for (front,path,t) in sections.sorted(by: { $0.0 < $1.0 }) {
                    let light = max(0,min(1,0.46+0.27*cos(3*t+phase)+0.17*sin(t+1)+0.16*front))
                    if printStyle {
                        context.fill(path,with:.color(Color.ink))
                        context.stroke(path,with:.color(.lime),lineWidth:0.008+light*0.012)
                        continue
                    }
                    context.fill(path,with:.color(Color.ink.opacity(0.19-0.09*light)))
                    let color = Color(hue:(79+12*sin(t))/360,saturation:0.96-0.45*light,brightness:0.65+0.35*light)
                    context.stroke(path,with:.color(color.opacity(0.34+0.62*light)),lineWidth:0.012)
                }
            }
        }.allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct TimerControls:View {
    var dark = false
    @EnvironmentObject var store:Store
    var body:some View {
        let timer = store.timer
        HStack(spacing:10) {
            Button {
                store.change { $0.timer.toggle() }
            } label: {
                Label(timer.running ? "Pause" : (timer.left == timer.minutes*60 || timer.left == 0 ? "Start focus":"Resume"),
                      systemImage:timer.running ? "pause.fill":"play.fill")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(dark ? .white : Color.ink)
                    .padding(.horizontal,16).frame(minHeight:44)
                    .background(dark ? Color.ink:Color.lime,in:Capsule())
            }
            Button { store.change { $0.timer.reset() } } label: {
                Image(systemName:"arrow.counterclockwise").fontWeight(.medium)
                    .frame(width:44,height:44).foregroundStyle(dark ? Color.ink : .white)
                    .background(dark ? Color.lime : Color(white:0.21),in:Circle())
                    .overlay { if dark { Circle().stroke(Color.ink,lineWidth:1.4) } }
            }.accessibilityLabel("Reset timer")
        }
    }
}
struct ClockDigits:View {
    @EnvironmentObject var store:Store
    var expanded = false
    var body:some View {
        TimelineView(.periodic(from:.now,by:1)) { now in
            Text(store.timer.display(now.date))
                .font(.system(size:expanded ? 98 : 58,weight:.medium))
                .monospacedDigit().tracking(expanded ? -5 : -3.6)
                .minimumScaleFactor(0.52).lineLimit(1)
                .accessibilityLabel("Time remaining "+store.timer.display(now.date))
        }
    }
}
struct SessionDial:View {
    @EnvironmentObject var store:Store
    var body:some View {
        ZStack {
            Filaments().padding(27)
            TimelineView(.periodic(from:.now,by:1)) { moment in
                let elapsed = 1-Double(store.timer.remaining(moment.date))/Double(store.timer.minutes*60)
                Canvas { context,size in
                    let r = min(size.width,size.height)*0.48
                    context.translateBy(x:size.width/2,y:size.height/2)
                    for i in 0..<120 {
                        let major = i % 10 == 0
                        let length:CGFloat = major ? 12:5
                        let line = CGRect(x:-0.8,y:-r,width:1.6,height:length)
                        let color:Color = Double(i)/120 < elapsed ? .lime : Color(white:major ? 0.7:0.3)
                        context.fill(Path(roundedRect:line,cornerRadius:1),with:.color(color))
                        context.rotate(by:.degrees(3))
                    }
                    context.rotate(by:.degrees(360*elapsed))
                    context.fill(Path(ellipseIn:CGRect(x:-4,y:-r-4,width:8,height:8)),with:.color(.lime))
                }
            }
        }.aspectRatio(1,contentMode:.fit).accessibilityHidden(true)
    }
}

struct FocusScreen:View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) var dismiss
    @State private var showSettings = false
    @State private var minutes = 25
    var body: some View {
        NavigationStack {
            GeometryReader { geo in
                ViewThatFits(in:.vertical) {
                    VStack(spacing:20) {
                        Spacer(minLength:0)
                        SessionDial().frame(height:min(geo.size.width-22,geo.size.height*0.52))
                        ClockDigits(expanded:true)
                        TimerControls()
                        Spacer(minLength:0)
                    }
                    HStack {
                        SessionDial()
                        VStack { ClockDigits(expanded:true); TimerControls() }
                    }
                }.frame(width:geo.size.width,height:geo.size.height)
            }
            .canvasBackground()
            .navigationTitle("Focus").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.cancellationAction) { Button("Done") { dismiss() } }
                ToolbarItem(placement:.primaryAction) {
                    Button { minutes = store.timer.minutes; showSettings = true } label: {
                        Image(systemName:"slider.horizontal.3")
                    }.accessibilityLabel("Session length")
                }
            }
            .sheet(isPresented:$showSettings) {
                NavigationStack {
                    Form {
                        Picker("Minutes",selection:$minutes) {
                            ForEach(1...180,id:\.self) { Text("\($0) min").tag($0) }
                        }.pickerStyle(.wheel)
                        Text("Applying a duration resets the timer.").font(.footnote).foregroundStyle(.secondary)
                    }.navigationTitle("Session length").navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        Button("Apply") { store.change { $0.timer.reset(minutes) }; showSettings = false }
                    }
                }.presentationDetents([.medium,.large])
            }
        }.modifier(Alerts())
    }
}
