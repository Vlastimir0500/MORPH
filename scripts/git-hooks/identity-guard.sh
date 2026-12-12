#!/usr/bin/env bash
# Shared checks for the MORPH identity hooks. Sourced, not executed.
#
# Nothing personal is stored here. Terms to block are read from a private file
# outside the repository (default ~/.config/morph/private-terms, one term per
# line, '#' for comments; override with MORPH_PRIVATE_TERMS_FILE).

GUARD_TERMS_FILE="${MORPH_PRIVATE_TERMS_FILE:-$HOME/.config/morph/private-terms}"
GUARD_TERMS=""
guard_failed=0

if [[ -r "$GUARD_TERMS_FILE" ]]; then
    GUARD_TERMS="$(tr -d '\r' < "$GUARD_TERMS_FILE" | grep -v '^[[:space:]]*#' | grep -v '^[[:space:]]*$' || true)"
fi
if [[ -z "$GUARD_TERMS" ]]; then
    echo "identity-guard: no terms in $GUARD_TERMS_FILE; only commit emails are checked" >&2
fi

guard_fail() {
    echo "identity-guard: $*" >&2
    guard_failed=1
}

# guard_email <where> <email>: only GitHub noreply addresses may be published.
guard_email() {
    case "$2" in
        *@users.noreply.github.com|noreply@github.com) ;;
        *) guard_fail "$1 uses a non-noreply email address" ;;
    esac
}

# guard_stream <where>: fail if stdin contains a private term (text or binary).
# Feed it with a redirection, not a pipe: a pipe would run it in a subshell and
# lose guard_failed.
guard_stream() {
    if [[ -z "$GUARD_TERMS" ]]; then
        cat > /dev/null
    elif LC_ALL=C grep -a -i -F -c -f <(printf '%s\n' "$GUARD_TERMS") > /dev/null; then
        guard_fail "$1 contains a private term"
    fi
}
