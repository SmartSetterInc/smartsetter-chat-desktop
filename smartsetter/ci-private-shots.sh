#!/usr/bin/env bash
# Keeps signed-in CI screenshots out of public artifacts (the repo is public, so anyone can
# download workflow artifacts). Only screenshots taken before sign-in stay as plain PNGs:
# the DMG window, the splash, the login page and the Google sign-in page. Every other PNG in the
# folder (the signed-in app, menus, after-update windows) is either encrypted into
# signed-in.tar.gz.enc with the SSCHAT_SHOTS_KEY secret (env SHOTS_KEY), or deleted when that
# secret is not set.
#
# Decrypt a downloaded artifact:
#   openssl enc -d -aes-256-cbc -pbkdf2 -pass file:KEYFILE -in signed-in.tar.gz.enc | tar xz
#
# Usage: bash smartsetter/ci-private-shots.sh shots
set -u
dir="${1:-shots}"
[ -d "$dir" ] || exit 0
cd "$dir" || exit 0

private=()
for f in *.png; do
    [ -e "$f" ] || continue
    case "$f" in
        *-0-dmg-window.png|*-1-splash.png|*-2-login.png|*-2b-google.png) ;;
        *) private+=("$f") ;;
    esac
done
[ "${#private[@]}" -eq 0 ] && exit 0

if [ -n "${SHOTS_KEY:-}" ]; then
    if tar czf - "${private[@]}" | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:SHOTS_KEY -out signed-in.tar.gz.enc; then
        echo "encrypted ${#private[@]} signed-in screenshots into signed-in.tar.gz.enc"
    else
        echo "encryption failed: deleting the signed-in screenshots"
        rm -f signed-in.tar.gz.enc
    fi
else
    echo "SSCHAT_SHOTS_KEY not set: deleting ${#private[@]} signed-in screenshots"
fi
rm -f "${private[@]}"
