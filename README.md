# Blink

Blink is an independently built camera, chat and calling website. It has its own accounts, database, graphics, messages and WebRTC signaling. No other social account is required.

## Run the Windows download

1. Extract the entire ZIP to a writable folder.
2. Open **Start-Blink.cmd**. Keep the window open while you use Blink.
3. If the browser does not open, go to [localhost on port 4380](http://localhost:4380).
4. Choose **Create account**. Use a fresh password with at least 12 characters. Start with test accounts.
5. For a second independent sign-in, use a private window or a different browser profile. Choose **Add friends**, enter the exact username and accept the request in the second window. Open the chat to call or send a photo.
6. Press Ctrl+C in the server window to stop it.

The ZIP includes the runtime packages. Node.js 24.12 or newer must be installed. Local mode binds to the loopback interface and uses a local mail drop. Other devices need an HTTPS deployment. Never expose the development server directly to the internet.

## Start from a clean Git checkout

Run these commands in the project folder with Node.js and npm installed.

```sh
npm ci --ignore-scripts
npm start
```

The browser uses native JavaScript modules, HTML, CSS, Canvas, WebRTC, MediaRecorder and WebSockets. The single Node process serves the app and handles sessions, uploads, signaling, database queries and expiration. There is no frontend compilation step. The backend uses Node SQLite and faye-websocket. Playwright is a development dependency.

## Using Blink

- Select the camera or a filter. Tap the shutter for a photo or hold to record a clip. Select the gallery icon to import media. The editor supports captions, drawing, stickers and optional native face detection. Edited videos export in real time. Keep the editor open.
- Choose **Send to** for one or more chats, **My story** for a 24-hour post or **Save to vault** for a private copy. Timed media has a single recipient opening. A person who can see it can still copy it.
- Select a chat name to change its wallpaper or the lifetime of future messages. A saved message remains available until everyone unsaves it or the sender deletes it. The menu beside a message time opens reactions, reply, save, edit, report and delete as applicable.
- Use **New chat** to select two to five friends and name a group. Groups support up to six members. Calls use a peer mesh with adaptive browser encoding and a per-peer bitrate limit. Start a voice or video call from a chat. Camera, screen sharing and picture-in-picture depend on the device.
- A streak counts consecutive UTC days on which both friends sent a message. Profiles show milestones, privacy settings and blocked accounts.
- Presence and partial username search start off. An exact username is searchable. Suggested friends are opt-in mutual connections. Location is a one-time approximate text share, rounded to 0.1 degrees and set to expire after 15 minutes. There is no background location tracking.
- Removing a friend removes the private chat for both people. Blocking also leaves shared groups. Leaving a group removes your own messages there. Account deletion is permanent.
- Notifications require permission and an open browser session. Direct calls and chats are between friends. Group members may include friends of the group creator.

## Local data and email

The server creates its schema on startup in **data/blink.sqlite**. Media bytes use AES-256-GCM and the development key is in **data/media.key**. Keep the entire data folder private. The host can access stored messages and decrypt media. This is not end-to-end encrypted storage.

Local sign-up allows immediate access. Verification and recovery links are written to private files ending in **.mail** under **data** for local testing. Open the newest matching file and use its single-use link within 30 minutes. Anyone with access to that folder may be able to reset a local account. Production requires email verification and uses Resend. No real emails are sent by the default local configuration.

The application checks the current session and room or story permissions on each protected download. Expired content is filtered on reads and a cleanup task runs every 30 seconds. Unattached staged uploads are retained for up to one hour. Copies still referenced by a vault, group picture, post or message remain available according to that reference. Browser buffers, copies on other devices, moderation exports and backups are outside the expiration mechanism.

## Deployment

The included **Dockerfile** and **railway.json** target one persistent Node service. To host on Railway, use the private Git repository as the source, add a persistent volume mounted at **/data** writable by the container's node user, generate an HTTPS domain and configure the values below as service variables. The route **/health** returns JSON. Keep the origin and WebSocket endpoint on the same host. Set the public URL without a trailing slash.

| Setting | Value |
| --- | --- |
| NODE_ENV | production |
| PUBLIC_URL | Exact public HTTPS origin |
| DATA_DIR | /data |
| PORT | Use the platform port or 4380 |
| MEDIA_BUDGET_MB | Shared upload budget in MB. Use 160 on a 500 MB trial volume to leave space for SQLite and its journal. |
| MEDIA_KEY | A secret, persistent 32-byte key encoded as 64 hex characters |
| RESEND_API_KEY | A restricted sending credential from the mail provider |
| MAIL_FROM | Address on a verified sending domain |
| STUN_URL | STUN URI for the real relay service |
| TURN_URLS | Comma-separated TURN and TURN-over-TLS URIs with ports and transports |
| TURN_SECRET | Shared authentication secret for a TURN REST compatible relay |
| RELAY_ONLY | true by default in production |
| TRUST_PROXY | Keep false unless the ingress replaces untrusted forwarding headers |

Generate the media key once with a secure secret generator. Back it up separately from the database. Losing or replacing it prevents decryption of existing media. Never commit secrets, development mail, sessions or personal files.

### Optional managed providers

For a new, empty production database, Firebase Authentication can replace Resend and local password hashes. Create a dedicated Firebase project on the Spark plan, enable Email/Password Authentication, register a web app, and add its Web API key as **FIREBASE_API_KEY** on Railway. Do not enable anonymous or passwordless authentication. Add your Blink hostname to Authentication → Settings → Authorized domains. Configure the email verification and password reset templates to use Blink's HTTPS origin as the custom action URL; the app handles Firebase's verification and password reset action codes. If using the default Firebase-hosted action page instead, sign in again after verification. Managed-auth sessions expire after one hour. An existing database with local-password accounts requires a separate migration; do not turn this on for such a database without migrating accounts. Keep the existing Resend configuration for legacy deployments.

For a managed call relay, Cloudflare Realtime TURN can replace **STUN_URL**, **TURN_URLS**, and **TURN_SECRET**. Create a dedicated TURN key and use **CF_TURN_KEY_ID** and **CF_TURN_KEY_SECRET** in the server environment. Blink requests short-lived credentials for authenticated users, caches them for one hour, and does not send the provider key to a browser. Check current pricing and account limits before activating; don't enable paid overages without the owner's authorization. The original HMAC relay remains supported.

With either choice, do not launch until an actual signup, verification link, password reset, and relay-only call are verified on the deployed site. Run `node tests/managed-providers.js` for mocked provider-contract regression tests. These tests do not call real providers or establish real email delivery or relay connectivity.

For calls between networks, provision an authenticated TURN service with time-limited credential support, UDP and TCP/TLS endpoints and its required relay ports. Match the service secret to TURN_SECRET. The server generates credentials valid for two hours. Use a separate relay host if the web host does not support UDP. Test over different networks with relay mode enabled before inviting people. A static file host cannot run this server.

## Moderation

Discover is opt-in. Submissions remain hidden until a moderator approves them. Review reports and posts with the operator console from a private shell on the server.

```sh
npm run moderate -- list
npm run moderate -- review STORY_ID
npm run moderate -- approve STORY_ID
npm run moderate -- reject STORY_ID
npm run moderate -- resolve REPORT_ID
npm run moderate -- suspend USERNAME
npm run moderate -- restore USERNAME
```

Review exports decrypted media to the private data folder. Remove the exported copy after review. Review new content in a restricted environment. The app does basic type, container and dimension checks and limits uploads to 24 MB each and 512 MB per account. It does not provide a malware scanner or automated content moderation.

## Verification and deployment limits

See **TESTING.md** for measured results and outstanding work. This build is intended for local evaluation and a controlled pilot. It has no distributed session or signaling layer, background push service, independent security audit, large-scale load validation or managed backup service. Provision backups and restoration drills, abuse monitoring, moderation coverage, age and privacy review and stronger media scanning before opening registration to the public.
