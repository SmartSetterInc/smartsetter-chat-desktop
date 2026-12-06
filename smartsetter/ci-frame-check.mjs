// CI only: drives the running app over the Chrome DevTools Protocol to check the Slack-style
// frame, sign in the CI account and test the header with real mouse clicks, so the runner can
// screenshot the real window.
// Usage: node smartsetter/ci-frame-check.mjs <step>
//   wait       wait for the server view
//   check      print the frame state
//   google     (login page) click "Sign in with Google", assert the view goes to accounts.google.com
//   login      sign in as desktop-ci and open the guests team
//   clicktest  header controls are no-drag, and a real OS click opens the product menu and the
//              avatar menu (a drag region would swallow it)
// Env: CDP_PORT (default 9222), SSCHAT_CI_USER, SSCHAT_CI_PASSWORD (login only), SHOT_DIR (screenshots),
//      CLICK_BIN (mac: compiled smartsetter/ci-click.swift), CI_PREFIX (screenshot name prefix).
import {execFileSync} from 'node:child_process';
import path from 'node:path';

const port = process.env.CDP_PORT || '9222';
const step = process.argv[2] || 'check';
// Prefix of the server view's URL (the app is at /app since #247; the root also works).
const SERVER = 'https://chat.smartsetter.io';
// #247: the app's server URL is SERVER/app; navigating the view to root paths counts as external.
const APP = `${SERVER}/app`;
const isMac = process.platform === 'darwin';
const prefix = process.env.CI_PREFIX || (isMac ? 'mac' : 'windows');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`);
    return res.json();
}

// The server view (also while it shows Google's sign-in pages).
async function serverTarget(timeoutMs = Number(process.env.CDP_WAIT_MS || 60000), alsoGoogle = false) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
        try {
            const t = (await targets()).find((x) => x.type === 'page' && (x.url.startsWith(SERVER) || (alsoGoogle && (/^https:\/\/accounts\.google\./).test(x.url))));
            if (t) {
                return t;
            }
        } catch {
            // app not listening yet
        }
        await sleep(1000);
    }
    throw new Error('no chat.smartsetter.io view found over CDP');
}

async function cdp(target, method, params = {}) {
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
        ws.send(JSON.stringify({id: 1, method, params}));
    });
    ws.close();
    if (result.error) {
        throw new Error(JSON.stringify(result.error));
    }
    return result.result;
}

async function evaluate(target, expression) {
    const result = await cdp(target, 'Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
    if (result.exceptionDetails) {
        throw new Error(JSON.stringify(result.exceptionDetails));
    }
    return result.result.value;
}

async function waitFor(target, expression, timeoutMs = 20000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
        try {
            if (await evaluate(target, expression)) {
                return true;
            }
        } catch {
            // page navigating
        }
        await sleep(500);
    }
    return false;
}

function shot(name) {
    const dir = process.env.SHOT_DIR || 'shots';
    const file = path.join(dir, `${prefix}-${name}.png`);
    try {
        if (isMac) {
            execFileSync('screencapture', ['-x', file], {timeout: 30000});
        } else {
            execFileSync('pwsh', ['-NoProfile', '-File', 'smartsetter/ci-shot.ps1', file], {timeout: 30000});
        }
        console.log('screenshot', file);
    } catch (e) {
        console.log('screenshot failed', file, String(e));
    }
}

// Real mouse click at screen coordinates (goes through the window's drag-region hit test,
// unlike CDP Input events which go straight into the page).
function osClick(x, y) {
    if (isMac) {
        execFileSync(process.env.CLICK_BIN || '/tmp/ci-click', [String(Math.round(x)), String(Math.round(y))], {timeout: 30000});
    } else {
        execFileSync('pwsh', ['-NoProfile', '-File', 'smartsetter/ci-click.ps1', String(Math.round(x)), String(Math.round(y))], {timeout: 30000});
    }
}

const frameState = `(() => {
    const h = document.getElementById('global-header');
    const cs = h ? getComputedStyle(h) : null;
    const b = document.getElementById('ss-app-menu');
    return {
        url: location.href,
        htmlClass: document.documentElement.className,
        frameStyle: Boolean(document.getElementById('ss-desktop-frame')),
        header: h ? {appRegion: cs.webkitAppRegion || cs.getPropertyValue('-webkit-app-region'), paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, background: cs.backgroundColor, top: h.getBoundingClientRect().top, height: h.getBoundingClientRect().height} : null,
        menuButton: b ? b.getBoundingClientRect().toJSON() : null,
        viewport: {w: innerWidth, h: innerHeight},
    };
})()`;

const regionOf = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const cs = getComputedStyle(e); return cs.webkitAppRegion || cs.getPropertyValue('-webkit-app-region'); })()`;

// Screen point of an element's centre: window position + element position (the view fills the
// frameless window, so the page's (0,0) is the window's top-left corner).
const screenPoint = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect();
    const chromeY = Math.max(0, outerHeight - innerHeight);
    return {x: screenX + r.left + r.width / 2, y: screenY + chromeY + r.top + r.height / 2, dpr: devicePixelRatio, rect: r.toJSON(), screenX, screenY, outerHeight, innerHeight}; })()`;

async function realClickOpens(t, buttonSel, openedExpr, label) {
    await evaluate(t, `document.activeElement && document.activeElement.blur && document.activeElement.blur(), true`);
    const p = await evaluate(t, screenPoint(buttonSel));
    if (!p) {
        throw new Error(`${label}: ${buttonSel} not found`);
    }
    const scale = isMac ? 1 : p.dpr;
    console.log(`${label}: OS click at ${Math.round(p.x * scale)},${Math.round(p.y * scale)}`, JSON.stringify(p));
    osClick(p.x * scale, p.y * scale);
    const opened = await waitFor(t, openedExpr, 4000);
    console.log(`${label}: ${opened ? 'menu opened' : 'menu did NOT open'}`);
    return opened;
}

async function closeMenus(t) {
    await cdp(t, 'Input.dispatchKeyEvent', {type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await cdp(t, 'Input.dispatchKeyEvent', {type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await sleep(600);
}

// The app's own first-run "Permission Requested" modal (a separate view over the whole window)
// takes every OS click; answer it like a person would.
async function dismissAppModals() {
    for (const m of (await targets()).filter((x) => x.type === 'page' && x.url.startsWith('mattermost-desktop://renderer/') && !(/index\.html|loadingScreen|dropdown/i).test(x.url))) {
        const clicked = await evaluate(m, `(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Deny|Allow|OK|Close)$/i.test(x.textContent.trim()) && x.offsetParent); if (b) { b.click(); return b.textContent.trim(); } return null; })()`).catch(() => null);
        if (clicked) {
            console.log(`dismissed app modal ${m.url} with "${clicked}"`);
            await sleep(1000);
        }
    }
}

async function clickTest() {
    const t = await serverTarget();
    await dismissAppModals();
    if (!(await waitFor(t, `Boolean(document.getElementById('switchProductMenuButton'))`, 30000))) {
        throw new Error('header with the product menu button did not show up');
    }
    await sleep(1500); // let the MutationObserver fallback run
    shot('3b-app-ready');

    // 1. computed -webkit-app-region
    const checks = {
        '#global-header': 'drag',
        '#switchProductMenuButton': 'no-drag',
        '#searchFormContainer': 'no-drag',
        '#userAccountMenuButton': 'no-drag',
        '#global-header button[aria-label="Help"]': 'no-drag',
        '#global-header button[aria-label="Settings"]': 'no-drag',
    };
    let failed = false;
    for (const [sel, want] of Object.entries(checks)) {
        const got = await evaluate(t, regionOf(sel));
        const ok = got === want || (got === null && sel.includes('aria-label'));
        console.log(`${ok ? 'OK  ' : 'FAIL'} app-region ${sel} = ${got} (want ${want})`);
        failed = failed || !ok;
    }
    const allButtons = await evaluate(t, `[...document.querySelectorAll('#global-header button, #global-header a, #global-header input, #global-header [role=button]')].map((e) => [e.id || e.getAttribute('aria-label') || String(e.className), getComputedStyle(e).webkitAppRegion]).filter(([, r]) => r !== 'no-drag')`);
    if (allButtons.length) {
        console.log('FAIL header controls that are not no-drag:', JSON.stringify(allButtons));
        failed = true;
    } else {
        console.log('OK   every button, link and input in the header is no-drag');
    }
    const backForward = await evaluate(t, `[...document.querySelectorAll('#global-header button')].filter((b) => /back|forward/i.test(b.getAttribute('aria-label') || '')).map((b) => b.getAttribute('aria-label') + '=' + getComputedStyle(b).webkitAppRegion)`);
    console.log('back/forward buttons:', JSON.stringify(backForward));

    // 2. real OS click on the product menu (9-dot grid) and on the avatar
    const productOpen = `Boolean(document.getElementById('switchProductMenu')) || document.getElementById('switchProductMenuButton')?.getAttribute('aria-expanded') === 'true'`;
    const avatarOpen = `Boolean(document.getElementById('userAccountMenu')) || document.getElementById('userAccountMenuButton')?.getAttribute('aria-expanded') === 'true'`;
    // Control first: a real click on the message box (outside the header) must focus it. It also
    // activates the window, since the first click on an inactive window may only activate it.
    let osClicks = true;
    let productOk = false;
    try {
        let focused = '';
        for (let i = 0; i < 2 && focused !== 'post_textbox'; i++) {
            const ctl = await evaluate(t, screenPoint('#post_textbox'));
            if (!ctl) {
                break;
            }
            await evaluate(t, `document.activeElement && document.activeElement.blur && document.activeElement.blur(), true`);
            const scale = isMac ? 1 : ctl.dpr;
            osClick(ctl.x * scale, ctl.y * scale);
            await sleep(800);
            focused = await evaluate(t, `document.activeElement && document.activeElement.id`);
            console.log(`control click ${i + 1} on the message box focused: ${focused}`);
        }
        if (focused !== 'post_textbox') {
            console.log('WARN this runner does not deliver synthetic OS clicks; falling back to a CDP click');
            osClicks = false;
        }
    } catch (e) {
        console.log('OS click not possible here:', String(e).slice(0, 300));
        osClicks = false;
    }
    if (osClicks) {
        productOk = await realClickOpens(t, '#switchProductMenuButton', productOpen, 'product menu');
        if (productOk) {
            const menuRegion = await evaluate(t, regionOf('#switchProductMenu'));
            const popRegion = await evaluate(t, regionOf('.MuiPopover-root'));
            console.log(`${menuRegion === 'no-drag' ? 'OK  ' : 'FAIL'} open product menu app-region = ${menuRegion}, popover = ${popRegion}`);
            failed = failed || menuRegion !== 'no-drag';
            shot('4-product-menu');
            await closeMenus(t);
        } else {
            shot('4-product-menu-FAILED');
            console.log('FAIL a real click reaches the page (control) but not the header product menu (drag region swallows it)');
            failed = true;
            // diagnostics: what is under the point, and the main window's (covered) top bar
            const p = await evaluate(t, screenPoint('#switchProductMenuButton'));
            console.log('element at point:', await evaluate(t, `(() => { const e = document.elementFromPoint(${p.rect.x + (p.rect.width / 2)}, ${p.rect.y + (p.rect.height / 2)}); return e && (e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 80) + ' region=' + getComputedStyle(e).webkitAppRegion); })()`));
            const main = (await targets()).find((x) => x.url.startsWith('mattermost-desktop://renderer/index.html'));
            if (main) {
                console.log('main window top bar:', JSON.stringify(await evaluate(main, `[...document.querySelectorAll('.topBar, .topBar *')].map((e) => String(e.className).slice(0, 40) + '=' + getComputedStyle(e).webkitAppRegion).slice(0, 12)`)));
            }
        }
    }
    if (osClicks && productOk) {
        const avatarOk = await realClickOpens(t, '#userAccountMenuButton', avatarOpen, 'avatar menu');
        if (avatarOk) {
            shot('5-avatar-menu');
        } else {
            failed = true;
        }
        await closeMenus(t);
    }
    if (!osClicks) {
        const p = await evaluate(t, screenPoint('#switchProductMenuButton'));
        for (const type of ['mousePressed', 'mouseReleased']) {
            await cdp(t, 'Input.dispatchMouseEvent', {type, x: p.rect.x + (p.rect.width / 2), y: p.rect.y + (p.rect.height / 2), button: 'left', clickCount: 1});
        }
        const opened = await waitFor(t, productOpen, 4000);
        console.log(`${opened ? 'OK  ' : 'FAIL'} CDP click opens the product menu (DOM only, not the OS hit test)`);
        failed = failed || !opened;
        shot('4-product-menu');
        await closeMenus(t);
    }
    console.log(`real OS clicks tested: ${osClicks ? 'yes' : 'no'}`);
    if (failed) {
        process.exit(1);
    }
}

async function googleTest() {
    const t = await serverTarget();
    await evaluate(t, `(location.pathname.replace(/^\\/app/, '').startsWith('/login') || (location.href = '${APP}/login'), true)`);
    await sleep(3000);
    const t2 = await serverTarget();
    if (!(await waitFor(t2, `Boolean(document.getElementById('ss-google-login'))`, 30000))) {
        throw new Error('no "Sign in with Google" button (#ss-google-login) on the login page');
    }
    const href = await evaluate(t2, `document.getElementById('ss-google-login').getAttribute('href') + ' target=' + document.getElementById('ss-google-login').getAttribute('target')`);
    console.log('google button:', href);
    const p = await evaluate(t2, screenPoint('#ss-google-login'));
    for (const type of ['mousePressed', 'mouseReleased']) {
        await cdp(t2, 'Input.dispatchMouseEvent', {type, x: p.rect.x + (p.rect.width / 2), y: p.rect.y + (p.rect.height / 2), button: 'left', clickCount: 1});
    }
    const end = Date.now() + 30000;
    let url = '';
    while (Date.now() < end) {
        const g = (await targets()).find((x) => x.type === 'page' && (/^https:\/\/accounts\.google\./).test(x.url));
        if (g) {
            url = g.url;
            break;
        }
        await sleep(500);
    }
    if (!url) {
        const still = (await targets()).filter((x) => x.type === 'page').map((x) => x.url);
        console.log('FAIL the view did not go to accounts.google.com; pages:', JSON.stringify(still));
        process.exit(1);
    }
    console.log('OK   view navigated to', url.split('?')[0]);
    await sleep(4000);
    const g = await serverTarget(10000, true);
    const page = await evaluate(g, `({title: document.title, ua: navigator.userAgent, text: document.body.innerText.slice(0, 300)})`).catch(() => null);
    console.log('google page:', JSON.stringify(page));
    if (page && (/browser or app may not be secure|disallowed_useragent/i).test(page.text)) {
        console.log('FAIL Google refuses this browser');
        process.exit(1);
    }
    shot('2b-google');
    await evaluate(g, `(location.href = '${APP}/login', true)`);
    await sleep(4000);
    const back = await serverTarget(30000);
    console.log('back on', back.url);
}

if (step === 'wait') {
    console.log('server view:', (await serverTarget()).url);
} else if (step === 'check') {
    console.log(JSON.stringify(await evaluate(await serverTarget(), frameState), null, 2));
} else if (step === 'google') {
    await googleTest();
} else if (step === 'clicktest') {
    await clickTest();
} else if (step === 'login') {
    const t = await serverTarget();
    const user = process.env.SSCHAT_CI_USER || 'desktop-ci';
    const pw = process.env.SSCHAT_CI_PASSWORD;
    if (!pw) {
        console.log('SSCHAT_CI_PASSWORD not set: skipping sign-in');
        process.exit(0);
    }
    const status = await evaluate(t, `fetch('/api/v4/users/login', {method: 'POST', credentials: 'include',
        headers: {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'},
        body: JSON.stringify({login_id: ${JSON.stringify(user)}, password: ${JSON.stringify(pw)}})}).then((r) => r.status)`);
    console.log('login status', status);
    if (status !== 200) {
        process.exit(1);
    }
    await evaluate(t, `(location.href = '${APP}/smartsetter-guests/channels/town-square', true)`);
    await sleep(15000);
    console.log(JSON.stringify(await evaluate(await serverTarget(), frameState), null, 2));
}
