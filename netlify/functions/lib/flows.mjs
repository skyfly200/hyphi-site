// The multi-step flows that tie Neon, Brevo and Stripe together. Each function
// takes its dependencies as arguments, so tests run them against a local
// Postgres and a mocked Brevo.
import { sendEmail, upsertContact } from './brevo.mjs';
import { confirmSubscription as confirmEmail, orderConfirmation, orderShipped, orderRef } from './emails.mjs';
import { requestSubscription, confirmToken, brevoAttributes, markSynced, tagCustomer, mayEmail } from './subscribers.mjs';
import { markPaid, claimEmail, releaseEmail, orderItems, markShipped, getOrder } from './orders.mjs';

export const siteUrl = (env, origin) => String(env.SITE_URL || origin || '').replace(/\/+$/, '');

/** Signup: record consent, then email the confirm link if the record says so. Returns the action. */
export async function subscribe({ db, brevo, env, origin, fetch }, input) {
  const r = await requestSubscription(db, input);
  if (r.action !== 'send') return r.action;
  const confirmUrl = `${siteUrl(env, origin)}/subscribe/confirm/?token=${r.token}`;
  try {
    await sendEmail(brevo, { to: input.email.trim().toLowerCase(), email: confirmEmail({ confirmUrl }, env), tags: ['double-opt-in'] }, fetch);
  } catch (err) {
    // Let them try again right away instead of waiting out the resend throttle.
    await db.query(`UPDATE subscribers SET confirm_sent_at = NULL WHERE id = $1`, [r.subscriber.id]);
    throw err;
  }
  return 'send';
}

/**
 * Confirm click: mark confirmed, then add the contact to the Brevo list, which
 * starts the welcome automation. A Brevo failure leaves brevo_synced_at NULL
 * for the admin "resync" button; the person is still confirmed.
 */
export async function confirm({ db, brevo, fetch }, token) {
  const r = await confirmToken(db, token);
  if (r.state === 'confirmed') await syncContact({ db, brevo, fetch }, r.subscriber);
  return r.state;
}

export async function syncContact({ db, brevo, fetch }, sub) {
  try {
    const res = await upsertContact(brevo, {
      email: sub.email, attributes: brevoAttributes(sub), listIds: brevo.listId ? [brevo.listId] : [],
    }, fetch);
    if (!res.skipped) await markSynced(db, sub.id, res.id);
    return !res.skipped;
  } catch (err) {
    console.error('[brevo] contact sync failed', sub.id, err?.status, err?.message);
    return false;
  }
}

/**
 * A payment was captured. Writes the paid order, sends the confirmation once,
 * and handles the checkout newsletter box (only for the call that wins the
 * confirmation claim). Throws only when the confirmation
 * email failed, so the Stripe webhook returns 500 and Stripe retries.
 */
export async function recordPaid({ db, brevo, env, origin, fetch, catalog }, session) {
  const { order, newlyPaid } = await markPaid(db, session, catalog);
  if (!order) return { order: null };

  // The confirmation claim also gates the newsletter step, so it runs once
  // per order even when /api/order-status marked the order paid first.
  if (!order.email || !(await claimEmail(db, order.id, 'confirmation_email_at'))) return { order, newlyPaid };

  if (!(await mayEmail(db, order.email, 'transactional'))) {
    console.warn('[orders] confirmation not sent: address bounced', orderRef(order));
  } else {
    try {
      const items = await orderItems(db, order.id);
      await sendEmail(brevo, {
        to: order.email, email: orderConfirmation({ order, items, siteUrl: siteUrl(env, origin) }, env),
        tags: ['order-confirmation'], idempotencyKey: `order-confirmation-${order.id}`,
      }, fetch);
    } catch (err) {
      await releaseEmail(db, order.id, 'confirmation_email_at');
      throw err;
    }
  }

  // Newsletter box and customer tag: best effort, never blocks the order.
  try {
    if (order.newsletter_opt_in) {
      await subscribe({ db, brevo, env, origin, fetch }, { email: order.email, source: 'checkout', interests: [] });
    }
    const sub = await tagCustomer(db, order.email);
    if (sub) await syncContact({ db, brevo, fetch }, sub);
  } catch (err) {
    console.error('[orders] newsletter step failed', order.id, err?.message);
  }
  return { order, newlyPaid };
}

/**
 * Admin "ship": record tracking and email the buyer once. A second call with
 * new tracking updates the record but does not email again unless resend=true.
 */
export async function ship({ db, brevo, env, fetch }, id, { carrier, number, resend = false }) {
  if (!number) throw Object.assign(new Error('Tracking number is required'), { status: 400 });
  const order = await markShipped(db, id, { carrier, number });
  if (!order) throw Object.assign(new Error('Order is not paid, or does not exist'), { status: 409 });
  if (resend) await releaseEmail(db, id, 'shipping_email_at');
  let emailed = false;
  if (order.email && await claimEmail(db, id, 'shipping_email_at')) {
    if (await mayEmail(db, order.email, 'transactional')) {
      try {
        const items = await orderItems(db, id);
        const res = await sendEmail(brevo, {
          to: order.email, email: orderShipped({ order, items }, env),
          tags: ['order-shipped'], idempotencyKey: `order-shipped-${id}-${number}`,
        }, fetch);
        emailed = !res.skipped;
      } catch (err) {
        await releaseEmail(db, id, 'shipping_email_at');
        throw err;
      }
    }
  }
  return { order: await getOrder(db, id), emailed };
}
