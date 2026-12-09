'use strict';

const fs = require('node:fs');
const path = require('node:path');

const LEGACY_USER_DATA_NAMES = ['easy-folders-desktop', 'Easy Folders Desktop'];
const SKIP_ENTRY_NAMES = new Set(['SingletonLock', 'SingletonCookie', 'SingletonSocket']);

/**
 * Returns true when a Electron userData directory contains Easy Folders
 * storage or the Chromium `persist:ef-desktop` partition directory.
 */
function hasUserDataArtifacts(dirPath) {
    if (!dirPath || !fs.existsSync(dirPath)) return false;
    return (
        fs.existsSync(path.join(dirPath, 'ef-storage.json')) ||
        fs.existsSync(path.join(dirPath, 'Partitions', 'ef-desktop'))
    );
}

/**
 * Recursively copies userData entries while skipping Chromium Singleton*
 * lockfiles/sockets and broken symlinks so migration never aborts on locks.
 */
function copyDirSkippingLocks(srcDir, destDir) {
    fs.mkdirSync(destDir, { recursive: true, mode: 0o700 });
    const entries = fs.readdirSync(srcDir, { withFileTypes: true });
    for (const entry of entries) {
        if (SKIP_ENTRY_NAMES.has(entry.name)) continue;
        const srcPath = path.join(srcDir, entry.name);
        const destPath = path.join(destDir, entry.name);
        try {
            const stat = fs.lstatSync(srcPath);
            if (stat.isSymbolicLink()) {
                continue;
            }
            if (stat.isDirectory()) {
                copyDirSkippingLocks(srcPath, destPath);
            } else if (stat.isFile() && !fs.existsSync(destPath)) {
                fs.copyFileSync(srcPath, destPath);
            }
        } catch (err) {
            console.warn('[Gemini with Easy Folders] Skipped userData entry during migration:', srcPath, err && err.message ? err.message : err);
        }
    }
}

/**
 * Migrates v0.1.0 `userData` (such as `Partitions/ef-desktop` and `ef-storage.json`)
 * into the renamed app's `userData` directory when upgrading from Easy Folders Desktop.
 */
function migrateLegacyUserData({ appDataDir, userDataDir, legacyNames = LEGACY_USER_DATA_NAMES } = {}) {
    if (!appDataDir || !userDataDir) {
        return { migrated: false, reason: 'missing-paths' };
    }

    const targetDir = path.resolve(userDataDir);
    if (hasUserDataArtifacts(targetDir)) {
        return { migrated: false, reason: 'target-has-data', targetDir };
    }

    for (const legacyName of legacyNames) {
        const sourceDir = path.resolve(appDataDir, legacyName);
        if (sourceDir === targetDir) continue;
        if (!hasUserDataArtifacts(sourceDir)) continue;

        copyDirSkippingLocks(sourceDir, targetDir);
        return { migrated: true, sourceDir, targetDir };
    }

    return { migrated: false, reason: 'no-legacy-data', targetDir };
}

module.exports = {
    LEGACY_USER_DATA_NAMES,
    hasUserDataArtifacts,
    migrateLegacyUserData
};
