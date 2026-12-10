# Warmly API, implemented routes

Base path: `/api`. JSON requests require `Content-Type: application/json`. Signed-in browser requests use the HTTP-only `warmly_session` cookie. Mutating cross-origin requests are checked against `ALLOWED_ORIGIN`. Responses return JSON unless they return a private photo.

| Method | Route | Actor | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | Service status and mode |
| GET | `/demo/actors` | Public in demo mode | List fictional demo roles |
| POST | `/demo/login` | Public in demo mode | Enter as one fictional actor; sets session cookie |
| POST | `/admin/bootstrap` | Bootstrap secret, first use | Create first admin and invitation |
| POST | `/admin/recover` | Bootstrap secret | Reissue one admin invitation |
| POST | `/auth/redeem` | Invitation holder | Create a session |
| GET | `/auth/me` | Signed in | Current identity |
| POST | `/auth/logout` | Signed in | Revoke session |
| GET | `/notifications` | Signed in | Own notifications |
| POST | `/notifications/:id/read` | Recipient | Mark notification read |
| POST | `/admin/organizations` | Admin | Create donor, anchor, or volunteer group |
| POST | `/admin/organizations/:id/approve` | Admin | Approve organization |
| POST | `/admin/users` | Admin | Create user and one-time invitation |
| POST | `/admin/invitations` | Admin | Reinvite an active user |
| PUT | `/admin/routes` | Admin | Set a sourced zone-to-zone time estimate |
| PUT | `/anchors/profile` | Anchor | Set capacity, cut-off, exclusions, dietary support |
| PUT | `/volunteers/profile` | Volunteer | Set availability, capacity, zone, reciprocal partner |
| POST | `/listings` | Donor | Create a draft batch |
| GET | `/listings` | Signed in | List visible batches |
| GET | `/listings/:id` | Participant | Batch detail |
| PATCH | `/listings/:id` | Creating donor | Correct a draft after a blocked publication |
| POST | `/listings/:id/publish` | Creating donor | Safety evaluation and anchor offer |
| POST | `/listings/:id/match` | Admin or coordinator | Retry an unoffered eligible batch |
| POST | `/listings/:id/photos` | Creating donor | Add private JPEG, PNG, or WebP to draft |
| GET | `/listings/:id/photos` | Participant | List private photos on a visible batch |
| GET | `/photos/:id` | Participant | Read a private photo |
| GET | `/offers` | Anchor or volunteer | Own pending offers |
| POST | `/offers/:id/accept` | Offer recipient | Accept if valid |
| POST | `/offers/:id/decline` | Offer recipient | Decline and attempt next match |
| POST | `/listings/:id/pickup/donor` | Donor | Confirm handover |
| POST | `/listings/:id/pickup/volunteer` | Assigned volunteer | Confirm handover |
| POST | `/listings/:id/receipt` | Assigned anchor | Record quantity and handling |
| POST | `/listings/:id/stop` | Assigned volunteer or coordinator | Record a safe stop or incident |
| GET | `/listings/:id/log` | Participant | Chronological Safety Log |

The scheduled Worker task checks expired offers every minute, tries a different eligible candidate, and closes overdue listings.

## Key request examples

Create draft:

```json
{
  "batchReference": "HOTEL-2026-12-07-01",
  "title": "30 portions of rice and curry",
  "menuSource": "Kitchen menu and recipe",
  "portions": 30,
  "estimatedKg": 12,
  "offHeatAt": "2026-12-07T15:15:00.000Z",
  "heldMode": "hot",
  "measuredC": 65,
  "previouslyServed": false,
  "allergens": ["milk"],
  "dietary": ["halal"],
  "dietarySource": "Confirmed kitchen recipe",
  "pickupZone": "kollupitiya-hotel",
  "pickupNote": "Back gate"
}
```

Receive:

```json
{
  "receivedPortions": 30,
  "handlingMode": "chilled",
  "notes": "Stored according to the reviewed handling policy"
}
```

The example is synthetic. The demo policy is illustrative; do not use the values as production food safety guidance. Error responses have `{"error":{"code":"...","message":"..."}}`.
