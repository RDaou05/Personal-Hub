import library from '../iPhone/Dayline/Tones/ringtones.json' with {type:'json'}
import {button,icon,esc,time} from './ui.mjs'

const levels={'':'Normal','-loud':'Loud','-max':'Max'}
export function toneFor(id){
  const track=library.find(t=>Object.keys(levels).some(s=>t.id+s===id))||library[0]
  const level=Object.keys(levels).find(s=>track.id+s===id)||''
  return {...track,id:track.id+level,base:track.id,level}
}
export function tonePicker(id){
  const tone=toneFor(id)
  const groups=[...new Set(library.map(t=>t.group))]
  return '<div class="choose-tone" data-part="tone"><label>Ringtone<select name="tone">'+groups.map(g=>
    '<optgroup label="'+g+'">'+library.filter(t=>t.group===g).map(t=>'<option value="'+t.id+'" '+(tone.base===t.id?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</optgroup>').join('')+
    '</select></label><label>Intensity<select name="intensity">'+Object.entries(levels).map(([v,label])=>
      '<option value="'+v+'" '+(tone.level===v?'selected':'')+'>'+label+'</option>').join('')+
    '</select></label>'+button('previewTone','Preview ringtone',icon('Play',16)+' Preview','secondary')+'<small>Previews play quietly. Alarm volume also depends on your device.</small></div>'
}

// A new playback request always invalidates an in-flight decode, including on dismissal.
let generation=0,source,preview,started=0
export function silence(){
  generation++
  source?.stop()
  source=null
  if(preview)preview.innerHTML=icon('Play',16)+' Preview'
  preview=null
}
export function stopPreview(){if(preview)silence()}
export async function play(audio,id,control,failed){
  const cancel=control&&preview===control
  silence()
  if(cancel)return
  const request=generation,tone=toneFor(id)
  if(control){
    preview=control
    preview.innerHTML=icon('Pause',16)+' Stop'
  }
  try{
    const res=await fetch('/tones/'+tone.id+'.wav')
    if(!res.ok)throw Error()
    const buffer=await audio.decodeAudioData(await res.arrayBuffer())
    if(request!==generation)return
    const level=audio.createGain()
    level.gain.value=control?0.45:1
    source=audio.createBufferSource()
    source.buffer=buffer
    source.loop=!control
    source.connect(level).connect(audio.destination)
    source.onended=()=>{if(generation===request)silence()}
    started=audio.currentTime
    source.start()
  }catch{if(generation===request){silence();failed()}}
}

// The ridge silhouettes use layered sinusoids. Motion comes from parallax,
// the seconds dial, and the actual amplitude envelope of the selected clip.
function ridge(x,n){
  let h=0
  for(let k=1;k<128;k*=2)h+=Math.sin(x*k*13+n*71+Math.sin(3*x*k+n))*0.034/Math.pow(k,.74)
  return .55+n*.031-Math.abs(x-.5)*(.20+n*.045)+h
}
export function stage(dialog,alarms,audio,motion){
  const [,{tone}]=alarms.entries().next().value
  const track=toneFor(tone)
  dialog.innerHTML='<canvas aria-hidden="true"></canvas><div class="sun-clock"><div class="sun-date"></div><div class="sun-time"><strong></strong><span></span></div></div>'+
    '<div class="sun-controls"><div class="sun-track">'+icon('Alarms',17)+esc(track.name)+'</div>'+
    [...alarms].map(([key,{title}])=>'<div class="sun-alert"><h2>'+esc(title)+'</h2>'+button('dismiss:'+key,'Dismiss '+title,icon('Check',22)+' Dismiss','sun-stop')+'</div>').join('')+'</div>'
  const canvas=dialog.querySelector('canvas'),ctx=canvas.getContext('2d')
  const moving=motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches
  const layers=['#b2645a','#824551','#502f42','#292336','#161726','#10121c']
  const start=performance.now()
  let frame,last=-Infinity,minute
  function draw(now){
    frame=requestAnimationFrame(draw)
    if(now-last<(moving?32:500))return
    last=now
    const date=new Date(),clock=time(date.toTimeString().slice(0,5)).split(' ')
    if(minute!==clock.join('')){
      minute=clock.join('')
      dialog.querySelector('strong').textContent=clock[0]
      dialog.querySelector('.sun-time span').textContent=clock[1]
      dialog.querySelector('.sun-date').textContent=date.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})
    }
    const t=moving?(now-start)/1000:0,w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio,2)
    if(!w||!h)return
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
    }
    ctx.setTransform(d,0,0,d,0,0)
    const x=w/2,y=h*.525,r=Math.min(h*.428,w*.44)
    const sky=ctx.createLinearGradient(0,0,0,h)
    ;['#111321','#292036','#61354a','#de7053','#ffbc71','#ffdc92'].forEach((c,i)=>sky.addColorStop([0,.2,.32,.44,.51,.57][i],c))
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h)
    const light=ctx.createRadialGradient(x,y,1,x,y,r)
    light.addColorStop(0,'#ffdf87');light.addColorStop(.38,'#ff895030');light.addColorStop(1,'#f5583100')
    ctx.fillStyle=light;ctx.fillRect(0,0,w,h)
    for(let i=1;i<=90;i++){
      ctx.fillStyle='rgba(255,241,213,'+(.36+.22*Math.sin(t+i))+')'
      ctx.fillRect((i*.618%1)*w,(i*i*.137%1)*h*.32,i%3?1:1.7,1.3)
    }
    const sec=(date.getSeconds()+(moving?date.getMilliseconds()/1000:0))/60
    const phase=source&&moving?((audio.currentTime-started)%track.seconds)/track.seconds:0
    ctx.save();ctx.translate(x,y)
    for(let i=0;i<=180;i++){
      const a=(i/180-1)*Math.PI,l=i%15===0?16:i%3===0?9:4
      ctx.strokeStyle=i/180<=sec?'#ffe2aa':'#ffefda66'
      ctx.lineWidth=i%15===0?2:1
      ctx.beginPath();ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);ctx.lineTo(Math.cos(a)*(r-l),Math.sin(a)*(r-l));ctx.stroke()
    }
    const a=(sec-1)*Math.PI
    ctx.fillStyle='#fff4c9';ctx.beginPath();ctx.arc(Math.cos(a)*r,Math.sin(a)*r,4,0,7);ctx.fill()
    for(let i=0;i<96;i++){
      const angle=(i/95-1)*Math.PI,amp=track.wave[(i+Math.floor(phase*96))%96]/100
      const inner=h*.092,outer=inner+h*(.004+.029*amp*(.8+.2*Math.sin(t*4+i*.15)))
      ctx.strokeStyle='#ffeda6';ctx.lineWidth=1.6
      ctx.beginPath();ctx.moveTo(Math.cos(angle)*inner,Math.sin(angle)*inner);ctx.lineTo(Math.cos(angle)*outer,Math.sin(angle)*outer);ctx.stroke()
    }
    ctx.fillStyle='#fff2bf';ctx.beginPath();ctx.arc(0,0,h*.082,0,7);ctx.fill();ctx.restore()
    layers.forEach((color,n)=>{
      ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,h)
      for(let i=0;i<=600;i++){
        const u=i/600,s=.008*(n+1)*Math.sin(t*.21+n)
        ctx.lineTo(u*w,h*ridge(u+s,n))
      }
      ctx.lineTo(w,h);ctx.closePath();ctx.fill()
    })
    const fade=ctx.createLinearGradient(0,.49*h,0,h)
    fade.addColorStop(0,'#10121c00');fade.addColorStop(.32,'#10121c');ctx.fillStyle=fade;ctx.fillRect(0,.5*h,w,.5*h)
  }
  draw(start)
  return ()=>cancelAnimationFrame(frame)
}
