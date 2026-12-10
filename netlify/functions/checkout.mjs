// POST /api/checkout  { items: [{ slug, qty, options }] }  ->  { url }
//
// Creates a Stripe Checkout Session. Prices come from products/catalog.json,
// never from the request. Live keys are refused while the shop is in test
// mode (see checkKey in lib/pricing.mjs).
import catalog from '../../products/catalog.json';
import { priceCart, checkKey, CartError } from './lib/pricing.mjs';
import { stripeRequest } from './lib/stripe.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!catalog.enabled) return json({ error: 'The shop is closed right now.' }, 503);

  const key = checkKey(catalog, process.env.STRIPE_SECRET_KEY, process.env);
  if (!key.ok) {
    console.error('[checkout]', key.reason);
    return json({ error: 'Checkout is not available right now.' }, 503);
  }

  let lines;
  try {
    const body = await req.json();
    lines = priceCart(catalog, body?.items);
  } catch (err) {
    if (err instanceof CartError) return json({ error: err.message }, 400);
    return json({ error: 'Bad request' }, 400);
  }

  const origin = new URL(req.url).origin;
  const abs = (path) => (path ? new URL(path, origin).href : undefined);
  const hasPreorder = lines.some(l => l.product.status === 'preorder');

  try {
    const session = await stripeRequest(process.env.STRIPE_SECRET_KEY, 'POST', '/checkout/sessions', {
      mode: 'payment',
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
      shipping_options: catalog.shipping.rates.map(r => ({
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: r.label,
          fixed_amount: { amount: r.amount, currency: catalog.currency },
          delivery_estimate: {
            minimum: { unit: 'business_day', value: r.minDays },
            maximum: { unit: 'business_day', value: r.maxDays },
          },
        },
      })),
      automatic_tax: { enabled: process.env.STRIPE_AUTOMATIC_TAX === 'true' },
      phone_number_collection: { enabled: false },
      ...(hasPreorder && {
        custom_text: { submit: { message: 'Pre-order items ship as soon as they are built. We will email you with updates.' } },
      }),
      // Compact cart for fulfilment; Stripe metadata values max out at 500 chars.
      metadata: {
        cart: JSON.stringify(lines.map(l => [l.product.slug, l.qty, l.options])).slice(0, 500),
      },
      success_url: `${origin}/checkout/success/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout/cancel/`,
    });
    return json({ url: session.url, test: !key.live });
  } catch (err) {
    console.error('[checkout] Stripe error', err?.type, err?.message);
    return json({ error: 'Could not start checkout. Please try again.' }, 502);
  }
};

export const config = { path: '/api/checkout' };
