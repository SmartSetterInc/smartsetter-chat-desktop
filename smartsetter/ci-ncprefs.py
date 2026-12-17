#!/usr/bin/env python3
"""CI only: print the Notification Center registration (com.apple.ncprefs) of one bundle id.

Usage: python3 smartsetter/ci-ncprefs.py io.smartsetter.chat.desktop
The flag bits are undocumented; the decoding below is the commonly used one (alert style in bits
3-5: 0 none, 1 banners, 2 alerts; bit 25 = Allow notifications). Raw values are printed too.
"""
import plistlib
import subprocess
import sys

bundle = sys.argv[1]
raw = subprocess.run(['defaults', 'export', 'com.apple.ncprefs', '-'], capture_output=True, check=False).stdout
if not raw:
    print('ncprefs: no com.apple.ncprefs domain yet')
    sys.exit(0)
prefs = plistlib.loads(raw)
apps = prefs.get('apps', [])
print(f'ncprefs: {len(apps)} registered apps')
found = [a for a in apps if a.get('bundle-id') == bundle]
if not found:
    print(f'ncprefs: {bundle} NOT registered')
    print('ncprefs bundle ids:', ', '.join(sorted(str(a.get("bundle-id")) for a in apps))[:2000])
for a in found:
    shown = {k: (v if not isinstance(v, bytes) else f'<{len(v)} bytes>') for k, v in a.items()}
    print('ncprefs entry:', shown)
    flags = int(a.get('flags', 0))
    style = {0: 'None', 1: 'Banners', 2: 'Alerts'}.get((flags >> 3) & 7, f'? {(flags >> 3) & 7}')
    print(f'ncprefs decode: flags={flags} (0x{flags:x}) alert_style={style} allow_notifications={bool(flags & (1 << 25))} auth={a.get("auth")}')
