'use strict';

const { app, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');

/**
 * Configures GitHub Releases auto-update checks and background download prompts.
 */
function setupAutoUpdater(getMainWindow) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    let manualCheck = false;

    autoUpdater.on('update-available', (info) => {
        if (manualCheck) {
            manualCheck = false;
            const win = getMainWindow();
            void dialog.showMessageBox(win || undefined, {
                type: 'info',
                title: 'Update Available',
                message: `Gemini with Easy Folders v${info.version} is downloading in the background.`,
                detail: 'You will be prompted to restart once the download finishes.'
            });
        }
    });

    autoUpdater.on('update-not-available', () => {
        if (manualCheck) {
            manualCheck = false;
            const win = getMainWindow();
            void dialog.showMessageBox(win || undefined, {
                type: 'info',
                title: 'No Updates Available',
                message: `You are running the latest version (v${app.getVersion()}).`
            });
        }
    });

    autoUpdater.on('error', (err) => {
        console.warn('[Gemini with Easy Folders] Auto-updater error:', err && err.message ? err.message : err);
        if (manualCheck) {
            manualCheck = false;
            const win = getMainWindow();
            void dialog.showMessageBox(win || undefined, {
                type: 'warning',
                title: 'Update Check Failed',
                message: 'Could not check for updates right now.',
                detail: String(err && err.message ? err.message : err)
            });
        }
    });

    autoUpdater.on('update-downloaded', async (info) => {
        const win = getMainWindow();
        const res = await dialog.showMessageBox(win || undefined, {
            type: 'info',
            buttons: ['Restart & Install', 'Later'],
            defaultId: 0,
            cancelId: 1,
            title: 'Update Ready',
            message: `Gemini with Easy Folders v${info.version} is ready to install.`,
            detail: 'Restart the app to apply the update. Your Gemini session and folders are preserved.'
        });
        if (res.response === 0) {
            autoUpdater.quitAndInstall();
        }
    });

    if (app.isPackaged) {
        const timer = setTimeout(() => {
            void autoUpdater.checkForUpdates().catch(() => {});
        }, 5000);
        if (timer.unref) timer.unref();
    }

    return {
        async checkManually() {
            if (!app.isPackaged) {
                const win = getMainWindow();
                await dialog.showMessageBox(win || undefined, {
                    type: 'info',
                    title: 'Development Build',
                    message: `Running unpacked development build (v${app.getVersion()}).`,
                    detail: 'Auto-update checks GitHub Releases on packaged installers.'
                });
                return;
            }
            manualCheck = true;
            try {
                await autoUpdater.checkForUpdates();
            } catch {
                // Handled by error listener
            }
        }
    };
}

module.exports = { setupAutoUpdater };
