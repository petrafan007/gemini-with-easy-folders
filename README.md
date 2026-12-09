# Gemini with Easy Folders

*(Formerly **Easy Folders Desktop**)*

A standalone desktop application for **Windows, macOS, and Linux** that wraps [Google Gemini](https://gemini.google.com) in its own dedicated window with **Easy Folders** built in — no Chrome browser or extension installation required.

Download installers from **[GitHub Releases](https://github.com/petrafan007/gemini-with-easy-folders/releases)** or visit **[www.easyfolders.online/desktop.html](https://www.easyfolders.online/desktop.html)**.

---

## Features

- **Dedicated Gemini Workspace:** Wraps `gemini.google.com` in an Electron window with a persistent session (`persist:ef-desktop`) so your Google login stays signed in across restarts.
- **Full Easy Folders v2.1.0 Feature Set:**
  - Color-coded folders and nested subfolders
  - Drag-and-drop conversation organization, pinning, and instant search
  - **Prompt Manager** (`@codename` prompt insertion + PromptLodge browser window)
  - **Notebook-linked Easy Folders** and **Convert to Notebook** (Pro)
  - **Organize with AI** supporting Google Gemini, OpenAI, Anthropic, xAI, and Z.AI (Pro)
  - Native JSON backup Export / Import dialogs
- **Pro Cloud Sync & Account Portal:** Separate app-level Easy Folders Pro Account & Cloud Sync window (`File -> Pro Account & Cloud Sync...`) supporting email/password, TOTP 2FA, Payhip license binding, offline edit queuing, and clean sign-out cache wipe.
- **Automatic Updates:** Built-in `electron-updater` checks GitHub Releases on launch, downloads updates in the background, and prompts to restart.

---

## Relationship to the Chrome Extension

Gemini with Easy Folders is built directly from the shipped **Easy Folders for Gemini v2.1.0** extension architecture and connects to the **same `easyfolders.online` Pro account and Cloud Sync backend**:

- **Same Pro Licence:** One Payhip Pro licence key bound to your Easy Folders account unlocks **both** the Chrome extension and the Desktop app.
- **Cross-Device Sync:** Folders, subfolders, Notebook mappings, prompts, theme preferences, and encrypted AI settings created in the Desktop app sync automatically to the Chrome extension (and vice versa).
- **Free Tier Parity:** Free users get up to 3 folders stored 100% locally on disk with zero cloud sync calls.

---

## Installation

Download the installer for your OS from the **[Latest GitHub Release](https://github.com/petrafan007/gemini-with-easy-folders/releases/latest)**.

> **Code-Signing Status (Beta):** Installers are currently **unsigned** while the beta is validated across platforms. Your OS may display an unrecognized-publisher warning on first run. Follow the OS instructions below to proceed.

### Windows (`Gemini-with-Easy-Folders-<version>-win-x64.exe`)
1. Download and double-click the `.exe` NSIS installer.
2. If **Windows Defender SmartScreen** says *"Windows protected your PC"*:
   - Click **More info**, then click **Run anyway**.
3. Follow the installer wizard and launch **Gemini with Easy Folders** from the Start Menu or Desktop shortcut.

### macOS (`Gemini-with-Easy-Folders-<version>-mac-universal.dmg`)
1. Download the universal `.dmg` (works on both Apple Silicon M-series and Intel Macs) and drag **Gemini with Easy Folders** into **Applications**.
2. On first launch, if **macOS Gatekeeper** warns that the app cannot be opened because the developer cannot be verified:
   - Right-click (or Control-click) **Gemini with Easy Folders** in **Applications** and choose **Open**, then confirm **Open** in the dialog; **or**
   - Open **System Settings -> Privacy & Security**, scroll down, and click **Open Anyway**.

### Linux (`Gemini-with-Easy-Folders-<version>-linux-x86_64.AppImage`)
1. Download the `.AppImage` file.
2. Make it executable and launch it:
   ```bash
   chmod +x Gemini-with-Easy-Folders-*-linux-x86_64.AppImage
   ./Gemini-with-Easy-Folders-*-linux-x86_64.AppImage
   ```
   *(On Debian/Ubuntu 24.04+ systems with strict AppArmor user-namespace rules, if AppImage sandboxing fails to start, install `libfuse2t64` or run with `--appimage-extract`.)*

---

## Known Limitations

- **Passkey-only Google sign-in on macOS:** WebAuthn / passkey sign-in may fail in unsigned third-party Electron apps on macOS (`electron/electron#24573`). Signing in with your Google **password + TOTP authenticator app (2FA)** works normally and is recommended.
- **No Google credential access:** Sign-in happens directly on Google's own pages inside the window; Gemini with Easy Folders never sees or stores your Google password.

---

## Maintenance & Updates

Google occasionally changes `accounts.google.com` sign-in checks or `gemini.google.com` DOM structure. Keeping **Gemini with Easy Folders** updated ensures you receive compatibility fixes quickly:

- The app uses Electron's honest default User-Agent (never spoofing Chrome) and reports a strictly non-PII coarse launch/sign-in status heartbeat (`version`, `os`, `signed_in` / `signed_out` / `sign_in_failed` error class — never credentials, cookies, or page content) so sign-in breakage spikes can be spotted and patched rapidly.
- Updates are delivered automatically via GitHub Releases (`Help -> Check for Updates...` or automatic check on startup).

---

## Architecture & Ground Rules

- **Framework:** Electron (`persist:ef-desktop` session partition).
- **Host-side Injection Only:** Injects CSS via `webContents.insertCSS`, scripts via `webContents.executeJavaScript`, and IPC bridges via isolated `preload` scripts (`contextIsolation: true`, `sandbox: true`) with scoped Trusted Types (`trustedTypes.createPolicy`) support — no `<script>` DOM injection and no weakening of Gemini's CSP.
- **Layout:**
  - `src/main/` — Electron lifecycle, atomic storage, Pro sync service, native backup dialogs, hidden Notebook lookup windows, auto-updater, heartbeat monitor
  - `src/preload/` — Context-isolated preload bridges for Gemini, Account window, and PromptLodge
  - `src/inject/` — Desktop adapter, ported v2.1.0 `content.js`, `styles.css`, and PromptLodge scripts
  - `src/account/` — Dedicated app-level Pro Account & Cloud Sync window
  - `assets/` — App icons and bundled UI graphics

## Development & Testing

```bash
npm install
npm test
npm start
```

Build platform installers locally:

```bash
npm run dist:linux   # Linux AppImage
npm run dist:win     # Windows NSIS installer
npm run dist:mac     # macOS Universal DMG + ZIP
```

## License

Proprietary — All rights reserved (see [LICENSE](LICENSE)).
