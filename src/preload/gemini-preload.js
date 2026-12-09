'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Minimal preload bridge for Phase 0/1; expanded in Phase 2/3 for host-side Easy Folders channels.
contextBridge.exposeInMainWorld('__efDesktopInfo', {
    isDesktopApp: true,
    platform: process.platform
});
