'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const INJECT_DIR = path.join(ROOT_DIR, 'src', 'inject');
const ASSETS_DIR = path.join(ROOT_DIR, 'assets');

function loadDataUri(filePath, mimeType) {
    const buf = fs.readFileSync(filePath);
    return `data:${mimeType};base64,${buf.toString('base64')}`;
}

function isGeminiPageUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        return host === 'gemini.google.com' || host.endsWith('.gemini.google.com');
    } catch {
        return false;
    }
}

function isPromptLodgeUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
        const host = parsed.hostname.toLowerCase();
        return host === 'promptlodge.online' || host.endsWith('.promptlodge.online');
    } catch {
        return false;
    }
}

/**
 * Host-side Electron injector that delivers Easy Folders CSS and ported scripts
 * via webContents.insertCSS and webContents.executeJavaScript (no <script> DOM injection).
 */
class EasyFoldersInjector {
    constructor({ appVersion }) {
        this.appVersion = appVersion;
        this.stylesCss = fs.readFileSync(path.join(INJECT_DIR, 'styles.css'), 'utf8');
        this.adapterJs = fs.readFileSync(path.join(INJECT_DIR, 'desktop-adapter.js'), 'utf8');
        this.contentJs = fs.readFileSync(path.join(INJECT_DIR, 'content.js'), 'utf8');
        this.promptLodgeMainJs = fs.readFileSync(path.join(INJECT_DIR, 'promptlodge_main.js'), 'utf8');
        this.promptLodgeIsolatedJs = fs.readFileSync(path.join(INJECT_DIR, 'promptlodge_isolated.js'), 'utf8');

        this.assets = {
            'image/Easy_Folders.png': loadDataUri(path.join(ASSETS_DIR, 'image', 'Easy_Folders.png'), 'image/png'),
            'image/header_logo.png': loadDataUri(path.join(ASSETS_DIR, 'image', 'header_logo.png'), 'image/png'),
            'image/header_logo_dark.png': loadDataUri(path.join(ASSETS_DIR, 'image', 'header_logo_dark.png'), 'image/png'),
            'icons/icon16.png': loadDataUri(path.join(ASSETS_DIR, 'icons', 'icon16.png'), 'image/png'),
            'icons/icon48.png': loadDataUri(path.join(ASSETS_DIR, 'icons', 'icon48.png'), 'image/png'),
            'icons/icon128.png': loadDataUri(path.join(ASSETS_DIR, 'icons', 'icon128.png'), 'image/png')
        };

        this.bundledGeminiScript = [
            '(function () {',
            '  if (!window.__efDesktopBridge || window.EasyFoldersLoaded) return;',
            this.adapterJs,
            this.contentJs,
            '})();'
        ].join('\n');

        this.bundledPromptLodgeScript = [
            '(function () {',
            '  if (!window.__efDesktopBridge || window.__efPromptLodgeInjected) return;',
            '  window.__efPromptLodgeInjected = true;',
            this.adapterJs,
            this.promptLodgeMainJs,
            this.promptLodgeIsolatedJs,
            '})();'
        ].join('\n');
    }

    getBootstrapData() {
        return {
            appVersion: this.appVersion,
            extensionVersion: '2.1.0',
            assets: this.assets
        };
    }

    async injectGeminiIntoWebContents(webContents) {
        if (!webContents || webContents.isDestroyed()) return;
        const currentUrl = webContents.getURL();
        if (!isGeminiPageUrl(currentUrl)) return;

        try {
            await webContents.insertCSS(this.stylesCss);
            await webContents.executeJavaScript(this.bundledGeminiScript, false);
        } catch (err) {
            console.warn('[Gemini with Easy Folders] Host injection failed on Gemini:', err && err.message ? err.message : err);
        }
    }

    async injectPromptLodgeIntoWebContents(webContents) {
        if (!webContents || webContents.isDestroyed()) return;
        const currentUrl = webContents.getURL();
        if (!isPromptLodgeUrl(currentUrl)) return;

        try {
            await webContents.executeJavaScript(this.bundledPromptLodgeScript, false);
        } catch (err) {
            console.warn('[Gemini with Easy Folders] PromptLodge injection failed:', err && err.message ? err.message : err);
        }
    }

    attachToGeminiWindow(win) {
        if (!win || win.isDestroyed()) return;
        const wc = win.webContents;
        wc.on('did-finish-load', () => {
            void this.injectGeminiIntoWebContents(wc);
        });
    }

    attachToPromptLodgeWindow(win) {
        if (!win || win.isDestroyed()) return;
        const wc = win.webContents;
        wc.on('did-finish-load', () => {
            void this.injectPromptLodgeIntoWebContents(wc);
        });
    }
}

module.exports = {
    EasyFoldersInjector,
    isGeminiPageUrl,
    isPromptLodgeUrl
};
