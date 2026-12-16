import {progress,key} from './model.mjs'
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
