'use strict';

const HEARTBEAT_URL = (process.env.EF_HEARTBEAT_URL || 'https://www.easyfolders.online/api/sync/desktop/heartbeat').trim();

const ALLOWED_STATES = new Set(['signed_in', 'sign_in_failed', 'signed_out']);
const ALLOWED_ERROR_CLASSES = new Set(['browser_not_secure', 'disallowed_useragent', 'rejected', 'other']);

function normalizeOs(platform = process.platform) {
    if (platform === 'win32') return 'windows';
    if (platform === 'darwin') return 'macos';
    if (platform === 'linux') return 'linux';
    return 'other';
}

/**
 * Classifies coarse Google auth state from URL + minimal DOM boolean check.
 * Never reads credentials, cookies, emails, or raw page content.
 */
function classifyErrorClassFromSignals({ url = '', hasDisallowedUa = false, hasBrowserNotSecure = false, hasRejectedUrl = false, hasOtherAuthError = false }) {
    const u = String(url).toLowerCase();
    if (hasDisallowedUa || u.includes('disallowed_useragent')) {
        return 'disallowed_useragent';
    }
    if (hasBrowserNotSecure) {
        return 'browser_not_secure';
    }
    if (hasRejectedUrl || u.includes('/signin/rejected')) {
        return 'rejected';
    }
    if (hasOtherAuthError) {
        return 'other';
    }
    return null;
}

/**
 * Sends a non-PII coarse launch/failure heartbeat to easyfolders-sync.
 */
async function sendDesktopHeartbeat({ appVersion, authState, errorClass = null, fetchImpl = fetch, url = HEARTBEAT_URL }) {
    if (!ALLOWED_STATES.has(authState)) return { ok: false, skipped: true };
    const cleanErrorClass = authState === 'sign_in_failed'
        ? (ALLOWED_ERROR_CLASSES.has(errorClass) ? errorClass : 'other')
        : null;

    const payload = {
        version: String(appVersion || '0.0.0').slice(0, 32),
        os: normalizeOs(process.platform),
        authState,
        errorClass: cleanErrorClass
    };

    try {
        const resp = await fetchImpl(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        return { ok: resp.ok, status: resp.status };
    } catch (err) {
        return { ok: false, error: String(err && err.message ? err.message : err) };
    }
}

/**
 * Probes a BrowserWindow on launch and Google auth transitions to report
 * coarse auth state (`signed_in`, `signed_out`, or `sign_in_failed`).
 */
function attachHeartbeatMonitor(win, { appVersion, fetchImpl = fetch, url = HEARTBEAT_URL }) {
    let launchReported = false;
    let lastFailureKey = '';
    let settleTimer = null;

    async function inspectCurrentPage() {
        if (!win || win.isDestroyed()) return;
        const wc = win.webContents;
        const currentUrl = wc.getURL() || '';
        let parsed;
        try {
            parsed = new URL(currentUrl);
        } catch {
            return;
        }

        const host = parsed.hostname.toLowerCase();
        if (host === 'accounts.google.com') {
            let signals;
            try {
                signals = await wc.executeJavaScript(`(() => {
                    const text = (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 4000);
                    return {
                        hasDisallowedUa: /disallowed_useragent/i.test(text),
                        hasBrowserNotSecure: /this browser or app may not be secure|couldn['’]t sign you in/i.test(text),
                        hasOtherAuthError: /error 403|something went wrong.*try again/i.test(text)
                    };
                })()`, false);
            } catch {
                signals = {};
            }

            const errorClass = classifyErrorClassFromSignals({
                url: currentUrl,
                hasDisallowedUa: Boolean(signals?.hasDisallowedUa),
                hasBrowserNotSecure: Boolean(signals?.hasBrowserNotSecure),
                hasRejectedUrl: parsed.pathname.includes('/signin/rejected'),
                hasOtherAuthError: Boolean(signals?.hasOtherAuthError)
            });

            if (errorClass) {
                const key = `fail:${errorClass}`;
                if (lastFailureKey !== key) {
                    lastFailureKey = key;
                    launchReported = true;
                    await sendDesktopHeartbeat({
                        appVersion,
                        authState: 'sign_in_failed',
                        errorClass,
                        fetchImpl,
                        url
                    });
                }
                return;
            }

            if (!launchReported) {
                launchReported = true;
                await sendDesktopHeartbeat({
                    appVersion,
                    authState: 'signed_out',
                    fetchImpl,
                    url
                });
            }
            return;
        }

        if (host === 'gemini.google.com' || host.endsWith('.gemini.google.com')) {
            if (launchReported) return;
            let stateSignals;
            try {
                stateSignals = await wc.executeJavaScript(`(() => {
                    const hasSignInCta = Boolean(
                        document.querySelector('a[href*="accounts.google.com/ServiceLogin"]') ||
                        Array.from(document.querySelectorAll('a, button')).find((el) => /^sign in$/i.test((el.textContent || '').trim()))
                    );
                    const hasAccountBadge = !hasSignInCta && Boolean(document.querySelector('[aria-label^="Google Account:" i]'));
                    return { hasAccountBadge, hasSignInCta };
                })()`, false);
            } catch {
                return;
            }

            if (stateSignals?.hasSignInCta) {
                launchReported = true;
                await sendDesktopHeartbeat({ appVersion, authState: 'signed_out', fetchImpl, url });
            } else if (stateSignals?.hasAccountBadge) {
                launchReported = true;
                await sendDesktopHeartbeat({ appVersion, authState: 'signed_in', fetchImpl, url });
            }
        }
    }

    const scheduleInspect = () => {
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
            settleTimer = null;
            void inspectCurrentPage();
        }, 2500);
        if (settleTimer.unref) settleTimer.unref();
    };

    win.webContents.on('did-finish-load', scheduleInspect);
    win.webContents.on('did-navigate-in-page', scheduleInspect);
}

module.exports = {
    HEARTBEAT_URL,
    ALLOWED_STATES,
    ALLOWED_ERROR_CLASSES,
    normalizeOs,
    classifyErrorClassFromSignals,
    sendDesktopHeartbeat,
    attachHeartbeatMonitor
};
