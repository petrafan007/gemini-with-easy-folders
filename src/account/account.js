'use strict';

(function () {
    const api = window.efAccountApi;
    const bannerEl = document.getElementById('banner');
    const contentEl = document.getElementById('content');

    const state = {
        auth: null,
        activeTab: 'login',
        needsTotp: false,
        totpBackupMode: false,
        pendingEmail: '',
        pendingPassword: '',
        totpSetup: null,
        backupCodes: null
    };

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function showBanner(type, message) {
        if (!message) {
            bannerEl.className = 'banner';
            bannerEl.textContent = '';
            return;
        }
        bannerEl.className = `banner show ${type}`;
        bannerEl.textContent = message;
    }

    async function refreshState() {
        const resp = await api.sendRuntimeMessage({ type: 'efAuthGetState' });
        if (resp && resp.ok && resp.authState) {
            state.auth = resp.authState;
        }
        render();
    }

    function renderLoggedOut() {
        const isExpired = Boolean(state.auth && state.auth.sessionExpired);
        if (isExpired && state.auth.email && !state.pendingEmail) {
            state.pendingEmail = state.auth.email;
            state.activeTab = 'login';
        }

        if (state.needsTotp && state.activeTab === 'login') {
            contentEl.innerHTML = `
              <div class="card">
                <h2>Two-Factor Authentication</h2>
                <p class="meta">Enter the verification code for <strong>${escapeHtml(state.pendingEmail)}</strong>.</p>
                <form id="totp-form">
                  <label for="totp-input">${state.totpBackupMode ? 'Recovery Backup Code' : '6-Digit Authenticator Code'}</label>
                  <input type="text" id="totp-input" ${state.totpBackupMode ? 'placeholder="ABCDE-12345"' : 'inputmode="numeric" maxlength="6" placeholder="000000"'} required />
                  <div class="row">
                    <button type="submit" class="primary" style="flex:1;">Verify &amp; Sign In</button>
                    <button type="button" id="totp-back" class="secondary">Back</button>
                  </div>
                </form>
                <div style="margin-top:12px;">
                  <button type="button" id="totp-toggle" class="link-btn">
                    ${state.totpBackupMode ? 'Use 6-digit authenticator code' : 'Use a recovery backup code instead'}
                  </button>
                </div>
              </div>
            `;

            document.getElementById('totp-toggle').addEventListener('click', () => {
                state.totpBackupMode = !state.totpBackupMode;
                render();
            });
            document.getElementById('totp-back').addEventListener('click', () => {
                state.needsTotp = false;
                state.pendingPassword = '';
                state.totpBackupMode = false;
                render();
            });
            document.getElementById('totp-form').addEventListener('submit', async (e) => {
                e.preventDefault();
                const code = (document.getElementById('totp-input').value || '').trim();
                const payload = {
                    type: 'efAuthLogin',
                    email: state.pendingEmail,
                    password: state.pendingPassword
                };
                if (state.totpBackupMode) payload.backupCode = code;
                else payload.totpCode = code.replace(/\D/g, '');

                const res = await api.sendRuntimeMessage(payload);
                if (res && res.ok) {
                    state.needsTotp = false;
                    state.pendingPassword = '';
                    state.auth = res.authState;
                    showBanner('success', res.needsLicenseBind ? 'Signed in! Bind your Payhip Pro key below.' : 'Signed in and Pro Cloud Sync is active!');
                    render();
                } else {
                    showBanner('error', (res && res.message) || 'Invalid authenticator or backup code.');
                }
            });
            return;
        }

        const expiredNotice = isExpired ? `
          <div class="banner show error">
            Your Easy Folders session expired. Sign in again to reconnect Cloud Sync. Your local folders are preserved.
          </div>` : '';

        let formHtml = '';
        if (state.activeTab === 'forgot') {
            formHtml = `
              <form id="forgot-form">
                <label for="forgot-email">Easy Folders Account Email</label>
                <input type="email" id="forgot-email" value="${escapeHtml(state.pendingEmail)}" required placeholder="you@example.com" />
                <button type="submit" class="primary">Send Password Reset Email</button>
              </form>
            `;
        } else {
            const isRegister = state.activeTab === 'register';
            formHtml = `
              <form id="auth-form">
                <label for="auth-email">Email Address</label>
                <input type="email" id="auth-email" value="${escapeHtml(state.pendingEmail)}" required placeholder="you@example.com" />
                <label for="auth-password">Password ${isRegister ? '(min 8 characters)' : ''}</label>
                <input type="password" id="auth-password" required ${isRegister ? 'minlength="8"' : ''} placeholder="••••••••" />
                <button type="submit" class="primary">${isRegister ? 'Create Account' : 'Sign In'}</button>
              </form>
              <div class="space-between" style="margin-top:12px;">
                <button type="button" id="resend-btn" class="link-btn">Resend verification email</button>
                <button type="button" id="web-portal-btn" class="link-btn">Open web portal ↗</button>
              </div>
            `;
        }

        contentEl.innerHTML = `
          ${expiredNotice}
          <div class="card">
            <div class="tabs">
              <button type="button" class="tab-btn ${state.activeTab === 'login' ? 'active' : ''}" data-tab="login">Sign In</button>
              <button type="button" class="tab-btn ${state.activeTab === 'register' ? 'active' : ''}" data-tab="register">Create Account</button>
              <button type="button" class="tab-btn ${state.activeTab === 'forgot' ? 'active' : ''}" data-tab="forgot">Forgot Password</button>
            </div>
            ${formHtml}
          </div>
          <div class="card">
            <div class="space-between">
              <div>
                <strong>Free Tier</strong>
                <div class="meta">Local-only storage (up to 3 folders, zero sync network calls).</div>
              </div>
              <span class="badge free">Local-Only</span>
            </div>
          </div>
        `;

        contentEl.querySelectorAll('.tab-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.activeTab = btn.dataset.tab;
                showBanner('', '');
                render();
            });
        });

        const forgotForm = document.getElementById('forgot-form');
        if (forgotForm) {
            forgotForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = document.getElementById('forgot-email').value.trim();
                const res = await api.sendRuntimeMessage({ type: 'efAuthForgotPassword', email });
                showBanner(res && res.ok ? 'info' : 'error', (res && res.message) || 'Could not send reset email.');
            });
            return;
        }

        const authForm = document.getElementById('auth-form');
        authForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('auth-email').value.trim();
            const password = document.getElementById('auth-password').value;
            state.pendingEmail = email;

            if (state.activeTab === 'register') {
                const res = await api.sendRuntimeMessage({ type: 'efAuthRegister', email, password });
                if (res && res.ok) {
                    state.activeTab = 'login';
                    showBanner('success', res.message || 'Verification email sent! Verify your email, then sign in.');
                    render();
                } else {
                    showBanner('error', (res && res.message) || 'Registration failed.');
                }
                return;
            }

            const res = await api.sendRuntimeMessage({ type: 'efAuthLogin', email, password });
            if (res && res.ok) {
                state.needsTotp = false;
                state.pendingPassword = '';
                state.auth = res.authState;
                showBanner('success', res.needsLicenseBind ? 'Signed in! Bind your Payhip Pro license key below.' : 'Signed in and Pro Cloud Sync is active!');
                render();
            } else if (res && res.totpRequired) {
                state.pendingPassword = password;
                state.needsTotp = true;
                state.totpBackupMode = false;
                showBanner('info', 'Enter your two-factor authentication code.');
                render();
            } else {
                showBanner('error', (res && res.message) || 'Sign-in failed.');
            }
        });

        document.getElementById('resend-btn').addEventListener('click', async () => {
            const email = (document.getElementById('auth-email').value || '').trim();
            if (!email) {
                showBanner('error', 'Enter your email address first.');
                return;
            }
            const res = await api.sendRuntimeMessage({ type: 'efAuthResendVerification', email });
            showBanner(res && res.ok ? 'info' : 'error', (res && res.message) || 'Could not resend verification email.');
        });

        document.getElementById('web-portal-btn').addEventListener('click', () => {
            void api.openExternal('https://www.easyfolders.online/account');
        });
    }

    function renderLoggedIn() {
        const auth = state.auth;
        const proBadge = auth.proActive
            ? `<span class="badge ok">${auth.role === 'admin' ? 'Admin Pro' : 'Pro Active'}</span>`
            : `<span class="badge warn">Free / License Unbound</span>`;

        const syncHtml = auth.proActive ? `
          <div class="card">
            <div class="space-between">
              <h2>Cloud Sync</h2>
              <span class="meta" style="margin:0;">Revision ${auth.baseRevision || 0}</span>
            </div>
            <div class="meta">Status: <strong>${escapeHtml(auth.syncStatus?.message || 'Ready')}</strong></div>
            <div class="meta">Last synced: ${auth.syncStatus?.lastSyncedAt ? escapeHtml(new Date(auth.syncStatus.lastSyncedAt).toLocaleString()) : 'Not synced yet'}</div>
            <label style="display:flex;align-items:center;gap:8px;margin:10px 0 14px;cursor:pointer;">
              <input type="checkbox" id="sync-toggle" ${auth.syncEnabled ? 'checked' : ''} style="width:auto;margin:0;" />
              <span>Automatically sync folders, notebooks, prompts, and settings</span>
            </label>
            <button type="button" id="sync-now-btn" class="primary">Sync Now</button>
          </div>
        ` : `
          <div class="card">
            <h2>Activate Easy Folders Pro</h2>
            <p class="meta">Bind your Payhip Pro license key once to unlock unlimited folders, subfolders, Notebook-linked folders, Prompt Manager, AI Organization, and Cloud Sync across both Chrome and Desktop.</p>
            <form id="bind-form">
              <label for="license-key">Payhip License Key</label>
              <input type="text" id="license-key" value="${escapeHtml(auth.legacyKey || '')}" placeholder="Enter Payhip license key" required />
              <div class="row">
                <button type="submit" class="primary" style="flex:1;">Verify &amp; Bind License</button>
                <button type="button" id="buy-pro-btn" class="secondary">Get Pro ($19.99) ↗</button>
              </div>
            </form>
          </div>
        `;

        let tfaHtml = '';
        if (state.backupCodes) {
            tfaHtml = `
              <p class="meta"><strong>Two-factor authentication is now enabled.</strong> Save these one-time recovery backup codes somewhere safe:</p>
              <div class="backup-codes">${state.backupCodes.map((c) => `<div>${escapeHtml(c)}</div>`).join('')}</div>
              <button type="button" id="dismiss-codes-btn" class="secondary">Done</button>
            `;
        } else if (state.totpSetup) {
            tfaHtml = `
              <p class="meta">Scan this QR code in Google Authenticator, Authy, or 1Password, or enter secret: <code>${escapeHtml(state.totpSetup.secret)}</code></p>
              <div class="qr-box"><img src="${state.totpSetup.qrDataUrl}" alt="2FA QR Code" width="180" height="180" /></div>
              <form id="enable-2fa-form">
                <label for="confirm-2fa-code">6-Digit Code</label>
                <input type="text" id="confirm-2fa-code" inputmode="numeric" maxlength="6" placeholder="000000" required />
                <div class="row">
                  <button type="submit" class="primary" style="flex:1;">Confirm &amp; Enable 2FA</button>
                  <button type="button" id="cancel-2fa-btn" class="secondary">Cancel</button>
                </div>
              </form>
            `;
        } else if (auth.totpEnabled) {
            tfaHtml = `
              <p class="meta">Authenticator 2FA is <strong>enabled</strong>.</p>
              <form id="disable-2fa-form">
                <label for="dis-pw">Current Password</label>
                <input type="password" id="dis-pw" required />
                <label for="dis-code">6-Digit 2FA Code (or Backup Code)</label>
                <input type="text" id="dis-code" required />
                <button type="submit" class="danger">Disable 2FA</button>
              </form>
            `;
        } else {
            tfaHtml = `
              <p class="meta">Add an extra layer of protection to your Easy Folders Pro account.</p>
              <button type="button" id="start-2fa-btn" class="secondary">Set Up Authenticator 2FA</button>
            `;
        }

        contentEl.innerHTML = `
          <div class="card">
            <div class="space-between">
              <div>
                <div style="font-size:16px;font-weight:700;">${escapeHtml(auth.email)}</div>
                <div class="meta" style="margin-top:4px;">${proBadge}</div>
              </div>
              <div class="row">
                <button type="button" id="signout-btn" class="danger">Sign Out (Wipe Local)</button>
              </div>
            </div>
          </div>
          ${syncHtml}
          <div class="card">
            <h2>Two-Factor Authentication (2FA)</h2>
            ${tfaHtml}
          </div>
          <div class="card">
            <h2>Change Password</h2>
            <form id="pw-form">
              <label for="cur-pw">Current Password</label>
              <input type="password" id="cur-pw" required />
              <label for="new-pw">New Password (min 8 chars)</label>
              <input type="password" id="new-pw" minlength="8" required />
              <button type="submit" class="secondary">Update Password</button>
            </form>
          </div>
        `;

        document.getElementById('signout-btn').addEventListener('click', async () => {
            await api.sendRuntimeMessage({ type: 'efAuthLogout', allDevices: false });
            state.totpSetup = null;
            state.backupCodes = null;
            showBanner('info', 'Signed out and wiped local sync cache.');
            await refreshState();
        });

        const syncToggle = document.getElementById('sync-toggle');
        if (syncToggle) {
            syncToggle.addEventListener('change', async () => {
                const res = await api.sendRuntimeMessage({ type: 'efSetSyncEnabled', enabled: syncToggle.checked });
                if (res && res.authState) {
                    state.auth = res.authState;
                    render();
                }
            });
        }

        const syncNowBtn = document.getElementById('sync-now-btn');
        if (syncNowBtn) {
            syncNowBtn.addEventListener('click', async () => {
                syncNowBtn.disabled = true;
                syncNowBtn.textContent = 'Syncing...';
                const res = await api.sendRuntimeMessage({ type: 'efSyncNow' });
                if (res && res.authState) state.auth = res.authState;
                showBanner(res && res.ok ? 'success' : 'error', res && res.ok ? 'Cloud Sync complete.' : ((res && res.error) || 'Sync failed.'));
                render();
            });
        }

        const bindForm = document.getElementById('bind-form');
        if (bindForm) {
            bindForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const licenseKey = document.getElementById('license-key').value.trim();
                const res = await api.sendRuntimeMessage({ type: 'efAuthBindLicense', licenseKey });
                if (res && res.ok) {
                    state.auth = res.authState;
                    showBanner('success', 'Pro license verified and bound! Cloud Sync is now active.');
                    render();
                } else {
                    showBanner('error', (res && res.message) || 'Could not bind license key.');
                }
            });
            document.getElementById('buy-pro-btn').addEventListener('click', () => {
                void api.openExternal('https://payhip.com/b/7fVcq');
            });
        }

        const start2faBtn = document.getElementById('start-2fa-btn');
        if (start2faBtn) {
            start2faBtn.addEventListener('click', async () => {
                const res = await api.sendRuntimeMessage({ type: 'ef2faSetup' });
                if (res && res.ok) {
                    state.totpSetup = res;
                    render();
                } else {
                    showBanner('error', (res && res.message) || 'Could not start 2FA setup.');
                }
            });
        }

        const cancel2faBtn = document.getElementById('cancel-2fa-btn');
        if (cancel2faBtn) {
            cancel2faBtn.addEventListener('click', () => {
                state.totpSetup = null;
                render();
            });
        }

        const enable2faForm = document.getElementById('enable-2fa-form');
        if (enable2faForm) {
            enable2faForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const code = document.getElementById('confirm-2fa-code').value.replace(/\D/g, '');
                const res = await api.sendRuntimeMessage({ type: 'ef2faEnable', code });
                if (res && res.ok) {
                    state.totpSetup = null;
                    state.backupCodes = res.backupCodes || [];
                    state.auth = res.authState;
                    showBanner('success', 'Two-factor authentication enabled.');
                    render();
                } else {
                    showBanner('error', (res && res.message) || 'Invalid 2FA code.');
                }
            });
        }

        const dismissCodesBtn = document.getElementById('dismiss-codes-btn');
        if (dismissCodesBtn) {
            dismissCodesBtn.addEventListener('click', () => {
                state.backupCodes = null;
                render();
            });
        }

        const disable2faForm = document.getElementById('disable-2fa-form');
        if (disable2faForm) {
            disable2faForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const password = document.getElementById('dis-pw').value;
                const val = document.getElementById('dis-code').value.trim();
                const payload = { type: 'ef2faDisable', password };
                if (/^\d{6}$/.test(val)) payload.code = val;
                else payload.backupCode = val;
                const res = await api.sendRuntimeMessage(payload);
                if (res && res.ok) {
                    state.auth = res.authState;
                    showBanner('info', 'Two-factor authentication disabled.');
                    render();
                } else {
                    showBanner('error', (res && res.message) || 'Could not disable 2FA.');
                }
            });
        }

        document.getElementById('pw-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const currentPassword = document.getElementById('cur-pw').value;
            const newPassword = document.getElementById('new-pw').value;
            const res = await api.sendRuntimeMessage({ type: 'efAuthChangePassword', currentPassword, newPassword });
            if (res && res.ok) {
                showBanner('success', res.message || 'Password updated.');
                e.target.reset();
            } else {
                showBanner('error', (res && res.message) || 'Could not update password.');
            }
        });
    }

    function render() {
        const auth = state.auth;
        if (!auth || !auth.signedIn || auth.sessionExpired) {
            renderLoggedOut();
        } else {
            renderLoggedIn();
        }
    }

    api.onRuntimeMessage((msg) => {
        if (msg && msg.type === 'authStateChanged' && msg.authState) {
            state.auth = msg.authState;
            render();
        }
    });

    void refreshState();
})();
