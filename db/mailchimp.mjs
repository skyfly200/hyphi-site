// Mailchimp audience export -> rows for the subscribers table.
// Pure functions; db/import-mailchimp.mjs does the file reading and the writes.
//
// Mailchimp's audience export is a zip of CSV files, one per status:
//   subscribed_*.csv, unsubscribed_*.csv, cleaned_*.csv (nonsubscribed_* is skipped).
// Times in the export (OPTIN_TIME, CONFIRM_TIME, UNSUB_TIME, CLEAN_TIME) are read as UTC.
import { normalizeEmail } from '../netlify/functions/lib/subscribers.mjs';

/** RFC 4180 CSV parser (quoted fields, doubled quotes, CRLF, BOM). Returns arrays of strings. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row); }
  return rows;
}

/** CSV text -> objects keyed by header. */
export function csvRecords(text) {
  const [head, ...rest] = parseCsv(text);
  if (!head) return [];
  return rest.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

/** Which status a Mailchimp export file holds, from its name. null = skip the file. */
export function statusFromFileName(name) {
  const n = String(name).toLowerCase().split(/[\\/]/).pop();
  if (n.startsWith('nonsubscribed')) return null;
  if (n.startsWith('unsubscribed')) return 'unsubscribed';
  if (n.startsWith('cleaned')) return 'bounced';
  if (n.startsWith('subscribed')) return 'confirmed';
  return undefined; // unknown: decide per record
}

const pick = (rec, names) => {
  for (const n of names) {
    const k = Object.keys(rec).find(key => key.toLowerCase() === n.toLowerCase());
    if (k && rec[k]) return rec[k];
  }
  return null;
};

/** "2026-12-17 18:22:05" (UTC) -> ISO string, or null. */
export function mcTime(v) {
  if (!v) return null;
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  const d = new Date(m ? `${m[1]}T${m[2]}Z` : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * One export record -> subscriber row, or null when the address is not usable.
 * fileStatus comes from statusFromFileName; when unknown, UNSUB_TIME / CLEAN_TIME decide.
 */
export function toSubscriber(rec, fileStatus) {
  const email = normalizeEmail(pick(rec, ['Email Address', 'Email', 'EMAIL']));
  if (!email) return null;
  const unsubAt = mcTime(pick(rec, ['UNSUB_TIME']));
  const cleanAt = mcTime(pick(rec, ['CLEAN_TIME']));
  const status = fileStatus ?? (cleanAt ? 'bounced' : unsubAt ? 'unsubscribed' : 'confirmed');
  const optin = mcTime(pick(rec, ['OPTIN_TIME']));
  const confirmAt = mcTime(pick(rec, ['CONFIRM_TIME']));
  const signupAt = optin ?? confirmAt ?? mcTime(pick(rec, ['LAST_CHANGED']));
  return {
    email,
    status,
    signup_at: signupAt,
    confirmed_at: status === 'confirmed' || status === 'unsubscribed' ? (confirmAt ?? optin) : null,
    unsubscribed_at: status === 'unsubscribed' ? (unsubAt ?? mcTime(pick(rec, ['LAST_CHANGED']))) : null,
    source_detail: pick(rec, ['SOURCE', 'Source', 'Signup Source']) ?? 'mailchimp',
    consent_ip: pick(rec, ['OPTIN_IP', 'CONFIRM_IP']),
  };
}

/**
 * Mark confirmed people with no welcome email on record, for Skyler to decide.
 *   welcomed: Set of addresses that did get a welcome (e.g. the recipients of the
 *             welcome campaign, exported from Mailchimp), or null.
 *   flagSince: ISO date; confirmed people who joined on or after it are flagged. Used
 *             when there is no recipients list.
 * Opted-out people are never flagged: they get no welcome either way.
 */
export function flagMissingWelcome(rows, { welcomed = null, flagSince = null } = {}) {
  const since = flagSince ? new Date(flagSince).getTime() : null;
  return rows.map(r => {
    if (r.status !== 'confirmed') return { ...r, review_note: null };
    const missing = welcomed ? !welcomed.has(r.email)
      : since != null ? (r.signup_at != null && new Date(r.signup_at).getTime() >= since)
      : false;
    const day = r.signup_at ? r.signup_at.slice(0, 10) : 'an unknown date';
    return { ...r, review_note: missing ? `Joined in Mailchimp on ${day}; no welcome email on record. Send a catch-up welcome?` : null };
  });
}

/**
 * Merge records from several files: one row per address. An opt-out anywhere wins
 * (bounced over unsubscribed over confirmed); the earliest signup time is kept.
 */
export function mergeRows(rows) {
  const rank = { bounced: 3, unsubscribed: 2, confirmed: 1 };
  const out = new Map();
  for (const r of rows) {
    const cur = out.get(r.email);
    if (!cur) { out.set(r.email, r); continue; }
    const win = rank[r.status] > rank[cur.status] ? { ...r } : { ...cur };
    const times = [cur.signup_at, r.signup_at].filter(Boolean).sort();
    win.signup_at = times[0] ?? null;
    out.set(r.email, win);
  }
  return [...out.values()];
}

export function summarize(rows) {
  const by = {};
  for (const r of rows) by[r.status] = (by[r.status] ?? 0) + 1;
  return { total: rows.length, ...by, flagged: rows.filter(r => r.review_note).length };
}

/**
 * Upsert one row. An existing site signup keeps its own status unless the import
 * says they opted out (opt-outs always win) or the site row is still pending.
 * Erased rows are never touched. Nothing here sends email or touches Brevo.
 */
export const UPSERT_SQL = `
INSERT INTO subscribers (email, status, source, source_detail, signup_at, consent_at, confirmed_at, unsubscribed_at,
                         consent_ip, tags, imported_from, imported_at, review_note)
VALUES ($1, $2, 'import', $3, $4, $4, $5, $6, $7::inet,
        CASE WHEN $2 = 'confirmed' THEN '{subscriber}'::text[] ELSE '{}'::text[] END, 'mailchimp', now(), $8)
ON CONFLICT (email) DO UPDATE SET
  status = CASE WHEN EXCLUDED.status IN ('unsubscribed', 'bounced') THEN EXCLUDED.status
                WHEN subscribers.status = 'pending' THEN EXCLUDED.status
                ELSE subscribers.status END,
  unsubscribed_at = COALESCE(subscribers.unsubscribed_at, EXCLUDED.unsubscribed_at),
  confirmed_at = COALESCE(subscribers.confirmed_at, EXCLUDED.confirmed_at),
  signup_at = LEAST(COALESCE(subscribers.signup_at, subscribers.consent_at), EXCLUDED.signup_at),
  source_detail = COALESCE(subscribers.source_detail, EXCLUDED.source_detail),
  imported_from = CASE WHEN subscribers.status = 'pending' THEN 'mailchimp' ELSE subscribers.imported_from END,
  tags = CASE WHEN subscribers.status = 'pending' THEN EXCLUDED.tags ELSE subscribers.tags END,
  review_note = CASE WHEN subscribers.status = 'pending' THEN EXCLUDED.review_note ELSE subscribers.review_note END,
  imported_at = now()
WHERE subscribers.status <> 'erased'
RETURNING (xmax = 0) AS inserted`;

/** Valid inet or null (Mailchimp sometimes leaves junk in the IP columns). */
export const cleanIp = (ip) => (ip && /^[0-9a-f.:]+$/i.test(ip) ? ip : null);

export const upsertParams = (r) => [r.email, r.status, r.source_detail, r.signup_at, r.confirmed_at, r.unsubscribed_at, cleanIp(r.consent_ip), r.review_note];
