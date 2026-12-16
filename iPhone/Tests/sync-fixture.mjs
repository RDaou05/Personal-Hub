import {records} from '../../public/cloud.mjs'
import {recipes,samples} from '../../public/model.mjs'
console.log(JSON.stringify(records({
  items:[...samples('2026-12-16'),
    {id:'n1',kind:'Note',title:'Shared idea',body:'first',date:'2026-12-16'},
    {id:'t1',kind:'Reminder',title:'Call',date:'2026-12-17',time:'09:45',priority:'High',done:false},
    {id:'a1',kind:'Alarm',title:'Start',time:'08:45',repeat:'Daily',on:true,next:1800000000000},
    {id:'g1',kind:'Goal',title:'Books',mode:'Manual',target:'8',value:'2'},
    {id:'e1',kind:'Event',title:'Discuss',date:'2026-12-16',time:'14:00',end:'15:00'},
    {id:'os',kind:'Event',title:'Not in sync',source:'Calendar'}],
  name:'Test',taskOrder:'Priority',savedNoteMode:'List',shortcut:'Mod+Shift+K',motion:false,compact:true,hidden:[3],timer:{minutes:50,left:3000,end:1800000000000},
  calendarMode:'Agenda',workOnly:true,automation:{work:'a'.repeat(64),notifications:true,
    rules:recipes.map((r,i)=>({...r,id:'rule'+i}))}
})))
