# Warmly Software Requirements Specification

**Version:** 0.1 working draft
**Date:** 7 December 2026
**Product:** Warmly, Colombo surplus cooked food rescue
**Status:** Proposed requirements. Decisions in Section 2 must be resolved before production approval.

## 1. Purpose and scope

Warmly coordinates the transfer of untouched cooked surplus from approved hotels or event kitchens to approved community food service organizations in Colombo. It gives donors, volunteer transport teams, and receiving organizations a shared, time-aware workflow and an auditable handover record. An isolated, fictional-data demo shall be available for evaluators. A live pilot shall use verified organizations, real accounts, real records, and an approved food safety policy.

The product shall not support household food listings, open public claiming, recipient accounts, paid delivery, cash rewards, or ranking individual recipients. A Safety Log records declarations and observed events; it does not certify food safety or provide legal protection.

This SRS describes the intended full web application. Each requirement has a launch priority: **P0** is required for a live pilot, **P1** improves reliability or reach, and **P2** is an optional later capability. The Round 2 demo may use simulated SMS, images, and sample matching data, but must label those simulations.

### 1.1 Actors

| Actor | Responsibility |
| --- | --- |
| Donor staff | Create and confirm listings; prepare and hand over food; view outcomes. |
| Donor manager | Manage donor staff, menus, organization settings, and records. |
| Volunteer | Set availability, review offers, complete paired pickup and delivery. |
| Volunteer coordinator | Approve volunteers, resolve failed matches, and assign permitted overrides. |
| Anchor staff | Maintain capacity and dietary constraints; accept, receive, and log handling. |
| Anchor manager | Manage anchor staff and receiving policies. |
| Platform administrator | Verify organizations, configure reviewed rules, investigate incidents, and audit changes. |
| Community member | Receives information through an anchor's existing channels; has no Warmly account or profile. |
| External provider | Optional SMS, maps, and photo-assistance services. |

### 1.2 Core journey

Approved donor creates a draft → confirms food and safety details → system checks eligibility → system offers a suitable anchor and volunteer team → both accept → donor and volunteer confirm pickup → anchor confirms receipt and handling → donor sees the completed Safety Log and optional impact message. Expiry, cancellation, failed pickup, failed delivery, no connectivity, and unsafe conditions have explicit stop or recovery paths.

## 2. Decisions and validation gates

| ID | Decision or dependency | Working assumption |
| --- | --- | --- |
| D-01 | Is the first release a real pilot, a judge demo, or both? | Both, with logically separate data and access. |
| D-02 | Which local authority or qualified reviewer approves food safety thresholds and handling steps? | No production listing may be published until a reviewed policy version is approved. |
| D-03 | Which organizations will pilot, and who verifies them? | Platform administrator verifies each donor, anchor, and volunteer before live access. |
| D-04 | Which SMS provider supports Sinhala, Tamil, English, inbound replies, and delivery receipts? | Provider interface is specified; demo simulates messages until contracted. |
| D-05 | Is actual photo recognition required at launch? | Menu-assisted suggestions and manual confirmation launch first; model integration is optional. |
| D-06 | What is the retention period for photos, logs, phone numbers, and incident records? | Administrator defines a documented schedule before pilot; no indefinite retention. |
| D-07 | Who pays for any SMS, storage overages, domain, and support? | Free tiers may host an initial pilot, but operational integrations have a cost owner. |

## 3. Functional requirements

The system **shall** satisfy every P0 requirement before a live pilot. Acceptance examples in Section 8 are mandatory tests, not substitutes for implementation details.

### 3.1 Identity, organizations, and permissions

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-001 | P0 | Allow authorized users to sign in, sign out, reset credentials, and revoke active sessions. |
| FR-002 | P0 | Enforce role and organization membership on every API request; a user shall access only permitted listings and records. |
| FR-003 | P0 | Allow administrators to create, review, approve, suspend, and reactivate donor, anchor, and volunteer organizations or groups. |
| FR-004 | P0 | Allow organization managers to invite, remove, and assign roles to their own staff, subject to administrator policy. |
| FR-005 | P0 | Record identity, time, and reason for administrator actions and material overrides. |
| FR-006 | P0 | Provide a separate evaluator demo with fictional identities, resettable scenario data, and no access to pilot data. |
| FR-007 | P1 | Support account recovery without exposing whether a phone number or email belongs to an account. |

### 3.2 Donor listing and safety intake

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-008 | P0 | Let donor staff create, edit, save, and discard a draft before publication. |
| FR-009 | P0 | Capture donor kitchen, pickup point, food name, menu reference, batch, portions, packaging, preparation date, and off-heat or off-cold time. |
| FR-010 | P0 | Capture whether food was previously served or exposed, how it was held, observed or measured temperatures when required by the approved policy, and the person attesting. |
| FR-011 | P0 | Capture ingredients or allergens from a donor-confirmed menu or recipe source; never infer allergen absence from a photo. |
| FR-012 | P0 | Capture dietary claims such as halal or vegetarian as explicit donor attestations with an evidence source; do not derive them from images. |
| FR-013 | P0 | Permit photos of food and packaging, validate file type and size, and restrict access to participants in that rescue and authorized administrators. |
| FR-014 | P0 | Show elapsed time and the applicable deadline calculated from server time and the active policy version, including the time already used before listing. |
| FR-015 | P0 | Prevent publication when required fields are missing, the batch is ineligible, or a hard safety rule fails; show the specific reason and next safe action. |
| FR-016 | P0 | Require donor confirmation of suggested dish names, portion counts, dietary tags, and allergens before publication. |
| FR-017 | P0 | Recalculate eligibility after any material edit; revoke or re-evaluate pending offers when food, quantity, time, or safety data changes. |
| FR-018 | P0 | Prevent a donor from publishing the same batch twice; flag likely duplicate photos or listings for human review. |
| FR-019 | P1 | Generate menu-assisted draft fields and mark each field as suggested, donor-entered, or verified. |
| FR-020 | P2 | Use an optional photo model for portion or dish suggestions only; show confidence, allow correction, and record model version. |

### 3.3 Anchor readiness and acceptance

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-021 | P0 | Allow approved anchors to set service hours, receiving cut-off, maximum portions, storage capacity, dietary restrictions, and receiving location. |
| FR-022 | P0 | Exclude an anchor that cannot accept the food, quantity, allergen profile, or predicted arrival before its cut-off. |
| FR-023 | P0 | Send one time-bound offer to an eligible anchor or an approved ordered set according to the configured matching policy. |
| FR-024 | P0 | Allow anchor staff to accept or decline an offer, stating a reason when declining. |
| FR-025 | P0 | Prevent capacity from being reserved by more than one active rescue beyond the anchor's configured limit. |
| FR-026 | P0 | Let an anchor withdraw before pickup; trigger re-matching or safe closure and notify affected parties. |
| FR-027 | P1 | Let an anchor publish an optional community notice in approved language without identifying food recipients. |

### 3.4 Volunteer availability, matching, and offers

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-028 | P0 | Let volunteers set availability windows, travel mode, capacity, service zone, night cut-off, and whether they have an approved partner. |
| FR-029 | P0 | Apply hard constraints before ranking: current availability, capacity, eligible route, anchor deadline, food deadline, and approved night-pickup policy. |
| FR-030 | P0 | Estimate pickup and delivery times, calculate remaining time at each checkpoint, and reject any route that cannot meet the approved policy with its configured buffer. |
| FR-031 | P0 | Rank eligible candidates using a versioned, explainable score; retain the input snapshot and reason for selection or exclusion. |
| FR-032 | P0 | Present a volunteer offer with food, quantity, allergen summary, pickup and drop-off, estimated detour, deadline, partner, and a plain-language “why offered” explanation. |
| FR-033 | P0 | Let volunteers accept or decline before a displayed expiry; expired offers cannot be accepted. |
| FR-034 | P0 | Reserve a rescue for one active transport team at a time, using atomic server-side state changes to prevent double assignment. |
| FR-035 | P0 | On no response, cancellation, or missed checkpoint, retry according to a bounded policy; notify a coordinator and donor when no safe match remains. |
| FR-036 | P0 | Allow coordinator override only among candidates that pass all hard safety and feasibility constraints; record the reason. |
| FR-037 | P1 | Limit repeated offers and account for recent accepted work so one volunteer is not routinely burdened. |
| FR-038 | P1 | Allow early, tentative event slots without implying that food has been prepared or guaranteed. |

### 3.5 Pickup, transport, receipt, and outcome

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-039 | P0 | Show pickup instructions and a checklist for batch identity, packaging, labels, observed condition, and policy-required temperature evidence. |
| FR-040 | P0 | Require donor and volunteer to confirm the same handover, with separate identities and server timestamps. |
| FR-041 | P0 | Let either party report a failed check, refuse pickup without penalty, and close or escalate the rescue according to policy. |
| FR-042 | P0 | Show current deadline and next required action during transport; warn when a predicted arrival is no longer feasible. |
| FR-043 | P0 | Let volunteers report delay, breakdown, cancellation, or loss of connectivity; provide safe stop instructions and coordinator contact. |
| FR-044 | P0 | Require anchor confirmation of arrival, received quantity, packaging condition, and any discrepancy. |
| FR-045 | P0 | Record the anchor's decision to serve, chill, or reject, plus policy-required evidence and timestamps. |
| FR-046 | P0 | Block a completed-safe status if required handover or anchor evidence is absent; allow an unresolved or incident status instead. |
| FR-047 | P0 | Generate a chronological Safety Log showing declarations, confirmations, edits, warnings, outcomes, and the applicable policy version. |
| FR-048 | P0 | Let donor and anchor view or export records they are authorized to see; redact volunteer personal details where not needed. |
| FR-049 | P1 | Let an anchor submit an optional outcome message without recipient names, photos, or identifying details. |
| FR-050 | P1 | Provide an administrator incident workflow for investigation, correction notes, and record preservation. |

### 3.6 Notifications, low connectivity, and language

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-051 | P0 | Deliver in-app notifications for offer, acceptance, expiry, cancellation, pickup, arrival, rejection, and closure. |
| FR-052 | P0 | Store notification delivery and acknowledgment states separately from the rescue state. |
| FR-053 | P0 | Provide Sinhala, Tamil, and English UI strings for safety-critical instructions, consent, alerts, and statuses. |
| FR-054 | P0 | Never use automatic translation of safety-critical text in a live workflow; use reviewed fixed translations tied to a text version. |
| FR-055 | P0 | When offline, clearly show the last synchronized state and queue eligible non-critical actions with a local timestamp. |
| FR-056 | P0 | On reconnection, revalidate queued actions against server state and deadline before committing them; do not silently accept an expired or unsafe action. |
| FR-057 | P0 | Provide a phone-call or coordinator fallback when an urgent action cannot be synchronized. |
| FR-058 | P0 | Send transactional SMS through an approved provider, with consent, opt-out handling, delivery status, retry limits, and spend limits. |
| FR-059 | P0 | Support validated inbound SMS responses for eligible offer or receipt steps; reject ambiguous, duplicate, late, or unrecognized replies and provide a clear response. |
| FR-060 | P1 | Provide a print or SMS-friendly notice that an anchor can share without collecting recipient identities. |

### 3.7 Missions, reporting, and administration

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-061 | P0 | Count only policy-compliant, confirmed handovers toward squad missions; never use food weight, road speed, or recipient counts as reward inputs. |
| FR-062 | P0 | Treat a timely, correctly recorded safety stop or early cancellation according to the published mission rules, without pressuring volunteers to finish unsafe trips. |
| FR-063 | P0 | Display squad progress and scoring rules; do not rank individual recipients or create recipient accounts. |
| FR-064 | P1 | Award a Trusted Kitchen indicator only from complete, anchor-confirmed safety records; revoke it if records are invalidated under published rules. |
| FR-065 | P0 | Provide administrator views of active rescues, missed deadlines, failed offers, incidents, and provider failures. |
| FR-066 | P0 | Let administrators configure only reviewed, versioned matching and safety parameters; preserve previous versions for audit. |
| FR-067 | P0 | Export operational KPIs with definitions, periods, denominators, and a separation between pilot observations and demo sample data. |
| FR-068 | P0 | Provide account and organization data export and deletion workflows subject to documented retention and incident-preservation rules. |
| FR-069 | P1 | Show donor, anchor, and volunteer managers their own aggregate activity without exposing recipient or other organizations' personal data. |

## 4. Business rules

| ID | Rule |
| --- | --- |
| BR-001 | Only approved food-producing organizations may publish live listings. |
| BR-002 | A live listing is one identifiable batch of untouched cooked surplus; previously served food and household leftovers are excluded. |
| BR-003 | A donor must attest to batch identity, source, preparation and holding details, allergen source, and accuracy of the submitted data. |
| BR-004 | Food safety eligibility is evaluated using a versioned policy approved for the pilot location and food type. A demo policy must be marked as illustrative. |
| BR-005 | Safety decisions are deterministic and take precedence over any ranking or model output. |
| BR-006 | Missing or conflicting mandatory safety data blocks publication or triggers manual review; it never defaults to “safe.” |
| BR-007 | Editing time, holding, quantity, allergens, or dietary claims after publication invalidates dependent matches until re-evaluated. |
| BR-008 | The deadline uses server time and a recorded source time; client clock changes cannot extend it. |
| BR-009 | An expired or failed batch cannot be reopened by changing its original time; correction requires a documented administrator review. |
| BR-010 | Allergy and dietary compatibility are hard constraints. Unknown means unknown, not absent. |
| BR-011 | Anchor storage and intake capacity cannot be over-reserved by concurrent offers. |
| BR-012 | Transport and receiving estimates must include a configurable safety buffer. |
| BR-013 | Offers expire at the earlier of their offer timer or the point at which the route no longer meets the approved deadline. |
| BR-014 | Only one transport team may hold an active confirmed assignment for a batch. |
| BR-015 | Night transport follows the approved pairing, availability, and personal cut-off policy. |
| BR-016 | A coordinator may choose a different eligible candidate but may not override an ineligible food or route decision. |
| BR-017 | Refusal after a failed check, early cancellation, and safe stop do not create a punitive individual score. |
| BR-018 | Pickup requires separate donor and volunteer confirmations; one tap cannot impersonate both. |
| BR-019 | Anchor receipt is separate from pickup and records quantity discrepancies. |
| BR-020 | “Completed safe handover” requires all policy-required declarations and confirmations. Otherwise the record remains incomplete, rejected, or incident-marked. |
| BR-021 | Safety Logs are evidence of recorded actions and shall not claim certification, guaranteed safety, or legal immunity. |
| BR-022 | Photos and recipient information shall not be used in public leaderboards or impact stories. |
| BR-023 | No recipient account, identity, eligibility score, or history is collected. |
| BR-024 | Gamification rewards verified safe participation and mentoring, not volume, speed, distance, cash value, or receiving food. |
| BR-025 | Demo data and outcomes must be visibly labelled fictional and excluded from pilot KPI calculations. |
| BR-026 | Failed SMS delivery does not imply acceptance; an offer remains pending until a validated response or explicit coordinator action. |
| BR-027 | Duplicate, replayed, or out-of-order actions do not create a second handover or change a closed rescue. |
| BR-028 | Localized safety text must be reviewed and versioned before use in a live pilot. |

## 5. Non-functional requirements

| ID | Category | Verifiable requirement |
| --- | --- | --- |
| NFR-001 | Availability | Target 99.5% monthly availability for pilot web and API services, excluding announced maintenance; show a fallback contact path during outages. |
| NFR-002 | Performance | On a representative budget Android device over a throttled 4G connection, the core screen shall become usable within 5 seconds for 90% of measured visits after the initial deployment load. |
| NFR-003 | API performance | For ordinary read/write requests excluding external providers, 95% shall complete within 2 seconds under the agreed pilot load. |
| NFR-004 | Resilience | A lost connection shall not erase an already saved draft; after reconnection the user sees whether each queued action committed or failed. |
| NFR-005 | Consistency | Safety, assignment, and handover state changes shall be atomic and idempotent. |
| NFR-006 | Accessibility | Core tasks shall meet WCAG 2.2 AA criteria, verified with automated checks plus keyboard, screen reader, text enlargement, and manual testing. |
| NFR-007 | Touch use | Primary actions shall have touch targets and spacing suitable for one-handed use on a 360 px wide viewport. |
| NFR-008 | Localization | Sinhala, Tamil, and English layouts shall be tested for text expansion, font support, and correct reading order; every safety-critical message has a reviewed translation. |
| NFR-009 | Privacy | Collect only data needed for the rescue, access control, safety record, or incident response; never create recipient profiles. |
| NFR-010 | Transport security | All traffic shall use HTTPS; credentials and provider secrets shall never be sent to or embedded in the browser bundle. |
| NFR-011 | Storage security | Store passwords only through a vetted authentication library and strong password hashing; encrypt or otherwise protect sensitive stored data using platform controls. |
| NFR-012 | Authorization | Server-side tests shall demonstrate that cross-organization reads and writes are denied. |
| NFR-013 | Auditability | Material events shall include actor, timestamp, prior and new state, source, and policy version in an append-only audit record. |
| NFR-014 | Observability | Record errors, provider failures, delayed jobs, and unmatched rescues with alerts to an operator; logs must omit unnecessary personal data. |
| NFR-015 | Backup | Export or back up operational data on a documented schedule and test restoration before the pilot. |
| NFR-016 | Retention | Apply a documented retention and deletion schedule for each data category; keep only records required for operations, incidents, or law. |
| NFR-017 | Abuse control | Rate-limit sign-in, listing creation, uploads, and SMS-triggering actions; provide an administrator suspension path. |
| NFR-018 | Maintainability | Keep safety policy, matching policy, SMS provider, and photo-assistance provider behind separate interfaces with versioned tests. |
| NFR-019 | Testability | Use deterministic fixtures for every success, failure, expiry, duplicate, and offline state; demo reset shall restore a known start state. |
| NFR-020 | Portability | The app shall work in current mobile Chrome, Safari, and Edge, with a browser fallback for unsupported PWA capabilities. |
| NFR-021 | Cost control | Provider usage and free-tier consumption shall be monitored; SMS and storage shall have explicit spending limits or administrative approval. |
| NFR-022 | Data integrity | Reject invalid times, impossible quantities, malformed phone numbers, unauthorized edits, and stale state transitions with actionable errors. |
| NFR-023 | Safety usability | A stop, reject, or uncertain state shall use text as well as color and never be hidden by a reward prompt. |
| NFR-024 | Release control | Production deployments shall require passing tests, migration verification, and a rollback path; demo and pilot configurations remain isolated. |
| NFR-025 | Time handling | Store authoritative event times in UTC and display local times with an explicit Sri Lanka time-zone label where deadlines are shown. |

## 6. Data model and state

### 6.1 Main entities

Organization, User, Membership, VolunteerAvailability, AnchorCapacity, MenuItem, FoodBatch, BatchPhoto, SafetyDeclaration, Listing, PolicyVersion, MatchCandidate, Offer, Assignment, HandoverCheck, TransportEvent, Receipt, HandlingRecord, Incident, Notification, Mission, MissionEvent, AuditEvent, and ConsentRecord.

Each entity shall have a stable ID, creation and update timestamps, owning organization where applicable, and an explicit retention category. Photos are stored separately from relational data. Recipient names and identities are not entities.

### 6.2 Listing states

Draft → PendingReview or Eligible → Matching → Offered → Assigned → PickupPending → InTransit → Received → HandlingRecorded → Closed. Alternative terminal states: RejectedUnsafe, Expired, Cancelled, FailedPickup, FailedDelivery, and Incident. A closed or terminal state is immutable except for a separately logged correction or incident annotation.

### 6.3 State invariants

An offer exists only for an eligible listing and eligible candidate. Assignment requires valid acceptance before expiry. Pickup requires two distinct confirmations. Receipt requires an assigned transport and a recorded arrival, unless an administrator documents an exception. Closure as a successful rescue requires receipt and policy-required handling evidence. Every transition checks the current policy version, current state, actor role, and server time.

## 7. Interfaces and deployment

The browser app communicates with a versioned HTTPS API. The API owns authentication, authorization, policy evaluation, matching, state changes, notification dispatch, exports, and audit records. D1 stores relational data; R2 stores private images. A provider adapter handles SMS send, inbound reply validation, and delivery receipts. Maps may supply route estimates, but a provider outage must not silently produce a “safe to proceed” result. Optional photo assistance produces editable suggestions only.

The recommended initial deployment is React, TypeScript, and Vite on Cloudflare Workers Static Assets, with a Workers API, D1, and R2. Free-tier allowances make a small demo or pilot possible; they are usage limits, not an assurance that live SMS, AI inference, or sustained operations cost nothing. The pilot requires a named operator, provider accounts, monitored quotas, backup ownership, and incident contacts.

## 8. Minimum acceptance scenarios

| ID | Scenario | Required outcome |
| --- | --- | --- |
| AT-01 | Donor creates a complete eligible batch | One listing is published with correct deadline, policy version, and audit record. |
| AT-02 | Donor omits holding details or enters an ineligible batch | Publication is blocked with a specific reason; no offer is created. |
| AT-03 | Two anchors differ in allergen fit or receiving capacity | Only eligible anchors are considered; exclusions are visible in administrator explanation. |
| AT-04 | Two volunteers accept the same offer concurrently | Exactly one assignment succeeds; the other receives an accurate expired or taken state. |
| AT-05 | Volunteer cancels before pickup | Assignment is released once; matching retries only while a safe route remains. |
| AT-06 | Pickup packaging check fails | Rescue cannot advance to in-transit; refusal and reason are recorded without penalty. |
| AT-07 | Network drops at pickup and deadline passes before sync | Queued action is rejected on reconnection; the app does not silently mark pickup complete. |
| AT-08 | Anchor confirms receipt and approved handling | Safety Log shows distinct donor, volunteer, and anchor actions with correct times. |
| AT-09 | Anchor reports a quantity discrepancy | Incident or discrepancy state remains visible; donor record is not silently rewritten. |
| AT-10 | User changes UI language | Safety instructions and errors appear in the selected reviewed language without clipping. |
| AT-11 | Unauthorized user requests another organization's record | API denies it and creates a security-relevant log entry. |
| AT-12 | Evaluator resets the demo | Fictional scenario returns to its initial state; pilot records remain unchanged. |
| AT-13 | SMS provider fails or sends a duplicate callback | Offer state remains correct and notifications are retried only within policy limits. |
| AT-14 | Successful handover and safe stop are recorded | Mission rules apply as published; neither kilograms nor road speed affects rewards. |

## 9. Verification and rollout

The team shall run unit tests for policy and ranking functions, integration tests for state transitions and authorization, end-to-end tests for AT-01 through AT-14, and manual tests on a budget Android phone. Usability research shall include a normal journey and an exception journey with real participants, recording tasks, outcomes, errors, and design changes. Pilot readiness additionally requires food safety review, verified partners, SMS contract and consent wording, security review, backup restoration, and an incident procedure.

Round 2 submission evidence shall use fictional or anonymized data and disclose all simulated functions. The separately required competition deliverables remain the short technical report, working prototype link, and demo video.

## 10. Source basis

- Team Pixora, *Warmly: NEXUS 2026 UI/UX Round 1 Proposal*, pages 1–9. Source supplied by the project team.
- NEXUS 2026, *Round 2 Brief*, pages 2–9. Source supplied by the project team.
- World Health Organization, *Five Keys to Safer Food*: https://www.who.int/docs/default-source/food-safety/five-keys-to-safer-food-poster/5keys-en.pdf
- Sri Lanka Food Hygiene Regulations: https://eohfs.health.gov.lk/food/images/pdf/regulations/food_hygiene_regulations_2011_en.pdf
- Cloudflare React deployment guide: https://developers.cloudflare.com/workers/framework-guides/web-apps/react/
- Cloudflare D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/

## 11. Change control

The team shall resolve D-01 through D-07, review this draft with donor, volunteer, anchor, and food safety representatives, then baseline version 1.0. Every requirement change after baseline shall identify its owner, rationale, affected business rules, tests, data fields, UI screens, and migration impact.
