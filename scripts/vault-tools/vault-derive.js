#!/usr/bin/env node
// Derive a disposable test vault from a git-tracked vault at one commit.
// Read-only on the source: it runs `git archive`, which never touches the
// source's working tree. The copy carries no git history (so no old secrets),
// leaves out credential settings files, and starts as a fresh git repo whose
// single commit is the clean baseline every test diffs against.
//
// Usage: node scripts/vault-tools/vault-derive.js --source ~/MarkBrain --commit e659a76 --dest ~/test-vaults/markbrain-derived/<id>
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { isExcluded, forbiddenDestReason, CREDENTIAL_FILES } = require('./lib.js');

function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : undefined;
}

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
const allFiles = git(source, 'ls-tree', '-r', '-z', '--name-only', fullCommit).split('\0').filter(Boolean);
const excluded = allFiles.filter(f => isExcluded(f));
const kept = allFiles.filter(f => !isExcluded(f));

fs.mkdirSync(dest, { recursive: true });
const tar = path.join(dest, '.vault-derive.tar');
const exclusions = excluded.map(f => `:(exclude,literal)${f}`);
execFileSync('git', ['-C', source, 'archive', '--format=tar', `--output=${tar}`, fullCommit, '--', '.', ...exclusions]);
execFileSync('tar', ['-xf', tar, '-C', dest]);
fs.rmSync(tar);

const manifest = {
    tool: 'vault-derive',
    source: path.resolve(source),
    commit: fullCommit,
    derivedAt: new Date().toISOString(),
    fileCount: kept.length,
    excluded,
    credentialFilesNeverCopied: CREDENTIAL_FILES
};
fs.writeFileSync(path.join(dest, '.vault-derive.json'), JSON.stringify(manifest, null, 2) + '\n');

// Fresh repo: this copy is private and new, so staging everything is safe here
git(dest, 'init', '-q', '-b', 'main');
git(dest, 'add', '.');
git(dest, '-c', 'user.name=vault-derive', '-c', 'user.email=vault-derive@localhost', 'commit', '-q', '-m', `baseline: ${path.basename(path.resolve(source))} @ ${fullCommit.slice(0, 7)}`);

console.log(`Derived ${kept.length} files from ${source} @ ${fullCommit.slice(0, 7)} into ${dest}`);
console.log(`Left out ${excluded.length}: ${excluded.join(', ') || 'none'}`);
