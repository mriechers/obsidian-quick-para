#!/usr/bin/env node
// Guided write test in a derived vault. The script does all the git and file work;
// you open and close the vault in Obsidian when it asks, so nothing here ever
// automates the Obsidian app (and can't act on any other vault's window).
//
//   startup: open the vault, wait, count writes.
//   merge:   open the vault, merge a bulk-move branch while it's open, wait, count writes.
//   hand:    open the vault, do something by hand (e.g. move one note), close it, see every change.
//
// Derived vaults enable no plugins; --plugins picks what a run switches on:
//   none | qp (Quick PARA alone) | full (the source vault's set) | control (full minus Quick PARA)
//   or a comma-separated list of plugin ids, e.g. quick-para,obsidian-tasks-plugin
// Obsidian Git and Local REST API are never enabled.
//
// A write is any note (.md) whose content differs from the committed state, plus any
// note added or deleted. Notes with a new mtime but identical content are listed apart.
//
// Usage:
//   node scripts/vault-tools/run-test.js <derived vault> startup --plugins qp|full|control [--build <dir>] [--wait 60]
//   node scripts/vault-tools/run-test.js <derived vault> merge --branch <moves branch> --plugins qp|full|control [--build <dir>] [--wait 180]
//   node scripts/vault-tools/run-test.js <derived vault> hand --plugins <mode or ids> [--build <dir>]
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { execFileSync } = require('child_process');
const { forbiddenDestReason } = require('./lib.js');

// Plugins that must never run in a test vault: Git would commit inside the test
// repo, and Local REST API would compete for the live vault's port.
const NEVER_ENABLE = ['obsidian-git', 'obsidian-local-rest-api'];
const PLUGIN_ID = 'quick-para';

function enabledPluginsFor(mode, baseline) {
    const safe = baseline.filter(id => !NEVER_ENABLE.includes(id));
    if (mode === 'none') return [];
    if (mode === 'qp') return [PLUGIN_ID];
    if (mode === 'full') return safe.includes(PLUGIN_ID) ? safe : [...safe, PLUGIN_ID];
    if (mode === 'control') return safe.filter(id => id !== PLUGIN_ID);
    // Otherwise a comma-separated list of plugin ids, e.g. quick-para,obsidian-tasks-plugin
    const named = mode.split(',').map(id => id.trim()).filter(Boolean);
    for (const id of named) {
        if (NEVER_ENABLE.includes(id)) throw new Error(`Refusing to enable ${id} in a test vault`);
        if (id !== PLUGIN_ID && !baseline.includes(id)) throw new Error(`Unknown plugin ${id}: not in this vault's plugin list`);
    }
    return named;
}

// Split `git status --porcelain -z` entries into note writes and everything else.
function classifyStatus(porcelainZ) {
    const notes = [];   // existing notes changed, deleted or renamed: these fail a run
    const created = []; // notes that did not exist before (e.g. Obsidian opening today's daily note)
    const other = [];
    const entries = porcelainZ.split('\0').filter(Boolean);
    for (let i = 0; i < entries.length; i++) {
        const code = entries[i].slice(0, 2);
        const file = entries[i].slice(3);
        if (code[0] === 'R' || code[0] === 'C') i++; // rename/copy carries its source as the next entry
        const entry = { code: code.trim(), file };
        if (!file.endsWith('.md')) other.push(entry);
        else if (code === '??' || code[0] === 'A') created.push(entry);
        else notes.push(entry);
    }
    return { notes, created, other };
}

module.exports = { enabledPluginsFor, classifyStatus, NEVER_ENABLE };

function arg(name, fallback) {
    const i = process.argv.indexOf(`--${name}`);
    if (i === -1) return fallback;
    const value = process.argv[i + 1];
    if (value === undefined || value.startsWith('--')) { console.error(`--${name} needs a value`); process.exit(2); }
    return value;
}

async function main() {
    const [vault, scenario] = process.argv.slice(2);
    const mode = arg('plugins');
    const build = arg('build');
    const branch = arg('branch');
    const waitSeconds = Number(arg('wait', scenario === 'merge' ? 180 : 60));
    if (!vault || !['startup', 'merge', 'hand'].includes(scenario) || !mode || (scenario === 'merge' && !branch)) {
        console.error('Usage: run-test.js <derived vault> startup|merge|hand --plugins none|qp|full|control|<id,id> [--build <dir>] [--branch <moves branch>] [--wait <s>]');
        process.exit(2);
    }

    if (!process.stdin.isTTY && !process.env.RUN_TEST_ALLOW_PIPE) {
        console.error('Run this in a Terminal window: it waits for you to press Enter between steps.');
        process.exit(2);
    }

    // Guard: only ever operate on a vault that vault-derive made
    const vaultDir = path.resolve(vault);
    if (!fs.existsSync(path.join(vaultDir, '.vault-derive.json'))) { console.error('Refusing: not a derived vault (no .vault-derive.json)'); process.exit(1); }
    const reason = forbiddenDestReason(vaultDir);
    if (reason) { console.error(`Refusing: ${reason}`); process.exit(1); }

    const gitRaw = (...args) => execFileSync('git', ['-C', vaultDir, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const git = (...args) => gitRaw(...args).trim();
    const commit = (message) => git('-c', 'user.name=run-test', '-c', 'user.email=run-test@localhost', 'commit', '-q', '--allow-empty', '-m', message);
    // Read answers as a line stream, so typed and piped input both work
    const rl = readline.createInterface({ input: process.stdin });
    const lines = rl[Symbol.asyncIterator]();
    const ask = async (q) => {
        process.stdout.write(`\n>> ${q}\n   Press Enter to continue. `);
        const { done } = await lines.next();
        if (done) throw new Error('Input ended before the run finished; nothing was measured');
    };
    const wait = (s, label) => new Promise(resolve => {
        let left = s;
        const tick = setInterval(() => { left -= 10; if (left > 0) process.stdout.write(`   ${label}: ${left}s left\n`); }, 10_000);
        setTimeout(() => { clearInterval(tick); resolve(); }, s * 1000);
    });

    // Decide the plugins before touching git, so a refused plugin leaves the vault as it was.
    // The source vault's list is saved by vault-derive; older copies kept it enabled in place.
    const pluginsFile = path.join(vaultDir, '.obsidian', 'community-plugins.json');
    const saved = JSON.parse(fs.readFileSync(path.join(vaultDir, '.vault-derive.json'), 'utf8')).sourcePlugins;
    const enabled = enabledPluginsFor(mode, saved ?? JSON.parse(fs.readFileSync(pluginsFile, 'utf8')));

    await ask(`Close the test vault in Obsidian if it is open:\n   ${vaultDir}`);

    // Start every run from the clean baseline on a fresh branch
    git('checkout', '-q', '-f', 'main');
    git('clean', '-fdq');
    const runId = `${scenario}-${mode.replace(/,/g, '+')}-${build ? path.basename(path.resolve(build)) : 'installed'}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    git('checkout', '-q', '-b', `run/${runId}`);

    // Setup: which plugins are on, and which Quick PARA build is installed
    fs.writeFileSync(pluginsFile, JSON.stringify(enabled, null, 2) + '\n');
    console.log(`   Plugins on for this run: ${enabled.join(', ') || 'none'}`);
    if (build) {
        const target = path.join(vaultDir, '.obsidian', 'plugins', PLUGIN_ID);
        fs.mkdirSync(target, { recursive: true });
        for (const f of ['main.js', 'manifest.json', 'styles.css']) {
            if (fs.existsSync(path.join(build, f))) fs.copyFileSync(path.join(build, f), path.join(target, f));
        }
    }
    git('add', '--force', '.obsidian');
    commit(`setup: plugins=${mode} build=${build || 'as derived'}`);

    const openedAt = Date.now();
    await ask(`Open this folder in Obsidian ("Open folder as vault"; choose "Trust" if asked about plugins):\n   ${vaultDir}\n   Wait until it has finished loading.`);

    if (scenario === 'hand') return handCheck({ vaultDir, runId, mode, build, enabled, git, gitRaw, commit, ask, rl });

    let measureFrom = openedAt;
    if (scenario === 'merge') {
        await wait(10, 'settling before the merge');
        measureFrom = Date.now();
        git('-c', 'user.name=run-test', '-c', 'user.email=run-test@localhost', 'merge', '-q', '--no-ff', '--no-edit', branch);
        console.log(`   Merged ${branch} while the vault is open.`);
    }
    await wait(waitSeconds, 'watching for writes');

    // Measure before closing, so the result reflects only what happened while open
    const { notes, created, other } = classifyStatus(gitRaw('status', '--porcelain', '-z', '--untracked-files=all'));
    const written = new Set(notes.map(n => n.file));
    const touchedOnly = git('ls-files', '-z').split('\0').filter(f => f.endsWith('.md') && !written.has(f))
        .filter(f => { try { return fs.statSync(path.join(vaultDir, f)).mtimeMs > measureFrom + 1000; } catch { return false; } });

    await ask('Close the test vault window in Obsidian now.');
    rl.close();

    // Keep what the plugins wrote on the run branch for inspection, then reset
    git('add', '--force', '-A');
    commit('observed: writes made while the vault was open');
    git('checkout', '-q', '-f', 'main');
    git('clean', '-fdq');

    const result = {
        runId, scenario, plugins: mode, build: build ? path.resolve(build) : null, branch: branch || null,
        waitSeconds, vault: vaultDir, at: new Date().toISOString(),
        noteWrites: notes, notesCreated: created, touchedOnly, otherChanges: other,
        pass: notes.length === 0
    };
    const resultsDir = path.join(os.homedir(), 'test-vaults', 'results');
    fs.mkdirSync(resultsDir, { recursive: true });
    const out = path.join(resultsDir, `${runId}.json`);
    fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');

    console.log(`\nExisting notes written: ${notes.length}`);
    for (const n of notes) console.log(`  ${n.code} ${n.file}`);
    console.log(`New notes created (e.g. today's daily note; not a failure): ${created.length}`);
    for (const n of created) console.log(`  ${n.file}`);
    console.log(`Notes touched with identical content: ${touchedOnly.length}`);
    console.log(`Other changed files (config, caches): ${other.length}`);
    console.log(`Inspect: git -C "${vaultDir}" show run/${runId}`);
    console.log(`Result saved: ${out}`);
    console.log(result.pass ? 'RESULT: PASS (no existing note was written)' : 'RESULT: FAIL (existing notes were written)');
}

// Hand check: you act in Obsidian, then the script shows every change and resets.
// No pass/fail here; you compare what changed with what you expected.
async function handCheck({ vaultDir, runId, mode, build, enabled, git, gitRaw, commit, ask, rl }) {
    await ask('Do the check in Obsidian now (for example, drag one note into another PARA folder).\n   Wait about 5 seconds, then close the test vault window.');
    rl.close();

    git('add', '--force', '-A');
    commit('observed: changes made during the hand check');
    const changes = git('show', '-M', '--name-status', '--format=', 'HEAD');
    const noteDiff = gitRaw('show', '-M', '--format=', 'HEAD', '--', '*.md');
    git('checkout', '-q', '-f', 'main');
    git('clean', '-fdq');

    const result = { runId, scenario: 'hand', plugins: mode, enabled, build: build ? path.resolve(build) : null,
        vault: vaultDir, at: new Date().toISOString(), changes: changes.split('\n').filter(Boolean) };
    const resultsDir = path.join(os.homedir(), 'test-vaults', 'results');
    fs.mkdirSync(resultsDir, { recursive: true });
    const out = path.join(resultsDir, `${runId}.json`);
    fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');

    console.log(`\nEvery changed file (R = moved, M = edited, A = new, D = deleted):`);
    console.log(changes || '  (none)');
    console.log(`\nChanges inside notes:\n${noteDiff || '  (none)'}`);
    console.log(`The vault is reset to its baseline. Inspect again: git -C "${vaultDir}" show -M run/${runId}`);
    console.log(`Result saved: ${out}`);
}

if (require.main === module) main().catch(err => { console.error(err.message); process.exit(1); });
