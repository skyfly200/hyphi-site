// Minimal Stripe REST client, so the site keeps zero npm dependencies and no
// build step (an npm install would drop node_modules into the published dir).
import { createHmac, timingSafeEqual } from 'node:crypto';

const API = 'https://api.stripe.com/v1';
// Pinned so the account's default API version can't break checkout. The
// embedded form (ui_mode: 'form') needs 2026-03-25.dahlia or newer; this one
// matches the Stripe.js build the checkout page loads (js.stripe.com/endive).
export const STRIPE_VERSION = '2026-09-30.endive';

/** Give up on a call that hangs while there is still time to answer and be sent the event again. */
const TIMEOUT_MS = 12_000;

/** Stripe's form encoding: a[b][0][c]=v */
export function formEncode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') formEncode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripeRequest(key, method, path, params) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      'stripe-version': STRIPE_VERSION,
      ...(method !== 'GET' && { 'content-type': 'application/x-www-form-urlencoded' }),
    },
    ...(params && method !== 'GET' && { body: formEncode(params) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Stripe ${res.status}`);
    err.type = data?.error?.type;
    err.code = data?.error?.code;
    err.param = data?.error?.param;
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Verify a Stripe-Signature header (v1 = HMAC-SHA256 of "t.payload"). */
export function verifySignature(payload, header, secret, toleranceSec = 300, now = Date.now() / 1000) {
  if (!header) return false;
  const pairs = header.split(',').map(p => p.trim().split('='));
  const t = Number(pairs.find(([k]) => k === 't')?.[1]);
  const sigs = pairs.filter(([k]) => k === 'v1').map(([, v]) => v ?? '');
  if (!t || !sigs.length || Math.abs(now - t) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${payload}`).digest();
  return sigs.some(s => {
    const buf = Buffer.from(s, 'hex');
    return buf.length === expected.length && timingSafeEqual(buf, expected);
  });
}
