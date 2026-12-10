import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { processDueOffers } from '../src/workflow.js';
import { addUser, call, createTestDb, future, past } from './helpers.js';

async function setup() {
  const DB = createTestDb();
  const now = past(1);
  const organizations = [
    ['hotel', 'donor', 'Kollupitiya Hotel', 'hotel'],
    ['home', 'anchor', 'Sarana Elders Home', 'home'],
    ['squad', 'volunteer_group', 'Tuesday Night Squad', 'volzone'],
    ['other', 'donor', 'Other Hotel', 'otherzone']
  ];
  for (const [id, kind, name, zone] of organizations) {
    DB.sqlite.prepare(
      "INSERT INTO organizations (id, kind, name, status, zone, created_at) VALUES (?, ?, ?, 'approved', ?, ?)"
    ).run(id, kind, name, zone, now);
  }
  const tokens = {
    admin: 'a'.repeat(64),
    donor: 'b'.repeat(64),
    anchor: 'c'.repeat(64),
    volunteer: 'd'.repeat(64),
    partner: 'e'.repeat(64),
    outsider: 'f'.repeat(64)
  };
  await addUser(DB, { id: 'admin', role: 'admin', token: tokens.admin });
  await addUser(DB, { id: 'donor', organizationId: 'hotel', role: 'donor', token: tokens.donor });
  await addUser(DB, { id: 'anchor', organizationId: 'home', role: 'anchor', token: tokens.anchor });
  await addUser(DB, { id: 'volunteer', organizationId: 'squad', role: 'volunteer', token: tokens.volunteer });
  await addUser(DB, { id: 'partner', organizationId: 'squad', role: 'volunteer', token: tokens.partner });
  await addUser(DB, { id: 'outsider', organizationId: 'other', role: 'donor', token: tokens.outsider });
  DB.sqlite.prepare(`
    INSERT INTO anchor_profiles (organization_id, max_portions, free_portions, cold_storage, receives_until,
      allergens_excluded_json, dietary_supported_json, updated_at)
    VALUES ('home', 50, 50, 1, ?, '[]', '["halal"]', ?)
  `).run(future(100), now);
  for (const [id, partnerId] of [['volunteer', 'partner'], ['partner', 'volunteer']]) {
    DB.sqlite.prepare(`
      INSERT INTO volunteer_profiles (user_id, available_until, max_kg, zone, partner_user_id,
        night_cutoff, active, completed_this_week, acceptance_rate, updated_at)
      VALUES (?, ?, 20, 'volzone', ?, ?, 1, 0, 0.9, ?)
    `).run(id, future(100), partnerId, future(100), now);
  }
  for (const [from, to, minutes] of [['hotel', 'home', 20], ['volzone', 'hotel', 5]]) {
    DB.sqlite.prepare(
      "INSERT INTO route_estimates (from_zone, to_zone, minutes, source, updated_at) VALUES (?, ?, ?, 'test fixture', ?)"
    ).run(from, to, minutes, now);
  }
  return { DB, tokens, env: { DB, APP_MODE: 'demo', ALLOWED_ORIGIN: 'http://localhost:5173' } };
}

function listingBody(offHeatAt = past(5), heldMode = 'hot') {
  return {
    batchReference: `batch-${crypto.randomUUID()}`,
    title: '30 portions of rice and curry',
    menuSource: 'Kitchen menu 2026-12-07',
    portions: 30,
    estimatedKg: 12,
    offHeatAt,
    heldMode,
    measuredC: heldMode === 'hot' ? 65 : null,
    previouslyServed: false,
    allergens: ['milk'],
    dietary: ['halal'],
    dietarySource: 'Confirmed kitchen recipe',
    pickupZone: 'hotel',
    pickupNote: 'Back gate'
  };
}

test('complete donor to anchor journey is persisted and audited', async () => {
  const { DB, tokens, env } = await setup();
  const created = await call(worker, env, 'POST', '/api/listings', tokens.donor, listingBody());
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const listingId = created.body.listingId;

  const published = await call(worker, env, 'POST', `/api/listings/${listingId}/publish`, tokens.donor);
  assert.equal(published.status, 200, JSON.stringify(published.body));
  assert.equal(published.body.status, 'anchor_offered');

  const hidden = await call(worker, env, 'GET', `/api/listings/${listingId}`, tokens.outsider);
  assert.equal(hidden.status, 403);

  const anchorOffers = await call(worker, env, 'GET', '/api/offers', tokens.anchor);
  assert.equal(anchorOffers.body.offers.length, 1);
  const acceptedAnchor = await call(worker, env, 'POST', `/api/offers/${anchorOffers.body.offers[0].id}/accept`, tokens.anchor);
  assert.equal(acceptedAnchor.status, 200, JSON.stringify(acceptedAnchor.body));
  assert.equal(acceptedAnchor.body.status, 'volunteer_offered');

  const volunteerOffers = await call(worker, env, 'GET', '/api/offers', tokens.volunteer);
  assert.equal(volunteerOffers.body.offers.length, 1);
  const acceptedVolunteer = await call(worker, env, 'POST', `/api/offers/${volunteerOffers.body.offers[0].id}/accept`, tokens.volunteer);
  assert.equal(acceptedVolunteer.status, 200, JSON.stringify(acceptedVolunteer.body));
  assert.equal(acceptedVolunteer.body.status, 'pickup_pending');

  const donorPickup = await call(worker, env, 'POST', `/api/listings/${listingId}/pickup/donor`, tokens.donor);
  assert.equal(donorPickup.body.status, 'pickup_pending');
  const volunteerPickup = await call(worker, env, 'POST', `/api/listings/${listingId}/pickup/volunteer`, tokens.volunteer);
  assert.equal(volunteerPickup.body.status, 'in_transit');

  const received = await call(worker, env, 'POST', `/api/listings/${listingId}/receipt`, tokens.anchor, {
    receivedPortions: 30, handlingMode: 'served', notes: 'Served at the home'
  });
  assert.equal(received.status, 200, JSON.stringify(received.body));
  assert.equal(received.body.status, 'closed');

  const log = await call(worker, env, 'GET', `/api/listings/${listingId}/log`, tokens.donor);
  assert.equal(log.status, 200);
  assert.equal(log.body.status, 'closed');
  assert.ok(log.body.events.some((event) => event.type === 'anchor.received'));
  assert.equal(log.body.handover.received_portions, 30);
  DB.sqlite.close();
});

test('expired ambient food is blocked before any matching offer', async () => {
  const { DB, tokens, env } = await setup();
  const created = await call(worker, env, 'POST', '/api/listings', tokens.donor, listingBody(past(150), 'ambient'));
  assert.equal(created.status, 201);
  const published = await call(worker, env, 'POST', `/api/listings/${created.body.listingId}/publish`, tokens.donor);
  assert.equal(published.status, 422);
  assert.equal(published.body.error.code, 'WINDOW_CLOSED');
  const count = DB.sqlite.prepare('SELECT COUNT(*) AS count FROM offers').get();
  assert.equal(count.count, 0);
  DB.sqlite.close();
});

test('an expired anchor offer is not sent to the same anchor again', async () => {
  const { DB, tokens, env } = await setup();
  DB.sqlite.prepare(
    "INSERT INTO organizations (id, kind, name, status, zone, created_at) VALUES ('backup', 'anchor', 'Backup Kitchen', 'approved', 'backupzone', ?)"
  ).run(past(1));
  DB.sqlite.prepare(`
    INSERT INTO anchor_profiles (organization_id, max_portions, free_portions, cold_storage, receives_until,
      allergens_excluded_json, dietary_supported_json, updated_at)
    VALUES ('backup', 50, 50, 1, ?, '[]', '["halal"]', ?)
  `).run(future(100), past(1));
  DB.sqlite.prepare(
    "INSERT INTO route_estimates (from_zone, to_zone, minutes, source, updated_at) VALUES ('hotel', 'backupzone', 25, 'test fixture', ?)"
  ).run(past(1));
  const created = await call(worker, env, 'POST', '/api/listings', tokens.donor, listingBody());
  await call(worker, env, 'POST', `/api/listings/${created.body.listingId}/publish`, tokens.donor);
  const original = DB.sqlite.prepare("SELECT * FROM offers WHERE status = 'pending'").get();
  assert.equal(original.target_organization_id, 'home');
  DB.sqlite.prepare('UPDATE offers SET expires_at = ? WHERE id = ?').run(past(1), original.id);
  await processDueOffers(DB);
  const replacement = DB.sqlite.prepare("SELECT * FROM offers WHERE status = 'pending'").get();
  assert.equal(replacement.target_organization_id, 'backup');
  DB.sqlite.close();
});

test('donor must attest and cannot list the same batch twice', async () => {
  const { DB, tokens, env } = await setup();
  const body = listingBody();
  const first = await call(worker, env, 'POST', '/api/listings', tokens.donor, body);
  assert.equal(first.status, 201);
  const duplicate = await call(worker, env, 'POST', '/api/listings', tokens.donor, body);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'DUPLICATE_BATCH');
  const missingAttestation = await call(worker, env, 'POST', '/api/listings', tokens.donor, {
    ...listingBody(), previouslyServed: undefined
  });
  assert.equal(missingAttestation.body.error.code, 'ATTESTATION_REQUIRED');
  DB.sqlite.close();
});

test('donor can correct a blocked draft and publish without duplicating its batch', async () => {
  const { DB, tokens, env } = await setup();
  const body = listingBody(past(150), 'ambient');
  const created = await call(worker, env, 'POST', '/api/listings', tokens.donor, body);
  assert.equal(created.status, 201);
  const listingId = created.body.listingId;
  const blocked = await call(worker, env, 'POST', `/api/listings/${listingId}/publish`, tokens.donor);
  assert.equal(blocked.body.error.code, 'WINDOW_CLOSED');
  const outsider = await call(worker, env, 'PATCH', `/api/listings/${listingId}`, tokens.outsider, {
    ...body, offHeatAt: past(5), heldMode: 'hot', measuredC: 65
  });
  assert.equal(outsider.status, 403);
  const corrected = await call(worker, env, 'PATCH', `/api/listings/${listingId}`, tokens.donor, {
    ...body, offHeatAt: past(5), heldMode: 'hot', measuredC: 65
  });
  assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
  const published = await call(worker, env, 'POST', `/api/listings/${listingId}/publish`, tokens.donor);
  assert.equal(published.body.status, 'anchor_offered');
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS total FROM listings').get().total, 1);
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS total FROM audit_events WHERE type = ?').get('listing.updated').total, 1);
  DB.sqlite.close();
});

test('photo metadata stays visible only to rescue participants', async () => {
  const { DB, tokens, env } = await setup();
  const created = await call(worker, env, 'POST', '/api/listings', tokens.donor, listingBody());
  assert.equal(created.status, 201);
  const listingId = created.body.listingId;
  DB.sqlite.prepare(`
    INSERT INTO photos (id, listing_id, object_key, mime_type, size_bytes, uploaded_by, created_at)
    VALUES (?, ?, ?, 'image/png', 256, 'donor', ?)
  `).run('demo-photo', listingId, `${listingId}/demo-photo`, past(1));
  const donor = await call(worker, env, 'GET', `/api/listings/${listingId}/photos`, tokens.donor);
  assert.equal(donor.body.photos[0].id, 'demo-photo');
  const outsider = await call(worker, env, 'GET', `/api/listings/${listingId}/photos`, tokens.outsider);
  assert.equal(outsider.status, 403);
  DB.sqlite.close();
});
