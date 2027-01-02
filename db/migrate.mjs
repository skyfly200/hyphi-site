#!/usr/bin/env node
// Apply db/migrations/*.sql in name order, once each, inside a transaction per file.
// Usage: DATABASE_URL=postgres://... node db/migrate.mjs   (or npm run db:migrate)
// Uses Neon's HTTP SQL endpoint through netlify/functions/lib/db.mjs, so it needs
// no npm packages. Pass --dry-run to list what would run.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createDb, splitSql } from '../netlify/functions/lib/db.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'migrations');
const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set.'); process.exit(1); }
const db = createDb(url);

await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
const done = new Set((await db.query('SELECT name FROM schema_migrations')).map(r => r.name));
const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();

for (const f of files) {
  if (done.has(f)) continue;
  if (process.argv.includes('--dry-run')) { console.log('would apply', f); continue; }
  const sql = readFileSync(join(dir, f), 'utf8');
  // Neon's HTTP endpoint runs one statement per query, so the file is split on
  // statement boundaries and the parts run as one transaction.
  await db.transaction([...splitSql(sql).map(q => [q, []]), ['INSERT INTO schema_migrations (name) VALUES ($1)', [f]]]);
  console.log('applied', f);
}
console.log('migrations up to date');

