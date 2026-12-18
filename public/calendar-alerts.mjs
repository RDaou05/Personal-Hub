// Compare only complete reads of the same source. EventKit splits multi-day events
// into rows sharing one occurrence key. Keep one fingerprint for the whole event.
export function calendarSnapshot(rows,origin,now=new Date()){
  const day=new Date(now.getFullYear(),now.getMonth(),now.getDate())
  const from=new Date(day),until=new Date(day)
  from.setMonth(day.getMonth()-2)
  until.setFullYear(day.getFullYear()+1)
  const entries=Object.create(null)
  for(const x of rows){
    if(x.sample||x.kind!=='Event')continue
    const id=x.eventKey||x.id
    if(!id||entries[id])continue
    const local=origin==='dayline'
    const title=x.title.slice(0,500)
    const mark=JSON.stringify(local?[x.date,x.time||'',x.end||'',x.category||'',x.body||'']:
      [x.starts,x.ends,!!x.time,x.availability||'unknown'])
    entries[id]={title,mark,at:x.starts,end:x.ends}
  }
  return {origin,from:+from,until:+until,entries}
}
export function calendarChanges(old,next,enabled){
  if(!old||old.origin!==next.origin)return []
  const result=[]
  for(const id of new Set([...Object.keys(old.entries),...Object.keys(next.entries)])){
    const before=Object.hasOwn(old.entries,id)&&old.entries[id]
    const after=Object.hasOwn(next.entries,id)&&next.entries[id]
    const kind=!before?'added':!after?'removed':'changed'
    if(!enabled.includes(kind))continue
    if(before&&after&&before.mark===after.mark&&before.title===after.title)continue
    if(!before&&after.at>=old.until||!after&&before.end<=next.from)continue
    result.push({kind,title:(after||before).title})
  }
  return result
}
export function calendarMessage(changes,name,details){
  if(changes.length===1){
    const {kind,title}=changes[0]
    return {title:'Event '+kind,body:details?name+' · '+title:'Your calendar was updated.'}
  }
  const counts=['added','changed','removed'].map(k=>[k,changes.filter(c=>c.kind===k).length])
  return {title:details?name+' · Calendar updates':'Calendar updates',
    body:counts.filter(([,n])=>n).map(([k,n])=>n+' '+k).join(' · ')}
}
