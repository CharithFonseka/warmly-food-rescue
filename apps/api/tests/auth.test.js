import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { call, createTestDb } from './helpers.js';

test('bootstrap invitation is single use and creates a revocable session', async () => {
  const DB = createTestDb();
  const env = { DB, APP_MODE: 'demo', BOOTSTRAP_TOKEN: 'b'.repeat(64) };
  const bootstrap = await worker.fetch(new Request('http://localhost:8787/api/admin/bootstrap', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-warmly-bootstrap': env.BOOTSTRAP_TOKEN },
    body: JSON.stringify({ displayName: 'Pilot administrator' })
  }), env);
  assert.equal(bootstrap.status, 201);
  const { invitationToken, administratorId } = await bootstrap.json();
  assert.equal(invitationToken.length, 64);

  const redeemed = await call(worker, env, 'POST', '/api/auth/redeem', null, { token: invitationToken });
  assert.equal(redeemed.status, 200);
  const sessionToken = redeemed.headers.get('set-cookie').match(/warmly_session=([^;]+)/)?.[1];
  assert.ok(sessionToken);
  const secondTry = await call(worker, env, 'POST', '/api/auth/redeem', null, { token: invitationToken });
  assert.equal(secondTry.status, 401);

  const me = await call(worker, env, 'GET', '/api/auth/me', sessionToken);
  assert.equal(me.body.user.id, administratorId);
  const loggedOut = await call(worker, env, 'POST', '/api/auth/logout', sessionToken);
  assert.equal(loggedOut.status, 200);
  const afterLogout = await call(worker, env, 'GET', '/api/auth/me', sessionToken);
  assert.equal(afterLogout.status, 401);
  DB.sqlite.close();
});
