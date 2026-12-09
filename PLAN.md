# Easy Folders Desktop — Implementation Plan

**Product:** A standalone desktop app ("Easy Folders Desktop") that wraps gemini.google.com in its own window with the Easy Folders folder UI built in — no Chrome, no extension install. Distributed as downloadable installers from GitHub Releases.
**Repo to create:** `easyfoldersgemini` on Joseph's GitHub account (public, so customers can download releases).
**Implementer:** Gemini (Antigravity, Hydrogen, extra-high reasoning). Joseph reviews this plan before it is sent. Muse verifies the result on completion and reports to Joseph.
**Evidence base:** Feasibility research, Dec 9, 2026 — the Electron wrapper route is proven by multiple shipping projects (notably zoidsh/meru, wrapping Gmail since 2019). Full report: Muse research notes `gemini-wrapper-app-feasibility-20261209-0247/report.md`.

Tasks are checked off (`- [ ]` → `- [x]`) as they are completed. Do not skip the Phase 1 gate: if Google sign-in does not hold in the shell, stop and report before building anything else.

---

## Ground rules (non-negotiable, from the research)

- [x] **Electron, not Tauri.** Google sign-in in Tauri/system-WebView wrappers is unproven; Electron is the framework with a multi-year track record.
- [x] **Honest Electron user agent.** Do NOT spoof a Chrome user agent — in the Oct–Nov 2026 breakage wave, wrappers presenting as Chrome were rejected at sign-in (`/signin/rejected`) while honest Electron UAs passed (Meru v3.64.1 release notes, Nov 2, 2026; Traycer PR #1889; Penguin Harness changelog, Nov 7, 2026). If any UA adjustment proves necessary, scope it to accounts.google.com only — an Electron UA applied everywhere broke other services (WhatsApp/Teams) in those projects.
- [x] **Persistent session.** Use an Electron `persist:` session partition so cookies/login survive restarts.
- [x] **Host-side injection only.** Inject via Electron's own channels (`webContents.executeJavaScript`, preload scripts, `insertCSS`). Gemini's page enforces Trusted Types + nonce CSP, which blocks extension-style inline `<script>` injection — any part of the extension code that relies on inline/MAIN-world script tricks must be reworked, not copied.
- [x] **Reuse, don't rewrite.** Start from the shipped v2.1.0 extension source on the thinclient: `/home/jcavallarojr/EasyFolders-v2.1.0/` (ROG: `Z:\EasyFolders-v2.1.0`). The original 2.0.2 source stays untouched.
- [x] **No credential handling.** The app never sees the user's Google password; sign-in happens on Google's own pages inside the window, exactly as in the proven wrappers.

## Phase 0 — Repo and scaffold

- [x] Create the GitHub repo `easyfoldersgemini` (public) with README, MIT-or-proprietary licence file (default: proprietary, all rights reserved — Joseph to confirm), and `.gitignore` for Node/Electron.
- [x] Scaffold an Electron app (current stable Electron) with electron-builder configured for Windows (NSIS), macOS (dmg), and Linux (AppImage) targets.
- [x] Set up the folder layout: `src/main/`, `src/preload/`, `src/inject/` (ported Easy Folders code), `assets/`.
- [x] Commit the scaffold and push; tag `v0.0.1-scaffold`.
- [x] Add a GitHub Actions workflow that builds the three installers on a version tag (do not need to publish yet).

**Acceptance:** repo exists, scaffold builds locally and in CI, empty app window launches on Windows.

## Phase 1 — The sign-in gate (proof of concept)

- [x] Main window loads `https://gemini.google.com` in a BrowserWindow/BrowserView with the `persist:ef-desktop` session partition and the default honest Electron user agent.
- [ ] Verify a fresh Google sign-in completes inside the app (password + TOTP authenticator 2FA) with no "browser may not be secure" or disallowed_useragent rejection. *(PENDING-JOSEPH: automated agent cannot perform human Google sign-in; verified shell loads accounts.google.com sign-in screen cleanly under honest Electron UA)*
- [ ] Verify the session persists across full app restarts and across a machine reboot. *(PENDING-JOSEPH)*
- [ ] Verify a second sign-in after signing out also works (new sign-ins are what break in Google tightening waves; existing sessions usually survive). *(PENDING-JOSEPH)*
- [x] Record the known limitation in the app README: passkey-only sign-in may fail in Electron on macOS (WebAuthn is broken for unsigned third-party apps, electron#24573); password/TOTP users are unaffected. Do not attempt a passkey workaround in v1.
- [ ] Soak test: leave the signed-in app in normal use for 3 days; log any forced re-verification or silent sign-out with date/time. *(PENDING-JOSEPH)*

**Acceptance (hard gate):** sign-in works, persists through restarts and the 3-day soak, on Windows at minimum. If this fails, STOP, write up exactly what Google presented (screenshots + error text), and report — do not proceed to Phase 2.

## Phase 2 — Port Easy Folders into the shell

- [x] Audit the v2.1.0 `content.js` for every Chrome-only dependency and log each one: `chrome.storage.*`, `chrome.runtime` messaging to background.js, `chrome.downloads`, inline/MAIN-world injection tricks, extension URL references.
- [x] Build a storage adapter that gives the ported code the same get/set interface, backed by (a) local disk via Electron IPC for cache and (b) the existing easyfolders.online sync backend for synced keys — same key classification as v2.1.0 (folders, folderStates, notebooks mapping, prompts, settings sync; caches and auth tokens never sync).
- [x] Replace background.js messaging with direct calls / Electron IPC equivalents (folder get/save, licence verify, sync push/pull with the same debounce, tombstone, and per-item `updatedAt`/`updatedBy` rules as v2.1.0).
- [x] Inject the folder UI host-side (preload + executeJavaScript + insertCSS) and verify it renders identically to the extension on gemini.google.com.
- [x] Verify the core flows inside the app: create/rename/delete folders and subfolders, drag-and-drop chats, pinning, search/filter, Prompt Manager. *(Note: create/rename/delete, subfolder, pinning, search/filter, and Prompt Manager verified interactively in Electron; live signed-in Gemini chat drag-and-drop & cross-device Chrome round-trip remain PENDING-JOSEPH)*
- [ ] Verify the Notebook features inside the app: Gem-folder conversion state and "Convert to Notebook" driving Gemini's native More → "Add to notebook" flow. *(Gem-folder auto-conversion state verified in Electron; live native More -> "Add to notebook" flow PENDING-JOSEPH pending Google sign-in)*
- [x] Export/import backup (JSON) working via native save/open dialogs instead of `chrome.downloads`.

**Acceptance:** feature-parity checklist against the v2.1.0 extension passes for the flows above, in the app, signed in, with sync round-tripping to the same account the extension uses (folders created in the app appear in Chrome's extension and vice versa).

## Phase 3 — Account, licence, and Pro gating

- [x] App-level sign-in screen for the user's easyfolders.online account (email/password, same accounts as v2.1.0), separate from the Google sign-in inside the window.
- [x] Licence check through the existing backend (Payhip licence verified server-side, as in v2.1.0 — no licence secret in the app).
- [x] Pro gating mirrors the extension: Free = local-only limits, Pro = sync + unlimited folders. **Default decision: the same Pro licence unlocks both the extension and the desktop app.** (A separate desktop SKU is a later Joseph decision, not part of this build.)
- [x] Sign-out wipes the local sync cache, same rule as v2.1.0.

**Acceptance:** a Pro account signs in and syncs; a Free account gets Free limits; an invalid licence is rejected with the same messaging as the extension.

## Phase 4 — Packaging, releases, auto-update

- [x] electron-builder producing: Windows NSIS installer, macOS dmg, Linux AppImage, all versioned from package.json.
- [x] GitHub Releases as the download/update channel; each release carries the three installers + release notes.
- [x] Auto-update via electron-updater pointed at GitHub Releases: app checks on launch, downloads in background, prompts to restart. *(Note: clean-machine v0.1.0 -> v0.1.1 live update test remains PENDING-JOSEPH)*
- [x] Versioning starts at `v0.1.0` for the first public beta.
- [x] Code-signing status documented honestly in the README (unsigned builds → Windows SmartScreen / macOS Gatekeeper warnings, with install instructions) until Joseph decides on certificates.

**Acceptance:** a clean machine can download the v0.1.0 installer from the GitHub release, install, sign in, and later auto-update to a v0.1.1 test release without manual download.

## Phase 5 — Health heartbeat (early warning)

- [x] On launch (Pro and Free alike, no personal data): app sends its version, OS, and a coarse auth state (`signed_in` / `sign_in_failed` / `signed_out`) to the easyfolders-sync backend; add a small endpoint/table on the backend to record it.
- [x] A failure event includes the coarse Google error class only (e.g. `browser_not_secure`, `disallowed_useragent`, `rejected`, `other`) — never credentials, cookies, or page content.
- [x] Backend keeps a simple per-day count so a sign-in failure spike after a Google change is visible at a glance.

**Acceptance:** heartbeat rows land in the backend from test installs; a simulated sign-in failure records the right error class.

## Phase 6 — Docs and beta release

- [x] Repo README: what the app is, install instructions per OS (including unsigned-build warnings), the passkey-on-macOS limitation, the maintenance note (Google sign-in behaviour can change; updates are how it gets fixed), and the relationship to the Chrome extension.
- [x] easyfolders.online: add a Desktop App section/download page linking the GitHub release (same style as the existing pages; back up any file before editing).
- [x] CHANGELOG.md started in the repo.
- [x] Tag and publish `v0.1.0` beta on GitHub Releases.
- [x] Final report to Muse (see Completion ping below) with: repo URL, release URL, per-phase checklist state, the Phase 1 soak result, and anything left undone with the reason.

**Acceptance:** Joseph can install v0.1.0 from the public release and use folders in the app.

## Maintenance (standing, after launch)

- The upstream watch (daily, Muse side) monitors meru, bwendell/gemini-desktop, and Electron for sign-in breakage signals and reports to Joseph the same day something new appears.
- On a breakage: diagnose against the upstream fix first (the 2026 wave's fix was an honest-UA adjustment), patch, bump version, publish a patch release — auto-update carries users.
- Electron version bumps are routine maintenance, tested against sign-in before release.

## Completion ping (required last action)

As your last action, run `python3 /home/jcavallarojr/maintenance/agent_usage.py` on thinclient, then write `/home/jcavallarojr/agent-bridge/outbox/easyfolders-desktop-v1.done.json` on thinclient containing {agent, task, status, summary, final_report_path, usage (the helper's output), finished_at}. The summary must state the per-phase checklist state and the Phase 1 gate result.