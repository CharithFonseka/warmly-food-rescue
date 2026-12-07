import { first, nowIso, run } from './db.js';
import { ApiError } from './http.js';

export const DEMO_ACTORS = [
  { key: 'donor', id: 'demo-dilan', name: 'Dilan', role: 'donor', organization: 'Kollupitiya Hotel' },
  { key: 'anchor', id: 'demo-perera', name: 'Mrs. Perera', role: 'anchor', organization: 'Sarana Elders’ Home' },
  { key: 'volunteer', id: 'demo-sachini', name: 'Sachini', role: 'volunteer', organization: 'Tuesday Night Squad' },
  { key: 'coordinator', id: 'demo-nimal', name: 'Nimal', role: 'coordinator', organization: 'Tuesday Night Squad' }
];

const organizations = [
  ['demo-hotel', 'donor', 'Kollupitiya Hotel', 'hotel'],
  ['demo-home', 'anchor', 'Sarana Elders’ Home', 'home'],
  ['demo-squad', 'volunteer_group', 'Tuesday Night Squad', 'squad']
];

const users = [
  ['demo-dilan', 'demo-hotel', 'donor', 'Dilan'],
  ['demo-perera', 'demo-home', 'anchor', 'Mrs. Perera'],
  ['demo-sachini', 'demo-squad', 'volunteer', 'Sachini'],
  ['demo-ishara', 'demo-squad', 'volunteer', 'Ishara'],
  ['demo-nimal', 'demo-squad', 'coordinator', 'Nimal']
];

export async function ensureDemoActors(db, mode) {
  if (mode !== 'demo') throw new ApiError(404, 'NOT_FOUND', 'Demo access is disabled.');
  const at = nowIso();
  const until = new Date(Date.now() + 8 * 3_600_000).toISOString();
  for (const [id, kind, name, zone] of organizations) {
    await run(db, `
      INSERT OR IGNORE INTO organizations (id, kind, name, status, zone, created_at)
      VALUES (?, ?, ?, 'approved', ?, ?)
    `, id, kind, name, zone, at);
  }
  for (const [id, organizationId, role, name] of users) {
    await run(db, `
      INSERT OR IGNORE INTO users (id, organization_id, role, display_name, locale, status, created_at)
      VALUES (?, ?, ?, ?, 'en', 'active', ?)
    `, id, organizationId, role, name, at);
  }
  await run(db, `
    INSERT INTO anchor_profiles (organization_id, max_portions, free_portions, cold_storage, receives_until,
      allergens_excluded_json, dietary_supported_json, updated_at)
    VALUES ('demo-home', 200, 200, 1, ?, '[]', '["halal","vegetarian"]', ?)
    ON CONFLICT(organization_id) DO UPDATE SET receives_until=excluded.receives_until, updated_at=excluded.updated_at
  `, until, at);
  for (const [userId, partnerId, acceptanceRate] of [
    ['demo-sachini', 'demo-ishara', 0.95], ['demo-ishara', 'demo-sachini', 0.8]
  ]) {
    await run(db, `
      INSERT INTO volunteer_profiles (user_id, available_until, max_kg, zone, partner_user_id, night_cutoff,
        active, acceptance_rate, updated_at)
      VALUES (?, ?, 50, 'squad', ?, ?, 1, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET available_until=excluded.available_until,
        night_cutoff=excluded.night_cutoff, active=1, updated_at=excluded.updated_at
    `, userId, until, partnerId, until, acceptanceRate, at);
  }
  for (const [from, to, minutes] of [['hotel', 'home', 20], ['squad', 'hotel', 5]]) {
    await run(db, `
      INSERT INTO route_estimates (from_zone, to_zone, minutes, source, updated_at)
      VALUES (?, ?, ?, 'Fictional demo estimate', ?)
      ON CONFLICT(from_zone, to_zone) DO UPDATE SET minutes=excluded.minutes,
        source=excluded.source, updated_at=excluded.updated_at
    `, from, to, minutes, at);
  }
}

export async function demoActor(db, key) {
  const actor = DEMO_ACTORS.find((item) => item.key === key);
  if (!actor) throw new ApiError(400, 'INVALID_ACTOR', 'Choose a demo role.');
  const user = await first(db, 'SELECT id, role, display_name, organization_id FROM users WHERE id = ?', actor.id);
  if (!user) throw new ApiError(503, 'DEMO_UNAVAILABLE', 'Demo actor could not be prepared.');
  return user;
}
