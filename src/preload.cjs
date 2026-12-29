const {contextBridge,ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('flashbox',{call:(action,value)=>ipcRenderer.invoke('booth',action,value)})
