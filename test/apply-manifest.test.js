const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { editFrontmatter, applyManifest } = require('../scripts/vault-tools/apply-manifest.js');

function fixtureVault(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-manifest-'));
    for (const [rel, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    }
    const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base');
    return { dir, git, blob: (rel) => git('rev-parse', `HEAD:${rel}`) };
}

test('editFrontmatter sets keys, appends history, and keeps the body unchanged', () => {
    const before = '---\ntitle: Standup\ntags:\n  - meetings\npara: archive\npara_history:\n  - from: inbox\n    to: archive\n    date: 2026-01-05\n---\n# Standup\n\nBody text.\n';
    const after = editFrontmatter(before, { tags: ['all', 'meetings'], para: 'inbox' }, { from: 'archive', to: 'inbox', date: '2026-12-22' });

    assert.ok(after.endsWith('---\n# Standup\n\nBody text.\n'));
    assert.match(after, /^---\ntitle: Standup\n/);
    assert.match(after, /para: inbox\n/);
    assert.match(after, /tags:\n  - all\n  - meetings\n/);
    assert.match(after, /  - from: inbox\n    to: archive\n    date: 2026-01-05\n  - from: archive\n    to: inbox\n    date: 2026-12-22\n/);
});

test('editFrontmatter adds a frontmatter block to a note that has none', () => {
    assert.equal(editFrontmatter('Just text.\n', { para: 'inbox' }), '---\npara: inbox\n---\nJust text.\n');
});

test('applyManifest moves and edits notes in one commit on a new branch', () => {
    const vault = fixtureVault({ '4 - ARCHIVE/Old/Standup.md': '---\npara: archive\n---\nNotes\n', 'Other.md': 'untouched\n' });
    const manifest = {
        manifest_version: 1,
        id: 'test-moves',
        moves: [{
            from: '4 - ARCHIVE/Old/Standup.md',
            to: '0 - INBOX/MEETINGS/1-2026 MEETINGS/Standup.md',
            source_blob: vault.blob('4 - ARCHIVE/Old/Standup.md'),
            frontmatter_set: { para: 'inbox' },
            para_history_append: { from: 'archive', to: 'inbox', date: '2026-12-22' }
        }]
    };

    assert.equal(applyManifest(vault.dir, manifest), 'moves/test-moves');

    assert.equal(vault.git('rev-parse', '--abbrev-ref', 'HEAD'), 'moves/test-moves');
    assert.equal(vault.git('status', '--porcelain'), '');
    assert.equal(vault.git('rev-list', '--count', 'main..HEAD'), '1');
    assert.equal(fs.existsSync(path.join(vault.dir, '4 - ARCHIVE/Old/Standup.md')), false);
    assert.equal(
        fs.readFileSync(path.join(vault.dir, '0 - INBOX/MEETINGS/1-2026 MEETINGS/Standup.md'), 'utf8'),
        '---\npara: inbox\npara_history:\n  - from: archive\n    to: inbox\n    date: 2026-12-22\n---\nNotes\n'
    );
});

test('applyManifest changes nothing when a note no longer matches the planned content', () => {
    const vault = fixtureVault({ 'A.md': 'one\n', 'B.md': 'two\n' });
    const manifest = {
        manifest_version: 1,
        id: 'stale',
        moves: [
            { from: 'A.md', to: 'x/A.md', source_blob: vault.blob('A.md'), frontmatter_set: { para: 'inbox' } },
            { from: 'B.md', to: 'x/B.md', source_blob: '0000000000000000000000000000000000000000', frontmatter_set: { para: 'inbox' } }
        ]
    };

    assert.throws(() => applyManifest(vault.dir, manifest), /Content changed since the manifest was planned: B\.md/);
    assert.equal(vault.git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
    assert.equal(vault.git('status', '--porcelain'), '');
});
