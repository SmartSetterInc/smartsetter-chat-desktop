#!/bin/bash
# CI only (notify-diag.yml): sends mention notifications through the installed app with the app
# frontmost and in the background, then simulates one of our auto-updates (new build = new ad-hoc
# signature) and does it again, printing what macOS did with each notification.
set -uo pipefail
APP="/Applications/SmartSetter Chat.app"
BUNDLE=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Contents/Info.plist")
mkdir -p shots
PRED='process == "usernoted" OR process == "NotificationCenter" OR process == "usernotificationsd" OR subsystem == "com.apple.UserNotifications" OR eventMessage CONTAINS[c] "smartsetter"'
log stream --style compact --level debug --predicate "$PRED" > un-stream.log 2>&1 &
LOGPID=$!
sleep 2

frontmost() { osascript -e 'tell application "System Events" to get bundle identifier of first process whose frontmost is true' 2>/dev/null; }
front() { osascript -e "tell application id \"$BUNDLE\" to activate" >/dev/null 2>&1 || true; sleep 3; echo "frontmost: $(frontmost)"; }
back() { osascript -e 'tell application "Finder" to activate' >/dev/null 2>&1 || true; sleep 3; echo "frontmost: $(frontmost)"; }
cdhash() { codesign -dv --verbose=4 "$APP" 2>&1 | grep -E "^CDHash=" ; codesign -d -r- "$APP" 2>&1 | grep designated; }
launch() {
  open -n --env ELECTRON_DEBUG_NOTIFICATIONS=1 --stdout "$PWD/app-stdout-$1.log" --stderr "$PWD/app-stderr-$1.log" "$APP" --args --remote-debugging-port=9222 --enable-logging
  sleep 25
}
quit_app() {
  osascript -e "tell application id \"$BUNDLE\" to quit" >/dev/null 2>&1 || true
  for _ in $(seq 1 30); do pgrep -f "SmartSetter Chat.app/Contents/MacOS" >/dev/null || break; sleep 1; done
  sleep 2
  pgrep -fl "SmartSetter Chat.app/Contents/MacOS" || echo "app stopped"
}

echo "===== session A: build as published"; cdhash
echo "== before launch"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
launch A
screencapture -x shots/notify-A0-launched.png || true
echo "== after launch, before any notification"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
front; node smartsetter/ci-notify-diag.mjs A1-front-first || echo "diag failed"
back; node smartsetter/ci-notify-diag.mjs A2-back || echo "diag failed"
front; node smartsetter/ci-notify-diag.mjs A3-front || echo "diag failed"
echo "== after session A"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
quit_app

echo "===== session B: same app after a simulated update (new build = new ad-hoc signature, like smartsetterUpdater)"
ORIG_REQ=$(codesign -d -r- "$APP" 2>&1 || true)
V=$(/usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "$APP/Contents/Info.plist")
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $((V + 1))" "$APP/Contents/Info.plist"
codesign --verify --deep --strict "$APP" 2>/dev/null || {
  codesign --force --deep --sign - "$APP"
  # 6.4.6+ builds (and the updater's fallback) carry the stable requirement: keep it like a real update would
  if [[ "$ORIG_REQ" == *"designated => identifier"* ]]; then
    codesign --force --sign - --preserve-metadata=entitlements,flags -r="=designated => identifier \"$BUNDLE\"" "$APP"
  fi
}
cdhash
launch B
front; node smartsetter/ci-notify-diag.mjs B1-front || echo "diag failed"
back; node smartsetter/ci-notify-diag.mjs B2-back || echo "diag failed"
front; node smartsetter/ci-notify-diag.mjs B3-front || echo "diag failed"
back; node smartsetter/ci-notify-diag.mjs B4-back || echo "diag failed"
echo "== after session B"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
quit_app
sleep 3
kill "$LOGPID" 2>/dev/null || true

echo "== usernoted lines about our app (requests, permission prompts, deliveries, authorization)"
grep -E "usernoted\[|usernotificationsd\[|NotificationCenter\[" un-stream.log | grep -i -E "smartsetter|askpermissions" | grep -v -E "xpc.transaction|CFPrefs|launchservices|securityd|Resource lookup|removeDelivered|Found no match|summarizationDisabled|Adding new request" | cut -c1-330 | head -n 250
echo "== Electron notification debug output"
grep -h -i -E "notification" app-stdout-*.log app-stderr-*.log 2>/dev/null | cut -c1-260 | head -n 80
echo "== app main.log (notification lines)"
grep -i -E "notif|permission" "$HOME/Library/Logs/SmartSetter Chat/main.log" 2>/dev/null | cut -c1-300 | tail -n 40
cp un-stream.log app-stdout-*.log app-stderr-*.log shots/ 2>/dev/null || true
exit 0
