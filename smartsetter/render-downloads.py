#!/usr/bin/env python3
"""Writes latest.json, latest.txt and index.html for chat.smartsetter.io/downloads.

Usage: python3 smartsetter/render-downloads.py <dir with the .exe, .dmg and .zip files> <version> [--feed-only]
Everything is written into that same dir, next to the installers and the install scripts.
latest.txt is what the app's update check reads; latest.json is what the install scripts read.
"""
import datetime
import glob
import hashlib
import json
import os
import shutil
import sys

out, version = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))


def one(pattern):
    files = sorted(glob.glob(os.path.join(out, pattern)))
    if len(files) != 1:
        sys.exit(f'expected exactly one {pattern} in {out}, found {files}')
    return files[0]


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def size(path):
    return f'{os.path.getsize(path) / 1048576:.0f} MB'


win = one(f'SmartSetter-Chat-Setup-{version}.exe')
mac = {arch: one(f'SmartSetter-Chat-{version}-mac-{arch}.dmg') for arch in ('arm64', 'x64')}
mac_zip = {arch: one(f'SmartSetter-Chat-{version}-mac-{arch}.zip') for arch in ('arm64', 'x64')}
one('latest.yml')  # electron-updater feed for Windows (written by electron-builder)
one(f'SmartSetter-Chat-Setup-{version}.exe.blockmap')
today = datetime.date.today().isoformat()

latest = {
    'version': version,
    'date': today,
    'windows': os.path.basename(win),
    'windows_sha256': sha256(win),
    'windows_size': os.path.getsize(win),
    # "mac" = Apple Silicon build, for scripts written before the per-architecture builds
    'mac': os.path.basename(mac['arm64']),
    'mac_sha256': sha256(mac['arm64']),
    'mac_size': os.path.getsize(mac['arm64']),
}
for arch in ('arm64', 'x64'):
    latest[f'mac_{arch}'] = os.path.basename(mac[arch])
    latest[f'mac_{arch}_sha256'] = sha256(mac[arch])
    latest[f'mac_{arch}_size'] = os.path.getsize(mac[arch])
    # the app's own updater (src/main/smartsetterUpdater.ts) downloads these
    latest[f'mac_{arch}_zip'] = os.path.basename(mac_zip[arch])
    latest[f'mac_{arch}_zip_sha256'] = sha256(mac_zip[arch])
    latest[f'mac_{arch}_zip_size'] = os.path.getsize(mac_zip[arch])
# Android APK (phone app from the mobile repo, published by hand): same folder, own version
android = json.load(open(os.path.join(here, 'downloads', 'android.json')))
latest['android'] = android['file']
latest['android_version'] = android['version']
latest['android_sha256'] = android['sha256']
latest['android_size'] = android['size']
with open(os.path.join(out, 'latest.json'), 'w') as f:
    json.dump(latest, f, indent=2)
    f.write('\n')
with open(os.path.join(out, 'latest.txt'), 'w') as f:
    f.write(version + '\n')

if '--feed-only' in sys.argv:  # CI update test: no page, no install scripts
    print(json.dumps(latest, indent=2))
    sys.exit(0)

page = open(os.path.join(here, 'downloads', 'index.html.tmpl')).read()
for key, val in {
    'VERSION': version, 'DATE': today,
    'WIN_FILE': latest['windows'], 'WIN_SIZE': size(win), 'WIN_SHA': latest['windows_sha256'],
    'MAC_ARM64_FILE': latest['mac_arm64'], 'MAC_ARM64_SIZE': size(mac['arm64']), 'MAC_ARM64_SHA': latest['mac_arm64_sha256'],
    'MAC_X64_FILE': latest['mac_x64'], 'MAC_X64_SIZE': size(mac['x64']), 'MAC_X64_SHA': latest['mac_x64_sha256'],
    'ANDROID_FILE': android['file'], 'ANDROID_VERSION': android['version'], 'ANDROID_SHA': android['sha256'],
    'ANDROID_SIZE': f"{android['size'] / 1048576:.0f} MB",
}.items():
    page = page.replace('{{' + key + '}}', val)
if '{{' in page:
    sys.exit('unfilled placeholder in index.html')
with open(os.path.join(out, 'index.html'), 'w') as f:
    f.write(page)
for name in ('install-mac.sh', 'install-windows.ps1'):
    shutil.copy(os.path.join(here, 'downloads', name), os.path.join(out, name))
print(json.dumps(latest, indent=2))
