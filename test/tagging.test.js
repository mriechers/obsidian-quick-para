const { test } = require('node:test');
const assert = require('node:assert/strict');

const { TaggingManager, planParaFrontmatter, planParaHistory } = require('../src/index.js');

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

test('history: a move to another PARA location appends one {from, to, date} entry, keeping earlier ones', () => {
    const earlier = [{ from: 'inbox', to: 'areas', date: '2026-01-05' }];
    assert.deepEqual(
        planParaHistory(earlier, { from: 'areas', to: 'archive', date: '2026-12-23' }),
        [{ from: 'inbox', to: 'areas', date: '2026-01-05' }, { from: 'areas', to: 'archive', date: '2026-12-23' }]
    );
    assert.deepEqual(earlier, [{ from: 'inbox', to: 'areas', date: '2026-01-05' }]);
});

test('history: nothing to append for a move within one PARA location, or from or to outside PARA folders', () => {
    assert.equal(planParaHistory([], { from: 'areas', to: 'areas', date: '2026-12-23' }), null);
    assert.equal(planParaHistory([], { from: null, to: 'inbox', date: '2026-12-23' }), null);
    assert.equal(planParaHistory([], { from: 'inbox', to: null, date: '2026-12-23' }), null);
});

test('history: an entry identical to the last one is not repeated (one move seen twice)', () => {
    const history = [{ from: 'inbox', to: 'projects', date: '2026-12-23' }];
    assert.equal(planParaHistory(history, { from: 'inbox', to: 'projects', date: '2026-12-23' }), null);
    // a real move back and forth on the same day is still recorded
    assert.equal(planParaHistory(history, { from: 'projects', to: 'inbox', date: '2026-12-23' }).length, 2);
});

test('history: an existing value that is not a list is left alone rather than overwritten', () => {
    assert.equal(planParaHistory('inbox -> areas', { from: 'areas', to: 'archive', date: '2026-12-23' }), null);
});

const isoDay = /^\d{4}-\d{2}-\d{2}$/;

test('a rename from one PARA location to another records one history entry with the move', async () => {
    const oldPath = '1 - PROJECTS/Website/Launch.md';
    const path = '4 - ARCHIVE/Website/Launch.md';
    const vault = fakeVault({ [path]: { tags: ['all', 'website'], para: 'projects', created: '2025-03-04' } });

    await new TaggingManager(vault.app, SETTINGS).updateParaTags(vault.file(path), { oldPath });

    assert.deepEqual(vault.writes, [path]);
    const [entry, ...rest] = vault.frontmatter(path).para_history;
    assert.deepEqual(rest, []);
    assert.equal(entry.from, 'projects');
    assert.equal(entry.to, 'archive');
    assert.match(entry.date, isoDay);
    assert.equal(vault.frontmatter(path).para, 'archive');
});

test('a create or startup pass that corrects a wrong para records no history (G7: never infer a move)', async () => {
    const path = '3 - RESOURCES/Clippings/Article.md';
    const vault = fakeVault({ [path]: { tags: ['all'], para: 'inbox', created: '2025-03-04' } });

    await new TaggingManager(vault.app, SETTINGS).updateParaTags(vault.file(path));

    assert.equal(vault.frontmatter(path).para, 'resources');
    assert.equal(vault.frontmatter(path).para_history, undefined);
});

test('a rename whose para was already updated still records the move', async () => {
    const oldPath = '0 - INBOX/Idea.md';
    const path = '1 - PROJECTS/Idea.md';
    const vault = fakeVault({ [path]: { tags: ['all'], para: 'projects', created: '2025-03-04' } });

    await new TaggingManager(vault.app, SETTINGS).updateParaTags(vault.file(path), { oldPath });

    assert.deepEqual(vault.writes, [path]);
    assert.deepEqual(vault.frontmatter(path).para_history.map(e => [e.from, e.to]), [['inbox', 'projects']]);
});

test('a rename within one PARA location that changes nothing is not written', async () => {
    const oldPath = '2 - AREAS/Health/Plan.md';
    const path = '2 - AREAS/Health/Plan v2.md';
    const vault = fakeVault({ [path]: { tags: ['all', 'health'], para: 'areas', created: '2025-03-04' } });

    await new TaggingManager(vault.app, SETTINGS).updateParaTags(vault.file(path), { oldPath });

    assert.deepEqual(vault.writes, []);
});
