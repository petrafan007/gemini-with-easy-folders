'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { dialog } = require('electron');

/**
 * Decode a data URL (`data:application/json;base64,...`) or accept raw JSON text.
 */
function decodeExportPayload({ dataUrl, content }) {
    if (typeof content === 'string') {
        return Buffer.from(content, 'utf8');
    }
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) {
            throw new Error('Malformed dataUrl');
        }
        const meta = dataUrl.slice(5, commaIdx);
        const body = dataUrl.slice(commaIdx + 1);
        if (meta.includes(';base64')) {
            return Buffer.from(body, 'base64');
        }
        return Buffer.from(decodeURIComponent(body), 'utf8');
    }
    throw new Error('Missing backup payload');
}

/**
 * Show a native Save dialog and write the Easy Folders JSON backup to disk.
 */
async function exportBackupFile(parentWindow, { dataUrl, content, filename }) {
    const defaultName = (typeof filename === 'string' && filename.trim())
        ? path.basename(filename.trim())
        : `EasyFolders_Backup_${new Date().toISOString().split('T')[0]}.json`;

    const result = await dialog.showSaveDialog(parentWindow || undefined, {
        title: 'Export Easy Folders Backup',
        defaultPath: defaultName,
        filters: [
            { name: 'JSON Backup', extensions: ['json'] },
            { name: 'All Files', extensions: ['*'] }
        ]
    });

    if (result.canceled || !result.filePath) {
        return { success: false, cancelled: true };
    }

    const buffer = decodeExportPayload({ dataUrl, content });
    fs.writeFileSync(result.filePath, buffer, 'utf8');
    return { success: true, filePath: result.filePath };
}

/**
 * Show a native Open dialog and read an Easy Folders JSON backup file.
 */
async function importBackupFile(parentWindow) {
    const result = await dialog.showOpenDialog(parentWindow || undefined, {
        title: 'Import Easy Folders Backup',
        properties: ['openFile'],
        filters: [
            { name: 'JSON Backup', extensions: ['json'] },
            { name: 'All Files', extensions: ['*'] }
        ]
    });

    if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
        return { success: false, cancelled: true };
    }

    const filePath = result.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf8');
    return { success: true, filePath, content };
}

module.exports = {
    decodeExportPayload,
    exportBackupFile,
    importBackupFile
};
