import test from 'node:test'
import assert from 'node:assert/strict'
import {capture,panelData} from '../public/glance.mjs'
const now=new Date(2026,11,16,11,25)
const today='2026-12-16'
test('The panel filters elapsed events and samples, includes linked progress and keeps notes private',()=>{
  const data=panelData({
    items:[
      {id:'past',title:'Earlier',kind:'Event',date:today,time:'09:00',end:'10:00'},
      {id:'current',title:'Review',kind:'Event',date:today,time:'11:00',end:'12:00'},
      {id:'note',title:'Private',body:'Draft',kind:'Note'},
      {id:'goal',title:'Read',kind:'Goal',mode:'Reminders'},
      {id:'r',title:'Chapter',date:today,kind:'Reminder',goal:'goal',done:true},
      {id:'sample',title:'Sample',kind:'Reminder',date:today,sample:true}
    ],remote:[{id:'future',title:'Meeting',kind:'Event',date:'2026-12-17',url:'Private'}],
    timer:{left:900,minutes:15,end:0},name:'Test',email:'Private'
  },now)
  assert.deepEqual(data.events.map(x=>x.id),['current','future'])
  assert.equal(data.goals[0].value,1)
  assert.equal(data.goals[0].linked,true)
  assert.equal(data.reminders.length,1)
  assert.doesNotMatch(JSON.stringify(data),/Private|Draft|Sample|Earlier/)
})
test('Capture uses local dates and only accepts valid future times and same-day events',()=>{
  const save=(kind,schedule)=>capture(kind,'  Call  ',schedule,now)
  assert.equal(save('Note').title,'Call')
  assert.equal(save('Reminder').alertAt,null)
  assert.equal(save('Reminder',{time:'11:20'}),undefined)
  assert.equal(save('Reminder',{time:'11:20',tomorrow:true}).alertAt,new Date(2026,11,17,11,20).getTime())
  assert.equal(save('Event',{time:'11:30',duration:45}).end,'12:15')
  assert.equal(save('Event',{time:'23:30'}),undefined)
  assert.equal(save('Event',{time:'13:97'}),undefined)
  assert.equal(save('Event'),undefined)
  assert.equal(save('Alarm'),undefined)
  assert.equal(capture('Note','   '),undefined)
})
