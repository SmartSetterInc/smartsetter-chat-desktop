// Prints the branding facts baked into a packaged app.asar (used by the CI smoke test).
// Usage: node smartsetter/inspect-asar.js <path to app.asar>
const asar = require('@electron/asar');

const file = process.argv[2];
const pkg = JSON.parse(asar.extractFile(file, 'package.json').toString());
console.log(`package.json: name=${pkg.name} productName=${pkg.productName} version=${pkg.version} desktopName=${pkg.desktopName}`);
const main = asar.extractFile(file, 'index.js').toString();
const checks = {
    'default server https://chat.smartsetter.io/app': main.includes('https://chat.smartsetter.io/app'),
    'server name SmartSetter': main.includes('SmartSetter'),
    'update check on chat.smartsetter.io/downloads': main.includes('https://chat.smartsetter.io/downloads'),
    'no releases.mattermost.com update URL': !main.includes('releases.mattermost.com/desktop'),
    'AppUserModelID io.smartsetter.chat.desktop': main.includes('io.smartsetter.chat.desktop'),
    'About text Built on Mattermost': main.includes('Built on Mattermost'),
};
let ok = pkg.productName === 'SmartSetter Chat';
for (const [name, pass] of Object.entries(checks)) {
    console.log(`${pass ? 'OK  ' : 'FAIL'} ${name}`);
    ok = ok && pass;
}
if (!ok) {
    process.exit(1);
}
