// POST /api/stripe-webhook  (Stripe -> us)
//
// Verifies the Stripe signature, then settles finished checkouts: settle()
// captures the card hold when shipping was priced by EasyPost, or releases it
// when the order still has the $0 placeholder (see lib/settle.mjs). Paid
// orders are logged as a one-line summary to the Netlify function log;
// Stripe's dashboard is the order book. Fulfilment hooks (email, Mailchimp
// tag, packing list) go in onPaid() once we pick them.
//
// This webhook is what captures payments when the buyer never reaches the
// success page, so STRIPE_WEBHOOK_SECRET must be set before going live.
import { stripeRequest, verifySignature } from './lib/stripe.mjs';
import { settle } from './lib/settle.mjs';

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
    carrier: session.shipping_cost?.shipping_rate?.metadata?.carrier,
    service: session.shipping_cost?.shipping_rate?.metadata?.service,
  }));
}

export default async (req) => {
  // Opening this URL in a browser lands here. Say plainly that the endpoint is
  // live, so a browser visit isn't mistaken for a missing function.
  if (req.method !== 'POST') {
    return new Response('The Hyphi Stripe webhook is running here. Stripe sends events to it by POST; a browser visit does nothing.\n',
      { status: 405, headers: { allow: 'POST', 'content-type': 'text/plain; charset=utf-8' } });
  }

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
    case 'checkout.session.async_payment_succeeded': {
      // A 500 here makes Stripe retry later, which is what we want if
      // Stripe's API hiccups mid-settle.
      const result = await settle(key, event.data.object.id);
      if (result.state === 'paid') await onPaid(key, result.session);
      else if (result.state === 'not_charged') console.warn('[order] not charged:', result.reason, result.session.id);
      else if (result.state === 'pending') console.warn('[order] still pending', result.session.id);
      break;
    }
    case 'checkout.session.async_payment_failed':
      console.warn('[webhook] payment failed', event.data.object.id);
      break;
    default:
      break;
  }
  return new Response('ok');
};

export const config = { path: '/api/stripe-webhook' };
