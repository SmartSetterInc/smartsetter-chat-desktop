#!/bin/bash
# CI only (notify-diag.yml): sends mention notifications through the installed app with the app
# frontmost and in the background, and prints what macOS did with each one.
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

echo "== before launch"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
open -n --env ELECTRON_DEBUG_NOTIFICATIONS=1 --stdout "$PWD/app-stdout.log" --stderr "$PWD/app-stderr.log" "$APP" --args --remote-debugging-port=9222 --enable-logging
sleep 25
screencapture -x shots/notify-0-launched.png || true
echo "== after launch, before any notification"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
grep -i -E "notification" app-stdout.log app-stderr.log 2>/dev/null | cut -c1-300 | head -n 20

front; node smartsetter/ci-notify-diag.mjs 1-front-first || echo "diag failed"
echo "== after notification 1"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
back; node smartsetter/ci-notify-diag.mjs 2-back || echo "diag failed"
front; node smartsetter/ci-notify-diag.mjs 3-front || echo "diag failed"
back; node smartsetter/ci-notify-diag.mjs 4-back || echo "diag failed"
front; node smartsetter/ci-notify-diag.mjs 5-front || echo "diag failed"
echo "== after all notifications"; python3 smartsetter/ci-ncprefs.py "$BUNDLE"
sleep 3
kill "$LOGPID" 2>/dev/null || true

echo "== usernoted lines about our app"
grep -E "usernoted\[|NotificationCenter\[" un-stream.log | grep -i -E "smartsetter|askpermissions" | grep -v -E "xpc.transaction|CFPrefs|launchservices|securityd" | cut -c1-360 | head -n 200
echo "== presentation / banner decisions"
grep -i -E "canDisplay|banner|presentation|alertStyle|alert style|suppress" un-stream.log | grep -v -E "runningboard|WindowServer|launchservices" | cut -c1-360 | head -n 120
echo "== Electron notification debug output"
grep -i -E "notification" app-stdout.log app-stderr.log 2>/dev/null | cut -c1-300 | head -n 80
echo "== notification settings store"
defaults read group.com.apple.usernoted 2>&1 | head -n 30
ls -la "$HOME/Library/Group Containers/group.com.apple.usernoted/Library/Preferences/" 2>&1 | head
plutil -p "$HOME/Library/Group Containers/group.com.apple.usernoted/Library/Preferences/group.com.apple.usernoted.plist" 2>&1 | grep -n -i -B3 -A25 "smartsetter" | head -n 80
echo "== app main.log (notification lines)"
grep -i -E "notif|permission" "$HOME/Library/Logs/SmartSetter Chat/main.log" 2>/dev/null | cut -c1-300 | tail -n 40
osascript -e "tell application id \"$BUNDLE\" to quit" >/dev/null 2>&1 || true
cp un-stream.log app-stdout.log app-stderr.log shots/ 2>/dev/null || true
exit 0
