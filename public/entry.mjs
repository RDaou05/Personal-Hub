import {account} from './cloud.mjs'
import {button,icon} from './ui.mjs'

export function entrance(session,failed){
  const providers=(session?.providers||[]).filter(p=>p==='Google'||p==='SignInWithApple')
  const logo=p=>p==='Google'?'<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="#4285f4" stroke-width="3.6" d="M10 10h7.8A8 8 0 0 1 15 16"/><path fill="none" stroke="#34a853" stroke-width="3.6" d="M15.4 15.9A8 8 0 0 1 2.8 13"/><path fill="none" stroke="#fbbc05" stroke-width="3.6" d="M2.9 13.6A8 8 0 0 1 3 6"/><path fill="none" stroke="#ea4335" stroke-width="3.6" d="M2.9 6.4A8 8 0 0 1 15.5 4.2"/></svg>':'<svg width="20" height="22" viewBox="0 0 20 22" fill="currentColor" aria-hidden="true"><path d="M10 5C9.9 2.4 12 .3 14.6 0c.1 2.4-2 5-4.6 5M17.8 7.2C16 4.6 13.4 4.8 11 5.9c-1.7.8-3.3-1-5.3-.5C.3 6.6 0 13.6 3.8 19.2c2 3 3.1 2.1 5.1 1.5 3.1-1 4.5 2.4 7-.6 1.3-1.6 2.1-3.3 2.5-4.7-3.9-1.6-4.3-6-.6-8.2"/></svg>'
  return `<section class="entrance">
    <div class="dawn" aria-hidden="true">
      <div class="flex brand"><img src="/icons.svg" alt="">Dayline</div>
      <div class="day-clock"><span></span><b></b></div>
    </div>
    <div class="welcome">
      <h1>${session?'Welcome back':'Can’t reach Dayline'}</h1>
      ${session?`<p>Sign in to Dayline</p>
      ${providers.map(p=>{const label='Sign in with '+(p==='Google'?'Google':'Apple');return button(p,label,logo(p)+label,'secondary '+p)}).join('')}
      ${providers.length?'<div class="alternative">or</div>':''}
      ${button('login','Sign in with email or passkey','Email or passkey '+icon('Right',18),'primary')}
      <label class="stay"><input type="checkbox" id="remember-account">Remember me on this Mac</label>
      <div class="join">New to Dayline? ${button('signup','Create an account','Create account')}</div>`:
      '<p>Check your connection and the local server, then try again.</p>'+button('retry','Try again','Try again','primary')}
      <div role="alert">${failed?'Sign-in was cancelled or expired. Try again.':''}</div>
    </div>
  </section>`
}

export async function boot(check,open,locked){
  let session
  try{session=await check()}catch{return locked(null)}
  if(!session?.user?.id||session.user.expiry*1000<=Date.now()||!Number.isFinite(session.user.expiry))return locked(session)
  return open(session)
}

if(typeof document!=='undefined'){
  const result=new URLSearchParams(location.search).get('login')
  if(result)history.replaceState(null,'','/')
  const page=document.getElementById('page')
  await boot(account,async session=>{
    const {start}=await import('./app.js')
    start(session,result)
  },session=>{
    document.getElementById('top').hidden=true
    page.className='signed-out'
    page.innerHTML=entrance(session,result==='failed')
    const clock=()=>{
      const now=new Date()
      page.querySelector('.day-clock span').textContent=now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})
      page.querySelector('.day-clock b').textContent=now.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})
    }
    clock()
    setInterval(clock,10000)
    page.onclick=async event=>{
      const action=event.target.closest('button')?.dataset.act
      if(!action||page.getAttribute('aria-busy')==='true')return
      if(action==='retry')return location.reload()
      page.setAttribute('aria-busy','true')
      try{
        const {url}=await account(action,document.getElementById('remember-account').checked)
        location.replace(url)
      }catch{
        page.removeAttribute('aria-busy')
        page.querySelector('[role=alert]').textContent='Couldn’t start sign-in. Try again.'
      }
    }
  })
}
