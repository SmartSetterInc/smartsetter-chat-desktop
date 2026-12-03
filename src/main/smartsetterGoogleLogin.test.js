// #247: the server is https://chat.smartsetter.io/app but Google's redirect URI is at the root.
jest.mock('electron', () => ({app: {userAgentFallback: 'Mozilla/5.0 Chrome/1 Electron/1 Mattermost/6.4.1'}}));

const {isGoogleGatewayURL} = require('./smartsetterGoogleLogin');

describe('isGoogleGatewayURL', () => {
    const app = new URL('https://chat.smartsetter.io/app');
    const root = new URL('https://chat.smartsetter.io');
    it('accepts the root gateway for a server at /app', () => {
        expect(isGoogleGatewayURL(app, new URL('https://chat.smartsetter.io/plugins/io.smartsetter.chat/google/callback?code=1'))).toBe(true);
        expect(isGoogleGatewayURL(app, new URL('https://chat.smartsetter.io/app/plugins/io.smartsetter.chat/google/login'))).toBe(true);
    });
    it('still works for installs set up with the root', () => {
        expect(isGoogleGatewayURL(root, new URL('https://chat.smartsetter.io/plugins/io.smartsetter.chat/google/login'))).toBe(true);
    });
    it('refuses other hosts and paths', () => {
        expect(isGoogleGatewayURL(app, new URL('https://evil.example/plugins/io.smartsetter.chat/google/login'))).toBe(false);
        expect(isGoogleGatewayURL(app, new URL('http://chat.smartsetter.io/plugins/io.smartsetter.chat/google/login'))).toBe(false);
        expect(isGoogleGatewayURL(app, new URL('https://chat.smartsetter.io/app/smartsetter/channels/town-square'))).toBe(false);
    });
});
