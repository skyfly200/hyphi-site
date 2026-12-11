// POST /api/stripe-webhook  (Stripe -> us)
//
// Verifies the Stripe signature, then records paid orders. For now it logs a
// one-line order summary to the Netlify function log; Stripe's dashboard is
// the order book. Fulfilment hooks (email, Mailchimp tag, packing list) go in
// onPaid() once we pick them.
import { stripeRequest, verifySignature } from './lib/stripe.mjs';

async function onPaid(key, session) {
  const items = await stripeRequest(key, 'GET', `/checkout/sessions/${encodeURIComponent(session.id)}/line_items?limit=50`);
  const summary = items.data.map(i => `${i.quantity}× ${i.description}`).join(', ');
  console.log('[order]', JSON.stringify({
    session: session.id,
    livemode: session.livemode,
    total: session.amount_total,
    currency: session.currency,
    email: session.customer_details?.email ? 'present' : 'missing',
    country: session.customer_details?.address?.country,
    items: summary,
    cart: session.metadata?.cart,
    shipping: session.shipping_cost?.amount_total,
  }));
  // Dynamic shipping starts at $0. If the rate update never ran, the order
  // went through with free shipping; flag it so it gets caught before packing.
  if (session.shipping_cost && !session.shipping_cost.amount_total) {
    console.warn('[order] paid with $0 shipping, check before shipping', session.id);
  }
}

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!secret || !key) return new Response('Webhook not configured', { status: 503 });

  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get('stripe-signature'), secret)) {
    console.error('[webhook] bad signature');
    return new Response('Bad signature', { status: 400 });
  }
  const event = JSON.parse(raw);

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (event.data.object.payment_status === 'paid') await onPaid(key, event.data.object);
      break;
    case 'checkout.session.async_payment_failed':
      console.warn('[webhook] payment failed', event.data.object.id);
      break;
    default:
      break;
  }
  return new Response('ok');
};

export const config = { path: '/api/stripe-webhook' };
