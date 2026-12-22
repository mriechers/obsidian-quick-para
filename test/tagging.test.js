const { test } = require('node:test');
const assert = require('node:assert/strict');

const { TaggingManager, planParaFrontmatter } = require('../src/index.js');

const SETTINGS = {
    paraFolders: {
        inbox: '0 - INBOX',
        projects: '1 - PROJECTS',
        areas: '2 - AREAS',
        resources: '3 - RESOURCES',
        archive: '4 - ARCHIVE'
    },
    tagging: { propertyName: 'para', persistSubfolderTags: true },
    diagnostics: { profilingEnabled: false }
};

// In-memory stand-in for the parts of Obsidian's App that tagging touches.
// processFrontMatter mutates the stored frontmatter and records each call,
// the way the real one rewrites the note on disk every time it is called.
function fakeVault(notes) {
    const frontmatterByPath = new Map(Object.entries(notes).map(([path, fm]) => [path, structuredClone(fm)]));
    const writes = [];
    const app = {
        metadataCache: {
            getFileCache: (file) => {
                const fm = frontmatterByPath.get(file.path);
                return fm ? { frontmatter: structuredClone(fm) } : null;
            }
        },
        fileManager: {
            processFrontMatter: async (file, fn) => {
                const fm = frontmatterByPath.get(file.path) ?? {};
                fn(fm);
                frontmatterByPath.set(file.path, fm);
                writes.push(file.path);
            }
        },
        vault: { adapter: { stat: async () => ({ ctime: Date.UTC(2026, 0, 2) }) } }
    };
    const file = (path) => ({ path, name: path.split('/').pop(), extension: 'md', stat: { ctime: Date.UTC(2026, 0, 2) } });
    return { app, writes, file, frontmatter: (path) => frontmatterByPath.get(path) };
}

test('a note whose plugin-owned keys already match its folder is not written', async () => {
    const path = '3 - RESOURCES/Cooking/Bread.md';
    const vault = fakeVault({
        [path]: { tags: ['all', 'cooking'], para: 'resources', created: '2025-03-04' }
    });

    await new TaggingManager(vault.app, SETTINGS).updateParaTags(vault.file(path));

    assert.deepEqual(vault.writes, []);
});

test('a note that no longer matches its folder is written once, with the folder-derived values', async () => {
    const path = '4 - ARCHIVE/Old Recipes/Bread.md';
    const vault = fakeVault({
        [path]: { tags: ['all', 'cooking'], para: 'resources', created: '2025-03-04', source: 'kept' }
    });

    await new TaggingManager(vault.app, SETTINGS).updateParaTags(vault.file(path));

    assert.deepEqual(vault.writes, [path]);
    const fm = vault.frontmatter(path);
    assert.equal(fm.para, 'archive');
    assert.deepEqual(fm.tags, ['all', 'cooking', 'old-recipes']);
    assert.match(fm.archived, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(fm.created, '2025-03-04');
    assert.equal(fm.source, 'kept');
});

// Seam A: the planning rules, independent of Obsidian

const RESOURCES_PLAN = { propertyName: 'para', paraLocation: 'resources', subfolderTags: ['cooking'], archiveDate: null, createdDate: '2026-01-02' };

test('plan: nothing to change when the note already matches', () => {
    assert.equal(planParaFrontmatter({ tags: ['all', 'cooking'], para: 'resources', created: '2025-03-04' }, RESOURCES_PLAN), null);
});

test('plan: a wrong para value is corrected to the folder', () => {
    assert.deepEqual(
        planParaFrontmatter({ tags: ['all', 'cooking'], para: 'inbox', created: '2025-03-04' }, RESOURCES_PLAN),
        { para: 'resources' }
    );
});

test('plan: `all` is moved to the front and the context tag added, other tags kept in order', () => {
    assert.deepEqual(
        planParaFrontmatter({ tags: ['bread', 'all'], para: 'resources', created: '2025-03-04' }, RESOURCES_PLAN),
        { tags: ['all', 'bread', 'cooking'] }
    );
});

test('plan: context tags from earlier locations are kept', () => {
    assert.equal(
        planParaFrontmatter({ tags: ['all', 'kitchen-projects', 'cooking'], para: 'resources', created: '2025-03-04' }, RESOURCES_PLAN),
        null
    );
});

test('plan: a missing created date is filled; an existing one is never replaced', () => {
    assert.deepEqual(planParaFrontmatter({ tags: ['all', 'cooking'], para: 'resources' }, RESOURCES_PLAN), { created: '2026-01-02' });
    assert.equal(planParaFrontmatter({ tags: ['all', 'cooking'], para: 'resources', created: '1999-12-31' }, RESOURCES_PLAN), null);
});

test('plan: an existing archived date is kept when the note is in the Archive', () => {
    const archivePlan = { ...RESOURCES_PLAN, paraLocation: 'archive', archiveDate: '2026-12-22' };
    assert.equal(
        planParaFrontmatter({ tags: ['all', 'cooking'], para: 'archive', created: '2025-03-04', archived: '2024-06-01' }, archivePlan),
        null
    );
});

test('plan: never mutates the frontmatter it is given', () => {
    const current = { tags: ['bread'], para: 'inbox' };
    planParaFrontmatter(current, RESOURCES_PLAN);
    assert.deepEqual(current, { tags: ['bread'], para: 'inbox' });
});
