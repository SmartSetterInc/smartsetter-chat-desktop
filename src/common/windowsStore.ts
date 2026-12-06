// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

// SmartSetter: true in the Microsoft Store (MSIX) build. The Store updates that app itself, so our
// own updater (src/main/smartsetterUpdater.ts, the chat.smartsetter.io/downloads feed) and the
// update notices are off there. Two signals: the build flag set by .github/workflows/msstore.yml
// (webpack replaces process.env.SSCHAT_WINDOWS_STORE), and Electron's process.windowsStore, which
// is true whenever the app runs from an MSIX/AppX package.
export function isWindowsStoreBuild(): boolean {
    if (process.env.SSCHAT_WINDOWS_STORE === 'true') {
        return true;
    }
    return Boolean((process as NodeJS.Process & {windowsStore?: boolean}).windowsStore);
}
