// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {IpcRendererEvent} from 'electron';
import {contextBridge, ipcRenderer, webFrame} from 'electron';

import type {DesktopAPI} from '@mattermost/desktop-api';

import {
    NOTIFY_MENTION,
    SESSION_EXPIRED,
    REACT_APP_INITIALIZED,
    USER_ACTIVITY_UPDATE,
    BROWSER_HISTORY_PUSH,
    GET_VIEW_INFO_FOR_TEST,
    CALLS_JOIN_CALL,
    CALLS_JOINED_CALL,
    CALLS_LEAVE_CALL,
    DESKTOP_SOURCES_MODAL_REQUEST,
    CALLS_WIDGET_SHARE_SCREEN,
    CALLS_ERROR,
    CALLS_JOIN_REQUEST,
    GET_IS_DEV_MODE,
    TOGGLE_SECURE_INPUT,
    GET_APP_INFO,
    REQUEST_BROWSER_HISTORY_STATUS,
    BROWSER_HISTORY_STATUS_UPDATED,
    NOTIFICATION_CLICKED,
    CALLS_WIDGET_RESIZE,
    CALLS_LINK_CLICK,
    CALLS_POPOUT_FOCUS,
    CALLS_WIDGET_OPEN_THREAD,
    CALLS_WIDGET_OPEN_STOP_RECORDING_MODAL,
    CALLS_WIDGET_OPEN_USER_SETTINGS,
    GET_DESKTOP_SOURCES,
    UNREADS_AND_MENTIONS,
    TAB_LOGIN_CHANGED,
    SESSION_ATTRIBUTES_MANIFEST_INVALIDATED,
    SESSION_ATTRIBUTES_RESEND_REQUESTED,
    SESSION_ATTRIBUTES_FIELD_UPDATED,
    METRICS_SEND,
    METRICS_REQUEST,
    METRICS_RECEIVE,
    UPDATE_SERVER_THEME,
    UPDATE_THEME,
    DARK_MODE_CHANGE,
    GET_DARK_MODE,
    CAN_POPOUT,
    OPEN_POPOUT,
    CAN_USE_POPOUT_OPTION,
    SEND_TO_PARENT,
    SEND_TO_POPOUT,
    MESSAGE_FROM_PARENT,
    MESSAGE_FROM_POPOUT,
    POPOUT_CLOSED,
    WINDOW_CLOSE,
    UPDATE_POPOUT_TITLE_TEMPLATE,
} from 'common/communication';

import type {ExternalAPI} from 'types/externalAPI';

const createListener: ExternalAPI['createListener'] = (channel: string, listener: (...args: never[]) => void) => {
    const listenerWithEvent = (_: IpcRendererEvent, ...args: unknown[]) =>
        listener(...args as never[]);
    ipcRenderer.on(channel, listenerWithEvent);
    return () => {
        ipcRenderer.off(channel, listenerWithEvent);
    };
};

const desktopAPI: DesktopAPI = {

    // Initialization
    isDev: () => ipcRenderer.invoke(GET_IS_DEV_MODE),
    getAppInfo: () => ipcRenderer.invoke(GET_APP_INFO),
    reactAppInitialized: () => {
        getThemeValues();
        ipcRenderer.send(REACT_APP_INITIALIZED);
    },

    // Session
    setSessionExpired: (isExpired) => ipcRenderer.send(SESSION_EXPIRED, isExpired),
    onUserActivityUpdate: (listener) => createListener(USER_ACTIVITY_UPDATE, listener),

    onLogin: () => ipcRenderer.send(TAB_LOGIN_CHANGED, true),
    onLogout: () => ipcRenderer.send(TAB_LOGIN_CHANGED, false),
    invalidateSessionAttributeManifest: () => ipcRenderer.send(SESSION_ATTRIBUTES_MANIFEST_INVALIDATED),
    resendSessionAttributes: () => ipcRenderer.send(SESSION_ATTRIBUTES_RESEND_REQUESTED),
    updateSessionAttribute: (field) => ipcRenderer.send(SESSION_ATTRIBUTES_FIELD_UPDATED, field),

    // Unreads/mentions/notifications
    sendNotification: (title, body, channelId, teamId, url, silent, soundName) =>
        ipcRenderer.invoke(NOTIFY_MENTION, title, body, channelId, teamId, url, silent, soundName),
    onNotificationClicked: (listener) => createListener(NOTIFICATION_CLICKED, listener),
    setUnreadsAndMentions: (isUnread, mentionCount) => ipcRenderer.send(UNREADS_AND_MENTIONS, isUnread, mentionCount),

    // Navigation
    requestBrowserHistoryStatus: () => ipcRenderer.invoke(REQUEST_BROWSER_HISTORY_STATUS),
    onBrowserHistoryStatusUpdated: (listener) => createListener(BROWSER_HISTORY_STATUS_UPDATED, listener),
    onBrowserHistoryPush: (listener) => createListener(BROWSER_HISTORY_PUSH, listener),
    sendBrowserHistoryPush: (path) => ipcRenderer.send(BROWSER_HISTORY_PUSH, path),

    updateTheme: (theme) => ipcRenderer.send(UPDATE_THEME, theme),
    getDarkMode: () => ipcRenderer.invoke(GET_DARK_MODE),
    onDarkModeChanged: (listener) => createListener(DARK_MODE_CHANGE, listener),

    // Calls
    joinCall: (opts) => ipcRenderer.invoke(CALLS_JOIN_CALL, opts),
    leaveCall: () => ipcRenderer.send(CALLS_LEAVE_CALL),

    callsWidgetConnected: (callID, sessionID) => ipcRenderer.send(CALLS_JOINED_CALL, callID, sessionID),
    resizeCallsWidget: (width, height) => ipcRenderer.send(CALLS_WIDGET_RESIZE, width, height),

    sendCallsError: (err, callID, errMsg) => ipcRenderer.send(CALLS_ERROR, err, callID, errMsg),
    onCallsError: (listener) => createListener(CALLS_ERROR, listener),

    getDesktopSources: (opts) => ipcRenderer.invoke(GET_DESKTOP_SOURCES, opts),
    openScreenShareModal: () => ipcRenderer.send(DESKTOP_SOURCES_MODAL_REQUEST),
    onOpenScreenShareModal: (listener) => createListener(DESKTOP_SOURCES_MODAL_REQUEST, listener),

    shareScreen: (sourceID, withAudio) => ipcRenderer.send(CALLS_WIDGET_SHARE_SCREEN, sourceID, withAudio),
    onScreenShared: (listener) => createListener(CALLS_WIDGET_SHARE_SCREEN, listener),

    sendJoinCallRequest: (callId) => ipcRenderer.send(CALLS_JOIN_REQUEST, callId),
    onJoinCallRequest: (listener) => createListener(CALLS_JOIN_REQUEST, listener),

    openLinkFromCalls: (url) => ipcRenderer.send(CALLS_LINK_CLICK, url),

    focusPopout: () => ipcRenderer.send(CALLS_POPOUT_FOCUS),

    openThreadForCalls: (threadID) => ipcRenderer.send(CALLS_WIDGET_OPEN_THREAD, threadID),
    onOpenThreadForCalls: (listener) => createListener(CALLS_WIDGET_OPEN_THREAD, listener),

    openStopRecordingModal: (channelID) => ipcRenderer.send(CALLS_WIDGET_OPEN_STOP_RECORDING_MODAL, channelID),
    onOpenStopRecordingModal: (listener) => createListener(CALLS_WIDGET_OPEN_STOP_RECORDING_MODAL, listener),

    openCallsUserSettings: () => ipcRenderer.send(CALLS_WIDGET_OPEN_USER_SETTINGS),
    onOpenCallsUserSettings: (listener) => createListener(CALLS_WIDGET_OPEN_USER_SETTINGS, listener),

    onSendMetrics: (listener) => createListener(METRICS_SEND, listener),

    // Utility
    unregister: (channel) => ipcRenderer.removeAllListeners(channel),
    closeWindow: () => ipcRenderer.send(WINDOW_CLOSE),

    // Popouts
    canPopout: () => ipcRenderer.invoke(CAN_POPOUT),
    openPopout: (path, props) => ipcRenderer.invoke(OPEN_POPOUT, path, props),
    canUsePopoutOption: (optionName) => ipcRenderer.invoke(CAN_USE_POPOUT_OPTION, optionName),
    sendToParent: (channel, ...args) => ipcRenderer.send(SEND_TO_PARENT, channel, ...args),
    onMessageFromParent: (listener) => createListener(MESSAGE_FROM_PARENT, listener),
    sendToPopout: (id, channel, ...args) => ipcRenderer.send(SEND_TO_POPOUT, id, channel, ...args),
    onMessageFromPopout: (listener) => createListener(MESSAGE_FROM_POPOUT, listener),
    onPopoutClosed: (listener) => createListener(POPOUT_CLOSED, listener),
    updatePopoutTitleTemplate: (titleTemplate) => ipcRenderer.send(UPDATE_POPOUT_TITLE_TEMPLATE, titleTemplate),
};
contextBridge.exposeInMainWorld('desktopAPI', desktopAPI);

ipcRenderer.on(METRICS_REQUEST, async (_, name, serverId) => {
    const memory = await process.getProcessMemoryInfo();
    ipcRenderer.send(METRICS_RECEIVE, name, {serverId, cpu: process.getCPUUsage().percentCPUUsage, memory: memory.residentSet ?? memory.private});
});

// Call this once to unset it to 0
process.getCPUUsage();

// Specific info for the testing environment
if (process.env.NODE_ENV === 'test') {
    contextBridge.exposeInMainWorld('testHelper', {
        getViewInfoForTest: () => ipcRenderer.invoke(GET_VIEW_INFO_FOR_TEST),
    });
}

/****************************************************************************
 * window/document listeners
 * These are here to perform specific tasks when global window or document events happen
 * Avoid using these unless absolutely necessary
 ****************************************************************************
 */

// Enable secure input on macOS clients when the user is on a password input
let isPasswordBox = false;
const shouldSecureInput = (element: {tagName?: string; type?: string} | null, force = false) => {
    const targetIsPasswordBox = (element && element.tagName === 'INPUT' && element.type === 'password');
    if (targetIsPasswordBox && (!isPasswordBox || force)) {
        ipcRenderer.send(TOGGLE_SECURE_INPUT, true);
    } else if (!targetIsPasswordBox && (isPasswordBox || force)) {
        ipcRenderer.send(TOGGLE_SECURE_INPUT, false);
    }

    isPasswordBox = Boolean(targetIsPasswordBox);
};
window.addEventListener('focusin', (event) => {
    shouldSecureInput(event.target as Element);
});
window.addEventListener('focus', () => {
    shouldSecureInput(document.activeElement, true);
});

// exit fullscreen embedded elements like youtube - https://mattermost.atlassian.net/browse/MM-19226
ipcRenderer.on('exit-fullscreen', () => {
    if (document.fullscreenElement && document.fullscreenElement.nodeName.toLowerCase() === 'iframe') {
        document.exitFullscreen();
    }
});

// mattermost-webapp is SPA. So cache is not cleared due to no navigation.
// We needed to manually clear cache to free memory in long-term-use.
// http://seenaburns.com/debugging-electron-memory-usage/
const CLEAR_CACHE_INTERVAL = 6 * 60 * 60 * 1000; // 6 hours
setInterval(() => {
    webFrame.clearCache();
}, CLEAR_CACHE_INTERVAL);

// Do not allow window.close to be called from the renderer process
// Instead, force it through the main process
contextBridge.executeInMainWorld({
    func: () => {
        Object.defineProperty(window, 'close', {
            configurable: false,
            enumerable: false,
            writable: false,
            value: () => {
                (window as unknown as {desktopAPI: Pick<DesktopAPI, 'closeWindow'>}).desktopAPI.closeWindow();
            },
        });
    },
});

function getThemeValues() {
    const style = window.getComputedStyle(document.body);
    ipcRenderer.send(UPDATE_SERVER_THEME, {
        sidebarBg: style.getPropertyValue('--sidebar-bg'),
        sidebarText: style.getPropertyValue('--sidebar-text'),
        sidebarUnreadText: style.getPropertyValue('--sidebar-unread-text'),
        sidebarTextHoverBg: style.getPropertyValue('--sidebar-text-hover-bg'),
        sidebarTextActiveBorder: style.getPropertyValue('--sidebar-text-active-border'),
        sidebarTextActiveColor: style.getPropertyValue('--sidebar-text-active-color'),
        sidebarHeaderBg: style.getPropertyValue('--sidebar-header-bg'),
        sidebarTeamBarBg: style.getPropertyValue('--sidebar-team-bar-bg'),
        sidebarHeaderTextColor: style.getPropertyValue('--sidebar-header-text-color'),
        onlineIndicator: style.getPropertyValue('--online-indicator'),
        awayIndicator: style.getPropertyValue('--away-indicator'),
        dndIndicator: style.getPropertyValue('--dnd-indicator'),
        mentionBg: style.getPropertyValue('--mention-bg'),
        mentionColor: style.getPropertyValue('--mention-color'),
        centerChannelBg: style.getPropertyValue('--center-channel-bg'),
        centerChannelColor: style.getPropertyValue('--center-channel-color'),
        newMessageSeparator: style.getPropertyValue('--new-message-separator'),
        linkColor: style.getPropertyValue('--link-color'),
        buttonBg: style.getPropertyValue('--button-bg'),
        buttonColor: style.getPropertyValue('--button-color'),
        errorTextColor: style.getPropertyValue('--error-text'),
        mentionHighlightBg: style.getPropertyValue('--mention-highlight-bg'),
        mentionHighlightLink: style.getPropertyValue('--mention-highlight-link'),
        codeTheme: style.getPropertyValue('--code-theme'),
    });
}

/****************************************************************************
 * SmartSetter: Slack-style window frame.
 * The server view fills the window, so the web app's own header (#global-header) is the
 * title bar: draggable, with room for the macOS traffic lights or the Windows window buttons,
 * and everything interactive stays clickable. On Windows/Linux a menu button opens the app menu.
 ****************************************************************************
 */
const SMARTSETTER_OPEN_APP_MENU = 'smartsetter-open-app-menu';
function smartSetterFrame() {
    if (document.getElementById('ss-desktop-frame') || window.top !== window || window.location.pathname.includes('/plugins/')) {
        return;
    }
    const platform = process.platform;
    const root = document.documentElement;
    root.classList.add('ss-desktop', `ss-${platform}`);

    const style = document.createElement('style');
    style.id = 'ss-desktop-frame';
    style.textContent = `
/* Only the empty header background drags the window. Everything that can be clicked inside the
   header (and every menu, popover or dialog that opens from it) is no-drag. Electron gives drag
   regions priority over clicks, so a missing no-drag makes a control dead. */
html.ss-desktop:not(:has(#global-header)) body::before {
  content: ""; position: fixed; top: 0; left: 0; right: 0; height: 32px; z-index: 0;
  -webkit-app-region: drag; pointer-events: none;
}
html.ss-desktop #global-header { -webkit-app-region: drag; }
html.ss-desktop #global-header :is(button, a, input, select, textarea, label, img, svg, i,
  [role="button"], [role="menuitem"], [role="menu"], [role="search"], [role="combobox"], [role="textbox"],
  [role="link"], [role="tab"], [tabindex], [aria-haspopup], [aria-expanded], [aria-label], [onclick],
  [contenteditable], .dropdown, .dropdown-toggle, .HeaderIconButton, .Avatar, .status-wrapper,
  .userAccountMenu_menuButton, #switchProductMenuButton, .globalHeader-leftControls-productMenuButton,
  #searchFormContainer, #searchBox, .search-bar__container, [class*="SearchContainer"],
  [class*="HistoryButtons"], [class*="history"], [class*="ProductMenu"], [class*="productMenu"],
  [class*="productBranding"], .ss-nodrag),
html.ss-desktop :is(a, button, input, select, textarea, [role="button"], [role="menu"], [role="menuitem"],
  [role="dialog"], [role="listbox"], [role="option"], .modal, .modal-backdrop, .dropdown-menu, .Menu,
  .MuiPopover-root, .MuiModal-root, .MuiMenu-paper, .MuiPaper-root, .a11y__popup, .tooltip, .popover,
  #ss-app-menu, .ss-nodrag) { -webkit-app-region: no-drag; }
/* The top strip (banner if one is shown, else the header) sits under the window buttons. */
html.ss-desktop .announcement-bar:not(.ss-banner-preview) { -webkit-app-region: drag; }
html.ss-desktop .announcement-bar :is(.announcement-bar__close, a, button, [role="button"], [tabindex], .ss-nodrag) { -webkit-app-region: no-drag; }
html.ss-darwin:not(:has(.announcement-bar:not(.ss-banner-preview))) #global-header { padding-left: 80px !important; }
html.ss-darwin .announcement-bar:not(.ss-banner-preview) { padding-left: 80px !important; }
html.ss-darwin .hfroute-header { padding-left: 80px !important; }
html.ss-win32:not(:has(.announcement-bar:not(.ss-banner-preview))) #global-header,
html.ss-linux:not(:has(.announcement-bar:not(.ss-banner-preview))) #global-header { padding-left: 44px !important; padding-right: 140px !important; }
html.ss-win32 .announcement-bar:not(.ss-banner-preview), html.ss-linux .announcement-bar:not(.ss-banner-preview) { padding-left: 44px !important; padding-right: 150px !important; }
html.ss-win32 .announcement-bar:not(.ss-banner-preview) .announcement-bar__close,
html.ss-linux .announcement-bar:not(.ss-banner-preview) .announcement-bar__close { right: 146px !important; }
html.ss-win32 .hfroute-header, html.ss-linux .hfroute-header { padding-left: 44px !important; padding-right: 140px !important; }
#ss-app-menu {
  position: fixed; top: 4px; left: 6px; width: 32px; height: 32px; z-index: 2147483000;
  display: flex; align-items: center; justify-content: center; border: 0; border-radius: 6px;
  background: transparent; color: rgba(255, 255, 255, .85); cursor: pointer; padding: 0;
}
#ss-app-menu:hover { background: rgba(255, 255, 255, .16); color: #fff; }
html.ss-desktop:not(:has(#global-header)) #ss-app-menu { color: rgba(63, 14, 64, .8); }
`;
    (document.head || document.documentElement).appendChild(style);

    if (platform !== 'darwin') {
        const btn = document.createElement('button');
        btn.id = 'ss-app-menu';
        btn.type = 'button';
        btn.title = 'Menu (Alt)';
        btn.setAttribute('aria-label', 'Menu');
        btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="2" y="3" width="12" height="1.6" rx=".8"/><rect x="2" y="7.2" width="12" height="1.6" rx=".8"/><rect x="2" y="11.4" width="12" height="1.6" rx=".8"/></svg>';
        btn.addEventListener('click', () => ipcRenderer.send(SMARTSETTER_OPEN_APP_MENU));
        document.body.appendChild(btn);
    }

    // Fallback for header controls the selector list doesn't know (new Mattermost versions, plugin
    // buttons): anything in the top strip that shows a pointer cursor or is focusable gets
    // .ss-nodrag. Re-run whenever the header re-renders.
    const strips = '#global-header, .announcement-bar';
    const markClickable = () => {
        document.querySelectorAll<HTMLElement>(strips).forEach((strip) => {
            strip.querySelectorAll<HTMLElement>('*').forEach((el) => {
                if (el.classList.contains('ss-nodrag')) {
                    return;
                }
                const cs = getComputedStyle(el);
                if (cs.cursor === 'pointer' || cs.cursor === 'text' || el.tabIndex >= 0 || el.onclick) {
                    el.classList.add('ss-nodrag');
                }
            });
        });
    };
    let queued = false;
    const queue = () => {
        if (queued) {
            return;
        }
        queued = true;
        setTimeout(() => {
            queued = false;
            markClickable();
        }, 250);
    };
    new MutationObserver((records) => {
        for (const r of records) {
            const t = r.target as Element;
            if (t.nodeType === 1 && (t.closest?.(strips) || (t as Element).querySelector?.(strips))) {
                queue();
                return;
            }
        }
    }).observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style']});
    queue();
}
if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', smartSetterFrame);
} else {
    smartSetterFrame();
}

/****************************************************************************
 * SmartSetter: orange "update ready" bar at the very top of the chat window, above the green
 * announcement banner, with a Restart button. It sits in the web app's empty
 * `classification-banner` grid row so it never overlaps the other bars, and counts as an
 * announcement bar so the layout makes room for it.
 ****************************************************************************
 */
let ssUpdateVersion: string | null = null;
function smartSetterUpdateBar() {
    if (window.top !== window || window.location.pathname.includes('/plugins/')) {
        return;
    }
    if (!document.getElementById('ss-update-bar-style')) {
        const style = document.createElement('style');
        style.id = 'ss-update-bar-style';
        style.textContent = `
#root > .announcement-bar.ss-update-bar { grid-area: classification-banner !important; background: #ea580c !important; color: #fff !important;
  display: flex !important; align-items: center; justify-content: center; gap: 14px; height: 40px; min-height: 40px; font: 600 14px/20px Inter, "Open Sans", -apple-system, "Segoe UI", sans-serif; }
#root > .ss-update-bar .ss-update-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#root > .ss-update-bar .ss-update-btn { -webkit-app-region: no-drag; border: 0; border-radius: 6px; padding: 5px 12px; background: #fff; color: #c2410c;
  font: 700 13px/18px Inter, "Open Sans", -apple-system, "Segoe UI", sans-serif; cursor: pointer; }
#root > .ss-update-bar .ss-update-btn:hover { background: #fff7ed; }
#root > .ss-update-bar .ss-update-btn:disabled { opacity: .7; cursor: default; }
`;
        document.head.appendChild(style);
    }
    const root = document.getElementById('root');
    const bar = document.getElementById('ss-update-bar');
    if (!ssUpdateVersion || !root || !document.getElementById('global-header')) {
        bar?.remove();
        return;
    }
    if (bar && bar.parentElement === root) {
        return;
    }
    bar?.remove();
    const el = document.createElement('div');
    el.id = 'ss-update-bar';
    el.className = 'announcement-bar ss-update-bar';
    const text = document.createElement('span');
    text.className = 'ss-update-text';
    text.textContent = `SmartSetter Chat ${ssUpdateVersion} is ready.`;
    const btn = document.createElement('button');
    btn.className = 'ss-update-btn ss-nodrag';
    btn.textContent = 'Restart to update';
    btn.addEventListener('click', () => {
        btn.disabled = true;
        btn.textContent = 'Restarting...';
        ipcRenderer.send('smartsetter-restart-to-update');
    });
    el.append(text, btn);
    root.prepend(el);
    const n = document.querySelectorAll('#root > .announcement-bar').length;
    document.documentElement.style.setProperty('--announcement-bar-count', String(n));
    document.body.classList.add('announcement-bar--fixed');
}
function smartSetterUpdateBarStart() {
    ipcRenderer.invoke('smartsetter-update-state').then((v) => {
        ssUpdateVersion = v || null;
        smartSetterUpdateBar();
    }).catch(() => undefined);
    ipcRenderer.on('smartsetter-update-ready', (_event, v) => {
        ssUpdateVersion = v || null;
        smartSetterUpdateBar();
    });
    // #root and the header are re-rendered on navigation: put the bar back when needed.
    setInterval(smartSetterUpdateBar, 2000);
}
if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', smartSetterUpdateBarStart);
} else {
    smartSetterUpdateBarStart();
}
