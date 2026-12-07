export async function first(db, sql, ...params) {
  return db.prepare(sql).bind(...params).first();
}

export async function all(db, sql, ...params) {
  const result = await db.prepare(sql).bind(...params).all();
  return result.results ?? [];
}

export async function run(db, sql, ...params) {
  return db.prepare(sql).bind(...params).run();
}

export function id() {
  return crypto.randomUUID();
}

export function nowIso() {
  return new Date().toISOString();
}

export async function audit(db, event) {
  await run(
    db,
    'INSERT INTO audit_events (id, listing_id, actor_user_id, type, from_status, to_status, data_json, policy_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id(),
    event.listingId ?? null,
    event.actorId ?? null,
    event.type,
    event.from ?? null,
    event.to ?? null,
    JSON.stringify(event.data ?? {}),
    event.policyId ?? null,
    event.at ?? nowIso()
  );
}

export function parseArray(value) {
  try {
    const result = JSON.parse(value || '[]');
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}
