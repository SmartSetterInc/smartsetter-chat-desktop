// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
// SmartSetter: About panel for the rebranded build (keeps the Mattermost attribution).

import path from 'path';

import {app} from 'electron';

export function setSmartSetterAboutPanel() {
    app.setAboutPanelOptions({
        applicationName: 'SmartSetter Chat',
        applicationVersion: app.getVersion(),
        version: '',
        copyright: 'Built on Mattermost. Mattermost Desktop is open source (Apache-2.0), \u00A9 Mattermost, Inc.; Mattermost is a trademark of Mattermost, Inc.',
        credits: 'SmartSetter Chat for chat.smartsetter.io',
        website: 'https://chat.smartsetter.io/downloads/',
        iconPath: path.resolve(app.getAppPath(), 'assets', 'appicon_48.png'),
    });
}
