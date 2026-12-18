#!/usr/bin/env node
// Move the Mailchimp audience into Neon. Dry run unless --write.
//
//   node db/import-mailchimp.mjs <export dir or CSV files...> (--welcomed recipients.csv | --flag-since 2026-12-17) [--write]
//
// - Reads Mailchimp's audience export CSVs (unzip the export first). Keep the
//   export outside this repo: the repo is public. db/imports/ is git-ignored.
// - Keeps each person's original signup time and source, and their unsubscribed or
//   cleaned status, so nobody who opted out is emailed again.
// - Sends no email and does not touch Brevo. Imported people are pushed to the Brevo
//   list later with the admin page's Resync button, which never adds them to the
//   welcome list (see email/brevo/README.md).
// - Flags confirmed people with no welcome email on record (review_note). Give either
//   --welcomed: a CSV with an "Email Address" column of everyone who DID get a welcome,
//   or --flag-since: flag everyone who joined on or after that date.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { csvRecords, statusFromFileName, toSubscriber, mergeRows, flagMissingWelcome, summarize, UPSERT_SQL, upsertParams } from './mailchimp.mjs';
import { normalizeEmail } from '../netlify/functions/lib/subscribers.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : null; };
const write = args.includes('--write'); if (write) args.splice(args.indexOf('--write'), 1);
const welcomedFile = opt('--welcomed');
const flagSince = opt('--flag-since');

if (!args.length || (!welcomedFile && !flagSince)) {
  console.error('Usage: node db/import-mailchimp.mjs <export dir or CSVs> (--welcomed recipients.csv | --flag-since YYYY-MM-DD) [--write]');
  process.exit(1);
}

const files = args.flatMap(p => statSync(p).isDirectory() ? readdirSync(p).filter(f => f.endsWith('.csv')).map(f => join(p, f)) : [p]);
const rows = [];
for (const f of files) {
  const st = statusFromFileName(f);
  if (st === null) { console.log('skip', f); continue; }
  const recs = csvRecords(readFileSync(f, 'utf8'));
  const got = recs.map(r => toSubscriber(r, st)).filter(Boolean);
  console.log(`read ${f}: ${got.length} of ${recs.length} rows${st ? ` as ${st}` : ''}`);
  rows.push(...got);
}

const welcomed = welcomedFile
  ? new Set(csvRecords(readFileSync(welcomedFile, 'utf8')).map(r => normalizeEmail(r['Email Address'] ?? r.Email ?? r.email)).filter(Boolean))
  : null;
const final = flagMissingWelcome(mergeRows(rows), { welcomed, flagSince });

console.log('summary', JSON.stringify(summarize(final)));
for (const r of final.filter(r => r.review_note)) console.log('  review:', r.email, '-', r.review_note);

if (!write) { console.log('Dry run. Nothing written. Add --write to import.'); process.exit(0); }
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is not set.'); process.exit(1); }
const { createDb } = await import('../netlify/functions/lib/db.mjs');
const db = createDb(process.env.DATABASE_URL);
let inserted = 0, updated = 0;
for (const r of final) {
  const [res] = await db.query(UPSERT_SQL, upsertParams(r));
  if (!res) continue; // erased row: left alone
  res.inserted ? inserted++ : updated++;
}
const counts = await db.query(`SELECT status, count(*)::int AS n FROM subscribers WHERE imported_from = 'mailchimp' OR imported_at IS NOT NULL GROUP BY status`);
console.log(`written: ${inserted} new, ${updated} merged with existing rows`);
console.log('in Neon now (rows touched by an import):', JSON.stringify(Object.fromEntries(counts.map(c => [c.status, c.n]))));
