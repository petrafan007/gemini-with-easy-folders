# Changelog

All notable changes to **Easy Folders Desktop** will be documented in this file.

## [0.1.0] - 2026-12-09 (Beta)

### Added
- Standalone Electron desktop wrapper for `https://gemini.google.com` using persistent session partition `persist:ef-desktop` and Electron's honest default User-Agent.
- Host-side injection of Easy Folders v2.1.0 (`styles.css` via `webContents.insertCSS`, ported `content.js` via `webContents.executeJavaScript`, isolated preload bridges via `contextBridge`) with scoped Trusted Types (`trustedTypes.createPolicy`) support.
- Main-process storage and sync engine (`src/main/storage.js`, `src/main/sync-service.js`) preserving v2.1.0 key classification, 1500ms debounced sync, tombstones, optimistic concurrency conflict resolution, AI classification, and Option B sign-out cache wipe.
- Dedicated app-level Pro Account & Cloud Sync window (`src/account/account.html`) with email/password sign-in, registration, password reset, TOTP 2FA setup/verification, Payhip license key binding, and manual sync controls, separate from Google sign-in.
- Native Save/Open JSON backup export and import (`src/main/backup.js`).
- Hidden background window resolver for synthetic Notebook-linked chat links and CAPTCHA attention handling (`src/main/notebook-lookup.js`).
- Auxiliary PromptLodge window with scoped prompt-import bridge (`src/preload/promptlodge-preload.js`).
- GitHub Releases auto-updater (`electron-updater` in `src/main/updater.js`) and multi-OS CI build/release workflow (Windows NSIS, macOS universal DMG + ZIP, Linux AppImage).
- Non-PII launch & Google sign-in health heartbeat (`src/main/heartbeat.js`) backed by daily aggregate counts on `easyfolders-sync`.

## [0.0.1-scaffold] - 2026-12-09

### Added
- Initial Electron scaffold, multi-platform `electron-builder` configuration, repository structure, and CI build matrix.
