#!/usr/bin/env python3
"""CI only: print the Notification Center registration of one bundle id.

macOS 15+ keeps it in ~/Library/Group Containers/group.com.apple.usernoted/Library/Preferences/
group.com.apple.usernoted.plist (older: com.apple.ncprefs). Usage:
    python3 smartsetter/ci-ncprefs.py io.smartsetter.chat.desktop
The flag bits are undocumented; bits 3-5 are the alert style (0 None, 1 Banners, 2 Alerts),
bit 1 badge, bit 2 sound. Raw values are printed too. `src[].req` is the code requirement macOS
recorded for the app (for an ad-hoc build that is its cdhash, so it changes with every build).
"""
import os
import plistlib
import subprocess
import sys

bundle = sys.argv[1]
home = os.path.expanduser('~')
group = os.path.join(home, 'Library/Group Containers/group.com.apple.usernoted/Library/Preferences/group.com.apple.usernoted.plist')
prefs = None
where = ''
if os.path.exists(group):
    try:
        with open(group, 'rb') as f:
            prefs = plistlib.load(f)
        where = 'group.com.apple.usernoted'
    except Exception as e:  # noqa: BLE001
        print('ncprefs: cannot read', group, e)
if prefs is None:
    raw = subprocess.run(['defaults', 'export', 'com.apple.ncprefs', '-'], capture_output=True, check=False).stdout
    if raw:
        prefs = plistlib.loads(raw)
        where = 'com.apple.ncprefs'
if prefs is None:
    print('ncprefs: no notification settings store yet')
    sys.exit(0)
apps = prefs.get('apps', [])
found = [a for a in apps if a.get('bundle-id') == bundle]
print(f'ncprefs ({where}): {len(apps)} registered apps, {len(found)} entries for {bundle}')


def show(v):
    if isinstance(v, bytes):
        return v.hex()
    if isinstance(v, list):
        return [show(x) for x in v]
    if isinstance(v, dict):
        return {k: show(x) for k, x in v.items()}
    return v


for a in found:
    print('ncprefs entry:', show(a))
    flags = int(a.get('flags', 0))
    style = {0: 'None', 1: 'Banners', 2: 'Alerts'}.get((flags >> 3) & 7, f'? {(flags >> 3) & 7}')
    print(f'ncprefs decode: flags=0x{flags:x} alert_style={style} badge={bool(flags & 2)} sound={bool(flags & 4)} auth={a.get("auth")} sources={len(a.get("src", []))}')
