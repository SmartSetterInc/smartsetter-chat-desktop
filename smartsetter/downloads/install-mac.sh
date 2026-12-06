#!/bin/bash
# SmartSetter Chat installer for macOS.
#   curl -fsSL https://chat.smartsetter.io/downloads/install-mac.sh | bash
# Downloads the current .dmg (version from latest.json), copies the app to /Applications and opens it.
# Quarantine flag: an unsigned (ad-hoc) build gets it removed so Gatekeeper doesn't block it. A build
# that is Developer ID signed and notarized passes Gatekeeper as it is, so it is left alone
# (docs/mac-signing.md). Override with SSCHAT_STRIP_QUARANTINE=1 (always remove) or 0 (never).
# Options (env): SSCHAT_DOWNLOADS=<base url>, SSCHAT_NO_OPEN=1 (install only),
#   SSCHAT_STRIP_QUARANTINE=auto|1|0 (default auto).
set -euo pipefail

BASE="${SSCHAT_DOWNLOADS:-https://chat.smartsetter.io/downloads}"
APP_NAME="SmartSetter Chat"
DEST_DIR="/Applications"
DEST="$DEST_DIR/$APP_NAME.app"

say() { printf '\033[1;35m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "this installer is for macOS. On Windows use install-windows.ps1."

TMP="$(mktemp -d -t sschat)"
MNT="$TMP/mnt"
cleanup() {
  if [ -d "$MNT" ]; then hdiutil detach "$MNT" -quiet >/dev/null 2>&1 || true; fi
  rm -rf "$TMP"
}
trap cleanup EXIT

say "Checking the latest SmartSetter Chat version"
curl -fsSL "$BASE/latest.json" -o "$TMP/latest.json" || fail "could not read $BASE/latest.json"
json_get() { sed -n "s/.*\"$1\": *\"\\([^\"]*\\)\".*/\\1/p" "$TMP/latest.json" | head -n 1; }
VERSION="$(json_get version)"
ARCH="$(uname -m)"   # arm64 or x86_64
case "$ARCH" in
  arm64) KEY=mac_arm64 ;;
  *) KEY=mac_x64 ;;
esac
FILE="$(json_get "$KEY")"
SHA="$(json_get "${KEY}_sha256")"
if [ -z "$FILE" ]; then   # universal build serves both
  FILE="$(json_get mac)"
  SHA="$(json_get mac_sha256)"
fi
[ -n "$VERSION" ] && [ -n "$FILE" ] || fail "latest.json has no macOS download"
say "Version $VERSION for $ARCH: $FILE"

say "Downloading"
curl -fL --progress-bar "$BASE/$FILE" -o "$TMP/app.dmg" || fail "download failed"
if [ -n "$SHA" ]; then
  GOT="$(shasum -a 256 "$TMP/app.dmg" | awk '{print $1}')"
  [ "$GOT" = "$SHA" ] || fail "checksum mismatch (expected $SHA, got $GOT)"
  say "Checksum OK"
fi

say "Opening the disk image"
mkdir -p "$MNT"
hdiutil attach "$TMP/app.dmg" -nobrowse -readonly -noautoopen -mountpoint "$MNT" -quiet || fail "could not open the .dmg"
[ -d "$MNT/$APP_NAME.app" ] || fail "'$APP_NAME.app' not found in the .dmg"

SUDO=""
if [ ! -w "$DEST_DIR" ] || { [ -e "$DEST" ] && [ ! -w "$DEST" ]; }; then
  say "$DEST_DIR needs your Mac password to install"
  SUDO="sudo"
fi

if pgrep -x "$APP_NAME" >/dev/null 2>&1; then
  say "Closing the running SmartSetter Chat"
  osascript -e "quit app \"$APP_NAME\"" >/dev/null 2>&1 || true
  sleep 2
  pkill -x "$APP_NAME" >/dev/null 2>&1 || true
fi

say "Copying to $DEST"
$SUDO rm -rf "$DEST"
$SUDO ditto "$MNT/$APP_NAME.app" "$DEST"

hdiutil detach "$MNT" -quiet >/dev/null 2>&1 || true
rm -rf "$MNT"

STRIP="${SSCHAT_STRIP_QUARANTINE:-auto}"
if [ "$STRIP" = "auto" ]; then
  # spctl judges the app the way Gatekeeper does for a downloaded copy
  ASSESS="$(spctl --assess --type execute -vv "$DEST" 2>&1 || true)"
  if printf '%s\n' "$ASSESS" | grep -q 'source=Notarized Developer ID'; then
    say "Signed and notarized by Apple: no Gatekeeper warning"
    STRIP=0
  else
    STRIP=1
  fi
fi
if [ "$STRIP" = "1" ]; then
  $SUDO xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
  if xattr -lr "$DEST" 2>/dev/null | grep -q com.apple.quarantine; then
    fail "the quarantine flag is still set on $DEST"
  fi
fi
say "Installed SmartSetter Chat $VERSION"

if [ "${SSCHAT_NO_OPEN:-0}" != "1" ]; then
  say "Opening SmartSetter Chat"
  open "$DEST"
fi
