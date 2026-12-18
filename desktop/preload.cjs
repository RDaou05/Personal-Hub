const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('daylineNative',{
  platform:process.platform,
  calendarAlert:(title,body)=>ipcRenderer.send('dayline:calendar-alert',title,body),
  remind:body=>ipcRenderer.send('dayline:remind',body),
  ringing:active=>ipcRenderer.send('dayline:ringing',active),
  launch:ticket=>ipcRenderer.invoke('dayline:auth',ticket),
  focus:()=>ipcRenderer.send('dayline:focus')
})
