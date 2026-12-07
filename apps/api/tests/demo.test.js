import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { call, createTestDb, past } from './helpers.js';

function tokenFrom(response) {
  return response.headers.get('set-cookie')?.match(/warmly_session=([^;]+)/)?.[1];
}

test('fictional demo roles complete one persisted rescue without credentials', async () => {
  const DB = createTestDb();
  const env = { DB, APP_MODE: 'demo' };
  const actors = await call(worker, env, 'GET', '/api/demo/actors');
  assert.equal(actors.status, 200);
  assert.deepEqual(actors.body.actors.map((actor) => actor.key), ['donor', 'anchor', 'volunteer', 'coordinator']);

  async function enter(actor, previousToken = null) {
    const result = await call(worker, env, 'POST', '/api/demo/login', previousToken, { actor });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const token = tokenFrom(result);
    assert.ok(token);
    return token;
  }

  let token = await enter('donor');
  const created = await call(worker, env, 'POST', '/api/listings', token, {
    batchReference: `DEMO-${crypto.randomUUID()}`,
    title: 'Rice, dhal, chicken curry', menuSource: 'Fictional kitchen menu', portions: 30,
    estimatedKg: 12, offHeatAt: past(5), heldMode: 'hot', measuredC: 65,
    previouslyServed: false, allergens: ['milk'], dietary: ['halal'],
    dietarySource: 'Kitchen confirmed', pickupZone: 'hotel', pickupNote: 'Back gate'
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const listingId = created.body.listingId;
  const published = await call(worker, env, 'POST', `/api/listings/${listingId}/publish`, token);
  assert.equal(published.body.status, 'anchor_offered');

  token = await enter('anchor', token);
  const anchorOffers = await call(worker, env, 'GET', '/api/offers', token);
  assert.equal(anchorOffers.body.offers.length, 1);
  const anchorAccepted = await call(worker, env, 'POST', `/api/offers/${anchorOffers.body.offers[0].id}/accept`, token);
  assert.equal(anchorAccepted.body.status, 'volunteer_offered');

  token = await enter('volunteer', token);
  const volunteerOffers = await call(worker, env, 'GET', '/api/offers', token);
  assert.equal(volunteerOffers.body.offers.length, 1);
  const volunteerAccepted = await call(worker, env, 'POST', `/api/offers/${volunteerOffers.body.offers[0].id}/accept`, token);
  assert.equal(volunteerAccepted.body.status, 'pickup_pending');
  const volunteerPickup = await call(worker, env, 'POST', `/api/listings/${listingId}/pickup/volunteer`, token);
  assert.equal(volunteerPickup.body.status, 'pickup_pending');

  token = await enter('donor', token);
  const donorPickup = await call(worker, env, 'POST', `/api/listings/${listingId}/pickup/donor`, token);
  assert.equal(donorPickup.body.status, 'in_transit');

  token = await enter('anchor', token);
  const received = await call(worker, env, 'POST', `/api/listings/${listingId}/receipt`, token, {
    receivedPortions: 30, handlingMode: 'chilled', notes: 'Fictional demo receipt'
  });
  assert.equal(received.body.status, 'closed');
  const log = await call(worker, env, 'GET', `/api/listings/${listingId}/log`, token);
  assert.equal(log.body.status, 'closed');
  assert.ok(log.body.events.some((event) => event.type === 'anchor.received'));
  DB.sqlite.close();
});

test('demo login is unavailable outside demo mode', async () => {
  const DB = createTestDb();
  const env = { DB, APP_MODE: 'pilot' };
  const response = await call(worker, env, 'POST', '/api/demo/login', null, { actor: 'donor' });
  assert.equal(response.status, 404);
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS total FROM users').get().total, 0);
  DB.sqlite.close();
});
