import test from 'node:test'
import assert from 'node:assert/strict'
import {calendarFeed,calendarView,records,unpack} from '../public/cloud.mjs'
import {merge,snapshot} from './merge.cjs'
import {page} from '../public/views.mjs'
const id='a'.repeat(64),source={id,name:'Shared work',provider:'Outlook'}
const row={eventKey:'b'.repeat(64),date:'2026-12-16',time:'14:00',end:'15:00',title:'Review',
  calendarID:id,starts:1797447600000,ends:1797451200000,url:'private',notes:'private'}
const publisher=crypto.randomUUID()
const feed=calendarFeed(source,[row,row,{...row,calendarID:'other',title:'private'}],publisher)
const blank={items:[],automation:{rules:[]},timer:{minutes:25,left:1500,end:0},hidden:[],motion:true,compact:false,name:'Dayline',calendarMode:'Agenda',workOnly:false}
const input=(value,revision=0)=>({schema:3,revision,changes:{['c:'+id]:JSON.stringify(value)}})
const first=merge({revision:0,records:{}},input(feed))
test('Selected calendars travel separately from editable records and deduplicate against local reads',()=>{
  const values=snapshot(first,0,true,3).values
  assert.doesNotMatch(JSON.stringify(values),/private/)
  const other=unpack(blank,values)
  assert.equal(other.items.length,0)
  assert.deepEqual(JSON.parse(records(other)['c:'+id]),feed)
  const {remote,sources}=calendarView([],[],other.feeds)
  assert.equal(remote.length,1)
  assert.equal(remote[0].source,source.name)
  assert.equal(remote[0].kind,'Event')
  assert.equal(remote[0].eventKey,row.eventKey)
  assert.ok(remote[0].id.startsWith('mac'))
  assert.deepEqual(sources,[source])
  assert.deepEqual(calendarView([source],[row],other.feeds).remote,[row])
  assert.match(page({...other,view:'Connections',sync:'Off',remote,sources,cloudEnabled:true}),/Remove cloud copy/)
})
test('Older clients cannot see, change or remove feeds and refreshes replace cancelled events',()=>{
  assert.deepEqual(snapshot(first,0,true,2).values,{})
  assert.throws(()=>merge(first,{...input(null,1),schema:2}))
  const empty=merge(first,input({...feed,events:[]},1))
  assert.deepEqual(empty.records['c:'+id].value.events,[])
  const removed=merge(empty,input(null,2))
  assert.equal(merge(removed,input(feed,1)),removed)
  assert.deepEqual(snapshot(removed,0,true,3).values,{})
  assert.equal(merge(first,input({...feed,publisher:crypto.randomUUID()},1)),first)
})
test('Server rejects unexpected external data and malformed calendar rows',()=>{
  for(const update of [{url:'secret'},{time:'28:00'},{starts:Infinity},{eventKey:'bad'},{ends:-1},{date:'bad'}]){
    assert.throws(()=>merge(first,input({...feed,events:[{...feed.events[0],...update}]},1)))
  }
  assert.throws(()=>merge(first,input({...feed,notes:'secret'},1)))
})
test('Status metadata and palette round trip with older clients isolated',()=>{
  const colors={tentative:'#123abc'}
  const changes={...input(calendarFeed(source,[{...row,availability:'tentative'}],publisher)).changes,workColors:JSON.stringify(colors)}
  const apply=changes=>merge({revision:0,records:{}},{schema:4,revision:0,changes})
  const updated=apply(changes)
  const other=unpack(blank,snapshot(updated,0,true,4).values)
  assert.deepEqual(other.workColors,colors)
  assert.equal(calendarView([],[],other.feeds).remote[0].availability,'tentative')
  assert.equal(snapshot(updated,0,true,3).values.workColors,undefined)
  assert.throws(()=>apply({workColors:'{"busy":"url(unsafe)"}'}))
})
