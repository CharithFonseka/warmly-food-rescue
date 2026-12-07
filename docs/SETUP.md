# Backend setup and credentials

For the fictional judge demo, use [DEMO.md](DEMO.md). It needs no Cloudflare account or secret. The steps below are for the Cloudflare Worker development and deployment path.

## Prerequisites

- Node.js 24 or later and npm.
- A Cloudflare account for hosted deployment.
- Wrangler, installed through `npm install` at the repository root.

Never commit `.dev.vars`, API tokens, SMS credentials, invitation tokens, or production data. Do not send those values in chat.

## Local setup

1. Run `npm install` from the repository root.
2. In `apps/api`, copy `.dev.vars.example` to `.dev.vars`.
3. Generate a random bootstrap secret locally with:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

4. Put that value after `BOOTSTRAP_TOKEN=` in `apps/api/.dev.vars`.
5. From the repository root, run `npm run db:local -w @warmly/api`, then `npm run dev:api`.
6. Open `http://localhost:8787/api/health`. It should return `ok: true`.

The first administrator is created once through `POST /api/admin/bootstrap`, with the secret in the `X-Warmly-Bootstrap` header and `{"displayName":"Your name"}` as JSON. The response contains a one-time invitation token. Redeem it through `POST /api/auth/redeem` with `{"token":"..."}`; the API sets an HTTP-only session cookie. Keep the administrator ID and bootstrap secret in a secure password manager. `POST /api/admin/recover` can issue a new one-time invitation for that administrator if all sessions expire.

The administrator then creates and approves organizations, invites users, configures route estimates, and lets anchors and volunteers set their profiles. The demo policy is illustrative only.

## Cloudflare resources and secrets

1. In `apps/api`, run `npx wrangler login`. This opens Cloudflare's sign-in flow on your computer; do not share a password or API token with the team chat.
2. Run `npx wrangler d1 create warmly-db`. Copy the returned database ID into `apps/api/wrangler.jsonc` in place of the all-zero local placeholder ID. Do this before applying remote migrations or deploying.
3. Enable R2 in the Cloudflare dashboard if required, then run `npx wrangler r2 bucket create warmly-photos`. Cloudflare may require a billing checkout even while usage stays within its free allowance.
4. Run `npm run db:remote -w @warmly/api` to apply the migrations to the remote D1 database.
5. In `apps/api`, run `npx wrangler secret put BOOTSTRAP_TOKEN` and enter a different long random value for the hosted environment.
6. Set `ALLOWED_ORIGIN` to the exact future web-app origin in `wrangler.jsonc`. Use HTTPS for the deployed app.
7. Run `npm run deploy:api` from the repository root. Confirm `/api/health` and the bootstrap flow before inviting anyone.

The future web app must reach this API through the same site (for example, a reverse proxy under `/api` or subdomains on a domain you control). The current `SameSite=Lax` cookie will not authenticate a frontend hosted on an unrelated domain. `ALLOWED_ORIGIN` grants CORS access; it does not override browser cookie rules.

For a real pilot, use a **separate Cloudflare environment and D1 database** from the judge demo. Do not copy demo records into it. A pilot policy must be approved and entered after local food-safety review; the migrations deliberately contain no approved pilot policy.

## Credentials needed later

| Item | When | Where to enter |
| --- | --- | --- |
| Cloudflare login | Create D1/R2 and deploy | `npx wrangler login` on your own computer |
| D1 database ID | Configure the Worker binding | `apps/api/wrangler.jsonc`; the ID is configuration, not a password |
| Bootstrap secret | Create or recover the administrator | Local `.dev.vars`; hosted `wrangler secret put BOOTSTRAP_TOKEN` |
| SMS provider key and webhook secret | Only when live SMS is implemented | Cloudflare Worker secrets; never the frontend |
| Optional map or photo-AI keys | Only when those integrations are implemented | Cloudflare Worker secrets; never the frontend |

The local sandbox used to prepare this repository could run the tests but could not reach the npm registry. Install and deploy from a machine with network access.
