'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function isGeminiOrigin() {
    try {
        const host = window.location.hostname.toLowerCase();
        return window.location.protocol === 'https:' && (host === 'gemini.google.com' || host.endsWith('.gemini.google.com'));
    } catch {
        return false;
    }
}

contextBridge.exposeInMainWorld('__efDesktopInfo', {
    isDesktopApp: true,
    platform: process.platform
});

if (isGeminiOrigin()) {
    const bootstrap = ipcRenderer.sendSync('ef:get-bootstrap') || {
        appVersion: '0.2.0',
        extensionVersion: '2.1.0',
        assets: {}
    };

    contextBridge.exposeInMainWorld('__efDesktopBridge', {
        isDesktopApp: true,
        platform: process.platform,
        appVersion: bootstrap.appVersion,
        extensionVersion: bootstrap.extensionVersion,
        assets: bootstrap.assets || {},
        storageGet: (keys) => ipcRenderer.invoke('ef:storage-get', keys),
        storageSet: (items) => ipcRenderer.invoke('ef:storage-set', items),
        storageRemove: (keys) => ipcRenderer.invoke('ef:storage-remove', keys),
        sendRuntimeMessage: (message) => ipcRenderer.invoke('ef:runtime-message', message),
        exportBackupFile: (payload) => ipcRenderer.invoke('ef:export-backup', payload),
        importBackupFile: () => ipcRenderer.invoke('ef:import-backup'),
        openAccountWindow: () => ipcRenderer.invoke('ef:open-account-window'),
        openExternal: (url) => ipcRenderer.invoke('ef:open-external', url),
        onStorageChanged: (listener) => {
            if (typeof listener !== 'function') return () => {};
            const handler = (_event, changes, areaName) => listener(changes, areaName || 'local');
            ipcRenderer.on('ef:storage-changed', handler);
            return () => ipcRenderer.removeListener('ef:storage-changed', handler);
        },
        onRuntimeMessage: (listener) => {
            if (typeof listener !== 'function') return () => {};
            const handler = (_event, message) => listener(message);
            ipcRenderer.on('ef:runtime-message', handler);
            return () => ipcRenderer.removeListener('ef:runtime-message', handler);
        }
    });
}
