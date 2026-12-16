const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('daylineNative',{
  launch:ticket=>ipcRenderer.invoke('dayline:auth',ticket),
  focus:()=>ipcRenderer.send('dayline:focus')
})
