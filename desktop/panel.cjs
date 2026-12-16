const {app,BrowserWindow,ipcMain,screen}=require('electron')
const path=require('node:path')

function panel(send){
  let snapshot=null,position,loaded=false
  const win=new BrowserWindow({
    show:false,frame:false,transparent:true,resizable:false,skipTaskbar:true,alwaysOnTop:true,
    width:800,height:566,hasShadow:true,fullscreenable:false,
    ...(process.platform==='darwin'?{type:'panel'}:{}),
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,partition:'dayline-overlay',
      preload:path.join(__dirname,'panel-preload.cjs')}
  })
  win.setMenu(null)
  win.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true,skipTransformProcessType:true})
  const web=win.webContents
  web.session.setPermissionRequestHandler((_w,_p,reply)=>reply(false))
  web.setWindowOpenHandler(()=>({action:'deny'}))
  web.on('will-navigate',e=>e.preventDefault())
  let quitting=false
  app.on('before-quit',()=>{quitting=true})
  win.on('close',event=>{if(!quitting){event.preventDefault();win.hide()}})
  win.on('blur',()=>win.hide())
  win.on('hide',()=>{position=null;web.send('panel:data',null)})
  function show(){
    if(!loaded||!position)return
    const area=screen.getDisplayNearestPoint(position).workArea
    const width=Math.min(800,area.width),height=Math.min(566,area.height)
    win.setBounds({width,height,x:Math.floor(area.x+(area.width-width)/2),y:Math.floor(area.y+(area.height-height)/2)})
    web.send('panel:data',snapshot)
    win.show()
    win.focus()
    web.focus()
  }
  ipcMain.on('panel:action',(event,action)=>{
    if(event.sender!==web||!win.isVisible())return
    if(action.type==='hide')return win.hide()
    if(!snapshot&&action.type!=='open')return
    send(action)
    if(action.type==='open')win.hide()
  })
  win.loadFile(path.join(__dirname,'panel.html')).then(()=>{loaded=true;show()}).catch(error=>{if(!quitting)console.error(error)})
  return message=>{
    if(message.point){
      if(win.isVisible()||position){position=null;win.hide();return}
      position=message.point
      show()
    }else{
      snapshot=message.data
      if(!snapshot){position=null;win.hide()}
      else if(win.isVisible())web.send('panel:data',snapshot)
    }
  }
}
module.exports=panel
if(process.send&&process.argv.includes('--dayline-panel')){
  app.setPath('userData',path.join(app.getPath('appData'),'Dayline Overlay'))
  app.dock?.hide()
  process.on('disconnect',()=>app.quit())
  app.whenReady().then(()=>{
    process.on('message',panel(action=>process.send(action)))
    process.send({ready:true})
  })
}
