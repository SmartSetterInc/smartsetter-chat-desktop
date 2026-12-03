// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
// SmartSetter: About panel for the rebranded build (keeps the Mattermost attribution).

import path from 'path';

import {app, BrowserWindow, ipcMain, Menu} from 'electron';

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

// SmartSetter: the menu button in the web header (Windows/Linux) opens the app menu
// (File, Edit, View, Window, Help), since the frameless window has no menu bar.
export function setSmartSetterAppMenuButton() {
    ipcMain.on('smartsetter-open-app-menu', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getFocusedWindow() ?? undefined;
        Menu.getApplicationMenu()?.popup({window: win, x: 6, y: 38});
    });
}
