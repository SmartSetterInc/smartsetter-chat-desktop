# Mac App Store build (optional route)

SmartSetter Chat for Mac ships two ways. They use the same code and the same bundle id
(`io.smartsetter.chat.desktop`); pick one or both:

| | Developer ID + notarization (`build.yml`, docs/mac-signing.md) | Mac App Store (`mas.yml`, this file) |
| --- | --- | --- |
| Where people get it | chat.smartsetter.io/downloads (.dmg, one-line installer) | Mac App Store |
| Apple review | none (automatic notarization scan, minutes) | App Review for the first version and every update (usually 1 to 3 days) |
| Updates | our own updater, in the background, minutes after a release | only through the App Store, after review |
| Sandbox | no | yes (App Sandbox, required by the Store) |
| Certificates | Developer ID Application | Apple Distribution + Mac Installer Distribution + a Mac App Store provisioning profile |
| Status | ready: CI signs + notarizes as soon as the six secrets exist | builds and launches sandboxed in CI (dry run); needs the MAS secrets to sign and upload |

Recommendation: Developer ID first (no review, our fast updater, nothing else to build). Add the
Mac App Store only if customers or IT departments ask for it.

## What the Mac App Store build changes (only when built with `IS_MAC_APP_STORE=true`)

- `Config.canUpgrade` is false: our updater, the orange "Restart to update" bar and the update menu
  items are off. App Store rule 2.4.5 forbids self-updating apps, and the sandbox can't replace the app
  anyway. Updates come from the Store.
- `smartsetterMacSigning.ts` treats the build as Apple-signed (Keychain and Focus check stay on).
- Entitlements `smartsetter/mas/entitlements.mas.plist.in` (rendered for our Team ID by
  `smartsetter/mas/render-entitlements.sh`): App Sandbox, outgoing network, camera, microphone, audio
  input, JIT, user-selected and Downloads folder files, security-scoped bookmarks, the app group
  `<TEAMID>.io.smartsetter.chat.desktop` (Electron needs it in the sandbox), application identifier and
  team identifier. Upstream's `usb`, `network.server` (listening sockets) and the restricted
  `usernotifications.communication` were removed (not needed; fewer review questions). Helpers get
  `entitlements.mas.inherit.plist` (sandbox + inherit).
- Upstream's own MAS code paths stay as they are: downloads ask for a folder (security-scoped
  bookmark), no single-instance lock.

What keeps working in the sandbox (checked in the code, launch-tested in CI only up to the login page):
calls (WebRTC in the page: needs the camera/microphone entitlements, which are in; screen sharing asks
for macOS Screen Recording permission as usual), notifications (Electron notifications; the Focus/DND
check may read nothing in the sandbox, so notifications then still show and macOS itself silences
them during Focus), Google sign-in inside the window, `mattermost://` links (registered by the app;
an own scheme would be cleaner if App Review asks), file uploads (open panel) and downloads.

Not possible in the Store build: the one-line installer, our updater, auto-moving users between the
two builds. A Mac can have only one of the two installed at a time (same bundle id).

## CI: `.github/workflows/mas.yml` (Actions -> Mac App Store package -> Run workflow)

- **Dry run** (no MAS secrets): builds the universal sandboxed app with throwaway self-signed
  "3rd Party Mac Developer" certificates through electron-builder's real MAS signing path, checks the
  sandbox entitlements on the app and every helper, builds the `.pkg` (unsigned in the dry run:
  `productbuild` only signs with an Apple-issued installer certificate), launches an ad-hoc signed
  sandboxed copy and checks it reaches chat.smartsetter.io and creates its sandbox container, and checks
  the `altool` upload call against Apple with a fake key. Nothing is uploaded.
- **Signed** (all three MAS secrets + `APPLE_TEAM_ID`): signs with our certificates, embeds the
  provisioning profile (checks it is for `<TEAMID>.io.smartsetter.chat.desktop`), checks the `.pkg`
  signature, keeps it as artifact `mas-pkg`, and with **upload** ticked sends it to App Store Connect
  (`xcrun altool --upload-app` with the App Store Connect API key secrets). The build then shows in App
  Store Connect -> the macOS app -> TestFlight / the version page.
- Some but not all MAS secrets = error. The Developer ID workflow (`build.yml`) is not touched.

## Secrets (GitHub -> smartsetter-chat-desktop -> Settings -> Secrets and variables -> Actions)

| Secret | Value |
| --- | --- |
| `MAS_CERTS_P12_BASE64` | base64 of ONE .p12 with both identities: "Apple Distribution: SmartSetter Inc (TEAMID)" and "3rd Party Mac Developer Installer: SmartSetter Inc (TEAMID)" (Apple's "Mac Installer Distribution" certificate shows under that name in Keychain Access). Select both certificates in Keychain Access -> My Certificates -> right-click -> Export 2 items -> .p12 |
| `MAS_CERTS_PASSWORD` | the .p12 password |
| `MAS_PROVISION_PROFILE_BASE64` | base64 of the "Mac App Store Connect" provisioning profile for `io.smartsetter.chat.desktop` (`base64 -i SmartSetter_Chat_MAS.provisionprofile \| pbcopy`) |
| `APPLE_TEAM_ID`, `APPLE_API_KEY_P8_BASE64`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID` | the same values as for Developer ID (docs/mac-signing.md); the upload needs the API key |

## Apple side (Account Holder or Admin of SmartSetter Inc's developer account)

1. Certificates (developer.apple.com/account/resources/certificates/add): **Apple Distribution** and
   **Mac Installer Distribution**, each from a CSR made in Keychain Access on the same Mac.
2. Identifiers -> + -> App IDs -> App -> Platform macOS, Bundle ID explicit `io.smartsetter.chat.desktop`,
   description "SmartSetter Chat Mac". No extra capabilities needed.
3. Profiles -> + -> Distribution -> **Mac App Store Connect** -> App ID `io.smartsetter.chat.desktop` ->
   the Apple Distribution certificate -> name `SmartSetter Chat MAS` -> Download.
4. App Store Connect -> Apps -> + -> New App -> Platform **macOS**, name SmartSetter Chat, bundle id
   `io.smartsetter.chat.desktop`, SKU `smartsetter-chat-mac`.
5. Secrets above, then Run workflow with **upload** ticked. Listing text, privacy answers and review
   notes are the same as the iPhone app (smartsetter-chat-mobile docs/stores.md); screenshots
   2880 x 1800.

## Effort and risks

- Done: build config, entitlements, updater switch, CI dry run (about one day of work).
- Left: first signed build on a real Mac via TestFlight (install, sign in, call, notifications,
  downloads), about half a day, then App Review. Every later release = bump the version, run mas.yml
  with upload, submit in App Store Connect, wait for review.
- Review risks are the same as for the iPhone app (company-internal chat, guideline 4.2/3.2): reply with
  the demo account and, if needed, use unlisted distribution.
