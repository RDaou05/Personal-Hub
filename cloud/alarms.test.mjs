import test from 'node:test'
import assert from 'node:assert/strict'
import {merge,snapshot} from './merge.cjs'
import {records,unpack} from '../public/cloud.mjs'
import {devicePicker} from '../public/views.mjs'
const mac=crypto.randomUUID(), phone=crypto.randomUUID()
const base={items:[],automation:{rules:[]},hidden:[],motion:true,compact:false,name:'Dayline',calendarMode:'Month',workOnly:false,timer:{minutes:25,left:1500,end:0}}
const alarm={kind:'Alarm',title:'Wake',id:'one',repeat:'Once',targets:[mac],time:'08:00',on:true,next:Date.now()+60000}
const send=(state,changes,revision=state.revision)=>merge(state,{schema:5,revision,changes})
const first=send({revision:0,records:{}},records({...base,devices:{[mac]:'Mac'},items:[alarm]}))
test('separate installations register concurrently and edits preserve routing',()=>{
  const next=send(first,{['d:'+phone]:'"iPhone"'},0)
  const app=unpack({...base,publisher:phone},snapshot(next,0,true,5).values)
  assert.deepEqual(app.devices,{[mac]:'Mac',[phone]:'iPhone'})
  app.items[0].title='Edited on phone'
  assert.deepEqual(JSON.parse(records(app)['i:one']).targets,[mac])
  assert.ok(devicePicker(app,app.items[0],true).includes('value="'+mac+'" checked'))
  assert.ok(devicePicker(app,{},false).includes('value="'+phone+'" checked'))
  assert.equal(snapshot(next,0,true,4).values['i:one'],undefined)
  assert.equal(merge(next,{schema:4,revision:next.revision,changes:{'i:one':'null'}}),next)
})
test('a concurrent stop survives a delayed fire and only addresses one occurrence',()=>{
  const now=String(Date.now())
  const stopped=send(first,{'s:i.one.101':now})
  const late=send(stopped,{'f:i.one.101':now,'f:i.one.102':now},first.revision)
  const app=unpack(base,snapshot(late,0,true,5).values)
  assert.ok(app.stops['i.one.101'])
  assert.equal(app.stops['i.one.102'],undefined)
  assert.equal(Object.keys(app.fires).length,2)
  assert.equal(send(late,{'s:i.one.101':'null'}),late)
})
test('invalid device labels, empty destinations and malformed signals are rejected',()=>{
  for(const change of [{['d:'+phone]:'"Fake"'},{'i:one':JSON.stringify({...alarm,targets:[]})},{'s:bad':'3'}])
    assert.throws(()=>send(first,change))
})
