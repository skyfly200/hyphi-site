// Marketing email gate: every marketing email (welcome automation, launch
// campaigns) needs a postal address in the footer. Skyler decided (2026-12-17)
// to use a PO Box or private mailbox, never his home address, and does not have
// one yet. Until MAIL_FOOTER_ADDRESS holds a real one, renderMarketing() refuses,
// so no campaign HTML can be built from email/brevo/ without it.
//
// MAILING_ADDRESS (the handoff's name) is read too, if MAIL_FOOTER_ADDRESS is unset.

const PLACEHOLDER = /[[\]{}<>]|placeholder|\btbd\b|\btodo\b|x{3,}|example|^po box\s*#?\s*$|^\s*$/i;

/** { ok: true, address } or { ok: false, reason }. */
export function mailingAddress(env = process.env) {
  const address = String(env.MAIL_FOOTER_ADDRESS ?? env.MAILING_ADDRESS ?? '').trim();
  if (!address) return { ok: false, reason: 'MAIL_FOOTER_ADDRESS is not set. Enter the PO Box or private mailbox address first.' };
  if (PLACEHOLDER.test(address)) return { ok: false, reason: 'MAIL_FOOTER_ADDRESS still looks like a placeholder.' };
  if (address.length < 12 || !/\d/.test(address)) return { ok: false, reason: 'MAIL_FOOTER_ADDRESS looks incomplete (needs box number, city, state and ZIP).' };
  return { ok: true, address };
}

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** [Placeholders] left in the visible HTML (comments ignored). */
export function leftoverPlaceholders(html) {
  const visible = html.replace(/<!--[\s\S]*?-->/g, '');
  return [...new Set(visible.match(/\[[^\]\n]{1,120}\]/g) ?? [])];
}

/**
 * Fill a template from email/brevo/: [MAILING ADDRESS] from env, other
 * [Placeholders] from fills ({ 'Product': 'GlowFlora Clip', ... }, keys without
 * brackets). Throws when the address is missing or any placeholder is left.
 */
export function renderMarketing(html, env = process.env, fills = {}) {
  const addr = mailingAddress(env);
  if (!addr.ok) throw new Error(`Blocked: ${addr.reason}`);
  let out = html.split('[MAILING ADDRESS]').join(esc(addr.address));
  for (const [k, v] of Object.entries(fills)) out = out.split(`[${k}]`).join(esc(v));
  const left = leftoverPlaceholders(out);
  if (left.length) throw new Error(`Blocked: fill these first: ${left.join(', ')}`);
  return out;
}

/**
 * The Brevo free plan sends 300 emails a day, shared by campaigns and order
 * emails. Keep a margin for order emails on launch day.
 */
export const DAILY_SEND_LIMIT = 300;
export const ORDER_EMAIL_MARGIN = 50;
export function campaignBatches(recipients, limit = DAILY_SEND_LIMIT - ORDER_EMAIL_MARGIN) {
  return Math.max(1, Math.ceil(recipients / limit));
}
