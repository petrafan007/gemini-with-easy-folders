'use strict';

const path = require('node:path');
const { app, BrowserWindow, Menu, shell } = require('electron');

const GEMINI_URL = 'https://gemini.google.com';
const SESSION_PARTITION = 'persist:ef-desktop';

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
        // Ignore malformed external URLs
    }
}

let mainWindow = null;

function createApplicationMenu() {
    const template = [
        {
            label: 'File',
            submenu: [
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
                { role: 'quit' }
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
        }
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
    mainWindow = new BrowserWindow({
        width: 1360,
        height: 900,
        minWidth: 900,
        minHeight: 620,
        title: 'Easy Folders Desktop',
        icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
        backgroundColor: '#131314',
        show: true,
        webPreferences: {
            preload: path.join(__dirname, '..', 'preload', 'gemini-preload.js'),
            partition: SESSION_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: true
        }
    });

    // Keep Electron's honest default User-Agent (never spoof Chrome UA).
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (isAllowedInAppUrl(url)) {
            mainWindow.loadURL(url);
            return { action: 'deny' };
        }
        openExternalSafely(url);
        return { action: 'deny' };
    });

    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (!isAllowedInAppUrl(url)) {
            event.preventDefault();
            openExternalSafely(url);
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    void mainWindow.loadURL(GEMINI_URL);
    return mainWindow;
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
        createApplicationMenu();
        createMainWindow();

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
