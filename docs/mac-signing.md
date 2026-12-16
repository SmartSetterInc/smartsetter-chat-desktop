# Mac app: Developer ID signing and notarization

Goal: the Mac app installs and opens with no Gatekeeper warning, from the `.dmg` in a browser or from
the one-line installer. That needs SmartSetter Inc's Apple Developer Program membership (Organization,
D-U-N-S 204336119, $99 per year). The same membership covers the iOS app.

## Status

- CI is ready. `.github/workflows/build.yml` (job `build-mac`) signs, notarizes and staples the Mac
  builds as soon as the six GitHub secrets below exist. Until then it builds the ad-hoc signed `.dmg`
  and `.zip` exactly as before.
- If only some of the six secrets are set, the build stops with an error naming the missing ones
  (so a half-done setup never ships an unsigned build by surprise).
- The signing path was tested without an Apple account: Actions -> Build and publish -> Run workflow
  with "Also test the Mac signing path" ticked (job `mac-signing-dryrun`) signs both builds with a
  throwaway self-signed "Developer ID Application" certificate through the same scripts and checks.

## What CI does with the secrets

1. `smartsetter/mac-keychain.sh import`: puts the `.p12` into a temporary keychain, checks it holds a
   valid "Developer ID Application" identity of team `APPLE_TEAM_ID`.
2. electron-builder with `SSCHAT_MAC_SIGN=1` (`electron-builder.ts`): signs every binary with that
   identity, hardened runtime on, entitlements `smartsetter/entitlements.mac.plist` (microphone, camera,
   audio input, allow-jit; the same list as upstream Mattermost minus
   `com.apple.developer.usernotifications.communication`, which needs a provisioning profile, and macOS
   kills the app at launch without one). Then it notarizes each `.app` with `notarytool` and the App
   Store Connect API key, and staples the ticket, before making the `.dmg` and `.zip`.
3. Apple Silicon (`arm64`) and Intel (`x64`) are built and signed separately, as today.
4. The `.dmg` files are converted to ULMO (smallest), then `smartsetter/mac-notarize-dmg.sh` signs,
   notarizes and staples each `.dmg` too.
5. `smartsetter/mac-check-signature.sh` fails the build unless both apps are Developer ID signed by our
   team, every executable has the hardened runtime, the entitlements are right, the ticket is stapled
   and `spctl` says "Notarized Developer ID". The app inside each `.zip` is checked for the staple too.
6. The usual launch, frame, Google sign-in and click tests then run on the signed app, and the
   update test installs it and updates it to a signed (not notarized) 99.0.0 test build.
7. The keychain and the key file are deleted at the end of the job.

Each run sends 4 notarization requests (2 apps, 2 dmgs). They usually take 2 to 15 minutes each.

## Apple account checklist (Adam, SmartSetter Inc's existing Apple Developer account)

The company account already exists (Adam Alexander has it), so there is no enrollment. Do these on a Mac,
signed in to developer.apple.com. Only the **Account Holder** can create Developer ID certificates (Admins
only get cloud-managed ones, which can't be exported for CI) and only the Account Holder can request App
Store Connect API access the first time; an Admin can do the rest.

### 1. Team ID

developer.apple.com/account -> Membership details -> **Team ID** (10 characters, like `AB12CD34EF`).
Not secret.

### 2. Developer ID Application certificate (.p12)

Keychain way:

1. Open Keychain Access -> menu Keychain Access -> Certificate Assistant -> Request a Certificate From a
   Certificate Authority. Email: karim@smartsetter.io, Common Name: SmartSetter Inc, CA Email empty,
   "Saved to disk". Save `CertificateSigningRequest.certSigningRequest`.
2. developer.apple.com/account/resources/certificates/add -> **Developer ID Application** (not
   "Developer ID Installer", not "Apple Development") -> Continue -> Profile Type **G2 Sub-CA** ->
   upload the CSR -> Continue -> Download `developerID_application.cer`.
3. Double-click the `.cer` file. It goes into the login keychain.
4. Keychain Access -> login -> **My Certificates** -> "Developer ID Application: SmartSetter Inc
   (TEAMID)". Click the arrow: a private key must be under it (if not, the CSR was made on another Mac;
   repeat there).
5. Right-click the certificate (not the key) -> Export -> format "Personal Information Exchange (.p12)"
   -> save as `DeveloperID.p12` -> set a strong password (this is `MAC_CERT_PASSWORD`).

Xcode way (same result): Xcode -> Settings -> Accounts -> add your Apple ID -> select SmartSetter Inc ->
Manage Certificates -> "+" -> **Developer ID Application**. Then export it from Keychain Access as in
steps 4 and 5.

The certificate is valid for 5 years. Apps signed before it expires keep working after it expires
(the signature is timestamped); only new builds need the renewed certificate.

### 3. App Store Connect API key (notarization)

1. appstoreconnect.apple.com -> Users and Access -> **Integrations** -> App Store Connect API ->
   **Team Keys** (the first time: "Request Access", then accept).
2. "+" / Generate API Key. Name: `SmartSetter CI`. Access: **Developer**.
3. Download `AuthKey_<KEYID>.p8`. Apple lets you download it **once**; keep it in a safe place
   (password manager), never in email or chat.
4. Note the **Key ID** (in the key's row) and the **Issuer ID** (shown above the keys list). Not secret.

The same key can upload the iOS builds to TestFlight (Developer access is enough for uploads). If the
iOS CI should also manage TestFlight testers and groups or create app records, give the key **App
Manager** access instead; notarization works with either.

### 4. Put the values into GitHub (no pasting into chat)

The `.p12`, its password and the `.p8` go straight into GitHub secrets. The repository is public, but
secrets are encrypted, never shown in logs, and not given to pull requests from forks (the workflow only
runs on version tags and by hand).

With the GitHub CLI on the Mac (`brew install gh`, then `gh auth login`), in the folder with the files:

```bash
R=SmartSetterInc/smartsetter-chat-desktop
base64 -i DeveloperID.p12 | gh secret set MAC_CERT_P12_BASE64 -R $R
gh secret set MAC_CERT_PASSWORD -R $R          # asks for the .p12 password (hidden)
base64 -i AuthKey_XXXXXXXXXX.p8 | gh secret set APPLE_API_KEY_P8_BASE64 -R $R
gh secret set APPLE_API_KEY_ID -R $R --body XXXXXXXXXX
gh secret set APPLE_API_ISSUER_ID -R $R --body 00000000-0000-0000-0000-000000000000
gh secret set APPLE_TEAM_ID -R $R --body AB12CD34EF
gh secret list -R $R                           # the six names should be listed
```

Or in the browser: github.com/SmartSetterInc/smartsetter-chat-desktop -> Settings -> Secrets and
variables -> Actions -> New repository secret, once per name. For the two files, copy the base64 text
with `base64 -i DeveloperID.p12 | pbcopy` and `base64 -i AuthKey_XXXXXXXXXX.p8 | pbcopy` and paste it
into the secret's value box (the `.p8` text itself also works for `APPLE_API_KEY_P8_BASE64`).

| Secret | Value |
|---|---|
| `MAC_CERT_P12_BASE64` | base64 of `DeveloperID.p12` |
| `MAC_CERT_PASSWORD` | the password set when exporting the `.p12` |
| `APPLE_API_KEY_P8_BASE64` | base64 of `AuthKey_<KEYID>.p8` |
| `APPLE_API_KEY_ID` | Key ID (10 characters) |
| `APPLE_API_ISSUER_ID` | Issuer ID (UUID) |
| `APPLE_TEAM_ID` | Team ID (10 characters) |

For the iOS app, the three `APPLE_API_*` values can also be added as organization secrets
(github.com/organizations/SmartSetterInc -> Settings -> Secrets and variables -> Actions) shared with
both repositories, so the key is stored once.

### 5. Tell Kai "Apple secrets are in"

Send only that (and, if you like, the Team ID, Key ID and Issuer ID, which are not secret). Hermes then
bumps the version (for example 6.4.2; installed apps only update to a higher version), runs the build,
checks the notarization result and publishes.

## Moving existing installs to the signed build

- Apps installed from 6.4.1 on, in `/Applications` or `~/Applications`, update themselves: our own
  updater downloads the signed `.zip` from `latest.json` like any other update. It does not use
  Squirrel.Mac (electron-updater's Mac updater), which only works when the installed app is already
  Developer ID signed, so it could never move an ad-hoc install to the signed build. No reinstall needed.
- Once an install is Developer ID signed, the updater only accepts updates signed by the same Apple team
  (`codesign --verify` + same TeamIdentifier), and never re-signs them ad-hoc.
- One time, after that first signed update, macOS may show "SmartSetter Chat wants to use your
  confidential information stored in 'SmartSetter Chat Safe Storage' in your keychain": type the Mac
  password and click **Always Allow**. Microphone and camera access may be asked once more. Both are
  tied to the app's signature, which changes from ad-hoc to Developer ID; after that it stays the same
  across updates, so these prompts stop for good (today they can come back after each update).
- Reinstall (one-liner or `.dmg`) only for: 6.4.0 installs (no updater), apps outside an Applications
  folder, or anyone who clicked "Deny" on the keychain prompt and is stuck (quit the app, delete
  "SmartSetter Chat Safe Storage" in Keychain Access, open the app and sign in again).
- The `.zip` files the updater needs are already built and published (`mac_<arch>_zip` in
  `latest.json`); nothing changes in the feed format.

## One-line installer and the quarantine flag

`install-mac.sh` has `SSCHAT_STRIP_QUARANTINE=auto` by default: it asks Gatekeeper (`spctl`) about the
installed app; a notarized Developer ID app is left as it is ("Signed and notarized by Apple: no
Gatekeeper warning"), an ad-hoc app gets the quarantine flag removed as before. So the same script works
before and after the switch, with no change on the downloads page. `SSCHAT_STRIP_QUARANTINE=1` always
removes the flag, `0` never does. Once signed builds ship, the downloads page can also stop telling Mac
users about Privacy & Security -> Open Anyway (the `.dmg` will open with only macOS's normal "downloaded
from the Internet" question).

## Mac App Store: optional, separate build

Not needed for warning-free installs; Developer ID + notarization already gives that. A sandboxed
Mac App Store build now exists as a separate workflow (`mas.yml`, dry run in CI without Apple secrets);
it needs extra certificates, a provisioning profile and App Review for every release, and updates only
through the Store. Details, secrets and Apple steps: docs/mac-app-store.md.

## Optional later: communication notifications

Upstream Mattermost also asks for `com.apple.developer.usernotifications.communication` (notifications
with the sender's photo that can break through Focus). It is a restricted entitlement: it needs an
App ID with that capability and a Developer ID provisioning profile embedded in the app. Not part of
this setup; the app works without it.

## Troubleshooting

- "Some Apple signing secrets are set but not all": add the missing ones listed in the error.
- "could not import the .p12": wrong `MAC_CERT_PASSWORD`, or the export was made without the private key.
- "the certificate's team is not APPLE_TEAM_ID": the `.p12` belongs to another team, or a typo in the Team ID.
- "not signed with a Developer ID Application certificate (ad-hoc fallback?)": electron-builder did
  not find the identity; check the certificate type (must be Developer ID Application).
- Notarization "Invalid": the job prints Apple's log (`notarytool log`) with the file and reason.
