// The email list, kept in Neon. Brevo only sends; this table is the record of
// who asked to join, when, and from where (consent), and who must never be
// emailed again (unsubscribed, bounced, erased).
//
// Double opt-in: a signup is `pending` until the person clicks the emailed
// link. Only the sha256 of the link's token is stored. Links expire after 7 days.
import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

export const SOURCES = new Set(['site', 'footer', 'product', 'checkout', 'instagram', 'event', 'import']);
export const RESEND_MINUTES = 10;
export const TOKEN_DAYS = 7;
// Each new address costs one email, and Brevo's free plan sends 300 a day,
// order confirmations included. A shared connection (a market, a dorm) still
// gets a whole group through.
export const PER_IP_HOUR = 20;
export const PER_DAY = 150;
const MAX_INTERESTS = 20;

const EMAIL = /^[^\s@"<>()[\]\\,;:]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Trimmed, lowercase, plausibly deliverable, or null. */
export function normalizeEmail(input) {
  const e = String(input ?? '').trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
}

export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

export function newToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

const cleanIp = (ip) => (ip && isIP(String(ip).trim()) ? String(ip).trim() : null);
const cleanList = (xs, max = 10) => [...new Set((Array.isArray(xs) ? xs : [xs]).filter(Boolean).map(x => String(x).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40)).filter(Boolean))].slice(0, max);

/**
 * Record a signup request. Returns { action, token?, subscriber? }:
 *   send       new or re-requested: email the confirm link with `token`
 *   throttled  a link went out under RESEND_MINUTES ago; don't send another
 *              (also guards against someone re-adding an address that just unsubscribed)
 *   already    already confirmed (interests are merged); nothing to send
 *   suppressed address bounced; never email it
 * The caller answers the visitor the same way in every case, so the form
 * never reveals who is on the list. Past PER_IP_HOUR or PER_DAY it throws an
 * error with status 429, whatever the address.
 *
 * Someone who unsubscribed stays unsubscribed until they click the new link:
 * anyone can type an address into the form.
 */
export async function requestSubscription(db, { email, source = 'site', interests = [], ip, ua }) {
  const addr = normalizeEmail(email);
  if (!addr) throw new Error('invalid email');
  const src = SOURCES.has(source) ? source : 'site';
  const ints = cleanList(interests);
  const { token, hash } = newToken();
  const from = cleanIp(ip);

  const [sent] = await db.query(
    `SELECT count(*)::int AS day, (count(*) FILTER (WHERE consent_ip = $1::inet AND confirm_sent_at > now() - interval '1 hour'))::int AS ip
     FROM subscribers WHERE confirm_sent_at > now() - interval '1 day'`, [from]);
  if (sent.ip >= PER_IP_HOUR) throw Object.assign(new Error('Too many sign-ups from this connection. Please try again in an hour.'), { status: 429 });
  if (sent.day >= PER_DAY) throw Object.assign(new Error('Sign-ups are very busy today. Please try again tomorrow.'), { status: 429 });

  const [row] = await db.query(
    `INSERT INTO subscribers (email, source, interests, consent_at, consent_ip, consent_ua, confirm_token_hash, confirm_sent_at)
     VALUES ($1, $2, $3, now(), $4, $5, decode($6, 'hex'), now())
     ON CONFLICT (email) DO UPDATE SET
       interests = (ARRAY(SELECT DISTINCT unnest(subscribers.interests || EXCLUDED.interests)))[1:${MAX_INTERESTS}],
       consent_at = now(), consent_ip = EXCLUDED.consent_ip, consent_ua = EXCLUDED.consent_ua,
       confirm_token_hash = EXCLUDED.confirm_token_hash, confirm_sent_at = now()
     WHERE subscribers.status IN ('pending', 'unsubscribed')
       AND (subscribers.confirm_sent_at IS NULL OR subscribers.confirm_sent_at < now() - make_interval(mins => $7))
     RETURNING id, status`,
    [addr, src, ints, from, ua ? String(ua).slice(0, 300) : null, hash, RESEND_MINUTES]);
  if (row) return { action: 'send', token, subscriber: row };

  // The upsert was skipped: find out why. Confirmed people still get new interests merged.
  const [cur] = await db.query(
    `UPDATE subscribers SET interests = (ARRAY(SELECT DISTINCT unnest(interests || $2::text[])))[1:${MAX_INTERESTS}]
     WHERE email = $1 RETURNING id, status, interests`, [addr, ints]);
  if (!cur) throw new Error('subscriber vanished');
  if (cur.status === 'confirmed') return { action: 'already', subscriber: cur };
  if (cur.status === 'pending' || cur.status === 'unsubscribed') return { action: 'throttled', subscriber: cur };
  return { action: 'suppressed', subscriber: cur };
}

/**
 * Confirm by token. Returns { state, subscriber? } with state
 * confirmed | already | expired | invalid.
 * The token hash is kept after confirming, so a second click says "already".
 */
export async function confirmToken(db, token) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(String(token ?? ''))) return { state: 'invalid' };
  const hash = hashToken(token);
  const [done] = await db.query(
    `UPDATE subscribers SET status = 'confirmed', confirmed_at = now(), unsubscribed_at = NULL,
       tags = ARRAY(SELECT DISTINCT unnest(tags || '{subscriber}'::text[]))
     WHERE confirm_token_hash = decode($1, 'hex') AND status IN ('pending', 'unsubscribed')
       AND confirm_sent_at > now() - make_interval(days => $2)
     RETURNING *`, [hash, TOKEN_DAYS]);
  if (done) return { state: 'confirmed', subscriber: done };
  const [cur] = await db.query(`SELECT id, status FROM subscribers WHERE confirm_token_hash = decode($1, 'hex')`, [hash]);
  if (!cur) return { state: 'invalid' };
  if (cur.status === 'confirmed') return { state: 'already' };
  if (cur.status === 'pending' || cur.status === 'unsubscribed') return { state: 'expired' };
  return { state: 'invalid' };
}

/** Brevo contact attributes. Create SOURCE, INTERESTS and CUSTOMER attributes in Brevo first. */
export function brevoAttributes(sub) {
  return {
    SOURCE: sub.source,
    INTERESTS: (sub.interests ?? []).join(','),
    CUSTOMER: (sub.tags ?? []).includes('customer'),
  };
}

export async function markSynced(db, id, contactId, welcomed = false) {
  await db.query(`UPDATE subscribers SET brevo_synced_at = now(), brevo_contact_id = COALESCE($2, brevo_contact_id),
                    welcome_sent_at = CASE WHEN $3 THEN COALESCE(welcome_sent_at, now()) ELSE welcome_sent_at END
                  WHERE id = $1`, [id, contactId ?? null, welcomed]);
}

/** Rows marked for Skyler's decision (e.g. joined in Mailchimp with no welcome on record). */
export async function reviewList(db) {
  return db.query(`SELECT email, status, source_detail, signup_at, review_note FROM subscribers
                   WHERE review_note IS NOT NULL AND status <> 'erased' ORDER BY signup_at NULLS LAST`);
}

/** Tag a confirmed subscriber as a customer. Returns the row if they are one, else null. */
export async function tagCustomer(db, email) {
  const [row] = await db.query(
    `UPDATE subscribers SET tags = ARRAY(SELECT DISTINCT unnest(tags || '{customer}'::text[]))
     WHERE email = $1 AND status = 'confirmed' RETURNING *`, [normalizeEmail(email)]);
  return row ?? null;
}

/**
 * May we email this address? kind = 'transactional' (receipts, shipping) or
 * 'marketing'. Bounced addresses get nothing. Unsubscribed addresses still get
 * receipts for orders they placed, but no marketing.
 */
export async function mayEmail(db, email, kind) {
  const [row] = await db.query(`SELECT status FROM subscribers WHERE email = $1`, [normalizeEmail(email)]);
  if (!row) return kind === 'transactional';
  if (row.status === 'bounced' || row.status === 'erased') return false;
  if (kind === 'marketing') return row.status === 'confirmed';
  return true;
}

const BREVO_STATUS = { unsubscribe: 'unsubscribed', unsubscribed: 'unsubscribed', spam: 'unsubscribed', hard_bounce: 'bounced' };

/** Key that makes a Brevo event idempotent (Brevo sends no event id). */
export const brevoEventKey = (ev) => [ev.event, String(ev.email ?? '').toLowerCase(), ev.ts_event ?? ev.date_event ?? '', ev.camp_id ?? ev['message-id'] ?? ''].join(':');

/**
 * Apply one Brevo webhook event. Returns 'duplicate' | 'applied' | 'recorded'.
 * The event and what it changes are one statement, so an event is never on
 * record without its effect: if the database fails, Brevo's retry does both.
 */
export async function applyBrevoEvent(db, ev) {
  const email = normalizeEmail(ev.email);
  const status = email ? BREVO_STATUS[ev.event] : null;
  const change = {
    // A bounced buyer who never signed up still needs a row, so no path emails them again.
    bounced: `, change AS (INSERT INTO subscribers (email, status, source) SELECT ev.email, 'bounced', 'import' FROM ev
                ON CONFLICT (email) DO UPDATE SET status = 'bounced' WHERE subscribers.status <> 'erased')`,
    // The token goes too, so an old confirm link can't undo this.
    unsubscribed: `, change AS (UPDATE subscribers s SET status = 'unsubscribed', unsubscribed_at = now(), confirm_token_hash = NULL
                FROM ev WHERE s.email = ev.email AND s.status IN ('pending', 'confirmed'))`,
  }[status] ?? '';
  const [fresh] = await db.query(
    `WITH ev AS (INSERT INTO brevo_events (event_key, event, email, payload) VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_key) DO NOTHING RETURNING id, email)${change}
     SELECT id FROM ev`, [brevoEventKey(ev), String(ev.event), email, ev]);
  if (!fresh) return 'duplicate';
  return status ? 'applied' : 'recorded';
}

/** Unsubscribe by address, from our own page. Returns the row if it changed, else null. */
export async function unsubscribeEmail(db, email) {
  const [row] = await db.query(
    `UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = now(), brevo_synced_at = NULL, confirm_token_hash = NULL
     WHERE email = $1 AND status IN ('pending', 'confirmed') RETURNING id, email`, [normalizeEmail(email)]);
  return row ?? null;
}

/** Right to erasure: anonymize the row (kept so counts stay honest). Orders are kept. */
export async function eraseSubscriber(db, email) {
  const [row] = await db.query(
    `UPDATE subscribers SET email = 'erased-' || id || '@erased.invalid', status = 'erased', erased_at = now(),
       interests = '{}', tags = '{}', consent_ip = NULL, consent_ua = NULL, confirm_token_hash = NULL, brevo_contact_id = NULL
     WHERE email = $1 RETURNING id`, [normalizeEmail(email)]);
  await db.query('DELETE FROM brevo_events WHERE email = $1', [normalizeEmail(email)]);
  return row ?? null;
}

export async function subscriberCounts(db) {
  const rows = await db.query(`SELECT status, count(*)::int AS n FROM subscribers GROUP BY status`);
  return Object.fromEntries(rows.map(r => [r.status, r.n]));
}

export async function listSubscribers(db, { status } = {}) {
  return db.query(
    `SELECT email, status, source, source_detail, interests, tags, signup_at, consent_at, confirmed_at, unsubscribed_at, created_at
     FROM subscribers WHERE ($1::text IS NULL OR status = $1) AND status <> 'erased' ORDER BY created_at`, [status ?? null]);
}

/** RFC 4180 CSV, with formula-leading cells defused for spreadsheet apps. */
export function toCsv(rows, columns) {
  const cell = (v) => {
    let s = v == null ? '' : Array.isArray(v) ? v.join(' ') : v instanceof Date ? v.toISOString() : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(','), ...rows.map(r => columns.map(c => cell(r[c])).join(','))].join('\r\n') + '\r\n';
}
