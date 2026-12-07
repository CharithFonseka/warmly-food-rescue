import { first, id, nowIso, run } from './db.js';

const COOKIE_NAME = 'warmly_session';
const SESSION_DAYS = 7;

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashToken(token) {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function cookieValue(request) {
  const cookie = request.headers.get('cookie') ?? '';
  const match = cookie.match(new RegExp('(?:^|;\\s*)' + COOKIE_NAME + '=([^;]+)'));
  return match?.[1] ?? null;
}

export async function currentUser(request, env) {
  const token = cookieValue(request);
  if (!token) return null;
  const tokenHash = await hashToken(token);
  return first(env.DB, `
    SELECT u.id, u.organization_id, u.role, u.display_name, u.locale, u.status,
           o.kind AS organization_kind, o.status AS organization_status, s.id AS session_id
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN organizations o ON o.id = u.organization_id
    WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      AND u.status = 'active'
  `, tokenHash, nowIso());
}

export async function createInvitation(db, userId, hours = 24) {
  const token = randomToken();
  const at = nowIso();
  const expiresAt = new Date(Date.now() + hours * 3_600_000).toISOString();
  await run(db,
    'INSERT INTO invitations (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    id(), userId, await hashToken(token), expiresAt, at
  );
  return { token, expiresAt };
}

export async function redeemInvitation(db, token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
  const at = nowIso();
  const record = await first(db, `
    SELECT i.id AS invitation_id, i.user_id, u.status, o.status AS organization_status
    FROM invitations i JOIN users u ON u.id = i.user_id
    LEFT JOIN organizations o ON o.id = u.organization_id
    WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > ?
  `, await hashToken(token), at);
  if (!record || record.status !== 'active' || (record.organization_status && record.organization_status !== 'approved')) return null;
  const result = await run(db,
    'UPDATE invitations SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?',
    at, record.invitation_id, at
  );
  if (result.meta?.changes !== 1) return null;
  return createSessionForUser(db, record.user_id);
}

export async function createSessionForUser(db, userId) {
  const sessionToken = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  await run(db,
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    id(), userId, await hashToken(sessionToken), expiresAt, nowIso()
  );
  return { sessionToken, expiresAt };
}

export async function revokeSession(db, sessionId) {
  await run(db, 'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', nowIso(), sessionId);
}

export function sessionCookie(token, request, maxAge = SESSION_DAYS * 86_400) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(request) {
  return sessionCookie('', request, 0);
}

export function requireRole(user, roles) {
  if (!user) throw Object.assign(new Error('Sign in required.'), { status: 401, code: 'UNAUTHENTICATED' });
  if (!roles.includes(user.role)) throw Object.assign(new Error('Permission denied.'), { status: 403, code: 'FORBIDDEN' });
  if (user.organization_id && user.organization_status !== 'approved' && user.role !== 'admin') {
    throw Object.assign(new Error('Organization is not approved.'), { status: 403, code: 'ORGANIZATION_INACTIVE' });
  }
  return user;
}

export function bootstrapTokenMatches(supplied, expected) {
  if (typeof supplied !== 'string' || typeof expected !== 'string' || expected.length < 32) return false;
  const a = new TextEncoder().encode(supplied);
  const b = new TextEncoder().encode(expected);
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) difference |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return difference === 0;
}
