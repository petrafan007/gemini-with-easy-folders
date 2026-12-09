# Easy Folders Desktop

A standalone desktop application that wraps Google Gemini (`https://gemini.google.com`) in its own window with the Easy Folders sidebar, Prompt Manager, Notebook-linked folders, and Pro Cloud Sync built in — no Chrome browser or extension installation required.

## Status

Scaffold & initial implementation (see [PLAN.md](PLAN.md)).

## Ground Rules

- **Framework:** Electron (persistent `persist:ef-desktop` session partition).
- **User Agent:** Uses Electron's honest default User-Agent string (never spoofed as Chrome).
- **Host-side Injection:** Easy Folders UI and styles are injected through Electron's preload, `webContents.executeJavaScript`, and `webContents.insertCSS` channels without weakening Gemini's CSP or handling Google credentials.

## Known Limitations

- **Passkey-only Google sign-in on macOS:** WebAuthn / passkey sign-in may fail in unsigned third-party Electron apps on macOS (`electron/electron#24573`). Users signing in with Google password + TOTP authenticator (2FA) are unaffected.

## Development

```bash
npm install
npm start
```

## Building Installers

```bash
npm run dist:linux   # Linux AppImage
npm run dist:win     # Windows NSIS installer
npm run dist:mac     # macOS DMG (universal)
```

## License

Proprietary — All rights reserved (see [LICENSE](LICENSE)).
