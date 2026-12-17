// SmartSetter: automatic updates from https://chat.smartsetter.io/downloads (never Mattermost's servers).
//
// Windows: electron-updater (generic provider, our latest.yml + NSIS .exe + .blockmap). It downloads in
//   the background and installs when the app quits; "Restart to Update" installs right away.
// macOS: our own updater, because Squirrel.Mac (electron-updater's mac path) needs a Developer ID
//   signature on BOTH the installed and the new build (so ad-hoc installs could never move to a signed
//   build through it); ours works for ad-hoc and Developer ID builds alike. It reads latest.json,
//   downloads the zip for this Mac's architecture, checks its SHA-256, unzips it with ditto, removes
//   the quarantine flag, and when the
//   app quits a small detached script swaps the .app in place (old -> .old, new -> app, delete .old),
//   re-signs ad-hoc if needed and relaunches when the person chose "Restart to Update".
//   If the app isn't in a writable Applications folder, it falls back to the update notice that opens
//   the downloads page (main/updateNotifier.ts).
// Both check on start and every hour.
//
// CI-only switches (see .github/workflows/build.yml, job test-update-*):
//   SSCHAT_UPDATE_URL   other feed folder, only below https://chat.smartsetter.io/downloads/
//   SSCHAT_UPDATE_TEST_RESTART=1   restart as soon as the update is ready (no click needed)

import {execFile, spawn} from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {Readable} from 'stream';
import {pipeline} from 'stream/promises';
import {promisify} from 'util';

import {app, ipcMain, net, Notification, webContents} from 'electron';
import {autoUpdater} from 'electron-updater';
import semver from 'semver';

import {UPDATE_SHORTCUT_MENU} from 'common/communication';
import Config from 'common/config';
import buildConfig from 'common/config/buildConfig';
import {Logger} from 'common/log';
import updateNotifier from 'main/updateNotifier';

const log = new Logger('SmartSetterUpdater');

// Bundle id of the Mac app (electron-builder appId); used for the stable designated requirement of
// ad-hoc builds (scripts/smartsetter-aftersign.js) when an update has to be re-signed here.
const MAC_BUNDLE_ID = 'io.smartsetter.chat.desktop';
const execFileAsync = promisify(execFile);

const CHECK_EVERY = 3600000; // 1 hour
const FEED_ROOT = 'https://chat.smartsetter.io/downloads';

type Mode = 'windows' | 'mac' | 'notice' | 'off';

type LatestJson = {
    version: string;
    [key: string]: string | number;
};

export function feedURL(): string {
    const override = process.env.SSCHAT_UPDATE_URL;
    if (override && override.startsWith(`${FEED_ROOT}/`) && !override.includes('..')) {
        return override.replace(/\/+$/, '');
    }
    return (buildConfig.updateNotificationURL || FEED_ROOT).replace(/\/+$/, '');
}

export class SmartSetterUpdater {
    mode: Mode = 'off';
    readyVersion?: string;
    private busy = false;
    private timer?: NodeJS.Timeout;
    private relaunchAfterSwap = false;
    private swapScheduled = false;
    private macStaged?: {appPath: string; version: string};
    private notifiedVersion?: string;

    start = () => {
        // The orange "update ready" bar in the chat window (preload externalAPI.ts) asks for the state
        // and restarts through these.
        ipcMain.handle('smartsetter-update-state', () => this.readyVersion ?? null);
        ipcMain.on('smartsetter-restart-to-update', () => this.restartNow());
        if (!Config.canUpgrade) {
            log.info('updates are disabled');
            return;
        }
        this.mode = this.pickMode();
        log.info('update mode', {mode: this.mode, feed: feedURL(), version: app.getVersion()});
        if (this.mode === 'notice') {
            updateNotifier.checkForUpdates(false);
            return;
        }
        if (this.mode === 'windows') {
            this.setUpWindows();
        }
        if (this.mode === 'mac') {
            app.on('will-quit', this.macSwapOnQuit);
        }
        this.check(false);
    };

    // Menu "Check for Updates..."
    checkNow = () => {
        if (this.mode === 'notice' || this.mode === 'off') {
            updateNotifier.checkForUpdates(true);
            return;
        }
        if (this.readyVersion) {
            this.notifyReady(true);
            return;
        }
        this.check(true);
    };

    // Menu "Restart to Update" and the notice.
    restartNow = () => {
        if (!this.readyVersion) {
            return;
        }
        log.info('restarting to update', {version: this.readyVersion});
        global.willAppQuit = true;
        if (this.mode === 'windows') {
            // silent install, then start the app again
            setImmediate(() => autoUpdater.quitAndInstall(true, true));
            return;
        }
        this.relaunchAfterSwap = true;
        app.quit();
    };

    private pickMode = (): Mode => {
        if (!app.isPackaged) {
            return 'off';
        }
        if (process.platform === 'win32') {
            return 'windows';
        }
        if (process.platform === 'darwin') {
            return this.macCanSwap() ? 'mac' : 'notice';
        }
        return 'notice';
    };

    private check = (manually: boolean) => {
        if (this.timer) {
            clearTimeout(this.timer);
        }
        this.timer = setTimeout(() => this.check(false), CHECK_EVERY);
        if (this.busy || this.readyVersion) {
            return;
        }
        this.busy = true;
        const run = this.mode === 'windows' ? this.checkWindows() : this.checkMac(manually);
        run.catch((error) => {
            log.error('update check failed', {error: String(error)});
            if (manually) {
                updateNotifier.checkForUpdates(true);
            }
        }).finally(() => {
            this.busy = false;
        });
    };

    private setReady = (version: string) => {
        this.readyVersion = version;
        log.info('update ready', {version});
        ipcMain.emit(UPDATE_SHORTCUT_MENU);
        for (const wc of webContents.getAllWebContents()) {
            if (!wc.isDestroyed()) {
                wc.send('smartsetter-update-ready', version);
            }
        }
        if (process.env.SSCHAT_UPDATE_TEST_RESTART === '1') {
            log.info('test switch SSCHAT_UPDATE_TEST_RESTART: restarting now');
            setTimeout(this.restartNow, 1000);
            return;
        }
        this.notifyReady(false);
    };

    private notifyReady = (force: boolean) => {
        if (!this.readyVersion || (!force && this.notifiedVersion === this.readyVersion)) {
            return;
        }
        this.notifiedVersion = this.readyVersion;
        if (!Notification.isSupported()) {
            return;
        }
        const n = new Notification({
            title: `${app.name} ${this.readyVersion} is ready`,
            body: 'Click to restart now. Otherwise it installs the next time you quit the app.',
            silent: true,
        });
        n.on('click', this.restartNow);
        n.show();
    };

    // ---------------------------------------------------------------- Windows (electron-updater)

    private setUpWindows = () => {
        autoUpdater.logger = {
            info: (m: unknown) => log.info(String(m)),
            warn: (m: unknown) => log.warn(String(m)),
            error: (m: unknown) => log.error(String(m)),
            debug: (m: unknown) => log.debug(String(m)),
        };
        autoUpdater.autoDownload = true;
        autoUpdater.autoInstallOnAppQuit = true;
        autoUpdater.allowPrerelease = false;
        autoUpdater.setFeedURL({provider: 'generic', url: feedURL()});
        autoUpdater.on('update-available', (info) => log.info('update available, downloading', {version: info.version}));
        autoUpdater.on('update-not-available', (info) => log.info('no update', {remote: info.version}));
        autoUpdater.on('update-downloaded', (info) => this.setReady(info.version));
        autoUpdater.on('error', (error) => log.error('electron-updater error', {error: String(error)}));
    };

    private checkWindows = async () => {
        await autoUpdater.checkForUpdates();
    };

    // ---------------------------------------------------------------- macOS (own updater)

    private macBundlePath = () => path.resolve(app.getPath('exe'), '..', '..', '..');

    private macCanSwap = () => {
        const bundle = this.macBundlePath();
        const parent = path.dirname(bundle);
        const inApplications = parent === '/Applications' || parent === path.join(app.getPath('home'), 'Applications');
        if (!bundle.endsWith('.app') || !inApplications || bundle.includes('/AppTranslocation/')) {
            log.info('app is not in an Applications folder, using the update notice', {bundle});
            return false;
        }
        try {
            fs.accessSync(parent, fs.constants.W_OK);
            fs.accessSync(bundle, fs.constants.W_OK);
        } catch {
            log.info('Applications folder is not writable, using the update notice', {bundle});
            return false;
        }
        return true;
    };

    private stagingDir = () => path.join(app.getPath('temp'), 'SmartSetterChat-update');

    private checkMac = async (manually: boolean) => {
        const base = feedURL();
        const res = await net.fetch(`${base}/latest.json`, {cache: 'no-store'} as RequestInit);
        if (!res.ok) {
            throw new Error(`latest.json: HTTP ${res.status}`);
        }
        const latest = await res.json() as LatestJson;
        const current = app.getVersion();
        if (!semver.valid(latest.version) || !semver.gt(latest.version, current)) {
            log.info('no update', {remote: latest.version, current});
            if (manually) {
                updateNotifier.checkForUpdates(true);
            }
            return;
        }
        const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
        const zipName = latest[`mac_${arch}_zip`];
        const zipSha = latest[`mac_${arch}_zip_sha256`];
        if (typeof zipName !== 'string' || typeof zipSha !== 'string' || zipName.includes('/')) {
            log.warn('latest.json has no zip for this Mac, using the update notice', {arch});
            updateNotifier.checkForUpdates(manually);
            return;
        }

        const dir = this.stagingDir();
        const marker = path.join(dir, 'ready.json');
        const stagedApp = path.join(dir, 'new', `${app.name}.app`);
        try {
            const ready = JSON.parse(fs.readFileSync(marker, 'utf8'));
            if (ready.version === latest.version && ready.sha256 === zipSha && fs.existsSync(stagedApp)) {
                log.info('update already downloaded', {version: latest.version});
                this.macStaged = {appPath: stagedApp, version: latest.version};
                this.setReady(latest.version);
                return;
            }
        } catch {
            // nothing staged yet
        }

        fs.rmSync(dir, {recursive: true, force: true});
        fs.mkdirSync(dir, {recursive: true});
        const zipPath = path.join(dir, 'update.zip');
        log.info('downloading update', {version: latest.version, file: zipName});
        const dl = await net.fetch(`${base}/${encodeURIComponent(zipName)}`, {cache: 'no-store'} as RequestInit);
        if (!dl.ok || !dl.body) {
            throw new Error(`${zipName}: HTTP ${dl.status}`);
        }
        const hash = crypto.createHash('sha256');
        const body = Readable.fromWeb(dl.body as import('stream/web').ReadableStream);
        body.on('data', (chunk) => hash.update(chunk));
        await pipeline(body, fs.createWriteStream(zipPath));
        const got = hash.digest('hex');
        if (got !== zipSha) {
            fs.rmSync(dir, {recursive: true, force: true});
            throw new Error(`SHA-256 mismatch for ${zipName}: expected ${zipSha}, got ${got}`);
        }
        log.info('download verified', {sha256: got});

        await execFileAsync('/usr/bin/ditto', ['-x', '-k', zipPath, path.join(dir, 'new')]);
        fs.rmSync(zipPath, {force: true});
        if (!fs.existsSync(path.join(stagedApp, 'Contents', 'Info.plist'))) {
            throw new Error(`zip did not contain ${app.name}.app`);
        }
        await execFileAsync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', stagedApp]).catch(() => undefined);
        const myTeam = await macTeamId(this.macBundlePath());
        if (myTeam) {
            // Developer ID build (docs/mac-signing.md): the update must carry a valid signature from the
            // same Apple team. Never re-sign it ad-hoc: that would bring back the Keychain prompt and
            // drop the notarization.
            try {
                await execFileAsync('/usr/bin/codesign', ['--verify', '--deep', '--strict', stagedApp]);
            } catch {
                fs.rmSync(dir, {recursive: true, force: true});
                throw new Error(`${zipName}: signature check failed`);
            }
            const newTeam = await macTeamId(stagedApp);
            if (newTeam !== myTeam) {
                fs.rmSync(dir, {recursive: true, force: true});
                throw new Error(`${zipName}: signed by team ${newTeam || 'none'}, expected ${myTeam}`);
            }
            log.info('staged app signature OK', {team: newTeam});
        } else {
            // Ad-hoc build (no Apple certificate). The update may be ad-hoc or Developer ID signed: both
            // are kept as they are when valid, so an ad-hoc install moves to the signed build by itself.
            try {
                await execFileAsync('/usr/bin/codesign', ['--verify', '--deep', '--strict', stagedApp]);
            } catch {
                log.warn('staged app signature check failed, signing ad-hoc again');
                await execFileAsync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', stagedApp]);
                // Same stable designated requirement as our builds (scripts/smartsetter-aftersign.js).
                await execFileAsync('/usr/bin/codesign', ['--force', '--sign', '-', '--preserve-metadata=entitlements,flags', `-r=designated => identifier "${MAC_BUNDLE_ID}"`, stagedApp]).catch((error) => {
                    log.warn('could not set the designated requirement', {error});
                });
            }
        }
        fs.writeFileSync(marker, JSON.stringify({version: latest.version, sha256: zipSha}));
        this.macStaged = {appPath: stagedApp, version: latest.version};
        this.setReady(latest.version);
    };

    private macSwapOnQuit = () => {
        if (!this.macStaged || this.swapScheduled) {
            return;
        }
        this.swapScheduled = true;
        const script = path.join(this.stagingDir(), 'swap.sh');
        const logFile = path.join(this.stagingDir(), 'swap.log');
        fs.writeFileSync(script, SWAP_SCRIPT, {mode: 0o755});
        log.info('installing the update after quit', {version: this.macStaged.version, relaunch: this.relaunchAfterSwap});
        const child = spawn('/bin/bash', [script, String(process.pid), this.macBundlePath(), this.macStaged.appPath, this.relaunchAfterSwap ? '1' : '0', this.stagingDir()], {
            detached: true,
            stdio: ['ignore', fs.openSync(logFile, 'a'), fs.openSync(logFile, 'a')],
        });
        child.unref();
    };
}

// Team ID of a signed .app ("TeamIdentifier=" in codesign -dv), or undefined for ad-hoc/unsigned.
async function macTeamId(appPath: string): Promise<string | undefined> {
    try {
        const {stderr} = await execFileAsync('/usr/bin/codesign', ['-dv', '--verbose=2', appPath]);
        const match = (/^TeamIdentifier=(.+)$/m).exec(String(stderr));
        const team = match ? match[1].trim() : '';
        return team && team !== 'not set' ? team : undefined;
    } catch {
        return undefined;
    }
}

// Arguments: <pid of the quitting app> <installed .app> <new .app> <relaunch 0|1> <staging dir>
const SWAP_SCRIPT = `#!/bin/bash
set -u
PID="$1"; APP="$2"; NEW="$3"; RELAUNCH="$4"; STAGE="$5"
echo "$(date) swap: waiting for $PID to exit"
for i in $(seq 1 600); do kill -0 "$PID" 2>/dev/null || break; sleep 0.1; done
if kill -0 "$PID" 2>/dev/null; then echo "app still running, not updating"; exit 1; fi
TMP="$APP.new"; OLD="$APP.old"
rm -rf "$TMP" "$OLD"
/usr/bin/ditto "$NEW" "$TMP" || { echo "copy failed"; rm -rf "$TMP"; exit 1; }
/usr/bin/xattr -dr com.apple.quarantine "$TMP" 2>/dev/null
/usr/bin/codesign --verify --deep --strict "$TMP" 2>/dev/null || { /usr/bin/codesign --force --deep --sign - "$TMP"; /usr/bin/codesign --force --sign - --preserve-metadata=entitlements,flags -r='=designated => identifier "${MAC_BUNDLE_ID}"' "$TMP"; }
mv "$APP" "$OLD" || { echo "could not move the old app"; rm -rf "$TMP"; exit 1; }
if mv "$TMP" "$APP"; then
  rm -rf "$OLD"
  echo "updated: $(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP/Contents/Info.plist")"
else
  echo "swap failed, restoring the old app"; mv "$OLD" "$APP"
fi
/usr/bin/touch "$APP"
rm -rf "$STAGE/new" "$STAGE/ready.json"
if [ "$RELAUNCH" = "1" ]; then /usr/bin/open -n "$APP"; fi
`;

const smartSetterUpdater = new SmartSetterUpdater();
export default smartSetterUpdater;
