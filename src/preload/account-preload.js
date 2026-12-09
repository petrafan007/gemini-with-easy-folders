'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('efAccountApi', {
    sendRuntimeMessage: (message) => ipcRenderer.invoke('ef:runtime-message', message),
    openExternal: (url) => ipcRenderer.invoke('ef:open-external', url),
    onRuntimeMessage: (listener) => {
        if (typeof listener !== 'function') return () => {};
        const handler = (_event, msg) => listener(msg);
        ipcRenderer.on('ef:runtime-message', handler);
        return () => ipcRenderer.removeListener('ef:runtime-message', handler);
    }
});
