'use strict';

const crypto = require('node:crypto');

const SYNC_API_BASE = (process.env.EF_SYNC_API_BASE || 'https://www.easyfolders.online/api/sync').replace(/\/+$/, '');
const ACCOUNT_PORTAL_URL = 'https://www.easyfolders.online/account';
const LEGACY_GRACE_MS = 30 * 24 * 60 * 60 * 1000;
const TOMBSTONE_RETENTION_MS = 35 * 24 * 60 * 60 * 1000;
const SYNC_DEBOUNCE_MS = 1500;
const SYNC_MIN_PULL_INTERVAL_MS = 15000;
const AI_MAX_RETRIES = 3;

const SYNCED_KEYS = [
    'folders',
    'folderStates',
    'foldersHeight',
    'easyFoldersNotebooks',
    'easyFoldersNotebookStates',
    'easyFoldersNotebookSubfolderStates',
    'easyFoldersPrompts',
    'easyFoldersAiSettings',
    'easyFoldersThemeOverride',
    'settings'
];

const TOMBSTONE_KEYS = ['efDeletedFolders', 'efDeletedNotebooks', 'efDeletedPrompts'];

const AUTH_AND_SYNC_KEYS = [
    'efSyncDeviceId',
    'efAuthToken',
    'efAuthTokenExpiresAt',
    'efAccountEmail',
    'efAccountRole',
    'efAccountProActive',
    'efAccountTotpEnabled',
    'efSyncEnabled',
    'efSyncMigrated',
    'efSyncBaseRevision',
    'efSyncPendingDirty',
    'efSyncStatus',
    'easyFoldersProKey',
    'efLegacyGraceStartedAt'
];

function pruneTombstones(rawMap, now = Date.now()) {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
    const cutoff = now - TOMBSTONE_RETENTION_MS;
    const out = {};
    for (const [id, ts] of Object.entries(rawMap)) {
        const n = Number(ts);
        if (id && Number.isFinite(n) && n >= cutoff) {
            out[id] = Math.floor(n);
        }
    }
    return out;
}

function mergeTombstoneMaps(a, b, now = Date.now()) {
    const merged = { ...pruneTombstones(a, now) };
    for (const [id, ts] of Object.entries(pruneTombstones(b, now))) {
        if (!merged[id] || ts > merged[id]) {
            merged[id] = ts;
        }
    }
    return merged;
}

function normalizePromptId(prompt) {
    if (!prompt || typeof prompt !== 'object') return '';
    if (typeof prompt.id === 'string' && prompt.id.trim()) return prompt.id.trim();
    if (typeof prompt.codename === 'string' && prompt.codename.trim()) return prompt.codename.trim().toLowerCase();
    if (prompt.created) return `prompt_${prompt.created}`;
    return '';
}

function unionConversations(primaryList, secondaryList) {
    const out = [];
    const seen = new Set();
    for (const list of [primaryList, secondaryList]) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            const key = item.url || item.id || `${item.title || ''}`;
            if (!key || seen.has(key)) continue;
            seen.add(key);
            out.push({ ...item });
        }
    }
    return out;
}

function unionSubfolders(primaryList, secondaryList) {
    const map = new Map();
    for (const list of [primaryList, secondaryList]) {
        if (!Array.isArray(list)) continue;
        for (const sf of list) {
            if (!sf || !sf.id) continue;
            if (!map.has(sf.id)) {
                map.set(sf.id, {
                    ...sf,
                    conversations: Array.isArray(sf.conversations) ? sf.conversations.map((c) => ({ ...c })) : []
                });
            } else {
                const existing = map.get(sf.id);
                existing.conversations = unionConversations(existing.conversations, sf.conversations);
            }
        }
    }
    return Array.from(map.values());
}

function buildLocalSyncDocument(storage, deviceId) {
    const now = Date.now();
    const rawFolders = Array.isArray(storage.folders) ? storage.folders : [];
    const folders = rawFolders.map((f, idx) => ({
        ...f,
        updatedAt: Number(f.updatedAt) > 0 ? Math.floor(Number(f.updatedAt)) : now,
        updatedBy: f.updatedBy || deviceId,
        order: Number.isFinite(Number(f.order)) ? Math.floor(Number(f.order)) : idx
    }));

    const rawNotebooks = (storage.easyFoldersNotebooks && typeof storage.easyFoldersNotebooks === 'object' && !Array.isArray(storage.easyFoldersNotebooks))
        ? storage.easyFoldersNotebooks
        : {};
    const easyFoldersNotebooks = {};
    for (const [nbId, entry] of Object.entries(rawNotebooks)) {
        if (!entry || typeof entry !== 'object') continue;
        easyFoldersNotebooks[nbId] = {
            ...entry,
            conversations: Array.isArray(entry.conversations) ? entry.conversations : [],
            subfolders: Array.isArray(entry.subfolders) ? entry.subfolders : [],
            ignoredConversations: Array.isArray(entry.ignoredConversations) ? entry.ignoredConversations : [],
            updatedAt: Number(entry.updatedAt) > 0 ? Math.floor(Number(entry.updatedAt)) : now,
            updatedBy: entry.updatedBy || deviceId
        };
    }

    const rawPrompts = Array.isArray(storage.easyFoldersPrompts) ? storage.easyFoldersPrompts : [];
    const easyFoldersPrompts = rawPrompts.map((p) => {
        const id = normalizePromptId(p);
        const created = Number(p.created) > 0 ? Math.floor(Number(p.created)) : now;
        return {
            ...p,
            id: id || `prompt_${created}_${Math.random().toString(36).slice(2, 6)}`,
            created,
            updatedAt: Number(p.updatedAt) > 0 ? Math.floor(Number(p.updatedAt)) : created
        };
    });

    return {
        schemaVersion: 1,
        folders,
        folderStates: (storage.folderStates && typeof storage.folderStates === 'object') ? storage.folderStates : {},
        foldersHeight: Number.isFinite(Number(storage.foldersHeight)) ? Math.round(Number(storage.foldersHeight)) : 300,
        easyFoldersNotebooks,
        easyFoldersNotebookStates: (storage.easyFoldersNotebookStates && typeof storage.easyFoldersNotebookStates === 'object') ? storage.easyFoldersNotebookStates : {},
        easyFoldersNotebookSubfolderStates: (storage.easyFoldersNotebookSubfolderStates && typeof storage.easyFoldersNotebookSubfolderStates === 'object') ? storage.easyFoldersNotebookSubfolderStates : {},
        easyFoldersPrompts,
        easyFoldersAiSettings: (storage.easyFoldersAiSettings && typeof storage.easyFoldersAiSettings === 'object') ? storage.easyFoldersAiSettings : null,
        easyFoldersThemeOverride: (storage.easyFoldersThemeOverride === 'light' || storage.easyFoldersThemeOverride === 'dark') ? storage.easyFoldersThemeOverride : null,
        settings: (storage.settings && typeof storage.settings === 'object') ? storage.settings : {},
        deletedFolders: pruneTombstones(storage.efDeletedFolders, now),
        deletedNotebooks: pruneTombstones(storage.efDeletedNotebooks, now),
        deletedPrompts: pruneTombstones(storage.efDeletedPrompts, now),
        updatedAt: now
    };
}

function mergeSyncDocuments(localDoc, remoteDoc, mode = 'lww') {
    const now = Date.now();
    const deletedFolders = mergeTombstoneMaps(localDoc.deletedFolders, remoteDoc.deletedFolders, now);
    const deletedNotebooks = mergeTombstoneMaps(localDoc.deletedNotebooks, remoteDoc.deletedNotebooks, now);
    const deletedPrompts = mergeTombstoneMaps(localDoc.deletedPrompts, remoteDoc.deletedPrompts, now);

    // 1. Folders
    const folderMap = new Map();
    const localFolders = Array.isArray(localDoc.folders) ? localDoc.folders : [];
    const remoteFolders = Array.isArray(remoteDoc.folders) ? remoteDoc.folders : [];
    for (const f of remoteFolders) {
        if (f && f.id) folderMap.set(String(f.id), { ...f });
    }
    for (const lf of localFolders) {
        if (!lf || !lf.id) continue;
        const id = String(lf.id);
        const rf = folderMap.get(id);
        if (!rf) {
            folderMap.set(id, { ...lf });
            continue;
        }
        const lTs = Number(lf.updatedAt) || 0;
        const rTs = Number(rf.updatedAt) || 0;
        const winner = lTs >= rTs ? lf : rf;
        const loser = lTs >= rTs ? rf : lf;
        if (mode === 'initial-union') {
            folderMap.set(id, {
                ...winner,
                conversations: unionConversations(winner.conversations, loser.conversations),
                subfolders: unionSubfolders(winner.subfolders, loser.subfolders),
                updatedAt: Math.max(lTs, rTs, now)
            });
        } else {
            folderMap.set(id, { ...winner });
        }
    }

    const mergedFolders = [];
    for (const [id, folder] of folderMap.entries()) {
        const delTs = deletedFolders[id] || 0;
        const updTs = Number(folder.updatedAt) || 0;
        if (mode !== 'initial-union' && delTs > updTs) continue;
        mergedFolders.push(folder);
    }
    mergedFolders.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

    // 2. Notebooks
    const mergedNotebooks = {};
    const localNb = localDoc.easyFoldersNotebooks || {};
    const remoteNb = remoteDoc.easyFoldersNotebooks || {};
    const allNbIds = new Set([...Object.keys(remoteNb), ...Object.keys(localNb)]);
    for (const nbId of allNbIds) {
        const lEntry = localNb[nbId];
        const rEntry = remoteNb[nbId];
        let chosen;
        if (lEntry && rEntry) {
            const lTs = Number(lEntry.updatedAt) || 0;
            const rTs = Number(rEntry.updatedAt) || 0;
            const winner = lTs >= rTs ? lEntry : rEntry;
            const loser = lTs >= rTs ? rEntry : lEntry;
            if (mode === 'initial-union') {
                chosen = {
                    ...winner,
                    conversations: unionConversations(winner.conversations, loser.conversations),
                    subfolders: unionSubfolders(winner.subfolders, loser.subfolders),
                    ignoredConversations: Array.from(new Set([...(winner.ignoredConversations || []), ...(loser.ignoredConversations || [])])),
                    updatedAt: Math.max(lTs, rTs, now)
                };
            } else {
                chosen = { ...winner };
            }
        } else {
            chosen = { ...(lEntry || rEntry) };
        }
        const delTs = deletedNotebooks[nbId] || 0;
        if (mode !== 'initial-union' && delTs > (Number(chosen.updatedAt) || 0)) continue;
        mergedNotebooks[nbId] = chosen;
    }

    // 3. Prompts
    const promptMap = new Map();
    for (const rp of (Array.isArray(remoteDoc.easyFoldersPrompts) ? remoteDoc.easyFoldersPrompts : [])) {
        const pid = normalizePromptId(rp);
        if (pid) promptMap.set(pid, { ...rp, id: pid });
    }
    for (const lp of (Array.isArray(localDoc.easyFoldersPrompts) ? localDoc.easyFoldersPrompts : [])) {
        const pid = normalizePromptId(lp);
        if (!pid) continue;
        const rp = promptMap.get(pid);
        if (!rp || (Number(lp.updatedAt) || 0) >= (Number(rp.updatedAt) || 0)) {
            promptMap.set(pid, { ...lp, id: pid });
        }
    }
    const mergedPrompts = [];
    for (const [pid, prompt] of promptMap.entries()) {
        const delTs = deletedPrompts[pid] || 0;
        if (mode !== 'initial-union' && delTs > (Number(prompt.updatedAt) || 0)) continue;
        mergedPrompts.push(prompt);
    }

    const localNewer = (Number(localDoc.updatedAt) || 0) >= (Number(remoteDoc.updatedAt) || 0);
    const primaryAi = localNewer ? (localDoc.easyFoldersAiSettings || remoteDoc.easyFoldersAiSettings) : (remoteDoc.easyFoldersAiSettings || localDoc.easyFoldersAiSettings);
    const secondaryAi = localNewer ? remoteDoc.easyFoldersAiSettings : localDoc.easyFoldersAiSettings;
    const mergedAi = primaryAi ? { ...primaryAi } : null;
    if (mergedAi && !mergedAi.apiKey && secondaryAi && secondaryAi.apiKey) {
        mergedAi.apiKey = secondaryAi.apiKey;
    }

    return {
        schemaVersion: 1,
        folders: mergedFolders,
        folderStates: { ...(remoteDoc.folderStates || {}), ...(localDoc.folderStates || {}) },
        foldersHeight: localNewer ? (localDoc.foldersHeight || remoteDoc.foldersHeight || 300) : (remoteDoc.foldersHeight || localDoc.foldersHeight || 300),
        easyFoldersNotebooks: mergedNotebooks,
        easyFoldersNotebookStates: { ...(remoteDoc.easyFoldersNotebookStates || {}), ...(localDoc.easyFoldersNotebookStates || {}) },
        easyFoldersNotebookSubfolderStates: { ...(remoteDoc.easyFoldersNotebookSubfolderStates || {}), ...(localDoc.easyFoldersNotebookSubfolderStates || {}) },
        easyFoldersPrompts: mergedPrompts,
        easyFoldersAiSettings: mergedAi,
        easyFoldersThemeOverride: localNewer
            ? (localDoc.easyFoldersThemeOverride ?? remoteDoc.easyFoldersThemeOverride ?? null)
            : (remoteDoc.easyFoldersThemeOverride ?? localDoc.easyFoldersThemeOverride ?? null),
        settings: { ...(remoteDoc.settings || {}), ...(localDoc.settings || {}) },
        deletedFolders,
        deletedNotebooks,
        deletedPrompts,
        updatedAt: now
    };
}

function hasSubstantiveLocalData(doc) {
    if (!doc) return false;
    if (Array.isArray(doc.folders) && doc.folders.length > 0) return true;
    if (doc.easyFoldersNotebooks && Object.keys(doc.easyFoldersNotebooks).length > 0) return true;
    if (Array.isArray(doc.easyFoldersPrompts) && doc.easyFoldersPrompts.length > 0) return true;
    if (doc.easyFoldersAiSettings && doc.easyFoldersAiSettings.apiKey) return true;
    return false;
}

function extractJsonArray(text) {
    if (!text || typeof text !== 'string') return null;
    try {
        const direct = JSON.parse(text.trim());
        if (Array.isArray(direct)) return direct;
    } catch {
        // Not a direct JSON array
    }
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
        try {
            const parsed = JSON.parse(fenceMatch[1].trim());
            if (Array.isArray(parsed)) return parsed;
        } catch {
            // Invalid fenced JSON
        }
    }
    const bracketMatch = text.match(/\[[\s\S]*\]/);
    if (bracketMatch) {
        try {
            const parsed = JSON.parse(bracketMatch[0]);
            if (Array.isArray(parsed)) return parsed;
        } catch {
            // Invalid bracket JSON
        }
    }
    return null;
}

function getProviderEndpoint(provider, model) {
    switch (provider) {
        case 'gemini':
            return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        case 'openai':
            return 'https://api.openai.com/v1/chat/completions';
        case 'xai':
            return 'https://api.x.ai/v1/chat/completions';
        case 'anthropic':
            return 'https://api.anthropic.com/v1/messages';
        case 'zai':
            return 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
        default:
            throw new Error(`Unknown AI provider: ${provider}`);
    }
}

async function callGeminiApi(model, apiKey, systemPrompt, userPrompt) {
    const response = await fetch(getProviderEndpoint('gemini', model), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents: [{ parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
        })
    });
    if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw new Error(`Gemini API error ${response.status}: ${errorBody.slice(0, 200)}`);
    }
    const data = await response.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function callOpenAiCompatibleApi(provider, model, apiKey, systemPrompt, userPrompt) {
    const response = await fetch(getProviderEndpoint(provider, model), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
            model,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
            ],
            temperature: 0.1
        })
    });
    if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw new Error(`${provider.toUpperCase()} API error ${response.status}: ${errorBody.slice(0, 200)}`);
    }
    const data = await response.json();
    return data?.choices?.[0]?.message?.content || '';
}

async function callAnthropicApi(model, apiKey, systemPrompt, userPrompt) {
    const response = await fetch(getProviderEndpoint('anthropic', model), {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
            model,
            max_tokens: 4096,
            system: systemPrompt,
            messages: [{ role: 'user', content: userPrompt }]
        })
    });
    if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw new Error(`Claude API error ${response.status}: ${errorBody.slice(0, 200)}`);
    }
    const data = await response.json();
    return data?.content?.[0]?.text || '';
}

function fallbackClassify(batch, categories) {
    const catMap = categories.reduce((acc, cat) => {
        acc[cat.toLowerCase()] = cat;
        return acc;
    }, {});

    return batch.map((conv) => {
        const t = String(conv.title || '').toLowerCase();
        let cat = 'Other';
        if (/code|python|react|js|javascript|bug|error|html|css|api|app|server|database/.test(t)) cat = 'Technology';
        else if (/recipe|food|cook|dinner|eat|meal|bake|bread/.test(t)) cat = 'Food';
        else if (/health|workout|diet|exercise|medical|doctor|pain/.test(t)) cat = 'Health';
        else if (/politics|election|government|president|law/.test(t)) cat = 'Politics';
        else if (/weather|rain|snow|sun|storm/.test(t)) cat = 'Weather';
        else if (/learn|study|school|education|math|science/.test(t)) cat = 'Education';
        else if (/game|fun|joke|laugh|play/.test(t)) cat = 'Fun';
        else if (/pc|computer|laptop|mac|windows|linux|software/.test(t)) cat = 'Computers';
        else if (/life|advice|relationship|friend|family/.test(t)) cat = 'Life';
        else if (/spirituality|god|religion|peace|meditate/.test(t)) cat = 'Spirituality';
        else if (/work|job|resume|interview|office|boss/.test(t)) cat = 'Work';
        else if (/tool|fix|hammer|drill|wrench/.test(t)) cat = 'Tools';
        else if (/finance|money|stock|invest|budget|tax/.test(t)) cat = 'Finance';
        else if (/news|update|world|today/.test(t)) cat = 'News';
        else if (/image|generate|picture|photo|midjourney|dalle/.test(t)) cat = 'Image Generation';
        else if (/video|movie|youtube|clip/.test(t)) cat = 'Video Generation';
        else if (/music|song|audio|sing/.test(t)) cat = 'Music';
        else if (/home|house|improve|paint|repair/.test(t)) cat = 'Home Improvement';

        cat = catMap[cat.toLowerCase()] || catMap.other || categories[0];
        return { title: conv.title, url: conv.url, category: cat };
    });
}

async function classifyBatch(provider, model, apiKey, batch, categories, systemPromptOverride) {
    const titlesText = batch.map((c, i) => `${i + 1}. "${c.title}"`).join('\n');
    const categoriesText = categories.join(', ');
    const systemPrompt = systemPromptOverride || 'You are a conversation classifier. Given conversation titles, assign each to exactly one category from the provided list. If none fit well, use "Other".';
    const userPrompt = `Categories: ${categoriesText}\n\nConversations:\n${titlesText}\n\nRespond with ONLY a JSON array where each element is {"index": N, "category": "CategoryName"} where N is the 1-based number from the list above. No explanation, no markdown fences, just the JSON array.`;

    let responseText;
    if (provider === 'gemini') {
        responseText = await callGeminiApi(model, apiKey, systemPrompt, userPrompt);
    } else if (provider === 'anthropic') {
        responseText = await callAnthropicApi(model, apiKey, systemPrompt, userPrompt);
    } else {
        responseText = await callOpenAiCompatibleApi(provider, model, apiKey, systemPrompt, userPrompt);
    }

    const parsed = extractJsonArray(responseText);
    if (!parsed || !Array.isArray(parsed)) {
        throw new Error('AI returned invalid classification data. Please try again.');
    }

    const categorySet = new Set(categories.map((c) => c.toLowerCase()));
    return batch.map((conv, i) => {
        const match = parsed.find((p) => p.index === i + 1);
        let category = match && match.category ? match.category : 'Other';
        if (!categorySet.has(category.toLowerCase())) {
            category = 'Other';
        }
        return { title: conv.title, url: conv.url, category };
    });
}

async function classifyBatchWithRetry(provider, model, apiKey, batch, categories, systemPrompt, attempt = 0) {
    try {
        return await classifyBatch(provider, model, apiKey, batch, categories, systemPrompt);
    } catch (err) {
        const errMsg = String(err && err.message ? err.message : err);
        if (attempt < AI_MAX_RETRIES && (errMsg.includes('429') || errMsg.includes('rate') || errMsg.includes('500') || errMsg.includes('503'))) {
            const delay = Math.pow(2, attempt) * 1000 + Math.random() * 500;
            await new Promise((r) => setTimeout(r, delay));
            return classifyBatchWithRetry(provider, model, apiKey, batch, categories, systemPrompt, attempt + 1);
        }
        console.warn('[Gemini with Easy Folders] AI API failed, using local fallback classifier:', errMsg);
        return fallbackClassify(batch, categories);
    }
}

/**
 * Coordinates Easy Folders authentication, Payhip licensing, Pro cloud sync,
 * folder persistence, and AI classification in the Electron main process.
 */
class EasyFoldersSyncService {
    constructor({ storage, broadcastMessage, fetchImpl = fetch, apiBase = SYNC_API_BASE }) {
        this.storage = storage;
        this.broadcastMessage = broadcastMessage;
        this.fetchImpl = fetchImpl;
        this.apiBase = apiBase.replace(/\/+$/, '');
        this.isApplyingRemoteSync = false;
        this.syncDebounceTimer = null;
        this.syncRetryTimer = null;
        this.syncRetryAttempt = 0;
        this.syncInFlight = null;
        this.syncRerunNeeded = false;
        this.lastSuccessfulPullAt = 0;

        this.storage.onChanged((changes, areaName, meta) => {
            if (areaName !== 'local' || this.isApplyingRemoteSync || meta?.skipSyncMark) return;
            const touched = Object.keys(changes).some((k) => SYNCED_KEYS.includes(k) || TOMBSTONE_KEYS.includes(k));
            if (!touched) return;

            const auth = this.storage.get(['efAuthToken', 'efAccountProActive', 'efSyncEnabled']);
            if (!auth.efAuthToken || !auth.efAccountProActive || auth.efSyncEnabled === false) {
                return;
            }
            this.storage.set({ efSyncPendingDirty: true }, { skipSyncMark: true });
            this.scheduleDebouncedPush();
        });
    }

    getOrCreateDeviceId() {
        const res = this.storage.get(['efSyncDeviceId']);
        if (res.efSyncDeviceId && typeof res.efSyncDeviceId === 'string') {
            return res.efSyncDeviceId;
        }
        const id = crypto.randomUUID();
        this.storage.set({ efSyncDeviceId: id }, { skipSyncMark: true });
        return id;
    }

    computeAuthState() {
        const res = this.storage.get(AUTH_AND_SYNC_KEYS);
        const signedIn = Boolean(res.efAuthToken && res.efAccountEmail);
        const proActive = Boolean(signedIn && res.efAccountProActive);
        const legacyKey = typeof res.easyFoldersProKey === 'string' && res.easyFoldersProKey.trim()
            ? res.easyFoldersProKey.trim()
            : '';

        let legacyGraceStartedAt = Number(res.efLegacyGraceStartedAt) || 0;
        let legacyGraceActive = false;
        let legacyGraceDaysLeft = 0;
        let legacyGraceExpired = false;

        if (legacyKey && !proActive) {
            if (!legacyGraceStartedAt) {
                legacyGraceStartedAt = Date.now();
                this.storage.set({ efLegacyGraceStartedAt: legacyGraceStartedAt }, { skipSyncMark: true });
            }
            const elapsed = Math.max(0, Date.now() - legacyGraceStartedAt);
            const remaining = LEGACY_GRACE_MS - elapsed;
            if (remaining > 0) {
                legacyGraceActive = true;
                legacyGraceDaysLeft = Math.max(1, Math.ceil(remaining / (24 * 60 * 60 * 1000)));
            } else {
                legacyGraceExpired = true;
                legacyGraceDaysLeft = 0;
            }
        }

        const effectivePro = proActive || (Boolean(legacyKey) && legacyGraceActive);
        const syncEnabled = res.efSyncEnabled !== false;
        const syncStatus = res.efSyncStatus || {
            state: proActive ? (syncEnabled ? 'idle' : 'paused') : 'local-only',
            lastSyncedAt: null,
            message: proActive ? 'Ready to sync' : (legacyGraceActive ? `Legacy Pro grace (${legacyGraceDaysLeft}d left)` : 'Local-only (Free)')
        };

        const sessionExpired = Boolean(signedIn && syncStatus && syncStatus.state === 'auth-expired');

        return {
            signedIn,
            sessionExpired,
            email: res.efAccountEmail || null,
            role: res.efAccountRole || 'user',
            proActive,
            totpEnabled: Boolean(res.efAccountTotpEnabled),
            syncEnabled,
            syncStatus,
            baseRevision: Number(res.efSyncBaseRevision) || 0,
            pendingDirty: Boolean(res.efSyncPendingDirty),
            legacyKeyPresent: Boolean(legacyKey),
            legacyKey,
            legacyGraceStartedAt: legacyGraceStartedAt || null,
            legacyGraceActive,
            legacyGraceDaysLeft,
            legacyGraceExpired,
            effectivePro,
            accountPortalUrl: ACCOUNT_PORTAL_URL
        };
    }

    broadcastAuthState() {
        const state = this.computeAuthState();
        this.broadcastMessage({ type: 'authStateChanged', authState: state });
        return state;
    }

    setSyncStatus(state, message, extra = {}) {
        const prev = this.storage.get(['efSyncStatus']).efSyncStatus || {};
        const next = {
            state,
            message,
            lastSyncedAt: extra.lastSyncedAt !== undefined ? extra.lastSyncedAt : (prev.lastSyncedAt || null),
            updatedAt: Date.now()
        };
        this.storage.set({ efSyncStatus: next }, { skipSyncMark: true });
        this.broadcastAuthState();
        return next;
    }

    async syncApiFetch(endpointPath, options = {}) {
        const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
        if (options.token) {
            headers.Authorization = `Bearer ${options.token}`;
        }
        const resp = await this.fetchImpl(`${this.apiBase}${endpointPath}`, {
            method: options.method || 'GET',
            headers,
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined
        });
        const text = await resp.text();
        let data = {};
        try {
            data = text ? JSON.parse(text) : {};
        } catch {
            data = { message: text || `HTTP ${resp.status}` };
        }
        return { ok: resp.ok, status: resp.status, data };
    }

    applyDocumentToLocalStorage(doc, revision, { broadcast = true } = {}) {
        this.isApplyingRemoteSync = true;
        try {
            const toWrite = {
                folders: Array.isArray(doc.folders) ? doc.folders : [],
                folderStates: doc.folderStates || {},
                foldersHeight: doc.foldersHeight || 300,
                easyFoldersNotebooks: doc.easyFoldersNotebooks || {},
                easyFoldersNotebookStates: doc.easyFoldersNotebookStates || {},
                easyFoldersNotebookSubfolderStates: doc.easyFoldersNotebookSubfolderStates || {},
                easyFoldersPrompts: Array.isArray(doc.easyFoldersPrompts) ? doc.easyFoldersPrompts : [],
                easyFoldersAiSettings: doc.easyFoldersAiSettings || null,
                easyFoldersThemeOverride: doc.easyFoldersThemeOverride ?? null,
                settings: doc.settings || {},
                efDeletedFolders: doc.deletedFolders || {},
                efDeletedNotebooks: doc.deletedNotebooks || {},
                efDeletedPrompts: doc.deletedPrompts || {},
                efSyncBaseRevision: Number(revision) || 0,
                efSyncPendingDirty: false
            };
            this.storage.set(toWrite, { skipSyncMark: true });
            if (broadcast) {
                this.broadcastMessage({
                    type: 'syncStateApplied',
                    folders: toWrite.folders,
                    folderStates: toWrite.folderStates,
                    foldersHeight: toWrite.foldersHeight,
                    easyFoldersNotebooks: toWrite.easyFoldersNotebooks,
                    easyFoldersNotebookStates: toWrite.easyFoldersNotebookStates,
                    easyFoldersNotebookSubfolderStates: toWrite.easyFoldersNotebookSubfolderStates,
                    easyFoldersPrompts: toWrite.easyFoldersPrompts,
                    easyFoldersThemeOverride: toWrite.easyFoldersThemeOverride
                });
            }
        } finally {
            this.isApplyingRemoteSync = false;
        }
    }

    scheduleSyncRetry() {
        if (this.syncRetryTimer) clearTimeout(this.syncRetryTimer);
        const delays = [5000, 15000, 30000, 60000];
        const delay = delays[Math.min(this.syncRetryAttempt, delays.length - 1)];
        this.syncRetryAttempt += 1;
        this.syncRetryTimer = setTimeout(() => {
            this.syncRetryTimer = null;
            void this.runSyncCycle({ reason: 'retry' });
        }, delay);
        if (this.syncRetryTimer.unref) this.syncRetryTimer.unref();
    }

    scheduleDebouncedPush() {
        if (this.syncDebounceTimer) clearTimeout(this.syncDebounceTimer);
        this.syncDebounceTimer = setTimeout(() => {
            this.syncDebounceTimer = null;
            void this.runSyncCycle({ reason: 'debounced-edit' });
        }, SYNC_DEBOUNCE_MS);
        if (this.syncDebounceTimer.unref) this.syncDebounceTimer.unref();
    }

    async pushWithConflictResolution(token, doc, baseRevision, markMigrated) {
        let currentDoc = doc;
        let currentBase = Number(baseRevision) || 0;

        for (let attempt = 0; attempt < 3; attempt++) {
            let putResp;
            try {
                putResp = await this.syncApiFetch('/state', {
                    method: 'PUT',
                    token,
                    body: { baseRevision: currentBase, document: currentDoc }
                });
            } catch (err) {
                this.storage.set({ efSyncPendingDirty: true }, { skipSyncMark: true });
                this.setSyncStatus('offline', 'Offline — edits queued locally');
                this.scheduleSyncRetry();
                return { ok: false, offline: true, error: String(err) };
            }

            if (putResp.ok) {
                const newRev = Number(putResp.data.revision) || (currentBase + 1);
                const updates = {
                    efSyncBaseRevision: newRev,
                    efSyncPendingDirty: false
                };
                if (markMigrated) updates.efSyncMigrated = true;
                this.storage.set(updates, { skipSyncMark: true });
                this.setSyncStatus('synced', 'Synced', { lastSyncedAt: Date.now() });
                return { ok: true, revision: newRev, action: 'pushed' };
            }

            if (putResp.status === 409 && putResp.data?.error === 'revision_conflict') {
                const serverRev = Number(putResp.data.revision) || 0;
                const serverDoc = putResp.data.document;
                if (serverDoc) {
                    currentDoc = mergeSyncDocuments(currentDoc, serverDoc, 'lww');
                    this.applyDocumentToLocalStorage(currentDoc, serverRev, { broadcast: true });
                }
                currentBase = serverRev;
                continue;
            }

            if (putResp.status === 401) {
                this.setSyncStatus('auth-expired', 'Session expired — sign in again');
                return { ok: false, status: 401, error: 'auth_expired' };
            }

            if (putResp.status === 413) {
                this.setSyncStatus('error', 'Workspace exceeds 5 MB cloud sync limit');
                return { ok: false, status: 413, error: 'payload_too_large' };
            }

            this.storage.set({ efSyncPendingDirty: true }, { skipSyncMark: true });
            this.setSyncStatus('offline', putResp.data?.message || 'Sync error — retrying');
            this.scheduleSyncRetry();
            return { ok: false, status: putResp.status, error: putResp.data?.error || 'push_failed' };
        }

        this.storage.set({ efSyncPendingDirty: true }, { skipSyncMark: true });
        this.setSyncStatus('error', 'Sync conflict — please click Sync Now');
        return { ok: false, error: 'conflict_retries_exhausted' };
    }

    async runSyncCycle({ reason = 'manual', initialLogin = false, forcePull = false } = {}) {
        if (this.syncInFlight) {
            this.syncRerunNeeded = true;
            return this.syncInFlight;
        }

        this.syncInFlight = (async () => {
            const storage = this.storage.get([...AUTH_AND_SYNC_KEYS, ...SYNCED_KEYS, ...TOMBSTONE_KEYS]);
            const token = storage.efAuthToken;
            const proActive = Boolean(token && storage.efAccountProActive);
            const syncEnabled = storage.efSyncEnabled !== false;

            if (!token || !proActive || !syncEnabled) {
                return { ok: false, skipped: true, reason: !token ? 'not_signed_in' : (!proActive ? 'not_pro' : 'sync_paused') };
            }

            if (!initialLogin && reason !== 'manual' && storage.efSyncStatus && storage.efSyncStatus.state === 'auth-expired') {
                return { ok: false, skipped: true, reason: 'auth_expired' };
            }

            const isDirty = Boolean(storage.efSyncPendingDirty);
            const migrated = Boolean(storage.efSyncMigrated);
            if (!isDirty && !initialLogin && !forcePull && migrated && (Date.now() - this.lastSuccessfulPullAt < SYNC_MIN_PULL_INTERVAL_MS)) {
                return { ok: true, skipped: true, reason: 'recently_synced' };
            }

            this.setSyncStatus('syncing', 'Syncing...');
            const deviceId = this.getOrCreateDeviceId();

            let remoteResp;
            try {
                remoteResp = await this.syncApiFetch('/state', { method: 'GET', token });
            } catch (err) {
                this.setSyncStatus('offline', 'Offline — edits queued locally');
                this.scheduleSyncRetry();
                return { ok: false, offline: true, error: String(err) };
            }

            if (remoteResp.status === 401) {
                this.setSyncStatus('auth-expired', 'Session expired — sign in again');
                return { ok: false, status: 401, error: 'auth_expired' };
            }
            if (remoteResp.status === 403 && remoteResp.data?.error === 'pro_license_required') {
                this.storage.set({ efAccountProActive: false }, { skipSyncMark: true });
                this.setSyncStatus('error', 'Pro license required for Cloud Sync');
                return { ok: false, status: 403, error: 'pro_license_required' };
            }
            if (!remoteResp.ok) {
                this.setSyncStatus('offline', remoteResp.data?.message || 'Sync server unreachable — retrying');
                this.scheduleSyncRetry();
                return { ok: false, status: remoteResp.status, error: remoteResp.data?.error || 'pull_failed' };
            }

            this.lastSuccessfulPullAt = Date.now();
            this.syncRetryAttempt = 0;

            const remoteRev = Number(remoteResp.data.revision) || 0;
            const remoteDoc = remoteResp.data.document || null;
            const localBaseRev = Number(storage.efSyncBaseRevision) || 0;
            const localDoc = buildLocalSyncDocument(storage, deviceId);

            if (!remoteDoc) {
                return await this.pushWithConflictResolution(token, localDoc, 0, true);
            }

            if (!migrated) {
                if (hasSubstantiveLocalData(localDoc)) {
                    const merged = mergeSyncDocuments(localDoc, remoteDoc, 'initial-union');
                    this.applyDocumentToLocalStorage(merged, remoteRev, { broadcast: true });
                    return await this.pushWithConflictResolution(token, merged, remoteRev, true);
                }
                this.applyDocumentToLocalStorage(remoteDoc, remoteRev, { broadcast: true });
                this.storage.set({ efSyncMigrated: true }, { skipSyncMark: true });
                this.setSyncStatus('synced', 'Synced', { lastSyncedAt: Date.now() });
                return { ok: true, revision: remoteRev, action: 'initial-pull' };
            }

            if (!isDirty) {
                if (remoteRev > localBaseRev) {
                    this.applyDocumentToLocalStorage(remoteDoc, remoteRev, { broadcast: true });
                }
                this.setSyncStatus('synced', 'Synced', { lastSyncedAt: Date.now() });
                return { ok: true, revision: remoteRev, action: remoteRev > localBaseRev ? 'pulled' : 'up-to-date' };
            }

            let docToPush = localDoc;
            let targetBaseRev = localBaseRev;
            if (remoteRev > localBaseRev) {
                docToPush = mergeSyncDocuments(localDoc, remoteDoc, 'lww');
                this.applyDocumentToLocalStorage(docToPush, remoteRev, { broadcast: true });
                targetBaseRev = remoteRev;
            }
            return await this.pushWithConflictResolution(token, docToPush, targetBaseRev, false);
        })();

        try {
            return await this.syncInFlight;
        } finally {
            this.syncInFlight = null;
            if (this.syncRerunNeeded) {
                this.syncRerunNeeded = false;
                const rerunTimer = setTimeout(() => {
                    void this.runSyncCycle({ reason: 'coalesced' });
                }, 300);
                if (rerunTimer.unref) rerunTimer.unref();
            }
        }
    }

    async handleAuthRegister(message) {
        const resp = await this.syncApiFetch('/auth/register', {
            method: 'POST',
            body: { email: message.email, password: message.password }
        });
        return resp.ok
            ? { ok: true, ...resp.data }
            : { ok: false, error: resp.data?.error || 'register_failed', message: resp.data?.message || 'Registration failed' };
    }

    async handleAuthResendVerification(message) {
        const resp = await this.syncApiFetch('/auth/resend-verification', {
            method: 'POST',
            body: { email: message.email }
        });
        return resp.ok
            ? { ok: true, ...resp.data }
            : { ok: false, error: resp.data?.error || 'resend_failed', message: resp.data?.message || 'Failed to resend verification email' };
    }

    async handleAuthForgotPassword(message) {
        const resp = await this.syncApiFetch('/auth/forgot-password', {
            method: 'POST',
            body: { email: message.email }
        });
        return resp.ok
            ? { ok: true, ...resp.data }
            : { ok: false, error: resp.data?.error || 'forgot_failed', message: resp.data?.message || 'Failed to request password reset' };
    }

    async handleAuthChangePassword(message) {
        const storage = this.storage.get(['efAuthToken']);
        if (!storage.efAuthToken) {
            return { ok: false, error: 'not_signed_in', message: 'Please sign in first.' };
        }
        const resp = await this.syncApiFetch('/auth/change-password', {
            method: 'POST',
            token: storage.efAuthToken,
            body: { currentPassword: message.currentPassword, newPassword: message.newPassword }
        });
        return resp.ok
            ? { ok: true, ...resp.data }
            : { ok: false, error: resp.data?.error || 'change_password_failed', message: resp.data?.message || 'Password change failed' };
    }

    async handle2faSetup() {
        const storage = this.storage.get(['efAuthToken']);
        if (!storage.efAuthToken) {
            return { ok: false, error: 'not_signed_in', message: 'Please sign in first.' };
        }
        const resp = await this.syncApiFetch('/2fa/setup', { method: 'POST', token: storage.efAuthToken, body: {} });
        return resp.ok
            ? { ok: true, ...resp.data }
            : { ok: false, error: resp.data?.error || '2fa_setup_failed', message: resp.data?.message || '2FA setup failed' };
    }

    async handle2faEnable(message) {
        const storage = this.storage.get(['efAuthToken']);
        if (!storage.efAuthToken) {
            return { ok: false, error: 'not_signed_in', message: 'Please sign in first.' };
        }
        const resp = await this.syncApiFetch('/2fa/enable', {
            method: 'POST',
            token: storage.efAuthToken,
            body: { code: message.code }
        });
        if (resp.ok && resp.data.user) {
            this.storage.set({ efAccountTotpEnabled: Boolean(resp.data.user.totpEnabled) }, { skipSyncMark: true });
            this.broadcastAuthState();
        }
        return resp.ok
            ? { ok: true, ...resp.data, authState: this.computeAuthState() }
            : { ok: false, error: resp.data?.error || '2fa_enable_failed', message: resp.data?.message || 'Could not enable 2FA' };
    }

    async handle2faDisable(message) {
        const storage = this.storage.get(['efAuthToken']);
        if (!storage.efAuthToken) {
            return { ok: false, error: 'not_signed_in', message: 'Please sign in first.' };
        }
        const resp = await this.syncApiFetch('/2fa/disable', {
            method: 'POST',
            token: storage.efAuthToken,
            body: { password: message.password, code: message.code, backupCode: message.backupCode }
        });
        if (resp.ok && resp.data.user) {
            this.storage.set({ efAccountTotpEnabled: Boolean(resp.data.user.totpEnabled) }, { skipSyncMark: true });
            this.broadcastAuthState();
        }
        return resp.ok
            ? { ok: true, ...resp.data, authState: this.computeAuthState() }
            : { ok: false, error: resp.data?.error || '2fa_disable_failed', message: resp.data?.message || 'Could not disable 2FA' };
    }

    async handleAuthLogin(message) {
        const deviceId = this.getOrCreateDeviceId();
        const body = {
            email: message.email,
            password: message.password,
            deviceId,
            deviceLabel: message.deviceLabel || `Gemini with Easy Folders (${process.platform})`
        };
        if (message.totpCode) body.totpCode = message.totpCode;
        if (message.backupCode) body.backupCode = message.backupCode;

        const resp = await this.syncApiFetch('/auth/login', { method: 'POST', body });
        if (!resp.ok) {
            return {
                ok: false,
                status: resp.status,
                error: resp.data?.error || 'login_failed',
                message: resp.data?.message || 'Sign-in failed',
                totpRequired: Boolean(resp.data?.totpRequired)
            };
        }

        const user = resp.data.user || {};
        this.storage.set({
            efAuthToken: resp.data.token,
            efAuthTokenExpiresAt: resp.data.expiresAt || null,
            efAccountEmail: user.email || message.email,
            efAccountRole: user.role || 'user',
            efAccountProActive: Boolean(user.proActive),
            efAccountTotpEnabled: Boolean(user.totpEnabled),
            efSyncEnabled: true,
            efSyncStatus: {
                state: user.proActive ? 'syncing' : 'idle',
                lastSyncedAt: null,
                message: user.proActive ? 'Syncing...' : 'Signed in',
                updatedAt: Date.now()
            }
        }, { skipSyncMark: true });

        if (user.proActive) {
            this.storage.remove(['easyFoldersProKey', 'efLegacyGraceStartedAt'], { skipSyncMark: true });
            this.broadcastAuthState();
            const syncResult = await this.runSyncCycle({ reason: 'login', initialLogin: true, forcePull: true });
            return { ok: true, user, syncResult, authState: this.computeAuthState() };
        }

        const authState = this.broadcastAuthState();
        return {
            ok: true,
            user,
            needsLicenseBind: true,
            legacyKey: authState.legacyKey || '',
            authState
        };
    }

    async handleAuthAdoptSession(message) {
        const token = typeof message.token === 'string' ? message.token.trim() : '';
        if (!token) {
            return { ok: false, error: 'missing_token', message: 'Missing session token.' };
        }

        let meResp;
        try {
            meResp = await this.syncApiFetch('/auth/me', { method: 'GET', token });
        } catch {
            return { ok: false, error: 'network_error', message: 'Could not verify session with easyfolders.online.' };
        }

        if (!meResp.ok || !meResp.data || !meResp.data.user) {
            return {
                ok: false,
                status: meResp.status,
                error: meResp.data?.error || 'invalid_session',
                message: meResp.data?.message || 'Session token is not valid.'
            };
        }

        const user = meResp.data.user;
        this.storage.set({
            efAuthToken: token,
            efAuthTokenExpiresAt: message.expiresAt || null,
            efAccountEmail: user.email,
            efAccountRole: user.role || 'user',
            efAccountProActive: Boolean(user.proActive),
            efAccountTotpEnabled: Boolean(user.totpEnabled),
            efSyncEnabled: true,
            efSyncStatus: {
                state: user.proActive ? 'syncing' : 'idle',
                lastSyncedAt: null,
                message: user.proActive ? 'Syncing...' : 'Signed in',
                updatedAt: Date.now()
            }
        }, { skipSyncMark: true });

        if (user.proActive) {
            this.storage.remove(['easyFoldersProKey', 'efLegacyGraceStartedAt'], { skipSyncMark: true });
            this.broadcastAuthState();
            const syncResult = await this.runSyncCycle({ reason: 'login', initialLogin: true, forcePull: true });
            return {
                ok: true,
                user,
                syncResult,
                message: 'Connected to Gemini with Easy Folders! Cloud Sync is active.',
                authState: this.computeAuthState()
            };
        }

        const authState = this.broadcastAuthState();
        return {
            ok: true,
            user,
            needsLicenseBind: true,
            legacyKey: authState.legacyKey || '',
            message: 'Signed in to Gemini with Easy Folders! Bind your Pro license key to activate Cloud Sync.',
            authState
        };
    }

    async handleAuthBindLicense(message) {
        const storage = this.storage.get(['efAuthToken']);
        if (!storage.efAuthToken) {
            return { ok: false, error: 'not_signed_in', message: 'Please sign in to your Easy Folders account first.' };
        }
        const resp = await this.syncApiFetch('/license/bind', {
            method: 'POST',
            token: storage.efAuthToken,
            body: { licenseKey: message.licenseKey }
        });
        if (!resp.ok) {
            return {
                ok: false,
                status: resp.status,
                error: resp.data?.error || 'bind_failed',
                message: resp.data?.message || 'Could not bind license key'
            };
        }

        const user = resp.data.user || {};
        this.storage.set({
            efAccountProActive: Boolean(user.proActive),
            efAccountRole: user.role || 'user',
            efSyncEnabled: true
        }, { skipSyncMark: true });
        this.storage.remove(['easyFoldersProKey', 'efLegacyGraceStartedAt'], { skipSyncMark: true });
        this.broadcastAuthState();

        const syncResult = await this.runSyncCycle({ reason: 'license-bind', initialLogin: true, forcePull: true });
        return { ok: true, user, syncResult, authState: this.computeAuthState() };
    }

    async handleAuthRefreshMe() {
        const storage = this.storage.get(['efAuthToken']);
        if (!storage.efAuthToken) {
            return { ok: true, authState: this.computeAuthState() };
        }
        try {
            const resp = await this.syncApiFetch('/auth/me', { method: 'GET', token: storage.efAuthToken });
            if (resp.status === 401) {
                this.setSyncStatus('auth-expired', 'Session expired — sign in again');
                return { ok: false, status: 401, authState: this.computeAuthState() };
            }
            if (resp.ok && resp.data.user) {
                const u = resp.data.user;
                this.storage.set({
                    efAccountEmail: u.email,
                    efAccountRole: u.role || 'user',
                    efAccountProActive: Boolean(u.proActive),
                    efAccountTotpEnabled: Boolean(u.totpEnabled)
                }, { skipSyncMark: true });
                if (u.proActive) {
                    this.storage.remove(['easyFoldersProKey', 'efLegacyGraceStartedAt'], { skipSyncMark: true });
                }
            }
        } catch {
            // Offline: retain cached profile
        }
        return { ok: true, authState: this.broadcastAuthState() };
    }

    async handleAuthLogout(message = {}) {
        if (this.syncDebounceTimer) {
            clearTimeout(this.syncDebounceTimer);
            this.syncDebounceTimer = null;
        }
        if (this.syncRetryTimer) {
            clearTimeout(this.syncRetryTimer);
            this.syncRetryTimer = null;
        }

        const storage = this.storage.get(['efAuthToken']);
        if (storage.efAuthToken) {
            try {
                await this.syncApiFetch('/auth/logout', {
                    method: 'POST',
                    token: storage.efAuthToken,
                    body: { allDevices: Boolean(message.allDevices) }
                });
            } catch {
                // Proceed with local wipe even when offline
            }
        }

        // Option B: Clean local wipe on Sign Out (matches v2.1.0 extension rule)
        this.isApplyingRemoteSync = true;
        try {
            this.storage.remove([
                'efAuthToken',
                'efAuthTokenExpiresAt',
                'efAccountEmail',
                'efAccountRole',
                'efAccountProActive',
                'efAccountTotpEnabled',
                'efSyncMigrated',
                'efSyncBaseRevision',
                'efSyncPendingDirty',
                'efDeletedFolders',
                'efDeletedNotebooks',
                'efDeletedPrompts',
                'efDismissedNotebookIds',
                'easyFoldersProKey',
                'efLegacyGraceStartedAt'
            ], { skipSyncMark: true });

            this.storage.set({
                folders: [],
                folderStates: {},
                foldersHeight: 300,
                easyFoldersNotebooks: {},
                easyFoldersNotebookStates: {},
                easyFoldersNotebookSubfolderStates: {},
                easyFoldersPrompts: [],
                easyFoldersAiSettings: null,
                easyFoldersThemeOverride: null,
                settings: { theme: 'system', sidebarPosition: 'left' },
                efSyncStatus: {
                    state: 'local-only',
                    lastSyncedAt: null,
                    message: 'Signed out (local data wiped)'
                }
            }, { skipSyncMark: true });
        } finally {
            this.isApplyingRemoteSync = false;
        }

        this.broadcastMessage({
            type: 'syncStateApplied',
            cleared: true,
            folders: [],
            folderStates: {},
            foldersHeight: 300,
            easyFoldersNotebooks: {},
            easyFoldersNotebookStates: {},
            easyFoldersNotebookSubfolderStates: {},
            easyFoldersPrompts: [],
            easyFoldersThemeOverride: null
        });
        const authState = this.broadcastAuthState();
        return { ok: true, authState };
    }

    handleRecordTombstone(entity, id) {
        if (!id) return { ok: false };
        const keyMap = {
            folder: 'efDeletedFolders',
            notebook: 'efDeletedNotebooks',
            prompt: 'efDeletedPrompts'
        };
        const storageKey = keyMap[entity];
        if (!storageKey) return { ok: false };
        const res = this.storage.get([storageKey]);
        const map = pruneTombstones(res[storageKey] || {});
        map[String(id)] = Date.now();
        this.storage.set({ [storageKey]: map });
        return { ok: true };
    }

    async handleAiClassification(message) {
        const { provider, model, apiKey, conversations, categories, systemPrompt } = message;
        if (!provider || !model || !apiKey) throw new Error('AI settings not configured. Open AI Settings first.');
        if (!Array.isArray(conversations) || conversations.length === 0) throw new Error('No conversations to classify.');
        if (!Array.isArray(categories) || categories.length === 0) throw new Error('No folder categories configured.');
        return classifyBatchWithRetry(provider, model, apiKey, conversations, categories, systemPrompt);
    }

    async testAiConnection(message) {
        const { provider, model, apiKey } = message;
        if (!provider || !model || !apiKey) throw new Error('Missing provider, model, or API key.');
        const systemPrompt = 'You are a helpful assistant.';
        const userPrompt = 'Respond with exactly: {"status":"ok"}';
        let responseText;
        if (provider === 'gemini') {
            responseText = await callGeminiApi(model, apiKey, systemPrompt, userPrompt);
        } else if (provider === 'anthropic') {
            responseText = await callAnthropicApi(model, apiKey, systemPrompt, userPrompt);
        } else {
            responseText = await callOpenAiCompatibleApi(provider, model, apiKey, systemPrompt, userPrompt);
        }
        if (!responseText) {
            throw new Error('AI returned empty response. Check your API key.');
        }
    }

    /**
     * Dispatch a `chrome.runtime.sendMessage`-compatible payload and return the response.
     */
    async handleRuntimeMessage(message, sender = {}) {
        if (!message || typeof message !== 'object') return null;
        switch (message.type) {
            case 'queueNotebookDelete':
            case 'takePendingNotebookDelete': {
                let senderOrigin = '';
                try { senderOrigin = sender.url ? new URL(sender.url).origin : ''; } catch { senderOrigin = ''; }
                if (!sender.webContentsId || senderOrigin !== 'https://gemini.google.com') {
                    return null;
                }
                const key = `pendingNotebookDelete_${sender.webContentsId}`;
                if (message.type === 'queueNotebookDelete') {
                    const { notebookId, title, convId, originalTitle } = message;
                    this.storage.setSessionItem(key, {
                        notebookId,
                        title,
                        convId,
                        originalTitle,
                        expires: Date.now() + 60000
                    });
                    return { ok: true };
                }
                const entry = this.storage.takeSessionItem(key);
                if (!entry) return null;
                return entry.expires > Date.now() && entry.notebookId === message.notebookId ? entry : null;
            }

            case 'efAuthGetState':
                return { ok: true, authState: this.computeAuthState() };
            case 'efAuthRegister':
                return this.handleAuthRegister(message);
            case 'efAuthResendVerification':
                return this.handleAuthResendVerification(message);
            case 'efAuthForgotPassword':
                return this.handleAuthForgotPassword(message);
            case 'efAuthChangePassword':
                return this.handleAuthChangePassword(message);
            case 'ef2faSetup':
                return this.handle2faSetup();
            case 'ef2faEnable':
                return this.handle2faEnable(message);
            case 'ef2faDisable':
                return this.handle2faDisable(message);
            case 'efAuthLogin':
                return this.handleAuthLogin(message);
            case 'efAuthAdoptSession':
                return this.handleAuthAdoptSession(message);
            case 'efAuthBindLicense':
                return this.handleAuthBindLicense(message);
            case 'efAuthRefreshMe':
                return this.handleAuthRefreshMe();
            case 'efAuthLogout':
                return this.handleAuthLogout(message);
            case 'efSyncNow': {
                const res = await this.runSyncCycle({ reason: 'manual', forcePull: true });
                return { ...res, authState: this.computeAuthState() };
            }
            case 'efSyncPullIfNeeded':
                return this.runSyncCycle({ reason: 'tab-pull', forcePull: Boolean(message.force) });
            case 'efSetSyncEnabled': {
                this.storage.set({ efSyncEnabled: Boolean(message.enabled) }, { skipSyncMark: true });
                const authState = this.broadcastAuthState();
                if (message.enabled) {
                    void this.runSyncCycle({ reason: 're-enabled', forcePull: true });
                }
                return { ok: true, authState };
            }
            case 'efRecordTombstone':
                return this.handleRecordTombstone(message.entity, message.id);

            case 'getFolders': {
                const res = this.storage.get(['folders', 'folderStates', 'foldersHeight']);
                return {
                    folders: res.folders || [],
                    folderStates: res.folderStates || {},
                    foldersHeight: res.foldersHeight || 300
                };
            }
            case 'saveFolders': {
                const deviceId = this.getOrCreateDeviceId();
                const now = Date.now();
                const stampedFolders = Array.isArray(message.folders)
                    ? message.folders.map((f, idx) => ({
                        ...f,
                        updatedAt: Number(f.updatedAt) > 0 ? f.updatedAt : now,
                        updatedBy: f.updatedBy || deviceId,
                        order: idx
                    }))
                    : [];
                const dataToSave = { folders: stampedFolders };
                if (message.folderStates) dataToSave.folderStates = message.folderStates;
                if (message.foldersHeight) dataToSave.foldersHeight = message.foldersHeight;
                this.storage.set(dataToSave);
                this.broadcastMessage({ type: 'foldersUpdated', folders: stampedFolders }, sender.webContentsId || null);
                return { success: true };
            }
            case 'saveFolderStates':
                this.storage.set({ folderStates: message.folderStates || {} });
                this.broadcastMessage({ type: 'folderStatesUpdated', folderStates: message.folderStates || {} }, sender.webContentsId || null);
                return { success: true };
            case 'getSettings':
                return { settings: this.storage.get(['settings']).settings || {} };
            case 'saveSettings':
                this.storage.set({ settings: message.settings });
                return { success: true };

            case 'aiClassifyConversations': {
                try {
                    const classifications = await this.handleAiClassification(message);
                    return { success: true, classifications };
                } catch (err) {
                    return { success: false, error: String(err && err.message ? err.message : err) };
                }
            }
            case 'aiTestConnection': {
                try {
                    await this.testAiConnection(message);
                    return { success: true };
                } catch (err) {
                    return { success: false, error: String(err && err.message ? err.message : err) };
                }
            }
            default:
                return undefined;
        }
    }
}

module.exports = {
    SYNCED_KEYS,
    TOMBSTONE_KEYS,
    AUTH_AND_SYNC_KEYS,
    buildLocalSyncDocument,
    mergeSyncDocuments,
    hasSubstantiveLocalData,
    EasyFoldersSyncService
};
