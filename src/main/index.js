'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');

const { DesktopStorage } = require('./storage');
const { EasyFoldersSyncService } = require('./sync-service');
const { EasyFoldersInjector, isGeminiPageUrl, isPromptLodgeUrl } = require('./injector');
const { NotebookLookupManager } = require('./notebook-lookup');
const { exportBackupFile, importBackupFile } = require('./backup');
const { setupAutoUpdater } = require('./updater');
const { attachHeartbeatMonitor } = require('./heartbeat');
const { migrateLegacyUserData } = require('./user-data-migration');

const APP_DISPLAY_NAME = 'Gemini with Easy Folders';
const GEMINI_URL = 'https://gemini.google.com';
const SESSION_PARTITION = 'persist:ef-desktop';
const GEMINI_PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'gemini-preload.js');
const ACCOUNT_PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'account-preload.js');
const PROMPTLODGE_PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'promptlodge-preload.js');
const ACCOUNT_HTML_PATH = path.join(__dirname, '..', 'account', 'account.html');
const ACCOUNT_FILE_URL = pathToFileURL(ACCOUNT_HTML_PATH).toString();
const ICON_PATH = path.join(__dirname, '..', '..', 'assets', 'icon.png');

const IN_APP_HOSTS = new Set([
    'gemini.google.com',
    'accounts.google.com',
    'accounts.youtube.com',
    'myaccount.google.com',
    'ogs.google.com',
    'gds.google.com',
    'consent.google.com'
]);

function isAllowedInAppUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        if (IN_APP_HOSTS.has(host) || host.endsWith('.gemini.google.com')) {
            return true;
        }
        if ((host === 'www.google.com' || host === 'google.com') && parsed.pathname.startsWith('/sorry')) {
            return true;
        }
        return false;
    } catch {
        return false;
    }
}

function openExternalSafely(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            void shell.openExternal(parsed.toString());
        }
    } catch {
        // Ignore invalid URLs
    }
}

function isAccountPageUrl(rawUrl) {
    return typeof rawUrl === 'string' && rawUrl.startsWith(ACCOUNT_FILE_URL);
}

let mainWindow = null;
let accountWindow = null;
let promptLodgeWindow = null;
let storage = null;
let syncService = null;
let injector = null;
let lookupManager = null;
let updater = null;

function broadcastRuntimeMessage(message, excludeWebContentsId = null) {
    for (const win of BrowserWindow.getAllWindows()) {
        if (win.isDestroyed()) continue;
        const wc = win.webContents;
        if (!wc || wc.isDestroyed()) continue;
        if (excludeWebContentsId !== null && wc.id === excludeWebContentsId) continue;
        const url = wc.getURL();
        if (isGeminiPageUrl(url) || isAccountPageUrl(url)) {
            wc.send('ef:runtime-message', message);
        }
    }
}

function broadcastStorageChanges(changes, areaName) {
    for (const win of BrowserWindow.getAllWindows()) {
        if (win.isDestroyed()) continue;
        const wc = win.webContents;
        if (!wc || wc.isDestroyed()) continue;
        const url = wc.getURL();
        if (isGeminiPageUrl(url)) {
            wc.send('ef:storage-changed', changes, areaName);
        }
    }
}

function loadWindowBounds() {
    try {
        const saved = storage.get(['efDesktopWindowBounds']).efDesktopWindowBounds;
        if (saved && typeof saved === 'object' && Number.isFinite(saved.width) && Number.isFinite(saved.height)) {
            return {
                width: Math.max(900, Math.min(3840, saved.width)),
                height: Math.max(620, Math.min(2160, saved.height)),
                x: Number.isFinite(saved.x) ? saved.x : undefined,
                y: Number.isFinite(saved.y) ? saved.y : undefined
            };
        }
    } catch {
        // Fallback to default bounds
    }
    return { width: 1360, height: 900 };
}

function saveWindowBounds(win) {
    if (!win || win.isDestroyed() || win.isMaximized() || win.isMinimized()) return;
    try {
        const bounds = win.getBounds();
        storage.set({ efDesktopWindowBounds: bounds }, { skipSyncMark: true });
    } catch {
        // Ignore bounds write error
    }
}

function openAccountWindow() {
    if (accountWindow && !accountWindow.isDestroyed()) {
        if (accountWindow.isMinimized()) accountWindow.restore();
        accountWindow.focus();
        return accountWindow;
    }

    accountWindow = new BrowserWindow({
        width: 620,
        height: 760,
        minWidth: 460,
        minHeight: 560,
        title: `${APP_DISPLAY_NAME} — Pro Account & Cloud Sync`,
        icon: ICON_PATH,
        backgroundColor: '#0f172a',
        parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
        webPreferences: {
            preload: ACCOUNT_PRELOAD_PATH,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    });

    accountWindow.setMenuBarVisibility(false);
    accountWindow.webContents.setWindowOpenHandler(({ url }) => {
        openExternalSafely(url);
        return { action: 'deny' };
    });
    accountWindow.on('closed', () => {
        accountWindow = null;
    });

    void accountWindow.loadFile(ACCOUNT_HTML_PATH);
    return accountWindow;
}

function openPromptLodgeWindow(targetUrl = 'https://www.promptlodge.online') {
    if (promptLodgeWindow && !promptLodgeWindow.isDestroyed()) {
        if (promptLodgeWindow.isMinimized()) promptLodgeWindow.restore();
        promptLodgeWindow.focus();
        if (isPromptLodgeUrl(targetUrl)) {
            void promptLodgeWindow.loadURL(targetUrl);
        }
        return promptLodgeWindow;
    }

    promptLodgeWindow = new BrowserWindow({
        width: 1180,
        height: 820,
        minWidth: 800,
        minHeight: 580,
        title: `PromptLodge — Import Prompts to ${APP_DISPLAY_NAME}`,
        icon: ICON_PATH,
        backgroundColor: '#111827',
        webPreferences: {
            preload: PROMPTLODGE_PRELOAD_PATH,
            partition: SESSION_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    });

    injector.attachToPromptLodgeWindow(promptLodgeWindow);
    promptLodgeWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (isPromptLodgeUrl(url)) {
            void promptLodgeWindow.loadURL(url);
            return { action: 'deny' };
        }
        openExternalSafely(url);
        return { action: 'deny' };
    });
    promptLodgeWindow.on('closed', () => {
        promptLodgeWindow = null;
    });

    void promptLodgeWindow.loadURL(isPromptLodgeUrl(targetUrl) ? targetUrl : 'https://www.promptlodge.online');
    return promptLodgeWindow;
}

function showAboutDialog() {
    if (process.platform === 'darwin') {
        app.showAboutPanel();
        return;
    }
    void dialog.showMessageBox(mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined, {
        type: 'info',
        icon: ICON_PATH,
        title: `About ${APP_DISPLAY_NAME}`,
        message: `${APP_DISPLAY_NAME} v${app.getVersion()}`,
        detail: [
            'Standalone desktop app for Google Gemini with Easy Folders organization, Prompt Manager, Notebooks integration, and Pro Cloud Sync.',
            '',
            'Copyright (c) 2026 Joseph "Jay" Cavallaro Jr. / Cavallaro Services LLC',
            'https://www.easyfolders.online/desktop.html'
        ].join('\n')
    });
}

function createApplicationMenu() {
    const isMac = process.platform === 'darwin';
    const template = [
        ...(isMac ? [{
            label: APP_DISPLAY_NAME,
            submenu: [
                { role: 'about' },
                { type: 'separator' },
                {
                    label: 'Pro Account & Cloud Sync...',
                    accelerator: 'CmdOrCtrl+,',
                    click: () => openAccountWindow()
                },
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' }
            ]
        }] : []),
        {
            label: 'File',
            submenu: [
                {
                    label: 'Pro Account & Cloud Sync...',
                    accelerator: isMac ? undefined : 'Ctrl+Shift+A',
                    click: () => openAccountWindow()
                },
                {
                    label: 'Sync Now',
                    accelerator: 'CmdOrCtrl+Shift+S',
                    click: () => {
                        if (syncService) {
                            void syncService.handleRuntimeMessage({ type: 'efSyncNow' });
                        }
                    }
                },
                { type: 'separator' },
                {
                    label: 'Reload Gemini',
                    accelerator: 'CmdOrCtrl+R',
                    click: () => {
                        if (mainWindow && !mainWindow.isDestroyed()) {
                            mainWindow.webContents.reload();
                        }
                    }
                },
                { type: 'separator' },
                isMac ? { role: 'close' } : { role: 'quit' }
            ]
        },
        {
            label: 'Edit',
            submenu: [
                { role: 'undo' },
                { role: 'redo' },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'selectAll' }
            ]
        },
        {
            label: 'View',
            submenu: [
                { role: 'resetZoom' },
                { role: 'zoomIn' },
                { role: 'zoomOut' },
                { type: 'separator' },
                { role: 'togglefullscreen' },
                { role: 'toggleDevTools' }
            ]
        },
        {
            label: 'Help',
            submenu: [
                {
                    label: `${APP_DISPLAY_NAME} Website`,
                    click: () => openExternalSafely('https://www.easyfolders.online/desktop.html')
                },
                {
                    label: 'Browse PromptLodge...',
                    click: () => openPromptLodgeWindow()
                },
                { type: 'separator' },
                {
                    label: 'Check for Updates...',
                    click: () => {
                        if (updater) void updater.checkManually();
                    }
                },
                {
                    label: `About ${APP_DISPLAY_NAME}`,
                    click: () => showAboutDialog()
                }
            ]
        }
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers() {
    ipcMain.on('ef:get-bootstrap', (event) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (!isGeminiPageUrl(senderUrl)) {
            event.returnValue = null;
            return;
        }
        event.returnValue = injector.getBootstrapData();
    });

    ipcMain.handle('ef:storage-get', (event, keys) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (isPromptLodgeUrl(senderUrl)) {
            return storage.get(['easyFoldersPrompts']);
        }
        if (!isGeminiPageUrl(senderUrl) && !isAccountPageUrl(senderUrl)) {
            throw new Error('Unauthorized storage access');
        }
        return storage.get(keys);
    });

    ipcMain.handle('ef:storage-set', (event, items) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (isPromptLodgeUrl(senderUrl)) {
            if (items && Object.prototype.hasOwnProperty.call(items, 'easyFoldersPrompts')) {
                storage.set({ easyFoldersPrompts: items.easyFoldersPrompts });
            }
            return { ok: true };
        }
        if (!isGeminiPageUrl(senderUrl) && !isAccountPageUrl(senderUrl)) {
            throw new Error('Unauthorized storage write');
        }
        storage.set(items);
        return { ok: true };
    });

    ipcMain.handle('ef:storage-remove', (event, keys) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (!isGeminiPageUrl(senderUrl) && !isAccountPageUrl(senderUrl)) {
            throw new Error('Unauthorized storage remove');
        }
        storage.remove(keys);
        return { ok: true };
    });

    ipcMain.handle('ef:runtime-message', async (event, message) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (!isGeminiPageUrl(senderUrl) && !isAccountPageUrl(senderUrl)) {
            throw new Error('Unauthorized runtime message');
        }
        const sender = {
            webContentsId: event.sender.id,
            url: senderUrl
        };

        if (message && message.type === 'downloadFile') {
            return exportBackupFile(mainWindow, {
                dataUrl: message.dataUrl,
                filename: message.filename
            });
        }

        const lookupResult = await lookupManager.handleMessage(message, sender);
        if (lookupResult !== undefined) {
            return lookupResult;
        }

        const syncResult = await syncService.handleRuntimeMessage(message, sender);
        if (syncResult !== undefined) {
            return syncResult;
        }

        return null;
    });

    ipcMain.handle('ef:export-backup', (event, payload) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (!isGeminiPageUrl(senderUrl)) throw new Error('Unauthorized');
        return exportBackupFile(mainWindow, payload || {});
    });

    ipcMain.handle('ef:import-backup', (event) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (!isGeminiPageUrl(senderUrl)) throw new Error('Unauthorized');
        return importBackupFile(mainWindow);
    });

    ipcMain.handle('ef:open-account-window', (event) => {
        const senderUrl = event.senderFrame?.url || event.sender.getURL() || '';
        if (!isGeminiPageUrl(senderUrl) && !isAccountPageUrl(senderUrl)) throw new Error('Unauthorized');
        openAccountWindow();
        return { ok: true };
    });

    ipcMain.handle('ef:open-external', (_event, rawUrl) => {
        openExternalSafely(rawUrl);
        return { ok: true };
    });
}

function createMainWindow() {
    const bounds = loadWindowBounds();

    mainWindow = new BrowserWindow({
        ...bounds,
        minWidth: 900,
        minHeight: 620,
        title: APP_DISPLAY_NAME,
        icon: ICON_PATH,
        backgroundColor: '#131314',
        show: true,
        webPreferences: {
            preload: GEMINI_PRELOAD_PATH,
            partition: SESSION_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: true
        }
    });

    injector.attachToGeminiWindow(mainWindow);
    attachHeartbeatMonitor(mainWindow, { appVersion: app.getVersion() });

    mainWindow.webContents.on('context-menu', (_event, params) => {
        const menuTemplate = [];
        if (params.isEditable) {
            menuTemplate.push(
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { type: 'separator' },
                { role: 'selectAll' }
            );
        } else if (params.selectionText) {
            menuTemplate.push({ role: 'copy' });
        }
        if (menuTemplate.length > 0) {
            menuTemplate.push({ type: 'separator' });
        }
        menuTemplate.push(
            { label: 'Pro Account & Cloud Sync...', click: () => openAccountWindow() },
            { label: 'Reload Gemini', click: () => mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.reload() }
        );
        Menu.buildFromTemplate(menuTemplate).popup({ window: mainWindow });
    });

    // Keep Electron's honest default User-Agent (never spoof Chrome UA).
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (isPromptLodgeUrl(url)) {
            openPromptLodgeWindow(url);
            return { action: 'deny' };
        }
        if (isAllowedInAppUrl(url)) {
            void mainWindow.loadURL(url);
            return { action: 'deny' };
        }
        openExternalSafely(url);
        return { action: 'deny' };
    });

    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (isPromptLodgeUrl(url)) {
            event.preventDefault();
            openPromptLodgeWindow(url);
            return;
        }
        if (!isAllowedInAppUrl(url)) {
            event.preventDefault();
            openExternalSafely(url);
        }
    });

    let boundsTimer = null;
    const scheduleBoundsSave = () => {
        if (boundsTimer) clearTimeout(boundsTimer);
        boundsTimer = setTimeout(() => saveWindowBounds(mainWindow), 400);
        if (boundsTimer.unref) boundsTimer.unref();
    };
    mainWindow.on('resize', scheduleBoundsSave);
    mainWindow.on('move', scheduleBoundsSave);

    mainWindow.on('focus', () => {
        if (syncService) {
            void syncService.handleRuntimeMessage({ type: 'efSyncPullIfNeeded', force: false });
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    mainWindow.on('page-title-updated', (event) => {
        event.preventDefault();
    });

    void mainWindow.loadURL(GEMINI_URL);
    return mainWindow;
}

try {
    migrateLegacyUserData({
        appDataDir: app.getPath('appData'),
        userDataDir: app.getPath('userData')
    });
} catch (err) {
    console.warn('[Gemini with Easy Folders] Legacy userData migration skipped:', err && err.message ? err.message : err);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });

    app.whenReady().then(() => {
        app.setAboutPanelOptions({
            applicationName: APP_DISPLAY_NAME,
            applicationVersion: app.getVersion(),
            copyright: 'Copyright (c) 2026 Joseph "Jay" Cavallaro Jr. / Cavallaro Services LLC',
            credits: 'Standalone desktop wrapper for Google Gemini with Easy Folders organization, Prompt Manager, Notebooks integration, and Pro Cloud Sync.',
            website: 'https://www.easyfolders.online/desktop.html',
            iconPath: ICON_PATH
        });
        storage = new DesktopStorage();
        storage.ensureLoaded();
        storage.onChanged((changes, areaName) => {
            broadcastStorageChanges(changes, areaName);
        });

        injector = new EasyFoldersInjector({ appVersion: app.getVersion() });
        syncService = new EasyFoldersSyncService({
            storage,
            broadcastMessage: broadcastRuntimeMessage
        });
        lookupManager = new NotebookLookupManager({
            sessionPartition: SESSION_PARTITION,
            preloadPath: GEMINI_PRELOAD_PATH,
            attachInjector: (win) => injector.attachToGeminiWindow(win),
            broadcastMessage: broadcastRuntimeMessage
        });

        registerIpcHandlers();
        createApplicationMenu();
        createMainWindow();
        updater = setupAutoUpdater(() => mainWindow);

        // Refresh Pro account profile silently on startup if signed in
        void syncService.handleAuthRefreshMe().then(() => {
            void syncService.runSyncCycle({ reason: 'startup', forcePull: false });
        });

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                createMainWindow();
            }
        });
    });

    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') {
            app.quit();
        }
    });
}
