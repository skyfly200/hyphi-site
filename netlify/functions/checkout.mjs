// POST /api/checkout  { items: [{ slug, qty, options, design? }], newsletter? }  ->  { clientSecret, publishableKey }
//
// Creates a Stripe Checkout Session for the embedded form on /checkout/.
// Prices come from products/catalog.json, never from the request. Live keys
// are refused while the shop is in test mode (see checkKey in lib/pricing.mjs).
//
// Shipping starts as one $0 placeholder; /api/shipping-options replaces it
// with live EasyPost rates once the buyer finishes their address. Payment is
// only a card hold (capture_method=manual): lib/settle.mjs captures it once it
// sees a real EasyPost rate, or releases it if the placeholder was paid.
//
// Design: `design` is the customizer's settings (seed, patterns, ...). It is
// checked against products/design-schema.json and stored with the order line
// (lib/designs.mjs). It never changes the price.
//
// Order record: a `pending` row goes into Neon (lib/orders.mjs) as soon as
// the session exists; the webhook marks it paid. If the database is down the
// checkout still works and the webhook rebuilds the row from session metadata.
//
// Sales tax: Stripe Tax adds it when STRIPE_AUTOMATIC_TAX=true (see lib/tax.mjs).
//
// Batch caps: if Skyler set a batch size for a product (lib/batches.mjs), a
// cart that would go past it is refused with code sold_out. The buyer never
// sees how many are left. If the database can't be read the check is skipped
// and the sale goes through (logged), as with the pending order row.
//
// Errors reply { error, code } with code closed | unavailable | cart | sold_out | bad_request.
import catalog from '../../products/catalog.json';
import schema from '../../products/design-schema.json';
import { priceCart, checkKey, CartError } from './lib/pricing.mjs';
import { stripeRequest } from './lib/stripe.mjs';
import { checkoutParams } from './lib/session.mjs';
import { isTaxSetupError } from './lib/tax.mjs';
import { db } from './lib/db.mjs';
import { createPendingOrder } from './lib/orders.mjs';
import { attachDesigns } from './lib/designs.mjs';
import { batchState, checkLines, batchMessage } from './lib/batches.mjs';

const CLOSED = 'Checkout is not available right now. Please try again later.';
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed', code: 'bad_request' }, 405);
  if (!catalog.enabled) return json({ error: 'The shop is closed right now.', code: 'closed' }, 503);

  const key = checkKey(catalog, process.env.STRIPE_SECRET_KEY, process.env);
  if (!key.ok) {
    console.error('[checkout]', key.reason);
    return json({ error: CLOSED, code: 'closed' }, 503);
  }
  const pk = process.env.STRIPE_PUBLISHABLE_KEY ?? '';
  if (!pk.startsWith(key.live ? 'pk_live_' : 'pk_test_')) {
    console.error('[checkout] STRIPE_PUBLISHABLE_KEY missing or does not match the secret key mode');
    return json({ error: CLOSED, code: 'closed' }, 503);
  }

  let lines, newsletter;
  try {
    const body = await req.json();
    lines = attachDesigns({ catalog, schema }, priceCart(catalog, body?.items), body.items);
    newsletter = body?.newsletter === true;
  } catch (err) {
    if (err instanceof CartError) return json({ error: err.message, code: 'cart' }, 400);
    return json({ error: 'Something went wrong reading your cart. Please try again.', code: 'bad_request' }, 400);
  }

  if (process.env.DATABASE_URL) {
    try {
      const batch = checkLines(await batchState(db(), { live: key.live }), lines);
      if (!batch.ok) return json({ error: batchMessage(batch), code: 'sold_out', slug: batch.slug }, 409);
    } catch (err) {
      console.error('[checkout] batch check skipped: database error', err?.code, err?.message);
    }
  }

  const origin = new URL(req.url).origin;

  try {
    const session = await stripeRequest(process.env.STRIPE_SECRET_KEY, 'POST', '/checkout/sessions',
      checkoutParams(catalog, lines, origin, process.env, { newsletter }));
    if (process.env.DATABASE_URL) {
      try {
        await createPendingOrder(db(), { sessionId: session.id, livemode: session.livemode, currency: catalog.currency, lines, newsletter });
      } catch (err) {
        console.error('[checkout] pending order not recorded; the webhook will rebuild it', err?.code, err?.message);
      }
    }
    return json({ clientSecret: session.client_secret, publishableKey: pk, test: !key.live });
  } catch (err) {
    console.error('[checkout] Stripe error', err?.status, err?.type, err?.code, err?.param, err?.message);
    if (isTaxSetupError(err)) {
      console.error('[checkout] STRIPE_AUTOMATIC_TAX is on but Stripe Tax is not set up in this Stripe mode. Finish Dashboard > Settings > Tax, or unset the variable.');
    }
    // Test mode only: pass Stripe's own reason to the page so setup problems
    // can be seen without the function logs. Live mode keeps it generic.
    const detail = key.live ? undefined : [err?.code, err?.param, err?.message].filter(Boolean).join(' | ');
    return json({ error: "We couldn't reach our payment provider. Please try again in a moment.", code: 'unavailable', detail }, 502);
  }
};

export const config = { path: '/api/checkout' };
