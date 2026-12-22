const { test } = require('node:test');
const assert = require('node:assert/strict');

const QuickParaPlugin = require('../src/index.js');

async function loadWith(saved) {
    const plugin = new QuickParaPlugin({}, {});
    plugin.loadData = async () => saved;
    await plugin.loadSettings();
    return plugin.settings;
}

test('fresh install (no saved data) loads settings without throwing', async () => {
    const settings = await loadWith(null);

    assert.equal(settings.paraFolders.inbox, '0 - INBOX');
    assert.equal(settings.projectUpdates.kanbanFile, '0 - INBOX/Project Dashboard.md');
});

test('saved data without projectUpdates loads settings without throwing', async () => {
    const settings = await loadWith({ firstRun: false });

    assert.equal(settings.firstRun, false);
    assert.equal(settings.projectUpdates.kanbanFile, '0 - INBOX/Project Dashboard.md');
});

test('saved projectUpdates from an older install are kept', async () => {
    const settings = await loadWith({ projectUpdates: { enabled: true, kanbanFile: 'Board.md', configs: [] } });

    assert.equal(settings.projectUpdates.kanbanFile, 'Board.md');
    assert.equal(settings.projectUpdates.enabled, true);
});

test('a partially saved settings group keeps defaults for its missing keys', async () => {
    const settings = await loadWith({
        paraFolders: { inbox: 'Inbox' },
        tasks: { autoCancelOnArchive: true }
    });

    assert.equal(settings.paraFolders.inbox, 'Inbox');
    assert.equal(settings.paraFolders.archive, '4 - ARCHIVE');
    assert.equal(settings.tasks.autoCancelOnArchive, true);
    assert.equal(settings.tasks.showCancellationNotices, true);
});

test('editing loaded settings does not change the defaults a later load sees', async () => {
    const first = await loadWith(null);
    first.paraFolders.inbox = 'Changed';
    first.tasks.autoCancelOnArchive = true;

    const second = await loadWith(null);

    assert.equal(second.paraFolders.inbox, '0 - INBOX');
    assert.equal(second.tasks.autoCancelOnArchive, false);
});

test('legacy agendaGeneration settings still migrate into projectUpdates', async () => {
    const settings = await loadWith({ agendaGeneration: { enabled: true, kanbanFile: 'Old Board.md' } });

    assert.equal(settings.projectUpdates.kanbanFile, 'Old Board.md');
    assert.equal(settings.projectUpdates.enabled, true);
});
