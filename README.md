# SmartSetter Chat (desktop)

The SmartSetter Chat desktop app for Windows and macOS. It is the open-source
[Mattermost Desktop](https://github.com/mattermost/desktop) app (Apache-2.0), rebranded and preset to
https://chat.smartsetter.io. Upstream's own README is in [README.mattermost.md](README.mattermost.md);
license and notices in [LICENSE.txt](LICENSE.txt) and [NOTICE.txt](NOTICE.txt).

- Downloads page: https://chat.smartsetter.io/downloads/
- Builds: GitHub Actions, workflow **Build and publish** (`.github/workflows/build.yml`)
- Base: upstream tag `v6.4.0`

## What we changed

| Area | Change | Files |
|---|---|---|
| Name | "SmartSetter Chat" (app, executable, menus, installer) | `package.json`, `electron-builder.ts` |
| App id | `io.smartsetter.chat.desktop` (bundle id, Windows AppUserModelID) | `electron-builder.ts`, `src/main/app/initialize.ts`, `src/main/notifications/dnd-windows.ts`, `src/main/utils.ts` |
| Server | One fixed server "SmartSetter" = https://chat.smartsetter.io; users can't add servers (`enableServerManagement: false`) | `src/common/config/buildConfig.ts` |
| Updates | Checks `https://chat.smartsetter.io/downloads/latest.txt` hourly; "Download" opens our downloads page | `buildConfig.ts`, `src/main/updateNotifier.ts` |
| Icons | App, tray, menu bar, DMG background, installer sidebar, loading logo, all made from `smartsetter/logo512.png` | `smartsetter/make-icons.py` writes `src/assets/**` |
| Frame | Slack-style window: no server dropdown, tabs row or "+"; the web app fills the window and its header is the title bar (macOS traffic lights over it, Windows white window buttons over it, menu button at top left; Alt also opens the menu). One tab only; no server or tab items in menus | `src/main/utils.ts`, `src/app/windows/baseWindow.ts`, `src/app/preload/externalAPI.ts`, `src/renderer/components/MainPage.tsx`, `src/common/views/viewManager.ts`, `src/app/menus/appMenu/{file,window}.ts`, `src/main/smartsetterAbout.ts` |
| Splash | Logo inside a white spinner on aubergine | `src/renderer/components/LoadingScreen/LoadingScreen.scss`, `LoadingAnimation.scss` |
| About | "Built on Mattermost" with Mattermost's copyright and trademark note | `src/main/smartsetterAbout.ts` |
| Installers | Windows: per-user NSIS `.exe`. macOS: universal `.dmg`, ad-hoc signed (no Apple certificate) | `electron-builder.ts`, `scripts/afterpack.js` |
| CI | Upstream workflows removed (they need Mattermost's secrets); ours builds, publishes and tests | `.github/workflows/build.yml` |
| Install scripts | One-line installers shown on the downloads page | `smartsetter/downloads/` |

Every SmartSetter change in upstream files has a `SmartSetter:` comment, so they are easy to find in a merge.

## Release a new version

1. Merge the upstream release (below) or make our change.
2. Make sure `version` in `package.json` is the new version (for example `6.4.1`).
3. Tag and push: `git tag v6.4.1 && git push origin main v6.4.1`.
   Or run it by hand: Actions -> Build and publish -> Run workflow.
4. The workflow builds both apps (about 15-20 min), copies them to
   `/opt/sschat/branding-srv/downloads/` on the chat server, rewrites `latest.json`, `latest.txt` and the
   page, then runs both one-line installers on fresh Windows and macOS runners.
5. Installed apps see the new version within an hour and show an update notice.

The version must be plain `X.Y.Z` (the update check compares versions; a `-beta` suffix makes the app
look for a different file). To ship our own fix on the same upstream base, bump the patch number.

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

The app has no silent self-updater (Mattermost Desktop 6.x only has an update notice). Every hour it
reads `latest.txt` from our downloads folder and, if the version is newer, shows a notice; clicking
"Download" opens https://chat.smartsetter.io/downloads/. Users then run the one-line installer again
(or download the new file). This works the same on Windows and macOS and doesn't need code signing.
It never contacts Mattermost's release server.

## Install (what users do)

The page https://chat.smartsetter.io/downloads/ has the buttons and steps. Short version:

- **Windows, no warning:** PowerShell: `irm https://chat.smartsetter.io/downloads/install-windows.ps1 | iex`
- **Windows, download:** open the `.exe`; on "Windows protected your PC" click More info -> Run anyway.
- **macOS, no warning:** Terminal: `curl -fsSL https://chat.smartsetter.io/downloads/install-mac.sh | bash`
- **macOS, download:** drag to Applications and open it once. macOS 15 Sequoia and later: click Done, then
  System Settings -> Privacy & Security -> Open Anyway. macOS 14 and earlier: right-click the app -> Open.
- **Phones:** the official Mattermost app (App Store / Google Play), server URL https://chat.smartsetter.io.

## Signing (not set up)

The apps are unsigned (Windows) and ad-hoc signed (macOS), so the downloaded files show the warnings
above. To remove them:

- macOS: Apple Developer Program ($99/yr), Developer ID Application certificate, then set `CSC_LINK`,
  `CSC_KEY_PASSWORD` and the `APPLE_API_*` notarization secrets, `identity` back to default,
  `hardenedRuntime: true`, `notarize: true`.
- Windows: an OV/EV code signing certificate (or Azure Trusted Signing) and `win.azureSignOptions`
  or `CSC_LINK`. SmartScreen reputation still builds up over time with OV.

## CI secrets and screenshots

The build jobs launch the app with `--remote-debugging-port`, check the frame over CDP
(`smartsetter/ci-frame-check.mjs`), sign in as the CI account `desktop-ci` (member of the
SmartSetter Guests team only; password in the `SSCHAT_CI_PASSWORD` secret) and save screenshots
as the `screenshots-windows` / `screenshots-mac` artifacts.


`SSCHAT_SSH_KEY` (deploy key `github-actions-desktop@smartsetter-chat-desktop` in ubuntu's
authorized_keys on the chat server) and `SSCHAT_KNOWN_HOSTS`.
