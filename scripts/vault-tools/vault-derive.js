#!/usr/bin/env node
// Derive a disposable test vault from a git-tracked vault at one commit.
// Read-only on the source: it runs `git archive`, which never touches the
// source's working tree. The copy carries no git history (so no old secrets),
// leaves out credential settings files, and starts as a fresh git repo whose
// single commit is the clean baseline every test diffs against.
//
// Usage: node scripts/vault-tools/vault-derive.js --source ~/MarkBrain --commit e659a76 --dest ~/test-vaults/markbrain-derived/<id> [--exclude <path>]...
// --exclude (repeatable) leaves out another file, e.g. a plugin's data.json that holds a token.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { isExcluded, exclusionPathspecs, forbiddenDestReason, pluginBaseline, CREDENTIAL_FILES } = require('./lib.js');

function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : undefined;
}

const extraExcludes = process.argv.flatMap((a, i) => {
    if (a !== '--exclude') return [];
    const value = process.argv[i + 1];
    if (!value || value.startsWith('--')) { console.error('--exclude needs a vault-relative path'); process.exit(2); }
    // Match git's vault-relative form: forward slashes, no leading ./ or /
    return [path.posix.normalize(value.split(path.sep).join('/')).replace(/^(\.\/|\/)+/, '')];
});
const source = arg('source');
const commit = arg('commit');
const dest = arg('dest');
if (!source || !commit || !dest) {
    console.error('Usage: vault-derive.js --source <vault repo> --commit <sha> --dest <empty folder>');
    process.exit(2);
}

const reason = forbiddenDestReason(dest, { source });
if (reason) { console.error(`Refusing: ${reason}`); process.exit(1); }
if (fs.existsSync(dest) && fs.readdirSync(dest).length) { console.error(`Refusing: ${dest} is not empty`); process.exit(1); }

const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 1 << 30 }).trim();
const fullCommit = git(source, 'rev-parse', '--verify', `${commit}^{commit}`);

// List the commit's files and archive all but the excluded ones, named as
// exclusions, so excluded files never reach the destination disk at all.
// Gitlinks (mode 160000, e.g. a committed worktree) are pointers to other repos,
// not files; git archive turns them into empty folders, so they aren't counted.
const allFiles = git(source, 'ls-tree', '-r', '-z', fullCommit).split('\0').filter(Boolean)
    .filter(entry => !entry.startsWith('160000 '))
    .map(entry => entry.slice(entry.indexOf('\t') + 1));
const excluded = allFiles.filter(f => isExcluded(f, extraExcludes));
const kept = allFiles.filter(f => !isExcluded(f, extraExcludes));

fs.mkdirSync(dest, { recursive: true });
const tar = path.join(dest, '.vault-derive.tar');
execFileSync('git', ['-C', source, 'archive', '--format=tar', `--output=${tar}`, fullCommit, '--', '.', ...exclusionPathspecs(extraExcludes)]);
execFileSync('tar', ['-xf', tar, '-C', dest]);
fs.rmSync(tar);

// export-ignore attributes can drop files from an archive; fail loudly if the
// copy doesn't hold exactly the files we meant to keep.
const countFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .reduce((n, e) => n + (e.isDirectory() ? countFiles(path.join(dir, e.name)) : (e.isFile() || e.isSymbolicLink()) ? 1 : 0), 0);
const extracted = countFiles(dest);
if (extracted !== kept.length) {
    console.error(`Copy is incomplete: expected ${kept.length} files, found ${extracted}. Check the source's .gitattributes (export-ignore).`);
    process.exit(1);
}

// Start with every plugin off; runs switch on only what they test
const pluginsFile = path.join(dest, '.obsidian', 'community-plugins.json');
const { enabled, sourcePlugins } = pluginBaseline(fs.existsSync(pluginsFile) ? fs.readFileSync(pluginsFile, 'utf8') : undefined);
if (fs.existsSync(path.dirname(pluginsFile))) fs.writeFileSync(pluginsFile, JSON.stringify(enabled, null, 2) + '\n');

const manifest = {
    tool: 'vault-derive',
    source: path.resolve(source),
    commit: fullCommit,
    derivedAt: new Date().toISOString(),
    fileCount: kept.length,
    excluded,
    sourcePlugins,
    credentialFilesNeverCopied: CREDENTIAL_FILES
};
fs.writeFileSync(path.join(dest, '.vault-derive.json'), JSON.stringify(manifest, null, 2) + '\n');

// Fresh repo: this copy is private and new, so staging everything is safe here
git(dest, 'init', '-q', '-b', 'main');
// --force so a .gitignore in the vault can't keep files out of the baseline
git(dest, 'add', '--force', '.');
git(dest, '-c', 'user.name=vault-derive', '-c', 'user.email=vault-derive@localhost', 'commit', '-q', '-m', `baseline: ${path.basename(path.resolve(source))} @ ${fullCommit.slice(0, 7)}`);

console.log(`Derived ${kept.length} files from ${source} @ ${fullCommit.slice(0, 7)} into ${dest}`);
console.log(`Left out ${excluded.length}: ${excluded.join(', ') || 'none'}`);
console.log(`Plugins enabled in the copy: none (the source's ${sourcePlugins.length} are saved in .vault-derive.json)`);
