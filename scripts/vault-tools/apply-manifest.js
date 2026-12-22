#!/usr/bin/env node
// Apply a bulk-move manifest (obsidian-PARA-skills BULK-MOVES.md, manifest_version 1)
// to a derived test vault, as one commit on a new branch. For each move: check the
// note still has the content the manifest was planned against, `git mv` it, set
// exactly the frontmatter keys the manifest lists, and append its para_history entry.
// This stands in for the skills' own apply step, which doesn't exist yet.
//
// Usage: node scripts/vault-tools/apply-manifest.js <derived vault> <manifest.json>
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const YAML = require('yaml');

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/;

// Set keys in a note's frontmatter, leaving the body byte-for-byte unchanged.
function editFrontmatter(text, set, historyEntry) {
    const match = text.match(FRONTMATTER);
    const doc = YAML.parseDocument(match ? match[1] : '');
    for (const [key, value] of Object.entries(set || {})) doc.set(key, value);
    if (historyEntry) {
        const history = doc.get('para_history');
        if (history && YAML.isSeq(history)) history.add(doc.createNode(historyEntry));
        else doc.set('para_history', [historyEntry]);
    }
    const body = match ? text.slice(match[0].length) : text;
    return `---\n${doc.toString({ lineWidth: 0 })}---\n${body}`;
}

function applyManifest(vaultDir, manifest, { branch = `moves/${manifest.id}` } = {}) {
    const git = (...args) => execFileSync('git', ['-C', vaultDir, ...args], { encoding: 'utf8' }).trim();
    if (manifest.manifest_version !== 1) throw new Error(`Unsupported manifest_version ${manifest.manifest_version}`);
    if (git('status', '--porcelain')) throw new Error('Vault has uncommitted changes; reset it first');

    // Check every move before touching anything, so a stale manifest changes nothing
    for (const move of manifest.moves) {
        let blob = '';
        try { blob = git('rev-parse', `HEAD:${move.from}`); } catch { /* missing file */ }
        if (blob !== move.source_blob) throw new Error(`Content changed since the manifest was planned: ${move.from}`);
    }

    git('checkout', '-q', '-b', branch);
    for (const move of manifest.moves) {
        fs.mkdirSync(path.dirname(path.join(vaultDir, move.to)), { recursive: true });
        if (move.from !== move.to) git('mv', move.from, move.to);
        const target = path.join(vaultDir, move.to);
        fs.writeFileSync(target, editFrontmatter(fs.readFileSync(target, 'utf8'), move.frontmatter_set, move.para_history_append));
        git('add', '--', move.to);
    }
    git('-c', 'user.name=apply-manifest', '-c', 'user.email=apply-manifest@localhost', 'commit', '-q', '-m', `apply manifest ${manifest.id} (${manifest.moves.length} moves)`);
    return branch;
}

module.exports = { editFrontmatter, applyManifest };

if (require.main === module) {
    const [vaultDir, manifestPath] = process.argv.slice(2);
    if (!vaultDir || !manifestPath) {
        console.error('Usage: apply-manifest.js <derived vault> <manifest.json>');
        process.exit(2);
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const branch = applyManifest(vaultDir, manifest);
    console.log(`Applied ${manifest.moves.length} moves on branch ${branch}`);
}
