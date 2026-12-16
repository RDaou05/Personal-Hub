export const pad=n=>String(n).padStart(2,'0')
export function key(d=new Date()){
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
}
export function shift(day,n){
  const d=new Date(day+'T12:00')
  d.setDate(d.getDate()+n)
  return key(d)
}
export function week(day){
  const offset=(new Date(day+'T12:00').getDay()+6)%7
  return Array.from({length:7},(_,i)=>shift(day,i-offset))
}
export function shiftMonth(day,step){
  const d=new Date(day+'T12:00')
  const date=d.getDate()
  d.setMonth(d.getMonth()+step+1,0)
  d.setDate(Math.min(date,d.getDate()))
  return key(d)
}

export function monthDates(day){
  const first=day.slice(0,8)+'01', start=week(first)[0]
  const length=[28,35,42].find(n=>shift(start,n).slice(0,7)!==first.slice(0,7))
  return Array.from({length},(_,i)=>shift(start,i))
}
export function nextAlarm(x,now=new Date()){
  const d=new Date(key(now)+'T'+x.time)
  if(d<=now)d.setDate(d.getDate()+1)
  while(x.repeat==='Weekdays' && [0,6].includes(d.getDay()))d.setDate(d.getDate()+1)
  return d.getTime()
}
export function progress(g,items){
  if(g.mode==='Reminders'){
    const linked=items.filter(x=>x.goal===g.id)
    return [linked.filter(x=>x.done).length,linked.length]
  }
  return [+g.value,+g.target]
}
export function samples(date){
  const rows=[
    ...[['09:00','09:30','Team standup','Work'],['11:00','12:00','Design review','Work'],['13:00','14:00','Lunch with Alex','Personal'],['18:30','19:30','Gym session','Health']].map(([time,end,title,category])=>({kind:'Event',time,end,title,category,date})),
    {kind:'Event',date:shift(date,1),title:'Project planning',time:'10:00',end:'11:00',category:'Work'},
    ...[['Send project proposal','10:00','High'],['Pick up groceries','16:00','Medium'],['Book dentist appointment','','Low'],['Read 20 pages','21:00','Medium'],['Water the plants','','Low',true]].map(([title,time,priority,done])=>({kind:'Reminder',title,time,priority,done,date})),
    ...[['Read 24 books',16,24,'Book'],['Run 100 km',42,100,'Run'],['Learn Spanish',28,40,'Globe']].map(([title,value,target,icon])=>({kind:'Goal',title,value,target,icon,mode:'Manual'})),
    {kind:'Note',title:'Weekend ideas',body:'Hike the ridge trail, try the new coffee shop downtown.',date},
    {kind:'Note',title:'Project brainstorm',body:'Explore a simpler onboarding flow and sketch the first screen.',date:shift(date,-1)},
    {kind:'Note',title:'Books to read',body:'The Creative Act, Deep Work, The Design of Everyday Things',date:shift(date,-2)}
  ]
  return rows.map((x,i)=>({...x,id:'example'+i,sample:true}))
}

export function eventStyle({category,title,workType}){
  if(Object.hasOwn(availabilityTypes,workType))return ['availability-'+workType,availabilityTypes[workType][2]]
  if(!category)return ['sky','Calendar']
  if(category==='Health')return ['lime','Health']
  if(/design|sketch|prototype/i.test(title))return ['sky','Design']
  if(category==='Personal')return ['orange',/lunch|dinner|breakfast/i.test(title)?'Meal':'Personal']
  return ['violet',/standup|call|meeting/i.test(title)?'Video':'Work']
}
export function duration({time,end}){
  if(!time||!end)return ''
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
  const n=minutes(end)-minutes(time)
  return [n>=60?Math.floor(n/60)+'h':'',n%60?n%60+'m':''].filter(Boolean).join(' ')
}
export function summary(goals,items){
  const ratios=goals.map(g=>{
    const [a,b]=progress(g,items)
    return b?Math.min(1,a/b):0
  })
  return {ratios,average:ratios.length?Math.round(100*ratios.reduce((a,b)=>a+b,0)/ratios.length):0}
}
export function remaining(timer,now=Date.now()){
  return timer.end?Math.max(0,Math.ceil((timer.end-now)/1000)):timer.left
}
export function changeTimer(timer,action,minutes=timer.minutes,now=Date.now()){
  const left=remaining(timer,now)
  if(action==='start')return {...timer,end:now+(left||timer.minutes*60)*1000}
  if(action==='pause')return {...timer,end:0,left}
  return {minutes,end:0,left:minutes*60}
}

// The phone accepts this explicit, credential-free local file format.
export function workspaceExport({name,items,hidden,motion,compact}) {
  return {
    version:1, name,
    items:items.filter(x=>!x.sample && !x.source).map(x=>{
      if(x.kind!=='Goal')return x
      return {...x,value:Number(x.value??0),target:Number(x.target??1)}
    }),
    preferences:{hidden,motion,compact}
  }
}

export const signals={start:'Event starts',end:'Event ends',task:'Task due',complete:'Task completed',clock:'Time of day',focus:'Focus ends',manual:'Run by hand'}
export const effects={notify:'Notification',alarm:'Alarm',reminder:'Create task',note:'Create note',timer:'Start focus',link:'Open website'}
export const recipes=[
  ["Meeting heads-up","start","notify","work",-15,"09:00","Get ready for your meeting"],
  ["Join on time","start","alarm","work",-2,"09:00","Time to join"],
  ["Prepare a brief","start","reminder","work",-60,"09:00","Review agenda and gather documents"],
  ["Meeting notes","start","note","work",0,"09:00","Attendees\n\nDecisions\n\nAction items"],
  ["Send follow-up","end","reminder","work",10,"09:00","Send a recap and assign next steps"],
  ["Take a break","end","notify","work",0,"09:00","Step away from your screen"],
  ["Leave on time","start","alarm","all",-45,"09:00","Time to head out"],
  ["Tomorrow’s events","start","notify","all",-1440,"09:00","Check tomorrow’s plans"],
  ["Appointment prep","start","reminder","Personal",-120,"09:00","Pack documents and check travel time"],
  ["Pack gym kit","start","notify","Health",-30,"09:00","Grab water and gym gear"],
  ["Deadline warning","task","notify","all",-60,"09:00","Task due soon"],
  ["Urgent deadline","task","alarm","all",-5,"09:00","High-priority task due soon"],
  ["Log a win","complete","note","all",0,"09:00","What helped?\n\nWhat comes next?"],
  ["Next small step","complete","notify","all",0,"09:00","Choose your next task"],
  ["Focus debrief","focus","note","all",0,"09:00","What moved forward?\n\nNext session"],
  ["Stretch after focus","focus","notify","all",0,"09:00","Stand up and stretch"],
  ["Plan the day","clock","note","all",0,"08:00","Top three priorities\n\nAppointments\n\nOne thing to defer"],
  ["Morning focus","clock","timer","all",0,"09:00","Deep work"],
  ["Hydration break","clock","notify","all",0,"11:00","Refill your water bottle"],
  ["Lunch break","clock","alarm","all",0,"12:30","Step away for lunch"],
  ["Inbox review","clock","reminder","all",0,"15:30","Triage messages and flag replies"],
  ["Work shutdown","clock","notify","all",0,"17:30","Save your work and plan tomorrow"],
  ["Evening journal","clock","note","all",0,"21:00","Highlights\n\nWhat I learned\n\nTomorrow"],
  ["Weekly review","clock","reminder","all",0,"16:00","Review open tasks and goal progress"],
  ["Wind down","clock","alarm","all",0,"22:30","Charge devices and prepare for sleep"],
  ["Deep work","manual","timer","all",0,"09:00","Focus for 50 minutes"],
  ["Quick reset","manual","timer","all",0,"09:00","Focus for 10 minutes"],
  ["Decision log","manual","note","all",0,"09:00","Context\n\nAlternatives\n\nDecision\n\nNext steps"],
  ["Capture an errand","manual","reminder","all",0,"09:00","Check my errands"],
  ["Open a work site","manual","link","all",0,"09:00",""]
].map(([name,trigger,action,scope,offset,clock,body])=>({
  name,trigger,action,scope,offset,clock,body,enabled:true,keyword:'',sound:true,repeats:3,
  priority:name==='Urgent deadline'?'High':'Any',minutes:name==='Deep work'?50:name==='Quick reset'?10:25,
  days:name==='Weekly review'?[5]:trigger==='clock'&&!['Evening journal','Wind down','Hydration break'].includes(name)?[1,2,3,4,5]:[1,2,3,4,5,6,0]
}))
export const calendarSignal=trigger=>['start','end'].includes(trigger)
export const timedSignal=trigger=>calendarSignal(trigger)||trigger==='task'
export function accepts(rule,x,work){
  if(x.sample||!x.title.toLowerCase().includes((rule.keyword||'').toLowerCase()))return false
  if(!calendarSignal(rule.trigger))return x.kind==='Reminder'&&(rule.priority==='Any'||x.priority===rule.priority)
  if(x.kind!=='Event'||(!rule.allDay&&!x.time))return false
  const type=workScope(rule.scope)
  if(type)return !!work&&work===x.calendarID&&workStatus(x,work)===type
  switch(rule.scope){
    case 'all':return true
    case 'event':return rule.eventID===(x.eventKey||x.id)
    case 'work':return !!work&&work===x.calendarID
    case 'source':{
      const ids=calendarIDs(rule)
      if(!x.source)return ids.includes('local')||ids.includes('local:'+x.category)
      if(work&&work===x.calendarID&&ids.some(workScope))return ids.includes('work.'+workStatus(x,work))
      return ids.includes(x.calendarID)
    }
    case 'local':return !x.source
    default:return !x.source&&x.category===rule.scope
  }
}
export function calendarIDs(rule){
  return Array.isArray(rule.sourceIDs)?rule.sourceIDs:[rule.sourceID].filter(Boolean)
}
export function intervals(rule){
  const extras=Array.isArray(rule.extraOffsets)?rule.extraOffsets.filter(n=>Number.isInteger(n)&&Math.abs(n)<=43200):[]
  return [...new Set([rule.offset,...extras])].sort((a,b)=>a-b)
}
export function intervalLabel(offset){
  const n=Math.abs(offset)
  return n?(n%60?n+'m':n/60+'h')+(offset<0?' before':' after'):'On time'
}
export function describeRule(rule){
  const {trigger,scope}=rule
  const lead=intervals(rule).map(intervalLabel).join(', ')
  const target=workScope(scope)?'Work · '+availabilityTypes[workScope(scope)][0]:({work:'Work calendar',all:'All calendars',local:'Dayline',source:calendarIDs(rule).length+' selected',event:'One event'})[scope]||'Dayline · '+scope
  return [signals[trigger],trigger!=='manual'&&!rule.days.length&&'No days selected',calendarSignal(trigger)&&target,timedSignal(trigger)&&lead,trigger==='clock'&&rule.clock,rule.action==='shortcut'?'Apple Shortcut · iPhone':effects[rule.action]].filter(Boolean).join(' · ')
}
export function planRuns(rules,items,work,timer,now=Date.now(),pending=[]){
  const planned=new Map()
  // A calendar refresh can land between a due time and the next one-second tick.
  const waiting=new Map()
  for(const run of pending){
    if(run.due>now)break
    if(now-run.due<90000)waiting.set(run.key,run.due)
  }
  function schedule(rule,base,id,subject){
    if(!Number.isFinite(base)||!rule.days.includes(new Date(base).getDay()))return
    const times=timedSignal(rule.trigger)?intervals(rule):[0]
    const repeats=rule.action==='alarm'&&(timedSignal(rule.trigger)||rule.trigger==='clock')?rule.repeats:1
    for(const [index,offset] of times.entries()){
      for(let n=0;n<repeats;n++){
        if(offset+n>=times[index+1])break
        const due=base+(offset+n)*60000
        if(due<=now&&!waiting.size)continue
        const key=JSON.stringify([rule.id,id,n,offset])
        if(due<=now&&waiting.get(key)!==due)continue
        planned.set(key,{key,due,rule,subject})
      }
    }
  }
  for(const rule of rules.filter(rule=>rule.enabled)){
    if(rule.trigger==='clock'){
      const today=key(new Date(now))
      for(let i=0;i<62;i++){
        const date=shift(today,i)
        schedule(rule,Date.parse(date+'T'+rule.clock),date)
      }
    }else if(rule.trigger==='focus'&&timer.end)schedule(rule,timer.end,'focus')
    else if(timedSignal(rule.trigger)){
      for(const x of items){
        if(!accepts(rule,x,work)||x.done)continue
        const end=rule.trigger==='end'
        if(!x.time&&rule.trigger==='task')continue
        const base=!x.time?Date.parse((x.starts?key(new Date(x.starts)):x.date)+'T'+rule.clock)
          :(end?x.ends:x.starts)??Date.parse(x.date+'T'+(end?x.end:x.time))
        schedule(rule,base,x.eventKey||x.id,x.title)
      }
    }
  }
  return [...planned.values()].sort((a,b)=>a.due-b.due)
}
export function webDestination(value){
  try{
    const url=new URL(value)
    if(url.protocol==='https:'&&!url.username&&!url.password)return url.href
  }catch{}
  return ''
}

export const availabilityTypes={
  busy:['Busy','#ff8d95','Work'],tentative:['Tentative','#ffc46b','Clock'],
  away:['Away','#bb9aff','Arrow'],free:['Free','#75e4ac','Check'],
  elsewhere:['Working elsewhere','#6ed9e3','Globe'],unknown:['Other','#83c3ff','Calendar']
}
const statusLabels=new Map([['busy','busy'],['free','free'],['tentative','tentative'],['away','away'],['out of office','away'],['out of the office','away'],['oof','away'],['ooo','away'],['unavailable','away'],['working elsewhere','elsewhere'],['working remotely','elsewhere']])
export function workStatus(x,work){
  if(!x.calendarID||!x.source||(work&&x.calendarID!==work))return
  const label=x.title.trim().toLowerCase().replace(/[-_ ]+/g,' ')
  if(label==='busy' && work && x.availability!=='unknown' && Object.hasOwn(availabilityTypes,x.availability))return x.availability
  return statusLabels.get(label) || (work?(Object.hasOwn(availabilityTypes,x.availability)?x.availability:'unknown'):undefined)
}
export function workHex(colors,status){
  const color=colors?.[status]
  return /^#[0-9a-f]{6}$/i.test(color)?color:availabilityTypes[status][1]
}
export function workScope(scope){
  const status=scope?.startsWith('work.')?scope.slice(5):''
  return Object.hasOwn(availabilityTypes,status)?status:null
}
