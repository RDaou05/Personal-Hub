import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {createInterface} from 'node:readline'
const require=createRequire(import.meta.url)
const local=name=>fileURLToPath(new URL(name,import.meta.url))
const validKey=/^(Off|(?:Mod|Ctrl)\+(?:Shift\+Alt\+|Shift\+|Alt\+)[A-Z0-9])$/

export function overlay(){
  const mac=process.platform==='darwin'
  if(!mac&&process.platform!=='win32')return null
  const native=mac&&process.versions.electron&&!process.defaultApp
  let electron
  try{electron=require('electron')}catch{} // Browser-only installs retain the native summary.
  const relay=electron?(mac?['--relay']:['-Relay']):[]
  const args=native?[]:mac?['Overlay.swift']:['-NoProfile','-NonInteractive','-STA','-File','Overlay.ps1']
  const helper=spawn(native?local('../native/Overlay'):mac?'/usr/bin/swift':'powershell.exe',[...args,...relay],
    {cwd:local('.'),windowsHide:true,stdio:['pipe','pipe','inherit']})
  let status='starting',expiry,epoch=0,active,snapshot,display
  const clients=new Map()
  const failed=()=>{status='unavailable'}
  helper.on('error',failed);helper.on('exit',failed);helper.stdin.on('error',failed)
  const write=line=>{if(helper.stdin.writable)helper.stdin.write(line+'\n')}
  function act(action){
    if(!active){
      if(action.type==='open'){
        if(process.versions.electron)electron.BrowserWindow.getAllWindows().find(w=>!w.isAlwaysOnTop())?.show()
        else spawn(mac?'/usr/bin/open':'explorer.exe',['http://127.0.0.1:4173/'])
      }
      return
    }
    const stream=clients.get(active)
    if(stream?.writable)stream.write(JSON.stringify(action)+'\n')
    else clear()
  }
  function host(){
    if(process.versions.electron)return require('./panel.cjs')(act)
    const child=spawn(electron,[local('./panel.cjs'),'--dayline-panel'],{stdio:['ignore','ignore','inherit','ipc']})
    let ready=false,pending
    child.on('message',message=>{
      if(!message.ready)return act(message)
      ready=true
      child.send({data:snapshot})
      if(pending)child.send(pending)
    })
    child.on('error',failed)
    child.on('exit',()=>{display=null})
    return message=>{
      if(ready&&child.connected)child.send(message)
      else if(message.point||!message.data)pending=message.point?message:null
    }
  }
  createInterface({input:helper.stdout}).on('line',line=>{
    if(['ready','off','conflict'].includes(line))status=line
    const match=/^toggle (-?\d+) (-?\d+)$/.exec(line)
    if(!match||!electron)return
    if(!display){display=host();display({data:snapshot})}
    display({point:{x:+match[1],y:+match[2]}})
  })
  function clear(){
    epoch++;clearTimeout(expiry);active=null;snapshot=null
    if(electron)display?.({data:null})
    else write('null')
  }
  async function update(req,account,res){
    const initial=epoch
    if(req.headers.origin!=='http://127.0.0.1:4173'||req.headers['x-dayline']!=='overlay'||!await account.authorized(req))return null
    const client=req.headers['x-dayline-owner']+':'+(req.headers['x-dayline-panel']||'legacy')
    if(req.url==='/overlay/live'){
      if(initial!==epoch)return null
      res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'})
      res.write('{}\n')
      clients.get(client)?.end()
      clients.set(client,res)
      const pulse=setInterval(()=>res.write('{}\n'),25000)
      res.on('close',()=>{
        clearInterval(pulse)
        if(clients.get(client)!==res)return
        clients.delete(client)
        if(active===client)clear()
      })
      return 'stream'
    }
    let raw=''
    req.setEncoding('utf8')
    for await(const chunk of req){raw+=chunk;if(raw.length>80000)return null}
    const data=JSON.parse(raw)
    if(initial!==epoch)return null
    if(!data){if(client===active)clear()}
    else{
      if(!validKey.test(data.key))return null
      if(electron&&!clients.has(client))return {status:'starting'}
      if(active!==client&&snapshot?.desktop&&!data.desktop)return {status}
      if(active&&client!==active)clear()
      active=client;snapshot=data
      if(electron){
        write(data.key)
        display?.({data:data.key==='Off'?null:data})
      }else write(JSON.stringify(data))
      clearTimeout(expiry)
      expiry=setTimeout(clear,95000)
    }
    return {status}
  }
  return {update,clear}
}
