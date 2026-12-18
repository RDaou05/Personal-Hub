import {workspaceExport} from './model.mjs'

const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
export function records(state){
  const result={}
  for(const [id,label] of Object.entries(state.devices||{}))result['d:'+id]=canonical(label)
  for(const [id,at] of Object.entries(state.fires||{}))result['f:'+id]=canonical(at)
  for(const [id,at] of Object.entries(state.stops||{}))result['s:'+id]=canonical(at)
  for(const feed of Object.values(state.feeds||{}))result["c:"+feed.id]=canonical(feed)
  for(const item of workspaceExport(state).items){
    const x={...item}
    delete x.sample
    for(const k of Object.keys(x))if(x[k]==null)delete x[k]
    result['i:'+x.id]=canonical(x)
  }
  for(const rule of state.automation.rules){
    result['r:'+rule.id]=canonical({allDay:false,includeTitle:false,...rule})
  }
  for(const key of ['hidden','motion','compact','name','timer','calendarMode','workOnly'])result[key]=canonical(state[key])
  if(state.calendarAlerts)result.calendarAlerts=canonical(state.calendarAlerts)
  if(state.workColors)result.workColors=canonical(state.workColors)
  if(state.shortcut)result.shortcut=canonical(state.shortcut)
  if(state.taskOrder)result.taskOrder=canonical(state.taskOrder)
  if(state.savedNoteMode)result.noteMode=canonical(state.savedNoteMode)
  result.work=canonical(state.automation.work||'')
  return result
}
export function unpack(state,values){
  const items=[],rules=[],prefs={},feeds={},devices={},stops={},fires={}
  for(const [k,raw] of Object.entries(values)){
    const x=JSON.parse(raw)
    if(k.startsWith('i:'))items.push(x)
    else if(k.startsWith('r:'))rules.push(x)
    else if(k.startsWith('c:'))feeds[x.id]=x
    else if(k.startsWith('d:'))devices[k.slice(2)]=x
    else if(k.startsWith('f:'))fires[k.slice(2)]=x
    else if(k.startsWith('s:'))stops[k.slice(2)]=x
    else prefs[k]=x
  }
  const {work,noteMode,...other}=prefs
  const mode=prefs.compact?'List':noteMode==='List'?'Grid':noteMode||'Editor'
  const personal=new Set(items.map(x=>x.id))
  return {...state,...other,feeds,devices,stops,fires,items:[...items,...state.items.filter(x=>x.sample&&!personal.has(x.id))],
    automation:{...state.automation,rules,work},savedNoteMode:noteMode,noteMode:state.savedNoteMode===noteMode&&state.compact===prefs.compact?state.noteMode:mode}
}
async function hashes(values){
  return Object.fromEntries(await Promise.all(Object.entries(values).map(async ([k,v])=>{
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))
    return [k,btoa(String.fromCharCode(...new Uint8Array(bytes)))]
  })))
}
export function diff(values,marks,base){
  const changes={}
  for(const key of new Set([...Object.keys(base),...Object.keys(values)])){
    if(marks[key]!==base[key])changes[key]=values[key]??'null'
  }
  return changes
}
export async function account(action='session',remember=false){
  const res=await fetch('/account?action='+encodeURIComponent(action)+'&remember='+(remember?'1':'0')+(globalThis.daylineNative?'&native=1':''),
    {method:'POST',headers:{'X-Dayline':'account'}})
  if(!res.ok)throw Error('Sign in again to continue.')
  const result=await res.json()
  if(globalThis.daylineNative&&action==='logout')return {url:'/'}
  if(!result.ticket)return result
  await globalThis.daylineNative.launch(result.ticket)
  const alert=document.querySelector('.welcome [role=alert]')
  if(alert)alert.textContent='Finish signing in in your browser. Reload this window to cancel.'
  const until=Date.now()+900000
  while(Date.now()<until){
    await new Promise(resolve=>setTimeout(resolve,900))
    if((await account('complete')).done){
      globalThis.daylineNative.focus()
      return {url:'/?login=done'}
    }
  }
  throw Error('Sign-in expired. Please try again.')
}
export function scoped(storage,prefix){
  return new Proxy({},{
    get:(_,k)=>storage.getItem(prefix+k),
    set:(_,k,v)=>{storage.setItem(prefix+k,v);return true}
  })
}
export function connectCloud(state,apply,report,storage,session,onStops){
  let full=true
  let stopped=false,config,ws,live=false,busy=false,again=false,backoff=1000,retry,reopen,heartbeat
  const suffix='.execute-api.us-east-1.amazonaws.com/live'
  function listen(){
    if(stopped||ws)return
    const socket=ws=new WebSocket('wss://'+config.stream+suffix)
    const timeout=setTimeout(()=>socket.close(),10000)
    socket.onopen=()=>socket.send(JSON.stringify({token:config.user.token}))
    socket.onmessage=e=>{
      if(stopped)return
      clearTimeout(timeout)
      const data=JSON.parse(e.data)
      if(Array.isArray(data.stops))onStops?.(data.stops)
      if(data.ready){
        live=true
        clearInterval(heartbeat)
        heartbeat=setInterval(()=>{if(socket.readyState===1)socket.send(JSON.stringify({token:config.user.token}))},240000)
      }
      sync()
    }
    socket.onclose=()=>{
      clearTimeout(timeout);clearInterval(heartbeat)
      live=false;ws=null
      if(!stopped){report('Reconnecting');reopen=setTimeout(listen,3500)}
    }
  }
  async function sync(){
    if(stopped)return
    if(busy){again=true;return}
    const force=full
    full=false
    busy=true
    clearTimeout(retry)
    try{
      const next=await account()
      if(!next.user||next.user.id!==session.user.id){
        report('Session ended')
        location.reload()
        return
      }
      if(ws?.readyState===1&&config?.user.token!==next.user.token)ws.send(JSON.stringify({token:next.user.token}))
      config=next
      if(stopped)return
      listen()
      const mark=JSON.parse(storage.daylineCursor||'{}')
      const {revision=0,base={}}=mark.api===config.api?mark:{}
      const before=records(state)
      const changes=diff(before,await hashes(before),base)
      if(stopped)return
      if(Object.keys(changes).length)report('Sending changes…')
      const res=await fetch('https://'+config.api+suffix+'/sync',{method:'POST',redirect:'error',
        headers:{'content-type':'application/json',authorization:'Bearer '+config.user.token},
        body:JSON.stringify({revision,changes,full:force,schema:5,calendarNotifications:true}),signal:AbortSignal.timeout(25000)})
      if(!res.ok)throw Error(({413:'Sync limit reached',400:'Check local records',403:'Sign in again',409:'Check workspace version'})[res.status]||'Reconnecting')
      const reply=await res.json()
      if(stopped)return
      if(reply.values){
        const normalized=records(unpack(state,reply.values))
        const base=await hashes(normalized)
        if(stopped)return
        const now=records(state)
        const merged={...normalized}
        for(const k of new Set([...Object.keys(before),...Object.keys(now)])){
          if(before[k]===now[k])continue
          if(k in now)merged[k]=now[k]
          else delete merged[k]
          again=true
        }
        if(canonical(merged)!==canonical(now))apply(unpack(state,merged))
        storage.daylineCursor=JSON.stringify({api:config.api,revision:reply.revision,base})
      }
      backoff=1000
      report(live?'Live':'Catching up')
      retry=setTimeout(sync,live?15000:4000)
    }catch(e){
      if(stopped)return
      if(force)full=true
      report(e.name==='QuotaExceededError'?'Browser storage full':e.constructor===Error?e.message:'Offline · retrying')
      retry=setTimeout(sync,backoff)
      backoff=Math.min(backoff*2,30000)
    }finally{busy=false;if(again){again=false;queueMicrotask(sync)}}
  }
  const refresh=()=>{full=true;return sync()}
  const visible=()=>{if(!document.hidden)refresh()}
  window.addEventListener('online',sync)
  document.addEventListener('visibilitychange',visible)
  sync()
  return {sync,refresh,stop(){
    stopped=true;clearTimeout(reopen);clearTimeout(retry);clearInterval(heartbeat);ws?.close()
    window.removeEventListener('online',sync);document.removeEventListener('visibilitychange',visible)
  }}
}

export function calendarFeed(source,rows,publisher){
  const {id,name,provider}=source
  const unique=new Map()
  for(const row of rows){
    if(row.calendarID!==id)continue
    const {eventKey,date,time='',end='',starts,ends}=row
    unique.set(eventKey+date,{eventKey,date,time,end,starts,ends,title:row.title.slice(0,500),...(row.availability?{availability:row.availability}:{})})
  }
  const events=[...unique.values()].sort((a,b)=>(a.date+a.eventKey).localeCompare(b.date+b.eventKey))
  return {id,name,provider,publisher,events}
}

export function calendarView(sources,local,feeds){
  const calendars=new Map(sources.map(c=>[c.id,c]))
  const remote=[...local]
  for(const feed of Object.values(feeds)){
    if(calendars.has(feed.id))continue
    const {id,name,provider}=feed
    calendars.set(id,{id,name,provider})
    for(const row of feed.events)remote.push({...row,id:'mac'+row.eventKey+row.date,
      kind:'Event',source:name,calendarID:id,cloudCalendar:true})
  }
  return {sources:[...calendars.values()],remote}
}
