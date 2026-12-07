import test from 'node:test';
import assert from 'node:assert/strict';
import { rankAnchors, rankVolunteerTeams } from '../src/matching.js';

test('anchor hard constraints beat route score', () => {
  const now = new Date();
  const listing = {
    portions: 30, allergens_json: '["milk"]', dietary_json: '["halal"]',
    pickup_zone: 'hotel', deadline_at: new Date(now.getTime() + 100 * 60_000).toISOString()
  };
  const profiles = [
    { organization_id: 'near', status: 'approved', free_portions: 40, allergens_excluded_json: '["milk"]', dietary_supported_json: '["halal"]', zone: 'near', receives_until: new Date(now.getTime() + 100 * 60_000).toISOString() },
    { organization_id: 'fit', status: 'approved', free_portions: 40, allergens_excluded_json: '[]', dietary_supported_json: '["halal"]', zone: 'fit', receives_until: new Date(now.getTime() + 100 * 60_000).toISOString() }
  ];
  const routes = [
    { from_zone: 'hotel', to_zone: 'near', minutes: 3 },
    { from_zone: 'hotel', to_zone: 'fit', minutes: 20 }
  ];
  const ranked = rankAnchors(listing, profiles, routes, { route_buffer_minutes: 10 }, now);
  assert.equal(ranked[0].organizationId, 'fit');
  assert.equal(ranked[0].eligible, true);
  assert.ok(ranked[1].reasons.includes('allergen conflict'));
});

test('volunteer route requires a reciprocal partner and time buffer', () => {
  const now = new Date();
  const cutoff = new Date(now.getTime() + 100 * 60_000).toISOString();
  const listing = { estimated_kg: 12, pickup_zone: 'hotel', anchor_zone: 'home', deadline_at: cutoff };
  const common = { status: 'active', active: 1, max_kg: 20, zone: 'volzone', available_until: cutoff, night_cutoff: cutoff, acceptance_rate: 0.8, completed_this_week: 0 };
  const profiles = [
    { ...common, user_id: 'a', partner_user_id: 'b' },
    { ...common, user_id: 'b', partner_user_id: 'a' },
    { ...common, user_id: 'solo', partner_user_id: null }
  ];
  const routes = [
    { from_zone: 'volzone', to_zone: 'hotel', minutes: 5 },
    { from_zone: 'hotel', to_zone: 'home', minutes: 20 }
  ];
  const ranked = rankVolunteerTeams(listing, profiles, routes, { route_buffer_minutes: 10 }, now);
  assert.equal(ranked[0].eligible, true);
  assert.equal(ranked.find((r) => r.userId === 'solo').eligible, false);
});
