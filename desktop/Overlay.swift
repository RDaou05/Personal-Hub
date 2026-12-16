import Cocoa
import Carbon
import SwiftUI

struct Summary:Decodable {
    var name:String
    var done,total:Int
    var tasks:[String]
    var event,time,goal:String
    var progress:Double
    var end:Double
    var key:String
}
final class Model:ObservableObject {
    @Published var day:Summary?
}
let live=Model()
let lime=Color(red:0.78,green:0.98,blue:0.48)
let app=NSApplication.shared
let panel=NSPanel(contentRect:NSRect(x:0,y:0,width:400,height:462),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
func hide(){ panel.orderOut(nil) }
func toggle(){
    if panel.isVisible { hide();return }
    let screens=NSScreen.screens
    guard let primary=screens.first else { return }
    var display=screens.first{$0.frame.contains(NSEvent.mouseLocation)} ?? primary
    // Window bounds use a top-left origin on the primary screen. AppKit uses bottom-left.
    if let pid=NSWorkspace.shared.frontmostApplication?.processIdentifier,
       let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] {
        for window in windows where window[kCGWindowOwnerPID as String] as? Int32 == pid && window[kCGWindowLayer as String] as? Int == 0 {
            guard let rect=window[kCGWindowBounds as String] as? NSDictionary,
                  let bounds=CGRect(dictionaryRepresentation:rect), bounds.width>1, bounds.height>1 else { continue }
            let frame=CGRect(x:bounds.minX,y:primary.frame.maxY-bounds.maxY,width:bounds.width,height:bounds.height)
            func overlap(_ screen:NSScreen)->CGFloat {
                let part=frame.intersection(screen.frame)
                return part.isNull ? 0 : part.width*part.height
            }
            if let best=screens.max(by:{overlap($0)<overlap($1)}),overlap(best)>0 {
                display=best
                break
            }
        }
    }
    let area=display.visibleFrame
    if CommandLine.arguments.contains("--relay") {
        print("toggle",Int(area.midX),Int(primary.frame.maxY-area.midY))
        fflush(stdout)
        return
    }
    let width=min(400,area.width),height=min(462,area.height)
    panel.setFrame(NSRect(x:area.midX-width/2,y:area.midY-height/2,width:width,height:height),display:true)
    panel.orderFrontRegardless()
}
struct Glance:View {
    @ObservedObject var model:Model
    var body:some View {
        VStack(alignment:.leading,spacing:17) {
            HStack {
                Image(systemName:"sun.horizon.fill").foregroundColor(lime)
                Text("Dayline").font(.system(size:18,weight:.bold))
                Spacer()
                Text(Date(),format:.dateTime.weekday(.abbreviated).month().day()).foregroundColor(.secondary)
                Button(action:hide){Image(systemName:"xmark.circle.fill").font(.title2)}.buttonStyle(.plain)
            }
            if let d=model.day {
                HStack(spacing:18) {
                    ZStack {
                        Circle().stroke(.white.opacity(0.12),lineWidth:7)
                        Circle().trim(from:0,to:Double(d.done)/Double(max(1,d.total))).stroke(lime,style:StrokeStyle(lineWidth:7,lineCap:.round)).rotationEffect(.degrees(-90))
                        Text("\(d.done)/\(d.total)").font(.headline.monospacedDigit())
                    }.frame(width:62,height:62)
                    VStack(alignment:.leading,spacing:4){
                        Text("Up next  ·  "+d.time).foregroundColor(lime).font(.headline)
                        Text(d.event).font(.system(size:21,weight:.semibold)).lineLimit(2)
                    }
                }.padding(17).frame(maxWidth:.infinity,alignment:.leading).background(Color(white:0.155),in:RoundedRectangle(cornerRadius:19))
                HStack {
                    Text("Tasks").font(.headline)
                    Spacer()
                    TimelineView(.periodic(from:.now,by:1)){ ctx in
                        let seconds=max(0,Int(d.end/1000-ctx.date.timeIntervalSince1970))
                        if seconds>0 { Label(String(format:"%02d:%02d",seconds/60,seconds%60),systemImage:"timer").monospacedDigit().foregroundColor(lime) }
                    }
                }
                if d.tasks.isEmpty { Text("No open tasks").foregroundColor(.secondary) }
                ForEach(d.tasks.indices,id:\.self){ i in
                    HStack { Image(systemName:"circle").foregroundColor(.secondary); Text(d.tasks[i]).lineLimit(1) }
                }
                Spacer(minLength:0)
                if !d.goal.isEmpty {
                    HStack {Text(d.goal).lineLimit(1);Spacer();Text(d.progress,format:.percent.precision(.fractionLength(0))).foregroundColor(lime)}
                    GeometryReader { geo in Capsule().fill(.white.opacity(0.12)).overlay(alignment:.leading){ Capsule().fill(lime).frame(width:geo.size.width*d.progress) } }.frame(height:6)
                }
            } else {
                Spacer()
                Text("Open Dayline and sign in to see your day.").font(.title2)
                Spacer()
            }
            Button(action:{hide(); NSWorkspace.shared.open(URL(string:"http://127.0.0.1:4173/")!)}) {
                HStack{Text("Open Dayline");Spacer();Image(systemName:"arrow.up.right")}
            }.buttonStyle(.plain).foregroundColor(lime)
        }.font(.system(size:15,weight:.medium)).padding(23).frame(width:400,height:462,alignment:.topLeading)
        .background(LinearGradient(colors:[Color(red:0.13,green:0.15,blue:0.13),Color(white:0.07)],startPoint:.topLeading,endPoint:.bottomTrailing))
        .clipShape(RoundedRectangle(cornerRadius:26)).overlay(RoundedRectangle(cornerRadius:26).stroke(.white.opacity(0.14)))
        .environment(\.colorScheme,.dark)
    }
}
var ref:EventHotKeyRef?
var current=""
func register(_ code:String){
    guard current != code else {return}
    if let previous=ref {UnregisterEventHotKey(previous);ref=nil}
    current=code
    guard code != "Off" else {print("off");fflush(stdout);hide();return}
    let keys=Array("ASDFHGZXCV BQWERTY123465=97-80]OU[IP  LJK  N M")
    let codes:[Character:Int]=["L":37,"J":38,"K":40,"N":45,"M":46]
    guard let last=code.last,let k=codes[last] ?? keys.firstIndex(of:last) else {return}
    let modifiers=(code.contains("Mod") ? cmdKey:0)|(code.contains("Shift") ? shiftKey:0)|(code.contains("Alt") ? optionKey:0)|(code.contains("Ctrl") ? controlKey:0)
    let result=RegisterEventHotKey(UInt32(k),UInt32(modifiers),EventHotKeyID(signature:0x4441594c,id:1),GetApplicationEventTarget(),0,&ref)
    print(result==noErr ? "ready":"conflict");fflush(stdout)
}
app.setActivationPolicy(.accessory)
panel.level = .floating
panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.transient]
panel.isOpaque=false;panel.backgroundColor = .clear;panel.hasShadow=true;panel.hidesOnDeactivate=false
panel.contentView=NSHostingView(rootView:Glance(model:live))
var spec=EventTypeSpec(eventClass:OSType(kEventClassKeyboard),eventKind:UInt32(kEventHotKeyPressed))
InstallEventHandler(GetApplicationEventTarget(),{_,_,_ in toggle();return noErr},1,&spec,nil,nil)
register("Mod+Shift+1")
DispatchQueue.global().async {
    while let line=readLine(){
        if CommandLine.arguments.contains("--relay") {
            let code=line
            DispatchQueue.main.async { register(code) }
            continue
        }
        let payload=try? JSONDecoder().decode(Summary.self,from:Data(line.utf8))
        DispatchQueue.main.async {
            live.day=payload
            if let payload {register(payload.key)} else {hide()}
        }
    }
    DispatchQueue.main.async { app.terminate(nil) }
}
app.run()
