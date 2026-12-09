'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function isPromptLodgeOrigin() {
    try {
        const host = window.location.hostname.toLowerCase();
        return (window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
            (host === 'promptlodge.online' || host.endsWith('.promptlodge.online'));
    } catch {
        return false;
    }
}

if (isPromptLodgeOrigin()) {
    contextBridge.exposeInMainWorld('__efDesktopBridge', {
        isDesktopApp: true,
        platform: process.platform,
        storageGet: () => ipcRenderer.invoke('ef:storage-get', ['easyFoldersPrompts']),
        storageSet: (items) => {
            if (!items || !Object.prototype.hasOwnProperty.call(items, 'easyFoldersPrompts')) {
                return Promise.resolve();
            }
            return ipcRenderer.invoke('ef:storage-set', { easyFoldersPrompts: items.easyFoldersPrompts });
        },
        storageRemove: () => Promise.resolve(),
        sendRuntimeMessage: () => Promise.resolve(null),
        onStorageChanged: () => () => {},
        onRuntimeMessage: () => () => {}
    });
}
