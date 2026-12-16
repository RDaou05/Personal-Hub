import {records,calendarFeed} from '../../public/cloud.mjs'
import {recipes,samples} from '../../public/model.mjs'
console.log(JSON.stringify(records({
  workColors:{tentative:'#123abc'},feeds:{work:calendarFeed({id:'a'.repeat(64),name:'Work',provider:'Outlook'},
    [{calendarID:'a'.repeat(64),eventKey:'b'.repeat(64),availability:'tentative',title:'Synced meeting',date:'2026-12-16',time:'14:00',end:'15:00',starts:1797447600000,ends:1797451200000}],crypto.randomUUID())},
  items:[...samples('2026-12-16'),
    {id:'n1',kind:'Note',title:'Shared idea',body:'first',date:'2026-12-16'},
    {id:'t1',kind:'Reminder',title:'Call',date:'2026-12-17',time:'09:45',priority:'High',done:false},
    {id:'a1',kind:'Alarm',tone:'Dayline17',title:'Start',time:'08:45',repeat:'Daily',on:true,next:1800000000000},
    {id:'g1',kind:'Goal',title:'Books',mode:'Manual',target:'8',value:'2'},
    {id:'e1',kind:'Event',title:'Discuss',date:'2026-12-16',time:'14:00',end:'15:00'},
    {id:'os',kind:'Event',title:'Not in sync',source:'Calendar'}],
  name:'Test',taskOrder:'Priority',savedNoteMode:'List',shortcut:'Mod+Shift+K',motion:false,compact:true,hidden:[3],timer:{minutes:50,left:3000,end:1800000000000},
  calendarMode:'Agenda',workOnly:true,automation:{work:'a'.repeat(64),notifications:true,
    rules:recipes.map((r,i)=>({...r,id:'rule'+i,...(r.action==='alarm'?{tone:'Dayline49'}:{})}))}
})))
