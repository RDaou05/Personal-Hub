import {calendarSnapshot,calendarChanges,calendarMessage} from './calendar-alerts.mjs'
import {tonePicker,play,stage,stopPreview,silence} from './chimes.mjs'
import {panelData,capture,shortcut,shortcutLabel} from './glance.mjs'
import {connectCloud,account,scoped,calendarFeed,calendarView} from './cloud.mjs'
import {availabilityTypes,workHex,workScope,key,shift,shiftMonth,nextAlarm,changeTimer,remaining,workspaceExport} from './model.mjs'
import {kinds,widgets,colors,icon,esc,button,tool,time,short,nowTime,countdown,fullDate,pill} from './ui.mjs'
import {devicePicker,page,topBar,wordCount,intervalRow,workflowForm,eventRules} from './views.mjs'
import {recipes,planRuns,accepts,calendarSignal,timedSignal,webDestination} from './model.mjs'
import {timerView,startArt} from './focus.mjs'

export function start(session,returned){
if(!session?.user?.id)throw Error('Sign in required')
const $=id=>document.getElementById(id)
const modal=$('modal'), zen=$('zen'), ring=$('ring')
const today=key()
const user=session.user
const prefix='dayline:'+user.id+':'
const disk=scoped(window.localStorage,prefix),temp=scoped(window.sessionStorage,prefix)
const saved=JSON.parse(disk.dayline||'null')
const settings=JSON.parse(disk.daylinePreferences||'{}')
if(!disk.calendarPublisher)disk.calendarPublisher=crypto.randomUUID()
const publisher=disk.calendarPublisher
let localSources=[],localEvents=[]
let endScene,sceneKey,currentTone
const activeAlarms=new Map()
const localAlarm=JSON.parse(disk.alarmState||'{}')
const deviceLabel=window.daylineNative?({darwin:'Mac',win32:'Windows'}[window.daylineNative.platform]||'Desktop'):'Browser'
const state={
  devices:{...localAlarm.devices,[publisher]:deviceLabel},stops:localAlarm.stops||{},fires:localAlarm.fires||{},
  calendarAlerts:settings.calendarAlerts,calendarBanners:disk.calendarBanners==='on',calendarDetails:disk.calendarDetails==='on',
  workColors:settings.workColors,publisher,feeds:JSON.parse(disk.daylineFeeds||'{}'),
  shortcut:disk.overlayKey,
  items:saved?.items??[],name:saved?.name??'Dayline',
  email:user?.email,providers:session.providers,offline:session.offline,remember:session.remember,
  today,day:today,view:returned?'Settings':'Overview',filter:'All',sync:'Off',remote:[],
  cloudEnabled:!!user&&disk.daylineCloud!=='off',cloudStatus:user&&disk.daylineCloud!=='off'?'Connecting…':'Off',
  calendarMode:settings.calendarMode||'Month',workOnly:settings.workOnly||false,taskOrder:settings.taskOrder,savedNoteMode:settings.noteMode,folded:[],
  automation:JSON.parse(disk.daylineRoutines||'{"rules":[]}'),sources:[],planned:[],flowTab:'My workflows',
  noteMode:settings.noteMode??(settings.compact?'List':'Editor'),drafts:new Map(),query:'',
  hidden:settings.hidden??[],motion:settings.motion??true,compact:settings.compact??false,
  timer:JSON.parse(disk.daylineSyncedFocus||temp.daylineFocus||'null')??changeTimer({},'reset',25)
}
function checkCalendars(){
  if(!state.calendarBanners||leaving)return
  const prefs=state.calendarAlerts||{}
  const previous=JSON.parse(disk.calendarSnapshots||'{}')
  const saved={}
  const notices=[]
  for(const [id,kinds] of Object.entries(prefs)){
    if(!kinds.length)continue
    const local=id==='dayline'
    const source=local?{name:'Dayline'}:state.sources.find(s=>s.id===id)
    if(!source)continue
    const rows=local?state.items:state.remote.filter(x=>x.calendarID===id)
    const origin=local?'dayline':localSources.some(s=>s.id===id)?'local':state.feeds[id]?.publisher
    const next=calendarSnapshot(rows,origin)
    saved[id]=next
    const changes=calendarChanges(previous[id],next,kinds)
    if(changes.length)notices.push(calendarMessage(changes,source.name,state.calendarDetails))
  }
  try{disk.calendarSnapshots=JSON.stringify(saved)}catch{toast('Calendar alerts need more local storage.');return}
  for(const {title,body} of notices){
    if(window.daylineNative?.calendarAlert)window.daylineNative.calendarAlert(title,body)
    else if(window.Notification?.permission==='granted')new Notification('Dayline · '+title,{body})
  }
}
async function calendarBanners(){
  const next=!state.calendarBanners
  if(next&&!window.daylineNative?.calendarAlert){
    if(!window.Notification||await Notification.requestPermission()!=='granted')return toast('Allow notifications in your browser settings.')
  }
  disk.calendarBanners=next?'on':'off'
  disk.calendarSnapshots='{}'
  state.calendarBanners=next
  checkCalendars()
  render()
}
function projectCalendars(){
  Object.assign(state,calendarView(localSources,localEvents,state.feeds))
  checkCalendars()
}
function saveFeeds(feeds){
  const encoded=JSON.stringify(feeds)
  if(new TextEncoder().encode(encoded).length>1600000){
    toast('Calendar sync limit reached. Remove a calendar before adding more.')
    return false
  }
  try{disk.daylineFeeds=encoded}catch{toast('Not enough browser storage to save calendars.');return false}
  state.feeds=feeds
  projectCalendars()
  cloud?.sync()
  return true
}
function shareCalendar(id){
  const feeds={...state.feeds}
  if(feeds[id]){
    if(!confirm('Remove this calendar from your Dayline account on all devices? The original calendar will stay intact.'))return
    delete feeds[id]
  }else{
    const source=localSources.find(c=>c.id===id)
    if(!source||!cloud)return
    feeds[id]=calendarFeed(source,localEvents,publisher)
  }
  if(saveFeeds(feeds))render()
}
const list=kind=>state.items.filter(x=>x.kind===kind)
const record=id=>state.items.find(x=>x.id===id)||state.remote.find(x=>x.id===id)
const createKeys={E:'Event',R:'Reminder',N:'Note',G:'Goal',A:'Alarm'}
let toastTimeout, audio, sounding, refresh, version=0, lastHour=new Date().getHours()

let cloud
let overlayDelay,leaving=false
projectCalendars()
async function postOverlay(data){
  try{
    const r=await fetch('/overlay',{method:'POST',keepalive:!data,headers:panelHeaders,body:JSON.stringify(data)})
    const {status}=await r.json()
    if($('key-status'))$('key-status').textContent=({conflict:'Shortcut in use. Choose another.',unavailable:'Helper unavailable',starting:'Starting…'})[status]||''
  }catch{if($('key-status'))$('key-status').textContent='Helper unavailable'}
}
function publish(){
  clearTimeout(overlayDelay)
  overlayDelay=setTimeout(()=>{if(!leaving&&user.expiry*1000>Date.now())postOverlay({...panelData(state),feedback})},120)
}
function chooseKey(){
  show('Overlay shortcut','<p>Press '+(navigator.platform.includes('Mac')?'Command or Control':'Control')+' with Shift or Alt and a letter or number. Escape turns the shortcut off.</p><button class="secondary" id="reset-key">Restore default</button>','Keyboard')
  const finish=code=>{
    disk.overlayKey=state.shortcut=code
    cloud?.sync()
    modal.close()
    render()
    setTimeout(publish,500)
  }
  $('reset-key').onclick=()=>finish('Mod+Shift+1')
  const listen=e=>{
    e.preventDefault();e.stopImmediatePropagation()
    const code=shortcut(e)
    if(code)finish(code)
  }
  window.addEventListener('keydown',listen,true)
  modal.addEventListener('close',stopPreview)
modal.addEventListener('change',e=>{if(['tone','intensity','action'].includes(e.target.name))stopPreview()})
modal.addEventListener('close',()=>window.removeEventListener('keydown',listen,true),{once:true})
}
const panelId=crypto.randomUUID()
const panelHeaders={'X-Dayline':'overlay','X-Dayline-Owner':user.id,'X-Dayline-Panel':panelId}
let feedback
async function listenPanel(){
  try{
    const response=await fetch('/overlay/live',{method:'POST',headers:panelHeaders})
    if(!response.ok)throw Error()
    publish()
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer=''
    while(!leaving){
      const {value,done}=await reader.read()
      if(done)break
      buffer+=value
      const lines=buffer.split('\n')
      buffer=lines.pop()
      for(const line of lines){
        const action=JSON.parse(line)
        if(action.type&&!leaving&&user.expiry*1000>Date.now())panelAction(action)
      }
    }
  }catch{}finally{
    if(!leaving)setTimeout(listenPanel,4000)
  }
}
function panelAction({type,id,kind,text,request,minutes,schedule}){
  const x=record(id)
  if(type==='open'){
    if(window.daylineNative)window.daylineNative.focus()
    else window.focus()
    if(modal.open||zen.open)return
    if(x)return edit(x.kind,x)
    if(kind==='Event')return edit(kind,{date:key()})
    if(['Notes','Goals','Alarms','Calendar','Reminders'].includes(kind))go(kind)
    return
  }
  if(type==='capture'){
    const item=capture(kind,text,schedule)
    const saved=!!item&&writeWorkspace([item,...state.items])
    if(saved&&item.alertAt)unlock()
    feedback={request,saved}
    if(saved)render()
    return publish()
  }
  if(type==='minutes'&&[5,15,25,45,60].includes(minutes)&&!state.timer.end)return updateTimer('reset',minutes)
  if(['start','pause','reset'].includes(type))return updateTimer(type)
  if(!x||x.sample)return
  if(type==='toggle'&&['Alarm','Reminder'].includes(x.kind))return toggleItem(x)
  if((type==='more'||type==='less')&&x.kind==='Goal'&&x.mode!=='Reminders')return adjustGoal(x,type)
}
listenPanel()

setInterval(publish,30000)
window.addEventListener('pagehide',()=>{leaving=true;postOverlay(null)})
function cloudStatus(value){
  state.cloudStatus=value
  if($('cloud-status')){$('cloud-status').textContent=value;$('cloud-status').dataset.live=value==='Live'}
}
function savePreferences(){
  const {motion,hidden,compact,savedNoteMode:noteMode,workOnly,calendarMode,taskOrder}=state
  disk.daylinePreferences=JSON.stringify({motion,hidden,compact,noteMode,workOnly,calendarMode,taskOrder,calendarAlerts:state.calendarAlerts,workColors:state.workColors})
}
function applyCloud(next){
  const {items,name,automation,timer}=next
  const workspace=JSON.stringify({items,name})
  if(disk.dayline!==workspace)disk.dayline=workspace
  const rules=JSON.stringify(automation)
  if(disk.daylineRoutines!==rules)disk.daylineRoutines=rules
  disk.daylineSyncedFocus=temp.daylineFocus=JSON.stringify(timer)
  for(const [id,draft] of state.drafts){
    if(id==='new')continue
    const old=record(id),fresh=items.find(x=>x.id===id)
    if(!fresh||fresh.title!==old?.title||fresh.body!==old?.body){
      const copy={...old,...draft,id:crypto.randomUUID(),title:(draft.title||'Note')+' (local draft)',kind:'Note',date:key(),sample:false}
      state.drafts.delete(id)
      state.drafts.set(copy.id,{...draft,title:copy.title})
      if(state.noteId===id)next.noteId=copy.id
      items.unshift(copy)
      disk.dayline=JSON.stringify({items,name})
      cloud?.sync()
      toast('The other device edited this note. Your draft is separate.')
    }
  }
  disk.daylineFeeds=JSON.stringify(next.feeds)
  for(const x of list('Reminder')){
    if(!x.done&&x.alertAt&&Math.abs(Date.now()-x.alertAt)<1500&&items.some(y=>y.id===x.id&&!y.done&&!y.alertAt))remind(x.title,true)
  }
  // A response already in flight must not undo a newer dismissal.
  next.stops={...state.stops,...next.stops}
  Object.assign(state,next)
  keepSignals()
  reconcileAlarms()
  projectCalendars()
  if(state.shortcut)disk.overlayKey=state.shortcut
  savePreferences()
  if(zen.open)zen.innerHTML=timerView(timer,true)
  render()
}
function startCloud(){
  if(!user)return
  cloud?.stop()
  state.cloudEnabled=true
  disk.daylineCloud='on'
  disk.daylineSyncedFocus=JSON.stringify(state.timer)
  cloudStatus('Connecting…')
  cloud=connectCloud(state,applyCloud,cloudStatus,disk,session,ids=>{
    // Stop playback before waiting for another session refresh and full snapshot.
    for(const id of ids)if(typeof id==='string'&&/^[ir]\./.test(id))state.stops[id]??=Date.now()
    reconcileAlarms()
    keepSignals()
  })
}
async function authorize(action){
  try{
    const result=await account(action,$('remember-account')?.checked)
    if(action==='logout'){
      leaving=true
      cloud?.stop()
      window.localStorage.setItem('accountExit',crypto.randomUUID())
      document.body.replaceChildren()
    }
    location.replace(result.url)
  }catch(e){toast(e.message)}
}
async function cognito(operation,extra={}){
  const current=await account()
  if(!current.user||current.user.id!==user?.id)throw Error('Sign in again.')
  const res=await fetch('https://cognito-idp.us-east-1.amazonaws.com/',{method:'POST',
    headers:{'content-type':'application/x-amz-json-1.1','x-amz-target':'AWSCognitoIdentityProviderService.'+operation},
    body:JSON.stringify({AccessToken:current.user.token,...extra})})
  if(!res.ok)throw Error('Check the code or sign in again.')
  return res.json()
}
async function security(){
  try{
    const info=await cognito('GetUser')
    const mfa=info.UserMFASettingList?.includes('SOFTWARE_TOKEN_MFA')
    const passkeys=await cognito('ListWebAuthnCredentials').catch(()=>null)
    const count=passkeys?.Credentials?.length
    show('Sign-in security','<p>'+esc(user.email)+'</p><div class="preference">Authenticator app · '+(mfa?'On':'Off')+
      button(mfa?'disableMfa':'setupMfa','Authenticator settings',mfa?'Disable':'Set up','secondary mini')+
      '</div><div class="preference">Passkeys'+(count!=null?' · '+count:'')+button('auth:passkey','Add a passkey','Add passkey','secondary mini')+
      '</div><p>Use your device unlock method, including Face ID on supported devices. Manage social sign-in security with your provider.</p>','Settings')
  }catch(e){toast(e.message)}
}
async function setMfa(enabled){
  try{
    if(!enabled&&!confirm('Turn off authenticator verification for this account?'))return
    if(enabled){
      const {SecretCode}=await cognito('AssociateSoftwareToken')
      show('Set up authenticator','<p>Add a time-based account for Dayline to your authenticator app with this private setup key.</p><code class="totp-key">'+esc(SecretCode)+'</code><form id="verify-totp"><label>Six-digit code<input inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{6}" maxlength="6"></label><button class="primary">Verify and enable</button></form>','Settings')
      $('verify-totp').onsubmit=async e=>{
        e.preventDefault()
        try{
          const verify=await cognito('VerifySoftwareToken',{UserCode:e.target.querySelector('input').value})
          if(verify.Status!=='SUCCESS')throw Error('Check the code and try again.')
          await saveMfa(true)
        }catch(error){toast(error.message)}
      }
    }else await saveMfa(false)
  }catch(e){toast(e.message)}
}
async function saveMfa(enabled){
  await cognito('SetUserMFAPreference',{SoftwareTokenMfaSettings:{Enabled:enabled,PreferredMfa:enabled}})
  modal.close()
  toast(enabled?'Authenticator enabled':'Authenticator disabled')
}
function importLocal(){
  const prior=JSON.parse(window.localStorage.dayline||'{}')
  const previous=JSON.parse(window.localStorage.daylineRoutines||'{}')
  const prefs=JSON.parse(window.localStorage.daylinePreferences||'{}')
  const items=(prior.items||[]).filter(x=>!x.source&&!x.sample&&!record(x.id))
  const rules=(previous.rules||[]).filter(r=>!state.automation.rules.some(x=>x.id===r.id))
  if(!confirm('Copy '+items.length+' items and '+rules.length+' workflows from this browser’s local workspace to '+user.email+'? This also copies your display and calendar choices.'))return
  if(prior.name)state.name=prior.name
  if(prefs.noteMode)state.savedNoteMode=prefs.noteMode
  for(const k of ['hidden','compact','motion','noteMode','calendarMode','workOnly'])if(k in prefs)state[k]=prefs[k]
  savePreferences()
  if(!writeWorkspace([...items,...state.items]))return
  storeAutomation({...state.automation,work:previous.work||state.automation.work,rules:[...rules,...state.automation.rules]})
  render()
  toast('Local copy merged')
}
function toast(text){
  const target=modal.open?modal:zen.open?zen:document.body
  target.append($('toast'))
  $('toast').textContent=text
  clearTimeout(toastTimeout)
  toastTimeout=setTimeout(()=>$('toast').textContent='',3200)
}
function render(transition=false){
  for(const type of Object.keys(availabilityTypes))document.documentElement.style.setProperty('--work-'+type,workHex(state.workColors,type))
  publish()
  replan()
  const focused=document.activeElement
  const active=focused?.dataset?.act
  const writing=focused?.form?.id==='writing'&&focused.tagName==='TEXTAREA'
  const cursor=writing||focused===$('note-query')||focused?.form?.id==='quick'
    ?[focused.selectionStart,focused.selectionEnd,focused.scrollTop]:null
  const editingName=focused?.form?.id==='profile'?focused.value:null
  const quick=$('quick')?.elements.title.value
  const scrolls=[...document.querySelectorAll('.scroll')].map(x=>x.scrollTop)
  $('top').innerHTML=topBar(state)
  $('page').innerHTML=page(state)
  if(editingName!==null&&$('profile')){const input=$('profile').elements.name;input.value=editingName;input.focus({preventScroll:true})}
  if($('quick')&&quick)$('quick').elements.title.value=quick
  if($('note-query'))filterNotes()
  if($('writing')){
    state.noteId=$('writing').dataset.id
    fitTitle()
  }
  // The month has one tab stop for the date. Arrows move it between cells.
  for(const button of document.querySelectorAll('.date-cell:not(.chosen) button'))button.tabIndex=-1
  document.title=state.view+' · Dayline'
  document.querySelector('nav .selected')?.setAttribute('aria-current','page')
  if(transition){
    window.scrollTo(0,0)
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      $('page').animate([{opacity:.4,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:230,easing:'ease-out'})
    }
  }else{
    document.querySelectorAll('.scroll').forEach((x,i)=>x.scrollTop=scrolls[i]||0)
    if(cursor&&!modal.open&&!zen.open&&!ring.open){
      const field=focused.id?$(focused.id):$(focused.form?.id)?.elements[focused.name]
      if(field){
        field.focus({preventScroll:true})
        field.setSelectionRange(cursor[0],cursor[1])
        field.scrollTop=cursor[2]
      }
    }else if(active&&!modal.open&&!zen.open){
      const selector=focused.classList.contains('date-hit')?'.chosen .date-hit':'[data-act="'+CSS.escape(active)+'"]'
      document.querySelector(selector)?.focus({preventScroll:true})
    }
  }
  for(const el of document.querySelectorAll('.switch')){
    el.setAttribute('role','switch')
    el.setAttribute('aria-checked',el.classList.contains('on'))
  }
  for(const el of document.querySelectorAll('.segments button,.strip button,.date-hit,.modes button,.work-only,.filter-list button')){
    el.setAttribute('aria-pressed',el.classList.contains('selected'))
  }
  if($('overlay-key'))$('overlay-key').textContent=shortcutLabel(state.shortcut||'Mod+Shift+1')
  startArt(state.motion)
  clocks()
}
function writeWorkspace(items){
  try{
    disk.dayline=JSON.stringify({items,name:state.name})
    state.items=items
    checkCalendars()
    cloud?.sync()
    return true
  }catch{
    toast('Browser storage unavailable. Changes are only in memory.')
    return false
  }
}
function toggleItem(x){
  if(x.kind==='Alarm'){unlock();x.on=!x.on;x.next=nextAlarm(x)}
  else {
    x.done=!x.done
    if(x.done&&!x.sample)for(const rule of state.automation.rules){
      if(rule.enabled&&rule.trigger==='complete'&&rule.days.includes(new Date().getDay())&&accepts(rule,x))execute({rule,subject:x.title})
    }
  }
  return save()
}
function adjustGoal(x,act){
  x.value=Math.max(0,Math.min(+x.target,+x.value+(act==='more'?1:-1)))
  x.sample=false
  return save()
}
function save(){
  const stored=writeWorkspace(state.items)
  render()
  return stored
}
function preferences(){
  savePreferences()
  cloud?.sync()
  render()
}
function go(view){
  modal.close()
  state.view=view
  state.filter='All'
  render(true)
}
function show(title,content,symbol,cls=''){
  stopPreview()
  document.body.append($('toast'))
  modal.className=cls
  modal.innerHTML=`<div class="panel-head"><h2 id="dialog-title">${symbol?icon(symbol,21):''}${esc(title)}</h2>${tool('close','Close','Close')}</div>${content}`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
  modal.querySelector('input:not([type=radio],[type=checkbox]),.option')?.focus()
}
function option(action,label,symbol,keyHint=''){
  return button(action,label,icon(symbol,19)+'<span>'+esc(label)+'</span>'+(keyHint?'<kbd>'+keyHint+'</kbd>':icon('Right',15)),'option')
}
function menu(){
  show('Create',Object.entries(createKeys).map(([letter,k])=>option('add:'+k,k,kinds[k],letter)).join(''),'Plus','menu')
}
function profile(){
  show(state.name,option('go:Settings','Settings','Settings')+option('go:Connections','Connections','Connections')+option('customize','Customize overview','Customize')+option('shortcuts','Keyboard shortcuts','Keyboard'),'Overview','menu')
}
function customize(){
  const labels=['Calendar','Timer','Reminders','Goals','Notes']
  show('Customize overview',`<form id="customize">
    ${widgets.map((w,i)=>`<label class="choice">${icon(labels[i])}${w}
      <input name="widget" type="checkbox" value="${i}" ${state.hidden.includes(i)?'':'checked'}></label>`).join('')}
    <div class="actions">${button('defaults','Show all','Show all','secondary')}<button class="primary">Apply</button></div>
  </form>`,'Customize')
  $('customize').onsubmit=e=>{
    e.preventDefault()
    const shown=new FormData(e.target).getAll('widget')
    if(!shown.length)return toast('Choose at least one widget')
    state.hidden=widgets.map((_,i)=>i).filter(i=>!shown.includes(String(i)))
    modal.close()
    preferences()
  }
}
function shortcuts(){
  const keys={'Search':'⌘ / Ctrl + K','Create':'C','Move in month':'Arrow keys','Save note':'⌘ / Ctrl + S','Focus mode':'F','Close':'Esc','Shortcuts':'?'}
  show('Keyboard shortcuts',Object.entries(keys).map(([label,key])=>`<div class="preference">${label}<kbd>${key}</kbd></div>`).join(''),'Keyboard')
}
function confirmDelete(x){
  const text=x?'Delete “'+x.title+'”?':'Remove the remaining examples? Your own items will stay.'
  show(x?'Delete '+x.kind.toLowerCase():'Remove examples',`<p>${esc(text)}</p>
    <div class="actions">${button('close','Cancel','Cancel','secondary')}${button('confirm','Delete','Delete','danger solid')}</div>`,'Trash')
  modal.querySelector('[data-act=confirm]').onclick=()=>{
    state.items=state.items.filter(z=>x?z.id!==x.id:!z.sample)
    if(x?.kind==='Event'&&state.automation.rules.some(r=>r.eventID===x.id)){
      storeAutomation({...state.automation,rules:state.automation.rules.filter(r=>r.eventID!==x.id)})
    }
    for(const id of state.drafts.keys())if(id!=='new'&&!record(id))state.drafts.delete(id)
    const goals=new Set(list('Goal').map(g=>g.id))
    for(const z of state.items)if(z.goal&&!goals.has(z.goal))z.goal=''
    modal.close()
    save()
  }
}
function edit(kind,x={}){
  if(kind==='Note'&&(state.view==='Notes'||state.drafts.has(x.id)))return openNote(x.id||'new')
  if(x.id?.startsWith('mac')){
    show(x.title,pill(x.source)+'<p>'+fullDate(x.date)+'<br>'+time(x.time)+(x.end?' – '+time(x.end):'')+'</p><small>Read only · Connected calendar</small>'+eventRules(x,state),'Calendar')
    return
  }
  const field=(name,label,type='text',value='',attrs='required')=>
    `<label>${label}<input type="${type}" name="${name}" value="${esc(x[name]??value)}" ${attrs}></label>`
  const select=(name,label,options)=>`<label>${label}<select name="${name}">${options.map(o=>{
    const [v,l]=Array.isArray(o)?o:[o,o]
    return `<option value="${esc(v)}" ${x[name]===v?'selected':''}>${esc(l)}</option>`
  }).join('')}</select></label>`
  const pair=(a,b)=>'<div class="pair">'+a+b+'</div>'
  const goalOptions=list('Goal').filter(g=>g.mode==='Reminders').map(g=>[g.id,g.title])
  const fields={
    Event:field('date','Date','date',state.day)+pair(field('time','Starts','time','09:00'),field('end','Ends','time','10:00'))+select('category','Calendar',['Personal','Work','Health']),
    Reminder:pair(field('date','Due date','date',state.today),field('time','Alert time (optional)','time','',''))+
      pair(select('priority','Priority',['Medium','High','Low']),select('goal','Update goal',[['','None'],...goalOptions]))+
      '<small>Timed reminders send one notification. Allow notifications in system settings.</small>',
    Note:`<label>Note<textarea name="body" placeholder="Write your note…" rows="9">${esc(x.body)}</textarea></label>
      <fieldset class="swatches"><legend>Note color</legend>
      ${['plain',...colors].map(c=>`<input class="${c}" type="radio" name="color" aria-label="${c}" title="${c}" value="${c}" ${(x.color||'plain')===c?'checked':''}>`).join('')}
      </fieldset>`,
    Alarm:pair(field('time','Time','time','07:00'),select('repeat','Repeat',['Once','Daily','Weekdays']))+tonePicker(x.tone)+devicePicker(state,x,!!x.id)+'<small>Saving enables the alarm. Keep the selected devices awake.</small>',
    Goal:pair(select('mode','Track by',['Manual','Reminders']),select('icon','Icon',['Goals','Book','Run','Globe']))+
      '<div id="manual">'+pair(field('value','Completed','number',0,'min="0" required'),field('target','Target','number',10,'min="1" required'))+
      '</div><small id="hint">Link reminders in the reminder editor. Completing them updates your progress.</small>'
  }
  show((x.id?'Edit ':'New ')+kind.toLowerCase(),`<form id="editor">
    ${field('title','Title','text','','required maxlength="120" placeholder="Add a title"')}
    ${fields[kind]}
    ${kind==='Event'&&x.id?eventRules(x,state):kind==='Event'?'<small>Reopen the saved event to set reminders or alarms.</small>':''}
    <div class="actions">${x.id?button('delete:'+x.id,'Delete',icon('Trash',16)+'Delete','danger'):''}
      <button class="primary">Save</button>
    </div></form>`,kinds[kind],kind==='Note'?'notepad':'')
  const form=$('editor')
  form.oninput=()=>form.dataset.dirty='yes'
  if(kind==='Goal'){
    const update=()=>{
      const manual=form.elements.mode.value==='Manual'
      $('manual').hidden=!manual
      $('manual').querySelectorAll('input').forEach(el=>el.disabled=!manual)
      $('hint').hidden=manual
    }
    form.onchange=update
    update()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const item={...x,...Object.fromEntries(new FormData(form)),sample:false,kind,id:x.id||crypto.randomUUID()}
    item.title=item.title.trim()
    if(!item.title)return toast('Enter a title')
    if(kind==='Event'&&item.end<=item.time)return toast('End time must follow start time')
    if(kind==='Goal'&&item.mode==='Manual'&&+item.value>+item.target)return toast('Completed exceeds target')
    if(kind==='Reminder'){
      const dueAt=Date.parse(item.date+'T'+item.time)
      item.alertAt=dueAt>Date.now()?dueAt:null
      if(item.alertAt)unlock()
      state.filter='All'
      state.folded=[]
    }
    if(kind==='Alarm'){
      item.tone=toneValue(form)
      delete item.intensity
      item.targets=targetIDs(form)
      delete item.target
      if(!item.targets.length)return toast('Select at least one device.')
      unlock()
      item.on=true
      item.next=x.on&&x.time===item.time&&x.repeat===item.repeat&&x.next>Date.now()?x.next:nextAlarm(item)
    }
    if(kind==='Note')item.date=state.today
    if(kind==='Event'){state.day=item.date;state.workOnly=false;savePreferences()}
    const index=state.items.findIndex(z=>z.id===item.id)
    if(index<0||kind==='Note'){
      if(index>=0)state.items.splice(index,1)
      state.items.unshift(item)
    }else state.items[index]=item
    modal.close()
    if(save())toast(kind+' saved')
  }
}
function search(){
  show('Search', '<input aria-label="Search" placeholder="Search items or jump to a view…"><div id="results"></div>','Search','search')
  const input=modal.querySelector('input')
  input.oninput=()=>{
    const q=input.value.trim().toLowerCase()
    const views=['Overview',...Object.values(kinds),'Settings','Connections','Workflows'].filter(n=>n.toLowerCase().includes(q))
    const hits=[...state.items,...state.remote].filter(x=>[x.title,x.body,x.date,x.kind,x.source].join(' ').toLowerCase().includes(q))
    const links=views.map(n=>option('go:'+n,n,n)).join('')
    const rows=hits.slice(0,80).map(x=>button('edit:'+x.id,x.title,icon(kinds[x.kind])+'<span>'+esc(x.title)+'</span><small>'+esc(x.date?short(x.date):x.kind)+'</small>','option')).join('')
    $('results').innerHTML=(q?rows+links:links+rows)||'<p>No matches</p>'
  }
  input.oninput()
  input.onkeydown=e=>{
    if(e.key!=='Enter'||e.isComposing)return
    e.preventDefault()
    $('results').querySelector('button')?.click()
  }
}

async function connect(auto=false){
  const token=++version
  clearTimeout(refresh)
  state.sync='Reading calendars…'
  if(state.view==='Connections'||state.view==='Calendar')render()
  try{
    const r=await fetch('/calendar',{headers:{'X-Dayline':auto?'refresh':'read','X-Dayline-Owner':user.id}})
    const data=await r.json()
    if(token!==version)return
    if(data.disabled||data.denied){
      state.sync=data.disabled?'Bridge disabled':'Calendar access denied'
      localEvents=[]
      localSources=[]
    }
    else{
      localSources=data.calendars||[]
      const alias=id=>data.aliases?.[id]||id
      const {rules,work}=state.automation
      if(alias(work)!==work||rules.some(r=>alias(r.eventID)!==r.eventID||alias(r.sourceID)!==r.sourceID||r.sourceIDs?.some(id=>alias(id)!==id))){
        storeAutomation({...state.automation,work:alias(work),rules:rules.map(r=>({...r,sourceID:alias(r.sourceID),sourceIDs:r.sourceIDs?.map(alias),eventID:alias(r.eventID)}))})
      }
      localEvents=data.events.map((x,i)=>({...x,id:'mac'+(x.eventKey?x.eventKey+x.date:i)}))
      state.sync='Last updated at '+nowTime()
      const feeds={...state.feeds}
      let dirty=false
      for(const source of localSources){
        if(feeds[source.id]?.publisher!==publisher)continue
        const feed=calendarFeed(source,localEvents,publisher)
        if(JSON.stringify(feed)!==JSON.stringify(feeds[source.id]))dirty=true
        feeds[source.id]=feed
      }
      if(dirty)saveFeeds(feeds)
      refresh=setTimeout(()=>connect(true),localSources.some(s=>state.calendarAlerts?.[s.id]?.length)?60000:300000)
    }
  }catch{
    if(token===version){
      state.sync='Calendar unavailable. Retrying in one minute.'
      refresh=setTimeout(()=>connect(true),60000)
    }
  }
  projectCalendars()
  if(['Connections','Calendar','Overview','Workflows'].includes(state.view))render()
  else replan()
}

function unlock(){
  if(!window.AudioContext)return
  audio??=new AudioContext()
  audio.resume().catch(()=>{})
}
function beep(){
  unlock()
  if(!audio)return
  const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime
  osc.frequency.value=660
  gain.gain.setValueAtTime(.15,t)
  gain.gain.exponentialRampToValueAtTime(.001,t+.8)
  osc.connect(gain).connect(audio.destination)
  osc.start();osc.stop(t+.8)
}
function updateTimer(action,minutes){
  publish()
  if(action==='start')unlock()
  state.timer=changeTimer(state.timer,action,minutes)
  temp.daylineFocus=JSON.stringify(state.timer)
  if(cloud||disk.daylineSyncedFocus)disk.daylineSyncedFocus=temp.daylineFocus
  cloud?.sync()
  if(zen.open){
    document.body.append($('toast'))
    zen.innerHTML=timerView(state.timer,true)
  }
  render()
}
function presets(){
  show('Session length',`<form id="presets">
    <div class="segments">${[5,15,25,45,60].map(n=>button('minutes:'+n,n+' minutes',n+'m',state.timer.minutes===n?'selected':'')).join('')}</div>
    <label>Minutes<input type="number" name="minutes" min="1" max="180" required value="${state.timer.minutes}"></label>
    <small>Applying a duration resets the timer. Leave this tab open for the end chime.</small>
    <div class="actions"><button class="primary">Apply</button></div></form>`,'Timer')
  $('presets').elements.minutes.oninput=e=>{
    for(const el of $('presets').querySelectorAll('button[type=button]')){
      el.classList.toggle('selected',el.dataset.act==='minutes:'+e.target.value)
    }
  }
  $('presets').onsubmit=e=>{
    e.preventDefault()
    modal.close()
    updateTimer('reset',Number(e.target.elements.minutes.value))
  }
}
function focusMode(){
  if(zen.open)return zen.close()
  zen.innerHTML=timerView(state.timer,true)
  zen.showModal()
  startArt(state.motion)
}
zen.onclose=()=>{document.body.append($('toast'));zen.innerHTML='';startArt(state.motion)}
function clocks(){

  if($('clock'))$('clock').textContent=nowTime()
  if($('second')){
    const d=new Date(),m=d.getMinutes()+d.getSeconds()/60
    for(const [id,angle] of [['hour',d.getHours()*30+m/2],['minute',m*6],['second',d.getSeconds()*6]]){
      $(id).setAttribute('transform','rotate('+angle+' 100 100)')
    }
  }
}
function tick(){
  const instant=Date.now()
  if(state.planned[0]?.due<=instant){
    const due=state.planned.filter(x=>x.due<=instant&&instant-x.due<90000)
    // Consume before executing. Actions such as creating a note can render again.
    state.planned=state.planned.filter(x=>x.due>instant)
    for(const run of due)execute(run)
    replan()
    if(state.view==='Workflows')render()
  }
  const hour=new Date().getHours()
  if(state.today!==key()){
    state.today=state.day=key()
    render()
  }
  if(lastHour!==hour&&state.view==='Overview')render()
  lastHour=hour
  clocks()
  if(state.timer.end){
    const seconds=remaining(state.timer)
    if(!seconds){
      updateTimer('pause')
      beep()
      toast('Focus session complete')
    }else{
      for(const el of document.querySelectorAll('output,.time-left'))el.textContent=countdown(seconds)
      for(const el of document.querySelectorAll('.elapsed i'))el.style.width=100*(1-seconds/(60*state.timer.minutes))+'%'
    }
  }
  const due=list('Alarm').filter(x=>!x.sample&&x.on&&x.next&&x.next<=instant)
  const reminders=list('Reminder').filter(x=>!x.sample&&!x.done&&x.alertAt&&x.alertAt<=instant)
  if(!due.length&&!reminders.length)return
  for(const x of reminders){
    if(instant-x.alertAt<90000)remind(x.title,true)
    x.alertAt=null
  }
  for(const x of due){
    if(instant-x.next<90000)fire('i.'+x.id+'.'+Math.floor(x.next/1000),x.title,x)
    x.on=x.repeat!=='Once'
    x.next=x.on?nextAlarm(x):null
  }
  save()
}
function remind(body,sound){
  if(sound)beep()
  if(window.daylineNative?.remind)return window.daylineNative.remind(body)
  if(state.permission==='On'){
    try{new Notification('Dayline · Reminder',{body,silent:true});return}catch{}
  }
  toast(body)
}
function keepSignals(){
  for(const [field,age] of [['fires',120000],['stops',172800000]]){
    for(const [id,at] of Object.entries(state[field]))if(Date.now()-at>age)delete state[field][id]
  }
  disk.alarmState=JSON.stringify({devices:state.devices,stops:state.stops,fires:state.fires})
}
function fire(id,title,source){
  if(state.stops[id])return
  if(!state.fires[id]){
    state.fires[id]=Date.now()
    keepSignals()
    cloud?.sync()
  }
  if(!source.targets||source.targets.includes(publisher))activeAlarms.set(id,{title,tone:source.tone})
  drawAlarm()
}
function reconcileAlarms(){
  for(const id of new Set([...activeAlarms.keys(),...Object.keys(state.fires)])){
    const source=id.startsWith('i.')?list('Alarm').find(x=>id==='i.'+x.id+'.'+id.split('.').at(-1)):
      state.automation.rules.find(r=>r.action==='alarm'&&r.enabled&&(r.trigger==='manual'||r.days.length)&&id.startsWith('r.'+r.id+'.'))
    if(!source||state.stops[id]||(source.targets&&!source.targets.includes(publisher)))activeAlarms.delete(id)
    else if(!activeAlarms.has(id)&&Math.abs(Date.now()-state.fires[id])<90000)
      activeAlarms.set(id,{title:source.title||source.body||source.name,tone:source.tone})
  }
  drawAlarm()
}
function drawAlarm(){
  if(!activeAlarms.size){
    if(ring.open){
      clearInterval(sounding)
      silence()
      endScene?.()
      sceneKey=currentTone=null
      ring.close()
      window.daylineNative?.ringing(false)
    }
    return
  }
  const [id,{tone}]=activeAlarms.entries().next().value
  if(!ring.open){
    ring.showModal()
    if(window.daylineNative?.ringing)window.daylineNative.ringing(true)
    else window.focus()
  }
  const key=JSON.stringify([...activeAlarms])
  if(key===sceneKey)return
  sceneKey=key
  endScene?.()
  unlock()
  endScene=stage(ring,activeAlarms,audio,state.motion)
  if(currentTone!==id+tone){
    currentTone=id+tone
    clearInterval(sounding)
    play(audio,tone,null,()=>{beep();sounding=setInterval(beep,1400)})
  }
}
ring.oncancel=e=>e.preventDefault()
function dismissAlarm(id){
  if(!activeAlarms.delete(id))return
  state.stops[id]=Date.now()
  drawAlarm()
  keepSignals()
  cloud?.sync()
}
function targetIDs(form){
  return [...form.querySelectorAll('[name=target]:checked')].map(el=>el.value)
}

function openNote(id){
  modal.close()
  const creating=id==='new'&&!state.drafts.has(id)
  if(creating)state.drafts.set(id,{title:'',body:'',color:'plain'})
  if(creating||state.view!=='Notes')state.query=''
  state.noteId=id
  state.noteMode='Editor'
  const entering=state.view!=='Notes'
  state.view='Notes'
  render(entering)
  $('writing')?.elements[id==='new'?'title':'body'].focus({preventScroll:true})
  document.querySelector('.note-item.active')?.scrollIntoView({block:'nearest'})
}
function filterNotes(){
  const query=state.query.trim().toLowerCase()
  for(const entry of document.querySelectorAll('.note-item')){
    const text=entry.querySelector('strong').textContent+' '+entry.querySelector('.excerpt').textContent
    entry.hidden=!text.toLowerCase().includes(query)
  }
}
function fitTitle(){
  const title=$('writing')?.elements.title
  if(!title)return
  title.style.height='auto'
  title.style.height=title.scrollHeight+'px'
}
window.addEventListener('resize',fitTitle)
window.addEventListener('beforeunload',e=>{
  if([...state.drafts].some(([id,draft])=>id!=='new'||draft.title||draft.body)){
    e.preventDefault()
    e.returnValue=true
  }
})
document.addEventListener('input',e=>{
  if(e.target.id==='note-query'){
    state.query=e.target.value
    filterNotes()
  }
  const form=e.target.form
  if(form?.id!=='writing')return
  const id=form.dataset.id, draft=Object.fromEntries(new FormData(form))
  const original=record(id)
  const dirty=!original||draft.title!==original.title||draft.body!==(original.body||'')||draft.color!==(original.color||'plain')
  if(dirty)state.drafts.set(id,draft)
  else state.drafts.delete(id)
  form.classList.toggle('unsaved',dirty)
  if(e.target.name==='title')fitTitle()
  $('word-count').textContent=wordCount(draft.body)
  const active=document.querySelector('.note-item.active')
  const title=draft.title.trim()||'Untitled'
  const entry=active.querySelector('.read-note')
  entry.setAttribute('aria-label',title)
  entry.title=title
  active.querySelector('strong').textContent=title
  active.querySelector('.excerpt').textContent=draft.body||'No additional text'
  active.querySelector('.entry-date').textContent=dirty?'Draft':short(original.date)
  active.className='note-item active '+draft.color
})
function saveNote(form){
  const id=form.dataset.id, draft=state.drafts.get(id)
  if(!draft)return
  const title=draft.title.trim().replace(/[\r\n]+/g,' ')
  if(!title){form.elements.title.focus();return toast('Enter a title')}
  const note={...record(id),...draft,id:id==='new'?crypto.randomUUID():id,title,kind:'Note',date:state.today,sample:false}
  if(!writeWorkspace([note,...state.items.filter(x=>x.id!==id)]))return
  state.noteId=note.id
  state.drafts.delete(id)
  state.query=''
  render()
  document.querySelector('.note-item.active')?.scrollIntoView({block:'nearest'})
  toast('Note saved')
}
document.addEventListener('change',e=>{
  if(e.target.id!=='task-order')return
  state.taskOrder=e.target.value
  state.folded=[]
  preferences()
  $('task-order').focus({preventScroll:true})
})

document.addEventListener('submit',e=>{
  if(e.target.id==='writing'){
    e.preventDefault()
    saveNote(e.target)
  }
  if(e.target.id==='quick'){
    e.preventDefault()
    const field=e.target.elements.title,title=field.value.trim()
    if(!title)return field.focus()
    const item={kind:'Reminder',id:crypto.randomUUID(),title,date:state.today,time:'',priority:'Medium',done:false}
    if(!writeWorkspace([item,...state.items]))return
    state.filter='All'
    state.folded=[]
    field.value=''
    render()
    $('quick').elements.title.focus()
    toast('Reminder added for today')
  }
  if(e.target.id==='profile'){
    e.preventDefault()
    const value=e.target.elements.name.value.trim()
    if(value){state.name=value;if(save())toast('Profile saved')}
  }
})
document.addEventListener('keydown',e=>{
  if(ring.open)return
  if(modal.open){
    const shortcut=createKeys[e.key.toUpperCase()]
    if(modal.classList.contains('menu')&&shortcut&&!e.metaKey&&!e.ctrlKey&&$('dialog-title').textContent==='Create'){
      e.preventDefault()
      return edit(shortcut)
    }
    if(['ArrowUp','ArrowDown'].includes(e.key)){
      const options=[...modal.querySelectorAll('.option')]
      if(!options.length)return
      e.preventDefault()
      const current=options.indexOf(document.activeElement)
      if(current===0&&e.key==='ArrowUp'&&modal.classList.contains('search'))return modal.querySelector('input').focus()
      options[(current+(e.key==='ArrowDown'?1:-1)+options.length)%options.length].focus()
    }
    return
  }
  if((e.metaKey||e.ctrlKey)&&e.key==='k'&&!zen.open){e.preventDefault();return search()}
  if(!zen.open&&$('writing')){
    if((e.metaKey||e.ctrlKey)&&e.key==='s'){e.preventDefault();return $('writing').requestSubmit()}
    if(e.target===$('writing').elements.title&&e.key==='Enter'&&!e.isComposing){
      e.preventDefault()
      return $('writing').elements.body.focus()
    }
  }
  if(!zen.open&&e.target.closest('.date-grid')&&!e.altKey&&!e.metaKey&&!e.ctrlKey){
    const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key]
    if(step){
      e.preventDefault()
      const cell=e.target.closest('.date-cell')
      state.day=shift(cell.querySelector('.date-hit').dataset.act.split(':')[1],step)
      render()
      return document.querySelector('.chosen .date-hit').focus()
    }
  }
  if(e.metaKey||e.ctrlKey||e.altKey||e.repeat||e.target.matches('input,textarea,select'))return
  if(e.key==='f')return focusMode()
  if(zen.open)return
  if(e.key==='c'){e.preventDefault();menu()}
  if(e.key==='?')shortcuts()
})
modal.addEventListener('click',e=>{
  if(e.target!==modal)return
  const b=modal.getBoundingClientRect()
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()
})
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-act]')
  if(!target)return
  e.preventDefault()
  const [act,id]=target.dataset.act.split(':')
  const x=id?record(id):undefined
  switch(act){
    case 'go':return go(id)
    case 'profile':return profile()
    case 'customize':return customize()
    case 'overlayKey':return chooseKey()
    case 'shortcuts':return shortcuts()
    case 'new':return menu()
    case 'search':return search()
    case 'add':return edit(id)
    case 'link':return edit('Reminder',{goal:id})
    case 'edit':if(x)edit(x.kind,x);return
    case 'close':return modal.close()
    case 'dismiss':return dismissAlarm(id)
    case 'previewTone':
      if(ring.open)return
      unlock()
      return play(audio,toneValue(target.form),target,()=>toast('Unable to preview ringtone.'))
    case 'sound':return beep()
    case 'defaults':return $('customize').querySelectorAll('input').forEach(el=>el.checked=true)
    case 'noteMode':
      state.savedNoteMode=state.noteMode=id
      state.compact=id==='List'
      state.focusNote=false
      return preferences()
    case 'expandNote':state.focusNote=!state.focusNote;break
    case 'selectNote':return openNote(id)
    case 'discard':state.drafts.delete($('writing').dataset.id);break
    case 'cloudOn':startCloud();break
    case 'cloudOff':
      cloud?.stop();cloud=null;state.cloudEnabled=false
      disk.daylineCloud='off';cloudStatus('Paused');break
    case 'auth':return authorize(id)
    case 'accountSecurity':return security()
    case 'setupMfa':return setMfa(true)
    case 'disableMfa':return setMfa(false)
    case 'importLocal':return importLocal()
    case 'checkSync':cloud?.refresh();return
    case 'workOnly':state.workOnly=!state.workOnly;return preferences()
    case 'calendarMode':state.calendarMode=id;return preferences()
    case 'onDate':return edit('Event',{date:id})
    case 'fold':
      state.folded=state.folded.includes(id)?state.folded.filter(x=>x!==id):[...state.folded,id]
      break
    case 'motion':state.motion=!state.motion;return preferences()
    case 'zen':case 'leave':return focusMode()
    case 'timer':return updateTimer(id)
    case 'presets':return presets()
    case 'minutes':
      $('presets').elements.minutes.value=id
      $('presets').elements.minutes.dispatchEvent(new Event('input'))
      return
    case 'toggle':return toggleItem(x)
    case 'pin':x.pinned=!x.pinned;return save()
    case 'less':case 'more':return adjustGoal(x,act)
    case 'export':{
      const file=new Blob([JSON.stringify(workspaceExport(state))],{type:'application/json'})
      const link=document.createElement('a')
      link.href=URL.createObjectURL(file)
      link.download='Dayline-'+key()+'.json'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),60000)
      return
    }
    case 'clear':return confirmDelete()
    case 'delete':if(x)confirmDelete(x);return
    case 'confirm':return
    case 'filter':
      state.filter=id
      state.folded=[]
      document.querySelector('.task-list').scrollTop=0
      break
    case 'showDay':case 'day':
      state.day=id
      render()
      if(document.querySelector('.day-scroll'))document.querySelector('.day-scroll').scrollTop=0
      if(act==='showDay')document.querySelector('.day-entry')?.focus()
      return
    case 'prev':case 'next':state.day=shift(state.day,act==='prev'?-7:7);break
    case 'back':case 'forward':
      state.day=shiftMonth(state.day,act==='back'?-1:1)
      for(const pane of document.querySelectorAll('.planner .scroll'))pane.scrollTop=0
      break
    case 'shareCalendar':return shareCalendar(id)
    case 'calendarBanners':return calendarBanners()
    case 'sync':disk.calendarStopped='no';return connect()
    case 'stop':version++;clearTimeout(refresh);disk.calendarStopped='yes';localEvents=[];localSources=[];projectCalendars();state.sync='Off';break
    default:if(!workflowAction(act,id,x))return
  }
  render()
})
window.addEventListener('storage',e=>{
  if(e.key==='accountExit'||e.key===null){endSession();return}
  if(e.key===prefix+'daylineRoutines'&&e.newValue){
    state.automation=JSON.parse(e.newValue)
    render()
  }
  if(e.key===prefix+'dayline'&&e.newValue){
    const {items,name}=JSON.parse(e.newValue)
    Object.assign(state,{items,name})
    render()
  }
})
function endSession(){
  leaving=true
  cloud?.stop()
  document.body.replaceChildren()
  location.replace('/')
}
async function validateSession(){
  try {
    const next=await account()
    if(next.user?.id!==user.id)return endSession()
    Object.assign(user,next.user)
  } catch {
    if(user.expiry*1000<=Date.now())endSession()
  }
}
window.addEventListener('pagehide',()=>{ document.body.hidden=true })
window.addEventListener('pageshow',event=>{if(event.persisted)endSession()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)validateSession()})
setInterval(validateSession,60000)
render(true)
reconcileAlarms()
setInterval(tick,1000)
if(state.cloudEnabled)startCloud()
if(disk.calendarStopped!=='yes'&&(disk.calendarStopped==='no'||Object.values(state.feeds).some(feed=>feed.publisher===publisher)))connect(true)
if(returned==='failed')toast('Sign-in was cancelled or expired. Please try again.')
modal.addEventListener('close',stopPreview)
modal.addEventListener('change',e=>{if(['tone','intensity','action'].includes(e.target.name))stopPreview()})
modal.addEventListener('close',()=>{if(!modal.open&&$('verify-totp'))modal.replaceChildren()})

// Hover and keyboard focus reveal the exact completion of one ring.
function highlightGoal(target,highlight){
  const entry=target?.closest('.key')
  if(!entry)return
  const plot=entry.closest('.goal-plot')
  const arcs=plot.querySelectorAll('g')
  const index=[...plot.querySelectorAll('.key')].indexOf(entry)
  const center=plot.querySelector('[data-average]')
  arcs.forEach((arc,i)=>arc.classList.toggle('emphasis',highlight&&i===index))
  center.textContent=(highlight?arcs[index].dataset.percent:center.dataset.average)+'%'
  center.nextElementSibling.textContent=highlight?'Done':'Average'
}
for(const type of ['pointerover','pointerout','focusin','focusout']){
  $('page').addEventListener(type,event=>{
    if(event.target.closest('.key')?.contains(event.relatedTarget))return
    highlightGoal(event.target,type==='pointerover'||type==='focusin')
  })
}

function workflowAction(act,id,x){
  const rule=state.automation.rules.find(r=>r.id===id)
  switch(act){
    case 'flowTab':state.flowTab=id;document.querySelector('.flow-list').scrollTop=0;return true
    case 'notifications':toggleNotifications();return
    case 'resetWorkColors':state.workColors={};return preferences()
    case 'workAlarm':{
      if(!Object.hasOwn(availabilityTypes,id)||!state.automation.work)return
      const name=availabilityTypes[id][0]
      return editRule({...recipes[0],name:name+' · Work alarm',scope:'work.'+id,trigger:'start',offset:-5,repeats:1,action:'alarm',body:name+' · Work calendar'})
    }
    case 'newRule':return editRule({...recipes[0],repeats:1,scope:'all',name:'',body:''})
    case 'recipe':return editRule({...recipes[Number(id)]})
    case 'eventRule':
      if(!x)return
      if(modal.open&&$('editor')?.dataset.dirty)return toast('Save the event before configuring alerts.')
      return editRule({...recipes[0],scope:'event',eventID:x.eventKey||x.id,allDay:!x.time,name:'Event reminder',body:'Upcoming event'})
    case 'offset':{
      const row=$('workflow-form').querySelector('.lead:last-child')
      const f=Object.fromEntries([...row.querySelectorAll('[name]')].map(el=>[el.name,el]))
      f.amount.value=Number(id)>=60?Number(id)/60:id
      f.unit.value=Number(id)>=60?'60':'1'
      f.direction.value='-1'
      f.amount.dispatchEvent(new Event('input',{bubbles:true}))
      return
    }
    case 'rule':
      if(modal.open&&$('editor')?.dataset.dirty)return toast('Save the event before editing workflows.')
      if(rule)editRule({...rule})
      return
    case 'runRule':
      if(rule?.enabled&&rule.trigger==='manual'){unlock();execute({rule})}
      return
    case 'toggleRule':case 'deleteRule':{
      if(!rule)return
      if(act==='deleteRule'&&!window.confirm('Delete “'+rule.name+'”?'))return
      const rules=act==='deleteRule'?state.automation.rules.filter(r=>r.id!==id):
        state.automation.rules.map(r=>r.id===id?{...r,enabled:!r.enabled}:r)
      if(storeAutomation({...state.automation,rules}))modal.close()
      return true
    }
  }
}
function storeAutomation(next){
  try{disk.daylineRoutines=JSON.stringify(next);state.automation=next;cloud?.sync();return true}
  catch{toast('Could not save workflow settings.');return false}
}
document.addEventListener('change',e=>{
  if(e.target.id==='calendar-details'){
    state.calendarDetails=e.target.checked
    disk.calendarDetails=e.target.checked?'on':'off'
    return
  }
  const source=e.target.dataset.calendarAlerts
  if(source){
    const prefs={...state.calendarAlerts}
    const selected=[...document.querySelectorAll('[data-calendar-alerts]:checked')].filter(el=>el.dataset.calendarAlerts===source).map(el=>el.value)
    if(selected.length)prefs[source]=selected
    else delete prefs[source]
    state.calendarAlerts=prefs
    if(localSources.some(s=>s.id===source)){
      clearTimeout(refresh)
      refresh=setTimeout(()=>connect(true),60000)
    }
    checkCalendars()
    preferences()
    return
  }
  const type=e.target.dataset.workColor
  if(type&&Object.hasOwn(availabilityTypes,type)){
    state.workColors={...state.workColors,[type]:e.target.value}
    return preferences()
  }
  if(e.target.id==='work-calendar'){
    state.workOnly=false
    savePreferences()
    storeAutomation({...state.automation,work:e.target.value})
    render()
  }
})
async function toggleNotifications(){
  let enabled=false
  if(!state.automation.notifications){
    if(!window.Notification||!window.isSecureContext)return toast('Desktop notifications are unavailable in this browser.')
    try{enabled=await Notification.requestPermission()==='granted'}
    catch{return toast('This browser cannot request notifications.')}
    if(!enabled)return toast('Notifications were not enabled. In-app alerts still work.')
  }
  storeAutomation({...state.automation,notifications:enabled})
  render()
}
function plan(rules,pending=[]){
  return planRuns(rules,[...state.items,...state.remote],state.automation.work,state.timer,Date.now(),pending)
}
function replan(){
  state.planned=plan(state.automation.rules,state.planned)
  state.permission=!window.Notification?'Unavailable':Notification.permission==='denied'?'Blocked by browser':
    state.automation.notifications&&Notification.permission==='granted'?'On':'Off'
}
function execute({rule,subject,key:runKey,due}){
  const body=[rule.body||rule.name,rule.includeTitle&&subject].filter(Boolean).join(' · ')
  if(rule.action==='link'){
    const url=webDestination(rule.body)
    if(rule.trigger==='manual'&&url&&window.confirm('Open '+url+'?'))window.open(url,'_blank','noopener,noreferrer')
    return
  }
  if(rule.action==='timer'){
    if(state.timer.end||(state.timer.left>0&&state.timer.left!==state.timer.minutes*60))return toast('Current focus session kept.')
    updateTimer('reset',rule.minutes)
    updateTimer('start')
    return toast('Focus started · '+rule.minutes+' min')
  }
  if(['reminder','note'].includes(rule.action)){
    const item=rule.action==='note'?{kind:'Note',title:rule.name,body}:{kind:'Reminder',title:body,priority:'Medium',time:'',done:false}
    const id=runKey?'auto-'+rule.id+'-'+JSON.parse(runKey)[1].slice(0,64)+'-'+Math.floor(due/1000):crypto.randomUUID()
    if(record(id))return
    state.items.unshift({...item,id,date:key()})
    if(save())toast(item.kind+' created · '+item.title)
    return
  }
  if(rule.action==='notify')return remind(body,rule.sound)
  if(rule.action==='alarm'){
    const [,key,n]=runKey?JSON.parse(runKey):[null,crypto.randomUUID(),0]
    fire('r.'+rule.id+'.'+key+'.'+Math.floor((due??Date.now())/1000-n*60),body,rule)
  }
}
function toneValue(form){return form.elements.tone.value+form.elements.intensity.value}
function editRule(rule){
  show(rule.id?'Edit workflow':'New workflow',workflowForm(rule,state),'Workflows','flow-editor')
  const form=$('workflow-form'),f=form.elements
  function update(){
    const trigger=f.trigger.value,evt=calendarSignal(trigger),timed=timedSignal(trigger),manual=trigger==='manual'
    f.action.querySelector('[value=link]').disabled=!manual
    f.action.querySelector('[value=timer]').disabled=trigger==='focus'
    if(trigger==='focus'&&f.action.value==='timer')f.action.value='notify'
    if(f.action.querySelector('[value=shortcut]'))f.action.querySelector('[value=shortcut]').disabled=!manual
    if(!manual&&['link','shortcut'].includes(f.action.value)){f.action.value='notify';f.body.value=''}
    const action=f.action.value,task=['task','complete'].includes(trigger),timer=action==='timer'
    const flags={tone:action==='alarm',targets:action==='alarm',event:evt,chooseSources:evt&&f.scope.value!=='source',source:evt&&f.scope.value==='source',work:evt&&(f.scope.value==='work'||workScope(f.scope.value)),task,match:evt||task,
      timed,time:trigger==='clock'||(evt&&f.allDay.checked),days:!manual,text:!timer,privacy:!timer&&(evt||task),
      minutes:timer,repeats:action==='alarm'&&(timed||trigger==='clock'),sound:action==='notify'}
    for(const el of form.querySelectorAll('[data-part]'))el.hidden=!flags[el.dataset.part]
    for(const input of form.querySelectorAll('input,textarea,select'))input.disabled=!!input.closest('[hidden]')
    $('content-label').textContent=action==='shortcut'?'Shortcut name · runs on iPhone only':action==='link'?'HTTPS site address · no passwords or private links':'Message or content'
    if(action==='alarm')$('content-label').textContent='Alarm message · defaults to workflow name'
    $('clock-label').textContent=evt?'First day reference time for all-day events · intervals apply to this time':'Run time'
    const sourceIDs=flags.source?[...form.querySelectorAll('[name=sourceID]:checked')].map(el=>el.value):[]
    $('calendar-count').textContent=sourceIDs.length?sourceIDs.length+' selected · Match any calendar below':'Select one or more calendars'
    $('choose-calendars').textContent=f.scope.value==='event'?'Switch to multiple calendars (replaces this filter)':'+ Choose multiple calendars'
    const offsets=[]
    for(const row of form.querySelectorAll('.lead')){
      const amount=row.querySelector('[name=amount]'),unit=Number(row.querySelector('[name=unit]').value)
      amount.max=43200/unit
      const offset=Number(amount.value)*unit*Number(row.querySelector('[name=direction]').value)
      amount.setCustomValidity(timed&&offsets.includes(offset)?'Choose a different interval.':'')
      offsets.push(offset)
    }
    const days=[...form.querySelectorAll('[name=days]:checked')].map(el=>Number(el.value))
    const next={...rule,trigger,action,tone:action==='alarm'?toneValue(form):undefined,targets:action==='alarm'?targetIDs(form):undefined,name:f.namedItem('name').value.trim(),body:f.body.value.trim(),
      sound:f.sound.checked,enabled:f.enabled.checked,keyword:f.keyword.value.trim(),priority:f.priority.value,
      scope:evt?f.scope.value:'all',sourceID:sourceIDs[0],sourceIDs:sourceIDs.length>1?sourceIDs:undefined,eventID:evt&&f.scope.value==='event'?rule.eventID:undefined,
      offset:offsets[0],extraOffsets:timed&&offsets.length>1?offsets.slice(1):undefined,allDay:f.allDay.checked,clock:f.clock.value,
      includeTitle:f.includeTitle.checked,minutes:Number(f.minutes.value),repeats:Number(f.repeats.value),days}
    const run=next.enabled&&form.checkValidity()?plan([next])[0]:null
    $('plan-preview').textContent=!next.enabled?'Paused':manual?'Runs only when you press Play.':!days.length?'No days selected. This workflow will never run automatically.':trigger==='complete'?'Runs on completion of matching tasks.':
      run?'Next run · '+new Date(run.due).toLocaleString():'No upcoming matches. Examples never trigger workflows.'
    return next
  }
  form.addEventListener('click',e=>{
    const list=form.querySelector('.interval-list')
    if(e.target.name==='sourceID'&&e.target.checked){
      const id=e.target.value,work=state.automation.work
      for(const el of form.querySelectorAll('[name=sourceID]:checked')){
        if((workScope(id)&&el.value===work)||(id===work&&workScope(el.value))||
           (id==='local'&&el.value.startsWith('local:'))||(id.startsWith('local:')&&el.value==='local'))el.checked=false
      }
    }
    if(e.target.id==='choose-calendars'){
      const scope=f.scope.value
      const initial=workScope(scope)?scope:scope==='work'?state.automation.work:scope==='local'?'local':'local:'+scope
      const choices=[...form.querySelectorAll('[name=sourceID]')]
      if(!choices.some(el=>el.checked))for(const el of choices)el.checked=el.value===initial
      f.scope.value='source'
      update()
      choices[0]?.focus()
      return
    }
    if(e.target.id==='add-interval'){
      const next=update(),used=new Set([next.offset,...(next.extraOffsets||[])])
      let value=[-5,-10,-15,-30,-60,0,5].find(n=>!used.has(n))??-1
      while(used.has(value))value--
      list.insertAdjacentHTML('beforeend',intervalRow(value))
      list.lastElementChild.querySelector('input').focus()
    }else if(e.target.closest('[data-remove-interval]')&&list.children.length>1)e.target.closest('.lead').remove()
    else return
    update()
  })
  form.oninput=update
  form.onchange=update
  update()
  form.onsubmit=e=>{
    e.preventDefault()
    const next=update()
    if(next.action==='alarm'&&!next.targets.length)return toast('Select at least one device.')
    if(!next.name)return toast('Enter a workflow name.')
    if(next.action==='link'&&!webDestination(next.body))return toast('Choose an HTTPS website without sign-in details.')
    if(next.scope==='source'&&!next.sourceID)return toast('Choose a calendar in Connections.')
    next.id??=crypto.randomUUID()
    if(!storeAutomation({...state.automation,rules:[next,...state.automation.rules.filter(r=>r.id!==next.id)]}))return
    if(next.sound||next.action==='alarm')unlock()
    modal.close()
    state.flowTab='My workflows'
    render()
    toast('Workflow saved')
  }
}

}
