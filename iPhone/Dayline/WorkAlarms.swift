import AlarmKit
import AVFoundation
import ActivityKit
import AudioToolbox
import AppIntents
import CryptoKit
import Foundation
import SwiftUI

@available(iOS 26.0,*)
private struct WorkAlarmMetadata:AlarmMetadata {}

@available(iOS 26.0,*)
extension Store {
    func enableWorkRinging() async {
        guard let owner=login?.id,!locked else {return}
        do {
            let permission=try await AlarmManager.shared.requestAuthorization()
            guard owner==login?.id,!locked else {return}
            guard permission == .authorized else {
                message="Alarm access is off. You can enable it in iPhone Settings."
                return
            }
            change { $0.workRinging=true }
        } catch { message=error.localizedDescription }
    }

    // An edited time or message replaces the old system alarm. The prefix
    // reserves these identifiers for Dayline's work availability rules.
    private func alarmID(_ run:AlarmOccurrence,owner:String) -> UUID {
        let key="\(owner)|\(run.key)|\(run.date.timeIntervalSince1970)"
        let hash=Array(SHA256.hash(data:Data(key.utf8)))
        return UUID(uuid:(0xda,0x71,0x1e,0x01,hash[0],hash[1],hash[2],hash[3],
            hash[4],hash[5],hash[6],hash[7],hash[8],hash[9],hash[10],hash[11]))
    }

    private func digest(_ text:String)->String { Data(SHA256.hash(data:Data(text.utf8))).base64EncodedString() }

    func systemIsRinging(_ occurrence:String)->Bool {
        guard let alarms=try? AlarmManager.shared.alarms else {return false}
        return alarms.contains { alarm in
            guard UserDefaults.standard.string(forKey:"alarm."+alarm.id.uuidString)==occurrence else {return false}
            if alarm.state == .alerting {return true}
            if case .fixed(let date)=alarm.schedule,alarm.state == .scheduled {
                return abs(date.timeIntervalSinceNow)<2
            }
            return false
        }
    }

    func updateWorkAlarms(_ runs:[AlarmOccurrence],owner:String?) async -> Set<String> {
        let manager=AlarmManager.shared
        guard manager.authorizationState == .authorized else {
            if device.workRinging==true { workAlarmStatus="Alarm access is off. Check iPhone Settings." }
            return []
        }
        let wanted=runs
        var scheduled=Set<String>()
        do {
            let existing=try manager.alarms
            let current=Set(existing.map(\.id))
            let defaults=UserDefaults.standard
            let registered=Set(defaults.stringArray(forKey:"alarmIndex") ?? [])
            let active=Set(existing.map{$0.id.uuidString})
            for stale in registered.subtracting(active) {
                defaults.removeObject(forKey:"alarm."+stale)
                defaults.removeObject(forKey:"body."+stale)
            }
            var index=registered.intersection(active)
            defer {defaults.set(Array(index),forKey:"alarmIndex")}
            let stopped=Set((device.stops ?? [:]).keys)
            let ids=Set(wanted.map{alarmID($0,owner:owner ?? "")})
            for alarm in existing where alarm.id.uuidString.hasPrefix("DA711E01") && !ids.contains(alarm.id) {
                let key=UserDefaults.standard.string(forKey:"alarm."+alarm.id.uuidString)
                let dismissed=key.map{stopped.contains($0)} ?? false
                let off=owner==nil || device.workRinging != true
                if alarm.state == .alerting && (dismissed || off) {
                    try manager.stop(id:alarm.id)
                } else if alarm.state == .scheduled {
                    if !off && !dismissed,case .fixed(let when)=alarm.schedule,abs(when.timeIntervalSinceNow)<2 {continue}
                    try manager.cancel(id:alarm.id)
                }
            }
            guard let owner else {return []}
            for run in wanted {
                guard !Task.isCancelled,login?.id==owner else {return scheduled}
                let id=alarmID(run,owner:owner)
                let tone=Ringtone.lookup(run.tone)
                // Re-register pre-upgrade alarms with the explicit dismissal action.
                let signature=digest("explicit-dismiss-v1|"+run.body+"|"+tone.id)
                if !current.contains(id) || UserDefaults.standard.string(forKey:"body."+id.uuidString) != signature {
                    if current.contains(id) { try manager.cancel(id:id) }
                    let dismiss=AlarmButton(text:"Dismiss everywhere",textColor:.white,systemImageName:"checkmark.circle.fill")
                    let alert:AlarmPresentation.Alert
                    if #available(iOS 26.1,*) {
                        alert=AlarmPresentation.Alert(title:"\(run.body)",secondaryButton:dismiss,secondaryButtonBehavior:.custom)
                    } else {
                        let stop=AlarmButton(text:"Stop",textColor:.white,systemImageName:"stop.fill")
                        alert=AlarmPresentation.Alert(title:"\(run.body)",stopButton:stop,secondaryButton:dismiss,secondaryButtonBehavior:.custom)
                    }
                    let attributes=AlarmAttributes<WorkAlarmMetadata>(presentation:AlarmPresentation(alert:alert),tintColor:.lime)
                    _=try await manager.schedule(id:id,configuration:.alarm(schedule:.fixed(run.date),attributes:attributes,stopIntent:nil,secondaryIntent:DismissDaylineEverywhere(owner,run.key,id.uuidString),sound:tone.url==nil ? .default:.named(tone.id+".wav")))
                    index.insert(id.uuidString)
                    UserDefaults.standard.set(run.key,forKey:"alarm."+id.uuidString)
                    UserDefaults.standard.set(signature,forKey:"body."+id.uuidString)
                }
                scheduled.insert(run.key)
            }
            workAlarmStatus="\(scheduled.count) scheduled · next 30 alarms"
        } catch { workAlarmStatus="\(scheduled.count) scheduled. "+error.localizedDescription }
        return scheduled
    }
}

@available(iOS 26.0,*)
// Older scheduled alarms may still reference this intent before the first
// schedule refresh. iOS may invoke it on swipe, so it must never publish a stop.
struct StopDaylineAlarm:LiveActivityIntent {
    static var title:LocalizedStringResource="Stop on this iPhone"
    static var isDiscoverable:Bool {false}
    @Parameter(title:"Account") var owner:String
    @Parameter(title:"Occurrence") var occurrence:String
    func perform() async throws -> some IntentResult { .result() }
}

@available(iOS 26.0,*)
struct DismissDaylineEverywhere:LiveActivityIntent {
    static var title:LocalizedStringResource="Dismiss Dayline alarm"
    static var isDiscoverable:Bool {false}
    @Parameter(title:"Account") var owner:String
    @Parameter(title:"Occurrence") var occurrence:String
    @Parameter(title:"Alarm") var alarmID:String
    init(){}
    init(_ owner:String,_ occurrence:String,_ alarmID:String){
        self.owner=owner;self.occurrence=occurrence;self.alarmID=alarmID
    }
    @MainActor func perform() async throws -> some IntentResult {
        if let id=UUID(uuidString:alarmID),UserDefaults.standard.string(forKey:"alarm."+id.uuidString)==occurrence {
            try? AlarmManager.shared.stop(id:id)
        }
        let store=Store.shared
        // A locked phone may not have access to its signed-in session yet.
        var pending=UserDefaults.standard.dictionary(forKey:"explicitDismissals."+owner) as? [String:Double] ?? [:]
        pending[occurrence]=Date.now.milliseconds.rounded()
        UserDefaults.standard.set(pending,forKey:"explicitDismissals."+owner)
        if store.checking {
            for _ in 0..<20 where store.checking { try? await Task.sleep(for:.milliseconds(100)) }
        }
        if store.login?.id==owner && !store.locked {
            store.consumeDismissals()
            if store.device.cloudActive==true {
                await store.sync.refresh()
                if UIApplication.shared.applicationState == .background { store.sync.stop() }
            }
        }
        return .result()
    }
}

struct AlarmAccess:View {
    @EnvironmentObject var store:Store
    var body:some View {
        if #available(iOS 26.0,*) {
            Toggle("Ring with iPhone alarms",isOn:Binding(get:{store.device.workRinging==true},set:{ enabled in
                if enabled { Task { await store.enableWorkRinging() } }
                else { store.change { $0.workRinging=false } }
            }))
            if store.device.workRinging==true {
                Text("Tap Dismiss everywhere on the system alarm to stop all devices. Swiping away or using Stop affects only this iPhone.").font(.footnote).foregroundStyle(.secondary)
            }
            Text(store.device.workRinging==true ? store.workAlarmStatus:"Enable for system alarms while locked or outside Dayline. Otherwise alarms ring only with Dayline open.")
                .font(.footnote).foregroundStyle(.secondary)
        } else { Text("Keep Dayline open to hear alarms. System alarms require iOS 26.").font(.footnote) }
    }
}

struct AlarmDevices:View {
    @EnvironmentObject var store:Store
    @Binding var targets:[String]?
    let existing:Bool
    var body:some View {
        let devices=store.device.devices ?? [:]
        let selected=store.device.destinations(targets,existing:existing)
        Section("Ring on"){
            ForEach(Set(Array(devices.keys)+selected).sorted(),id:\.self){ id in
                Button {
                    targets=selected.contains(id) ? selected.filter{$0 != id}:selected+[id]
                } label:{
                    HStack {
                        Label((devices[id] ?? "Unavailable")+" · "+id.prefix(4).uppercased(),systemImage:devices[id]=="iPhone" ? "iphone":"desktopcomputer")
                        Spacer()
                        if id==store.device.calendarPublisher {Text("This phone").font(.caption).foregroundStyle(.secondary)}
                        Image(systemName:selected.contains(id) ? "checkmark.circle.fill":"circle").foregroundStyle(selected.contains(id) ? Color.lime:Color.secondary)
                    }
                }.foregroundStyle(.primary).accessibilityValue(selected.contains(id) ? "Selected":"Not selected")
            }
            if selected.isEmpty { Text("Select at least one device.").foregroundStyle(.orange) }
            if store.device.routes(selected) { AlarmAccess() }
        }
    }
}

struct RingScreen:View {
    let title:String
    let track:Ringtone
    let dismiss:()->Void
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var start=Date.now
    private let cream=Color(red:1,green:0.9,blue:0.74)
    private func color(_ rgb:Int)->Color {
        Color(red:Double(rgb>>16)/255,green:Double((rgb>>8)&255)/255,blue:Double(rgb&255)/255)
    }
    private func scenery(_ context:inout GraphicsContext,_ size:CGSize,_ date:Date){
        let w=size.width,h=size.height,x=w/2,y=h*0.525
        let t=reduced ? 0:date.timeIntervalSince(start)
        let sky=Gradient(stops:zip([0x111321,0x292036,0x61354a,0xde7053,0xffbc71,0xffdc92],[0.0,0.2,0.32,0.44,0.51,0.57]).map{Gradient.Stop(color:color($0),location:$1)})
        let rect=Path(CGRect(origin:.zero,size:size))
        context.fill(rect,with:.linearGradient(sky,startPoint:.zero,endPoint:CGPoint(x:0,y:h)))
        let center=CGPoint(x:x,y:y)
        context.fill(rect,with:.radialGradient(Gradient(colors:[color(0xffdf87),color(0xff8950).opacity(0.17),.clear]),center:center,startRadius:0,endRadius:h*0.42))
        for i in 1...64 {
            let u=(Double(i)*0.618).truncatingRemainder(dividingBy:1)
            let v=(Double(i*i)*0.137).truncatingRemainder(dividingBy:1)
            context.fill(Path(ellipseIn:CGRect(x:u*w,y:v*h*0.3,width:1.4,height:1.4)),with:.color(cream.opacity(0.5+0.26*sin(t+Double(i)))))
        }
        func point(_ angle:Double,_ radius:Double)->CGPoint {
            CGPoint(x:x+cos(angle)*radius,y:y+sin(angle)*radius)
        }
        func ray(_ a:Double,_ r:Double,_ length:Double,_ width:Double,_ alpha:Double){
            var p=Path()
            p.move(to:point(a,r));p.addLine(to:point(a,r+length))
            context.stroke(p,with:.color(cream.opacity(alpha)),lineWidth:width)
        }
        let second=date.timeIntervalSince1970.truncatingRemainder(dividingBy:60)/60
        let radius=min(h*0.42,w*0.94)
        for i in 0...120 {
            let p=Double(i)/120
            ray((p-1)*Double.pi,radius,i%10==0 ? -14:-5,i%10==0 ? 1.5:0.85,p<=second ? 0.95:0.4)
        }
        let marker=point((second-1)*Double.pi,radius)
        context.fill(Path(ellipseIn:CGRect(x:marker.x-3,y:marker.y-3,width:6,height:6)),with:.color(cream))
        let count=track.wave.count
        for i in 0..<count {
            let amp=track.wave[(i+Int(max(0,t)/track.seconds*Double(count)))%count]/100
            let length=h*(0.004+0.028*amp*(0.8+0.2*sin(t*4+Double(i)*0.15)))
            ray((Double(i)/Double(count-1)-1)*Double.pi,h*0.092,length,1.3,0.96)
        }
        let sun=h*0.082
        context.fill(Path(ellipseIn:CGRect(x:x-sun,y:y-sun,width:sun*2,height:sun*2)),with:.color(color(0xfff2bf)))
        for (layer,rgb) in [0xb2645a,0x824551,0x502f42,0x292336,0x161726,0x10121c].enumerated(){
            let n=Double(layer)
            var path=Path()
            path.move(to:CGPoint(x:0,y:h))
            for i in 0...320 {
                let u=Double(i)/320
                let v=u+0.006*(n+1)*sin(t*0.21+n)
                var z=0.55+n*0.031-abs(v-0.5)*(0.20+n*0.045)
                for k in [1.0,2,4,8,16,32,64]{
                    z+=sin(v*k*13+n*71+sin(3*v*k+n))*0.034/pow(k,0.74)
                }
                path.addLine(to:CGPoint(x:u*w,y:z*h))
            }
            path.addLine(to:CGPoint(x:w,y:h));path.closeSubpath()
            context.fill(path,with:.color(color(rgb)))
        }
        context.fill(rect,with:.linearGradient(Gradient(colors:[.clear,color(0x10121c)]),startPoint:center,endPoint:CGPoint(x:x,y:h*0.71)))
    }
    var body:some View {
        GeometryReader { geo in
            let h=geo.size.height
            TimelineView(.periodic(from:start,by:reduced ? 1:1.0/24)){ frame in
                ZStack {
                    Canvas{ctx,size in scenery(&ctx,size,frame.date)}
                    VStack(spacing:4){
                        Text(frame.date.formatted(.dateTime.weekday(.wide).month(.wide).day()).uppercased()).font(.caption.weight(.semibold)).tracking(2).foregroundStyle(cream)
                        HStack(alignment:.firstTextBaseline,spacing:8){
                            Text(String(format:"%d:%02d",(Day.calendar.component(.hour,from:frame.date)+11)%12+1,Day.calendar.component(.minute,from:frame.date))).font(.system(size:min(h*0.15,geo.size.width*0.29),weight:.light,design:.rounded)).tracking(-5).monospacedDigit()
                            Text(Day.calendar.component(.hour,from:frame.date)<12 ? "AM":"PM").font(.title3)
                        }.lineLimit(1).minimumScaleFactor(0.5)
                    }.position(x:geo.size.width/2,y:h*0.305)
                }
            }
            VStack(spacing:14){
                Label(track.name,systemImage:"alarm").font(.subheadline.weight(.medium)).foregroundStyle(cream)
                ScrollView {Text(title).font(.system(.largeTitle,design:.rounded,weight:.medium)).multilineTextAlignment(.center).frame(maxWidth:.infinity)}.scrollBounceBehavior(.basedOnSize)
                Button(action:dismiss){
                    Label("Dismiss",systemImage:"checkmark").font(.title3.bold()).frame(maxWidth:360).frame(height:66)
                        .foregroundStyle(color(0x19141d)).background(cream,in:Capsule())
                }
            }.padding(.horizontal,26).padding(.bottom,max(28,h*0.064)).frame(height:h*0.34).frame(maxHeight:.infinity,alignment:.bottom)
        }.ignoresSafeArea().foregroundStyle(color(0xfff6e6)).preferredColorScheme(.dark)
    }
}

private protocol AlarmPlayback:AnyObject {
    var isPlaying:Bool {get}
    func stop()
}
extension AVAudioPlayer:AlarmPlayback {}

@MainActor final class AlarmDisplay {
    private var window:UIWindow?
    private var player:(any AlarmPlayback)?
    private var sound:Task<Void,Never>?
    private var active:String?
    #if DEBUG && targetEnvironment(simulator)
    private final class TestPlayer:AlarmPlayback {
        var isPlaying=true
        func stop(){isPlaying=false}
    }
    private var testing=false
    func testSwipe() async {
        testing=true
        defer {testing=false}
        guard #available(iOS 26.0,*) else {return}
        let owner=UUID().uuidString,key="explicitDismissals."+owner
        let defaults=UserDefaults.standard
        defer {defaults.removeObject(forKey:key)}
        let old=StopDaylineAlarm()
        old.owner=owner
        old.occurrence="demo"
        _=try? await old.perform()
        precondition(defaults.object(forKey:key)==nil && defaults.object(forKey:"stopped."+owner)==nil)
        print("PASS system stop publishes nothing")
        for _ in 0..<30 where UIApplication.shared.applicationState != .active {
            try? await Task.sleep(for:.milliseconds(100))
        }
        present("demo",title:"Test",play:true){self.hide()}
        let initial=player
        print("Playback started",initial?.isPlaying==true,window != nil,UIApplication.shared.applicationState.rawValue)
        precondition(initial?.isPlaying==true)
        try? await Task.sleep(for:.seconds(6))
        precondition(window==nil && initial?.isPlaying==true && initial===player)
        print("PASS background transition kept the same test player running")
        _=try? await DismissDaylineEverywhere(owner,"demo","test").perform()
        precondition(defaults.dictionary(forKey:key)?["demo"] != nil)
        hide()
        precondition(!isPlaying && initial?.isPlaying==false)
        print("PASS explicit action queued a dismissal and local playback stopped")
    }
    #endif
    var isPlaying:Bool {player?.isPlaying==true || sound != nil}
    // Swiping Home removes the private window, not the ongoing audio session.
    func conceal(){
        window?.isHidden=true
        window=nil
    }
    func hide(){
        conceal()
        let ownsAudio=player != nil || sound != nil
        active=nil
        player?.stop();player=nil
        sound?.cancel()
        sound=nil
        #if DEBUG && targetEnvironment(simulator)
        if testing {return}
        #endif
        if ownsAudio {
            let audio=AVAudioSession.sharedInstance()
            try? audio.setActive(false,options:.notifyOthersOnDeactivation)
            try? audio.setCategory(.soloAmbient)
        }
    }
    func present(_ key:String,title:String,tone:String?=nil,play:Bool,dismiss:@escaping ()->Void){
        let track=Ringtone.lookup(tone)
        let identity=key+track.id
        if active != identity || isPlaying != play {hide()}
        guard window==nil,let scene=UIApplication.shared.connectedScenes.compactMap({$0 as? UIWindowScene}).first(where:{$0.activationState == .foregroundActive}) else {return}
        active=identity
        NotificationCenter.default.post(name:Notification.Name("DaylineRinging"),object:nil)
        let screen=UIWindow(windowScene:scene)
        screen.windowLevel = .alert+1
        screen.rootViewController=UIHostingController(rootView:RingScreen(title:title,track:track,dismiss:dismiss))
        window=screen
        screen.isHidden=false
        if play && !isPlaying {
            #if DEBUG && targetEnvironment(simulator)
            if testing {player=TestPlayer();return}
            #endif
            let audio=AVAudioSession.sharedInstance()
            try? audio.setCategory(.playback)
            try? audio.setActive(true)
            player=track.player(loop:true)
            if player != nil {return}
            sound=Task {
                while !Task.isCancelled {
                    AudioServicesPlaySystemSound(1007)
                    try? await Task.sleep(for:.milliseconds(1600))
                }
            }
        }
    }
}
