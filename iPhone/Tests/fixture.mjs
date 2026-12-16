// Exercise the actual browser export, including HTML numeric input strings.
import {workspaceExport,samples} from '../../public/model.mjs'
const items = [
  ...samples("2026-12-15"),
  {kind:"Event",id:"event",title:"Team meeting",date:"2026-12-16",time:"10:30",end:"12:00",category:"Work"},
  {kind:"Goal",id:"books",title:"Read 12 books",mode:"Manual",value:"5",target:"12"},
  {kind:"Goal",id:"plan",title:"Plan",mode:"Reminders"},
  {kind:"Reminder",id:"prepare",title:"Prepare",date:"2026-12-16",time:"",done:false,goal:"plan",priority:"Low"},
  {kind:"Reminder",id:"book",title:"Book",date:"2026-12-16",time:"09:00",done:true,goal:"plan",priority:"High"},
  {kind:"Note",id:"idea",title:"Notes",date:"2026-12-15",body:"First\nCafé ☕️",pinned:true,color:"violet"},
  {kind:"Alarm",id:"alarm",title:"Wake",repeat:"Weekdays",time:"07:30",on:true},
  {kind:"Alarm",id:"past",title:"Done",repeat:"Once",time:"14:00",next:1,on:true},
  {kind:"Event",title:"No export",source:"iCloud",id:"device",date:"2026-12-15"}
]
console.log(JSON.stringify(workspaceExport({items,name:"Test",compact:true,hidden:[4],motion:false})))
