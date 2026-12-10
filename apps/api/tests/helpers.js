import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { hashToken } from '../src/auth.js';

export function createTestDb(migrationDirectory = fileURLToPath(new URL('../migrations/', import.meta.url))) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['0001_init.sql', '0002_demo_policy.sql', '0003_anchor_reservations.sql']) {
    const migration = readFileSync(join(migrationDirectory, file), 'utf8');
    sqlite.exec(migration);
  }
  return {
    sqlite,
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...params) {
          return {
            async first() { return statement.get(...params) ?? null; },
            async all() { return { results: statement.all(...params) }; },
            async run() {
              const result = statement.run(...params);
              return { meta: { changes: Number(result.changes) } };
            }
          };
        }
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

export function future(minutes) {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

export function past(minutes) {
  return future(-minutes);
}

export async function addUser(db, { id, organizationId = null, role, token }) {
  db.sqlite.prepare(
    "INSERT INTO users (id, organization_id, role, display_name, locale, status, created_at) VALUES (?, ?, ?, ?, 'en', 'active', ?)"
  ).run(id, organizationId, role, id, past(1));
  const hash = await hashToken(token);
  db.sqlite.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(`session-${id}`, id, hash, future(1000), past(1));
}

export async function call(worker, env, method, path, token, body) {
  const headers = {};
  if (token) headers.cookie = `warmly_session=${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const request = new Request(`http://localhost:8787${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const response = await worker.fetch(request, env);
  return { status: response.status, body: await response.json(), headers: response.headers };
}
