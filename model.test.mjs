import test from 'node:test'
import assert from 'node:assert/strict'
import {key,shift,week,monthDates,shiftMonth,nextAlarm,progress,samples} from './public/model.mjs'
test('Monday through Sunday across a year boundary',()=>{
 const days=week('2027-01-03')
 assert.equal(days[0],'2026-12-28')
 assert.equal(days[6],'2027-01-03')
})
test('calendar dates include leap days and daylight saving changes',()=>{
 assert.equal(shift('2028-03-01',-1),'2028-02-29')
 assert.equal(shift('2026-03-08',1),'2026-03-09')
})
test('calendar paging clamps the date and renders whole weeks',()=>{
  assert.equal(shiftMonth('2028-03-31',-1),'2028-02-29')
  assert.equal(shiftMonth('2027-01-31',1),'2027-02-28')
  assert.equal(shiftMonth('2026-12-25',1),'2027-01-25')
  for(const [selected,length] of [['2027-02-01',28],['2026-12-24',35],['2026-03-31',42]]){
    const days=monthDates(selected)
    assert.equal(days.length,length)
    assert.equal(days[0],week(selected.slice(0,8)+'01')[0])
    assert.ok(days.includes(selected))
    assert.equal(days.at(-1),week(days.at(-1))[6])
    assert.equal(days.filter(d=>d.slice(0,7)===selected.slice(0,7)).length,selected==='2027-02-01'?28:31)
  }
})
test('weekday alarms skip weekends after Friday and respect local time',()=>{
 const d=new Date(nextAlarm({repeat:'Weekdays',time:'07:00'},new Date('2026-03-06T08:00')))
 assert.equal(key(d),'2026-03-09')
 assert.equal(d.getHours(),7)
})
test('once alarms choose the next occurrence',()=>{
 for(const [time,date] of [['11:00','2026-12-15'],['09:00','2026-12-16']]){
 assert.equal(key(new Date(nextAlarm({repeat:'Once',time},new Date('2026-12-15T10:00')))),date)
 }
})
test('only linked reminders count towards automatic goals',()=>{
 const g={mode:'Reminders',id:'a'},items=[{goal:'a'},{goal:'a',done:true},{goal:'b',done:true}]
 assert.deepEqual(progress(g,items),[1,2])
 items[0].done=true
 assert.deepEqual(progress(g,items),[2,2])
 assert.deepEqual(progress(g,[]),[0,0])
 assert.deepEqual(progress({value:'2',target:'10'},items),[2,10])
})
test('examples never schedule alerts',()=>assert.ok(samples('2026-12-15').every(x=>x.sample&&!x.alertAt&&!x.on)))

import {changeTimer,remaining,summary,duration} from './public/model.mjs'
import {page} from './public/views.mjs'
import {countdown} from './public/ui.mjs'
test('timer follows elapsed wall time and resumes from the paused second',()=>{
  const initial=changeTimer({},'reset',25)
  const running=changeTimer(initial,'start',25,0)
  assert.equal(countdown(remaining(running,61000)),'23:59')
  const paused=changeTimer(running,'pause',25,61000)
  assert.equal(remaining(paused,99000),1439)
  const resumed=changeTimer(paused,'start',25,99000)
  assert.equal(remaining(resumed,100000),1438)
  assert.equal(remaining(resumed,2000000),0)
  assert.equal(countdown(remaining(changeTimer(resumed,'reset',120))),'120:00')
})
test('rings use only shown goals and handle unlinked reminders',()=>{
  const goals=[{value:1,target:2},{id:'linked',mode:'Reminders'}]
  assert.deepEqual(summary(goals,[]),{average:25,ratios:[.5,0]})
  assert.equal(summary(goals,[{goal:'linked',done:true}]).average,75)
  assert.equal(summary([],[]).average,0)
})
test('duration labels cover short, hour and all-day events',()=>{
  assert.equal(duration({time:'10:15',end:'10:45'}),'30m')
  assert.equal(duration({time:'10:15',end:'11:45'}),'1h 30m')
  assert.equal(duration({time:'',end:''}),'')
})
const day=key()
const base={day,today:day,remote:[],items:samples(day),name:'<Roni>',view:'Overview',timer:changeTimer({},'reset',25),hidden:[],filter:'All'}
test('all workspace pages render with and without items',()=>{
  for(const view of ['Overview','Calendar','Reminders','Alarms','Notes','Goals','Settings','Connections']){
    for(const items of [[],base.items]){
      const html=page({...base,view,items,sync:'Off'})
      assert.doesNotMatch(html,/undefined|NaN|<Roni>/)
      assert.match(html,/<h1>/)
    }
  }
})
test('widget visibility and notes layout are independent of stored data',()=>{
  assert.doesNotMatch(page({...base,hidden:[0,1]}),/<canvas|class="schedule"/)
  assert.match(page({...base,view:'Notes',compact:true}),/collection compact/)
  assert.match(page(base),/class="schedule"/)
})
test('calendar titles and notes render as text',()=>{
  const data=[{id:'mac1',kind:'Event',title:'<script>',source:'"Work"',date:day,time:'',end:''}]
  const html=page({...base,remote:data,items:[{id:'n',kind:'Note',title:'<a>',body:'<img>',date:day}]})
  assert.match(html,/&lt;script&gt;/)
  assert.match(html,/&lt;img&gt;/)
  assert.doesNotMatch(html,/<script>|<img>|<a>/)
})
test('the calendar shows every selected event and only open reminders due that day',()=>{
  const remote=[{kind:'Event',id:'mac0',source:'Calendar & co',title:'<Holiday>',date:day,time:'',end:''}]
  const state={...base,remote,view:'Calendar',sync:'Off'}
  const month=page(state)
  assert.match(month,/Show all 5 events/)
  assert.equal((month.match(/class="day-entry /g)||[]).length,5)
  assert.equal((month.match(/class="due-entry"/g)||[]).length,4)
  assert.doesNotMatch(month,/Water the plants|<Holiday>/)
  const agenda=page({...state,calendarMode:'Agenda'})
  assert.match(agenda,/&lt;Holiday&gt;/)
  assert.match(agenda,/Calendar &amp; co/)
  assert.ok(agenda.indexOf('All day')<agenda.indexOf('Team standup'))
  assert.match(agenda,/data-act="edit:mac0"/)
  assert.equal(remote[0].time,'')
})
test('the agenda excludes adjacent months and groups events by date before time',()=>{
  const entry=(id,date,time)=>({id,date,time,kind:'Event',title:id,category:'Work',end:'17:00'})
  const items=[entry('later','2026-12-19','09:00'),entry('earlier','2026-12-03','16:00'),entry('outside','2027-01-01','09:00')]
  const agenda=page({...base,day:'2026-12-16',view:'Calendar',calendarMode:'Agenda',items,sync:'Off'})
  assert.doesNotMatch(agenda,/edit:outside/)
  assert.ok(agenda.indexOf('edit:earlier')>=0&&agenda.indexOf('edit:earlier')<agenda.indexOf('edit:later'))
})
test('priority grouping and folding preserve reminder totals and the underlying order',()=>{
  const state={...base,view:'Reminders',taskOrder:'Priority'}
  const before=structuredClone(state.items)
  const high=page({...state,filter:'High'})
  assert.match(high,/Send project proposal/)
  assert.doesNotMatch(high,/Water the plants|Pick up groceries/)
  assert.match(high,/1 of 5 reminders complete/)
  const folded=page({...state,folded:['High']})
  assert.doesNotMatch(folded,/Send project proposal/)
  assert.match(folded,/Pick up groceries/)
  assert.match(folded,/Reopen Water the plants/)
  assert.deepEqual(state.items,before)
})
test('note drafts are escaped across layouts and kept separate from stored text',()=>{
  const note=base.items.find(x=>x.kind==='Note')
  const drafts=new Map([[note.id,{title:'<Draft>',body:'</textarea> & more',color:'sky'}]])
  for(const noteMode of ['Editor','Grid','List']){
    const html=page({...base,view:'Notes',noteMode,noteId:note.id,drafts})
    assert.match(html,/&lt;Draft&gt;/)
    assert.match(html,/&lt;\/textarea&gt; &amp; more/)
    assert.doesNotMatch(html,/<Draft>|Weekend ideas/)
    if(noteMode==='Editor')assert.match(html,/3 words/)
  }
  assert.equal(note.title,'Weekend ideas')
})

import {workspaceExport} from './public/model.mjs'
test('phone export only includes personal local items, normalizes numbers and preserves links',()=>{
  const input={...base,items:[...base.items,{id:'goal',kind:'Goal',value:'1',target:'7'},
      {id:'linked',kind:'Reminder',goal:'goal'},{source:'iCloud',kind:'Event'}],
      remote:[{title:'Private'}],motion:false,compact:true}
  const file=workspaceExport(input)
  assert.equal(file.version,1)
  assert.equal(file.items.length,2)
  assert.equal(file.items[0].target,7)
  assert.equal(file.items[1].goal,'goal')
  assert.equal(file.preferences.motion,false)
  assert.ok(!('remote' in file))
  assert.equal(input.items.at(-3).value,'1')
})
