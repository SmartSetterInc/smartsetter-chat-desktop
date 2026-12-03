// SmartSetter: "Sign in with Google" inside the app window.
//
// The login page button (branding/web/google-login.js on the server) is a same-window link to our
// plugin's gateway /plugins/io.smartsetter.chat/google/login, which redirects to accounts.google.com,
// which comes back to /plugins/io.smartsetter.chat/google/callback (sets the session cookies) and then
// redirects into the app. Mattermost Desktop only lets the server view navigate to team, login and
// admin URLs and drops everything else, so the click did nothing. While a Google sign-in is running
// in a view, this allows the plugin's google/ paths and Google's own sign-in hosts, and sends a plain
// Chrome user agent to Google (Google refuses sign-in in browsers that say "Electron").

import {app, webContents} from 'electron';

import {isInternalURL} from 'common/utils/url';

const GOOGLE_PATH = '/plugins/io.smartsetter.chat/google/';
const FLOW_MAX_MS = 15 * 60 * 1000;

const flows = new Map<number, {until: number; userAgent: string}>();

export function isGoogleGatewayURL(serverURL: URL, url: URL) {
    return isInternalURL(url, serverURL) && url.pathname.startsWith(GOOGLE_PATH);
}

export function isGoogleSignInURL(url: URL) {
    if (url.protocol !== 'https:') {
        return false;
    }
    const host = url.hostname.toLowerCase();
    return host === 'accounts.google.com' ||
        host.endsWith('.google.com') ||
        host === 'accounts.youtube.com' ||
        (/^accounts\.google\.[a-z]{2,3}(\.[a-z]{2})?$/).test(host);
}

export function browserUserAgent(ua = app.userAgentFallback) {
    return ua.
        replace(/\s(Electron|Mattermost)\/\S+/g, '').
        replace(/\s[^\s/]*SmartSetter[^\s/]*(\s[^\s/]+)?\/\S+/gi, '').
        replace(/\s+/g, ' ').
        trim();
}

function flowActive(id: number) {
    const flow = flows.get(id);
    if (!flow) {
        return false;
    }
    if (Date.now() > flow.until) {
        endFlow(id);
        return false;
    }
    return true;
}

function endFlow(id: number) {
    const flow = flows.get(id);
    flows.delete(id);
    const wc = webContents.fromId(id);
    if (flow && wc && !wc.isDestroyed()) {
        wc.setUserAgent(flow.userAgent);
    }
}

// Called first in the view's will-navigate/will-redirect handler.
// true = allow this navigation; false = let Mattermost's normal rules decide.
export function allowGoogleLoginNavigation(webContentsId: number, serverURL: URL, url: URL) {
    if (isGoogleGatewayURL(serverURL, url)) {
        if (!flows.has(webContentsId)) {
            const wc = webContents.fromId(webContentsId);
            const userAgent = wc?.getUserAgent() || app.userAgentFallback;
            flows.set(webContentsId, {until: Date.now() + FLOW_MAX_MS, userAgent});
            wc?.setUserAgent(browserUserAgent(userAgent));
        }
        return true;
    }
    if (!flowActive(webContentsId)) {
        return false;
    }
    if (isGoogleSignInURL(url)) {
        return true;
    }
    if (isInternalURL(url, serverURL)) {
        // back in the app (after the callback): normal user agent and rules again
        endFlow(webContentsId);
    }
    return false;
}

// For session.webRequest.onBeforeSendHeaders: Google hosts get a plain Chrome user agent.
export function googleUserAgentHeader(details: {url: string; requestHeaders: Record<string, string>}): Record<string, string> {
    try {
        const url = new URL(details.url);
        const ua = details.requestHeaders['User-Agent'];
        if (ua && isGoogleSignInURL(url)) {
            return {'User-Agent': browserUserAgent(ua)};
        }
    } catch {
        // not a URL we care about
    }
    return {};
}
