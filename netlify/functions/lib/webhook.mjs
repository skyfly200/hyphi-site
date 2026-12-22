// Stripe webhook event handling, kept apart from the function so tests can run it
// (the function imports catalog.json, which only Netlify's bundler resolves).
// See netlify/functions/stripe-webhook.mjs for the event list.
import { stripeRequest, verifySignature } from './stripe.mjs';
import { settle } from './settle.mjs';
import { recordPaid } from './flows.mjs';
import { beginEvent, finishEvent, markCancelled, applyRefund } from './orders.mjs';

async function logPaid(key, session) {
  const items = await stripeRequest(key, 'GET', `/checkout/sessions/${encodeURIComponent(session.id)}/line_items?limit=50`);
  console.log('[order]', JSON.stringify({
    session: session.id, livemode: session.livemode, total: session.amount_total, currency: session.currency,
    country: session.customer_details?.address?.country, items: items.data.map(i => `${i.quantity}× ${i.description}`).join(', '),
  }));
}

/** Handle one verified event. `deps.db` is null when Neon is not configured. */
export async function handleEvent(event, deps) {
  const { key, db } = deps;
  const obj = event.data.object;
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const result = await (deps.settle ?? settle)(key, obj.id);
      if (result.state === 'paid') {
        if (db) {
          const { order } = await recordPaid(deps, result.session);
          console.log('[order] paid', order?.id, result.session.id);
        } else await logPaid(key, result.session);
      } else if (result.state === 'not_charged') {
        console.warn('[order] not charged:', result.reason, obj.id);
        if (db) await markCancelled(db, obj.id, result.reason ?? 'payment cancelled');
      } else console.warn('[order] still', result.state, obj.id);
      break;
    }
    case 'checkout.session.async_payment_failed':
      if (db) await markCancelled(db, obj.id, 'payment failed');
      break;
    case 'checkout.session.expired':
      if (db) await markCancelled(db, obj.id, 'checkout expired');
      break;
    case 'charge.refunded':
      if (db) console.log('[order] refund', JSON.stringify(await applyRefund(db, obj)));
      break;
    case 'payment_intent.payment_failed':
      console.warn('[webhook] payment attempt failed', obj.id, obj.last_payment_error?.code);
      break;
    default:
      break;
  }
}

/**
 * Verify, log once, handle. Returns { status, body } for the HTTP reply.
 * deps: { key, secret, db (or null), brevo, env, origin, catalog, schema }
 */
export async function processWebhook(raw, signature, deps) {
  if (!verifySignature(raw, signature, deps.secret)) {
    console.error('[webhook] bad signature');
    return { status: 400, body: 'Bad signature' };
  }
  const event = JSON.parse(raw);
  const { db } = deps;
  let logged;
  if (db) {
    logged = await beginEvent(db, event);
    if (logged.duplicate) return { status: 200, body: 'ok (duplicate)' };
  }
  try {
    await handleEvent(event, deps);
    if (logged) await finishEvent(db, logged.id);
    return { status: 200, body: 'ok' };
  } catch (err) {
    console.error('[webhook]', event.type, event.id, err?.status ?? err?.code, err?.message);
    if (logged) await finishEvent(db, logged.id, err?.message ?? 'error').catch(() => {});
    return { status: 500, body: 'Retry later' };
  }
}
