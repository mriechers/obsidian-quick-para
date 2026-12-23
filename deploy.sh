#!/bin/bash
#
# deploy.sh - install this checkout's build of Quick PARA into a vault.
#
# Usage:
#   ./deploy.sh --test | --prod [--force]
#   ./deploy.sh --setup
#
# What it guarantees (issue #35):
#   - It always builds, and refuses unless the fresh build equals the committed
#     main.js on a clean tree, so what's deployed is exactly a known commit.
#   - It backs up whatever is installed before replacing it, and writes a
#     .deployed-from stamp (commit, build time, sha256) next to the plugin.
#   - It refuses to replace a build it didn't deploy (no stamp), or one
#     deployed from a commit this checkout doesn't contain, unless --force.
#   - It only copies main.js, manifest.json and styles.css; data.json (your
#     settings) is never touched.
#
# Vault paths come from OBSIDIAN_TEST_VAULT / OBSIDIAN_PROD_VAULT, or from
# .env.local (gitignored, written by --setup). Environment variables win.

set -euo pipefail
cd "$(dirname "$0")"

ENV_TEST="${OBSIDIAN_TEST_VAULT:-}"
ENV_PROD="${OBSIDIAN_PROD_VAULT:-}"
if [ -f ".env.local" ]; then
    # shellcheck disable=SC1091
    source .env.local
fi
TEST_VAULT="${ENV_TEST:-${OBSIDIAN_TEST_VAULT:-}}"
PROD_VAULT="${ENV_PROD:-${OBSIDIAN_PROD_VAULT:-}}"

PLUGIN_ID=$(node -p "require('./manifest.json').id")
VERSION=$(node -p "require('./manifest.json').version")

ok()   { echo "✓ $1"; }
fail() { echo "✗ $1" >&2; exit 1; }

run_setup() {
    read -r -p "Path to your TEST vault: " t
    read -r -p "Path to your PRODUCTION vault: " p
    printf '# Vault paths for deploy.sh (gitignored)\nOBSIDIAN_TEST_VAULT="%s"\nOBSIDIAN_PROD_VAULT="%s"\n' "${t/#\~/$HOME}" "${p/#\~/$HOME}" > .env.local
    ok "Saved to .env.local"
    exit 0
}

TARGET=""
FORCE=0
for arg in "$@"; do
    case "$arg" in
        --test) TARGET="test" ;;
        --prod) TARGET="prod" ;;
        --force) FORCE=1 ;;
        --setup) run_setup ;;
        -h|--help) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) fail "Unknown option: $arg" ;;
    esac
done
[ -n "$TARGET" ] || fail "Say where to deploy: --test or --prod"

if [ "$TARGET" = "test" ]; then VAULT="$TEST_VAULT"; else VAULT="$PROD_VAULT"; fi
[ -n "$VAULT" ] || fail "No $TARGET vault configured (set OBSIDIAN_$(echo "$TARGET" | tr a-z A-Z)_VAULT or run --setup)"
VAULT="${VAULT/#\~/$HOME}"
[ -d "$VAULT/.obsidian" ] || fail "Not an Obsidian vault (no .obsidian folder): $VAULT"

# 1. Clean tree, then build, then still clean: the build is the committed main.js
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "Uncommitted changes; commit or stash them first"
npm run build --silent
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "A fresh build differs from the committed main.js; rebuild and commit it first"
COMMIT=$(git rev-parse HEAD)
SHA=$(shasum -a 256 main.js | cut -d' ' -f1)

# 2. Only replace a build this script deployed from history this checkout contains
PLUGIN_DIR="$VAULT/.obsidian/plugins/$PLUGIN_ID"
STAMP="$PLUGIN_DIR/.deployed-from"
if [ -f "$PLUGIN_DIR/main.js" ] && [ "$FORCE" -ne 1 ]; then
    if [ ! -f "$STAMP" ]; then
        fail "The installed build wasn't deployed by this script (no .deployed-from). Check it's preserved, then rerun with --force"
    fi
    OLD=$(sed -n 's/^commit=//p' "$STAMP")
    git merge-base --is-ancestor "$OLD" HEAD 2>/dev/null \
        || fail "The installed build ($OLD) isn't in this checkout's history; it may be newer. Rerun with --force to replace it"
fi

# 3. Back up what's installed, then copy the three plugin files
if [ -d "$PLUGIN_DIR" ]; then
    BACKUP_ROOT="${XDG_STATE_HOME:-$HOME/.local/state}/quick-para/backups"
    mkdir -p "$BACKUP_ROOT"
    # mktemp gives a fresh folder every time, so a backup is never overwritten
    BACKUP=$(mktemp -d "$BACKUP_ROOT/$TARGET-$(date +%Y%m%d-%H%M%S)-XXXX")
    for f in main.js manifest.json styles.css .deployed-from; do
        [ -f "$PLUGIN_DIR/$f" ] && cp -p "$PLUGIN_DIR/$f" "$BACKUP/"
    done
    ok "Backed up the installed build to $BACKUP"
fi
mkdir -p "$PLUGIN_DIR"
cp main.js manifest.json "$PLUGIN_DIR/"
[ -f styles.css ] && cp styles.css "$PLUGIN_DIR/"
printf 'commit=%s\nversion=%s\nbuilt=%s\nsha256=%s\n' "$COMMIT" "$VERSION" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$SHA" > "$STAMP"

ok "Deployed $PLUGIN_ID $VERSION (${COMMIT:0:7}) to $PLUGIN_DIR"
echo "  Reload it: Obsidian → Settings → Community plugins → toggle Quick PARA off and on (or restart Obsidian)."
