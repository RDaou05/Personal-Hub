const {createHash}=require('node:crypto')
const {isDeepStrictEqual}=require('node:util')
const defaults={calendarAlerts:{},workColors:{},name:'Dayline',shortcut:'Mod+Shift+1',taskOrder:'Due date',noteMode:'Editor',motion:true,hidden:[],compact:false,work:'',workOnly:false,calendarMode:'Month',timer:{minutes:25,left:1500,end:0}}
const check=ok=>{if(!ok)throw new RangeError('Invalid record')}
function calendarFeed(id,feed){
  const hash=/^[0-9a-f]{64}$/
  check(hash.test(id))
  if(feed===null)return
  const fields=(object,allowed)=>check(object&&typeof object==='object'&&Object.keys(object).every(k=>allowed.includes(k)))
  const label=v=>typeof v==='string'&&v.length<=1024
  const clock=v=>typeof v==='string'&&/^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/.test(v)
  fields(feed,['id','name','provider','publisher','events'])
  check(feed.id===id&&label(feed.name)&&label(feed.provider)&&typeof feed.publisher==='string'&&/^[a-f0-9-]{36}$/i.test(feed.publisher))
  check(Array.isArray(feed.events))
  const seen=new Set()
  for(const row of feed.events){
    fields(row,['eventKey','title','date','time','end','starts','ends','availability'])
    if(row.availability!==undefined)check(['busy','free','tentative','away','elsewhere','unknown'].includes(row.availability))
    check(typeof row.eventKey==='string'&&hash.test(row.eventKey)&&label(row.title)&&clock(row.time)&&clock(row.end))
    check(typeof row.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(row.date)&&Number.isFinite(Date.parse(row.date)))
    check(Number.isFinite(row.starts)&&Number.isFinite(row.ends)&&row.starts<=row.ends&&row.starts>=0&&row.ends<253402300800000)
    const key=row.eventKey+row.date
    check(!seen.has(key))
    seen.add(key)
  }
}
const deviceID=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
function validate(key,value){
  const id=key.slice(2)
  if(key.startsWith('d:'))return check(deviceID(id)&&['Mac','Windows','Desktop','Browser','iPhone'].includes(value))
  if(/^[sf]:/.test(key))return check(/^[ir]\.[a-zA-Z0-9_.-]{1,540}$/.test(id)&&Number.isSafeInteger(value)&&value>0&&value<=Date.now()+86400000)
  if(key.startsWith("c:"))return calendarFeed(id,value)
  if(Object.hasOwn(defaults,key)){
    check(value!=null && typeof value===typeof defaults[key])
    if(key==='calendarAlerts')check(!Array.isArray(value)&&Object.keys(value).length<=200&&Object.entries(value).every(([id,kinds])=>
      /^(dayline|[a-f0-9]{64})$/.test(id)&&Array.isArray(kinds)&&kinds.length<=3&&kinds.every(k=>['added','changed','removed'].includes(k))))
    if(key==='workColors')check(!Array.isArray(value)&&Object.entries(value).every(([status,color])=>
      ['busy','free','tentative','away','elsewhere','unknown'].includes(status)&&typeof color==='string'&&/^#[a-fA-F0-9]{6}$/.test(color)))
    if(key==='timer')check(Number.isInteger(value.minutes)&&value.minutes>0&&value.minutes<=180&&Number.isInteger(value.left)&&value.left>=0&&Number.isSafeInteger(value.end))
    if(key==='hidden')check(Array.isArray(value)&&value.length<5&&value.every(i=>Number.isInteger(i)&&i>=0&&i<5))
    if(key==='calendarMode')check(['Month','Agenda'].includes(value))
    if(key==='shortcut')check(/^(Off|(?:Mod|Ctrl)\+(?:Shift\+Alt\+|Shift\+|Alt\+)[A-Z0-9])$/.test(value))
    if(key==='taskOrder')check(['Due date','Priority'].includes(value))
    if(key==='noteMode')check(['Editor','Grid','List'].includes(value))
    if(key==='work')check(!value||/^[a-f0-9]{64}$/.test(value))
    return
  }
  check(/^[ir]:[a-zA-Z0-9_.-]{1,256}$/.test(key))
  if(value===null)return
  if(value.targets!==undefined)check(Array.isArray(value.targets)&&value.targets.length>0&&value.targets.length<=100&&value.targets.every(deviceID))
  check(value.id===id&&!value.source&&!value.sample&&!value.eventKey&&!value.calendarID&&!value.starts&&!value.ends)
  if(key.startsWith('i:')){
    check(typeof value.title==='string'&&value.title.trim()&&['Note','Goal','Event','Reminder','Alarm'].includes(value.kind))
    if(['Note','Reminder','Event'].includes(value.kind))check(/^\d{4}-\d\d-\d\d$/.test(value.date))
    if(value.kind==='Alarm')check(['Weekdays','Daily','Once'].includes(value.repeat))
    if(value.kind==='Goal')check(!value.icon||['Book','Run','Globe','Goals'].includes(value.icon))
  }else{
    check(['start','end','complete','manual','focus','clock','task'].includes(value.trigger))
    check(['notify','alarm','note','reminder','timer','link','shortcut'].includes(value.action))
    check(!['link','shortcut'].includes(value.action)||value.trigger==='manual')
    check(typeof value.name==='string'&&Array.isArray(value.days)&&value.days.every(n=>Number.isInteger(n)&&n>=0&&n<=6))
    check(Number.isInteger(value.offset)&&Math.abs(value.offset)<=43200&&Number.isInteger(value.repeats)&&value.repeats>=1&&value.repeats<=5)
  }
}
function merge(prior,input){
  const {revision,changes}=input
  check(Number.isSafeInteger(revision)&&revision>=0&&revision<=prior.revision&&changes&&typeof changes==='object')
  const records={...prior.records}
  const version=prior.revision+1
  let dirty=false
  const put=(key,value)=>{
    records[key]={version,value}
    if(key.startsWith('c:'))records[key].observed=Date.now()
    dirty=true
  }
  for(const [key,raw] of Object.entries(changes)){
    check(typeof raw==='string')
    const value=JSON.parse(raw)
    if(key==='workColors')check([4,5].includes(input.schema))
    if(/^[dsf]:/.test(key)){
      check(input.schema===5)
      if(value===null)continue
      validate(key,value)
      if(/^[sf]:/.test(key) && (value<Date.now()-172800000||records[key]))continue
      if(records[key]?.value!==value)put(key,value)
      continue
    }
    if(input.schema!==5 && (records[key]?.value?.targets||value?.targets))continue
    validate(key,value)
    const old=records[key]
    if(isDeepStrictEqual(old?.value,value))continue
    // A calendar is one replaceable snapshot. A delayed publisher cannot restore a
    // disconnected calendar, or fork a stale event into an editable conflict copy.
    if(key.startsWith('c:')){
      check([3,4,5].includes(input.schema))
      if(old&&old.version>revision)continue
      if(old?.value&&value&&old.value.publisher!==value.publisher)continue
      put(key,value)
      continue
    }
    if(old&&old.version>revision){
      if(Object.hasOwn(defaults,key)){
        if(revision===0)continue
      }else{
        // A stale deletion cannot erase newer edits. Preserve conflicting content separately.
        if(value===null||key.startsWith('i:auto-'))continue
        const id='copy-'+createHash('sha256').update(key+'|'+raw).digest('hex').slice(0,28)
        const copyKey=key.slice(0,2)+id
        if(!records[copyKey]){
          const copy={...value,id}
          if(key.startsWith('r:')){copy.enabled=false;copy.name+=' (conflict)'}
          else {
            copy.title+=' (conflict)'
            if(copy.kind==='Alarm')copy.on=false
            if(copy.kind==='Reminder'){copy.time='';delete copy.alertAt}
          }
          put(copyKey,copy)
        }
        continue
      }
    }
    put(key,value)
  }
  for(const key in records)if(/^[sf]:/.test(key)&&records[key].value<Date.now()-(key.startsWith('f:')?120000:172800000)){
    delete records[key]
    dirty=true
  }
  return dirty?{revision:version,records}:prior
}
function snapshot(state,revision,full=false,schema=2){
  const result={revision:state.revision}
  if(state.revision!==revision||full){
    result.values=Object.fromEntries(Object.entries(state.records)
      .filter(([key,v])=>v.value!==null&&(schema===5||(!/^[dsf]:/.test(key)&&!v.value.targets))&&([4,5].includes(schema)||key!=='workColors')&&([3,4,5].includes(schema)||!key.startsWith('c:'))).sort((a,b)=>b[1].version-a[1].version)
      .map(([key,entry])=>[key,JSON.stringify(entry.value)]))
  }
  return result
}
module.exports={merge,snapshot}
