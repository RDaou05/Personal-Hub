import SwiftUI
import AVFoundation

struct Ringtone:Decodable,Identifiable {
    let id,name,group:String
    let seconds:Double
    let wave:[Double]
    static let all:[Ringtone]={
        guard let url=Bundle.main.url(forResource:"ringtones",withExtension:"json"),
              let data=try? Data(contentsOf:url),
              let tones=try? JSONDecoder().decode([Ringtone].self,from:data) else {return []}
        return tones
    }()
    static func lookup(_ id:String?)->Ringtone {
        all.first{$0.id==id} ?? all.first ?? Ringtone(id:"Dayline01",name:"Marimba Morning",group:"Classics",seconds:1,wave:[50])
    }
    var url:URL? { Bundle.main.url(forResource:id,withExtension:"wav") }
    func player(loop:Bool)->AVAudioPlayer? {
        guard let url,let player=try? AVAudioPlayer(contentsOf:url) else { return nil }
        player.numberOfLoops=loop ? -1:0
        player.volume=loop ? 1:0.45
        return player.play() ? player:nil
    }
}

struct ToneLink:View {
    @Binding var tone:String?
    var body:some View {
        NavigationLink { ToneBrowser(selection:$tone) } label:{
            LabeledContent("Ringtone",value:Ringtone.lookup(tone).name)
        }
    }
}
private struct ToneBrowser:View {
    @Binding var selection:String?
    @State private var preview:AVAudioPlayer?
    @State private var playing:String?
    @State private var search=""
    @Environment(\.scenePhase) private var phase
    private func stop(){
        preview?.stop()
        playing=nil
        preview=nil
    }
    var body:some View {
        List {
            ForEach(NSOrderedSet(array:Ringtone.all.map(\.group)).array as? [String] ?? [],id:\.self){ group in
                let rows=Ringtone.all.filter{$0.group==group && (search.isEmpty || $0.name.localizedCaseInsensitiveContains(search) || group.localizedCaseInsensitiveContains(search))}
                if !rows.isEmpty {
                    Section(group){
                        ForEach(rows){ tone in
                            HStack {
                                Button {
                                    let wasPlaying=playing==tone.id
                                    stop()
                                    if !wasPlaying {
                                        preview=tone.player(loop:false)
                                        playing=tone.id
                                    }
                                } label:{
                                    Image(systemName:playing==tone.id ? "stop.circle.fill":"play.circle").font(.title2).frame(width:44,height:44)
                                }.buttonStyle(.borderless).accessibilityLabel((playing==tone.id ? "Stop ":"Preview ")+tone.name)
                                Button {
                                    selection=tone.id
                                } label:{
                                    HStack {
                                        Text(tone.name).foregroundStyle(.primary)
                                        Spacer()
                                        if Ringtone.lookup(selection).id==tone.id {Image(systemName:"checkmark").foregroundStyle(Color.lime)}
                                    }.contentShape(Rectangle())
                                }.buttonStyle(.plain).accessibilityValue(Ringtone.lookup(selection).id==tone.id ? "Selected":"")
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Ringtone").searchable(text:$search,prompt:"Find a sound")
        .task(id:playing){
            while !Task.isCancelled && preview?.isPlaying==true {try? await Task.sleep(for:.milliseconds(120))}
            if !Task.isCancelled {stop()}
        }
        .onDisappear{stop()}
        .onChange(of:phase){_,v in if v != .active {stop()} }
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("DaylineRinging"))){_ in stop()}
    }
}
