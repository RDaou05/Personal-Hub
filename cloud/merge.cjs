const {createHash}=require('node:crypto')
const {isDeepStrictEqual}=require('node:util')
const defaults={name:'Dayline',shortcut:'Mod+Shift+1',taskOrder:'Due date',noteMode:'Editor',motion:true,hidden:[],compact:false,work:'',workOnly:false,calendarMode:'Month',timer:{minutes:25,left:1500,end:0}}
const check=ok=>{if(!ok)throw new RangeError('Invalid record')}
function validate(key,value){
  const id=key.slice(2)
  if(Object.hasOwn(defaults,key)){
    check(value!=null && typeof value===typeof defaults[key])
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
    dirty=true
  }
  for(const [key,raw] of Object.entries(changes)){
    check(typeof raw==='string')
    const value=JSON.parse(raw)
    validate(key,value)
    const old=records[key]
    if(isDeepStrictEqual(old?.value,value))continue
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
  return dirty?{revision:version,records}:prior
}
function snapshot(state,revision,full=false){
  const result={revision:state.revision}
  if(state.revision!==revision||full){
    result.values=Object.fromEntries(Object.entries(state.records)
      .filter(([,v])=>v.value!==null).sort((a,b)=>b[1].version-a[1].version)
      .map(([key,entry])=>[key,JSON.stringify(entry.value)]))
  }
  return result
}
module.exports={merge,snapshot}
