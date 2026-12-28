# Blink verification

The local test runs used Windows, Node.js 26.15.1 and Chrome 159. Each automated suite creates a separate temporary database. No test accounts, browser captures, session cookies or working database are included in the release ZIP.

## Reproduce

With the development dependencies installed and Chrome available, run the following commands from the project directory. Stop any local server using port 4380 before the desktop startup check.

```sh
npm ci --ignore-scripts
npm test
npm run test:browser
node tests/production.js
node tests/launch.js
```

The browser suite uses three isolated browser contexts. Chrome supplies a virtual microphone and test camera pattern. The app uses genuine browser WebRTC connections. The tests inspect inbound RTP statistics for received audio samples and decoded video frames at each peer. The test harness records peer connections without replacing their transport or data. Screenshots are stored locally under test-results.

## Observed results

| Check | Result |
| --- | --- |
| Nine API groups plus the parent suite | Passed |
| Registration, duplicate username, age checkbox, login rejection, origin and authentication checks | Passed |
| Verification, password reset link reuse, logout and revoked session | Passed against the local mail drop |
| Private room access, friend search, group roles, leave and block | Passed |
| Edit authorization, saved expiry, replies and reactions | Passed |
| Authenticated downloads, byte ranges, file checks, replay denial, vault and encrypted media bytes | Passed |
| Private and custom story audience, moderator list, review and approval, expiration | Passed using aged database timestamps |
| Database restart with session, messages and vault media retained | Passed |
| Report creation, account removal and search throttling | Passed |
| Two-way voice, video, three-person group video, hangup, decline and missed call | Passed on one PC with virtual devices |
| Mute, camera toggle, signaling reconnect during a call and another successful media check | Passed |
| Chat WebSocket reconnect without reloading, then message delivery | Passed |
| Camera capture, timed photo, story reply, voice recording, video recording, caption, trim, playback | Passed |
| Local file import, multiple recipients, profile changes, group settings, vault add/remove, logout and login | Passed |
| Page overflow at 320, 390, 768, 1024, 1440 and 1700 CSS pixels | Passed in Chrome |
| Required production settings and temporary relay credential generation | Passed with isolated test configuration |
| Desktop entry point, blank local database and HTTP homepage | Passed from the extracted ZIP with automatic browser opening disabled. The Windows launcher also served its health endpoint. |

## Still needs verification

- Physical phones, different networks, real microphones and camera hardware, NAT traversal, TURN transport and relay capacity.
- Outbound mail delivery, DNS, production HTTPS and WSS, container build on the hosting service and persistent volume recovery.
- Edge terminated at browser startup in the test environment. Safari, Firefox and real mobile browsers were not exercised.
- Native face detection, screen sharing, picture-in-picture, location permissions, operating-system notifications, background browser behavior and physical front/rear camera switching.
- Full accessibility, every animation and control combination, high concurrency and extended connection failures. No formal security or youth-safety certification is implied.

The desktop web server was reachable from Chrome started in its test environment. The separate in-app browser timed out on that sandbox address. Start the downloaded server on your PC before opening the localhost URL.
