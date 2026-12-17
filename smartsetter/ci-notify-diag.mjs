// CI only (workflow notify-diag.yml): sends a mention notification through the app's real path
// (server view -> window.desktopAPI.sendNotification -> main NotificationManager -> Electron
// Notification -> UNUserNotificationCenter) and prints what the app reported, so the runner's
// unified log (usernoted) and com.apple.ncprefs can show what macOS did with it.
// Usage: node smartsetter/ci-notify-diag.mjs <label>
// Env: CDP_PORT (default 9222), SHOT_DIR (screenshots).
import {execFileSync} from 'node:child_process';
import path from 'node:path';

const port = process.env.CDP_PORT || '9222';
const label = process.argv[2] || 'notify';
const SERVER = 'https://chat.smartsetter.io';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`);
    return res.json();
}

async function serverTarget(timeoutMs = 120000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
        try {
            const t = (await targets()).find((x) => x.type === 'page' && x.url.startsWith(SERVER));
            if (t) {
                return t;
            }
        } catch {
            // not listening yet
        }
        await sleep(1000);
    }
    throw new Error('no chat.smartsetter.io view found over CDP');
}

async function evaluate(target, expression) {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
        ws.onopen = resolve;
        ws.onerror = reject;
    });
    const result = await new Promise((resolve, reject) => {
        ws.onmessage = (m) => {
            const data = JSON.parse(m.data);
            if (data.id === 1) {
                resolve(data);
            }
        };
        ws.onerror = reject;
        ws.send(JSON.stringify({id: 1, method: 'Runtime.evaluate', params: {expression, awaitPromise: true, returnByValue: true}}));
    });
    ws.close();
    if (result.error || result.result?.exceptionDetails) {
        throw new Error(JSON.stringify(result.error || result.result.exceptionDetails));
    }
    return result.result.result.value;
}

function shot(name) {
    const file = path.join(process.env.SHOT_DIR || 'shots', `notify-${label}-${name}.png`);
    try {
        execFileSync('screencapture', ['-x', file], {timeout: 30000});
        console.log('screenshot', file);
    } catch (e) {
        console.log('screenshot failed', String(e));
    }
}

// The app's own "Permission Requested" modal: answer Allow.
async function allowAppModal() {
    for (const m of (await targets()).filter((x) => x.type === 'page' && x.url.startsWith('mattermost-desktop://renderer/'))) {
        const clicked = await evaluate(m, `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Allow' && x.offsetParent); if (b) { b.click(); return true; } return false; })()`).catch(() => false);
        if (clicked) {
            console.log('answered the app\'s Permission Requested modal with Allow');
        }
    }
}

const t = await serverTarget();
console.log('server view:', t.url.split('?')[0]);
const hasApi = await evaluate(t, `typeof window.desktopAPI?.sendNotification`);
console.log('desktopAPI.sendNotification:', hasApi);
await evaluate(t, `(window.__ssDiag = window.desktopAPI.sendNotification('Diagnostics ${label}', 'Test notification body (${label})', 'diagchannel', 'diagteam', '/', false, 'Bing').then((r) => (window.__ssDiagResult = r), (e) => (window.__ssDiagResult = {error: String(e)})), true)`);
const end = Date.now() + 20000;
let result = null;
while (Date.now() < end) {
    await allowAppModal();
    result = await evaluate(t, `window.__ssDiagResult || null`).catch(() => null);
    if (result) {
        break;
    }
    await sleep(700);
}
console.log(`RESULT ${label}:`, JSON.stringify(result));
await sleep(1200);
shot('a');
await sleep(4000);
shot('b');
