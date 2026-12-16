import {button,icon,tool,countdown} from './ui.mjs'
import {remaining} from './model.mjs'

export function timerView(timer,large=false){
  const seconds=remaining(timer)
  const label=timer.end?'Pause':!seconds?'Start again':seconds===timer.minutes*60?'Start focus':'Resume'
  return `<canvas class="silk" aria-hidden="true"></canvas>
    <div class="panel-head">
      <h2>${icon('Timer',21)} Focus timer</h2>
      ${tool('presets','Timer settings','Customize',17)}
      ${large?tool('leave','Exit focus mode','Close',21):tool('zen','Enter focus mode','Expand',17)}
    </div>
    <div class="dial">
      <output class="${timer.minutes>=100?'long':''}" aria-label="Time remaining" aria-live="off">${countdown(seconds)}</output>
      <div class="flex">
        ${button('timer:'+(timer.end?'pause':'start'),label,icon(timer.end?'Pause':'Play',16)+label,'primary play')}
        ${tool('timer:reset','Reset timer','Reset',18,'reset')}
      </div>
    </div>
    <div class="elapsed"><i style="width:${100*(1-seconds/(60*timer.minutes))}%"></i></div>`
}

// Sweep a rotating ellipse along an inclined, undulating closed curve.
// Draw sections from back to front so the silhouette occludes the far folds.
const tau=2*Math.PI, cos=Math.cos, sin=Math.sin
const samples=Array.from({length:73},(_,j)=>[cos(tau*j/72),sin(tau*j/72)])
function paint(canvas,phase){
  const {width:w,height:h}=canvas
  const ctx=canvas.getContext('2d')
  if(!ctx||!w||!h)return
  const size=Math.min(w,h)/4.24
  ctx.setTransform(size,0,0,size,w/2,h/2)
  ctx.clearRect(-w/size,-h/size,2*w/size,2*h/size)
  const sections=[]
  const tilt=.92+.18*sin(phase), cosA=cos(tilt),sinA=sin(tilt)
  const turn=-.99+.32*cos(phase*.65)
  const count=180
  for(let i=0;i<count;i++){
    const t=tau*i/count, a=t+phase*.24, r=.98+.13*sin(3*a)
    const z=.3*sin(2*t+phase)+.12*cos(3*t-phase)
    const twist=1.5*t+.8*phase
    const tx=cos(t),ty=sin(t)
    const front=r*ty*sinA+z*cosA
    const path=new Path2D()
    for(const [u,v] of samples){
      const radial=r+.66*u*cos(twist)-.32*v*sin(twist)
      const depth=z+.66*u*sin(twist)+.32*v*cos(twist)
      const x=radial*tx, y=radial*ty*cosA-depth*sinA
      path.lineTo(x*cos(turn)-y*sin(turn),x*sin(turn)+y*cos(turn))
    }
    sections.push({front,path,t})
  }
  sections.sort((a,b)=>a.front-b.front)
  ctx.lineWidth=1.04/94
  ctx.lineJoin='round'
  for(const {front,path,t} of sections){
    const light=.46+.27*cos(3*t+phase)+.17*sin(t+1)+.16*front
    ctx.fillStyle=`rgba(13,24,9,${.10+.12*(1-light)})`
    ctx.fill(path)
    ctx.strokeStyle=`hsla(${78+13*sin(t)},94%,${44+light*36}%,${.38+.52*light})`
    ctx.stroke(path)
  }
}

let frame,observer,visibility
export function startArt(motion){
  cancelAnimationFrame(frame)
  observer?.disconnect()
  visibility?.disconnect()
  const canvas=document.querySelector('#zen[open] canvas')||document.querySelector('#page canvas')
  if(!canvas)return
  let last=0
  const phase=now=>.75+.78*sin(now/7400)
  const animate=motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches
  const draw=now=>{
    if(!canvas.isConnected)return
    if(now-last>=65){
      paint(canvas,phase(now))
      last=now
    }
    frame=requestAnimationFrame(draw)
  }
  const resize=()=>{
    const ratio=Math.min(devicePixelRatio||1,2,1500/canvas.clientWidth)
    canvas.width=Math.round(canvas.clientWidth*ratio)
    canvas.height=Math.round(canvas.clientHeight*ratio)
    paint(canvas,animate?phase(performance.now()):.65)
  }
  observer=new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  if(animate){
    visibility=new IntersectionObserver(([entry])=>{
      cancelAnimationFrame(frame)
      if(entry.isIntersecting)frame=requestAnimationFrame(draw)
    })
    visibility.observe(canvas)
  }
}
