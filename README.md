# SmartSetter Chat (desktop)

The SmartSetter Chat desktop app for Windows and macOS. It is the open-source
[Mattermost Desktop](https://github.com/mattermost/desktop) app (Apache-2.0), rebranded and preset to
https://chat.smartsetter.io/app (the web app moved there in #247; builds up to 6.4.1 use the root
https://chat.smartsetter.io, which the server keeps forwarding to the app). Upstream's own README is in [README.mattermost.md](README.mattermost.md);
license and notices in [LICENSE.txt](LICENSE.txt) and [NOTICE.txt](NOTICE.txt).

- Downloads page: https://chat.smartsetter.io/downloads/
- Builds: GitHub Actions, workflow **Build and publish** (`.github/workflows/build.yml`)
- Base: upstream tag `v6.4.0`
- [Code signing policy](#code-signing-policy) (SignPath Foundation declined; not active)
- Microsoft Store (MSIX) build, signed by Microsoft after certification: workflow **Microsoft Store package**
  (`.github/workflows/msstore.yml`), steps in [docs/microsoft-store.md](docs/microsoft-store.md)
- Mac Developer ID signing + notarization: ready in CI, switches on when the Apple secrets exist
  (waiting on SmartSetter Inc's Apple Developer Program approval); steps in [docs/mac-signing.md](docs/mac-signing.md)

## What we changed

| Area | Change | Files |
|---|---|---|
| Name | "SmartSetter Chat" (app, executable, menus, installer) | `package.json`, `electron-builder.ts` |
| App id | `io.smartsetter.chat.desktop` (bundle id, Windows AppUserModelID) | `electron-builder.ts`, `src/main/app/initialize.ts`, `src/main/notifications/dnd-windows.ts`, `src/main/utils.ts` |
| Server | One fixed server "SmartSetter" = https://chat.smartsetter.io/app (from the build after 6.4.1; older builds have the root, which keeps working, see #247 in the server repo); Sign in with Google accepts the gateway at the root and under /app (`isGoogleGatewayURL`); users can't add servers (`enableServerManagement: false`) | `src/common/config/buildConfig.ts` |
| Updates | Auto-update from https://chat.smartsetter.io/downloads on start and hourly (Windows: electron-updater; macOS: our own zip updater); "Restart to Update" in the menu and a notice; falls back to the old notice that opens the downloads page | `src/main/smartsetterUpdater.ts`, `electron-builder.ts` (`publish`), `src/app/menus/appMenu/{help,file}.ts`, `src/main/updateNotifier.ts` |
| Google sign-in | "Sign in with Google" (our plugin's gateway) runs inside the app window: the plugin's `google/` paths and Google's sign-in hosts are allowed, Google gets a plain Chrome user agent | `src/main/smartsetterGoogleLogin.ts`, `src/app/views/webContentEvents.ts`, `src/main/app/initialize.ts` |
| Icons | App, tray, menu bar, DMG background, installer sidebar, loading logo, all made from `smartsetter/logo512.png` | `smartsetter/make-icons.py` writes `src/assets/**` |
| Frame | Slack-style window: no server dropdown, tabs row or "+"; the web app fills the window and its header is the title bar (only its empty background drags; every control in it is no-drag, plus a MutationObserver fallback; the covered main-window top bar is no-drag while the server view is shown, see "Frame pitfalls") (macOS traffic lights over it, Windows white window buttons over it, menu button at top left; Alt also opens the menu). One tab only; no server or tab items in menus | `src/main/utils.ts`, `src/app/windows/baseWindow.ts`, `src/app/preload/externalAPI.ts`, `src/renderer/components/MainPage.tsx`, `src/common/views/viewManager.ts`, `src/app/menus/appMenu/{file,window}.ts`, `src/main/smartsetterAbout.ts` |
| Splash | Logo inside a white spinner on aubergine | `src/renderer/components/LoadingScreen/LoadingScreen.scss`, `LoadingAnimation.scss` |
| About | "Built on Mattermost" with Mattermost's copyright and trademark note | `src/main/smartsetterAbout.ts` |
| Installers | Windows: per-user NSIS `.exe` (+ `.blockmap`, `latest.yml`). macOS: separate Apple Silicon and Intel `.dmg` (ULFO) and `.zip` (for the updater), ad-hoc signed until the Apple secrets exist, then Developer ID signed, hardened, notarized and stapled ([docs/mac-signing.md](docs/mac-signing.md)). Only English Chromium locale files (`electronLanguages`), `compression: maximum` | `electron-builder.ts`, `scripts/afterpack.js` |
| DMG window | 540 x 468 window, icons at y 170, texts below the icon labels and above Finder's title and status bars | `smartsetter/make-icons.py dmg`, `electron-builder.ts` (`dmg`) |
| CI | Upstream workflows removed (they need Mattermost's secrets); ours builds, publishes and tests | `.github/workflows/build.yml` |
| Install scripts | One-line installers shown on the downloads page | `smartsetter/downloads/` |

Every SmartSetter change in upstream files has a `SmartSetter:` comment, so they are easy to find in a merge.

## Release a new version

1. Merge the upstream release (below) or make our change.
2. Make sure `version` in `package.json` is the new version (for example `6.4.1`).
3. Tag and push: `git tag v6.4.1 && git push origin main v6.4.1`.
   Or run it by hand: Actions -> Build and publish -> Run workflow.
4. The workflow builds both apps (about 25-35 min with the tests), tests them (frame, Google sign-in
   navigation, header clicks, auto-update end to end with a throwaway 99.0.0 build served from
   `downloads/test-update/<run id>/`, removed afterwards), copies them to
   `/opt/sschat/branding-srv/downloads/` on the chat server, rewrites `latest.json`, `latest.txt`,
   `latest.yml` and the page, then runs both one-line installers on fresh Windows and macOS runners.
5. Installed apps (6.4.1 and later) download the new version within an hour and install it when they
   quit or on "Restart to Update". 6.4.0 apps only show the notice (no updater yet).

The version must be plain `X.Y.Z` (the update check compares versions; a `-beta` suffix makes the app
look for a different file). To ship our own fix on the same upstream base, bump the patch number.

## macOS notifications (6.4.6)

- Electron 42+ posts Mac notifications through UNUserNotificationCenter. The app asks macOS for
  notification permission right after start-up (`src/main/smartsetterMacNotifications.ts`), so macOS'
  own "would like to send you notifications" prompt shows at launch instead of together with the first
  message (that first message never popped up, and quitting withdrew the unanswered prompt).
- Ad-hoc Mac builds are re-signed with a stable designated requirement
  (`designated => identifier "io.smartsetter.chat.desktop"`, `scripts/smartsetter-aftersign.js`) instead
  of the per-build cdhash, so macOS sees every update as the same app (notification settings, camera,
  microphone, screen recording permissions). CI fails an ad-hoc build without it.
- `NSUserNotificationAlertStyle` = `banner` in Info.plist (default style for a new registration).
- The app plays its own notification sound when macOS accepts a notification, whatever macOS then shows:
  "sound but no banner" means macOS hid it (alert style None, Focus / Do Not Disturb). Fix on the Mac:
  System Settings -> Notifications -> SmartSetter Chat -> Allow notifications on, style Banners.
- Diagnose on a runner: Actions -> Mac notification diagnostics (`notify-diag.yml`, source `live` or a
  build.yml run id) sends notifications with the app frontmost and in the background, simulates an
  update, and prints usernoted's log ("Delivering ... to [ .alert ...]" = shown as a banner) and the
  app's entry in macOS' notification settings store (alert style, recorded code requirements).

## Merge a new Mattermost Desktop release

```bash
git fetch upstream --tags
git checkout -b update-v6.5.0 main
git merge v6.5.0                      # the upstream release tag
```

Expected conflicts and how to resolve them:

- `.github/workflows/*` deleted here, changed upstream: keep them deleted (`git rm <file>`).
- `package.json` / `package-lock.json`: take upstream's dependencies and version, keep our name,
  productName, description, author, desktopName, homepage and repository.
- `electron-builder.ts`, `buildConfig.ts`, `updateNotifier.ts`, `initialize.ts`: keep every `SmartSetter:` block.
- `README.md`: keep ours; take upstream's changes into `README.mattermost.md` if you like.
- Images in `src/assets`: take either side, then run `python3 smartsetter/make-icons.py` (needs Pillow)
  so all images are ours again.

Then check for new "Mattermost" strings that users see (`grep -rn "Mattermost" i18n/en.json`), bump
nothing else, open a PR, and tag after merging. Don't run npm or Electron builds on the Hermes host
(8 GB, OOM history): CI does the builds.

## Updates per OS

Every app checks on start and every hour. It never contacts Mattermost's servers.

- **Windows:** electron-updater with the generic provider `https://chat.smartsetter.io/downloads`
  (`latest.yml`, the NSIS `.exe` and its `.blockmap`, published by CI). It downloads in the background,
  installs silently when the app quits (`autoInstallOnAppQuit`), and "Restart to Update" (File menu, Help
  menu, notice) installs and restarts right away. Works unsigned (no `publisherName`, so no signature check).
- **macOS:** our own updater (`src/main/smartsetterUpdater.ts`), because Squirrel.Mac needs a Developer ID on
  the installed app too (so it could not move ad-hoc installs to the signed build). A Developer ID install
  only accepts updates signed by the same Apple team and never re-signs them ad-hoc.
  It reads `latest.json`, downloads `SmartSetter-Chat-<v>-mac-<arm64|x64>.zip` for this Mac's architecture
  to the temp folder, checks the SHA-256, unzips with `ditto`, removes the quarantine flag and checks the
  ad-hoc signature. When the app quits, a detached script waits for it to exit, swaps the app
  (old -> `.app.old`, new -> `.app`, delete `.old`; restores the old one if the move fails), re-signs ad-hoc
  if needed and relaunches when the person chose "Restart to Update" (app menu, Help menu, notice).
  Only when the app is in `/Applications` or `~/Applications` and writable; otherwise it shows the old notice
  that opens the downloads page. After an update macOS may ask again for camera/mic/notification permission
  (ad-hoc signatures change with every build).
- **Microsoft Store build:** our updater is off (no checks, no menu item, no notices); the Store updates it.
- Test switches (CI only): `SSCHAT_UPDATE_URL` (must be below `https://chat.smartsetter.io/downloads/`) and
  `SSCHAT_UPDATE_TEST_RESTART=1` (restart as soon as the update is ready).

## Install (what users do)

The page https://chat.smartsetter.io/downloads/ has the buttons and steps. Short version:

- **Windows, no warning:** PowerShell: `irm https://chat.smartsetter.io/downloads/install-windows.ps1 | iex`
- **Windows, download:** open the `.exe`; on "Windows protected your PC" click More info -> Run anyway.
- **macOS, no warning:** Terminal: `curl -fsSL https://chat.smartsetter.io/downloads/install-mac.sh | bash`
- **macOS, download:** pick Apple Silicon (M1 and later) or Intel, drag to Applications and open it once. macOS 15 Sequoia and later: click Done, then
  System Settings -> Privacy & Security -> Open Anyway. macOS 14 and earlier: right-click the app -> Open.
- **Phones:** the official Mattermost app (App Store / Google Play), server URL https://chat.smartsetter.io.

## Code signing policy

Windows builds of SmartSetter Chat Desktop are to be signed through the SignPath Foundation program
(SignPath Foundation declined the application in December 2026, so this is not active; Windows signing
now goes through the Microsoft Store, see docs/microsoft-store.md):
free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by
[SignPath Foundation](https://signpath.org/). The publisher shown on signed files is "SignPath Foundation".

Only the Windows installer (`SmartSetter-Chat-Setup-<version>.exe`) built by the **Build and publish**
workflow in this repository is submitted for signing. Nothing built outside GitHub Actions is signed.

Team roles:

- Author (committer): [Karim Antar](https://github.com/KarimAntar)
- Reviewer (reviews every change from people who are not authors, e.g. pull requests): [Karim Antar](https://github.com/KarimAntar)
- Approver (approves each signing request in SignPath): [Karim Antar](https://github.com/KarimAntar)

All team members use multi-factor authentication on GitHub and SignPath.

Privacy policy: this program will not transfer any information to other networked systems unless
specifically requested by the user or the person installing or operating it. In detail: the app only
talks to the SmartSetter Chat server preset by the organization that installs it
(https://chat.smartsetter.io), checks that server for updates (https://chat.smartsetter.io/downloads/),
and opens Google's sign-in pages only when the user clicks "Sign in with Google". Crash reporting
(Sentry) is not configured in these builds (no DSN), so no error reports are sent. The server's own
privacy terms apply to the chat content stored there.

Uninstall: Windows Settings -> Apps -> SmartSetter Chat -> Uninstall (the NSIS installer registers an
uninstaller). macOS: drag SmartSetter Chat from Applications to the Trash.

### How signing is wired (off until SignPath approves)

The `build-windows` job has SignPath steps that run only when the repository variable
`SIGNPATH_ENABLED` is `true` and the run is a version tag (`v*`). They upload the unsigned installer as
an artifact, submit it with `signpath/github-action-submit-signing-request@v3`, wait for the approver,
replace the installer with the signed one, rebuild its `.blockmap` and rewrite `latest.yml` (sha512,
size) so electron-updater accepts it (`smartsetter/signpath-update-latest.js`).

To turn it on after SignPath sends the details:

1. Secret `SIGNPATH_API_TOKEN` (submitter API token from SignPath).
2. Variables `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG` (default `smartsetter-chat-desktop`),
   `SIGNPATH_SIGNING_POLICY_SLUG` (default `release-signing`), optional
   `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG`.
3. In SignPath, use `.signpath/artifact-configuration.xml` (product name "SmartSetter Chat", one
   version per build) as the artifact configuration.
4. Variable `SIGNPATH_ENABLED` = `true`, then push a version tag.

macOS stays ad-hoc signed (SignPath Foundation certificates are Windows Authenticode). A proper macOS
signature needs the Apple Developer Program ($99/yr), a Developer ID Application certificate, then
`CSC_LINK`, `CSC_KEY_PASSWORD` and the `APPLE_API_*` notarization secrets, `identity` back to default,
`hardenedRuntime: true`, `notarize: true`.

## CI secrets and screenshots

The build jobs launch the app with `--remote-debugging-port` and drive it over CDP
(`smartsetter/ci-frame-check.mjs`): frame check; `google` clicks "Sign in with Google" on the login page and
asserts the view reaches accounts.google.com (a full Google sign-in can't run in CI); `login` signs in as
`desktop-ci` (member of the SmartSetter Guests team only; password in the `SSCHAT_CI_PASSWORD` secret);
`clicktest` asserts `-webkit-app-region: no-drag` on every header control and `drag` on the header, then
clicks the product menu and the avatar with a REAL OS mouse click (`smartsetter/ci-click.swift` /
`ci-click.ps1`; CDP clicks skip the window's drag hit test) and asserts the menus opened. The mac job also
mounts the DMG, opens its Finder window and screenshots it, launches the Intel build under Rosetta, and
prints DMG format sizes. Screenshots: `screenshots-windows` / `screenshots-mac` artifacts. The repo is
public, so artifacts are public: only the pre-sign-in screenshots (DMG window, splash, login page,
Google page) stay as plain PNGs; the signed-in ones are encrypted into `signed-in.tar.gz.enc` with the
`SSCHAT_SHOTS_KEY` secret (`smartsetter/ci-private-shots.sh`; the maintainer keeps a copy of the key),
or deleted if that secret is missing.
Decrypt: `openssl enc -d -aes-256-cbc -pbkdf2 -pass file:KEYFILE -in signed-in.tar.gz.enc | tar xz`.

## Frame pitfalls

- Electron applies drag regions of web contents that are COVERED by another view (electron#41002). The
  main window's own renderer (`.topBar`, 40 px, drag) sits under the full-window server view, so it ate
  every click on the web header (6.4.0 bug). `MainPage` passes `viewOver` while the view is shown, and
  `.topBar.ss-view-over` is no-drag.
- Only the empty header background may drag. Keep the selector list in `externalAPI.ts` and the
  MutationObserver fallback (anything with a pointer/text cursor or focusable in the header or banner gets
  `.ss-nodrag`).


`SSCHAT_SSH_KEY` (deploy key `github-actions-desktop@smartsetter-chat-desktop` in ubuntu's
authorized_keys on the chat server) and `SSCHAT_KNOWN_HOSTS`.
