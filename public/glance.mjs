import {workHex,workStatus,progress,key,shift,pad} from './model.mjs'
import {time} from './ui.mjs'

export const isMac=/Mac|iPhone|iPad/.test(globalThis.navigator?.platform||'')
export const shortcutLabel=code=>code.replace('Mod',isMac?'⌘':'Ctrl').replace('Alt',isMac?'Option':'Alt').split('+').join(' + ')
export function shortcut(e){
  if(e.key==='Escape')return 'Off'
  const key=e.code.match(/^(?:Key|Digit)([A-Z0-9])$/)?.[1]
  if(!key||!(e.metaKey&&isMac||e.ctrlKey)||!e.shiftKey&&!e.altKey||e.ctrlKey&&e.metaKey)return
  return [e.metaKey||!isMac?'Mod':'Ctrl',e.shiftKey&&'Shift',e.altKey&&'Alt',key].filter(Boolean).join('+')
}
export function summary(state,now=new Date()){
  const items=state.items.filter(x=>!x.sample)
  const today=key(now)
  const sort=(a,b)=>((a.date||'')+(a.time||'23:59')).localeCompare((b.date||'')+(b.time||'23:59'))
  const reminders=items.filter(x=>x.kind==='Reminder'&&x.date<=today).sort(sort)
  const tasks=reminders.filter(x=>!x.done).slice(0,3).map(x=>x.title.slice(0,100))
  const event=[...items,...state.remote].filter(x=>x.kind==='Event'&&x.date===today&&
    (!x.time||new Date(today+'T'+(x.end||x.time))>=now)).sort(sort)[0]
  const goal=items.find(x=>x.kind==='Goal')
  const [value,target]=goal?progress(goal,items):[0,1]
  return {name:state.name.slice(0,60),key:state.shortcut||"Mod+Shift+1",event:event?.title.slice(0,150)||'No more events',time:event?time(event.time):'Today',
    tasks,total:reminders.length,done:reminders.filter(x=>x.done).length,goal:goal?.title.slice(0,90)||'',
    progress:Math.min(1,Math.max(0,value/(target||1)))||0,end:state.timer.end||0}
}

// Bound the local projection. Never send note bodies, account data, or calendar URLs.
export function panelData(state,now=new Date()){
  const day=summary(state,now),today=key(now)
  const items=state.items.filter(x=>!x.sample)
  const byTime=(a,b)=>(a.date+(a.time||'23:59')).localeCompare(b.date+(b.time||'23:59'))
  const brief=x=>({id:x.id,title:x.title.slice(0,120),date:x.date,time:x.time})
  const events=[...items,...state.remote].filter(x=>x.kind==='Event'&&x.date>=today).sort(byTime)
  const current=events.filter(x=>x.date===today&&(!x.time||new Date(today+'T'+(x.end||x.time))>=now))
  return {...day,today,motion:state.motion,timer:state.timer,desktop:!!globalThis.daylineNative,
    events:[...current,...events.filter(x=>x.date>today)].slice(0,22).map(x=>({...brief(x),end:x.end,category:x.category,accent:workStatus(x,state.automation?.work)?workHex(state.workColors,workStatus(x,state.automation?.work)):null})),
    reminders:items.filter(x=>x.kind==='Reminder'&&x.date<=today).sort((a,b)=>Number(!!a.done)-Number(!!b.done)||byTime(a,b))
      .slice(0,36).map(x=>({...brief(x),done:!!x.done,high:x.priority==='High'})),
    goals:items.filter(x=>x.kind==='Goal').slice(0,12).map(x=>{
      const [value,target]=progress(x,items)
      return {...brief(x),value,target,linked:x.mode==='Reminders'}
    }),
    alarms:items.filter(x=>x.kind==='Alarm').sort(byTime).slice(0,12).map(x=>({...brief(x),on:x.on,repeat:x.repeat}))
  }
}
export function capture(kind,input,{tomorrow=false,time='',duration=30}={},now=new Date()){
  const title=typeof input==='string'?input.trim():''
  if(!title||title.length>120||!['Note','Reminder','Event'].includes(kind))return
  const item={id:crypto.randomUUID(),kind,title,date:key(now),sample:false}
  if(kind==='Note')return {...item,body:'',color:'lime'}
  if(tomorrow)item.date=shift(item.date,1)
  if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return
  const start=Date.parse(item.date+'T'+time)
  if(time&&!(start>now.getTime()))return
  if(kind==='Reminder')return {...item,time,priority:'Medium',done:false,alertAt:time?start:null}
  if(!time||![15,30,45,60,90].includes(duration))return
  const end=new Date(start+duration*60000)
  if(key(end)!==item.date)return
  return {...item,time,end:pad(end.getHours())+':'+pad(end.getMinutes()),category:'Personal'}
}
