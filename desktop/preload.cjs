// The only bridge between the window and the main process: a fixed list of calls and two event streams.
const { contextBridge, ipcRenderer } = require('electron');

const CALLS = [
  'app:info', 'app:setSettings', 'app:saveSession', 'app:setTitle', 'app:setDirty', 'app:confirmed-close', 'app:launchPath', 'app:restoreSession',
  'dialog:openFolder', 'dialog:openFile', 'dialog:saveAs', 'dialog:unsaved', 'dialog:conflict', 'dialog:confirm',
  'folder:open', 'folder:close', 'recent:open',
  'fs:list', 'fs:read', 'fs:write', 'fs:create', 'fs:rename', 'fs:trash', 'fs:reveal', 'fs:exists', 'fs:findBoards', 'fs:quickList',
  'board:context', 'board:starterText',
  'menu:model', 'menu:invoke', 'win:titleBar',
];

contextBridge.exposeInMainWorld('gdmHost', {
  call: (name, ...args) => {
    if (!CALLS.includes(name)) return Promise.reject(new Error('Unknown call ' + name));
    return ipcRenderer.invoke(name, ...args);
  },
  onMenu: (fn) => ipcRenderer.on('menu', (ev, cmd, arg) => fn(cmd, arg)),
  onFsChanged: (fn) => ipcRenderer.on('fs:changed', (ev, list) => fn(list)),
});
