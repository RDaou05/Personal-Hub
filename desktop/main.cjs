const {Notification,app,BrowserWindow,Menu,Tray,nativeImage,ipcMain,shell,dialog}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {once}=require('node:events')
const base='http://127.0.0.1:4173'
const root=app.isPackaged?path.join(process.resourcesPath,'hub'):path.resolve(__dirname,'..')
if(process.platform==='win32')app.setAppUserModelId('local.dayline.desktop')
const mac=process.platform==='darwin'
const smoke=process.argv.includes('--dayline-smoke')
let win,tray,quitting=false,readyUpdate=false
const show=()=>{
  if(!win||win.isDestroyed())return
  if(win.isMinimized())win.restore()
  win.show()
  win.focus()
}
async function serve(){
  try{
    const response=await fetch(base+'/desktop-version',{redirect:'error',signal:AbortSignal.timeout(2500)})
    if(await response.text()!=='dayline-electron-1')throw Error('Another program is using port 4173. Close it and reopen Dayline.')
  }catch(error){
    if(error.cause?.code!=='ECONNREFUSED')throw error
    const {server}=await import(pathToFileURL(path.join(root,'server.mjs')).href)
    if(!server.listening)await once(server,'listening')
  }
}
function updates(){
  if(!app.isPackaged||smoke)return
  if(mac){
    let busy=false
    const check=async()=>{
      if(busy||readyUpdate)return
      busy=true
      try{
        if(await require('./mac-update.cjs').stage(app)){readyUpdate=true;trayMenu()}
      }catch(error){console.warn('Update unavailable:',error.message)}
      finally{busy=false}
    }
    check()
    setInterval(check,3600000).unref()
    return
  }
  const {autoUpdater}=require('electron-updater')
  autoUpdater.on('error',error=>console.warn('Dayline update:',error.message))
  autoUpdater.on('update-downloaded',()=>{
    readyUpdate=true
    trayMenu()
  })
  const check=()=>autoUpdater.checkForUpdates().catch(()=>{})
  check()
  setInterval(check,3600000).unref()
}
function trayMenu(){
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Open Dayline',click:show},
    ...(readyUpdate?[{label:'Restart and update',click:()=>{
      quitting=true
      if(mac){app.relaunch();app.quit()}
      else require('electron-updater').autoUpdater.quitAndInstall()
    }}]:[]),
    {type:'separator'},{label:'Quit Dayline',click:()=>app.quit()}
  ]))
}
async function start(){
  await serve()
  const icon=nativeImage.createFromPath(path.join(root,'iPhone/Dayline/Assets.xcassets/AppIcon.appiconset/Dayline.png'))
  tray=new Tray(icon.resize({width:mac?18:24}))
  tray.setToolTip('Dayline')
  trayMenu()
  tray.on('double-click',show)
  if(!mac){Menu.setApplicationMenu(null);tray.on('click',show)}
  win=new BrowserWindow({width:1360,height:890,minWidth:840,minHeight:600,show:false,
    backgroundColor:'#101113',title:'Dayline',icon,autoHideMenuBar:!mac,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required',
      preload:path.join(__dirname,'preload.cjs')}})
  if(!mac)win.setMenu(null)
  win.on('close',event=>{
    if(!quitting){event.preventDefault();win.hide()}
  })
  const web=win.webContents
  const trusted=event=>event.sender===web&&event.senderFrame===web.mainFrame&&new URL(web.getURL()).origin===base
  web.session.setPermissionRequestHandler((contents,permission,reply)=>{
    reply(contents===web&&permission==='notifications'&&new URL(web.getURL()).origin===base)
  })
  web.on('will-navigate',(event,url)=>{if(new URL(url).origin!==base)event.preventDefault()})
  web.setWindowOpenHandler(({url})=>{
    if(/^https:\/\//i.test(url))shell.openExternal(url).catch(()=>{})
    return {action:'deny'}
  })
  ipcMain.handle('dayline:auth',(event,ticket)=>{
    if(!trusted(event)||typeof ticket!=='string'||!/^[-_a-zA-Z0-9]{43}$/.test(ticket))throw Error('Invalid sign-in')
    return shell.openExternal(base+'/auth/launch?ticket='+ticket)
  })
  ipcMain.on('dayline:calendar-alert',(event,title,body)=>{
    if(!trusted(event)||!Notification.isSupported()||typeof title!=='string'||typeof body!=='string')return
    const note=new Notification({title:'Dayline · '+title.slice(0,120),body:body.slice(0,500)})
    note.on('click',show)
    note.show()
  })
  ipcMain.on('dayline:remind',(event,body)=>{
    if(!trusted(event)||typeof body!=='string'||!Notification.isSupported())return
    const note=new Notification({title:'Dayline · Reminder',body:body.slice(0,500),silent:true})
    note.on('click',show)
    note.show()
  })
  ipcMain.on('dayline:ringing',(event,active)=>{
    if(!trusted(event))return
    win.setAlwaysOnTop(active===true)
    if(active===true)show()
  })
  web.on('did-start-loading',()=>win.setAlwaysOnTop(false))
  ipcMain.on('dayline:focus',event=>{if(trusted(event))show()})
  await win.loadURL(base+'/')
  show()
  if(smoke){
    let valid=false
    for(let attempt=0;attempt<100&&!valid;attempt++){
      await new Promise(resolve=>setTimeout(resolve,100))
      valid=await web.executeJavaScript("!!window.daylineNative && !!document.querySelector('#page button') && !window.require")
    }
    win.close()
    if(!valid||win.isVisible()||web.isDestroyed())throw Error('Desktop smoke test failed. Renderer ready '+valid+', visible '+win.isVisible())
    show()
    console.log('Dayline smoke passed: renderer, preload, hide and restore')
    return app.quit()
  }
  updates()
}
if(!app.requestSingleInstanceLock())app.quit()
else{
  app.on('second-instance',show)
  app.on('activate',show)
  app.on('before-quit',()=>{quitting=true})
  app.whenReady().then(start).catch(error=>{
    if(smoke)console.error(error)
    else dialog.showErrorBox('Dayline could not start',error.message)
    app.exit(1)
  })
}
