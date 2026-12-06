# SmartSetter Chat in the Microsoft Store (free Microsoft signing)

Why: SignPath Foundation declined our free signing request (#249). Apps published in the Microsoft
Store as MSIX packages are signed by Microsoft for free after certification, and company developer
accounts in Partner Center are free (since May 2026). Store installs get no "unknown publisher" or
SmartScreen warning and the Store updates the app itself.

What is ready in this repo (#257):

- `electron-builder.ts` `appx`: the MSIX package (electron-builder writes it as `.appx`, the same
  format). Name "SmartSetter Chat", x64, Windows 10 1809 or later, microphone and webcam declared
  (`resources/windows/appx/AppxManifest.xml`), logos and tiles in every Store size in
  `src/assets/appx/` (made from `smartsetter/logo512.png` by `python3 smartsetter/make-icons.py appx`).
- The package identity comes from three GitHub repository variables (below). Without them the
  workflow builds with test values (`SmartSetterInc.SmartSetterChatTest`, `CN=SmartSetter Test
  Publisher`), which work for testing but are refused by the Store.
- Our own updater is OFF in the Store build: no update checks against chat.smartsetter.io/downloads,
  no "Check for Updates" menu item, no update notices, no update feed file in the package. The app
  knows it is the Store build from a build flag and from running inside an MSIX package
  (`src/common/windowsStore.ts`).
- Workflow `.github/workflows/msstore.yml` ("Microsoft Store package"): runs by hand (Actions ->
  Microsoft Store package -> Run workflow) and when a GitHub release is published. It builds the
  unsigned `.appx` (artifact `msstore-appx`), checks the manifest, then test-signs a copy with a
  throwaway certificate, installs it on the runner with `Add-AppxPackage`, starts it from the
  package, checks that our updater stayed off and saves screenshots (artifact `screenshots-msstore`).
- Unchanged: the normal Windows `.exe` and Mac `.dmg` builds (`build.yml`), the downloads page and
  the one-line installers. Those keep updating themselves from chat.smartsetter.io/downloads.
- Privacy policy (required by the Store): https://chat.smartsetter.io/privacy

## What Karim does in Partner Center

Partner Center: https://partner.microsoft.com/dashboard (sign in with the SmartSetter Inc developer account).

### 1. Reserve the name

Apps and games -> New product -> **MSIX or PWA app** -> name **SmartSetter Chat** -> Check
availability -> Reserve product name.

(Not "EXE or MSI app": that route needs our own paid code signing certificate. MSIX is the one
Microsoft signs for free.)

### 2. Copy the identity values to GitHub

In the new app: Product management -> **Product identity**. Copy these three values exactly:

| Partner Center field | GitHub repository variable | Looks like |
| --- | --- | --- |
| Package/Identity/Name | `MSSTORE_IDENTITY_NAME` | `12345SmartSetterInc.SmartSetterChat` |
| Package/Identity/Publisher | `MSSTORE_PUBLISHER` | `CN=1A2B3C4D-1234-5678-9ABC-DEF012345678` |
| Package/Properties/PublisherDisplayName | `MSSTORE_PUBLISHER_DISPLAY_NAME` | `SmartSetter Inc` |

GitHub: https://github.com/SmartSetterInc/smartsetter-chat-desktop/settings/variables/actions ->
**New repository variable** for each (Variables tab, not Secrets: these values are public anyway,
they show in the Store listing). Or send the three values to Hermes and it sets them.

Then run the workflow: Actions -> **Microsoft Store package** -> Run workflow (branch main). When it
is green, download the artifact **msstore-appx** from the run page (a zip with
`SmartSetter-Chat-<version>-x64.appx` inside) and unzip it. The run summary shows the identity it
used: check it says your values, not "Test identity values".

### 3. Create the submission

In the app: **Start your submission**. Fill each section:

**Pricing and availability**
- Markets: all markets (or only the United States).
- Visibility / audience: see "Public or private" below.
- Pricing: **Free**. No free trial, no sale.

**Properties**
- Category: **Business** (subcategory: Collaboration, if offered).
- Privacy policy URL: **https://chat.smartsetter.io/privacy**
- Website: https://chat.smartsetter.io
- Support contact info: admin@smartsetter.io
- Product declarations: leave the defaults; it does not need to be installed on removable storage
  or backed up with OneDrive.
- System requirements: leave empty (or minimum: Windows 10 version 1809, 4 GB memory).

**Age ratings** (IARC questionnaire)
- Category: Social networking / communication app (the closest match to team chat).
- Answer honestly: no violence, no sexual content, no gambling, no drugs. Users **can communicate
  with each other** (chat, calls) and **share content** (files, images). No location sharing with
  other users. No purchases.
- The result is usually "Users interact" plus a 12+ or Teen rating; that is fine.

**Packages**
- Upload the `.appx` from the msstore-appx artifact (unsigned is correct: Microsoft signs it).
- Device families: Windows 10/11 **Desktop** only.

**Store listings** -> English (United States)
- Description:

  > SmartSetter Chat is the team chat app for SmartSetter. Channels, direct messages, voice and
  > video calls, screen sharing, file sharing and ERP alerts in one place, with notifications on
  > your desktop. Sign in with your SmartSetter account (or Sign in with Google).
  >
  > This app is for SmartSetter staff and invited guests. You need an account on SmartSetter Chat
  > (chat.smartsetter.io) to use it.

- What's new in this version: "First Microsoft Store release."
- Product features (one per line): Channels and direct messages / Voice and video calls with
  screen sharing / Desktop notifications / Sign in with Google / ERP alerts in chat
- Screenshots (Desktop, at least 1366 x 768 PNG; 1 to 10): use the files in
  `docs/microsoft-store/` (from the landing page demo team, made-up people and messages, safe to
  publish): `store-1-app.png`, `store-2-channels.png`, plus `store-3-login.png`, the login screen of
  the MSIX build running on the CI runner (1920 x 1080, from the screenshots-msstore artifact). Do
  NOT use the signed-in CI screenshots: they show real staff names (that is why the workflow
  encrypts them).
- Store logos: optional, the package already has the app logo. If asked for a 300 x 300 logo, use
  `src/assets/appx/Square150x150Logo.scale-200.png`.
- Short description: "Team chat for SmartSetter: channels, DMs, calls and alerts."
- Search terms: SmartSetter, team chat, chat
- Copyright: "Copyright SmartSetter. Built on Mattermost Desktop (Apache-2.0)."

**Submission options** -> restricted capabilities
- The package uses `runFullTrust` (every desktop app packaged as MSIX does). In the box for "Why
  do you need the runFullTrust capability" paste: "SmartSetter Chat is a desktop (Electron)
  application packaged as MSIX. It needs runFullTrust to run as a desktop app."
- Notes for certification (important, testers need a way in): "This app is the desktop client for
  our company's own chat server and needs an account. Test account: <username> / <password>
  (create a test user on chat.smartsetter.io for Microsoft and paste it here)." Hermes can create
  that test account (guests team only, like the CI account) when you are ready.

Then **Submit to the Store**. Certification usually takes 1 to 3 business days. Microsoft emails
the result; after it passes, the app is published (or held, if you chose to publish manually).

### Public or private

- **Public**: anyone can find and install SmartSetter Chat in the Store. Without a SmartSetter Chat
  account it only shows the sign-in page, so nothing is exposed. Simplest for staff: search
  "SmartSetter Chat" in the Store app.
- **Private audience**: hidden from search; only people on a list you enter in Partner Center can
  see and install it, through a direct link. Caveat: the list is made of **personal Microsoft
  account** email addresses (outlook.com, hotmail.com, or any address registered as a Microsoft
  account), and each person must be signed in to the Microsoft Store app with that same account.
  Work Google Workspace addresses only work if the person has registered them as a Microsoft account.
  More admin work for every new hire.
- Recommendation: Public.

## After it is published

- Each new release: bump `version` in package.json (the Store needs a higher version each time),
  publish the GitHub release (or run the workflow by hand), download msstore-appx, then in Partner
  Center: Update the submission -> Packages -> replace the package -> Submit.
- Store users get updates from the Store. People who installed the `.exe` from the downloads page
  keep updating from our server. Both can coexist; recommend one per person to avoid two icons.
- Store link format: `ms-windows-store://pdp/?productid=<Store ID>` (Product identity -> Store ID).
  Once known, it can go on the downloads page and in `buildConfig.windowsStoreUpdateURL`.

## Known limits

- Start at login (the app's "Start app on login" setting) does not work in the Store build yet:
  packaged apps need a Windows startup task instead of the registry entry the app uses. Ask if needed.
- x64 only. Windows on Arm PCs run it under emulation; an arm64 package can be added later.
- Microsoft signs only the Store package. The `.exe` on the downloads page stays unsigned.
