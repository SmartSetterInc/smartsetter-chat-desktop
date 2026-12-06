// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {isWindowsStoreBuild} from './windowsStore';

describe('common/windowsStore', () => {
    const env = process.env.SSCHAT_WINDOWS_STORE;
    afterEach(() => {
        process.env.SSCHAT_WINDOWS_STORE = env;
        delete process.windowsStore;
    });

    it('is off for the normal build', () => {
        delete process.env.SSCHAT_WINDOWS_STORE;
        expect(isWindowsStoreBuild()).toBe(false);
    });

    it('is on with the Store build flag', () => {
        process.env.SSCHAT_WINDOWS_STORE = 'true';
        expect(isWindowsStoreBuild()).toBe(true);
    });

    it('is on when running from an MSIX package', () => {
        delete process.env.SSCHAT_WINDOWS_STORE;
        process.windowsStore = true;
        expect(isWindowsStoreBuild()).toBe(true);
    });
});
