// Shared helpers for the plugin-agnostic vault tools. No dependency on the plugin.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const HOME = os.homedir();

// Folders that sync to other devices. A derived vault inside any of them would
// push test writes everywhere, which is exactly what these tools exist to avoid.
const ALWAYS_FORBIDDEN = [
    path.join(HOME, 'Documents'),
    path.join(HOME, 'Desktop'),
    path.join(HOME, 'Library', 'Mobile Documents')
];

// Plugin settings files that hold credentials. Never copied into a derived vault.
const CREDENTIAL_FILES = [
    '.obsidian/plugins/obsidian-local-rest-api/data.json',
    '.obsidian/plugins/readwise-official/data.json',
    '.obsidian/plugins/obsidian-toggl-integration/data.json'
];

// Paths that are machine-specific or caches, so they make no sense in a copy.
const EXCLUDED_PREFIXES = ['.trash/', '.obsidian/workspace', '.obsidian/cache'];

function isExcluded(relPath) {
    return CREDENTIAL_FILES.includes(relPath) || EXCLUDED_PREFIXES.some(p => relPath.startsWith(p));
}

// Folder paths Syncthing syncs, read from its config (paths only, nothing else).
function syncthingFolders(configPath = path.join(HOME, 'Library', 'Application Support', 'Syncthing', 'config.xml')) {
    let xml;
    try { xml = fs.readFileSync(configPath, 'utf8'); } catch { return []; }
    const folders = [];
    for (const match of xml.matchAll(/<folder\b[^>]*\bpath="([^"]+)"/g)) folders.push(match[1].replace(/^~/, HOME));
    return folders;
}

function isInside(child, parent) {
    const rel = path.relative(parent, child);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Returns a reason string when `dest` must not be written to, otherwise null.
function forbiddenDestReason(dest, { source, extraForbidden = syncthingFolders() } = {}) {
    const resolved = path.resolve(dest);
    if (source && (isInside(resolved, path.resolve(source)) || isInside(path.resolve(source), resolved))) {
        return `destination overlaps the source vault (${source})`;
    }
    for (const folder of [...ALWAYS_FORBIDDEN, ...extraForbidden]) {
        if (isInside(resolved, path.resolve(folder))) return `destination is inside a synced folder (${folder})`;
    }
    return null;
}

function sha256(filePath) {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// Every file in the vault except git internals, keyed by vault-relative path.
function snapshot(vaultDir) {
    const files = {};
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            const rel = path.relative(vaultDir, full).split(path.sep).join('/');
            if (rel === '.git' || rel.startsWith('.git/')) continue;
            if (entry.isDirectory()) walk(full);
            else if (entry.isFile()) {
                const stat = fs.statSync(full);
                files[rel] = { mtimeMs: stat.mtimeMs, size: stat.size, sha256: sha256(full) };
            }
        }
    };
    walk(vaultDir);
    return { vault: path.resolve(vaultDir), takenAt: new Date().toISOString(), files };
}

// Content changes count as writes; a new mtime on identical content is listed apart.
function diffSnapshots(before, after) {
    const result = { added: [], removed: [], contentChanged: [], touchedOnly: [] };
    for (const [rel, b] of Object.entries(before.files)) {
        const a = after.files[rel];
        if (!a) result.removed.push(rel);
        else if (a.sha256 !== b.sha256) result.contentChanged.push(rel);
        else if (a.mtimeMs !== b.mtimeMs) result.touchedOnly.push(rel);
    }
    for (const rel of Object.keys(after.files)) if (!before.files[rel]) result.added.push(rel);
    for (const list of Object.values(result)) list.sort();
    return result;
}

module.exports = { CREDENTIAL_FILES, isExcluded, syncthingFolders, forbiddenDestReason, snapshot, diffSnapshots };
