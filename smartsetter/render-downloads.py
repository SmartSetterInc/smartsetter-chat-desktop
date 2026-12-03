#!/usr/bin/env python3
"""Writes latest.json, latest.txt and index.html for chat.smartsetter.io/downloads.

Usage: python3 smartsetter/render-downloads.py <dir with the .exe and .dmg> <version>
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
mac = one(f'SmartSetter-Chat-{version}-mac-*.dmg')
today = datetime.date.today().isoformat()

latest = {
    'version': version,
    'date': today,
    'windows': os.path.basename(win),
    'windows_sha256': sha256(win),
    'windows_size': os.path.getsize(win),
    'mac': os.path.basename(mac),
    'mac_sha256': sha256(mac),
    'mac_size': os.path.getsize(mac),
}
with open(os.path.join(out, 'latest.json'), 'w') as f:
    json.dump(latest, f, indent=2)
    f.write('\n')
with open(os.path.join(out, 'latest.txt'), 'w') as f:
    f.write(version + '\n')

page = open(os.path.join(here, 'downloads', 'index.html.tmpl')).read()
for key, val in {
    'VERSION': version, 'DATE': today,
    'WIN_FILE': latest['windows'], 'WIN_SIZE': size(win), 'WIN_SHA': latest['windows_sha256'],
    'MAC_FILE': latest['mac'], 'MAC_SIZE': size(mac), 'MAC_SHA': latest['mac_sha256'],
}.items():
    page = page.replace('{{' + key + '}}', val)
if '{{' in page:
    sys.exit('unfilled placeholder in index.html')
with open(os.path.join(out, 'index.html'), 'w') as f:
    f.write(page)
for name in ('install-mac.sh', 'install-windows.ps1'):
    shutil.copy(os.path.join(here, 'downloads', name), os.path.join(out, name))
print(json.dumps(latest, indent=2))
