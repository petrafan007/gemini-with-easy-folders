// Easy Folders for Gemini - Production Version (Updated by Gemini)

(function () {

    'use strict';



    // Prevent multiple initializations

    if (window.EasyFoldersLoaded) {

        return;

    }

    function getNormalizedConversationUrlKey(conversation) {
        if (!conversation) return null;
        if (typeof conversation !== 'string' && conversation.gemConversationId) {
            const idKey = buildConversationIdKey(conversation.gemConversationId);
            if (idKey) return idKey;
        }
        const rawUrl = typeof conversation === 'string' ? conversation : conversation.url;
        return getConversationComparisonKeyFromUrl(rawUrl);
    }

    function getConversationIdFromConv(conversation) {
        if (!conversation) return null;
        if (typeof conversation !== 'string' && conversation.gemConversationId) {
            return conversation.gemConversationId;
        }
        const url = typeof conversation === 'string' ? conversation : conversation.url || '';
        return extractConversationId(url);
    }

    function conversationMatchesEntryMetadata(conversation, entry) {
        if (!conversation || !entry) return false;
        const conversationKey = getConversationEntryComparisonKey(conversation);
        const entryKey = entry.comparisonKey;
        if (entryKey && conversationKey && entryKey === conversationKey) {
            return true;
        }
        const conversationId = getConversationIdFromConv(conversation);
        const normalizedConversationId = conversationId ? conversationId.toLowerCase() : null;
        if (entry.normalizedConversationId && normalizedConversationId && entry.normalizedConversationId === normalizedConversationId) {
            return true;
        }
        const conversationUrl = typeof conversation === 'string' ? conversation : (conversation.url || '');
        const normalizedConversationUrl = conversationUrl ? normalizeConversationUrl(conversationUrl) : '';
        const normalizedConversationUrlKey = normalizedConversationUrl ? normalizedConversationUrl.toLowerCase() : null;
        if (entry.normalizedUrlKey && normalizedConversationUrlKey && entry.normalizedUrlKey === normalizedConversationUrlKey) {
            return true;
        }
        return false;
    }

    window.EasyFoldersLoaded = true;



    // --- STATE ---

    let foldersContainer, folderList, searchInput, resizableWrapper; // Add resizableWrapper reference

    let folders = [];
    let foldersLoaded = false;

    let folderStates = {}; // Track which folders are expanded/collapsed

    let savedFoldersHeight = 300; // Default height, will be loaded from storage

    let isInitialized = false; // Flag to ensure main initialization runs only once

    const EF_RELEASE_NOTES = {
        "2.1.0": [
            "Notebook-Linked Easy Folders (Pro): Native Gemini Notebooks automatically sync as Easy Folders with subfolders, colors, auto-capture, drag-and-drop move, and Open Notebook",
            "Convert to Notebook (Pro): Link any existing Easy Folder to a matching-title Gemini Notebook while keeping your folder, colors, and subfolders intact",
            "Pro Cloud Sync: Sign in to an Easy Folders Pro account to sync folders, subfolders, prompts, theme, and encrypted AI settings across unlimited devices",
            "Free tier remains 100% local in your browser with zero sync network calls; existing v2.0.2 Pro license holders get a 30-day grace period to link their saved key",
            "Gemini Gems folder automation has been retired; existing Gem folders were safely converted into regular folders with all chats preserved"
        ],
        "1.24.0": [
            "Header UI completely revamped with centered, scaled logos and dedicated Dark Mode variants",
            "App background is now perfectly transparent, seamlessly matching Gemini's native colors",
            "Redesigned the main menu actions with beautiful colored, rounded-square iconography",
            "The 3-dot context menu button is now completely theme-aware",
            "Added seamless SPA navigation without page reloads",
            "Automatic synchronization with deleted conversations",
            "Dynamic update notifications added"
        ]
    };

    const EASY_FOLDERS_INIT_DELAY = 500;



    // Drag and Drop State

    let draggedElement = null;
    let dragGhostElement = null; // Floating ghost that follows the cursor
    let dragGhostOffsetX = 0;
    let dragGhostOffsetY = 0;

    let draggedData = null; // Stores { type: 'conversation'|'folder', ...details }

    let autoScrollInterval = null;

    let dragTimer = null; // Used for click-and-hold drag initiation

    let dragStarted = false; // True if a drag operation is actively in progress

    let mouseDownTarget = null; // Element that initiated the mousedown
    let pendingHeaderDrag = false;

    let mouseDownTime = 0;

    let mouseDownPos = { x: 0, y: 0 };



    // Observers

    let conversationObserver = null;

    let gemObserver = null;

    let mainObserver = null; // New consolidated observer

    let observerDebounceTimer = null; // Debounce timer for observer callbacks



    // Tracking for injected elements to prevent duplicates

    let injectedConversations = new Set();

    let injectedGems = new Set();

    let captureAttempts = new Set(); // Track URLs we've already attempted to auto-capture
    const conversationGemCache = new Map(); // conversationId (lowercase) -> gemId
    const GEM_HEADER_BUTTON_ID = 'easy-folders-gem-add-btn';
    const GEM_HEADER_BUTTON_CLASS = 'easy-folders-gem-header-btn';
    const EASY_FOLDERS_INTRO_TUTORIAL_SEEN_KEY = 'easyFoldersIntroTutorialSeen';
    const GEM_TITLE_CACHE_KEY = 'easyFoldersGemTitleCache';
    const AI_SETTINGS_KEY = 'easyFoldersAiSettings';
    const AI_PROVIDERS = [
        { id: 'gemini', name: 'Google Gemini', models: ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3.1-flash-lite'] },
        { id: 'openai', name: 'OpenAI', models: ['gpt-5.4-nano', 'gpt-4.1-nano', 'gpt-4.1-mini'] },
        { id: 'xai', name: 'xAI (Grok)', models: ['grok-4.1-fast', 'grok-4.3'] },
        { id: 'anthropic', name: 'Anthropic (Claude)', models: ['claude-haiku-4.5', 'claude-sonnet-4.6'] },
        { id: 'zai', name: 'Z.AI', models: ['glm-4.7-flash', 'glm-4.7-flashx', 'glm-4.7'] }
    ];

    const DEFAULT_AI_CATEGORIES = [
        "Technology", "Food", "Health", "Politics", "Weather",
        "Education", "Fun", "Computers", "Life", "Spirituality",
        "Work", "Tools", "Family & Friends", "Finance", "News",
        "Image Generation", "Video Generation", "Music", "Home Improvement", "Other"
    ];
    const gemTitleCache = new Map(); // gemId (lowercase) -> real gem title
    let lastKnownGemContext = null;
    let autoScrollNoticeElement = null;
    let introTutorialOpen = false;
    let introTutorialSeenCheckStarted = false;

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function isContextValid() {
        try { /* ignore */ 
            if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
                return true;
            }
        } catch (e) { }
        try { /* ignore */ 
            if (mainObserver) {
                mainObserver.disconnect();
                mainObserver = null;
            }
            if (conversationObserver) {
                conversationObserver.disconnect();
                conversationObserver = null;
            }
            if (gemObserver) {
                gemObserver.disconnect();
            }
        } catch (e) { }
        return false;
    }

    function safeStorageSet(payload, callback) {
        if (!isContextValid()) {
            if (typeof callback === 'function') callback(false);
            return false;
        }
        try { /* ignore */ 
            chrome.storage.local.set(payload, () => {
                if (chrome.runtime.lastError) {
                    console.warn('[Easy Folders] storage.set failed:', chrome.runtime.lastError.message);
                    if (typeof callback === 'function') callback(false);
                    return;
                }
                if (typeof callback === 'function') callback(true);
            });
            return true;
        } catch (error) {
            console.warn('[Easy Folders] storage.set threw:', error);
            if (typeof callback === 'function') callback(false);
            return false;
        }
    }

    const RESERVED_GEM_ID_WORDS = new Set(['view', 'create', 'chat', 'edit', 'manage', 'library', 'explore', 'normal', 'default', 'null', 'undefined', 'none', 'false', 'true', 'gemini', 'google', 'bard']);

    function sanitizeGemId(value) {
        if (!value) return null;
        const s = String(value).trim();
        const lower = s.toLowerCase();

        // Remove any surrounding quotes or backslashes that might have survived regex
        const cleaned = lower.replace(/["'\\]/g, '');

        if (RESERVED_GEM_ID_WORDS.has(cleaned)) return null;

        // Gem IDs are typically alphanumeric, often hex-like or UUID-like
        // Real Gem IDs in Gemini are usually 12+ characters
        // If it's too short, it's likely not a real Gem ID (e.g. "normal" is 6)
        if (cleaned.length < 8) return null;

        return value;
    }

    let persistentGemMappingSaveTimer = null;
    function rememberConversationGemMapping(conversationId, gemId) {
        if (!conversationId || !gemId) return;
        const normalizedId = conversationId.toLowerCase();
        const sanitizedGemId = sanitizeGemId(gemId);
        if (!sanitizedGemId) return;
        conversationGemCache.set(normalizedId, sanitizedGemId);

        clearTimeout(persistentGemMappingSaveTimer);
        persistentGemMappingSaveTimer = setTimeout(() => {
            const obj = Object.fromEntries(conversationGemCache);
            safeStorageSet({ easyFoldersGemMapping: obj });
        }, 1000);
    }

    let persistentGemTitleCacheSaveTimer = null;
    function rememberGemTitle(gemId, title) {
        const normalizedGemId = sanitizeGemId(gemId);
        const normalizedTitle = normalizeGemTitleForFolder(title, normalizedGemId);
        if (!normalizedGemId || !isValidGemName(normalizedTitle)) return;

        gemTitleCache.set(normalizedGemId.toLowerCase(), normalizedTitle);
        clearTimeout(persistentGemTitleCacheSaveTimer);
        persistentGemTitleCacheSaveTimer = setTimeout(() => {
            safeStorageSet({ [GEM_TITLE_CACHE_KEY]: Object.fromEntries(gemTitleCache) });
        }, 1000);
    }

    function getCachedGemTitle(gemId) {
        const normalizedGemId = sanitizeGemId(gemId);
        if (!normalizedGemId) return null;
        const cachedTitle = gemTitleCache.get(normalizedGemId.toLowerCase());
        return isValidGemName(cachedTitle) ? cachedTitle : null;
    }

    // --- GEM HEADER ADD BUTTON ---

    function getActiveGemConversationContextFromSidebar() {
        const activeSelectors = [
            '[data-test-id="conversation"][aria-selected="true"]',
            'recent-chat-list-item[aria-selected="true"]',
            'recent-chat-list-item[aria-current="true"]',
            'recent-chat-list-item[data-selected="true"]',
            'recent-chat-list-item[data-active="true"]',
            'recent-chat-list-item[selected]',
            'recent-chat-list-item[active]',
            'recent-chat-list-item.active',
            'recent-chat-list-item.selected',
            '.conversation-item[aria-selected="true"]',
            '.conversation-item.active',
            '[role="button"][aria-selected="true"]',
            '[data-active-conversation="true"]',
            '.conversation-item[data-active="true"]'
        ];
        for (const selector of activeSelectors) {
            const element = document.querySelector(selector);
            if (!element) continue;
            const href = extractHrefFromConversationElement(element);
            const normalized = href ? normalizeConversationUrl(href) : null;
            const convIdFromJslog = extractConversationIdFromJslog(element);
            const convIdFromUrl = normalized ? extractConversationId(normalized) : (href ? extractConversationId(href) : null);
            const conversationId = convIdFromJslog || convIdFromUrl;
            if (!conversationId) continue;
            const comparisonKey = getConversationComparisonKeyFromUrl(normalized || href);
            let gemId = null;
            const urlToUse = normalized || href || '';
            const gemMatch = urlToUse.match(/\/gem\/([^\/\?#]+)\/([^\/\?#]+)/) || urlToUse.match(/\/gems\/([^\/\?#]+)\/([^\/\?#]+)/);
            if (gemMatch) {
                gemId = sanitizeGemId(gemMatch[1]);
            }
            if (!gemId) {
                gemId = getPathGemId();
            }
            const context = {
                gemId,
                conversationId,
                url: urlToUse,
                comparisonKey
            };
            if (gemId) {
                rememberConversationGemMapping(conversationId, gemId);
            }
            lastKnownGemContext = context;
            return context;
        }
        return null;
    }

    function getPathGemId() {
        const match = window.location.pathname.match(/\/gem\/([^\/]+)/);
        return match ? sanitizeGemId(match[1]) : null;
    }

    function getGemFolderForContext(context) {
        if (!Array.isArray(folders) || folders.length === 0) return null;
        const candidateIds = [];
        if (context?.gemId) candidateIds.push(context.gemId);
        const pathGemId = getPathGemId();
        if (pathGemId && !candidateIds.includes(pathGemId)) {
            candidateIds.push(pathGemId);
        }
        for (const candidate of candidateIds) {
            if (!candidate) continue;
            const folder = folders.find(f => f.gemId === candidate);
            if (folder) return folder;
        }
        return null;
    }

    function getCurrentGemConversationContext() {
        const url = window.location.href;
        const pathMatch = url.match(/\/gem\/([^\/\?#]+)\/([^\/\?#]+)/) || url.match(/\/gems\/([^\/\?#]+)\/([^\/\?#]+)/);
        const pathGemId = getPathGemId();
        let baseContext = null;

        if (pathMatch) {
            const gemId = sanitizeGemId(pathMatch[1]) || pathGemId;
            const conversationId = pathMatch[2];
            if (gemId && conversationId) {
                const normalizedUrl = normalizeConversationUrl(url) || url;
                baseContext = {
                    isGem: true,
                    gemId,
                    conversationId,
                    url: normalizedUrl,
                    comparisonKey: getConversationComparisonKeyFromUrl(normalizedUrl)
                };
            }
        }

        const sidebarContext = getActiveGemConversationContextFromSidebar();

        if (baseContext) {
            if (!baseContext.gemId && (sidebarContext?.gemId || pathGemId)) {
                baseContext.gemId = sidebarContext?.gemId || pathGemId;
            }
            if (!baseContext.comparisonKey) {
                baseContext.comparisonKey = getConversationComparisonKeyFromUrl(baseContext.url);
            }
            if (baseContext.gemId) {
                rememberConversationGemMapping(baseContext.conversationId, baseContext.gemId);
            }
            lastKnownGemContext = baseContext;
            return baseContext;
        }

        if (sidebarContext && sidebarContext.conversationId) {
            const resolvedGemId = sidebarContext.gemId || pathGemId || lastKnownGemContext?.gemId || null;
            const resolvedContext = {
                isGem: true,
                gemId: resolvedGemId,
                conversationId: sidebarContext.conversationId,
                url: sidebarContext.url,
                comparisonKey: sidebarContext.comparisonKey || getConversationComparisonKeyFromUrl(sidebarContext.url)
            };
            if (resolvedGemId) {
                rememberConversationGemMapping(resolvedContext.conversationId, resolvedGemId);
            }
            lastKnownGemContext = resolvedContext;
            return resolvedContext;
        }

        if (lastKnownGemContext) {
            if (!pathGemId || !lastKnownGemContext.gemId || lastKnownGemContext.gemId === pathGemId) {
                return lastKnownGemContext;
            }
        }

        return { isGem: false };
    }

    async function findRecentConversationTitleForContext(context) {
        if (!context) return null;
        const loweredId = context.conversationId ? context.conversationId.toLowerCase() : null;
        const normalizedUrl = context.url ? normalizeConversationUrl(context.url) : null;
        const normalizedUrlKey = normalizedUrl ? normalizedUrl.toLowerCase() : null;
        const comparisonKey = context.comparisonKey || (normalizedUrl ? getConversationComparisonKeyFromUrl(normalizedUrl) : null);

        const candidateSnapshots = new Map();

        const addMatchingElements = (selector) => {
            if (!selector) return;
            document.querySelectorAll(selector).forEach(element => {
                const snapshot = buildRecentSnapshotFromElement(element);
                if (snapshot) upsertRecentSnapshot(candidateSnapshots, snapshot);
            });
        };

        if (loweredId) {
            const idFragment = loweredId.replace(/[^a-z0-9]/gi, '');
            const idSelectors = [
                `a[href*="${loweredId}"]`,
                `a[href*="${idFragment}"]`,
                `[role="listitem"][data-url*="${loweredId}"]`,
                `[role="listitem"][data-url*="${idFragment}"]`,
                `[role="listitem"][data-conversation-id*="${loweredId}"]`
            ];
            idSelectors.forEach(addMatchingElements);
        }

        if (normalizedUrl) {
            const urlSelectors = [
                `a[href="${normalizedUrl}"]`,
                `a[href*="${normalizedUrl}"]`,
                `[data-url="${normalizedUrl}"]`,
                `[data-url*="${normalizedUrl}"]`
            ];
            urlSelectors.forEach(addMatchingElements);
        }

        const matchesContext = (snapshot) => {
            if (!snapshot) return false;
            if (comparisonKey && snapshot.comparisonKey && snapshot.comparisonKey === comparisonKey) return true;
            if (loweredId && snapshot.normalizedConversationId && snapshot.normalizedConversationId === loweredId) return true;
            if (normalizedUrlKey && snapshot.normalizedUrlKey && snapshot.normalizedUrlKey === normalizedUrlKey) return true;
            return false;
        };

        // First check already gathered candidate snapshots
        for (const snapshot of candidateSnapshots.values()) {
            if (!matchesContext(snapshot)) continue;
            const title = snapshot.displayTitle || extractConversationTitle(snapshot.element);
            if (title) return title;
        }

        // Next check all gathered Recent snapshots
        const gatheredSnapshots = await gatherAllRecentConversationElements({ performScrollScan: false });
        for (const snapshot of gatheredSnapshots) {
            if (!matchesContext(snapshot)) continue;
            const title = snapshot.displayTitle || extractConversationTitle(snapshot.element);
            if (title) return title;
        }

        return null;
    }

    function removeGemConversationHeaderButton() {
        const existing = document.getElementById(GEM_HEADER_BUTTON_ID);
        if (existing) {
            const parent = existing.parentElement;
            if (parent && parent.classList) {
                parent.classList.remove('easy-folders-chat-container-relative');
            }
            existing.remove();
        }
    }

    function findGeminiHeaderNodes() {
        const chatContainer =
            document.querySelector('.chat-container') ||
            document.querySelector('.content-container') ||
            document.querySelector('[data-test-id="chat-history-container"]')?.closest('.chat-container') ||
            document.querySelector('chat-window .chat-container');

        if (chatContainer) {
            return {
                header: chatContainer,
                label: chatContainer,
                insertInsideLabel: false,
                anchorType: 'chat'
            };
        }

        const topBar = document.querySelector('.top-bar-actions');
        const findTextMatch = (root) => {
            if (!root) return null;
            const textNodes = root.querySelectorAll('*');
            for (const node of textNodes) {
                if (!node || node.closest('.easy-folders-container')) continue;
                const text = node.textContent?.trim();
                if (text && /gemini/i.test(text)) {
                    return node;
                }
            }
            const text = root.textContent?.trim();
            if (text && /gemini/i.test(text)) return root;
            return null;
        };

        if (topBar) {
            const centerSection = topBar.querySelector('.center-section');
            const titleSpan = topBar.querySelector('[data-test-id="app-bar-title"]') ||
                topBar.querySelector('[data-test-id="top-bar-title"]') ||
                findTextMatch(centerSection) ||
                findTextMatch(topBar);

            if (titleSpan) {
                return {
                    header: topBar,
                    label: titleSpan,
                    insertInsideLabel: false
                };
            }

            if (centerSection) {
                return {
                    header: topBar,
                    label: centerSection,
                    insertInsideLabel: true
                };
            }

            return {
                header: topBar,
                label: topBar.querySelector('.left-section') || topBar,
                insertInsideLabel: true
            };
        }

        const headerSelectors = [
            'header[role="banner"]',
            '[role="banner"]',
            'header',
            'c-wiz[role="banner"]',
            'div[data-header-title]',
            'div[class*="top-bar"]',
            'div[class*="topbar"]',
            'div[class*="app-header"]',
            'div[class*="shell-header"]',
            'div[class*="global-header"]',
            'div[data-test-id*="header"]',
            'nav',
            'c-wiz[data-sitename]',
            'div[aria-label*="Gemini"]'
        ];
        const uniqueHeaders = [];
        const addHeader = (node) => {
            if (!node || node.closest('.easy-folders-container')) return;
            if (!uniqueHeaders.includes(node)) uniqueHeaders.push(node);
        };
        headerSelectors.forEach(selector => document.querySelectorAll(selector).forEach(addHeader));

        const labelSelectors = [
            '[data-header-title]',
            '[aria-label*="Gemini" i]',
            '[title*="Gemini" i]',
            'h1',
            'h2',
            'span',
            'div',
            'button',
            'a',
            'strong',
            'em'
        ];

        const findLabelInside = (root) => {
            if (!root) return null;
            for (const selector of labelSelectors) {
                const nodes = root.querySelectorAll(selector);
                const label = Array.from(nodes).find(node => {
                    const text = node.textContent?.trim();
                    return text && /gemini/i.test(text);
                });
                if (label) return label;
            }
            return null;
        };

        for (const header of uniqueHeaders) {
            const label = findLabelInside(header);
            if (label) return { header, label, insertInsideLabel: false };
        }

        const attributeLabelSelectors = [
            '[aria-label*="Gemini" i]',
            '[title*="Gemini" i]',
            '[data-title*="Gemini" i]',
            '[data-tooltip*="Gemini" i]'
        ];
        for (const selector of attributeLabelSelectors) {
            const label = document.querySelector(selector);
            if (label) {
                const header = label.closest(headerSelectors.join(',')) || label.parentElement || document.body;
                if (!header.closest('.easy-folders-container')) {
                    return { header, label, insertInsideLabel: false };
                }
            }
        }

        const textLabel = Array.from(document.querySelectorAll('span,div,button,a,h1,h2,strong,em'))
            .find(node => {
                if (node.closest('.easy-folders-container')) return false;
                const text = node.textContent?.trim();
                return text && text.length <= 20 && /gemini/i.test(text);
            });
        if (textLabel) {
            const header = textLabel.closest(headerSelectors.join(',')) || textLabel.parentElement || document.body;
            return { header, label: textLabel, insertInsideLabel: false };
        }

        const fallbackHeader = uniqueHeaders[0] || document.body;
        return { header: fallbackHeader, label: null, insertInsideLabel: false };
    }

    function updateGemConversationHeaderButton() {
        removeGemConversationHeaderButton();
        return;
        /* Deprecated in v2.1.0 */
        const { header, label, insertInsideLabel, anchorType } = findGeminiHeaderNodes();
        if (!header) {
            removeGemConversationHeaderButton();
            return;
        }
        const context = getCurrentGemConversationContext();
        if (!context.isGem || !context.conversationId) {
            removeGemConversationHeaderButton();
            return;
        }
        const gemFolder = getGemFolderForContext(context);
        if (!gemFolder) {
            removeGemConversationHeaderButton();
            return;
        }
        const lowerContextId = context.conversationId.toLowerCase();
        const existsInFolder = gemFolder.conversations.some(conv => {
            const convId = getConversationIdFromConv(conv);
            const normalizedConvId = convId ? convId.toLowerCase() : null;
            const normalizedKey = getNormalizedConversationUrlKey(conv);
            return (normalizedKey && context.comparisonKey && normalizedKey === context.comparisonKey) ||
                (normalizedConvId && normalizedConvId === lowerContextId);
        });
        let button = document.getElementById(GEM_HEADER_BUTTON_ID);
        if (!button) {
            button = document.createElement('button');
            button.id = GEM_HEADER_BUTTON_ID;
            button.type = 'button';
            button.className = GEM_HEADER_BUTTON_CLASS;
            button.innerHTML = efHtml(icons.plus);
        } else {
            button.classList.add(GEM_HEADER_BUTTON_CLASS);
        }
        button.onclick = handleGemHeaderButtonClick;
        button.dataset.gemId = context.gemId;
        button.dataset.conversationId = context.conversationId;

        // Use a data attribute instead of the hard HTML disabled property so clicks still trigger toasts
        button.dataset.disabled = existsInFolder ? 'true' : 'false';
        button.classList.toggle('easy-folders-gem-header-btn-disabled', existsInFolder);
        button.title = existsInFolder ? 'Conversation already in this folder' : 'Add conversation to gem folder';
        const targetParent = label?.parentElement || header;
        const useChatAnchor = anchorType === 'chat';
        if (useChatAnchor) {
            button.classList.add('easy-folders-gem-header-btn-chat');
            header.classList.add('easy-folders-chat-container-relative');
        } else {
            button.classList.remove('easy-folders-gem-header-btn-chat');
            header?.classList?.remove('easy-folders-chat-container-relative');
        }

        const insertTarget = useChatAnchor ? header : (label || targetParent);
        if (insertInsideLabel && !useChatAnchor && label) {
            label.appendChild(button);
        } else if (!button.parentElement) {
            insertTarget.appendChild(button);
        } else if (button.parentElement !== insertTarget) {
            insertTarget.appendChild(button);
        }
    }

    async function handleGemHeaderButtonClick(event) {
        event.preventDefault();
        event.stopPropagation();
        const button = event.currentTarget;

        if (button.dataset.disabled === 'true') {
            showTemporaryMessage('This conversation is already automatically linked to the gem folder.');
            return;
        }
        try { /* ignore */ 
            const context = getCurrentGemConversationContext();
            if (!context.isGem || !context.conversationId) {
                showTemporaryMessage('Open a gem conversation to add it.');
                return;
            }
            const gemFolder = getGemFolderForContext(context);
            if (!gemFolder) {
                showTemporaryMessage('Create a folder for this gem first.');
                return;
            }
            const lowerContextId = context.conversationId.toLowerCase();
            const alreadyExists = gemFolder.conversations.some(conv => {
                const convId = getConversationIdFromConv(conv);
                const normalizedConvId = convId ? convId.toLowerCase() : null;
                const normalizedKey = getNormalizedConversationUrlKey(conv);
                return (normalizedKey && context.comparisonKey && normalizedKey === context.comparisonKey) ||
                    (normalizedConvId && normalizedConvId === lowerContextId);
            });
            if (alreadyExists) {
                showTemporaryMessage('Conversation already exists in this folder.');
                return;
            }
            let title = await findRecentConversationTitleForContext(context);
            if (!title && context.conversationId) {
                // If it's a Custom Gem and the sidebar is hidden, the exact title is not in the DOM.
                // We must use the background lookup tab to fetch the true title generated by Gemini.
                const info = await resolveGemConversationInfoViaLookupTab(context.conversationId);
                if (info && info.conversationTitle && !info.error) {
                    title = info.conversationTitle;
                }
            }
            if (!title) {
                title = 'Untitled conversation';
            }
            const newConversation = {
                url: context.url || window.location.href,
                title,
                addedAt: new Date().toISOString(),
                source: 'header-add-button',
                gemId: gemFolder.gemId || context.gemId,
                gemConversationId: context.conversationId
            };
            gemFolder.conversations.push(newConversation);
            rememberConversationGemMapping(context.conversationId, context.gemId);
            saveFolders();
            updateFolderDisplay(); cleanupVestigialButtons();
            showTemporaryMessage(`Added "${title}" to "${gemFolder.name}".`);
        } catch (error) {
            console.error('[Easy Folders] Failed to add conversation via header button:', error);
            showTemporaryMessage('Unable to add conversation. Check console for details.');
        } finally {
            updateGemConversationHeaderButton();
        }
    }



    let bulkScanInProgress = false; // Prevent concurrent bulk scans

    let activeSortMenu = null;

    let activeSortFolderId = null;

    let activeSortButton = null;

    let activeContextMenu = null;

    let activeContextMenuButton = null;

    let sortMenuOutsideClickHandlerBound = false;



    const SORT_OPTIONS = [

        { id: 'date_desc', label: 'Sort by Date Descending' },

        { id: 'date_asc', label: 'Sort by Date Ascending' },

        { id: 'title_asc', label: 'Sort A-Z Ascending' },

        { id: 'title_desc', label: 'Sort Z-A Descending' }

    ];

    const DEFAULT_SORT_OPTION = 'date_desc';



    const titleCollator = new Intl.Collator(undefined, {

        sensitivity: 'base',

        ignorePunctuation: true,

        numeric: false

    });



    // --- MESSAGING SYSTEM ---

    // Listen for messages from background script

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

        switch (message.type) {

            case 'captchaRequiresAttention':
                if (!bulkScanInProgress || !bulkScanModalInstance) {
                    sendResponse({ success: true, ignored: true });
                    return false;
                }
                if (bulkScanCancelRequested) {
                    sendResponse({ success: true, ignored: true });
                    return false;
                }
                if (message?.token && bulkScanResolvedLookupTokens.has(message.token)) {
                    sendResponse({ success: true, ignored: true });
                    return false;
                }
                pauseBulkScanForCaptcha(message);
                showBulkScanCaptchaWarning(message);
                sendResponse({ success: true });
                return false;

            case 'syncStateApplied': {
                if (message.cleared) {
                    efDismissedNotebookIds.clear();
                    efSeenSidebarNotebooks.clear();
                }
                folders = Array.isArray(message.folders) ? message.folders : [];
                folderStates = message.folderStates || {};
                if (message.foldersHeight) {
                    savedFoldersHeight = message.foldersHeight;
                    if (resizableWrapper) {
                        resizableWrapper.style.height = `${savedFoldersHeight}px`;
                    }
                }
                if (message.easyFoldersNotebooks && typeof message.easyFoldersNotebooks === 'object') {
                    notebooksMapping = message.easyFoldersNotebooks;
                }
                if (message.easyFoldersNotebookStates && typeof message.easyFoldersNotebookStates === 'object') {
                    notebookStates = message.easyFoldersNotebookStates;
                }
                if (message.easyFoldersNotebookSubfolderStates && typeof message.easyFoldersNotebookSubfolderStates === 'object') {
                    subfolderStates = message.easyFoldersNotebookSubfolderStates;
                }
                if (Array.isArray(message.easyFoldersPrompts)) {
                    cachedPrompts = message.easyFoldersPrompts;
                }
                let syncedGemConverted = 0;
                const syncConvNow = Date.now();
                folders.forEach(f => {
                    if (f && f.gemId) {
                        if (!f.legacyGemId) f.legacyGemId = String(f.gemId);
                        f.gemId = null;
                        f.updatedAt = syncConvNow;
                        syncedGemConverted += 1;
                    }
                    if (folderStates[f.id] === undefined) folderStates[f.id] = false;
                    if (!isValidSortOption(f.sortOption)) f.sortOption = DEFAULT_SORT_OPTION;
                    if (!f.fontColor) f.fontColor = getDefaultFolderFontColor();
                });
                seedFolderFingerprints(folders);
                foldersLoaded = true;
                if (syncedGemConverted > 0) {
                    saveFolders();
                    chrome.storage.local.set({
                        efGemConversionDone: true,
                        efGemConversionCount: syncedGemConverted,
                        efGemConversionNoticeDismissed: false
                    }, () => {
                        renderSyncAndNoticeBanner();
                    });
                }
                updateFolderDisplay();
                cleanupVestigialButtons();
                if (typeof injectNotebookChevrons === 'function') injectNotebookChevrons();
                if (typeof syncCurrentNotebookPageChats === 'function') syncCurrentNotebookPageChats();
                if (typeof detectAndApplyTheme === 'function') detectAndApplyTheme();
                break;
            }

            case 'authStateChanged': {
                if (message.authState) {
                    applyAuthStateInContent(message.authState);
                }
                break;
            }

            case 'openAccountModal': {
                showProAccountModal();
                sendResponse({ success: true });
                break;
            }

            case 'foldersUpdated': {

                // Update local state and re-render only if content has changed

                const newFoldersJson = JSON.stringify(message.folders);

                const currentFoldersJson = JSON.stringify(folders);

                if (newFoldersJson !== currentFoldersJson) {

                    folders = message.folders || [];

                    // Ensure folderStates are preserved if possible or initialized

                    if (message.folderStates) {

                        folderStates = message.folderStates;

                    } else {

                        // If no states provided, initialize to collapsed

                        folders.forEach(f => {

                            if (folderStates[f.id] === undefined) {

                                folderStates[f.id] = false;

                            }

                        });

                    }

                    // Ensure each folder has a valid sort option

                    folders.forEach(f => {

                        if (!isValidSortOption(f.sortOption)) {

                            f.sortOption = DEFAULT_SORT_OPTION;

                        }

                    });

                    updateFolderDisplay(); cleanupVestigialButtons();

                }

                break;
            }

            case 'folderStatesUpdated':

                if (message.folderStates) {

                    const currentStatesJson = JSON.stringify(folderStates);

                    const incomingStatesJson = JSON.stringify(message.folderStates);

                    if (incomingStatesJson !== currentStatesJson) {

                        folderStates = message.folderStates || {};

                        updateFolderDisplay();

                    }

                }

                break;

            case 'refreshFolders':

                loadFolders(); // Force reload from storage

                sendResponse({ success: true });

                break;

            case 'resetExtension':

                // Clean up all observers and re-initialize

                if (mainObserver) {

                    mainObserver.disconnect();

                }

                if (conversationObserver) {

                    conversationObserver.disconnect();

                }

                if (gemObserver) {

                    gemObserver.disconnect();

                }

                if (observerDebounceTimer) {

                    clearTimeout(observerDebounceTimer);

                }

                // Reset initialization flag to allow re-initialization

                isInitialized = false;

                window.EasyFoldersLoaded = false;

                // Re-initialize after a short delay

                setTimeout(() => {

                    initialize();

                }, EASY_FOLDERS_INIT_DELAY);

                sendResponse({ success: true });

                break;

        }

    });



    // --- ICONS (SVG) ---

    const icons = {

        ellipsis: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.5 13a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zm0-5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zm0-5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z"/></svg>`,

        sort: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg>`,

        trash: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6z"/><path fill-rule="evenodd" d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118zM2.5 3V2h11v1h-11z"/></svg>`,

        add: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 4a.5.5 0 0 1 .5.5v3h3a.5.5 0 0 1 0 1h-3v3a.5.5 0 0 1-1 0v-3h-3a.5.5 0 0 1 0-1h3v-3A.5.5 0 0 1 8 4z"/></svg>`,

        plus: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 4a.5.5 0 0 1 .5.5v3h3a.5.5 0 0 1 0 1h-3v3a.5.5 0 0 1-1 0v-3h-3a.5.5 0 0 1 0-1h3v-3A.5.5 0 0 1 8 4z"/></svg>`,

        folder: `<svg viewBox="0 0 24 24" width="16" height="16" fill="#ffffff"><path d="M2 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6z"/></svg>`,

        edit: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M15.502 1.94a.5.5 0 0 1 0 .706L14.459 3.69l-2-2L13.502.646a.5.5 0 0 1 .707 0l1.293 1.293zm-1.75 2.456-2-2L4.939 9.21a.5.5 0 0 0-.121.196l-.805 2.414a.25.25 0 0 0 .316.316l2.414-.805a.5.5 0 0 0 .196-.12l6.813-6.814z"/></svg>`,

        pin: `<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4.146.146A.5.5 0 0 1 4.5 0h7a.5.5 0 0 1 .5.5c0 .68-.342 1.174-.646 1.479-.126.125-.25.224-.354.298v4.431l.078.048c.203.127.476.314.751.555C12.36 7.775 13 8.527 13 9.5a.5.5 0 0 1-.5.5h-4v4.5c0 .276-.224 1.5-.5 1.5s-.5-1.224-.5-1.5V10h-4a.5.5 0 0 1-.5-.5c0-.973.64-1.725 1.17-2.189A5.921 5.921 0 0 1 5 6.708V2.277a2.77 2.77 0 0 1-.354-.298C4.342 1.674 4 1.179 4 .5a.5.5 0 0 1 .146-.354z"/></svg>`,

        chevronRight: `<svg viewBox="0 0 16 16" fill="currentColor" style="width: 12px; height: 12px;"><path fill-rule="evenodd" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z"/></svg>`,

        chevronDown: `<svg viewBox="0 0 16 16" fill="currentColor" style="width: 12px; height: 12px;"><path fill-rule="evenodd" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/></svg>`,

        export: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7,10 12,15 17,10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,

        import: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17,8 12,3 7,8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,

        gemFolder: `<img src="data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22g%22%20x1%3D%220%25%22%20y1%3D%220%25%22%20x2%3D%22100%25%22%20y2%3D%22100%25%22%3E%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%234285f4%22%2F%3E%3Cstop%20offset%3D%2233%25%22%20stop-color%3D%22%239b72cb%22%2F%3E%3Cstop%20offset%3D%2266%25%22%20stop-color%3D%22%23d96570%22%2F%3E%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%23fbbc04%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cpath%20fill%3D%22url%28%23g%29%22%20d%3D%22M6%203h12l4%207-10%2011L2%2010z%22%2F%3E%3C%2Fsvg%3E" width="14" height="14" class="ef-no-force-fill" alt="" />`,

        regularFolder: `<img src="data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22g%22%20x1%3D%220%25%22%20y1%3D%220%25%22%20x2%3D%22100%25%22%20y2%3D%22100%25%22%3E%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%234285f4%22%2F%3E%3Cstop%20offset%3D%2233%25%22%20stop-color%3D%22%239b72cb%22%2F%3E%3Cstop%20offset%3D%2266%25%22%20stop-color%3D%22%23d96570%22%2F%3E%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%23fbbc04%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cpath%20fill%3D%22url%28%23g%29%22%20d%3D%22M12%202C12%207.523%2016.477%2012%2022%2012C16.477%2012%2012%2016.477%2012%2022C12%2016.477%207.523%2012%202%2012C7.523%2012%2012%207.523%2012%202Z%22%2F%3E%3C%2Fsvg%3E" width="14" height="14" class="ef-no-force-fill" alt="" />`,

        search: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,

        subfolder: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>`,
        broom: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 3L6 15"/><path d="M9 12l.5 .5"/><path d="M17 4l.5 .5"/><path d="M3 21h4l10-10-4-4L3 17v4z"/></svg>`,
        theme: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2v20a10 10 0 0 0 0-20z" fill="currentColor"/></svg>`,
        prompt: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`,
        help: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 4.8 1c0 1.7-1.2 2.3-2.1 3-.7.5-.9.9-.9 1.7"/><path d="M12 18h.01"/></svg>`,
        info: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
        star: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
        aiOrganize: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l1.09 3.26L16 6l-2.91.74L12 10l-1.09-3.26L8 6l2.91-.74L12 2z"/><path d="M5 15l.7 2.1L8 18l-2.3.9L5 21l-.7-2.1L2 18l2.3-.9L5 15z"/><path d="M19 11l.7 2.1L22 14l-2.3.9L19 17l-.7-2.1L16 14l2.3-.9L19 11z"/></svg>`,
        aiSettings: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
        notebookTransfer: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><polyline points="10 10 14 10"/><polyline points="12 8 14 10 12 12"/></svg>`,
        notebookFolder: `<svg class="ef-no-force-fill" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><line x1="9" y1="7" x2="16" y2="7"/><line x1="9" y1="11" x2="16" y2="11"/></svg>`
    };



    // --- COLOR NAME MAPPING ---

    function getColorName(hexColor) {

        const colorNames = {

            '#ff0000': 'red',

            '#ff4444': 'light red',

            '#cc0000': 'dark red',

            '#ff6600': 'orange',

            '#ff8800': 'bright orange',

            '#cc4400': 'dark orange',

            '#ffff00': 'yellow',

            '#ffc107': 'yellow',

            '#ffeb3b': 'bright yellow',

            '#cc9900': 'dark yellow',

            '#00ff00': 'green',

            '#4caf50': 'green',

            '#44ff44': 'light green',

            '#008800': 'dark green',

            '#00ffff': 'cyan',

            '#00cccc': 'teal',

            '#0088cc': 'dark cyan',

            '#0000ff': 'blue',

            '#4285f4': 'blue',

            '#2196f3': 'light blue',

            '#0066cc': 'dark blue',

            '#8000ff': 'purple',

            '#9c27b0': 'purple',

            '#aa44ff': 'light purple',

            '#6600cc': 'dark purple',

            '#ff00ff': 'magenta',

            '#e91e63': 'pink',

            '#ff44aa': 'light pink',

            '#cc0088': 'dark pink',

            '#ffffff': 'white',

            '#f5f5f5': 'light gray',

            '#cccccc': 'gray',

            '#888888': 'dark gray',

            '#444444': 'darker gray',

            '#000000': 'black',

            '#795548': 'brown',

            '#8bc34a': 'light green',

            '#ff5722': 'deep orange',

            '#607d8b': 'blue gray'

        };



        return colorNames[hexColor.toLowerCase()] || hexColor;

    }



    // --- INITIALIZATION ---

    function getGemTitleLookupTokenFromUrl() {
        const hash = (window.location.hash || '').replace(/^#/, '');
        if (!hash) return null;
        const params = new URLSearchParams(hash);
        return params.get('easyFoldersGemTitleLookup') || null;
    }

    function getGemConversationLookupTokenFromUrl() {
        const hash = (window.location.hash || '').replace(/^#/, '');
        if (!hash) return null;
        const params = new URLSearchParams(hash);
        return params.get('easyFoldersGemConversationLookup') || null;
    }

    function isGemConversationLookupTab() {
        return !!getGemConversationLookupTokenFromUrl();
    }

    function isCaptchaPresent(startedAt = null) {
        const url = window.location.href.toLowerCase();
        const isSorryPage = url.includes('/sorry/');
        const bodyText = (document.body && document.body.innerText || '').toLowerCase();
        const titleText = (document.title || '').toLowerCase();

        const hasCaptchaDom = !!(document.getElementById('captcha-form') ||
            document.querySelector('form[action*="/sorry/"]') ||
            document.querySelector('input[name="captcha"]') ||
            document.querySelector('[data-sitekey]') ||
            document.querySelector('iframe[src*="recaptcha"]') ||
            document.querySelector('iframe[src*="hcaptcha"]'));

        // Only trigger text-based captcha detection if we are on a sorry/blocked URL,
        // or if the page completely lacks the Gemini app layout elements (preventing false positives from chat contents)
        const isGeminiPage = url.includes('gemini.google.com/app') && !isSorryPage;

        const hasSorryText = !isGeminiPage && (
            bodyText.includes('unusual traffic from your computer network') ||
            bodyText.includes('automated queries') ||
            bodyText.includes('verify you are human') ||
            bodyText.includes('not a robot') ||
            titleText.includes('captcha') ||
            titleText.includes('sorry') ||
            titleText.includes('before you continue')
        );

        return hasCaptchaDom || isSorryPage || hasSorryText;
    }


    function isNotebookLookupTab() {
        return window.location.hash.includes("easyFoldersNotebookLookup");
    }

    function getNotebookLookupTokenFromUrl() {
        try { /* ignore */ 
            const hash = window.location.hash;
            if (!hash) return null;
            const params = new URLSearchParams(hash.substring(1));
            return params.get('easyFoldersNotebookLookup');
        } catch (e) {
            return null;
        }
    }

    function getNotebookLookupTitleFromUrl() {
        try { /* ignore */ 
            const hash = window.location.hash;
            if (!hash) return null;
            const params = new URLSearchParams(hash.substring(1));
            return params.get('title');
        } catch (e) {
            return null;
        }
    }

    async function handleNotebookLookupTab() {
        const token = getNotebookLookupTokenFromUrl();
        const titleToFind = getNotebookLookupTitleFromUrl();
        if (!token || !titleToFind) return;

        try { /* ignore */ 
            // Wait for rows to load
            let attempts = 0;
            let targetRow = null;
            while (attempts < 30) {
                const rows = document.querySelectorAll('project-chat-row .project-chat-row-content');
                for (let row of rows) {
                    const titleEl = row.querySelector('.chat-title');
                    if (titleEl && titleEl.textContent.trim() === titleToFind) {
                        targetRow = row;
                        break;
                    }
                }
                if (targetRow) break;
                await new Promise(r => setTimeout(r, 500));
                attempts++;
            }

            if (!targetRow) {
                chrome.runtime.sendMessage({
                    type: 'notebookConversationLookupResult',
                    token: token,
                    url: null,
                    error: 'row-not-found'
                });
                return;
            }

            // Click the row
            targetRow.click();

            // Wait for URL to change to /app/
            attempts = 0;
            let newUrl = null;
            while (attempts < 30) {
                if (window.location.href.includes('/app/')) {
                    newUrl = window.location.href;
                    break;
                }
                await new Promise(r => setTimeout(r, 500));
                attempts++;
            }

            chrome.runtime.sendMessage({
                type: 'notebookConversationLookupResult',
                token: token,
                url: newUrl,
                error: newUrl ? null : 'url-did-not-change'
            });

        } catch (e) {
            chrome.runtime.sendMessage({
                type: 'notebookConversationLookupResult',
                token: token,
                url: null,
                error: e.toString()
            });
        }
    }

    function isGemTitleLookupTab() {
        return !!getGemTitleLookupTokenFromUrl();
    }

    async function handleGemTitleLookupTab() {
        const token = getGemTitleLookupTokenFromUrl();
        const gemId = extractGemIdFromUrl(window.location.href);
        if (!token || !gemId) return;

        try { /* ignore */ 
            const title = await waitForGemTitleFromCurrentPage(gemId, 18000);
            chrome.runtime.sendMessage({
                type: 'gemTitleLookupResult',
                token,
                gemId,
                title: isValidGemName(title) ? title : null
            });
        } catch (error) {
            chrome.runtime.sendMessage({
                type: 'gemTitleLookupResult',
                token,
                gemId,
                title: null,
                error: String(error)
            });
        }
    }

    async function waitForGemConversationLookupContext(timeoutMs = 12000) {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            if (isCaptchaPresent(startedAt)) {
                chrome.runtime.sendMessage({ type: "captchaDetected", token: getGemConversationLookupTokenFromUrl(), reason: 'conversation-lookup-captcha-dom' });
                while (isCaptchaPresent(startedAt)) {
                    await sleep(500);
                    timeoutMs += 500;
                }
            }
            const context = getCurrentGemConversationContext();
            if (context?.isGem && context.gemId && context.conversationId) {
                return context;
            }

            const currentUrl = window.location.href;
            if (Date.now() - startedAt > 3500 && currentUrl.includes('/app/') && !currentUrl.includes('/gem/') && !currentUrl.includes('/gems/')) {
                break;
            }

            await sleep(100);
        }
        const fallbackContext = getCurrentGemConversationContext();
        return fallbackContext?.isGem && fallbackContext.gemId && fallbackContext.conversationId
            ? fallbackContext
            : { isGem: false, isLoaded: true, timeout: true };
    }

    async function handleGemConversationLookupTab() {
        const token = getGemConversationLookupTokenFromUrl();
        const initialConversationId = extractConversationId(window.location.href);
        if (!token || !initialConversationId) return;

        try { /* ignore */ 
            const context = await waitForGemConversationLookupContext(12000);
            const gemId = sanitizeGemId(context?.gemId || extractGemIdFromUrl(window.location.href));
            const conversationId = context?.conversationId || extractConversationId(window.location.href) || initialConversationId;
            const resolvedUrl = normalizeConversationUrl(context?.url || window.location.href) || window.location.href;

            // STRICT resolution for Gem name
            const gemTitle = gemId ? await waitForGemTitleFromCurrentPage(gemId, 5000) : null;

            // ACCURATE extraction for conversation title
            let conversationTitle = null;
            const titleSelectors = [
                'recent-chat-list-item[aria-selected="true"] [class*="conversation-title"]',
                'recent-chat-list-item[aria-selected="true"] div[dir="ltr"]',
                '.conversation-title',
                'main h1'
            ];

            const startConvTitle = Date.now();
            while (Date.now() - startConvTitle < 5000) {
                for (const selector of titleSelectors) {
                    const text = document.querySelector(selector)?.textContent?.trim();
                    if (text && text.length > 1 && !isGenericGemName(text) && !isValidGemName(text)) {
                        conversationTitle = text;
                        break;
                    }
                }
                if (conversationTitle) break;

                const docTitle = (document.title || '').replace(/\s*-\s*(Google\s*)?Gemini$/i, '').trim();
                if (docTitle && !isGenericGemName(docTitle) && docTitle !== 'Gemini') {
                    conversationTitle = docTitle;
                    break;
                }

                await sleep(150);
            }

            if (!gemId) {
                chrome.runtime.sendMessage({
                    type: 'gemConversationLookupResult',
                    token,
                    gemId: null,
                    gemTitle: null,
                    conversationTitle: conversationTitle || null,
                    conversationId: conversationId || initialConversationId,
                    url: resolvedUrl,
                    error: context?.timeout ? 'lookup-timeout-unresolved' : 'lookup-unresolved'
                });
                return;
            }

            chrome.runtime.sendMessage({
                type: 'gemConversationLookupResult',
                token,
                gemId: gemId || null,
                gemTitle: isValidGemName(gemTitle) ? gemTitle : null,
                conversationTitle: conversationTitle || null,
                conversationId: conversationId || initialConversationId,
                url: resolvedUrl
            });
        } catch (error) {
            chrome.runtime.sendMessage({
                type: 'gemConversationLookupResult',
                token,
                gemId: null,
                gemTitle: null,
                conversationId: initialConversationId,
                url: normalizeConversationUrl(window.location.href) || window.location.href,
                error: String(error)
            });
        }
    }

    function showUpdateModal(version, notes) {
        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());
        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        const modalPalette = getModalPalette();
        modal.style.cssText = `position:fixed;z-index:2147483641;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;

        const notesHtml = notes.map(note => `<li style="margin-bottom: 8px;">${note}</li>`).join('');

        modal.innerHTML = efHtml(`
          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 24px;border-radius:12px;min-width:320px;max-width:450px;display:flex;flex-direction:column;align-items:center;gap:18px;box-shadow: 0 12px 40px rgba(0,0,0,0.3);">
            <div style="font-family:'Google Sans',sans-serif;font-size:1.3em;font-weight:600;display:flex;align-items:center;gap:10px;">
                <span style="font-size:24px;">🎉</span> Easy Folders Updated
            </div>
            <div style="font-family:'Google Sans',sans-serif;text-align:center;font-size:1em;line-height:1.4;background:var(--accent-color, #4285f4);color:white;padding:4px 12px;border-radius:16px;font-weight:500;">
                Version ${version}
            </div>
            <div data-easy-modal-subtext="true" style="font-family:'Google Sans',sans-serif;font-size:0.95em;line-height:1.4;width:100%;">
                <h4 style="margin:0 0 10px 0;border-bottom:1px solid rgba(128,128,128,0.2);padding-bottom:6px;">What's New</h4>
                <ul style="margin:0;padding-left:20px;">
                    ${notesHtml}
                </ul>
            </div>
            <button id="easy-folders-modal-update-ok" style="font-family:'Google Sans',sans-serif;background:var(--accent-color, #4285f4);color:#fff;border:none;padding:10px 24px;border-radius:8px;font-size:1em;cursor:pointer;font-weight:500;margin-top:10px;width:100%;">Awesome!</button>
          </div>
        `);
        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        modal.querySelector('#easy-folders-modal-update-ok').addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    }

    function checkAndShowUpdateModal() {
        if (window !== window.top) return;
        try { /* ignore */ 
            const currentVersion = chrome.runtime.getManifest().version;
            chrome.storage.local.get(['easyFoldersLastSeenVersion'], (result) => {
                const lastSeenVersion = result.easyFoldersLastSeenVersion;
                if (!lastSeenVersion) {
                    // First install, just set version silently
                    chrome.storage.local.set({ easyFoldersLastSeenVersion: currentVersion });
                } else if (lastSeenVersion !== currentVersion) {
                    // It's an update, show modal if notes exist
                    if (EF_RELEASE_NOTES[currentVersion]) {
                        showUpdateModal(currentVersion, EF_RELEASE_NOTES[currentVersion]);
                    }
                    chrome.storage.local.set({ easyFoldersLastSeenVersion: currentVersion });
                }
            });
        } catch (e) {
            console.error('[Easy Folders] Failed to check for updates:', e);
        }
    }

    function initialize() {

        // Check for pending notebook macro deletes
        const activeNotebook = window.location.pathname.match(/\/notebook\/([^/]+)\/?$/)?.[1];
        if (activeNotebook) {
            chrome.runtime.sendMessage({ type: 'takePendingNotebookDelete', notebookId: activeNotebook }, data => {
                if (!chrome.runtime.lastError && data?.notebookId === activeNotebook) {
                    setTimeout(() => executeNotebookDeleteMacro(activeNotebook, data.title, data.convId, data.originalTitle), 2000);
                }
            });
        }

        processNotebookAutoCapture();
        // Prevent re-initialization if already done or if container already exists

        if (isInitialized || document.querySelector('#easy-folders-main-container')) {

            return;

        }

        isInitialized = true;

        if (isGemConversationLookupTab()) {
            handleGemConversationLookupTab();
            return;
        }

        if (isNotebookLookupTab()) {
            handleNotebookLookupTab();
            return;
        }

        if (isGemTitleLookupTab()) {
            handleGemTitleLookupTab();
            return;
        }



        // Load folders from storage via background script

        loadFolders();



        // Start injection process using simpler, more stable approach

        startInjection();



        // Set up consolidated observer for all DOM changes

        setupConsolidatedObserver();



        // Add robust initialization that handles extension context invalidation

        setupRobustInitialization();

        checkAndShowUpdateModal();

    }



    // Robust initialization that handles extension context invalidation

    function setupRobustInitialization() {

        // Handle extension context invalidation by re-initializing observers

        let initializationAttempts = 0;

        const maxAttempts = 10;



        const attemptInitialization = () => {

            try { /* ignore */ 

                // Check if observers are still working

                if (!mainObserver || mainObserver.disconnect === undefined) {

                    setupConsolidatedObserver();

                }



                // Force injection of buttons for any existing conversations

                const existingConversations = document.querySelectorAll('[data-test-id="conversation"], .conversation-item, a[href*="/app/"], a[href*="/c/"], [role="button"], div[jslog*="c_"]');

                if (existingConversations.length > 0) {

                    injectPlusButtonsToGeminiSidebar();

                    setupSidebarConversationDrag();

                }



                // Force update height limits on existing resizable wrapper

                forceUpdateHeightLimits();



                // Note: Removed wrapper recreation to prevent height reset



                initializationAttempts = 0; // Reset counter on success

            } catch (error) {

                initializationAttempts++;



                if (initializationAttempts < maxAttempts) {

                    setTimeout(attemptInitialization, 2000);

                }

            }

        };



        // Run initial check after a short delay

        setTimeout(attemptInitialization, 2000);



        // Also run periodically to catch any issues

        setInterval(attemptInitialization, 5000);

    }



    // Force update height limits on existing resizable wrapper

    function forceUpdateHeightLimits() {

        // Add CSS rule to force height limits

        const styleId = 'easy-folders-height-limits';

        let styleElement = document.getElementById(styleId);

        if (!styleElement) {

            styleElement = document.createElement('style');

            styleElement.id = styleId;

            document.head.appendChild(styleElement);

        }



        styleElement.textContent = `

            /* Force Easy Folders height limits */

            [style*="resize: vertical"] {

                max-height: 1200px !important;

                min-height: 200px !important;

                resize: vertical !important;

            }

            .easy-folders-container {

                max-height: 1200px !important;

            }

            /* Target the specific resizable wrapper */

            div[style*="resize: vertical"] {

                max-height: 1200px !important;

                min-height: 200px !important;

                resize: vertical !important;

            }

        `;



        // Find any existing resizable wrapper (check multiple selectors)

        const existingWrapper = document.querySelector('[style*="resize: vertical"]') ||

            document.querySelector('[style*="max-height: 1200px"]') ||

            document.querySelector('#easy-folders-main-container')?.parentElement;



        if (existingWrapper) {

            existingWrapper.style.setProperty('max-height', '1200px', 'important');

            existingWrapper.style.setProperty('min-height', '200px', 'important');



            // Also update the inner container

            const innerContainer = existingWrapper.querySelector('.easy-folders-container');

            if (innerContainer) {

                innerContainer.style.setProperty('max-height', '1200px', 'important');

            }

        }



        // Also ensure parent containers remain flexible

        const chatHistory = document.querySelector('.chat-history');

        if (chatHistory) {

            chatHistory.style.height = 'auto';

            chatHistory.style.minHeight = '200px';

            chatHistory.style.maxHeight = 'none';

            chatHistory.style.overflow = 'auto'; // Keep scrollbar

        }



        const parent = chatHistory?.parentNode;

        if (parent) {

            parent.style.height = 'auto';

            parent.style.minHeight = '200px';

            parent.style.maxHeight = 'none';

            parent.style.overflow = 'auto'; // Keep scrollbar

        }

    }



    // Recreate the resizable wrapper with proper height limits

    function recreateResizableWrapper() {

        const existingWrapper = document.querySelector('[style*="resize: vertical"]') ||

            document.querySelector('[style*="max-height: 1200px"]') ||

            document.querySelector('#easy-folders-main-container')?.parentElement;

        if (!existingWrapper) {

            return;

        }



        // Get the current height

        const currentHeight = existingWrapper.offsetHeight;

        const foldersElement = existingWrapper.querySelector('#easy-folders-main-container');



        if (foldersElement) {

            // Create new wrapper with proper limits

            const newWrapper = document.createElement('div');

            newWrapper.style.cssText = `

                border: 1px solid rgba(255,255,255,0.1) !important;

                border-radius: 4px !important;

                background: transparent !important;

                margin-bottom: 8px !important;

                min-height: 200px !important;

                height: ${currentHeight}px !important;

                max-height: 1200px !important;

                resize: vertical !important;

                overflow: hidden !important;

                box-sizing: border-box !important;

            `;



            // Move the folders element to the new wrapper

            existingWrapper.parentNode.insertBefore(newWrapper, existingWrapper);

            newWrapper.appendChild(foldersElement);



            // Remove the old wrapper

            existingWrapper.remove();



            // Update the global reference

            resizableWrapper = newWrapper;



            // Re-setup the resize observer

            let resizeTimeout;

            const resizeObserver = new ResizeObserver(entries => {

                for (let entry of entries) {

                    const newHeight = entry.contentRect.height;

                    if (newHeight >= 200 && newHeight <= 1200 && newHeight !== savedFoldersHeight) {

                        savedFoldersHeight = newHeight;

                        clearTimeout(resizeTimeout);

                        resizeTimeout = setTimeout(() => {

                            saveFolders();

                        }, 500);

                    }

                }

            });

            resizeObserver.observe(newWrapper);



            console.log('[Easy Folders] Successfully recreated resizable wrapper with max-height: 1200px');

        }

    }



    // --- CONSOLIDATED OBSERVER ---

    function setupConsolidatedObserver() {

        // Clean up any existing observers

        if (mainObserver) {

            mainObserver.disconnect();

        }

        if (conversationObserver) {

            conversationObserver.disconnect();

        }

        if (gemObserver) {

            gemObserver.disconnect();

        }



        // Track URL changes for gem injection

        let lastUrlForGemInjection = window.location.href;



        // Listen for popstate (back/forward navigation)

        window.addEventListener('popstate', () => {

            if (window.location.href.includes('/gems/view') || window.location.href.includes('/gem/') || window.location.hostname.includes('opal.google.com')) {

                setTimeout(injectGemPlusButtons, 100);

            }

        });



        mainObserver = new MutationObserver((mutations) => {

            // Clear existing debounce timer

            if (observerDebounceTimer) {

                clearTimeout(observerDebounceTimer);

            }



            // Check for URL changes

            const currentUrl = window.location.href;

            if (currentUrl !== lastUrlForGemInjection) {

                lastUrlForGemInjection = currentUrl;

                if (currentUrl.includes('/gems/view') || currentUrl.includes('/gem/') || window.location.hostname.includes('opal.google.com')) {

                    setTimeout(injectGemPlusButtons, 1000);

                    setTimeout(injectGemPlusButtons, 2000);

                }

                processNotebookAutoCapture();

            }



            // Debounce all observer callbacks to prevent excessive processing

            observerDebounceTimer = setTimeout(() => {

                let hasConversationChanges = false;

                let hasGemChanges = false;



                mutations.forEach(mutation => {

                    if (mutation.type === 'childList') {

                        const addedNodes = Array.from(mutation.addedNodes);



                        // Check for conversation changes - more comprehensive detection

                        const conversationChanges = addedNodes.some(node =>

                            node.nodeType === 1 && !isInsideEasyFolders(node) &&

                            (node.matches && (

                                node.matches('[data-test-id="conversation"]') ||

                                node.matches('.conversation-item') ||

                                node.matches('a[href*="/app/"]') ||

                                node.matches('a[href*="/c/"]') ||

                                node.matches('[role="button"]') ||

                                node.matches('div[jslog*="c_"]')

                            ) ||

                                node.querySelector && (

                                    node.querySelector('[data-test-id="conversation"]') ||

                                    node.querySelector('.conversation-item') ||

                                    node.querySelector('a[href*="/app/"]') ||

                                    node.querySelector('a[href*="/c/"]') ||

                                    node.querySelector('[role="button"]') ||

                                    node.querySelector('div[jslog*="c_"]')

                                ))

                        );



                        if (conversationChanges) {

                            hasConversationChanges = true;

                        }



                        // Check for gem changes

                        const gemChanges = addedNodes.some(node =>

                            node.nodeType === 1 && !isInsideEasyFolders(node) && (

                                node.matches && (

                                    node.matches('[data-test-id="gem-card"]') ||

                                    node.matches('a[href*="/gem/"]') ||

                                    node.matches('.conversation-item')

                                ) ||

                                node.querySelector && (

                                    node.querySelector('[data-test-id="gem-card"]') ||

                                    node.querySelector('a[href*="/gem/"]') ||

                                    node.querySelector('.conversation-item')

                                )

                            )

                        );



                        if (gemChanges) {

                            hasGemChanges = true;

                        }

                    }

                });



                // Execute callbacks based on detected changes

                // Handle notebook sidebar / page sync on additions, removals, or title changes
                const hasNotebookUiChange = mutations.some(mutation => {
                    if (mutation.type !== 'childList') return false;
                    const nodes = [...Array.from(mutation.addedNodes), ...Array.from(mutation.removedNodes)];
                    return nodes.some(node =>
                        node.nodeType === 1 && !isInsideEasyFolders(node) && (
                            (node.matches && (
                                node.matches('gem-nav-list-item') ||
                                node.matches('project-chat-row') ||
                                node.matches('.project-chat-row-content') ||
                                node.matches('mat-icon[data-mat-icon-name="notebook"]') ||
                                node.matches('.mat-mdc-snack-bar-container')
                            )) ||
                            (node.querySelector && (
                                node.querySelector('gem-nav-list-item mat-icon[data-mat-icon-name="notebook"]') ||
                                node.querySelector('a[href*="/notebook/"]') ||
                                node.querySelector('project-chat-row, .project-chat-row-content')
                            ))
                        )
                    );
                });
                if (hasNotebookUiChange) {
                    setTimeout(() => {
                        if (typeof syncLinkedNotebookFoldersWithSidebar === 'function') syncLinkedNotebookFoldersWithSidebar();
                        if (typeof syncCurrentNotebookPageChats === 'function') syncCurrentNotebookPageChats();
                    }, 150);
                }

                if (hasConversationChanges || hasGemChanges) {

                    injectPlusButtonsToGeminiSidebar();

                    setupSidebarConversationDrag();

                }



                if (hasGemChanges) {

                    injectGemPlusButtons();

                }

            }, 200); // Reduced debounce to 200ms for faster response

        });



        // Observe with more comprehensive approach to catch all relevant changes

        mainObserver.observe(document.body, {

            childList: true,

            subtree: true // Watch entire subtree to catch all conversation and gem changes

        });



        // Also observe specific containers if they exist

        const conversationsContainer = document.querySelector('conversations-list') ||

            document.querySelector('[data-test-id="overflow-container"]') ||

            document.querySelector('.sidebar') ||

            document.querySelector('[data-test-id="sidebar"]') ||

            document.querySelector('.chat-history') ||

            document.querySelector('.chat-history-list');



        if (conversationsContainer) {

            mainObserver.observe(conversationsContainer, {

                childList: true,

                subtree: true

            });

        }



        // Clean up observers when page unloads

        window.addEventListener('beforeunload', () => {

            if (mainObserver) {

                mainObserver.disconnect();

            }

            if (observerDebounceTimer) {

                clearTimeout(observerDebounceTimer);

            }

        });



        // Initial injection calls to ensure buttons are present

        setTimeout(() => {

            injectPlusButtonsToGeminiSidebar();

            setupSidebarConversationDrag();

            if (window.location.href.includes('/gems/view') || window.location.href.includes('/gem/') || window.location.hostname.includes('opal.google.com')) {

                injectGemPlusButtons();

            }

            // Force update height limits

            forceUpdateHeightLimits();

        }, 1000);



        // Additional injection attempts with delays

        setTimeout(() => {

            injectPlusButtonsToGeminiSidebar();

            setupSidebarConversationDrag();

        }, 2000);



        setTimeout(() => {

            injectPlusButtonsToGeminiSidebar();

            setupSidebarConversationDrag();

        }, 5000);

    }



    // --- INJECTION SYSTEM (Based on stable backup version) ---

    function startInjection() {

        let lastInjectionTime = 0;

        let attemptCount = 0;

        const maxAttempts = 50;

        const minInjectionInterval = 2000; // Minimum 2 seconds between injections



        function tryInject() {
            const currentTime = Date.now();
            const existingElement = document.querySelector('#easy-folders-main-container');

            // Check if element exists and is still in DOM (ignore visibility to prevent infinite loops when sidebar is collapsed)
            if (existingElement && document.body.contains(existingElement)) {
                return;
            }

            // Remove any orphaned elements
            if (existingElement) {
                existingElement.remove();
            }

            // Respect minimum interval between injections (both successful and failed)
            if (currentTime - lastInjectionTime < minInjectionInterval) {
                return;
            }
            lastInjectionTime = currentTime;

            attemptCount++;
            console.log(`[Easy Folders] Injection attempt #${attemptCount} (Searching for sidebar...)`);
            if (injectFoldersBetweenNewChatAndGems()) {
                // Set up a watcher to detect if the element gets removed
                const injectedElement = document.querySelector('#easy-folders-main-container');
                if (injectedElement) {
                    const elementObserver = new MutationObserver(() => {
                        // Watch for actual detachment from the DOM
                        if (!document.body.contains(injectedElement)) {
                            elementObserver.disconnect();
                            setTimeout(tryInject, 1000); // Retry after 1 second
                        }
                    });

                    // Watch the parent (or body) for changes
                    const observeTarget = injectedElement.parentNode || document.body;
                    elementObserver.observe(observeTarget, {
                        childList: true,
                        subtree: true
                    });
                }
            } else if (attemptCount >= maxAttempts) {
                console.log(`[Easy Folders] Reached maximum injection attempts (${maxAttempts}). Disconnecting observer.`);
                observer.disconnect();
            }
        }

        // Mutation observer to detect dynamic sidebar changes and injection needs
        const observer = new MutationObserver((mutations) => {
            if (attemptCount < maxAttempts) {
                const hasStructuralChanges = mutations.some(mutation =>
                    mutation.type === 'childList' &&
                    (mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0) &&
                    Array.from(mutation.addedNodes).some(node =>
                        node.nodeType === 1 &&
                        (node.matches && (
                            node.matches('aside') ||
                            node.matches('.sidebar') ||
                            node.matches('bard-sidenav') ||
                            node.matches('side-navigation-content') ||
                            node.matches('mat-sidenav') ||
                            node.matches('.chat-history') ||
                            node.matches('recent-chat-list-item')
                        ) || node.querySelector && (
                            node.querySelector('aside') ||
                            node.querySelector('.sidebar') ||
                            node.querySelector('bard-sidenav') ||
                            node.querySelector('side-navigation-content') ||
                            node.querySelector('mat-sidenav') ||
                            node.querySelector('.chat-history') ||
                            node.querySelector('recent-chat-list-item')
                        ))
                    )
                );

                if (hasStructuralChanges) {
                    setTimeout(tryInject, 500);
                }
            }
        });

        // Observe document.body to ensure we catch sidebar loading even after dynamic navigation
        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        // Initial attempts with progressive delays
        tryInject();
        setTimeout(tryInject, 1000);
        setTimeout(tryInject, 3000);
        setTimeout(tryInject, 5000);
        setTimeout(tryInject, 10000);
        setTimeout(tryInject, 15000);

        // Ultimate fallback: check continuously every 4 seconds in the background
        const fallbackInterval = setInterval(() => {
            if (attemptCount < maxAttempts) {
                tryInject();
            } else {
                clearInterval(fallbackInterval);
            }
        }, 4000);

    }



    // --- FOLDERS INJECTION STRATEGY ---

    function injectFoldersBetweenNewChatAndGems() {

        // Prevent duplicate injection

        if (document.querySelector('#easy-folders-main-container')) {

            return true;

        }



        // Check if resizable wrapper already exists to prevent recreation

        const existingWrapper = document.querySelector('[style*="max-height: 1200px"]') ||

            document.querySelector('#easy-folders-main-container')?.parentElement;

        if (existingWrapper) {

            // console.log('[Easy Folders] Resizable wrapper already exists, skipping injection');

            return true;

        }



        // Find the sidebar container first to prevent injecting inside the main chat interface
        const sidebarSelectors = [
            'bard-sidenav',
            'side-navigation-content',
            'mat-sidenav',
            'aside',
            '.sidebar-container',
            'div[class*="sidebar"]',
            'div[class*="navigation-drawer"]',
            'nav[class*="sidebar"]',
            '.sidebar',
            'gmat-nav-drawer',
            'mat-drawer'
        ];
        let sidebar = null;
        for (const selector of sidebarSelectors) {
            sidebar = document.querySelector(selector);
            if (sidebar) break;
        }
        console.log('[Easy Folders] Sidebar query result:', sidebar ? `${sidebar.tagName}.${sidebar.className}` : 'null');
        if (!sidebar) {
            return false;
        }

        // Find the recent conversations container specifically inside the sidebar
        let chatHistory = null;
        const recentHistorySelectors = [
            '.chat-history',
            '.chat-history-list',
            '[data-test-id="all-conversations"]',
            '.conversations-container',
            '.conversation-items-container',
            '[data-test-id="conversation-list"]',
            '[data-test-id="conversation-list-container"]',
            '[data-test-id="recent-conversations"]',
            '[data-test-id="recent-chats"]'
        ];
        for (const selector of recentHistorySelectors) {
            chatHistory = sidebar.querySelector(selector);
            if (chatHistory) break;
        }
        if (!chatHistory) {
            // Fallback: look globally but avoid main chat pane
            const globalHistory = document.querySelector('.chat-history') || document.querySelector('.chat-history-list');
            if (globalHistory && !globalHistory.closest('main') && !globalHistory.closest('.main-content')) {
                chatHistory = globalHistory;
            }
        }
        console.log('[Easy Folders] ChatHistory query result:', chatHistory ? `${chatHistory.tagName}.${chatHistory.className}` : 'null');
        if (!chatHistory) {
            return false;
        }

        let insertionTarget = null;
        let insertionParent = null;

        // NEW: Find the precise boundary between Gems/Notebooks and Recents
        let chatsSection = sidebar.querySelector('[data-test-id="chats-expandable-section"]');
        let divider = chatsSection ? chatsSection.previousElementSibling : null;

        // Ensure "recent conversations" structure is fully loaded first before injecting
        if (!chatsSection || !divider || !divider.classList.contains('section-divider')) {
            console.log('[Easy Folders] Strict layout anchors not ready yet. Waiting for Angular to finish rendering...');
            return false;
        }

        // Append directly inside the section divider to bypass Angular projection blocks
        // This firmly locks the UI between Notebooks/Gems and Recents.
        insertionTarget = null; // null acts as appendChild
        insertionParent = divider;
        divider.style.height = 'auto'; // allow it to expand to fit our UI
        divider.style.margin = '0';
        divider.style.padding = '0';
        console.log('[Easy Folders] Found section-divider, injecting cleanly inside it!');

        if (!insertionParent) return false;

        // Create Easy Folders container (equivalent to gemini-small-folder-list)
        const foldersElement = createFoldersElement();

        // Create a resizable wrapper with custom resize functionality
        resizableWrapper = document.createElement('div');
        resizableWrapper.style.cssText = `
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 4px;
            background: transparent;
            margin-bottom: 8px;
            min-height: 200px !important;
            height: ${savedFoldersHeight}px !important;
            max-height: 1200px !important;
            overflow: hidden !important;
            box-sizing: border-box !important;
            position: relative !important;
            flex-shrink: 0 !important;
        `;

        // Add a custom resize handle (invisible)
        const resizeHandle = document.createElement('div');
        resizeHandle.style.cssText = `
            position: absolute !important;
            bottom: 0 !important;
            right: 0 !important;
            width: 20px !important;
            height: 20px !important;
            background: transparent !important;
            cursor: nw-resize !important;
            border-radius: 2px !important;
            z-index: 1000 !important;
            border: none !important;
            user-select: none !important;
        `;

        resizableWrapper.appendChild(resizeHandle);

        // Custom resize functionality
        let isResizing = false;
        let startY = 0;
        let startHeight = 0;

        resizeHandle.addEventListener('mousedown', function (e) {
            e.preventDefault();
            isResizing = true;
            startY = e.clientY;
            startHeight = resizableWrapper.offsetHeight;
            document.body.style.cursor = 'nw-resize';
            console.log('[Easy Folders] Started resizing at height:', startHeight, 'px');
        });

        document.addEventListener('mousemove', function (e) {
            if (!isResizing) return;
            const deltaY = e.clientY - startY;
            const newHeight = Math.max(200, Math.min(1200, startHeight + deltaY));
            resizableWrapper.style.height = newHeight + 'px';
            console.log('[Easy Folders] Resizing to:', newHeight, 'px');
        });

        document.addEventListener('mouseup', function () {
            if (isResizing) {
                isResizing = false;
                document.body.style.cursor = '';
                const finalHeight = resizableWrapper.offsetHeight;
                console.log('[Easy Folders] Finished resizing at height:', finalHeight, 'px');

                // Save the new height
                if (finalHeight >= 200 && finalHeight <= 1200 && finalHeight !== savedFoldersHeight) {
                    savedFoldersHeight = finalHeight;
                    saveFolders();
                    console.log('[Easy Folders] Saved new height:', finalHeight, 'px');
                }
            }
        });

        console.log('[Easy Folders] Created resizable wrapper with custom resize handle (max: 1200px)');

        foldersElement.style.cssText = `
            padding: 8px;
            height: 100%;
            width: 100%;
            display: flex;
            flex-direction: column;
            background: transparent;
            font-size: 14px;
            overflow: hidden;
        `;

        resizableWrapper.appendChild(foldersElement);

        // Insert resizable wrapper directly before the target element
        insertionParent.insertBefore(resizableWrapper, insertionTarget);



        setupFoldersSystem();

        setupConversationObserver();



        // Initialize gem features after folders system is ready

        setTimeout(() => {

            initializeGemFeatures();

            // Make sure the sync button handler has access to the function

            setTimeout(() => {

                if (window.easyFoldersBulkScan) {



                } else {

                    console.error('🔍 Bulk scan function still not available after initialization');

                }

            }, 100);

        }, 500);



        // Initialize conversation deletion monitoring

        setTimeout(() => {

            setupConversationDeletionObserver();

        }, 2000);



        // Initialize prompt insertion

        setTimeout(() => {

            setupPromptInsertion();

        }, 1000);





        return true;
    }



    // --- LOAD FOLDERS FROM STORAGE ---

    function loadFolders() {
        if (!isContextValid()) return;

        chrome.runtime.sendMessage({ type: 'getFolders' }, (response) => {
            if (!isContextValid()) return;
            if (response) {
                folders = Array.isArray(response.folders) ? response.folders : [];

                // Also load folder states if available
                if (response.folderStates) {
                    folderStates = response.folderStates;
                }

                // Phase 3 (v2.1.0): Non-destructively convert legacy Gem folders to regular folders
                let convertedGemCount = 0;
                const conversionNow = Date.now();
                folders.forEach(folder => {
                    if (folder && folder.gemId) {
                        if (!folder.legacyGemId) {
                            folder.legacyGemId = String(folder.gemId);
                        }
                        folder.gemId = null;
                        folder.updatedAt = conversionNow;
                        convertedGemCount += 1;
                    }
                });

                // Load saved height if available and apply it
                if (response.foldersHeight) {
                    savedFoldersHeight = response.foldersHeight;

                    // Apply the saved height to the resizable wrapper if it exists
                    if (resizableWrapper) {
                        resizableWrapper.style.height = `${savedFoldersHeight}px`;
                    }
                }

                // Initialize missing folder states to false (collapsed by default) and normalize sort options
                let foldersPatched = false;
                folders.forEach(f => {
                    if (folderStates[f.id] === undefined) {
                        folderStates[f.id] = false;
                    }

                    if (!isValidSortOption(f.sortOption)) {
                        f.sortOption = DEFAULT_SORT_OPTION;
                        foldersPatched = true;
                    }

                    if (!f.fontColor) {
                        f.fontColor = getDefaultFolderFontColor();
                        foldersPatched = true;
                    }
                });

                seedFolderFingerprints(folders);
                foldersLoaded = true; // Mark as loaded to allow saving
                if (foldersPatched || convertedGemCount > 0) {
                    saveFolders();
                }
                if (convertedGemCount > 0) {
                    chrome.storage.local.set({
                        efGemConversionDone: true,
                        efGemConversionCount: convertedGemCount,
                        efGemConversionNoticeDismissed: false
                    }, () => {
                        renderSyncAndNoticeBanner();
                    });
                } else {
                    renderSyncAndNoticeBanner();
                }

                updateFolderDisplay();
                cleanupVestigialButtons();
                loadNotebooksFromStorage();
                setTimeout(showIntroTutorialIfNeeded, 700);
            }
        });
    }

    // --- SAVE FOLDERS TO STORAGE ---

    const efLastSavedFolderFingerprints = new Map();

    function computeFolderFingerprint(f) {
        if (!f || typeof f !== 'object') return '';
        const { updatedAt, updatedBy, ...rest } = f;
        return JSON.stringify(rest);
    }

    function seedFolderFingerprints(list) {
        efLastSavedFolderFingerprints.clear();
        if (!Array.isArray(list)) return;
        list.forEach((f) => {
            if (f && f.id) efLastSavedFolderFingerprints.set(String(f.id), computeFolderFingerprint(f));
        });
    }

    function saveFolders() {
        if (!isContextValid()) return;
        if (!foldersLoaded) {
            console.warn('[Easy Folders] Attempted to save folders before they were loaded. preventing overwrite.');
            return;
        }

        const saveNow = Date.now();
        folders.forEach((f, idx) => {
            if (!f || !f.id) return;
            f.order = idx;
            const fp = computeFolderFingerprint(f);
            const prevFp = efLastSavedFolderFingerprints.get(String(f.id));
            if (!f.updatedAt || (prevFp !== undefined && prevFp !== fp) || prevFp === undefined) {
                f.updatedAt = saveNow;
            }
            efLastSavedFolderFingerprints.set(String(f.id), fp);
        });

        chrome.runtime.sendMessage({
            type: 'saveFolders',
            folders: folders,
            folderStates: folderStates, // Also save folder expand/collapse states
            foldersHeight: savedFoldersHeight // Save the current height
        }, (response) => {
            if (!isContextValid()) return;
            if (response && response.success) {
                // Folders saved successfully, background script will broadcast update
            }
        });
    }

    // --- AI SETTINGS HELPERS ---

    function getAiSettings() {
        return new Promise((resolve) => {
            chrome.storage.local.get([AI_SETTINGS_KEY], (result) => {
                const s = result[AI_SETTINGS_KEY] || {};
                resolve({
                    provider: s.provider || 'openai',
                    model: s.model || 'gpt-4.1-mini',
                    apiKey: s.apiKey || '',
                    systemPrompt: s.systemPrompt || 'You are an AI assistant that classifies chat titles into folder categories. Given a list of titles, respond only with a JSON array mapping titles to categories.',
                    folderCategories: s.folderCategories || [...DEFAULT_AI_CATEGORIES]
                });
            });
        });
    }

    function saveAiSettings(settings) {
        return new Promise((resolve) => {
            chrome.storage.local.set({ [AI_SETTINGS_KEY]: settings }, () => {
                resolve();
            });
        });
    }

    // --- FIRST-RUN INTRODUCTORY TUTORIAL ---

    function showIntroTutorialIfNeeded() {
        if (window !== window.top) return;
        if (!isContextValid() || introTutorialSeenCheckStarted || introTutorialOpen) return;
        introTutorialSeenCheckStarted = true;

        chrome.storage.local.get([EASY_FOLDERS_INTRO_TUTORIAL_SEEN_KEY], (result) => {
            if (!isContextValid()) return;
            if (result && result[EASY_FOLDERS_INTRO_TUTORIAL_SEEN_KEY]) return;
            if (document.querySelector('.easy-folders-modal')) {
                introTutorialSeenCheckStarted = false;
                setTimeout(showIntroTutorialIfNeeded, 2000);
                return;
            }
            showIntroTutorialModal({ force: false });
        });
    }

    function markIntroTutorialSeen() {
        try { /* ignore */ 
            chrome.storage.local.set({ [EASY_FOLDERS_INTRO_TUTORIAL_SEEN_KEY]: true });
        } catch (error) {
            console.warn('[Easy Folders] Unable to save tutorial seen state:', error);
        }
    }

    function showIntroTutorialModal({ force = false } = {}) {
        if (!document || !document.body || introTutorialOpen) return;
        if (!force && document.querySelector('.easy-folders-modal')) return;

        document.querySelectorAll('#easy-folders-intro-modal').forEach(modal => modal.remove());

        introTutorialOpen = true;
        const modalPalette = getModalPalette();
        const modal = document.createElement('div');
        modal.id = 'easy-folders-intro-modal';
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:2147483641;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;`;

        const slides = [
            {
                title: 'Welcome to Easy Folders for Gemini',
                body: 'Easy Folders adds a dedicated organizer inside Gemini so your chats live in color-coded folders, subfolders, and Notebook-linked collections instead of getting buried in Recent.',
                points: ['Create color-coded folders and nested subfolders', 'Search across all saved folders and conversations', 'Pin important chats to the top of any folder']
            },
            {
                title: 'Organize With Drag and Drop',
                body: 'Move conversations from Gemini Recents into folders, organize into subfolders, or reorder items with drag and drop.',
                points: ['Click + on any Recent chat or drag it straight onto a folder', 'Expanded folders and subfolders highlight as drop targets', 'Hover any folder badge to open its three-dot menu']
            },
            {
                title: 'Notebook-Linked Easy Folders (Pro)',
                body: 'Easy Folders Pro seamlessly syncs with native Gemini Notebooks right inside your Easy Folders panel.',
                points: ['Native Gemini Notebooks automatically appear as Notebook-linked Easy Folders', 'Use Convert to Notebook on an existing matching-title folder to move its chats while keeping colors and subfolders', 'Dragging or adding a chat into a Notebook-linked folder moves it into the native Gemini Notebook automatically']
            },
            {
                title: 'Pro Cloud Sync Across Devices',
                body: 'Easy Folders Free stays 100% local in your browser. Upgrade to Pro and sign in to sync your workspace across unlimited devices.',
                points: ['Click the cloud status dot in the header or open Account Settings in the main menu', 'Sign in through easyfolders.online/account and bind your Payhip key once', 'Edits queue safely offline and merge automatically when reconnected']
            },
            {
                title: 'Prompts, AI Organization & Backups',
                body: 'The main three-dot menu includes power tools to keep your Gemini workflow fast and portable.',
                points: ['Save reusable @codename prompts in the Prompt Manager (works in chats and Notebooks)', 'Purge Deleted Conversations cleans up removed Recent chats without touching Notebook-linked folders', 'Export and Import back up your folders, subfolders, and prompts as JSON']
            },
            {
                title: 'You Can Replay This Anytime',
                body: 'Open the Easy Folders three-dot menu and choose Introductory Tutorial whenever you want a quick refresher.',
                points: ['Free folders stay 100% local in Chrome storage with zero cloud calls', 'Pro accounts sync securely across unlimited browsers with optional 2FA', 'Visit easyfolders.online/gemini.html anytime for documentation and support']
            }
        ];

        let currentSlide = 0;
        const renderSlide = () => {
            const slide = slides[currentSlide];
            const isLast = currentSlide === slides.length - 1;
            const dots = slides.map((_, index) =>
                `<span style="width:8px;height:8px;border-radius:50%;display:inline-block;background:${index === currentSlide ? '#4285f4' : 'rgba(128,128,128,0.45)'};"></span>`
            ).join('');

            modal.innerHTML = efHtml(`
              <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 28px 22px;border-radius:14px;max-width:560px;width:min(92vw,560px);min-height:360px;display:flex;flex-direction:column;gap:18px;">
                <div style="display:flex;align-items:center;gap:12px;">
                    <img src="${(() => { try { /* ignore */  return chrome.runtime && chrome.runtime.id ? chrome.runtime.getURL('image/Easy_Folders.png') : ''; } catch (e) { return ''; } })()}" alt="" style="width:58px;height:auto;border-radius:4px;" />
                    <div>
                        <div style="font-size:1.25em;font-weight:700;line-height:1.25;">${escapeHtml(slide.title)}</div>
                        <div data-easy-modal-subtext="true" style="font-size:0.9em;margin-top:4px;">Slide ${currentSlide + 1} of ${slides.length}</div>
                    </div>
                </div>
                <div data-easy-modal-subtext="true" style="font-size:1em;line-height:1.5;">${escapeHtml(slide.body)}</div>
                <div style="display:flex;flex-direction:column;gap:10px;margin-top:2px;">
                    ${slide.points.map(point => `
                        <div data-easy-modal-row="true" style="display:flex;gap:10px;align-items:flex-start;padding:10px 0;">
                            <span style="color:#34a853;font-weight:700;line-height:1.3;">✓</span>
                            <span>${escapeHtml(point)}</span>
                        </div>
                    `).join('')}
                </div>
                <div style="display:flex;align-items:center;justify-content:center;gap:7px;margin-top:auto;">${dots}</div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                    <button id="easy-folders-intro-skip" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;">Skip</button>
                    <button id="easy-folders-intro-next" style="background:#4285f4;color:#fff;border:none;padding:8px 18px;border-radius:8px;font-weight:600;cursor:pointer;">${isLast ? 'Finish' : 'Next'}</button>
                </div>
              </div>`);

            applyModalSurfaceTheme(modal);

            modal.querySelector('#easy-folders-intro-skip').addEventListener('click', () => {
                markIntroTutorialSeen();
                introTutorialOpen = false;
                modal.remove();
            });

            modal.querySelector('#easy-folders-intro-next').addEventListener('click', () => {
                if (isLast) {
                    markIntroTutorialSeen();
                    introTutorialOpen = false;
                    modal.remove();
                    return;
                }
                currentSlide += 1;
                renderSlide();
            });
        };

        document.body.appendChild(modal);
        renderSlide();
    }



    // --- FOLDERS ELEMENT CREATION ---

    function createFoldersElement() {

        const element = document.createElement('div');

        element.id = 'easy-folders-main-container';

        element.className = 'easy-folders-container';

        let defaultLogoUrl = '';
        try { /* ignore */ 
            if (chrome.runtime && chrome.runtime.id) {
                defaultLogoUrl = chrome.runtime.getURL('image/header_logo.png');
            }
        } catch (e) { }

        element.innerHTML = efHtml(`

            <div class="folders-header" style="background-image: url('${defaultLogoUrl}'); background-size: auto 80%; background-position: center center; background-repeat: no-repeat; min-height: 42px; align-items: center; border-radius: 4px 4px 0 0;">

                <div class="folders-header-actions" style="display:flex;align-items:center;gap:4px;">
                  <button id="ef-header-sync-btn" class="header-icon-btn" title="Account & Cloud Sync" aria-label="Account and Cloud Sync" style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:none;background:transparent;cursor:pointer;border-radius:50%;padding:0;">
                    <span id="ef-header-sync-dot" style="width:9px;height:9px;border-radius:50%;background:#9aa0a6;display:inline-block;box-shadow:0 0 0 2px rgba(255,255,255,0.18);"></span>
                  </button>
                  <button id="folders-header-menu-btn" class="header-icon-btn folder-menu-btn" title="More Options" aria-label="More Options">${icons.ellipsis}</button>
                </div>
            </div>

            <div id="ef-sync-banner-slot" style="display:none;"></div>

            <div class="folders-search">

                <input type="text" id="folders-search" placeholder="Search folders and conversations..." />

            </div>

            <div class="folders-list" id="folders-list"></div>

        `);

        return element;

    }



    // --- SETUP FOLDERS SYSTEM ---

    function setupFoldersSystem() {





        // Cache DOM elements

        foldersContainer = document.querySelector('#easy-folders-main-container');

        folderList = document.querySelector('#folders-list');

        searchInput = document.querySelector('#folders-search');



        if (!foldersContainer || !folderList || !searchInput) {

            console.error('[Easy Folders] Essential DOM elements not found for setup:', {

                foldersContainer: !!foldersContainer,

                folderList: !!folderList,

                searchInput: !!searchInput

            });

            return;

        }







        // Set up static button event listeners

        const headerMenuBtn = document.querySelector('#folders-header-menu-btn');
        if (headerMenuBtn) {
            headerMenuBtn.addEventListener('click', (event) => {
                showContextMenu(headerMenuBtn, event);
            });
        }

        const headerSyncBtn = document.querySelector('#ef-header-sync-btn');
        if (headerSyncBtn) {
            headerSyncBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                showProAccountModal();
            });
        }
        refreshAuthStateFromBackground(true);
        renderSyncAndNoticeBanner();

        if (!sortMenuOutsideClickHandlerBound) {

            document.addEventListener('click', handleSortMenuOutsideClick, true);

            sortMenuOutsideClickHandlerBound = true;

        }

        if (!contextMenuOutsideClickHandlerBound) {

            document.addEventListener('click', handleContextMenuOutsideClick, true);

            contextMenuOutsideClickHandlerBound = true;

        }








        searchInput.addEventListener('input', updateFolderDisplay);



        // Set up folder list event delegation for dynamic elements

        folderList.addEventListener('click', handleFolderActions);



        // NEW: Mouse-based drag system for click-and-hold functionality

        document.addEventListener('mousedown', (event) => {
            if (event.target.closest('.folder-item, .conversation-item, .subfolder-item')) {
                handleMouseDown(event);
            }
        });



        // Keep dragstart but disable it to prevent native HTML5 drag from interfering with our custom system

        // But allow HTML5 dragstart from sidebar conversations

        document.addEventListener('dragstart', (event) => {

            // Only prevent dragstart if it's coming from within our folder list items

            if (event.target.closest('.folder-item') || event.target.closest('.conversation-item') || event.target.closest('.subfolder-item')) {

                event.preventDefault(); // Crucial: Disable native dragstart for our custom items

                return false;

            }

            // Allow other dragstart events (like from sidebar conversations) to proceed

        });



        // Only add these global listeners once

        if (!window.easyFoldersGlobalDragListenersAdded) {

            document.addEventListener('mousemove', handleMouseMove);

            document.addEventListener('mouseup', handleMouseUp);

            window.easyFoldersGlobalDragListenersAdded = true;

        }



        // HTML5 Drag events (still needed for drop targets, but custom dragging initiated)

        folderList.addEventListener('dragover', handleDragOver);

        folderList.addEventListener('drop', handleDrop);

        folderList.addEventListener('dragleave', handleDragLeave);

        folderList.addEventListener('dragend', handleDragEnd); // Important for cleanup on drag cancel



        // Initial render

        updateFolderDisplay(); cleanupVestigialButtons();



        // Removed logoImg click handler as per task 4

    }



    function handleSortMenuOutsideClick(event) {

        if (!activeSortMenu) return;

        if (activeSortMenu.contains(event.target)) return;

        if (activeSortButton && activeSortButton.contains(event.target)) return;

        closeActiveSortMenu();

    }



    function isValidSortOption(optionId) {

        if (optionId === 'manual') return true;

        return SORT_OPTIONS.some(option => option.id === optionId);

    }



    function getSortOptionDetails(optionId) {

        if (!optionId) return null;

        return SORT_OPTIONS.find(option => option.id === optionId) || null;

    }



    // --- UPDATE FOLDER DISPLAY ---

    let efPostRenderTimer = null;

    function updateFolderDisplay() {
        if (!isContextValid()) return;

        robustSidebarGemPlusCleanup();

        renderFolders();

        // Clean up and re-inject plus buttons for sidebar conversations (properly debounced,
        // and never recursively triggering Notebook folder sync / save loops).
        if (efPostRenderTimer) {
            clearTimeout(efPostRenderTimer);
        }
        efPostRenderTimer = setTimeout(() => {
            efPostRenderTimer = null;
            if (!isContextValid()) return;
            cleanupVestigialButtons(); // Clean up any misplaced buttons first
            injectPlusButtonsToGeminiSidebar(); // Re-inject buttons on regular conversations
            injectGemPlusButtons(); // Re-inject buttons on gem cards
        }, 150);

    }



    // --- FOLDER RENDERING ---

    function renderFolders() {

        if (!folderList) return;

        closeActiveSortMenu();
        closeActiveContextMenu();



        const query = searchInput ? searchInput.value.toLowerCase().trim() : '';

        let filteredFolders = folders;



        if (query) {

            filteredFolders = folders.filter(folder => {

                const folderMatches = folder.name.toLowerCase().includes(query);

                const convMatches = (folder.conversations || []).some(conv =>
                    conv.title.toLowerCase().includes(query)
                );

                const subConvMatches = (folder.subfolders || []).some(sf =>
                    sf.name.toLowerCase().includes(query) ||
                    (sf.conversations || []).some(conv => conv.title.toLowerCase().includes(query))
                );

                return folderMatches || convMatches || subConvMatches;

            });

        }



        // Display empty state messages if no folders or no search results

        if (filteredFolders.length === 0) {

            const emptyHtml = query ? `

                    <div class="empty-state">

                        <p>No matches found</p>

                        <p>Try a different search term</p>

                    </div>

                ` : `

                    <div class="empty-state">

                        <p>No folders yet</p>

                        <p>Click + to create your first folder</p>

                    </div>

                `;

            if (folderList._efLastRenderedHtml !== emptyHtml) {
                folderList.innerHTML = efHtml(emptyHtml);
                folderList._efLastRenderedHtml = emptyHtml;
            }

            return;

        }



        // Detect theme for folder text color

        const isLight = document.querySelector('.easy-folders-container')?.classList.contains('easy-folders-light');

        const hoverAmount = 0.08; // offset for consistent folder color rendering

        const defaultFontColor = getDefaultFolderFontColor();



        // Generate HTML for folders

        const html = filteredFolders.map(folder => {

            const sortOption = getFolderSortOption(folder);
            folder.conversations = sortFolderConversations(folder.conversations || [], sortOption);
            let conversationsToShow = (folder.conversations || []).slice();



            // If searching and folder name doesn't match, filter conversations by query

            if (query && !folder.name.toLowerCase().includes(query)) {

                conversationsToShow = conversationsToShow.filter(conv =>

                    conv.title.toLowerCase().includes(query)

                );

            }



            // Determine if folder should be expanded

            // Auto-expand if searching and folder has matches, otherwise respect folderStates

            const hasSearchMatches = query && (

                folder.name.toLowerCase().includes(query) ||

                conversationsToShow.length > 0 ||

                (folder.subfolders || []).some(sub => {
                    const subConvs = (sub.conversations || []);
                    let subConvsToShow = subConvs.slice();
                    if (!folder.name.toLowerCase().includes(query) && !sub.name.toLowerCase().includes(query)) {
                        subConvsToShow = subConvsToShow.filter(c => c.title.toLowerCase().includes(query));
                    }
                    return sub.name.toLowerCase().includes(query) || subConvsToShow.length > 0;
                })

            );

            const isExpanded = hasSearchMatches || folderStates[folder.id] === true;



            // Initialize folder state as collapsed by default if not set

            if (folderStates[folder.id] === undefined) {

                folderStates[folder.id] = false;

            }



            const chevronIcon = icons.chevronRight;



            const sortDetails = getSortOptionDetails(sortOption);

            const subfolderConvCount = (folder.subfolders || []).reduce((sum, sf) => sum + (sf.conversations || []).length, 0);
            const conversationCount = conversationsToShow.length + subfolderConvCount;

            const sortTooltip = sortDetails ? `Sort conversations (${sortDetails.label})` : 'Sort conversations';



            // Inline style for custom folder color

            const folderFontColor = folder.fontColor || defaultFontColor;

            const fontColorStyle = `--easy-folders-folder-font-color:${folderFontColor};color:${folderFontColor} !important;`;

            let folderStyle = fontColorStyle;

            if (folder.color) {
                // Use the exact color set by the user, without any modification
                folderStyle = `background:${folder.color};${fontColorStyle}`;
            }



            return `

                <div class="folder-item" data-folder-id="${folder.id}" draggable="${!isExpanded}" style="${folderStyle} cursor: ${isExpanded ? 'default' : 'move'};" data-expanded="${isExpanded}" data-folder-name="${escapeHtml(folder.name)}">

                    <div class="folder-header" data-folder-id="${folder.id}">

                        <div class="folder-name-section">

                            <button class="folder-toggle-btn" data-folder-id="${folder.id}" title="Expand/collapse folder">

                                ${chevronIcon}

                            </button>

                            <span class="folder-name">${escapeHtml(folder.name)}</span>

                        </div>

                        <div class="folder-meta-actions" style="position:relative;display:flex;align-items:center;gap:6px;">

                            <span class="folder-count" data-folder-id="${folder.id}">${conversationCount}</span>

                            <div class="folder-actions">
                                <button class="action-btn folder-dynamic-icon-btn folder-menu-btn" data-folder-id="${folder.id}" title="${folder.notebookId ? 'Notebook folder menu' : 'Folder menu'}">
                                    <span class="icon-default ef-folder-type-icon ${folder.notebookId ? 'notebook' : (folder.gemId ? 'gem' : 'regular')}">
                                        ${folder.notebookId ? icons.notebookFolder : (folder.gemId ? icons.gemFolder : icons.regularFolder)}
                                    </span>
                                    <span class="icon-hover ef-folder-type-icon menu-trigger">
                                        ${icons.ellipsis}
                                    </span>
                                </button>
                            </div>

                        </div>

                    </div>

                    <div class="folder-conversations" data-folder-id="${folder.id}">

                        ${(folder.subfolders || []).map(sub => {
                const subExpanded = folderStates[sub.id] === true;
                const subConvs = (sub.conversations || []);
                let subConvsToShow = subConvs.slice();
                if (query && !folder.name.toLowerCase().includes(query) && !sub.name.toLowerCase().includes(query)) {
                    subConvsToShow = subConvsToShow.filter(c => c.title.toLowerCase().includes(query));
                }
                const subIsExpanded = (query && (sub.name.toLowerCase().includes(query) || subConvsToShow.length > 0)) || subExpanded;
                return `
                            <div class="subfolder-item" data-subfolder-id="${sub.id}" data-parent-folder-id="${folder.id}" data-expanded="${subIsExpanded}">
                                <div class="subfolder-header">
                                    <div class="subfolder-name-section">
                                        <button class="subfolder-toggle-btn" data-subfolder-id="${sub.id}" data-parent-folder-id="${folder.id}">${icons.chevronRight}</button>
                                        <span class="subfolder-name">${escapeHtml(sub.name)}</span>
                                    </div>
                                    <div class="subfolder-meta-actions">
                                        <span class="subfolder-count">${subConvs.length}</span>
                                        <div class="subfolder-actions">
                                            <button class="subfolder-action-btn subfolder-menu-btn" data-subfolder-id="${sub.id}" data-parent-folder-id="${folder.id}" title="Subfolder menu">${icons.ellipsis}</button>
                                        </div>
                                    </div>
                                </div>
                                <div class="subfolder-conversations" data-subfolder-id="${sub.id}" data-parent-folder-id="${folder.id}">
                                    ${subConvsToShow.map((conv, idx) => `
                                        <div class="conversation-item"
                                             data-conversation-url="${escapeHtml(conv.url)}"
                                             data-conversation-index="${idx}"
                                             data-subfolder-id="${sub.id}"
                                             data-parent-folder-id="${folder.id}"
                                             draggable="true"
                                             style="cursor:move;">
                                            <a href="${escapeHtml(conv.url)}" class="conversation-link" title="${escapeHtml(conv.title)}">
                                                ${conv.pinned ? '📌 ' : ''}${escapeHtml(conv.title)}
                                            </a>
                                            <div class="conversation-actions">
                                                <button class="conversation-action-btn conversation-menu-btn" data-url="${escapeHtml(conv.url)}" data-subfolder-id="${sub.id}" data-parent-folder-id="${folder.id}" title="Conversation menu">${icons.ellipsis}</button>
                                            </div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>`;
            }).join('')}

                        ${conversationsToShow.map((conv, index) => `

                            <div class="conversation-item ${conv.pinned ? 'pinned' : ''}"

                                 data-conversation-url="${escapeHtml(conv.url)}"

                                 data-conversation-index="${index}"

                                 draggable="true"

                                 data-gem-linked="${conv.autoAdded ? 'true' : 'false'}"

                                 data-conversation-pinned="${conv.pinned ? 'true' : 'false'}"

                                 style="cursor: move;">

                                <a href="${escapeHtml(conv.url)}" class="conversation-link" title="${escapeHtml(conv.title)}">

                                    ${conv.pinned ? '📌 ' : ''}${escapeHtml(conv.title)}

                                </a>

                                <div class="conversation-actions">

                                    <button class="conversation-action-btn conversation-menu-btn" data-url="${escapeHtml(conv.url)}" data-parent-folder-id="${folder.id}" title="Conversation menu">${icons.ellipsis}</button>

                                </div>

                            </div>

                        `).join('')}

                    </div>

                </div>

            `;

        }).join('');

        if (folderList._efLastRenderedHtml !== html) {
            const prevScrollTop = folderList.scrollTop;
            folderList.innerHTML = efHtml(html);
            folderList._efLastRenderedHtml = html;
            folderList.scrollTop = prevScrollTop;
        }



        // Update the folder icon in the header to a yellow folder SVG with blue border

        const foldersTitle = document.querySelector('.folders-title');

        if (foldersTitle && !foldersTitle.querySelector('.easy-folders-svg-folder')) {

            foldersTitle.innerHTML = efHtml(`<svg class="easy-folders-svg-folder" width="20" height="18" viewBox="0 0 20 18" fill="none" xmlns="http://www.w3.org/2000/svg" style="vertical-align:middle;margin-right:4px;"><rect x="1.5" y="4.5" width="17" height="12" rx="2" fill="#ffe066" stroke="#4285f4" stroke-width="1.5"/><path d="M2 6V5.5C2 4.11929 3.11929 3 4.5 3H7.17157C7.70201 3 8.21071 3.21071 8.58579 3.58579L9.41421 4.41421C9.78929 4.78929 10.298 5 10.8284 5H15.5C16.8807 5 18 6.11929 18 7.5V8" stroke="#4285f4" stroke-width="1.5"/></svg>Folders`);

        }

    }



    function getFolderSortOption(folder) {

        if (!folder) return DEFAULT_SORT_OPTION;

        const option = folder.sortOption;

        return isValidSortOption(option) ? option : DEFAULT_SORT_OPTION;

    }



    function setFolderSortOption(folderId, optionId, options = {}) {

        if (!isValidSortOption(optionId)) return;

        const folder = folders.find(f => f.id === folderId);

        if (!folder) return;

        const currentSort = folder.sortOption && isValidSortOption(folder.sortOption) ? folder.sortOption : DEFAULT_SORT_OPTION;

        const nextOption = (options.toggle && currentSort === optionId) ? 'manual' : optionId;

        if (nextOption !== 'manual') {

            folder.conversations = sortFolderConversations(folder.conversations || [], nextOption);

        }

        folder.sortOption = nextOption;

        saveFolders();

        updateFolderDisplay();

        cleanupVestigialButtons();

        if (nextOption === 'manual') {

            showTemporaryMessage(`Manual order enabled for "${folder.name}"`);

        } else {

            showTemporaryMessage(`Sorted "${folder.name}" (${SORT_OPTIONS.find(opt => opt.id === nextOption)?.label || nextOption})`);

        }

    }



    function closeActiveSortMenu() {

        if (activeSortMenu) {
            activeSortMenu.remove();
        }

        activeSortMenu = null;

        activeSortFolderId = null;

        activeSortButton = null;

    }



    function toggleFolderSortMenu(folderId, anchorElement) {

        if (!folderId || !anchorElement) return;



        const folderItem = anchorElement.closest('.folder-item');

        if (!folderItem) return;



        const sameFolderMenuOpen = activeSortMenu && activeSortFolderId === folderId;

        closeActiveSortMenu();

        if (sameFolderMenuOpen) {

            return;

        }



        const isExpanded = folderItem.getAttribute('data-expanded') === 'true';

        if (!isExpanded) {

            showTemporaryMessage('Expand the folder first to sort conversations.');

            return;

        }



        openFolderSortMenu(folderId, anchorElement);

    }



    function openFolderSortMenu(folderId, anchorElement) {

        const folder = folders.find(f => f.id === folderId);

        if (!folder) return;



        const rect = anchorElement.getBoundingClientRect();

        const menu = document.createElement('div');

        menu.className = 'easy-folders-sort-menu'; // New class name for specific styling

        // Apply theme class if needed
        if (getCurrentTheme() === 'light') {
            menu.classList.add('easy-folders-light');
        }


        const currentSort = folder.sortOption && isValidSortOption(folder.sortOption) ? folder.sortOption : DEFAULT_SORT_OPTION;

        menu.innerHTML = efHtml(`
            <div class="sort-menu-header">Sort by</div>
            ${SORT_OPTIONS.map(option => {
            const isActive = currentSort !== 'manual' && option.id === currentSort;
            return `
                    <div class="sort-menu-item ${isActive ? 'active' : ''}" data-sort-option="${option.id}">
                        <span class="sort-check">${isActive ? '✓' : ''}</span>
                        <span class="sort-label">${option.label}</span>
                    </div>
                `;
        }).join('')}
        `);



        menu.querySelectorAll('.sort-menu-item').forEach(item => {

            item.addEventListener('click', (event) => {

                event.preventDefault();

                event.stopPropagation();

                const optionId = event.currentTarget.getAttribute('data-sort-option');

                closeActiveSortMenu();

                setFolderSortOption(folderId, optionId, { toggle: true });

            });

        });



        document.body.appendChild(menu); // Append to body to avoid overflow clipping

        activeSortMenu = menu;

        activeSortFolderId = folderId;

        activeSortButton = anchorElement;

        positionFloatingMenu(menu, rect, { mode: 'anchor-below', zIndex: '2147483645' });

    }

    let contextMenuOutsideClickHandlerBound = false;

    function handleContextMenuOutsideClick(event) {
        if (!activeContextMenu) return;
        const activeSubmenu = document.querySelector('.easy-folders-submenu');
        if (activeContextMenu.contains(event.target)) return;
        if (activeSubmenu && activeSubmenu.contains(event.target)) return;
        if (activeContextMenuButton && activeContextMenuButton.contains(event.target)) return;
        closeActiveContextMenu();
    }

    function positionFloatingMenu(menuEl, anchorRect, options = {}) {
        const margin = options.margin ?? 8;
        const gap = options.gap ?? 4;
        const mode = options.mode || 'anchor-below';
        const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
        const vh = window.innerHeight || document.documentElement.clientHeight || 768;
        const maxH = Math.max(120, vh - margin * 2);
        const maxW = Math.max(160, vw - margin * 2);

        menuEl.style.position = 'fixed';
        menuEl.style.zIndex = options.zIndex || '2147483645';
        menuEl.style.maxHeight = `${maxH}px`;
        menuEl.style.maxWidth = `${maxW}px`;
        menuEl.style.overflowY = 'auto';
        menuEl.style.overflowX = 'hidden';
        menuEl.style.boxSizing = 'border-box';
        menuEl.style.top = `${margin}px`;
        menuEl.style.left = `${margin}px`;

        const measuredRect = menuEl.getBoundingClientRect();
        const menuW = Math.min(Math.ceil(measuredRect.width || menuEl.offsetWidth || 200), maxW);
        const menuH = Math.min(Math.ceil(measuredRect.height || menuEl.offsetHeight || 160), maxH);

        let top;
        let left;

        if (mode === 'submenu') {
            top = anchorRect.top;
            left = anchorRect.right + gap;
            if (left + menuW > vw - margin) {
                left = anchorRect.left - menuW - gap;
            }
        } else {
            const spaceBelow = vh - anchorRect.bottom - margin - gap;
            const spaceAbove = anchorRect.top - margin - gap;
            if (menuH <= spaceBelow) {
                top = anchorRect.bottom + gap;
            } else if (menuH <= spaceAbove) {
                top = anchorRect.top - menuH - gap;
            } else {
                // Neither side fits completely: shift into the viewport so all items stay visible
                top = spaceBelow >= spaceAbove
                    ? anchorRect.bottom + gap
                    : anchorRect.top - menuH - gap;
            }
            left = anchorRect.right - menuW;
        }

        if (top + menuH > vh - margin) top = vh - margin - menuH;
        if (top < margin) top = margin;
        if (left + menuW > vw - margin) left = vw - margin - menuW;
        if (left < margin) left = margin;

        menuEl.style.top = `${Math.round(top)}px`;
        menuEl.style.left = `${Math.round(left)}px`;
    }

    function closeActiveContextMenu() {
        if (activeContextMenu) {
            if (Array.isArray(activeContextMenu._efCleanupFns)) {
                activeContextMenu._efCleanupFns.forEach((fn) => {
                    try { fn(); } catch {}
                });
            }
            activeContextMenu.remove();
            activeContextMenu = null;
        }
        document.querySelectorAll('.easy-folders-submenu').forEach((el) => el.remove());
        if (activeContextMenuButton) {
            activeContextMenuButton.classList.remove('active');
            activeContextMenuButton = null;
        }
    }

    function showContextMenu(button, event) {
        event.preventDefault();
        event.stopPropagation();

        const sameMenuOpen = activeContextMenuButton === button;
        closeActiveContextMenu();
        if (sameMenuOpen) return;

        activeContextMenuButton = button;
        button.classList.add('active');

        const folderId = button.dataset.folderId;
        const parentFolderId = button.dataset.parentFolderId;
        const subfolderId = button.dataset.subfolderId;
        const convUrl = button.dataset.url;
        const notebookId = button.dataset.notebookId;

        let itemType = 'folder';
        if (button.id === 'folders-header-menu-btn') {
            itemType = 'header';
        } else if (notebookId) {
            if (convUrl) {
                itemType = 'notebook-conversation';
            } else if (subfolderId) {
                itemType = 'notebook-subfolder';
            } else {
                itemType = 'notebook';
            }
        } else if (convUrl) {
            itemType = 'conversation';
        } else if (subfolderId) {
            itemType = 'subfolder';
        }

        const menu = document.createElement('div');
        menu.className = 'easy-folders-context-menu';
        if (getCurrentTheme() === 'light') {
            menu.classList.add('easy-folders-light');
        }

        let itemsHtml = '';

        if (itemType === 'header') {
            itemsHtml += `
                <div class="context-menu-item" data-action="create-folder">
                    <span class="context-menu-icon">${icons.plus}</span>
                    <span class="context-menu-label">Create New Folder</span>
                </div>
                <div class="context-menu-item" data-action="purge-deleted">
                    <span class="context-menu-icon">${icons.trash}</span>
                    <span class="context-menu-label">Purge Deleted Conversations</span>
                </div>
                <div class="context-menu-item" data-action="prompt-manager">
                    <span class="context-menu-icon">${icons.prompt}</span>
                    <span class="context-menu-label">Prompt Manager</span>
                </div>
                <div class="context-menu-item" data-action="ai-organize">
                    <span class="context-menu-icon">${icons.aiOrganize}</span>
                    <span class="context-menu-label">Organize with AI</span>
                </div>
                <div class="context-menu-item" data-action="ai-settings">
                    <span class="context-menu-icon">${icons.aiSettings}</span>
                    <span class="context-menu-label">AI Settings</span>
                </div>
                <div class="context-menu-item" data-action="toggle-theme">
                    <span class="context-menu-icon">${icons.theme}</span>
                    <span class="context-menu-label">Toggle Light/Dark Theme</span>
                </div>
                <div class="context-menu-item" data-action="export-folders">
                    <span class="context-menu-icon">${icons.export}</span>
                    <span class="context-menu-label">Export Folders & Prompts</span>
                </div>
                <div class="context-menu-item" data-action="import-folders">
                    <span class="context-menu-icon">${icons.import}</span>
                    <span class="context-menu-label">Import Folders & Prompts</span>
                </div>
                                <div class="context-menu-item" data-action="upgrade-pro">
                                    <span class="context-menu-icon">${icons.star}</span>
                                    <span class="context-menu-label" style="font-weight: bold;">${getProMenuLabel()}</span>
                                </div>
                <div class="context-menu-item" data-action="intro-tutorial">
                    <span class="context-menu-icon">${icons.help}</span>
                    <span class="context-menu-label">Introductory Tutorial</span>
                </div>
                <div class="context-menu-item" data-action="about-support">
                    <span class="context-menu-icon">${icons.info}</span>
                    <span class="context-menu-label">About / Support</span>
                </div>
            `;
        } else if (itemType === 'folder') {
            const folder = folders.find(f => f.id === folderId);
            if (!folder) { closeActiveContextMenu(); return; }

            itemsHtml += `
                ${folder.notebookId ? `
                <div class="context-menu-item" data-action="open-notebook" data-notebook-id="${escapeHtml(folder.notebookId)}" data-folder-id="${folderId}">
                    <span class="context-menu-icon">${icons.notebookFolder}</span>
                    <span class="context-menu-label">Open Notebook</span>
                </div>
                ` : `
                <div class="context-menu-item" data-action="transfer-to-notebook" data-folder-id="${folderId}">
                    <span class="context-menu-icon">${icons.notebookTransfer}</span>
                    <span class="context-menu-label">Convert to Notebook</span>
                </div>
                `}
                <div class="context-menu-item submenu-trigger" data-action="sort-submenu" data-folder-id="${folderId}">
                    <span class="context-menu-icon">${icons.sort}</span>
                    <span class="context-menu-label">Sort conversations</span>
                    <span class="context-menu-arrow">❯</span>
                </div>
                <div class="context-menu-item" data-action="add-subfolder" data-folder-id="${folderId}">
                    <span class="context-menu-icon">${icons.subfolder}</span>
                    <span class="context-menu-label">Add Subfolder</span>
                </div>
                <div class="context-menu-item" data-action="edit-folder" data-folder-id="${folderId}">
                    <span class="context-menu-icon">${icons.edit}</span>
                    <span class="context-menu-label">Edit Folder</span>
                </div>
                <div class="context-menu-item" data-action="delete-folder" data-folder-id="${folderId}">
                    <span class="context-menu-icon">${icons.trash}</span>
                    <span class="context-menu-label">Delete Folder</span>
                </div>
            `;
        } else if (itemType === 'subfolder') {
            itemsHtml += `
                <div class="context-menu-item" data-action="edit-subfolder" data-parent-folder-id="${parentFolderId}" data-subfolder-id="${subfolderId}">
                    <span class="context-menu-icon">${icons.edit}</span>
                    <span class="context-menu-label">Rename Subfolder</span>
                </div>
                <div class="context-menu-item" data-action="delete-subfolder" data-parent-folder-id="${parentFolderId}" data-subfolder-id="${subfolderId}">
                    <span class="context-menu-icon">${icons.trash}</span>
                    <span class="context-menu-label">Delete Subfolder</span>
                </div>
            `;
        } else if (itemType === 'conversation') {
            const folder = folders.find(f => f.id === parentFolderId);
            let conversation = null;
            if (folder) {
                if (subfolderId) {
                    const sub = (folder.subfolders || []).find(s => s.id === subfolderId);
                    conversation = sub && (sub.conversations || []).find(c => c.url === convUrl);
                } else {
                    conversation = (folder.conversations || []).find(c => c.url === convUrl);
                }
            }

            const isPinned = conversation && conversation.pinned;
            const pinLabel = isPinned ? 'Unpin conversation' : 'Pin conversation';

            itemsHtml += `
                <div class="context-menu-item" data-action="pin-conversation" data-parent-folder-id="${parentFolderId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.pin}</span>
                    <span class="context-menu-label">${pinLabel}</span>
                </div>
                <div class="context-menu-item" data-action="edit-conversation" data-parent-folder-id="${parentFolderId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.edit}</span>
                    <span class="context-menu-label">Edit title</span>
                </div>
                <div class="context-menu-item" data-action="remove-conversation" data-parent-folder-id="${parentFolderId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.folder}</span>
                    <span class="context-menu-label">${subfolderId ? 'Remove from subfolder' : 'Remove from folder'}</span>
                </div>
                <div class="context-menu-item" data-action="delete-conversation-permanent" data-parent-folder-id="${parentFolderId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.trash}</span>
                    <span class="context-menu-label" style="color: #ea4335;">Delete conversation</span>
                </div>
            `;
        } else if (itemType === 'notebook') {
            itemsHtml += `
                <div class="context-menu-item submenu-trigger" data-action="sort-submenu" data-notebook-id="${notebookId}">
                    <span class="context-menu-icon">${icons.sort}</span>
                    <span class="context-menu-label">Sort conversations</span>
                    <span class="context-menu-arrow">❯</span>
                </div>
                <div class="context-menu-item" data-action="add-subfolder" data-notebook-id="${notebookId}">
                    <span class="context-menu-icon">${icons.subfolder}</span>
                    <span class="context-menu-label">Add Subfolder</span>
                </div>
            `;
        } else if (itemType === 'notebook-subfolder') {
            itemsHtml += `
                <div class="context-menu-item submenu-trigger" data-action="sort-submenu" data-notebook-id="${notebookId}" data-subfolder-id="${subfolderId}">
                    <span class="context-menu-icon">${icons.sort}</span>
                    <span class="context-menu-label">Sort conversations</span>
                    <span class="context-menu-arrow">❯</span>
                </div>
                <div class="context-menu-item" data-action="edit-subfolder" data-notebook-id="${notebookId}" data-subfolder-id="${subfolderId}">
                    <span class="context-menu-icon">${icons.edit}</span>
                    <span class="context-menu-label">Edit Subfolder</span>
                </div>
                <div class="context-menu-item" data-action="delete-subfolder" data-notebook-id="${notebookId}" data-subfolder-id="${subfolderId}">
                    <span class="context-menu-icon">${icons.trash}</span>
                    <span class="context-menu-label">Delete Subfolder</span>
                </div>
            `;
        } else if (itemType === 'notebook-conversation') {
            const nbObj = notebooksMapping[notebookId] || { conversations: [], subfolders: [] };
            let isPinned = false;
            let convObj = null;
            if (subfolderId) {
                const sub = (nbObj.subfolders || []).find(s => s.id === subfolderId);
                convObj = sub && (sub.conversations || []).find(c => c.id === convUrl);
            } else {
                convObj = (nbObj.conversations || []).find(c => c.id === convUrl);
            }
            if (convObj) isPinned = !!convObj.pinned;
            const pinLabel = isPinned ? 'Unpin conversation' : 'Pin conversation';

            itemsHtml += `
                <div class="context-menu-item" data-action="pin-conversation" data-notebook-id="${notebookId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.pin}</span>
                    <span class="context-menu-label">${pinLabel}</span>
                </div>
                <div class="context-menu-item" data-action="edit-conversation" data-notebook-id="${notebookId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.edit}</span>
                    <span class="context-menu-label">Edit title</span>
                </div>
                <div class="context-menu-item" data-action="remove-conversation" data-notebook-id="${notebookId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.folder}</span>
                    <span class="context-menu-label">${subfolderId ? 'Remove from subfolder' : 'Remove from folder'}</span>
                </div>
                <div class="context-menu-item" data-action="delete-conversation-permanent" data-notebook-id="${notebookId}" ${subfolderId ? `data-subfolder-id="${subfolderId}"` : ''} data-url="${escapeHtml(convUrl)}">
                    <span class="context-menu-icon">${icons.trash}</span>
                    <span class="context-menu-label" style="color: #ea4335;">Delete conversation</span>
                </div>
            `;
        }

        menu.innerHTML = efHtml(itemsHtml);
        document.body.appendChild(menu);
        activeContextMenu = menu;

        menu._efCleanupFns = [];
        const repositionMainMenu = () => {
            if (!menu.isConnected || !button.isConnected) return;
            positionFloatingMenu(menu, button.getBoundingClientRect(), { mode: 'anchor-below', zIndex: '2147483645' });
        };
        repositionMainMenu();
        window.addEventListener('resize', repositionMainMenu);
        menu._efCleanupFns.push(() => window.removeEventListener('resize', repositionMainMenu));

        menu.querySelectorAll('.context-menu-item').forEach(item => {
            const action = item.dataset.action;

            if (action === 'sort-submenu') {
                let submenu = null;

                const showSubmenu = () => {
                    if (submenu) return;
                    submenu = document.createElement('div');
                    submenu.className = 'easy-folders-context-menu easy-folders-submenu';
                    if (getCurrentTheme() === 'light') {
                        submenu.classList.add('easy-folders-light');
                    }

                    let currentSort = 'manual';
                    if (notebookId) {
                        const nbObj = notebooksMapping[notebookId] || { sortOption: 'manual' };
                        currentSort = nbObj.sortOption && isValidSortOption(nbObj.sortOption) ? nbObj.sortOption : 'manual';
                    } else {
                        const folder = folders.find(f => f.id === folderId);
                        currentSort = folder?.sortOption && isValidSortOption(folder.sortOption) ? folder.sortOption : DEFAULT_SORT_OPTION;
                    }

                    let submenuHtml = `
                        <div class="sort-menu-header">Sort by</div>
                        ${SORT_OPTIONS.map(option => {
                        const isActive = currentSort !== 'manual' && option.id === currentSort;
                        return `
                                <div class="context-menu-item sort-menu-item ${isActive ? 'active' : ''}" data-sort-option="${option.id}">
                                    <span class="context-menu-icon sort-check">${isActive ? '✓' : ''}</span>
                                    <span class="context-menu-label">${option.label}</span>
                                </div>
                            `;
                    }).join('')}
                    `;
                    submenu.innerHTML = efHtml(submenuHtml);
                    document.body.appendChild(submenu);

                    const itemRect = item.getBoundingClientRect();
                    positionFloatingMenu(submenu, itemRect, { mode: 'submenu', zIndex: '2147483646' });

                    submenu.querySelectorAll('.sort-menu-item').forEach(sortItem => {
                        sortItem.addEventListener('click', (ev) => {
                            ev.stopPropagation();
                            const selectedOption = sortItem.dataset.sortOption;
                            if (notebookId) {
                                setNotebookSortOption(notebookId, selectedOption, { toggle: true });
                            } else {
                                setFolderSortOption(folderId, selectedOption, { toggle: true });
                            }
                            closeActiveContextMenu();
                            if (submenu) { submenu.remove(); submenu = null; }
                        });
                    });
                };

                const hideSubmenu = (e) => {
                    if (!submenu) return;
                    const related = e.relatedTarget;
                    if (related && (submenu.contains(related) || item.contains(related))) return;
                    submenu.remove();
                    submenu = null;
                };

                item.addEventListener('mouseenter', showSubmenu);
                item.addEventListener('mouseleave', hideSubmenu);
                item.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    showSubmenu();
                });

                const onDocMouseMove = (e) => {
                    if (submenu && !submenu.contains(e.target) && !item.contains(e.target)) {
                        submenu.remove();
                        submenu = null;
                    }
                };
                document.addEventListener('mousemove', onDocMouseMove);
                menu._efCleanupFns.push(() => document.removeEventListener('mousemove', onDocMouseMove));
                return;
            }

            item.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                closeActiveContextMenu();

                if (action === 'create-folder') {
                    createNewFolder();
                } else if (action === 'purge-deleted') {
                    startFoldersPurgeFlow();
                } else if (action === 'prompt-manager') {
                    showPromptManagerModal();
                } else if (action === 'ai-organize') {
                    showAiOrganizeModal();
                } else if (action === 'ai-settings') {
                    showAiSettingsModal();
                } else if (action === 'toggle-theme') {
                    chrome.storage.local.get([EASY_FOLDERS_THEME_KEY], (result) => {
                        let current = result[EASY_FOLDERS_THEME_KEY] || 'auto';
                        let next;
                        if (current === 'dark') next = 'light';
                        else if (current === 'light') next = 'auto';
                        else next = 'dark';
                        chrome.storage.local.set({ [EASY_FOLDERS_THEME_KEY]: next }, detectAndApplyTheme);
                        showTemporaryMessage('Theme: ' + (next === 'auto' ? 'Auto' : next.charAt(0).toUpperCase() + next.slice(1)));
                    });
                } else if (action === 'export-folders') {
                    exportFolders();
                } else if (action === 'import-folders') {
                    importFolders();
                } else if (action === 'upgrade-pro') {
                    showProAccountModal();
                } else if (action === 'intro-tutorial') {
                    showIntroTutorialModal({ force: true });
                } else if (action === 'about-support') {
                    window.open('https://www.easyfolders.online/gemini.html', '_blank');
                } else if (action === 'open-notebook') {
                    const nid = item.dataset.notebookId;
                    openGeminiNotebook(nid);
                } else if (action === 'transfer-to-notebook') {
                    const fid = item.dataset.folderId;
                    transferFolderToNotebook(fid);
                } else if (action === 'add-subfolder') {
                    if (notebookId) {
                        const nid = item.dataset.notebookId;
                        showCreateSubfolderModal(nid, true);
                    } else {
                        const fid = item.dataset.folderId;
                        showCreateSubfolderModal(fid);
                    }
                } else if (action === 'edit-folder') {
                    const fid = item.dataset.folderId;
                    editFolder(fid);
                } else if (action === 'delete-folder') {
                    const fid = item.dataset.folderId;
                    deleteFolder(fid);
                } else if (action === 'edit-subfolder') {
                    const nid = item.dataset.notebookId;
                    const pid = item.dataset.parentFolderId;
                    const sid = item.dataset.subfolderId;
                    if (nid) {
                        showEditSubfolderModal(nid, sid, true);
                    } else if (pid) {
                        showEditSubfolderModal(pid, sid);
                    }
                } else if (action === 'delete-subfolder') {
                    const nid = item.dataset.notebookId;
                    const pid = item.dataset.parentFolderId;
                    const sid = item.dataset.subfolderId;
                    if (nid) {
                        const parent = notebooksMapping[nid];
                        const sub = parent && (parent.subfolders || []).find(s => s.id === sid);
                        if (sub) {
                            showDeleteConfirmationModal(sub.name, "This will also remove all conversations stored within this subfolder.", () => {
                                deleteNotebookSubfolder(nid, sid);
                            });
                        }
                    } else if (pid) {
                        const parent = folders.find(f => f.id === pid);
                        const sub = parent && (parent.subfolders || []).find(s => s.id === sid);
                        if (sub) {
                            const subDeleteDesc = parent.notebookId
                                ? "This deletes the subfolder only. Its chats will move back into the main folder and remain safely in your Gemini Notebook."
                                : "This will also remove all conversations stored within this subfolder.";
                            showDeleteConfirmationModal(sub.name, subDeleteDesc, () => {
                                deleteSubfolder(pid, sid);
                            });
                        }
                    }
                } else if (action === 'pin-conversation' && !notebookId) {
                    const pid = item.dataset.parentFolderId;
                    const sid = item.dataset.subfolderId;
                    const url = item.dataset.url;
                    const normTargetUrl = normalizeConversationUrl(url);

                    const folder = folders.find(f => f.id === pid);
                    if (folder) {
                        let conversation = null;
                        if (sid) {
                            const sub = (folder.subfolders || []).find(s => s.id === sid);
                            conversation = sub && (sub.conversations || []).find(c => normalizeConversationUrl(c.url) === normTargetUrl);
                        } else {
                            conversation = (folder.conversations || []).find(c => normalizeConversationUrl(c.url) === normTargetUrl);
                        }
                        if (conversation) {
                            conversation.pinned = !conversation.pinned;
                            saveFolders();
                            updateFolderDisplay();
                            cleanupVestigialButtons();
                            showTemporaryMessage(conversation.pinned ? '📌 Conversation pinned.' : 'Conversation unpinned.');
                        }
                    }
                } else if (action === 'edit-conversation' && !notebookId) {
                    const pid = item.dataset.parentFolderId;
                    const url = item.dataset.url;
                    editConversationTitle(pid, url);
                } else if (action === 'remove-conversation' && !notebookId) {
                    const pid = item.dataset.parentFolderId;
                    const sid = item.dataset.subfolderId;
                    const url = item.dataset.url;
                    const normTargetUrl = normalizeConversationUrl(url);
                    const folder = folders.find(f => f.id === pid);
                    let conversation = null;
                    if (folder) {
                        if (sid) {
                            const sub = (folder.subfolders || []).find(s => s.id === sid);
                            conversation = sub && (sub.conversations || []).find(c => normalizeConversationUrl(c.url) === normTargetUrl);
                        } else {
                            conversation = (folder.conversations || []).find(c => normalizeConversationUrl(c.url) === normTargetUrl);
                        }
                    }
                    const title = conversation ? conversation.title : 'this conversation';

                    if (sid) {
                        const parent = folders.find(f => f.id === pid);
                        const sub = parent && (parent.subfolders || []).find(s => s.id === sid);
                        if (sub) {
                            sub.conversations = sub.conversations.filter(c => normalizeConversationUrl(c.url) !== normTargetUrl);
                            if (parent.notebookId) {
                                const cid = resolveTransferConvId(conversation || { url });
                                if (cid) {
                                    if (!Array.isArray(parent.ignoredConversations)) parent.ignoredConversations = [];
                                    if (!parent.ignoredConversations.includes(cid)) parent.ignoredConversations.push(cid);
                                }
                            }
                            parent.updatedAt = Date.now();
                            saveFolders();
                            updateFolderDisplay();
                            showTemporaryMessage(parent.notebookId
                                ? `Removed "${title}" from subfolder view (still in Gemini Notebook).`
                                : `Removed "${title}" from subfolder.`);
                        }
                    } else {
                        const parent = folders.find(f => f.id === pid);
                        if (parent && parent.notebookId) {
                            const cid = resolveTransferConvId(conversation || { url });
                            if (cid) {
                                if (!Array.isArray(parent.ignoredConversations)) parent.ignoredConversations = [];
                                if (!parent.ignoredConversations.includes(cid)) parent.ignoredConversations.push(cid);
                            }
                        }
                        removeConversationFromFolder(pid, url);
                        showTemporaryMessage(parent && parent.notebookId
                            ? `Removed "${title}" from Easy Folder view (still in Gemini Notebook).`
                            : `Removed "${title}" from folder.`);
                    }
                } else if (action === 'delete-conversation-permanent' && !notebookId) {
                    const pid = item.dataset.parentFolderId;
                    const sid = item.dataset.subfolderId;
                    const url = item.dataset.url;
                    const normTargetUrl = normalizeConversationUrl(url);
                    const folder = folders.find(f => f.id === pid);
                    let conversation = null;
                    if (folder) {
                        if (sid) {
                            const sub = (folder.subfolders || []).find(s => s.id === sid);
                            conversation = sub && (sub.conversations || []).find(c => normalizeConversationUrl(c.url) === normTargetUrl);
                        } else {
                            conversation = (folder.conversations || []).find(c => normalizeConversationUrl(c.url) === normTargetUrl);
                        }
                    }
                    const title = conversation ? conversation.title : 'this conversation';
                    if (folder && folder.notebookId) {
                        const origTitle = conversation ? (conversation.original_title || conversation.title) : title;
                        const convId = resolveTransferConvId(conversation || { url }) || '';
                        showDeleteConfirmationModal(
                            title,
                            `Warning: "${folder.name}" is linked to a Gemini Notebook. Deleting this conversation will permanently delete it from BOTH Easy Folders AND your native Gemini Notebook.`,
                            () => {
                                initiateNotebookConversationDeletion(folder.notebookId, title, convId, origTitle);
                            }
                        );
                    } else {
                        deleteConversationFromRecent(url, title, pid, sid);
                    }
                } else if (action === 'pin-conversation' && notebookId) {
                    const nid = item.dataset.notebookId;
                    const sid = item.dataset.subfolderId;
                    const url = item.dataset.url;
                    const nbObj = notebooksMapping[nid];
                    if (nbObj) {
                        let conversation = null;
                        if (sid) {
                            const sub = (nbObj.subfolders || []).find(s => s.id === sid);
                            conversation = sub && (sub.conversations || []).find(c => c.id === url);
                        } else {
                            conversation = (nbObj.conversations || []).find(c => c.id === url);
                        }
                        if (conversation) {
                            conversation.pinned = !conversation.pinned;
                            saveNotebooksToStorage();
                            const navItem = document.querySelector(`gem-nav-list-item a[href*="/notebook/${nid}"]`)?.closest('gem-nav-list-item');
                            if (navItem) {
                                navItem.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                                renderNotebookConversations(navItem, nid);
                            }
                            showTemporaryMessage(conversation.pinned ? '📌 Conversation pinned.' : 'Conversation unpinned.');
                        }
                    }
                } else if (action === 'edit-conversation' && notebookId) {
                    const nid = item.dataset.notebookId;
                    const url = item.dataset.url;
                    editConversationTitle(nid, url, true);
                } else if (action === 'remove-conversation' && notebookId) {
                    const nid = item.dataset.notebookId;
                    const sid = item.dataset.subfolderId;
                    const url = item.dataset.url;
                    const nbObj = notebooksMapping[nid];
                    let conversation = null;
                    if (nbObj) {
                        if (sid) {
                            const sub = (nbObj.subfolders || []).find(s => s.id === sid);
                            conversation = sub && (sub.conversations || []).find(c => c.id === url);
                            if (sub) sub.conversations = sub.conversations.filter(c => c.id !== url);
                        } else {
                            conversation = (nbObj.conversations || []).find(c => c.id === url);
                            nbObj.conversations = nbObj.conversations.filter(c => c.id !== url);
                        }

                        // Add to ignored list so auto-capture doesn't bring it back
                        if (!nbObj.ignoredConversations) nbObj.ignoredConversations = [];
                        if (!nbObj.ignoredConversations.includes(url)) nbObj.ignoredConversations.push(url);

                        saveNotebooksToStorage();
                        const navItem = document.querySelector(`gem-nav-list-item a[href*="/notebook/${nid}"]`)?.closest('gem-nav-list-item');
                        if (navItem) {
                            navItem.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                            renderNotebookConversations(navItem, nid);
                        }
                    }
                    const title = conversation ? conversation.title : 'this conversation';
                    showTemporaryMessage(`Removed "${title}" from folder locally.`);
                } else if (action === 'delete-conversation-permanent' && notebookId) {
                    const nid = item.dataset.notebookId;
                    const sid = item.dataset.subfolderId;
                    const url = item.dataset.url;
                    const nbObj = notebooksMapping[nid];
                    let conversation = null;
                    if (nbObj) {
                        if (sid) {
                            const sub = (nbObj.subfolders || []).find(s => s.id === sid);
                            conversation = sub && (sub.conversations || []).find(c => c.id === url);
                        } else {
                            conversation = (nbObj.conversations || []).find(c => c.id === url);
                        }
                    }
                    const title = conversation ? conversation.title : 'this conversation';
                    const origTitle = conversation ? (conversation.original_title || conversation.title) : title;
                    initiateNotebookConversationDeletion(nid, title, url, origTitle);
                }
            });
        });
    }



    function sortFolderConversations(conversations, optionId) {

        const comparator = getSortComparator(optionId);

        const entries = (conversations || []).map((conversation, index) => ({ conversation, index }));

        const pinnedEntries = entries.filter(entry => entry.conversation.pinned === true);

        const unpinnedEntries = entries.filter(entry => entry.conversation.pinned !== true);

        pinnedEntries.sort(comparator);

        unpinnedEntries.sort(comparator);

        return [...pinnedEntries, ...unpinnedEntries].map(entry => entry.conversation);

    }



    function getSortComparator(optionId) {

        const normalizedOption = isValidSortOption(optionId) ? optionId : DEFAULT_SORT_OPTION;

        if (normalizedOption === 'manual') {

            return (a, b) => a.index - b.index;

        }

        switch (normalizedOption) {

            case 'date_asc':

                return (a, b) => {

                    const diff = getConversationTimestamp(a) - getConversationTimestamp(b);

                    if (diff !== 0) return diff;

                    return a.index - b.index;

                };

            case 'title_asc':

                return (a, b) => {

                    const result = titleCollator.compare(getConversationTitle(a), getConversationTitle(b));

                    if (result !== 0) return result;

                    return a.index - b.index;

                };

            case 'title_desc':

                return (a, b) => {

                    const result = titleCollator.compare(getConversationTitle(b), getConversationTitle(a));

                    if (result !== 0) return result;

                    return a.index - b.index;

                };

            case DEFAULT_SORT_OPTION:

            default:

                return (a, b) => {

                    const diff = getConversationTimestamp(b) - getConversationTimestamp(a);

                    if (diff !== 0) return diff;

                    return a.index - b.index;

                };

        }

    }



    function getConversationTimestamp(entry) {

        const addedAt = entry.conversation && entry.conversation.addedAt;

        if (addedAt) {

            const parsed = Date.parse(addedAt);

            if (!Number.isNaN(parsed)) {

                return parsed;

            }

        }

        return entry.index;

    }



    function getConversationTitle(entry) {

        const title = entry.conversation && entry.conversation.title;

        return (title || '').trim();

    }



    // --- FOLDER/CONVERSATION ACTIONS (via event delegation) ---

    function handleFolderActions(event) {

        const target = event.target;

        const toggleBtn = target.closest('.folder-toggle-btn');

        const subfolderToggleBtn = target.closest('.subfolder-toggle-btn');

        const folderMenuBtn = target.closest('.folder-menu-btn');

        const subfolderMenuBtn = target.closest('.subfolder-menu-btn');

        const conversationMenuBtn = target.closest('.conversation-menu-btn');

        const folderHeader = target.closest('.folder-header');

        // Ignore simple clicks on folder headers (unless hitting toggle or menu buttons)
        if (folderHeader && !toggleBtn && !folderMenuBtn) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }

        if (toggleBtn) {

            event.preventDefault();

            event.stopPropagation();

            const folderId = toggleBtn.dataset.folderId;

            toggleFolder(folderId);

        } else if (subfolderToggleBtn) {

            event.preventDefault();
            event.stopPropagation();
            const sfId = subfolderToggleBtn.dataset.subfolderId;
            const notebookId = subfolderToggleBtn.dataset.notebookId;
            const sfEl = subfolderToggleBtn.closest('.subfolder-item');

            if (notebookId) {
                const stateKey = `notebook_${notebookId}_${sfId}`;
                subfolderStates[stateKey] = !subfolderStates[stateKey];
                saveNotebooksToStorage();
                if (sfEl) sfEl.dataset.expanded = subfolderStates[stateKey] ? 'true' : 'false';
            } else {
                folderStates[sfId] = !folderStates[sfId];
                if (sfEl) sfEl.dataset.expanded = folderStates[sfId] ? 'true' : 'false';
                chrome.runtime.sendMessage({
                    type: 'saveFolderStates',
                    folderStates
                }, () => { void chrome.runtime.lastError; });
            }

        } else if (folderMenuBtn) {

            showContextMenu(folderMenuBtn, event);

        } else if (subfolderMenuBtn) {

            showContextMenu(subfolderMenuBtn, event);

        } else if (conversationMenuBtn) {

            showContextMenu(conversationMenuBtn, event);

        }

        const conversationLink = target.closest(".conversation-link");
        if (conversationLink) {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const href = conversationLink.getAttribute('href') || conversationLink.href || '';
            if (href.includes('#ef-nb-chat=')) {
                const itemEl = conversationLink.closest('.conversation-item');
                const parentFid = itemEl?.closest('.folder-item')?.dataset?.folderId;
                const parentFolder = folders.find((f) => f.id === parentFid);
                const chatTitle = (conversationLink.textContent || '').replace(/^📌\s*/, '').trim();
                if (parentFolder && parentFolder.notebookId) {
                    void openSyntheticNotebookChat(parentFolder.notebookId, href, chatTitle);
                    return;
                }
            }
            void softNavigateToUrl(conversationLink.href, { preferDirect: true });
            return;
        }

    }

    // --- TOGGLE FOLDER EXPAND/COLLAPSE ---

    function toggleFolder(folderId) {

        folderStates[folderId] = !folderStates[folderId];

        const container = document.querySelector(`.folder-item[data-folder-id="${folderId}"]`);
        if (container) {
            container.setAttribute('data-expanded', folderStates[folderId] ? 'true' : 'false');
            const conversationsEl = container.querySelector('.folder-conversations');
            if (conversationsEl) {
                if (folderStates[folderId]) {
                    conversationsEl.classList.add('is-expanding');
                    conversationsEl.style.display = 'flex';
                    requestAnimationFrame(() => {
                        conversationsEl.classList.remove('is-expanding');
                    });
                } else {
                    conversationsEl.classList.add('is-collapsing');
                    requestAnimationFrame(() => {
                        conversationsEl.classList.remove('is-collapsing');
                        conversationsEl.style.display = 'none';
                    });
                }
            }
        }

        chrome.runtime.sendMessage({
            type: 'saveFolderStates',
            folderStates
        }, () => { });

    }



    // --- CREATE NEW FOLDER (via modal) ---

    function createNewFolder() {
        if (!isPro() && folders.length >= 3) {
            showProUpgradeModal();
            return;
        }

        showCreateFolderModal();

    }




    // --- CREATE FOLDER LOGIC ---

    function createFolder(name, color, gemId = null, fontColor = null) {

        const resolvedFontColor = fontColor || getDefaultFolderFontColor();

        const newFolder = {

            id: Date.now().toString(), // Unique ID

            name: name.trim(),

            color: color || '#4285f4', // Default color if none provided

            fontColor: resolvedFontColor,

            conversations: [],

            subfolders: [],

            gemId: null, // Gem folder creation retired in v2.1.0

            sortOption: DEFAULT_SORT_OPTION,

            updatedAt: Date.now(),

            order: folders.length

        };

        folders.push(newFolder);

        folderStates[newFolder.id] = true; // New folders are expanded by default

        saveFolders();

        updateFolderDisplay(); cleanupVestigialButtons();

        return newFolder;

    }

    // --- SUBFOLDER CRUD ---

    function createSubfolder(parentFolderId, name, isNotebook = false) {
        let parent = null;
        if (isNotebook) {
            parent = notebooksMapping[parentFolderId];
            if (!parent) {
                notebooksMapping[parentFolderId] = { conversations: [], subfolders: [], sortOption: 'manual' };
                parent = notebooksMapping[parentFolderId];
            }
        } else {
            parent = folders.find(f => f.id === parentFolderId);
        }
        if (!parent) return;
        if (!Array.isArray(parent.subfolders)) parent.subfolders = [];
        const sub = {
            id: 'sf_' + Date.now().toString(),
            name: name.trim(),
            conversations: []
        };
        parent.subfolders.push(sub);
        if (isNotebook) {
            notebookStates[parentFolderId] = true;
            saveNotebooksToStorage();
            const navItem = document.querySelector(`gem-nav-list-item a[href*="/notebook/${parentFolderId}"]`)?.closest('gem-nav-list-item');
            if (navItem) {
                const container = navItem.parentElement.querySelector('.easy-folders-notebook-conversations');
                if (container) container.removeAttribute('data-rendered-data');
            }
            setTimeout(injectNotebookChevrons, 50);
            showTemporaryMessage(`✅ Created subfolder "${name}"`);
        } else {
            folderStates[sub.id] = false;
            saveFolders();
            updateFolderDisplay();
        }
    }

    function deleteSubfolder(parentFolderId, subfolderId) {
        const parent = folders.find(f => f.id === parentFolderId);
        if (!parent || !Array.isArray(parent.subfolders)) return;
        const targetSub = parent.subfolders.find(s => s.id === subfolderId);
        if (parent.notebookId && targetSub && Array.isArray(targetSub.conversations) && targetSub.conversations.length > 0) {
            if (!Array.isArray(parent.conversations)) parent.conversations = [];
            for (const conv of targetSub.conversations) {
                if (conv && !folderContainsConversation({ conversations: parent.conversations, subfolders: [] }, conv)) {
                    parent.conversations.push(conv);
                }
            }
        }
        parent.subfolders = parent.subfolders.filter(s => s.id !== subfolderId);
        delete folderStates[subfolderId];
        parent.updatedAt = Date.now();
        saveFolders();
        updateFolderDisplay();
    }

    function deleteNotebookSubfolder(notebookId, subfolderId) {
        const parent = notebooksMapping[notebookId];
        if (!parent || !Array.isArray(parent.subfolders)) return;
        parent.subfolders = parent.subfolders.filter(s => s.id !== subfolderId);
        delete subfolderStates[`notebook_${notebookId}_${subfolderId}`];
        saveNotebooksToStorage();
        const navItem = document.querySelector(`gem-nav-list-item a[href*="/notebook/${notebookId}"]`)?.closest('gem-nav-list-item');
        if (navItem) {
            navItem.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
            renderNotebookConversations(navItem, notebookId);
        }
    }

    function renameSubfolder(parentFolderId, subfolderId, newName, isNotebook = false) {
        let parent = null;
        if (isNotebook) parent = notebooksMapping[parentFolderId];
        else parent = folders.find(f => f.id === parentFolderId);
        if (!parent || !Array.isArray(parent.subfolders)) return;
        const sub = parent.subfolders.find(s => s.id === subfolderId);
        if (!sub) return;
        sub.name = newName.trim();
        if (isNotebook) {
            saveNotebooksToStorage();
            const navItem = document.querySelector(`gem-nav-list-item a[href*="/notebook/${parentFolderId}"]`)?.closest('gem-nav-list-item');
            if (navItem) {
                navItem.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                renderNotebookConversations(navItem, parentFolderId);
            }
        } else {
            saveFolders();
            updateFolderDisplay();
        }
    }

    function showCreateSubfolderModal(parentFolderId, isNotebook = false) {
        if (!isPro()) {
            showProUpgradeModal();
            return;
        }
        let parent = null;
        if (isNotebook) {
            const nbObj = notebooksMapping[parentFolderId] || {};
            let nbName = 'Notebook';
            const aNode = document.querySelector(`gem-nav-list-item a[href*="/notebook/${parentFolderId}"]`);
            if (aNode) nbName = aNode.textContent.trim() || 'Notebook';
            parent = { ...nbObj, name: nbName };
        } else {
            parent = folders.find(f => f.id === parentFolderId);
        }
        if (!parent) return;
        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());
        const modalPalette = getModalPalette();
        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;
        modal.innerHTML = efHtml(`
          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;min-width:320px;max-width:440px;width:90%;display:flex;flex-direction:column;gap:16px;">
            <div style="font-size:1.1em;font-weight:600;">New Subfolder in "${escapeHtml(parent.name)}"</div>
            <input id="easy-folders-subfolder-name-input" type="text" placeholder="Subfolder name"
              style="${modalPalette.input}width:100%;padding:8px 12px;border-radius:8px;font-size:1em;box-sizing:border-box;" maxlength="60" />
            <div style="display:flex;gap:10px;justify-content:flex-end;">
              <button id="easy-folders-subfolder-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;">Cancel</button>
              <button id="easy-folders-subfolder-create" style="background:#4285f4;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:600;cursor:pointer;">Create</button>
            </div>
          </div>`);
        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);
        const input = modal.querySelector('#easy-folders-subfolder-name-input');
        input.focus();
        const doCreate = () => {
            const name = input.value.trim();
            if (!name) { input.style.border = '1.5px solid #e53935'; return; }
            createSubfolder(parentFolderId, name, isNotebook);
            modal.remove();
        };
        modal.querySelector('#easy-folders-subfolder-create').onclick = doCreate;
        modal.querySelector('#easy-folders-subfolder-cancel').onclick = () => modal.remove();
        input.addEventListener('keydown', e => { if (e.key === 'Enter') doCreate(); if (e.key === 'Escape') modal.remove(); });
        modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    }

    function showEditSubfolderModal(parentFolderId, subfolderId, isNotebook = false) {
        let parent = null;
        if (isNotebook) parent = notebooksMapping[parentFolderId];
        else parent = folders.find(f => f.id === parentFolderId);
        if (!parent) return;
        const sub = (parent.subfolders || []).find(s => s.id === subfolderId);
        if (!sub) return;
        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());
        const modalPalette = getModalPalette();
        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;
        modal.innerHTML = efHtml(`
          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;min-width:320px;max-width:440px;width:90%;display:flex;flex-direction:column;gap:16px;">
            <div style="font-size:1.1em;font-weight:600;">Rename Subfolder</div>
            <input id="easy-folders-subfolder-rename-input" type="text" value="${escapeHtml(sub.name)}"
              style="${modalPalette.input}width:100%;padding:8px 12px;border-radius:8px;font-size:1em;box-sizing:border-box;" maxlength="60" />
            <div style="display:flex;gap:10px;justify-content:space-between;">
              <button id="easy-folders-subfolder-delete" style="background:#e53935;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:600;cursor:pointer;">Delete</button>
              <div style="display:flex;gap:10px;">
                <button id="easy-folders-subfolder-rename-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;">Cancel</button>
                <button id="easy-folders-subfolder-rename-save" style="background:#4285f4;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:600;cursor:pointer;">Save</button>
              </div>
            </div>
          </div>`);
        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);
        const input = modal.querySelector('#easy-folders-subfolder-rename-input');
        input.focus(); input.select();
        const doSave = () => {
            const name = input.value.trim();
            if (!name) { input.style.border = '1.5px solid #e53935'; return; }
            renameSubfolder(parentFolderId, subfolderId, name, isNotebook);
            modal.remove();
        };
        modal.querySelector('#easy-folders-subfolder-rename-save').onclick = doSave;
        modal.querySelector('#easy-folders-subfolder-rename-cancel').onclick = () => modal.remove();
        modal.querySelector('#easy-folders-subfolder-delete').onclick = () => {
            const subDeleteDesc = (!isNotebook && parent.notebookId)
                ? "This deletes the subfolder only. Its chats will move back into the main folder and remain safely in your Gemini Notebook."
                : "This will also remove all conversations stored within this subfolder.";
            showDeleteConfirmationModal(sub.name, subDeleteDesc, () => {
                if (isNotebook) {
                    deleteNotebookSubfolder(parentFolderId, subfolderId);
                } else {
                    deleteSubfolder(parentFolderId, subfolderId);
                }
                modal.remove();
            });
        };
        input.addEventListener('keydown', e => { if (e.key === 'Enter') doSave(); if (e.key === 'Escape') modal.remove(); });
        modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    }

    // --- EDIT FOLDER (via modal) ---

    function editFolder(folderId) {

        showEditFolderModal(folderId);

    }



    // --- DELETE FOLDER (with confirmation) ---

    function deleteFolder(folderId) {

        const folder = folders.find(f => f.id === folderId);

        if (!folder) return;

        const desc = folder.notebookId
            ? 'This removes the linked folder from Easy Folders only. Your native Gemini Notebook and its chats remain untouched in Gemini.'
            : null;

        showDeleteConfirmationModal(folder.name, desc, () => {

            if (folder.notebookId) {
                markNotebookFolderDismissed(folder.notebookId);
            }

            folders = folders.filter(f => f.id !== folderId);

            delete folderStates[folderId]; // Also remove its state

            recordSyncTombstone('folder', folderId);

            saveFolders();

            updateFolderDisplay();

            cleanupVestigialButtons();

        });

    }



    // --- REMOVE CONVERSATION FROM FOLDER ---

    // This function removes a conversation from a folder only

    // For bidirectional deletion, use the trash button which calls deleteConversationFromRecent separately

    function removeConversationFromFolder(folderId, conversationUrl) {

        const folder = folders.find(f => f.id === folderId);

        if (!folder) return;



        const conversation = folder.conversations.find(c => normalizeConversationUrl(c.url) === normalizeConversationUrl(conversationUrl));

        if (!conversation) return;



        // Remove from folder

        folder.conversations = folder.conversations.filter(c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(conversationUrl));

        saveFolders();

        updateFolderDisplay(); cleanupVestigialButtons();

    }



    // --- EDIT CONVERSATION TITLE (via modal) ---

    function editConversationTitle(folderId, conversationUrl, isNotebook = false) {

        let folder = null;
        let conversation = null;

        if (isNotebook) {
            folder = notebooksMapping[folderId];
            if (!folder) {
                console.error('[Easy Folders] Edit failed: Notebook not found for id', folderId);
                return;
            }
            conversation = (folder.conversations || []).find(c => c.id === conversationUrl);
            if (!conversation) {
                for (const sub of (folder.subfolders || [])) {
                    conversation = (sub.conversations || []).find(c => c.id === conversationUrl);
                    if (conversation) break;
                }
            }
            if (!conversation) {
                console.error('[Easy Folders] Edit failed: Conversation not found for url', conversationUrl, 'in notebook', folderId);
            }
        } else {
            folder = folders.find(f => f.id === folderId);
            if (!folder) return;
            conversation = folder.conversations.find(c => normalizeConversationUrl(c.url) === normalizeConversationUrl(conversationUrl));
            if (!conversation) {
                for (const sub of (folder.subfolders || [])) {
                    conversation = (sub.conversations || []).find(c => normalizeConversationUrl(c.url) === normalizeConversationUrl(conversationUrl));
                    if (conversation) break;
                }
            }
        }

        if (!conversation) return;

        // Remove any existing modal to prevent stacking
        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());

        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        const modalPalette = getModalPalette();
        modal.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;
        modal.innerHTML = efHtml(`
          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 20px 24px;border-radius:12px;min-width:320px;display:flex;flex-direction:column;align-items:center;gap:18px;position:relative;">
            <button id="easy-folders-modal-pin-btn" class="${conversation.pinned ? 'pinned' : ''}" style="position:absolute;top:12px;right:12px;border:none;cursor:pointer;font-size:1.2em;padding:8px;border-radius:6px;transition:all 0.2s ease;display:flex;align-items:center;justify-content:center;width:36px; height:36px;" title="${conversation.pinned ? 'Unpin conversation' : 'Pin conversation'}">${icons.pin}</button>
            <div style="font-family:'Google Sans',sans-serif;font-size:1.2em;font-weight:600;margin-bottom:2px;">Edit Conversation</div>
            <input data-easy-modal-input="true" id="easy-folders-modal-conv-title" type="text" value="${escapeHtml(conversation.title)}" placeholder="Conversation title" style="width:90%;padding:8px 10px;border-radius:6px;${modalPalette.input}font-size:1em;text-align:center;outline:none;" autofocus />
            <div style="display:flex;gap:12px;margin-top:8px;">
              <button id="easy-folders-modal-save-conv-btn" style="background:var(--accent-color,#4285f4);color:#fff;border:none;padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;font-weight:500;">Save</button>
              <button id="easy-folders-modal-cancel-conv-btn" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;">Cancel</button>
            </div>
          </div>
        `);
        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        // Focus input
        setTimeout(() => {
            const input = document.getElementById('easy-folders-modal-conv-title');
            if (input) input.focus();
        }, 100);

        // Event listeners
        modal.querySelector('#easy-folders-modal-cancel-conv-btn').addEventListener('click', () => modal.remove());
        modal.querySelector('#easy-folders-modal-pin-btn').addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();

            conversation.pinned = !conversation.pinned;

            // Update button visual
            const pinBtn = modal.querySelector('#easy-folders-modal-pin-btn');
            if (conversation.pinned) {
                pinBtn.classList.add('pinned');
                pinBtn.title = 'Unpin conversation';
            } else {
                pinBtn.classList.remove('pinned');
                pinBtn.title = 'Pin conversation';
            }

            if (isNotebook) {
                saveNotebooksToStorage();
                const targetNav = document.querySelector(`gem-nav-list-item a[href*="/notebook/${folderId}"]`)?.closest('gem-nav-list-item');
                if (targetNav) {
                    targetNav.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                    renderNotebookConversations(targetNav, folderId);
                }
            } else {
                saveFolders();
                updateFolderDisplay(); cleanupVestigialButtons(); // Re-render to show pinned status in folder list
            }
        });

        modal.querySelector('#easy-folders-modal-save-conv-btn').addEventListener('click', () => {
            const newTitle = modal.querySelector('#easy-folders-modal-conv-title').value.trim();
            if (newTitle) {
                conversation.title = newTitle;
                if (isNotebook) {
                    saveNotebooksToStorage();
                    const targetNav = document.querySelector(`gem-nav-list-item a[href*="/notebook/${folderId}"]`)?.closest('gem-nav-list-item');
                    if (targetNav) {
                        targetNav.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                        renderNotebookConversations(targetNav, folderId);
                    }
                } else {
                    saveFolders();
                    updateFolderDisplay(); cleanupVestigialButtons();
                }
            }
            modal.remove();
        });

        modal.addEventListener('click', e => {
            if (e.target === modal) modal.remove();
        });

        // Allow Enter key to save
        modal.querySelector('#easy-folders-modal-conv-title').addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                modal.querySelector('#easy-folders-modal-save-conv-btn').click();
            }
        });
    }



    // --- DELETE CONVERSATION FROM RECENT SIDEBAR ---

    function deleteConversationFromRecent(conversationUrl, conversationTitle, folderId, subfolderId) {

        const conversationId = extractConversationId(conversationUrl);

        if (!conversationId) {

            console.log('[Easy Folders] Could not extract conversation ID from URL:', conversationUrl);

            return;

        }



        console.log(`[Easy Folders] Attempting to delete conversation "${conversationTitle}" (ID: ${conversationId}) from Recent sidebar`);



        // Wait a moment for the page to settle after folder removal

        setTimeout(() => {

            // Find the conversation element in the sidebar

            const sidebarSelectors = [

                '.chat-history',

                '.chat-history-list',

                '[data-test-id="all-conversations"]',

                '.conversations-container',

                '.conversation-items-container',

                '[data-test-id="overflow-container"]',

                '.sidebar',

                '.conversation-list'

            ];



            let sidebarContainer = null;

            for (const selector of sidebarSelectors) {

                sidebarContainer = document.querySelector(selector);

                if (sidebarContainer) {

                    console.log(`[Easy Folders] Found sidebar container with selector: ${selector}`);

                    break;

                }

            }



            if (!sidebarContainer) {

                console.log('[Easy Folders] No sidebar container found for deletion');

                return;

            }



            // Find the conversation element by its ID

            const conversationSelectors = [

                '[data-test-id="conversation"]',

                '.conversation',

                '[role="button"]',

                'div[jslog*="BardVeMetadataKey"]',

                'a[href*="/app/"]',

                'a[href*="/c/"]',

                '[data-test-id="conversation-item"]',

                'div[jslog*="c_"]'

            ];



            let targetElement = null;

            console.log(`[Easy Folders] Looking for conversation with ID: ${conversationId}`);



            for (const selector of conversationSelectors) {

                const elements = sidebarContainer.querySelectorAll(selector);

                console.log(`[Easy Folders] Found ${elements.length} elements with selector: ${selector}`);



                for (const element of elements) {

                    // Check jslog for conversation ID

                    const jslog = element.getAttribute('jslog');

                    if (jslog) {

                        const patterns = [

                            /BardVeMetadataKey:\[[^\]]*\["c_([^"]+)"[^\]]*\]/,

                            /"c_([^"]+)"/,

                            /c_([a-f0-9]+)/

                        ];



                        for (const pattern of patterns) {

                            const match = jslog.match(pattern);

                            if (match && match[1] === conversationId) {

                                targetElement = element;

                                console.log(`[Easy Folders] Found conversation element by jslog pattern: ${pattern}`);

                                break;

                            }

                        }

                    }



                    // Also check href

                    if (!targetElement && element.href) {

                        const hrefMatch = element.href.match(/\/c\/([^\/\?#]+)/);

                        if (hrefMatch && hrefMatch[1] === conversationId) {

                            targetElement = element;

                            console.log(`[Easy Folders] Found conversation element by href: ${element.href}`);

                            break;

                        }

                    }



                    if (targetElement) break;

                }

                if (targetElement) break;

            }



            if (!targetElement) {

                console.log(`[Easy Folders] Could not find conversation element for ID: ${conversationId}`);

                console.log(`[Easy Folders] Available conversations in sidebar:`);

                const allConversations = sidebarContainer.querySelectorAll('[jslog*="c_"]');

                allConversations.forEach((conv, index) => {

                    const jslog = conv.getAttribute('jslog');

                    const href = conv.href;

                    console.log(`[Easy Folders] Conversation ${index + 1}: jslog="${jslog}", href="${href}"`);

                });

                return;

            }



            // Step 1: Find and click the 3-dots menu (ellipsis) button for this conversation

            const ellipsisSelectors = [

                'button[aria-label*="More"]',

                'button[title*="More"]',

                'button[data-test-id*="more"]',

                'button[jslog*="more"]',

                'button[jslog*="More"]',

                '.more-button',

                '[role="button"][aria-label*="More"]',

                'button svg[aria-label*="More"]',

                'button svg[title*="More"]',

                'button[aria-label*="menu"]',

                'button[title*="menu"]',

                'button[jslog*="menu"]',

                'button[jslog*="Menu"]'

            ];



            let ellipsisButton = null;



            // Look for ellipsis button within the conversation element or its parent

            for (const selector of ellipsisSelectors) {

                ellipsisButton = targetElement.querySelector(selector) ||

                    targetElement.closest('[role="button"]')?.querySelector(selector) ||

                    targetElement.parentElement?.querySelector(selector);

                if (ellipsisButton) break;

            }



            // If not found, look for ellipsis buttons in the entire sidebar

            if (!ellipsisButton) {

                for (const selector of ellipsisSelectors) {

                    const buttons = sidebarContainer.querySelectorAll(selector);

                    for (const button of buttons) {

                        // Check if this button is associated with our conversation

                        const buttonParent = button.closest('[role="button"]') || button.parentElement;

                        if (buttonParent && (buttonParent === targetElement || buttonParent.contains(targetElement))) {

                            ellipsisButton = button;

                            break;

                        }

                    }

                    if (ellipsisButton) break;

                }

            }



            // If still not found, try to find by proximity (buttons near the conversation)

            if (!ellipsisButton) {

                const conversationRect = targetElement.getBoundingClientRect();

                const allButtons = sidebarContainer.querySelectorAll('button');



                for (const button of allButtons) {

                    const buttonRect = button.getBoundingClientRect();

                    // Check if button is near the conversation element

                    if (Math.abs(buttonRect.top - conversationRect.top) < 50 &&

                        Math.abs(buttonRect.left - conversationRect.left) < 200) {

                        // Check if it looks like a menu/ellipsis button

                        const buttonText = button.textContent?.toLowerCase() || '';

                        const buttonTitle = button.title?.toLowerCase() || '';

                        const buttonAriaLabel = button.getAttribute('aria-label')?.toLowerCase() || '';

                        const buttonInnerHTML = button.innerHTML?.toLowerCase() || '';



                        if (buttonText.includes('more') || buttonTitle.includes('more') ||

                            buttonAriaLabel.includes('more') || buttonInnerHTML.includes('more') ||

                            buttonText.includes('menu') || buttonTitle.includes('menu') ||

                            buttonAriaLabel.includes('menu') || buttonInnerHTML.includes('menu') ||

                            buttonInnerHTML.includes('⋮') || buttonInnerHTML.includes('...')) {

                            ellipsisButton = button;

                            break;

                        }

                    }

                }

            }



            if (!ellipsisButton) {

                console.log(`[Easy Folders] Could not find ellipsis button for conversation: ${conversationTitle}`);

                showTemporaryMessage(`⚠️ Could not find menu button for "${conversationTitle}"`);

                return;

            }



            console.log(`[Easy Folders] Found ellipsis button, clicking to open menu for conversation: ${conversationTitle}`);

            ellipsisButton.click();



            // Step 2: Wait for the menu to appear and click the Delete option

            setTimeout(() => {

                // Look for the delete button in the menu

                const deleteButtonSelectors = [

                    'button[data-test-id="delete-button"]',

                    '.mat-mdc-menu-item[data-test-id="delete-button"]',

                    'button[jslog*="delete"]',

                    'button[jslog*="Delete"]',

                    'button[aria-label*="Delete"]',

                    'button[title*="Delete"]',

                    'button[role="menuitem"]'

                ];



                let deleteButton = null;

                for (const selector of deleteButtonSelectors) {

                    deleteButton = document.querySelector(selector);

                    if (deleteButton) break;

                }



                if (!deleteButton) {

                    const candidateButtons = Array.from(document.querySelectorAll('button, .mat-mdc-menu-item, [role="menuitem"], .menu-item'));

                    deleteButton = candidateButtons.find(btn => btn.textContent?.trim().toLowerCase() === 'delete');

                }



                if (deleteButton) {

                    console.log(`[Easy Folders] Found delete button in menu, clicking to delete conversation: ${conversationTitle}`);

                    deleteButton.click();



                    // Step 3: Wait for the confirmation dialog and click Delete

                    setTimeout(() => {

                        // Try to find the delete button in the confirmation dialog

                        const allButtons = document.querySelectorAll('button');

                        let confirmDeleteButton = null;



                        for (const button of allButtons) {

                            const buttonText = button.textContent?.trim() || '';

                            // The dialog button might say "Delete" or "Delete conversation"

                            if (buttonText.toLowerCase().includes('delete') && button.offsetParent !== null) {

                                confirmDeleteButton = button;

                                break;

                            }

                        }



                        if (confirmDeleteButton) {

                            console.log(`[Easy Folders] Found confirmation delete button, waiting for user confirmation for: ${conversationTitle}`);

                            // confirmDeleteButton.click(); // Removed this line to allow manual confirmation

                            showTemporaryMessage(`🗑️ Please confirm deletion of "${conversationTitle}" in Gemini's dialog.`);

                            confirmDeleteButton.addEventListener('click', () => {
                                if (folderId) {
                                    if (subfolderId) {
                                        const parent = folders.find(f => f.id === folderId);
                                        const sub = parent && (parent.subfolders || []).find(s => s.id === subfolderId);
                                        if (sub) {
                                            sub.conversations = sub.conversations.filter(c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(conversationUrl));
                                            saveFolders();
                                            updateFolderDisplay(); cleanupVestigialButtons();
                                        }
                                    } else {
                                        removeConversationFromFolder(folderId, conversationUrl);
                                    }
                                }
                            });

                        } else {

                            console.log(`[Easy Folders] Could not find confirmation delete button for: ${conversationTitle}`);

                            showTemporaryMessage(`⚠️ Could not find confirmation dialog for "${conversationTitle}"`);

                        }

                    }, 500); // Wait 500ms for confirmation dialog to appear

                } else {

                    console.log(`[Easy Folders] Could not find delete button in menu for: ${conversationTitle}`);

                    showTemporaryMessage(`⚠️ Could not find delete option in menu for "${conversationTitle}"`);

                }

            }, 300); // Wait 300ms for menu to appear

        }, 100); // Wait 100ms for page to settle

    }



    // --- OPEN GEM AND START NEW CONVERSATION ---

    function openGemAndStartNewConversation(gemId, folderId) {

        if (!gemId) {

            console.error('No gem ID provided for new conversation.');

            return;

        }



        const folder = folders.find(f => f.id === folderId);

        const folderName = folder ? folder.name : 'Unknown Folder';



        showTemporaryMessage(`Opening gem... New conversations will be auto-added to "${folderName}"`);

        // Capture baseline top Recent title before navigation and persist pending capture across navigation

        try { /* ignore */ 

            const baseline = getTopRecentTitle();

            const pending = { gemId, folderId, baselineTopTitle: baseline, createdAt: Date.now() };

            setPendingGemState(pending);

            console.log('[Easy Folders] Pending gem capture set with baseline:', pending);

        } catch (e) {

            console.warn('[Easy Folders] Failed to set pending gem baseline:', e);

        }



        // Navigate to the gem page to start a new conversation

        const gemUrl = `https://gemini.google.com/gem/${gemId}`;

        window.location.href = gemUrl;

    }



    // --- DRAG AND DROP WITH CUSTOM CLICK-AND-HOLD ---

    // This custom drag system allows for finer control than native HTML5 drag and drop,

    // especially for short drags and click-and-hold actions.



    function handleMouseDown(event) {

        // Only respond to left mouse button

        if (event.button !== 0) return;



        // Ignore clicks on action buttons or inputs within the folders list

        // But allow conversation links to proceed for drag handling

        const clickedElement = event.target.closest('button, input, svg, path');

        const isConversationLink = event.target.closest('.conversation-link');

        const isActionButton = event.target.closest('.folder-toggle-btn, .subfolder-toggle-btn, .folder-menu-btn, .subfolder-menu-btn, .conversation-menu-btn');

        const isFolderHeader = event.target.closest('.folder-header');

        const simpleHeaderClick = isFolderHeader && !event.target.closest('.folder-toggle-btn') && !event.target.closest('.folder-actions');



        if (clickedElement || isActionButton) {

            return; // Don't handle drag for buttons or action elements

        }



        // Determine if it's a conversation or folder item

        const conversationItem = event.target.closest('.conversation-item');

        const folderItem = event.target.closest('.folder-item');



        let targetElement = null;



        if (conversationItem) {

            // For conversations, ensure its parent folder is expanded (skip for notebook conversations)

            const parentFolderEl = conversationItem.closest('.folder-item');

            if (parentFolderEl) {

                const parentFolderId = parentFolderEl.dataset.folderId;

                if (folderStates[parentFolderId] !== true) {

                    // If folder is collapsed, clicking conversation should not initiate drag

                    return;

                }

            }

            targetElement = conversationItem;

        } else if (folderItem) {

            const isExpanded = folderStates[folderItem.dataset.folderId] === true;



            // If it's a simple click on the header of an expanded folder, do nothing.

            if (simpleHeaderClick && isExpanded) {

                return;

            }



            // For folders, ensure it's not expanded (expanded folders cannot be dragged for reordering)

            if (isExpanded) {

                return;

            }

            targetElement = folderItem;

        } else {

            // Not a draggable item

            return;

        }



        // For conversation links, don't prevent default immediately - allow drag timer to determine

        // if this is a drag operation or a normal click

        if (!isConversationLink && !simpleHeaderClick) {

            event.preventDefault();

            event.stopPropagation();

        }



        mouseDownTarget = targetElement;

        mouseDownTime = Date.now();

        mouseDownPos = { x: event.clientX, y: event.clientY };

        dragStarted = false; // Reset drag state

        pendingHeaderDrag = simpleHeaderClick;



        if (!simpleHeaderClick) {

            // Do not start hold-to-drag from conversation links.
            // For links, only movement should start drag so normal clicks reliably open.
            if (!isConversationLink) {
                dragTimer = setTimeout(() => {

                    if (mouseDownTarget && !dragStarted) {

                        initiateDrag(mouseDownTarget);

                    }

                }, 100);
            }

        }

    }



    function handleMouseMove(event) {

        if (mouseDownTarget && !dragStarted) {

            // Calculate distance moved from initial mousedown position

            const moveDistance = Math.sqrt(

                Math.pow(event.clientX - mouseDownPos.x, 2) +

                Math.pow(event.clientY - mouseDownPos.y, 2)

            );



            // If mouse moves more than 5 pixels (a small threshold), start drag immediately

            if (moveDistance > 5) {

                clearTimeout(dragTimer); // Cancel the click-and-hold timer

                initiateDrag(mouseDownTarget); // Start drag based on movement

            }

        }



        // If a drag is actively in progress, update mouse Y for auto-scrolling and visual feedback

        if (dragStarted && draggedData) {

            window.currentMouseY = event.clientY;

            // Move the ghost element with the cursor
            if (dragGhostElement) {
                dragGhostElement.style.left = (event.clientX - dragGhostOffsetX) + 'px';
                dragGhostElement.style.top = (event.clientY - dragGhostOffsetY) + 'px';
            }

            handleDragOver({

                preventDefault: () => { },

                clientX: event.clientX,

                clientY: event.clientY,

                target: event.target,

                dataTransfer: { dropEffect: 'move' }

            });

        }

    }



    function handleMouseUp(event) {

        // Store reference to check if this was a conversation link click

        const wasConversationLinkClick = mouseDownTarget &&

            mouseDownTarget.querySelector('.conversation-link') &&

            (event.target.closest('.conversation-link') ||

                mouseDownTarget.contains(event.target.closest('.conversation-link')));



        // Clear any pending drag initiation timer immediately

        if (dragTimer) {

            clearTimeout(dragTimer);

            dragTimer = null;

        }



        // If no drag started from our system, or if it's on an ignored element, exit early but clean up

        if (!dragStarted && !mouseDownTarget) {

            clearAllDragFeedback(); // Ensure cleanup even if no drag was initiated

            return;

        }



        // If a drag was started, trigger the drop logic

        if (dragStarted && draggedData) {

            handleDrop(event); // Pass the original mouseup event

        } else if (mouseDownTarget && wasConversationLinkClick && !dragStarted) {

            // This was a click on a conversation link that didn't result in a drag

            // Simulate a click on the conversation link to navigate

            const conversationLink = mouseDownTarget.querySelector('.conversation-link');

            if (conversationLink) {

                // Small delay to ensure drag state is clean

                setTimeout(() => {

                    if (conversationLink && conversationLink.href) {

                        const url = conversationLink.href;

                        // To avoid full page reload, try to find a native Gemini link in the DOM and click it instead
                        const convIdMatch = url.match(/\/app\/([a-f0-9]+)/) || url.match(/\/c\/([a-f0-9]+)/);
                        let clickedNative = false;

                        if (convIdMatch) {
                            const convId = convIdMatch[1];
                            const nativeLinks = document.querySelectorAll(`a[href*="/app/${convId}"], a[href*="/c/${convId}"]`);
                            for (const link of nativeLinks) {
                                if (!link.closest('#easy-folders-container') && link.closest('gem-nav-list-item')) {
                                    link.click();
                                    clickedNative = true;
                                    break;
                                }
                            }
                        }

                        if (!clickedNative) {
                            // If exact link is not found in DOM, try HTML5 History API to trigger SPA navigation
                            window.history.pushState(null, '', url);
                            window.dispatchEvent(new Event('popstate'));
                        }

                    }

                }, 10);

            }

        }



        // Always reset drag state for the next operation

        resetDragState();

    }



    // Initiates the visual and data aspects of a drag operation

    function initiateDrag(targetElement) {

        // Prevent re-initiation if already dragging or invalid target

        if (dragStarted || !targetElement || draggedElement) {

            return false;

        }



        // Clear any previous visual feedback from prior drag attempts

        clearAllDragFeedback();



        draggedElement = targetElement;

        dragStarted = true;
        pendingHeaderDrag = false;



        // Clear any pending drag timer since we're starting drag now

        if (dragTimer) {

            clearTimeout(dragTimer);

            dragTimer = null;

        }



        // If this was initiated from a conversation link click, prevent the default link behavior

        const conversationLink = targetElement.querySelector('.conversation-link');

        if (conversationLink) {

            // Temporarily disable the link to prevent navigation during drag

            conversationLink.style.pointerEvents = 'none';

        }



        const isConversation = targetElement.classList.contains('conversation-item');
        const isFolder = targetElement.classList.contains('folder-item');

        if (isConversation) {
            const conversationUrl = targetElement.dataset.conversationUrl;
            const title = targetElement.querySelector('.conversation-link').textContent.trim();
            const parentFolderEl = targetElement.closest('.folder-item');
            const parentFolderId = parentFolderEl ? parentFolderEl.dataset.folderId : null;
            const notebookId = targetElement.dataset.notebookId;

            let sourceFolder = null;
            let conversationDetails = null;
            let sourceSubfolder = null;
            let isNotebookContext = false;

            if (notebookId) {
                isNotebookContext = true;
                sourceFolder = notebooksMapping[notebookId];
                if (sourceFolder) {
                    conversationDetails = (sourceFolder.conversations || []).find(c => c.id === conversationUrl);
                    if (!conversationDetails) {
                        for (const sf of (sourceFolder.subfolders || [])) {
                            conversationDetails = (sf.conversations || []).find(c => c.id === conversationUrl);
                            if (conversationDetails) { sourceSubfolder = sf; break; }
                        }
                    }
                }
            } else {
                sourceFolder = folders.find(f => f.id === parentFolderId);
                // Look in top-level conversations first, then subfolders
                conversationDetails = sourceFolder?.conversations.find(c =>
                    normalizeConversationUrl(c.url) === normalizeConversationUrl(conversationUrl)
                );
                if (!conversationDetails && sourceFolder) {
                    for (const sf of (sourceFolder.subfolders || [])) {
                        conversationDetails = sf.conversations.find(c =>
                            normalizeConversationUrl(c.url) === normalizeConversationUrl(conversationUrl)
                        );
                        if (conversationDetails) { sourceSubfolder = sf; break; }
                    }
                }
            }



            if (!sourceFolder || !conversationDetails) {

                dragStarted = false; // Cannot drag if source info is missing

                draggedElement = null;

                return false;

            }



            // Check if it's a gem-linked conversation

            const isGemLinked = conversationDetails.autoAdded && conversationDetails.gemConversationId;



            draggedData = {
                type: 'conversation',
                url: conversationUrl,
                title: title,
                sourceFolder: sourceFolder,
                sourceSubfolder: sourceSubfolder,
                isGemLinked: isGemLinked,
                isPinned: conversationDetails.pinned === true,
                conversationDetails: conversationDetails,
                isNotebookContext: isNotebookContext,
                notebookId: notebookId
            };



            // Make source item translucent
            targetElement.classList.add('dragging');
            targetElement.style.opacity = '0.35';
            targetElement.style.pointerEvents = 'none';



        } else if (isFolder) {

            const folderId = targetElement.dataset.folderId;

            const folder = folders.find(f => f.id === folderId);



            if (!folder) {

                dragStarted = false;

                draggedElement = null;

                return false;

            }



            draggedData = {

                type: 'folder',

                folderId: folderId,

                folder: folder,

                originalIndex: folders.findIndex(f => f.id === folderId)

            };



            // Apply dragging visual feedback to the folder item

            targetElement.classList.add('dragging');

            targetElement.style.opacity = '0.7';

            targetElement.style.transform = 'translateY(-8px) scale(1.02)';

            targetElement.style.zIndex = '1000';

            targetElement.style.boxShadow = '0 12px 24px rgba(66, 133, 244, 0.4)';

            targetElement.style.background = hexToRgba(folder.color || '#4285f4', 0.15); // Preserve folder color

            targetElement.style.border = '2px solid #4285f4';

            targetElement.style.pointerEvents = 'none'; // Prevent interaction during drag

        } else {

            // Not a draggable element

            dragStarted = false;

            draggedElement = null;

            return false;

        }



        // Create ghost element that follows the cursor
        const rect = draggedElement.getBoundingClientRect();
        dragGhostOffsetX = mouseDownPos.x - rect.left;
        dragGhostOffsetY = mouseDownPos.y - rect.top;

        dragGhostElement = draggedElement.cloneNode(true);
        dragGhostElement.id = 'easy-folders-drag-ghost';
        dragGhostElement.style.cssText = `
            position: fixed;
            left: ${rect.left}px;
            top: ${rect.top}px;
            width: ${rect.width}px;
            pointer-events: none;
            opacity: 0.92;
            z-index: 2147483647;
            border-radius: 8px;
            box-shadow: 0 8px 24px rgba(66,133,244,0.45);
            border: 2px solid #4285f4;
            background: rgba(66,133,244,0.18);
            transform: scale(1.03);
            transition: box-shadow 0.1s ease;
        `;
        document.body.appendChild(dragGhostElement);

        startAutoScroll();
        return true;

    }



    // Starts interval for auto-scrolling folder list if mouse is near edges

    function startAutoScroll() {

        if (autoScrollInterval) {

            clearInterval(autoScrollInterval);

        }



        autoScrollInterval = setInterval(() => {

            if (!draggedData || !folderList || window.currentMouseY === undefined) return;



            const rect = folderList.getBoundingClientRect();

            const mouseY = window.currentMouseY;



            const scrollThreshold = 40; // pixels from edge to trigger scroll

            const scrollSpeed = 8; // pixels per interval



            if (mouseY >= rect.top && mouseY <= rect.bottom) {

                const distanceFromTop = mouseY - rect.top;

                const distanceFromBottom = rect.bottom - mouseY;



                if (distanceFromTop < scrollThreshold && folderList.scrollTop > 0) {

                    // Near top - scroll up

                    folderList.scrollTop = Math.max(0, folderList.scrollTop - scrollSpeed);

                } else if (distanceFromBottom < scrollThreshold) {

                    // Near bottom - scroll down

                    const maxScroll = folderList.scrollHeight - folderList.clientHeight;

                    if (folderList.scrollTop < maxScroll) {

                        folderList.scrollTop = Math.min(maxScroll, folderList.scrollTop + scrollSpeed);

                    }

                }

            }

        }, 50); // Check every 50ms for smooth scrolling

    }



    // Stops the auto-scroll interval

    function stopAutoScroll() {

        if (autoScrollInterval) {

            clearInterval(autoScrollInterval);

            autoScrollInterval = null;

        }

    }



    // Handles visual feedback when dragging over potential drop targets

    function handleDragOver(event) {

        if (!draggedData && !event.dataTransfer) return;



        event.preventDefault(); // Allow drop

        if (event.dataTransfer) {

            event.dataTransfer.dropEffect = 'move'; // Set drop effect for visual indication

        }

        window.currentMouseY = event.clientY; // Update mouse position for auto-scroll



        clearAllDragFeedback(); // Clear previous drop zones



        // Handle sidebar conversation drags (from HTML5 drag and drop)

        if (event.dataTransfer && !draggedData) {

            try { /* ignore */ 

                const data = event.dataTransfer.getData('text/plain');

                if (data) {

                    const dragData = JSON.parse(data);

                    if (dragData.type === 'sidebar-conversation') {

                        // For sidebar conversations, only allow dropping on folders

                        const elementUnderMouse = document.elementFromPoint(event.clientX, event.clientY);

                        const targetFolder = elementUnderMouse ? elementUnderMouse.closest('.folder-item') : null;



                        if (targetFolder) {

                            targetFolder.classList.add('drag-over');

                        }

                        return;

                    }

                }

            } catch (e) {

                // Not our drag data, continue with normal processing

            }

        }



        // Handle custom drag system (existing logic)

        if (!draggedData) return;



        // Temporarily hide the dragged element AND ghost to get accurate elementFromPoint

        let draggedElementVisibility = null;

        if (draggedElement) {

            draggedElementVisibility = draggedElement.style.visibility;

            draggedElement.style.visibility = 'hidden';

        }

        if (dragGhostElement) dragGhostElement.style.display = 'none';

        const elementUnderMouse = document.elementFromPoint(event.clientX, event.clientY);

        // Restore visibility
        if (draggedElement) {

            draggedElement.style.visibility = draggedElementVisibility;

        }

        if (dragGhostElement) dragGhostElement.style.display = '';

        let targetConversation = elementUnderMouse ? elementUnderMouse.closest('.conversation-item') : null;

        let targetFolder = elementUnderMouse ? elementUnderMouse.closest('.folder-item') : null;



        // DRAG CONVERSATION LOGIC

        if (draggedData.type === 'conversation') {

            const draggedIsPinned = draggedData.isPinned;



            if (targetConversation && targetConversation !== draggedElement) {

                const targetNotebookId = targetConversation.dataset.notebookId;

                if (draggedData.isNotebookContext && targetNotebookId === draggedData.notebookId) {

                    const rect = targetConversation.getBoundingClientRect();

                    const midY = rect.top + rect.height / 2;

                    if (event.clientY < midY) {

                        targetConversation.classList.add('drop-above');

                    } else {

                        targetConversation.classList.add('drop-below');

                    }

                } else {

                    const targetFolderId = targetConversation.closest('.folder-item')?.dataset?.folderId;

                    const targetConvUrl = targetConversation.dataset.conversationUrl;

                    const targetFolderObj = folders.find(f => f.id === targetFolderId);

                    const targetConvDetails = targetFolderObj?.conversations.find(c => normalizeConversationUrl(c.url) === normalizeConversationUrl(targetConvUrl));

                    const targetIsPinned = targetConvDetails ? targetConvDetails.pinned === true : false;



                    // Only allow reordering between conversations of the same pinning status within the same folder

                    if (draggedData.sourceFolder.id === targetFolderId && draggedIsPinned === targetIsPinned) {

                        const rect = targetConversation.getBoundingClientRect();

                        const midY = rect.top + rect.height / 2;



                        if (event.clientY < midY) {

                            targetConversation.classList.add('drop-above');

                        } else {

                            targetConversation.classList.add('drop-below');

                        }

                    }

                }

            } else {

                // Check subfolder target first
                const targetSubfolder = elementUnderMouse ? elementUnderMouse.closest('.subfolder-item') : null;

                if (targetSubfolder) {
                    targetSubfolder.classList.add('drag-over');
                } else if (
                    targetFolder &&
                    !targetConversation &&
                    (
                        draggedData.sourceSubfolder ||
                        draggedData.sourceFolder.id !== targetFolder.dataset.folderId
                    )
                ) {

                    // Allow dropping conversations into other folders
                    targetFolder.classList.add('drag-over');

                } else if (!targetConversation && !targetFolder && draggedData.sourceFolder) {

                    // Top/bottom edge-of-list drop
                    const folderListRect = folderList.getBoundingClientRect();
                    const relativeY = event.clientY - folderListRect.top;
                    const folderListHeight = folderListRect.height;
                    if (folderList.contains(elementUnderMouse)) {
                        if (relativeY < 20) {
                            const firstFolder = folderList.querySelector('.folder-item:not(.dragging)');
                            if (firstFolder) firstFolder.classList.add('drop-above');
                        } else if (relativeY > folderListHeight - 20) {
                            const lastFolder = folderList.querySelector('.folder-item:last-child:not(.dragging)');
                            if (lastFolder) lastFolder.classList.add('drop-below');
                        }
                    }

                }

            }



        }

        // DRAG FOLDER LOGIC

        else if (draggedData.type === 'folder') {

            if (targetFolder && targetFolder !== draggedElement) {

                const rect = targetFolder.getBoundingClientRect();

                const midY = rect.top + rect.height / 2;



                if (event.clientY < midY) {

                    targetFolder.classList.add('drop-above');

                } else {

                    targetFolder.classList.add('drop-below');

                }

            } else if (!targetFolder && !targetConversation) {

                // Handle dropping outside any specific folder but within the list container

                const folderListRect = folderList.getBoundingClientRect();

                const dropY = event.clientY;

                const relativeY = dropY - folderListRect.top;

                const folderListHeight = folderListRect.height;



                if (folderList.contains(elementUnderMouse)) {

                    if (relativeY < 20) { // Near top

                        const firstFolder = folderList.querySelector('.folder-item:not(.dragging)');

                        if (firstFolder) {

                            firstFolder.classList.add('drop-above');

                        }

                    } else if (relativeY > folderListHeight - 20) { // Near bottom

                        const lastFolder = folderList.querySelector('.folder-item:last-child:not(.dragging)');

                        if (lastFolder) {

                            lastFolder.classList.add('drop-below');

                        }

                    }

                }

            }

        }

    }



    // Handles the actual data transfer and DOM manipulation on drop

    function handleDrop(event) {

        event.preventDefault();

        event.stopPropagation();



        stopAutoScroll(); // Stop auto-scrolling immediately



        // Handle sidebar conversation drops (HTML5 drag and drop)

        if (event.dataTransfer) {

            try { /* ignore */ 

                const data = event.dataTransfer.getData('text/plain');

                if (data) {

                    const dragData = JSON.parse(data);

                    if (dragData.type === 'sidebar-conversation' || dragData.type === 'conversation') {

                        const elementUnderMouse = document.elementFromPoint(event.clientX, event.clientY);

                        // Check if dropped onto a subfolder
                        const targetSubfolderItem = elementUnderMouse ? elementUnderMouse.closest('.subfolder-item') : null;
                        const targetFolderItem = !targetSubfolderItem && elementUnderMouse ? elementUnderMouse.closest('.folder-item') : null;
                        const targetNotebookNav = (!targetSubfolderItem && !targetFolderItem && elementUnderMouse) ? elementUnderMouse.closest('gem-nav-list-item') : null;
                        const isNotebookDrop = targetNotebookNav && targetNotebookNav.querySelector('a[href*="/notebook/"]');

                        if (targetSubfolderItem) {
                            const subfolderId = targetSubfolderItem.dataset.subfolderId;
                            const notebookId = targetSubfolderItem.dataset.notebookId;
                            if (notebookId) {
                                const nbObj = notebooksMapping[notebookId];
                                const sub = nbObj && (nbObj.subfolders || []).find(s => s.id === subfolderId);
                                if (sub) {
                                    const convId = extractConversationId(dragData.url);
                                    if (convId) {
                                        const alreadyIn = sub.conversations.some(c => c.id === convId);
                                        if (alreadyIn) {
                                            showTemporaryMessage(`ℹ️ "${dragData.title}" is already in "${sub.name}".`);
                                        } else {
                                            sub.conversations.push({ id: convId, title: dragData.title });
                                            notebookStates[notebookId] = true;
                                            subfolderStates[`notebook_${notebookId}_${sub.id}`] = true;
                                            saveNotebooksToStorage();
                                            const targetNav = targetSubfolderItem.closest('gem-nav-list-item');
                                            if (targetNav) {
                                                targetNav.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                                                renderNotebookConversations(targetNav, notebookId);
                                            }
                                            showTemporaryMessage(`✅ Added "${dragData.title}" to "${sub.name}".`);
                                        }
                                    }
                                }
                            } else {
                                const parentFolderId = targetSubfolderItem.dataset.parentFolderId;
                                const parentFolder = folders.find(f => f.id === parentFolderId);
                                const sub = parentFolder && (parentFolder.subfolders || []).find(s => s.id === subfolderId);

                                if (sub) {
                                    const alreadyIn = sub.conversations.some(c =>
                                        normalizeConversationUrl(c.url) === normalizeConversationUrl(dragData.url)
                                    );
                                    if (alreadyIn) {
                                        showTemporaryMessage(`ℹ️ "${dragData.title}" is already in "${sub.name}".`);
                                    } else {
                                        const addedConv = { url: dragData.url, title: dragData.title, addedAt: new Date().toISOString(), source: 'subfolder-drag' };
                                        sub.conversations.push(addedConv);
                                        if (parentFolder.notebookId) clearIgnoredConversationOnFolder(parentFolder, addedConv);
                                        folderStates[parentFolderId] = true;
                                        folderStates[subfolderId] = true;
                                        saveFolders();
                                        updateFolderDisplay(); cleanupVestigialButtons();
                                        if (parentFolder.notebookId) {
                                            maybeAutoMoveConvToNativeNotebook(parentFolder, addedConv, null, sub.name);
                                        } else {
                                            showTemporaryMessage(`✅ Added "${dragData.title}" to "${sub.name}".`);
                                        }
                                    }
                                }
                            }
                        } else if (isNotebookDrop) {
                            const ahref = targetNotebookNav.querySelector('a').href;
                            const nbMatch = ahref.match(/\/notebook\/([^\/]+)/);
                            if (nbMatch) {
                                const notebookId = nbMatch[1];
                                const nbTitle1 = getCleanSidebarNotebookTitle(targetNotebookNav) || 'Notebook';
                                const nbFolder = ensureLinkedNotebookFolder(notebookId, nbTitle1);
                                if (nbFolder) {
                                    const addedConv = { url: dragData.url, title: dragData.title, addedAt: new Date().toISOString(), source: 'notebook-drag' };
                                    upsertConversationIntoNotebookFolder(nbFolder, addedConv, null);
                                    saveFolders();
                                    updateFolderDisplay(); cleanupVestigialButtons();
                                    maybeAutoMoveConvToNativeNotebook(nbFolder, addedConv, null, null);
                                }
                            }
                        } else if (targetFolderItem) {

                            const targetFolderId = targetFolderItem.dataset.folderId;

                            const targetFolder = folders.find(f => f.id === targetFolderId);



                            if (targetFolder) {

                                // Check if conversation already exists in target folder

                                const existingInTarget = targetFolder.conversations.some(c =>

                                    normalizeConversationUrl(c.url) === normalizeConversationUrl(dragData.url)

                                );



                                if (existingInTarget) {

                                    showTemporaryMessage(`ℹ️ "${dragData.title}" is already in "${targetFolder.name}".`);

                                } else {

                                    // Add conversation to folder

                                    const conversationToAdd = {

                                        url: dragData.url,

                                        title: dragData.title,

                                        addedAt: new Date().toISOString(),

                                        source: 'sidebar-drag'

                                    };



                                    targetFolder.conversations.push(conversationToAdd);
                                    if (targetFolder.notebookId) clearIgnoredConversationOnFolder(targetFolder, conversationToAdd);

                                    targetFolder.sortOption = 'manual';

                                    saveFolders();

                                    updateFolderDisplay(); cleanupVestigialButtons();

                                    if (targetFolder.notebookId) {
                                        maybeAutoMoveConvToNativeNotebook(targetFolder, conversationToAdd, null, null);
                                    } else {
                                        showTemporaryMessage(`✅ Added "${dragData.title}" to "${targetFolder.name}".`);
                                    }

                                }

                            }

                        }

                        clearAllDragFeedback();

                        resetDragState(); // Ensure complete cleanup

                        return;

                    }

                }

            } catch (e) {

                // Not our drag data, fall through to existing logic

            }

        }



        // Handle custom drag system (existing logic)

        if (!draggedData) {

            resetDragState(); // Ensure state is clean

            return;

        }



        // Get the exact element under the mouse for the drop target

        // Temporarily hide dragged element AND ghost to get accurate elementFromPoint

        let draggedElementVisibility = null;

        if (draggedElement) {

            draggedElementVisibility = draggedElement.style.visibility;

            draggedElement.style.visibility = 'hidden';

        }

        if (dragGhostElement) dragGhostElement.style.display = 'none';

        const elementUnderMouse = document.elementFromPoint(event.clientX, event.clientY);

        if (draggedElement) {

            draggedElement.style.visibility = draggedElementVisibility;

        }

        if (dragGhostElement) dragGhostElement.style.display = '';



        let targetConversationItem = elementUnderMouse ? elementUnderMouse.closest('.conversation-item') : null;

        let targetFolderItem = elementUnderMouse ? elementUnderMouse.closest('.folder-item') : null;

        // Check if dropped on a subfolder (custom drag path)
        const targetSubfolderItem = elementUnderMouse ? elementUnderMouse.closest('.subfolder-item') : null;

        const targetNotebookNav = (!targetSubfolderItem && !targetFolderItem && elementUnderMouse) ? elementUnderMouse.closest('gem-nav-list-item') : null;
        const isNotebookDrop = targetNotebookNav && targetNotebookNav.querySelector('a[href*="/notebook/"]');

        if (targetSubfolderItem && draggedData && draggedData.type === 'conversation') {
            const subfolderId = targetSubfolderItem.dataset.subfolderId;
            const notebookId = targetSubfolderItem.dataset.notebookId;

            if (notebookId) {
                const nbObj = notebooksMapping[notebookId];
                const targetSub = nbObj && (nbObj.subfolders || []).find(s => s.id === subfolderId);
                if (targetSub) {
                    const convId = getDraggedConversationId(draggedData);
                    if (convId) {
                        const alreadyIn = targetSub.conversations.some(c => c.id === convId);
                        if (alreadyIn) {
                            showTemporaryMessage(`ℹ️ "${draggedData.title}" is already in "${targetSub.name}".`);
                        } else {
                            if (draggedData.sourceSubfolder) {
                                draggedData.sourceSubfolder.conversations = draggedData.sourceSubfolder.conversations.filter(
                                    c => c.id !== convId
                                );
                            } else if (draggedData.sourceFolder) {
                                draggedData.sourceFolder.conversations = (draggedData.sourceFolder.conversations || []).filter(
                                    c => c.id !== convId
                                );
                            }
                            targetSub.conversations.push({ id: convId, title: draggedData.title });
                            if (notebooksMapping[notebookId]) notebooksMapping[notebookId].sortOption = 'manual';
                            notebookStates[notebookId] = true;
                            subfolderStates[`notebook_${notebookId}_${targetSub.id}`] = true;
                            if (draggedData.isNotebookContext) saveNotebooksToStorage();
                            else { saveNotebooksToStorage(); saveFolders(); }
                            const targetNav = targetSubfolderItem.closest('gem-nav-list-item');
                            if (targetNav) {
                                targetNav.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                                renderNotebookConversations(targetNav, notebookId);
                            }
                            if (!draggedData.isNotebookContext) {
                                updateFolderDisplay(); cleanupVestigialButtons();
                            } else {
                                const sourceNav = document.querySelector(`gem-nav-list-item a[href*="/notebook/${draggedData.notebookId}"]`)?.closest('gem-nav-list-item');
                                if (sourceNav) {
                                    sourceNav.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                                    renderNotebookConversations(sourceNav, draggedData.notebookId);
                                }
                            }
                            showTemporaryMessage(`✅ Moved "${draggedData.title}" to "${targetSub.name}".`);
                        }
                    }
                }
                resetDragState();
                return;
            }

            const parentFolderId = targetSubfolderItem.dataset.parentFolderId;
            const parentFolder = folders.find(f => f.id === parentFolderId);
            const targetSub = parentFolder && (parentFolder.subfolders || []).find(s => s.id === subfolderId);
            if (targetSub) {
                const alreadyIn = targetSub.conversations.some(c =>
                    normalizeConversationUrl(c.url) === normalizeConversationUrl(draggedData.url)
                );
                if (alreadyIn) {
                    showTemporaryMessage(`ℹ️ "${draggedData.title}" is already in "${targetSub.name}".`);
                } else {
                    // Remove from source (folder or subfolder)
                    if (draggedData.sourceSubfolder) {
                        draggedData.sourceSubfolder.conversations = draggedData.sourceSubfolder.conversations.filter(
                            c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(draggedData.url)
                        );
                    } else if (draggedData.sourceFolder) {
                        draggedData.sourceFolder.conversations = draggedData.sourceFolder.conversations.filter(
                            c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(draggedData.url)
                        );
                    }
                    const movedSubConv = {
                        ...draggedData.conversationDetails,
                        url: draggedData.url,
                        title: draggedData.title,
                        movedAt: new Date().toISOString()
                    };
                    targetSub.conversations.push(movedSubConv);
                    if (parentFolder.notebookId) clearIgnoredConversationOnFolder(parentFolder, movedSubConv);
                    folderStates[parentFolderId] = true;
                    folderStates[subfolderId] = true;
                    saveFolders();
                    updateFolderDisplay(); cleanupVestigialButtons();
                    const movingAcrossFolders = !draggedData.sourceFolder || draggedData.sourceFolder.id !== parentFolder.id;
                    if (parentFolder.notebookId && movingAcrossFolders) {
                        maybeAutoMoveConvToNativeNotebook(parentFolder, movedSubConv, draggedData.sourceFolder, targetSub.name);
                    } else {
                        showTemporaryMessage(`✅ Moved "${draggedData.title}" to "${targetSub.name}".`);
                    }
                }
            }
            resetDragState();
            return;
        }

        // Notebook: move from subfolder back up to top-level
        if (
            draggedData?.type === 'conversation' &&
            draggedData.isNotebookContext &&
            draggedData.sourceSubfolder &&
            !targetSubfolderItem
        ) {
            const targetNotebookId = draggedData.notebookId;
            const nbObj = notebooksMapping[targetNotebookId];
            const notebookContainer = elementUnderMouse ? elementUnderMouse.closest('.easy-folders-notebook-conversations') : null;
            const topLevelConvTarget = targetConversationItem &&
                targetConversationItem.dataset.notebookId === targetNotebookId &&
                !targetConversationItem.dataset.subfolderId
                ? targetConversationItem
                : null;

            if (nbObj && (notebookContainer || topLevelConvTarget)) {
                const convId = getDraggedConversationId(draggedData);
                if (convId) {
                    const convObj = draggedData.conversationDetails || { id: convId, title: draggedData.title };
                    draggedData.sourceSubfolder.conversations = (draggedData.sourceSubfolder.conversations || []).filter(c => c.id !== convId);
                    if (!nbObj.conversations) nbObj.conversations = [];
                    if (!nbObj.conversations.some(c => c.id === convId)) {
                        if (topLevelConvTarget) {
                            const targetUrl = topLevelConvTarget.dataset.conversationUrl;
                            let insertIndex = nbObj.conversations.findIndex(c => c.id === targetUrl);
                            const hasDropAbove = topLevelConvTarget.classList.contains('drop-above');
                            if (insertIndex === -1) {
                                nbObj.conversations.push({ ...convObj, id: convId, title: draggedData.title });
                            } else {
                                if (!hasDropAbove) insertIndex += 1;
                                nbObj.conversations.splice(insertIndex, 0, { ...convObj, id: convId, title: draggedData.title });
                            }
                        } else {
                            nbObj.conversations.push({ ...convObj, id: convId, title: draggedData.title });
                        }
                        nbObj.sortOption = 'manual';
                        saveNotebooksToStorage();
                        const navItem = document.querySelector(`gem-nav-list-item a[href*="/notebook/${targetNotebookId}"]`)?.closest('gem-nav-list-item');
                        if (navItem) {
                            navItem.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                            renderNotebookConversations(navItem, targetNotebookId);
                        }
                        showTemporaryMessage(`✅ Moved "${draggedData.title}" to notebook root.`);
                    }
                }
                resetDragState();
                return;
            }
        }



        // If no specific target, check if it's a general drop within the folderList area

        if (!targetConversationItem && !targetFolderItem && folderList.contains(elementUnderMouse)) {

            const folderListRect = folderList.getBoundingClientRect();

            const dropY = event.clientY;

            const relativeY = dropY - folderListRect.top;

            const listHeight = folderListRect.height;



            if (relativeY < 20 && folders.length > 0) { // Dropping near top

                targetFolderItem = folderList.querySelector('.folder-item:not(.dragging)');

                if (targetFolderItem) {

                    targetFolderItem.classList.add('drop-above'); // Simulate drop-above for first item

                }

            } else if (relativeY > listHeight - 20 && folders.length > 0) { // Dropping near bottom

                targetFolderItem = folderList.querySelector('.folder-item:last-child:not(.dragging)');

                if (targetFolderItem) {

                    targetFolderItem.classList.add('drop-below'); // Simulate drop-below for last item

                }

            }

        }



        // CONVERSATION DRAG LOGIC

        if (draggedData.type === 'conversation') {

            const draggedConvDetails = draggedData.conversationDetails;

            const draggedIsPinned = draggedConvDetails.pinned === true;



            // SCENARIO 1: Dropping on another conversation for reordering

            if (targetConversationItem && targetConversationItem !== draggedElement) {

                const targetConversationUrl = targetConversationItem.dataset.conversationUrl;

                const targetFolderEl = targetConversationItem.closest('.folder-item');
                const targetFolderId = targetFolderEl ? targetFolderEl.dataset.folderId : null;
                const targetNotebookId = targetConversationItem.dataset.notebookId;
                const targetSubfolderId = targetConversationItem.dataset.subfolderId;

                let isSameContainer = false;
                let targetFolder = null;

                if (draggedData.isNotebookContext && targetNotebookId === draggedData.notebookId) {
                    if (targetSubfolderId && draggedData.sourceSubfolder && targetSubfolderId === draggedData.sourceSubfolder.id) {
                        isSameContainer = true;
                        targetFolder = draggedData.sourceSubfolder;
                    } else if (!targetSubfolderId && !draggedData.sourceSubfolder) {
                        isSameContainer = true;
                        targetFolder = draggedData.sourceFolder;
                    }
                } else if (!draggedData.isNotebookContext && targetFolderId && draggedData.sourceFolder && draggedData.sourceFolder.id === targetFolderId) {
                    if (targetSubfolderId && draggedData.sourceSubfolder && targetSubfolderId === draggedData.sourceSubfolder.id) {
                        isSameContainer = true;
                        targetFolder = draggedData.sourceSubfolder;
                    } else if (!targetSubfolderId && !draggedData.sourceSubfolder) {
                        isSameContainer = true;
                        targetFolder = draggedData.sourceFolder;
                    }
                }

                // Ensure it's in the same folder or subfolder

                if (isSameContainer && targetFolder) {

                    const urlMatchProp = draggedData.isNotebookContext ? 'id' : 'url';
                    const targetConvDetails = targetFolder.conversations.find(c => draggedData.isNotebookContext ? c.id === targetConversationUrl : normalizeConversationUrl(c.url) === normalizeConversationUrl(targetConversationUrl));

                    const targetIsPinned = targetConvDetails ? targetConvDetails.pinned === true : false;



                    // Only reorder if pinning status matches

                    if (draggedIsPinned === targetIsPinned) {

                        const conversations = targetFolder.conversations;

                        const draggedIndex = conversations.findIndex(c => draggedData.isNotebookContext ? c.id === getDraggedConversationId(draggedData) : normalizeConversationUrl(c.url) === normalizeConversationUrl(draggedData.url));

                        const targetIndex = conversations.findIndex(c => draggedData.isNotebookContext ? c.id === targetConversationUrl : normalizeConversationUrl(c.url) === normalizeConversationUrl(targetConversationUrl));



                        if (draggedIndex !== -1 && targetIndex !== -1 && draggedIndex !== targetIndex) {

                            const hasDropAbove = targetConversationItem.classList.contains('drop-above');



                            const tempConversations = [...conversations];

                            const [removed] = tempConversations.splice(draggedIndex, 1);

                            let newInsertIndex = tempConversations.findIndex(c => draggedData.isNotebookContext ? c.id === targetConversationUrl : normalizeConversationUrl(c.url) === normalizeConversationUrl(targetConversationUrl));



                            if (hasDropAbove) {

                                tempConversations.splice(newInsertIndex, 0, removed);

                            } else {

                                tempConversations.splice(newInsertIndex + 1, 0, removed);

                            }



                            targetFolder.conversations = tempConversations;

                            if (!draggedData.isNotebookContext) {
                                targetFolder.sortOption = 'manual';
                                saveFolders();
                                updateFolderDisplay(); cleanupVestigialButtons();
                            } else {
                                targetFolder.sortOption = 'manual';
                                saveNotebooksToStorage();
                                const sourceNav = document.querySelector(`gem-nav-list-item a[href*="/notebook/${draggedData.notebookId}"]`)?.closest('gem-nav-list-item');
                                if (sourceNav) {
                                    sourceNav.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                                    renderNotebookConversations(sourceNav, draggedData.notebookId);
                                }
                            }

                            showTemporaryMessage(`✅ Reordered "${draggedData.title}"`);

                        }

                    } else {

                        // Pinning mismatch

                        showTemporaryMessage(`🔒 Cannot reorder between pinned and unpinned conversations.`);

                    }

                } else {

                    // Different folder, but dropped on a conversation within it - treat as drop on folder

                    // This logic will be handled by the "drop on folder" section below if targetFolderItem is found.

                }

            }

            // SCENARIO 2: Dropping on a folder (to move conversation into it)

            const sourceFolderElement = draggedElement ? draggedElement.closest('.folder-item') : null;
            const isSameFolderDrop = sourceFolderElement && targetFolderItem === sourceFolderElement;
            const canMoveToTargetFolder = targetFolderItem && (!isSameFolderDrop || draggedData.sourceSubfolder);

            if (canMoveToTargetFolder) {

                const targetFolderId = targetFolderItem.dataset.folderId;

                const targetFolder = folders.find(f => f.id === targetFolderId);



                if (!targetFolder) {

                    showTemporaryMessage('❌ Target folder not found.');

                    resetDragState();

                    return;

                }



                // Check if conversation already exists in target folder

                const existingInTarget = targetFolder.conversations.some(c =>

                    normalizeConversationUrl(c.url) === normalizeConversationUrl(draggedData.url)

                );

                if (existingInTarget) {

                    showTemporaryMessage(`ℹ️ "${draggedData.title}" is already in "${targetFolder.name}".`);

                    resetDragState();

                    return;

                }



                // Move conversation: remove from source (subfolder or top-level folder)

                if (draggedData.sourceSubfolder) {

                    draggedData.sourceSubfolder.conversations = draggedData.sourceSubfolder.conversations.filter(
                        c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(draggedData.url) && c.id !== getDraggedConversationId(draggedData)
                    );

                } else if (draggedData.sourceFolder) {

                    draggedData.sourceFolder.conversations = draggedData.sourceFolder.conversations.filter(
                        c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(draggedData.url) && c.id !== getDraggedConversationId(draggedData)
                    );

                }

                if (draggedData.isNotebookContext) saveNotebooksToStorage();



                const conversationToAdd = {

                    ...draggedData.conversationDetails, // Preserve original details

                    url: draggedData.url,

                    title: draggedData.title,

                    movedAt: new Date().toISOString(),

                    // Ensure gem-related properties are removed if moving to non-gem folder

                    autoAdded: targetFolder.gemId ? true : false,

                    gemId: targetFolder.gemId || undefined,

                    gemConversationId: targetFolder.gemId ? (draggedConvDetails.gemConversationId || getDraggedConversationId(draggedData)) : undefined

                };

                targetFolder.conversations.push(conversationToAdd);
                if (targetFolder.notebookId) clearIgnoredConversationOnFolder(targetFolder, conversationToAdd);

                targetFolder.sortOption = 'manual';

                saveFolders();
                updateFolderDisplay(); cleanupVestigialButtons();

                const movingToDiffNotebook = !draggedData.sourceFolder || draggedData.sourceFolder.id !== targetFolder.id;
                if (targetFolder.notebookId && movingToDiffNotebook) {
                    maybeAutoMoveConvToNativeNotebook(targetFolder, conversationToAdd, draggedData.sourceFolder, null);
                } else {
                    showTemporaryMessage(`✅ Moved "${draggedData.title}" to "${targetFolder.name}".`);
                }

            } else if (isNotebookDrop && targetNotebookNav) {
                // SCENARIO 2.5: Dropping onto a Notebook
                const ahref = targetNotebookNav.querySelector('a').href;
                const nbMatch = ahref.match(/\/notebook\/([^\/]+)/);
                if (nbMatch) {
                    const notebookId = nbMatch[1];
                    const targetNotebook = notebooksMapping[notebookId];
                    if (targetNotebook) {
                        const convId = getDraggedConversationId(draggedData);
                        if (convId) {
                            const existingInTarget = (targetNotebook.conversations || []).some(c => c.id === convId);
                            if (existingInTarget) {
                                showTemporaryMessage(`ℹ️ "${draggedData.title}" is already in Notebook.`);
                            } else {
                                if (draggedData.sourceSubfolder) {
                                    draggedData.sourceSubfolder.conversations = draggedData.sourceSubfolder.conversations.filter(
                                        c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(draggedData.url) && c.id !== convId
                                    );
                                } else if (draggedData.sourceFolder) {
                                    draggedData.sourceFolder.conversations = draggedData.sourceFolder.conversations.filter(
                                        c => normalizeConversationUrl(c.url) !== normalizeConversationUrl(draggedData.url) && c.id !== convId
                                    );
                                }
                                if (!targetNotebook.conversations) targetNotebook.conversations = [];
                                targetNotebook.conversations.push({ id: convId, title: draggedData.title });
                                targetNotebook.sortOption = 'manual';
                                notebookStates[notebookId] = true;
                                if (draggedData.isNotebookContext) saveNotebooksToStorage();
                                else { saveFolders(); saveNotebooksToStorage(); updateFolderDisplay(); cleanupVestigialButtons(); }

                                const targetContainer = targetNotebookNav.parentElement.querySelector('.easy-folders-notebook-conversations');
                                if (targetContainer) targetContainer.dataset.renderedData = '';
                                renderNotebookConversations(targetNotebookNav, notebookId);

                                if (draggedData.isNotebookContext && draggedData.notebookId !== notebookId) {
                                    const sourceNav = document.querySelector(`gem-nav-list-item a[href*="/notebook/${draggedData.notebookId}"]`)?.closest('gem-nav-list-item');
                                    if (sourceNav) {
                                        sourceNav.parentElement.querySelector('.easy-folders-notebook-conversations')?.removeAttribute('data-rendered-data');
                                        renderNotebookConversations(sourceNav, draggedData.notebookId);
                                    }
                                }
                                const nbTitle2 = getCleanSidebarNotebookTitle(targetNotebookNav);
                                if (nbTitle2 && isPro() && !draggedData.isNotebookContext) {
                                    transferSingleConversationToNativeNotebook({ id: convId, url: draggedData.url, title: draggedData.title }, nbTitle2, notebookId)
                                        .then((r) => {
                                            if (r && r.ok) showTemporaryMessage(`✅ Moved "${draggedData.title}" to Notebook "${nbTitle2}".`);
                                            else showTemporaryMessage(`⚠️ Updated Notebook sidebar, but native move skipped (${r?.reason || 'not in Recents'}).`);
                                        });
                                } else {
                                    showTemporaryMessage(`✅ Moved "${draggedData.title}" to Notebook.`);
                                }
                            }
                        }
                    }
                }
            }

            // SCENARIO 3: Dropping on its own folder but not on a specific conversation (edge cases for reordering within folder)

            else if (targetFolderItem && draggedData.sourceFolder && draggedData.sourceFolder.id === targetFolderItem.dataset.folderId) {

                // If it's an expanded folder, check for top/bottom drop

                const targetFolder = folders.find(f => f.id === targetFolderItem.dataset.folderId);

                const isExpanded = folderStates[targetFolder.id] === true;

                if (isExpanded && targetFolder.conversations.length > 1) {

                    const conversations = [...targetFolder.conversations];

                    const draggedIndex = conversations.findIndex(c => normalizeConversationUrl(c.url) === normalizeConversationUrl(draggedData.url));

                    const draggedConv = conversations[draggedIndex];



                    const firstConvElement = folderList.querySelector(`.folder-item[data-folder-id="${targetFolder.id}"] .conversation-item:first-child`);

                    const lastConvElement = folderList.querySelector(`.folder-item[data-folder-id="${targetFolder.id}"] .conversation-item:last-child`);



                    const dropY = event.clientY;

                    let handled = false;



                    if (firstConvElement) {

                        const firstRect = firstConvElement.getBoundingClientRect();

                        if (dropY < firstRect.top + 10) { // Dropping slightly above the first conv

                            if (draggedIndex > 0) {

                                conversations.splice(draggedIndex, 1);

                                // Insert at the top of its pinned group or overall

                                let insertIndex = 0;

                                if (!draggedConv.pinned) { // if unpinned, find first unpinned

                                    insertIndex = conversations.findIndex(c => c.pinned !== true);

                                    if (insertIndex === -1) insertIndex = conversations.length; // If no unpinned, put at end

                                }

                                conversations.splice(insertIndex, 0, draggedConv);

                                targetFolder.conversations = conversations;

                                targetFolder.sortOption = 'manual';

                                saveFolders();

                                updateFolderDisplay(); cleanupVestigialButtons();

                                showTemporaryMessage(`✅ Moved "${draggedData.title}" to top of "${targetFolder.name}".`);

                                handled = true;

                            }

                        }

                    }

                    if (!handled && lastConvElement) {

                        const lastRect = lastConvElement.getBoundingClientRect();

                        if (dropY > lastRect.bottom - 10) { // Dropping slightly below the last conv

                            if (draggedIndex < conversations.length - 1) {

                                conversations.splice(draggedIndex, 1);

                                // Insert at the bottom of its pinned group or overall

                                let insertIndex = conversations.length;

                                if (draggedConv.pinned) { // if pinned, find last pinned and insert after

                                    for (let i = conversations.length - 1; i >= 0; i--) {

                                        if (conversations[i].pinned) {

                                            insertIndex = i + 1;

                                            break;

                                        }

                                    }

                                }

                                conversations.splice(insertIndex, 0, draggedConv);

                                targetFolder.conversations = conversations;

                                targetFolder.sortOption = 'manual';

                                saveFolders();

                                updateFolderDisplay(); cleanupVestigialButtons();

                                showTemporaryMessage(`✅ Moved "${draggedData.title}" to bottom of "${targetFolder.name}".`);

                                handled = true;

                            }

                        }

                    }

                    if (handled) {

                        resetDragState();

                        return;

                    }

                }

                // If not an edge case reorder, it's just dropping on the same folder, do nothing silently.

            }

        }

        // FOLDER DRAG LOGIC

        else if (draggedData.type === 'folder') {

            // SCENARIO 1: Dropping on another folder for reordering

            if (targetFolderItem && targetFolderItem !== draggedElement) {

                const targetFolderId = targetFolderItem.dataset.folderId;

                const draggedFolderId = draggedData.folderId;



                const currentTargetIndex = folders.findIndex(f => f.id === targetFolderId);

                const currentDraggedIndex = folders.findIndex(f => f.id === draggedFolderId);



                if (currentTargetIndex !== -1 && currentDraggedIndex !== -1 && currentTargetIndex !== currentDraggedIndex) {

                    const hasDropAbove = targetFolderItem.classList.contains('drop-above');



                    const newFolders = [...folders];

                    const [removedFolder] = newFolders.splice(currentDraggedIndex, 1);

                    const newTargetIndex = newFolders.findIndex(f => f.id === targetFolderId); // Re-find index after splice



                    let insertIndex;

                    if (hasDropAbove) {

                        insertIndex = newTargetIndex;

                    } else {

                        insertIndex = newTargetIndex + 1;

                    }



                    newFolders.splice(insertIndex, 0, removedFolder);

                    folders.splice(0, folders.length, ...newFolders); // Update global folders array

                    saveFolders();

                    updateFolderDisplay(); cleanupVestigialButtons();

                    showTemporaryMessage(`✅ Reordered "${removedFolder.name}".`);

                }

            }

            // SCENARIO 2: Dropping in an empty area or at very top/bottom of list

            else if (!targetFolderItem && !targetConversationItem && folderList.contains(elementUnderMouse)) {

                const folderListRect = folderList.getBoundingClientRect();

                const dropY = event.clientY;

                const relativeY = dropY - folderListRect.top;

                const listHeight = folderListRect.height;



                const draggedFolderId = draggedData.folderId;

                const currentDraggedIndex = folders.findIndex(f => f.id === draggedFolderId);



                if (currentDraggedIndex !== -1) {

                    let newFolders = [...folders];

                    const [removedFolder] = newFolders.splice(currentDraggedIndex, 1);



                    if (relativeY < 20) { // Dropping near the top

                        newFolders.unshift(removedFolder);

                        showTemporaryMessage(`✅ Moved "${removedFolder.name}" to top.`);

                    } else if (relativeY > listHeight - 20) { // Dropping near the bottom

                        newFolders.push(removedFolder);

                        showTemporaryMessage(`✅ Moved "${removedFolder.name}" to bottom.`);

                    } else {

                        // If dropped in a general empty area not near top/bottom, do nothing.

                        showTemporaryMessage(`ℹ️ No change in folder order.`);

                        resetDragState();

                        return;

                    }

                    folders.splice(0, folders.length, ...newFolders);

                    saveFolders();

                    updateFolderDisplay(); cleanupVestigialButtons();

                }

            }

        }



        resetDragState(); // Final cleanup after drop operation

    }



    // Clears all visual drag-and-drop feedback classes and inline styles

    function clearAllDragFeedback() {

        // Destroy the ghost
        if (dragGhostElement) {
            dragGhostElement.remove();
            dragGhostElement = null;
        }

        document.querySelectorAll('.folder-item').forEach(item => {

            item.classList.remove('dragging', 'drag-over', 'drop-above', 'drop-below');

            item.style.opacity = '';

            item.style.transform = '';

            item.style.zIndex = '';

            item.style.boxShadow = '';

            item.style.border = '';

            // DON'T clear background - it's used for custom folder colors

            item.style.transition = '';

            item.style.pointerEvents = ''; // Reset pointer events

        });

        // Clear subfolder highlights
        document.querySelectorAll('.subfolder-item').forEach(item => {
            item.classList.remove('drag-over');
        });

        document.querySelectorAll('.conversation-item').forEach(item => {

            item.classList.remove('dragging', 'drop-above', 'drop-below');

            item.style.opacity = '';

            item.style.transform = '';

            item.style.zIndex = '';

            item.style.background = ''; // Conversations don't have persistent colors set by user

            item.style.border = '';

            item.style.boxShadow = '';

            item.style.transition = '';

            item.style.pointerEvents = ''; // Reset pointer events

        });



        // Reset any conversation links that might have been disabled

        document.querySelectorAll('.conversation-link').forEach(link => {

            link.style.pointerEvents = '';

        });

    }



    // Resets all drag-related state variables



    function resetDragState() {



        const wasDragging = dragStarted; // Capture state before reset







        clearAllDragFeedback(); // Ensure all visual feedback is removed



        stopAutoScroll();







        // Re-enable any conversation links that were disabled during drag



        if (draggedElement) {



            const conversationLink = draggedElement.querySelector('.conversation-link');



            if (conversationLink) {



                conversationLink.style.pointerEvents = 'auto';



            }



            // Clear any lingering styles on the dragged element



            draggedElement.style.opacity = '';



            draggedElement.style.transform = '';



            draggedElement.style.zIndex = '';



            draggedElement.style.boxShadow = '';



            draggedElement.style.border = '';



            // Only clear background if it's a conversation item, not folder item



            if (draggedElement.classList.contains('conversation-item')) {



                draggedElement.style.background = '';



            }



            draggedElement.style.transition = '';



            draggedElement.style.pointerEvents = '';



            draggedElement.classList.remove('dragging');



        }







        // Clear all global drag state



        draggedData = null;



        draggedElement = null;



        window.currentMouseY = null;



        dragStarted = false;



        mouseDownTarget = null;



        mouseDownTime = 0;



        mouseDownPos = { x: 0, y: 0 };



        pendingHeaderDrag = false;







        if (dragTimer) {



            clearTimeout(dragTimer);



            dragTimer = null;



        }







        // Only re-render if a drag was actually initiated.



        // This prevents re-render on simple clicks.



        // A successful drop is handled by handleDrop, this is for cancelled drags.



        if (wasDragging) {



            setTimeout(() => {



                updateFolderDisplay();



                cleanupVestigialButtons();



            }, 50);



        }



    }



    // Handles drag end (e.g., drag cancelled by user or dropped outside valid area)

    function handleDragEnd(event) {

        // This function is typically called by the browser's native drag system.

        // Our custom system also calls resetDragState directly on mouseup.

        // This ensures cleanup even if native drag ends for some reason (e.g. Esc key).

        if (dragStarted || draggedData || mouseDownTarget) { // Only clean up if we think a drag was active

            resetDragState();

        }

    }



    // Handle drag leave to remove visual feedback

    function handleDragLeave(event) {

        // Ensure clearing applies to the specific element being left, or all if leaving the main container

        if (event.target === folderList || !folderList.contains(event.relatedTarget)) {

            clearAllDragFeedback(); // Clears all if leaving the main area

        } else {

            const folderItem = event.target.closest('.folder-item');

            if (folderItem) {

                folderItem.classList.remove('drag-over', 'drop-above', 'drop-below');

            }

            const conversationItem = event.target.closest('.conversation-item');

            if (conversationItem) {

                conversationItem.classList.remove('drop-above', 'drop-below');

            }

        }

        // If we're leaving the entire folders list area, stop auto-scroll

        if (event.target === folderList && !folderList.contains(event.relatedTarget)) {

            stopAutoScroll();

        }

    }



    // --- EXPORT/IMPORT ---

    async function exportFolders() {

        const exportPayload = {
            version: '2.1.0',
            folders: folders.map(folder => ({
                ...folder,
                color: folder?.color || '#4285f4',
                fontColor: folder?.fontColor || getDefaultFolderFontColor(),
                conversations: Array.isArray(folder.conversations)
                    ? folder.conversations.map(conv => ({ ...conv }))
                    : [],
                subfolders: Array.isArray(folder.subfolders)
                    ? folder.subfolders.map(sub => ({
                        ...sub,
                        conversations: Array.isArray(sub.conversations) ? sub.conversations.map(c => ({ ...c })) : []
                    }))
                    : []
            })),
            notebooksMapping: notebooksMapping,
            notebookStates: notebookStates,
            notebookSubfolderStates: subfolderStates,
            prompts: Array.isArray(cachedPrompts) ? cachedPrompts.map(p => ({ ...p })) : []
        };

        // Include AI settings (provider, model, categories) in export — but NOT the API key
        try { /* ignore */ 
            const aiSettings = await getAiSettings();
            if (aiSettings) {
                exportPayload.aiSettings = {
                    provider: aiSettings.provider || '',
                    model: aiSettings.model || '',
                    folderCategories: Array.isArray(aiSettings.folderCategories) ? aiSettings.folderCategories : []
                };
            }
        } catch (e) {
            console.warn('[Easy Folders] Could not include AI settings in export:', e);
        }

        const data = JSON.stringify(exportPayload, null, 2);

        const base64Data = btoa(unescape(encodeURIComponent(data)));
        const dataUrl = `data:application/json;base64,${base64Data}`;
        chrome.runtime.sendMessage({
            type: 'downloadFile',
            dataUrl: dataUrl,
            filename: `EasyFolders_Backup_${new Date().toISOString().split('T')[0]}.json`
        });

    }



    function applyImportedBackupJson(rawJsonText) {
        try { /* ignore */
            const importedData = JSON.parse(rawJsonText);
            let importedFoldersArray = [];

            if (Array.isArray(importedData)) {
                // Old format (just array of folders)
                importedFoldersArray = importedData;
            } else if (importedData && Array.isArray(importedData.folders)) {
                // New format (object with folders and notebooks)
                importedFoldersArray = importedData.folders;

                // Load notebooks if they exist in the payload
                if (importedData.notebooksMapping) {
                    notebooksMapping = importedData.notebooksMapping;
                    saveNotebooksToStorage();
                }
                if (importedData.notebookStates) {
                    notebookStates = importedData.notebookStates;
                }
                if (importedData.notebookSubfolderStates) {
                    subfolderStates = importedData.notebookSubfolderStates;
                }
                if (importedData.notebooksMapping || importedData.notebookStates) {
                    saveNotebooksToStorage();
                }
                // Restore Prompts if present (supports both extension backup and /account Cloud JSON)
                const importedPrompts = Array.isArray(importedData.prompts)
                    ? importedData.prompts
                    : (Array.isArray(importedData.easyFoldersPrompts) ? importedData.easyFoldersPrompts : null);
                if (importedPrompts) {
                    loadPrompts((existingPrompts) => {
                        const codenameSet = new Set(
                            existingPrompts
                                .map(p => (typeof p?.codename === 'string' ? p.codename.trim().toLowerCase() : ''))
                                .filter(Boolean)
                        );
                        let merged = existingPrompts.slice();
                        for (const p of importedPrompts) {
                            const cn = typeof p?.codename === 'string' ? p.codename.trim().toLowerCase() : '';
                            if (cn && !codenameSet.has(cn)) {
                                merged.push(p);
                                codenameSet.add(cn);
                            }
                        }
                        savePrompts(merged);
                    });
                }
                // Restore AI settings (provider, model, categories) if present
                const importedAi = importedData.aiSettings || importedData.easyFoldersAiSettings || null;
                if (importedAi && typeof importedAi === 'object') {
                    chrome.storage.local.get([AI_SETTINGS_KEY], (existing) => {
                        const current = existing[AI_SETTINGS_KEY] || {};
                        const merged = {
                            ...current,
                            provider: importedAi.provider || current.provider || '',
                            model: importedAi.model || current.model || '',
                            folderCategories: Array.isArray(importedAi.folderCategories) && importedAi.folderCategories.length > 0
                                ? importedAi.folderCategories
                                : current.folderCategories || []
                        };
                        chrome.storage.local.set({ [AI_SETTINGS_KEY]: merged });
                    });
                }
            } else {
                throw new Error('Imported file is not a valid JSON structure.');
            }

            // Validate if each item has 'id', 'name', 'conversations'
            const isValid = importedFoldersArray.every(f =>
                f && f.id && typeof f.name === 'string' && Array.isArray(f.conversations)
            );

            if (isValid) {
                const importNow = Date.now();
                const importedIdSet = new Set(importedFoldersArray.map(f => String(f.id)));
                // Record sync tombstones for replaced folders so Pro Cloud Sync won't resurrect them
                folders.forEach(prev => {
                    if (prev && prev.id && !importedIdSet.has(String(prev.id))) {
                        recordSyncTombstone('folder', prev.id);
                    }
                });

                folders = importedFoldersArray.map(folder => {
                    const normalizedColor = typeof folder.color === 'string' && folder.color.trim()
                        ? folder.color.trim()
                        : '#4285f4';
                    const normalizedFontColor = typeof folder.fontColor === 'string' && folder.fontColor.trim()
                        ? folder.fontColor.trim()
                        : getDefaultFolderFontColor();

                    const nextFolder = {
                        ...folder,
                        color: normalizedColor,
                        fontColor: normalizedFontColor,
                        conversations: Array.isArray(folder.conversations) ? folder.conversations : [],
                        subfolders: Array.isArray(folder.subfolders) ? folder.subfolders : [],
                        updatedAt: importNow
                    };
                    // Non-destructively convert any imported v2.0.2 Gem folders
                    if (nextFolder.gemId) {
                        if (!nextFolder.legacyGemId) nextFolder.legacyGemId = String(nextFolder.gemId);
                        nextFolder.gemId = null;
                    }
                    return nextFolder;
                });

                folders.forEach(f => {
                    if (folderStates[f.id] === undefined) {
                        folderStates[f.id] = false; // Default to collapsed
                    }
                    if (!isValidSortOption(f.sortOption)) {
                        f.sortOption = DEFAULT_SORT_OPTION;
                    }
                });

                saveFolders();
                updateFolderDisplay(); cleanupVestigialButtons();
                if (importedData.notebooksMapping || importedData.easyFoldersNotebooks) {
                    if (!importedData.notebooksMapping && importedData.easyFoldersNotebooks) {
                        notebooksMapping = importedData.easyFoldersNotebooks;
                        saveNotebooksToStorage();
                    }
                    migrateLegacyNotebooksToFolders();
                    syncLinkedNotebookFoldersWithSidebar();
                }
                showTemporaryMessage('✅ Folders & Prompts imported successfully!');
            } else {
                throw new Error('Invalid folder structure in JSON file.');
            }

        } catch (error) {
            showTemporaryMessage('❌ Error importing folders: ' + error.message);
            console.error('Error importing folders:', error);
        }
    }

    function importFolders() {
        if (typeof efDesktopImportJson === 'function') {
            efDesktopImportJson().then((res) => {
                if (res && res.success && typeof res.content === 'string') {
                    applyImportedBackupJson(res.content);
                }
            }).catch((error) => {
                showTemporaryMessage('❌ Error importing folders: ' + error.message);
                console.error('Error importing folders:', error);
            });
            return;
        }
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json';
        input.onchange = (event) => {
            const file = event.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (e) => {
                    applyImportedBackupJson(e.target.result);
                };
                reader.readAsText(file);
            }
        };
        input.click();

    }



    // --- UTILITY FUNCTIONS ---

    function escapeHtml(text) {
        if (!text) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }



    function hexToRgba(hex, alpha) {

        const r = parseInt(hex.slice(1, 3), 16);

        const g = parseInt(hex.slice(3, 5), 16);

        const b = parseInt(hex.slice(5, 7), 16);

        return `rgba(${r}, ${g}, ${b}, ${alpha})`;

    }



    // Normalize conversation URLs for consistent comparison (removes query params, hash, trailing slash)

    function normalizeConversationUrl(url) {

        if (!url) return '';

        let normalized = url.trim();

        if (normalized.startsWith('//')) {
            normalized = `${window.location.protocol}${normalized}`;
        } else if (normalized.startsWith('/')) {
            try { /* ignore */ 
                normalized = new URL(normalized, window.location.origin).toString();
            } catch (error) {
                normalized = `${window.location.origin}${normalized}`;
            }
        }

        normalized = normalized.replace(/[?#].*$/, '');

        normalized = normalized.replace(/\/$/, '');

        return normalized;

    }

    function normalizeConversationIdValue(value) {
        if (!value) return null;
        let normalized = value.trim();
        if (/^c[_-]/i.test(normalized)) {
            normalized = `c${normalized.slice(2)}`;
        } else if (!/^c/i.test(normalized)) {
            normalized = `c${normalized}`;
        }
        return normalized;
    }



    function extractConversationId(url) {

        if (!url) return null;

        const normalized = normalizeConversationUrl(url);



        // Try different conversation ID patterns

        const patterns = [

            /\/app\/c_([^\/\?#]+)/,  // /app/c_123456

            /\/app\/([a-z0-9_-]+)/i, // /app/d7088c24a3ab988f or other formats

            /\/gem\/[^\/]+\/([^\/\?#]+)/, // /gem/123/456

            /\/c\/([^\/\?#]+)/ // /c/123456

        ];



        for (const pattern of patterns) {

            const match = normalized.match(pattern);

            if (match && match[1] && !['prompts', 'gems', 'manager', 'faq', 'updates'].includes(match[1].toLowerCase())) {

                return match[1];

            }

        }

        // Query parameter fallback
        try { /* ignore */ 
            const urlObj = new URL(url, window.location.origin);
            const idParam = urlObj.searchParams.get('doc_id') || urlObj.searchParams.get('id');
            if (idParam) return idParam;
        } catch (e) { }

        return null;

    }

    function getDraggedConversationId(draggedData) {
        if (!draggedData) return null;
        if (draggedData.isNotebookContext) {
            return draggedData.conversationDetails?.id || draggedData.url || null;
        }
        return extractConversationId(draggedData.url);
    }

    function extractGemIdFromUrl(url) {
        if (!url) return null;
        const normalized = normalizeConversationUrl(url) || url;

        // Standard path-based Gem ID
        const match = normalized.match(/\/gem\/([^\/\?#]+)/) || normalized.match(/\/gems\/([^\/\?#]+)/);
        if (match && match[1]) {
            return sanitizeGemId(match[1]);
        }

        // Query parameter based Gem ID (common in some internal links or redirects)
        try { /* ignore */ 
            const urlObj = new URL(url, window.location.origin);
            const gemIdParam = urlObj.searchParams.get('gem_id') || urlObj.searchParams.get('gemId');
            if (gemIdParam) {
                return sanitizeGemId(gemIdParam);
            }
        } catch (e) {
            // ignore invalid URLs
        }

        return null;
    }

    function extractGemIdFromElement(element) {
        if (!element) return null;

        const gemIdPatterns = [
            /"gemId":"([^"]+)"/i,
            /"gem_id":"([^"]+)"/i,
            /GemId\\?":\\?"([^"\\]+)"/i,
            /GemId[:=]([a-z0-9_-]+)/i,
            /["']?gemid["']?\s*[:=]\s*["']?([a-z0-9_-]+)["']?/i,
            /"customGemId":"([^"]+)"/i,
            /gem[_-]?id[:;=]\s*([a-z0-9_-]+)/i,
            /BardVeMetadata;([^;]+)/i
        ];

        const tryExtract = (el) => {
            if (el.gemId) return sanitizeGemId(el.gemId);

            // Check all attributes for GemId-like keys
            if (el.attributes) {
                for (let i = 0; i < el.attributes.length; i++) {
                    const attr = el.attributes[i];
                    if (/gem(?:-|_)?id$/i.test(attr.name)) {
                        const val = sanitizeGemId(attr.value);
                        if (val) return val;
                    }
                }
            }

            const jslog = el.getAttribute ? el.getAttribute('jslog') : null;
            if (jslog) {
                // Brute force check AGAINST jslog is dangerous because jslog contains many IDs.
                // We only use regex for specific patterns.

                // 1. Try to parse BardVeMetadataKey JSON
                const metadataMatch = jslog.match(/BardVeMetadataKey:(\[.*)/);
                if (metadataMatch) {
                    const jsonString = metadataMatch[1];
                    let balance = 0;
                    let endIndex = -1;
                    for (let i = 0; i < jsonString.length; i++) {
                        if (jsonString[i] === '[') balance++;
                        else if (jsonString[i] === ']') balance--;

                        if (balance === 0) {
                            endIndex = i + 1;
                            break;
                        }
                    }

                    if (endIndex !== -1) {
                        const potentialJson = jsonString.substring(0, endIndex);
                        try { /* ignore */ 
                            const parsed = JSON.parse(potentialJson);
                            const findGemIdInJson = (obj) => {
                                if (!obj) return null;
                                if (typeof obj === 'string') {
                                    // Gem IDs are usually hex/alphanumeric, 10+ chars
                                    if (/^[a-f0-9]{10,}$/i.test(obj) && !obj.startsWith('c_')) {
                                        return obj;
                                    }
                                    return null;
                                }
                                if (Array.isArray(obj)) {
                                    for (const item of obj) {
                                        const res = findGemIdInJson(item);
                                        if (res) return res;
                                    }
                                } else if (typeof obj === 'object') {
                                    for (const key in obj) {
                                        const res = findGemIdInJson(obj[key]);
                                        if (res) return res;
                                    }
                                }
                                return null;
                            };
                            const foundId = findGemIdInJson(parsed);
                            if (foundId) return sanitizeGemId(foundId);

                        } catch (e) { }
                    }
                }

                for (const pattern of gemIdPatterns) {
                    const match = jslog.match(pattern);
                    if (match && match[1]) {
                        const val = sanitizeGemId(match[1]);
                        if (val) return val;
                    }
                }
            }

            return null;
        };

        // 1. Check self and immediate parents (shallow check to avoid cross-pollination)
        // For conversations/links, we MUST be shallow. Parent containers often have unrelated Gem IDs.
        let curr = element;
        let depth = 0;
        const maxDepth = (element.tagName === "A" || element.classList.contains("recent-chat-list-item")) ? 2 : 3;
        while (curr && depth < maxDepth) {
            const id = tryExtract(curr);
            if (id) return id;
            curr = curr.parentElement;
            depth++;
        }

        return null;
    }

    function buildConversationIdKey(conversationId) {
        if (!conversationId) return null;
        return `id:${conversationId.toLowerCase()}`;
    }

    function getConversationComparisonKeyFromUrl(url) {
        if (!url) return null;
        const conversationId = extractConversationId(url);
        if (conversationId) {
            return buildConversationIdKey(conversationId);
        }
        const normalized = normalizeConversationUrl(url);
        return normalized ? `url:${normalized.toLowerCase()}` : null;
    }

    function getConversationEntryComparisonKey(entry) {
        if (!entry) return null;
        if (typeof entry !== 'string' && entry.gemConversationId) {
            const idKey = buildConversationIdKey(entry.gemConversationId);
            if (idKey) return idKey;
        }
        const url = typeof entry === 'string' ? entry : entry.url;
        return getConversationComparisonKeyFromUrl(url);
    }



    // Helper function to check if a conversation URL/ID is already in any folder

    function findConversationInFolders(url) {

        const urlToMatch = normalizeConversationUrl(url);

        const idToMatch = extractConversationId(url);



        for (const folder of folders) {

            for (const conversation of folder.conversations) {

                // Check by normalized URL

                if (normalizeConversationUrl(conversation.url) === urlToMatch) {

                    return { folder, conversation };

                }

                // Check by conversation ID if available (more robust for different URL structures)

                if (idToMatch && extractConversationId(conversation.url) === idToMatch) {

                    return { folder, conversation };

                }

            }

        }

        return null; // Not found in any folder

    }



    function getDefaultFolderFontColor() {
        const container = document.querySelector('.easy-folders-container');
        if (container) {
            if (container.classList.contains('easy-folders-light')) {
                return '#202124';
            }
            if (container.classList.contains('easy-folders-dark')) {
                return '#ffffff';
            }
        }
        const body = document.body;
        if (body.classList.contains('light-theme') || body.classList.contains('theme-light')) {
            return '#202124';
        }
        if (body.classList.contains('dark-theme') || body.classList.contains('theme-dark')) {
            return '#ffffff';
        }
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        return prefersDark ? '#ffffff' : '#202124';
    }

    // --- MODALS: CREATE FOLDER ---

    function showCreateFolderModal() {

        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove()); // Remove any existing

        const modal = document.createElement('div');
        const defaultFontColor = getDefaultFolderFontColor();

        modal.className = 'easy-folders-modal';

        const modalPalette = getModalPalette();

        modal.style.cssText = `position:fixed;z-index:9999;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;

        modal.innerHTML = efHtml(`

          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 20px 24px;border-radius:12px;min-width:320px;display:flex;flex-direction:column;align-items:center;gap:18px;position:relative;">

            <div style="font-family:'Google Sans',sans-serif;font-size:1.2em;font-weight:600;margin-bottom:2px;">Create New Folder</div>

            <input data-easy-modal-input="true" id="easy-folders-modal-folder-name" type="text" placeholder="Folder name" style="width:90%;padding:8px 10px;border-radius:6px;${modalPalette.input}font-size:1em;text-align:center;outline:none;" autofocus />

            <div style="display:flex;align-items:center;gap:10px;">

              <label data-easy-modal-label="true" style="font-family:'Google Sans',sans-serif;font-size:0.98em;color:${modalPalette.labelColor};">Folder Color:</label>

              <input id="easy-folders-modal-folder-color" type="color" value="#4285f4" title="#4285f4" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />

            </div>

            <div style="display:flex;align-items:center;gap:10px;">

              <label data-easy-modal-label="true" style="font-family:'Google Sans',sans-serif;font-size:0.98em;color:${modalPalette.labelColor};">Font Color:</label>

              <input id="easy-folders-modal-folder-font-color" type="color" value="${defaultFontColor}" title="${defaultFontColor}" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />

            </div>

            <div style="display:flex;gap:12px;margin-top:8px;">

              <button id="easy-folders-modal-save-btn" style="background:var(--accent-color,#4285f4);color:#fff;border:none;padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;font-weight:500;">Create</button>

              <button id="easy-folders-modal-cancel-btn" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;">Cancel</button>

            </div>

          </div>

        `);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        setTimeout(() => { // Focus input after render

            const input = document.getElementById('easy-folders-modal-folder-name');

            if (input) input.focus();

        }, 100);

        modal.querySelector('#easy-folders-modal-cancel-btn').onclick = () => modal.remove();

        modal.querySelector('#easy-folders-modal-save-btn').onclick = () => {

            const name = modal.querySelector('#easy-folders-modal-folder-name').value.trim();

            const color = modal.querySelector('#easy-folders-modal-folder-color').value;
            const fontColorInput = modal.querySelector('#easy-folders-modal-folder-font-color');
            const fontColor = fontColorInput?.value || defaultFontColor;

            if (!name) {

                modal.querySelector('#easy-folders-modal-folder-name').focus();

                showTemporaryMessage('Folder name cannot be empty.');

                return;

            }

            createFolder(name, color, null, fontColor);

            modal.remove();

            showTemporaryMessage(`✅ Folder "${name}" created.`);

        };

        modal.addEventListener('click', e => {

            if (e.target === modal) modal.remove();

        });

        modal.querySelector('#easy-folders-modal-folder-name').addEventListener('keydown', e => {

            if (e.key === 'Enter') {

                modal.querySelector('#easy-folders-modal-save-btn').click();

            }

        });

    }



    // --- FOLDER EDIT MODAL ---

    function showEditFolderModal(folderId) {

        const folder = folders.find(f => f.id === folderId);

        if (!folder) return;



        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());

        const modal = document.createElement('div');

        modal.className = 'easy-folders-modal';

        const modalPalette = getModalPalette();
        const defaultFontColor = getDefaultFolderFontColor();
        const currentFontColor = folder.fontColor || defaultFontColor;

        const isLinkedNotebook = Boolean(folder.notebookId);
        modal.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;

        modal.innerHTML = efHtml(`

          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 20px 24px;border-radius:12px;min-width:320px;max-width:400px;display:flex;flex-direction:column;align-items:center;gap:18px;">

            <div style="font-family:'Google Sans',sans-serif;font-size:1.2em;font-weight:600;margin-bottom:2px;">${isLinkedNotebook ? 'Edit Notebook Folder' : 'Edit Folder'}</div>

            <input data-easy-modal-input="true" id="easy-folders-modal-folder-name" type="text" value="${escapeHtml(folder.name)}" placeholder="Folder name" ${isLinkedNotebook ? 'readonly' : 'autofocus'} style="width:90%;padding:8px 10px;border-radius:6px;${modalPalette.input}font-size:1em;text-align:center;outline:none;${isLinkedNotebook ? 'opacity:0.75;cursor:not-allowed;' : ''}" />
            ${isLinkedNotebook ? '<div data-easy-modal-subtext="true" style="font-size:0.82em;text-align:center;margin-top:-10px;max-width:300px;line-height:1.35;">Name stays synced with your Gemini Notebook. Rename it in Gemini to update the title.</div>' : ''}

            <div style="display:flex;align-items:center;gap:10px;">

              <label data-easy-modal-label="true" style="font-family:'Google Sans',sans-serif;font-size:0.98em;color:${modalPalette.labelColor};">Folder Color:</label>

              <input id="easy-folders-modal-folder-color" type="color" value="${folder.color || '#4285f4'}" title="${folder.color || '#4285f4'}" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />

            </div>

            <div style="display:flex;align-items:center;gap:10px;">

              <label data-easy-modal-label="true" style="font-family:'Google Sans',sans-serif;font-size:0.98em;color:${modalPalette.labelColor};">Font Color:</label>

              <input id="easy-folders-modal-folder-font-color" type="color" value="${currentFontColor}" title="${currentFontColor}" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />

            </div>

            <div style="display:flex;gap:12px;margin-top:8px;justify-content:center;align-items:center;flex-wrap:wrap;width:100%;">

              <button id="easy-folders-modal-save-btn" style="background:var(--accent-color,#4285f4);color:#fff;border:none;padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;font-weight:500;text-align:center;flex:1;">Save</button>

              <button id="easy-folders-modal-cancel-btn" data-easy-modal-neutral="true" style="${modalPalette.neutralButton};padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;text-align:center;font-weight:500;flex:1;">Cancel</button>

              <button id="easy-folders-modal-delete-btn" data-easy-modal-neutral="true" style="${modalPalette.neutralButton};border-color:rgba(244,67,54,0.7);color:#f44336;padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;font-weight:500;text-align:center;flex:1;">Delete</button>

            </div>

          </div>

        `);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        setTimeout(() => { // Focus input after render

            const input = document.getElementById('easy-folders-modal-folder-name');

            if (input) input.focus();

        }, 100);



        modal.querySelector('#easy-folders-modal-cancel-btn').onclick = () => modal.remove();

        modal.querySelector('#easy-folders-modal-save-btn').onclick = () => {

            const name = modal.querySelector('#easy-folders-modal-folder-name').value.trim();

            const color = modal.querySelector('#easy-folders-modal-folder-color').value;
            const fontColorInput = modal.querySelector('#easy-folders-modal-folder-font-color');
            const fontColor = fontColorInput?.value || currentFontColor;

            if (!name) {

                modal.querySelector('#easy-folders-modal-folder-name').focus();

                showTemporaryMessage('Folder name cannot be empty.');

                return;

            }

            if (!isLinkedNotebook) {
                folder.name = name;
            }

            folder.color = color;
            folder.fontColor = fontColor;
            folder.updatedAt = Date.now();

            saveFolders();

            updateFolderDisplay(); cleanupVestigialButtons();

            showTemporaryMessage(`✅ Folder "${name}" updated.`);

            modal.remove();

        };

        modal.querySelector('#easy-folders-modal-delete-btn').onclick = () => {

            const desc = folder.notebookId
                ? 'This removes the linked folder from Easy Folders only. Your native Gemini Notebook and its chats remain untouched in Gemini.'
                : null;

            showDeleteConfirmationModal(folder.name, desc, () => {

                if (folder.notebookId) {
                    markNotebookFolderDismissed(folder.notebookId);
                }

                folders = folders.filter(f => f.id !== folderId);

                delete folderStates[folderId];

                recordSyncTombstone('folder', folderId);

                saveFolders();

                updateFolderDisplay(); cleanupVestigialButtons();

                modal.remove(); // Close edit modal after delete

                showTemporaryMessage(`🗑️ Folder "${folder.name}" deleted.`);

            });

        };

        modal.addEventListener('click', e => {

            if (e.target === modal) modal.remove();

        });

        modal.querySelector('#easy-folders-modal-folder-name').addEventListener('keydown', e => {

            if (e.key === 'Enter') {

                modal.querySelector('#easy-folders-modal-save-btn').click();

            }

        });

    }



    // --- INJECT PLUS BUTTONS NEXT TO GEMINI CONVERSATIONS ---

    // These buttons allow adding regular conversations to folders.

    // --- ENHANCED TITLE DETECTION ---

    function detectEnhancedConversationTitle(conversationId = null, fallbackTitle = 'Unknown Conversation') {
        const isGenericTitle = (text) => {
            if (!text) return true;
            const t = text.toLowerCase().trim();
            return ['gemini', 'gems', 'gem', 'conversation with gemini', 'chat with gemini', 'new conversation', 'gemini advanced'].includes(t);
        };

        // Strategy 1: Document title (most reliable for established conversations)
        const docTitle = document.title?.trim();
        if (docTitle && !isGenericTitle(docTitle) && !docTitle.includes('Google') && docTitle.length > 3) {
            const cleanTitle = docTitle.replace(/\s*[-|]\s*Gemini\s*$/, '').trim();
            if (cleanTitle.length > 0 && !isGenericTitle(cleanTitle)) {
                return cleanTitle;
            }
        }

        // Strategy 2: Active conversation in sidebar
        const sidebarSelectors = [
            '[data-test-id="conversation"][aria-selected="true"]',
            '.conversation-item.active',
            '.conversation.selected',
            conversationId ? `[href*="${conversationId}"]` : null
        ].filter(Boolean);

        for (const selector of sidebarSelectors) {
            const element = document.querySelector(selector);
            if (element) {
                const text = element.textContent?.trim();
                if (text && text.length > 3 && text.length < 150 && !isGenericTitle(text)) {
                    return text;
                }
            }
        }

        // Strategy 3: Main content area headers
        const contentSelectors = [
            'main h1', 'h1', 'h2', '[role="main"] h1',
            '.conversation-title', '.chat-title'
        ];

        for (const selector of contentSelectors) {
            const element = document.querySelector(selector);
            if (element) {
                const text = element.textContent?.trim();
                if (text && text.length > 3 && text.length < 150 && !isGenericTitle(text)) {
                    return text;
                }
            }
        }

        // Strategy 4: Look for first user message or first assistant response
        const messageSelectors = [
            '[data-message-author-role="user"]',
            '.user-message',
            '.message.user',
            '.prompt'
        ];

        for (const selector of messageSelectors) {
            const element = document.querySelector(selector);
            if (element) {
                const text = element.textContent?.trim();
                if (text && text.length > 3 && !isGenericTitle(text)) {
                    // Truncate if too long and add ellipsis
                    const truncated = text.length > 60 ? text.substring(0, 60) + '...' : text;
                    return truncated;
                }
            }
        }



        // Strategy 5: For gem conversations, create a more descriptive title than just "Gem"

        if (window.location.href.includes('/gem/')) {

            const gemId = window.location.href.match(/\/gem\/([^\/]+)/)?.[1];

            if (gemId) {

                // Try to find gem name from page elements

                const gemNameSelectors = [

                    '.gem-name', '.gem-title', 'h1', 'h2',

                    '[data-testid="gem-name"]', '.title'

                ];



                for (const selector of gemNameSelectors) {

                    const element = document.querySelector(selector);

                    if (element) {

                        const text = element.textContent?.trim();

                        if (text && text.length > 3 && text.length < 100 && text !== 'Gemini') {

                            const gemTitle = `${text} - ${new Date().toLocaleString()}`;

                            return gemTitle;

                        }

                    }

                }



                // Fallback for gem conversations

                const gemFallback = `Gem Conversation - ${new Date().toLocaleTimeString()}`;

                return gemFallback;

            }

        }



        // Final fallback

        return fallbackTitle;

    }



    // Show a modal to pick a folder to add a conversation to

    function showAddConversationToFolderModal(url, title) {

        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());

        const modal = document.createElement('div');

        modal.className = 'easy-folders-modal';

        const modalPalette = getModalPalette();
        const defaultFontColor = getDefaultFolderFontColor();

        modal.style.cssText = `position:fixed;z-index:9999;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;

        function getContrastYIQ(hexcolor) {

            if (!hexcolor) return '#fff';

            hexcolor = hexcolor.replace('#', '');

            if (hexcolor.length === 3) hexcolor = hexcolor.split('').map(x => x + x).join('');

            const r = parseInt(hexcolor.substr(0, 2), 16);

            const g = parseInt(hexcolor.substr(2, 2), 16);

            const b = parseInt(hexcolor.substr(4, 2), 16);

            const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;

            return yiq >= 180 ? '#23272f' : '#fff';

        }

        const folderListHtml = folders.length === 0

            ? `<div data-easy-modal-subtext="true" style="margin:16px 0;text-align:center;">No folders available.<br>Create a folder first.</div>`

            : folders.map(f => {

                const bg = f.color || '#444';

                const fg = getContrastYIQ(f.color || '#444');

                const nbBadge = f.notebookId ? `<span style="display:inline-flex;align-items:center;margin-right:8px;vertical-align:middle;">${icons.notebookFolder}</span>` : '';
                return `<div class="easy-folders-folder-select" data-folder-id="${f.id}" style="padding:10px 18px;margin:6px 0;border-radius:8px;cursor:pointer;background:${bg};color:${fg};font-size:1.05em;transition:opacity 0.2s;border:none;display:flex;align-items:center;">${nbBadge}<span>${escapeHtml(f.name)}</span></div>`;

            }).join('');

        const linkedNbIds = new Set(folders.filter(f => f && f.notebookId).map(f => f.notebookId));
        const sidebarNotebooks = isPro() ? getSidebarNotebooks().filter(nb => !linkedNbIds.has(nb.notebookId)) : [];
        const notebookListHtml = sidebarNotebooks.length > 0
            ? `
                <div style="margin-top:8px;padding-top:10px;border-top:${modalPalette.rowBorder};">
                    <div data-easy-modal-subtext="true" style="font-size:0.82em;font-weight:600;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.04em;">Or Move to Gemini Notebook</div>
                    ${sidebarNotebooks.map(nb => `
                        <div class="easy-folders-notebook-select" data-notebook-id="${escapeHtml(nb.notebookId)}" data-notebook-title="${escapeHtml(nb.title)}" style="padding:9px 14px;margin:5px 0;border-radius:8px;cursor:pointer;${modalPalette.neutralButton}font-size:0.98em;display:flex;align-items:center;gap:8px;">
                            <span style="display:inline-flex;align-items:center;">${icons.notebookTransfer}</span>
                            <span>${escapeHtml(nb.title)}</span>
                        </div>
                    `).join('')}
                </div>
            `
            : '';

        modal.innerHTML = efHtml(`

          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 20px 24px;border-radius:12px;min-width:320px;max-width:420px;width:90%;display:flex;flex-direction:column;gap:16px;">

            <div style="font-family:'Google Sans',sans-serif;font-size:1.15em;font-weight:600;text-align:center;">Add Conversation to Folder</div>

            <div data-easy-modal-subtext="true" style="font-family:'Google Sans',sans-serif;font-size:0.95em;text-align:center;">${escapeHtml(title)}</div>

            <div style="max-height:340px;overflow-y:auto;width:100%;padding-right:4px;">${folderListHtml}${notebookListHtml}</div>

            <div style="display:flex;justify-content:center;">

              <button id="easy-folders-modal-cancel-btn" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;">Cancel</button>

            </div>

          </div>

        `);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        modal.querySelector('#easy-folders-modal-cancel-btn').onclick = () => modal.remove();

        modal.querySelectorAll('.easy-folders-folder-select').forEach(el => {

            el.onclick = () => {

                const folderId = el.getAttribute('data-folder-id');

                const folder = folders.find(f => f.id === folderId);

                if (!folder) return;

                if (folderContainsConversation(folder, { url, title })) {

                    showTemporaryMessage(`Already in "${folder.name}".`);

                } else {

                    const addedConv = { url, title, addedAt: new Date().toISOString(), source: 'sidebar-plus' };
                    folder.conversations.push(addedConv);
                    if (folder.notebookId) clearIgnoredConversationOnFolder(folder, addedConv);
                    folder.updatedAt = Date.now();

                    saveFolders();

                    updateFolderDisplay(); cleanupVestigialButtons();

                    if (folder.notebookId) {
                        maybeAutoMoveConvToNativeNotebook(folder, addedConv, null, null);
                    } else {
                        showTemporaryMessage(`Added to "${folder.name}".`);
                    }

                }

                modal.remove();

            };

            el.addEventListener('mouseenter', () => {

                el.style.opacity = '0.85';

            });

            el.addEventListener('mouseleave', () => {

                el.style.opacity = '1';

            });

        });

        modal.querySelectorAll('.easy-folders-notebook-select').forEach(el => {
            el.onclick = async () => {
                const nbId = el.getAttribute('data-notebook-id');
                const nbTitle = el.getAttribute('data-notebook-title');
                modal.remove();
                const convId = extractConversationId(url);
                if (!nbId || !nbTitle || !convId) {
                    showTemporaryMessage('Unable to resolve conversation or notebook ID.');
                    return;
                }
                showTemporaryMessage(`Moving "${title}" to Notebook "${nbTitle}"...`);
                const res = await transferSingleConversationToNativeNotebook({ id: convId, url, title }, nbTitle, nbId);
                if (res && res.ok) {
                    upsertConversationIntoLocalNotebook(nbId, { id: convId, title }, null);
                    showTemporaryMessage(`✅ Moved "${title}" to Notebook "${nbTitle}".`);
                } else {
                    showTemporaryMessage(`⚠️ Could not move "${title}" (${res?.reason || 'error'}).`);
                }
            };
        });

        modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });

    }



    // Patch plus button logic in injectPlusButtonsToGeminiSidebar

    function injectPlusButtonsToGeminiSidebar() {

        // Look for all possible conversation elements with more comprehensive selectors

        const conversationSelectors = [
            'recent-chat-list-item',
            '[data-test-id="conversation"]',
            '[data-test-id="conversation-item"]',
            '.chat-history a[href*="/app/"]',
            '.chat-history a[href*="/gem/"]',
            '[data-test-id="all-conversations"] a[href*="/app/"]',
            '[data-test-id="all-conversations"] a[href*="/gem/"]',
            '.bot-recent-chats-container a[href*="/app/"]',
            '.bot-recent-chats-container a[href*="/gem/"]',
            '[data-test-id="bot-recent-chats"] a[href*="/app/"]',
            '[data-test-id="bot-recent-chats"] a[href*="/gem/"]'
        ];

        let injectedCount = 0;
        let totalConversations = 0;

        conversationSelectors.forEach(selector => {
            const elements = document.querySelectorAll(selector);
            totalConversations += elements.length;

            elements.forEach(convoEl => {
                // Skip if this is not actually a conversation element
                if (!isConversationElement(convoEl)) return;

                let conversationId = extractConversationIdFromJslog(convoEl) ||
                    (convoEl.href && extractConversationId(convoEl.href)) ||
                    extractConversationIdFromElement(convoEl);

                if (!conversationId) return;

                // Ensure strict deduplication by ID anywhere in the DOM
                if (document.querySelector(`.easy-folders-plus-btn[data-conversation-id="${conversationId}"]`)) {
                    return;
                }

                let hostElement = convoEl;
                if (convoEl.tagName && convoEl.tagName.toLowerCase() === 'a') {
                    const hostCandidate = convoEl.closest('recent-chat-list-item,[data-test-id="conversation"],[data-test-id="conversation-item"],li,[role="listitem"],div[jslog*="BardVeMetadataKey"]');
                    if (hostCandidate && !isInsideEasyFolders(hostCandidate)) {
                        hostElement = hostCandidate;
                    }
                }

                if (!hostElement || isInsideEasyFolders(hostElement)) return;
                if (hostElement.querySelector(`.easy-folders-plus-btn[data-conversation-id="${conversationId}"]`)) return;

                hostElement.setAttribute('draggable', 'true');
                const title = extractConversationTitle(convoEl);



                let url;

                let dragType;



                // For regular conversations (not gem conversations)

                if (!window.location.pathname.includes('/gem/')) {

                    url = `https://gemini.google.com/app/${conversationId}`;

                    dragType = 'conversation';

                }

                // For gem conversations

                else {

                    const gemIdMatch = window.location.pathname.match(/\/gem\/([^\/]+)/);

                    if (!gemIdMatch) return;

                    const gemId = gemIdMatch[1];

                    url = `https://gemini.google.com/gem/${gemId}/${conversationId}`;

                    dragType = 'sidebar-conversation';

                }



                // Add dragstart handler to set drag data for folder drop

                hostElement.addEventListener('dragstart', (e) => {

                    e.dataTransfer.setData('text/plain', JSON.stringify({

                        type: dragType,

                        url: url,

                        title: title

                    }));

                });



                const plusBtn = document.createElement('button');

                plusBtn.className = 'easy-folders-plus-btn';
                plusBtn.title = 'Add conversation to folder';
                plusBtn.dataset.conversationId = conversationId;

                plusBtn.innerHTML = efHtml(`<svg width="12" height="12" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="7" y="2" width="2" height="12" rx="1" fill="currentColor"/><rect x="2" y="7" width="12" height="2" rx="1" fill="currentColor"/></svg>`);

                plusBtn.style.cssText = `

                    position: absolute !important;

                    left: 6px !important;

                    top: 50% !important;

                    transform: translateY(-50%) !important;

                    background: rgba(66, 133, 244, 0.9) !important;

                    border: 1px solid #4285f4 !important;

                    color: white !important;

                    padding: 3px !important;

                    cursor: pointer !important;

                    border-radius: 4px !important;

                    z-index: 999 !important;

                    opacity: 0 !important;
                    pointer-events: none !important;

                    visibility: visible !important;

                    transition: all 0.2s !important;

                    width: 20px !important;

                    height: 20px !important;

                    display: flex !important;

                    align-items: center !important;

                    justify-content: center !important;

                `;

                const showPlus = () => {
                    plusBtn.style.opacity = '1';
                    plusBtn.style.pointerEvents = 'auto';
                };
                const hidePlus = () => {
                    plusBtn.style.opacity = '0';
                    plusBtn.style.pointerEvents = 'none';
                };
                hostElement.addEventListener('mouseenter', showPlus);
                hostElement.addEventListener('mouseleave', hidePlus);
                plusBtn.addEventListener('mouseenter', showPlus);
                plusBtn.addEventListener('mouseleave', () => {
                    if (!hostElement.matches(':hover')) {
                        hidePlus();
                    }
                });

                plusBtn.addEventListener('click', (e) => {

                    e.preventDefault();

                    e.stopPropagation();

                    showAddConversationToFolderModal(url, title);

                });



                const aTag = hostElement.querySelector('a');
                if (aTag) {
                    aTag.style.position = 'relative';
                    aTag.insertBefore(plusBtn, aTag.firstChild);
                } else {
                    hostElement.style.position = 'relative';
                    hostElement.insertBefore(plusBtn, hostElement.firstChild);
                }

                injectedCount++;

                console.log(`[Easy Folders] Injected plus button for conversation: ${title} (ID: ${conversationId})`);

            });

        });



        console.log(`[Easy Folders] Plus button injection complete: ${injectedCount} injected out of ${totalConversations} total conversations found`);

        return injectedCount;

    }



    function isConversationElement(element) {
        if (!element) return false;

        // Skip if it's inside our extension's UI
        const isInExtensionUI = element.closest('.easy-folders-list') ||
            element.closest('.easy-folders-container') ||
            element.closest('.folder-item') ||
            element.closest('.conversation-item');
        if (isInExtensionUI) return false;

        const identity = extractConversationIdentityFromElement(element);
        const conversationId = identity.conversationId;
        const hasRecentConversationUrl = identity.normalizedUrl && /\/(app|gem|gems)\//.test(identity.normalizedUrl);
        if (!conversationId && !hasRecentConversationUrl) return false;

        const inNativeRecentUi = !!element.closest('recent-chat-list-item,[data-test-id="conversation"],[data-test-id="conversation-item"],.chat-history,[data-test-id="all-conversations"],.bot-recent-chats-container,[data-test-id="bot-recent-chats"]');
        if (!inNativeRecentUi) return false;

        const hasConversationContent = element.textContent && element.textContent.trim().length > 0;

        return hasConversationContent;
    }

    // Helper function to extract conversation ID from various element attributes

    function extractConversationIdFromElement(element) {
        if (!element) return null;

        // Try to find conversation ID in various attributes
        const attributes = ['data-conversation-id', 'data-id', 'id', 'data-test-id'];

        for (const attr of attributes) {
            const value = element.getAttribute(attr);
            if (value) {
                // Support c_ prefixed IDs, 16-char hex IDs, and other 8-32 char alphanumeric IDs
                const match = value.match(/c_([a-f0-9]+)/i) || value.match(/^([a-f0-9]{16})$/i) || value.match(/^([a-f0-9]{8,32})$/i);
                if (match) return match[1] || match[0];
            }
        }

        // Conservative text fallback: only explicit c_ IDs to avoid random hex matches.
        const textContent = element.textContent || '';
        const match = textContent.match(/c_([a-f0-9]+)/i);
        if (match) return match[1] || match[0];

        // Fallback to checking the element's href if it exists
        if (element.href) {
            const id = extractConversationId(element.href);
            if (id) return id;
        }

        return null;
    }



    // --- SMART CONVERSATION OBSERVER (for sidebar conversation buttons) ---

    function setupConversationObserver() {

        // This function is now handled by the consolidated observer

        // Initial injection for already existing conversations

        injectPlusButtonsToGeminiSidebar();

    }



    // --- TEMPORARY MESSAGE (Toast Notification) ---

    function showTemporaryMessage(message) {

        // Remove any existing message to prevent stacking

        const existingMessage = document.querySelector('.easy-folders-temp-message');

        if (existingMessage) {

            existingMessage.remove();

        }



        const messageEl = document.createElement('div');

        messageEl.className = 'easy-folders-temp-message';

        messageEl.textContent = message;

        messageEl.style.cssText = `

            position: fixed;

            top: 20px;

            right: 20px;

            background: var(--accent-color, #4285f4); /* Uses CSS variable for color */

            color: white;

            padding: 12px 16px;

            border-radius: 8px;

            z-index: 10000;

            font-size: 14px;

            box-shadow: 0 4px 12px rgba(0,0,0,0.3);

            font-family: 'Google Sans', sans-serif;

            animation: fadeInOut 3s ease-in-out forwards;

            pointer-events: none; /* Allow clicks to pass through */

        `;

        document.body.appendChild(messageEl);



        // Remove message after animation completes (defined in CSS)

        setTimeout(() => {

            if (messageEl.parentNode) {

                messageEl.remove();

            }

        }, 3000); // Matches CSS animation duration

    }



    // --- ON-SCREEN LOGGING ---

    // Resolve Gem ID by fetching the conversation URL and following redirects.
    // Gemini redirects /app/{convId} -> /gem/{gemId}/{convId} server-side.
    async function resolveGemIdViaFetch(conversationId) {
        if (!conversationId) return null;
        const url = `https://gemini.google.com/app/${conversationId}`;
        try { /* ignore */ 
            const res = await fetch(url, { method: 'GET', redirect: 'follow', credentials: 'include' });
            const finalUrl = res.url;
            if (finalUrl && finalUrl !== url) {
                const gemId = extractGemIdFromUrl(finalUrl);
                if (gemId) {
                    rememberConversationGemMapping(conversationId, gemId);
                    return gemId;
                }
            }
        } catch (e) {
            // Fetch failed silently
        }
        return null;
    }

    let bulkScanDebuggerContainer = null;
    let bulkScanDebuggerContent = null;

    function showBulkScanDebugger() {
        if (bulkScanDebuggerContainer) return;

        bulkScanDebuggerContainer = document.createElement('div');
        bulkScanDebuggerContainer.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            width: 450px;
            height: 300px;
            background-color: #000;
            color: #fff;
            border: 1px solid #333;
            border-radius: 8px;
            z-index: 99999999;
            display: flex;
            flex-direction: column;
            box-shadow: 0 4px 15px rgba(0,0,0,0.5);
            font-family: monospace;
            font-size: 12px;
            overflow: hidden;
            user-select: text;
        `;

        const header = document.createElement('div');
        header.style.cssText = `
            padding: 8px 12px;
            background-color: #222;
            border-bottom: 1px solid #444;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-weight: bold;
        `;
        header.innerText = 'Gem Scanner Debugger';

        const closeBtn = document.createElement('button');
        closeBtn.innerText = 'X';
        closeBtn.style.cssText = `
            background: none;
            border: none;
            color: #fff;
            cursor: pointer;
            font-weight: bold;
        `;
        closeBtn.onclick = () => hideBulkScanDebugger();
        header.appendChild(closeBtn);

        bulkScanDebuggerContent = document.createElement('div');
        bulkScanDebuggerContent.style.cssText = `
            flex: 1;
            overflow-y: auto;
            padding: 10px;
            white-space: pre-wrap;
            word-break: break-all;
        `;

        bulkScanDebuggerContainer.appendChild(header);
        bulkScanDebuggerContainer.appendChild(bulkScanDebuggerContent);
        document.body.appendChild(bulkScanDebuggerContainer);
    }

    function hideBulkScanDebugger() {
        if (bulkScanDebuggerContainer) {
            bulkScanDebuggerContainer.remove();
            bulkScanDebuggerContainer = null;
            bulkScanDebuggerContent = null;
        }
    }

    function logToBulkScanDebugger(message, color = '#fff') {
        if (!bulkScanDebuggerContent) return;
        const entry = document.createElement('div');
        entry.style.color = color;
        entry.style.marginBottom = '8px';
        entry.style.borderBottom = '1px solid #222';
        entry.style.paddingBottom = '8px';
        entry.innerText = message;
        bulkScanDebuggerContent.appendChild(entry);
        bulkScanDebuggerContent.scrollTop = bulkScanDebuggerContent.scrollHeight;
    }

    async function collectRecentGemConversationEntries(preloadedSnapshots = null) {
        console.log('[Easy Folders] Gem scan started.');

        if (isBulkScanCancelled) return [];
        const recentSnapshots = Array.isArray(preloadedSnapshots) && preloadedSnapshots.length >= 0
            ? preloadedSnapshots
            : await gatherAllRecentConversationElements({
                performScrollScan: true,
                maxCycles: 560,
                stepDelayMs: 85,
                stableCycleThreshold: 55,
                maxDurationMs: 95000
            });
        console.log(`[Easy Folders] Gem scan: ${recentSnapshots.length} unique conversations found.`);
        setBulkScanStatus(`Recent preload complete (${recentSnapshots.length}). Preparing Gem lookup queue...`);

        // Load persistent bulk-scan cache to avoid re-opening lookup tabs for previously-resolved URLs
        let bulkScanCache = {};
        const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
        await new Promise((res) => {
            if (!isContextValid()) {
                res();
                return;
            }
            try { /* ignore */ 
                chrome.storage.local.get(['easyFoldersBulkScanCache'], (result) => {
                    if (!isContextValid() || chrome.runtime.lastError) {
                        res();
                        return;
                    }
                    bulkScanCache = result.easyFoldersBulkScanCache || {};
                    const now = Date.now();
                    Object.keys(bulkScanCache).forEach(k => {
                        if (!bulkScanCache[k] || !bulkScanCache[k].updatedAt || (now - bulkScanCache[k].updatedAt) > CACHE_TTL_MS) {
                            delete bulkScanCache[k];
                        }
                    });
                    res();
                });
            } catch (error) {
                console.warn('[Easy Folders] Unable to read bulk scan cache. Continuing without cache:', error);
                res();
            }
        });

        if (isBulkScanCancelled) return [];
        const entries = [];
        const seenKeys = new Set();
        window.easyFoldersLastScan = { unmatchedGemIds: new Set() };
        const isLikelyConversationId = (value) => typeof value === 'string' && /^[a-z0-9]{8,64}$/i.test(value);

        let stats = { total: recentSnapshots.length, skippedNoGemId: 0, unresolvedFolder: 0, success: 0, fetched: 0 };

        showBulkScanModal();
        showBulkScanDebugger();

        const processQueue = [];

        for (let index = 0; index < recentSnapshots.length; index++) {
            if (isBulkScanCancelled) break;
            const snapshot = recentSnapshots[index];
            if (!snapshot) continue;

            const href = snapshot.href || '';
            const normalizedUrl = snapshot.normalizedUrl || (href ? normalizeConversationUrl(href) : '');
            const idFromUrl = extractConversationId(normalizedUrl || href);
            const conversationIdRaw = snapshot.conversationId || idFromUrl;
            if (!conversationIdRaw || !isLikelyConversationId(conversationIdRaw)) continue;

            const dedupeKey = idFromUrl
                ? `id:${idFromUrl.toLowerCase()}`
                : (normalizedUrl ? `url:${normalizedUrl.toLowerCase()}` : `id:${conversationIdRaw.toLowerCase()}`);
            if (seenKeys.has(dedupeKey)) continue;
            seenKeys.add(dedupeKey);

            processQueue.push({
                index,
                conversationIdRaw,
                normalizedUrl,
                href,
                displayTitle: snapshot.displayTitle || ''
            });
        }

        const totalToProcess = processQueue.length;
        bulkScanExpectedLookups = totalToProcess;
        bulkScanProcessedLookups = 0;
        bulkScanResolvedLookupTokens.clear();
        setBulkScanStatus(`Preparing ${totalToProcess} conversations for Gem lookup...`);
        if (totalToProcess > 0) {
            setBulkScanStatus(`Scanned 0 of ${totalToProcess} conversations...`);
        }
        let processedCount = 0;
        for (let queueIndex = 0; queueIndex < processQueue.length; queueIndex++) {
            if (isBulkScanCancelled) break;
            const item = processQueue[queueIndex];
            if (!item) continue;
            bulkScanCurrentQueueIndex = queueIndex;

            let itemCompleted = false;
            let retryCount = 0;
            while (!itemCompleted && !isBulkScanCancelled) {
                if (bulkScanPausedForCaptcha) {
                    const canContinue = await waitForBulkScanResumeOrCancel();
                    if (!canContinue) break;
                }

                try { /* ignore */ 
                    // Check persistent cache first to avoid opening lookup tab
                    let info = null;
                    let cacheHitWithNoGem = false;
                    try { /* ignore */ 
                        const cacheEntry = item.normalizedUrl ? bulkScanCache[item.normalizedUrl] : null;
                        if (cacheEntry && cacheEntry.gemId) {
                            info = {
                                gemId: cacheEntry.gemId,
                                url: cacheEntry.resolvedUrl || item.normalizedUrl || item.href,
                                gemTitle: cacheEntry.gemTitle,
                                conversationTitle: cacheEntry.title
                            };
                        } else if (cacheEntry && cacheEntry.gemId === null && cacheEntry.resolvedUrl !== undefined) {
                            // Previously checked and confirmed no Gem mapping for this conversation.
                            cacheHitWithNoGem = true;
                        } else {
                            logToBulkScanDebugger(`[CHECKING] ${item.displayTitle || item.conversationIdRaw}\nURL: ${item.normalizedUrl || item.href}`, '#60a5fa');
                            info = await resolveGemConversationInfoViaLookupTab(item.conversationIdRaw);
                            if (info && (!info.error || info.error === 'lookup-timeout-unresolved' || info.error === 'lookup-unresolved')) {
                                const cacheObj = {
                                    resolvedUrl: info.url ? info.url : (item.normalizedUrl || null),
                                    gemId: info.gemId ? info.gemId : null,
                                    gemTitle: info.gemTitle ? info.gemTitle : null,
                                    title: info.conversationTitle ? info.conversationTitle : null,
                                    updatedAt: Date.now()
                                };
                                try { /* ignore */  bulkScanCache[item.normalizedUrl || item.href || `idx_${item.index}`] = cacheObj; } catch (e) { }
                                try { /* ignore */  safeStorageSet({ easyFoldersBulkScanCache: bulkScanCache }); } catch (e) { }
                            }
                        }
                    } catch (e) {
                        console.warn('[Easy Folders] Bulk scan cache check failed:', e);
                    }

                    if (info && info.error) {
                        if (isLookupRetryableError(info.error)) {
                            retryCount += 1;
                            if (bulkScanPausedForCaptcha) {
                                const canContinue = await waitForBulkScanResumeOrCancel();
                                if (!canContinue) break;
                            }
                            if (retryCount <= 4) {
                                await sleep(180);
                                continue;
                            }
                        }
                        console.warn(`[Easy Folders] Gem scan lookup failed for ${item.conversationIdRaw}:`, info.error);
                        const displayReason = (info.error === 'lookup-timeout-unresolved' || info.error === 'lookup-unresolved')
                            ? 'Not a Gem Conversation'
                            : info.error;
                        logToBulkScanDebugger(`[SKIPPED] ${item.displayTitle || item.conversationIdRaw}\nURL: ${item.normalizedUrl || item.href}\nReason: ${displayReason}`, '#ff6b6b');
                        stats.skippedNoGemId++;
                        itemCompleted = true;
                        continue;
                    }

                    if (info && info.gemId) {
                        const gemId = info.gemId;
                        const folder = findGemFolderByGemId(gemId);

                        const url = info.url || item.normalizedUrl || item.href || `https://gemini.google.com/gem/${gemId}/${item.conversationIdRaw}`;
                        const compKey = getConversationComparisonKeyFromUrl(url);
                        const finalKey = compKey
                            ? `key:${compKey}`
                            : `id:${item.conversationIdRaw.toLowerCase()}`;

                        // Second layer of dedup for Gem ID + URL combos
                        if (!seenKeys.has(finalKey)) {
                            seenKeys.add(finalKey);
                            entries.push({
                                folderId: folder ? folder.id : null,
                                folderName: folder ? folder.name : null,
                                gemId: gemId,
                                gemTitle: info.gemTitle,
                                displayTitle: info.conversationTitle || item.displayTitle || summarizeConversationFromUrl(url),
                                url,
                                comparisonKey: compKey,
                                normalizedConversationId: item.conversationIdRaw.toLowerCase(),
                                conversationId: item.conversationIdRaw
                            });

                            if (!folder) {
                                window.easyFoldersLastScan.unmatchedGemIds.add(gemId);
                                stats.unresolvedFolder++;
                            }
                            stats.success++;
                            const finalGemTitle = info.gemTitle || (folder ? folder.name : null) || 'Unknown';
                            logToBulkScanDebugger(`[MATCH] ${info.conversationTitle || item.displayTitle || summarizeConversationFromUrl(url)}\nGem ID: ${gemId}\nGem Title: ${finalGemTitle}\nURL: ${url}`, '#4ade80');
                        }
                    } else if (cacheHitWithNoGem || !info) {
                        logToBulkScanDebugger(`[SKIPPED] ${item.displayTitle || item.conversationIdRaw}\nURL: ${item.normalizedUrl || item.href}\nReason: Not a Gem Conversation`, '#a1a1aa');
                        stats.skippedNoGemId++;
                    }

                    itemCompleted = true;
                } catch (error) {
                    retryCount += 1;
                    if (retryCount <= 3) {
                        await sleep(180);
                        continue;
                    }
                    console.error('[Easy Folders] Gem scan queue item failed:', error);
                    logToBulkScanDebugger(`[ERROR] ${item.displayTitle || item.conversationIdRaw}\nURL: ${item.normalizedUrl || item.href}\nReason: ${String(error)}`, '#ef4444');
                    stats.skippedNoGemId++;
                    itemCompleted = true;
                }
            }

            if (isBulkScanCancelled) {
                break;
            }
            processedCount++;
            updateBulkScanProgress(processedCount, totalToProcess);
        }

        if (isBulkScanCancelled) {
            // Harvest remaining cached successes for immediate partial results.
            for (let j = processedCount; j < processQueue.length; j++) {
                const item = processQueue[j];
                if (!item) continue;
                const cacheEntry = item.normalizedUrl ? bulkScanCache[item.normalizedUrl] : null;
                if (cacheEntry && cacheEntry.gemId) {
                    const gemId = cacheEntry.gemId;
                    const folder = findGemFolderByGemId(gemId);
                    const url = cacheEntry.resolvedUrl || item.normalizedUrl || item.href || `https://gemini.google.com/gem/${gemId}/${item.conversationIdRaw}`;
                    const compKey = getConversationComparisonKeyFromUrl(url);
                    const finalKey = compKey ? `key:${compKey}` : `id:${item.conversationIdRaw.toLowerCase()}`;
                    if (seenKeys.has(finalKey)) continue;
                    seenKeys.add(finalKey);
                    entries.push({
                        folderId: folder ? folder.id : null,
                        folderName: folder ? folder.name : null,
                        gemId: gemId,
                        gemTitle: cacheEntry.gemTitle,
                        displayTitle: cacheEntry.title || item.displayTitle || summarizeConversationFromUrl(url),
                        url,
                        comparisonKey: compKey,
                        normalizedConversationId: item.conversationIdRaw.toLowerCase(),
                        conversationId: item.conversationIdRaw
                    });
                    stats.success++;
                }
            }
        }

        if (isBulkScanCancelled) return entries;
        updateBulkScanProgress(processedCount, totalToProcess);
        await collectGemHomeRecentEntriesByNavigation(entries, seenKeys, stats);

        console.log(`[Easy Folders] Gem scan complete. TotalFound:${stats.total}, Processed:${totalToProcess}, GemsFound:${stats.success}, NeedsFolder:${stats.unresolvedFolder}`);
        return entries;
    }

    function getGemHomeRecentRows() {
        const selectors = [
            '.bot-recent-chats-container recent-chat-list-item',
            '[data-test-id="bot-recent-chats"] recent-chat-list-item'
        ];
        return Array.from(document.querySelectorAll(selectors.join(',')))
            .filter(row => row && !isInsideEasyFolders(row));
    }

    function getGemHomeRecentRowTitle(row) {
        if (!row) return '';
        const titleElement = row.querySelector('[data-test-id="recent-chat-list-item-text"], .recent-chat-list-item-text');
        const title = (titleElement?.textContent || '').trim();
        if (title) return title;

        const fallback = (row.innerText || row.textContent || '').trim();
        const parts = fallback.split(/\n+/).map(part => part.trim()).filter(Boolean);
        return parts.length > 1 ? parts[parts.length - 1] : (parts[0] || '');
    }

    async function waitForLocationMatch(predicate, timeoutMs = 6000) {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            if (predicate(window.location.href)) {
                return window.location.href;
            }
            await sleep(120);
        }
        return predicate(window.location.href) ? window.location.href : null;
    }

    async function waitForGemHomeRows(timeoutMs = 6000) {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            const rows = getGemHomeRecentRows();
            if (rows.length > 0) return rows;
            await sleep(120);
        }
        return getGemHomeRecentRows();
    }

    async function returnToGemHome(gemHomeUrl) {
        if (normalizeConversationUrl(window.location.href) === normalizeConversationUrl(gemHomeUrl)) {
            return true;
        }

        try { /* ignore */ 
            history.back();
            await waitForLocationMatch(url => normalizeConversationUrl(url) === normalizeConversationUrl(gemHomeUrl), 5000);
        } catch (error) {
            console.warn('[Easy Folders] Unable to return to gem home with history:', error);
        }

        if (normalizeConversationUrl(window.location.href) !== normalizeConversationUrl(gemHomeUrl)) {
            console.warn('[Easy Folders] Unable to return to gem home after resolving Recent row.');
            return false;
        }

        await waitForGemHomeRows();
        return true;
    }

    async function collectGemHomeRecentEntriesByNavigation(entries, seenKeys, stats) {
        const gemHomeUrl = normalizeConversationUrl(window.location.href);
        const gemId = extractGemIdFromUrl(gemHomeUrl);
        const currentConversationId = extractConversationId(gemHomeUrl);
        if (!gemId || currentConversationId) {
            return;
        }

        const initialRows = getGemHomeRecentRows();
        if (initialRows.length === 0) {
            return;
        }
        const gemTitle = resolveGemTitleFromCurrentPage(gemId);

        for (let index = 0; index < initialRows.length; index++) {
            const returnedHome = await returnToGemHome(gemHomeUrl);
            if (!returnedHome) break;
            const rows = await waitForGemHomeRows();
            const row = rows[index];
            if (!row) continue;

            const title = getGemHomeRecentRowTitle(row);

            try { /* ignore */ 
                showRecentAutoLoadNotice(`Resolving Gem conversation ${index + 1}/${initialRows.length}...`);
                if (!clickRecentElement(row)) {
                    continue;
                }

                const resolvedUrl = await waitForLocationMatch(url => {
                    const normalized = normalizeConversationUrl(url);
                    return extractGemIdFromUrl(normalized) === gemId && !!extractConversationId(normalized);
                }, 7000);

                if (!resolvedUrl) {
                    console.warn(`[Easy Folders] Gem Recent row did not navigate to a conversation: "${title}"`);
                    continue;
                }

                const normalizedUrl = normalizeConversationUrl(resolvedUrl) || resolvedUrl;
                const conversationId = extractConversationId(normalizedUrl);
                if (!conversationId) {
                    stats.skippedNoGemId++;
                    continue;
                }
                const conversationGemTitle = resolveGemTitleFromCurrentPage(gemId) || gemTitle;

                const comparisonKey = getConversationComparisonKeyFromUrl(normalizedUrl);
                const dedupKey = comparisonKey || conversationId.toLowerCase();
                if (dedupKey && seenKeys.has(dedupKey)) {
                    continue;
                }
                if (dedupKey) seenKeys.add(dedupKey);

                const folder = findGemFolderByGemId(gemId);
                if (!folder) {
                    window.easyFoldersLastScan.unmatchedGemIds.add(gemId);
                    stats.unresolvedFolder++;
                }

                entries.push({
                    folderId: folder ? folder.id : null,
                    folderName: folder ? folder.name : null,
                    gemId,
                    gemTitle: isValidGemName(conversationGemTitle) ? conversationGemTitle : gemTitle,
                    displayTitle: title || summarizeConversationFromUrl(normalizedUrl),
                    url: normalizedUrl,
                    comparisonKey,
                    normalizedConversationId: conversationId.toLowerCase(),
                    conversationId
                });
                stats.success++;
                console.log(`[Easy Folders] Gem scan resolved Recent row: ${normalizedUrl}`);
            } catch (error) {
                console.error(`[Easy Folders] Gem scan navigation failed for Recent row "${title}":`, error);
            }
        }

        await returnToGemHome(gemHomeUrl);
    }

    const NATIVE_RECENT_ELEMENT_SELECTORS = [
        'recent-chat-list-item',
        '[data-test-id="conversation"]',
        '[data-test-id="conversation-item"]',
        '[role="button"][jslog*="BardVeMetadataKey"]',
        'div[jslog*="BardVeMetadataKey"]',
        '.chat-history a[href*="/app/"]',
        '.chat-history a[href*="/gem/"]',
        '[data-test-id="all-conversations"] a[href*="/app/"]',
        '[data-test-id="all-conversations"] a[href*="/gem/"]',
        '.bot-recent-chats-container a[href*="/app/"]',
        '.bot-recent-chats-container a[href*="/gem/"]',
        '[data-test-id="bot-recent-chats"] a[href*="/app/"]',
        '[data-test-id="bot-recent-chats"] a[href*="/gem/"]'
    ];

    function isLikelyNativeRecentElement(element) {
        if (!element || isInsideEasyFolders(element)) return false;
        if (element.closest('.easy-folders-container, .easy-folders-modal')) return false;
        if (element.classList?.contains('easy-folders-plus-btn') || element.classList?.contains('easy-folders-gem-plus-btn')) return false;
        if (element.closest('.easy-folders-plus-btn, .easy-folders-gem-plus-btn')) return false;
        if (element.matches && element.matches('recent-chat-list-item,[data-test-id="conversation"],[data-test-id="conversation-item"]')) return true;
        if (element.closest && element.closest('.chat-history,[data-test-id="all-conversations"],.bot-recent-chats-container,[data-test-id="bot-recent-chats"]')) return true;
        return false;
    }

    function findRecentElementForGemEntry(entry) {
        if (!entry) return null;
        const targetConversationId = (entry.conversationId || extractConversationId(entry.url || '') || '').toLowerCase();
        if (!targetConversationId) return null;

        const elements = Array.from(document.querySelectorAll(NATIVE_RECENT_ELEMENT_SELECTORS.join(',')))
            .filter(element => isLikelyNativeRecentElement(element));

        return elements.find(element => {
            const href = extractHrefFromConversationElement(element);
            const conversationId = extractConversationIdFromJslog(element) ||
                extractConversationId(href || '') ||
                extractConversationIdFromElement(element);
            return conversationId && conversationId.toLowerCase() === targetConversationId;
        }) || null;
    }

    function clickRecentElement(element) {
        if (!element) return false;
        if (!isLikelyNativeRecentElement(element)) return false;

        const preferredSelectors = [
            'a[href*="/app/"]',
            'a[href*="/gem/"]',
            'a[href*="/gems/"]',
            'recent-chat-list-item',
            '[data-test-id="conversation"]',
            '[data-test-id="conversation-item"]',
            'div[jslog*="BardVeMetadataKey"]',
            '[role="button"][jslog*="BardVeMetadataKey"]'
        ];

        let clickable = null;
        if (element.matches && element.matches(preferredSelectors.join(','))) {
            clickable = element;
        } else {
            clickable = element.querySelector(preferredSelectors.join(','));
        }

        if (clickable && clickable.matches && clickable.matches('.easy-folders-plus-btn, .easy-folders-gem-plus-btn')) {
            clickable = null;
        }
        if (clickable && clickable.closest && clickable.closest('.easy-folders-plus-btn, .easy-folders-gem-plus-btn')) {
            clickable = null;
        }
        if (!clickable || typeof clickable.click !== 'function') {
            return false;
        }

        try { /* ignore */ 
            clickable.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
            clickable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
            clickable.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        } catch (error) {
            clickable.click();
        }
        return true;
    }

    async function returnToOriginalScanUrl(originalUrl) {
        const normalizedOriginalUrl = normalizeConversationUrl(originalUrl);
        if (!normalizedOriginalUrl || normalizeConversationUrl(window.location.href) === normalizedOriginalUrl) {
            return true;
        }

        try { /* ignore */ 
            history.back();
            await waitForLocationMatch(url => normalizeConversationUrl(url) === normalizedOriginalUrl, 6000);
        } catch (error) {
            console.warn('[Easy Folders] Unable to return after gem title conversation lookup:', error);
        }

        return normalizeConversationUrl(window.location.href) === normalizedOriginalUrl;
    }

    function findNativeConversationElementByUrl(url) {
        const targetConversationId = (extractConversationId(url) || '').toLowerCase();
        if (!targetConversationId) return null;

        const elements = Array.from(document.querySelectorAll(NATIVE_RECENT_ELEMENT_SELECTORS.join(',')))
            .filter(element => isLikelyNativeRecentElement(element));

        return elements.find(element => {
            const href = extractHrefFromConversationElement(element);
            const conversationId = extractConversationIdFromJslog(element) ||
                extractConversationId(href || '') ||
                extractConversationIdFromElement(element);
            return conversationId && conversationId.toLowerCase() === targetConversationId;
        }) || null;
    }

    function tryNativeConversationNavigation(url) {
        const nativeElement = findNativeConversationElementByUrl(url);
        if (!nativeElement) return false;
        return clickRecentElement(nativeElement);
    }

    async function softNavigateToUrl(url, options = {}) {
        if (!url) return;
        const normalizedUrl = normalizeConversationUrl(url) || url;
        const currentUrl = normalizeConversationUrl(window.location.href);
        const preferDirect = !!options.preferDirect;

        if (preferDirect) {
            if (currentUrl === normalizedUrl) return;
            window.location.href = normalizedUrl;
            return;
        }

        if (tryNativeConversationNavigation(normalizedUrl)) {
            const navigatedUrl = await waitForLocationMatch(
                candidate => normalizeConversationUrl(candidate) === normalizedUrl,
                1600
            );
            if (navigatedUrl && normalizeConversationUrl(navigatedUrl) === normalizedUrl) {
                console.log("[Easy Folders] Navigate: opened via native sidebar click", normalizedUrl);
                return;
            }
            console.warn("[Easy Folders] Navigate: native sidebar click did not navigate, falling back to direct URL", normalizedUrl);
        }

        if (currentUrl === normalizedUrl) {
            return;
        }
        console.log("[Easy Folders] Navigate: native row not found, falling back to URL navigation", normalizedUrl);
        window.location.href = normalizedUrl;
    }

    async function resolveGemTitleByRecentConversationNavigation(entry, originalUrl) {
        const gemId = sanitizeGemId(entry?.gemId);
        const conversationId = (entry?.conversationId || extractConversationId(entry?.url || '') || '').toLowerCase();
        if (!gemId || !conversationId) return null;

        const recentElement = findRecentElementForGemEntry(entry);
        if (!recentElement) return null;

        showRecentAutoLoadNotice(`Resolving Gem folder name for "${entry.displayTitle || 'conversation'}"...`);
        if (!clickRecentElement(recentElement)) return null;

        const navigatedUrl = await waitForLocationMatch(url => {
            const urlGemId = extractGemIdFromUrl(url);
            const urlConversationId = extractConversationId(url);
            return urlGemId &&
                urlConversationId &&
                urlGemId.toLowerCase() === gemId.toLowerCase() &&
                urlConversationId.toLowerCase() === conversationId;
        }, 9000);

        if (!navigatedUrl) {
            await returnToOriginalScanUrl(originalUrl);
            return null;
        }

        const title = await waitForGemTitleFromCurrentPage(gemId, 9000);
        await returnToOriginalScanUrl(originalUrl);
        await sleep(300);

        if (isValidGemName(title)) {
            entry.gemTitle = title;
            rememberGemTitle(gemId, title);
            return title;
        }

        return null;
    }

    async function resolveMissingGemTitlesByRecentNavigation(entries) {
        if (!Array.isArray(entries) || entries.length === 0) return;

        const originalUrl = window.location.href;
        const gemIdsNeedingTitles = new Set(entries
            .filter(entry => {
                if (!entry || !entry.gemId) return false;
                if (isValidGemName(entry.gemTitle) || getCachedGemTitle(entry.gemId)) return false;
                const folder = findGemFolderByGemId(entry.gemId);
                return !folder || isGenericGemName(folder.name);
            })
            .map(entry => sanitizeGemId(entry.gemId))
            .filter(Boolean)
            .map(gemId => gemId.toLowerCase()));

        if (gemIdsNeedingTitles.size === 0) return;

        for (const gemIdLower of gemIdsNeedingTitles) {
            await returnToOriginalScanUrl(originalUrl);
            const entry = entries.find(candidate =>
                candidate &&
                sanitizeGemId(candidate.gemId)?.toLowerCase() === gemIdLower &&
                !isValidGemName(candidate.gemTitle)
            );
            if (!entry) continue;

            const title = await resolveGemTitleViaLookupTab(entry.gemId);
            if (isValidGemName(title)) {
                entries.forEach(candidate => {
                    if (candidate && sanitizeGemId(candidate.gemId)?.toLowerCase() === gemIdLower) {
                        candidate.gemTitle = title;
                    }
                });
            }
        }

        await returnToOriginalScanUrl(originalUrl);
    }

    function findGemFolderByGemId(gemId) {
        const normalizedGemId = sanitizeGemId(gemId);
        if (!normalizedGemId) return null;
        return folders.find(folder =>
            folder.gemId && String(folder.gemId).toLowerCase() === String(normalizedGemId).toLowerCase()
        ) || null;
    }

    function buildUniqueFolderName(baseName, excludeFolderId = null) {
        const preferred = (baseName || '').trim() || 'Untitled Gem';
        const existing = new Set(folders
            .filter(folder => !excludeFolderId || folder.id !== excludeFolderId)
            .map(folder => (folder.name || '').trim().toLowerCase()));
        if (!existing.has(preferred.toLowerCase())) {
            return preferred;
        }

        let suffix = 2;
        while (existing.has(`${preferred} (${suffix})`.toLowerCase())) {
            suffix += 1;
        }
        return `${preferred} (${suffix})`;
    }

    function normalizeGemTitleForFolder(rawTitle, fallbackGemId) {
        const fromRaw = cleanGemDisplayName(rawTitle || '')
            .replace(/\s*[-|–]\s*(Google\s*)?Gemini.*$/i, '')
            .trim();
        if (isValidGemName(fromRaw)) {
            return fromRaw;
        }

        if (fallbackGemId) {
            const formatted = String(fallbackGemId)
                .split('-')
                .filter(Boolean)
                .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');
            if (isValidGemName(formatted)) {
                return formatted;
            }
        }

        return `Gem ${String(fallbackGemId || '').trim()}`.trim();
    }

    function getGemTitleHintsForGem(entries, gemId) {
        const normalizedGemId = sanitizeGemId(gemId);
        if (!normalizedGemId || !Array.isArray(entries)) return [];

        const folder = findGemFolderByGemId(normalizedGemId);
        const hintCandidates = [
            getCachedGemTitle(normalizedGemId),
            folder && isValidGemName(folder.name) ? folder.name : null,
            ...entries
                .filter(entry => entry && sanitizeGemId(entry.gemId)?.toLowerCase() === normalizedGemId.toLowerCase())
                .flatMap(entry => [
                    entry.gemTitle,
                    entry.gemName,
                    entry.resolvedGemTitle,
                    entry.sourceGemTitle
                ])
        ];

        return hintCandidates
            .filter(title => title && String(title).trim())
            .map(title => normalizeGemTitleForFolder(title, normalizedGemId))
            .filter(title => isValidGemName(title));
    }

    function resolveGemTitleFromCurrentPage(gemId) {
        const normalizedGemId = sanitizeGemId(gemId);
        if (!normalizedGemId) return null;

        const currentPageSelectors = [
            '.bot-name-container',
            '.bot-name-text',
            '.bot-name',
            '[class*="bot-name-container"]',
            '[class*="bot-name-text"]',
            '[data-test-id="bot-name"]',
            '[data-test-id="gem-name"]',
            '[data-test-id="gem-title"]',
            '.gem-name',
            '.gem-title',
            'bots-chat-window .gds-headline-m'
        ];

        for (const selector of currentPageSelectors) {
            const candidate = cleanGemDisplayName(document.querySelector(selector)?.textContent);
            if (isValidGemName(candidate)) {
                rememberGemTitle(normalizedGemId, candidate);
                return candidate;
            }
        }

        const gemLinks = Array.from(document.querySelectorAll('a[href*="/gem/"], a[href*="/gems/"]'));
        for (const link of gemLinks) {
            const linkGemId = extractGemIdFromUrl(link.href);
            if (!linkGemId || String(linkGemId).toLowerCase() !== String(normalizedGemId).toLowerCase()) {
                continue;
            }
            const source = link.closest('[data-test-id="gem-card"], recent-chat-list-item, .gds-list-item, .gds-menu-item') || link;
            const candidate = deriveGemDisplayName(source, link, normalizedGemId);
            if (isValidGemName(candidate)) {
                rememberGemTitle(normalizedGemId, candidate);
                return candidate;
            }
        }

        return null;
    }

    async function resolveGemTitleFromGemPage(gemId) {
        const normalizedGemId = sanitizeGemId(gemId);
        if (!normalizedGemId) return null;

        const gemUrl = `https://gemini.google.com/gem/${encodeURIComponent(normalizedGemId)}`;
        try { /* ignore */ 
            const response = await fetch(gemUrl, { method: 'GET', redirect: 'follow', credentials: 'include' });
            if (!response || !response.ok) return null;

            const html = await response.text();
            if (!html) return null;

            const parser = new DOMParser();
            const doc = parser.parseFromString(efHtml(html), 'text/html');
            const candidates = [
                doc.querySelector('meta[property="og:title"]')?.getAttribute('content'),
                doc.querySelector('meta[name="title"]')?.getAttribute('content'),
                doc.querySelector('title')?.textContent
            ].filter(Boolean);

            for (const candidate of candidates) {
                const normalized = normalizeGemTitleForFolder(candidate, normalizedGemId);
                if (isValidGemName(normalized)) {
                    return normalized;
                }
            }
        } catch (error) {
            console.warn(`[Easy Folders] Unable to resolve gem title for ${normalizedGemId}:`, error);
        }

        return null;
    }

    function resolveGemConversationInfoViaLookupTab(conversationId) {
        if (!conversationId || !isContextValid()) return Promise.resolve(null);
        return Promise.race([
            new Promise(resolve => {
                chrome.runtime.sendMessage({
                    type: "resolveGemConversationInfoInLookupTab",
                    conversationId
                }, (response) => {
                    if (!isContextValid()) {
                        resolve(null);
                        return;
                    }
                    if (response && response.token) {
                        bulkScanResolvedLookupTokens.add(response.token);
                    }
                    if (response && response.token && bulkScanAttentionState?.token === response.token) {
                        clearBulkScanCaptchaWarning();
                    }
                    resolve(response || null);
                });
            }),
            new Promise(resolve => {
                setTimeout(() => resolve({ gemId: null, error: 'lookup-client-timeout' }), 210000);
            })
        ]);
    }
    function resolveGemTitleViaLookupTab(gemId) {
        const normalizedGemId = sanitizeGemId(gemId);
        if (!normalizedGemId || !isContextValid()) return Promise.resolve(null);

        return new Promise(resolve => {
            chrome.runtime.sendMessage({
                type: 'resolveGemTitleInLookupTab',
                gemId: normalizedGemId
            }, (response) => {
                if (!isContextValid()) {
                    resolve(null);
                    return;
                }
                if (response && response.token) {
                    bulkScanResolvedLookupTokens.add(response.token);
                }
                if (response && response.token && bulkScanAttentionState?.token === response.token) {
                    clearBulkScanCaptchaWarning();
                }

                const title = response && response.title;
                if (isValidGemName(title)) {
                    rememberGemTitle(normalizedGemId, title);
                    resolve(title);
                } else {
                    resolve(null);
                }
            });
        });
    }

    async function waitForGemTitleFromCurrentPage(gemId, timeoutMs = 7000) {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            if (isCaptchaPresent(startedAt)) {
                chrome.runtime.sendMessage({ type: 'captchaDetected', token: getGemTitleLookupTokenFromUrl() || getGemConversationLookupTokenFromUrl(), reason: 'title-lookup-captcha-dom' });
                while (isCaptchaPresent(startedAt)) {
                    await sleep(100);
                    timeoutMs += 1000;
                }
            }
            const title = resolveGemTitleFromCurrentPage(gemId);
            if (isValidGemName(title)) {
                return title;
            }
            await sleep(150);
        }
        return resolveGemTitleFromCurrentPage(gemId);
    }

    async function resolveGemTitleByNavigation(gemId) {
        const normalizedGemId = sanitizeGemId(gemId);
        if (!normalizedGemId) return null;

        const originalUrl = window.location.href;
        const originalNormalizedUrl = normalizeConversationUrl(originalUrl);
        const targetUrl = `https://gemini.google.com/gem/${encodeURIComponent(normalizedGemId)}`;

        try { /* ignore */ 
            if (
                extractGemIdFromUrl(window.location.href) !== normalizedGemId ||
                extractConversationId(window.location.href)
            ) {
                window.location.href = targetUrl;
                await waitForLocationMatch(url =>
                    extractGemIdFromUrl(url) === normalizedGemId && !extractConversationId(url),
                    8000
                );
            }

            const title = await waitForGemTitleFromCurrentPage(normalizedGemId);
            return isValidGemName(title) ? title : null;
        } catch (error) {
            console.warn(`[Easy Folders] Unable to resolve gem title by navigation for ${normalizedGemId}:`, error);
            return null;
        } finally {
            if (originalNormalizedUrl && normalizeConversationUrl(window.location.href) !== originalNormalizedUrl) {
                try { /* ignore */ 
                    history.back();
                    await waitForLocationMatch(url => normalizeConversationUrl(url) === originalNormalizedUrl, 5000);
                } catch (error) {
                    console.warn('[Easy Folders] Unable to return after gem title lookup:', error);
                }

                if (normalizeConversationUrl(window.location.href) !== originalNormalizedUrl) {
                    window.location.href = originalUrl;
                    await waitForLocationMatch(url => normalizeConversationUrl(url) === originalNormalizedUrl, 5000);
                }
            }
        }
    }

    function cacheCurrentGemTitleFromPage() {
        const currentGemId = extractGemIdFromUrl(window.location.href);
        if (!currentGemId) return;
        const currentTitle = resolveGemTitleFromCurrentPage(currentGemId);
        if (isValidGemName(currentTitle)) {
            rememberGemTitle(currentGemId, currentTitle);
        }
    }

    async function resolveGemFolderTitle(gemId, titleHints = []) {
        for (const hint of titleHints) {
            const normalizedHint = normalizeGemTitleForFolder(hint, gemId);
            if (isValidGemName(normalizedHint)) {
                rememberGemTitle(gemId, normalizedHint);
                return normalizedHint;
            }
        }

        const cachedTitle = getCachedGemTitle(gemId);
        if (isValidGemName(cachedTitle)) {
            return cachedTitle;
        }

        const currentTitle = resolveGemTitleFromCurrentPage(gemId);
        if (isValidGemName(currentTitle)) {
            rememberGemTitle(gemId, currentTitle);
            return currentTitle;
        }

        const fetchedTitle = await resolveGemTitleFromGemPage(gemId);
        if (isValidGemName(fetchedTitle)) {
            rememberGemTitle(gemId, fetchedTitle);
            return fetchedTitle;
        }

        const lookupTitle = await resolveGemTitleViaLookupTab(gemId);
        if (isValidGemName(lookupTitle)) {
            rememberGemTitle(gemId, lookupTitle);
            return lookupTitle;
        }

        return null;
    }

    async function ensureGemFoldersForEntries(entries) {
        let result = { created: 0, renamed: 0, unresolved: 0 };
        if (!Array.isArray(entries) || entries.length === 0) {
            return result;
        }

        const gemIdsToEnsure = Array.from(new Set(entries
            .filter(entry => {
                if (!entry || !entry.gemId) return false;
                const folder = findGemFolderByGemId(entry.gemId);
                return !entry.folderId || !folder || isGenericGemName(folder.name) || !isValidGemName(folder.name);
            })
            .map(entry => sanitizeGemId(entry.gemId))
            .filter(Boolean)));

        if (gemIdsToEnsure.length === 0) {
            return result;
        }

        for (const gemId of gemIdsToEnsure) {
            const titleHints = getGemTitleHintsForGem(entries, gemId);
            const resolvedTitle = await resolveGemFolderTitle(gemId, titleHints);

            if (isValidGemName(resolvedTitle)) {
                entries.forEach(entry => {
                    if (sanitizeGemId(entry.gemId) === gemId) {
                        entry.gemTitle = resolvedTitle;
                    }
                });

                const existingFolder = findGemFolderByGemId(gemId);
                if (existingFolder && (!isValidGemName(existingFolder.name) || isGenericGemName(existingFolder.name))) {
                    existingFolder.name = buildUniqueFolderName(resolvedTitle, existingFolder.id);
                    result.renamed++;
                }
            } else {
                result.unresolved++;
            }
        }

        if (result.renamed > 0) {
            saveFolders();
            updateFolderDisplay();
        }

        return result;
    }


    function findMissingGemFolderEntries(recentEntries) {
        console.group('[Easy Folders] DEBUG: findMissingGemFolderEntries');
        const missing = [];
        if (!Array.isArray(recentEntries) || recentEntries.length === 0) {
            console.log('No recent entries to check.');
            console.groupEnd();
            return missing;
        }

        console.log(`Checking ${recentEntries.length} candidates against existing folder contents...`);

        recentEntries.forEach(entry => {
            if (!entry || !entry.gemId) return;

            // Resolve folder: use entry.folderId if set, otherwise try to find by gemId
            const folder = entry.folderId
                ? folders.find(f => f.id === entry.folderId)
                : findGemFolderByGemId(entry.gemId);

            if (!folder) {
                // If no folder exists for this Gem, it's definitely "missing" from folders
                console.log(`[NEW-GEM] Candidate "${entry.displayTitle}" (Gem: ${entry.gemId}) has no folder yet. Adding to missing list.`);
                missing.push(entry);
                return;
            }

            if (!Array.isArray(folder.conversations)) {
                folder.conversations = [];
            }

            const exists = folder.conversations.some(conv => conversationMatchesEntryMetadata(conv, entry));

            if (!exists) {
                // Ensure the entry has the folderId/name for the modal to display it correctly
                entry.folderId = folder.id;
                entry.folderName = folder.name;
                console.log(`[NEW] Candidate "${entry.displayTitle}" (ID: ${entry.conversationId}) is NOT in folder "${folder.name}". Adding to missing list.`);
                missing.push(entry);
            } else {
                console.log(`[EXISTS] Candidate "${entry.displayTitle}" (ID: ${entry.conversationId}) IS ALREADY in folder "${folder.name}". Skipped.`);
            }
        });

        console.log(`Found ${missing.length} missing entries total.`);
        console.groupEnd();
        return missing;
    }

    function getUniqueBulkCreatedFolderColor(usedColors = new Set()) {
        const palette = [
            '#4285f4', '#34a853', '#fbbc05', '#ea4335', '#00acc1',
            '#7cb342', '#ff7043', '#8e24aa', '#5c6bc0', '#00897b',
            '#c0ca33', '#f4511e', '#6d4c41', '#039be5', '#9ccc65',
            '#d81b60', '#43a047', '#fb8c00', '#3949ab', '#546e7a'
        ];

        const normalizedUsed = new Set(
            Array.from(usedColors)
                .map(color => typeof color === 'string' ? color.trim().toLowerCase() : '')
                .filter(Boolean)
        );

        const availablePalette = palette.filter(color => !normalizedUsed.has(color.toLowerCase()));
        if (availablePalette.length > 0) {
            return availablePalette[Math.floor(Math.random() * availablePalette.length)];
        }

        const hslToHex = (h, s, l) => {
            s /= 100;
            l /= 100;
            const k = (n) => (n + h / 30) % 12;
            const a = s * Math.min(l, 1 - l);
            const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
            const toHex = (value) => Math.round(255 * value).toString(16).padStart(2, '0');
            return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
        };

        for (let i = 0; i < 50; i++) {
            const generated = hslToHex(
                Math.floor(Math.random() * 360),
                62 + Math.floor(Math.random() * 25),
                45 + Math.floor(Math.random() * 20)
            );
            if (!normalizedUsed.has(generated.toLowerCase())) {
                return generated;
            }
        }

        return `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
    }

    function addMissingGemConversations(entries) {
        if (!Array.isArray(entries) || entries.length === 0) {
            return 0;
        }
        let addedCount = 0;
        const usedFolderColors = new Set(
            folders
                .map(folder => typeof folder?.color === 'string' ? folder.color.trim().toLowerCase() : '')
                .filter(Boolean)
        );
        const grouped = {};
        entries.forEach(entry => {
            const gemId = sanitizeGemId(entry.gemId);
            if (!gemId) return;
            if (!grouped[gemId]) grouped[gemId] = [];
            grouped[gemId].push(entry);
        });

        Object.entries(grouped).forEach(([gemId, folderEntries]) => {
            let folder = findGemFolderByGemId(gemId);
            if (!folder) {
                if (!isPro() && folders.length >= 3) return;
                const entryWithTitle = folderEntries.find(e => isValidGemName(e.gemTitle));
                const folderName = buildUniqueFolderName(normalizeGemTitleForFolder(entryWithTitle ? entryWithTitle.gemTitle : "Untitled Gem", gemId));
                const folderColor = getUniqueBulkCreatedFolderColor(usedFolderColors);
                usedFolderColors.add(folderColor.toLowerCase());
                folder = {
                    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                    name: folderName,
                    color: folderColor,
                    fontColor: getDefaultFolderFontColor(),
                    conversations: [],
                    subfolders: [],
                    gemId: gemId,
                    sortOption: DEFAULT_SORT_OPTION
                };
                folders.push(folder);
                folderStates[folder.id] = true;
            }

            folderEntries.forEach(entry => {
                const alreadyExists = folder.conversations.some(conv => conversationMatchesEntryMetadata(conv, entry));
                if (!alreadyExists) {
                    const conversation = {
                        title: entry.displayTitle || "Untitled conversation",
                        url: entry.url,
                        addedAt: new Date().toISOString(),
                        autoAdded: true,
                        source: "recent-gem-sync",
                        gemId: gemId,
                        gemConversationId: entry.conversationId
                    };
                    folder.conversations.push(conversation);
                    rememberConversationGemMapping(entry.conversationId, gemId);
                    addedCount += 1;
                }
            });
        });

        if (addedCount > 0) {
            saveFolders();
            updateFolderDisplay(); cleanupVestigialButtons();
        }
        return addedCount;
    }

    function showGemSyncModal(entries) {
        if (!Array.isArray(entries) || entries.length === 0) return;
        document.querySelectorAll(".easy-folders-modal").forEach(m => m.remove());
        const modalPalette = getModalPalette();
        const modal = document.createElement("div");
        modal.className = "easy-folders-modal";
        modal.style.cssText = `position:fixed;z-index:10000;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;

        let proWarningShown = false;
        const displayEntries = [];
        const rowChunks = [];
        const uniqueNewFolders = new Set();

        // Store reference to restore later if Pro activation is needed
        window.EasyFoldersRestoreScanModal = () => {
            if (modal && modal.parentNode) {
                modal.parentNode.removeChild(modal);
            }
            showGemSyncModal(entries);
        };

        entries.forEach((entry) => {
            const currentFolder = findGemFolderByGemId(entry.gemId);
            let isBlockedByLimit = false;

            if (!currentFolder) {
                if (!isPro()) {
                    uniqueNewFolders.add(entry.gemId);
                    if (folders.length + uniqueNewFolders.size > 3) {
                        proWarningShown = true;
                        isBlockedByLimit = true;
                    }
                }
            }

            const folderLabel = currentFolder ? currentFolder.name : (entry.gemTitle || (entry.gemId ? `New Gem: ${entry.gemId}` : "Unknown"));
            const index = displayEntries.push(entry) - 1;
            const checkboxDisabled = isBlockedByLimit ? "disabled" : "";
            const checkboxChecked = isBlockedByLimit ? "" : "checked";
            const rowOpacity = isBlockedByLimit ? "opacity:0.6;" : "";
            const proBadge = isBlockedByLimit ? `<span style="background:#ffc107;color:#000;padding:2px 6px;border-radius:4px;font-size:0.75em;font-weight:bold;margin-left:8px;">NEEDS PRO</span>` : "";

            rowChunks.push(`
            <label class="easy-folders-purge-row" data-easy-modal-row="true" style="display:flex;gap:12px;align-items:flex-start;padding:10px 0;${rowOpacity}">
                <input type="checkbox" class="easy-folders-gem-sync-checkbox" data-entry-index="${index}" ${checkboxChecked} ${checkboxDisabled} style="margin-top:4px;" />
                <div style="display:flex;flex-direction:column;gap:4px;">
                    <div style="font-weight:600;">${escapeHtml(entry.displayTitle)}${proBadge}</div>
                    <div data-easy-modal-subtext="true" style="font-size:0.85em;">Gem Folder: ${escapeHtml(folderLabel)}</div>
                </div>
            </label>
        `);
        });
        const rows = rowChunks.join("");

        modal.innerHTML = efHtml(`
          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;min-width:360px;max-width:540px;width:90%;max-height:80vh;display:flex;flex-direction:column;gap:18px;">
            <div style="font-size:1.2em;font-weight:600;">Add Missing Gem Conversations</div>
            <div data-easy-modal-subtext="true" style="font-size:0.95em;">Found ${displayEntries.length} gem conversation${displayEntries.length === 1 ? "" : "s"} in Recent that are not yet in their folders.</div>
            ${proWarningShown ? `<div style="background:rgba(255,193,7,0.15);color:#ffc107;padding:12px;border-radius:6px;font-size:0.9em;border:1px solid rgba(255,193,7,0.3);text-align:left;"><b>Free Tier Limit:</b> Some conversations require more than 3 folders. <a href="#" id="ef-bulk-upgrade-link" style="color:gold;text-decoration:underline;cursor:pointer;font-weight:600;margin-left:4px;">Upgrade to Pro</a> to add them.</div>` : ""}
            <div style="flex:1;overflow:auto;padding-right:6px;">${rows}</div>
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:space-between;">
                <button id="easy-folders-gem-sync-select-all" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;">Select/Deselect All</button>
                <div style="display:flex;gap:10px;">
                    <button id="easy-folders-gem-sync-confirm" style="background:#34a853;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:600;cursor:pointer;">Add to Folder(s)</button>
                    <button id="easy-folders-gem-sync-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;">Cancel</button>
                </div>
            </div>
          </div>`);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        if (proWarningShown) {
            const upgradeLink = modal.querySelector("#ef-bulk-upgrade-link");
            if (upgradeLink) {
                upgradeLink.addEventListener("click", (e) => {
                    e.preventDefault();
                    modal.remove();
                    showProUpgradeModal();
                });
            }
        }

        const checkboxes = Array.from(modal.querySelectorAll(".easy-folders-gem-sync-checkbox:not([disabled])"));
        const toggleBtn = modal.querySelector("#easy-folders-gem-sync-select-all");

        toggleBtn.addEventListener("click", () => {
            const shouldSelectAll = checkboxes.some(cb => !cb.checked);
            checkboxes.forEach(cb => { cb.checked = shouldSelectAll; });
        });

        modal.querySelector("#easy-folders-gem-sync-cancel").addEventListener("click", () => modal.remove());
        modal.addEventListener("click", (event) => { if (event.target === modal) modal.remove(); });

        modal.querySelector("#easy-folders-gem-sync-confirm").addEventListener("click", () => {
            const selectedIndexes = checkboxes
                .filter(cb => cb.checked)
                .map(cb => parseInt(cb.getAttribute("data-entry-index"), 10))
                .filter(idx => !Number.isNaN(idx));

            if (selectedIndexes.length === 0) {
                showTemporaryMessage("Please select at least one conversation to add.");
                return;
            }

            const targets = selectedIndexes.map(idx => displayEntries[idx]).filter(Boolean);
            const addedCount = addMissingGemConversations(targets);
            if (addedCount > 0) {
                showTemporaryMessage(`Added ${addedCount} conversation${addedCount === 1 ? "" : "s"} to gem folder${addedCount === 1 ? "" : "s"}.`);
            }
            modal.remove();
        });
    }
    function showRecentAutoLoadNotice(message = 'Searching for conversations...') {

        if (!document || !document.body) {

            return null;

        }



        if (autoScrollNoticeElement && autoScrollNoticeElement.isConnected) {

            const textNode = autoScrollNoticeElement.querySelector('[data-easy-notice-text]');

            if (textNode) {

                textNode.textContent = message;

            }

            autoScrollNoticeElement.style.opacity = '1';

            return autoScrollNoticeElement;

        }



        const notice = document.createElement('div');

        notice.className = 'easy-folders-auto-scroll-notice';

        notice.setAttribute('role', 'status');

        notice.setAttribute('aria-live', 'polite');

        notice.dataset.easyAutoNotice = 'true';



        const spinner = document.createElement('span');

        spinner.className = 'easy-folders-auto-scroll-spinner';

        spinner.setAttribute('aria-hidden', 'true');



        const text = document.createElement('span');

        text.dataset.easyNoticeText = 'true';

        text.textContent = message;



        notice.appendChild(spinner);

        notice.appendChild(text);



        document.body.appendChild(notice);

        autoScrollNoticeElement = notice;

        return notice;

    }



    function hideRecentAutoLoadNotice() {

        if (autoScrollNoticeElement && autoScrollNoticeElement.isConnected) {

            autoScrollNoticeElement.remove();

        }

        autoScrollNoticeElement = null;

    }



    function showConversationActionModal({ conversationTitle, onRemove, onDelete }) {

        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());

        const modal = document.createElement('div');

        modal.className = 'easy-folders-modal';

        const modalPalette = getModalPalette();
        const defaultFontColor = getDefaultFolderFontColor();

        modal.style.cssText = `position:fixed;z-index:9999;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;

        const safeTitle = escapeHtml(conversationTitle || 'this conversation');

        modal.innerHTML = efHtml(`

          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 24px;border-radius:12px;min-width:320px;max-width:360px;display:flex;flex-direction:column;align-items:center;gap:18px;">

            <div style="font-family:'Google Sans',sans-serif;font-size:1.2em;font-weight:600;">Manage Conversation</div>

            <div data-easy-modal-subtext="true" style="font-family:'Google Sans',sans-serif;text-align:center;font-size:0.95em;line-height:1.4;">

                What would you like to do with<br><strong style="color:${modalPalette.surfaceColor};">"${safeTitle}"</strong>?

            </div>

            <div style="display:flex;flex-direction:column;gap:10px;width:100%;">

              <button id="easy-folders-modal-remove-conv" data-easy-modal-neutral="true" style="font-family:'Google Sans',sans-serif;padding:10px 16px;border-radius:8px;font-size:1em;cursor:pointer;transition:background 0.2s ease;">Remove Conversation</button>

              <button id="easy-folders-modal-delete-conv" style="font-family:'Google Sans',sans-serif;background:#d93025;color:#fff;border:none;padding:10px 16px;border-radius:8px;font-size:1em;cursor:pointer;font-weight:500;">Delete Conversation</button>

              <button id="easy-folders-modal-cancel-conv" data-easy-modal-neutral="true" style="font-family:'Google Sans',sans-serif;padding:8px 16px;border-radius:8px;font-size:1em;cursor:pointer;">Cancel</button>

            </div>

          </div>

        `);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        const closeModal = () => {

            if (modal.parentNode) {

                modal.remove();

            }

        };



        const removeBtn = modal.querySelector('#easy-folders-modal-remove-conv');

        const deleteBtn = modal.querySelector('#easy-folders-modal-delete-conv');

        const cancelBtn = modal.querySelector('#easy-folders-modal-cancel-conv');



        if (removeBtn) {

            removeBtn.addEventListener('click', () => {

                closeModal();

                if (typeof onRemove === 'function') {

                    onRemove();

                }

            });

        }

        if (deleteBtn) {

            deleteBtn.addEventListener('click', () => {

                closeModal();

                if (typeof onDelete === 'function') {

                    onDelete();

                }

            });

        }

        if (cancelBtn) {

            cancelBtn.addEventListener('click', () => {

                closeModal();

            });

        }



        modal.addEventListener('click', (event) => {

            if (event.target === modal) {

                closeModal();

            }

        });

    }



    // --- DELETE CONFIRMATION MODAL ---

    function showDeleteConfirmationModal(name, description, onConfirm) {

        if (typeof description === 'function') {
            onConfirm = description;
            description = null;
        }

        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());

        const modal = document.createElement('div');

        modal.className = 'easy-folders-modal';

        const modalPalette = getModalPalette();
        const defaultFontColor = getDefaultFolderFontColor();

        modal.style.cssText = `position:fixed;z-index:9999;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;

        modal.innerHTML = efHtml(`

          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 20px 24px;border-radius:12px;min-width:320px;display:flex;flex-direction:column;align-items:center;gap:18px;">

            <div style="font-family:'Google Sans',sans-serif;font-size:1.2em;font-weight:600;margin-bottom:8px;">Confirm Delete</div>

            <div data-easy-modal-subtext="true" style="font-family:'Google Sans',sans-serif;text-align:center;font-size:1em;line-height:1.4;margin-bottom:8px;">

              Are you sure you want to delete <br><strong>"${escapeHtml(name)}"</strong>?

            </div>

            ${description ? `<div data-easy-modal-subtext="true" style="font-family:'Google Sans',sans-serif;text-align:center;font-size:0.9em;line-height:1.3;margin-bottom:8px;">${escapeHtml(description)}</div>` : ''}

            <div style="display:flex;gap:12px;margin-top:8px;">

              <button id="easy-folders-modal-ok-btn" style="font-family:'Google Sans',sans-serif;background:#f44336;color:#fff;border:none;padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;font-weight:500;">Delete</button>

              <button id="easy-folders-modal-cancel-btn" data-easy-modal-neutral="true" style="font-family:'Google Sans',sans-serif;${modalPalette.neutralButton}padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;">Cancel</button>

            </div>

          </div>

        `);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        document.getElementById('easy-folders-modal-cancel-btn').onclick = () => modal.remove();

        document.getElementById('easy-folders-modal-ok-btn').onclick = () => {

            onConfirm();

            modal.remove();

        };

        modal.addEventListener('click', (e) => {

            if (e.target === modal) modal.remove();

        });

    }



    // --- GEM FOLDER CREATION SYSTEM ---

    // Manages injecting "Create folder from gem" buttons on gem cards/links.

    function setupGemFolderCreation() {
        // Gem folder creation deprecated in v2.1.0
        cleanupVestigialButtons();
    }

    function injectGemPlusButtons() {
        // Gem plus buttons deprecated in v2.1.0
        cleanupVestigialButtons();
        return 0;
    }

    function cleanupVestigialButtons() {
        document.querySelectorAll('.easy-folders-gem-plus-btn, .easy-folders-gem-plus-btn-wrapper, #easy-folders-create-folder-checkbox').forEach(el => {
            el.remove();
        });
        return;
        /* Legacy cleanup retained below only for structure */
        document.querySelectorAll('.easy-folders-gem-plus-btn').forEach(btn => {
            if (!btn) {
                btn.remove();
                return;
            }

            // Remove if direct child of sidebar or folder list but not inside a folder/conversation

            const sidebar = document.querySelector('.sidebar, #sidebar, .gpt-sidebar, .gds-sidebar');

            const folderList = document.querySelector('.easy-folders-list, #easy-folders-list');

            if ((sidebar && btn.parentElement === sidebar) || (folderList && btn.parentElement === folderList)) {

                btn.remove();

            }

        });

    }
    function cleanGemDisplayName(rawText) {

        if (!rawText) return '';

        let text = rawText
            .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
            .replace(/\r/g, '')
            .trim();

        if (!text) return '';

        text = text.replace(/start a new conversation with this gem\.?/gi, '').trim();
        text = text
            .replace(/\s*[•·]\s*Custom Gem.*$/i, '')
            .replace(/\s+Custom Gem\s*$/i, '')
            .trim();

        const newlineParts = text.split(/\n+/).map(part => part.trim()).filter(Boolean);

        if (newlineParts.length > 0) {

            text = newlineParts[0];

        }

        text = text.replace(/^[\-\–\:]+\s*/, '');

        const doubleSpaceParts = text.split(/\s{2,}/).map(part => part.trim()).filter(Boolean);

        if (doubleSpaceParts.length > 0) {

            text = doubleSpaceParts[0];

        }

        return text.trim();

    }

    const GEM_NAME_BANNED_PATTERNS = [
        /start a new conversation/i,
        /^experiment$/i,
        /^beta$/i,
        /^promoted by/i,
        /^new$/i,
        /^gems$/i,
        /^gemini$/i,
        /^google gemini$/i,
        /^ask gemini$/i,
        /^conversation with gemini$/i
        , /^unknown gem$/i
    ];

    function isGenericGemName(candidate) {
        const normalized = (candidate || '')
            .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
            .trim()
            .toLowerCase();
        return /^(google\s+)?gemini$/.test(normalized) ||
            normalized === 'gems' ||
            normalized === 'ask gemini' ||
            normalized === 'conversation with gemini';
    }

    function isValidGemName(candidate) {
        if (!candidate) return false;
        const trimmed = candidate.trim();
        if (trimmed.length < 2) return false;
        if (isGenericGemName(trimmed)) return false;
        if (/^(Gem\s+)?[a-zA-Z0-9_\-]{10,24}$/i.test(trimmed) && /\d/.test(trimmed)) return false;
        return !GEM_NAME_BANNED_PATTERNS.some(pattern => pattern.test(trimmed));
    }



    function deriveGemDisplayName(sourceElement, gemLink, fallbackId) {

        const preferredSelectors = [

            '[data-test-id="gem-title"]',

            '[data-test-id="gem-name"]',

            '[data-test-id="gem-card-title"]',

            '.gem-title',

            '.gem-name',

            '.bot-name',

            '.bot-name-text',

            '.template-gallery-card-title'

        ];



        for (const selector of preferredSelectors) {

            const el = sourceElement.querySelector(selector);

            const candidate = cleanGemDisplayName(el?.textContent);

            if (isValidGemName(candidate)) {

                return candidate;

            }

        }



        const titleAttrCandidate = cleanGemDisplayName(sourceElement.getAttribute('title') || gemLink?.getAttribute('title'));

        if (isValidGemName(titleAttrCandidate)) {

            return titleAttrCandidate;

        }



        const ariaCandidate = cleanGemDisplayName(sourceElement.getAttribute('aria-label') || gemLink?.getAttribute('aria-label'));

        if (isValidGemName(ariaCandidate)) {

            return ariaCandidate;

        }



        const linkText = cleanGemDisplayName(gemLink?.textContent);

        if (isValidGemName(linkText)) {

            return linkText;

        }






        const textLines = (sourceElement.innerText || '')

            .split(/\n+/)

            .map(line => cleanGemDisplayName(line))

            .filter(line => isValidGemName(line));

        if (textLines.length > 0) {

            return textLines[0];

        }



        return 'Unknown Gem';

    }






    // Helper to check if a gem already has a folder associated

    function gemAlreadyHasFolder(gemId) {

        return folders.some(folder => folder.gemId === gemId);

    }



    // Injects "Create folder from gem" buttons for gem links in the sidebar.

    function injectSidebarGemPlusButtons() {

        const gemLinkSelectors = 'a[href*="/gem/"]'; // Selects direct links that lead to gems

        let injectedCount = 0;



        document.querySelectorAll(gemLinkSelectors).forEach(linkElement => {

            const href = linkElement.href;

            const gemIdMatch = href.match(/\/gem\/([^\/\?#]+)/);

            if (!gemIdMatch) return; // Not a valid gem link

            const gemId = gemIdMatch[1];



            // Ensure we are not inside a folder or conversation

            if (linkElement.closest('.folder-item') || linkElement.closest('.conversation-item')) {

                return;

            }



            // Try to find a reasonable parent container for the button

            let container = linkElement.closest('.conversation-item') || linkElement.parentElement;

            while (container && container !== document.body && (container.offsetHeight < 30 || container.offsetWidth < 100)) {

                container = container.parentElement;

            }

            if (!container || container === document.body) return;



            const gemIdentifier = `sidebar-${gemId}`;



            // Skip if already processed or has a folder

            if (injectedGems.has(gemIdentifier) || container.querySelector('.easy-folders-gem-plus-btn') || gemAlreadyHasFolder(gemId)) {

                return;

            }

            injectedGems.add(gemIdentifier);



            const gemName = deriveGemDisplayName(container, linkElement, gemId);

            const plusBtn = document.createElement('button');

            plusBtn.className = 'easy-folders-gem-plus-btn';

            plusBtn.title = `Create folder from gem`;

            plusBtn.innerHTML = efHtml(`<svg width="12" height="12" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="7" y="2" width="2" height="12" rx="1" fill="currentColor"/><rect x="2" y="7" width="12" height="2" rx="1" fill="currentColor"/></svg>`);

            // Position on the left side, slightly transparent by default, full opacity on hover

            plusBtn.style.cssText = `

                position: absolute !important;

                left: 6px !important;

                top: 50% !important;

                transform: translateY(-50%) !important;

                background: rgba(255, 193, 7, 0.9) !important;

                border: 1px solid #ffc107 !important;

                color: black !important;

                padding: 3px !important;

                cursor: pointer !important;

                border-radius: 4px !important;

                z-index: 999 !important;

                opacity: 0.3 !important; /* Start with lower opacity */

                visibility: visible !important;

                transition: all 0.2s !important;

                width: 20px !important;

                height: 20px !important;

                display: flex !important;

                align-items: center !important;

                justify-content: center !important;

                font-size: 10px !important;

                box-shadow: 0 2px 4px rgba(0,0,0,0.2) !important;

            `;



            container.addEventListener('mouseenter', () => {

                plusBtn.style.opacity = '1';

            });

            container.addEventListener('mouseleave', () => {

                plusBtn.style.opacity = '0.3';

            });

            plusBtn.addEventListener('mouseenter', () => {

                plusBtn.style.opacity = '1';

                plusBtn.style.background = '#ffc107';

                plusBtn.style.transform = 'translateY(-50%) scale(1.1)';

            });

            plusBtn.addEventListener('mouseleave', () => {

                plusBtn.style.background = 'rgba(255, 193, 7, 0.9)';

                plusBtn.style.transform = 'translateY(-50%) scale(1)';

            });



            plusBtn.addEventListener('click', (e) => {

                e.preventDefault();

                e.stopPropagation();

                showCreateGemFolderModal(gemId, gemName);

            });



            container.style.position = 'relative'; // Ensure proper positioning

            container.style.paddingLeft = '28px'; // Make space for the button

            container.appendChild(plusBtn);

            injectedCount++;

        });

        return injectedCount;

    }



    // Injects "Create folder from gem" buttons on gem cards within the /gems/view page.

    function injectGemsViewPlusButtons() {

        const gemCardSelectors = [

            '[data-test-id="gem-card"]',

            'div[role="button"]',

            'template-gallery-card',

            '.template-gallery-card'

        ];

        let allGemCards = new Set();

        let injectedCount = 0;



        gemCardSelectors.forEach(selector => {

            document.querySelectorAll(selector).forEach(cardElement => {

                // Ensure it contains a link to a gem and is a reasonable container size

                const hasGemLink = cardElement.querySelector('a[href*="/gem/"]') || (cardElement.tagName === 'A' && cardElement.href.includes('/gem/'));

                if (hasGemLink && cardElement.offsetWidth > 100 && cardElement.offsetHeight > 50) {

                    // Ensure we are not inside a folder or conversation

                    if (!cardElement.closest('.folder-item') && !cardElement.closest('.conversation-item')) {

                        allGemCards.add(cardElement);

                    }

                }

            });

        });

        Array.from(allGemCards).forEach(gemCard => {

            const gemLink = gemCard.querySelector('a[href*="/gem/"]');

            if (!gemLink) return;



            const gemIdMatch = gemLink.href.match(/\/gem\/([^\/\?#]+)/);

            if (!gemIdMatch) return;

            const gemId = gemIdMatch[1];



            const gemIdentifier = `gemsview-${gemId}`;



            // Skip if already processed or has a folder

            if (injectedGems.has(gemIdentifier) || gemCard.querySelector('.easy-folders-gem-plus-btn') || gemAlreadyHasFolder(gemId)) {

                return;

            }

            injectedGems.add(gemIdentifier);



            const gemName = deriveGemDisplayName(gemCard, gemLink, gemId);

            const plusBtn = document.createElement('button');

            plusBtn.className = 'easy-folders-gem-plus-btn';

            plusBtn.title = `Create folder for: ${gemName}`;

            plusBtn.innerHTML = efHtml(`<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="7" y="2" width="2" height="12" rx="1" fill="currentColor"/><rect x="2" y="7" width="12" height="2" rx="1" fill="currentColor"/></svg>`);

            plusBtn.style.cssText = `

                background: rgba(255, 193, 7, 0.95) !important;

                border: 1px solid #ffc107 !important;

                color: black !important;

                padding: 4px !important;

                cursor: pointer !important;

                border-radius: 4px !important;

                z-index: 999 !important;

                opacity: 0.8 !important;

                visibility: visible !important;

                transition: all 0.2s ease !important;

                width: 28px !important;

                height: 28px !important;

                display: flex !important;

                align-items: center !important;

                justify-content: center !important;

                box-shadow: 0 2px 8px rgba(0,0,0,0.3) !important;

            `;

            plusBtn.addEventListener('mouseenter', () => {

                plusBtn.style.background = '#ffc107';

                plusBtn.style.boxShadow = '0 4px 12px rgba(0,0,0,0.4)';

                plusBtn.style.opacity = '1';

            });

            plusBtn.addEventListener('mouseleave', () => {

                plusBtn.style.background = 'rgba(255, 193, 7, 0.95)';

                plusBtn.style.boxShadow = '0 2px 8px rgba(0,0,0,0.3)';

                plusBtn.style.opacity = '0.8';

            });

            plusBtn.addEventListener('click', (e) => {

                e.preventDefault();

                e.stopPropagation();

                showCreateGemFolderModal(gemId, gemName);

            });

            // Create a wrapper for absolute positioning

            const plusBtnWrapper = document.createElement('div');

            plusBtnWrapper.className = 'easy-folders-gem-plus-btn-wrapper';

            plusBtnWrapper.appendChild(plusBtn);

            gemCard.style.position = 'relative';

            gemCard.appendChild(plusBtnWrapper);

            injectedCount++;

        });

        return injectedCount;

    }



    // Modal for creating a folder from a gem

    function showCreateGemFolderModal(gemId, gemName) {

        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());

        const modal = document.createElement('div');

        modal.className = 'easy-folders-modal';

        const modalPalette = getModalPalette();
        const defaultFontColor = getDefaultFolderFontColor();

        modal.style.cssText = `position:fixed;z-index:9999;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;`;

        modal.innerHTML = efHtml(`

          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px 20px 24px;border-radius:12px;min-width:320px;display:flex;flex-direction:column;align-items:center;gap:18px;">

            <div style="font-family:'Google Sans',sans-serif;font-size:1.2em;font-weight:600;margin-bottom:2px;">Create Folder from Gem</div>

            <div data-easy-modal-subtext="true" style="font-family:'Google Sans',sans-serif;text-align:center;font-size:1em;margin-bottom:2px;">

              Creating folder for: <strong style="color:#ffffff;">${escapeHtml(gemName)}</strong>

            </div>

            <input data-easy-modal-input="true" id="easy-folders-modal-gem-folder-name" type="text" value="${escapeHtml(gemName)}" placeholder="Folder name" style="width:90%;padding:8px 10px;border-radius:6px;${modalPalette.input}font-size:1em;text-align:center;outline:none;" autofocus />

            <div style="display:flex;align-items:center;gap:10px;">

              <label data-easy-modal-label="true" style="font-family:'Google Sans',sans-serif;font-size:0.98em;color:${modalPalette.labelColor};">Folder Color:</label>

              <input id="easy-folders-modal-gem-folder-color" type="color" value="#ffc107" title="yellow" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />

            </div>

            <div style="display:flex;align-items:center;gap:10px;">

              <label data-easy-modal-label="true" style="font-family:'Google Sans',sans-serif;font-size:0.98em;color:${modalPalette.labelColor};">Font Color:</label>

              <input id="easy-folders-modal-gem-folder-font-color" type="color" value="${defaultFontColor}" title="${defaultFontColor}" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />

            </div>

            <div style="display:flex;gap:12px;margin-top:8px;">

              <button id="easy-folders-modal-create-gem-btn" style="background:#ffc107;color:black;border:none;padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;font-weight:500;">Create</button>

              <button id="easy-folders-modal-cancel-gem-btn" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 18px;border-radius:6px;font-size:1em;cursor:pointer;">Cancel</button>

            </div>

          </div>

        `);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);



        setTimeout(() => { // Focus input and select text

            const input = document.getElementById('easy-folders-modal-gem-folder-name');

            if (input) {

                input.focus();

                input.select();

            }

        }, 100);



        modal.querySelector('#easy-folders-modal-cancel-gem-btn').onclick = () => modal.remove();

        modal.querySelector('#easy-folders-modal-create-gem-btn').onclick = () => {

            const name = modal.querySelector('#easy-folders-modal-gem-folder-name').value.trim();

            const color = modal.querySelector('#easy-folders-modal-gem-folder-color').value;
            const fontColorInput = modal.querySelector('#easy-folders-modal-gem-folder-font-color');
            const fontColor = fontColorInput?.value || defaultFontColor;

            if (!name) {

                modal.querySelector('#easy-folders-modal-gem-folder-name').focus();

                showTemporaryMessage('Folder name cannot be empty.');

                return;

            }

            // Create folder with gem ID

            const newFolder = createFolder(name, color, gemId, fontColor);

            showTemporaryMessage(`✅ Created folder "${name}" for gem "${gemName}".`);

            modal.remove();

            if (gemId) {

                window.location.href = `https://gemini.google.com/gem/${gemId}`;

            }

        };



        // Add color picker event listener for tooltip updates

        const gemColorPicker = modal.querySelector('#easy-folders-modal-gem-folder-color');

        if (gemColorPicker) {

            gemColorPicker.addEventListener('input', (e) => {

                e.target.title = getColorName(e.target.value);

            });

        }

        const gemFontColorPicker = modal.querySelector('#easy-folders-modal-gem-folder-font-color');

        if (gemFontColorPicker) {

            gemFontColorPicker.addEventListener('input', (e) => {

                e.target.title = e.target.value;

            });

        }



        modal.querySelector('#easy-folders-modal-gem-folder-name').addEventListener('keydown', e => {

            if (e.key === 'Enter') {

                modal.querySelector('#easy-folders-modal-create-gem-btn').click();

            }

        });

        modal.addEventListener('click', e => {

            if (e.target === modal) modal.remove();

        });

    }



    // --- AUTO-CAPTURE SYSTEM FOR GEM CONVERSATIONS ---

    // Automatically adds newly created/visited gem conversations to their linked folder.

    function setupAutoCapture() {
        // Gem auto-capture deprecated in v2.1.0
        window.easyFoldersAutoCaptureInitialized = true;
        return;
        if (window.easyFoldersAutoCaptureInitialized) {

            return;

        }

        window.easyFoldersAutoCaptureInitialized = true;



        let lastUrlForAutoCapture = window.location.href; // Track URL for changes



        // Parse gem URL patterns (supports both /gem/ and /gems/ routes)

        const parseGemUrl = (url) => {

            const normalized = url || '';

            const conversationPatterns = [

                /\/gem\/([^\/\?#]+)\/([^\/\?#]+)/,

                /\/gems\/([^\/\?#]+)\/([^\/\?#]+)/

            ];



            for (const pattern of conversationPatterns) {

                const match = normalized.match(pattern);

                if (match) {

                    const gemId = sanitizeGemId(match[1]);

                    if (gemId) {

                        return {

                            gemId,

                            conversationId: match[2],

                            isGemPage: true,

                            isConversation: true

                        };

                    }

                }

            }



            const gemHomePatterns = [

                /\/gem\/([^\/\?#]+)\/?$/,

                /\/gems\/([^\/\?#]+)\/?$/

            ];



            for (const pattern of gemHomePatterns) {

                const match = normalized.match(pattern);

                if (match) {

                    const gemId = sanitizeGemId(match[1]);

                    if (gemId) {

                        return {

                            gemId,

                            conversationId: null,

                            isGemPage: true,

                            isConversation: false

                        };

                    }

                }

            }



            return { isGemPage: false };

        };



        const waitForRecentCountIncrease = (baselineCount, conversationId, enforceIncrease) => {

            if (!enforceIncrease) {

                return Promise.resolve();

            }

            return new Promise((resolve) => {

                const poll = () => {

                    const items = findRecentConversations();

                    const currentCount = items.length;

                    if (currentCount > baselineCount) {

                        console.log(`[Easy Folders] Recent conversations increased from ${baselineCount} to ${currentCount}.`);

                        resolve();

                        return;

                    }

                    if (conversationId) {

                        for (const el of items) {

                            const id = extractConversationIdFromJslog(el);

                            if (id === conversationId) {

                                console.log('[Easy Folders] Conversation appeared in Recent before count increase, proceeding.');

                                resolve();

                                return;

                            }

                        }

                    }

                    setTimeout(poll, 1000);

                };

                poll();

            });

        };



        const waitForConversationElement = (conversationId) => {

            return new Promise((resolve) => {

                const poll = () => {

                    const items = findRecentConversations();

                    for (const el of items) {

                        const id = extractConversationIdFromJslog(el);

                        if (id === conversationId) {

                            resolve(el);

                            return;

                        }

                    }

                    setTimeout(poll, 1000);

                };

                poll();

            });

        };



        const waitForTitleChangeAfterPrompt = (conversationId, promptTitle) => {

            return new Promise((resolve) => {

                let baseline = (promptTitle || '').trim();

                const poll = () => {

                    const items = findRecentConversations();

                    let target = null;

                    for (const el of items) {

                        const id = extractConversationIdFromJslog(el);

                        if (id === conversationId) {

                            target = el;

                            break;

                        }

                    }

                    if (!target) {

                        setTimeout(poll, 1000);

                        return;

                    }



                    const current = (extractConversationTitle(target) || '').trim();

                    if (!current) {

                        setTimeout(poll, 1000);

                        return;

                    }



                    if (!baseline) {

                        baseline = current;

                        setTimeout(poll, 1000);

                        return;

                    }



                    if (current !== baseline) {

                        resolve(current);

                        return;

                    }



                    setTimeout(poll, 1000);

                };

                poll();

            });

        };



        const waitForGeminiFinalTitle = async (conversationId, options = {}) => {
            return new Promise((resolve) => {
                let attempts = 0;
                let lastSeenTitle = null;

                const poll = () => {
                    attempts++;
                    if (attempts > 24) {
                        resolve(lastSeenTitle || options.fallbackTitle || `Gem Conversation - ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
                        return;
                    }

                    const items = findRecentConversations();

                    if (items && items.length > 0) {
                        const mostRecentEl = items[0];
                        const id = extractConversationIdFromJslog(mostRecentEl);

                        if (id === conversationId) {
                            const title = (extractConversationTitle(mostRecentEl) || '').trim();

                            if (title && !['new conversation', 'untitled conversation', 'gemini', 'gem'].includes(title.toLowerCase())) {

                                if (lastSeenTitle === null) {
                                    // First time we see a valid title (often just the user's prompt).
                                    // We wait to see if Gemini updates it to the final generated title.
                                    lastSeenTitle = title;
                                } else if (title !== lastSeenTitle) {
                                    // The title changed! This means Gemini finished generating the real title.
                                    console.log(`[Easy Folders] (${conversationId}) Title finalized from "${lastSeenTitle}" to "${title}"`);
                                    resolve(title);
                                    return;
                                } else if (attempts % 2 === 0) {
                                    // If it hasn't changed after another full poll cycle, assume it's stable.
                                    console.log(`[Easy Folders] (${conversationId}) Title stable at "${title}"`);
                                    resolve(title);
                                    return;
                                }
                            }
                        }
                    }

                    // Scan every 5 seconds
                    setTimeout(poll, 5000);
                };

                // Start first poll after 5 seconds
                setTimeout(poll, 5000);
            });
        };



        const linkPendingFolderToGemIdIfNeeded = async (currentUrl) => {

            try { /* ignore */ 

                const pendingLink = await getPendingGemFolderLink();

                if (!pendingLink) return;



                const gemInfo = parseGemUrl(currentUrl);

                if (!gemInfo.isGemPage || !gemInfo.gemId) return;



                const folder = folders.find(f => f.id === pendingLink.folderId);

                if (!folder) {

                    clearPendingGemFolderLink();

                    return;

                }



                if (folder.gemId === gemInfo.gemId) {

                    clearPendingGemFolderLink();

                    return;

                }



                folder.gemId = gemInfo.gemId;

                saveFolders();

                updateFolderDisplay(); cleanupVestigialButtons();

                showTemporaryMessage(`🔗 Linked "${folder.name}" to gem "${pendingLink.gemName || gemInfo.gemId}".`);

                clearPendingGemFolderLink();

            } catch (error) {

                console.error('[Easy Folders] Failed to link pending folder to gem ID:', error);

            }

        };



        // Main auto-capture logic for individual new/visited gem conversations

        const attemptAutoCapture = async (currentUrl) => {

            const gemInfo = parseGemUrl(currentUrl);

            if (!gemInfo.isGemPage || !gemInfo.conversationId || gemInfo.conversationId === 'chat') {

                return; // Only capture actual conversations (not gem home or /chat)

            }



            const captureKey = `${gemInfo.gemId}:${gemInfo.conversationId}`;

            if (captureAttempts.has(captureKey)) {

                return; // Already attempted this specific capture

            }

            captureAttempts.add(captureKey); // Mark as attempted



            const gemFolder = folders.find(f => f.gemId === gemInfo.gemId);

            if (!gemFolder) {

                return; // No linked folder for this gem

            }



            // Check if conversation already exists in ANY folder or subfolder

            let existingInFolder = false;

            for (const f of folders) {

                if (f.conversations.some(c => normalizeConversationUrl(c.url) === normalizeConversationUrl(currentUrl) || (c.gemConversationId && c.gemConversationId === gemInfo.conversationId))) {

                    existingInFolder = true;

                    break;

                }

                if (f.subfolders) {

                    for (const sf of f.subfolders) {

                        if (sf.conversations.some(c => normalizeConversationUrl(c.url) === normalizeConversationUrl(currentUrl) || (c.gemConversationId && c.gemConversationId === gemInfo.conversationId))) {

                            existingInFolder = true;

                            break;

                        }

                    }

                }

                if (existingInFolder) break;

            }



            if (existingInFolder) {

                return; // Already in a folder

            }



            try { /* ignore */ 

                const pending = await getPendingGemState();

                const enforceCount = true;

                const finalTitle = await waitForGeminiFinalTitle(gemInfo.conversationId, {

                    enforceCountIncrease: enforceCount,

                    fallbackTitle: pending && pending.baselineTopTitle

                });



                const newConversation = {

                    url: currentUrl,

                    title: finalTitle,

                    addedAt: new Date().toISOString(),

                    autoAdded: true,

                    gemId: gemInfo.gemId,

                    gemConversationId: gemInfo.conversationId

                };



                // Prefer pending folder if present

                const targetFolder = pending && pending.folderId ? (folders.find(f => f.id === pending.folderId) || gemFolder) : gemFolder;

                targetFolder.conversations.push(newConversation);
                rememberConversationGemMapping(gemInfo.conversationId, gemInfo.gemId);

                saveFolders();

                updateFolderDisplay(); cleanupVestigialButtons();

                showTemporaryMessage(`✨ Auto-added "${finalTitle}" to "${targetFolder.name}".`);

                clearPendingGemState();

            } catch (error) {

                console.error('Auto-capture error:', error);

                captureAttempts.delete(captureKey); // Allow retry on error

            }

        };



        // Monitor URL changes for auto-capture and pending folder linking

        const monitorUrlChanges = () => {

            const currentUrl = window.location.href;

            linkPendingFolderToGemIdIfNeeded(currentUrl);



            if (currentUrl !== lastUrlForAutoCapture) {

                lastUrlForAutoCapture = currentUrl;

                if (/\/gem(s)?\//.test(currentUrl)) {
                    setTimeout(cacheCurrentGemTitleFromPage, 2500);
                    attemptAutoCapture(currentUrl); // Fire immediately
                }

            }

            updateGemConversationHeaderButton();

        };



        // Set up interval for URL polling (fallback for SPA navigation)

        setInterval(monitorUrlChanges, 1000);



        // Enhance history API for SPA navigation detection

        const originalPushState = history.pushState;

        history.pushState = function (...args) {

            originalPushState.apply(this, args);

            setTimeout(monitorUrlChanges, 2000); // Wait 2 seconds before checking for URL changes

        };

        const originalReplaceState = history.replaceState;

        history.replaceState = function (...args) {

            originalReplaceState.apply(this, args);

            setTimeout(monitorUrlChanges, 2000); // Wait 2 seconds before checking for URL changes

        };



        // Initial check on load for pending links and captures

        monitorUrlChanges();

        if (/\/gem(s)?\//.test(window.location.href)) {
            attemptAutoCapture(window.location.href);
        }

    }

    // --- BULK SCAN FEATURE (SYNC BUTTON) ---

    // This function is exposed globally via window.EasyFolders.bulkScan

    let isBulkScanCancelled = false;
    let bulkScanModalInstance = null;
    let bulkScanAttentionState = null;
    let bulkScanExpectedLookups = 0;
    let bulkScanProcessedLookups = 0;
    let bulkScanCancelRequested = false;
    const bulkScanResolvedLookupTokens = new Set();
    let bulkScanRunId = 0;
    let bulkScanPausedForCaptcha = false;
    let bulkScanPauseToken = null;
    let bulkScanCurrentQueueIndex = 0;

    function runtimeSendMessageAsync(message) {
        return new Promise((resolve) => {
            try { /* ignore */ 
                chrome.runtime.sendMessage(message, (response) => {
                    if (!isContextValid()) {
                        resolve(null);
                        return;
                    }
                    if (chrome.runtime.lastError) {
                        resolve({ success: false, error: chrome.runtime.lastError.message });
                        return;
                    }
                    resolve(response || null);
                });
            } catch (error) {
                resolve({ success: false, error: String(error) });
            }
        });
    }

    function isLookupRetryableError(errorCode) {
        const code = String(errorCode || '').toLowerCase();
        return code === 'lookup-paused' ||
            code === 'lookup-paused-captcha' ||
            code === 'lookup-cancelled-for-resume' ||
            code === 'lookup-cancelled' ||
            code === 'lookup-timeout' ||
            code === 'lookup-client-timeout';
    }

    function pauseBulkScanForCaptcha(message = {}) {
        if (!bulkScanInProgress || bulkScanCancelRequested) return;
        if (message?.token && bulkScanResolvedLookupTokens.has(message.token)) return;
        if (!bulkScanPausedForCaptcha) {
            bulkScanPausedForCaptcha = true;
        }
        bulkScanAttentionState = message;
        bulkScanPauseToken = message?.token || bulkScanPauseToken || null;
        const scannedCount = Math.max(0, bulkScanProcessedLookups);
        const currentNumber = Math.min(bulkScanExpectedLookups, bulkScanCurrentQueueIndex + 1);
        setBulkScanStatus(`Paused after ${scannedCount} scanned. CAPTCHA at item ${currentNumber}.`);
        runtimeSendMessageAsync({
            type: 'pauseGemLookups',
            token: bulkScanPauseToken
        }).catch(() => { });
    }

    async function waitForBulkScanResumeOrCancel() {
        while (bulkScanPausedForCaptcha && !bulkScanCancelRequested && !isBulkScanCancelled) {
            await sleep(150);
        }
        return !bulkScanCancelRequested && !isBulkScanCancelled;
    }

    function showBulkScanModal() {
        if (bulkScanModalInstance && bulkScanModalInstance.isConnected) {
            return bulkScanModalInstance;
        }
        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal ef-bulk-scan-modal';
        modal.style = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:9999999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);';

        modal.innerHTML = efHtml(`
          <div data-easy-modal-surface="true" style="${getModalPalette().surface}padding:28px 24px;border-radius:14px;min-width:360px;max-width:540px;width:90%;max-height:80vh;display:flex;flex-direction:column;gap:18px;text-align:center;">
            <div style="font-size:1.4em;font-weight:600;">Why is this taking so long?!</div>
            <div data-easy-modal-subtext="true" style="font-size:0.95em;margin-bottom:12px;">
                Gemini doesn't provide the Gem folder names in the sidebar. We have to briefly open each conversation in a background tab to figure out which Gem it belongs to. Please be patient while we scan your recent conversations!
            </div>
            ${!isPro() ? `<div style="background:rgba(255,193,7,0.15);color:#ffc107;padding:12px;border-radius:6px;font-size:0.9em;border:1px solid rgba(255,193,7,0.3);text-align:center;margin-bottom:12px;">Free users are limited to 3 folders total. <a href="#" id="ef-bulk-scan-upgrade" style="color:gold;text-decoration:underline;cursor:pointer;font-weight:600;">Upgrade to Pro</a> to sync unlimited conversations.</div>` : ""}
            <div id="ef-bulk-scan-warning" style="display:none;background:rgba(217,48,37,0.12);border:1px solid rgba(217,48,37,0.45);color:#d93025;border-radius:10px;padding:12px;text-align:left;font-size:0.95em;line-height:1.35;"></div>
            <div id="ef-bulk-scan-progress" style="font-size:1.1em;font-weight:600;margin-bottom:16px;">Scanning...</div>
            <div style="display:flex;justify-content:center;">
                <button id="ef-bulk-scan-cancel" data-easy-modal-neutral="true" style="${getModalPalette().neutralButton}padding:8px 24px;border-radius:8px;cursor:pointer;font-weight:600;display:flex;align-items:center;justify-content:center;">Skip Remaining</button>
            </div>
          </div>`);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        const upgradeBtn = modal.querySelector('#ef-bulk-scan-upgrade');
        if (upgradeBtn) {
            upgradeBtn.onclick = (e) => { e.preventDefault(); showProUpgradeModal(); };
        }
        modal.querySelector('#ef-bulk-scan-cancel').onclick = () => {
            isBulkScanCancelled = true;
            bulkScanCancelRequested = true;
            modal.querySelector('#ef-bulk-scan-progress').textContent = 'Cancelling...';
            const cancelBtn = modal.querySelector('#ef-bulk-scan-cancel');
            if (cancelBtn) {
                cancelBtn.disabled = true;
                cancelBtn.style.opacity = '0.7';
                cancelBtn.textContent = 'Cancelling...';
            }
            chrome.runtime.sendMessage({ type: 'cancelGemLookups' }, () => { });
        };

        bulkScanModalInstance = modal;
        if (bulkScanAttentionState) {
            showBulkScanCaptchaWarning(bulkScanAttentionState);
        }
        return modal;
    }

    function showBulkScanCaptchaWarning(message = {}) {
        if (!bulkScanInProgress) return;
        if (bulkScanCancelRequested) return;
        if (message?.token && bulkScanResolvedLookupTokens.has(message.token)) {
            return;
        }
        if (bulkScanExpectedLookups > 0 && bulkScanProcessedLookups >= bulkScanExpectedLookups && !message?.token) {
            return;
        }
        bulkScanAttentionState = message;
        const reason = message.reason || 'captcha-or-stalled-lookup';
        const isStalled = reason.includes('stall') || reason.includes('timeout');
        const warningText = isStalled
            ? 'A Gemini lookup tab is taking too long and may be waiting on a CAPTCHA or verification check.'
            : 'Gemini is asking for a CAPTCHA or verification check in a lookup tab.';

        if (!bulkScanModalInstance) {
            showTemporaryMessage('CAPTCHA check required. Complete the newly opened Gemini verification tab, then return here.');
            return;
        }

        const warningEl = bulkScanModalInstance.querySelector('#ef-bulk-scan-warning');
        const progressEl = bulkScanModalInstance.querySelector('#ef-bulk-scan-progress');
        const buttonContainer = bulkScanModalInstance.querySelector('div[style*="display:flex;justify-content:center"]');

        if (warningEl) {
            warningEl.style.display = 'block';
            warningEl.innerHTML = efHtml(`
                <strong>CAPTCHA check required.</strong><br>
                ${escapeHtml(warningText)}
                <br><span style="display:block;margin-top:6px;">The lookup tab has been brought to the front. Complete the check there, then return to Gemini. Click RESUME to continue or SKIP to move on.</span>
            `);
        }
        if (progressEl && !progressEl.textContent.includes('CAPTCHA')) {
            progressEl.textContent = 'Paused for CAPTCHA verification...';
        }

        if (buttonContainer) {
            const skipBtn = buttonContainer.querySelector('#ef-bulk-scan-cancel');
            if (skipBtn && !buttonContainer.querySelector('#ef-bulk-scan-resume')) {
                const resumeBtn = document.createElement('button');
                resumeBtn.id = 'ef-bulk-scan-resume';
                resumeBtn.setAttribute('data-easy-modal-neutral', 'true');
                resumeBtn.style.cssText = `${getModalPalette().neutralButton}padding:8px 24px;border-radius:8px;cursor:pointer;font-weight:600;background:gold;color:#222;margin-left:8px;`;
                resumeBtn.textContent = 'Resume';
                resumeBtn.onclick = async () => {
                    resumeBtn.disabled = true;
                    resumeBtn.textContent = 'Resuming...';
                    resumeBtn.style.opacity = '0.6';
                    setBulkScanStatus('Closing all other tabs and resuming from CAPTCHA item...');

                    await runtimeSendMessageAsync({ type: 'closeAllTabsExceptSender' });
                    await runtimeSendMessageAsync({ type: 'resumeGemLookups' });

                    bulkScanPausedForCaptcha = false;
                    bulkScanPauseToken = null;
                    clearBulkScanCaptchaWarning();

                    resumeBtn.textContent = 'Resume';
                    resumeBtn.disabled = false;
                    resumeBtn.style.opacity = '1';
                };
                buttonContainer.appendChild(resumeBtn);
            }
        }
    }

    function clearBulkScanCaptchaWarning() {
        bulkScanAttentionState = null;
        if (!bulkScanModalInstance) return;

        const warningEl = bulkScanModalInstance.querySelector('#ef-bulk-scan-warning');
        if (warningEl) {
            warningEl.style.display = 'none';
            warningEl.textContent = '';
        }
    }

    function updateBulkScanProgress(current, total) {
        if (bulkScanCancelRequested) return;
        bulkScanProcessedLookups = current;
        bulkScanExpectedLookups = total;
        if (bulkScanModalInstance) {
            const el = bulkScanModalInstance.querySelector('#ef-bulk-scan-progress');
            if (el && !bulkScanAttentionState) {
                if (total > 0 && current >= total) {
                    el.textContent = `Scanned ${total} of ${total}. Finalizing lookup results...`;
                } else {
                    el.textContent = `Scanned ${current} of ${total} conversations...`;
                }
            }
        }
    }

    function setBulkScanStatus(message) {
        if (!bulkScanModalInstance || !message || bulkScanCancelRequested) return;
        const el = bulkScanModalInstance.querySelector('#ef-bulk-scan-progress');
        if (el) el.textContent = String(message);
    }

    function closeBulkScanModal() {
        if (bulkScanModalInstance && bulkScanModalInstance.parentNode) {
            bulkScanModalInstance.parentNode.removeChild(bulkScanModalInstance);
        }
        bulkScanModalInstance = null;
        bulkScanAttentionState = null;
        bulkScanExpectedLookups = 0;
        bulkScanProcessedLookups = 0;
        bulkScanCancelRequested = false;
        bulkScanResolvedLookupTokens.clear();
        bulkScanPausedForCaptcha = false;
        bulkScanPauseToken = null;
        bulkScanCurrentQueueIndex = 0;
    }

    async function performBulkScan() {

        if (bulkScanInProgress) {

            showTemporaryMessage('🔍 Gem sync already in progress. Please wait.');

            return;

        }

        bulkScanInProgress = true;
        isBulkScanCancelled = false;
        bulkScanCancelRequested = false;
        bulkScanAttentionState = null;
        bulkScanRunId += 1;
        const currentRunId = bulkScanRunId;

        console.log('[Easy Folders] Gem sync started.');

        showRecentAutoLoadNotice('Scanning for gem conversations...');

        let autoLoadCleanup = null;

        try { /* ignore */ 

            const autoLoadResult = await autoLoadAllRecentConversations({
                maxPasses: 800,
                stepDelayMs: 500,
                stablePassThreshold: 10,
                maxDurationMs: 300000,
                wheelDelta: 1200
            });
            if (currentRunId !== bulkScanRunId) {
                return;
            }
            if (isBulkScanCancelled || autoLoadResult?.cancelled) {
                showTemporaryMessage('Gem sync cancelled.');
                return;
            }

            autoLoadCleanup = autoLoadResult && typeof autoLoadResult.restore === 'function' ? autoLoadResult.restore : null;

            const preloadedRecentSnapshots = autoLoadResult.snapshots || [];
            console.log(`[Easy Folders] Gem sync auto-load complete. Observed ${preloadedRecentSnapshots.length} unique Recent conversations.`);

            const recentGemEntries = await collectRecentGemConversationEntries(preloadedRecentSnapshots);
            if (currentRunId !== bulkScanRunId) {
                return;
            }
            if (isBulkScanCancelled && recentGemEntries.length === 0) {
                showTemporaryMessage('Gem sync cancelled.');
                return;
            }
            if (isBulkScanCancelled) {
                showTemporaryMessage('Scan skipped remaining. Showing matches found so far...');
            }

            setBulkScanStatus('Resolving Gem folder names...');
            const folderCreation = await ensureGemFoldersForEntries(recentGemEntries);

            setBulkScanStatus('Comparing against existing folders...');
            const missingEntries = findMissingGemFolderEntries(recentGemEntries);



            console.log(`[Easy Folders] Gem sync scanned ${recentGemEntries.length} recent gem conversation(s) and found ${missingEntries.length} missing folder entries.`);
            if (folderCreation.created > 0) {
                showTemporaryMessage(`Created ${folderCreation.created} Gem folder${folderCreation.created === 1 ? '' : 's'} automatically.`);
            } else if (folderCreation.renamed > 0) {
                showTemporaryMessage(`Updated ${folderCreation.renamed} Gem folder name${folderCreation.renamed === 1 ? '' : 's'}.`);
            }

            if (missingEntries.length === 0) {

                if (folderCreation.unresolved > 0) {
                    showTemporaryMessage(`Found ${folderCreation.unresolved} Gem conversation${folderCreation.unresolved === 1 ? '' : 's'}, but could not resolve the real Gem folder name yet.`);
                    console.warn('[Easy Folders] Gem sync found conversations but skipped folder creation because the real Gem title was unavailable.');
                } else {
                    showTemporaryMessage('All recent gem conversations are already in their folders.');
                }

                console.log('[Easy Folders] Gem sync completed: nothing to add.');

                return;

            }



            console.log('[Easy Folders] Gem sync suggesting entries:', missingEntries);

            showGemSyncModal(missingEntries);

        } catch (error) {

            console.error('[Easy Folders] Gem sync scan failed:', error);
            const errorText = String(error && error.message ? error.message : error || '');
            if (errorText.toLowerCase().includes('extension context invalidated')) {
                showTemporaryMessage('Extension was updated or reloaded. Refresh the Gemini tab, then run Bulk Add Gem Conversations again.');
            } else {
                showTemporaryMessage('Unable to scan Recent conversations. Check console for details.');
            }

        } finally {

            hideRecentAutoLoadNotice();
            closeBulkScanModal();

            if (typeof autoLoadCleanup === 'function') {

                autoLoadCleanup();

            }

            bulkScanInProgress = false;

            console.log('[Easy Folders] Gem sync finished.');

        }

    };

    async function startFoldersPurgeFlow() {

        showRecentAutoLoadNotice('Searching for conversations...');

        let autoLoadCleanup = null;

        try { /* ignore */ 

            const autoLoadResult = await autoLoadAllRecentConversations();

            autoLoadCleanup = autoLoadResult && typeof autoLoadResult.restore === 'function'

                ? autoLoadResult.restore

                : null;

            const loadedCount = autoLoadResult && typeof autoLoadResult.loadedCount === 'number'

                ? autoLoadResult.loadedCount

                : 0;

            console.log(`[Easy Folders] Purge auto-load observed ${loadedCount} Recent conversations before diff.`);

            const { orphaned, hasIdentifiers, recentCount } = await findOrphanedFolderConversations(autoLoadResult?.snapshots || null);

            if (!hasIdentifiers) {

                showTemporaryMessage('Open the Recent conversations list before running purge.');

                return;

            }

            if (orphaned.length === 0) {

                showTemporaryMessage('All folder conversations already exist in Recent.');

                return;

            }

            console.log(`[Easy Folders] Purge scanned ${recentCount} Recent conversations and found ${orphaned.length} missing entries.`);

            showPurgeModal(orphaned);

        } catch (error) {

            console.error('[Easy Folders] Purge scan failed:', error);

            showTemporaryMessage('Unable to run purge. Check console for details.');

        } finally {

            hideRecentAutoLoadNotice();

            if (typeof autoLoadCleanup === 'function') {

                autoLoadCleanup();

            }

        }

    }



    async function findOrphanedFolderConversations(preloadedSnapshots = null) {

        const orphaned = [];

        const { idSet, keySet, normalizedUrlSet, recentCount, hasIdentifiers } = await collectRecentConversationIdentifiers(preloadedSnapshots);

        if (!hasIdentifiers) {

            return { orphaned, hasIdentifiers: false, recentCount };

        }

        folders.forEach(folder => {
            // Notebook-linked folders live inside Gemini Notebooks (not Recent), so never flag them as deleted
            if (folder && folder.notebookId) return;

            const checkList = (conversationsList, subfolderId = null, subfolderName = null) => {
                conversationsList.forEach(entry => {
                    const conversationRef = entry;
                    const conversation = typeof entry === 'string' ? { url: entry } : (entry || {});
                    const conversationId = conversation.gemConversationId || extractConversationId(conversation.url || '');
                    const normalizedConversationId = conversationId ? conversationId.toLowerCase() : null;
                    const comparisonKey = getConversationEntryComparisonKey(conversationRef);
                    const normalizedUrlValue = conversation.url ? normalizeConversationUrl(conversation.url) : null;
                    const normalizedUrlKey = normalizedUrlValue ? normalizedUrlValue.toLowerCase() : null;

                    if (
                        (normalizedConversationId && idSet.has(normalizedConversationId)) ||
                        (comparisonKey && keySet.has(comparisonKey)) ||
                        (normalizedUrlKey && normalizedUrlSet.has(normalizedUrlKey))
                    ) { return; }

                    if (!comparisonKey && !normalizedConversationId && !normalizedUrlKey) { return; }

                    orphaned.push({
                        folderId: folder.id,
                        folderName: subfolderId ? `${folder.name} > ${subfolderName}` : folder.name,
                        subfolderId,
                        conversationRef,
                        displayTitle: getConversationDisplayTitle(conversation),
                        comparisonKey,
                        normalizedConversationId,
                        normalizedUrlKey,
                        originalUrl: conversation.url || ''
                    });
                });
            };

            checkList(Array.isArray(folder.conversations) ? folder.conversations : []);
            (folder.subfolders || []).forEach(sub => {
                checkList(Array.isArray(sub.conversations) ? sub.conversations : [], sub.id, sub.name);
            });

        });

        return { orphaned, hasIdentifiers: true, recentCount };

    }



    async function collectRecentConversationIdentifiers(preloadedSnapshots = null) {

        const idSet = new Set();

        const keySet = new Set();

        const normalizedUrlSet = new Set();

        const hasPreloaded = Array.isArray(preloadedSnapshots) && preloadedSnapshots.length > 0;
        const domSnapshots = await gatherAllRecentConversationElements({ performScrollScan: !hasPreloaded });
        const recentSnapshots = hasPreloaded ? [...preloadedSnapshots, ...domSnapshots] : domSnapshots;
        const recentCount = recentSnapshots.length;

        recentSnapshots.forEach(snapshot => {
            if (!snapshot) return;

            const convId = snapshot.conversationId;
            if (convId) {
                const normalizedId = convId.toLowerCase();
                idSet.add(normalizedId);
                const idKey = buildConversationIdKey(convId);
                if (idKey) {
                    keySet.add(idKey);
                }
            }

            if (snapshot.normalizedUrlKey) {
                normalizedUrlSet.add(snapshot.normalizedUrlKey);
            } else if (snapshot.normalizedUrl) {
                normalizedUrlSet.add(snapshot.normalizedUrl.toLowerCase());
            }

            const comparisonKey = snapshot.comparisonKey || getConversationComparisonKeyFromUrl(snapshot.normalizedUrl || snapshot.href || '');
            if (comparisonKey) {
                keySet.add(comparisonKey);
            }
        });



        const hasIdentifiers = idSet.size > 0 || keySet.size > 0 || normalizedUrlSet.size > 0;

        return { idSet, keySet, normalizedUrlSet, recentCount, hasIdentifiers };

    }



    function showPurgeModal(orphanedEntries) {

        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());

        const modalPalette = getModalPalette();
        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;

        const rows = orphanedEntries.map((entry, index) => `
            <label class="easy-folders-purge-row" data-easy-modal-row="true" style="display:flex;gap:12px;align-items:flex-start;padding:10px 0;">
                <input type="checkbox" class="easy-folders-purge-checkbox" data-entry-index="${index}" checked style="margin-top:4px;" />
                <div style="display:flex;flex-direction:column;gap:4px;">
                    <div style="font-weight:600;">${escapeHtml(entry.displayTitle)}</div>
                    <div data-easy-modal-subtext="true" style="font-size:0.85em;">Folder: ${escapeHtml(entry.folderName)}</div>
                </div>
            </label>
        `).join('');

        modal.innerHTML = efHtml(`
          <style>
              .ef-modal-scroll::-webkit-scrollbar { width: 8px; }
              .ef-modal-scroll::-webkit-scrollbar-track { background: transparent; }
              .ef-modal-scroll::-webkit-scrollbar-thumb { background: rgba(128,128,128,0.3); border-radius: 4px; }
              .ef-modal-scroll::-webkit-scrollbar-thumb:hover { background: rgba(128,128,128,0.5); }
          </style>
          <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;min-width:360px;max-width:540px;width:90%;max-height:80vh;display:flex;flex-direction:column;gap:18px;">
            <div style="font-size:1.2em;font-weight:600;">Purge Missing Conversations</div>
            <div data-easy-modal-subtext="true" style="font-size:0.95em;">Found ${orphanedEntries.length} conversation${orphanedEntries.length === 1 ? '' : 's'} that no longer appear in Recent conversations. (Notebook-linked folders are excluded.)</div>
            <div class="ef-modal-scroll" style="flex:1;overflow-y:auto;overflow-x:hidden;padding-right:6px;">${rows}</div>
            <div style="display:flex;flex-wrap:wrap;align-items:stretch;gap:12px;justify-content:space-between;">
                <button id="easy-folders-purge-select-all" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;">Select/Deselect All</button>
                <div style="display:flex;gap:10px;align-items:stretch;">
                    <button id="easy-folders-purge-confirm" style="background:#ffb300;color:#000;border:none;padding:8px 16px;border-radius:8px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;">Purge</button>
                    <button id="easy-folders-purge-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;">Cancel</button>
                </div>
            </div>
            </div>`);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        const checkboxes = Array.from(modal.querySelectorAll('.easy-folders-purge-checkbox'));
        const toggleBtn = modal.querySelector('#easy-folders-purge-select-all');

        toggleBtn.addEventListener('click', () => {
            const shouldSelectAll = checkboxes.some(cb => !cb.checked);
            checkboxes.forEach(cb => { cb.checked = shouldSelectAll; });
        });

        modal.querySelector('#easy-folders-purge-cancel').addEventListener('click', () => modal.remove()); modal.addEventListener('click', (event) => {
            if (event.target === modal) {
                modal.remove();
            }
        });

        modal.querySelector('#easy-folders-purge-confirm').addEventListener('click', () => {
            const selectedIndexes = checkboxes
                .filter(cb => cb.checked)
                .map(cb => parseInt(cb.getAttribute('data-entry-index'), 10))
                .filter(idx => !Number.isNaN(idx));

            if (selectedIndexes.length === 0) {
                showTemporaryMessage('Please select at least one conversation to purge.');
                return;
            }

            const targets = selectedIndexes
                .map(idx => orphanedEntries[idx])
                .filter(Boolean);

            if (targets.length === 0) {
                showTemporaryMessage('No conversations were selected.');
                return;
            }

            removeOrphanedConversations(targets);
            modal.remove();
        });

    }



    function removeOrphanedConversations(entries) {

        let removedCount = 0;

        const grouped = {};



        entries.forEach(entry => {
            if (!grouped[entry.folderId]) {
                grouped[entry.folderId] = [];
            }
            grouped[entry.folderId].push(entry);
        });

        Object.entries(grouped).forEach(([folderId, folderEntries]) => {
            const folder = folders.find(f => f.id === folderId);
            if (!folder || !Array.isArray(folder.conversations)) {
                return;
            }

            folderEntries.forEach(entry => {
                const index = folder.conversations.findIndex(conv => conversationMatchesEntryMetadata(conv, entry));
                if (index !== -1) {
                    folder.conversations.splice(index, 1);
                    removedCount += 1;
                }
            });
        });



        if (removedCount > 0) {

            saveFolders();

            updateFolderDisplay(); cleanupVestigialButtons();

            showTemporaryMessage(`Removed ${removedCount} conversation${removedCount === 1 ? '' : 's'}.`);

        } else {

            showTemporaryMessage('No conversations were removed.');

        }

    }



    function getConversationDisplayTitle(conversation) {

        if (!conversation) {

            return 'Untitled conversation';

        }

        const title = conversation.title || conversation.prompt;

        if (title && title.trim()) {

            return title.trim();

        }

        if (conversation.url) {

            return summarizeConversationFromUrl(conversation.url);

        }

        return 'Untitled conversation';

    }



    function summarizeConversationFromUrl(url) {

        if (!url) {

            return 'Untitled conversation';

        }

        const id = extractConversationId(url);
        if (id) {
            return `Conversation ${id.slice(0, 6)}…`;
        }
        return url;
    }




    // Helper function to extract conversations from the current gem page

    function extractGemPageConversations() {

        const conversations = [];



        // Look for the gem's conversation container - this is where conversations specific to this gem are listed

        const gemConversationContainer = document.querySelector('.bot-recent-chats-container');



        if (gemConversationContainer) {





            // Find conversation elements within the gem container

            const elements = gemConversationContainer.querySelectorAll('recent-chat-list-item');





            for (const element of elements) {

                const title = extractConversationTitle(element);

                if (title) {

                    conversations.push({

                        title: title,

                        element: element

                    });

                }

            }



            return conversations;

        }





        return conversations;

    }



    // Helper to get the current top-most Recent conversation title (baseline)

    function getTopRecentTitle() {

        try { /* ignore */ 

            const items = findRecentConversations();

            if (items && items.length > 0) {

                const title = extractConversationTitle(items[0]);

                if (title && title.trim().length > 0) return title.trim();

            }

        } catch (e) {

            console.warn('[Easy Folders] getTopRecentTitle error:', e);

        }

        return null;

    }



    // Pending state persistence for gem navigation across page loads

    const EASY_FOLDERS_PENDING_KEY = 'easyFoldersPendingGem';

    function setPendingGemState(state) {

        try { /* ignore */ 

            chrome.storage.local.set({ [EASY_FOLDERS_PENDING_KEY]: state });

        } catch (e) {

            // Fallback to window if storage not available

            window.easyFoldersPendingGem = state;

        }

    }

    function getPendingGemState() {

        return new Promise((resolve) => {

            try { /* ignore */ 

                chrome.storage.local.get([EASY_FOLDERS_PENDING_KEY], (res) => {

                    resolve(res && res[EASY_FOLDERS_PENDING_KEY] ? res[EASY_FOLDERS_PENDING_KEY] : (window.easyFoldersPendingGem || null));

                });

            } catch (e) {

                resolve(window.easyFoldersPendingGem || null);

            }

        });

    }

    function clearPendingGemState() {

        try { /* ignore */ 

            chrome.storage.local.remove([EASY_FOLDERS_PENDING_KEY]);

        } catch (e) { }

        try { /* ignore */  delete window.easyFoldersPendingGem; } catch (e) { }

    }



    const EASY_FOLDERS_PENDING_FOLDER_LINK_KEY = 'easyFoldersPendingFolderLink';

    function setPendingGemFolderLink(state) {

        try { /* ignore */ 

            chrome.storage.local.set({ [EASY_FOLDERS_PENDING_FOLDER_LINK_KEY]: state });

        } catch (e) {

            window.easyFoldersPendingGemFolderLink = state;

        }

    }

    function getPendingGemFolderLink() {

        return new Promise((resolve) => {

            try { /* ignore */ 

                chrome.storage.local.get([EASY_FOLDERS_PENDING_FOLDER_LINK_KEY], (res) => {

                    resolve(res && res[EASY_FOLDERS_PENDING_FOLDER_LINK_KEY] ? res[EASY_FOLDERS_PENDING_FOLDER_LINK_KEY] : (window.easyFoldersPendingGemFolderLink || null));

                });

            } catch (e) {

                resolve(window.easyFoldersPendingGemFolderLink || null);

            }

        });

    }

    function clearPendingGemFolderLink() {

        try { /* ignore */ 

            chrome.storage.local.remove([EASY_FOLDERS_PENDING_FOLDER_LINK_KEY]);

        } catch (e) { }

        try { /* ignore */  delete window.easyFoldersPendingGemFolderLink; } catch (e) { }

    }



    // Helper function to extract conversations from sidebar

    function extractSidebarConversations() {

        const conversations = [];



        // Use the working method from backup to find sidebar conversations

        const sidebarElements = findRecentConversations();



        for (const element of sidebarElements) {

            const title = extractConversationTitle(element);

            const conversationId = extractConversationIdFromJslog(element);



            if (title && conversationId) {

                conversations.push({

                    title: title,

                    conversationId: conversationId,

                    element: element

                });

            }

        }



        return conversations;

    }



    // Helper function to find recent conversations in the sidebar

    const RECENT_CONTAINER_SELECTORS = [
        '.chat-history',
        '.chat-history-list',
        '[data-test-id="all-conversations"]',
        '.conversations-container',
        '.conversation-items-container',
        '.bot-recent-chats-container',
        '[data-test-id="bot-recent-chats"]',
        '[data-test-id="conversation-list"]',
        '[data-test-id="conversation-list-container"]',
        '[data-test-id="recent-conversations"]',
        '[data-test-id="recent-chats"]',
        '[aria-label="Recent conversations"]',
        '[aria-label="Recent chats"]',
        '[aria-label*="Recent conversations"]',
        '[aria-label*="Recent chats"]'
    ];

    const RECENT_CONVERSATION_SELECTORS = [
        'recent-chat-list-item',
        '[data-test-id="conversation"]',
        '.conversation',
        '.conversation-item',
        '[role="button"][jslog*="BardVeMetadataKey"]',
        'div[jslog*="BardVeMetadataKey"]',
        'a[href*="/app/"]',
        'a[href*="/gem/"]',
        'a[href*="/gems/"]'
    ];

    function isInsideEasyFolders(element) {
        if (!element || !element.closest) return false;
        return !!element.closest('.easy-folders-container, .easy-folders-modal, .easy-folders-temp-message');
    }

    function collectConversationContainers() {
        const containers = [];
        const addContainer = (container) => {
            if (!container || isInsideEasyFolders(container)) {
                return;
            }
            if (!containers.includes(container)) {
                containers.push(container);
            }
        };

        RECENT_CONTAINER_SELECTORS.forEach(selector => {
            document.querySelectorAll(selector).forEach(addContainer);
        });

        const combinedConversationSelectors = RECENT_CONVERSATION_SELECTORS.join(',');
        if (combinedConversationSelectors.trim().length > 0) {
            document.querySelectorAll(combinedConversationSelectors).forEach(element => {
                let parent = element ? element.parentElement : null;
                let depth = 0;
                while (parent && depth < 10) {
                    if (isInsideEasyFolders(parent)) {
                        break;
                    }
                    const scrollableHeight = parent.scrollHeight - parent.clientHeight;
                    const computedStyle = window.getComputedStyle ? window.getComputedStyle(parent) : null;
                    const overflowY = computedStyle ? computedStyle.overflowY : '';
                    const canScroll = scrollableHeight > 16 || /(auto|scroll)/i.test(overflowY);
                    if (canScroll) {
                        addContainer(parent);
                        break;
                    }
                    parent = parent.parentElement;
                    depth += 1;
                }
            });
        }

        const rootScroller = document.scrollingElement || document.documentElement || document.body;
        if (rootScroller && !isInsideEasyFolders(rootScroller) && !containers.includes(rootScroller)) {
            containers.push(rootScroller);
        }

        if (containers.length === 0 && document.body && !containers.includes(document.body)) {
            containers.push(document.body);
        }

        return containers;
    }

    function getConversationSelectorsForRecentQueries() {
        if (typeof NATIVE_RECENT_ELEMENT_SELECTORS !== 'undefined' && Array.isArray(NATIVE_RECENT_ELEMENT_SELECTORS) && NATIVE_RECENT_ELEMENT_SELECTORS.length > 0) {
            return NATIVE_RECENT_ELEMENT_SELECTORS;
        }
        return RECENT_CONVERSATION_SELECTORS;
    }

    function getPrimaryRecentScrollContainer() {
        const selectors = getConversationSelectorsForRecentQueries();
        const candidateScores = new Map();
        const sidebarBiasApplied = new Set();
        const getSidebarBias = (container) => {
            if (!container || !container.getBoundingClientRect) return 0;
            try { /* ignore */ 
                const rect = container.getBoundingClientRect();
                const vw = Math.max(window.innerWidth || 0, 1);
                if (rect.width <= 0 || rect.height <= 0) return -3000;
                let bias = 0;
                if (rect.left < vw * 0.45) bias += 2200;
                if (rect.width < vw * 0.55) bias += 900;
                if (rect.height > 180) bias += 400;
                if (container.matches?.('.chat-history, .chat-history-list, [data-test-id="all-conversations"], .bot-recent-chats-container, [data-test-id="bot-recent-chats"]')) {
                    bias += 2600;
                }
                return bias;
            } catch (error) {
                return 0;
            }
        };
        const addScore = (container, delta) => {
            if (!container || isInsideEasyFolders(container)) return;
            const previous = candidateScores.get(container) || 0;
            let bias = 0;
            if (!sidebarBiasApplied.has(container)) {
                bias = getSidebarBias(container);
                sidebarBiasApplied.add(container);
            }
            candidateScores.set(container, previous + delta + bias);
        };

        RECENT_CONTAINER_SELECTORS.forEach(selector => {
            document.querySelectorAll(selector).forEach(container => {
                const visibleCount = selectors.reduce((sum, convSelector) => {
                    try { /* ignore */ 
                        return sum + container.querySelectorAll(convSelector).length;
                    } catch (error) {
                        return sum;
                    }
                }, 0);
                const scrollRange = Math.max((container.scrollHeight || 0) - (container.clientHeight || 0), 0);
                addScore(container, (visibleCount * 100) + scrollRange + 2000);
            });
        });

        const seenAncestors = new Set();
        selectors.forEach(selector => {
            document.querySelectorAll(selector).forEach(element => {
                if (!element || isInsideEasyFolders(element)) return;
                let node = element;
                let depth = 0;
                while (node && depth < 14) {
                    const parent = node.parentElement;
                    if (!parent) break;
                    if (isInsideEasyFolders(parent)) break;
                    const scrollRange = Math.max((parent.scrollHeight || 0) - (parent.clientHeight || 0), 0);
                    const computedStyle = window.getComputedStyle ? window.getComputedStyle(parent) : null;
                    const overflowY = computedStyle ? computedStyle.overflowY : '';
                    const canScroll = scrollRange > 12 || /(auto|scroll)/i.test(overflowY || '');
                    if (canScroll) {
                        if (!seenAncestors.has(parent)) {
                            seenAncestors.add(parent);
                        }
                        const bonus = scrollRange + (parent.matches?.('.chat-history, .chat-history-list, [data-test-id="all-conversations"], .bot-recent-chats-container, [data-test-id="bot-recent-chats"]') ? 1800 : 300);
                        addScore(parent, bonus);
                    }
                    node = parent;
                    depth += 1;
                }
            });
        });

        const ranked = Array.from(candidateScores.entries())
            .filter(([container]) => !!container)
            .sort((a, b) => b[1] - a[1]);

        return ranked.length > 0 ? ranked[0][0] : null;
    }

    function extractConversationIdentityFromElement(element) {
        if (!element || isInsideEasyFolders(element)) {
            return {
                conversationId: null,
                normalizedConversationId: null,
                href: null,
                normalizedUrl: null,
                normalizedUrlKey: null,
                comparisonKey: null
            };
        }

        const href = extractHrefFromConversationElement(element);
        const normalizedUrl = href ? normalizeConversationUrl(href) : null;
        const conversationId = extractConversationIdFromJslog(element) ||
            (normalizedUrl ? extractConversationId(normalizedUrl) : extractConversationId(href)) ||
            extractConversationIdFromElement(element);
        const normalizedConversationId = conversationId ? conversationId.toLowerCase() : null;
        const normalizedUrlKey = normalizedUrl ? normalizedUrl.toLowerCase() : null;
        const comparisonKey = conversationId
            ? buildConversationIdKey(conversationId)
            : (normalizedUrlKey ? `url:${normalizedUrlKey}` : null);

        return {
            conversationId,
            normalizedConversationId,
            href: href || null,
            normalizedUrl,
            normalizedUrlKey,
            comparisonKey
        };
    }

    function shouldIncludeRecentElement(element) {
        const identity = extractConversationIdentityFromElement(element);
        if (identity.conversationId) return true;
        if (!identity.normalizedUrl) return false;
        return /\/(app|gem|gems)\//.test(identity.normalizedUrl);
    }

    function buildRecentSnapshotFromElement(element) {
        if (!shouldIncludeRecentElement(element)) return null;
        const identity = extractConversationIdentityFromElement(element);
        const title = extractConversationTitle(element) || '';
        const key = identity.comparisonKey ||
            identity.normalizedUrlKey ||
            (identity.normalizedConversationId ? `id:${identity.normalizedConversationId}` : null);
        if (!key) return null;
        return {
            key,
            comparisonKey: identity.comparisonKey || key,
            conversationId: identity.conversationId || null,
            normalizedConversationId: identity.normalizedConversationId || null,
            href: identity.href || identity.normalizedUrl || null,
            normalizedUrl: identity.normalizedUrl || null,
            normalizedUrlKey: identity.normalizedUrlKey || null,
            displayTitle: title,
            element
        };
    }

    function upsertRecentSnapshot(snapshotMap, snapshot) {
        if (!snapshot || !snapshot.key) return;
        const existing = snapshotMap.get(snapshot.key);
        if (!existing) {
            snapshotMap.set(snapshot.key, snapshot);
            return;
        }
        const existingTitleLen = (existing.displayTitle || '').length;
        const nextTitleLen = (snapshot.displayTitle || '').length;
        if (nextTitleLen > existingTitleLen) {
            snapshotMap.set(snapshot.key, {
                ...existing,
                ...snapshot
            });
            return;
        }
        if (!existing.element && snapshot.element) {
            existing.element = snapshot.element;
        }
        if (!existing.href && snapshot.href) {
            existing.href = snapshot.href;
        }
        if (!existing.normalizedUrl && snapshot.normalizedUrl) {
            existing.normalizedUrl = snapshot.normalizedUrl;
            existing.normalizedUrlKey = snapshot.normalizedUrlKey || existing.normalizedUrlKey;
        }
    }

    function addConversationElementsFromContainer(container, targetSet) {
        if (!container) return;
        RECENT_CONVERSATION_SELECTORS.forEach(selector => {
            container.querySelectorAll(selector).forEach(element => {
                if (shouldIncludeRecentElement(element)) {
                    targetSet.add(element);
                }
            });
        });
    }

    function findRecentConversations() {

        const conversations = [];

        const sidebarContainers = [];

        for (const container of collectConversationContainers()) {

            if (!sidebarContainers.includes(container)) {

                sidebarContainers.push(container);

            }

        }



        if (sidebarContainers.length === 0) {

            return conversations;

        }



        const seenElements = new Set();

        sidebarContainers.forEach(container => {

            RECENT_CONVERSATION_SELECTORS.forEach(selector => {

                container.querySelectorAll(selector).forEach(element => {

                    if (!seenElements.has(element)) {

                        seenElements.add(element);

                        conversations.push(element);

                    }

                });

            });

        });



        return conversations;

    }

    function clickVisibleShowMoreButtons(scope = document, includeGenericNodes = false) {
        if (!scope || !scope.querySelectorAll) return false;
        let clicked = false;
        const selectors = [
            'button',
            '[role="button"]',
            '[aria-label*="Show more"]',
            '[aria-label*="show more"]'
        ];
        if (includeGenericNodes) {
            selectors.push('span', 'div');
        }

        selectors.forEach(selector => {
            scope.querySelectorAll(selector).forEach(element => {
                if (!element || !element.textContent) return;
                if (element.offsetHeight <= 0 || element.offsetWidth <= 0) return;
                const text = element.textContent.trim().toLowerCase();
                if (text !== 'show more' && text !== 'load more') return;
                try { /* ignore */ 
                    element.click();
                    clicked = true;
                } catch (e) {
                    // ignore click errors
                }
            });
        });

        return clicked;
    }

    async function autoLoadAllRecentConversations(options = {}) {
        const settings = {
            maxPasses: 500,
            stepDelayMs: 500,
            settleDelayMs: 500,
            bottomThreshold: 16,
            stablePassThreshold: 8,
            maxDurationMs: 300000,
            minStep: 320,
            wheelDelta: 1100,
            ...options
        };
        settings.stepDelayMs = Math.max(settings.stepDelayMs || 0, 500);
        settings.stablePassThreshold = Math.min(Math.max(settings.stablePassThreshold || 8, 8), 20);

        const recentQuerySelectors = getConversationSelectorsForRecentQueries();
        const originalScrollPositions = new Map();
        const windowScrollY = typeof window !== 'undefined'
            ? (window.scrollY || window.pageYOffset || 0)
            : 0;

        const dispatchScrollSignals = (element, deltaY = settings.wheelDelta) => {
            if (!element) return;
            try { /* ignore */ 
                element.dispatchEvent(new Event('scroll', { bubbles: true }));
            } catch (error) {
                // ignore
            }
            if (typeof WheelEvent === 'function') {
                try { /* ignore */ 
                    element.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
                } catch (error) {
                    // ignore
                }
            }
        };

        const isVisibleLeftSidebarElement = (element) => {
            if (!element || !element.getBoundingClientRect || isInsideEasyFolders(element)) return false;
            const rect = element.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return false;
            const leftLimit = Math.min(520, Math.max(320, (window.innerWidth || 1200) * 0.42));
            return rect.left < leftLimit && rect.right > 0 && rect.top < (window.innerHeight || 900) && rect.bottom > 0;
        };

        const isScrollable = (element) => {
            if (!element || isInsideEasyFolders(element)) return false;
            return (element.scrollHeight || 0) - (element.clientHeight || 0) > settings.bottomThreshold;
        };

        const scoreScrollTarget = (element) => {
            if (!element || !element.getBoundingClientRect) return -Infinity;
            const rect = element.getBoundingClientRect();
            let score = 0;
            if (isVisibleLeftSidebarElement(element)) score += 5000;
            if (element === getPrimaryRecentScrollContainer()) score += 4000;
            if (element.matches?.('bard-sidenav,.chat-history,.chat-history-list,[data-test-id="all-conversations"],[data-test-id="recent-conversations"],[data-test-id="recent-chats"]')) score += 2500;
            try { /* ignore */ 
                const query = recentQuerySelectors.join(',');
                const count = element.querySelectorAll ? element.querySelectorAll(query).length : 0;
                score += count * 120;
            } catch (error) {
                // ignore selector failures
            }
            score += Math.min(Math.max((element.scrollHeight || 0) - (element.clientHeight || 0), 0), 3000);
            score += Math.min(rect.height || 0, 1200);
            return score;
        };

        const collectManualRecentScrollTargets = () => {
            const targets = new Set();
            const addTarget = (element) => {
                if (!element || !isScrollable(element)) return;
                if (!isVisibleLeftSidebarElement(element)) return;
                targets.add(element);
            };

            addTarget(getPrimaryRecentScrollContainer());

            recentQuerySelectors.forEach(selector => {
                document.querySelectorAll(selector).forEach(element => {
                    if (!shouldIncludeRecentElement(element)) return;
                    let node = element;
                    let depth = 0;
                    while (node && depth < 22) {
                        addTarget(node);
                        node = node.parentElement || (node.getRootNode && node.getRootNode().host) || null;
                        depth += 1;
                    }
                });
            });

            document.querySelectorAll('bard-sidenav,.chat-history,.chat-history-list,[data-test-id="all-conversations"],[data-test-id="recent-conversations"],[data-test-id="recent-chats"]').forEach(element => {
                addTarget(element);
                element.querySelectorAll?.('*').forEach(child => addTarget(child));
            });

            document.querySelectorAll('body *').forEach(element => {
                if (!isScrollable(element)) return;
                if (!isVisibleLeftSidebarElement(element)) return;
                addTarget(element);
            });

            return Array.from(targets)
                .sort((a, b) => scoreScrollTarget(b) - scoreScrollTarget(a))
                .slice(0, 12);
        };

        const seenSnapshots = new Map();
        const recordNewElements = () => {
            recentQuerySelectors.forEach(selector => {
                document.querySelectorAll(selector).forEach(element => {
                    const snapshot = buildRecentSnapshotFromElement(element);
                    if (snapshot) upsertRecentSnapshot(seenSnapshots, snapshot);
                });
            });
            return seenSnapshots.size;
        };

        const scrollTargetDown = (target) => {
            if (!target) return false;
            if (!originalScrollPositions.has(target)) {
                originalScrollPositions.set(target, target.scrollTop || 0);
            }

            const beforeTop = target.scrollTop || 0;
            const beforeHeight = target.scrollHeight || 0;
            const maxScrollTop = Math.max(beforeHeight - (target.clientHeight || 0), 0);
            const step = Math.max(settings.wheelDelta, Math.round((target.clientHeight || 0) * 0.9), settings.minStep);
            const nextTop = Math.min(beforeTop + step, maxScrollTop);

            try { /* ignore */ 
                if (typeof target.scrollBy === 'function') {
                    target.scrollBy({ top: step, behavior: 'auto' });
                }
            } catch (error) {
                // ignore
            }
            try { /* ignore */ 
                target.scrollTop = nextTop;
            } catch (error) {
                // ignore
            }
            dispatchScrollSignals(target, step);

            return (target.scrollTop || 0) !== beforeTop || (target.scrollHeight || 0) !== beforeHeight;
        };

        const getPrimaryDebugInfo = (targets) => {
            const primary = targets[0];
            if (!primary || !primary.getBoundingClientRect) return null;
            const rect = primary.getBoundingClientRect();
            return {
                tag: primary.tagName,
                className: String(primary.className || ''),
                left: Math.round(rect.left),
                top: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
                scrollTop: Math.round(primary.scrollTop || 0),
                scrollHeight: Math.round(primary.scrollHeight || 0),
                clientHeight: Math.round(primary.clientHeight || 0)
            };
        };

        let lastCount = recordNewElements();
        let stablePasses = 0;
        let reachedBottomConfirmed = false;
        const startedAt = Date.now();

        for (let pass = 0; pass < settings.maxPasses; pass++) {
            if (isBulkScanCancelled) break;
            if ((Date.now() - startedAt) > settings.maxDurationMs) {
                console.warn('[Easy Folders] Auto-load timed out. Continuing with current Recent list snapshot.');
                break;
            }

            const targets = collectManualRecentScrollTargets();
            if (pass === 0 || pass % 10 === 0) {
                console.debug('[Easy Folders] Auto-load Recent targets:', {
                    count: targets.length,
                    primary: getPrimaryDebugInfo(targets)
                });
            }

            let moved = false;
            clickVisibleShowMoreButtons(document, true);
            targets.forEach(target => {
                moved = scrollTargetDown(target) || moved;
            });

            await sleep(settings.stepDelayMs);
            if (isBulkScanCancelled) break;

            const currentCount = recordNewElements();
            showRecentAutoLoadNotice(`Loading Recent conversations... ${currentCount} found`);

            if (currentCount > lastCount) {
                lastCount = currentCount;
                stablePasses = 0;
                continue;
            }

            stablePasses += 1;
            const anyCanStillScroll = targets.some(target => {
                const maxScrollTop = Math.max((target.scrollHeight || 0) - (target.clientHeight || 0), 0);
                return maxScrollTop - (target.scrollTop || 0) > settings.bottomThreshold;
            });

            if (stablePasses >= settings.stablePassThreshold && !anyCanStillScroll) {
                reachedBottomConfirmed = true;
                break;
            }

            if (stablePasses >= settings.stablePassThreshold && !moved) {
                console.warn('[Easy Folders] Auto-load could not move Recent sidebar further. Continuing with current snapshot.');
                break;
            }
        }

        if (!isBulkScanCancelled) {
            await sleep(settings.settleDelayMs);
        }

        const finalCount = recordNewElements();
        const restoreScrollPositions = () => {
            originalScrollPositions.forEach((original, target) => {
                if (!target || typeof original !== 'number') return;
                try { /* ignore */ 
                    target.scrollTop = original;
                    dispatchScrollSignals(target);
                } catch (error) {
                    // ignore restore failures
                }
            });
            if (typeof window !== 'undefined') {
                window.scrollTo(0, windowScrollY);
            }
        };

        return {
            loadedCount: finalCount,
            restore: restoreScrollPositions,
            cancelled: isBulkScanCancelled,
            reachedBottom: reachedBottomConfirmed,
            snapshots: Array.from(seenSnapshots.values())
        };
    }

    async function gatherAllRecentConversationElements(options = {}) {
        const settings = {
            performScrollScan: false,
            maxCycles: 520,
            stepDelayMs: 90,
            stableCycleThreshold: 45,
            maxDurationMs: 95000,
            ...options
        };

        const containers = collectConversationContainers().filter(Boolean);
        const snapshots = new Map();
        const conversationSelectorQuery = RECENT_CONVERSATION_SELECTORS.join(',');

        const collectVisibleSnapshots = () => {
            containers.forEach(container => {
                if (!container || !container.querySelectorAll) return;
                RECENT_CONVERSATION_SELECTORS.forEach(selector => {
                    container.querySelectorAll(selector).forEach(element => {
                        const snapshot = buildRecentSnapshotFromElement(element);
                        if (snapshot) upsertRecentSnapshot(snapshots, snapshot);
                    });
                });
            });
            RECENT_CONVERSATION_SELECTORS.forEach(selector => {
                document.querySelectorAll(selector).forEach(element => {
                    const snapshot = buildRecentSnapshotFromElement(element);
                    if (snapshot) upsertRecentSnapshot(snapshots, snapshot);
                });
            });
        };

        const getSnapshotCount = () => snapshots.size;
        collectVisibleSnapshots();

        if (!settings.performScrollScan) {
            return Array.from(snapshots.values());
        }

        const scrollableContainers = containers.filter(container => {
            if (!container) return false;
            const canScroll = (container.scrollHeight - container.clientHeight) > 20;
            if (!canScroll) return false;
            if (!container.querySelector) return true;
            try { /* ignore */ 
                return !!container.querySelector(conversationSelectorQuery);
            } catch (error) {
                return true;
            }
        });
        if (scrollableContainers.length === 0) {
            return Array.from(snapshots.values());
        }

        const originalScrollPositions = new Map();
        scrollableContainers.forEach(container => {
            originalScrollPositions.set(container, container.scrollTop);
        });

        const reachedBottom = () => scrollableContainers.every(container => {
            if (!container) return true;
            const maxScrollTop = Math.max((container.scrollHeight || 0) - (container.clientHeight || 0), 0);
            return (maxScrollTop - (container.scrollTop || 0)) <= 16;
        });

        let stableCycles = 0;
        let lastCount = getSnapshotCount();
        const startedAt = Date.now();

        for (let cycle = 0; cycle < settings.maxCycles; cycle++) {
            if (isBulkScanCancelled) break;
            if ((Date.now() - startedAt) > settings.maxDurationMs) {
                console.warn('[Easy Folders] Scroll scan timed out. Using current Recent list snapshot.');
                break;
            }

            let cycleMadeProgress = false;
            if (clickVisibleShowMoreButtons(document, true)) {
                cycleMadeProgress = true;
            }

            for (const container of scrollableContainers) {
                if (!container) continue;

                const previousTop = container.scrollTop || 0;
                const step = Math.max((container.clientHeight || 0) * 0.85, 220);
                const maxScrollTop = Math.max((container.scrollHeight || 0) - (container.clientHeight || 0), 0);
                const nextTop = Math.min(previousTop + step, maxScrollTop);

                if (nextTop > previousTop) {
                    container.scrollTop = nextTop;
                    container.dispatchEvent(new Event('scroll', { bubbles: true }));
                    cycleMadeProgress = true;
                } else if (maxScrollTop > previousTop) {
                    container.scrollTop = maxScrollTop;
                    container.dispatchEvent(new Event('scroll', { bubbles: true }));
                    cycleMadeProgress = true;
                }

                await sleep(settings.stepDelayMs);
                if (isBulkScanCancelled) break;
                collectVisibleSnapshots();
            }

            collectVisibleSnapshots();
            const currentCount = getSnapshotCount();
            const atBottom = reachedBottom();

            if (cycle % 6 === 0) {
                setBulkScanStatus(`Loading Recent list... ${currentCount} found`);
            }

            if (currentCount > lastCount) {
                lastCount = currentCount;
                stableCycles = 0;
                console.log(`[Easy Folders] Scroll scan progress: ${lastCount} items collected...`);
                continue;
            }

            if (!atBottom && !cycleMadeProgress) {
                scrollableContainers.forEach(container => {
                    if (!container) return;
                    const maxScrollTop = Math.max((container.scrollHeight || 0) - (container.clientHeight || 0), 0);
                    if ((container.scrollTop || 0) < maxScrollTop) {
                        container.scrollTop = maxScrollTop;
                        container.dispatchEvent(new Event('scroll', { bubbles: true }));
                        cycleMadeProgress = true;
                    }
                });
            }

            if (atBottom) {
                stableCycles += 1;
            } else if (cycleMadeProgress) {
                stableCycles = Math.max(stableCycles - 1, 0);
            } else {
                stableCycles += 1;
            }

            if ((atBottom && stableCycles >= settings.stableCycleThreshold) || (!cycleMadeProgress && stableCycles >= Math.min(settings.stableCycleThreshold, 10))) {
                console.log(`[Easy Folders] Scroll scan settled at ${currentCount} items (atBottom=${atBottom}).`);
                break;
            }
        }

        scrollableContainers.forEach(container => {
            const original = originalScrollPositions.get(container);
            if (typeof original === 'number') {
                container.scrollTop = original;
            }
        });

        collectVisibleSnapshots();
        console.log(`[Easy Folders] Scroll scan complete. Total unique items: ${snapshots.size}`);
        return Array.from(snapshots.values());
    }

    function extractHrefFromConversationElement(element) {
        if (!element) return null;

        const tryGetHref = (el) => {
            return el.getAttribute('href') ||
                el.getAttribute('data-url') ||
                el.getAttribute('ng-reflect-href') ||
                el.getAttribute('router-link');
        };

        // 1. Check element itself
        let href = tryGetHref(element);
        if (href) return href;

        // 2. Check children (including shadow DOM)
        const findInDescendants = (root) => {
            const anchors = root.querySelectorAll('a');
            for (const a of anchors) {
                const h = tryGetHref(a);
                if (h) return h;
            }

            // Check Shadow DOM of children
            const children = root.children;
            for (const child of children) {
                if (child.shadowRoot) {
                    const h = findInDescendants(child.shadowRoot);
                    if (h) return h;
                }
            }
            return null;
        };

        href = findInDescendants(element);
        if (href) return href;

        if (element.shadowRoot) {
            href = findInDescendants(element.shadowRoot);
        }

        return href;
    }



    // Helper function to extract conversation title from element

    function extractConversationTitle(element) {
        const titleSelectors = [
            '.conversation-title',
            '[class*="conversation-title"]',
            '.gds-body-m',
            'div[dir="ltr"]',
            'span',
            'div'
        ];

        for (const selector of titleSelectors) {
            const titleElements = element.querySelectorAll(selector);
            for (const titleElement of titleElements) {
                if (titleElement && titleElement.textContent && titleElement.textContent.trim()) {
                    const title = titleElement.textContent.trim();
                    // Skip if it's just whitespace, very short, or a video timestamp like "0:08 / 0:08"
                    if (title.length > 2 && !/^\s*$/.test(title) && !/^\d+:\d{2}\s*\/\s*\d+:\d{2}$/.test(title) && title !== 'Gemini' && title !== 'Gems') {
                        return title.replace(/\s*-\s*(Google\s*)?Gemini$/i, '').trim();
                    }
                }
            }
        }

        // Fallback: try to get text content directly from the element
        const text = element.textContent.trim();
        if (text && text.length > 2 && !/^\d+:\d{2}\s*\/\s*\d+:\d{2}$/.test(text) && text !== 'Gemini' && text !== 'Gems') {
            return text.replace(/\s*-\s*(Google\s*)?Gemini$/i, '').trim();
        }

        return null;
    }



    function extractConversationIdFromJslog(element) {
        const tryExtractFromString = (value) => {
            if (!value) return null;
            // Match c_ prefix or 8-32 char hex conversation IDs
            const match = value.match(/c_([a-z0-9]+)/i) || value.match(/^([a-f0-9]{16})$/i) || value.match(/^([a-f0-9]{8,32})$/i);
            if (match) {
                return match[1] || match[0];
            }
            return null;
        };

        const jslog = element.getAttribute('jslog');
        if (jslog) {
            const patterns = [
                /BardVeMetadataKey:\[[^\]]*\["c_([^"]+)"[^\]]*\]/,
                /\["c_([^"]+)"/,
                /\["([a-f0-9]{8,32})"/i,
                /"c_([^"]+)"/,
                /"([a-f0-9]{8,32})"/i,
                /c_([a-f0-9]+)/i,
                /([a-f0-9]{16})/i
            ];

            for (const pattern of patterns) {
                const match = jslog.match(pattern);
                if (match && (match[1] || match[0])) {
                    return match[1] || match[0];
                }
            }
        }

        const attributeCandidates = [
            element.getAttribute('data-conversation-id'),
            element.getAttribute('conversation-id'),
            element.getAttribute('data-history-id'),
            element.getAttribute('data-id'),
            element.getAttribute('data-test-id')
        ];

        for (const candidate of attributeCandidates) {
            const parsed = tryExtractFromString(candidate);
            if (parsed) {
                return parsed;
            }
        }

        let candidateUrl = element.getAttribute('href') ||
            element.getAttribute('data-url') ||
            element.getAttribute('data-link') ||
            (element.dataset ? (element.dataset.href || element.dataset.url) : null);

        if (!candidateUrl) {
            const anchor = element.querySelector('a[href*="/app/"], a[href*="/c/"], a[href*="/gem/"]');
            if (anchor) {
                candidateUrl = anchor.getAttribute('href');
            }
        }

        if (candidateUrl) {
            const normalized = normalizeConversationUrl(candidateUrl);
            const idFromUrl = extractConversationId(normalized || candidateUrl);
            if (idFromUrl) {
                return idFromUrl;
            }
            const fallback = tryExtractFromString(candidateUrl);
            if (fallback) {
                return fallback;
            }
        }

        return null;
    }

    // Helper function to find title matches between gem page and sidebar

    function findTitleMatches(gemConversations, sidebarConversations) {

        const matches = [];



        for (const gemConv of gemConversations) {

            for (const sidebarConv of sidebarConversations) {

                if (normalizeTitle(gemConv.title) === normalizeTitle(sidebarConv.title)) {

                    matches.push({

                        gemTitle: gemConv.title,

                        sidebarTitle: sidebarConv.title,

                        conversationId: sidebarConv.conversationId

                    });

                    break; // Found match, move to next gem conversation

                }

            }

        }



        return matches;

    }



    // Helper function to normalize titles for comparison

    function normalizeTitle(title) {

        return title

            .toLowerCase()

            .trim()

            .replace(/\s+/g, ' ') // Replace multiple spaces with single space

            .replace(/[^\w\s]/g, ''); // Remove special characters

    }



    // Helper function to process matches and add to folder

    async function processMatches(matches, gemId, gemFolder) {

        const alreadyInFolders = {};

        const newlyAdded = {};

        const skippedDuplicates = {};

        let totalProcessed = 0;

        let totalAdded = 0;

        let totalSkipped = 0;



        for (const match of matches) {

            totalProcessed++;



            const conversationUrl = `https://gemini.google.com/gem/${gemId}/${match.conversationId}`;

            const normalizedUrl = normalizeConversationUrl(conversationUrl);



            // Check if already in this folder

            if (gemFolder.conversations.some(conv => (typeof conv === 'string' ? conv === normalizedUrl : conv.url === normalizedUrl))) {

                if (!alreadyInFolders[gemFolder.name]) alreadyInFolders[gemFolder.name] = 0;

                alreadyInFolders[gemFolder.name]++;

                totalSkipped++;



                continue;

            }



            // Check if in any other folder

            const existingFolder = findConversationInFolders(normalizedUrl);

            if (existingFolder) {

                if (!skippedDuplicates[existingFolder.name]) skippedDuplicates[existingFolder.name] = 0;

                skippedDuplicates[existingFolder.name]++;

                totalSkipped++;



                continue;

            }



            // Add to folder (store as object with url and title)

            gemFolder.conversations.push({ url: normalizedUrl, title: match.gemTitle });

            if (!newlyAdded[gemFolder.name]) newlyAdded[gemFolder.name] = [];

            newlyAdded[gemFolder.name].push(match.gemTitle);

            totalAdded++;





        }



        // Save changes

        saveFolders();

        updateFolderDisplay(); cleanupVestigialButtons();



        return {

            alreadyInFolders,

            newlyAdded,

            skippedDuplicates,

            totalAdded,

            totalSkipped,

            totalProcessed

        };

    }



    // Show comprehensive bulk sync results in a modal

    function showBulkSyncResultsModal(alreadyInFolders, newlyAdded, skippedDuplicates, totalAdded, totalSkipped, totalProcessed) {

        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());



        const modal = document.createElement('div');

        modal.className = 'easy-folders-modal';

        modal.style.cssText = `

            position: fixed !important;

            top: 0 !important;

            left: 0 !important;

            width: 100% !important;

            height: 100% !important;

            background: rgba(0, 0, 0, 0.85) !important;

            z-index: 10000 !important;

            display: flex !important;

            align-items: center !important;

            justify-content: center !important;

            animation: fadeIn 0.2s ease-out;

            backdrop-filter: blur(2px);

        `;



        let alreadyExistsContent = '';

        if (Object.keys(alreadyInFolders).length > 0) {

            alreadyExistsContent = `

                <div style="margin-bottom: 20px;">

                    <h3 style="margin: 0 0 10px 0 !important; color: #e3e3e3 !important; font-size: 16px; font-family: 'Google Sans', sans-serif;">Already in Folders:</h3>

                    ${Object.entries(alreadyInFolders).map(([folderName, count]) =>

                `<div style="color: #aaa !important; font-size: 14px; margin: 5px 0; font-family: 'Google Sans', sans-serif;">${count} conversation${count === 1 ? '' : 's'} already in "${escapeHtml(folderName)}"</div>`

            ).join('')}

                </div>

            `;

        }



        let skippedDuplicatesContent = '';

        if (Object.keys(skippedDuplicates).length > 0) {

            skippedDuplicatesContent = `

                <div style="margin-bottom: 20px;">

                    <h3 style="margin: 0 0 10px 0 !important; color: #ffc107 !important; font-size: 16px; font-family: 'Google Sans', sans-serif;">Skipped Duplicates:</h3>

                    ${Object.entries(skippedDuplicates).map(([folderName, count]) =>

                `<div style="color: #ffeb3b !important; font-size: 14px; margin: 5px 0; font-family: 'Google Sans', sans-serif;">${count} duplicate${count === 1 ? '' : 's'} skipped in "${escapeHtml(folderName)}"</div>`

            ).join('')}

                </div>

            `;

        }



        let newlyAddedContent = '';

        if (Object.keys(newlyAdded).length > 0) {

            newlyAddedContent = `

                <div style="margin-bottom: 20px;">

                    <h3 style="margin: 0 0 10px 0 !important; color: #4caf50 !important; font-size: 16px; font-family: 'Google Sans', sans-serif;">✅ Newly Added:</h3>

                    ${Object.entries(newlyAdded).map(([folderName, conversations]) =>

                `<div style="margin: 10px 0;">

                            <div style="color: #4285f4 !important; font-weight: 500; margin-bottom: 5px; font-family: 'Google Sans', sans-serif;">${escapeHtml(folderName)} (${conversations.length})</div>

                            ${conversations.map(title =>

                    `<div style="color: #ccc !important; font-size: 12px; margin-left: 15px; margin: 2px 0; font-family: 'Google Sans', sans-serif;">• ${escapeHtml(title)}</div>`

                ).join('')}

                        </div>`

            ).join('')}

                </div>

            `;

        }



        // Summary message

        let summaryMessage = '';

        if (totalAdded === 0 && Object.keys(alreadyInFolders).length === 0 && totalSkipped === 0) {

            summaryMessage = `<div style="color: #aaa !important; text-align: center; margin: 20px 0; font-family: 'Google Sans', sans-serif;">No gem conversations found to sync in Recent section.</div>`;

        } else {

            summaryMessage = `

                <div style="background: rgba(255,255,255,0.1); padding: 15px; border-radius: 8px; margin-bottom: 20px; font-family: 'Google Sans', sans-serif;">

                    <div style="color: #e3e3e3 !important; font-size: 16px; font-weight: 500; margin-bottom: 10px; text-align: center;">Bulk Sync Summary</div>

                    <div style="color: #ccc !important; font-size: 14px; text-align: center;">

                        Processed: <span style="color: #4285f4 !important; font-weight: 500;">${totalProcessed}</span> conversations<br>

                        Added: <span style="color: #4caf50 !important; font-weight: 500;">${totalAdded}</span> • 

                        Skipped: <span style="color: #ffc107 !important; font-weight: 500;">${totalSkipped}</span> • 

                        Already existed: <span style="color: #aaa !important; font-weight: 500;">${Object.values(alreadyInFolders).reduce((a, b) => a + b, 0)}</span>

                    </div>

                </div>

            `;

        }



        modal.innerHTML = efHtml(`

        

            <div style="

                background: #23272f !important;

                color: #e3e3e3 !important;

                border-radius: 12px;

                padding: 24px;

                max-width: 600px;

                width: 90%;

                max-height: 80vh;

                overflow-y: auto;

                box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);

                font-family: 'Google Sans', sans-serif;

                border: 1px solid rgba(255, 255, 255, 0.1);

            ">

                <h2 style="margin: 0 0 20px 0 !important; color: #e3e3e3 !important; font-size: 20px; text-align: center; font-family: 'Google Sans', sans-serif; font-weight: 600;">🔍 Bulk Scan Results</h2>

                ${summaryMessage}

                ${newlyAddedContent}

                ${alreadyExistsContent}

                ${skippedDuplicatesContent}

                <div style="text-align: center; margin-top: 24px;">

                    <button id="bulk-sync-results-ok-btn" style="

                        background: #4285f4 !important;

                        color: white !important;

                        border: none;

                        padding: 12px 24px;

                        border-radius: 6px;

                        font-size: 16px;

                        font-family: 'Google Sans', sans-serif;

                        font-weight: 500;

                        cursor: pointer;

                        transition: background 0.2s;

                        min-width: 80px;

                    ">OK</button>

                </div>

            </div>

        `);



        // After setting modal.innerHTML, render the filtered prompts into the prompt list





        document.body.appendChild(modal);



        // Style OK button hover effect

        const okButton = document.getElementById('bulk-sync-results-ok-btn');

        okButton.addEventListener('mouseenter', () => {

            okButton.style.background = '#3367d6 !important';

        });

        okButton.addEventListener('mouseleave', () => {

            okButton.style.background = '#4285f4 !important';

        });



        // Close modal on OK button click

        okButton.addEventListener('click', () => {

            document.body.removeChild(modal);

        });



        // Close modal on background click

        modal.addEventListener('click', (e) => {

            if (e.target === modal) {

                document.body.removeChild(modal);

            }

        });



        // Close modal on Escape key

        const handleKeyDown = (e) => {

            if (e.key === 'Escape') {

                document.body.removeChild(modal);

                document.removeEventListener('keydown', handleKeyDown);

            }

        };

        document.addEventListener('keydown', handleKeyDown);


    }





    // Expose `performBulkScan` globally for direct invocation from the sync button
    if (typeof window.EasyFolders === 'undefined') {

        window.EasyFolders = {};

    }

    window.EasyFolders.bulkScan = performBulkScan;

    // Also expose as the legacy global function name for compatibility

    window.easyFoldersBulkScan = performBulkScan;





    // --- INITIALIZE ALL FEATURES ---


    // --- PRO ACCOUNT, 30-DAY LEGACY GRACE & CLOUD SYNC LOGIC (v2.1.0) ---
    const EF_ACCOUNT_PORTAL_URL = ('ht' + 'tps://') + ('www.' + 'easyfolders' + '.online') + '/account';
    window.EasyFoldersAuthState = window.EasyFoldersAuthState || null;

    function isPro() {
        if (window.EasyFoldersAuthState) {
            return Boolean(window.EasyFoldersAuthState.effectivePro);
        }
        return !!window.EasyFoldersProActivated;
    }

    function getProMenuLabel() {
        const st = window.EasyFoldersAuthState;
        if (st && st.signedIn && st.proActive) return 'Pro Account & Cloud Sync';
        if (st && st.signedIn && !st.proActive) return 'Bind Pro License Key';
        if (st && st.legacyGraceActive) return `Pro Account (${st.legacyGraceDaysLeft}d Grace)`;
        if (st && st.legacyGraceExpired) return 'Pro Account (Bind Key)';
        return 'Pro Account / Upgrade';
    }

    function recordSyncTombstone(entity, id) {
        if (!id || !isContextValid()) return;
        try {
            chrome.runtime.sendMessage({ type: 'efRecordTombstone', entity, id: String(id) }, () => {
                void chrome.runtime.lastError;
            });
        } catch {
            // Non-fatal
        }
    }

    function applyAuthStateInContent(authState) {
        const prev = window.EasyFoldersAuthState;
        const wasDisconnected = !prev || !prev.signedIn || !prev.proActive || prev.sessionExpired;
        const nowConnected = Boolean(authState && authState.signedIn && authState.proActive && !authState.sessionExpired);
        const wasPro = Boolean(prev && prev.effectivePro);
        window.EasyFoldersAuthState = authState;
        window.EasyFoldersProActivated = Boolean(authState && authState.effectivePro);
        updateHeaderSyncIndicator();
        renderSyncAndNoticeBanner();
        if (!wasPro && window.EasyFoldersProActivated) {
            if (typeof syncLinkedNotebookFoldersWithSidebar === 'function') syncLinkedNotebookFoldersWithSidebar();
            if (typeof syncCurrentNotebookPageChats === 'function') {
                syncCurrentNotebookPageChats();
                setTimeout(syncCurrentNotebookPageChats, 800);
                setTimeout(syncCurrentNotebookPageChats, 2000);
            }
            if (typeof resumePendingNotebookFolderScanIfAny === 'function') {
                setTimeout(resumePendingNotebookFolderScanIfAny, 250);
            }
        }
        if (wasDisconnected && nowConnected) {
            const openModal = document.getElementById('ef-pro-account-modal');
            if (openModal && (openModal.querySelector('#ef-auth-form') || openModal.querySelector('#ef-totp-form') || openModal.querySelector('#ef-portal-signin-btn'))) {
                openModal.remove();
                showTemporaryMessage('✅ Signed in & Pro Cloud Sync active!');
            }
        }
    }

    function refreshAuthStateFromBackground(triggerPull = false) {
        if (!isContextValid()) return;
        chrome.runtime.sendMessage({ type: 'efAuthGetState' }, (resp) => {
            if (chrome.runtime.lastError || !resp || !resp.ok || !resp.authState) return;
            applyAuthStateInContent(resp.authState);
            if (triggerPull && resp.authState.signedIn && resp.authState.proActive && resp.authState.syncEnabled) {
                chrome.runtime.sendMessage({ type: 'efSyncPullIfNeeded', force: false }, () => {
                    void chrome.runtime.lastError;
                });
            }
        });
    }

    function updateHeaderSyncIndicator() {
        const dot = document.getElementById('ef-header-sync-dot');
        const btn = document.getElementById('ef-header-sync-btn');
        if (!dot || !btn) return;
        const st = window.EasyFoldersAuthState;
        if (!st) {
            dot.style.background = '#9aa0a6';
            btn.title = 'Account & Cloud Sync';
            return;
        }
        if (st.signedIn && st.proActive) {
            const syncState = (st.syncStatus && st.syncStatus.state) || 'synced';
            if (syncState === 'synced') {
                dot.style.background = '#34a853';
                btn.title = `Pro Cloud Sync active (${st.email})`;
            } else if (syncState === 'syncing') {
                dot.style.background = '#4285f4';
                btn.title = 'Syncing with Easy Folders Cloud...';
            } else if (syncState === 'offline' || syncState === 'paused') {
                dot.style.background = '#fbbc04';
                btn.title = st.syncStatus?.message || 'Cloud Sync paused/offline';
            } else {
                dot.style.background = '#ea4335';
                btn.title = st.syncStatus?.message || 'Sync attention required';
            }
        } else if (st.legacyGraceActive) {
            dot.style.background = '#fbbc04';
            btn.title = `Legacy Pro grace period (${st.legacyGraceDaysLeft}d left) — click to set up Pro account`;
        } else if (st.legacyGraceExpired || (st.signedIn && !st.proActive)) {
            dot.style.background = '#ea4335';
            btn.title = 'Action required: bind your Pro license key';
        } else {
            dot.style.background = '#9aa0a6';
            btn.title = 'Local-only (Free) — click for Pro Account & Cloud Sync';
        }
    }

    function renderSyncAndNoticeBanner() {
        const slot = document.getElementById('ef-sync-banner-slot');
        if (!slot || !isContextValid()) return;

        chrome.storage.local.get(['efGemConversionDone', 'efGemConversionCount', 'efGemConversionNoticeDismissed'], (res) => {
            const st = window.EasyFoldersAuthState;
            const banners = [];

            if (res.efGemConversionDone && !res.efGemConversionNoticeDismissed) {
                const cnt = Number(res.efGemConversionCount) || 1;
                banners.push(`
                    <div id="ef-gem-conv-banner" style="background:rgba(66,133,244,0.16);border:1px solid rgba(66,133,244,0.45);border-radius:6px;padding:7px 9px;margin:4px 0;font-size:11px;line-height:1.35;display:flex;flex-direction:column;gap:5px;">
                        <div><strong>Gem folders updated:</strong> ${cnt} legacy Gem folder(s) were converted to regular folders. All chats &amp; subfolders are safe.</div>
                        <div style="display:flex;justify-content:flex-end;">
                            <button id="ef-dismiss-gem-conv" type="button" style="background:rgba(66,133,244,0.28);color:inherit;border:none;border-radius:4px;padding:3px 8px;font-size:11px;cursor:pointer;font-weight:600;">Dismiss</button>
                        </div>
                    </div>
                `);
            }

            if (st && st.legacyGraceActive && !st.proActive) {
                banners.push(`
                    <div style="background:rgba(251,188,4,0.14);border:1px solid rgba(251,188,4,0.45);border-radius:6px;padding:7px 9px;margin:4px 0;font-size:11px;line-height:1.35;display:flex;flex-direction:column;gap:5px;">
                        <div><strong>Pro Upgrade Notice (${st.legacyGraceDaysLeft}d left):</strong> Link your saved Payhip key to an Easy Folders account to keep Pro &amp; unlock Cloud Sync.</div>
                        <div style="display:flex;justify-content:flex-end;">
                            <button id="ef-banner-open-account" type="button" style="background:#fbbc04;color:#111;border:none;border-radius:4px;padding:3px 8px;font-size:11px;cursor:pointer;font-weight:700;">Set Up Account</button>
                        </div>
                    </div>
                `);
            } else if (st && st.legacyGraceExpired && !st.proActive) {
                banners.push(`
                    <div style="background:rgba(234,67,53,0.16);border:1px solid rgba(234,67,53,0.5);border-radius:6px;padding:7px 9px;margin:4px 0;font-size:11px;line-height:1.35;display:flex;flex-direction:column;gap:5px;">
                        <div><strong>30-day Pro grace ended:</strong> Sign in and bind your saved Payhip key to restore Pro &amp; Cloud Sync.</div>
                        <div style="display:flex;justify-content:flex-end;">
                            <button id="ef-banner-open-account" type="button" style="background:#ea4335;color:#fff;border:none;border-radius:4px;padding:3px 8px;font-size:11px;cursor:pointer;font-weight:700;">Bind Key Now</button>
                        </div>
                    </div>
                `);
            } else if (st && st.signedIn && st.proActive && st.syncStatus && (st.syncStatus.state === 'auth-expired' || st.syncStatus.state === 'error')) {
                const isExpired = st.syncStatus.state === 'auth-expired';
                banners.push(`
                    <div style="background:rgba(234,67,53,0.16);border:1px solid rgba(234,67,53,0.5);border-radius:6px;padding:7px 9px;margin:4px 0;font-size:11px;line-height:1.35;display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <span>${escapeHtml(st.syncStatus.message || 'Cloud Sync needs attention')}</span>
                        <button id="ef-banner-open-account" type="button" style="background:#4285f4;color:#fff;border:none;border-radius:4px;padding:3px 8px;font-size:11px;cursor:pointer;font-weight:600;flex-shrink:0;">${isExpired ? 'Sign In' : 'Open'}</button>
                    </div>
                `);
            }

            if (banners.length === 0) {
                slot.style.display = 'none';
                slot.innerHTML = efHtml('');
                return;
            }

            slot.style.display = 'block';
            slot.innerHTML = efHtml(banners.join(''));

            const dismissGemBtn = slot.querySelector('#ef-dismiss-gem-conv');
            if (dismissGemBtn) {
                dismissGemBtn.addEventListener('click', () => {
                    chrome.storage.local.set({ efGemConversionNoticeDismissed: true }, () => {
                        renderSyncAndNoticeBanner();
                    });
                });
            }

            const openAccBtn = slot.querySelector('#ef-banner-open-account');
            if (openAccBtn) {
                openAccBtn.addEventListener('click', () => {
                    showProAccountModal();
                });
            }
        });
    }

    function sendBgMessageAsync(payload) {
        return new Promise((resolve) => {
            chrome.runtime.sendMessage(payload, (resp) => {
                if (chrome.runtime.lastError) {
                    resolve({ ok: false, message: chrome.runtime.lastError.message });
                } else {
                    resolve(resp || { ok: false, message: 'No response' });
                }
            });
        });
    }

    function showProAccountModal() {
        document.querySelectorAll('#ef-pro-account-modal').forEach((m) => m.remove());
        const pTheme = getModalPalette();
        const overlay = document.createElement('div');
        overlay.id = 'ef-pro-account-modal';
        overlay.className = 'easy-folders-modal';
        overlay.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${pTheme.overlay};backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;`;

        let activeTab = 'login';
        let needsTotp = false;
        let pendingEmail = '';
        let pendingPassword = '';
        let totpBackupMode = false;

        async function renderModal() {
            const resp = await sendBgMessageAsync({ type: 'efAuthGetState' });
            const st = (resp && resp.ok && resp.authState) ? resp.authState : (window.EasyFoldersAuthState || {
                signedIn: false, proActive: false, legacyKeyPresent: false, legacyKey: '', legacyGraceActive: false, legacyGraceDaysLeft: 0, legacyGraceExpired: false, syncEnabled: true, syncStatus: { state: 'local-only', message: 'Local-only (Free)' }
            });
            applyAuthStateInContent(st);

            let bodyHtml = '';
            const isSessionExpired = Boolean(st.sessionExpired || (st.syncStatus && st.syncStatus.state === 'auth-expired'));
            if (isSessionExpired && st.email && !pendingEmail) {
                pendingEmail = st.email;
                activeTab = 'login';
            }

            if (st.signedIn && st.proActive && !isSessionExpired) {
                const syncStateText = st.syncEnabled
                    ? (st.syncStatus?.message || 'Ready')
                    : 'Paused';
                const lastSynced = st.syncStatus?.lastSyncedAt
                    ? new Date(st.syncStatus.lastSyncedAt).toLocaleString()
                    : 'Not synced yet';
                bodyHtml = `
                    <div style="text-align:left;display:flex;flex-direction:column;gap:12px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                            <div>
                                <div style="font-weight:700;font-size:1.05em;">${escapeHtml(st.email || '')}</div>
                                <div data-easy-modal-subtext="true" style="font-size:0.85em;margin-top:2px;">
                                    ${st.role === 'admin' ? 'Admin Pro' : 'Easy Folders Pro'} · ${st.totpEnabled ? '2FA Enabled' : '2FA Off'} · Rev ${st.baseRevision || 0}
                                </div>
                            </div>
                            <span style="background:rgba(52,168,83,0.22);color:#34a853;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;">Pro Active</span>
                        </div>

                        <div data-easy-modal-row="true" style="padding:10px 12px;border-radius:8px;${pTheme.input}">
                            <div style="font-size:0.9em;font-weight:600;">Cloud Sync: ${escapeHtml(syncStateText)}</div>
                            <div data-easy-modal-subtext="true" style="font-size:0.82em;margin-top:4px;">Last synced: ${escapeHtml(lastSynced)}</div>
                            <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:0.9em;cursor:pointer;">
                                <input type="checkbox" id="ef-modal-sync-toggle" ${st.syncEnabled ? 'checked' : ''} />
                                <span>Automatically sync across devices</span>
                            </label>
                        </div>

                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                            <button id="ef-modal-sync-now" style="flex:1;background:#4285f4;color:#fff;border:none;padding:9px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Sync Now</button>
                            <button id="ef-modal-open-portal" data-easy-modal-neutral="true" style="flex:1;${pTheme.neutralButton}padding:9px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Manage Account &amp; 2FA</button>
                        </div>

                        <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:${pTheme.rowBorder};">
                            <button id="ef-modal-signout" style="flex:1;background:rgba(234,67,53,0.16);color:#ea4335;border:1px solid rgba(234,67,53,0.45);padding:8px 12px;border-radius:8px;cursor:pointer;font-weight:600;">Sign Out (Wipe Local)</button>
                            <button id="ef-modal-close" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Close</button>
                        </div>
                    </div>
                `;
            } else if (st.signedIn && !st.proActive && !isSessionExpired) {
                bodyHtml = `
                    <div style="text-align:left;display:flex;flex-direction:column;gap:12px;">
                        <div style="font-size:0.95em;">Signed in as <strong>${escapeHtml(st.email || '')}</strong></div>
                        <div data-easy-modal-subtext="true" style="font-size:0.88em;line-height:1.45;">
                            Bind your Payhip Pro license key once to unlock unlimited folders, prompts, Notebooks integration, and unlimited-device Cloud Sync.
                        </div>
                        <input type="text" id="ef-bind-key-input" value="${escapeHtml(st.legacyKey || '')}" placeholder="Enter Payhip Pro License Key" style="${pTheme.input}padding:10px;width:100%;box-sizing:border-box;border-radius:6px;font-family:monospace;" />
                        <div style="display:flex;gap:8px;">
                            <button id="ef-bind-key-btn" style="flex:1;background:#4285f4;color:#fff;border:none;padding:10px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Bind Pro License</button>
                            <button id="ef-modal-signout" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:10px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Sign Out</button>
                            <button id="ef-modal-close" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:10px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Close</button>
                        </div>
                    </div>
                `;
            } else {
                const graceNote = isSessionExpired
                    ? `<div style="background:rgba(234,67,53,0.16);border:1px solid rgba(234,67,53,0.5);border-radius:8px;padding:10px 12px;font-size:0.86em;text-align:left;line-height:1.45;">
                        <strong>Extension session expired:</strong> Your browser extension token is no longer valid (this happens after changing your password or signing out other devices). Sign in below to reconnect Cloud Sync — your local folders are safe.
                       </div>`
                    : (st.legacyGraceActive
                    ? `<div style="background:rgba(251,188,4,0.16);border:1px solid rgba(251,188,4,0.45);border-radius:8px;padding:9px 11px;font-size:0.85em;text-align:left;line-height:1.4;">
                        <strong>v2.0.2 Pro Upgrade (${st.legacyGraceDaysLeft} days remaining):</strong> Your saved Payhip key is detected and will be pre-filled once you create/sign into an account.
                       </div>`
                    : (st.legacyGraceExpired
                        ? `<div style="background:rgba(234,67,53,0.16);border:1px solid rgba(234,67,53,0.45);border-radius:8px;padding:9px 11px;font-size:0.85em;text-align:left;line-height:1.4;">
                            <strong>30-day grace ended:</strong> Sign in (or create an account) to bind your saved Payhip key and restore Pro + Cloud Sync.
                           </div>`
                        : `<div data-easy-modal-subtext="true" style="font-size:0.88em;line-height:1.4;">
                            Free users stay 100% local in Chrome. Sign in to an Easy Folders Pro account to unlock Pro features and unlimited-device Cloud Sync.
                           </div>`));

                const noPmAttrs = 'autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-protonpass-ignore="true" data-form-type="other"';
                if (needsTotp && activeTab === 'login') {
                    bodyHtml = `
                        <form id="ef-totp-form" autocomplete="off" style="text-align:left;display:flex;flex-direction:column;gap:10px;">
                            <div data-easy-modal-subtext="true" style="font-size:0.88em;line-height:1.4;">
                                Enter your <strong>Easy Folders</strong> 2FA code for <strong>${escapeHtml(pendingEmail)}</strong>
                            </div>
                            ${totpBackupMode
                                ? `<label for="ef-auth-backup" style="font-size:0.84em;font-weight:600;">Recovery Backup Code</label>
                                   <input type="text" id="ef-auth-backup" name="ef_manual_backup" ${noPmAttrs} placeholder="ABCDE-12345" style="${pTheme.input}padding:10px;width:100%;box-sizing:border-box;border-radius:6px;font-family:monospace;text-align:center;" />`
                                : `<label for="ef-auth-totp" style="font-size:0.84em;font-weight:600;">6-Digit Easy Folders Authenticator Code</label>
                                   <input type="text" id="ef-auth-totp" name="ef_manual_code" inputmode="numeric" ${noPmAttrs} pattern="[0-9]{6}" maxlength="6" placeholder="000000" style="${pTheme.input}padding:10px;width:100%;box-sizing:border-box;border-radius:6px;letter-spacing:0.25em;font-size:1.15em;text-align:center;" />`
                            }
                            <div style="display:flex;gap:8px;margin-top:2px;">
                                <button type="submit" id="ef-totp-submit" style="flex:1;background:#4285f4;color:#fff;border:none;padding:10px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Verify Code</button>
                                <button type="button" id="ef-totp-back" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:10px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Back</button>
                            </div>
                            <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82em;margin-top:2px;">
                                <a href="#" id="ef-totp-toggle-backup" style="color:#8ab4f8;text-decoration:none;">${totpBackupMode ? 'Use 6-digit authenticator code' : 'Use a backup code instead'}</a>
                                <a href="#" id="ef-modal-close" style="color:#9aa0a6;text-decoration:none;">Cancel</a>
                            </div>
                        </form>
                    `;
                } else {
                    bodyHtml = `
                        ${graceNote}
                        <div style="display:flex;flex-direction:column;gap:6px;text-align:left;">
                            <button type="button" id="ef-portal-signin-btn" style="width:100%;background:#4285f4;color:#fff;border:none;padding:11px 14px;border-radius:8px;cursor:pointer;font-weight:600;font-size:0.95em;">
                                Open Easy Folders Account Window
                            </button>
                            <div data-easy-modal-subtext="true" style="font-size:0.78em;line-height:1.35;">
                                Sign in, create an Easy Folders account, manage 2FA, or bind your Pro license key in the dedicated Easy Folders Account window.
                            </div>
                        </div>

                        <div style="display:flex;align-items:center;gap:10px;margin:2px 0;">
                            <div style="flex:1;height:1px;background:rgba(128,128,128,0.28);"></div>
                            <span data-easy-modal-subtext="true" style="font-size:0.78em;">or enter manually</span>
                            <div style="flex:1;height:1px;background:rgba(128,128,128,0.28);"></div>
                        </div>

                        ${isSessionExpired ? '' : `<div style="display:flex;gap:8px;">
                            <button type="button" id="ef-tab-login" style="flex:1;padding:7px;border-radius:8px;border:none;cursor:pointer;font-weight:600;font-size:0.88em;${activeTab === 'login' ? 'background:#3367d6;color:#fff;' : pTheme.neutralButton}">Sign In</button>
                            <button type="button" id="ef-tab-register" style="flex:1;padding:7px;border-radius:8px;border:none;cursor:pointer;font-weight:600;font-size:0.88em;${activeTab === 'register' ? 'background:#3367d6;color:#fff;' : pTheme.neutralButton}">Create Account</button>
                        </div>`}
                        <form id="ef-auth-form" autocomplete="off" style="text-align:left;display:flex;flex-direction:column;gap:9px;">
                            <input type="text" inputmode="email" id="ef-auth-email" name="ef_manual_email" value="${escapeHtml(pendingEmail)}" placeholder="Easy Folders email" ${noPmAttrs} style="${pTheme.input}padding:9px 10px;width:100%;box-sizing:border-box;border-radius:6px;" />
                            <input type="password" id="ef-auth-password" name="ef_manual_secret" placeholder="${activeTab === 'register' ? 'Easy Folders password (min 8 chars)' : 'Easy Folders password'}" ${noPmAttrs} style="${pTheme.input}padding:9px 10px;width:100%;box-sizing:border-box;border-radius:6px;" />
                            <div style="display:flex;gap:8px;margin-top:2px;">
                                <button type="submit" id="ef-auth-submit" data-easy-modal-neutral="true" style="flex:1;${pTheme.neutralButton}padding:9px 14px;border-radius:8px;cursor:pointer;font-weight:600;">${activeTab === 'login' ? 'Sign In Manually' : 'Create Account'}</button>
                                <button type="button" id="ef-modal-close" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:9px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Cancel</button>
                            </div>
                            <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82em;margin-top:2px;flex-wrap:wrap;gap:8px;">
                                ${isSessionExpired
                                    ? `<a href="#" id="ef-modal-signout" style="color:#fca5a5;text-decoration:none;">Sign Out &amp; Wipe Local</a>`
                                    : `<a href="#" id="ef-resend-verify-link" style="color:#8ab4f8;text-decoration:none;">Resend verification email</a>`}
                                <a href="${EF_ACCOUNT_PORTAL_URL}" target="_blank" rel="noopener noreferrer" style="color:#8ab4f8;text-decoration:none;">Forgot password / Web portal ↗</a>
                            </div>
                        </form>
                    `;
                }
            }

            overlay.innerHTML = efHtml(`
                <div data-easy-modal-surface="true" style="${pTheme.surface}padding:24px;border-radius:14px;min-width:340px;max-width:480px;width:92%;max-height:86vh;overflow-y:auto;display:flex;flex-direction:column;gap:14px;text-align:center;">
                    <h2 style="color:#fbbc04;margin:0;font-size:1.35em;">Easy Folders Pro Account</h2>
                    <div id="ef-auth-feedback" style="display:none;padding:9px 11px;border-radius:8px;font-size:0.86em;text-align:left;line-height:1.4;"></div>
                    ${bodyHtml}
                </div>
            `);
            applyModalSurfaceTheme(overlay);

            const feedbackEl = overlay.querySelector('#ef-auth-feedback');
            function showFeedback(type, msg) {
                if (!feedbackEl) return;
                feedbackEl.style.display = 'block';
                feedbackEl.textContent = msg;
                if (type === 'error') {
                    feedbackEl.style.background = 'rgba(234,67,53,0.18)';
                    feedbackEl.style.border = '1px solid rgba(234,67,53,0.5)';
                    feedbackEl.style.color = '#fca5a5';
                } else {
                    feedbackEl.style.background = 'rgba(52,168,83,0.18)';
                    feedbackEl.style.border = '1px solid rgba(52,168,83,0.5)';
                    feedbackEl.style.color = '#86efac';
                }
            }

            const closeBtn = overlay.querySelector('#ef-modal-close');
            if (closeBtn) closeBtn.addEventListener('click', (e) => { e.preventDefault(); overlay.remove(); });

            const portalSignInBtn = overlay.querySelector('#ef-portal-signin-btn');
            if (portalSignInBtn) {
                portalSignInBtn.addEventListener('click', () => {
                    if (typeof efDesktopOpenAccountWindow === 'function') {
                        void efDesktopOpenAccountWindow();
                        return;
                    }
                    const emailParam = pendingEmail ? `&email=${encodeURIComponent(pendingEmail)}` : '';
                    window.open(`${EF_ACCOUNT_PORTAL_URL}?ext_auth=1${emailParam}`, '_blank', 'noopener');
                });
            }

            const tabLogin = overlay.querySelector('#ef-tab-login');
            const tabRegister = overlay.querySelector('#ef-tab-register');
            if (tabLogin) tabLogin.addEventListener('click', () => { activeTab = 'login'; needsTotp = false; totpBackupMode = false; renderModal(); });
            if (tabRegister) tabRegister.addEventListener('click', () => { activeTab = 'register'; needsTotp = false; pendingPassword = ''; totpBackupMode = false; renderModal(); });

            const authForm = overlay.querySelector('#ef-auth-form');
            if (authForm) {
                authForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const submitBtn = overlay.querySelector('#ef-auth-submit');
                    const email = (overlay.querySelector('#ef-auth-email')?.value || '').trim();
                    const password = overlay.querySelector('#ef-auth-password')?.value || '';
                    if (!email || !password) {
                        showFeedback('error', 'Please enter both email and password.');
                        return;
                    }
                    if (submitBtn) {
                        submitBtn.disabled = true;
                        submitBtn.textContent = activeTab === 'login' ? 'Signing in...' : 'Creating account...';
                    }

                    if (activeTab === 'register') {
                        const res = await sendBgMessageAsync({ type: 'efAuthRegister', email, password });
                        if (submitBtn) {
                            submitBtn.disabled = false;
                            submitBtn.textContent = 'Create Account';
                        }
                        if (res.ok) {
                            activeTab = 'login';
                            pendingEmail = email;
                            await renderModal();
                            const fb = overlay.querySelector('#ef-auth-feedback');
                            if (fb) {
                                fb.style.display = 'block';
                                fb.style.background = 'rgba(52,168,83,0.18)';
                                fb.style.border = '1px solid rgba(52,168,83,0.5)';
                                fb.style.color = '#86efac';
                                fb.textContent = res.message || 'Verification email sent! Click the link in your inbox, then sign in.';
                            }
                        } else {
                            showFeedback('error', res.message || 'Could not create account.');
                        }
                        return;
                    }

                    const res = await sendBgMessageAsync({ type: 'efAuthLogin', email, password });
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.textContent = 'Sign In';
                    }
                    if (res.ok) {
                        needsTotp = false;
                        pendingPassword = '';
                        showTemporaryMessage(res.needsLicenseBind ? 'Signed in! Now bind your Pro license key.' : 'Signed in & Pro Cloud Sync active!');
                        await renderModal();
                    } else if (res.totpRequired) {
                        pendingEmail = email;
                        pendingPassword = password;
                        needsTotp = true;
                        totpBackupMode = false;
                        await renderModal();
                        setTimeout(() => overlay.querySelector('#ef-auth-totp')?.focus(), 40);
                    } else {
                        showFeedback('error', res.message || 'Sign-in failed.');
                    }
                });
            }

            const totpForm = overlay.querySelector('#ef-totp-form');
            if (totpForm) {
                const totpInput = overlay.querySelector('#ef-auth-totp');
                if (totpInput) {
                    totpInput.addEventListener('input', (e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                        if (e.target.value !== digits) e.target.value = digits;
                    });
                }
                overlay.querySelector('#ef-totp-toggle-backup')?.addEventListener('click', async (e) => {
                    e.preventDefault();
                    totpBackupMode = !totpBackupMode;
                    await renderModal();
                    setTimeout(() => overlay.querySelector(totpBackupMode ? '#ef-auth-backup' : '#ef-auth-totp')?.focus(), 40);
                });
                overlay.querySelector('#ef-totp-back')?.addEventListener('click', () => {
                    needsTotp = false;
                    pendingPassword = '';
                    totpBackupMode = false;
                    renderModal();
                });
                totpForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const submitBtn = overlay.querySelector('#ef-totp-submit');
                    const loginPayload = { type: 'efAuthLogin', email: pendingEmail, password: pendingPassword };
                    if (totpBackupMode) {
                        const bk = (overlay.querySelector('#ef-auth-backup')?.value || '').trim();
                        if (!bk) { showFeedback('error', 'Enter a recovery backup code.'); return; }
                        loginPayload.backupCode = bk;
                    } else {
                        const code = (overlay.querySelector('#ef-auth-totp')?.value || '').replace(/\D/g, '');
                        if (code.length !== 6) { showFeedback('error', 'Enter the 6-digit authenticator code.'); return; }
                        loginPayload.totpCode = code;
                    }
                    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Verifying...'; }
                    const res = await sendBgMessageAsync(loginPayload);
                    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Verify Code'; }
                    if (res.ok) {
                        needsTotp = false;
                        pendingPassword = '';
                        totpBackupMode = false;
                        showTemporaryMessage(res.needsLicenseBind ? 'Signed in! Now bind your Pro license key.' : 'Signed in & Pro Cloud Sync active!');
                        await renderModal();
                    } else {
                        showFeedback('error', res.message || 'Invalid authenticator or backup code.');
                    }
                });
            }

            const resendLink = overlay.querySelector('#ef-resend-verify-link');
            if (resendLink) {
                resendLink.addEventListener('click', async (e) => {
                    e.preventDefault();
                    const email = (overlay.querySelector('#ef-auth-email')?.value || '').trim();
                    if (!email) {
                        showFeedback('error', 'Enter your email address first to resend verification.');
                        return;
                    }
                    const res = await sendBgMessageAsync({ type: 'efAuthResendVerification', email });
                    showFeedback(res.ok ? 'success' : 'error', res.message || (res.ok ? 'Verification email sent.' : 'Failed to resend.'));
                });
            }

            const bindBtn = overlay.querySelector('#ef-bind-key-btn');
            if (bindBtn) {
                bindBtn.addEventListener('click', async () => {
                    const key = (overlay.querySelector('#ef-bind-key-input')?.value || '').trim();
                    if (!key) {
                        showFeedback('error', 'Please enter your Payhip Pro license key.');
                        return;
                    }
                    bindBtn.disabled = true;
                    bindBtn.textContent = 'Verifying...';
                    const res = await sendBgMessageAsync({ type: 'efAuthBindLicense', licenseKey: key });
                    bindBtn.disabled = false;
                    bindBtn.textContent = 'Bind Pro License';
                    if (res.ok) {
                        showTemporaryMessage('Pro license bound! Cloud Sync is now active.');
                        await renderModal();
                    } else {
                        showFeedback('error', res.message || 'Could not verify license key.');
                    }
                });
            }

            const syncToggle = overlay.querySelector('#ef-modal-sync-toggle');
            if (syncToggle) {
                syncToggle.addEventListener('change', async () => {
                    await sendBgMessageAsync({ type: 'efSetSyncEnabled', enabled: syncToggle.checked });
                    await renderModal();
                });
            }

            const syncNowBtn = overlay.querySelector('#ef-modal-sync-now');
            if (syncNowBtn) {
                syncNowBtn.addEventListener('click', async () => {
                    syncNowBtn.disabled = true;
                    syncNowBtn.textContent = 'Syncing...';
                    const res = await sendBgMessageAsync({ type: 'efSyncNow' });
                    await renderModal();
                    if (!res.ok && res.error) {
                        showFeedback('error', 'Sync did not complete: ' + res.error);
                    }
                });
            }

            const portalBtn = overlay.querySelector('#ef-modal-open-portal');
            if (portalBtn) {
                portalBtn.addEventListener('click', () => {
                    if (typeof efDesktopOpenAccountWindow === 'function') {
                        void efDesktopOpenAccountWindow();
                        return;
                    }
                    window.open(EF_ACCOUNT_PORTAL_URL, '_blank', 'noopener');
                });
            }

            const signoutBtn = overlay.querySelector('#ef-modal-signout');
            if (signoutBtn) {
                signoutBtn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    const confirmed = confirm('Sign out of Easy Folders on this browser? Your local cached folders, prompts, and settings on this device will be wiped (your cloud data stays safe on your account).');
                    if (!confirmed) return;
                    signoutBtn.disabled = true;
                    await sendBgMessageAsync({ type: 'efAuthLogout', allDevices: false });
                    showTemporaryMessage('Signed out and local cache cleared.');
                    overlay.remove();
                });
            }
        }

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.remove();
        });

        document.body.appendChild(overlay);
        renderModal();
    }

    function showProUpgradeModal() {
        showProAccountModal();
    }

    function showProKeyModal() {
        showProAccountModal();
    }

    // Load Pro / Account / Grace state early
    refreshAuthStateFromBackground(true);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            refreshAuthStateFromBackground(true);
        }
    });

    function initializeGemFeatures() {
        // Gem folder creation & auto-capture retired in v2.1.0
        cleanupVestigialButtons();
        removeGemConversationHeaderButton();
    }



    // --- INITIALIZE ON PAGE LOAD ---

    // Ensure the script runs when the DOM is ready

    // --- GEM CREATION PAGE ENHANCEMENT ---

    function injectCreateFolderCheckboxForGem() {
        // Gem folder checkbox deprecated in v2.1.0
        const existing = document.getElementById('easy-folders-create-folder-checkbox');
        if (existing) existing.remove();
        return;
        if (!window.location.pathname.startsWith('/gems/create')) return;



        // Wait for the Save button to appear

        const interval = setInterval(() => {

            const saveBtn = document.querySelector('button[data-test-id="create-button"]');

            const saveBtnContainer = saveBtn && saveBtn.closest('.create-button-container');

            if (saveBtn && saveBtnContainer && !document.getElementById('easy-folders-create-folder-checkbox')) {

                // Style the container for inline flex if not already

                saveBtnContainer.style.display = 'flex';

                saveBtnContainer.style.alignItems = 'center';

                saveBtnContainer.style.gap = '8px';



                // Create the checkbox

                const checkboxLabel = document.createElement('label');

                checkboxLabel.style.display = 'flex';

                checkboxLabel.style.alignItems = 'center';

                checkboxLabel.style.fontSize = '14px';

                checkboxLabel.style.fontFamily = 'Google Sans, Arial, sans-serif';

                checkboxLabel.style.color = '#e3e3e3';

                checkboxLabel.style.cursor = 'pointer';

                checkboxLabel.style.margin = '0';



                const checkbox = document.createElement('input');

                checkbox.type = 'checkbox';

                checkbox.id = 'easy-folders-create-folder-checkbox';

                checkbox.style.marginRight = '6px';



                checkboxLabel.appendChild(checkbox);

                checkboxLabel.appendChild(document.createTextNode('Create Folder?'));



                // Insert the checkbox immediately before the Save button (inline)

                saveBtnContainer.insertBefore(checkboxLabel, saveBtn);



                // Add Save button click handler

                saveBtn.addEventListener('click', function onSaveClick() {

                    // Only act if checkbox is checked

                    if (checkbox.checked) {

                        // Prefer #gem-name-input for the Gem name

                        let nameInput = document.getElementById('gem-name-input');

                        let gemName = '';

                        if (nameInput) {

                            gemName = nameInput.value.trim();

                        } else {

                            // Fallback to previous selector

                            nameInput = document.querySelector('input[placeholder][aria-label], input[placeholder="Give your Gem a name"]');

                            if (nameInput) {

                                gemName = nameInput.value.trim();

                            }

                        }

                        if (gemName) {

                            // Create the folder and defer gem ID linking until it is known

                            const newFolder = createFolder(gemName, undefined, null);

                            setPendingGemFolderLink({

                                folderId: newFolder.id,

                                gemName,

                                initiatedAt: Date.now()

                            });

                            showTemporaryMessage('📁 Folder created: ' + gemName + '. Linking to gem...');

                        }

                    }

                    // Remove the handler after first click to avoid duplicate folders

                    saveBtn.removeEventListener('click', onSaveClick);

                });



                clearInterval(interval);

            }

        }, 500);

    }



    // Call the function on script load and on URL changes

    injectCreateFolderCheckboxForGem();

    // Optionally, monitor for SPA navigation

    let lastGemCreateUrl = window.location.href;

    setInterval(() => {

        if (window.location.href !== lastGemCreateUrl) {

            lastGemCreateUrl = window.location.href;

            injectCreateFolderCheckboxForGem();

        }

    }, 1000);



    // --- THEME DETECTION AND APPLICATION ---

    const EASY_FOLDERS_THEME_KEY = 'easyFoldersThemeOverride';



    function getGeminiThemeFromDOM() {

        // Try to detect Gemini's theme from the settings menu or body class

        // Use lighttheme.txt and darktheme.txt for reference if needed

        // Look for a class or attribute that indicates the theme

        const body = document.body;

        if (body.classList.contains('light-theme') || body.classList.contains('theme-light')) return 'light';

        if (body.classList.contains('dark-theme') || body.classList.contains('theme-dark')) return 'dark';

        // Try to find the theme select menu and read its value

        const themeMenu = document.querySelector('select[aria-label*="Theme"], select[data-test-id*="theme-select"]');

        if (themeMenu) {

            const value = themeMenu.value.toLowerCase();

            if (value.includes('light')) return 'light';

            if (value.includes('dark')) return 'dark';

            if (value.includes('system')) return 'system';

        }

        // Fallback: check for a theme-indicating element

        const themeIndicator = document.querySelector('[data-theme], [class*="theme-"]');

        if (themeIndicator) {

            const theme = themeIndicator.getAttribute('data-theme') || themeIndicator.className;

            if (theme.includes('light')) return 'light';

            if (theme.includes('dark')) return 'dark';

            if (theme.includes('system')) return 'system';

        }

        // Default to dark

        return 'dark';

    }



    function getSystemTheme() {

        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

    }



    function applyEasyFoldersTheme(theme) {
        const roots = document.querySelectorAll('.easy-folders-container');
        if (!roots.length) return;

        let lightLogoUrl = '';
        let darkLogoUrl = '';
        try { /* ignore */ 
            if (chrome.runtime && chrome.runtime.id) {
                lightLogoUrl = chrome.runtime.getURL('image/header_logo.png');
                darkLogoUrl = chrome.runtime.getURL('image/header_logo_dark.png');
            }
        } catch (e) { }

        roots.forEach(root => {
            root.classList.remove('easy-folders-light', 'easy-folders-dark');
            const header = root.querySelector('.folders-header');

            if (theme === 'light') {
                root.classList.add('easy-folders-light');
                if (header && lightLogoUrl) header.style.backgroundImage = `url('${lightLogoUrl}')`;
            } else {
                root.classList.add('easy-folders-dark');
                if (header && darkLogoUrl) header.style.backgroundImage = `url('${darkLogoUrl}')`;
            }
        });
    }



    function detectAndApplyTheme() {
        if (!isContextValid()) return;

        // Check for manual override
        chrome.storage.local.get([EASY_FOLDERS_THEME_KEY], (result) => {
            if (!isContextValid()) return;
            let theme = result[EASY_FOLDERS_THEME_KEY];

            if (theme && theme !== 'auto') {
                applyEasyFoldersTheme(theme);
                return;
            }

            // Otherwise, auto-detect

            let geminiTheme = getGeminiThemeFromDOM();

            if (geminiTheme === 'system') {

                geminiTheme = getSystemTheme();

            }

            applyEasyFoldersTheme(geminiTheme);

        });

    }



    // Listen for system theme changes

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', detectAndApplyTheme);

    // Listen for Gemini theme changes (polling, since Gemini is SPA)

    setInterval(detectAndApplyTheme, 1500);



    // --- MANUAL THEME TOGGLE BUTTON ---

    function addThemeToggleToHeader() {

        const slot = document.getElementById('easy-folders-theme-btn-slot');

        if (!slot || slot.querySelector('.easy-folders-theme-toggle')) return;

        const toggle = document.createElement('button');

        toggle.className = 'header-icon-btn easy-folders-theme-toggle';

        toggle.title = 'Toggle Light/Dark Theme';

        toggle.setAttribute('aria-label', 'Toggle Light/Dark Theme');

        toggle.innerHTML = efHtml('🌓');

        slot.appendChild(toggle);

        toggle.addEventListener('click', () => {

            chrome.storage.local.get([EASY_FOLDERS_THEME_KEY], (result) => {

                let current = result[EASY_FOLDERS_THEME_KEY] || 'auto';

                let next;

                if (current === 'dark') next = 'light';

                else if (current === 'light') next = 'auto';

                else next = 'dark';

                chrome.storage.local.set({ [EASY_FOLDERS_THEME_KEY]: next }, detectAndApplyTheme);

                showTemporaryMessage('Theme: ' + (next === 'auto' ? 'Auto' : next.charAt(0).toUpperCase() + next.slice(1)));

            });

        });

    }



    // Call on load and after render

    setTimeout(addThemeToggleToHeader, 1000);

    setInterval(addThemeToggleToHeader, 2000);

    setTimeout(detectAndApplyTheme, 500);



    function darkenColor(hex, amount) {

        // Simple function to darken a hex color by amount (0-1)

        let c = hex.replace('#', '');

        if (c.length === 3) c = c.split('').map(x => x + x).join('');

        let num = parseInt(c, 16);

        let r = Math.max(0, ((num >> 16) & 0xFF) - 255 * amount);

        let g = Math.max(0, ((num >> 8) & 0xFF) - 255 * amount);

        let b = Math.max(0, (num & 0xFF) - 255 * amount);

        return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;

    }

    function lightenColor(hex, amount) {

        let c = hex.replace('#', '');

        if (c.length === 3) c = c.split('').map(x => x + x).join('');

        let num = parseInt(c, 16);

        let r = Math.min(255, ((num >> 16) & 0xFF) + 255 * amount);

        let g = Math.min(255, ((num >> 8) & 0xFF) + 255 * amount);

        let b = Math.min(255, (num & 0xFF) + 255 * amount);

        return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;

    }



    function robustSidebarGemPlusCleanup() {

        if (!window.location.pathname.startsWith('/gems/view') && window.location.hostname !== 'opal.google.com') {

            document.querySelectorAll('.easy-folders-gem-plus-btn').forEach(btn => {

                // Only keep if inside a .folder-actions (the folder's own plus button)

                if (!btn.closest('.folder-actions')) {

                    btn.remove();

                }

            });

        }

    }







    // --- PROMPT MANAGER INJECTION ---





    const PROMPT_STORAGE_KEY = 'easyFoldersPrompts';

    function getCurrentTheme() {

        const root = document.querySelector('.easy-folders-container');

        if (root && root.classList.contains('easy-folders-light')) return 'light';

        if (root && root.classList.contains('easy-folders-dark')) return 'dark';

        if (document.body.classList.contains('light-theme') || document.body.classList.contains('theme-light')) return 'light';

        return 'dark';

    }

    function getModalPalette() {
        const theme = getCurrentTheme();
        if (theme === 'dark') {
            const surfaceBg = '#1f2332';
            const surfaceColor = '#f6f7ff';
            const surfaceShadow = '0 24px 60px rgba(0,0,0,0.65)';
            const inputBg = '#101528';
            const inputColor = '#f5f6ff';
            const inputBorder = '1px solid rgba(255,255,255,0.22)';
            const neutralBg = '#2f3444';
            const neutralColor = '#eef0ff';
            const neutralBorder = '1px solid rgba(255,255,255,0.2)';
            const rowBorder = '1px solid rgba(255,255,255,0.12)';
            const rowText = '#f6f7ff';
            return {
                theme,
                overlay: 'rgba(3,5,15,0.82)',
                surface: `background:${surfaceBg};color:${surfaceColor};box-shadow:${surfaceShadow};`,
                surfaceStyles: {
                    background: surfaceBg,
                    color: surfaceColor,
                    boxShadow: surfaceShadow
                },
                surfaceColor,
                secondaryText: '#c7cede',
                input: `background:${inputBg};color:${inputColor};border:${inputBorder};`,
                inputStyles: {
                    background: inputBg,
                    color: inputColor,
                    border: inputBorder
                },
                neutralButton: `background:${neutralBg};color:${neutralColor};border:${neutralBorder};`,
                neutralButtonStyles: {
                    background: neutralBg,
                    color: neutralColor,
                    border: neutralBorder
                },
                labelColor: '#d9deee',
                rowBorder,
                rowText,
                rowStyles: {
                    border: rowBorder,
                    color: rowText
                }
            };
        }
        const surfaceBg = '#ffffff';
        const surfaceColor = '#1f232b';
        const surfaceShadow = '0 12px 32px rgba(0,0,0,0.35)';
        const inputBg = '#ffffff';
        const inputColor = '#1f1f1f';
        const inputBorder = '1px solid #d5d8e0';
        const neutralBg = '#f4f5f8';
        const neutralColor = '#3b3f47';
        const neutralBorder = '1px solid #dfe2ea';
        const rowBorder = '1px solid rgba(0,0,0,0.08)';
        const rowText = '#1f232b';
        return {
            theme,
            overlay: 'rgba(0,0,0,0.35)',
            surface: `background:${surfaceBg};color:${surfaceColor};box-shadow:${surfaceShadow};`,
            surfaceStyles: {
                background: surfaceBg,
                color: surfaceColor,
                boxShadow: surfaceShadow
            },
            surfaceColor,
            secondaryText: '#5d616e',
            input: `background:${inputBg};color:${inputColor};border:${inputBorder};`,
            inputStyles: {
                background: inputBg,
                color: inputColor,
                border: inputBorder
            },
            neutralButton: `background:${neutralBg};color:${neutralColor};border:${neutralBorder};`,
            neutralButtonStyles: {
                background: neutralBg,
                color: neutralColor,
                border: neutralBorder
            },
            labelColor: '#3b3f47',
            rowBorder,
            rowText,
            rowStyles: {
                border: rowBorder,
                color: rowText
            }
        };
    }

    function applyModalSurfaceTheme(modalRoot) {
        if (!modalRoot || typeof modalRoot.querySelectorAll !== 'function') return;
        const palette = getModalPalette();
        if (modalRoot.classList && modalRoot.classList.contains('easy-folders-modal')) {
            modalRoot.setAttribute('data-easy-modal-theme', palette.theme);
            modalRoot.style.background = palette.overlay;
        }
        const applyStyles = (elements, styles, mappings) => {
            if (!styles) return;
            elements.forEach(element => {
                mappings.forEach(([prop, styleKey]) => {
                    if (styles[styleKey]) {
                        element.style[prop] = styles[styleKey];
                    }
                });
            });
        };
        applyStyles(modalRoot.querySelectorAll('[data-easy-modal-surface]'), palette.surfaceStyles, [
            ['background', 'background'],
            ['color', 'color'],
            ['boxShadow', 'boxShadow']
        ]);
        applyStyles(modalRoot.querySelectorAll('[data-easy-modal-input]'), palette.inputStyles, [
            ['background', 'background'],
            ['color', 'color'],
            ['border', 'border']
        ]);
        modalRoot.querySelectorAll('[data-easy-modal-input]').forEach(input => {
            if (palette.inputStyles && palette.inputStyles.color) {
                input.style.caretColor = palette.inputStyles.color;
            }
        });
        modalRoot.querySelectorAll('[data-easy-modal-subtext]').forEach(el => {
            el.style.color = palette.secondaryText;
        });
        modalRoot.querySelectorAll('[data-easy-modal-label]').forEach(label => {
            label.style.color = palette.labelColor;
        });
        applyStyles(modalRoot.querySelectorAll('[data-easy-modal-row]'), palette.rowStyles, [
            ['borderBottom', 'border'],
            ['color', 'color']
        ]);
        applyStyles(modalRoot.querySelectorAll('[data-easy-modal-neutral]'), palette.neutralButtonStyles, [
            ['background', 'background'],
            ['color', 'color'],
            ['border', 'border']
        ]);
    }

    let cachedPrompts = [];

    function loadPrompts(cb) {

        chrome.storage.local.get([PROMPT_STORAGE_KEY], (result) => {

            const prompts = Array.isArray(result[PROMPT_STORAGE_KEY]) ? result[PROMPT_STORAGE_KEY] : [];
            cachedPrompts = prompts;
            if (cb) cb(prompts);

        });

    }

    // Initialize cache on startup
    loadPrompts();

    function savePrompts(prompts, cb) {
        const now = Date.now();
        const normalized = Array.isArray(prompts) ? prompts.map((p) => {
            const created = Number(p.created) > 0 ? p.created : now;
            const id = p.id || (p.codename ? p.codename.toLowerCase() : `prompt_${created}`);
            return { ...p, id, created, updatedAt: Number(p.updatedAt) > 0 ? p.updatedAt : now };
        }) : [];
        chrome.storage.local.set({ [PROMPT_STORAGE_KEY]: normalized }, cb);
    }

    function showPromptManagerModal() {
        if (!isPro()) {
            showProUpgradeModal();
            return;
        }

        // Remove any existing modal/overlay

        let oldOverlay = document.getElementById('easy-folders-prompt-overlay');

        if (oldOverlay) oldOverlay.remove();

        loadPrompts((prompts) => {



            renderPromptManager(prompts, '');

        });

    }

    function renderPromptManager(prompts, search) {

        // Remove any existing overlay/modal

        let oldOverlay = document.getElementById('easy-folders-prompt-overlay');

        if (oldOverlay) oldOverlay.remove();

        // Create overlay and modal

        let overlay = document.createElement('div');

        overlay.id = 'easy-folders-prompt-overlay';

        overlay.style.position = 'fixed';

        overlay.style.top = '0';

        overlay.style.left = '0';

        overlay.style.width = '100vw';

        overlay.style.height = '100vh';

        overlay.style.background = 'rgba(0,0,0,0.5)';

        overlay.style.zIndex = '99999';

        overlay.style.display = 'flex';

        overlay.style.alignItems = 'center';

        overlay.style.justifyContent = 'center';

        document.body.appendChild(overlay);

        let modal = document.createElement('div');

        modal.id = 'easy-folders-prompt-modal';

        overlay.appendChild(modal);

        overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

        const theme = getCurrentTheme();

        // Save search input state before re-render

        let prevInput = document.activeElement && document.activeElement.id === 'easy-folders-prompt-search' ? document.activeElement : null;

        let prevHasFocus = !!prevInput;

        let prevSelectionStart = prevInput ? prevInput.selectionStart : null;

        let prevSelectionEnd = prevInput ? prevInput.selectionEnd : null;

        // Filter prompts

        let filtered = prompts;

        if (search) {

            const s = search.toLowerCase();

            filtered = prompts.filter(p =>

                p.title.toLowerCase().includes(s) ||

                p.codename.toLowerCase().includes(s) ||

                p.body.toLowerCase().includes(s)

            );

        }

        // Map filtered prompts to their original index for correct editing

        const filteredWithIndex = filtered.map(fp => ({ ...fp, _origIdx: prompts.findIndex(p => p === fp) }));

        filteredWithIndex.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

        // Render modal

        modal.innerHTML = efHtml(`<div style="background:${theme === 'light' ? '#fff' : '#23272f'};color:${theme === 'light' ? '#222' : '#fff'};padding:32px 32px 32px 32px;border-radius:18px;min-width:900px;max-width:1200px;width:900px;min-height:400px;max-height:80vh;box-shadow:0 12px 48px #0008;display:flex;flex-direction:column;align-items:center;gap:24px;position:relative;overflow:hidden;">

      <div style='position:absolute;top:32px;left:32px;display:flex;gap:12px;z-index:2;'>
        <button id='easy-folders-prompt-find-lodge' style='background:#7c3aed;color:#fff;border:none;padding:8px 20px;border-radius:8px;font-size:1em;cursor:pointer;font-weight:600;'>Find Prompts on PromptLodge!</button>
      </div>

      <div style="font-family:'Google Sans',sans-serif;font-size:2em;font-weight:600;text-align:center;">Prompt Manager</div>

      <input id='easy-folders-prompt-search' type='text' placeholder='Search prompts...' style='width:100%;font-size:1.1em;padding:8px 12px;margin-bottom:8px;border-radius:8px;border:1px solid #ccc;box-sizing:border-box;'>

      <div id='easy-folders-prompt-list' style='flex:1 1 auto;overflow-y:auto;width:100%;max-height:40vh;margin-bottom:32px;'></div>

      <div id='easy-folders-prompt-btnbar' style='display:flex;gap:12px;justify-content:center;width:100%;margin-top:0;position:static;'>

        <button id='easy-folders-prompt-new' style='font-size:1em;padding:8px 24px;border-radius:8px;border:none;background:#4285f4;color:#fff;font-weight:600;cursor:pointer;'>New Prompt</button>

        <button id='easy-folders-prompt-cancel' style='font-size:1em;padding:8px 24px;border-radius:8px;border:none;background:#aaa;color:#fff;font-weight:600;cursor:pointer;'>Cancel</button>

      </div>

    </div>`);

        // Render prompt list immediately after modal.innerHTML

        let promptListDiv = modal.querySelector('#easy-folders-prompt-list');

        if (promptListDiv) {

            promptListDiv.innerHTML = efHtml(filteredWithIndex.length === 0

                ? `<div style='text-align:center;color:#aaa;font-size:1.2em;'>No prompts found.</div>`

                : filteredWithIndex.map(p => `

                        <div class='easy-folders-prompt-row' data-idx='${p._origIdx}' style='background:${theme === 'light' ? '#f8f9fa' : '#181a1f'};border:1px solid ${theme === 'light' ? '#dadce0' : '#3c4043'};border-radius:10px;padding:18px 24px;display:flex;align-items:flex-start;justify-content:space-between;gap:24px;cursor:pointer;box-shadow:0 2px 8px #0002;min-width:0;overflow:hidden;word-break:break-word;user-select:text;'>

                            <div style='flex:1;min-width:0;overflow:hidden;'>

                                <div style='font-weight:700;font-size:1.15em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'>${p.title}</div>

                                <div style='font-size:1em;color:#888;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'>@${p.codename}</div>

                                <div style='font-size:1em;color:${theme === 'light' ? '#444' : '#ccc'};margin-top:2px;white-space:pre-line;word-break:break-word;display:-webkit-box;-webkit-line-clamp:8;-webkit-box-orient:vertical;overflow:hidden;'>${p.body.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>

                            </div>

                            <div style='display:flex;flex-direction:row;gap:8px;flex-shrink:0;align-items:center;'>

                                <button data-pin='${p._origIdx}' title='${p.pinned ? 'Unpin' : 'Pin'}' style='background:${p.pinned ? '#ffc107' : '#111'};color:${p.pinned ? '#111' : '#aaa'};font-size:1.3em;cursor:pointer;border:none;border-radius:8px;width:44px;height:44px;display:flex;align-items:center;justify-content:center;transition:all 0.2s;'>📌</button>

                                <button data-delete='${p._origIdx}' title='Delete' style='background:none;border:none;color:#e74c3c;font-size:1.3em;cursor:pointer;width:44px;height:44px;display:flex;align-items:center;justify-content:center;'>🗑️</button>

                            </div>

                        </div>

                    `).join(''));

        }

        // Set up pin/unpin and delete event handlers after rendering the prompt list

        modal.querySelectorAll('button[data-pin]').forEach(btn => {

            btn.onclick = (e) => {

                e.stopPropagation();

                const idx = parseInt(btn.getAttribute('data-pin'));

                prompts[idx].pinned = !prompts[idx].pinned;
                prompts[idx].updatedAt = Date.now();

                savePrompts(prompts, () => loadPrompts((latestPrompts) => renderPromptManager(latestPrompts, search)));

            };

        });

        modal.querySelectorAll('button[data-delete]').forEach(btn => {

            btn.onclick = (e) => {

                e.stopPropagation();

                const idx = parseInt(btn.getAttribute('data-delete'));

                // Custom delete confirmation modal

                let confirmOverlay = document.createElement('div');

                confirmOverlay.style.position = 'fixed';

                confirmOverlay.style.top = '0';

                confirmOverlay.style.left = '0';

                confirmOverlay.style.width = '100vw';

                confirmOverlay.style.height = '100vh';

                confirmOverlay.style.background = 'rgba(0,0,0,0.5)';

                confirmOverlay.style.zIndex = '100000';

                confirmOverlay.style.display = 'flex';

                confirmOverlay.style.alignItems = 'center';

                confirmOverlay.style.justifyContent = 'center';

                confirmOverlay.innerHTML = efHtml(`

                        <div style=\"background:${theme === 'light' ? '#fff' : '#23272f'};color:${theme === 'light' ? '#222' : '#fff'};padding:32px 40px;border-radius:16px;box-shadow:0 8px 32px #0008;min-width:340px;max-width:90vw;display:flex;flex-direction:column;align-items:center;gap:24px;\">

                            <div style='font-size:1.3em;font-weight:600;text-align:center;'>Delete Prompt</div>

                            <div style='font-size:1.1em;text-align:center;'>Are you sure you want to delete this prompt?</div>

                            <div style='display:flex;gap:24px;justify-content:center;'>

                                <button id='easy-folders-confirm-delete' style='background:#e74c3c;color:#fff;border:none;padding:10px 32px;border-radius:8px;font-size:1em;cursor:pointer;font-weight:600;'>Delete</button>

                                <button id='easy-folders-cancel-delete' style='background:#aaa;color:#fff;border:none;padding:10px 32px;border-radius:8px;font-size:1em;cursor:pointer;font-weight:600;'>Cancel</button>

                            </div>

                        </div>`);

                document.body.appendChild(confirmOverlay);

                document.getElementById('easy-folders-confirm-delete').onclick = () => {

                    const removed = prompts[idx];
                    const removedId = removed ? (removed.id || (removed.codename ? removed.codename.toLowerCase() : (removed.created ? `prompt_${removed.created}` : ''))) : '';
                    prompts.splice(idx, 1);
                    if (removedId) recordSyncTombstone('prompt', removedId);

                    document.body.removeChild(confirmOverlay);

                    savePrompts(prompts, () => loadPrompts((latestPrompts) => renderPromptManager(latestPrompts, search)));

                };

                document.getElementById('easy-folders-cancel-delete').onclick = () => {

                    document.body.removeChild(confirmOverlay);

                };

            };

        });

        // Restore prompt row click, New Prompt, and Cancel button event handlers

        modal.querySelectorAll('.easy-folders-prompt-row').forEach(row => {

            row.onclick = (e) => {

                if (e.target.closest('button')) return;

                const idx = parseInt(row.getAttribute('data-idx'));

                renderPromptEditor(prompts, search, idx);

            };

        });

        let newBtn = modal.querySelector('#easy-folders-prompt-new');

        if (newBtn) newBtn.onclick = () => renderPromptEditor(prompts, search, null);

        let cancelBtn = modal.querySelector('#easy-folders-prompt-cancel');

        if (cancelBtn) cancelBtn.onclick = () => overlay.remove();

        // Restore PromptLodge, Export/Import event handlers after rendering

        let findLodgeBtn = modal.querySelector('#easy-folders-prompt-find-lodge');

        if (findLodgeBtn) {

            findLodgeBtn.onclick = () => {

                window.open('https://www.promptlodge.online', '_blank');

            };

        }

        // Restore search input event handler for real-time filtering

        let searchInput = modal.querySelector('#easy-folders-prompt-search');

        if (searchInput) {

            searchInput.value = search || '';

            searchInput.oninput = (e) => {

                const val = e.target.value;

                // Capture focus and selection before re-render

                const hadFocus = document.activeElement === searchInput;

                const selStart = searchInput.selectionStart;

                const selEnd = searchInput.selectionEnd;

                loadPrompts((latestPrompts) => {

                    renderPromptManager(latestPrompts, val, hadFocus, selStart, selEnd);

                });

            };

            // Restore focus and selection if requested

            if (typeof arguments[2] !== 'undefined' && arguments[2]) {

                searchInput.focus();

                if (typeof arguments[3] === 'number' && typeof arguments[4] === 'number') {

                    searchInput.setSelectionRange(arguments[3], arguments[4]);

                }

            }

        }

    }



    window.showPromptManagerModal = showPromptManagerModal;

    // --- Add Prompt injection (toolbox drawer only — never touch Gemini native menus) ---

    let menuObserverTimer = null;
    const menuObserver = new MutationObserver(() => {
        if (menuObserverTimer) clearTimeout(menuObserverTimer);
        menuObserverTimer = setTimeout(() => {
            const drawerRoots = document.querySelectorAll('.toolbox-drawer, .toolbox-drawer-container');
            drawerRoots.forEach(drawerRoot => {
                drawerRoot.querySelectorAll('.mat-mdc-action-list.mat-mdc-list-base, .mat-mdc-menu-content, .mdc-list, [role="menu"]').forEach(menu => {

                    // Only inject into the new-chat toolbox drawer, never into CDK overlay menus (notebooks, chats, etc.)
                    const overlay = menu.closest('.toolbox-drawer-container') || menu.closest('.toolbox-drawer');
                    if (!overlay) return;

                    // Prevent nesting inside submenus (so 'Add Prompt' goes to the bottom of the outer card list)
                    if (menu.parentElement.closest('.mat-mdc-action-list') || menu.parentElement.closest('mat-action-list')) return;

                    const overlayStyle = window.getComputedStyle(overlay);
                    if (!(overlay.offsetParent !== null && overlayStyle.display !== 'none' && overlayStyle.visibility !== 'hidden')) return;

                    if (menu.querySelector('.easy-folders-add-prompt-btn')) return;

                    // Create the Add Prompt button and its children using DOM methods

                    const btn = document.createElement('button');

                    btn.type = 'button';

                    btn.className = 'mat-mdc-list-item mdc-list-item mat-mdc-list-item-interactive mat-mdc-list-item-single-line mdc-list-item--with-one-line easy-folders-add-prompt-btn lm-menu-item-theme toolbox-drawer-item-list-button';

                    btn.setAttribute('role', 'menuitem');

                    btn.tabIndex = 0;

                    btn.style.textAlign = 'left';

                    btn.style.fontFamily = 'Google Sans,Roboto,Arial,sans-serif';

                    btn.style.fontSize = '13px';

                    btn.style.fontWeight = '400';

                    btn.style.background = 'transparent';

                    btn.style.color = 'inherit';

                    btn.style.border = 'none';

                    btn.style.width = '100%';

                    btn.style.cursor = 'pointer';

                    btn.style.transition = 'background 0.2s';

                    btn.style.padding = '0 8px';

                    btn.style.borderRadius = '12px';

                    // Icon

                    const icon = document.createElement('mat-icon');

                    icon.setAttribute('role', 'img');

                    icon.className = 'mat-icon notranslate mat-mdc-list-item-icon menu-icon google-symbols mat-ligature-font mat-icon-no-color mdc-list-item__start';

                    icon.setAttribute('aria-hidden', 'true');

                    icon.setAttribute('data-mat-icon-type', 'font');

                    icon.setAttribute('data-mat-icon-name', 'add');

                    icon.textContent = 'add';

                    icon.style.marginRight = '8px';

                    // Text structure

                    const contentSpan = document.createElement('span');

                    contentSpan.className = 'mdc-list-item__content';

                    const unscopedSpan = document.createElement('span');

                    unscopedSpan.className = 'mat-mdc-list-item-unscoped-content mdc-list-item__primary-text';

                    const flexDiv = document.createElement('div');

                    flexDiv.className = 'flex content';

                    const itemSpan = document.createElement('span');

                    itemSpan.className = 'item';

                    const menuTextDiv = document.createElement('div');

                    menuTextDiv.className = 'menu-text gem-menu-item-label';

                    menuTextDiv.style.fontSize = '13px';

                    menuTextDiv.textContent = 'Add Prompt';

                    // Nesting

                    itemSpan.appendChild(menuTextDiv);

                    flexDiv.appendChild(itemSpan);

                    unscopedSpan.appendChild(flexDiv);

                    contentSpan.appendChild(unscopedSpan);

                    // Focus indicator

                    const focusDiv = document.createElement('div');

                    focusDiv.className = 'mat-focus-indicator';

                    // Assemble button

                    btn.appendChild(icon);

                    btn.appendChild(contentSpan);

                    btn.appendChild(focusDiv);

                    // Event handlers

                    btn.addEventListener('mouseenter', () => {
                        btn.style.background = document.documentElement.classList.contains('dark') || document.body.classList.contains('dark')
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(0, 0, 0, 0.04)';
                    });

                    btn.addEventListener('mouseleave', () => {
                        btn.style.background = 'transparent';
                    });

                    btn.addEventListener('click', (e) => {



                        e.preventDefault();

                        e.stopPropagation();

                        if (typeof window.showPromptManagerModal === 'function') {

                            window.showPromptManagerModal();

                        } else {

                            alert('Prompt Manager function not available!');

                        }

                    });

                    btn.addEventListener('keydown', (e) => {

                        if (e.key === 'Enter' || e.key === ' ') {

                            e.preventDefault();

                            btn.click();

                        }

                    });

                    menu.appendChild(btn);

                });
            });
            if (typeof injectCreateFolderFromNotebookMenuItem === 'function') {
                injectCreateFolderFromNotebookMenuItem();
            }

            // Clean up: remove Add Prompt button from menus that are no longer visible
            document.querySelectorAll('.easy-folders-add-prompt-btn').forEach(btn => {

                const menu = btn.closest('.mat-mdc-action-list.mat-mdc-list-base');

                const overlay = menu && (menu.closest('.toolbox-drawer-container') || menu.closest('.toolbox-drawer'));

                if (!overlay) {
                    btn.remove();
                    return;
                }

                const overlayStyle = window.getComputedStyle(overlay);
                if (overlay.offsetParent === null || overlayStyle.display === 'none' || overlayStyle.visibility === 'hidden') {
                    btn.remove();
                }

            });

        }, 150);
    });

    menuObserver.observe(document.body, { childList: true, subtree: true });

    chrome.storage.onChanged.addListener((changes, areaName) => {

        if (areaName === 'local' && changes.easyFoldersPrompts) {

            cachedPrompts = changes.easyFoldersPrompts.newValue || [];

            const overlay = document.getElementById('easy-folders-prompt-overlay');

            if (overlay) {

                const isEditing = document.getElementById('easy-folders-prompt-title') !== null;

                if (!isEditing) {

                    const latestPrompts = changes.easyFoldersPrompts.newValue || [];

                    const searchInput = document.getElementById('easy-folders-prompt-search');

                    const searchVal = searchInput ? searchInput.value : '';

                    renderPromptManager(latestPrompts, searchVal);

                }

            }

        }

    });





    function renderPromptEditor(prompts, search, editIdx) {

        let overlay = document.getElementById('easy-folders-prompt-overlay');

        if (!overlay) {

            overlay = document.createElement('div');

            overlay.id = 'easy-folders-prompt-overlay';

            overlay.style.position = 'fixed';

            overlay.style.top = '0';

            overlay.style.left = '0';

            overlay.style.width = '100vw';

            overlay.style.height = '100vh';

            overlay.style.background = 'rgba(0,0,0,0.5)';

            overlay.style.zIndex = '99999';

            overlay.style.display = 'flex';

            overlay.style.alignItems = 'center';

            overlay.style.justifyContent = 'center';

            document.body.appendChild(overlay);

        }

        overlay.innerHTML = efHtml('');

        let modal = document.getElementById('easy-folders-prompt-modal');

        if (!modal) {

            modal = document.createElement('div');

            modal.id = 'easy-folders-prompt-modal';

        }

        overlay.appendChild(modal);

        overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

        const theme = getCurrentTheme();

        let title = '', codename = '', body = '';

        if (typeof editIdx === 'number' && prompts[editIdx]) {

            title = prompts[editIdx].title;

            codename = prompts[editIdx].codename;

            body = prompts[editIdx].body;

        }

        modal.innerHTML = efHtml(`<div style="background:${theme === 'light' ? '#fff' : '#23272f'};color:${theme === 'light' ? '#222' : '#fff'};padding:32px 32px 32px 32px;border-radius:18px;min-width:700px;max-width:800px;width:700px;min-height:400px;box-shadow:0 12px 48px #0008;display:flex;flex-direction:column;align-items:center;gap:24px;position:relative;overflow:hidden;">

      <div style="font-family:'Google Sans',sans-serif;font-size:2em;font-weight:600;text-align:center;">${typeof editIdx === 'number' ? 'Edit Prompt' : 'New Prompt'}</div>

      <div style='width:100%;max-width:700px;display:flex;flex-direction:column;gap:18px;align-items:center;'>

        <div style='font-family:"Google Sans",sans-serif;font-size:1.1em;font-weight:500;text-align:center;margin-bottom:2px;'>Prompt Title</div>

        <input id='easy-folders-prompt-title' type='text' placeholder='Prompt Title' value='${title.replace(/'/g, "&#39;")}' style='width:100%;max-width:700px;padding:12px 18px;border-radius:8px;border:1.5px solid #aaa;font-size:1.15em;background:${theme === 'light' ? '#f5f5f5' : '#181a1f'};color:inherit;text-align:center;'>

        <div style='font-family:"Google Sans",sans-serif;font-size:1.1em;font-weight:500;text-align:center;margin-bottom:2px;margin-top:8px;'>Codename</div>

        <input id='easy-folders-prompt-codename' type='text' placeholder='Codename (e.g. myPrompt)' value='${codename.replace(/'/g, "&#39;")}' style='width:100%;max-width:700px;padding:12px 18px;border-radius:8px;border:1.5px solid #aaa;font-size:1.15em;background:${theme === 'light' ? '#f5f5f5' : '#181a1f'};color:inherit;text-align:center;'>

        <div style='font-family:"Google Sans",sans-serif;font-size:1.1em;font-weight:500;text-align:center;margin-bottom:2px;margin-top:8px;'>Prompt Body</div>

        <textarea id='easy-folders-prompt-body' rows='8' placeholder='Prompt body...' style='width:100%;max-width:700px;padding:12px 18px;border-radius:8px;border:1.5px solid #aaa;font-size:1.15em;background:${theme === 'light' ? '#f5f5f5' : '#181a1f'};color:inherit;text-align:left;resize:vertical;min-height:120px;max-height:200px;overflow-x:hidden;overflow-y:auto;'></textarea>

      </div>

      <div id='easy-folders-prompt-error' style='color:#e74c3c;font-size:1.1em;min-height:18px;text-align:center;'></div>

      <div style='display:flex;gap:32px;margin-top:8px;justify-content:center;'>

        <button id='easy-folders-prompt-save' style='background:#4285f4;color:#fff;border:none;padding:12px 32px;border-radius:8px;font-size:1.15em;cursor:pointer;font-weight:500;'>Save</button>

        <button id='easy-folders-prompt-cancel' style='background:#888;color:#fff;border:none;padding:12px 32px;border-radius:8px;font-size:1.15em;cursor:pointer;font-weight:500;'>Cancel</button>

      </div>

    </div>`);

        document.getElementById('easy-folders-prompt-body').value = body.replace(/</g, '&lt;').replace(/>/g, '&gt;');

        document.getElementById('easy-folders-prompt-cancel').onclick = () => loadPrompts((latestPrompts) => renderPromptManager(latestPrompts, search));

        document.getElementById('easy-folders-prompt-save').onclick = () => {

            const title = document.getElementById('easy-folders-prompt-title').value.trim();

            const codename = document.getElementById('easy-folders-prompt-codename').value.trim();

            const body = document.getElementById('easy-folders-prompt-body').value.trim();

            const errorDiv = document.getElementById('easy-folders-prompt-error');

            if (!title || !codename || !body) {

                errorDiv.textContent = 'All fields are required.';

                return;

            }

            if (!/^[a-zA-Z0-9_]+$/.test(codename)) {

                errorDiv.textContent = 'Codename must be alphanumeric or underscore.';

                return;

            }

            loadPrompts((prompts) => {

                if (typeof editIdx === 'number') {

                    // Check if the new codename conflicts with any other prompt (excluding the current one)

                    const conflictingPrompt = prompts.find((p, idx) =>

                        idx !== editIdx && p.codename.toLowerCase() === codename.toLowerCase()

                    );

                    if (conflictingPrompt) {

                        errorDiv.textContent = 'Codename already exists.';

                        return;

                    }

                    prompts[editIdx].title = title;

                    prompts[editIdx].codename = codename;

                    prompts[editIdx].body = body;

                    prompts[editIdx].updatedAt = Date.now();

                    savePrompts(prompts, () => loadPrompts((latestPrompts) => renderPromptManager(latestPrompts, search)));

                } else {

                    if (prompts.some(p => p.codename.toLowerCase() === codename.toLowerCase())) {

                        errorDiv.textContent = 'Codename already exists.';

                        return;

                    }

                    const promptNow = Date.now();
                    prompts.push({ id: `prompt_${promptNow}_${Math.random().toString(36).slice(2, 6)}`, title, codename, body, pinned: false, created: promptNow, updatedAt: promptNow });

                    savePrompts(prompts, () => loadPrompts((latestPrompts) => renderPromptManager(latestPrompts, search)));

                }

            });

        };

    }



    function setupPromptInsertion() {

        // Enable @codename prompt insertion on all Gemini routes (/app, /gem/, /notebook/, /u/<n>/...)
        if (!window.location.hostname.includes('gemini.google.com')) {

            return;

        }

        // Use the shared loadPrompts function for consistency

        function findRichTextInputs() {

            return Array.from(document.querySelectorAll('.text-input-field_textarea .ql-editor[contenteditable="true"]'));

        }

        function onRichKeydown(e) {

            if (!(e.key === ' ' || e.key === 'Tab' || e.key === 'Enter')) return;

            const sel = window.getSelection();

            if (!sel.rangeCount) return;

            const range = sel.getRangeAt(0);

            let node = range.startContainer;

            let text = node.textContent;

            let caretPos = range.startOffset;

            if (node.nodeType !== Node.TEXT_NODE && node.childNodes.length > 0) {

                node = node.childNodes[caretPos] || node.childNodes[0];

                if (node && node.nodeType !== Node.TEXT_NODE && node.childNodes.length > 0) {

                    node = node.childNodes[0];

                }

                text = node ? node.textContent : '';

                caretPos = text.length;

            }

            if (!node || node.nodeType !== Node.TEXT_NODE) return;

            const actualCaretPos = (node === range.startContainer) ? range.startOffset : text.length;

            const before = text.slice(0, actualCaretPos);

            const match = before.match(/@([a-zA-Z0-9_]+)$/);

            if (!match) return;

            const codename = match[1];

            const prompt = cachedPrompts.find(p => typeof p?.codename === 'string' && p.codename.toLowerCase() === codename.toLowerCase());

            if (!prompt) return;

            e.preventDefault();

            e.stopPropagation();

            const realMatchStart = actualCaretPos - match[0].length;

            range.setStart(node, realMatchStart);

            range.setEnd(node, actualCaretPos);

            sel.removeAllRanges();

            sel.addRange(range);

            document.execCommand('insertText', false, prompt.body);

            sel.collapseToEnd();

        }

        const attachPromptListeners = () => {
            const richInputs = findRichTextInputs();
            richInputs.forEach(input => {
                if (!input.easyFoldersPromptListener) {
                    input.addEventListener('keydown', onRichKeydown);
                    input.addEventListener('input', onRichKeydown);
                    input.easyFoldersPromptListener = true;
                }
            });
        };

        let promptObserverTimer = null;
        const observer = new MutationObserver(() => {
            if (promptObserverTimer) clearTimeout(promptObserverTimer);
            promptObserverTimer = setTimeout(() => {
                promptObserverTimer = null;
                attachPromptListeners();
            }, 150);
        });

        // Only observe the main content area for prompt inputs, not the entire body

        const mainContent = document.querySelector('main') || document.querySelector('.main-content') || document.body;

        observer.observe(mainContent, { childList: true, subtree: true });

        setTimeout(() => {

            const richInputs = findRichTextInputs();

            richInputs.forEach(input => {

                if (!input.easyFoldersPromptListener) {

                    input.addEventListener('keydown', onRichKeydown);

                    input.addEventListener('input', onRichKeydown); // Attach to input event as well

                    input.easyFoldersPromptListener = true;

                }

            });

        }, 1000);

    }



    // For drag-and-drop, update dragstart to open the conversation if not already open

    function setupSidebarConversationDrag() {

        // Look for all possible conversation elements

        const conversationSelectors = [

            'recent-chat-list-item',

            '[data-test-id="conversation"]',

            'a[href*="/app/"]',
            'a[href*="/gem/"]',

            '[data-test-id="conversation-item"]'

        ];



        conversationSelectors.forEach(selector => {

            document.querySelectorAll(selector).forEach(convoEl => {

                if (isInsideEasyFolders(convoEl)) return;
                if (!isConversationElement(convoEl)) return;

                // Skip if already has drag listener

                if (convoEl.easyFoldersDragListener) return;

                convoEl.easyFoldersDragListener = true;



                convoEl.addEventListener('dragstart', (e) => {

                    const title = extractConversationTitle(convoEl);

                    const conversationId = extractConversationIdFromJslog(convoEl);



                    // Try to get conversation ID from href if not found in jslog

                    let finalConversationId = conversationId;

                    if (!finalConversationId && convoEl.href) {

                        const hrefMatch = convoEl.href.match(/\/c\/([^\/\?#]+)/);

                        if (hrefMatch) {

                            finalConversationId = hrefMatch[1];

                        }

                    }



                    // For regular conversations (not gem conversations)

                    if (finalConversationId && !window.location.pathname.includes('/gem/')) {

                        const url = `https://gemini.google.com/app/${finalConversationId}`;

                        e.dataTransfer.setData('text/plain', JSON.stringify({

                            type: 'conversation',

                            url: url,

                            title: title

                        }));

                    }

                    // For gem conversations

                    else if (finalConversationId && window.location.pathname.includes('/gem/')) {

                        const gemIdMatch = window.location.pathname.match(/\/gem\/([^\/]+)/);

                        if (gemIdMatch) {

                            const gemId = gemIdMatch[1];

                            const url = `https://gemini.google.com/gem/${gemId}/${finalConversationId}`;

                            e.dataTransfer.setData('text/plain', JSON.stringify({

                                type: 'sidebar-conversation',

                                url: url,

                                title: title

                            }));

                        }

                    }

                });

            });

        });

    }

    // Call setupSidebarConversationDrag after injecting plus buttons

    (function observeSidebarConversations() {

        // This is now handled by the consolidated observer

        injectPlusButtonsToGeminiSidebar();

        setupSidebarConversationDrag();
    })();

    // --- CONVERSATION DELETION OBSERVER ---

    // Monitor for conversations being deleted from the sidebar and remove them from folders

    // - Checks every 3 seconds for deleted conversations

    // - Automatically removes deleted conversations from all folders

    // - Provides user feedback when conversations are removed

    function setupConversationDeletionObserver() {
        // Feature permanently removed to prevent accidental data loss
        // from network timeouts or missing DOM elements.
    }



    // Manual test function - run this in console to test resize functionality

    window.testEasyFoldersResize = function () {

        console.log('[Easy Folders] Testing resize functionality...');



        const wrapper = document.querySelector('[style*="resize: vertical"]');

        if (!wrapper) {

            console.log('[Easy Folders] No resizable wrapper found');

            return;

        }



        const computedStyle = window.getComputedStyle(wrapper);

        console.log('[Easy Folders] Current wrapper styles:');

        console.log('- max-height:', computedStyle.maxHeight);

        console.log('- min-height:', computedStyle.minHeight);

        console.log('- resize:', computedStyle.resize);

        console.log('- current height:', wrapper.offsetHeight);



        // Try to force the height limits

        wrapper.style.setProperty('max-height', '1200px', 'important');

        wrapper.style.setProperty('min-height', '200px', 'important');

        wrapper.style.setProperty('resize', 'vertical', 'important');



        console.log('[Easy Folders] Applied height limits. Try resizing now.');

        console.log('[Easy Folders] You should be able to resize up to 1200px height.');

    };



    // Manual resize test - try to resize programmatically

    window.testManualResize = function () {
        console.log('[Easy Folders] Testing manual resize...');

        const wrapper = document.querySelector('[style*="resize: vertical"]');
        if (!wrapper) {
            console.log('[Easy Folders] No resizable wrapper found');
            return;
        }

        const currentHeight = wrapper.offsetHeight;
        console.log('[Easy Folders] Current height:', currentHeight, 'px');

        // Try to resize to 800px
        wrapper.style.height = '800px';
        console.log('[Easy Folders] Set height to 800px');

        setTimeout(() => {
            const newHeight = wrapper.offsetHeight;
            console.log('[Easy Folders] New height after resize:', newHeight, 'px');
            console.log('[Easy Folders] Resize successful:', newHeight === 800);
        }, 100);
    };

    // Initialize the extension
    const isLookup = window.location.hash.includes("easyFoldersGem");
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => {
            if (isLookup) initialize();
            else setTimeout(() => initialize(), EASY_FOLDERS_INIT_DELAY);
        });
    } else {
        if (isLookup) initialize();
        else setTimeout(() => initialize(), EASY_FOLDERS_INIT_DELAY);
    }

    // ==========================================
    // NOTEBOOKS INTEGRATION LOGIC
    // ==========================================

    let notebooksMapping = {};
    let notebookStates = {};
    let subfolderStates = {};
    let lastActiveNotebookId = null;
    let activeNotebookSortMenu = null;
    let activeNotebookSortButton = null;
    let activeNotebookSortId = null;

    const EF_HIDDEN_NOTEBOOKS_KEY = 'efDismissedNotebookIds';
    let efDismissedNotebookIds = new Set();
    let efNotebooksStorageLoaded = false;
    let efSeenSidebarNotebooks = new Map();
    let notebookMenuTargetId = null;
    let efLastNotebookMenuContext = null;
    let efLastClickedNotebookRowChat = null;
    let efNotebookDeleteListenerAttached = false;
    const EF_PENDING_NB_FOLDER_SCAN_KEY = 'efPendingNotebookFolderScan';
    let efNotebookFolderScanInProgress = false;

    function loadDismissedNotebookIds(cb) {
        chrome.storage.local.get([EF_HIDDEN_NOTEBOOKS_KEY], (res) => {
            const arr = Array.isArray(res[EF_HIDDEN_NOTEBOOKS_KEY]) ? res[EF_HIDDEN_NOTEBOOKS_KEY] : [];
            efDismissedNotebookIds = new Set(arr);
            if (typeof cb === 'function') cb();
        });
    }

    function markNotebookFolderDismissed(notebookId) {
        if (!notebookId) return;
        efDismissedNotebookIds.add(notebookId);
        chrome.storage.local.set({ [EF_HIDDEN_NOTEBOOKS_KEY]: Array.from(efDismissedNotebookIds) });
    }

    function clearNotebookFolderDismissed(notebookId) {
        if (!notebookId || !efDismissedNotebookIds.has(notebookId)) return;
        efDismissedNotebookIds.delete(notebookId);
        chrome.storage.local.set({ [EF_HIDDEN_NOTEBOOKS_KEY]: Array.from(efDismissedNotebookIds) });
    }

    function cleanupLegacySidebarNotebookUi() {
        document.querySelectorAll(
            '.easy-folders-notebook-chevron, .ef-notebook-total-count, .easy-folders-notebook-conversations, .ef-notebook-sort-menu, .easy-folders-notebook-plus-btn'
        ).forEach((el) => el.remove());
        document.querySelectorAll('gem-nav-list-item[data-ef-nb-cleaned]').forEach(() => {});
    }

    function loadNotebooksFromStorage() {
        loadDismissedNotebookIds(() => {
            chrome.storage.local.get(['easyFoldersNotebooks', 'easyFoldersNotebookStates', 'easyFoldersNotebookSubfolderStates'], (res) => {
                if (res.easyFoldersNotebooks) {
                    notebooksMapping = res.easyFoldersNotebooks;
                    for (let nbId in notebooksMapping) {
                        if (Array.isArray(notebooksMapping[nbId])) {
                            notebooksMapping[nbId] = {
                                conversations: notebooksMapping[nbId],
                                subfolders: [],
                                sortOption: 'manual'
                            };
                        }
                    }
                }
                if (res.easyFoldersNotebookStates) notebookStates = res.easyFoldersNotebookStates;
                if (res.easyFoldersNotebookSubfolderStates) subfolderStates = res.easyFoldersNotebookSubfolderStates;
                efNotebooksStorageLoaded = true;
                cleanupLegacySidebarNotebookUi();
                attachNativeNotebookDeleteListeners();
                migrateLegacyNotebooksToFolders();
                syncLinkedNotebookFoldersWithSidebar();
                syncCurrentNotebookPageChats();
                if (typeof resumePendingNotebookFolderScanIfAny === 'function') {
                    resumePendingNotebookFolderScanIfAny();
                }
            });
        });
    }

    function saveNotebooksToStorage() {
        const now = Date.now();
        for (const nbId of Object.keys(notebooksMapping || {})) {
            if (notebooksMapping[nbId] && typeof notebooksMapping[nbId] === 'object') {
                notebooksMapping[nbId].updatedAt = now;
            }
        }
        chrome.storage.local.set({
            easyFoldersNotebooks: notebooksMapping,
            easyFoldersNotebookStates: notebookStates,
            easyFoldersNotebookSubfolderStates: subfolderStates
        });
    }

    function buildNotebookToolbarIcon(action) {
        const iconSvg = action === 'add-subfolder' ? icons.subfolder : icons.sort;
        return `<span class="ef-notebook-toolbar-icon" data-icon-action="${action}"><span class="context-menu-icon">${iconSvg}</span></span>`;
    }

    function findFolderByNotebookId(notebookId) {
        if (!notebookId) return null;
        return folders.find((f) => f && f.notebookId === notebookId) || null;
    }

    function isSyntheticNotebookConvId(convId) {
        return typeof convId === 'string' && convId.startsWith('sync_');
    }

    function getGeminiAccountPrefix() {
        const m = (window.location.pathname || '').match(/^(\/u\/\d+)\b/);
        return m ? m[1] : '';
    }

    function buildNotebookChatUrl(notebookId, convId) {
        const cleanId = String(convId || '').replace(/^c_/i, '').trim();
        const prefix = getGeminiAccountPrefix();
        if (!cleanId || isSyntheticNotebookConvId(cleanId)) {
            return `https://gemini.google.com${prefix}/notebook/${encodeURIComponent(notebookId)}#ef-nb-chat=${encodeURIComponent(cleanId || 'chat')}`;
        }
        return `https://gemini.google.com${prefix}/app/${encodeURIComponent(cleanId)}`;
    }

    function buildNormalizedNotebookConversation(convObj, notebookId, defaultSource = 'notebook-sync') {
        const rawId = resolveTransferConvId(convObj);
        const title = String(convObj?.title || convObj?.original_title || 'Untitled').trim() || 'Untitled';
        const originalTitle = String(convObj?.original_title || title).trim() || title;
        let url = convObj?.url || '';
        if (!url || (!url.includes('/app/') && !url.includes('/gem/') && !url.includes('#ef-nb-chat='))) {
            url = buildNotebookChatUrl(notebookId, rawId);
        }
        return {
            url,
            id: rawId || undefined,
            title,
            original_title: originalTitle,
            pinned: Boolean(convObj?.pinned),
            addedAt: convObj?.addedAt || new Date().toISOString(),
            source: convObj?.source || defaultSource
        };
    }

    function folderContainsConversation(folder, convObj) {
        if (!folder || !convObj) return false;
        const targetId = resolveTransferConvId(convObj);
        const targetUrl = convObj.url ? normalizeConversationUrl(convObj.url) : '';
        const targetTitleNorm = normalizeRowTitleText(convObj.original_title || convObj.title);

        const matchesList = (list) => (list || []).some((c) => {
            if (!c) return false;
            const cId = resolveTransferConvId(c);
            if (targetId && cId && !isSyntheticNotebookConvId(targetId) && !isSyntheticNotebookConvId(cId) && cId.toLowerCase() === targetId.toLowerCase()) {
                return true;
            }
            if (targetUrl && c.url && normalizeConversationUrl(c.url) === targetUrl) {
                return true;
            }
            if (targetTitleNorm && (isSyntheticNotebookConvId(targetId) || isSyntheticNotebookConvId(cId))) {
                const cTitle = normalizeRowTitleText(c.original_title || c.title);
                if (cTitle && cTitle === targetTitleNorm) return true;
            }
            return false;
        });

        if (matchesList(folder.conversations)) return true;
        return (folder.subfolders || []).some((sf) => matchesList(sf?.conversations));
    }

    function clearIgnoredConversationOnFolder(folder, convObj) {
        if (!folder || !Array.isArray(folder.ignoredConversations) || folder.ignoredConversations.length === 0) return;
        const cid = resolveTransferConvId(convObj);
        const titleNorm = normalizeRowTitleText(convObj?.original_title || convObj?.title);
        folder.ignoredConversations = folder.ignoredConversations.filter((entry) => {
            const eNorm = String(entry || '').toLowerCase();
            if (cid && eNorm === cid.toLowerCase()) return false;
            if (titleNorm && eNorm === 'title:' + titleNorm) return false;
            return true;
        });
    }

    function isConversationIgnoredOnFolder(folder, convId, title = '') {
        if (!folder || !Array.isArray(folder.ignoredConversations) || folder.ignoredConversations.length === 0) return false;
        const cid = convId ? String(convId).replace(/^c_/i, '').toLowerCase() : '';
        const titleNorm = normalizeRowTitleText(title);
        return folder.ignoredConversations.some((entry) => {
            const eNorm = String(entry || '').toLowerCase();
            if (cid && eNorm === cid) return true;
            if (titleNorm && eNorm === 'title:' + titleNorm) return true;
            return false;
        });
    }

    function upsertConversationIntoNotebookFolder(folder, convObj, subfolderName = null, options = {}) {
        if (!folder || !convObj) return false;
        if (!Array.isArray(folder.conversations)) folder.conversations = [];
        if (!Array.isArray(folder.subfolders)) folder.subfolders = [];

        const normalized = buildNormalizedNotebookConversation(convObj, folder.notebookId || '', options.source || 'notebook-sync');
        const targetId = resolveTransferConvId(normalized);
        const targetTitleNorm = normalizeRowTitleText(normalized.original_title || normalized.title);

        if (options.respectIgnored && isConversationIgnoredOnFolder(folder, targetId, normalized.title)) {
            return false;
        }

        // If a synthetic placeholder entry exists for the same title and we now have a real /app/ ID, upgrade it in place
        const upgradeExisting = (list) => {
            for (const c of (list || [])) {
                const cId = resolveTransferConvId(c);
                const sameId = targetId && cId && cId.toLowerCase() === targetId.toLowerCase();
                const sameUrl = c.url && normalized.url && normalizeConversationUrl(c.url) === normalizeConversationUrl(normalized.url);
                const sameTitleUpgrade = targetTitleNorm &&
                    (isSyntheticNotebookConvId(cId) || (c.url && c.url.includes('#ef-nb-chat='))) &&
                    normalizeRowTitleText(c.original_title || c.title) === targetTitleNorm;
                if (sameId || sameUrl || sameTitleUpgrade) {
                    let updated = false;
                    if (targetId && !isSyntheticNotebookConvId(targetId) && (isSyntheticNotebookConvId(cId) || (c.url && c.url.includes('#ef-nb-chat=')))) {
                        c.id = targetId;
                        c.url = buildNotebookChatUrl(folder.notebookId || '', targetId);
                        updated = true;
                    }
                    if (!c.original_title && normalized.original_title) {
                        c.original_title = normalized.original_title;
                        updated = true;
                    }
                    return { found: true, updated };
                }
            }
            return { found: false, updated: false };
        };

        const rootCheck = upgradeExisting(folder.conversations);
        if (rootCheck.found) {
            if (rootCheck.updated) folder.updatedAt = Date.now();
            return rootCheck.updated;
        }
        for (const sf of folder.subfolders) {
            const subCheck = upgradeExisting(sf?.conversations);
            if (subCheck.found) {
                if (subCheck.updated) folder.updatedAt = Date.now();
                return subCheck.updated;
            }
        }

        if (!options.respectIgnored) {
            clearIgnoredConversationOnFolder(folder, normalized);
        }

        if (subfolderName) {
            let targetSub = folder.subfolders.find((s) => s && s.name === subfolderName);
            if (!targetSub) {
                targetSub = {
                    id: `sf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    name: subfolderName,
                    conversations: []
                };
                folder.subfolders.push(targetSub);
            }
            if (!Array.isArray(targetSub.conversations)) targetSub.conversations = [];
            targetSub.conversations.push(normalized);
        } else {
            folder.conversations.push(normalized);
        }
        folder.updatedAt = Date.now();
        return true;
    }

    function removeConversationFromNotebookFolder(folder, convId, title = '') {
        if (!folder) return false;
        const cleanId = convId ? String(convId).replace(/^c_/i, '').toLowerCase() : '';
        const titleNorm = normalizeRowTitleText(title);
        let removed = false;

        const shouldDrop = (c) => {
            if (!c) return false;
            const cId = resolveTransferConvId(c);
            if (cleanId && cId && !isSyntheticNotebookConvId(cleanId) && !isSyntheticNotebookConvId(cId)) {
                return cId.toLowerCase() === cleanId;
            }
            if (titleNorm) {
                const cTitle = normalizeRowTitleText(c.title);
                const cOrig = normalizeRowTitleText(c.original_title);
                if (cTitle === titleNorm || cOrig === titleNorm) return true;
            }
            return false;
        };

        const prevRootLen = (folder.conversations || []).length;
        folder.conversations = (folder.conversations || []).filter((c) => !shouldDrop(c));
        if (folder.conversations.length !== prevRootLen) removed = true;

        (folder.subfolders || []).forEach((sf) => {
            if (!sf || !Array.isArray(sf.conversations)) return;
            const prevSubLen = sf.conversations.length;
            sf.conversations = sf.conversations.filter((c) => !shouldDrop(c));
            if (sf.conversations.length !== prevSubLen) removed = true;
        });

        if (removed) folder.updatedAt = Date.now();
        return removed;
    }

    function mergeLegacyNotebookEntryIntoFolder(folder, nbData) {
        if (!folder || !nbData || typeof nbData !== 'object') return false;
        let changed = false;

        if (Array.isArray(nbData.ignoredConversations) && nbData.ignoredConversations.length > 0) {
            if (!Array.isArray(folder.ignoredConversations)) folder.ignoredConversations = [];
            for (const ig of nbData.ignoredConversations) {
                if (ig && !folder.ignoredConversations.includes(ig)) {
                    folder.ignoredConversations.push(ig);
                    changed = true;
                }
            }
        }

        for (const sub of (nbData.subfolders || [])) {
            if (!sub || !sub.name) continue;
            if (!Array.isArray(folder.subfolders)) folder.subfolders = [];
            let targetSub = folder.subfolders.find((s) => s && s.name === sub.name);
            if (!targetSub) {
                targetSub = {
                    id: sub.id || `sf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    name: sub.name,
                    conversations: []
                };
                folder.subfolders.push(targetSub);
                changed = true;
            }
            for (const conv of (sub.conversations || [])) {
                if (upsertConversationIntoNotebookFolder(folder, conv, targetSub.name, { source: 'notebook-migration' })) {
                    changed = true;
                }
            }
        }

        for (const conv of (nbData.conversations || [])) {
            if (upsertConversationIntoNotebookFolder(folder, conv, null, { source: 'notebook-migration' })) {
                changed = true;
            }
        }

        return changed;
    }

    function ensureLinkedNotebookFolder(notebookId, notebookTitle) {
        if (!notebookId) return null;
        clearNotebookFolderDismissed(notebookId);
        let folder = findFolderByNotebookId(notebookId);
        if (folder) {
            if (notebookTitle && folder.name !== notebookTitle && folder.lastSyncedNotebookTitle !== notebookTitle) {
                folder.name = notebookTitle;
                folder.lastSyncedNotebookTitle = notebookTitle;
                folder.updatedAt = Date.now();
            }
            return folder;
        }

        const cleanTitle = String(notebookTitle || '').trim() || `Notebook ${notebookId.slice(0, 6)}`;

        // If an unlinked folder already has this exact title:
        // - Preserve its chats and subfolders for explicit conversion.
        // - If it is empty, link it directly
        const sameNameUnlinked = folders.find((f) => f && !f.notebookId && String(f.name || '').trim() === cleanTitle);
        if (sameNameUnlinked) {
            if (sameNameUnlinked.conversations?.length || sameNameUnlinked.subfolders?.length) {
                return null;
            }
            sameNameUnlinked.notebookId = notebookId;
            sameNameUnlinked.lastSyncedNotebookTitle = cleanTitle;
            sameNameUnlinked.updatedAt = Date.now();
            if (notebooksMapping[notebookId]) {
                mergeLegacyNotebookEntryIntoFolder(sameNameUnlinked, notebooksMapping[notebookId]);
            }
            return sameNameUnlinked;
        }

        const newFolder = {
            id: `notebook_${notebookId}`,
            name: cleanTitle,
            notebookId,
            lastSyncedNotebookTitle: cleanTitle,
            color: '#1a73e8',
            fontColor: '#ffffff',
            conversations: [],
            subfolders: [],
            sortOption: (notebooksMapping[notebookId] && isValidSortOption(notebooksMapping[notebookId].sortOption))
                ? notebooksMapping[notebookId].sortOption
                : DEFAULT_SORT_OPTION,
            ignoredConversations: [],
            updatedAt: Date.now()
        };

        if (notebooksMapping[notebookId]) {
            mergeLegacyNotebookEntryIntoFolder(newFolder, notebooksMapping[notebookId]);
        }

        folders.push(newFolder);
        if (folderStates[newFolder.id] === undefined) folderStates[newFolder.id] = false;
        return newFolder;
    }

    function migrateLegacyNotebooksToFolders() {
        if (!foldersLoaded || !efNotebooksStorageLoaded) return;
        const nbIds = Object.keys(notebooksMapping || {});
        if (nbIds.length === 0) return;

        const sidebarList = getSidebarNotebooks();
        const titleByNbId = new Map(sidebarList.map((n) => [n.notebookId, n.title]));
        let foldersChanged = false;
        let notebooksChanged = false;

        for (const nbId of nbIds) {
            const nbData = notebooksMapping[nbId];
            if (!nbData || typeof nbData !== 'object') continue;
            const hasContent = (nbData.conversations || []).length > 0 || (nbData.subfolders || []).length > 0;
            if (!hasContent) continue;

            const title = titleByNbId.get(nbId) || nbData.title || null;
            let folder = findFolderByNotebookId(nbId);
            if (folder && nbData.migratedToFolderV21) continue;

            if (!folder && !efDismissedNotebookIds.has(nbId)) {
                if (title) {
                    folder = ensureLinkedNotebookFolder(nbId, title);
                    if (folder) foldersChanged = true;
                } else {
                    // Keep the legacy mapping until Gemini supplies the title needed for matching.
                    continue;
                }
            }

            if (folder) {
                if (mergeLegacyNotebookEntryIntoFolder(folder, nbData)) {
                    foldersChanged = true;
                }
                if (!nbData.migratedToFolderV21) {
                    nbData.migratedToFolderV21 = true;
                    notebooksChanged = true;
                }
            }
        }

        if (notebooksChanged) saveNotebooksToStorage();
        if (foldersChanged) {
            saveFolders();
            updateFolderDisplay();
            cleanupVestigialButtons();
        }
    }

    function openGeminiNotebook(notebookId) {
        if (!notebookId) return;
        const nativeLink = document.querySelector(`gem-nav-list-item a[href*="/notebook/${CSS.escape(notebookId)}"]`);
        if (nativeLink) {
            nativeLink.click();
            return;
        }
        window.location.href = `https://gemini.google.com${getGeminiAccountPrefix()}/notebook/${encodeURIComponent(notebookId)}`;
    }

    async function openSyntheticNotebookChat(notebookId, syntheticUrl, chatTitle) {
        if (window.location.pathname.includes('/notebook/' + notebookId)) {
            const rows = document.querySelectorAll('project-chat-row .project-chat-row-content');
            for (const row of rows) {
                const tEl = row.querySelector('.chat-title');
                if (tEl && normalizeRowTitleText(tEl.textContent) === normalizeRowTitleText(chatTitle)) {
                    row.click();
                    return;
                }
            }
        }
        showTemporaryMessage(`Opening "${chatTitle}"...`);
        chrome.runtime.sendMessage({
            type: 'resolveNotebookConversationInLookupTab',
            notebookId,
            title: chatTitle
        }, (response) => {
            if (response && response.url && response.url.includes('/app/')) {
                const resolvedId = extractConversationId(response.url);
                const folder = findFolderByNotebookId(notebookId);
                if (folder && resolvedId) {
                    upsertConversationIntoNotebookFolder(folder, { id: resolvedId, url: response.url, title: chatTitle }, null);
                    saveFolders();
                    updateFolderDisplay();
                }
                void softNavigateToUrl(response.url, { preferDirect: true });
            } else {
                openGeminiNotebook(notebookId);
            }
        });
    }

    function removeDeletedNotebookFolder(folder, reason = 'native-delete') {
        if (!folder) return;
        const nbId = folder.notebookId;
        const name = folder.name;
        folders = folders.filter((f) => f.id !== folder.id);
        delete folderStates[folder.id];
        recordSyncTombstone('folder', folder.id);
        if (nbId && notebooksMapping[nbId]) {
            delete notebooksMapping[nbId];
            recordSyncTombstone('notebook', nbId);
            saveNotebooksToStorage();
        }
        efSeenSidebarNotebooks.delete(nbId);
        saveFolders();
        updateFolderDisplay();
        cleanupVestigialButtons();
        showTemporaryMessage(`🗑️ Gemini Notebook "${name}" was deleted — removed its linked Easy Folder.`);
        console.log(`[Easy Folders] Removed linked Notebook folder "${name}" (${nbId}) due to ${reason}`);
    }

    function getAllNotebooksDirectoryPageEntries() {
        if (!/^(?:\/u\/\d+)?\/notebooks\b/i.test(window.location.pathname || '')) return null;
        const out = new Map();
        document.querySelectorAll('a[href*="/notebook/"]').forEach((link) => {
            if (link.closest('gem-nav-list-item') || isInsideEasyFolders(link)) return;
            const href = link.getAttribute('href') || link.href || '';
            const m = href.match(/\/notebook\/([^\/\?#]+)/);
            if (!m) return;
            const nbId = m[1];
            const titleEl = link.querySelector('[data-test-id*="title"], .title, h2, h3, .gds-title-m, .gds-label-l') || link;
            const title = (titleEl.textContent || '').replace(/\s+/g, ' ').trim();
            if (nbId && title) out.set(nbId, title);
        });
        return out;
    }

    function syncLinkedNotebookFoldersWithSidebar() {
        cleanupLegacySidebarNotebookUi();
        if (!foldersLoaded || !isPro() || efNotebookFolderScanInProgress) return;

        const sidebarNotebooks = getSidebarNotebooks();
        const dirPageNotebooks = getAllNotebooksDirectoryPageEntries();

        let changed = false;

        // 1. Auto-create missing Notebook Easy Folders & sync renames for every visible Notebook
        const allObserved = new Map();
        sidebarNotebooks.forEach((nb) => allObserved.set(nb.notebookId, nb.title));
        if (dirPageNotebooks) {
            dirPageNotebooks.forEach((title, nbId) => {
                if (!allObserved.has(nbId)) allObserved.set(nbId, title);
            });
        }

        allObserved.forEach((title, notebookId) => {
            efSeenSidebarNotebooks.set(notebookId, title);

            let folder = findFolderByNotebookId(notebookId);
            if (folder) {
                if (title && folder.name !== title) {
                    folder.name = title;
                    folder.lastSyncedNotebookTitle = title;
                    folder.updatedAt = Date.now();
                    changed = true;
                } else if (title && !folder.lastSyncedNotebookTitle) {
                    folder.lastSyncedNotebookTitle = title;
                }
            } else if (!efDismissedNotebookIds.has(notebookId)) {
                const createdOrLinked = ensureLinkedNotebookFolder(notebookId, title);
                if (createdOrLinked) {
                    changed = true;
                }
            }
        });

        // 2. Fallback: only read the /notebook/<id> page header when this Notebook
        //    was NOT already observed in the sidebar or directory list (prevents title ping-pong).
        const nbPathMatch = window.location.pathname.match(/\/notebook\/([^\/\?#]+)/);
        if (nbPathMatch) {
            const activeNbId = nbPathMatch[1];
            if (!allObserved.has(activeNbId)) {
                const pageHeaderTitle = getActiveNotebookPageTitle();
                if (pageHeaderTitle) {
                    efSeenSidebarNotebooks.set(activeNbId, pageHeaderTitle);
                    let activeFolder = findFolderByNotebookId(activeNbId);
                    if (!activeFolder && !efDismissedNotebookIds.has(activeNbId)) {
                        activeFolder = ensureLinkedNotebookFolder(activeNbId, pageHeaderTitle);
                        if (activeFolder) changed = true;
                    } else if (activeFolder && activeFolder.name !== pageHeaderTitle) {
                        activeFolder.name = pageHeaderTitle;
                        activeFolder.lastSyncedNotebookTitle = pageHeaderTitle;
                        activeFolder.updatedAt = Date.now();
                        changed = true;
                    }
                }
            }
        }

        if (changed) {
            saveFolders();
            updateFolderDisplay();
            cleanupVestigialButtons();
        }
    }

    function getActiveNotebookPageTitle() {
        const isBoilerplateHeading = (t) => !t || t.length >= 160 ||
            /^(?:google\s+)?gemini(?:\s+notebook)?$/i.test(t) ||
            /^(?:past chats|recent|sources|add sources|new chat|where should we start\??|ask gemini|notebooks?|gems?)$/i.test(t);

        const cleanNodeText = (el) => {
            if (!el || isInsideEasyFolders(el)) return '';
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                return String(el.value || '').replace(/\s+/g, ' ').trim();
            }
            const clone = el.cloneNode(true);
            clone.querySelectorAll('mat-icon, button, [aria-hidden="true"]').forEach((n) => n.remove());
            return (clone.textContent || '').replace(/\s+/g, ' ').trim();
        };

        const selectors = [
            'project-page h1',
            'project-page h2',
            '[data-test-id="project-title"]',
            '[data-test-id="notebook-title"]',
            '.project-title',
            '.notebook-title',
            '.project-header-title',
            'main h1',
            'main [role="heading"][aria-level="1"]',
            'main .gds-headline-l',
            'main .gds-headline-m'
        ];
        for (const sel of selectors) {
            const matches = document.querySelectorAll(sel);
            for (const el of matches) {
                if (el.closest('project-chat-row, bard-sidenav, side-navigation-content')) continue;
                const t = cleanNodeText(el);
                if (!isBoilerplateHeading(t)) return t;
            }
        }
        if (/\/notebook\/[^\/\?#]+/.test(window.location.pathname || '')) {
            const docTitle = String(document.title || '')
                .replace(/\s*[-–|]\s*(?:Google\s+)?Gemini.*$/i, '')
                .replace(/\s+/g, ' ')
                .trim();
            if (!isBoilerplateHeading(docTitle)) {
                return docTitle;
            }
        }
        return null;
    }

    function injectNotebookChevrons() {
        // v2.1.0 Unified Easy Folders: sidebar dropdowns under Notebooks are retired.
        syncLinkedNotebookFoldersWithSidebar();
    }

    function renderNotebookConversations() {
        cleanupLegacySidebarNotebookUi();
        updateFolderDisplay();
    }

    function attachNativeNotebookDeleteListeners() {
        if (efNotebookDeleteListenerAttached) return;
        efNotebookDeleteListenerAttached = true;

        function resolveSidebarNotebookForTrigger(el) {
            if (!el || !el.closest) return null;
            // 1. Direct ancestor or link check
            const directNavItem = el.closest('gem-nav-list-item, [role="listitem"], mat-list-item');
            let nbContainer = directNavItem;
            let nbLink = directNavItem?.querySelector('a[href*="/notebook/"]') || el.closest('a[href*="/notebook/"]');

            // 2. Walk up to 6 ancestors inside sidebar or /notebooks directory
            const inSidebarOrDir = Boolean(
                el.closest('bard-sidenav, side-navigation-content, aside, nav') ||
                /^(?:\/u\/\d+)?\/notebooks\b/i.test(window.location.pathname || '') ||
                (el.getBoundingClientRect && el.getBoundingClientRect().left < 360)
            );
            if (!nbLink && inSidebarOrDir) {
                let walk = el.parentElement;
                for (let depth = 0; walk && depth < 6; depth++) {
                    if (walk.matches('bard-sidenav, side-navigation-content, aside, nav, body')) break;
                    const links = Array.from(walk.querySelectorAll('a[href*="/notebook/"]'));
                    const uniqueIds = new Set(links.map((a) => (a.getAttribute('href') || a.href || '').match(/\/notebook\/([^\/\?#]+)/)?.[1]).filter(Boolean));
                    if (uniqueIds.size === 1) {
                        nbLink = links[0];
                        nbContainer = walk;
                        break;
                    }
                    if (uniqueIds.size > 1) break;
                    walk = walk.parentElement;
                }
            }

            if (nbLink) {
                const href = nbLink.getAttribute('href') || nbLink.href || '';
                const m = href.match(/\/notebook\/([^\/\?#]+)/);
                if (m) {
                    const nbId = m[1];
                    const title = getCleanSidebarNotebookTitle(nbContainer) || efSeenSidebarNotebooks.get(nbId) || '';
                    return { notebookId: nbId, title };
                }
            }

            // 3. Vertical geometry fallback in left sidebar (handles detached hover action overlays)
            if (inSidebarOrDir && el.getBoundingClientRect) {
                const rect = el.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0 && rect.left < 360) {
                    const centerY = rect.top + rect.height / 2;
                    const sidebarNbs = getSidebarNotebooks();
                    let best = null;
                    let bestDist = 28;
                    for (const nb of sidebarNbs) {
                        const rowEl = nb.navItem || nb.linkNode;
                        if (!rowEl || !rowEl.getBoundingClientRect) continue;
                        const rr = rowEl.getBoundingClientRect();
                        if (rr.height <= 0) continue;
                        if (centerY >= rr.top - 6 && centerY <= rr.bottom + 6) {
                            const dist = Math.abs(centerY - (rr.top + rr.height / 2));
                            if (dist < bestDist) {
                                bestDist = dist;
                                best = { notebookId: nb.notebookId, title: nb.title };
                            }
                        }
                    }
                    if (best) return best;
                }
            }
            return null;
        }

        function captureNotebookMenuTrigger(e) {
            const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
            const rawTarget = path.find((n) => n && n.nodeType === 1) || e.target;
            if (!rawTarget || rawTarget.nodeType !== 1 || isInsideEasyFolders(rawTarget)) return;
            if (rawTarget.closest('.cdk-overlay-container')) return;

            const nativeMenuSelector = 'button[aria-haspopup="menu"], [role="button"][aria-haspopup="menu"], button[data-test-id="actions-menu-button"], gem-icon-button[gemmenutrigger] button, gem-icon-button[gemmenutrigger], button[aria-label*="menu" i], button[aria-label*="More" i], button[aria-label*="options" i], button[aria-label*="actions" i], [role="button"][aria-label*="More" i], [role="button"][aria-label*="options" i]';
            const clickedBtn = rawTarget.closest('button, [role="button"], gem-icon-button');
            const clickedBtnHasMoreVert = Boolean(
                clickedBtn && (
                    clickedBtn.querySelector('mat-icon[data-mat-icon-name="more_vert"], mat-icon[fonticon="more_vert"]') ||
                    Array.from(clickedBtn.querySelectorAll('mat-icon, .google-symbols, .material-symbols-outlined, span')).some((ic) => (ic.textContent || '').trim() === 'more_vert')
                )
            );
            const pathNbMatchNow = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
            const clickedBtnRect = clickedBtn && clickedBtn.getBoundingClientRect ? clickedBtn.getBoundingClientRect() : null;
            const inSidebarArea = Boolean(
                clickedBtn && (
                    clickedBtn.closest('bard-sidenav, side-navigation-content, aside, nav, gem-nav-list-item') ||
                    (clickedBtnRect && clickedBtnRect.left >= 0 && clickedBtnRect.left < 320 && clickedBtnRect.top > 50)
                )
            );
            const isTopRightNotebookBtn = Boolean(
                clickedBtn && pathNbMatchNow &&
                !inSidebarArea &&
                !clickedBtn.closest('project-chat-row, .cdk-overlay-container, .toolbox-drawer, .toolbox-drawer-container, .input-area-container, form') &&
                clickedBtnRect && clickedBtnRect.top >= 0 && clickedBtnRect.top < 160 && clickedBtnRect.right > (window.innerWidth - 260)
            );

            const isSidebarNotebookActionBtn = Boolean(
                clickedBtn && inSidebarArea &&
                !clickedBtn.closest('a[href*="/notebook/"]') &&
                resolveSidebarNotebookForTrigger(clickedBtn)
            );
            const menuButton = rawTarget.closest(nativeMenuSelector) ||
                (clickedBtnHasMoreVert ? clickedBtn : null) ||
                (isTopRightNotebookBtn ? clickedBtn : null) ||
                (isSidebarNotebookActionBtn ? clickedBtn : null);

            if (!menuButton) return;

            efLastClickedNotebookRowChat = null;
            const chatRow = menuButton.closest('project-chat-row');
            if (chatRow) {
                notebookMenuTargetId = null;
                efLastNotebookMenuContext = null;
                const titleEl = chatRow.querySelector('.chat-title');
                if (titleEl && pathNbMatchNow) {
                    const rowContent = chatRow.querySelector('.project-chat-row-content') || chatRow;
                    efLastClickedNotebookRowChat = {
                        notebookId: pathNbMatchNow[1],
                        title: titleEl.textContent.trim(),
                        convId: extractConvIdFromNotebookRow(rowContent),
                        row: chatRow,
                        clickedAt: Date.now()
                    };
                }
                return;
            }

            // 1. Check sidebar Notebook row (3 dots to the right of a Notebook) or /notebooks card
            const sidebarNb = resolveSidebarNotebookForTrigger(menuButton);
            if (sidebarNb && sidebarNb.notebookId) {
                notebookMenuTargetId = sidebarNb.notebookId;
                efLastNotebookMenuContext = {
                    notebookId: sidebarNb.notebookId,
                    title: sidebarNb.title,
                    source: 'sidebar',
                    openedAt: Date.now()
                };
                scheduleNotebookMenuInjection();
                return;
            }

            // 2. Check Notebook chat screen top-right 3-dot menu
            const inExcludedZone = Boolean(menuButton.closest('.toolbox-drawer, .toolbox-drawer-container, .input-area-container, form, message-content, model-response, user-query, .cdk-overlay-container'));
            const btnRect = menuButton.getBoundingClientRect ? menuButton.getBoundingClientRect() : null;
            const inTopHeader = Boolean(
                menuButton.closest('header, top-bar-actions, project-header, [data-test-id*="header"], [data-test-id*="top-bar"]') ||
                (btnRect && btnRect.top >= 0 && btnRect.top < 160 && btnRect.right > (window.innerWidth - 320))
            );
            if (pathNbMatchNow && !inSidebarArea && !inExcludedZone && inTopHeader) {
                const activeId = pathNbMatchNow[1];
                const sbMatch = getSidebarNotebooks().find((n) => n.notebookId === activeId);
                const activeTitle = sbMatch?.title || getActiveNotebookPageTitle() || efSeenSidebarNotebooks.get(activeId) || '';
                notebookMenuTargetId = activeId;
                efLastNotebookMenuContext = {
                    notebookId: activeId,
                    title: activeTitle,
                    source: 'header',
                    openedAt: Date.now()
                };
                scheduleNotebookMenuInjection();
            } else {
                notebookMenuTargetId = null;
                efLastNotebookMenuContext = null;
            }
        }

        document.addEventListener('pointerdown', captureNotebookMenuTrigger, true);
        document.addEventListener('click', (e) => {
            captureNotebookMenuTrigger(e);

            const target = e.target;
            if (!target || isInsideEasyFolders(target)) return;

            // Detect confirmation of native delete inside Gemini dialogs on a Notebook page
            const btn = target.closest('button');
            if (btn && btn.closest('mat-dialog-container, .mdc-dialog')) {
                const txt = (btn.textContent || '').trim().toLowerCase();
                const dialog = btn.closest('mat-dialog-container, .mdc-dialog');
                const heading = dialog.querySelector('h1, h2, [mat-dialog-title], .mat-mdc-dialog-title')?.textContent || '';
                if (/delete (?:this |the )?(?:notebook|project)\b/i.test(heading)) {
                    const id = notebookMenuTargetId;
                    notebookMenuTargetId = null;
                    efLastClickedNotebookRowChat = null;
                    if (id && /^(delete|delete notebook|delete project)$/.test(txt)) {
                        const previousSnack = document.querySelector('.mat-mdc-snack-bar-container')?.textContent;
                        void waitForSelector(() => {
                            const message = document.querySelector('.mat-mdc-snack-bar-container')?.textContent;
                            return message && message !== previousSnack && /(?:notebook|project) (?:was |successfully )?deleted/i.test(message);
                        }, 5000, 100).then(confirmed => {
                            if (confirmed && !getSidebarNotebooks().some(nb => nb.notebookId === id)) {
                                removeDeletedNotebookFolder(findFolderByNotebookId(id));
                            }
                        });
                    }
                    return;
                }
                if ((txt === 'delete' || txt === 'remove') && efLastClickedNotebookRowChat && (Date.now() - efLastClickedNotebookRowChat.clickedAt) < 60000) {
                    const info = efLastClickedNotebookRowChat;
                    efLastClickedNotebookRowChat = null;
                    void waitForSelector(() => !info.row.isConnected, 5000, 100).then(removed => {
                        if (!removed || !window.location.pathname.endsWith('/notebook/' + info.notebookId)) return;
                        const folder = findFolderByNotebookId(info.notebookId);
                        if (folder && removeConversationFromNotebookFolder(folder, info.convId, info.title)) {
                            saveFolders();
                            updateFolderDisplay();
                            cleanupVestigialButtons();
                            showTemporaryMessage(`🗑️ Deleted "${info.title}" from Easy Folders and Gemini Notebook.`);
                        }
                        if (notebooksMapping[info.notebookId] && info.convId) {
                            for (const sub of (notebooksMapping[info.notebookId].subfolders || [])) {
                                sub.conversations = (sub.conversations || []).filter(c => c.id !== info.convId);
                            }
                            notebooksMapping[info.notebookId].conversations = (notebooksMapping[info.notebookId].conversations || []).filter(c => c.id !== info.convId);
                            saveNotebooksToStorage();
                        }
                    });
                }
            }
        }, true);

        // Instant overlay observer so menus get injected the moment Angular CDK renders them
        let overlayInjectTimer = null;
        const scheduleInstantOverlayCheck = () => {
            if (overlayInjectTimer) clearTimeout(overlayInjectTimer);
            overlayInjectTimer = setTimeout(() => {
                overlayInjectTimer = null;
                injectCreateFolderFromNotebookMenuItem();
            }, 25);
        };
        const overlayObserver = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.addedNodes && m.addedNodes.length > 0) {
                    for (const node of m.addedNodes) {
                        if (node.nodeType === 1 && (
                            node.matches?.('.cdk-overlay-container, .cdk-overlay-pane, [role="menu"], .mat-mdc-menu-panel, .mat-mdc-menu-content') ||
                            node.closest?.('.cdk-overlay-container') ||
                            node.querySelector?.('.cdk-overlay-pane, [role="menu"], .mat-mdc-menu-content')
                        )) {
                            scheduleInstantOverlayCheck();
                            return;
                        }
                    }
                }
            }
        });
        if (document.body) {
            overlayObserver.observe(document.body, { childList: true, subtree: true });
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                if (document.body) overlayObserver.observe(document.body, { childList: true, subtree: true });
            }, { once: true });
        }
    }
    // Attach immediately so Notebook 3-dot menus work from millisecond 0 on page load
    attachNativeNotebookDeleteListeners();

    function scheduleNotebookMenuInjection() {
        [15, 60, 150, 320, 650].forEach((delay) => {
            setTimeout(() => {
                if (typeof injectCreateFolderFromNotebookMenuItem === 'function') {
                    injectCreateFolderFromNotebookMenuItem();
                }
            }, delay);
        });
    }

    function buildNotebookMenuSvgIcon() {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '18');
        svg.setAttribute('height', '18');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2.1');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        const p1 = document.createElementNS(ns, 'path');
        p1.setAttribute('d', 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20');
        const p2 = document.createElementNS(ns, 'path');
        p2.setAttribute('d', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z');
        const l1 = document.createElementNS(ns, 'line');
        l1.setAttribute('x1', '9'); l1.setAttribute('y1', '7'); l1.setAttribute('x2', '16'); l1.setAttribute('y2', '7');
        const l2 = document.createElementNS(ns, 'line');
        l2.setAttribute('x1', '9'); l2.setAttribute('y1', '11'); l2.setAttribute('x2', '16'); l2.setAttribute('y2', '11');
        svg.append(p1, p2, l1, l2);
        return svg;
    }

    function resolveNotebookContextForOverlayPane(pane, items) {
        // 1. Fresh trigger context from pointerdown/click
        if (efLastNotebookMenuContext && efLastNotebookMenuContext.notebookId && (Date.now() - efLastNotebookMenuContext.openedAt) <= 6000) {
            return efLastNotebookMenuContext;
        }
        // 2. Fallback: Angular Material aria-controls / aria-expanded="true" opener lookup
        const menuEl = pane.querySelector('[role="menu"][id], .mat-mdc-menu-panel[id]');
        let opener = menuEl?.id ? document.querySelector(`[aria-controls="${CSS.escape(menuEl.id)}"]`) : null;
        if (!opener) {
            const expanded = Array.from(document.querySelectorAll('button[aria-expanded="true"], [role="button"][aria-expanded="true"]'))
                .filter((el) => !isInsideEasyFolders(el) && !el.closest('.cdk-overlay-container'));
            if (expanded.length === 1) opener = expanded[0];
        }
        if (opener) {
            if (opener.closest('project-chat-row')) return null;
            const navItem = opener.closest('gem-nav-list-item, [role="listitem"]');
            const link = navItem?.querySelector('a[href*="/notebook/"]') || opener.closest('a[href*="/notebook/"]');
            if (link) {
                const m = (link.getAttribute('href') || link.href || '').match(/\/notebook\/([^\/\?#]+)/);
                if (m) {
                    return {
                        notebookId: m[1],
                        title: getCleanSidebarNotebookTitle(navItem) || efSeenSidebarNotebooks.get(m[1]) || '',
                        source: 'aria-sidebar'
                    };
                }
            }
        }
        // 3. Fallback on /notebook/<id>: top-right menu with Notebook actions (Rename/Delete/Pin)
        const pathMatch = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
        if (pathMatch && !efLastClickedNotebookRowChat) {
            const pr = pane.getBoundingClientRect();
            const labels = items.map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase());
            const hasRenameOrDelete = labels.some((t) => /\brename\b|\bdelete\b/.test(t));
            const looksTopRight = pr.top >= 0 && pr.top < 220 && pr.right > (window.innerWidth - 360);
            if (hasRenameOrDelete && looksTopRight) {
                const nbId = pathMatch[1];
                const sbHit = getSidebarNotebooks().find((n) => n.notebookId === nbId);
                return {
                    notebookId: nbId,
                    title: sbHit?.title || getActiveNotebookPageTitle() || efSeenSidebarNotebooks.get(nbId) || '',
                    source: 'geometry-header'
                };
            }
        }
        return null;
    }

    function injectCreateFolderFromNotebookMenuItem() {
        if (efLastClickedNotebookRowChat) return;

        // Collect all visible floating menu panes in Angular CDK overlay or standalone [role="menu"]
        const panes = new Set();
        document.querySelectorAll('.cdk-overlay-container .cdk-overlay-pane').forEach((p) => panes.add(p));
        document.querySelectorAll('[role="menu"], .mat-mdc-menu-panel').forEach((m) => {
            panes.add(m.closest('.cdk-overlay-pane') || m);
        });

        panes.forEach((pane) => {
            if (!pane || isInsideEasyFolders(pane)) return;
            if (pane.closest('.toolbox-drawer, .toolbox-drawer-container, .easy-folders-context-menu')) return;
            if (pane.querySelector('.toolbox-drawer, .toolbox-drawer-container, mat-dialog-container, move-to-project-dialog, [role="dialog"], [role="listbox"]')) return;
            if (pane.querySelector('.ef-notebook-create-folder-menuitem')) return;

            const cs = window.getComputedStyle(pane);
            if (cs.display === 'none' || cs.visibility === 'hidden') return;
            const pr = pane.getBoundingClientRect();
            if (pr.width < 60 || pr.height < 30) return;

            const rawItems = Array.from(pane.querySelectorAll('[role="menuitem"], .mat-mdc-menu-item, [mat-menu-item], .mat-mdc-list-item, button'))
                .filter((el) => {
                    if (!el || isInsideEasyFolders(el)) return false;
                    if (el.closest('button') && el.closest('button') !== el) return false;
                    const r = el.getBoundingClientRect();
                    return r.width > 40 && r.height > 18 && (el.textContent || '').trim().length > 0;
                });
            if (rawItems.length === 0 || rawItems.length > 12) return;

            const menuText = rawItems.map((el) => (el.textContent || '').trim()).join(' | ').toLowerCase();
            // Never inject into chat-move, response-action, model-picker, or account/settings menus
            if (/move chat|move to notebook|move to project|export to docs|share & export|sign out|manage your google|help & feedback|activity|extensions/i.test(menuText)) {
                return;
            }

            const ctx = resolveNotebookContextForOverlayPane(pane, rawItems);
            if (!ctx || !ctx.notebookId) return;

            // Append into the exact parent container of the last menu item (or .mat-mdc-menu-content)
            const lastItem = rawItems[rawItems.length - 1];
            const targetContainer = pane.querySelector('.mat-mdc-menu-content') || lastItem.parentElement || pane;
            if (!targetContainer) return;

            const existingLinked = findFolderByNotebookId(ctx.notebookId);
            const labelText = existingLinked ? 'Scan Conversations for Notebook' : 'Create Notebook Folder';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('role', 'menuitem');
            btn.className = 'mat-mdc-menu-item mdc-list-item ef-notebook-create-folder-menuitem';
            btn.dataset.notebookId = ctx.notebookId;

            const iconSpan = document.createElement('span');
            iconSpan.className = 'ef-nb-menu-icon';
            iconSpan.appendChild(buildNotebookMenuSvgIcon());

            const labelSpan = document.createElement('span');
            labelSpan.className = 'mat-mdc-menu-item-text ef-nb-menu-label';
            labelSpan.textContent = labelText;

            btn.append(iconSpan, labelSpan);
            btn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                const targetId = ctx.notebookId;
                const sbHit = getSidebarNotebooks().find((n) => n.notebookId === targetId);
                const resolvedTitle = sbHit?.title || ctx.title || getActiveNotebookPageTitle() || efSeenSidebarNotebooks.get(targetId) || 'Notebook';
                efLastNotebookMenuContext = null;
                dismissGeminiOverlays();
                const alreadyLinked = findFolderByNotebookId(targetId);
                if (alreadyLinked) {
                    void runCreateFolderFromNotebookFlow({
                        notebookId: targetId,
                        title: resolvedTitle,
                        color: alreadyLinked.color || '#4285f4',
                        fontColor: alreadyLinked.fontColor || getDefaultFolderFontColor()
                    });
                } else {
                    showCreateFolderFromNotebookModal(targetId, resolvedTitle);
                }
            });

            targetContainer.appendChild(btn);
        });
    }

    async function scanAllChatsOnActiveNotebookPage({ onProgress, isCancelled } = {}) {
        const nbMatch = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
        if (!nbMatch) return [];
        const notebookId = nbMatch[1];

        // Wait briefly for initial Past chats rows to render on the Notebook page
        await waitForSelector(() => document.querySelector('project-chat-row .project-chat-row-content'), 3500, 120);

        const collected = new Map();
        const collectRows = () => {
            const rows = Array.from(document.querySelectorAll('project-chat-row .project-chat-row-content'));
            rows.forEach((row) => {
                const titleEl = row.querySelector('.chat-title');
                const title = (titleEl ? titleEl.textContent : row.textContent || '').replace(/\s+/g, ' ').trim();
                if (!title) return;
                let convId = extractConvIdFromNotebookRow(row);
                if (!convId) {
                    const syntheticStr = title + '_' + notebookId;
                    let hash = 0;
                    for (let i = 0; i < syntheticStr.length; i++) {
                        hash = ((hash << 5) - hash) + syntheticStr.charCodeAt(i);
                        hash |= 0;
                    }
                    convId = 'sync_' + Math.abs(hash).toString(16);
                }
                const key = String(convId).toLowerCase();
                if (!collected.has(key)) {
                    collected.set(key, { id: convId, title, original_title: title });
                }
            });
            return collected.size;
        };

        const findNotebookScrollers = () => {
            const targets = new Set();
            const tryAdd = (el) => {
                if (!el || el.nodeType !== 1 || isInsideEasyFolders(el)) return;
                if (el.closest('bard-sidenav, side-navigation-content')) return;
                if ((el.scrollHeight || 0) - (el.clientHeight || 0) > 16) targets.add(el);
            };
            const sampleRow = document.querySelector('project-chat-row');
            let node = sampleRow || document.querySelector('project-page') || document.querySelector('main');
            let depth = 0;
            while (node && depth < 14) {
                tryAdd(node);
                node = node.parentElement;
                depth += 1;
            }
            document.querySelectorAll('main infinite-scroller, project-page infinite-scroller, main, project-page').forEach(tryAdd);
            if (document.scrollingElement) tryAdd(document.scrollingElement);
            return Array.from(targets);
        };

        const clickNotebookShowMore = () => {
            const scope = document.querySelector('project-page') || document.querySelector('main');
            if (!scope) return false;
            const btns = Array.from(scope.querySelectorAll('button, [role="button"]'));
            const moreBtn = btns.find((b) => {
                if (!b || isInsideEasyFolders(b) || b.disabled) return false;
                const r = b.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) return false;
                return /^(?:show|load|view)\s+more\b/i.test((b.textContent || '').replace(/\s+/g, ' ').trim());
            });
            if (moreBtn) {
                moreBtn.click();
                return true;
            }
            return false;
        };

        collectRows();
        if (typeof onProgress === 'function') onProgress(collected.size);

        const initialScrollers = findNotebookScrollers();
        const savedScrollTops = new Map(initialScrollers.map((el) => [el, el.scrollTop || 0]));

        let stablePasses = 0;
        let prevCount = collected.size;
        const startedAt = Date.now();

        for (let pass = 0; pass < 40; pass++) {
            if (typeof isCancelled === 'function' && isCancelled()) break;
            if ((Date.now() - startedAt) > 25000) break;

            let moved = clickNotebookShowMore();
            const scrollers = findNotebookScrollers();
            for (const scroller of scrollers) {
                if (!savedScrollTops.has(scroller)) savedScrollTops.set(scroller, scroller.scrollTop || 0);
                const maxTop = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
                const curTop = scroller.scrollTop || 0;
                if (curTop < maxTop - 4) {
                    const step = Math.max((scroller.clientHeight || 400) * 0.85, 360);
                    scroller.scrollTop = Math.min(maxTop, curTop + step);
                    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
                    moved = true;
                }
            }

            await efSleep(260);
            const nowCount = collectRows();
            if (typeof onProgress === 'function') onProgress(nowCount);

            if (nowCount > prevCount) {
                prevCount = nowCount;
                stablePasses = 0;
            } else if (!moved) {
                stablePasses += 2;
            } else {
                stablePasses += 1;
            }

            if (stablePasses >= 4) break;
        }

        savedScrollTops.forEach((top, el) => {
            try { if (el && el.isConnected) el.scrollTop = top; } catch {}
        });
        collectRows();
        return Array.from(collected.values());
    }

    async function runCreateFolderFromNotebookFlow({ notebookId, title, color, fontColor, existingOverlay = null }) {
        if (!notebookId || efNotebookFolderScanInProgress) return;
        efNotebookFolderScanInProgress = true;

        const pTheme = getModalPalette();
        const overlay = existingOverlay || document.createElement('div');
        if (!existingOverlay) {
            overlay.className = 'easy-folders-modal';
            overlay.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${pTheme.overlay};display:flex;align-items:center;justify-content:center;padding:16px;`;
            document.body.appendChild(overlay);
        }

        let cancelled = false;
        overlay.innerHTML = efHtml(`
            <div data-easy-modal-surface="true" style="${pTheme.surface}padding:24px;border-radius:14px;min-width:340px;max-width:460px;width:92%;display:flex;flex-direction:column;gap:14px;">
                <h3 style="margin:0;font-size:1.2em;">Scanning Notebook Conversations</h3>
                <div id="ef-nb-scan-status" style="font-size:0.92em;line-height:1.45;">Preparing to scan <strong>"${escapeHtml(title)}"</strong>...</div>
                <div style="width:100%;height:8px;background:rgba(128,128,128,0.25);border-radius:999px;overflow:hidden;">
                    <div id="ef-nb-scan-bar" style="width:20%;height:100%;background:${escapeHtml(color || '#4285f4')};transition:width 0.25s;"></div>
                </div>
                <div id="ef-nb-scan-actions" style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
                    <button id="ef-nb-scan-cancel" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Cancel</button>
                </div>
            </div>
        `);
        applyModalSurfaceTheme(overlay);

        const statusEl = overlay.querySelector('#ef-nb-scan-status');
        const barEl = overlay.querySelector('#ef-nb-scan-bar');
        const actionsEl = overlay.querySelector('#ef-nb-scan-actions');
        const cancelBtn = overlay.querySelector('#ef-nb-scan-cancel');
        cancelBtn.onclick = () => {
            cancelled = true;
            cancelBtn.disabled = true;
            cancelBtn.textContent = 'Stopping...';
        };

        try {
            const curMatch = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
            if (!curMatch || curMatch[1] !== notebookId) {
                statusEl.innerHTML = efHtml(`Opening Notebook <strong>"${escapeHtml(title)}"</strong> to scan its conversations...`);
                try {
                    sessionStorage.setItem(EF_PENDING_NB_FOLDER_SCAN_KEY, JSON.stringify({
                        notebookId,
                        title,
                        color,
                        fontColor,
                        createdAt: Date.now()
                    }));
                } catch {}
                openGeminiNotebook(notebookId);
                const arrived = await waitForSelector(() => {
                    if (cancelled) return 'cancelled';
                    const m = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
                    return m && m[1] === notebookId ? true : null;
                }, 8000, 120);
                if (arrived !== true || cancelled) {
                    try { sessionStorage.removeItem(EF_PENDING_NB_FOLDER_SCAN_KEY); } catch {}
                    overlay.remove();
                    return;
                }
                await efSleep(450);
            }

            try { sessionStorage.removeItem(EF_PENDING_NB_FOLDER_SCAN_KEY); } catch {}

            barEl.style.width = '45%';
            statusEl.innerHTML = efHtml(`Scanning all conversations inside <strong>"${escapeHtml(title)}"</strong>...`);

            const scannedChats = await scanAllChatsOnActiveNotebookPage({
                isCancelled: () => cancelled,
                onProgress: (count) => {
                    barEl.style.width = `${Math.min(90, 45 + count * 2)}%`;
                    statusEl.innerHTML = efHtml(`Scanning <strong>"${escapeHtml(title)}"</strong>... Found <strong>${count}</strong> conversation(s).`);
                }
            });

            if (cancelled) {
                overlay.remove();
                showTemporaryMessage('Notebook folder scan cancelled.');
                return;
            }

            const resolvedTitle = getSidebarNotebooks().find((n) => n.notebookId === notebookId)?.title ||
                getActiveNotebookPageTitle() ||
                title ||
                `Notebook ${notebookId.slice(0, 6)}`;

            clearNotebookFolderDismissed(notebookId);
            let folder = findFolderByNotebookId(notebookId);
            let createdNew = false;

            if (!folder) {
                const sameNameUnlinked = folders.find((f) => f && !f.notebookId && String(f.name || '').trim().toLowerCase() === resolvedTitle.trim().toLowerCase());
                if (sameNameUnlinked) {
                    folder = sameNameUnlinked;
                    folder.notebookId = notebookId;
                    folder.lastSyncedNotebookTitle = resolvedTitle;
                    folder.gemId = null;
                } else {
                    folder = {
                        id: `notebook_${notebookId}`,
                        name: resolvedTitle,
                        notebookId,
                        lastSyncedNotebookTitle: resolvedTitle,
                        color: color || '#4285f4',
                        fontColor: fontColor || getDefaultFolderFontColor(),
                        conversations: [],
                        subfolders: [],
                        sortOption: DEFAULT_SORT_OPTION,
                        ignoredConversations: [],
                        updatedAt: Date.now()
                    };
                    folders.push(folder);
                    if (folderStates[folder.id] === undefined) folderStates[folder.id] = false;
                    createdNew = true;
                }
            }

            folder.name = resolvedTitle;
            folder.lastSyncedNotebookTitle = resolvedTitle;
            folder.color = color || folder.color || '#4285f4';
            folder.fontColor = fontColor || folder.fontColor || getDefaultFolderFontColor();
            folder.updatedAt = Date.now();

            let addedCount = 0;
            scannedChats.forEach((chat) => {
                if (upsertConversationIntoNotebookFolder(folder, chat, null, { respectIgnored: false, source: 'notebook-folder-scan' })) {
                    addedCount += 1;
                }
            });

            const totalInFolder = (folder.conversations || []).length +
                (folder.subfolders || []).reduce((sum, sf) => sum + ((sf && sf.conversations) ? sf.conversations.length : 0), 0);

            saveFolders();
            updateFolderDisplay();
            cleanupVestigialButtons();

            barEl.style.width = '100%';
            statusEl.innerHTML = efHtml(`
                <div style="color:#34a853;font-weight:600;margin-bottom:6px;">✓ ${createdNew ? 'Created' : 'Updated'} Notebook Folder "${escapeHtml(resolvedTitle)}"!</div>
                <div>Scanned <strong>${scannedChats.length}</strong> conversation(s) from this Notebook (${addedCount} newly added, <strong>${totalInFolder}</strong> total in folder).</div>
            `);
            actionsEl.innerHTML = efHtml(`<button id="ef-nb-scan-done" style="background:#4285f4;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:600;">Done</button>`);
            actionsEl.querySelector('#ef-nb-scan-done').onclick = () => {
                overlay.remove();
                showTemporaryMessage(`✅ ${createdNew ? 'Created' : 'Updated'} "${resolvedTitle}" with ${totalInFolder} conversation(s).`);
            };
        } catch (err) {
            console.error('[Easy Folders] Create Folder from Notebook failed:', err);
            statusEl.textContent = 'Could not finish scanning this Notebook. Please try again.';
            actionsEl.innerHTML = efHtml(`<button id="ef-nb-scan-done" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Close</button>`);
            actionsEl.querySelector('#ef-nb-scan-done').onclick = () => overlay.remove();
        } finally {
            efNotebookFolderScanInProgress = false;
        }
    }

    function resumePendingNotebookFolderScanIfAny() {
        if (!foldersLoaded || !isPro() || efNotebookFolderScanInProgress) return;
        let raw = null;
        try { raw = sessionStorage.getItem(EF_PENDING_NB_FOLDER_SCAN_KEY); } catch { return; }
        if (!raw) return;
        let pending = null;
        try { pending = JSON.parse(raw); } catch {
            try { sessionStorage.removeItem(EF_PENDING_NB_FOLDER_SCAN_KEY); } catch {}
            return;
        }
        if (!pending || !pending.notebookId || (Date.now() - (pending.createdAt || 0)) > 60000) {
            try { sessionStorage.removeItem(EF_PENDING_NB_FOLDER_SCAN_KEY); } catch {}
            return;
        }
        const curMatch = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
        if (!curMatch || curMatch[1] !== pending.notebookId) return;
        try { sessionStorage.removeItem(EF_PENDING_NB_FOLDER_SCAN_KEY); } catch {}
        void runCreateFolderFromNotebookFlow(pending);
    }

    function showCreateFolderFromNotebookModal(notebookId, notebookTitle) {
        if (!isPro()) {
            showProAccountModal();
            return;
        }
        if (!notebookId) return;

        document.querySelectorAll('.easy-folders-modal').forEach((m) => m.remove());
        const existingLinked = findFolderByNotebookId(notebookId);
        const modalPalette = getModalPalette();
        const defaultFontColor = getDefaultFolderFontColor();
        const initialColor = existingLinked?.color || '#4285f4';
        const initialFontColor = existingLinked?.fontColor || (initialColor === '#fbbc04' ? '#000000' : '#ffffff');
        const cleanTitle = String(notebookTitle || existingLinked?.name || 'Notebook').trim();

        const swatches = [
            { bg: '#4285f4', fg: '#ffffff', name: 'Blue' },
            { bg: '#c9a62c', fg: '#000000', name: 'Gold' },
            { bg: '#34a853', fg: '#ffffff', name: 'Green' },
            { bg: '#ea4335', fg: '#ffffff', name: 'Red' },
            { bg: '#9334e6', fg: '#ffffff', name: 'Purple' },
            { bg: '#e52592', fg: '#ffffff', name: 'Pink' },
            { bg: '#7da1b8', fg: '#000000', name: 'Slate' },
            { bg: '#fa7b17', fg: '#000000', name: 'Orange' }
        ];

        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};display:flex;align-items:center;justify-content:center;padding:16px;`;
        modal.innerHTML = efHtml(`
            <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:24px;border-radius:14px;min-width:340px;max-width:440px;width:92%;display:flex;flex-direction:column;gap:16px;">
                <div style="font-family:'Google Sans',sans-serif;font-size:1.2em;font-weight:600;">Create Notebook Folder</div>
                <div id="ef-nb-folder-preview" style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-radius:8px;background:${escapeHtml(initialColor)};color:${escapeHtml(initialFontColor)};font-weight:600;">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(cleanTitle)}</span>
                    <span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:4px;background:#0b192f;border:1px solid rgba(138,180,248,0.55);color:#8ab4f8;flex-shrink:0;">${icons.notebookFolder}</span>
                </div>
                <div data-easy-modal-subtext="true" style="font-size:0.88em;line-height:1.4;">
                    Choose your folder colors below. Easy Folders will create the linked folder and scan all conversations in <strong>"${escapeHtml(cleanTitle)}"</strong>.
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                    ${swatches.map((s) => `<button type="button" class="ef-nb-color-swatch" data-bg="${s.bg}" data-fg="${s.fg}" title="${s.name}" style="width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,0.45);background:${s.bg};cursor:pointer;padding:0;"></button>`).join('')}
                </div>
                <div style="display:flex;justify-content:center;gap:20px;align-items:center;flex-wrap:wrap;">
                    <label data-easy-modal-label="true" style="display:flex;align-items:center;gap:8px;font-size:0.92em;color:${modalPalette.labelColor};">
                        Folder Color:
                        <input id="ef-nb-create-color" type="color" value="${escapeHtml(initialColor)}" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />
                    </label>
                    <label data-easy-modal-label="true" style="display:flex;align-items:center;gap:8px;font-size:0.92em;color:${modalPalette.labelColor};">
                        Font Color:
                        <input id="ef-nb-create-font-color" type="color" value="${escapeHtml(initialFontColor)}" style="width:32px;height:32px;border:none;background:none;cursor:pointer;" />
                    </label>
                </div>
                <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:4px;">
                    <button id="ef-nb-create-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Cancel</button>
                    <button id="ef-nb-create-confirm" style="background:#4285f4;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:600;">Create Notebook Folder</button>
                </div>
            </div>
        `);

        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        const previewEl = modal.querySelector('#ef-nb-folder-preview');
        const colorInput = modal.querySelector('#ef-nb-create-color');
        const fontInput = modal.querySelector('#ef-nb-create-font-color');
        const updatePreview = () => {
            previewEl.style.background = colorInput.value;
            previewEl.style.color = fontInput.value;
        };
        colorInput.addEventListener('input', updatePreview);
        fontInput.addEventListener('input', updatePreview);
        modal.querySelectorAll('.ef-nb-color-swatch').forEach((sw) => {
            sw.addEventListener('click', () => {
                colorInput.value = sw.dataset.bg;
                fontInput.value = sw.dataset.fg;
                updatePreview();
            });
        });

        modal.querySelector('#ef-nb-create-cancel').onclick = () => modal.remove();
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
        modal.querySelector('#ef-nb-create-confirm').onclick = () => {
            void runCreateFolderFromNotebookFlow({
                notebookId,
                title: cleanTitle,
                color: colorInput.value,
                fontColor: fontInput.value || defaultFontColor,
                existingOverlay: modal
            });
        };
    }

    function extractConvIdFromNotebookRow(row) {
        if (!row) return null;
        const projectRow = row.closest('project-chat-row') || row;
        const link = projectRow.querySelector('a[href*="/app/"], a[href*="/c/"]');
        if (link) {
            const fromHref = extractConversationId(link.getAttribute('href') || link.href || '');
            if (fromHref) return fromHref;
        }
        const jslogSources = [
            row.getAttribute('jslog') || '',
            projectRow.getAttribute('jslog') || '',
            projectRow.querySelector('[jslog*="c_"]')?.getAttribute('jslog') || '',
            projectRow.querySelector('[matbadgeposition="after"]')?.getAttribute('jslog') || ''
        ];
        for (const raw of jslogSources) {
            if (!raw) continue;
            const m = raw.match(/c_([a-f0-9]{8,})/i) || raw.match(/([a-f0-9]{16})/i);
            if (m) return m[1] || m[0];
        }
        const ngId = extractConversationIdFromAngularFallback(row);
        if (ngId) return ngId;
        return null;
    }

    function getActiveNotebookPageChatIndex(expectedNotebookId = null) {
        const nbMatch = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
        if (!nbMatch) return null;
        if (expectedNotebookId && nbMatch[1] !== expectedNotebookId) return null;
        const ids = new Set();
        const titles = new Set();
        const rows = Array.from(document.querySelectorAll('project-chat-row .project-chat-row-content'));
        rows.forEach((row) => {
            const cid = extractConvIdFromNotebookRow(row);
            if (cid) ids.add(String(cid).replace(/^c_/i, '').toLowerCase());
            const titleEl = row.querySelector('.chat-title');
            const normTitle = normalizeRowTitleText(titleEl ? titleEl.textContent : '');
            if (normTitle) titles.add(normTitle);
        });
        return { notebookId: nbMatch[1], ids, titles, rowCount: rows.length };
    }

    function isConversationOnNotebookPage(pageIndex, conv) {
        if (!pageIndex || !conv) return false;
        const cid = resolveTransferConvId(conv);
        if (cid && pageIndex.ids.has(String(cid).replace(/^c_/i, '').toLowerCase())) return true;
        const normTitle = normalizeRowTitleText(conv.original_title || conv.title || '');
        if (normTitle && pageIndex.titles.has(normTitle)) return true;
        return false;
    }

    function syncCurrentNotebookPageChats() {
        cleanupLegacySidebarNotebookUi();
        if (!foldersLoaded || !isPro() || efNotebookFolderScanInProgress) return;

        const notebookUrlMatch = window.location.pathname.match(/\/notebook\/([^\/\?#]+)/);
        if (!notebookUrlMatch) return;
        const notebookId = notebookUrlMatch[1];

        const nbInfo = getSidebarNotebooks().find((n) => n.notebookId === notebookId);
        const nbTitle = nbInfo?.title || getActiveNotebookPageTitle() || null;
        let folder = findFolderByNotebookId(notebookId);
        let changed = false;

        if (!folder && nbTitle && !efDismissedNotebookIds.has(notebookId)) {
            folder = ensureLinkedNotebookFolder(notebookId, nbTitle);
            if (folder) changed = true;
        }

        const rows = Array.from(document.querySelectorAll('project-chat-row .project-chat-row-content'));

        // Auto-heal: if an unlinked folder's chats are ALREADY present on this /notebook/<id> page
        // (e.g. after Convert to Notebook moved all chats), link that folder automatically while preserving colors/subfolders.
        if (!folder && rows.length > 0) {
            const pageIndex = getActiveNotebookPageChatIndex(notebookId);
            const cleanNbTitle = nbTitle ? nbTitle.trim() : '';
            let healCandidate = null;

            if (cleanNbTitle) {
                const sameNameUnlinked = folders.find((f) => f && !f.notebookId && String(f.name || '').trim().toLowerCase() === cleanNbTitle.toLowerCase());
                if (sameNameUnlinked) {
                    const folderConvs = [
                        ...(sameNameUnlinked.conversations || []),
                        ...(sameNameUnlinked.subfolders || []).flatMap((sf) => (sf && sf.conversations) || [])
                    ].filter(Boolean);
                    const matchedOnPage = folderConvs.filter((c) => isConversationOnNotebookPage(pageIndex, c)).length;
                    if (folderConvs.length > 0 && matchedOnPage >= 1) {
                        healCandidate = sameNameUnlinked;
                    }
                }
            }

            // Fallback when Notebook title wasn't scraped from sidebar/header: match uniquely by chat overlap
            if (!healCandidate) {
                const scored = [];
                for (const f of folders) {
                    if (!f || f.notebookId) continue;
                    const folderConvs = [
                        ...(f.conversations || []),
                        ...(f.subfolders || []).flatMap((sf) => (sf && sf.conversations) || [])
                    ].filter(Boolean);
                    if (folderConvs.length === 0) continue;
                    const matchedOnPage = folderConvs.filter((c) => isConversationOnNotebookPage(pageIndex, c)).length;
                    const threshold = Math.min(3, folderConvs.length);
                    if (matchedOnPage >= threshold || (matchedOnPage > 0 && matchedOnPage === folderConvs.length)) {
                        scored.push({ folder: f, matchedOnPage, ratio: matchedOnPage / folderConvs.length });
                    }
                }
                scored.sort((a, b) => (b.matchedOnPage - a.matchedOnPage) || (b.ratio - a.ratio));
                if (scored.length === 1 || (scored.length > 1 && scored[0].matchedOnPage > scored[1].matchedOnPage)) {
                    healCandidate = scored[0].folder;
                }
            }

            if (healCandidate) {
                clearNotebookFolderDismissed(notebookId);
                healCandidate.notebookId = notebookId;
                healCandidate.lastSyncedNotebookTitle = cleanNbTitle || healCandidate.name;
                healCandidate.gemId = null;
                healCandidate.updatedAt = Date.now();
                folder = healCandidate;
                changed = true;
            }
        }
        if (!folder) return;

        rows.forEach((row) => {
            const titleEl = row.querySelector('.chat-title');
            if (!titleEl) return;
            const title = titleEl.textContent.replace(/\s+/g, ' ').trim();
            if (!title) return;

            let convId = extractConvIdFromNotebookRow(row);
            if (!convId) {
                const syntheticStr = title + '_' + notebookId;
                let hash = 0;
                for (let i = 0; i < syntheticStr.length; i++) {
                    hash = ((hash << 5) - hash) + syntheticStr.charCodeAt(i);
                    hash |= 0;
                }
                convId = 'sync_' + Math.abs(hash).toString(16);
            }

            if (upsertConversationIntoNotebookFolder(folder, { id: convId, title, original_title: title }, null, { respectIgnored: true, source: 'notebook-page-sync' })) {
                changed = true;
            }
        });

        if (changed) {
            saveFolders();
            updateFolderDisplay();
            cleanupVestigialButtons();
        }
    }

    function injectPlusButtonsToNotebookPage() {
        // v2.1.0: No manual '+' buttons on Notebook pages; chats auto-sync into the linked Notebook Easy Folder.
        syncCurrentNotebookPageChats();
    }

    function initiateNotebookConversationDeletion(notebookId, title, convId, originalTitle) {
        const targetSuffix = '/notebook/' + notebookId;
        const targetUrl = getGeminiAccountPrefix() + targetSuffix;
        if (!window.location.pathname.endsWith(targetSuffix)) {
            chrome.runtime.sendMessage({ type: 'queueNotebookDelete', notebookId, title, convId, originalTitle }, result => {
                if (!chrome.runtime.lastError && result?.ok) window.location.href = targetUrl;
                else showTemporaryMessage('Open the Notebook and try deleting the conversation again.');
            });
            return;
        }
        executeNotebookDeleteMacro(notebookId, title, convId, originalTitle);
    }

    function executeNotebookDeleteMacro(notebookId, title, convId, originalTitle, attempts = 0) {
        console.log('[Easy Folders] Executing native notebook delete macro for:', title, 'Attempt:', attempts);

        const cleanTargetId = convId ? String(convId).replace(/^c_/i, '').toLowerCase() : '';
        const targetTitleNorm = normalizeRowTitleText(originalTitle || title);
        if (window.location.pathname.split('/notebook/')[1]?.split('/')[0] !== notebookId) return;
        const rows = Array.from(document.querySelectorAll('project-chat-row'));
        let matchingRows = [];
        if (cleanTargetId && !isSyntheticNotebookConvId(cleanTargetId)) {
            matchingRows = rows.filter(row =>
                extractConvIdFromNotebookRow(row.querySelector('.project-chat-row-content') || row)?.toLowerCase() === cleanTargetId
            );
        }
        // Gemini /notebook/<id> rows often omit /app/<id> links/jslog; fall back to an exact unique title match
        if (matchingRows.length === 0 && targetTitleNorm) {
            matchingRows = rows.filter(row =>
                normalizeRowTitleText(row.querySelector('.chat-title')?.textContent || '') === targetTitleNorm
            );
        }
        const targetRow = matchingRows.length === 1 ? matchingRows[0] : null;
        const menuBtn = targetRow && (
            targetRow.querySelector('button mat-icon[data-mat-icon-name="more_vert"], button mat-icon[fonticon="more_vert"]')?.closest('button') ||
            targetRow.querySelector('button[data-test-id="actions-menu-button"], button[aria-haspopup="menu"], gem-icon-button[gemmenutrigger] button, button[aria-label*="menu" i], button[aria-label*="More" i], button[aria-label*="options" i], button[aria-label*="actions" i], button[mat-icon-button]')
        );

        if (!menuBtn) {
            if (attempts < 12) {
                setTimeout(() => executeNotebookDeleteMacro(notebookId, title, convId, originalTitle, attempts + 1), 500);
            } else {
                console.error('[Easy Folders] Could not find menu button on native row after 12 attempts');
                showTemporaryMessage(`❌ Could not locate "${title}" in Gemini Notebook to delete natively.`);
            }
            return;
        }

        menuBtn.click();
        efLastClickedNotebookRowChat = {
            notebookId,
            title: originalTitle || title,
            convId: (cleanTargetId && !isSyntheticNotebookConvId(cleanTargetId)) ? cleanTargetId : extractConvIdFromNotebookRow(targetRow.querySelector('.project-chat-row-content') || targetRow),
            row: targetRow,
            clickedAt: Date.now()
        };

        setTimeout(() => {
            const menuItems = Array.from(document.querySelectorAll('.cdk-overlay-container [role="menuitem"], .mat-mdc-menu-item, [mat-menu-item]'));
            let deleteItem = menuItems.find((item) => /\bdelete\b|\bremove\b/i.test((item.textContent || '').trim())) || null;

            if (deleteItem) {
                deleteItem.click();
                // Gemini presents its own final confirmation to the user.
            } else {
                showTemporaryMessage(`❌ Could not find native delete option for "${title}".`);
                document.querySelector('.cdk-overlay-backdrop')?.click();
            }
        }, 450);
    }

    function extractConversationIdFromAngularFallback(el) {
        let curr = el;
        while (curr && curr !== document.body) {
            if (curr.__ngContext__) {
                const ctx = curr.__ngContext__;
                for (let i = 0; i < ctx.length; i++) {
                    const item = ctx[i];
                    if (item && typeof item === 'object') {
                        const keys = Object.keys(item);
                        for (let k of keys) {
                            const val = item[k];
                            if (typeof val === 'string' && (val.startsWith('c_') || /^[a-f0-9]{16}$/i.test(val))) {
                                return val.replace(/^c_/, '');
                            }
                        }
                    }
                }
            }
            curr = curr.parentElement;
        }
        return null;
    }

    // --- PHASE 4: CONVERT FOLDER TO NOTEBOOK & NATIVE MOVE MACROS ---

    function efSleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function getCleanSidebarNotebookTitle(navItem) {
        if (!navItem) return '';
        const linkNode = navItem.querySelector('a[href*="/notebook/"]') || navItem.querySelector('a');
        if (!linkNode) return '';
        const clone = linkNode.cloneNode(true);
        clone.querySelectorAll('mat-icon, .easy-folders-notebook-chevron, .ef-notebook-total-count, button').forEach((n) => n.remove());
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function getSidebarNotebooks() {
        const seen = new Set();
        const out = [];
        const links = document.querySelectorAll('gem-nav-list-item a[href*="/notebook/"]');
        links.forEach((linkNode) => {
            if (isInsideEasyFolders(linkNode)) return;
            const href = linkNode.getAttribute('href') || linkNode.href || '';
            const m = href.match(/\/notebook\/([^\/\?#]+)/);
            if (!m) return;
            const notebookId = m[1];
            if (seen.has(notebookId)) return;
            seen.add(notebookId);
            const navItem = linkNode.closest('gem-nav-list-item');
            const title = getCleanSidebarNotebookTitle(navItem);
            if (title) {
                out.push({ notebookId, title, navItem, linkNode });
            }
        });
        return out;
    }

    function upsertConversationIntoLocalNotebook(notebookId, convObj, subfolderName = null) {
        if (!notebookId || !convObj) return;
        const linkedFolder = findFolderByNotebookId(notebookId);
        if (linkedFolder) {
            upsertConversationIntoNotebookFolder(linkedFolder, convObj, subfolderName);
            saveFolders();
            updateFolderDisplay();
            cleanupVestigialButtons();
        }
    }

    function maybeAutoMoveConvToNativeNotebook(targetFolder, conv, sourceFolder = null, subfolderName = null) {
        if (!targetFolder || !targetFolder.notebookId) return;
        const label = conv?.title || 'conversation';
        const destLabel = subfolderName ? `${targetFolder.name} > ${subfolderName}` : targetFolder.name;
        if (!isPro()) {
            showTemporaryMessage(`✅ Added "${label}" to "${destLabel}".`);
            return;
        }
        const convId = resolveTransferConvId(conv);
        if (!convId || isSyntheticNotebookConvId(convId)) {
            showTemporaryMessage(`✅ Added "${label}" to "${destLabel}".`);
            return;
        }
        showTemporaryMessage(`Moving "${label}" into Notebook "${targetFolder.name}"...`);
        transferSingleConversationToNativeNotebook({ id: convId, url: conv.url, title: label }, targetFolder.name, targetFolder.notebookId)
            .then((res) => {
                if (res && res.ok) {
                    showTemporaryMessage(`✅ Moved "${label}" into Notebook "${destLabel}".`);
                } else {
                    showTemporaryMessage(`✅ Added "${label}" to "${destLabel}" (native move skipped: ${res?.reason || 'not in Recents'}).`);
                }
            })
            .catch(() => {
                showTemporaryMessage(`✅ Added "${label}" to "${destLabel}".`);
            });
    }

    function resolveTransferConvId(conv) {
        if (!conv) return null;
        const raw = conv.gemConversationId || conv.id || getConversationIdFromConv(conv) || extractConversationId(conv.url || '');
        return raw ? String(raw).replace(/^c_/i, '').trim() : null;
    }

    function normalizeRowTitleText(text) {
        return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function getAllNativeRecentConversationRows() {
        const listRoot = document.querySelector('conversations-list, [data-test-id="all-conversations"], .chat-history-list, .chat-history');
        const scope = listRoot || document;
        const rows = new Set();
        scope.querySelectorAll('gem-nav-list-item[data-test-id="conversation"], gem-nav-list-item[data-conversation-id], recent-chat-list-item, [data-test-id="conversation"]').forEach((el) => {
            if (!isInsideEasyFolders(el) && !el.closest('.easy-folders-container, .easy-folders-modal')) {
                rows.add(el);
            }
        });
        return Array.from(rows);
    }

    function findSidebarConversationRowById(convId, convTitle = '') {
        const cleanId = convId ? String(convId).replace(/^c_/i, '').trim() : '';
        const lowerId = cleanId.toLowerCase();

        if (cleanId && !isSyntheticNotebookConvId(cleanId)) {
            const direct = document.querySelector(`gem-nav-list-item[data-test-id="conversation"][data-conversation-id="c_${cleanId}"]`)
                || document.querySelector(`gem-nav-list-item[data-conversation-id="c_${cleanId}"]`)
                || document.querySelector(`gem-nav-list-item[data-conversation-id="${cleanId}"]`);
            if (direct && !isInsideEasyFolders(direct)) return direct;

            const listRoot = document.querySelector('conversations-list, [data-test-id="all-conversations"], .chat-history-list, .chat-history') || document;
            const link = listRoot.querySelector(`a[href*="/app/${cleanId}"], a[href*="/c/${cleanId}"], a[href*="/gem/"][href*="${cleanId}"]`);
            if (link && !isInsideEasyFolders(link)) {
                return link.closest('gem-nav-list-item, recent-chat-list-item, [data-test-id="conversation"], [role="button"]') || link.parentElement;
            }

            const jslogNode = listRoot.querySelector(`[jslog*="c_${cleanId}"], [jslog*="${cleanId}"]`);
            if (jslogNode && !isInsideEasyFolders(jslogNode)) {
                return jslogNode.closest('gem-nav-list-item, recent-chat-list-item, [data-test-id="conversation"], [role="button"]') || jslogNode;
            }

            const rows = getAllNativeRecentConversationRows();
            for (const row of rows) {
                const attrId = (row.getAttribute('data-conversation-id') || '').replace(/^c_/i, '').toLowerCase();
                if (attrId && attrId === lowerId) return row;
                if (typeof extractConversationIdentityFromElement === 'function') {
                    const ident = extractConversationIdentityFromElement(row);
                    if (ident && ident.normalizedConversationId && ident.normalizedConversationId.replace(/^c_/i, '') === lowerId) {
                        return row;
                    }
                }
            }
            return null;
        }

        const targetTitleNorm = normalizeRowTitleText(convTitle);
        if (targetTitleNorm && targetTitleNorm.length >= 3) {
            const rows = getAllNativeRecentConversationRows();
            const titleMatches = [];
            for (const row of rows) {
                const rowText = normalizeRowTitleText(
                    (typeof extractConversationTitle === 'function' ? extractConversationTitle(row) : '') || row.textContent
                );
                if (rowText === targetTitleNorm) {
                    titleMatches.push(row);
                }
            }
            if (titleMatches.length === 1) {
                return titleMatches[0];
            }
        }

        return null;
    }

    function collectSidebarScrollContainersForTransfer() {
        const targets = new Set();
        const tryAdd = (el) => {
            if (!el || isInsideEasyFolders(el) || el.closest?.('.easy-folders-container, .easy-folders-modal')) return;
            if ((el.scrollHeight || 0) - (el.clientHeight || 0) <= 12) return;
            const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
            if (!rect || rect.width <= 0 || rect.height <= 0) return;
            const leftLimit = Math.min(560, Math.max(360, (window.innerWidth || 1200) * 0.48));
            if (rect.left < leftLimit && rect.right > 0) {
                targets.add(el);
            }
        };

        if (typeof getPrimaryRecentScrollContainer === 'function') {
            tryAdd(getPrimaryRecentScrollContainer());
        }

        const anchors = document.querySelectorAll('conversations-list, [data-test-id="all-conversations"], .chat-history-list, .chat-history, infinite-scroller, bard-sidenav, side-navigation-content');
        anchors.forEach((anchor) => {
            let node = anchor;
            let depth = 0;
            while (node && depth < 16) {
                tryAdd(node);
                node = node.parentElement || (node.getRootNode && node.getRootNode().host) || null;
                depth += 1;
            }
            anchor.querySelectorAll?.('*').forEach((child) => tryAdd(child));
        });

        return Array.from(targets).sort((a, b) => ((b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight)));
    }

    async function preloadRecentRowsForTransfer(queue, { isCancelled, onProgress }) {
        const countFound = () => {
            let found = 0;
            for (const item of queue) {
                const cid = resolveTransferConvId(item.conv);
                if (findSidebarConversationRowById(cid, item.conv.title)) found += 1;
            }
            return found;
        };

        let foundNow = countFound();
        if (foundNow >= queue.length) {
            return { found: foundNow, totalLoaded: getAllNativeRecentConversationRows().length, reachedBottom: false };
        }

        const savedScrolls = new Map();
        let lastRowCount = getAllNativeRecentConversationRows().length;
        let stablePasses = 0;
        const maxPasses = 180;

        for (let pass = 0; pass < maxPasses; pass++) {
            if (isCancelled()) break;

            if (typeof clickVisibleShowMoreButtons === 'function') {
                clickVisibleShowMoreButtons(document, true);
            }

            const scrollers = collectSidebarScrollContainersForTransfer();
            let moved = false;
            for (const scroller of scrollers) {
                if (!savedScrolls.has(scroller)) {
                    savedScrolls.set(scroller, scroller.scrollTop || 0);
                }
                const beforeTop = scroller.scrollTop || 0;
                const beforeHeight = scroller.scrollHeight || 0;
                const step = Math.max(900, Math.round((scroller.clientHeight || 600) * 0.95));
                const maxTop = Math.max(0, beforeHeight - (scroller.clientHeight || 0));
                scroller.scrollTop = Math.min(beforeTop + step, maxTop);
                try { scroller.dispatchEvent(new Event('scroll', { bubbles: true })); } catch {}
                try { scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: step, bubbles: true, cancelable: true })); } catch {}
                if ((scroller.scrollTop || 0) !== beforeTop || (scroller.scrollHeight || 0) !== beforeHeight) {
                    moved = true;
                }
            }

            await efSleep(420);
            if (isCancelled()) break;

            const currentRowCount = getAllNativeRecentConversationRows().length;
            foundNow = countFound();
            if (onProgress) {
                onProgress({ found: foundNow, total: queue.length, loadedRows: currentRowCount, pass });
            }

            if (foundNow >= queue.length) {
                break;
            }

            if (currentRowCount > lastRowCount) {
                lastRowCount = currentRowCount;
                stablePasses = 0;
            } else {
                stablePasses += 1;
                const anyCanScroll = scrollers.some((s) => Math.max(0, (s.scrollHeight || 0) - (s.clientHeight || 0)) - (s.scrollTop || 0) > 16);
                if (stablePasses >= 6 && (!anyCanScroll || !moved)) {
                    break;
                }
            }
        }

        return {
            found: countFound(),
            totalLoaded: getAllNativeRecentConversationRows().length,
            reachedBottom: stablePasses >= 6,
            restoreScrolls: () => {
                savedScrolls.forEach((origTop, el) => {
                    try { el.scrollTop = origTop; } catch {}
                });
            }
        };
    }

    async function locateConversationRowWithScroll(convId, convTitle = '') {
        let row = findSidebarConversationRowById(convId, convTitle);
        if (row) return row;

        const scrollers = collectSidebarScrollContainersForTransfer();
        for (let step = 0; step < 12; step++) {
            for (const scroller of scrollers) {
                const maxTop = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
                scroller.scrollTop = Math.min((scroller.scrollTop || 0) + 900, maxTop);
                try { scroller.dispatchEvent(new Event('scroll', { bubbles: true })); } catch {}
            }
            await efSleep(350);
            row = findSidebarConversationRowById(convId, convTitle);
            if (row) return row;
        }
        return null;
    }

    function findMenuButtonInConversationRow(row) {
        if (!row) return null;
        const iconBtn = row.querySelector('button mat-icon[data-mat-icon-name="more_vert"], button mat-icon[fonticon="more_vert"]')?.closest('button');
        if (iconBtn && !iconBtn.closest('.easy-folders-container')) return iconBtn;

        const selectors = [
            'button[data-test-id="actions-menu-button"]',
            'button[aria-label*="actions" i]',
            'button[aria-haspopup="menu"]',
            'button[aria-label*="More" i]',
            'button[aria-label*="menu" i]',
            'button[data-test-id*="more"]',
            'button[mat-icon-button]'
        ];
        for (const sel of selectors) {
            const btn = row.querySelector(sel);
            if (btn && !btn.closest('.easy-folders-container') && !btn.classList.contains('easy-folders-plus-btn')) return btn;
        }
        const siblingContainer = row.parentElement;
        if (siblingContainer && !siblingContainer.matches?.('mat-nav-list, conversations-list')) {
            for (const sel of selectors) {
                const btn = siblingContainer.querySelector(sel);
                if (btn && !btn.closest('.easy-folders-container') && !btn.classList.contains('easy-folders-plus-btn')) return btn;
            }
        }
        return null;
    }

    async function waitForSelector(fn, timeoutMs = 2500, intervalMs = 80) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const hit = fn();
            if (hit) return hit;
            await efSleep(intervalMs);
        }
        return null;
    }

    function dismissGeminiOverlays() {
        const closeBtn = document.querySelector('move-to-project-dialog button[mat-dialog-close], mat-dialog-container button[aria-label="Close dialog"]');
        if (closeBtn) {
            closeBtn.click();
            return;
        }
        const backdrop = document.querySelector('.cdk-overlay-backdrop');
        if (backdrop) {
            backdrop.click();
        }
    }

    async function transferSingleConversationToNativeNotebook(conv, targetNotebookTitle, targetNotebookId = null, options = {}) {
        const convId = resolveTransferConvId(conv);
        if (!convId) {
            return { ok: false, reason: 'missing-conversation-id' };
        }

        const row = options.skipScroll
            ? findSidebarConversationRowById(convId, conv.title)
            : await locateConversationRowWithScroll(convId, conv.title);
        if (!row) {
            // If not in Recents, check if it is already visible on the active /notebook/<id> page
            if (targetNotebookId) {
                const pageIndex = getActiveNotebookPageChatIndex(targetNotebookId);
                if (pageIndex && isConversationOnNotebookPage(pageIndex, conv)) {
                    return { ok: true, status: 'already-in-notebook' };
                }
                const linkedFolder = findFolderByNotebookId(targetNotebookId);
                if (linkedFolder && folderContainsConversation(linkedFolder, conv)) {
                    return { ok: true, status: 'already-in-notebook' };
                }
            }
            if (targetNotebookId && notebooksMapping[targetNotebookId]) {
                const nb = notebooksMapping[targetNotebookId];
                const inRoot = (nb.conversations || []).some((c) => c.id === convId);
                const inSub = (nb.subfolders || []).some((s) => (s.conversations || []).some((c) => c.id === convId));
                if (inRoot || inSub) {
                    return { ok: true, status: 'already-in-notebook' };
                }
            }
            return { ok: false, reason: 'not-found-in-recents' };
        }

        row.scrollIntoView({ block: 'center' });
        row.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
        row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

        const menuBtn = await waitForSelector(() => findMenuButtonInConversationRow(row), 1200, 60);
        if (!menuBtn) {
            return { ok: false, reason: 'row-menu-button-not-found' };
        }

        menuBtn.click();

        const moveMenuItem = await waitForSelector(() => {
            const items = Array.from(document.querySelectorAll('.cdk-overlay-container [role="menuitem"], .cdk-overlay-container .mat-mdc-menu-item, [mat-menu-item]'));
            return items.find((el) => /move chat|add to notebook|move to notebook|move to project/i.test((el.textContent || '').trim())) || null;
        }, 2500, 75);

        if (!moveMenuItem) {
            dismissGeminiOverlays();
            return { ok: false, reason: 'move-to-notebook-menu-item-not-found' };
        }

        moveMenuItem.click();

        const matchingOption = await waitForSelector(() => {
            const dialog = document.querySelector('move-to-project-dialog');
            if (!dialog) return null;
            const optionsList = Array.from(dialog.querySelectorAll('mat-list-option[role="option"]'));
            if (optionsList.length === 0) return null;
            for (const opt of optionsList) {
                const labelEl = opt.querySelector('.option-content .gds-label-l, .gds-label-l');
                const optTitle = (labelEl ? labelEl.textContent : opt.textContent || '').replace(/\s+/g, ' ').trim();
                if (optTitle === targetNotebookTitle) {
                    return opt;
                }
            }
            return null;
        }, 3000, 80);

        if (!matchingOption) {
            dismissGeminiOverlays();
            await efSleep(200);
            return { ok: false, reason: 'notebook-option-not-found-in-dialog' };
        }

        const dialog = matchingOption.closest('move-to-project-dialog');
        const previousSnack = document.querySelector('.mat-mdc-snack-bar-container');
        const previousMessage = previousSnack?.textContent || '';
        const clickedAt = Date.now();
        matchingOption.click();

        let sawError = false;
        const confirmed = await waitForSelector(() => {
            const snack = document.querySelector('.mat-mdc-snack-bar-container');
            const snackText = (snack?.textContent || '').trim();
            const snackChanged = Boolean(snack && (snack !== previousSnack || snackText !== previousMessage.trim()));
            if (snack && /failed|couldn.?t|could not|unable to|not (?:added|moved)/i.test(snackText)) {
                sawError = true;
                return 'error';
            }
            if (snackChanged && /added|moved/i.test(snackText)) {
                return 'snack';
            }
            const dialogClosed = !document.querySelector('move-to-project-dialog') || (dialog && !dialog.isConnected);
            const rowGoneFromRecents = !row.isConnected || !findSidebarConversationRowById(convId, conv.title);
            if (dialogClosed && rowGoneFromRecents) {
                return 'row-moved';
            }
            // Gemini frequently reuses the same snackbar container/text when moving consecutive chats to the same Notebook
            if (dialogClosed && (Date.now() - clickedAt) >= 1200) {
                return 'dialog-closed';
            }
            return null;
        }, 4500, 90);

        if (!confirmed || sawError || confirmed === 'error') {
            dismissGeminiOverlays();
            return { ok: false, reason: sawError ? 'move-failed' : 'move-unconfirmed' };
        }

        await efSleep(250);
        return { ok: true, status: 'transferred' };
    }

    async function transferFolderToNotebook(folderId) {
        if (!isPro()) {
            showProAccountModal();
            return;
        }

        const folder = folders.find((f) => f.id === folderId);
        if (!folder) return;

        const targetTitle = String(folder.name || '').trim();
        const sidebarNotebooks = getSidebarNotebooks();
        const candidateNotebooks = [...sidebarNotebooks];
        const seenCandidateIds = new Set(candidateNotebooks.map((n) => n.notebookId));

        const dirEntries = getAllNotebooksDirectoryPageEntries();
        if (dirEntries) {
            dirEntries.forEach((title, notebookId) => {
                if (!seenCandidateIds.has(notebookId)) {
                    seenCandidateIds.add(notebookId);
                    candidateNotebooks.push({ notebookId, title });
                }
            });
        }

        const activeNbMatch = (window.location.pathname || '').match(/\/notebook\/([^\/\?#]+)/);
        if (activeNbMatch && !seenCandidateIds.has(activeNbMatch[1])) {
            const activeTitle = getActiveNotebookPageTitle();
            if (activeTitle) {
                seenCandidateIds.add(activeNbMatch[1]);
                candidateNotebooks.push({ notebookId: activeNbMatch[1], title: activeTitle });
            }
        }

        let matchedNotebook = candidateNotebooks.find((nb) => String(nb.title || '').trim() === targetTitle);
        if (!matchedNotebook) {
            const ciMatches = candidateNotebooks.filter((nb) => String(nb.title || '').trim().toLowerCase() === targetTitle.toLowerCase());
            if (ciMatches.length === 1) matchedNotebook = ciMatches[0];
        }
        if (!matchedNotebook && activeNbMatch) {
            const activeNbId = activeNbMatch[1];
            const pageIndex = getActiveNotebookPageChatIndex(activeNbId);
            const allFolderConvs = [
                ...(folder.conversations || []),
                ...(folder.subfolders || []).flatMap((sf) => (sf && sf.conversations) || [])
            ].filter(Boolean);
            const overlap = pageIndex ? allFolderConvs.filter((c) => isConversationOnNotebookPage(pageIndex, c)).length : 0;
            if (overlap >= 1 && !findFolderByNotebookId(activeNbId)) {
                matchedNotebook = { notebookId: activeNbId, title: targetTitle };
            }
        }

        const pTheme = getModalPalette();

        if (!matchedNotebook) {
            const availableHtml = sidebarNotebooks.length > 0
                ? `<div style="text-align:left;font-size:0.86em;margin-top:6px;">
                    <div data-easy-modal-subtext="true" style="margin-bottom:4px;">Available sidebar Notebooks:</div>
                    <ul style="margin:0;padding-left:18px;">${sidebarNotebooks.map((n) => `<li>${escapeHtml(n.title)}</li>`).join('')}</ul>
                   </div>`
                : `<div data-easy-modal-subtext="true" style="font-size:0.86em;">No Notebooks were detected in the Gemini sidebar. Make sure the left sidebar is expanded and you have created a Notebook named "<strong>${escapeHtml(targetTitle)}</strong>".</div>`;

            const warnOverlay = document.createElement('div');
            warnOverlay.className = 'easy-folders-modal';
            warnOverlay.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${pTheme.overlay};display:flex;align-items:center;justify-content:center;padding:16px;`;
            warnOverlay.innerHTML = efHtml(`
                <div data-easy-modal-surface="true" style="${pTheme.surface}padding:24px;border-radius:14px;min-width:320px;max-width:440px;width:92%;display:flex;flex-direction:column;gap:14px;">
                    <h3 style="margin:0;font-size:1.2em;">Create Matching Notebook First</h3>
                    <div style="font-size:0.92em;line-height:1.45;">
                        To convert <strong>"${escapeHtml(targetTitle)}"</strong> into a Notebook Easy Folder, first create a native Gemini Notebook with the exact same title <strong>"${escapeHtml(targetTitle)}"</strong>.
                    </div>
                    ${availableHtml}
                    <div style="display:flex;justify-content:flex-end;margin-top:4px;">
                        <button id="ef-nb-nomatch-ok" style="background:#4285f4;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:600;">OK</button>
                    </div>
                </div>
            `);
            document.body.appendChild(warnOverlay);
            applyModalSurfaceTheme(warnOverlay);
            warnOverlay.querySelector('#ef-nb-nomatch-ok').onclick = () => warnOverlay.remove();
            warnOverlay.onclick = (e) => { if (e.target === warnOverlay) warnOverlay.remove(); };
            return;
        }

        // Gather top-level conversations + all subfolder conversations
        const queue = [];
        (folder.conversations || []).forEach((conv) => {
            if (conv && (conv.url || conv.id || conv.gemConversationId)) {
                queue.push({ conv, subfolderName: null });
            }
        });
        (folder.subfolders || []).forEach((sf) => {
            if (!sf) return;
            (sf.conversations || []).forEach((conv) => {
                if (conv && (conv.url || conv.id || conv.gemConversationId)) {
                    queue.push({ conv, subfolderName: sf.name || 'Subfolder' });
                }
            });
        });

        const finalizeLinkFolder = () => {
            const liveFolder = folders.find((f) => f && f.id === folderId) || folder;
            if (!folders.includes(liveFolder)) {
                folders.push(liveFolder);
            }
            // If another auto-created folder was already linked to this notebookId, merge its chats/subfolders into THIS folder and remove the duplicate
            const existingOther = folders.find((f) => f && f.id !== liveFolder.id && f.notebookId === matchedNotebook.notebookId);
            if (existingOther) {
                mergeLegacyNotebookEntryIntoFolder(liveFolder, existingOther);
                folders = folders.filter((f) => f.id !== existingOther.id);
                delete folderStates[existingOther.id];
                recordSyncTombstone('folder', existingOther.id);
            }
            clearNotebookFolderDismissed(matchedNotebook.notebookId);
            liveFolder.notebookId = matchedNotebook.notebookId;
            liveFolder.lastSyncedNotebookTitle = matchedNotebook.title;
            liveFolder.gemId = null;
            liveFolder.updatedAt = Date.now();
            (liveFolder.conversations || []).forEach((c) => { if (c) delete c.confirmedConversionNotebookId; });
            (liveFolder.subfolders || []).forEach((sf) => (sf?.conversations || []).forEach((c) => { if (c) delete c.confirmedConversionNotebookId; }));
            if (notebooksMapping[matchedNotebook.notebookId]) {
                mergeLegacyNotebookEntryIntoFolder(liveFolder, notebooksMapping[matchedNotebook.notebookId]);
                notebooksMapping[matchedNotebook.notebookId].migratedToFolderV21 = true;
                saveNotebooksToStorage();
            }
            saveFolders();
            updateFolderDisplay();
            cleanupVestigialButtons();
            syncCurrentNotebookPageChats();
        };

        if (queue.length === 0) {
            finalizeLinkFolder();
            showTemporaryMessage(`✅ Converted "${targetTitle}" to a Notebook Easy Folder.`);
            return;
        }

        let cancelled = false;
        const overlay = document.createElement('div');
        overlay.className = 'easy-folders-modal';
        overlay.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${pTheme.overlay};display:flex;align-items:center;justify-content:center;padding:16px;`;
        overlay.innerHTML = efHtml(`
            <div id="ef-nb-transfer-card" data-easy-modal-surface="true" style="${pTheme.surface}padding:24px;border-radius:14px;min-width:340px;max-width:460px;width:92%;display:flex;flex-direction:column;gap:14px;">
                <h3 style="margin:0;font-size:1.2em;">Converting to Notebook Folder</h3>
                <div data-easy-modal-subtext="true" style="font-size:0.9em;">
                    Adding chats from <strong>"${escapeHtml(targetTitle)}"</strong> into Gemini Notebook <strong>"${escapeHtml(matchedNotebook.title)}"</strong> and linking your Easy Folder.
                </div>
                <div style="width:100%;height:8px;background:rgba(128,128,128,0.25);border-radius:999px;overflow:hidden;">
                    <div id="ef-nb-transfer-bar" style="width:0%;height:100%;background:#4285f4;transition:width 0.2s;"></div>
                </div>
                <div id="ef-nb-transfer-status" style="font-size:0.88em;line-height:1.4;">Scanning Gemini Recents to locate ${queue.length} conversation(s)...</div>
                <div id="ef-nb-transfer-actions" style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
                    <button id="ef-nb-transfer-cancel" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Cancel</button>
                </div>
            </div>
        `);
        document.body.appendChild(overlay);
        applyModalSurfaceTheme(overlay);

        const barEl = overlay.querySelector('#ef-nb-transfer-bar');
        const statusEl = overlay.querySelector('#ef-nb-transfer-status');
        const actionsEl = overlay.querySelector('#ef-nb-transfer-actions');
        const cancelBtn = overlay.querySelector('#ef-nb-transfer-cancel');
        cancelBtn.onclick = () => {
            cancelled = true;
            cancelBtn.disabled = true;
            cancelBtn.textContent = 'Stopping...';
        };

        const preload = await preloadRecentRowsForTransfer(queue, {
            isCancelled: () => cancelled,
            onProgress: ({ found, total, loadedRows }) => {
                const scanPct = Math.min(25, Math.round((found / Math.max(1, total)) * 25));
                barEl.style.width = `${scanPct}%`;
                statusEl.textContent = `Loading older chats from Gemini Recents... Found ${found}/${total} (${loadedRows} chats loaded)`;
            }
        });

        let transferredCount = 0;
        let alreadyCount = 0;
        const failedItems = [];

        for (let i = 0; i < queue.length; i++) {
            if (cancelled) break;
            const { conv, subfolderName } = queue[i];
            const label = conv.title || conv.url || `Chat ${i + 1}`;
            const pct = 25 + Math.round(((i + 1) / queue.length) * 75);
            barEl.style.width = `${pct}%`;
            statusEl.textContent = `(${i + 1}/${queue.length}) Adding "${label}"${subfolderName ? ` [${subfolderName}]` : ''} to Notebook...`;

            const res = conv.confirmedConversionNotebookId === matchedNotebook.notebookId
                ? { ok: true, status: 'already-in-notebook' }
                : await transferSingleConversationToNativeNotebook(conv, matchedNotebook.title, matchedNotebook.notebookId, { skipScroll: true });
            if (res && res.ok) {
                conv.confirmedConversionNotebookId = matchedNotebook.notebookId;
                if (res.status === 'already-in-notebook') alreadyCount += 1;
                else transferredCount += 1;
            } else {
                failedItems.push({ title: label, reason: res?.reason || 'unknown' });
            }

            await efSleep(350);
        }

        if (preload && typeof preload.restoreScrolls === 'function') {
            preload.restoreScrolls();
        }

        barEl.style.width = '100%';

        const currentLiveFolder = folders.find((f) => f && f.id === folderId);
        if (!currentLiveFolder) {
            statusEl.textContent = 'This folder was removed during conversion.';
            actionsEl.innerHTML = efHtml(`<button id="ef-nb-transfer-close" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Close</button>`);
            actionsEl.querySelector('#ef-nb-transfer-close').onclick = () => overlay.remove();
            return;
        }
        if (cancelled) {
            saveFolders();
            statusEl.innerHTML = efHtml(`Conversion stopped. Added <strong>${transferredCount}</strong> conversation(s) before cancellation.`);
            actionsEl.innerHTML = efHtml(`<button id="ef-nb-transfer-done" style="background:#4285f4;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:600;">Close</button>`);
            actionsEl.querySelector('#ef-nb-transfer-done').onclick = () => overlay.remove();
            return;
        }

        const totalOk = transferredCount + alreadyCount;
        if (failedItems.length === 0) {
            for (const { conv } of queue) delete conv.confirmedConversionNotebookId;
            finalizeLinkFolder();
            statusEl.innerHTML = efHtml(`
                <div style="color:#34a853;font-weight:600;margin-bottom:6px;">✓ Converted "${escapeHtml(targetTitle)}" to a Notebook Easy Folder!</div>
                <div>All <strong>${totalOk}</strong> conversation(s) were added to Gemini Notebook <strong>"${escapeHtml(matchedNotebook.title)}"</strong>. Your Easy Folder, colors, and subfolders stay right here and stay synced with this Notebook.</div>
            `);
            actionsEl.innerHTML = efHtml(`
                <button id="ef-nb-open-after-convert" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Open Notebook &amp; Sync</button>
                <button id="ef-nb-transfer-done" style="background:#4285f4;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:600;">Done</button>
            `);
            actionsEl.querySelector('#ef-nb-open-after-convert').onclick = () => {
                overlay.remove();
                openGeminiNotebook(matchedNotebook.notebookId);
            };
            actionsEl.querySelector('#ef-nb-transfer-done').onclick = () => {
                overlay.remove();
                showTemporaryMessage(`✅ "${targetTitle}" is now a Notebook Easy Folder.`);
            };
        } else {
            saveFolders();
            const failedListHtml = failedItems.slice(0, 6).map((f) => `<li>${escapeHtml(f.title)} (${escapeHtml(f.reason)})</li>`).join('');
            const allNotInRecents = failedItems.every((f) => f.reason === 'not-found-in-recents');
            const hintText = allNotInRecents
                ? 'Chats not found in Recents are usually already inside your Gemini Notebook or previously deleted. Click "Link Folder Now" to finish converting this folder.'
                : 'Check the Notebook to confirm your chats arrived, or click "Link Folder Now" to finish linking this Easy Folder.';
            statusEl.innerHTML = efHtml(`
                <div style="font-weight:600;margin-bottom:6px;">Some conversations could not be moved from Recents</div>
                <div>Confirmed <strong>${totalOk}</strong> of <strong>${queue.length}</strong> conversations. ${hintText}</div>
                <ul style="margin:6px 0 0;padding-left:18px;font-size:0.85em;">${failedListHtml}</ul>
            `);
            actionsEl.innerHTML = efHtml(`
                <button id="ef-nb-open-after-convert" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Open Notebook</button>
                <button id="ef-nb-force-link" style="background:#34a853;color:#fff;border:none;padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Link Folder Now</button>
                <button id="ef-nb-transfer-done" data-easy-modal-neutral="true" style="${pTheme.neutralButton}padding:8px 14px;border-radius:8px;cursor:pointer;font-weight:600;">Close</button>
            `);
            actionsEl.querySelector('#ef-nb-open-after-convert').onclick = () => {
                overlay.remove();
                openGeminiNotebook(matchedNotebook.notebookId);
            };
            actionsEl.querySelector('#ef-nb-force-link').onclick = () => {
                for (const { conv } of queue) delete conv.confirmedConversionNotebookId;
                finalizeLinkFolder();
                overlay.remove();
                showTemporaryMessage(`✅ "${targetTitle}" is now linked to Notebook "${matchedNotebook.title}".`);
            };
            actionsEl.querySelector('#ef-nb-transfer-done').onclick = () => {
                overlay.remove();
            };
        }
    }

    function processNotebookAutoCapture() {
        if (!isPro()) return;
        const currentUrl = window.location.href;
        const notebookUrlMatch = currentUrl.match(/\/notebook\/([^\/\?#]+)/);
        if (notebookUrlMatch) {
            lastActiveNotebookId = notebookUrlMatch[1];
            setTimeout(syncCurrentNotebookPageChats, 450);
            setTimeout(syncCurrentNotebookPageChats, 1600);
        } else if (lastActiveNotebookId && currentUrl.includes('/app/')) {
            const capturedNotebookId = lastActiveNotebookId;
            lastActiveNotebookId = null;

            const convIdMatch = currentUrl.match(/\/app\/([^\/\?#]+)/);
            if (!convIdMatch) return;
            const convId = convIdMatch[1];

            function pollForTitle(attemptsLeft) {
                if (attemptsLeft <= 0 || window.location.href !== currentUrl || efDismissedNotebookIds.has(capturedNotebookId)) return;
                const chatTitleEl = document.querySelector('title');
                if (chatTitleEl && chatTitleEl.textContent) {
                    let rawTitle = chatTitleEl.textContent.trim();
                    let cleanTitle = rawTitle.replace(' - Google Gemini', '').replace(' - Gemini', '').trim();

                    if (cleanTitle && cleanTitle !== 'Google Gemini' && cleanTitle !== 'Gemini' && cleanTitle !== 'Untitled' && cleanTitle !== 'New chat') {
                        const nbInfo = getSidebarNotebooks().find((n) => n.notebookId === capturedNotebookId);
                        const nbTitle = nbInfo?.title || efSeenSidebarNotebooks.get(capturedNotebookId);
                        const folder = findFolderByNotebookId(capturedNotebookId) ||
                            (nbTitle && ensureLinkedNotebookFolder(capturedNotebookId, nbTitle));
                        if (folder) {
                            const added = upsertConversationIntoNotebookFolder(
                                folder,
                                { id: convId, url: `https://gemini.google.com${getGeminiAccountPrefix()}/app/${convId}`, title: cleanTitle, original_title: cleanTitle },
                                null,
                                { respectIgnored: true, source: 'notebook-auto-capture' }
                            );
                            if (added) {
                                saveFolders();
                                updateFolderDisplay();
                                cleanupVestigialButtons();
                                console.log('[Easy Folders] Auto-captured new chat into Notebook Easy Folder:', folder.name, cleanTitle);
                            }
                        }
                        return;
                    }
                }
                setTimeout(() => pollForTitle(attemptsLeft - 1), 2000);
            }

            pollForTitle(15);
        }
    }

    // --- AI ORGANIZATION AND SETTINGS MODALS ---

    async function showAiSettingsModal() {
        if (!isPro()) {
            showProUpgradeModal();
            return;
        }
        const settings = await getAiSettings();
        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());
        const modalPalette = getModalPalette();

        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:10000;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;

        let currentProvider = settings.provider;
        let currentCategories = [...settings.folderCategories];

        const renderModels = (providerId) => {
            const p = AI_PROVIDERS.find(x => x.id === providerId) || AI_PROVIDERS[0];
            return p.models.map(m => `<option value="${m}" ${m === settings.model ? 'selected' : ''}>${m}</option>`).join('');
        };

        const renderCategories = () => {
            return currentCategories.map((cat, idx) => `
                <div style="display:flex;align-items:center;gap:6px;background:${modalPalette.inputStyles.background};padding:4px 8px;border-radius:6px;border:${modalPalette.inputStyles.border};">
                    <input type="text" class="ef-ai-cat-input" data-index="${idx}" value="${escapeHtml(cat)}" style="background:transparent;border:none;color:${modalPalette.inputStyles.color};outline:none;width:120px;font-size:0.9em;">
                    <button class="ef-ai-cat-remove" data-index="${idx}" style="background:transparent;border:none;color:#ff4d4d;cursor:pointer;font-weight:bold;padding:0 4px;" title="Remove">&times;</button>
                </div>
            `).join('');
        };

        modal.innerHTML = efHtml(`
            <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;width:600px;max-width:90%;max-height:85vh;display:flex;flex-direction:column;gap:20px;">
                <div style="font-size:1.2em;font-weight:600;display:flex;align-items:center;gap:8px;">
                    ${icons.aiSettings} AI Settings
                </div>
                
                <div style="display:flex;flex-direction:column;gap:12px;overflow-y:auto;padding-right:6px;" class="ef-modal-scroll">
                    
                    <div style="display:flex;gap:12px;align-items:center;">
                        <div style="flex:1;">
                            <label style="display:block;margin-bottom:6px;font-size:0.9em;font-weight:600;color:${modalPalette.secondaryText}">AI Provider</label>
                            <select id="ef-ai-provider" style="appearance:auto;-webkit-appearance:auto;width:100%;padding:10px;border-radius:8px;${modalPalette.input}outline:none;">
                                ${AI_PROVIDERS.map(p => `<option value="${p.id}" ${p.id === settings.provider ? 'selected' : ''}>${p.name}</option>`).join('')}
                            </select>
                        </div>
                        <div style="flex:1;">
                            <label style="display:block;margin-bottom:6px;font-size:0.9em;font-weight:600;color:${modalPalette.secondaryText}">Model</label>
                            <select id="ef-ai-model" style="appearance:auto;-webkit-appearance:auto;width:100%;padding:10px;border-radius:8px;${modalPalette.input}outline:none;">
                                ${renderModels(settings.provider)}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label style="display:block;margin-bottom:6px;font-size:0.9em;font-weight:600;color:${modalPalette.secondaryText}">API Key</label>
                        <input type="password" id="ef-ai-apikey" value="${escapeHtml(settings.apiKey)}" placeholder="Enter API Key" style="width:100%;padding:10px;border-radius:8px;${modalPalette.input}outline:none;box-sizing:border-box;">
                        <button id="ef-ai-test-connection" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}margin-top:8px;padding:8px 16px;border-radius:8px;cursor:pointer;font-size:0.9em;font-weight:600;width:100%;">Test Connection</button>
                        <div id="ef-ai-test-result" style="margin-top:6px;font-size:0.85em;min-height:16px;"></div>
                    </div>

                    <div>
                        <label style="display:block;margin-bottom:6px;font-size:0.9em;font-weight:600;color:${modalPalette.secondaryText}">System Prompt (for Classification)</label>
                        <textarea id="ef-ai-system-prompt" style="width:100%;padding:10px;border-radius:8px;${modalPalette.input}outline:none;box-sizing:border-box;resize:vertical;min-height:80px;font-size:0.9em;font-family:inherit;">${escapeHtml(settings.systemPrompt)}</textarea>
                    </div>

                    <div style="margin-top:8px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                            <label style="font-size:0.9em;font-weight:600;color:${modalPalette.secondaryText}">Folder Categories (for Classification)</label>
                            <button id="ef-ai-cat-add" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:4px 10px;border-radius:6px;cursor:pointer;font-size:0.8em;font-weight:600;">+ Add Category</button>
                        </div>
                        <div id="ef-ai-categories-grid" style="display:flex;flex-wrap:wrap;gap:8px;padding:4px 0;">
                            ${renderCategories()}
                        </div>
                    </div>
                </div>

                <div style="display:flex;gap:12px;justify-content:flex-end;margin-top:8px;">
                    <button id="ef-ai-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:10px 24px;border-radius:8px;cursor:pointer;font-weight:600;">Cancel</button>
                    <button id="ef-ai-save" style="background:#4285f4;color:#fff;border:none;padding:10px 24px;border-radius:8px;cursor:pointer;font-weight:600;">Save AI Settings</button>
                </div>
            </div>
            <style>
                .ef-modal-scroll::-webkit-scrollbar { width: 8px; }
                .ef-modal-scroll::-webkit-scrollbar-track { background: transparent; }
                .ef-modal-scroll::-webkit-scrollbar-thumb { background: rgba(128,128,128,0.3); border-radius: 4px; }
                .ef-modal-scroll::-webkit-scrollbar-thumb:hover { background: rgba(128,128,128,0.5); }
            </style>
        `);
        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        const providerSelect = modal.querySelector('#ef-ai-provider');
        const modelSelect = modal.querySelector('#ef-ai-model');
        const catsGrid = modal.querySelector('#ef-ai-categories-grid');
        const testBtn = modal.querySelector('#ef-ai-test-connection');
        const resultMsg = modal.querySelector('#ef-ai-test-result');

        providerSelect.addEventListener('change', (e) => {
            currentProvider = e.target.value;
            modelSelect.innerHTML = efHtml(renderModels(currentProvider));
            modal.querySelector('#ef-ai-apikey').placeholder = `Enter ${AI_PROVIDERS.find(p => p.id === currentProvider)?.name || ''} API Key`;
        });

        const bindCategoryEvents = () => {
            modal.querySelectorAll('.ef-ai-cat-input').forEach(input => {
                input.addEventListener('change', (e) => {
                    const idx = parseInt(e.target.dataset.index, 10);
                    currentCategories[idx] = e.target.value.trim();
                });
            });
            modal.querySelectorAll('.ef-ai-cat-remove').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const idx = parseInt(e.target.dataset.index, 10);
                    currentCategories.splice(idx, 1);
                    catsGrid.innerHTML = efHtml(renderCategories());
                    bindCategoryEvents();
                });
            });
        };
        bindCategoryEvents();

        modal.querySelector('#ef-ai-cat-add').addEventListener('click', () => {
            currentCategories.push('New Category');
            catsGrid.innerHTML = efHtml(renderCategories());
            bindCategoryEvents();
        });

        modal.querySelector('#ef-ai-cancel').addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (event) => { if (event.target === modal) modal.remove(); });

        testBtn.addEventListener('click', () => {
            const provider = providerSelect.value;
            const model = modelSelect.value;
            const apiKey = modal.querySelector('#ef-ai-apikey').value.trim();

            if (!apiKey) {
                resultMsg.textContent = 'Please enter an API Key first.';
                resultMsg.style.color = '#ff4d4d';
                return;
            }

            testBtn.disabled = true;
            testBtn.textContent = 'Testing...';
            resultMsg.textContent = 'Verifying connection...';
            resultMsg.style.color = modalPalette.secondaryText;

            chrome.runtime.sendMessage({
                type: 'aiTestConnection',
                provider,
                model,
                apiKey
            }, (response) => {
                testBtn.disabled = false;
                testBtn.textContent = 'Test Connection';

                if (chrome.runtime.lastError || !response || !response.success) {
                    const err = chrome.runtime.lastError ? chrome.runtime.lastError.message : (response && response.error ? response.error : 'Unknown error');
                    resultMsg.textContent = 'Connection failed: ' + err;
                    resultMsg.style.color = '#ff4d4d';
                } else {
                    resultMsg.textContent = 'Connection successful!';
                    resultMsg.style.color = '#34a853';
                }
            });
        });

        modal.querySelector('#ef-ai-save').addEventListener('click', async () => {
            currentCategories = currentCategories.filter(c => c.length > 0);
            if (currentCategories.length === 0) {
                resultMsg.textContent = 'Please provide at least one category.';
                resultMsg.style.color = '#ff4d4d';
                return;
            }

            const newSettings = {
                provider: providerSelect.value,
                model: modelSelect.value,
                apiKey: modal.querySelector('#ef-ai-apikey').value.trim(),
                systemPrompt: modal.querySelector('#ef-ai-system-prompt').value.trim(),
                folderCategories: currentCategories
            };

            await saveAiSettings(newSettings);
            showTemporaryMessage('AI Settings saved.');
            modal.remove();
        });
    }

    async function showAiOrganizeModal() {
        if (!isPro()) {
            showProUpgradeModal();
            return;
        }
        const settings = await getAiSettings();
        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());
        const modalPalette = getModalPalette();

        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:2147483640;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;

        const hasKey = !!settings.apiKey;
        const warningHtml = hasKey ? '' : `
            <div style="background:rgba(255,193,7,0.15);color:#ffc107;padding:12px;border-radius:6px;font-size:0.9em;border:1px solid rgba(255,193,7,0.3);text-align:left;margin-bottom:16px;">
                <b>Wait!</b> You need to configure your AI Provider and API Key first. 
                <a href="#" id="ef-ai-go-settings" style="color:gold;text-decoration:underline;cursor:pointer;font-weight:600;margin-left:4px;">Open AI Settings</a>
            </div>
        `;

        modal.innerHTML = efHtml(`
            <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;width:400px;max-width:90%;display:flex;flex-direction:column;gap:12px;text-align:center;">
                <div style="font-size:32px;margin-bottom:8px;">✨</div>
                <div style="font-size:1.3em;font-weight:600;">Organize with AI</div>
                <div data-easy-modal-subtext="true" style="font-size:0.95em;color:${modalPalette.secondaryText};margin-bottom:8px;">
                    We will scan your Recent conversations and use ${AI_PROVIDERS.find(p => p.id === settings.provider)?.name || 'AI'} to automatically categorize them into folders.
                </div>
                ${warningHtml}
                <div style="display:flex;gap:12px;justify-content:center;margin-top:12px;">
                    <button id="ef-aio-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:10px 20px;border-radius:8px;cursor:pointer;font-weight:600;">Cancel</button>
                    <button id="ef-aio-start" ${!hasKey ? 'disabled' : ''} style="background:#4285f4;color:#fff;border:none;padding:10px 20px;border-radius:8px;cursor:${hasKey ? 'pointer' : 'not-allowed'};opacity:${hasKey ? '1' : '0.5'};font-weight:600;display:flex;align-items:center;gap:8px;">
                        ${icons.aiOrganize} Start Organizing
                    </button>
                </div>
            </div>
        `);
        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        modal.querySelector('#ef-aio-cancel').addEventListener('click', () => modal.remove());
        if (!hasKey) {
            modal.querySelector('#ef-ai-go-settings')?.addEventListener('click', (e) => {
                e.preventDefault();
                modal.remove();
                showAiSettingsModal();
            });
        }

        modal.querySelector('#ef-aio-start').addEventListener('click', () => {
            if (!hasKey) return;
            modal.remove();
            startAiOrganizeFlow(settings);
        });
    }

    async function startAiOrganizeFlow(settings) {
        showRecentAutoLoadNotice('Scanning for conversations...');
        let autoLoadCleanup = null;

        try { /* ignore */ 
            // 1. Gather all conversations from DOM
            const autoLoadResult = await autoLoadAllRecentConversations();
            autoLoadCleanup = autoLoadResult?.restore || null;
            const recentSnapshots = autoLoadResult?.snapshots || [];

            // 2. Identify conversations already in folders to exclude them
            const existingKeys = new Set();
            const existingUrls = new Set();
            
            const traverseFolders = (fList) => {
                fList.forEach(f => {
                    (f.conversations || []).forEach(c => {
                        const url = typeof c === 'string' ? c : c.url;
                        if (url) {
                            existingUrls.add(normalizeConversationUrl(url).toLowerCase());
                            const key = getConversationComparisonKeyFromUrl(url);
                            if (key) existingKeys.add(key);
                        }
                    });
                    if (f.subfolders) traverseFolders(f.subfolders);
                });
            };
            traverseFolders(folders);
            Object.values(notebooksMapping).forEach(nb => traverseFolders([nb]));

            const unfoldered = [];
            for (const snap of recentSnapshots) {
                if (!snap) continue;
                
                let finalUrl = snap.href || snap.normalizedUrl;
                if (!finalUrl && snap.conversationId) {
                    finalUrl = `https://gemini.google.com/app/${snap.conversationId}`;
                }
                if (!finalUrl) continue;
                
                const normalizedUrlValue = finalUrl.toLowerCase();
                const comparisonKey = snap.comparisonKey || getConversationComparisonKeyFromUrl(finalUrl);
                
                if (existingUrls.has(normalizedUrlValue) || existingKeys.has(comparisonKey)) {
                    continue; // Already in a folder
                }

                // Filter out gem conversations (non-gem only)
                if (finalUrl.includes('/gem/')) {
                    continue;
                }

                unfoldered.push({ title: snap.displayTitle, url: finalUrl });
            }

            if (unfoldered.length === 0) {
                showTemporaryMessage('All conversations are already organized in folders!');
                return;
            }

            // 3. Process in batches with Progress Modal
            let isPaused = false;
            let isCancelled = false;

            const progressModal = document.createElement('div');
            progressModal.className = 'easy-folders-modal';
            const modalPalette = getModalPalette();
            progressModal.style.cssText = `position:fixed;z-index:10001;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;
            
            progressModal.innerHTML = efHtml(`
                <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;width:400px;max-width:90%;display:flex;flex-direction:column;gap:16px;text-align:center;">
                    <div style="font-size:1.2em;font-weight:600;">✨ Categorizing Conversations...</div>
                    <div id="ef-ai-status-detail" style="font-size:0.9em;color:${modalPalette.secondaryText};">Preparing batches...</div>
                    
                    <div style="width:100%;height:8px;background:rgba(128,128,128,0.1);border-radius:4px;overflow:hidden;margin:8px 0;">
                        <div id="ef-ai-progress-bar" style="width:0%;height:100%;background:#4285f4;transition:width 0.3s ease;"></div>
                    </div>
                    
                    <div style="display:flex;flex-direction:column;gap:4px;align-items:center;font-size:0.85em;color:${modalPalette.secondaryText};">
                        <span id="ef-ai-batch-text">Batch 0 of 0</span>
                        <span id="ef-ai-eta-text" style="font-weight:600;color:#4285f4;">ETA: Calculating...</span>
                    </div>

                    <div style="display:flex;gap:12px;justify-content:center;margin-top:8px;">
                        <button id="ef-ai-btn-pause" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Pause</button>
                        <button id="ef-ai-btn-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;">Cancel</button>
                    </div>
                </div>
            `);
            document.body.appendChild(progressModal);
            applyModalSurfaceTheme(progressModal);
            
            progressModal.querySelector('#ef-ai-btn-cancel').addEventListener('click', () => {
                isCancelled = true;
            });
            progressModal.querySelector('#ef-ai-btn-pause').addEventListener('click', (e) => {
                isPaused = true;
                e.target.textContent = 'Pausing...';
                e.target.style.opacity = '0.7';
                e.target.style.pointerEvents = 'none';
            });

            const BATCH_SIZE = 50;
            const totalBatches = Math.ceil(unfoldered.length / BATCH_SIZE);
            const allClassifications = [];
            let startTime = Date.now();
            let batchesCompleted = 0;

            const updateUI = (currentBatch, totalBatches) => {
                progressModal.querySelector('#ef-ai-batch-text').textContent = `Batch ${currentBatch} of ${totalBatches}`;
                const pct = ((currentBatch - 1) / totalBatches) * 100;
                progressModal.querySelector('#ef-ai-progress-bar').style.width = `${pct}%`;
                
                if (batchesCompleted > 0) {
                    const elapsed = Date.now() - startTime;
                    const timePerBatch = elapsed / batchesCompleted;
                    const remainingBatches = totalBatches - batchesCompleted;
                    const etaMs = timePerBatch * remainingBatches;
                    const etaMins = Math.floor(etaMs / 60000);
                    const etaSecs = Math.floor((etaMs % 60000) / 1000);
                    progressModal.querySelector('#ef-ai-eta-text').textContent = `ETA: ${etaMins}m ${etaSecs}s`;
                }
            };

            for (let i = 0; i < unfoldered.length; i += BATCH_SIZE) {
                if (isCancelled) {
                    progressModal.remove();
                    hideRecentAutoLoadNotice();
                    if (autoLoadCleanup) autoLoadCleanup();
                    return;
                }
                if (isPaused) {
                    break;
                }

                const currentBatchNum = Math.floor(i / BATCH_SIZE) + 1;
                updateUI(currentBatchNum, totalBatches);
                
                const batch = unfoldered.slice(i, i + BATCH_SIZE);
                progressModal.querySelector('#ef-ai-status-detail').textContent = `Scanning ${batch.length} conversations using ${settings.provider}...`;

                const response = await new Promise(resolve => {
                    chrome.runtime.sendMessage({
                        type: 'aiClassifyConversations',
                        provider: settings.provider,
                        model: settings.model,
                        apiKey: settings.apiKey,
                        systemPrompt: settings.systemPrompt,
                        conversations: batch,
                        categories: settings.folderCategories
                    }, resolve);
                });

                if (chrome.runtime.lastError || !response || !response.success) {
                    const err = chrome.runtime.lastError ? chrome.runtime.lastError.message : (response && response.error ? response.error : 'Unknown error');
                    console.warn('[Easy Folders] AI Classification failed for batch:', err);
                    // Fallback locally if network/channel dies completely
                    const fallbackRes = batch.map(c => ({ title: c.title, url: c.url, category: 'Other' }));
                    allClassifications.push(...fallbackRes);
                } else {
                    allClassifications.push(...response.classifications);
                }
                
                batchesCompleted++;
            }

            progressModal.remove();
            if (autoLoadCleanup) autoLoadCleanup();

            if (!isCancelled && allClassifications.length > 0) {
                showAiResultsModal(allClassifications, settings.folderCategories);
            }

        } catch (error) {
            console.error('[Easy Folders] AI Organize failed:', error);
            showTemporaryMessage('AI Organization failed. Check console for details.');
            hideRecentAutoLoadNotice();
            if (autoLoadCleanup) autoLoadCleanup();
        }
    }

    function showAiResultsModal(classifications, allCategories) {
        document.querySelectorAll('.easy-folders-modal').forEach(m => m.remove());
        const modalPalette = getModalPalette();

        // 1. Hide the auto-load toast if it's visible
        if (typeof hideRecentAutoLoadNotice === 'function') {
            hideRecentAutoLoadNotice();
        }

        const modal = document.createElement('div');
        modal.className = 'easy-folders-modal';
        modal.style.cssText = `position:fixed;z-index:10000;top:0;left:0;width:100vw;height:100vh;background:${modalPalette.overlay};backdrop-filter:blur(1px);display:flex;align-items:center;justify-content:center;`;
        
        if (modalPalette.theme) {
            modal.setAttribute('data-easy-modal-theme', modalPalette.theme);
        }

        const existingFolderNames = new Set();
        const getFlattenedNames = (folderArr) => {
            folderArr.forEach(f => {
                existingFolderNames.add(f.name.toLowerCase());
                if (f.subfolders && f.subfolders.length > 0) {
                    getFlattenedNames(f.subfolders);
                }
            });
        };
        getFlattenedNames(folders);

        // Build the surface
        const surface = document.createElement('div');
        surface.setAttribute('data-easy-modal-surface', 'true');
        surface.style.cssText = `padding:28px 24px;border-radius:14px;min-width:450px;max-width:650px;width:95%;max-height:85vh;display:flex;flex-direction:column;gap:16px;background:${modalPalette.surfaceStyles ? modalPalette.surfaceStyles.background : '#fff'};color:${modalPalette.surfaceStyles ? modalPalette.surfaceStyles.color : '#000'};box-shadow:${modalPalette.surfaceStyles ? modalPalette.surfaceStyles.boxShadow : 'none'};`;
        modal.appendChild(surface);

        const titleHeader = document.createElement('div');
        titleHeader.style.cssText = 'font-size:1.25em;font-weight:600;display:flex;align-items:center;gap:10px;';
        titleHeader.textContent = '✨ AI Organization Results';
        surface.appendChild(titleHeader);

        const subText = document.createElement('div');
        let rowsHtml = '';
        classifications.forEach((item, index) => {
            const isExisting = existingFolderNames.has((item.category || '').toLowerCase());
            
            let optionsHtml = '';
            (allCategories || []).forEach(c => {
                const selected = c.toLowerCase() === (item.category || '').toLowerCase() ? 'selected' : '';
                optionsHtml += `<option value="${escapeHtml(c)}" ${selected}>${escapeHtml(c)}</option>`;
            });

            const badgeHtml = isExisting 
                ? `<span style="background:rgba(52,168,83,0.15); color:#34a853; padding:2px 6px; border-radius:4px; font-size:0.8em; font-weight:bold; border:1px solid rgba(52,168,83,0.3);">EXISTING</span>`
                : `<span style="background:rgba(66,133,244,0.15); color:#4285f4; padding:2px 6px; border-radius:4px; font-size:0.8em; font-weight:bold; border:1px solid rgba(66,133,244,0.3);">NEW FOLDER</span>`;

            rowsHtml += `
            <label class="easy-folders-purge-row" data-easy-modal-row="true" style="display:flex;gap:12px;align-items:flex-start;padding:12px 8px;border-bottom:${modalPalette.rowStyles?.border || '1px solid rgba(128,128,128,0.2)'};cursor:pointer;">
                <input type="checkbox" class="ef-ai-res-cb" data-entry-index="${index}" checked style="margin-top:4px;" />
                <div style="display:flex;flex-direction:column;gap:8px;flex:1;min-width:0;">
                    <div style="font-weight:600;color:${modalPalette.rowStyles?.color || '#1f232b'};font-size:0.95em;line-height:1.4;">${escapeHtml(item.title || 'Untitled')}</div>
                    <div data-easy-modal-subtext="true" style="display:flex;align-items:center;gap:10px;font-size:0.9em;" onclick="event.preventDefault(); /* prevent label click */">
                        <select class="ef-ai-res-select" data-entry-index="${index}" style="padding:4px 8px;border-radius:6px;font-size:0.9em;cursor:pointer;outline:none;background:${modalPalette.inputStyles?.background || '#fff'};color:${modalPalette.inputStyles?.color || '#000'};border:${modalPalette.inputStyles?.border || '1px solid #ccc'};max-width:200px;">
                            ${optionsHtml}
                        </select>
                        <div class="ef-ai-res-badge" id="ef-badge-${index}">${badgeHtml}</div>
                    </div>
                </div>
            </label>`;
        });

        modal.innerHTML = efHtml(`
            <div data-easy-modal-surface="true" style="${modalPalette.surface}padding:28px 24px;border-radius:14px;min-width:450px;max-width:650px;width:95%;max-height:85vh;display:flex;flex-direction:column;gap:16px;">
                <div style="font-size:1.25em;font-weight:600;display:flex;align-items:center;gap:10px;">✨ AI Organization Results</div>
                <div data-easy-modal-subtext="true" style="font-size:0.95em;color:${modalPalette.secondaryText};line-height:1.4;">Review the AI's suggestions below. You can change folders or uncheck items before saving.</div>
                <div class="ef-modal-scroll" style="flex:1;overflow-y:auto;padding-right:8px;margin:8px 0;background:${modalPalette.theme === 'dark' ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.02)'};border-radius:8px;">
                    ${rowsHtml === '' ? `<div style="color:red;padding:20px;">No rows built</div>` : rowsHtml}
                </div>
                <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:space-between;margin-top:4px;">
                    <button id="ef-ai-res-toggle" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;font-size:0.9em;">Toggle Selection</button>
                    <div style="display:flex;gap:10px;">
                        <button id="ef-ai-res-cancel" data-easy-modal-neutral="true" style="${modalPalette.neutralButton}padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;font-size:0.9em;">Cancel</button>
                        <button id="ef-ai-res-confirm" style="background:#34a853;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:600;font-size:0.9em;cursor:pointer;">Add Conversations</button>
                    </div>
                </div>
            </div>`);

        modal.style.zIndex = '2147483640';
        document.body.appendChild(modal);
        applyModalSurfaceTheme(modal);

        // Update badge dynamically if user changes the dropdown
        modal.querySelectorAll('.ef-ai-res-select').forEach(sel => {
            sel.addEventListener('change', (e) => {
                const idx = e.target.getAttribute('data-entry-index');
                const badgeContainer = modal.querySelector(`#ef-badge-${idx}`);
                if (!badgeContainer) return;
                const val = e.target.value;
                const isEx = existingFolderNames.has(val.toLowerCase());
                badgeContainer.innerHTML = efHtml(isEx 
                    ? `<span style="background:rgba(52,168,83,0.15);color:#34a853;padding:2px 6px;border-radius:4px;font-size:0.8em;font-weight:bold;border:1px solid rgba(52,168,83,0.3);">EXISTING</span>`
                    : `<span style="background:rgba(66,133,244,0.15);color:#4285f4;padding:2px 6px;border-radius:4px;font-size:0.8em;font-weight:bold;border:1px solid rgba(66,133,244,0.3);">NEW FOLDER</span>`);
            });
        });

        const toggleBtn = modal.querySelector('#ef-ai-res-toggle');
        const cancelBtn = modal.querySelector('#ef-ai-res-cancel');
        const confirmBtn = modal.querySelector('#ef-ai-res-confirm');

        toggleBtn.addEventListener('click', () => {
            const checkboxes = Array.from(modal.querySelectorAll('.ef-ai-res-cb'));
            const shouldSelect = checkboxes.some(cb => !cb.checked);
            checkboxes.forEach(cb => cb.checked = shouldSelect);
        });

        cancelBtn.addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (event) => { if (event.target === modal) modal.remove(); });

        confirmBtn.addEventListener('click', () => {
            const selectedCheckboxes = Array.from(modal.querySelectorAll('.ef-ai-res-cb:checked'));
            if (selectedCheckboxes.length === 0) {
                showTemporaryMessage("Please select at least one conversation.");
                return;
            }

            let createdFoldersCount = 0;
            let addedCount = 0;

            const folderColors = ['#4285f4', '#ea4335', '#34a853', '#fbbc04', '#9334e6', '#fa7b17', '#24c1e0', '#e52592'];

            selectedCheckboxes.forEach(cb => {
                const idx = parseInt(cb.getAttribute('data-entry-index'), 10);
                const item = classifications[idx];
                if (!item) return;

                const selectEl = modal.querySelector(`.ef-ai-res-select[data-entry-index="${idx}"]`);
                const targetCategory = selectEl ? selectEl.value.trim() : item.category;

                let targetFolder = folders.find(f => f.name.toLowerCase() === targetCategory.toLowerCase());
                if (!targetFolder) {
                    const randomColor = folderColors[Math.floor(Math.random() * folderColors.length)];
                    targetFolder = createFolder(targetCategory, randomColor);
                    createdFoldersCount++;
                }

                const convId = extractConversationId(item.url);
                const convObj = {
                    url: item.url,
                    id: convId || undefined,
                    title: item.title,
                    original_title: item.title,
                    addedAt: new Date().toISOString(),
                    source: 'ai-organize',
                    lastAccessed: Date.now()
                };

                if (!folderContainsConversation(targetFolder, convObj)) {
                    targetFolder.conversations.push(convObj);
                    if (targetFolder.notebookId) {
                        clearIgnoredConversationOnFolder(targetFolder, convObj);
                        maybeAutoMoveConvToNativeNotebook(targetFolder, convObj, null, null);
                    }
                    targetFolder.updatedAt = Date.now();
                    addedCount++;
                }
            });

            saveFolders();
            updateFolderDisplay();

            const msg = createdFoldersCount > 0
                ? `Organized ${addedCount} conversation(s) (${createdFoldersCount} new folder${createdFoldersCount === 1 ? '' : 's'} created).`
                : `Organized ${addedCount} conversation(s) into existing folders.`;
            showTemporaryMessage(msg);
            modal.remove();
        });
    }

})();
