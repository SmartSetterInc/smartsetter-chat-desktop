// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

// SmartSetter: electron-builder afterSign hook (macOS ad-hoc builds only).
//
// An ad-hoc signature's designated requirement is its cdhash (`designated => cdhash H"..."`), which is
// different for every build. macOS records that requirement with the app's notification settings
// (a new "src" entry per build), its privacy permissions (camera, microphone, screen recording, Focus)
// and other per-app state, so every auto-update looked like a different program. This re-signs the
// outer .app (ad-hoc, entitlements kept, nested code untouched) with a requirement that stays the same
// across builds: `designated => identifier "<bundle id>"`. Developer ID and Mac App Store builds are
// left alone (their requirement is already stable: identifier + Apple team).

const {execFileSync, spawnSync} = require('child_process');
const path = require('path');

// codesign -dv prints its details on stderr
function signatureDetails(app) {
    const r = spawnSync('/usr/bin/codesign', ['-dv', '--verbose=2', app], {encoding: 'utf8'});
    return `${r.stdout || ''}${r.stderr || ''}`;
}

exports.default = async function afterSign(context) {
    if (context.electronPlatformName !== 'darwin') {
        return;
    }
    const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
    const info = signatureDetails(app);
    if (!(/^Identifier=/m).test(info)) {
        throw new Error(`afterSign: ${app} is not signed:\n${info}`);
    }
    if (!(/^Signature=adhoc$|^CodeDirectory .*flags=0x[0-9a-f]+\([^)]*adhoc/m).test(info)) {
        const team = (/^TeamIdentifier=(.+)$/m).exec(info)?.[1]?.trim() ?? '';
        console.log(`  • afterSign: ${path.basename(app)} has a certificate signature (team ${team || 'none'}), designated requirement left as is`);
        return;
    }
    const bundleId = execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleIdentifier', path.join(app, 'Contents', 'Info.plist')], {encoding: 'utf8'}).trim();
    if (!(/^[A-Za-z0-9.-]+$/).test(bundleId)) {
        throw new Error(`afterSign: unexpected bundle id "${bundleId}"`);
    }
    execFileSync('/usr/bin/codesign', [
        '--force',
        '--sign', '-',
        '--preserve-metadata=entitlements,flags',
        `-r=designated => identifier "${bundleId}"`,
        app,
    ], {stdio: 'inherit'});
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], {stdio: 'inherit'});
    const req = execFileSync('/usr/bin/codesign', ['-d', '-r-', app], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
    console.log(`  • afterSign: ${path.basename(app)} (${context.arch}) ad-hoc, ${req.split('\n').pop()}`);
};
