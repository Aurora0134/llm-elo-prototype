'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// 渲染进程与主进程的桥。四个方法均返回 Promise<AppState>：
// - getState()
// - addRecord(input)：input = {modelId?, newModelName?, harnessId?, newHarnessName?,
//   difficulty, completion, note?}，模型与 Harness 均为「选已有/新建」二选一。
// - updateRecord(recordId, input)：编辑既有记录，input 同 addRecord；
//   保留原记录 id 与录入时间。
// - deleteRecord(recordId)
// 录入校验失败时 promise reject，错误信息为面向用户的中文文案，界面可直接展示。
contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('api:getState'),
  addRecord: (input) => ipcRenderer.invoke('api:addRecord', input),
  updateRecord: (recordId, input) => ipcRenderer.invoke('api:updateRecord', recordId, input),
  deleteRecord: (recordId) => ipcRenderer.invoke('api:deleteRecord', recordId),
});
