'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ef-desktop-test-'));

// Lightweight Electron module stub for Node unit tests
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === 'electron') {
        return {
            app: {
                getPath: () => tmpRoot,
                getVersion: () => '0.2.0',
                isPackaged: false
            },
            dialog: {
                showSaveDialog: async () => ({ canceled: true }),
                showOpenDialog: async () => ({ canceled: true, filePaths: [] })
            }
        };
    }
    return originalLoad.call(this, request, parent, isMain);
};

const { DesktopStorage } = require('../src/main/storage');
const { EasyFoldersSyncService, mergeSyncDocuments } = require('../src/main/sync-service');
const { decodeExportPayload } = require('../src/main/backup');
const { normalizeOs, classifyErrorClassFromSignals, sendDesktopHeartbeat } = require('../src/main/heartbeat');
const { migrateLegacyUserData } = require('../src/main/user-data-migration');

test('DesktopStorage atomic get/set/remove, defaults, session items, and onChanged', () => {
    const filePath = path.join(tmpRoot, 'store-1.json');
    const storage = new DesktopStorage(filePath);
    storage.ensureLoaded();

    const defaults = storage.get(['folders', 'settings', 'efSyncDeviceId']);
    assert.deepEqual(defaults.folders, []);
    assert.equal(defaults.settings.theme, 'system');
    assert.ok(typeof defaults.efSyncDeviceId === 'string' && defaults.efSyncDeviceId.length > 8);

    const events = [];
    storage.onChanged((changes, area) => events.push({ changes, area }));
    storage.set({ folders: [{ id: 'f1', name: 'Alpha', conversations: [] }], extra: 42 });

    assert.equal(events.length, 1);
    assert.equal(events[0].area, 'local');
    assert.equal(events[0].changes.extra.newValue, 42);

    const reloaded = new DesktopStorage(filePath);
    assert.deepEqual(reloaded.get({ folders: [], missing: 'fallback' }), {
        folders: [{ id: 'f1', name: 'Alpha', conversations: [] }],
        missing: 'fallback'
    });

    storage.remove('extra');
    assert.deepEqual(storage.get('extra'), {});

    storage.setSessionItem('k1', { ok: true });
    assert.deepEqual(storage.takeSessionItem('k1'), { ok: true });
    assert.equal(storage.takeSessionItem('k1'), null);
});

test('Free tier makes zero network calls while storing folders locally', async () => {
    const storage = new DesktopStorage(path.join(tmpRoot, 'store-free.json'));
    storage.ensureLoaded();
    let fetchCalls = 0;
    const broadcasts = [];

    const sync = new EasyFoldersSyncService({
        storage,
        broadcastMessage: (m) => broadcasts.push(m),
        fetchImpl: async () => {
            fetchCalls += 1;
            throw new Error('Free tier must not hit network');
        }
    });

    const saveRes = await sync.handleRuntimeMessage({
        type: 'saveFolders',
        folders: [{ id: 'f1', name: 'Local Folder', conversations: [] }]
    });
    assert.equal(saveRes.success, true);

    await new Promise((r) => setTimeout(r, 1700));
    const pullRes = await sync.runSyncCycle({ reason: 'manual', forcePull: true });
    assert.equal(pullRes.skipped, true);
    assert.equal(pullRes.reason, 'not_signed_in');
    assert.equal(fetchCalls, 0);

    const getRes = await sync.handleRuntimeMessage({ type: 'getFolders' });
    assert.equal(getRes.folders.length, 1);
    assert.equal(getRes.folders[0].name, 'Local Folder');
});

test('Pro login, license bind, sync push/pull, conflict merge, and Option B sign-out wipe', async () => {
    const storage = new DesktopStorage(path.join(tmpRoot, 'store-pro.json'));
    storage.ensureLoaded();
    storage.set({
        folders: [{ id: 'local-1', name: 'Local Work', conversations: [{ url: 'https://gemini.google.com/app/a1', title: 'A1' }], subfolders: [], updatedAt: 1000 }]
    }, { skipSyncMark: true });

    let serverRev = 2;
    let serverDoc = {
        schemaVersion: 1,
        folders: [{ id: 'cloud-1', name: 'Cloud Folder', conversations: [{ url: 'https://gemini.google.com/app/c1', title: 'C1' }], subfolders: [], updatedAt: 2000, order: 0 }],
        folderStates: { 'cloud-1': true },
        foldersHeight: 320,
        easyFoldersNotebooks: {},
        easyFoldersNotebookStates: {},
        easyFoldersNotebookSubfolderStates: {},
        easyFoldersPrompts: [{ id: 'p1', title: 'Code', codename: 'code', body: 'Review code', pinned: false, created: 1000, updatedAt: 2000 }],
        easyFoldersAiSettings: null,
        easyFoldersThemeOverride: 'dark',
        settings: {},
        deletedFolders: {},
        deletedNotebooks: {},
        deletedPrompts: {},
        updatedAt: 2000
    };

    let boundPro = false;
    const fakeFetch = async (url, opts = {}) => {
        const body = opts.body ? JSON.parse(opts.body) : {};
        if (url.endsWith('/auth/login')) {
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({
                    ok: true,
                    token: 'tok-123',
                    expiresAt: Date.now() + 86400_000,
                    user: { email: 'pro@example.test', role: 'user', proActive: boundPro, totpEnabled: false }
                })
            };
        }
        if (url.endsWith('/license/bind')) {
            boundPro = true;
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({
                    ok: true,
                    user: { email: 'pro@example.test', role: 'user', proActive: true, totpEnabled: false }
                })
            };
        }
        if (url.endsWith('/state') && (opts.method || 'GET') === 'GET') {
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({ ok: true, revision: serverRev, document: serverDoc })
            };
        }
        if (url.endsWith('/state') && opts.method === 'PUT') {
            serverRev += 1;
            serverDoc = body.document;
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({ ok: true, revision: serverRev })
            };
        }
        if (url.endsWith('/auth/logout')) {
            return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
        }
        return { ok: false, status: 404, text: async () => '{}' };
    };

    const broadcasts = [];
    const sync = new EasyFoldersSyncService({
        storage,
        broadcastMessage: (m) => broadcasts.push(m),
        fetchImpl: fakeFetch
    });

    const loginRes = await sync.handleRuntimeMessage({ type: 'efAuthLogin', email: 'pro@example.test', password: 'Password123!' });
    assert.equal(loginRes.ok, true);
    assert.equal(loginRes.needsLicenseBind, true);

    const bindRes = await sync.handleRuntimeMessage({ type: 'efAuthBindLicense', licenseKey: 'PAYHIP-KEY-123' });
    assert.equal(bindRes.ok, true);
    assert.equal(bindRes.authState.proActive, true);
    assert.equal(serverRev, 3);

    // Initial-union merged local-1 and cloud-1
    const afterBind = storage.get(['folders', 'easyFoldersPrompts', 'easyFoldersThemeOverride']);
    assert.equal(afterBind.folders.length, 2);
    assert.equal(afterBind.easyFoldersPrompts.length, 1);
    assert.equal(afterBind.easyFoldersThemeOverride, 'dark');

    // Option B sign-out wipes local cache
    const outRes = await sync.handleRuntimeMessage({ type: 'efAuthLogout', allDevices: false });
    assert.equal(outRes.ok, true);
    assert.equal(outRes.authState.signedIn, false);
    assert.deepEqual(storage.get(['folders', 'easyFoldersPrompts', 'efAuthToken']), {
        folders: [],
        easyFoldersPrompts: []
    });
});

test('mergeSyncDocuments respects tombstones over stale items in lww mode', () => {
    const now = Date.now();
    const merged = mergeSyncDocuments(
        {
            folders: [{ id: 'f1', name: 'Old', updatedAt: now - 5000 }],
            deletedFolders: { f1: now - 1000 },
            deletedNotebooks: {},
            deletedPrompts: {},
            updatedAt: now - 1000
        },
        {
            folders: [{ id: 'f1', name: 'Old', updatedAt: now - 5000 }, { id: 'f2', name: 'Keep', updatedAt: now - 2000 }],
            deletedFolders: {},
            deletedNotebooks: {},
            deletedPrompts: {},
            updatedAt: now - 2000
        },
        'lww'
    );
    assert.deepEqual(merged.folders.map((f) => f.id), ['f2']);
});

test('queueNotebookDelete validates gemini.google.com origin', async () => {
    const storage = new DesktopStorage(path.join(tmpRoot, 'store-nb.json'));
    storage.ensureLoaded();
    const sync = new EasyFoldersSyncService({ storage, broadcastMessage: () => {} });

    const denied = await sync.handleRuntimeMessage(
        { type: 'queueNotebookDelete', notebookId: 'nb1', title: 'T' },
        { webContentsId: 1, url: 'https://evil.example/notebook/nb1' }
    );
    assert.equal(denied, null);

    const queued = await sync.handleRuntimeMessage(
        { type: 'queueNotebookDelete', notebookId: 'nb1', title: 'T', convId: 'c1', originalTitle: 'T' },
        { webContentsId: 1, url: 'https://gemini.google.com/notebook/nb1' }
    );
    assert.deepEqual(queued, { ok: true });

    const taken = await sync.handleRuntimeMessage(
        { type: 'takePendingNotebookDelete', notebookId: 'nb1' },
        { webContentsId: 1, url: 'https://gemini.google.com/notebook/nb1' }
    );
    assert.equal(taken.convId, 'c1');
});

test('decodeExportPayload handles base64 dataUrl and raw JSON', () => {
    const sample = JSON.stringify({ version: '2.1.0', folders: [] });
    const dataUrl = `data:application/json;base64,${Buffer.from(sample, 'utf8').toString('base64')}`;
    assert.equal(decodeExportPayload({ dataUrl }).toString('utf8'), sample);
    assert.equal(decodeExportPayload({ content: sample }).toString('utf8'), sample);
});

test('heartbeat classification and non-PII payload contract', async () => {
    assert.equal(normalizeOs('win32'), 'windows');
    assert.equal(normalizeOs('darwin'), 'macos');
    assert.equal(normalizeOs('linux'), 'linux');

    assert.equal(
        classifyErrorClassFromSignals({ url: 'https://accounts.google.com/v3/signin', hasBrowserNotSecure: true }),
        'browser_not_secure'
    );
    assert.equal(
        classifyErrorClassFromSignals({ url: 'https://accounts.google.com/v3/signin', hasDisallowedUa: true }),
        'disallowed_useragent'
    );
    assert.equal(
        classifyErrorClassFromSignals({ url: 'https://accounts.google.com/signin/rejected' }),
        'rejected'
    );
    assert.equal(
        classifyErrorClassFromSignals({ url: 'https://accounts.google.com/v3/signin', hasOtherAuthError: true }),
        'other'
    );

    let capturedBody = null;
    const res = await sendDesktopHeartbeat({
        appVersion: '0.2.0',
        authState: 'sign_in_failed',
        errorClass: 'disallowed_useragent',
        url: 'https://example.test/api/sync/desktop/heartbeat',
        fetchImpl: async (_url, opts) => {
            capturedBody = JSON.parse(opts.body);
            return { ok: true, status: 200 };
        }
    });
    assert.equal(res.ok, true);
    assert.deepEqual(Object.keys(capturedBody).sort(), ['authState', 'errorClass', 'os', 'version']);
    assert.equal(capturedBody.authState, 'sign_in_failed');
    assert.equal(capturedBody.errorClass, 'disallowed_useragent');
});

test('migrateLegacyUserData preserves persist:ef-desktop and ef-storage.json without copying Singleton locks', () => {
    const appDataDir = fs.mkdtempSync(path.join(tmpRoot, 'appdata-'));
    const legacyDir = path.join(appDataDir, 'easy-folders-desktop');
    const targetDir = path.join(appDataDir, 'gemini-with-easy-folders');

    fs.mkdirSync(path.join(legacyDir, 'Partitions', 'ef-desktop'), { recursive: true });
    fs.writeFileSync(path.join(legacyDir, 'ef-storage.json'), JSON.stringify({ folders: [{ id: 'f-legacy', name: 'Migrated' }] }));
    fs.writeFileSync(path.join(legacyDir, 'Partitions', 'ef-desktop', 'Cookies'), 'cookie-data');
    fs.symlinkSync('host-1234', path.join(legacyDir, 'SingletonLock'));

    const first = migrateLegacyUserData({ appDataDir, userDataDir: targetDir });
    assert.equal(first.migrated, true);
    assert.equal(fs.existsSync(path.join(targetDir, 'ef-storage.json')), true);
    assert.equal(fs.readFileSync(path.join(targetDir, 'Partitions', 'ef-desktop', 'Cookies'), 'utf8'), 'cookie-data');
    assert.equal(fs.existsSync(path.join(targetDir, 'SingletonLock')), false);

    // Second run must be a safe no-op
    fs.writeFileSync(path.join(targetDir, 'ef-storage.json'), JSON.stringify({ folders: [{ id: 'f-new', name: 'Keep' }] }));
    const second = migrateLegacyUserData({ appDataDir, userDataDir: targetDir });
    assert.equal(second.migrated, false);
    assert.equal(second.reason, 'target-has-data');
    assert.match(fs.readFileSync(path.join(targetDir, 'ef-storage.json'), 'utf8'), /f-new/);
});

test('rename preserves appId, persist:ef-desktop partition, backend URLs, and platform icons', () => {
    const rootDir = path.resolve(__dirname, '..');
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    assert.equal(pkg.name, 'gemini-with-easy-folders');
    assert.equal(pkg.version, '0.2.0');
    assert.equal(pkg.build.appId, 'online.easyfolders.desktop');
    assert.equal(pkg.build.productName, 'Gemini with Easy Folders');
    assert.equal(pkg.build.artifactName, 'Gemini-with-Easy-Folders-${version}-${os}-${arch}.${ext}');
    assert.equal(pkg.build.publish[0].owner, 'petrafan007');
    assert.equal(pkg.build.publish[0].repo, 'gemini-with-easy-folders');

    for (const rel of ['assets/icon.ico', 'assets/icon.icns', 'assets/icon.png', 'assets/icons/512x512.png', 'assets/icons/icon128.png']) {
        assert.equal(fs.existsSync(path.join(rootDir, rel)), true, `missing ${rel}`);
    }

    const mainSrc = fs.readFileSync(path.join(rootDir, 'src/main/index.js'), 'utf8');
    assert.match(mainSrc, /const SESSION_PARTITION = 'persist:ef-desktop'/);
    const syncSrc = fs.readFileSync(path.join(rootDir, 'src/main/sync-service.js'), 'utf8');
    assert.match(syncSrc, /https:\/\/www\.easyfolders\.online\/api\/sync/);
});
