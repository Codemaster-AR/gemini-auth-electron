// const { contextBridge, ipcRenderer } = require('electron');

// contextBridge.exposeInMainWorld('electronAPI', {
//   triggerLogin: () => ipcRenderer.invoke('auth:login'),
//   sendPrompt: (prompt) => ipcRenderer.invoke('gemini:chat', prompt) // 🟢 New bridge line
// });
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  triggerLogin: () => ipcRenderer.invoke('auth:login'),
  sendPrompt: (prompt) => ipcRenderer.invoke('gemini:chat', prompt)
});