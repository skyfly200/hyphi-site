// POST /api/shipping-options  { checkout_session_id, shipping_details }
//
// Called by the embedded checkout form once the buyer finishes their address.
// The cart is read back from Stripe (never from the request), priced from
// the catalog, quoted with EasyPost, and the session's shipping_options are
// replaced with the result. Replies in the shape Stripe's sample client
// expects: { type: 'object', value: { succeeded: true } } or { type: 'error', message }.
//
// There is no flat-rate fallback (Skyler, Dec 11). If EasyPost isn't set up,
// errors, or returns no usable rate, the session is expired so the $0
// placeholder rate can never be paid; the buyer sees an error and starts over.
// If this endpoint never runs at all (script blocked, network drop), the
// capture step in lib/settle.mjs releases the card hold instead.
import catalog from '../../products/catalog.json' with { type: 'json' };
import { priceLine, checkKey } from './lib/pricing.mjs';
import { stripeRequest } from './lib/stripe.mjs';
import { easypostRates, easypostErrorCode } from './lib/easypost.mjs';
import { postalKey } from './lib/settle.mjs';
import {
  parcelFor, customsFor, toEasyPostAddress, fromAddress, pickRates, toStripeOptions, packagingCents,
} from './lib/shipping.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Every error carries a code the checkout page can act on, and a message the
// buyer can read as is. Each one says plainly that nothing was charged.
const regionName = new Intl.DisplayNames(['en'], { type: 'region' });
const shipsTo = () => new Intl.ListFormat('en', { type: 'conjunction' })
  .format(catalog.shipping.countries.map(c => (c === 'US' ? 'the United States' : regionName.of(c) ?? c)));
const MESSAGES = {
  unavailable: "Our shipping calculator isn't answering right now, so we stopped checkout before any payment. Please try again in a few minutes.",
  address: "We couldn't find a shipping service for this address. Please check the street, city and postal code, then start checkout again. Nothing was charged.",
  country: () => `We only ship to ${shipsTo()} right now, so we stopped checkout before any payment.`,
  expired: 'This checkout timed out before it was finished. Start over and your cart will still be there.',
  cart: "We couldn't read your cart, so we stopped checkout before any payment. Please start over.",
  closed: 'Checkout is not available right now. Nothing was charged.',
  bad_request: 'Something went wrong with this checkout. Please start over. Nothing was charged.',
};
const fail = (code, status = 200) => {
  const m = MESSAGES[code];
  return json({ type: 'error', code, message: typeof m === 'function' ? m() : m }, status);
};

/** Close the session so it can't be paid with the $0 placeholder shipping. */
async function expire(key, sessionId) {
  try {
    await stripeRequest(key, 'POST', `/checkout/sessions/${sessionId}/expire`);
  } catch (err) {
    console.error('[shipping] could not expire session', sessionId, err?.message);
  }
}

export default async (req) => {
  if (req.method !== 'POST') return fail('bad_request', 405);
  const env = process.env;
  const key = checkKey(catalog, env.STRIPE_SECRET_KEY, env);
  if (!key.ok) {
    console.error('[shipping]', key.reason);
    return fail('closed', 503);
  }

  let body;
  try { body = await req.json(); } catch { return fail('bad_request', 400); }
  const sessionId = String(body?.checkout_session_id ?? '');
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) return fail('bad_request', 400);

  const to = toEasyPostAddress(body?.shipping_details);
  const stop = async (code) => { await expire(env.STRIPE_SECRET_KEY, sessionId); return fail(code); };
  if (!to.country || !catalog.shipping.countries.includes(to.country)) return stop('country');

  let lines;
  try {
    const session = await stripeRequest(env.STRIPE_SECRET_KEY, 'GET', `/checkout/sessions/${sessionId}`);
    if (session.status !== 'open' || session.mode !== 'payment') return fail('expired');
    const items = await stripeRequest(env.STRIPE_SECRET_KEY, 'GET',
      `/checkout/sessions/${sessionId}/line_items?limit=50&expand%5B%5D=data.price.product`);
    lines = items.data.map(i => {
      const meta = i.price?.product?.metadata ?? {};
      return priceLine(catalog, { slug: meta.slug, qty: i.quantity, options: JSON.parse(meta.options || '{}') });
    });
  } catch (err) {
    console.error('[shipping] session read failed', err?.message);
    return stop('cart');
  }

  const from = fromAddress(env);
  if (!env.EASYPOST_API_KEY || !from) {
    console.error('[shipping] EASYPOST_API_KEY or SHIP_FROM_ZIP not set; checkout stopped');
    return stop('unavailable');
  }
  let options;
  try {
    const rates = await easypostRates(env.EASYPOST_API_KEY, {
      to_address: to,
      from_address: from,
      parcel: parcelFor(catalog, lines),
      ...(to.country !== 'US' && { customs_info: customsFor(catalog, lines) }),
    });
    options = toStripeOptions(pickRates(rates, catalog.currency, catalog.shipping.maxOptions ?? 3),
      catalog, postalKey(to.country, to.zip), packagingCents(catalog, lines, env));
  } catch (err) {
    console.error('[shipping] EasyPost error', err?.status, err?.code, err?.message);
    return stop(easypostErrorCode(err));
  }
  if (!options.length) {
    console.warn('[shipping] EasyPost returned no usable rates for', to.country);
    return stop('address');
  }

  try {
    await stripeRequest(env.STRIPE_SECRET_KEY, 'POST', `/checkout/sessions/${sessionId}`, { shipping_options: options });
  } catch (err) {
    console.error('[shipping] Stripe update failed', err?.type, err?.message);
    return stop('unavailable');
  }
  return json({ type: 'object', value: { succeeded: true } });
};

export const config = { path: '/api/shipping-options' };
