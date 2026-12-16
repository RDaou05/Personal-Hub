import {capture} from '../public/glance.mjs'
import {icon,esc,time,countdown} from '../public/ui.mjs'
import {remaining,key,shift} from '../public/model.mjs'
const $=selector=>document.querySelector(selector)
const act=(type,extra={})=>window.panel.act({type,...extra})
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon,16)
let data,index=0,tab='Tasks',kind='Reminder',pending,notice,frame
const tabs={Tasks:'Reminders',Goals:'Goals',Alarms:'Alarms'}
const dayLabel=date=>new Date(date+'T12:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})
const button=(action,label,inner,extra='')=>'<button data-do="'+action+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" '+extra+'>'+inner+'</button>'
const stamp=(item,field='time')=>new Date(item.date+'T'+(item[field]||'00:00')).getTime()

function schedule(){
  const event=data.events[index],now=Date.now()
  $('[data-do=previous]').disabled=index===0
  $('[data-do=next]').disabled=index+1>=data.events.length
  const accent=e=>/^#[0-9a-f]{6}$/i.test(e?.accent)?e.accent:null
  $('#relative').style.color=accent(event)||''
  const minutes=event?Math.ceil((stamp(event)-now)/60000):0
  const today=event?.date===key()
  const next=!event?'Schedule':!today?dayLabel(event.date):!event.time?'Today':minutes<=0?'In progress':
    'Up next  ·  in '+(minutes>=60?Math.floor(minutes/60)+'h ':'')+(minutes%60?minutes%60+'m':'')
  $('#relative').textContent=next
  $('#event').innerHTML=event?
    button('event',event.title,esc(event.title))+'<p>'+esc(time(event.time))+(event.end?' – '+esc(time(event.end)):'')+'<span>'+esc(event.category)+'</span></p>':
    button('open','Open calendar','Open schedule','data-kind="Calendar"')+'<p>No upcoming events</p>'
  const start=new Date(event&&!today?stamp(event):now)
  if(event&&today&&minutes>275)start.setTime(stamp(event))
  start.setHours(Math.min(18,Math.max(0,start.getHours()-1)),0,0,0)
  const percent=t=>(t-start)/216000
  let rail=''
  for(let i=0;i<6;i++){
    const h=start.getHours()+i
    rail+='<span style="left:'+i*100/6+'%">'+(h%12||12)+(h<12?' AM':' PM')+'</span>'
  }
  // Offer quarter-hour slots in the unoccupied portions of the ruler.
  for(let i=0;i<24;i++){
    const date=new Date(+start+i*900000)
    if(+date<=now||key(date)>shift(key(),1)||date.getHours()===23&&date.getMinutes()>=30)continue
    const value=date.toTimeString().slice(0,5)
    rail+=button('slot','Add event at '+time(value),'','class="slot" data-time="'+value+'" data-day="'+key(date)+'" tabindex="-1" style="left:'+i*100/24+'%"')
  }
  data.events.forEach((e,i)=>{
    if(!e.time)return
    const left=Math.max(0,percent(stamp(e))),right=Math.min(100,percent(e.end?stamp(e,'end'):stamp(e)+1800000))
    if(right<=left)return
    rail+=button('select',time(e.time)+' · '+e.title,'','class="'+(i===index?'active':'')+'" data-index="'+i+'" style="left:'+left+'%;width:'+(right-left)+'%;'+(accent(e)?'background:'+accent(e):'')+'"')
  })
  if(percent(now)>=0&&percent(now)<100)rail+='<b style="left:'+percent(now)+'%"></b>'
  $('#ruler').innerHTML=rail
}

function lists(){
  const counts={Tasks:data.total-data.done,Goals:data.goals.length,Alarms:data.alarms.filter(x=>x.on).length}
  $('nav').innerHTML=Object.keys(tabs).map(t=>button('tab',t,t+' <small>'+counts[t]+'</small>','data-tab="'+t+'" aria-pressed="'+(tab===t)+'"')).join('')
  const list=data[tabs[tab].toLowerCase()]
  const rows=list.map(x=>{
    const title=button('open',x.title,esc(x.title),'class="title '+(x.done?'done':'')+'"')
    let content
    if(tab==='Tasks'){
      const late=!x.done&&x.date<data.today
      const label=late?dayLabel(x.date):x.time?time(x.time):x.high?'High':''
      content=button('toggle',(x.done?'Reopen ':'Complete ')+x.title,icon(x.done?'Reminders':'Circle',19),'class="check '+(x.done?'on':'')+'"')+title+'<small class="'+(late?'late':'')+'">'+esc(label)+'</small>'
    }else if(tab==='Goals'){
      const ratio=Math.max(0,Math.min(1,x.value/x.target||0))
      content=title+'<meter max="1" value="'+ratio+'"></meter><small>'+esc(x.value)+' / '+esc(x.target)+'</small>'+
        (x.linked?icon('Reminders',17):button('less','Decrease '+x.title,icon('Minus',15),x.value<=0?'disabled':'')+button('more','Increase '+x.title,icon('Plus',15),x.value>=x.target?'disabled':''))
    }else{
      content='<b>'+esc(time(x.time))+'</b>'+title+button('toggle','Turn '+x.title+(x.on?' off':' on'),x.on?'On':'Off','class="check '+(x.on?'on':'')+'"')
    }
    return '<div class="row entry" data-id="'+esc(x.id)+'">'+content+'</div>'
  }).join('')
  $('#rows').innerHTML=(rows||'<div class="empty">'+({Tasks:'Nothing due today. Add a task below.',Goals:'Set a goal in Dayline to track it here.',Alarms:'No alarms yet.'})[tab]+'</div>')+
    button('open','View all '+tab.toLowerCase(),'View all '+tab.toLowerCase()+icon('Arrow',14),'class="all" data-kind="'+tabs[tab]+'"')
}
function controls(){
  const {minutes,end,left}=data.timer
  $('#mode').textContent=end?'In session':left&&left<minutes*60?'Paused':'Ready'
  $('#presets').innerHTML=[5,15,25,45,60].map(n=>button('minutes',n+' minutes',n+'m','data-minutes="'+n+'" aria-pressed="'+(minutes===n)+'" '+(end?'disabled':''))).join('')
  $('#play').dataset.do=end?'pause':'start'
  $('#play').innerHTML=icon(end?'Pause':'Play',15)+(end?'Pause':left&&left<minutes*60?'Resume':'Start focus')
}
const canvas=$('canvas'),ctx=canvas.getContext('2d')
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
let last=0
function draw(t=0){
  if(!data||document.hidden)return
  if(data.motion!==false&&!reduce.matches)frame=requestAnimationFrame(draw)
  if(t&&t-last<42)return
  last=t
  const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
  }
  ctx.setTransform(d,0,0,d,0,0)
  ctx.clearRect(0,0,w,h)
  ctx.translate(w/2,h/2)
  const radius=Math.min(w,h)*.47,turn=2*Math.PI,phase=t*.00054
  const ratio=remaining(data.timer)/Math.max(1,data.timer.minutes*60)
  for(let i=0;i<120;i++){
    const a=i*turn/120
    ctx.beginPath()
    ctx.moveTo(0,-radius)
    ctx.lineTo(0,-radius+(i%5?3:7))
    ctx.strokeStyle=a<turn*ratio?'#a6cd87':'#434745'
    ctx.stroke()
    ctx.rotate(turn/120)
  }
  // Interlaced contour lines around a quiet central readout.
  const ink=ctx.createLinearGradient(-radius,0,radius,radius*.2)
  ink.addColorStop(0,'#81cbd1');ink.addColorStop(.48,'#91ecc0');ink.addColorStop(1,'#ceff78')
  ctx.strokeStyle=ink
  for(let j=0;j<34;j++){
    const u=j/33
    ctx.globalAlpha=.32+Math.pow(Math.cos(u*3.14),4)*.43
    ctx.beginPath()
    for(let i=0;i<=180;i++){
      const a=i*turn/180
      const r=radius*(.604+.174*u+.074*Math.sin(a*3+phase+u*4)+.039*Math.cos(5*a-1.4*phase-u*3))
      ctx.lineTo(r*Math.cos(a),r*Math.sin(a))
    }
    ctx.closePath()
    ctx.stroke()
  }
  ctx.globalAlpha=1
}
function animate(){cancelAnimationFrame(frame);draw()}
document.addEventListener('visibilitychange',animate)
reduce.addEventListener('change',animate)
new ResizeObserver(animate).observe(canvas)
function clock(){
  const now=new Date()
  $('#date').textContent=dayLabel(key(now))
  $('#clock').textContent=now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
  if(data)$('#counter').textContent=countdown(remaining(data.timer))
}
setInterval(clock,1000)
function captureMode(){
  const [symbol,label,hint]={
    Reminder:['Reminders','Task','Add a task…'],
    Note:['Notes','Note','Save a quick note…'],
    Event:['Calendar','Event','Schedule an event…']
  }[kind]
  $('#kind').innerHTML=icon(symbol,16)+label+icon('Down',13)
  $('input').placeholder=hint
  $('#when').hidden=$('#day').hidden=kind==='Note'
  $('#when').required=kind==='Event'
  $('#duration').hidden=kind!=='Event'
}
function resetDate(){
  $('#when').value=''
  $('#day').textContent='Today'
  $('#duration').value='30m'
}
function message(text){
  clearTimeout(notice)
  $('[role=status]').textContent=text
  notice=setTimeout(()=>{$('[role=status]').textContent=''},2600)
}
$('form').onsubmit=e=>{
  e.preventDefault()
  if(pending||!$('input').value.trim())return
  const schedule={tomorrow:$('#day').textContent==='Tomorrow',time:$('#when').value,duration:parseInt($('#duration').value)}
  if(!capture(kind,$('input').value,schedule))return message('Choose a future time that ends the same day')
  pending=crypto.randomUUID()
  $('input').readOnly=true
  act('capture',{request:pending,kind,schedule,text:$('input').value})
  const id=pending
  setTimeout(()=>{if(pending===id){pending=null;$('input').readOnly=false;message('Check Dayline for your save')}},6000)
}
function menu(open){
  $('#choices').hidden=!open
  $('#kind').setAttribute('aria-expanded',String(open))
  if(open)$('#choices button').focus()
}
document.onclick=e=>{
  if(!e.target.closest('#kind'))menu(false)
  const b=e.target.closest('button[data-do]')
  if(!b)return
  const {do:type,tab:name,kind:section,minutes}=b.dataset
  const id=b.closest('[data-id]')?.dataset.id
  if(type==='date'){$('#day').textContent=$('#day').textContent==='Today'?'Tomorrow':'Today';return}
  if(type==='kind')return menu($('#choices').hidden)
  if(type==='choose'){kind=section;captureMode();$('input').focus();return}
  if(type==='tab'){tab=name;lists();$('#rows').scrollTop=0;return}
  if(type==='slot'){
    kind='Event';captureMode()
    $('#day').textContent=b.dataset.day===key()?'Today':'Tomorrow'
    $('#when').value=b.dataset.time
    $('#duration').value='30m'
    $('input').focus()
    return
  }
  if(type==='event')return act('open',{id:data.events[index].id})
  if(['select','previous','next'].includes(type)){
    index=type==='select'?Number(b.dataset.index):index+(type==='next'?1:-1)
    return schedule()
  }
  act(type,{id,kind:section,minutes:Number(minutes)})
}
document.onkeydown=e=>{
  if(e.key==='Escape'){
    if(!$('#choices').hidden){menu(false);$('#kind').focus();return}
    return act('hide')
  }
  if(!data||e.target.matches('input,select')||e.metaKey||e.altKey||e.ctrlKey)return
  if(['n','t','e'].includes(e.key)){
    e.preventDefault();menu(false);kind=({n:'Note',t:'Reminder',e:'Event'})[e.key];captureMode();$('input').focus()
  }
  if(e.key===' '&&!e.target.matches('button')){e.preventDefault();if(!e.repeat)$('#play').click()}
}
window.panel.receive(next=>{
  const eventId=index?data?.events[index]?.id:null
  data=next
  $('main').hidden=$('form').hidden=!data
  $('#locked').hidden=!!data
  if(!data){
    cancelAnimationFrame(frame)
    for(const s of ['#rows','#event','#ruler','nav','#counter','#relative'])$(s).replaceChildren()
    $('input').value='';$('input').readOnly=false;pending=null;message('')
    menu(false);resetDate();tab='Tasks';kind='Reminder';index=0;clock();return
  }
  index=Math.max(0,data.events.findIndex(x=>x.id===eventId))
  const focus=document.activeElement
  const parent=focus.closest('[data-id]')?.dataset.id
  const scroll=$('#rows').scrollTop
  schedule();lists();controls();captureMode();clock();animate()
  $('#rows').scrollTop=scroll
  if(!focus.isConnected&&focus.dataset.do){
    const match=[...document.querySelectorAll('button')].find(b=>b.dataset.do===focus.dataset.do&&b.closest('[data-id]')?.dataset.id===parent&&b.dataset.tab===focus.dataset.tab&&b.dataset.minutes===focus.dataset.minutes)
    match?.focus({preventScroll:true})
  }
  if(pending&&data.feedback?.request===pending){
    if(data.feedback.saved){$('input').value='';resetDate()}
    pending=null;$('input').readOnly=false
    message(data.feedback.saved?'Saved':'Couldn’t save')
  }
})
