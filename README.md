# Warmly Food Rescue

Warmly coordinates verified donors, community receiving organizations, and volunteer teams so untouched cooked surplus can be offered, collected, and recorded within a reviewed food-handling policy. The current implementation includes a **fictional-data judge demo** and the backend foundation for that system. It is not approved for live food operations.

## Repository layout

```text
warmly-food-rescue/
├── apps/
│   ├── api/
│   │   ├── migrations/        D1 schema and illustrative demo policy
│   │   ├── src/               Worker API, auth, safety, matching, workflow
│   │   ├── tests/             SQL-backed domain and journey tests
│   │   ├── .dev.vars.example  Local secret template
│   │   └── wrangler.jsonc     Cloudflare bindings and scheduled expiry
│   └── web/
│       ├── public/assets/     Figma food photo and icons
│       └── src/               React judge demo
├── packages/
│   └── shared/src/            Future shared API contracts
├── docs/
│   ├── SRS.md                 Working requirements draft
│   ├── API.md                 Implemented API routes
│   ├── DEMO.md                Demo runbook and scripted journey
│   └── SETUP.md               Local and Cloudflare setup
└── package.json
```

## Implemented backend

- Administrator bootstrap, one-time invitations, sessions, and role checks.
- Organization approval, anchor capacity, volunteer partner and availability, route estimates.
- Donor draft creation, duplicate-batch protection, rule-based publication block, and an illustrative demo policy.
- Explainable anchor and paired-volunteer matching with hard constraints before ranking.
- Expiring offers and scheduled re-offer attempts.
- Two-sided pickup confirmation, anchor receipt, discrepancy handling, stop route, and audit log.
- Private R2 photo upload and download with size, type, and signature checks.
- In-app notification records.
- Demo-only role entry, fictional organizations and route estimates, and a local SQLite server for credential-free judging.

## Run the demo

Install dependencies with `npm install`. In two terminals at the repository root, run:

```sh
npm run dev:demo
npm run dev:web
```

Open `http://127.0.0.1:5173`. Start as Dilan, create a fictional rescue, then switch to Mrs. Perera, Sachini, Dilan, and Mrs. Perera to finish the handover. The local demo saves its data under ignored `apps/api/.data/`; it does not require Cloudflare credentials. See the [demo runbook](docs/DEMO.md).

## Current limits

The React app is a functional **fictional-data demo**. Real SMS delivery and inbound replies, provider-backed route estimates, reviewed translations, photo AI, evaluator isolation, and an approved live-pilot food safety policy are still to be implemented. Do not switch to `APP_MODE=pilot` or use real food handovers until those requirements and a qualified local review are complete. The Safety Log records submitted and observed actions; it is not a food safety certificate.

See [setup](docs/SETUP.md), [API routes](docs/API.md), and the [SRS](docs/SRS.md).

## Checks

```sh
npm run check
npm test
npm run build:web
```

The API tests use Node 24's built-in SQLite implementation. The web tests drive the donor, anchor, volunteer, and receipt screens against that API, and cover blocked draft recovery and a safe stop. They do not need a running Cloudflare account or external credentials.
