const { contextBridge, ipcRenderer } = require('electron');

const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  openService: name => call('service:open',name),
  community: {
    login: key => call('community:login',key),
    logout: () => call('community:logout'),
    read: login => call('community:read',login),
    publish: (profile,audio) => call('community:publish',profile,audio),
    stream: id => call('community:stream',id),
    activity: login => call('community:activity',login),
    status: song => call('community:status',song),
    react: (to,song,emoji) => call('community:react',to,song,emoji),
  },
  spotify: {
    login: id => call('spotify:login',id),
    logout: () => call('spotify:logout'),
    play: uri => call('spotify:play',uri),
  },
  deezer: (id, index) => call('deezer', id, index),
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
