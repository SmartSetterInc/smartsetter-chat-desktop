#!/bin/bash
# Checks a Developer ID signed SmartSetter Chat.app (docs/mac-signing.md).
#   mac-check-signature.sh <path to .app> <team id, or - to skip the team check> <notarized: 1|0>
# Fails unless: the signature is valid (deep, strict), made with a "Developer ID Application"
# certificate (of that team), every executable has the hardened runtime, the app has the
# microphone/camera/audio-input/allow-jit entitlements and not the restricted communication
# notifications one, and (notarized=1) the notarization ticket is stapled and Gatekeeper accepts it
# as "Notarized Developer ID".
set -euo pipefail

APP="$1"; TEAM="$2"; NOTARIZED="$3"
fail() { echo "FAIL: $*"; exit 1; }
[ -d "$APP" ] || fail "missing $APP"
echo "== $APP"

codesign --verify --deep --strict --verbose=2 "$APP" 2>&1 | sed 's/^/  /'
INFO="$(codesign -dvv "$APP" 2>&1)"
printf '%s\n' "$INFO" | grep -E '^(Identifier|Authority|TeamIdentifier|Timestamp|Runtime Version|CodeDirectory)' | sed 's/^/  /'
printf '%s\n' "$INFO" | grep -q '^Authority=Developer ID Application:' || fail "not signed with a Developer ID Application certificate (ad-hoc fallback?)"
if [ "$TEAM" != "-" ]; then
  printf '%s\n' "$INFO" | grep -q "^TeamIdentifier=$TEAM\$" || fail "TeamIdentifier is not $TEAM"
fi

# hardened runtime on the app and on every Mach-O executable inside it (helpers, frameworks, .node)
printf '%s\n' "$INFO" | grep -Eq '^CodeDirectory .*flags=0x[0-9a-f]*\(.*runtime' || fail "the app has no hardened runtime"
CHECKED=0; MISSING=0
while IFS= read -r -d '' f; do
  if file -b "$f" | grep -q 'Mach-O'; then
    CHECKED=$((CHECKED + 1))
    if ! codesign -dv "$f" 2>&1 | grep -Eq 'flags=0x[0-9a-f]*\(.*runtime'; then
      echo "  no hardened runtime: $f"; MISSING=$((MISSING + 1))
    fi
  fi
done < <(find "$APP/Contents" -type f \( -perm -u+x -o -name '*.node' -o -name '*.dylib' \) -print0)
echo "  hardened runtime on $((CHECKED - MISSING)) of $CHECKED Mach-O files"
[ "$MISSING" = 0 ] || fail "$MISSING Mach-O files without the hardened runtime"

ENT="$(codesign -d --entitlements :- "$APP" 2>/dev/null || true)"
for key in com.apple.security.device.microphone com.apple.security.device.camera com.apple.security.device.audio-input com.apple.security.cs.allow-jit; do
  printf '%s' "$ENT" | grep -q "<key>$key</key>" || fail "missing entitlement $key"
done
if printf '%s' "$ENT" | grep -q 'com.apple.developer.usernotifications.communication'; then
  fail "restricted entitlement com.apple.developer.usernotifications.communication is present (macOS kills the app without a provisioning profile)"
fi
echo "  entitlements: microphone, camera, audio-input, allow-jit (no restricted ones)"

if [ "$NOTARIZED" = "1" ]; then
  xcrun stapler validate "$APP" | sed 's/^/  /' || fail "no stapled notarization ticket"
  ASSESS="$(spctl --assess --type execute -vv "$APP" 2>&1 || true)"
  printf '%s\n' "$ASSESS" | sed 's/^/  /'
  printf '%s\n' "$ASSESS" | grep -q 'source=Notarized Developer ID' || fail "Gatekeeper does not accept it as Notarized Developer ID"
fi
echo "  OK"
