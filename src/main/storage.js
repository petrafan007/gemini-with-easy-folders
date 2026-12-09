'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { app } = require('electron');

const DEFAULT_SETTINGS = { theme: 'system', sidebarPosition: 'left' };

/**
 * Atomic JSON-backed local storage matching chrome.storage.local semantics,
 * plus ephemeral in-memory session storage for reload-spanning macros.
 */
class DesktopStorage {
    constructor(storageFilePath = null) {
        this.storageFilePath = storageFilePath;
        this.data = null;
        this.sessionMap = new Map();
        this.listeners = new Set();
    }

    getFilePath() {
        if (!this.storageFilePath) {
            this.storageFilePath = path.join(app.getPath('userData'), 'ef-storage.json');
        }
        return this.storageFilePath;
    }

    ensureLoaded() {
        if (this.data !== null) return;
        const filePath = this.getFilePath();
        let parsed = {};
        try {
            if (fs.existsSync(filePath)) {
                const raw = fs.readFileSync(filePath, 'utf8');
                const obj = raw ? JSON.parse(raw) : {};
                if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                    parsed = obj;
                }
            }
        } catch (err) {
            console.warn('[Gemini with Easy Folders] Failed to read storage file, initializing clean store:', err.message);
            parsed = {};
        }

        let mutated = false;
        if (parsed.folders === undefined) {
            parsed.folders = [];
            mutated = true;
        }
        if (parsed.settings === undefined) {
            parsed.settings = { ...DEFAULT_SETTINGS };
            mutated = true;
        }
        if (!parsed.efSyncDeviceId || typeof parsed.efSyncDeviceId !== 'string') {
            parsed.efSyncDeviceId = crypto.randomUUID();
            mutated = true;
        }

        this.data = parsed;
        if (mutated) {
            this.persist();
        }
    }

    persist() {
        const filePath = this.getFilePath();
        const dir = path.dirname(filePath);
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
        const payload = JSON.stringify(this.data, null, 2);
        fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
        fs.renameSync(tmpPath, filePath);
    }

    /**
     * Subscribe to storage key changes. Listener receives `(changes, 'local', meta)`.
     */
    onChanged(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    emitChanges(changes, meta = {}) {
        if (!changes || Object.keys(changes).length === 0) return;
        for (const listener of this.listeners) {
            try {
                listener(changes, 'local', meta);
            } catch (err) {
                console.warn('[Gemini with Easy Folders] Storage listener error:', err);
            }
        }
    }

    get(keys) {
        this.ensureLoaded();
        if (keys === null || keys === undefined) {
            return structuredClone(this.data);
        }
        const out = {};
        if (typeof keys === 'string') {
            if (Object.prototype.hasOwnProperty.call(this.data, keys)) {
                out[keys] = structuredClone(this.data[keys]);
            }
            return out;
        }
        if (Array.isArray(keys)) {
            for (const key of keys) {
                if (Object.prototype.hasOwnProperty.call(this.data, key)) {
                    out[key] = structuredClone(this.data[key]);
                }
            }
            return out;
        }
        if (typeof keys === 'object') {
            for (const [key, fallback] of Object.entries(keys)) {
                out[key] = Object.prototype.hasOwnProperty.call(this.data, key)
                    ? structuredClone(this.data[key])
                    : structuredClone(fallback);
            }
            return out;
        }
        return out;
    }

    set(items, meta = {}) {
        this.ensureLoaded();
        if (!items || typeof items !== 'object' || Array.isArray(items)) return;

        const changes = {};
        for (const [key, value] of Object.entries(items)) {
            const oldValue = Object.prototype.hasOwnProperty.call(this.data, key)
                ? structuredClone(this.data[key])
                : undefined;
            if (value === undefined) {
                continue;
            }
            const nextValue = structuredClone(value);
            this.data[key] = nextValue;
            changes[key] = { oldValue, newValue: structuredClone(nextValue) };
        }

        if (Object.keys(changes).length > 0) {
            this.persist();
            this.emitChanges(changes, meta);
        }
    }

    remove(keys, meta = {}) {
        this.ensureLoaded();
        const keyList = typeof keys === 'string' ? [keys] : (Array.isArray(keys) ? keys : []);
        const changes = {};
        for (const key of keyList) {
            if (Object.prototype.hasOwnProperty.call(this.data, key)) {
                changes[key] = {
                    oldValue: structuredClone(this.data[key]),
                    newValue: undefined
                };
                delete this.data[key];
            }
        }
        if (Object.keys(changes).length > 0) {
            this.persist();
            this.emitChanges(changes, meta);
        }
    }

    setSessionItem(key, value) {
        this.sessionMap.set(String(key), structuredClone(value));
    }

    takeSessionItem(key) {
        const k = String(key);
        if (!this.sessionMap.has(k)) return null;
        const val = this.sessionMap.get(k);
        this.sessionMap.delete(k);
        return val;
    }
}

module.exports = { DesktopStorage };
