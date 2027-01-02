// Test transport: runs createDb() against a real local Postgres through the
// `pg` package, returning results in Neon's HTTP format (text values, array
// mode, fields with dataTypeID). Not a site dependency: set PG_MODULE to a
// path where `pg` is installed and TEST_DATABASE_URL to a scratch database.
// Without them, DB tests are skipped.
import { createDb, splitSql } from '../../netlify/functions/lib/db.mjs';
import { readdirSync, readFileSync } from 'node:fs';

export async function localDb() {
  const url = process.env.TEST_DATABASE_URL, mod = process.env.PG_MODULE;
  if (!url || !mod) return null;
  const pg = (await import(mod)).default;
  const raw = { getTypeParser: () => v => v };
  const client = new pg.Client({ connectionString: url, types: raw });
  await client.connect();
  const run = async ({ query, params }) => {
    const r = await client.query({ text: query, values: params, rowMode: 'array', types: raw });
    return { fields: r.fields.map(f => ({ name: f.name, dataTypeID: f.dataTypeID })), rows: r.rows, rowCount: r.rowCount };
  };
  const execute = async (body) => {
    if (!body.queries) return run(body);
    await client.query('BEGIN');
    try {
      const results = [];
      for (const q of body.queries) results.push(await run(q));
      await client.query('COMMIT');
      return { results };
    } catch (e) { await client.query('ROLLBACK'); throw Object.assign(new Error(e.message), { code: e.code, constraint: e.constraint }); }
  };
  const db = createDb('postgres://local/test', { execute: async (b) => {
    try { return await execute(b); } catch (e) { throw Object.assign(new Error(e.message), { code: e.code, constraint: e.constraint }); }
  } });
  const dir = new URL('../../db/migrations/', import.meta.url);
  db.reset = async () => {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      for (const q of splitSql(readFileSync(new URL(f, dir), 'utf8'))) await client.query(q);
    }
  };
  db.close = () => client.end();
  return db;
}
