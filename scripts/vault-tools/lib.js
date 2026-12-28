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
// Each entry is a path prefix and the matching git glob, so whole folders are
// excluded with one pathspec instead of one per file.
// Each prefix pairs with globs covering both a file (`workspace.json`) and
// anything nested under a folder of that name (`workspaces/x`), matching isExcluded().
const EXCLUDED_PREFIXES = [
    { prefix: '.trash/', globs: ['.trash/**'] },
    { prefix: '.obsidian/workspace', globs: ['.obsidian/workspace*', '.obsidian/workspace*/**'] },
    { prefix: '.obsidian/cache', globs: ['.obsidian/cache*', '.obsidian/cache*/**'] }
];

function isExcluded(relPath, extraFiles = []) {
    return CREDENTIAL_FILES.includes(relPath) || extraFiles.includes(relPath) ||
        EXCLUDED_PREFIXES.some(({ prefix }) => relPath.startsWith(prefix));
}

// git pathspecs that leave out everything isExcluded() matches
function exclusionPathspecs(extraFiles = []) {
    return [
        ...[...CREDENTIAL_FILES, ...extraFiles].map(f => `:(exclude,literal)${f}`),
        ...EXCLUDED_PREFIXES.flatMap(({ globs }) => globs.map(glob => `:(exclude,glob)${glob}`))
    ];
}

// Syncthing's config lives in different places on macOS and Linux
const SYNCTHING_CONFIGS = [
    path.join(HOME, 'Library', 'Application Support', 'Syncthing', 'config.xml'),
    path.join(HOME, '.local', 'state', 'syncthing', 'config.xml'),
    path.join(HOME, '.config', 'syncthing', 'config.xml')
];

// Folder paths Syncthing syncs, read from its config (paths only, nothing else).
function syncthingFolders(configPaths = SYNCTHING_CONFIGS) {
    const folders = [];
    for (const configPath of configPaths) {
        let xml;
        try { xml = fs.readFileSync(configPath, 'utf8'); } catch { continue; }
        for (const match of xml.matchAll(/<folder\b[^>]*\bpath="([^"]+)"/g)) folders.push(match[1].replace(/^~/, HOME));
    }
    return folders;
}

// Resolve symlinks even when the path doesn't exist yet, by resolving its
// nearest existing ancestor; a symlink must not smuggle a copy into a synced folder.
function realPath(p) {
    let current = path.resolve(p);
    const missing = [];
    while (!fs.existsSync(current)) {
        missing.unshift(path.basename(current));
        const parent = path.dirname(current);
        if (parent === current) break;
        current = parent;
    }
    return path.join(fs.realpathSync.native(current), ...missing);
}

function isInside(child, parent) {
    const rel = path.relative(parent, child);
    return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

// Returns a reason string when `dest` must not be written to, otherwise null.
function forbiddenDestReason(dest, { source, extraForbidden = syncthingFolders() } = {}) {
    const resolved = realPath(dest);
    if (source) {
        const src = realPath(source);
        if (isInside(resolved, src) || isInside(src, resolved)) return `destination overlaps the source vault (${source})`;
    }
    for (const folder of [...ALWAYS_FORBIDDEN, ...extraForbidden]) {
        if (isInside(resolved, realPath(folder))) return `destination is inside a synced folder (${folder})`;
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

// A test vault enables no plugins until a run switches some on, so opening it
// by hand can never start Git, Local REST API or anything else unasked.
// The source vault's list is kept so full/control runs can still use it.
function pluginBaseline(communityPluginsText) {
    return { enabled: [], sourcePlugins: communityPluginsText == null ? [] : JSON.parse(communityPluginsText) };
}

module.exports = { pluginBaseline, CREDENTIAL_FILES, isExcluded, exclusionPathspecs, syncthingFolders, forbiddenDestReason, snapshot, diffSnapshots };
