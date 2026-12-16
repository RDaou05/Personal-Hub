import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'

export function overlay(){
  const mac=process.platform==='darwin'
  if(!mac&&process.platform!=='win32')return null
  const native=mac&&process.versions.electron&&!process.defaultApp
  const helper=spawn(native?fileURLToPath(new URL('../native/Overlay',import.meta.url)):mac?'/usr/bin/swift':'powershell.exe',
    native?[]:mac?['Overlay.swift']:['-NoProfile','-NonInteractive','-STA','-File','Overlay.ps1'],
    {cwd:fileURLToPath(new URL('.',import.meta.url)),windowsHide:true,stdio:['pipe','pipe','inherit']})
  let status='starting',expiry,epoch=0
  createInterface({input:helper.stdout}).on('line',s=>{if(['ready','off','conflict'].includes(s))status=s})
  const failed=()=>{status='unavailable'}
  helper.on('error',failed);helper.on('exit',failed);helper.stdin.on('error',failed)
  function send(data){if(helper.stdin.writable)helper.stdin.write(JSON.stringify(data)+'\n')}
  function clear(){epoch++;clearTimeout(expiry);send(null)}
  async function update(req,account){
    const initial=epoch
    if(req.headers.origin!=='http://127.0.0.1:4173'||req.headers['x-dayline']!=='overlay'||!await account.authorized(req))return null
    let raw=''
    req.setEncoding('utf8')
    for await(const chunk of req){raw+=chunk;if(raw.length>12000)return null}
    const data=JSON.parse(raw)
    if(initial!==epoch)return null
    if(!data)clear()
    else{
      if(!/^(Off|(?:Mod|Ctrl)\+(?:Shift\+Alt\+|Shift\+|Alt\+)[A-Z0-9])$/.test(data.key))return null
      send(data)
      clearTimeout(expiry)
      expiry=setTimeout(clear,95000)
    }
    return {status}
  }
  return {update,clear}
}
