// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {
    FilesystemPermissionRequest,
    IpcMainInvokeEvent,
    MediaAccessPermissionRequest,
    OpenExternalPermissionRequest,
    PermissionRequest,
    WebContents} from 'electron';
import {
    app,
    dialog,
    ipcMain,
    systemPreferences,
} from 'electron';

import CallsWidgetWindow from 'app/callsWidgetWindow';
import MainWindow from 'app/mainWindow/mainWindow';
import MessageModal from 'app/mainWindow/modals/messageModal';
import WebContentsManager from 'app/views/webContentsManager';
import {
    GET_MEDIA_ACCESS_STATUS,
    OPEN_WINDOWS_CAMERA_PREFERENCES,
    OPEN_WINDOWS_MICROPHONE_PREFERENCES,
    UPDATE_PATHS,
} from 'common/communication';
import Config from 'common/config';
import {migratePermissions} from 'common/config/migrationPreferences';
import JsonFileManager from 'common/JsonFileManager';
import {Logger} from 'common/log';
import type {MattermostServer} from 'common/servers/MattermostServer';
import {isTrustedURL, parseURL} from 'common/utils/url';
import {t} from 'common/utils/util';
import ViewManager from 'common/views/viewManager';
import {permissionsJson} from 'main/constants';
import {localizeMessage} from 'main/i18nManager';
import {openExternalSafely} from 'main/utils';

import type {Permissions} from 'types/permissions';

const log = new Logger('PermissionsManager');

// supported permission types
const supportedPermissionTypes = [
    'media',
    'geolocation',
    'notifications',
    'fullscreen',
    'openExternal',
    'clipboard-sanitized-write',
    'display-capture',
];

// permissions that require a dialog
const authorizablePermissionTypes = [
    'media',
    'geolocation',
    'notifications',
    'openExternal',
    'display-capture',
];

type PermissionsByOrigin = {
    [origin: string]: Permissions;
};

type PermissionRequestHandlerHandlerDetails = PermissionRequest & FilesystemPermissionRequest & MediaAccessPermissionRequest & OpenExternalPermissionRequest;

export class PermissionsManager extends JsonFileManager<PermissionsByOrigin> {
    private inflightPermissionChecks: Map<string, Promise<boolean>>;

    constructor(file: string) {
        super(file);

        // JsonFileManager only falls back to {} when parsing fails, so a file containing `null` needs this too
        this.json = this.json ?? {};

        if (migratePermissions(this.json)) {
            this.writeToFile().catch((error) => {
                log.error('Failed to save the migrated permissions', {error});
            });
        }

        this.inflightPermissionChecks = new Map();

        ipcMain.on(OPEN_WINDOWS_CAMERA_PREFERENCES, this.openWindowsCameraPreferences);
        ipcMain.on(OPEN_WINDOWS_MICROPHONE_PREFERENCES, this.openWindowsMicrophonePreferences);
        ipcMain.handle(GET_MEDIA_ACCESS_STATUS, this.handleGetMediaAccessStatus);
    }

    handlePermissionRequest = async (
        webContents: WebContents,
        permission: string,
        callback: (granted: boolean) => void,
        details: PermissionRequestHandlerHandlerDetails,
    ) => {
        callback(await this.doPermissionRequest(
            webContents.id,
            permission,
            details,
        ));
    };

    getForServer = (server: MattermostServer): Permissions | undefined => {
        return this.getValue(server.url.origin);
    };

    setForServer = (server: MattermostServer, permissions: Permissions) => {
        if (permissions.media?.allowed && (process.platform === 'win32' || process.platform === 'darwin')) {
            this.checkMediaAccess('microphone');
            this.checkMediaAccess('camera');
        }

        return this.setValue(server.url.origin, permissions);
    };

    private checkMediaAccess = (mediaType: 'microphone' | 'camera') => {
        if (systemPreferences.getMediaAccessStatus(mediaType) !== 'granted') {
            // For windows, the user needs to enable these manually
            if (process.platform === 'win32') {
                log.warn(`${mediaType} access disabled in Windows settings`);
            }

            systemPreferences.askForMediaAccess(mediaType);
        }
    };

    // SmartSetter (#421): make sure macOS itself has granted the microphone / camera before a call
    // uses it. Upstream only asks macOS when the permission is changed in the app's settings, so with
    // the in-app "Allow" (or an earlier one saved in permissions.json) macOS was never asked by the
    // app: SmartSetter Chat could be missing from System Settings > Privacy & Security > Microphone,
    // and after an update (new ad-hoc signature) macOS could attribute or drop the grant. Asking here
    // registers the app with macOS (one-time system prompt) and tells the user how to fix a denial.
    private macMediaWarned = new Set<string>();
    ensureMacMediaAccess = async (details: PermissionRequestHandlerHandlerDetails) => {
        if (process.platform !== 'darwin') {
            return;
        }
        const types = ((details as MediaAccessPermissionRequest).mediaTypes || ['audio']).
            map((m) => (m === 'video' ? 'camera' : 'microphone')) as Array<'microphone' | 'camera'>;
        for (const mediaType of [...new Set(types)]) {
            const status = systemPreferences.getMediaAccessStatus(mediaType);
            log.info('macOS media access', {mediaType, status});
            if (status === 'not-determined') {
                // eslint-disable-next-line no-await-in-loop
                const granted = await systemPreferences.askForMediaAccess(mediaType);
                log.info('macOS media access asked', {mediaType, granted});
            } else if ((status === 'denied' || status === 'restricted') && !this.macMediaWarned.has(mediaType)) {
                this.macMediaWarned.add(mediaType);
                const what = mediaType === 'camera' ? 'Camera' : 'Microphone';
                const pane = mediaType === 'camera' ? 'Privacy_Camera' : 'Privacy_Microphone';
                const mainWindow = MainWindow.get();
                const opts = {
                    type: 'warning' as const,
                    title: `${app.name}: ${what} is off`,
                    message: `macOS is not letting ${app.name} use the ${what.toLowerCase()}.`,
                    detail: `Open System Settings > Privacy & Security > ${what}, turn on ${app.name}, then quit and reopen ${app.name}. If it is already on, turn it off and on again (an update can reset it).`,
                    buttons: ['Open System Settings', 'Not now'],
                    defaultId: 0,
                    cancelId: 1,
                };
                const pick = mainWindow ? dialog.showMessageBox(mainWindow, opts) : dialog.showMessageBox(opts);
                pick.then(({response}) => {
                    if (response === 0) {
                        openExternalSafely(`x-apple.systempreferences:com.apple.preference.security?${pane}`);
                    }
                }).catch(() => {});
            }
        }
    };

    doPermissionRequest = async (
        webContentsId: number,
        permission: string,
        details: PermissionRequestHandlerHandlerDetails,
    ) => {
        const allowed = await this.doPermissionRequestInner(webContentsId, permission, details);
        if (allowed && permission === 'media') {
            await this.ensureMacMediaAccess(details).catch((e) => log.warn('macOS media access check failed', e));
        }
        return allowed;
    };

    private doPermissionRequestInner = async (
        webContentsId: number,
        permission: string,
        details: PermissionRequestHandlerHandlerDetails,
    ) => {
        log.debug('doPermissionRequest', {webContentsId, permission});

        // is the requested permission type supported?
        if (!supportedPermissionTypes.includes(permission)) {
            return false;
        }

        // allow if the request is coming from the local renderer process instead of the remote one
        const mainWindow = MainWindow.get();
        if (mainWindow && webContentsId === mainWindow.webContents.id) {
            return true;
        }

        let url = details.requestingUrl;
        if (permission === 'media' && details.securityOrigin) {
            url = details.securityOrigin;
        }

        const parsedURL = parseURL(url);
        if (!parsedURL) {
            return false;
        }

        let serverURL: URL | undefined;
        let serverId: string | undefined;
        if (CallsWidgetWindow.isCallsWidget(webContentsId)) {
            serverURL = CallsWidgetWindow.getViewURL();
            if (CallsWidgetWindow.mainViewId) {
                serverId = ViewManager.getView(CallsWidgetWindow.mainViewId)?.serverId;
            }
        } else {
            const view = WebContentsManager.getViewByWebContentsId(webContentsId);
            if (!view) {
                return false;
            }
            serverURL = WebContentsManager.getServerURLByViewId(view.id);
            serverId = view.serverId;
        }

        if (!serverURL) {
            return false;
        }

        // For GPO servers, we always allow permissions since they are trusted
        const serverHref = serverURL.href;
        if (Config.registryData?.servers?.some((s) => parseURL(s.url)?.href === serverHref)) {
            return true;
        }

        // Exception for embedded videos such as YouTube
        // We still want to ask permission to do this though
        const isExternalFullscreen = permission === 'fullscreen' && parsedURL.origin !== serverURL.origin;
        const isTrustedEmbeddedMedia = permission === 'media' && this.isTrustedEmbeddedMediaOrigin(parsedURL, serverURL);
        const permissionOrigin = isTrustedEmbeddedMedia ? serverURL.origin : parsedURL.origin;
        const dialogOrigin = isTrustedEmbeddedMedia ? `${serverURL.origin} (via ${parsedURL.origin})` : parsedURL.origin;

        // is the requesting url trusted?
        if (!(isTrustedURL(parsedURL, serverURL) || (permission === 'media' && parsedURL.origin === serverURL.origin) || isTrustedEmbeddedMedia || isExternalFullscreen)) {
            return false;
        }

        // For certain permission types, we need to confirm with the user
        if (authorizablePermissionTypes.includes(permission) || isExternalFullscreen) {
            const currentPermission = this.json[permissionOrigin]?.[permission];

            // If previously allowed, just allow
            if (currentPermission?.allowed) {
                return true;
            }

            // If denied permanently, deny
            if (currentPermission?.alwaysDeny) {
                return false;
            }

            if (!mainWindow) {
                return false;
            }

            // Make sure we don't pop multiple dialogs for the same permission check
            const permissionKey = `${serverId}:${permissionOrigin}:${permission}`;
            if (this.inflightPermissionChecks.has(permissionKey)) {
                return this.inflightPermissionChecks.get(permissionKey)!;
            }

            const promise = new Promise<boolean>((resolve) => {
                if (process.env.NODE_ENV === 'test') {
                    resolve(false);
                    return;
                }

                // Show the dialog to ask the user
                MessageModal.showMessageModal({
                    title: localizeMessage('main.permissionsManager.checkPermission.dialog.title', 'Permission Requested'),
                    message: localizeMessage(`main.permissionsManager.checkPermission.dialog.message.${permission}`, '{appName} ({url}) is requesting the "{permission}" permission.', {appName: app.name, url: dialogOrigin, permission, externalURL: details.externalURL}),
                    detail: localizeMessage(`main.permissionsManager.checkPermission.dialog.detail.${permission}`, 'Would you like to grant {appName} this permission?', {appName: app.name}),
                    type: 'question',
                    buttons: [
                        localizeMessage('label.deny', 'Deny'),
                        localizeMessage('label.denyPermanently', 'Deny Permanently'),
                        localizeMessage('label.allow', 'Allow'),
                    ],
                    defaultId: 2,
                    cancelId: 0,
                }, {serverId}).then(({response}) => {
                    // Save their response
                    const newPermission = {
                        allowed: response === 2,
                        alwaysDeny: (response === 1) ? true : undefined,
                    };
                    this.json[permissionOrigin] = {
                        ...this.json[permissionOrigin],
                        [permission]: newPermission,
                    };
                    this.writeToFile();

                    this.inflightPermissionChecks.delete(permissionKey);

                    if (response < 2) {
                        resolve(false);
                    }

                    resolve(true);
                });
            });

            this.inflightPermissionChecks.set(permissionKey, promise);
            return promise;
        }

        // We've checked everything so we're okay to grant the remaining cases
        return true;
    };

    private isTrustedEmbeddedMediaOrigin = (requestURL: URL, serverURL: URL) => {
        return Config.data?.trustedEmbeddedMediaOrigins?.some((originPair) => {
            const serverOrigin = parseURL(originPair.serverOrigin);
            const embeddedOrigin = parseURL(originPair.embeddedOrigin);
            return serverOrigin?.origin === serverURL.origin && embeddedOrigin?.origin === requestURL.origin;
        }) ?? false;
    };

    private openWindowsCameraPreferences = () => openExternalSafely('ms-settings:privacy-webcam');
    private openWindowsMicrophonePreferences = () => openExternalSafely('ms-settings:privacy-microphone');
    private handleGetMediaAccessStatus = (event: IpcMainInvokeEvent, mediaType: 'microphone' | 'camera' | 'screen') => systemPreferences.getMediaAccessStatus(mediaType);
}

t('main.permissionsManager.checkPermission.dialog.message.media');
t('main.permissionsManager.checkPermission.dialog.message.geolocation');
t('main.permissionsManager.checkPermission.dialog.message.notifications');
t('main.permissionsManager.checkPermission.dialog.message.openExternal');
t('main.permissionsManager.checkPermission.dialog.message.display-capture');
t('main.permissionsManager.checkPermission.dialog.detail.media');
t('main.permissionsManager.checkPermission.dialog.detail.geolocation');
t('main.permissionsManager.checkPermission.dialog.detail.notifications');
t('main.permissionsManager.checkPermission.dialog.detail.openExternal');
t('main.permissionsManager.checkPermission.dialog.detail.display-capture');

let permissionsManager = new PermissionsManager(permissionsJson);

ipcMain.on(UPDATE_PATHS, () => {
    ipcMain.removeAllListeners(OPEN_WINDOWS_CAMERA_PREFERENCES);
    ipcMain.removeAllListeners(OPEN_WINDOWS_MICROPHONE_PREFERENCES);
    ipcMain.removeHandler(GET_MEDIA_ACCESS_STATUS);
    permissionsManager = new PermissionsManager(permissionsJson);
});

export default permissionsManager;
