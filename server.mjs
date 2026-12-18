import {overlay} from './desktop/bridge.mjs'
import {fileURLToPath} from 'node:url'
import http from 'node:http'
import {accounts} from './cloud/desktop.mjs'
import {readFile} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const run=promisify(execFile)
const port=process.argv.includes('--preview')?4174:4173
const host='127.0.0.1:'+port
const native=process.platform==='darwin'&&process.versions.electron&&!process.defaultApp
const enabled=port===4173&&(native||process.argv.includes('--calendar'))
const cloud=port===4173
  ?JSON.parse(await readFile(new URL('./cloud/public.json',import.meta.url),'utf8')):null
const account=cloud&&accounts(cloud)
let glance
const connections=cloud?"connect-src 'self' https://cognito-idp.us-east-1.amazonaws.com https://"+cloud.api+".execute-api.us-east-1.amazonaws.com wss://"+cloud.stream+".execute-api.us-east-1.amazonaws.com; ":""
const assets={'/calendar-alerts.mjs':'calendar-alerts.mjs','/chimes.mjs':'chimes.mjs','/glance.mjs':'glance.mjs','/entry.mjs':'entry.mjs','/cloud.mjs':'cloud.mjs','/':'index.html','/style.css':'style.css','/app.js':'app.js','/model.mjs':'model.mjs','/ui.mjs':'ui.mjs','/focus.mjs':'focus.mjs','/views.mjs':'views.mjs','/icons.svg':'icons.svg'}
export const server=http.createServer(async(req,res)=>{
  const send=(status,type,body)=>{
    res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':connections+"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"})
    res.end(body)
  }
  if(req.headers.host===host&&['/overlay','/overlay/live'].includes(req.url)&&req.method==='POST'&&glance){
    try{
      const result=await glance.update(req,account,res)
      if(result==='stream')return
      return send(result?200:403,'application/json',JSON.stringify(result||{}))
    }catch{return send(400,'application/json','{}')}
  }
  if(account&&req.headers.host===host&&['/account','/auth/callback','/auth/launch'].includes(req.url.split('?')[0])){
    if(req.method==='POST'&&req.headers.origin==='http://'+host&&req.headers['x-dayline']==='account'&&req.url.startsWith('/account?action=logout&'))glance?.clear()
    try{return await account(req,res)}catch{return send(500,'application/json','{}')}
  }
  if(req.headers.host!==host || req.method!=='GET')return send(403,'text/plain','Forbidden')
  try{
    if(req.url==='/desktop-version')return send(200,'text/plain','dayline-electron-1')
    if(req.url==='/calendar'){
      const refresh=req.headers['x-dayline']==='refresh'
      if(!refresh&&req.headers['x-dayline']!=='read')return send(403,'text/plain','Forbidden')
      if(!enabled)return send(200,'application/json','{"disabled":true}')
      if(!account||!await account.authorized(req))return send(401,'application/json','{"error":"Sign in required"}')
      const {stdout}=await run(native?fileURLToPath(new URL('./native/Calendar',import.meta.url)):'/usr/bin/swift',[...(native?[]:['Calendar.swift']),...(refresh?['--authorized-only']:[])],{cwd:import.meta.dirname,timeout:90000,maxBuffer:16000000})
      return send(200,'application/json',stdout)
    }
    if(req.url==='/iPhone/Dayline/Tones/ringtones.json'||/^\/tones\/Dayline(?:0[1-9]|[1-4]\d|50)(?:-loud|-max)?\.wav$/.test(req.url)){
      const file=req.url.split('/').pop()
      return send(200,file.endsWith('.json')?'application/json':'audio/wav',await readFile(new URL('iPhone/Dayline/Tones/'+file,import.meta.url)))
    }
    if(req.url==='/horizon.svg')return send(200,'image/svg+xml',await readFile(new URL('iPhone/Dayline/Assets.xcassets/Horizon.imageset/Horizon.svg',import.meta.url)))
    const path=req.url.split('?')[0]
    if(!Object.hasOwn(assets,path))return send(404,'text/plain','Missing')
    const file=assets[path]
    send(200,({'html':'text/html','css':'text/css','svg':'image/svg+xml'})[file.split('.').pop()]||'text/javascript',await readFile(new URL('public/'+file,import.meta.url)))
  }catch{send(500,'text/plain','Unable to read local resource')}
}).listen(port,'127.0.0.1',()=>{glance=account&&overlay();console.log('Dayline at http://'+host)})
