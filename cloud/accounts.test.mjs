import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {principal} from './verify.cjs'
import {scoped} from '../public/cloud.mjs'
import {page} from '../public/views.mjs'
const subject='aaaaaaaa-1111-4222-8111-aaaaaaaaaaaa'
const claims={iss:'https://cognito-idp.us-east-1.amazonaws.com/test',sub:subject,client_id:'app',token_use:'access',exp:Math.floor(Date.now()/1000)+90}
const grant=(overrides={},callback=async()=>({ok:true,json:async()=>({UserAttributes:[{Name:'sub',Value:subject}]})}))=>
  principal('header.'+Buffer.from(JSON.stringify({...claims,...overrides})).toString('base64url')+'.proof','test','app',callback)
test('Require a live access token from this pool, client and subject',async()=>{
  assert.equal((await grant()).id,subject)
  for(const invalid of [{token_use:'id'},{client_id:'other'},{iss:'other'},{exp:0},{sub:'../other'},{sub:'bbbbbbbb-1111-4222-8111-aaaaaaaaaaaa'}]){
    assert.equal(await grant(invalid),null)
  }
  assert.equal(await grant({},async()=>({ok:false,status:400})),null)
  assert.equal(await principal('old-pairing-code','test','app'),null)
})
test('Separate browser records and cursors by account',()=>{
  const map=new Map()
  const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}
  const personal=scoped(storage,'dayline:first:'),second=scoped(storage,'dayline:second:'),local=scoped(storage,'')
  for(const key of ['dayline','daylineRoutines','daylineCursor','daylinePreferences','daylineSyncedFocus']){
    personal[key]='one';second[key]='two'
    assert.equal(personal[key],'one')
    assert.equal(second[key],'two')
    assert.equal(local[key],undefined)
  }
})
test('Managed login uses code flow, a public client, email verification and optional TOTP',()=>{
  const template=JSON.parse(execFileSync(process.execPath,[import.meta.dirname+'/accounts.mjs'],{env:{...process.env,DAYLINE_PROVIDERS:'Google,SignInWithApple'}}))
  const {Accounts,Client,Google,SignInWithApple}=template.Resources
  assert.ok(Accounts.Properties.Policies.PasswordPolicy.MinimumLength>=12)
  assert.deepEqual(Accounts.Properties.EnabledMfas,['SOFTWARE_TOKEN_MFA'])
  assert.equal(Accounts.Properties.MfaConfiguration,'OPTIONAL')
  assert.deepEqual(Accounts.Properties.AutoVerifiedAttributes,['email'])
  assert.equal(Accounts.Properties.WebAuthnUserVerification,'required')
  assert.equal(Client.Properties.GenerateSecret,false)
  assert.deepEqual(Client.Properties.AllowedOAuthFlows,['code'])
  assert.ok(Google.Properties.ProviderDetails.client_secret.startsWith('{{resolve:secretsmanager:'))
  assert.ok(SignInWithApple.Properties.ProviderDetails.private_key.startsWith('{{resolve:secretsmanager:'))
})
test('Unavailable providers never masquerade as enabled sign-in methods',()=>{
  const state={name:'Dayline',items:[],remote:[],view:'Settings',sync:'Off'}
  assert.match(page(state),/Create account/)
  assert.doesNotMatch(page(state),/Continue with Google|Continue with Apple|Pair iPhone/)
  const providers=page({...state,providers:['Google','SignInWithApple']})
  assert.match(providers,/Continue with Google/)
  assert.match(providers,/Continue with Apple/)
  assert.match(page({...state,email:'example@example.invalid'}),/Passkeys &amp; authenticator|Passkeys & authenticator/)
})

import {accounts} from './desktop.mjs'
const origin='http://127.0.0.1:4173'
function mockDesktop(){
  const handle=accounts({domain:'example.invalid',pool:'test',client:'app',providers:[]})
  return async (url,cookie='')=>{
    const req={url,method:url.startsWith('/auth/')?'GET':'POST',headers:{origin,'x-dayline':'account',cookie}}
    const headers={}
    let result
    await handle(req,{
      setHeader(k,v){headers[k]=v},
      writeHead(status,h){this.statusCode=status;Object.assign(headers,h)},
      end(json){result={headers,status:this.statusCode??200,...(json?.startsWith('{')&&JSON.parse(json))}}
    })
    return result
  }
}
test('Browser binds a single callback to its PKCE request and remembers only on request',async t=>{
  const request=mockDesktop()
  const start=await request('/account?action=login&remember=1')
  const params=new URL(start.url).searchParams
  const callback='/auth/callback?code=example&state='+params.get('state')
  assert.equal((await request(callback)).headers.Location,origin+'/?login=failed')
  const cookie=start.headers['Set-Cookie'].split(';')[0]
  const access='header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.proof'
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url.endsWith('/oauth2/token')){
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(options.body.get('code_verifier')))
      assert.equal(Buffer.from(hash).toString('base64url'),params.get('code_challenge'))
      return Response.json({access_token:access,refresh_token:'example'})
    }
    return Response.json({UserAttributes:[{Name:'sub',Value:subject}]})
  })
  const result=await request(callback,cookie)
  assert.equal(result.headers.Location,origin+'/?login=done')
  assert.match(result.headers['Set-Cookie'][1],/HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000/)
  assert.equal((await request(callback,cookie)).headers.Location,origin+'/?login=failed')
})
test('An expired grant returns to sign-in, a temporary outage keeps the cookie',async t=>{
  const request=mockDesktop()
  const session=()=>request('/account?action=session','daylineAccount=example; daylineRemember=yes')
  const network=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}))
  assert.equal((await session()).headers['Set-Cookie'],undefined)
  network.mock.mockImplementation(async()=>Response.json({error:'invalid_grant'},{status:400}))
  const result=await session()
  assert.equal(result.status,200)
  assert.equal(result.user,null)
  assert.equal(result.remember,false)
  assert.match(result.headers['Set-Cookie'][0],/Max-Age=0/)
})

import {boot,entrance} from '../public/entry.mjs'
test('Only a signed-in user can initialize the desktop workspace',async()=>{
  const valid={id:subject,expiry:Date.now()/1000+3600}
  const open=()=>true,locked=()=>false
  for(const user of [null,{}, {...valid,expiry:1},{...valid,expiry:undefined}]){
    assert.equal(await boot(async()=>({user}),open,locked),false)
  }
  assert.equal(await boot(async()=>{throw Error('offline')},open,locked),false)
  assert.equal(await boot(async()=>({user:valid}),open,locked),true)
  const signedOut=entrance({providers:[]})
  assert.doesNotMatch(signedOut,/Calendar|Notes|Tasks|Continue as|Google|Apple|Overview/)
  assert.match(signedOut,/Sign in with email or passkey/)
  assert.match(entrance({providers:['Google','SignInWithApple']}),/Sign in with Google.*Sign in with Apple/s)
})
test('Calendar bridge requires a session matching the tab owner',async t=>{
  const handle=accounts({domain:'example.invalid',pool:'test',client:'app',providers:[]})
  const call=(cookie,owner)=>handle.authorized({headers:{cookie,'x-dayline-owner':owner}})
  assert.equal(await call('',subject),false)
  assert.equal(await call('daylineAccount=example',undefined),false)
  const access='header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.proof'
  t.mock.method(globalThis,'fetch',async url=>url.endsWith('/oauth2/token')?
    Response.json({access_token:access}):Response.json({UserAttributes:[{Name:'sub',Value:subject}]}))
  assert.equal(await call('daylineAccount=example','another-owner'),false)
  assert.equal(await call('daylineAccount=example',subject),true)
})
test('Desktop browser handoff requires both cookies and is single use',async t=>{
  const request=mockDesktop()
  const begin=await request('/account?action=login&remember=1&native=1')
  const appCookie=begin.headers['Set-Cookie'].split(';')[0]
  const link='/auth/launch?ticket='+begin.ticket
  const launch=await request(link)
  const browser=launch.headers['Set-Cookie'].split(';')[0]
  assert.equal((await request(link)).headers.Location,origin+'/?login=failed')
  const callback='/auth/callback?code=test&state='+new URL(launch.headers.Location).searchParams.get('state')
  assert.equal((await request(callback,appCookie)).headers.Location,origin+'/?login=failed')
  const complete='/account?action=complete'
  assert.ok((await request(complete,appCookie)).pending)
  const response=await request(callback,browser)
  assert.doesNotMatch(response.headers['Set-Cookie'],/daylineAccount/)
  assert.ok((await request(complete,browser)).pending)
  const access='header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.proof'
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.endsWith('/token')?
    {access_token:access,refresh_token:'example'}:{UserAttributes:[{Name:'sub',Value:subject}]}))
  const signedIn=await request(complete,appCookie)
  assert.ok(signedIn.done)
  assert.match(signedIn.headers['Set-Cookie'][1],/HttpOnly.*Max-Age=2592000/)
  assert.ok((await request(complete,appCookie)).pending)
})
