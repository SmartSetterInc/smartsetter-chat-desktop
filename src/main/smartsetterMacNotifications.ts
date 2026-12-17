// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

/* istanbul ignore file */

// SmartSetter: ask macOS for notification permission when the app starts.
//
// Electron 42+ posts macOS notifications through UNUserNotificationCenter. Its notification
// presenter (which sets the UNUserNotificationCenter delegate and calls
// requestAuthorizationWithOptions(alert | sound | badge)) is only created by the first
// `new Notification()`. In Mattermost Desktop that is the first message notification, so macOS'
// own permission prompt arrived at the very moment of that first message, the message itself was
// never shown as a banner (CI notify-diag.yml: queued but not delivered to the screen, later ones
// were), and quitting the app (or an auto-update restart) withdrew the still unanswered prompt, so
// people never saw macOS ask. Creating one notification object (never shown) right after start-up
// makes Electron set the delegate and ask macOS for permission before any message arrives.

import {Notification} from 'electron';

import {Logger} from 'common/log';

const log = new Logger('SmartSetterMacNotifications');

export function requestMacNotificationPermission() {
    if (process.platform !== 'darwin') {
        return;
    }
    try {
        if (!Notification.isSupported()) {
            log.warn('notifications are not supported');
            return;
        }

        // Constructing the object is enough: Electron creates its presenter (delegate + authorization
        // request) in the Notification constructor. It is never shown, so nothing appears on screen
        // except macOS' own "SmartSetter Chat would like to send you notifications" prompt the first time.
        const probe = new Notification({title: 'SmartSetter Chat', silent: true});
        log.info('asked macOS for notification permission', {created: Boolean(probe)});
    } catch (error) {
        log.warn('could not ask macOS for notification permission', {error});
    }
}
