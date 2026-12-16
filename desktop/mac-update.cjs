// Personal builds lack Developer ID. Require GitHub Actions provenance for the exact
// main workflow and release commit before extracting anything on this Mac.
const fs=require('node:fs')
const path=require('node:path')
const {execFile}=require('node:child_process')
const run=require('node:util').promisify(execFile)
const repo='RDaou05/Personal-Hub'
const workflow=repo+'/.github/workflows/release.yml'

function newer(current,tag){
  const version=/^1\.0\.(\d{1,9})$/.exec(current)
  const release=/^v1\.0\.(\d{1,9})$/.exec(tag)
  return !!(version&&release&&Number(release[1])>Number(version[1]))
}
function replace(source,dest,backup){
  fs.renameSync(dest,backup)
  try{fs.renameSync(source,dest)}
  catch(error){fs.renameSync(backup,dest);throw error}
}
async function stage(app){
  const dir=path.dirname(path.dirname(path.dirname(process.execPath)))
  const parent=path.dirname(dir)
  const gh=['/opt/homebrew/bin/gh','/usr/local/bin/gh'].find(p=>fs.existsSync(p))
  if(!gh||path.basename(dir)!=='Dayline.app')throw Error('Install GitHub CLI and Dayline.app in Applications to update.')
  fs.accessSync(parent,fs.constants.W_OK)
  const github=async args=>(await run(gh,args,{timeout:300000,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1'}})).stdout
  const release=JSON.parse(await github(['api','repos/'+repo+'/releases/latest']))
  const tag=release.tag_name
  if(!newer(app.getVersion(),tag))return
  const sha=release.target_commitish
  if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Missing release revision')
  const name='Dayline-'+tag.slice(1)+'-'+process.arch+'.zip'
  const folder=fs.mkdtempSync(path.join(parent,'.dayline-'))
  const zip=path.join(folder,name)
  const next=path.join(folder,'Dayline.app')
  try{
    await github(['release','download',tag,'--repo',repo,'--pattern',name,'--dir',folder])
    await github(['attestation','verify',zip,'--repo',repo,'--signer-workflow',workflow,
      '--source-ref','refs/heads/main','--source-digest',sha,'--deny-self-hosted-runners'])
    await run('/usr/bin/ditto',['-x','-k',zip,folder])
    fs.unlinkSync(zip)
    await run('/usr/bin/codesign',['--verify','--deep','--strict',next])
    const read=async key=>(await run('/usr/bin/plutil',['-extract',key,'raw',path.join(next,'Contents/Info.plist')])).stdout.trim()
    if(await read('CFBundleIdentifier')!=='local.dayline.desktop'||await read('CFBundleShortVersionString')!==tag.slice(1))throw Error('Unexpected app version')
    // Keep the running bundle intact until Quit. Never remove the original on a failed swap.
    app.once('will-quit',()=>{
      try{replace(next,dir,path.join(folder,'previous.app'))}
      catch(error){console.warn('Could not apply update',error.message);return}
      fs.rmSync(folder,{recursive:true,force:true})
    })
    return true
  }catch(error){
    fs.rmSync(folder,{recursive:true,force:true})
    throw error
  }
}
module.exports={stage,newer,replace}
