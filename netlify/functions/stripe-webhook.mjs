// POST /api/stripe-webhook  (Stripe -> us)
//
// Verifies the Stripe signature, records the event once in Neon
// (stripe_events), then:
//   checkout.session.completed / async_payment_succeeded
//       settle() captures the card hold (or releases it when shipping was
//       never priced, see lib/settle.mjs), then the order is marked paid in
//       Neon and the Brevo order confirmation goes out once.
//   checkout.session.async_payment_failed, checkout.session.expired
//       pending order -> cancelled
//   charge.refunded
//       refunded amount recorded; a full refund sets status refunded
//   payment_intent.payment_failed
//       recorded only: the buyer can still retry in the same session
//
// Idempotent: a re-delivered event that already finished is acknowledged and
// skipped. If a step fails the event keeps its error and we answer 500, so
// Stripe retries; every step is safe to run again.
//
// Enable these events on the webhook endpoint in Stripe (test mode first).
// Without DATABASE_URL, payments still settle and paid orders are only logged.
import catalog from '../../products/catalog.json' with { type: 'json' };
import schema from '../../products/design-schema.json' with { type: 'json' };
import { db } from './lib/db.mjs';
import { brevoConfig } from './lib/brevo.mjs';
import { processWebhook } from './lib/webhook.mjs';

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

  const { status, body } = await processWebhook(await req.text(), req.headers.get('stripe-signature'), {
    key, secret, db: process.env.DATABASE_URL ? db() : null, brevo: brevoConfig(), env: process.env,
    origin: new URL(req.url).origin, catalog, schema,
  });
  return new Response(body, { status });
};

export const config = { path: '/api/stripe-webhook' };
