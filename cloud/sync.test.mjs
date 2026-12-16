import test from 'node:test'
import assert from 'node:assert/strict'
import {merge,snapshot} from './merge.cjs'
import {execFileSync} from 'node:child_process'
import {recipes} from '../public/model.mjs'
const base={revision:0,records:{}}
const note={id:'test',kind:'Note',title:'One',date:'2026-12-16'}
const edit=(state,value,revision=state.revision)=>merge(state,{revision,changes:{'i:test':JSON.stringify(value)}})
test('Offline writes, retries, concurrent changes and tombstones',()=>{
  const a=edit(base,note)
  assert.equal(edit(a,note,0),a)
  const b=merge(a,{revision:0,changes:{motion:'false'}})
  const c=edit(b,{...note,title:'Two'},1)
  assert.equal(c.records.motion.value,false)
  const d=edit(c,{...note,title:'Three'},1)
  assert.equal(Object.keys(snapshot(d,0).values).length,3)
  assert.equal(edit(d,{...note,title:'Three'},1),d)
  assert.equal(edit(d,null,1),d)
  const e=edit(d,null)
  assert.equal(snapshot(e,0).values['i:test'],undefined)
  assert.equal(snapshot(e,e.revision).values,undefined)
  assert.equal(edit(e,note,0).records['i:test'].value,null)
})
test('Workflow validation and privacy boundary',()=>{
  for(const r of recipes)merge(base,{revision:0,changes:{'r:x':JSON.stringify({...r,id:'x'})}})
  for(const prop of [{source:'Apple'},{calendarID:'x'},{sample:true},{id:'other'}])assert.throws(()=>edit(base,{...note,...prop}))
  assert.throws(()=>merge(base,{revision:0,changes:{token:'"x"'}}))
})
test('Deployment stays serverless with private encrypted storage and scoped grants',()=>{
  const stack=JSON.parse(execFileSync(process.execPath,[import.meta.dirname+'/stack.mjs']))
  const r=stack.Resources
  assert.ok(Object.values(r).every(x=>!x.Type.includes('EC2')))
  assert.ok(Object.values(r.Data.Properties.PublicAccessBlockConfiguration).every(Boolean))
  assert.ok(r.Data.Properties.BucketEncryption)
  for(const p of r.Role.Properties.Policies)for(const s of p.PolicyDocument.Statement){
    assert.notEqual(s.Resource,'*')
    assert.equal(JSON.stringify(s.Action).includes('*'),false)
  }
  assert.equal(JSON.stringify(stack).includes('AKIA'),false)
  assert.ok(!JSON.stringify(r.Sync.Properties.Environment).includes('SecretString'))
  assert.doesNotThrow(()=>new Function('exports','require',r.Sync.Properties.Code.ZipFile))
})

import {records,unpack,diff} from '../public/cloud.mjs'
import {samples} from '../public/model.mjs'
test('Device records keep local permissions, examples and system calendar details out of AWS',()=>{
  const state={name:'Test',compact:false,motion:false,hidden:[1],workOnly:true,calendarMode:'Agenda',
    timer:{minutes:25,left:1500,end:0},automation:{work:'a'.repeat(64),notifications:true,rules:[{...recipes[1],id:'alert'}]},
    items:[...samples('2026-12-16'),note],remote:[{title:'Private meeting',source:'Work'}]}
  const map=records(state)
  assert.doesNotMatch(JSON.stringify(map),/notifications|Private meeting|example/)
  const saved=merge(base,{revision:0,changes:map})
  const phone={...state,automation:{notifications:false}}
  const result=unpack(phone,snapshot(saved,0).values)
  assert.equal(result.automation.notifications,false)
  assert.equal(result.automation.rules[0].repeats,3)
  assert.equal(result.calendarMode,'Agenda')
  assert.deepEqual(records(result),map)
  assert.deepEqual(diff({name:'"New"'},{name:'changed'},{name:'original','i:test':'deleted'}),{name:'"New"','i:test':'null'})
})
test('New device defaults preserve existing choices and generated tasks deduplicate',()=>{
  const a=merge(base,{revision:0,changes:{name:'"Edited"',hidden:'[3]',workOnly:'true'}})
  assert.equal(merge(a,{revision:0,changes:{name:'"Roni"',hidden:'[]',workOnly:'false'}}),a)
  const key='i:auto-a-b-123'
  const run={...note,id:key.slice(2)}
  const first=merge(a,{revision:a.revision,changes:{[key]:JSON.stringify(run)}})
  assert.equal(merge(first,{revision:a.revision,changes:{[key]:JSON.stringify({...run,color:'plain'})}}),first)
})

import {summary,shortcut,isMac} from '../public/glance.mjs'
test('New clients never overwrite existing profiles with defaults, full refresh repairs a current cursor',()=>{
  const saved=merge(base,{revision:0,changes:{name:'"Roni"',taskOrder:'"Priority"',noteMode:'"Grid"',shortcut:'"Mod+Shift+K"'}})
  assert.equal(merge(saved,{revision:0,changes:{name:'"Dayline"',taskOrder:'"Due date"'}}),saved)
  assert.equal(snapshot(saved,saved.revision,true).values.name,'"Roni"')
  const next=merge(saved,{revision:1,changes:{name:'"Updated"'}})
  assert.equal(next.records.name.value,'Updated')
  for(const changes of [{shortcut:'"Mod+C"'},{taskOrder:'"Other"'},{noteMode:'"Other"'}]){
    assert.throws(()=>merge(saved,{revision:1,changes}))
  }
})
test('Overlay only includes brief current data and rejects unmodified keys',()=>{
  assert.equal(shortcut({key:'a',code:'KeyA'}),undefined)
  assert.equal(shortcut({code:'Digit1',ctrlKey:!isMac,metaKey:isMac,shiftKey:true}),'Mod+Shift+1')
  const day=summary({items:[note,{kind:'Reminder',title:'Do this',date:'2026-12-16'},
    {kind:'Goal',title:'Progress',value:2,target:4}],remote:[],timer:{end:0},name:'Test'},new Date(2026,11,16))
  assert.deepEqual(day.tasks,['Do this'])
  assert.equal(day.progress,.5)
  assert.ok(!JSON.stringify(day).includes(note.title))
})
