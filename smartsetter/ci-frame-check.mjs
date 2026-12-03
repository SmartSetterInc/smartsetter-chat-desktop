// CI only: drives the running app over the Chrome DevTools Protocol to check the Slack-style
// frame and to sign in the CI account, so the runner can screenshot the real window.
// Usage: node smartsetter/ci-frame-check.mjs <step>   (step: wait | check | login)
// Env: CDP_PORT (default 9222), SSCHAT_CI_USER, SSCHAT_CI_PASSWORD (login only).
const port = process.env.CDP_PORT || '9222';
const step = process.argv[2] || 'check';
const SERVER = 'https://chat.smartsetter.io';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`);
    return res.json();
}

async function serverTarget(timeoutMs = 60000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
        try {
            const t = (await targets()).find((x) => x.url.startsWith(SERVER) && !x.type.includes('worker'));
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
                resolve(data.result);
            }
        };
        ws.onerror = reject;
        ws.send(JSON.stringify({id: 1, method: 'Runtime.evaluate', params: {expression, awaitPromise: true, returnByValue: true}}));
    });
    ws.close();
    if (result.exceptionDetails) {
        throw new Error(JSON.stringify(result.exceptionDetails));
    }
    return result.result.value;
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

const t = await serverTarget();
if (step === 'wait') {
    console.log('server view:', t.url);
} else if (step === 'check') {
    console.log(JSON.stringify(await evaluate(t, frameState), null, 2));
} else if (step === 'login') {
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
    await evaluate(t, `(location.href = '${SERVER}/smartsetter-guests/channels/town-square', true)`);
    await sleep(15000);
    console.log(JSON.stringify(await evaluate(await serverTarget(), frameState), null, 2));
}
