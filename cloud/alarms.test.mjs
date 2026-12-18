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

import {dismissalGrants,dismissalRequest} from './dismiss.cjs'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'

test('locked phone tickets only work around the intended occurrence',()=>{
  const at=Math.floor(Date.now()/1000), key='r.flow.meeting.'+at
  const [item]=dismissalGrants('account',{[key]:'a'.repeat(64)})
  assert.equal(dismissalRequest(item,(at-91)*1000),null)
  assert.equal(dismissalRequest(item,(at+172800)*1000),null)
  assert.throws(()=>dismissalGrants('account',{name:'a'.repeat(64)}),RangeError)
  assert.throws(()=>dismissalGrants('account',{[key]:'bad'}),RangeError)
})

test('bundled relay sends the Mac one precise stop and never exposes account data to a ticket',async()=>{
  const at=Math.floor(Date.now()/1000),key='r.flow.meeting.'+at,other='r.flow.meeting.'+(at+300)
  const token='b'.repeat(64),digest=createHash('sha256').update(token).digest('hex')
  const messages=[],tickets=new Map()
  let state=send(first,{['f:'+key]:String(Date.now())})
  class Client {
    async send({input}){
      if(input.Item){tickets.set(input.Item.id.S,input.Item);return {}}
      if(input.ConsistentRead&&input.Key)return {Item:tickets.get(input.Key.id.S)}
      if(input.FilterExpression){
        assert.equal(input.ExpressionAttributeValues[':owner'].S,'account')
        return {Items:[{id:{S:'Mac'}}]}
      }
      if(input.ConnectionId){messages.push(JSON.parse(input.Data));return {}}
      assert.equal(input.Key,'accounts/account.json')
      if(input.Body){state=JSON.parse(input.Body);return {}}
      return {Body:{transformToString:async()=>JSON.stringify(state)},ETag:'test'}
    }
  }
  class Command {constructor(input){this.input=input}}
  const sdk=new Proxy({},{get:(_,name)=>name.endsWith('Client')?Client:Command})
  const source=JSON.parse(execFileSync(process.execPath,['cloud/stack.mjs'])).Resources.Sync.Properties.Code.ZipFile
  const relay={},require=createRequire(import.meta.url)
  new Function('require','exports',source+'\nprincipal=async token=>token==="session"?{id:"account"}:null;')(name=>name.startsWith('@aws-sdk/')?sdk:require(name),relay)
  const call=(authorization,input)=>relay.handler({requestContext:{},headers:{authorization},body:JSON.stringify(input)})
  const registration={alarmGrants:{[key]:digest}}
  assert.equal((await call('',registration)).statusCode,403)
  assert.equal((await call('Bearer session',registration)).statusCode,200)
  assert.equal((await call('Dismiss '+'c'.repeat(64),{})).statusCode,403)
  const response=await call('Dismiss '+token,{owner:'other',changes:{['s:'+other]:String(Date.now())}})
  assert.deepEqual(JSON.parse(response.body),{dismissed:true})
  assert.ok(state.records['s:'+key])
  assert.equal(state.records['s:'+other],undefined)
  await call('Dismiss '+token,{})
  assert.deepEqual(messages,[{revision:state.revision,stops:[key]}])
})
