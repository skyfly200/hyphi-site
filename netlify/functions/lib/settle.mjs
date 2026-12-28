// Capture-or-cancel for finished checkouts.
//
// Checkout Sessions are created with payment_intent_data.capture_method=manual,
// so a finished checkout only places a hold on the buyer's card. settle()
// then looks at what the buyer actually chose for shipping:
//   - a live EasyPost rate quoted for the same country and postal code: capture
//   - anything else (the $0 placeholder, a rate for another address): cancel
//     the hold, so the buyer is never charged
// This closes the gap where the browser never ran the shipping update (script
// blocked, network drop, someone calling Stripe.js by hand) and the order
// would otherwise go through with $0 shipping.
//
// It runs from the Stripe webhook and from the success page (/api/order-status),
// whichever comes first. It is safe to run twice: it reads the PaymentIntent's
// state first, and if a capture or cancel races with another call, it reads
// the state again. A hold that is still there after that is an error, so the
// webhook answers 500 and Stripe tries again. If neither ever runs, the card hold simply expires after
// about 7 days and nothing is charged.
import { stripeRequest } from './stripe.mjs';

/** Postal codes compare without spaces or dashes; US ZIP+4 compares on the 5-digit ZIP. */
export function postalKey(country, postal) {
  const p = String(postal ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${String(country ?? '').toUpperCase()}:${country === 'US' ? p.slice(0, 5) : p}`;
}

/** The address the shipping rate is checked against, from either Stripe field name. */
function shippedTo(session) {
  return session.collected_information?.shipping_details?.address
    ?? session.shipping_details?.address
    ?? session.customer_details?.address
    ?? null;
}

/**
 * Why this session's shipping can't be charged, or null if it's fine.
 * Expects shipping_cost.shipping_rate expanded to an object.
 */
export function shippingProblem(session) {
  const cost = session.shipping_cost;
  if (!cost) return 'no shipping rate was chosen';
  const rate = cost.shipping_rate;
  const meta = (rate && typeof rate === 'object' ? rate.metadata : null) ?? {};
  if (meta.source !== 'easypost') return 'shipping was never priced (placeholder rate)';
  if (!(cost.amount_subtotal > 0)) return 'shipping rate was $0';
  const to = shippedTo(session);
  if (meta.quoted_for && to && meta.quoted_for !== postalKey(to.country, to.postal_code)) {
    return 'shipping was priced for a different address';
  }
  return null;
}

const STATE_BY_PI = {
  succeeded: 'paid',
  canceled: 'not_charged',
  processing: 'pending',
  requires_action: 'pending',
  requires_confirmation: 'pending',
  requires_payment_method: 'pending',
};

/**
 * Settle one Checkout Session. Returns { state, reason?, session } where state is
 * paid | not_charged | pending | open | expired.
 */
export async function settle(key, sessionId) {
  const session = await stripeRequest(key, 'GET',
    `/checkout/sessions/${encodeURIComponent(sessionId)}?expand%5B%5D=payment_intent&expand%5B%5D=shipping_cost.shipping_rate`);
  if (session.status === 'open') return { state: 'open', session };
  if (session.status === 'expired') return { state: 'expired', session };

  const pi = session.payment_intent;
  if (!pi || typeof pi !== 'object') return { state: 'pending', session };
  const shipping = shippingProblem(session);

  if (pi.status !== 'requires_capture') {
    return { state: STATE_BY_PI[pi.status] ?? 'pending', reason: pi.status === 'canceled' ? shipping : undefined, session };
  }

  try {
    if (shipping) {
      await stripeRequest(key, 'POST', `/payment_intents/${pi.id}/cancel`, { cancellation_reason: 'abandoned' });
      console.warn('[settle] hold released, not charged:', shipping, session.id);
      return { state: 'not_charged', reason: shipping, session };
    }
    await stripeRequest(key, 'POST', `/payment_intents/${pi.id}/capture`);
    return { state: 'paid', session };
  } catch (err) {
    // Most likely another call settled it a moment ago. Read it again.
    console.warn('[settle] capture/cancel failed, re-reading', session.id, err?.message);
    const fresh = await stripeRequest(key, 'GET', `/payment_intents/${pi.id}`);
    // Still only a hold: Stripe was busy or down, or another call holds the lock.
    // Say so, so the webhook answers 500 and Stripe sends the event again.
    if (fresh.status === 'requires_capture') throw Object.assign(err, { unsettled: true });
    return { state: STATE_BY_PI[fresh.status] ?? 'pending', reason: fresh.status === 'canceled' ? shipping : undefined, session };
  }
}
