#!/usr/bin/env bash
# Copy the identity hooks into this clone (shared by all of its worktrees).
# Existing hooks from other tools are never overwritten.
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)"
dest="$(git -C "$src" rev-parse --path-format=absolute --git-common-dir)/hooks"
mkdir -p "$dest"
for hook in pre-commit pre-push; do
    if [[ -e "$dest/$hook" ]] && ! grep -q identity-guard "$dest/$hook"; then
        echo "refusing to overwrite existing hook: $dest/$hook" >&2
        exit 1
    fi
done
install -m 755 "$src/pre-commit" "$src/pre-push" "$dest/"
install -m 644 "$src/identity-guard.sh" "$dest/"
echo "Identity hooks installed in $dest"
