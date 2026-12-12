// POST /api/checkout  { items: [{ slug, qty, options }] }  ->  { clientSecret, publishableKey }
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
// Errors reply { error, code } with code closed | unavailable | cart | bad_request.
import catalog from '../../products/catalog.json';
import { priceCart, checkKey, CartError } from './lib/pricing.mjs';
import { stripeRequest } from './lib/stripe.mjs';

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

  let lines;
  try {
    const body = await req.json();
    lines = priceCart(catalog, body?.items);
  } catch (err) {
    if (err instanceof CartError) return json({ error: err.message, code: 'cart' }, 400);
    return json({ error: 'Something went wrong reading your cart. Please try again.', code: 'bad_request' }, 400);
  }

  const origin = new URL(req.url).origin;
  const abs = (path) => (path ? new URL(path, origin).href : undefined);
  const hasPreorder = lines.some(l => l.product.status === 'preorder');

  try {
    const session = await stripeRequest(process.env.STRIPE_SECRET_KEY, 'POST', '/checkout/sessions', {
      mode: 'payment',
      ui_mode: 'form',
      line_items: lines.map(l => ({
        quantity: l.qty,
        price_data: {
          currency: catalog.currency,
          unit_amount: l.unitAmount,
          product_data: {
            name: l.product.status === 'preorder' ? `${l.product.name} (pre-order)` : l.product.name,
            ...(l.description && { description: l.description }),
            ...(l.product.image && { images: [abs(l.product.image)] }),
            metadata: { slug: l.product.slug, options: JSON.stringify(l.options) },
          },
        },
      })),
      shipping_address_collection: { allowed_countries: catalog.shipping.countries },
      // Stripe's docs for dynamic shipping start the session with a $0 rate.
      // If it is still chosen at the end, settle() releases the card hold.
      shipping_options: [{
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: 'Shipping (enter your address)',
          fixed_amount: { amount: 0, currency: catalog.currency },
          metadata: { source: 'placeholder' },
        },
      }],
      // Hold the card, capture later in settle() once shipping is checked.
      payment_intent_data: { capture_method: 'manual' },
      automatic_tax: { enabled: process.env.STRIPE_AUTOMATIC_TAX === 'true' },
      phone_number_collection: { enabled: false },
      ...(hasPreorder && {
        custom_text: { submit: { message: 'Pre-order items ship as soon as they are built. We will email you with updates.' } },
      }),
      // Compact cart for fulfilment; Stripe metadata values max out at 500 chars.
      metadata: {
        cart: JSON.stringify(lines.map(l => [l.product.slug, l.qty, l.options])).slice(0, 500),
      },
      return_url: `${origin}/checkout/success/?session_id={CHECKOUT_SESSION_ID}`,
    });
    return json({ clientSecret: session.client_secret, publishableKey: pk, test: !key.live });
  } catch (err) {
    console.error('[checkout] Stripe error', err?.status, err?.type, err?.code, err?.param, err?.message);
    // Test mode only: pass Stripe's own reason to the page so setup problems
    // can be seen without the function logs. Live mode keeps it generic.
    const detail = key.live ? undefined : [err?.code, err?.param, err?.message].filter(Boolean).join(' | ');
    return json({ error: "We couldn't reach our payment provider. Please try again in a moment.", code: 'unavailable', detail }, 502);
  }
};

export const config = { path: '/api/checkout' };
