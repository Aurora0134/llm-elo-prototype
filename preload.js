'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// 渲染进程与主进程的桥。三个方法均返回 Promise<AppState>：
// - getState()
// - addRecord(input)：input = {modelId?, newModelName?, difficulty, completion, note?}
// - deleteRecord(recordId)
// 录入校验失败时 promise reject，错误信息为面向用户的中文文案，界面可直接展示。
contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('api:getState'),
  addRecord: (input) => ipcRenderer.invoke('api:addRecord', input),
  deleteRecord: (recordId) => ipcRenderer.invoke('api:deleteRecord', recordId),
});
