#!/bin/bash
# Signs, notarizes and staples the .dmg files (docs/mac-signing.md). The apps inside are already
# signed, notarized and stapled by electron-builder; this covers the disk image itself, after CI
# converted it to ULMO (any change to the image would break its signature, so it runs last).
#   mac-notarize-dmg.sh <dmg>...
# Env: MAC_SIGN_IDENTITY (SHA-1 from mac-keychain.sh), NOTARIZE=1|0 (0 = sign only, dry run),
#      APPLE_API_KEY (path to the .p8), APPLE_API_KEY_ID, APPLE_API_ISSUER.
set -euo pipefail

[ -n "${MAC_SIGN_IDENTITY:-}" ] || { echo "MAC_SIGN_IDENTITY is not set (run mac-keychain.sh import first)"; exit 1; }
NOTARIZE="${NOTARIZE:-1}"
if [ "$NOTARIZE" = "1" ]; then
  for v in APPLE_API_KEY APPLE_API_KEY_ID APPLE_API_ISSUER; do
    [ -n "${!v:-}" ] || { echo "$v is not set"; exit 1; }
  done
  TS=(--timestamp)
else
  TS=(--timestamp=none)
fi

for DMG in "$@"; do
  echo "== $DMG"
  codesign --force --sign "$MAC_SIGN_IDENTITY" "${TS[@]}" "$DMG"
  codesign --verify --strict --verbose=2 "$DMG"
  codesign -dvv "$DMG" 2>&1 | grep -E '^(Authority|TeamIdentifier|Timestamp)' | sed 's/^/  /' || true
  if [ "$NOTARIZE" != "1" ]; then
    echo "  signed (not notarized: dry run)"
    continue
  fi
  OUT="$(mktemp)"
  echo "  submitting to Apple's notary service (usually 2 to 15 minutes)"
  xcrun notarytool submit "$DMG" --key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" \
      --wait --timeout 45m --output-format json > "$OUT" || true
  STATUS="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("status",""))' "$OUT" 2>/dev/null || true)"
  ID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("id",""))' "$OUT" 2>/dev/null || true)"
  echo "  notarization: ${STATUS:-no answer} (submission ${ID:-none})"
  if [ "$STATUS" != "Accepted" ]; then
    cat "$OUT"
    if [ -n "$ID" ]; then
      xcrun notarytool log "$ID" --key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" || true
    fi
    exit 1
  fi
  rm -f "$OUT"
  xcrun stapler staple "$DMG"
  xcrun stapler validate "$DMG"
  ASSESS="$(spctl --assess --type open --context context:primary-signature -vv "$DMG" 2>&1 || true)"
  printf '%s\n' "$ASSESS" | sed 's/^/  /'
  printf '%s\n' "$ASSESS" | grep -q 'source=Notarized Developer ID' || { echo "Gatekeeper does not accept the dmg as Notarized Developer ID"; exit 1; }
done
