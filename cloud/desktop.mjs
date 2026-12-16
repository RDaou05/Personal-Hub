import {createHash,randomBytes} from 'node:crypto'
import verify from './verify.cjs'

const origin='http://127.0.0.1:4173',redirect=origin+'/auth/callback'
const random=()=>randomBytes(32).toString('base64url')
const digest=s=>createHash('sha256').update(s).digest('base64url')
class ExpiredSession extends Error {}
export function accounts(config){
  const flows=new Map(),sessions=new Map(),tickets=new Map(),replies=new Map()
  const base='https://'+config.domain
  async function oauth(fields,path='token'){
    const res=await fetch(base+'/oauth2/'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
      body:new URLSearchParams({client_id:config.client,...fields})})
    if(!res.ok){
      if(fields.grant_type==='refresh_token'&&res.status===400&&(await res.json()).error==='invalid_grant'){
        throw new ExpiredSession()
      }
      throw Error('Authorization failed')
    }
    return path==='token'?res.json():null
  }
  async function identity(refresh,tokens){
    const key=digest(refresh)
    const prior=sessions.get(key)
    if(prior?.expiry>Date.now()/1000+90)return prior
    const reply=tokens??await oauth({grant_type:'refresh_token',refresh_token:refresh})
    const user=await verify.principal(reply.access_token,config.pool,config.client)
    if(!user)throw Error('Invalid access token')
    const result={...user,token:reply.access_token}
    sessions.set(key,result)
    return result
  }
  const cookieJar=req=>Object.fromEntries((req.headers.cookie||'').split(/; */).map(s=>[s.split('=')[0],s.slice(s.indexOf('=')+1)]))
  // Calendar access must have the same authenticated owner as the active tab.
  handle.authorized=async req=>{
    const refresh=cookieJar(req).daylineAccount
    if(!refresh||!req.headers['x-dayline-owner'])return false
    try{return (await identity(refresh)).id===req.headers['x-dayline-owner']}
    catch{return false}
  }
  return handle
  async function handle(req,res){
    const url=new URL(req.url,origin)
    const cookies=cookieJar(req)
    const set=(name,value,age)=>name+'='+value+'; HttpOnly; SameSite=Lax; Path=/'+(age==null?'':'; Max-Age='+age)
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Type','application/json')
    const redirectTo=path=>{res.writeHead(303,{Location:origin+path});res.end()}
    const send=value=>res.end(JSON.stringify(value))
    for(const map of [flows,tickets,replies])for(const [k,v] of map)if(v.expires<Date.now())flows.delete(k)
    for(const [k,v] of sessions)if(v.expiry<Date.now()/1000)sessions.delete(k)
    const issue=(refresh,remember)=>res.setHeader('Set-Cookie',[set('daylineFlow','',0),
      set('daylineAccount',refresh,remember?2592000:null),set('daylineRemember',remember?'yes':'no',remember?2592000:null)])
    if(url.pathname==='/auth/launch'&&req.method==='GET'){
      const ticket=url.searchParams.get('ticket'),launch=tickets.get(ticket)
      if(!launch)return redirectTo('/?login=failed')
      tickets.delete(ticket)
      res.setHeader('Set-Cookie',set('daylineNativeBrowser',launch.browser,900))
      res.writeHead(303,{Location:launch.url})
      return res.end()
    }
    if(url.pathname==='/auth/callback'&&req.method==='GET'){
      const state=url.searchParams.get('state'),flow=flows.get(state)
      if(flow?.browser){
        if(flow.browser!==cookies.daylineNativeBrowser)return redirectTo('/?login=failed')
        flows.delete(state)
        // Only the initiating app holds the second HttpOnly cookie needed to redeem this code.
        const code=url.searchParams.get('code')
        replies.set(flow.binding,{...flow,code,expires:Date.now()+60000})
        res.setHeader('Set-Cookie',set('daylineNativeBrowser','',0))
        res.setHeader('Content-Type','text/plain; charset=utf-8')
        return res.end('Return to Dayline to finish signing in. You can close this tab.')
      }
      if(!flow||flow.binding!==cookies.daylineFlow||!url.searchParams.has('code'))return redirectTo('/?login=failed')
      flows.delete(state)
      try{
        const tokens=await oauth({grant_type:'authorization_code',code:url.searchParams.get('code'),code_verifier:flow.verifier,redirect_uri:redirect})
        const user=await identity(tokens.refresh_token,tokens)
        if(flow.owner&&flow.owner!==user.id)throw Error('Wrong account')
        issue(tokens.refresh_token,flow.remember)
        return redirectTo('/?login=done')
      }catch{return redirectTo('/?login=failed')}
    }
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-dayline']!=='account'){
      res.statusCode=403;return send({})
    }
    const refresh=cookies.daylineAccount
    const action=url.searchParams.get('action')
    try{
      if(action==='complete'){
        const flow=replies.get(cookies.daylineFlow)
        if(!flow)return send({pending:true})
        replies.delete(flow.binding)
        if(!flow.code)throw Error()
        const tokens=await oauth({grant_type:'authorization_code',code:flow.code,code_verifier:flow.verifier,redirect_uri:redirect})
        const user=await identity(tokens.refresh_token,tokens)
        if(flow.owner&&flow.owner!==user.id)throw Error()
        issue(tokens.refresh_token,flow.remember)
        return send({done:true})
      }
      if(action==='logout'){
        res.setHeader('Set-Cookie',[set('daylineAccount','',0),set('daylineRemember','',0),set('daylineFlow','',0)])
        if(refresh){
          sessions.delete(digest(refresh))
          await oauth({token:refresh},'revoke').catch(()=>{})
        }
        return send({url:base+'/logout?'+new URLSearchParams({client_id:config.client,logout_uri:origin+'/'})})
      }
      if(action==='session'){
        let user=null
        try{if(refresh)user=await identity(refresh)}
        catch(error){
          if(!(error instanceof ExpiredSession))throw error
          res.setHeader('Set-Cookie',[set('daylineAccount','',0),set('daylineRemember','',0)])
        }
        return send({api:config.api,stream:config.stream,user,providers:config.providers,remember:!!user&&cookies.daylineRemember==='yes'})
      }
      if(!['login','signup','passkey',...config.providers].includes(action))throw Error()
      const adding=action==='passkey'
      const owner=adding?(await identity(refresh)).id:null
      const remember=adding?cookies.daylineRemember==='yes':url.searchParams.get('remember')==='1'
      const state=random(),binding=random(),verifier=random()
      flows.set(state,{binding,verifier,owner,remember,expires:Date.now()+900000})
      res.setHeader('Set-Cookie',set('daylineFlow',binding,900))
      const params=new URLSearchParams({response_type:'code',redirect_uri:redirect,client_id:config.client,state,
        scope:'openid email aws.cognito.signin.user.admin',code_challenge:digest(verifier),code_challenge_method:'S256'})
      if(config.providers.includes(action))params.set('identity_provider',action)
      if(action==='login')params.set('prompt','login')
      const target=base+(adding?'/passkeys/add':action==='signup'?'/signup':'/oauth2/authorize')+'?'+params
      if(url.searchParams.get('native')==='1'){
        const browser=random(),ticket=random()
        flows.get(state).browser=browser
        tickets.set(ticket,{url:target,browser,expires:Date.now()+60000})
        return send({ticket})
      }
      return send({url:target})
    }catch{res.statusCode=401;send({})}
  }
}
