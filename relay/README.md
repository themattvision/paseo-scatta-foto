# Upload relay (optional)

The Paseo plugin [Instant Photo & Video Uploader](https://github.com/themattvision/paseo-scatta-foto) works without this. Install the relay only if you want uploads from your phone to continue while you use another app.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/themattvision/paseo-scatta-foto/tree/main/relay)

1. In Paseo open Settings, Plugins, then the settings of Instant Photo & Video Uploader, and copy your key.
2. Press the button above, sign in to Cloudflare, connect GitHub, paste the key as `RELAY_SECRET` and leave Cloudflare Access off. The free plan is enough.
3. Copy the address Cloudflare shows, it ends in `workers.dev`, and paste it in the plugin settings.

Your phone encrypts each file before it leaves, and the key to open it goes only to your computer over the Paseo connection. The relay holds unreadable pieces, usually for a few seconds. Your computer deletes them as soon as it has them, and anything left behind deletes itself within 12 hours.

From a terminal: `npm install`, `npx wrangler deploy`, then `npx wrangler secret put RELAY_SECRET`.

To check a running relay: `RELAY=https://your-relay.workers.dev RELAY_SECRET=your-key node test.mjs`
