'use strict';

// Host-side Electron adapter providing Chrome-compatible storage, messaging,
// asset URLs, native backup dialogs, and Trusted Types support for Easy Folders.
// Executed inside an isolated wrapper closure alongside ported content.js.

const efTrustedPolicy = (() => {
    if (typeof window.trustedTypes !== 'undefined' && typeof window.trustedTypes.createPolicy === 'function') {
        try {
            return window.trustedTypes.createPolicy('easyfolders-desktop', {
                createHTML: (html) => html
            });
        } catch {
            return null;
        }
    }
    return null;
})();

function efHtml(html) {
    const str = String(html ?? '');
    return efTrustedPolicy ? efTrustedPolicy.createHTML(str) : str;
}

const efBridge = window.__efDesktopBridge;

const efRuntimeListeners = new Set();
const efStorageListeners = new Set();

if (efBridge) {
    efBridge.onRuntimeMessage((message) => {
        for (const listener of efRuntimeListeners) {
            try {
                listener(message, { id: 'easy-folders-desktop' }, () => {});
            } catch (err) {
                console.warn('[Gemini with Easy Folders] onMessage listener error:', err);
            }
        }
    });

    efBridge.onStorageChanged((changes, areaName) => {
        for (const listener of efStorageListeners) {
            try {
                listener(changes, areaName || 'local');
            } catch (err) {
                console.warn('[Gemini with Easy Folders] storage.onChanged listener error:', err);
            }
        }
    });
}

const chrome = {
    runtime: {
        id: 'easy-folders-desktop',
        lastError: null,
        getManifest() {
            return {
                version: (efBridge && efBridge.extensionVersion) || '2.1.0',
                desktopVersion: (efBridge && efBridge.appVersion) || '0.2.0'
            };
        },
        getURL(relPath) {
            const clean = String(relPath || '').replace(/^\/+/, '');
            if (efBridge && efBridge.assets && efBridge.assets[clean]) {
                return efBridge.assets[clean];
            }
            return '';
        },
        sendMessage(message, callback) {
            if (!efBridge) {
                if (typeof callback === 'function') {
                    chrome.runtime.lastError = { message: 'Desktop bridge unavailable' };
                    try { callback(undefined); } finally { chrome.runtime.lastError = null; }
                }
                return;
            }
            efBridge.sendRuntimeMessage(message).then((response) => {
                if (typeof callback === 'function') {
                    chrome.runtime.lastError = null;
                    try { callback(response); } finally { chrome.runtime.lastError = null; }
                }
            }).catch((err) => {
                if (typeof callback === 'function') {
                    chrome.runtime.lastError = { message: String(err && err.message ? err.message : err) };
                    try { callback(undefined); } finally { chrome.runtime.lastError = null; }
                }
            });
        },
        onMessage: {
            addListener(fn) {
                if (typeof fn === 'function') efRuntimeListeners.add(fn);
            },
            removeListener(fn) {
                efRuntimeListeners.delete(fn);
            }
        }
    },
    storage: {
        local: {
            get(keys, callback) {
                if (!efBridge) {
                    if (typeof callback === 'function') callback({});
                    return Promise.resolve({});
                }
                return efBridge.storageGet(keys).then((res) => {
                    if (typeof callback === 'function') {
                        chrome.runtime.lastError = null;
                        try { callback(res || {}); } finally { chrome.runtime.lastError = null; }
                    }
                    return res || {};
                }).catch((err) => {
                    if (typeof callback === 'function') {
                        chrome.runtime.lastError = { message: String(err && err.message ? err.message : err) };
                        try { callback({}); } finally { chrome.runtime.lastError = null; }
                    }
                    return {};
                });
            },
            set(items, callback) {
                if (!efBridge) {
                    if (typeof callback === 'function') callback();
                    return Promise.resolve();
                }
                return efBridge.storageSet(items).then(() => {
                    if (typeof callback === 'function') {
                        chrome.runtime.lastError = null;
                        try { callback(); } finally { chrome.runtime.lastError = null; }
                    }
                }).catch((err) => {
                    if (typeof callback === 'function') {
                        chrome.runtime.lastError = { message: String(err && err.message ? err.message : err) };
                        try { callback(); } finally { chrome.runtime.lastError = null; }
                    }
                });
            },
            remove(keys, callback) {
                if (!efBridge) {
                    if (typeof callback === 'function') callback();
                    return Promise.resolve();
                }
                return efBridge.storageRemove(keys).then(() => {
                    if (typeof callback === 'function') {
                        chrome.runtime.lastError = null;
                        try { callback(); } finally { chrome.runtime.lastError = null; }
                    }
                }).catch((err) => {
                    if (typeof callback === 'function') {
                        chrome.runtime.lastError = { message: String(err && err.message ? err.message : err) };
                        try { callback(); } finally { chrome.runtime.lastError = null; }
                    }
                });
            }
        },
        onChanged: {
            addListener(fn) {
                if (typeof fn === 'function') efStorageListeners.add(fn);
            },
            removeListener(fn) {
                efStorageListeners.delete(fn);
            }
        }
    }
};

async function efDesktopImportJson() {
    if (!efBridge || typeof efBridge.importBackupFile !== 'function') {
        return null;
    }
    return efBridge.importBackupFile();
}

function efDesktopOpenAccountWindow() {
    if (efBridge && typeof efBridge.openAccountWindow === 'function') {
        return efBridge.openAccountWindow();
    }
    return Promise.resolve({ ok: false });
}
