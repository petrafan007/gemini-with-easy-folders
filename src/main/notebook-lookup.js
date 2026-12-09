'use strict';

const path = require('node:path');
const { BrowserWindow } = require('electron');

const LOOKUP_HARD_TIMEOUT_MS = 180000;

function looksLikeCaptchaOrVerificationPage(url = '', title = '') {
    const u = String(url).toLowerCase();
    const t = String(title).toLowerCase();
    if (u.includes('gemini.google.com/app') && !u.includes('/sorry/')) {
        return false;
    }
    return u.includes('/sorry/') ||
        u.includes('sorry') ||
        u.includes('captcha') ||
        t.includes('captcha') ||
        t.includes('unusual traffic') ||
        (t.includes('verify') && t.includes('human')) ||
        t.includes('before you continue');
}

/**
 * Manages hidden background BrowserWindows used to resolve synthetic Gemini Notebook
 * conversation URLs (`#ef-nb-chat=...`) into real `/app/<id>` URLs.
 */
class NotebookLookupManager {
    constructor({ sessionPartition, preloadPath, attachInjector, broadcastMessage }) {
        this.sessionPartition = sessionPartition;
        this.preloadPath = preloadPath;
        this.attachInjector = attachInjector;
        this.broadcastMessage = broadcastMessage;
        this.pendingLookups = new Map();
        this.lookupCreationPaused = false;
    }

    getPendingLookupTokenByWebContentsId(webContentsId) {
        if (!webContentsId) return null;
        for (const [token, pending] of this.pendingLookups.entries()) {
            if (pending.webContentsId === webContentsId) return token;
        }
        return null;
    }

    closeWindowQuietly(win) {
        if (!win || win.isDestroyed()) return;
        try {
            win.close();
        } catch {
            // Ignore cleanup failure
        }
    }

    resolveNotebookConversation(notebookId, title) {
        if (!notebookId || !title) {
            return Promise.resolve({ url: null, error: 'missing-args' });
        }
        if (this.lookupCreationPaused) {
            return Promise.resolve({ url: null, error: 'lookup-paused' });
        }

        const token = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const url = `https://gemini.google.com/notebook/${encodeURIComponent(notebookId)}#easyFoldersNotebookLookup=${encodeURIComponent(token)}&title=${encodeURIComponent(title)}`;

        return new Promise((resolve) => {
            const lookupWin = new BrowserWindow({
                width: 960,
                height: 760,
                show: false,
                title: 'Gemini with Easy Folders — Resolving Notebook Chat',
                icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
                webPreferences: {
                    preload: this.preloadPath,
                    partition: this.sessionPartition,
                    contextIsolation: true,
                    nodeIntegration: false,
                    sandbox: true
                }
            });

            if (this.attachInjector) {
                this.attachInjector(lookupWin);
            }

            const webContentsId = lookupWin.webContents.id;

            const timeoutId = setTimeout(() => {
                const pending = this.pendingLookups.get(token);
                if (!pending) return;
                this.pendingLookups.delete(token);
                this.closeWindowQuietly(pending.window);
                pending.resolve({ token, url: null, error: 'lookup-timeout' });
            }, LOOKUP_HARD_TIMEOUT_MS);

            this.pendingLookups.set(token, {
                kind: 'notebook',
                window: lookupWin,
                webContentsId,
                resolve,
                timeoutId,
                attentionNotified: false
            });

            lookupWin.webContents.on('did-navigate', (_event, navUrl) => {
                const pageTitle = lookupWin.isDestroyed() ? '' : lookupWin.getTitle();
                if (looksLikeCaptchaOrVerificationPage(navUrl, pageTitle)) {
                    this.notifyNeedsAttention(token, { reason: 'captcha-page-detected', url: navUrl, title: pageTitle });
                }
            });

            lookupWin.on('closed', () => {
                const pending = this.pendingLookups.get(token);
                if (!pending) return;
                this.pendingLookups.delete(token);
                clearTimeout(pending.timeoutId);
                pending.resolve({ token, url: null, error: 'lookup-window-closed' });
            });

            void lookupWin.loadURL(url);
        });
    }

    finishNotebookConversationLookup(message, sender = {}) {
        const token = message && message.token;
        if (!token || !this.pendingLookups.has(token)) return { success: true };

        const pending = this.pendingLookups.get(token);
        this.pendingLookups.delete(token);
        clearTimeout(pending.timeoutId);

        this.closeWindowQuietly(pending.window);
        pending.resolve({
            token,
            url: message.url || null,
            error: message.error || null
        });
        return { success: true };
    }

    notifyNeedsAttention(token, details = {}) {
        const resolvedToken = token || this.getPendingLookupTokenByWebContentsId(details.senderWebContentsId);
        const pending = resolvedToken ? this.pendingLookups.get(resolvedToken) : null;
        if (!pending || pending.attentionNotified) return;

        pending.attentionNotified = true;
        if (pending.window && !pending.window.isDestroyed()) {
            pending.window.show();
            pending.window.focus();
        }

        this.broadcastMessage({
            type: 'captchaRequiresAttention',
            token: resolvedToken || null,
            lookupKind: pending.kind || null,
            reason: details.reason || 'captcha-or-stalled-lookup',
            url: details.url || null,
            title: details.title || null
        });
    }

    cancelAllPendingLookups() {
        for (const [token, pending] of this.pendingLookups.entries()) {
            clearTimeout(pending.timeoutId);
            this.closeWindowQuietly(pending.window);
            pending.resolve({ token, url: null, error: 'lookup-cancelled' });
        }
        this.pendingLookups.clear();
    }

    cancelAllPendingLookupsExceptToken(keepToken, errorCode = 'lookup-cancelled') {
        const keep = keepToken || null;
        for (const [token, pending] of this.pendingLookups.entries()) {
            if (keep && token === keep) continue;
            this.pendingLookups.delete(token);
            clearTimeout(pending.timeoutId);
            this.closeWindowQuietly(pending.window);
            pending.resolve({ token, url: null, error: errorCode });
        }
    }

    cancelPendingLookupByToken(token, errorCode = 'lookup-cancelled') {
        if (!token || !this.pendingLookups.has(token)) return false;
        const pending = this.pendingLookups.get(token);
        this.pendingLookups.delete(token);
        clearTimeout(pending.timeoutId);
        this.closeWindowQuietly(pending.window);
        pending.resolve({ token, url: null, error: errorCode });
        return true;
    }

    closeAllLookupWindowsExcept(keepWebContentsId) {
        let closedCount = 0;
        for (const [token, pending] of this.pendingLookups.entries()) {
            if (pending.webContentsId === keepWebContentsId) continue;
            this.pendingLookups.delete(token);
            clearTimeout(pending.timeoutId);
            this.closeWindowQuietly(pending.window);
            pending.resolve({ token, url: null, error: 'lookup-cancelled-for-resume' });
            closedCount += 1;
        }
        return closedCount;
    }

    async handleMessage(message, sender = {}) {
        switch (message.type) {
            case 'resolveNotebookConversationInLookupTab':
                return this.resolveNotebookConversation(message.notebookId, message.title);
            case 'notebookConversationLookupResult':
                return this.finishNotebookConversationLookup(message, sender);
            case 'captchaDetected':
                this.notifyNeedsAttention(message.token, {
                    reason: message.reason || 'captcha-detected',
                    senderWebContentsId: sender.webContentsId
                });
                return { success: true };
            case 'cancelGemLookups':
                this.cancelAllPendingLookups();
                return { success: true };
            case 'cancelGemLookupByToken':
                this.cancelPendingLookupByToken(message.token, 'lookup-cancelled');
                return { success: true };
            case 'pauseGemLookups':
                this.lookupCreationPaused = true;
                this.cancelAllPendingLookupsExceptToken(message.token, 'lookup-paused-captcha');
                return { success: true };
            case 'resumeGemLookups':
                this.lookupCreationPaused = false;
                return { success: true };
            case 'closeAllTabsExceptSender': {
                const closedCount = this.closeAllLookupWindowsExcept(sender.webContentsId);
                return { success: true, closedCount };
            }
            default:
                return undefined;
        }
    }
}

module.exports = { NotebookLookupManager };
