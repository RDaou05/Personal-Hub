const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('panel',{
  receive:callback=>ipcRenderer.on('panel:data',(_,data)=>callback(data)),
  act:action=>ipcRenderer.send('panel:action',action)
})
