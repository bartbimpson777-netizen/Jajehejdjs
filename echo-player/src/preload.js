const { contextBridge, ipcRenderer } = require('electron');

const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  auth: {
    status: () => call('auth:status'),
    login: () => call('auth:login'),
    logout: () => call('auth:logout'),
  },
  ym: (method, ...args) => call('ym', method, ...args),
  sc: (method, ...args) => call('sc', method, ...args),
  local: {
    list: () => call('local:list'),
    addFiles: () => call('local:addFiles'),
    addFolder: () => call('local:addFolder'),
    remove: (id) => call('local:remove', id),
  },
  imgData: (url) => call('img:data', url),
  toggleFullscreen: () => call('win:fullscreen'),
});
