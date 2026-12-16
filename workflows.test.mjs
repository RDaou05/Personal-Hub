import test from 'node:test'
import assert from 'node:assert/strict'
import {recipes,planRuns,accepts,webDestination} from './public/model.mjs'
import {page,workflowForm,eventRules} from './public/views.mjs'

process.env.TZ='America/New_York'
const now=Date.parse('2026-12-15T12:00')
const start=Date.parse('2026-12-16T10:30')
const meeting={id:'mac1',kind:'Event',title:'Sensitive review',date:'2026-12-16',time:'10:30',end:'11:30',
  starts:start,ends:start+3600000,source:'Shared',calendarID:'work-id',eventKey:'occ-1'}
const base={...recipes[0],id:'first'}
const make=(rules=[base],items=[meeting],work='work-id',when=now)=>planRuns(rules,items,work,{},when)

test('Work requires the chosen source, even with equal display names',()=>{
  assert.equal(make([base],[meeting],'').length,0)
  assert.equal(make([base],[{...meeting,calendarID:'other'}]).length,0)
  assert.equal(make([base],[{...meeting,sample:true}]).length,0)
  assert.equal(make()[0].due,start-15*60000)
  assert.equal(make([{...base,enabled:false}]).length,0)
  assert.equal(make([{...base,keyword:'ReView',days:[3]}]).length,1)
  assert.equal(make([{...base,keyword:'Other'}]).length,0)
  assert.equal(make([{...base,days:[6]}]).length,0)
})
test('Moved meetings replace a trigger. Removed meetings leave no triggers.',()=>{
  const alarm={...base,id:'second',offset:-120,action:'alarm',repeats:3}
  const queue=make([base,alarm])
  assert.deepEqual(queue.map(x=>x.due),[120,119,118,15].map(n=>start-n*60000))
  const moved=make([base],[{...meeting,starts:start+3600000}])
  assert.equal(moved[0].key,queue[3].key)
  assert.equal(moved[0].due,start+45*60000)
  assert.equal(make([base],[]).length,0)
  assert.equal(make([base],[meeting],'work-id',start).length,0)
})
test('Multi-day rows coalesce. Distinct recurrences and event rules remain separate.',()=>{
  const next={...meeting,eventKey:'occ-2',starts:start+86400000}
  const items=[meeting,{...meeting,id:'mac2',date:'2026-12-17'},next]
  assert.equal(make([base],items).length,2)
  const one={...base,scope:'event',eventID:'occ-1',trigger:'end',offset:10}
  assert.deepEqual(make([one],items).map(x=>x.due),[meeting.ends+600000])
  const allDay={...meeting,time:'',end:''}
  assert.equal(make([base],[allDay]).length,0)
  assert.equal(make([{...base,allDay:true,clock:'08:00'}],[allDay])[0].due,Date.parse('2026-12-16T07:45'))
})
test('Local and task workflows only match relevant real items',()=>{
  const task={kind:'Reminder',title:'Mail',id:'r',priority:'High',date:'2026-12-16',time:'14:00'}
  const rule={...base,trigger:'task',priority:'High'}
  assert.equal(make([rule],[task])[0].due,Date.parse('2026-12-16T13:45'))
  for(const diff of [{done:true},{priority:'Low'},{time:''},{sample:true}])assert.equal(make([rule],[{...task,...diff}]).length,0)
  assert.equal(accepts({...rule,trigger:'complete'},task),true)
  const event={...task,kind:'Event',end:'15:00',category:'Personal'}
  assert.equal(make([{...base,scope:'Personal'}],[event]).length,1)
  assert.equal(make([{...base,scope:'Work'}],[event]).length,0)
  assert.equal(make([{...base,trigger:'manual'}]).length,0)
  assert.equal(planRuns([{...base,trigger:'focus'}],[],null,{end:start},now)[0].due,start)
})
test('Time-of-day rules keep local clock time across DST',()=>{
  const runs=make([{...base,trigger:'clock',clock:'08:15',days:[1,2,3,4,5]}],[],null,Date.parse('2026-03-06T09:00'))
  assert.equal(runs[0].due,Date.parse('2026-03-09T08:15'))
  assert.ok(runs.every(x=>new Date(x.due).getHours()===8))
})
test('Website launches reject unsafe schemes and sign-in details',()=>{
  assert.equal(webDestination('https://example.com'),'https://example.com/')
  for(const link of ['http://example.com','file:///path','javascript:alert(1)','https://user@example.com'])assert.equal(webDestination(link),'')
})
test('Template catalog and event rule forms are escaped and contain no imported event titles by default',()=>{
  const state={items:[],remote:[meeting],sources:[{name:'<test>',provider:'Demo',id:'work-id'}],automation:{work:'work-id',rules:[base]},view:'Workflows'}
  assert.equal(recipes.length,30)
  for(const tab of ['My workflows','Upcoming','Templates']){
    const html=page({...state,flowTab:tab,planned:make()})
    assert.doesNotMatch(html,/Sensitive review|<test>|undefined|NaN/)
  }
  for(const rule of recipes)assert.doesNotMatch(workflowForm(rule,state),/<test>|Sensitive review|undefined|NaN/)
  assert.match(workflowForm(base,state),/Choose multiple calendars/)
  const local={...meeting,source:null,category:'Health'}
  const selected={...base,scope:'source',sourceIDs:['local:Health','work-id']}
  assert.equal(make([selected],[local]).length,1)
  assert.equal(make([selected],[{...local,category:'Personal'}]).length,0)
  assert.match(eventRules(meeting,state),/Meeting heads-up/)
})

test('Work only narrows the grid, agenda and day rail without changing the other calendars',()=>{
  const state={items:[{...meeting,id:'local',source:undefined,calendarID:undefined,title:'Personal day',category:'Personal'},
      {kind:'Reminder',id:'r',title:'Local task',date:meeting.date,time:'12:00'}],
    today:meeting.date,day:meeting.date,remote:[meeting,{...meeting,id:'m2',title:'Different source',calendarID:'second'}],
    sources:[{id:'work-id',name:'Shared'}],automation:{work:'work-id'},view:'Calendar',workOnly:true,sync:'Off'}
  for(const calendarMode of ['Month','Agenda']){
    const html=page({...state,calendarMode})
    assert.match(html,/Sensitive review/)
    assert.doesNotMatch(html,/Personal day|Local task|Different source/)
    assert.match(page({...state,calendarMode,workOnly:false}),/Personal day/)
  }
  assert.match(page({...state,sources:[]}),/Local task/)
})
test('A calendar refresh just before a tick preserves only matching, unconsumed alerts',()=>{
  const pending=make()
  const at=pending[0].due+400
  const refresh=(events,queue)=>planRuns([base],events,'work-id',{},at,queue)
  assert.deepEqual(refresh([meeting],pending),pending)
  assert.deepEqual(refresh([],pending),[])
  assert.deepEqual(refresh([meeting],[]),[])
  assert.deepEqual(refresh([{...meeting,starts:start-10000}],pending),[])
})

test('Work status alarms stack and follow source and availability changes',()=>{
  const rules=[30,5].map(n=>({...base,id:'busy'+n,scope:'work.busy',action:'alarm',offset:-n,repeats:1}))
  const block={...meeting,title:'Busy',availability:'busy'}
  assert.deepEqual(make(rules,[block]).map(r=>r.due),[start-1800000,start-300000])
  for(const title of ['Tentative','Out of Office','Away','Free','Working elsewhere']){
    assert.equal(make(rules,[{...block,title}]).length,0)
  }
  assert.equal(make(rules,[{...block,availability:'free'}]).length,0)
  assert.equal(make(rules,[block],'another').length,0)
  assert.equal(make(rules,[{...meeting,title:'Busy preparing slides'}]).length,0)
})

test('one workflow matches several calendars with independent intervals and can save no days',()=>{
  const rule={...base,scope:'source',sourceID:'work-id',sourceIDs:['work-id','other','local'],keyword:'review',
    action:'alarm',offset:-10,extraOffsets:[-5,10,-5],repeats:1}
  const runs=make([rule])
  assert.deepEqual(runs.map(x=>x.due),[-10,-5,10].map(n=>start+n*60000))
  assert.equal(new Set(runs.map(x=>x.key)).size,3)
  assert.equal(make([rule],[{...meeting,calendarID:'other'}]).length,3)
  assert.equal(make([rule],[{...meeting,source:null,calendarID:null}]).length,3)
  assert.equal(make([rule],[{...meeting,calendarID:'unselected'}]).length,0)
  assert.equal(make([{...rule,days:[]}]).length,0)
  const overlap=make([{...rule,extraOffsets:[-8],repeats:3}])
  assert.deepEqual(overlap.map(x=>JSON.parse(x.key)[2]),[0,1,0,1,2])
  assert.equal(new Set(overlap.map(x=>x.due)).size,5)
})

test('combined Work statuses match only the configured work calendar alongside full calendar selections',()=>{
  const rule={...base,scope:'source',sourceID:'work.busy',sourceIDs:['work.busy','work.tentative','social']}
  const block={...meeting,title:'Busy',availability:'tentative'}
  assert.equal(make([rule],[block]).length,1)
  assert.equal(make([rule],[{...block,availability:'busy'}]).length,1)
  assert.equal(make([rule],[{...block,availability:'free'}]).length,0)
  assert.equal(make([rule],[block],'changed').length,0)
  assert.equal(make([rule],[{...block,calendarID:'social',availability:'free'}]).length,1)
  const html=workflowForm(rule,{sources:[{id:'work-id',name:'Meetings'}],automation:{work:'work-id',rules:[rule]}})
  assert.match(html,/name="sourceID" value="work.busy" checked/)
  assert.match(html,/name="sourceID" value="work.tentative" checked/)
})
