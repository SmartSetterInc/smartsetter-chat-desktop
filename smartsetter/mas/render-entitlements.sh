#!/bin/bash
# Writes the Mac App Store entitlements for our Apple Team ID (docs/mac-app-store.md).
# Usage: smartsetter/mas/render-entitlements.sh <TEAM_ID>
#   -> smartsetter/mas/entitlements.mas.plist (main app, used by electron-builder's mas target)
#   -> smartsetter/mas/entitlements.launch-test.plist (CI dry run launch test only)
set -euo pipefail
TEAM="${1:?team id}"
[[ "$TEAM" =~ ^[A-Z0-9]{10}$ ]] || { echo "team id must be 10 characters A-Z/0-9"; exit 1; }
D="$(cd "$(dirname "$0")" && pwd)"
for f in entitlements.mas entitlements.launch-test; do
  sed "s/__TEAM_ID__/$TEAM/g" "$D/$f.plist.in" > "$D/$f.plist"
  plutil -lint "$D/$f.plist" 2>/dev/null || python3 -c "import plistlib,sys; plistlib.load(open(sys.argv[1],'rb'))" "$D/$f.plist"
done
echo "entitlements written for team $TEAM"
