# v2.1.0 Extension Chrome-Only Dependency Audit

Source audited: `/home/jcavallarojr/EasyFolders-v2.1.0/` (`content.js`, `background.js`, `manifest.json`, `account_bridge.js`, `promptlodge_isolated.js`, `promptlodge_main.js`, `styles.css`).

## 1. `chrome.storage.*`

| Location | API Used | Purpose | Desktop Replacement |
|---|---|---|---|
| `content.js` L198, L873, L1492, L1496, L1502, L2704, L2777, L2792, L2805, L2819, L4125, L4131, L8015, L8025, L9526, L13205, L13223, L13243, L13259, L13275, L13295, L14888, L14944, L15670, L15729, L15741, L15994, L16014, L17172, L17182, L17188, L17200, L17235 | `chrome.storage.local.{get,set,remove}` | Local persistence for folders, notebooks, prompts, AI settings, theme, tutorial flags, dismissed notebook IDs, migration banners | `src/main/storage.js` (atomic JSON store in `app.getPath('userData')/ef-storage.json`) exposed via `efDesktop` IPC bridge + `chrome.storage.local` shim |
| `content.js` L16567 | `chrome.storage.onChanged.addListener` | Live reload of `easyFoldersPrompts` (and synced state) across contexts | Main-process event `ef:storage-changed` sent to renderer preloads, wired to shim `chrome.storage.onChanged` |
| `background.js` L55-71, L687-715 | `chrome.storage.local`, `chrome.storage.onChanged` | Synced vs local-only key classification, debounced sync push | `src/main/storage.js` + `src/main/sync-service.js` with identical `SYNCED_KEYS`, `TOMBSTONE_KEYS`, `AUTH_AND_SYNC_KEYS`, and `1500ms` debounce |
| `background.js` L1024-1033 | `chrome.storage.session.{set,get,remove}` | Ephemeral cross-reload state for `queueNotebookDelete` / `takePendingNotebookDelete` | Main-process in-memory `Map` keyed by `webContents.id` with 60s TTL |
| `promptlodge_isolated.js` L17, L41 | `chrome.storage.local.{get,set}` | Importing prompts from promptlodge.online | Auxiliary PromptLodge `BrowserWindow` preload + IPC storage call |

## 2. `chrome.runtime.*` & `chrome.tabs.*` Messaging

| Location | API Used | Purpose | Desktop Replacement |
|---|---|---|---|
| `content.js` L172, L199, L1491 | `chrome.runtime.id`, `chrome.runtime.lastError`, `chrome.runtime.getManifest().version` | Context validity check, error check, app version string for update notes | Adapter sets `chrome.runtime.id = 'easy-folders-desktop'`, clears `lastError`, and returns desktop/v2.1.0 manifest version |
| `content.js` L809, L1515, L2646, L2760, L4555, L4626, L12413, L12503, L14797, L14836, L14840, L14961, L17620, L18785, L19801, L20041 | `chrome.runtime.sendMessage`, `chrome.runtime.onMessage` | Folder load/save, auth/sync RPCs (`efAuth*`, `efSync*`, `efRecordTombstone`), AI classification (`aiClassifyConversations`, `aiTestConnection`), notebook lookup/delete macros | IPC `ipcRenderer.invoke('ef:runtime-message', msg)` -> `src/main/sync-service.js` / `notebook-lookup.js` / `backup.js`, plus `ef:runtime-message` push broadcasts |
| `content.js` L1279, L1303, L1311, L1331, L1338, L1352, L1420, L1433, L1443, L10286, L10313, L10343 | `chrome.runtime.sendMessage` (lookup tabs) | Background lookup tabs for synthetic Notebook chats (`resolveNotebookConversationInLookupTab`) & legacy Gem/CAPTCHA checks | Hidden `BrowserWindow` in `src/main/notebook-lookup.js` using `persist:ef-desktop` session; shown & focused on CAPTCHA |
| `background.js` L1247-1476 | `chrome.tabs.{query,create,remove,update,sendMessage}`, `chrome.windows.update` | Broadcasting state to Gemini tabs, managing lookup tabs | Main-process `BrowserWindow.getAllWindows()` / hidden lookup `BrowserWindow` management |
| `account_bridge.js` | `chrome.runtime.sendMessage` (`efAuthAdoptSession`) | Connects `easyfolders.online/account` login to extension | Replaced by dedicated app-level Account window (`src/account/account.html`) using direct `efDesktop` auth IPC + optional web portal fallback |

## 3. `chrome.downloads` & File Backup

| Location | API Used | Purpose | Desktop Replacement |
|---|---|---|---|
| `content.js` L7946 + `background.js` L1216 | `chrome.runtime.sendMessage({ type: 'downloadFile' })` -> `chrome.downloads.download` | Export JSON backup of folders, notebooks, prompts, and non-secret AI settings | `src/main/backup.js` using native `dialog.showSaveDialog` + `fs.writeFile` |
| `content.js` L7956-8035 | `<input type="file">` + `FileReader` | Import JSON backup | Native `dialog.showOpenDialog` + `fs.readFile` via `efDesktop.importBackupFile()`, preserving identical JSON parsing, validation, and tombstone recording |

## 4. Extension URLs & External Navigation

| Location | API Used | Purpose | Desktop Replacement |
|---|---|---|---|
| `content.js` L2882, L2943, L15645-15646 | `chrome.runtime.getURL('image/...')` | Header logos (`header_logo.png`, `header_logo_dark.png`) & tutorial logo (`Easy_Folders.png`) | Bundled `data:image/png;base64,...` data URIs loaded by main process from `assets/image/` (permitted by Gemini CSP `img-src ... data:`) |
| `manifest.json` L86-93 | `web_accessible_resources: ['styles.css']` | Stylesheet injection | `webContents.insertCSS(stylesCss)` called from main process on `did-finish-load` |
| `content.js` L4143, L15165, L15347, L16309 | `window.open(...)` | Help docs, Easy Folders portal, PromptLodge | `setWindowOpenHandler`: `promptlodge.online` opens in an auxiliary Electron window with PromptLodge host-side injection; `easyfolders.online/account` opens app Account window (or external link); all other URLs open in default OS browser via `shell.openExternal` |

## 5. Trusted Types, CSP, & World Isolation

| Location | Pattern | Constraint on `gemini.google.com` | Desktop Adaptation |
|---|---|---|---|
| `gemini.google.com` HTTP headers | `content-security-policy: require-trusted-types-for 'script'` and `script-src 'nonce-...'` | Blocks `<script>` DOM injection and throws `TypeError` on raw string assignment to `.innerHTML` / `DOMParser.parseFromString` in MAIN world | No `<script>` tag injection: code runs via Electron `preload` (`contextIsolation: true`) + `webContents.executeJavaScript` + `webContents.insertCSS`. Inside `src/inject/content.js`, all 63 `.innerHTML =` assignments and 1 `DOMParser.parseFromString` call use a scoped `trustedTypes.createPolicy('easyfolders-desktop', { createHTML })` helper without weakening global DOM prototypes |
| `background.js` L177, L1595-1720 | `fetch()` to `easyfolders.online/api/sync/*` & AI provider APIs | `gemini.google.com` CSP `connect-src` blocks cross-origin fetches from page context | All sync API & AI provider `fetch()` calls run in Electron main process (`src/main/sync-service.js`) |
| `promptlodge_main.js` + `promptlodge_isolated.js` | `MAIN` world React Fiber reader + `ISOLATED` storage bridge | Runs only on `promptlodge.online` | Injected host-side only on `promptlodge.online` auxiliary window (`executeJavaScript` + `preload`) |
