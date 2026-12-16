import {key,shift,pad} from './model.mjs'

export const kinds = {Event:'Calendar',Reminder:'Reminders',Note:'Notes',Goal:'Goals',Alarm:'Alarms'}
export const widgets = ['Schedule','Focus timer','Reminders','Goals','Notes']
export const colors = ['lime','violet','orange','sky','rose']
const paths = {
  Workflows:'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
  Month:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM3 9h18M3 14.5h18M9 9v11M15 9v11',
  Agenda:'M8 5h13M8 12h13M8 19h13M3 5h.7M3 12h.7M3 19h.7',
  Split:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2zM10 4v16M6 8h1m-1 4h1',
  Stack:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  Circle:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  Sort:'M3 6h12M3 12h8M3 18h4M18 8v12m-4-4 4 4 4-4',
  Return:'M20 5v10H4m5-5-5 5 5 5',
  Collapse:'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
  Overview:'M3 4q0-1 1-1h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1zM14 4q0-1 1-1h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1zM3 15q0-1 1-1h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1zM14 15q0-1 1-1h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1z',
  Calendar:'M3 7q0-2.5 2.5-2.5h13Q21 4.5 21 7v11.5q0 2.5-2.5 2.5h-13Q3 21 3 18.5zM8 2v5M16 2v5M3 10h18M8 14h.2m3.8 0h.2m3.8 0h.2M8 17.5h.2m3.8 0h.2',
  Reminders:'M21 11v1a9 9 0 1 1-6-8.5M8 11l4 4L22 4',
  Notes:'M3.5 6q0-3 3-3h11q3 0 3 3v8l-7 7h-7q-3 0-3-3zM13 21v-5q0-2.5 2.5-2.5h5M8 8h8M8 12h2',
  Goals:'M21 10a9.3 9.3 0 1 1-7-7M17 12a5 5 0 1 1-5-5M12 12l6-6M17 7V4l3-3v3h3l-3 3z',
  Alarms:'M20 13a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 9v4l3 2M2 6l4-4M18 2l4 4M5 21l1-2M19 21l-1-2',
  Connections:'M10 13a5 5 0 0 1 0-7l2-2a5 5 0 1 1 7 7l-2 2M14 11a5 5 0 0 1 0 7l-2 2a5 5 0 1 1-7-7l2-2',
  Settings:'M9.5 4l.6-2h3.8l.6 2 2 .9 2.1-.9L21 7.5l-1.5 1.7.5 2.2 2 1v3.2l-2.6.5-1.3 2 .2 2-3.5 1.7-1.5-1.9h-2.6l-1.5 1.9-3.5-1.7.2-2-1.3-2-2.6-.5v-3.2l2-1 .5-2.2L3 7.5 5.4 4l2.1.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  Search:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 16l5 5',
  Plus:'M12 5v14M5 12h14',Minus:'M5 12h14',Right:'M9 6l6 6-6 6',Down:'M6 9l6 6 6-6',Left:'M15 6l-6 6 6 6',
  Arrow:'M5 19 19 5M6 5h13v13',Close:'M6 6l12 12M18 6 6 18',Check:'M5 12l5 5 9-10',
  Book:'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10 1V5q-6-2-10 1v14',
  Run:'M15 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0M4 11l3-4 6 1 3 4h5M12 8l-3 6 6 2 1 6M9 14l-2 4H2',
  Globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  Flag:'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  Clock:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 6.5V12l4 2',
  Timer:'M20.5 13.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0M10 2h4M12 13.5l3-4M19 7l1.5-1.5',
  Play:'M6 4.7Q6 3 7.6 4l12 7q1.6 1 0 2l-12 7Q6 21 6 19.3z',Pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  Reset:'M3.5 4v5h5M4 9a8.6 8.6 0 1 1 0 6',
  Expand:'M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5',
  Customize:'M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  Pin:'M15 3l6 6-3 1-5 5v4l-8-8h4l5-5zM9 15l-6 6',
  File:'M5 5q0-2 2-2h7l5 5v11q0 2-2 2H7q-2 0-2-2zM14 3v5h5M9 12h6m-6 4h4',
  Trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
  Keyboard:'M2 6h20v12H2zM6 10h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 14h8',
  Bell:'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0',
  List:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  More:'M5 12h.1M12 12h.1m6.9 0h.1',
  Volume:'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 6q6 6 0 12',
  Edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  Coffee:'M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 10h2a3 3 0 0 1 0 6h-2M6 3v2m4-2v2m4-2v2',
  Work:'M3 8q0-2 2-2h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2zM9 6V3h6v3M3 11q9 4 18 0M12 12v3',
  Video:'M2 8q0-2 2-2h9q2 0 2 2v8q0 2-2 2H4q-2 0-2-2zM15 10l6-4v12l-6-4z',
  Meal:'M4 3v5q0 4 3 4t3-4V3M7 3v18m12-18q-5 2-5 10h5m0-10v18',
  Health:'M4 8l12 12M8 4l12 12M2 10l8-8M14 22l8-8M3 5l2-2M19 21l2-2M9 15l6-6',
  Personal:'M12 20Q1 13 3 7a5 5 0 0 1 9 0 5 5 0 0 1 9 0q2 6-9 13',
  Design:'M2 8l5-5h10l5 5-10 13zM2 8h20M7 3l5 18 5-18',
  Spark:'M4 17l5-5 4 3 7-9m-6 0h6v6'
}
export const icon=(n,size=19)=>`<svg class="icon i-${n}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${paths[n]}"/></svg>`
export const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const button=(act,label,body,cls='')=>`<button type="button" data-act="${esc(act)}" class="${cls}" aria-label="${esc(label)}" title="${esc(label)}">${body??esc(label)}</button>`
export const tool=(act,label,symbol,size=18,cls='')=>button(act,label,icon(symbol,size),'tool '+cls)
export const add=(kind,label='Add '+kind.toLowerCase())=>button('add:'+kind,label,icon('Plus',17)+label,'add')
export const fmt=(d,opts)=>new Date(d+'T12:00').toLocaleDateString('en-US',opts)
export const fullDate=d=>fmt(d,{weekday:'long',month:'long',day:'numeric',year:'numeric'})
export function short(d){
  const today=key()
  if(d===today)return 'Today'
  if(d===shift(today,-1))return 'Yesterday'
  if(d===shift(today,1))return 'Tomorrow'
  return fmt(d,{month:'short',day:'numeric',year:d.slice(0,4)!==today.slice(0,4)?'numeric':undefined})
}
export const time=t=>t?((+t.slice(0,2)%12)||12)+t.slice(2)+(+t.slice(0,2)>=12?' PM':' AM'):'All day'
export const nowTime=()=>time(new Date().toTimeString().slice(0,5))
export const countdown=seconds=>pad(Math.floor(seconds/60))+':'+pad(seconds%60)
export const pill=(text,cls='')=>`<span class="badge ${cls}">${esc(text)}</span>`
export const initials=name=>esc(name.trim().split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]).join('').toUpperCase())
export const header=(symbol,title,actions='',detail='')=>`<div class="panel-head"><h2>${icon(symbol,21)}${esc(title)}${detail}</h2>${actions}</div>`
export const openView=view=>tool('go:'+view,'Open '+view,'Arrow',18)
export const empty=(text,iconName)=>`<div class="empty">${icon(iconName,26)}<span>${esc(text)}</span></div>`
