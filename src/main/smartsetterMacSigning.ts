// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

/* istanbul ignore file */

// SmartSetter: macOS builds without an Apple Developer ID are signed ad-hoc, and every build has its
// own signature. The login Keychain ("SmartSetter Chat Safe Storage") and the Focus permission are
// tied to that signature, so macOS asked for the Keychain password (and Focus access) again and again.
// Ad-hoc builds therefore keep Chromium's cookie key out of the Keychain (`use-mock-keychain`) and
// never ask for Focus status (macOS itself still silences notifications during Focus). A Developer ID
// build (stable Apple team) keeps the Keychain and the Focus check as before.

import {execFileSync} from 'child_process';
import path from 'path';

import {app} from 'electron';

let adHoc: boolean | undefined;

export function isMacAdHocBuild(): boolean {
    if (process.platform !== 'darwin') {
        return false;
    }
    if (adHoc !== undefined) {
        return adHoc;
    }

    // Mac App Store builds are always signed by Apple (our team): keep the Keychain and Focus check.
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    if (__IS_MAC_APP_STORE__) {
        adHoc = false;
        return adHoc;
    }
    try {
        // .../SmartSetter Chat.app/Contents/MacOS/SmartSetter Chat -> .../SmartSetter Chat.app
        const bundle = path.resolve(path.dirname(app.getPath('exe')), '..', '..');
        // codesign -dv prints its details on stderr: fold it into stdout.
        const out = execFileSync('/bin/sh', ['-c', '/usr/bin/codesign -dv --verbose=2 "$1" 2>&1', 'sh', bundle], {timeout: 3000}).toString();
        const team = (/^TeamIdentifier=(.+)$/m).exec(out)?.[1]?.trim() ?? '';
        adHoc = !team || team === 'not set';
    } catch {
        adHoc = true;
    }
    return adHoc;
}

/** Must run before the app is ready (Chromium switches are read at startup). */
export function applyMacKeychainMode() {
    if (isMacAdHocBuild()) {
        app.commandLine.appendSwitch('use-mock-keychain');
    }
}
