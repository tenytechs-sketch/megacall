const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['admin:state', 'admin:update', 'popup:update', 'popup:end'];

contextBridge.exposeInMainWorld('megacall', {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  on: (channel, cb) => {
    if (!EVENTS.includes(channel)) return () => {};
    const handler = (_e, data) => cb(data);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  }
});
