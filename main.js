'use strict';

const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('node:path');
const { createStore } = require('./store.js');
const { computeStandings } = require('./engine/elo.js');

// 排位分不落盘：每次从 { models, harnesses, records } 全量重算后随状态一并返回。
function toAppState(persisted) {
  return {
    models: persisted.models,
    harnesses: persisted.harnesses,
    records: persisted.records,
    standings: computeStandings(persisted.models, persisted.harnesses, persisted.records),
  };
}

function registerIpcHandlers(store) {
  // store 层校验失败抛出的中文 Error 经 ipcRenderer.invoke 转为渲染端的
  // reject，界面可直接展示 message。非 Error 的异常在此归一，避免把
  // 无法阅读的内容抛给界面。
  const guard = (task) => async (...args) => {
    try {
      return toAppState(await task(...args));
    } catch (err) {
      if (err instanceof Error) {
        throw err;
      }
      throw new Error('操作未能完成，请重试');
    }
  };

  ipcMain.handle('api:getState', guard(() => store.load()));
  ipcMain.handle('api:addRecord', guard((_event, input) => store.addRecord(input)));
  ipcMain.handle('api:updateRecord', guard((_event, recordId, input) => store.updateRecord(recordId, input)));
  ipcMain.handle('api:deleteRecord', guard((_event, recordId) => store.deleteRecord(recordId)));
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    // 界面为自绘风格，隐藏 Electron 默认菜单栏，符合简明风格。
    Menu.setApplicationMenu(null);
    const store = createStore(app.getPath('userData'));
    registerIpcHandlers(store);
    createWindow();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
