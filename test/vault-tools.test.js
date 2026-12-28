const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { isExcluded, forbiddenDestReason, snapshot, diffSnapshots, pluginBaseline } = require('../scripts/vault-tools/lib.js');

const HOME = os.homedir();

test('derive refuses destinations inside synced folders', () => {
    const synced = ['/Users/someone/MarkBrain'];
    assert.match(forbiddenDestReason('/Users/someone/MarkBrain/copy', { extraForbidden: synced }), /synced folder/);
    assert.match(forbiddenDestReason(path.join(HOME, 'Documents', 'vault'), { extraForbidden: [] }), /synced folder/);
    assert.match(forbiddenDestReason(path.join(HOME, 'Desktop', 'vault'), { extraForbidden: [] }), /synced folder/);
});

test('derive refuses a destination that overlaps the source vault', () => {
    assert.match(forbiddenDestReason('/vaults/src/inner', { source: '/vaults/src', extraForbidden: [] }), /overlaps/);
    assert.match(forbiddenDestReason('/vaults', { source: '/vaults/src', extraForbidden: [] }), /overlaps/);
});

test('derive accepts an unsynced destination elsewhere', () => {
    assert.equal(forbiddenDestReason(path.join(HOME, 'test-vaults', 'snap-1'), { source: path.join(HOME, 'MarkBrain'), extraForbidden: [] }), null);
});

test('credential settings files and caches are excluded; ordinary plugin settings are kept', () => {
    assert.equal(isExcluded('.obsidian/plugins/obsidian-local-rest-api/data.json'), true);
    assert.equal(isExcluded('.obsidian/plugins/readwise-official/data.json'), true);
    assert.equal(isExcluded('.trash/old.md'), true);
    assert.equal(isExcluded('.obsidian/workspace.json'), true);
    assert.equal(isExcluded('.obsidian/plugins/quick-para/data.json'), false);
    assert.equal(isExcluded('3 - RESOURCES/Note.md'), false);
});

test('a snapshot diff separates content writes from mtime-only touches', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-writes-'));
    const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
    write('a.md', 'alpha');
    write('b.md', 'bravo');
    write('c.md', 'charlie');
    write('.git/HEAD', 'ignored');
    const before = snapshot(dir);

    write('a.md', 'alpha changed');
    const later = new Date(Date.now() + 60_000);
    fs.utimesSync(path.join(dir, 'b.md'), later, later);
    fs.rmSync(path.join(dir, 'c.md'));
    write('d.md', 'delta');
    const after = snapshot(dir);

    assert.deepEqual(diffSnapshots(before, after), {
        added: ['d.md'],
        removed: ['c.md'],
        contentChanged: ['a.md'],
        touchedOnly: ['b.md']
    });
    assert.equal(Object.keys(before.files).includes('.git/HEAD'), false);
});

test('derive refuses a destination reached through a symlink into a synced folder', () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vault-derive-')));
    const synced = path.join(root, 'Synced');
    fs.mkdirSync(synced);
    fs.symlinkSync(synced, path.join(root, 'innocent-link'));

    assert.match(forbiddenDestReason(path.join(root, 'innocent-link', 'copy'), { extraForbidden: [synced] }), /synced folder/);
});

test('an extra --exclude file is left out like the built-in credential files', () => {
    assert.equal(isExcluded('.obsidian/plugins/some-sync/data.json', ['.obsidian/plugins/some-sync/data.json']), true);
    assert.equal(isExcluded('.obsidian/plugins/some-sync/data.json'), false);
});

test('nested workspace and cache folders are excluded by both the check and the git pathspecs', () => {
    const { exclusionPathspecs } = require('../scripts/vault-tools/lib.js');
    assert.equal(isExcluded('.obsidian/workspaces/layout.json'), true);
    assert.ok(exclusionPathspecs().includes(':(exclude,glob).obsidian/workspace*/**'));
});

test('a child folder whose name starts with two dots is still inside its parent', () => {
    assert.match(forbiddenDestReason(path.join(HOME, 'Documents', '..vault'), { extraForbidden: [] }), /synced folder/);
});

test('run-test plugin modes never enable Git or Local REST API', () => {
    const { enabledPluginsFor } = require('../scripts/vault-tools/run-test.js');
    const baseline = ['dataview', 'obsidian-git', 'quick-para', 'obsidian-local-rest-api', 'templater-obsidian'];
    assert.deepEqual(enabledPluginsFor('qp', baseline), ['quick-para']);
    assert.deepEqual(enabledPluginsFor('full', baseline), ['dataview', 'quick-para', 'templater-obsidian']);
    assert.deepEqual(enabledPluginsFor('control', baseline), ['dataview', 'templater-obsidian']);
});

test('run-test counts note writes apart from config changes, including renames', () => {
    const { classifyStatus } = require('../scripts/vault-tools/run-test.js');
    const porcelain = [' M 0 - INBOX/A.md', '?? .obsidian/workspace.json', 'R  new/B.md', 'old/B.md', ' D gone.md', ''].join('\0');
    assert.deepEqual(classifyStatus(porcelain), {
        notes: [{ code: 'M', file: '0 - INBOX/A.md' }, { code: 'R', file: 'new/B.md' }, { code: 'D', file: 'gone.md' }],
        created: [],
        other: [{ code: '??', file: '.obsidian/workspace.json' }]
    });
});

test('run-test counts a new note apart from writes, and keeps the leading dot of the first entry', () => {
    const { classifyStatus } = require('../scripts/vault-tools/run-test.js');
    const porcelain = [' M .obsidian/community-plugins.json', '?? 0 - INBOX/DAILY/2026-12-23.md', ''].join('\0');
    assert.deepEqual(classifyStatus(porcelain), {
        notes: [],
        created: [{ code: '??', file: '0 - INBOX/DAILY/2026-12-23.md' }],
        other: [{ code: 'M', file: '.obsidian/community-plugins.json' }]
    });
});

test('run-test plugin mode "none" enables nothing', () => {
    const { enabledPluginsFor } = require('../scripts/vault-tools/run-test.js');
    assert.deepEqual(enabledPluginsFor('none', ['dataview', 'quick-para']), []);
});

test('run-test enables a named list of plugins from the vault', () => {
    const { enabledPluginsFor } = require('../scripts/vault-tools/run-test.js');
    const source = ['dataview', 'obsidian-tasks-plugin', 'templater-obsidian'];
    assert.deepEqual(enabledPluginsFor('quick-para,obsidian-tasks-plugin', source), ['quick-para', 'obsidian-tasks-plugin']);
});

test('run-test refuses to enable Git or Local REST API even when named', () => {
    const { enabledPluginsFor } = require('../scripts/vault-tools/run-test.js');
    const source = ['obsidian-git', 'obsidian-local-rest-api', 'dataview'];
    assert.throws(() => enabledPluginsFor('quick-para,obsidian-git', source), /obsidian-git/);
    assert.throws(() => enabledPluginsFor('obsidian-local-rest-api', source), /obsidian-local-rest-api/);
});

test('run-test refuses a named plugin the vault does not have, so a typo is not silently skipped', () => {
    const { enabledPluginsFor } = require('../scripts/vault-tools/run-test.js');
    assert.throws(() => enabledPluginsFor('quick-para,datavew', ['dataview']), /datavew/);
});

test('a derived vault starts with no plugins enabled and keeps the source list for later runs', () => {
    assert.deepEqual(pluginBaseline('["dataview","quick-para","obsidian-git"]'),
        { enabled: [], sourcePlugins: ['dataview', 'quick-para', 'obsidian-git'] });
});

test('a vault with no community plugins list derives to an empty baseline', () => {
    assert.deepEqual(pluginBaseline(undefined), { enabled: [], sourcePlugins: [] });
});
