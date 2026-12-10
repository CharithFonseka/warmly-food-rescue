# Warmly judge demo runbook

This demo uses fictional people, organizations, routes, and food. The yellow time window uses the illustrative `demo-policy-v1` rules. It must not be used to coordinate real food.

## Start locally

Prerequisite: Node.js 24 or newer and npm. From the repository root:

```sh
npm install
npm run dev:demo
```

In a second terminal at the same root:

```sh
npm run dev:web
```

Open `http://127.0.0.1:5173` in a browser on that computer. No Cloudflare, SMS, maps, or AI credentials are needed. The local server applies D1-compatible migrations to `apps/api/.data/demo.sqlite` and stores optional uploaded photos in `apps/api/.data/photos/`. The `.data` directory is ignored by Git.

If Windows Application Control blocks Cloudflare's `workerd.exe`, use `dev:demo` as above. `dev:api` is the separate Wrangler path for developers who can run Cloudflare's local runtime.

## One rescue, four roles

1. Select **Dilan · donor**. Review the prefilled fictional menu, portions, allergens, dietary source, off-heat time, and holding temperature. Check the confirmation box and select **Start the safe window**. The API blocks previously served food, missing temperature evidence, and expired windows.
2. Switch to **Mrs. Perera · anchor**. Read the offer and its matching reason; select **Accept for Sarana**.
3. Switch to **Sachini · volunteer**. Read the route and paired-squad explanation; select **Take it with Ishara**, then confirm collection.
4. Switch to **Dilan · donor** and confirm handover. The listing moves to `in_transit` only after both sides confirm.
5. Switch to **Mrs. Perera · anchor**. Select **Serve now** or **Chill for breakfast**, confirm the quantity and relevant checks, then record receipt.
6. Open **Safety Log** to see persisted server events and handover times. Use the browser's print dialog to save a PDF if needed.

To demonstrate a safety block, mark a new draft as previously served and submit it. Warmly keeps that batch as a draft, explains why publication was blocked, and lets the donor correct and retry it. To demonstrate an incident, choose **Stop safely** in Sachini's view and record a reason. The progress display then shows **Stopped for review** instead of a completed rescue.

The role switcher is a demo-only sign-in shortcut. It is enabled only when `APP_MODE=demo`. The demo API seeds fictional profiles and route estimates on first use. Creating another rescue gives a new batch reference and preserves earlier logs. The coordinator view can inspect recent rescues and retry safe matching when no offer is pending.

## What is simulated

- The pictured food, names, organizations, and route estimates are fictional. An optional donor photo replaces the sample food image for participants in that rescue.
- SMS replies, maps, photo recognition, and offline synchronization are not implemented in this demo.
- One local database is shared by browser sessions on the same machine. An externally hosted evaluator demo needs isolation before public use.
- The Safety Log records actions submitted to the API; it is not a certificate of food safety.

Run `npm run check`, `npm test`, and `npm run build:web` to validate the demo. The web tests drive the real Worker API with an in-memory SQL database, so they verify the role transitions without local network access.
