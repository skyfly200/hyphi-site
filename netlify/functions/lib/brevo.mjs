// Minimal Brevo (api.brevo.com/v3) client with fetch: transactional email and
// contact upserts. Neon stays the record; Brevo only sends.
//
// Env: BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME (default "Hyphi"),
//      BREVO_LIST_ID (newsletter list: everyone who may get campaigns),
//      BREVO_WELCOME_LIST_ID (welcome list: its automation sends the welcome email.
//      The site adds only its own new signups to it, never imported contacts).
// Without BREVO_API_KEY nothing is sent: calls log and return { skipped: true },
// so local and preview runs work before Brevo is set up.
import { timingSafeEqual } from 'node:crypto';

const API = 'https://api.brevo.com/v3';
const TIMEOUT_MS = 8_000;

export class BrevoError extends Error {
  constructor(message, status, code) { super(message); this.name = 'BrevoError'; this.status = status; this.code = code; }
}

export function brevoConfig(env = process.env) {
  return {
    key: env.BREVO_API_KEY || null,
    sender: { email: env.BREVO_SENDER_EMAIL || null, name: env.BREVO_SENDER_NAME || 'Hyphi' },
    listId: env.BREVO_LIST_ID ? Number(env.BREVO_LIST_ID) : null,
    welcomeListId: env.BREVO_WELCOME_LIST_ID ? Number(env.BREVO_WELCOME_LIST_ID) : null,
  };
}

async function brevo(cfg, method, path, body, doFetch = globalThis.fetch) {
  const res = await doFetch(`${API}${path}`, {
    method,
    headers: { 'api-key': cfg.key, accept: 'application/json', ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
    // A hanging call must fail while the function still runs, so a claimed email is given back.
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new BrevoError(data.message || `Brevo ${res.status}`, res.status, data.code);
  return data;
}

/**
 * Send one transactional email. `email` is { subject, html, text } from lib/emails.mjs.
 * idempotencyKey goes out as a custom header so a retry is traceable in Brevo's logs;
 * the real once-only guard is the claim column in Neon (see lib/orders.mjs).
 */
export async function sendEmail(cfg, { to, email, tags = [], idempotencyKey }, doFetch) {
  if (!cfg.key || !cfg.sender.email) {
    console.warn('[brevo] not configured; would send', JSON.stringify({ subject: email.subject, tags }));
    return { skipped: true };
  }
  return brevo(cfg, 'POST', '/smtp/email', {
    sender: cfg.sender,
    to: [{ email: to }],
    subject: email.subject,
    htmlContent: email.html,
    textContent: email.text,
    tags,
    ...(idempotencyKey && { headers: { 'X-Hyphi-Idempotency-Key': idempotencyKey } }),
  }, doFetch);
}

/**
 * Create or update a contact. listIds adds them to lists (adding to the
 * newsletter list is what starts Brevo's welcome automation).
 * Returns { id } when Brevo created the contact; {} when it updated one.
 * unblock lifts an earlier unsubscribe: only for someone who just confirmed again.
 */
export async function upsertContact(cfg, { email, attributes = {}, listIds = [], unblock = false }, doFetch) {
  if (!cfg.key) {
    console.warn('[brevo] not configured; would upsert contact', JSON.stringify({ listIds, attributes: Object.keys(attributes) }));
    return { skipped: true };
  }
  return brevo(cfg, 'POST', '/contacts', { email, attributes, listIds, updateEnabled: true, ...(unblock && { emailBlacklisted: false }) }, doFetch);
}

/** Stop all marketing email to a contact. One Brevo doesn't have counts as stopped. */
export async function blockContact(cfg, email, doFetch) {
  if (!cfg.key) return { skipped: true };
  try {
    return await brevo(cfg, 'PUT', `/contacts/${encodeURIComponent(email)}?identifierType=email_id`, { emailBlacklisted: true }, doFetch);
  } catch (err) {
    if (err.status === 404) return {};
    throw err;
  }
}

/**
 * What the shop's email setup looks like, for deploy previews: no email goes out, no contact changes.
 * Says which settings are missing, if Brevo takes the key for contacts and for emails, and if Brevo has verified the sender.
 * The key and the sender's address are never in it. A restricted key may not read the senders: that shows as "refused".
 */
export async function setupReport(cfg, doFetch) {
  const ask = async (path, read = () => 'ok') => {
    try { return read(await brevo(cfg, 'GET', path, null, doFetch)); }
    catch (err) { return `refused: ${err.status ?? err.name} ${err.code ?? ''} ${String(err.message ?? '').replace(/[0-9a-f]*[.:][0-9a-f.:]{4,}/gi, '(address)')}`.trim(); }
  };
  const missing = [!cfg.key && 'BREVO_API_KEY', !cfg.sender.email && 'BREVO_SENDER_EMAIL', !cfg.listId && 'BREVO_LIST_ID', !cfg.welcomeListId && 'BREVO_WELCOME_LIST_ID'].filter(Boolean);
  const from = cfg.sender.email && { senderIsPlanned: cfg.sender.email.trim().toLowerCase() === 'hello@hyphi.art' };
  if (!cfg.key) return { missing, ...from };
  const verified = ({ senders = [] }) => {
    const s = senders.find((x) => x.email?.toLowerCase() === cfg.sender.email.trim().toLowerCase());
    return !s ? 'not in Brevo' : s.active ? 'ok' : 'not verified';
  };
  return {
    missing, ...from,
    contacts: await ask('/contacts/lists?limit=1'), emails: await ask('/smtp/statistics/aggregatedReport?days=1'),
    ...(cfg.sender.email && { sender: await ask('/senders', verified) }),
  };
}

/** Remove a contact from Brevo (erasure requests). A contact Brevo doesn't have counts as removed. */
export async function deleteContact(cfg, email, doFetch) {
  if (!cfg.key) return { skipped: true };
  try {
    return await brevo(cfg, 'DELETE', `/contacts/${encodeURIComponent(email)}?identifierType=email_id`, null, doFetch);
  } catch (err) {
    if (err.status === 404) return {};
    throw err;
  }
}

/**
 * Webhook auth. Accepts either form Brevo can send:
 *   Authorization: Bearer <token>        (webhook created through the API with auth.type=bearer)
 *   Authorization: Basic base64(user:<token>)   (URL https://user:<token>@host/... in the Brevo UI)
 * Also used for the admin API's bearer token.
 */
export function webhookAuthorized(header, token) {
  if (!token || !header) return false;
  const h = String(header);
  let got = h.replace(/^Bearer\s+/i, '');
  if (/^Basic\s+/i.test(h)) {
    const decoded = Buffer.from(h.replace(/^Basic\s+/i, ''), 'base64').toString('utf8');
    got = decoded.slice(decoded.indexOf(':') + 1);
  }
  const a = Buffer.from(got), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
