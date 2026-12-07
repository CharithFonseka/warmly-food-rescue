import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { readFile, writeFile, unlink, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './index.js';
import { processDueOffers } from './workflow.js';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));
const dataRoot = join(apiRoot, '.data');
const photoRoot = join(dataRoot, 'photos');
mkdirSync(dataRoot, { recursive: true });
const sqlite = new DatabaseSync(join(dataRoot, 'demo.sqlite'));
sqlite.exec('PRAGMA foreign_keys = ON');
sqlite.exec('CREATE TABLE IF NOT EXISTS demo_schema_migrations (name TEXT PRIMARY KEY)');
for (const name of ['0001_init.sql', '0002_demo_policy.sql', '0003_anchor_reservations.sql']) {
  const applied = sqlite.prepare('SELECT 1 FROM demo_schema_migrations WHERE name = ?').get(name);
  if (!applied) {
    sqlite.exec(readFileSync(join(apiRoot, 'migrations', name), 'utf8'));
    sqlite.prepare('INSERT INTO demo_schema_migrations (name) VALUES (?)').run(name);
    process.stdout.write(`Applied ${name}\n`);
  }
}

const DB = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    return {
      bind(...params) {
        return {
          async first() { return statement.get(...params) ?? null; },
          async all() { return { results: statement.all(...params) }; },
          async run() { return { meta: { changes: Number(statement.run(...params).changes) } }; }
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

function photoPath(key) {
  if (!/^[a-f0-9-]+\/[a-f0-9-]+$/.test(key)) throw new Error('Invalid demo photo key.');
  return join(photoRoot, ...key.split('/'));
}

const PHOTOS = {
  async put(key, bytes) {
    const path = photoPath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, Buffer.from(bytes));
  },
  async get(key) {
    const path = photoPath(key);
    if (!existsSync(path)) return null;
    return { body: await readFile(path) };
  },
  async delete(key) { await unlink(photoPath(key)).catch(() => {}); }
};

const env = { DB, PHOTOS, APP_MODE: 'demo', ALLOWED_ORIGIN: 'http://127.0.0.1:5173' };
const server = createServer(async (incoming, outgoing) => {
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of incoming) {
      bytes += chunk.length;
      if (bytes > 6_000_000) {
        outgoing.writeHead(413, { 'content-type': 'application/json' });
        outgoing.end(JSON.stringify({ error: { code: 'BODY_TOO_LARGE', message: 'Request is too large.' } }));
        return;
      }
      chunks.push(chunk);
    }
    const method = incoming.method ?? 'GET';
    const request = new Request(`http://localhost:8787${incoming.url ?? '/'}`, {
      method,
      headers: incoming.headers,
      body: ['GET', 'HEAD'].includes(method) ? undefined : Buffer.concat(chunks)
    });
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error('Local demo request failed', error);
    outgoing.writeHead(500, { 'content-type': 'application/json' });
    outgoing.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Local demo server failed.' } }));
  }
});

server.listen(8787, '127.0.0.1', () => {
  process.stdout.write('Warmly fictional demo API: http://127.0.0.1:8787/api/health\n');
});
const expiryTimer = setInterval(() => {
  processDueOffers(DB).catch((error) => console.error('Demo expiry check failed', error));
}, 30_000);
process.on('SIGINT', () => {
  clearInterval(expiryTimer);
  server.close(() => { sqlite.close(); process.exit(0); });
});
