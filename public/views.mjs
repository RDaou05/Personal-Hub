import {availabilityTypes,workHex,workStatus,key,week,shift,monthDates,progress,summary,eventStyle,duration,remaining} from './model.mjs'
import {kinds,colors,icon,esc,button,tool,add,fmt,fullDate,short,time,nowTime,countdown,pill,initials,header,openView,empty} from './ui.mjs'
import {tonePicker,toneFor} from './chimes.mjs'
import {timerView} from './focus.mjs'
import {signals,effects,recipes,calendarIDs,describeRule,accepts,calendarSignal} from './model.mjs'

const tabs=['Overview',...Object.values(kinds),'Workflows']
const navLink=(n,active)=>button('go:'+n,n,icon(n)+'<span>'+n+'</span>',active===n?'selected':'')
const brand=button('go:Overview','Dayline home','<img src="/icons.svg" width="35" height="35" alt="">Dayline','brand')
export function topBar({view,name,timer}){
  const running=timer.end?button('zen','Open running timer',icon('Timer',17)+'<span class="time-left">'+countdown(remaining(timer))+'</span>','running'):''
  return `<div class="wrap mast">${brand}
    <nav aria-label="Main">${tabs.map(n=>navLink(n,view)).join('')}</nav>
    <div class="utilities">${running}${tool('search','Search (⌘ K)','Search',21)}
      ${tool('go:Settings','Settings','Settings',21)}
      ${button('profile','Workspace menu',initials(name),'avatar')}
    </div>
  </div>`
}

function introduction(state){
  const {today,name,view,items}=state
  const kind=Object.keys(kinds).find(k=>kinds[k]===view)
  if(view!=='Overview'){
    const action=kind?button('add:'+kind,'New '+kind.toLowerCase(),icon('Plus',18)+'New '+kind.toLowerCase(),'primary'):''
    return `<div class="intro"><h1>${view}</h1><div class="flex">${action}</div></div>`
  }
  const h=new Date().getHours()
  const next=items.filter(x=>x.kind==='Alarm'&&x.on).sort((a,b)=>a.next-b.next)[0]
  return `<div class="intro">
    <div><h1>Good ${h<12?'morning':h<18?'afternoon':'evening'}, ${esc(name)}</h1>
    <div class="date-line">${fullDate(today)}<i></i><time id="clock">${nowTime()}</time>
      ${next?button('go:Alarms','Next alarm '+next.title,icon('Alarms',15)+short(key(new Date(next.next)))+' '+time(next.time),'next-alarm'):''}
    </div></div>
    <div class="flex">
      ${button('customize','Customize overview',icon('Customize',17)+'<span>Customize</span>','secondary')}
      ${button('new','Create',icon('Plus',19)+'<span>Create</span>'+icon('Down',15),'primary create')}
    </div>
  </div>`
}

function eventEntry(x){
  const [color,symbol]=eventStyle(x)
  return button('edit:'+x.id,x.title+' · '+eventTime(x)+' · '+(x.source||x.category),
    `<span class="event-mark">${icon(symbol,18)}</span><span class="fill"><strong>${esc(x.title)}</strong>
      <small>${eventTime(x)}</small><small>${esc(x.source||x.category)}</small></span><time>${duration(x)}</time>`,'day-entry '+color)
}

// Each mark is a quarter hour. All-day entries stay in the list only.
function dayScale(events){
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
  const spans=events.filter(x=>x.time).map(x=>[minutes(x.time),x.end?minutes(x.end):1440,eventStyle(x)[0]])
  if(!spans.length)return ''
  const ticks=Array.from({length:96},(_,i)=>{
    const range=spans.find(([a,b])=>a<(i+1)*15&&b>i*15)
    return `<i class="${range?range[2]:''}"></i>`
  }).join('')
  return `<div class="day-scale" aria-hidden="true"><div>${ticks}</div>
    <span>12 AM</span><span>6 AM</span><span>Noon</span><span>6 PM</span><span>12 AM</span></div>`
}
function agenda(events,day){
  if(!events.length)return empty('No events '+(day===key()?'today':'on '+short(day)), 'Calendar')
  return dayScale(events)+events.map(eventEntry).join('')
}
function schedule({day,today,events}){
  const arrows=tool('prev','Previous week','Left',17)+tool('next','Next week','Right',17)
  const controls=button('day:'+today,'Return to today',fmt(day,{month:'short',year:'numeric'}),'month-label')+arrows
  const days=new Set(events.map(e=>e.date))
  const strip=week(day).map(d=>button('day:'+d,fullDate(d),`
    <small>${fmt(d,{weekday:'short'})}</small><b>${+d.slice(-2)}</b><i class="${days.has(d)?'has-event':''}"></i>`,
    (d===day?'selected ':'')+(d===today?'today':''))).join('')
  return `<section class="schedule">
    ${header('Calendar','Schedule',controls+openView('Calendar'))}
    <div class="strip">${strip}</div>
    <div class="agenda scroll">${agenda(events.filter(x=>x.date===day),day)}</div>
    ${add('Event')}
  </section>`
}

function viewSwitcher(action,active,modes){
  return `<div class="modes" role="group" aria-label="View">${modes.map(([label,symbol])=>
    button(action+':'+label,label+' view',icon(symbol,16)+'<span>'+label+'</span>',active===label?'selected':'')).join('')}</div>`
}
function workspaceBar(title,kind,controls='',navigation=''){
  const label='New '+kind.toLowerCase()
  return `<div class="desk-bar"><div class="desk-title"><h1>${title}</h1>${navigation}</div>
    ${controls}${button('add:'+kind,label,icon('Plus',17)+'<span>'+label+'</span>','primary')}</div>`
}
const countLabel=(n,word)=>n+' '+word+(n===1?'':'s')
const dateText=d=>fmt(d,{month:'short',day:'numeric'})
const eventTime=x=>time(x.time)+(x.time&&x.end?' – '+time(x.end):'')
function byGroup(items,keyFor){
  const result=new Map()
  for(const item of items){
    const id=keyFor(item)
    if(!result.has(id))result.set(id,[])
    result.get(id).push(item)
  }
  return result
}

// A cut-paper horizon, drawn once. The calendar date remains selectable text.
const horizon=`<svg class="horizon" viewBox="0 0 360 168" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#212727"/><stop offset="1" stop-color="#44504a"/></linearGradient>
    <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path stroke="#687464" d="M0 0v4"/></pattern>
    <path id="ridge" d="M133 168l42-46 15-10 11-7 10 3 23-14 5 1 14-10 11-4 6-7 10 4 11-5 8-3 9-12 11-3 31-23 15-7v143z"/>
  </defs>
  <path fill="url(#sky)" d="M0 0h360v168H0z"/>
  <circle fill="#d6f89c" cx="260" cy="76" r="41"/>
  <path fill="#bec9b7" d="M190 31h1v1h-1zM311 20h1v1h-1zM212 61h1v1h-1zM242 15h1v1h-1zM171 85h1v1h-1zM163 12h1v1h-1zM331 33h1v1h-1z"/>
  <path fill="#7d896d" d="M0 126l41-14 22 5 18-10 18 2 22-10 13 1 26-11 11 2 27-15 9 4 12 2 16 10 10 2 21 14 94-9v69H0z"/>
  <path fill="#536352" d="M0 138l74-28 6 3 16-6 12 4 18-2 10-9 4 1 12-7 23 5 22 13 37-17 126-24v97H0z"/>
  <use href="#ridge" fill="#3a483d"/><use href="#ridge" fill="url(#hatch)"/>
  <path fill="#2c3933" d="M0 88l26 7 7 9 17 4 12 6 12-2 15 6 9-1 19 7 7-1 26 8 32-8 25 2 23-9 18-2 17-8 12-3 5-6 7 2 29-14 15-3 27-23v109H0z"/>
  <path fill="#1c2625" d="M0 105l34 6 24 9 22 3 31 14 34 3 16 5 16-3 9-5 33-4 24-8 25-4 17-9 18 1 25-12 32-8v75H0z"/>
  <path fill="#191b1e" d="M0 136l10-3 31 8 54 6 32 6 30-1 25 2 43-9 13-5 18 1 39-11 29-12 36-7v57H0z"/>
</svg>`

function calendarGrid(day,today,group){
  const dates=monthDates(day)
  const cells=dates.map(d=>{
    const events=group.get(d)||[], count=events.length
    const cls=[d===day?'chosen':'',d===today?'current':'',d.slice(0,7)!==day.slice(0,7)?'outside':''].join(' ')
    const slots=events.slice(0,4).map(x=>
      button('edit:'+x.id,x.title+' · '+eventTime(x),`<i></i><span>${esc(x.title)}</span>`,'slot '+eventStyle(x)[0])).join('')
    const name=fullDate(d)
    const more=[1,2,3].map(limit=>count>limit+1?
      button('showDay:'+d,'Show all '+count+' events on '+name,'+'+(count-limit)+' more','overflow-count after-'+limit):'').join('')
    return `<div class="date-cell ${cls}">
      ${button('day:'+d,name+' · '+countLabel(count,'event'),'<b>'+Number(d.slice(-2))+'</b>','date-hit'+(d===day?' selected':''))}
      ${tool('onDate:'+d,'New event on '+name,'Plus',15,'on-date')}
      <div class="slots">${slots}${more}</div>
    </div>`
  }).join('')
  return `<div class="date-grid" style="--rows:${dates.length/7}">
    ${dates.slice(0,7).map(d=>'<div class="weekday">'+fmt(d,{weekday:'short'})+'</div>').join('')}${cells}
  </div>`
}

function calendarAgenda(day,today,group){
  const dates=monthDates(day).filter(d=>d.slice(0,7)===day.slice(0,7)&&group.has(d))
  return `<div class="month-agenda scroll">${dates.map(d=>`
    <div class="agenda-date ${d===day?'chosen':''}">
      ${button('day:'+d,fullDate(d),`<b>${Number(d.slice(-2))}</b>${fmt(d,{weekday:'short'})}`,'date-hit'+(d===day?' selected':'')+(d===today?' current':''))}
      <div>${group.get(d).map(x=>button('edit:'+x.id,x.title+' · '+eventTime(x),
        `<time>${time(x.time)}</time><i></i><strong>${esc(x.title)}</strong><small>${esc(x.source||x.category)}</small>`,
        'agenda-item '+eventStyle(x)[0])).join('')}</div>
    </div>`).join('')||empty('No events this month','Calendar')}</div>`
}
function calendar({day,today,events,reminders,calendarMode='Month',sync,automation,sources=[],workOnly=false}){
  const work=sources.find(c=>c.id&&c.id===automation?.work)
  const only=workOnly&&work
  const group=byGroup(only?events.filter(x=>x.calendarID===work.id):events,e=>e.date)
  const selected=group.get(day)||[], due=only?[]:reminders.filter(r=>r.date===day&&!r.done)
  const nav=`<div class="paging">${tool('back','Previous month','Left',17)}
    ${button('day:'+today,'Today','Today','today-link')}${tool('forward','Next month','Right',17)}</div>`
  const title=fmt(day,{month:'long'})+' <span>'+day.slice(0,4)+'</span>'
  const modes=viewSwitcher('calendarMode',calendarMode,[['Month','Month'],['Agenda','Agenda']])
  const controls=work?`<div class="calendar-display">${button('workOnly','Work calendar only',icon('Work',16)+'<span>Work only</span>','secondary mini work-only'+(only?' selected':''))}${modes}</div>`:modes
  const entries=selected.map(eventEntry).join('')
  return workspaceBar(title,'Event',controls,nav)+`
    <div class="workspace planner">
      ${calendarMode==='Agenda'?calendarAgenda(day,today,group):calendarGrid(day,today,group)}
      <aside class="day-rail" aria-label="Selected day">
        <div class="landscape">${horizon}<h2>${fmt(day,{weekday:'long'})}</h2>
          <div>${Number(day.slice(-2))}<span>${fmt(day,{month:'short'})}</span></div></div>
        <div class="day-scroll scroll">
          ${dayScale(selected)}
          <div class="group-title"><h2>Schedule <span>${selected.length}</span></h2>${tool('add:Event','Add event','Plus')}</div>
          ${entries||(only?empty('No work events','Work'):button('add:Event','Schedule an event',icon('Calendar',17)+'No events scheduled','free-day'))}
          ${due.length?`<div class="group-title"><h2>Reminders <span>${due.length}</span></h2>${openView('Reminders')}</div>
            ${due.map(x=>button('edit:'+x.id,x.title,icon('Circle',15)+'<strong>'+esc(x.title)+'</strong><time>'+(x.time?time(x.time):'')+'</time>','due-entry')).join('')}`:''}
        </div>
        ${button('go:Connections','Connections',icon('Connections',17)+'<span class="fill">Calendar notifications &amp; sync</span>'+(sync==='Off'?'':`<small>${esc(sync)}</small>`)+icon('Right',15),'bridge-link')}
      </aside>
    </div>`
}

const tally=r=>r.filter(x=>x.done).length
function tasks(r){
  if(!r.length)return empty('No reminders here','Reminders')
  return r.map(x=>{
    const label=x.done?'Reopen ':'Complete '
    const due=[x.date!==key()?short(x.date):'',x.time?time(x.time):''].filter(Boolean).join(' · ')
    return `<div class="task ${x.done?'done':''}">
      ${button('toggle:'+x.id,label+x.title,x.done?icon('Check',14):'','check')}
      ${button('edit:'+x.id,x.title,`<span class="fill"><strong>${esc(x.title)}</strong><small class="${!x.done&&x.date<key()?'late':''}">${due}</small></span>
        <span title="${esc(x.priority)} priority">${strength(x.priority)}</span>`,'task-info')}
    </div>`
  }).join('')
}
function reminders(r){
  return `<section class="reminders">
    ${header('Reminders','Reminders',openView('Reminders'),`<span class="task-fraction"><i style="--done:${100*tally(r)/(r.length||1)}%"></i>${tally(r)} / ${r.length}</span>`)}
    <div class="scroll">${tasks(r)}</div>${add('Reminder')}
  </section>`
}
function taskGauge(items){
  const done=tally(items), percent=Math.round(100*done/(items.length||1))
  const marks=Array.from({length:61},(_,i)=>{
    const angle=-115+i*230/60
    return `<path d="M100 10v${i%5?13:18}" transform="rotate(${angle} 100 100)" stroke="${i<61*percent/100?'var(--lime)':i%5?'#42454a':'#62656a'}"/>`
  }).join('')
  return `<div class="gauge" role="img" aria-label="${done} of ${items.length} reminders complete">
    <svg viewBox="0 0 200 144" stroke-width="3" aria-hidden="true">${marks}</svg>
    <b>${percent}<span>%</span></b><small>${done} of ${items.length} complete</small>
  </div>`
}
const priorities=['High','Medium','Low']
function strength(priority){
  return `<span class="strength ${esc(priority)}" aria-hidden="true"><i></i><i></i><i></i></span>`
}
function taskPage({reminders:r,filter='All',today,goals,taskOrder='Due date',folded=[]}){
  const options={All:r,Today:r.filter(x=>x.date===today),Open:r.filter(x=>!x.done),Completed:r.filter(x=>x.done)}
  const filters=Object.entries(options).map(([key,list],index)=>
    button('filter:'+key,key,icon(['Stack','Calendar','Circle','Reminders'][index],17)+
      '<span class="fill">'+(key==='All'?'All<span> reminders</span>':key)+'</span><span>'+list.length+'</span>',filter===key?'selected':'')).join('')
  const ranks=priorities.map(p=>{
    options[p]=options.Open.filter(x=>x.priority===p)
    return button('filter:'+p,p+' priority',strength(p)+'<span class="fill">'+p+'</span><span>'+options[p].length+'</span>',filter===p?'selected':'')
  }).join('')
  const filtered=options[filter]||r
  const byPriority=taskOrder==='Priority'
  const sorted=[...filtered].sort((a,b)=>
    (byPriority?priorities.indexOf(a.priority)-priorities.indexOf(b.priority):0)||
    a.date.localeCompare(b.date)||(a.time||'24').localeCompare(b.time||'24'))
  const groups=byGroup(sorted.filter(x=>!x.done),x=>byPriority?x.priority:x.date)
  const done=sorted.filter(x=>x.done)
  if(done.length)groups.set('Completed',done)
  function row(x){
    const goal=goals.find(g=>g.id===x.goal)
    const when=[byPriority||x.done?short(x.date):'',x.time?time(x.time):''].filter(Boolean).join(' · ')
    return `<div class="todo-row ${x.done?'done':''}">
      ${button('toggle:'+x.id,(x.done?'Reopen ':'Complete ')+x.title,x.done?icon('Check',15):'','check')}
      ${button('edit:'+x.id,x.title,
        `<span class="fill"><strong>${esc(x.title)}</strong>${goal?'<small>'+icon('Goals',13)+esc(goal.title)+'</small>':''}</span>
        <time class="${!x.done&&x.date<today?'late':''}">${when?icon(x.time?'Bell':'Calendar',14)+when:''}</time>
        <span class="rank">${strength(x.priority)}${esc(x.priority)}</span>`,'todo-info')}
    </div>`
  }
  const list=[...groups].map(([group,items])=>{
    const closed=folded.includes(group),date=group!=='Completed'&&!byPriority
    const title=date?(group===today?'Today':group===shift(today,1)?'Tomorrow':fmt(group,{weekday:'long'})):group
    const overdue=date&&group<today
    return `<div class="todo-group">
      <button class="fold" type="button" data-act="fold:${esc(group)}" aria-expanded="${!closed}">
        ${icon(closed?'Right':'Down',16)}<b>${esc(title)}</b>
        ${date?'<span>'+fmt(group,{month:'short',day:'numeric',year:group.slice(0,4)!==today.slice(0,4)?'numeric':undefined})+'</span>':''}
        ${overdue?'<span class="late">Overdue</span>':''}<span class="group-count">${items.length}</span>
      </button>
      ${closed?'':items.map(row).join('')}
    </div>`
  }).join('')
  const sort=`<label class="order">${icon('Sort',16)}
    <select id="task-order" aria-label="Group reminders by">${['Due date','Priority'].map(k=>`<option ${taskOrder===k?'selected':''}>${k}</option>`).join('')}</select>
    ${icon('Down',14)}</label>`
  return workspaceBar('Reminders','Reminder',sort)+`
    <div class="workspace organizer">
      <aside class="task-rail scroll" aria-label="Filter reminders">
        ${taskGauge(r)}
        <div class="filter-list">${filters}</div>
        <div class="filter-list"><h2>Open by priority</h2>${ranks}</div>
      </aside>
      <div class="task-list scroll">
        <form id="quick" aria-label="Quick reminder">${icon('Plus',19)}
          <input aria-label="Quick reminder title" autocomplete="off" name="title" maxlength="120" required placeholder="Add a reminder for today…" />
          <button title="Add for today" aria-label="Add for today">${icon('Return',17)}</button>
        </form>
        ${list||empty(filter==='Completed'?'No completed reminders':filter==='Today'?'No reminders due today':'No reminders here','Reminders')}
      </div>
    </div>`
}

const tint=(g,i)=>colors.includes(g.color)?g.color:colors[i%colors.length]
function rings(goals,items,single=false){
  const {ratios,average}=summary(goals,items)
  return `<div class="rings" role="img" aria-label="${average}% average completion">
    <svg viewBox="0 0 164 164" aria-hidden="true">
      ${ratios.map((n,i)=>{
        const circle=`<circle cx="82" cy="82" r="${74-i*15}" pathLength="100"`
        return `<g data-percent="${Math.round(100*n)}" class="${tint(goals[i],i)}">${circle} class="track"/>${n?circle+' stroke-dasharray="'+n*100+' 100"/>':''}</g>`
      }).join('')}
    </svg>
    <div><b data-average="${average}">${average}%</b><small>${single?'Done':'Average'}</small></div>
  </div>`
}
function goalPanel(goals,items){
  const visible=goals.slice(0,3)
  return `<section class="goals">
    ${header('Goals','Goals',openView('Goals'))}
    ${goals.length?`<div class="goal-plot">${rings(visible,items)}<div class="legend">
      ${visible.map((g,i)=>{
        const [n,t]=progress(g,items)
        return button('edit:'+g.id,g.title+' · '+n+' / '+t,`<i></i><span class="fill"><strong>${esc(g.title)}</strong><small>${n} / ${t}</small></span>`,'key '+tint(g,i))
      }).join('')}
    </div></div>`:empty('Set your first goal','Goals')}
    ${add('Goal')}
  </section>`
}
function goalPage(goals,items){
  if(!goals.length)return '<section>'+empty('Create a goal to start tracking progress.','Goals')+'</section>'
  return `<div class="collection">${goals.map((g,i)=>{
    const [n,t]=progress(g,items),color=tint(g,i)
    const action=g.mode==='Reminders'?button('link:'+g.id,'Link new reminder',icon('Plus',16)+'Reminder','secondary mini'):
      tool('less:'+g.id,'Decrease '+g.title,'Minus')+tool('more:'+g.id,'Increase '+g.title,'Plus')
    return `<section class="goal-card ${color}">
      ${header(g.icon,g.title,tool('edit:'+g.id,'Edit '+g.title,'Edit'))}
      ${rings([{...g,color}],items,true)}
      <div class="progress-controls"><span class="fill">${n} / ${t} ${g.mode==='Reminders'?'reminders':''}</span>${action}</div>
    </section>`
  }).join('')}</div>`
}

const noteColor=x=>colors.includes(x.color)?x.color:'plain'
function notesPanel(notes){
  return `<section class="notes">${header('Notes','Notes',openView('Notes'))}
    <div class="scroll">${notes.length?notes.slice(0,3).map(x=>button('edit:'+x.id,x.title,
      `<span class="mini-title">${x.pinned?icon('Pin',15):''}<strong>${esc(x.title)}</strong><time>${short(x.date)}</time></span><small>${esc(x.body)}</small>`,'note '+noteColor(x))).join(''):empty('Capture a thought','Notes')}</div>
    ${add('Note','New note')}
  </section>`
}
export function wordCount(body){
  return countLabel(body.trim().split(/\s+/u).filter(Boolean).length,'word')
}
function writingPane(note,dirty,focus){
  if(!note)return `<div class="blank-page">${icon('Notes',36)}<h2>Your first note</h2>${add('Note','Start writing')}</div>`
  const {title,body='',id,date,pinned}=note
  const color=noteColor(note)
  return `<form id="writing" data-id="${esc(id)}" class="${dirty?'unsaved':''} ${color}">
    <div class="sheet-tools">
      <time class="fill">${fullDate(date)}</time>
      ${id==='new'?'':tool('pin:'+id,pinned?'Unpin note':'Pin note','Pin',18,pinned?'pinned':'')+tool('delete:'+id,'Delete note','Trash',17)}
      ${tool('expandNote',focus?'Show library':'Hide library',focus?'Collapse':'Expand',17)}
    </div>
    <div class="manuscript">
      <textarea name="title" aria-label="Note title" maxlength="120" rows="1" required placeholder="Untitled">${esc(title)}</textarea>
      <textarea name="body" aria-label="Note body" placeholder="Start writing…">${esc(body)}</textarea>
    </div>
    <div class="sheet-footer">
      <fieldset class="swatches" aria-label="Note color">
        ${['plain',...colors].map(c=>`<input class="${c}" type="radio" name="color" aria-label="${c}" title="${c}" value="${c}" ${color===c?'checked':''}>`).join('')}
      </fieldset>
      <small id="word-count">${wordCount(body)}</small>
      <div class="sheet-actions">${button('discard','Discard changes','Cancel','mini')}<button class="primary mini" title="Save note (⌘ S)">Save</button></div>
    </div>
  </form>`
}

function notesPage({notes,compact,noteMode=compact?'List':'Editor',noteId,drafts=new Map(),focusNote,today,query=''}){
  const controls=viewSwitcher('noteMode',noteMode,[['Editor','Split'],['Grid','Overview'],['List','List']])
  const bar=workspaceBar('Notes','Note',controls)
  const all=notes.map(x=>({...x,...drafts.get(x.id)}))
  if(drafts.has('new'))all.unshift({id:'new',date:today,...drafts.get('new')})
  const selected=all.find(x=>x.id===noteId)||all[0]
  function entry(x){
    const dirty=drafts.has(x.id), title=x.title.trim()||'Untitled', active=selected===x&&noteMode==='Editor'
    const info=`<span class="entry-date">${dirty?'Draft':short(x.date)}</span>`
    return `<div class="note-item ${noteColor(x)} ${active?'active':''}">
      ${button('selectNote:'+x.id,title,`
        <span class="entry-top"><i></i>${info}</span>
        <strong>${esc(title)}</strong><span class="excerpt">${esc(x.body||'No additional text')}</span>`,'read-note')}
      ${x.id==='new'?'':tool('pin:'+x.id,(x.pinned?'Unpin ':'Pin ')+title,'Pin',15,x.pinned?'pinned':'')}
    </div>`
  }
  const search=`<div class="note-search">${icon('Search',16)}
    <input id="note-query" type="search" aria-label="Search notes" placeholder="Search notes" value="${esc(query)}" autocomplete="off"></div>`
  if(noteMode!=='Editor'){
    return bar+`<div class="catalog">${search}<div class="collection ${noteMode==='List'?'compact':''}">${all.map(entry).join('')}</div>
      ${empty(all.length?'No matching notes':'No notes yet','Notes')}</div>`
  }
  const sections=[true,false].map(pin=>{
    const rows=all.filter(x=>!!x.pinned===pin)
    return rows.length?`<div class="shelf"><h2>${pin?'Pinned':'Notes'}</h2>${rows.map(entry).join('')}</div>`:''
  }).join('')
  return bar+`<div class="workspace notebook ${focusNote&&selected?'writing-only':''}">
    <aside class="library" aria-label="Note library">${search}<div class="shelves scroll">
      ${sections}${empty(all.length?'No matching notes':'No notes yet','Notes')}</div></aside>
    ${writingPane(selected,drafts.has(selected?.id),focusNote)}
  </div>`
}

function deviceRows(state,targets){
  const devices=state.devices||{}
  return [...new Set([...Object.keys(devices),...(targets||[])])].map(id=>{
    const here=id===state.publisher
    const label=esc(devices[id]||'Unavailable device')
    const check=targets?('<input type="checkbox" name="target" value="'+esc(id)+'" '+(targets.includes(id)?'checked':'')+'>'):''
    return '<label class="device-row">'+icon(devices[id]==='iPhone'?'Bell':'Clock',17)+'<span>'+label+' · '+esc(id.slice(0,4).toUpperCase())+'</span>'+(here?'<small>This device</small>':'')+check+'</label>'
  }).join('')
}
export function devicePicker(state,record,existing){
  const targets=record.targets??(existing?Object.keys(state.devices||{}):[state.publisher].filter(Boolean))
  return '<fieldset class="alarm-targets" data-part="targets"><legend>Ring on</legend>'+deviceRows(state,targets)+'<small>Open Dayline with sync enabled on another device to list it here.</small></fieldset>'
}
function alarms(list,state){
  const ticks=Array.from({length:60},(_,i)=>`<path d="M100 7v${i%5?4:9}" transform="rotate(${i*6} 100 100)" stroke="${i%5?'#545657':'#c9cccf'}"/>`).join('')
  const clock=`<svg class="analog" viewBox="0 0 200 200">${ticks}
    <g stroke-linecap="round" stroke="#edf0f1" stroke-width="5">
      <path id="hour" d="M100 100V50"/><path id="minute" d="M100 100V28"/>
      <path id="second" d="M100 119V16" stroke="var(--lime)" stroke-width="2"/>
    </g><circle cx="100" cy="100" r="4" fill="var(--lime)"/></svg>`
  return `<div class="alarm-layout">
    <div><section class="clock-face">${clock}<h2 id="clock">${nowTime()}</h2><small>${fullDate(key())}</small></section><section class="alarm-devices"><h3>My devices</h3>${deviceRows(state)}<small>Open Dayline on each device to sync it.</small></section></div>
    <section>${header('Alarms','My alarms',button('sound','Test sound',icon('Volume',16)+'Test sound','secondary mini'))}
      ${list.length?list.map(x=>`<div class="alarm-row">
        ${button('edit:'+x.id,x.title,`<b>${time(x.time)}</b><span><strong>${esc(x.title)}</strong><small>${x.repeat} · ${toneFor(x.tone).name} · ${x.on?'Next '+short(key(new Date(x.next))):'Off'}</small></span>`,'alarm-info')}
        ${button('toggle:'+x.id,(x.on?'Disable ':'Enable ')+x.title,'<i></i>','switch '+(x.on?'on':''))}
      </div>`).join(''):empty('No alarms yet','Alarms')}
      <p class="footnote">Keep Dayline running and your computer awake. Dismiss an alarm to silence it on connected devices.</p>
    </section></div>`
}

function accountPanel({email,cloudEnabled,cloudStatus,providers=[],offline,remember}){
  if(offline)return '<p>Accounts unavailable. Start the local server with the cloud option.</p>'
  if(email)return `<div class="account-id"><strong>${esc(email)}</strong><small>${remember?'Remembered on this Mac':'Browser session'}</small></div>
    <div class="preference">Device sync <span id="cloud-status" role="status" data-live="${cloudStatus==='Live'}">${esc(cloudStatus)}</span>
      ${cloudEnabled?button('checkSync','Sync now',icon('Reset',16),'tool')+button('cloudOff','Pause sync','Pause','secondary mini'):button('cloudOn','Resume sync','Resume','secondary mini')}</div>
    ${button('accountSecurity','Manage passkeys and MFA','Passkeys & authenticator'+icon('Right',16),'account-row')}
    ${button('importLocal','Copy existing personal items','Import local workspace'+icon('Right',16),'account-row')}
    ${button('auth:logout','Sign out','Sign out','secondary mini')}`
  return `<p>Sign in to keep your schedule, notes and workflows in sync across devices. Your local workspace stays separate.</p>
    <label class="stay"><input type="checkbox" id="remember-account">Remember me on this Mac</label>
    <div class="account-actions">${button('auth:login','Sign in with email or passkey','Sign in','primary')}
      ${button('auth:signup','Create an account','Create account','secondary')}</div>
    <small>Use email and password or a passkey. New passwords require 12 or more characters with uppercase, lowercase, a number and a symbol.</small>
    ${providers.map(p=>button('auth:'+p,'Sign in with '+(p==='Google'?'Google':'Apple'),'Continue with '+(p==='Google'?'Google':'Apple'),'secondary')).join('')}`
}
function settings(state){
  const {name,items,motion,sync}=state
  return `<div class="settings-layout">
    <section>${header('Settings','Workspace')}
      <form id="profile"><label>Display name<input name="name" maxlength="30" required value="${esc(name)}"></label><button class="primary">Save name</button></form>
      <div class="preference"><span>Animate focus timer</span>${button('motion','Toggle motion','<i></i>','switch '+(motion?'on':''))}</div>
      <div class="preference">Overview widgets${button('customize','Customize','Customize','secondary mini')}</div>
      <div class="preference">Quick overlay<button type="button" class="secondary mini" data-act="overlayKey" id="overlay-key">Set shortcut</button></div>
      <small id="key-status" role="status"></small>
      <div class="preference">Keyboard shortcuts${tool('shortcuts','Keyboard shortcuts','Keyboard',22)}</div>
    </section>
    <div class="stack"><section class="sync-panel">
      ${header('Stack','Dayline account')}
      ${accountPanel(state)}
    </section>
    <section>${header('Connections','Connections',openView('Connections'))}
      <p>Apple, Google &amp; shared work calendars</p>${pill(sync)}
    </section>
    <section>${header('File','Local data')}<p>Clearing browser data removes this device’s local copy.</p>
      <div class="preference"><span>Transfer to iPhone</span>${button('export','Export workspace','Export JSON','secondary mini')}</div>
      ${items.some(x=>x.sample)?button('clear','Remove examples','Remove example data','secondary'):''}
    </section></div></div>`
}
const sourceLabel=c=>c.name+' · '+c.provider
function sourceOptions(sources,current){
  return '<option value="">Choose calendar</option>'+sources.map(c=>
    `<option value="${esc(c.id)}" ${current===c.id?'selected':''}>${esc(sourceLabel(c))}</option>`).join('')
}
function connections({calendarAlerts={},calendarBanners,calendarDetails,sync,remote,sources=[],automation={},feeds={},publisher,cloudEnabled,workColors}){
  const selected=sources.find(c=>c.id===automation.work)
  const count=new Set(remote.filter(x=>x.calendarID===automation.work).map(x=>x.eventKey)).size
  return `<div class="connections-grid">
    <section>
      ${header('Calendar','Calendar notifications')}
      <div class="preference"><span>On this device<br><small>${calendarBanners?'Enabled · Allow banners in system settings':'Off'}</small></span>
        ${button('calendarBanners','Calendar notifications',calendarBanners?'Turn off':'Enable notifications','secondary mini')}</div>
      <p>Choose which changes to hear about. Selections sync across your account. Allow notifications separately on each device.</p>
      <div class="calendar-alerts">
        <div aria-hidden="true"><span>Calendar</span><span>Added</span><span>Changed</span><span>Removed</span></div>
        ${[{id:'dayline',name:'Dayline'},...sources].map(c=>`<div><span>${esc(c.name)}${c.provider?'<br><small>'+esc(c.provider)+'</small>':''}</span>
          ${['added','changed','removed'].map(k=>`<label><input type="checkbox" aria-label="${esc(c.name)} · Event ${k}" data-calendar-alerts="${esc(c.id)}" value="${k}" ${calendarAlerts[c.id]?.includes(k)?'checked':''}></label>`).join('')}</div>`).join('')}
      </div>
      <label class="choice"><input type="checkbox" id="calendar-details" ${calendarDetails?'checked':''}>Show calendar and event titles on this device</label>
      <p>Existing events are silent. Keep Dayline running in the background for system notifications.</p>
      ${header('Calendar',globalThis.daylineNative?.platform==='win32'?'Synced calendars':'Calendars on this Mac')}
      ${globalThis.daylineNative?.platform==='win32'?'<p>Changes arrive through account sync when your Mac or iPhone refreshes a shared calendar.</p>':`
      ${pill(sync)}<p>Read events from accounts already set up in macOS Calendar, including Apple, Google and shared calendars. This includes hidden calendars, from two months ago through the next year.</p>
      <p>Dayline checks every minute for watched calendars and every five minutes otherwise while running. Only calendars you select below sync to your account. Dayline never writes to your calendars.</p>
      <details><summary>How to enable the bridge</summary><p>Run <code>node server.mjs --calendar</code> locally. Select Read calendars and allow access in the macOS prompt. EventKit requires full calendar permission to read events.</p></details>
      <div class="flex">${button('sync','Read calendars',icon('Connections',17)+'Read calendars','primary')}
      ${sync!=='Off'?button('stop','Stop local reads','Stop local reads','secondary'):''}</div>
      `}
      <h3>Calendar sync</h3>
      <p>Choose which calendars to copy to your Dayline account. Your devices receive calendar names, providers, event titles and times. Share only calendars you’re allowed to copy.</p>
      ${!cloudEnabled?'<p>Resume account sync in Settings first.</p>':''}
      ${sources.length?sources.map(c=>{
        const feed=feeds[c.id]
        const detail=feed?(publisher===feed.publisher?(sync==='Off'?'Updates stopped here':'From this device'):'From another device'):'Local only'
        return `<div class="preference"><span>${esc(sourceLabel(c))}<br><small>${detail}</small></span>
          ${cloudEnabled?button('shareCalendar:'+c.id,(feed?'Remove cloud copy of ':'Sync ')+c.name,feed?'Remove cloud copy':'Sync calendar','secondary mini'):''}</div>`
      }).join(''):'<small>Read calendars above to select one. Synced calendars also appear here automatically.</small>'}
      <p>Stopping local reads keeps the last synced copy. Remove the cloud copy to stop sharing across devices.</p>
    </section>
    <section>
      ${header('Work','Teams & Outlook')}
      <ol>
        <li>Share your work calendar in Outlook with your personal email if your organization allows it. Accept the invitation in your personal mailbox.</li>
        <li>Check that the calendar is visible in Apple Calendar on this Mac. If you received a private ICS subscription link, use File → New Calendar Subscription in Apple Calendar. Keep the link private.</li>
        <li>Select Read calendars, then choose the shared calendar below. Subscriptions can take time to update.</li>
      </ol>
      <label>Work calendar<select id="work-calendar" ${sources.length?'':'disabled'}>${sourceOptions(sources,automation.work)}</select></label>
      <p>${selected?countLabel(count,'work event')+' in range.':automation.work?'Waiting for the selected calendar.':'The Work filter is inactive until you select a calendar.'} Use Work only in Calendar to check the selection.</p>
      <div class="work-colors">
        <div class="preference"><h3>Colors &amp; alarms</h3>${button('resetWorkColors','Restore default colors','Reset colors','secondary mini')}</div>
        <p>Select a color to change every matching event. Use Add interval to set several alerts per event. Alarms use your selected work calendar.</p>
        ${Object.entries(availabilityTypes).map(([type,[name]])=>{
          const alarms=(automation.rules||[]).filter(r=>(r.scope==='work.'+type||(r.scope==='source'&&calendarIDs(r).includes('work.'+type)))&&r.action==='alarm'&&calendarSignal(r.trigger))
          const count=new Set(remote.filter(x=>workStatus(x,automation.work)===type).map(x=>x.eventKey||x.id)).size
          return `<div class="work-type">
            <div class="preference"><input type="color" data-work-color="${type}" aria-label="${name} color" value="${workHex(workColors,type)}">
              <span>${name} <small>${count}</small></span>
              ${selected?button('workAlarm:'+type,'Add alarm for '+name,icon('Plus',14)+' Alarm','secondary mini'):''}
            </div>
            ${alarms.map(r=>button('rule:'+r.id,r.name,icon('Alarms',15)+esc((r.enabled?'':'Paused · ')+describeRule(r))+icon('Right',14),'type-alarm')).join('')}
          </div>`
        }).join('')}
        ${!selected?'<small>Choose a work calendar above to enable alarms by type.</small>':''}
      </div>
      ${button('go:Workflows','Manage workflows',icon('Workflows',17)+'Manage workflows','secondary')}
    </section>
  </div>`
}

const actionIcon={notify:'Bell',alarm:'Alarms',timer:'Timer',shortcut:'Stack',reminder:'Reminders',note:'Notes',link:'Arrow'}
const runDate=ms=>new Date(ms).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
function workflowLine(rule,action,tail=''){
  return `<div class="flow-row">
    ${button(action,rule.name,`<span class="flow-icon">${icon(actionIcon[rule.action],18)}</span>
      <span class="fill"><strong>${esc(rule.name)}</strong><small>${esc(describeRule(rule))}</small></span>`,'flow-name')}
    ${tail}</div>`
}
function workflowsPage({automation,sources=[],planned=[],flowTab='My workflows',permission}){
  const rules=automation?.rules||[], work=sources.find(c=>c.id===automation?.work)
  const views=['My workflows','Templates','Upcoming']
  const row=rule=>workflowLine(rule,'rule:'+rule.id,
    (rule.trigger==='manual'&&rule.enabled&&rule.action!=='shortcut'?tool('runRule:'+rule.id,'Run '+rule.name,'Play'):'')+
    button('toggleRule:'+rule.id,(rule.enabled?'Pause ':'Enable ')+rule.name,'<i></i>','switch '+(rule.enabled?'on':'')))
  const groups=['Calendar','Tasks & focus','Daily & weekly','On demand']
  const templates=groups.map((title,group)=>{
    const choices=recipes.map((rule,i)=>{
      const k=calendarSignal(rule.trigger)?0:rule.trigger==='manual'?3:rule.trigger==='clock'?2:1
      return group===k?workflowLine(rule,'recipe:'+i,tool('recipe:'+i,'Use '+rule.name,'Plus',17)):''
    }).join('')
    return `<h2>${title}</h2>${choices}`
  }).join('')
  const upcoming=planned.slice(0,40).map(run=>workflowLine(run.rule,'rule:'+run.rule.id,'<time>'+runDate(run.due)+'</time>')).join('')
  const blank=`<div class="flow-blank">${icon('Workflows',32)}<h2>Build a routine</h2>
    <p>Plan your morning, get an alert before a meeting or create a follow-up task.</p>
    ${button('flowTab:Templates','Browse templates','Browse '+recipes.length+' templates','secondary')}</div>`
  const content=flowTab==='Templates'?templates:flowTab==='Upcoming'?upcoming||empty('No upcoming runs','Clock'):rules.map(row).join('')||blank
  return `<div class="desk-bar"><div class="desk-title"><h1>Workflows</h1></div>
    ${button('newRule','New workflow',icon('Plus',17)+'<span>New workflow</span>','primary')}</div>
    <div class="workspace organizer flows">
    <aside class="task-rail scroll">
      <div class="filter-list">${views.map((t,i)=>button('flowTab:'+t,t,icon(['Workflows','Overview','Clock'][i],16)+'<span class="fill">'+t+'</span>',flowTab===t?'selected':'')).join('')}</div>
      <div class="flow-settings">
        <h2>Work calendar</h2>
        ${button('go:Connections','Set up work calendar',icon('Connections',16)+esc(work?sourceLabel(work):'Teams & Outlook')+icon('Right',14),'source-link')}
        <h2>Desktop notifications</h2>
        ${globalThis.daylineNative?.remind?'<p>Reminders chime once. Allow Dayline in system notification settings to see banners.</p>':
        '<small>'+esc(permission||'Off')+'</small>'+button('notifications','Desktop notifications',automation?.notifications?'Turn off':'Enable notifications','secondary mini')+'<p>Keep Dayline open and your device awake. Notification permission is specific to this browser.</p>'}
        ${button('sound','Test sound',icon('Volume',16)+'Test sound','secondary mini')}
      </div>
    </aside>
    <div class="scroll flow-list"><h2>${flowTab}</h2>${content}</div></div>`
}
export function eventRules(x,state){
  if(x.sample)return '<small>Save this example as a personal event to add alerts.</small>'
  const matching=state.automation.rules.filter(r=>calendarSignal(r.trigger)&&accepts(r,x,state.automation.work))
  return `<div class="event-rules"><strong>Event alerts</strong>
    ${matching.map(r=>button('rule:'+r.id,'Edit '+r.name,icon(actionIcon[r.action],16)+esc(r.name)+(r.enabled?'':' · Paused'),'rule-link')).join('')}
    ${button('eventRule:'+x.id,'Add reminder or alarm',icon('Bell',16)+'Add reminder or alarm','secondary mini')}</div>`
}

function overview(s){
  const sections=[
    schedule(s),`<section class="focus">${timerView(s.timer)}</section>`,
    reminders(s.reminders),goalPanel(s.goals,s.items),notesPanel(s.notes)
  ]
  const columns=[[0],[1,2],[3,4]].map(indices=>indices.filter(i=>!s.hidden.includes(i))).filter(group=>group.length)
  return `<div class="board cols-${columns.length}">${columns.map(group=>`<div class="column">${group.map(i=>sections[i]).join('')}</div>`).join('')}</div>
    ${s.items.some(x=>x.sample)?button('go:Settings','Manage example data','Includes example data '+icon('Right',13),'example-info'):''}`
}

export function page(state){
  const {items,remote,view}=state
  const list=k=>items.filter(x=>x.kind===k)
  const s={...state,goals:list('Goal'),
    events:[...list('Event'),...remote.map(x=>({...x,workType:workStatus(x,state.automation?.work)}))].sort((a,b)=>a.time.localeCompare(b.time)),
    reminders:list('Reminder').sort((a,b)=>Number(!!a.done)-Number(!!b.done)||a.date.localeCompare(b.date)),
    notes:list('Note').sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned))}
  const renderers={Overview:overview,Calendar:calendar,Settings:settings,Connections:connections,Reminders:taskPage,Workflows:workflowsPage,
    Notes:notesPage,Goals:()=>goalPage(s.goals,items),Alarms:()=>alarms(list('Alarm'),state)}
  return (['Calendar','Notes','Reminders','Workflows'].includes(view)?'':introduction(s))+renderers[view](s)
}

export function intervalRow(offset){
  const hours=offset&&offset%60===0
  return `      <div class="lead">
        <label>Offset<input name="amount" type="number" value="${Math.abs(offset)/(hours?60:1)}" min="0" max="43200" required></label>
        <label>Unit<select name="unit"><option value="1">Minutes</option><option value="60" ${hours?'selected':''}>Hours</option></select></label>
        <label>Direction<select name="direction"><option value="-1">Before</option><option value="1" ${offset>0?'selected':''}>After</option></select></label>
        <button type="button" class="secondary mini" aria-label="Remove interval" data-remove-interval>×</button>
      </div>
`
}

export function workflowForm(r,state){
  const select=(key,label,entries)=>`<label>${label}<select name="${key}">${Object.entries(entries).map(([v,t])=>
    `<option value="${esc(v)}" ${v===r[key]?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`
  const check=(key,label)=>`<label class="choice"><input type="checkbox" name="${key}" ${r[key]?'checked':''}>${label}</label>`
  const scope={work:'Work calendar',...Object.fromEntries(Object.entries(availabilityTypes).map(([id,[name]])=>['work.'+id,'Work · '+name])),all:'All calendars',source:'Selected calendars',local:'Dayline only',Personal:'Dayline · Personal',Work:'Dayline · Work',Health:'Dayline · Health'}
  if(r.eventID)scope.event='This occurrence'
  const selected=calendarIDs(r)
  const work=state.sources.find(c=>c.id===state.automation.work)
  const sources=[
    ...(work?[{id:work.id,name:'Work · All statuses'}]:[]),
    ...Object.entries(availabilityTypes).map(([id,[name]])=>({id:'work.'+id,name:'Work · '+name})),
    ...state.sources.filter(c=>c!==work),{id:'local',name:'Dayline · All categories'},
    ...['Personal','Work','Health'].map(name=>({id:'local:'+name,name:'Dayline · '+name}))]
  for(const id of selected)if(!sources.some(c=>c.id===id))sources.push({id,name:'Unavailable calendar · '+id.slice(0,6)})
  const active=state.automation.rules.some(x=>x.id===r.id)
  return `<form id="workflow-form">
    <label>Workflow name<input name="name" value="${esc(r.name)}" maxlength="90" required></label>
    <div class="pair">${select('trigger','When',signals)}${select('action','Action',r.action==='shortcut'?{...effects,shortcut:'Apple Shortcut · iPhone'}:effects)}</div>
    <div data-part="event">${select('scope','Calendar',scope)}
      <small data-part="work">${esc(state.sources.find(c=>c.id===state.automation.work)?.name||'Waiting for work calendar setup in Connections.')}</small>
      <button type="button" id="choose-calendars" class="secondary" data-part="chooseSources">+ Choose multiple calendars</button>
      <fieldset data-part="source" class="workflow-sources"><legend id="calendar-count">Select one or more calendars</legend>
        <small>${esc(work?sourceLabel(work):'Choose your Work calendar in Connections to activate status filters.')}</small>
        ${sources.map(c=>`<label class="choice"><input type="checkbox" name="sourceID" value="${esc(c.id)}" ${selected.includes(c.id)?'checked':''}>${esc(c.provider?sourceLabel(c):c.name)}</label>`).join('')}
        ${state.sources.length?'':'<small>Use Connections to add your external calendars.</small>'}
      </fieldset>
      ${check('allDay','Include all-day events')}</div>
    <div data-part="task">${select('priority','Priority',{Any:'Any',High:'High',Medium:'Medium',Low:'Low'})}</div>
    <label data-part="match">Title contains · optional, ignores capitalization<input name="keyword" value="${esc(r.keyword)}" placeholder="Optional"></label>
    <div data-part="timed">
      <div class="interval-list">${[r.offset,...(r.extraOffsets||[])].map(intervalRow).join('')}</div>
      <button type="button" class="secondary mini" id="add-interval">+ Add interval</button>
      <div class="presets">${[0,5,10,15,30,60,120,1440].map(n=>button('offset:'+n,n+' minutes before',!n?'On time':n<60?n+'m':n/60+'h','secondary mini')).join('')}</div>
      <small>Presets change the last interval. Each interval runs separately, up to 30 days before or after.</small>
    </div>
    <label data-part="time"><span id="clock-label">Run time</span><input name="clock" type="time" required value="${esc(r.clock)}"></label>
    <div class="days" data-part="days">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((label,i)=>`<label><input name="days" type="checkbox" value="${(i+1)%7}" ${r.days.includes((i+1)%7)?'checked':''}><span>${label}</span></label>`).join('')}</div>
    <label data-part="text"><span id="content-label">Message or content</span><textarea name="body" rows="2" maxlength="2000">${esc(r.body)}</textarea></label>
    <div data-part="privacy">${check('includeTitle','Append the event or task title to the message')}</div>
    <label data-part="minutes">Focus length in minutes<input name="minutes" type="number" min="1" max="180" required value="${r.minutes}"></label>
    ${tonePicker(r.tone)}
    ${devicePicker(state,r,active&&r.action==='alarm')}
    <label data-part="repeats">Attempts per interval, including the first<input name="repeats" type="number" min="1" max="5" required value="${r.repeats}"><small>Retry every minute until dismissed or the next interval begins.</small></label>
    <div class="flex">${check('enabled','Enabled')}<div data-part="sound">${check('sound','Play sound')}</div></div>
    <small id="plan-preview"></small>
    <div class="actions">${active?button('deleteRule:'+r.id,'Delete workflow','Delete','danger'):''}<button class="primary">Save workflow</button></div>
  </form>`
}
