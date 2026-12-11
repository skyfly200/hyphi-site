// POST /api/shipping-options  { checkout_session_id, shipping_details }
//
// Called by the embedded checkout form once the buyer finishes their address.
// The cart is read back from Stripe (never from the request), priced from
// the catalog, quoted with EasyPost, and the session's shipping_options are
// replaced with the result. Replies in the shape Stripe's sample client
// expects: { type: 'object', value: { succeeded: true } } or { type: 'error', message }.
import catalog from '../../products/catalog.json';
import { priceLine, checkKey } from './lib/pricing.mjs';
import { stripeRequest } from './lib/stripe.mjs';
import { easypostRates } from './lib/easypost.mjs';
import {
  parcelFor, customsFor, toEasyPostAddress, fromAddress, pickRates, toStripeOptions, fallbackOptions,
} from './lib/shipping.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fail = (message, status = 200) => json({ type: 'error', message }, status);
const NO_OPTIONS = "We can't find shipping options for this address. Please check it and try again.";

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
  if (!to.country || !catalog.shipping.countries.includes(to.country)) return fail(NO_OPTIONS);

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
    console.warn('[shipping] EASYPOST_API_KEY or SHIP_FROM_ZIP not set; using catalog rates');
  }
  if (!options.length) options = fallbackOptions(catalog, to.country);
  if (!options.length) return fail(NO_OPTIONS);

  try {
    await stripeRequest(env.STRIPE_SECRET_KEY, 'POST', `/checkout/sessions/${sessionId}`, { shipping_options: options });
  } catch (err) {
    console.error('[shipping] Stripe update failed', err?.type, err?.message);
    return fail('Could not update shipping. Please try again.');
  }
  return json({ type: 'object', value: { succeeded: true } });
};

export const config = { path: '/api/shipping-options' };
