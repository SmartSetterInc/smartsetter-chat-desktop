// Copyright (c) 2015-2016 Yuya Ochiai
// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {BuildConfig} from 'types/config';

// For detailed guides, please refer to https://docs.mattermost.com/deployment/desktop-app-deployment.html

/**
 * Build-time configuration. End-users can't change these parameters.
 * @prop {Object[]} defaultServers
 * @prop {string} defaultServers[].name - The view name for default server.
 * @prop {string} defaultServers[].url - The URL for default server.
 * @prop {string} defaultServers[].order - Sort order for server views (0, 1, 2)
 * @prop {string} helpLink - The URL for "Help->Learn More..." menu item.
 *                           If null is specified, the menu disappears.
 * @prop {boolean} enableServerManagement - Whether users can edit servers configuration.
 *                                          Specify at least one server for "defaultServers"
 *                                          when "enableServerManagement is set to false
 * @prop {[]} managedResources - Defines which paths are managed
 * @prop {[]} allowedProtocols - Defines which protocols should be automatically allowed
 * @prop {[]} trustedEmbeddedMediaOrigins - Explicit origin pairs that may share media permissions for embedded content
 */
const buildConfig: BuildConfig = {
    // SmartSetter: one fixed server, users can't add or edit servers.
    defaultServers: [
        {
            name: 'SmartSetter',
            // #247: the web app moved to /app (the root is the landing page). Installs that still
            // have the root keep working: the server forwards the root to the app.
            url: 'https://chat.smartsetter.io/app',
        },
    ],
    helpLink: 'https://smartsetter.io/contact/',
    academyLink: '',
    upgradeLink: 'https://chat.smartsetter.io/downloads/',
    enableServerManagement: false,
    enableUpdateNotifications: true,

    // SmartSetter: version check reads <url>/latest.txt; "Download" opens our downloads page.
    updateNotificationURL: 'https://chat.smartsetter.io/downloads',
    macAppStoreUpdateURL: '',
    windowsStoreUpdateURL: '',
    linuxUpdateURL: 'https://chat.smartsetter.io/downloads/',
    linuxGitHubReleaseURL: 'https://chat.smartsetter.io/downloads',
    managedResources: ['trusted'],
    allowedProtocols: [
        'mattermost',
        'ftp',
        'mailto',
        'tel',

        // SmartSetter (#422): the call widget's "Open settings" buttons (screen recording, microphone and
        // camera permission help) open the system settings page directly, without the "Open external app?" prompt.
        'x-apple.systempreferences',
        'ms-settings',
    ],
    trustedEmbeddedMediaOrigins: [],
};

export default buildConfig;
