#!/usr/bin/env node
// Record every file's content hash and mtime, then report what changed.
// Works on any vault, git or not. Content changes are writes; a new mtime on
// identical content is reported apart, since sync tools may still react to it.
//
// Usage:
//   node scripts/vault-tools/vault-writes.js snapshot <vault> <out.json>
//   node scripts/vault-tools/vault-writes.js diff <before.json> <after.json>
const fs = require('fs');
const { snapshot, diffSnapshots } = require('./lib.js');

const [command, a, b] = process.argv.slice(2);

if (command === 'snapshot' && a && b) {
    const snap = snapshot(a);
    fs.writeFileSync(b, JSON.stringify(snap));
    console.log(`Snapshot of ${Object.keys(snap.files).length} files written to ${b}`);
} else if (command === 'diff' && a && b) {
    const diff = diffSnapshots(JSON.parse(fs.readFileSync(a, 'utf8')), JSON.parse(fs.readFileSync(b, 'utf8')));
    const writes = diff.added.length + diff.removed.length + diff.contentChanged.length;
    for (const [kind, files] of Object.entries(diff)) {
        console.log(`${kind}: ${files.length}`);
        for (const f of files) console.log(`  ${f}`);
    }
    console.log(writes === 0 ? 'RESULT: no writes' : `RESULT: ${writes} write(s)`);
    process.exit(writes === 0 ? 0 : 1);
} else {
    console.error('Usage: vault-writes.js snapshot <vault> <out.json> | diff <before.json> <after.json>');
    process.exit(2);
}
