// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
const semver = require('semver');

const pkg = require('./package.json');

function getMacVersions() {
    const stableVersion = semver.coerce(pkg.version)?.version || pkg.version;
    let buildVersion = stableVersion;
    if (process.env.GITHUB_RUN_ID) {
        buildVersion = `${process.env.GITHUB_RUN_ID}${process.env.GITHUB_RUN_ATTEMPT || ''}`;
    } else {
        const match = pkg.version.match(/-[^.]+\.(\d+)$/);
        if (match) {
            buildVersion = match[1];
        }
    }
    return {bundleShortVersion: stableVersion, bundleVersion: buildVersion};
}

// SmartSetter: Developer ID signing + notarization only when CI asks for it (see the mac section).
const macSigned = process.env.SSCHAT_MAC_SIGN === '1';
const macNotarize = macSigned && process.env.SSCHAT_MAC_NOTARIZE !== '0';

const config = {
    // SmartSetter: own app id (Windows AppUserModelID, macOS bundle id) so it never collides
    // with the official Mattermost app.
    appId: 'io.smartsetter.chat.desktop',
    productName: 'SmartSetter Chat',
    copyright: 'Copyright © SmartSetter. Built on Mattermost Desktop (Apache-2.0), © Mattermost, Inc.',
    artifactName: '${version}/${name}-${version}-${os}-${arch}.${ext}',
    directories: {
        buildResources: 'src/assets',
        output: 'release',
    },
    extraMetadata: {
        main: 'index.js',
    },
    // SmartSetter: our update feed. electron-builder writes app-update.yml (read by electron-updater
    // on Windows) and latest.yml; CI copies them to chat.smartsetter.io/downloads.
    publish: [
        {
            provider: 'generic',
            url: 'https://chat.smartsetter.io/downloads',
        },
    ],
    // SmartSetter: smaller installers. Only the English Chromium locale files (Chromium's own UI
    // strings and the macOS .lproj folders); the app's own translations are in the JS bundle.
    electronLanguages: ['en', 'en-US', 'en_US'],
    compression: 'maximum',
    files: [
        '!node_modules/**/*',
        'node_modules/bindings/**/*',
        'node_modules/file-uri-to-path/**/*',
        'node_modules/macos-notification-state/**/*',
        'node_modules/windows-focus-assist/**/*',
        'node_modules/registry-js/**/*',
        'node_modules/cf-prefs/**/*',
        'node_modules/@koromix/**/*',
        'node_modules/koffi/**/*',
        '!**/node_modules/macos-notification-state/bin/**/*',
        '!**/node_modules/macos-notification-state/build/**/*',
        '!**/node_modules/windows-focus-assist/bin/**/*',
        '!**/node_modules/windows-focus-assist/build/**/*',
        '!**/node_modules/registry-js/bin/**/*',
        '!**/node_modules/registry-js/build/**/*',
        '!**/node_modules/cf-prefs/bin/**/*',
        '!**/node_modules/cf-prefs/build/**/*',
        'node_modules/macos-notification-state/build/**/*.node',
        'node_modules/windows-focus-assist/build/Release/**/*.node',
        'node_modules/registry-js/build/Release/**/*.node',
        'node_modules/cf-prefs/build/Release/**/*.node',
        'node_modules/@koromix/**/*.node',
        {
            from: 'dist',
            to: '.',
            filter: '**/*',
        },
    ],
    protocols: [
        {
            name: 'SmartSetter Chat',
            schemes: [
                'mattermost',
            ],
        },
    ],
    beforePack: 'scripts/beforepack.js',
    afterPack: 'scripts/afterpack.js',
    // SmartSetter: ad-hoc Mac builds get a designated requirement that stays the same across updates.
    afterSign: 'scripts/smartsetter-aftersign.js',
    deb: {
        artifactName: '${version}/${name}_${version}-1_${arch}.${ext}',
        synopsis: 'Mattermost Desktop App',
        depends: [
            'libnotify4',
            'libxtst6',
            'libnss3',
        ],
        priority: 'optional',
    },
    asarUnpack: [
        './node_modules/macos-notification-state/build/Release/**/*.node',
        './node_modules/windows-focus-assist/build/Release/**/*.node',
        './node_modules/registry-js/build/Release/**/*.node',
        './node_modules/cf-prefs/build/Release/**/*.node',
        './node_modules/@koromix/**/*.node',
    ],
    linux: {
        category: 'Network;InstantMessaging',
        target: [
            'deb',
            'tar.gz',
            'appimage',
            'rpm',
            'flatpak',
        ],
        appId: 'com.Mattermost.Desktop',
        executableName: 'com.Mattermost.Desktop',
        desktop: {
            entry: {
                StartupWMClass: pkg.desktopName,
            },
        },
        extraFiles: [
            {
                filter: [
                    'LICENSE.txt',
                    'NOTICE.txt',
                ],
            },
            {
                from: 'src/assets/linux',
                filter: [
                    'create_desktop_file.sh',
                    'app_icon.png',
                    'README.md',
                ],
            },
        ],
    },
    appImage: {
        executableArgs: [' '],
    },
    mac: {
        category: 'public.app-category.productivity',
        // SmartSetter: dmg for first installs, zip for our own in-app updater (src/main/smartsetterUpdater.ts).
        // CI builds x64 and arm64 separately (each about half the size of a universal build).
        target: [
            'dmg',
            'zip',
        ],
        artifactName: 'SmartSetter-Chat-${version}-mac-${arch}.${ext}',
        darkModeSupport: true,
        // SmartSetter: signing mode (docs/mac-signing.md).
        // Default (no Apple secrets in CI): ad-hoc signature ("-"), no hardened runtime, no notarization,
        // exactly as before. With SSCHAT_MAC_SIGN=1 (CI sets it when the Apple secrets exist):
        // Developer ID Application certificate from the build keychain (CSC_NAME = Team ID), hardened
        // runtime, and notarization with the App Store Connect API key (APPLE_API_KEY, APPLE_API_KEY_ID,
        // APPLE_API_ISSUER); @electron/notarize staples the ticket to the .app before the dmg and zip
        // are made. SSCHAT_MAC_NOTARIZE=0 signs without notarizing (update-test build, dry run).
        ...(macSigned ? {} : {identity: '-'}),
        notarize: macNotarize,
        extraResources: [
            {
                filter: [
                    'LICENSE.txt',
                    'NOTICE.txt',
                ],
            },
        ],
        hardenedRuntime: macSigned,
        gatekeeperAssess: false,
        // SmartSetter: upstream's list minus com.apple.developer.usernotifications.communication,
        // a restricted entitlement that needs a provisioning profile (also with Developer ID); without
        // one macOS kills the app at launch (SIGKILL) if it is present. Microphone, camera, audio input
        // and allow-jit stay: calls need them under the hardened runtime.
        entitlements: './smartsetter/entitlements.mac.plist',
        entitlementsInherit: './resources/mac/entitlements.mac.inherit.plist',
        extendInfo: {
            NSMicrophoneUsageDescription: 'Microphone access is used to capture audio for voice communication and recordings.',
            NSCameraUsageDescription: 'Camera access is used to capture video for video conferencing and recordings.',
            NSFocusStatusUsageDescription: 'Focus status is used by SmartSetter Chat to determine whether to send notifications or not.',
            // SmartSetter: default macOS notification style when the app first registers: banners
            // (pop up, then go to Notification Center). Users can still change it in System Settings.
            NSUserNotificationAlertStyle: 'banner',
            LSFileQuarantineEnabled: true,
        },
        x64ArchFiles: '**/node_modules/@koromix/koffi-darwin-*/darwin_*/koffi.node',
        ...getMacVersions(),
    },
    // SmartSetter: Mac App Store build (`electron-builder --mac mas`, workflow .github/workflows/mas.yml,
    // docs/mac-app-store.md). electron-builder merges the mac options above into this one, so every
    // Developer ID setting is overridden here: sandbox entitlements generated for our Team ID by
    // smartsetter/mas/render-entitlements.sh, the "Apple Distribution" (or "3rd Party Mac Developer
    // Application") identity and the "Mac Installer Distribution" identity from the build keychain,
    // our Mac App Store provisioning profile, no hardened runtime, no notarization (App Store
    // Connect signs and checks the upload itself). The Developer ID build above is unchanged.
    mas: {
        identity: process.env.SSCHAT_MAS_IDENTITY || null,
        type: 'distribution',
        hardenedRuntime: false,
        notarize: false,
        entitlements: process.env.SSCHAT_MAS_ENTITLEMENTS || './smartsetter/mas/entitlements.mas.plist',
        entitlementsInherit: './smartsetter/mas/entitlements.mas.inherit.plist',
        entitlementsLoginHelper: './smartsetter/mas/entitlements.mas.inherit.plist',
        ...(process.env.SSCHAT_MAS_PROFILE ? {provisioningProfile: process.env.SSCHAT_MAS_PROFILE} : {}),
        extendInfo: {
            ITSAppUsesNonExemptEncryption: false,
            LSFileQuarantineEnabled: false,
        },
        artifactName: 'SmartSetter-Chat-${version}-mas-${arch}.${ext}',
        singleArchFiles: '*',
        x64ArchFiles: '**/node_modules/@koromix/koffi-darwin-*/darwin_*/koffi.node',
    },
    masDev: {
        provisioningProfile: './dev.provisionprofile',
    },
    dmg: {
        title: 'SmartSetter Chat ${version}',
        artifactName: 'SmartSetter-Chat-${version}-mac-${arch}.${ext}',
        background: 'src/assets/osx/DMG_BG.png',
        // SmartSetter: layout matches smartsetter/make-icons.py dmg_background() (540 x 468, icons at
        // y 170, texts below the icon labels and above Finder's title and status bars).
        contents: [
            {
                x: 135,
                y: 170,
            },
            {
                x: 405,
                y: 170,
                type: 'link',
                path: '/Applications',
            },
        ],
        iconSize: 120,
        iconTextSize: 14,
        window: {
            width: 540,
            height: 468,
        },
        // SmartSetter: lzfse here (electron-builder's schema doesn't accept ULMO); CI then converts the
        // image to ULMO (LZMA), the smallest format (6.4.1 arm64: UDZO 133 MB, ULFO 122 MB, UDBZ 114 MB,
        // ULMO 95 MB). ULMO opens on macOS 10.15+; the app needs macOS 12+.
        format: 'ULFO',
    },
    win: {
        // SmartSetter: per-user NSIS installer (.exe), unsigned for now.
        target: [
            'nsis',
        ],
        extraFiles: [
            {
                filter: [
                    'LICENSE.txt',
                    'NOTICE.txt',
                ],
            },
            {
                from: 'resources/windows/gpo',
                to: 'gpo',
            },
        ],
        signExts: ['.dll', '.node'],
        azureSignOptions: process.env.AZURE_CLIENT_ID ? {
            certificateProfileName: 'mattermost-desktop-app',
            codeSigningAccountName: 'DesktopAppCodeSigning',
            endpoint: 'https://eus.codesigning.azure.net',
            publisherName: 'CN="Mattermost, Inc.", O="Mattermost, Inc.", L=Palo Alto, S=California, C=US',
        } : null,
    },
    nsis: {
        artifactName: 'SmartSetter-Chat-Setup-${version}.${ext}',
        oneClick: false,
        perMachine: false,
        allowElevation: true,
        allowToChangeInstallationDirectory: true,
        createDesktopShortcut: true,
        createStartMenuShortcut: true,
        shortcutName: 'SmartSetter Chat',
        uninstallDisplayName: 'SmartSetter Chat',
        installerIcon: 'src/assets/icon.ico',
        uninstallerIcon: 'src/assets/icon.ico',
        installerSidebar: 'smartsetter/installerSidebar.bmp',
        uninstallerSidebar: 'smartsetter/installerSidebar.bmp',
    },

    // SmartSetter: Microsoft Store package (MSIX, built as .appx by electron-builder; the same format).
    // Built by .github/workflows/msstore.yml with SSCHAT_WINDOWS_STORE=true. The package identity must
    // match Partner Center (App management > App identity): the workflow passes it from the repository
    // variables MSSTORE_IDENTITY_NAME, MSSTORE_PUBLISHER and MSSTORE_PUBLISHER_DISPLAY_NAME. The
    // fallbacks below are test values only (they build an unsigned test package). Microsoft signs the
    // package after Store certification, so it is uploaded unsigned. Logos/tiles: src/assets/appx
    // (python3 smartsetter/make-icons.py appx). See docs/microsoft-store.md.
    appx: {
        applicationId: 'SmartSetterChat',
        identityName: process.env.MSSTORE_IDENTITY_NAME || 'SmartSetterInc.SmartSetterChatTest',
        publisher: process.env.MSSTORE_PUBLISHER || 'CN=SmartSetter Test Publisher',
        publisherDisplayName: process.env.MSSTORE_PUBLISHER_DISPLAY_NAME || 'SmartSetter Inc (test build)',
        displayName: 'SmartSetter Chat',
        backgroundColor: 'transparent',
        languages: ['en-US'],
        showNameOnTiles: false,
        // Windows 10 1809 or later (electron-builder's default minimum is 2016's 10.0.14316).
        minVersion: '10.0.17763.0',
        maxVersionTested: '10.0.26100.0',
        customManifestPath: 'resources/windows/appx/AppxManifest.xml',
        artifactName: 'SmartSetter-Chat-${version}-${arch}.appx',
    },
    msi: {
        additionalWixArgs: ['-ext', 'WixUtilExtension'],
        upgradeCode: '{8523DAF0-699D-4CC7-9A65-C5E696A9DE6D}',
        perMachine: true,
    },
    rpm: {
        fpm: ['--rpm-rpmbuild-define', '_build_id_links none', '--rpm-digest=sha256'],
    },
    flatpak: {
        baseVersion: process.env.FLATPAK_BASE_VERSION || '25.08',
        runtimeVersion: process.env.FLATPAK_RUNTIME_VERSION || '25.08',
        useWaylandFlags: true,
    },
};

// SmartSetter: the Microsoft Store build has no update feed (the Store updates the app), so no
// app-update.yml goes into it.
if (process.env.SSCHAT_WINDOWS_STORE === 'true') {
    config.publish = null;
}

if (process.env.CI_MAC_ZIP_ONLY) {
    config.mac.target = ['zip'];
    config.mac.gatekeeperAssess = false;
}

module.exports = config;
