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
import catalog from '../../products/catalog.json';
import { priceLine, checkKey } from './lib/pricing.mjs';
import { stripeRequest } from './lib/stripe.mjs';
import { easypostRates } from './lib/easypost.mjs';
import {
  parcelFor, customsFor, toEasyPostAddress, fromAddress, pickRates, toStripeOptions,
} from './lib/shipping.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fail = (message, status = 200) => json({ type: 'error', message }, status);
const NO_OPTIONS = "We couldn't get a shipping price for this address, so checkout has stopped and nothing was charged. Please check the address and start checkout again.";

/** Close the session so it can't be paid with the $0 placeholder shipping. */
async function expire(key, sessionId) {
  try {
    await stripeRequest(key, 'POST', `/checkout/sessions/${sessionId}/expire`);
  } catch (err) {
    console.error('[shipping] could not expire session', sessionId, err?.message);
  }
}

export default async (req) => {
  if (req.method !== 'POST') return fail('Method not allowed', 405);
  const env = process.env;
  const key = checkKey(catalog, env.STRIPE_SECRET_KEY, env);
  if (!key.ok) {
    console.error('[shipping]', key.reason);
    return fail('Checkout is not available right now.', 503);
  }

  let body;
  try { body = await req.json(); } catch { return fail('Bad request', 400); }
  const sessionId = String(body?.checkout_session_id ?? '');
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) return fail('Bad request', 400);

  const to = toEasyPostAddress(body?.shipping_details);
  const stop = async () => { await expire(env.STRIPE_SECRET_KEY, sessionId); return fail(NO_OPTIONS); };
  if (!to.country || !catalog.shipping.countries.includes(to.country)) return stop();

  let lines;
  try {
    const session = await stripeRequest(env.STRIPE_SECRET_KEY, 'GET', `/checkout/sessions/${sessionId}`);
    if (session.status !== 'open' || session.mode !== 'payment') return fail('This checkout has ended. Please start again.');
    const items = await stripeRequest(env.STRIPE_SECRET_KEY, 'GET',
      `/checkout/sessions/${sessionId}/line_items?limit=50&expand%5B%5D=data.price.product`);
    lines = items.data.map(i => {
      const meta = i.price?.product?.metadata ?? {};
      return priceLine(catalog, { slug: meta.slug, qty: i.quantity, options: JSON.parse(meta.options || '{}') });
    });
  } catch (err) {
    console.error('[shipping] session read failed', err?.message);
    return fail('Could not load your cart. Please try again.');
  }

  let options = [];
  const from = fromAddress(env);
  if (env.EASYPOST_API_KEY && from) {
    try {
      const rates = await easypostRates(env.EASYPOST_API_KEY, {
        to_address: to,
        from_address: from,
        parcel: parcelFor(catalog, lines),
        ...(to.country !== 'US' && { customs_info: customsFor(catalog, lines) }),
      });
      options = toStripeOptions(pickRates(rates, catalog.currency, catalog.shipping.maxOptions ?? 3), catalog);
    } catch (err) {
      console.error('[shipping] EasyPost error', err?.code, err?.message);
    }
  } else {
    console.error('[shipping] EASYPOST_API_KEY or SHIP_FROM_ZIP not set; checkout stopped');
  }
  if (!options.length) return stop();

  try {
    await stripeRequest(env.STRIPE_SECRET_KEY, 'POST', `/checkout/sessions/${sessionId}`, { shipping_options: options });
  } catch (err) {
    console.error('[shipping] Stripe update failed', err?.type, err?.message);
    return stop();
  }
  return json({ type: 'object', value: { succeeded: true } });
};

export const config = { path: '/api/shipping-options' };
