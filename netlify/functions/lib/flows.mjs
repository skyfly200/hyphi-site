// The multi-step flows that tie Neon, Brevo and Stripe together. Each function
// takes its dependencies as arguments, so tests run them against a local
// Postgres and a mocked Brevo.
import { sendEmail, upsertContact, blockContact } from './brevo.mjs';
import { confirmSubscription as confirmEmail, orderConfirmation, orderShipped, orderRef } from './emails.mjs';
import { requestSubscription, confirmToken, brevoAttributes, markSynced, tagCustomer, mayEmail, unsubscribeEmail } from './subscribers.mjs';
import { markPaid, claimEmail, releaseEmail, orderItems, markShipped, getOrder } from './orders.mjs';

export const siteUrl = (env, origin) => String(env.SITE_URL || origin || '').replace(/\/+$/, '');

/** Signup: record consent, then email the confirm link if the record says so. Returns the action. */
export async function subscribe({ db, brevo, env, origin, fetch }, input) {
  const r = await requestSubscription(db, input);
  if (r.action !== 'send') return r.action;
  // Without an email there is no link to click, so the wait before the next one must not start.
  const again = () => db.query(`UPDATE subscribers SET confirm_sent_at = NULL WHERE id = $1`, [r.subscriber.id]);
  const confirmUrl = `${siteUrl(env, origin)}/subscribe/confirm/?token=${r.token}`;
  try {
    const res = await sendEmail(brevo, { to: input.email.trim().toLowerCase(), email: confirmEmail({ confirmUrl }, env), tags: ['double-opt-in'] }, fetch);
    if (res.skipped) { await again(); return 'skipped'; }
  } catch (err) {
    await again();
    throw err;
  }
  return 'send';
}

/**
 * Confirm click: mark confirmed, then add the contact to the Brevo list and the
 * welcome list, which starts the welcome automation. A Brevo failure leaves
 * brevo_synced_at NULL for the admin "resync" button; the person is still confirmed.
 */
export async function confirm({ db, brevo, fetch }, token) {
  const r = await confirmToken(db, token);
  if (r.state === 'confirmed') await syncContact({ db, brevo, fetch }, r.subscriber, { unblock: true });
  return r.state;
}

/**
 * Unsubscribe from our own page. Neon is updated first, so nothing on the site
 * emails them again, then Brevo. If Brevo is down, brevo_synced_at stays empty
 * and the admin page's "Sync with Brevo" finishes it.
 */
export async function unsubscribe({ db, brevo, fetch }, email) {
  const sub = await unsubscribeEmail(db, email);
  if (sub) await syncUnsubscribe({ db, brevo, fetch }, sub);
  return !!sub;
}

export async function syncUnsubscribe({ db, brevo, fetch }, sub) {
  try {
    const res = await blockContact(brevo, sub.email, fetch);
    if (res.skipped) return false;
    await db.query('UPDATE subscribers SET brevo_synced_at = now() WHERE id = $1', [sub.id]);
    return true;
  } catch (err) {
    console.error('[brevo] unsubscribe not synced', sub.id, err?.status, err?.message);
    return false;
  }
}

/**
 * Lists a subscriber belongs on. Site signups get the welcome list once
 * (BREVO_WELCOME_LIST_ID; without it the newsletter list is the welcome trigger).
 * Imported people (Mailchimp move) never get the welcome list, and are only
 * pushed at all once a separate welcome list exists, so adding them to the
 * newsletter list can't start the welcome automation.
 */
export function contactLists(brevo, sub) {
  if (sub.imported_from && !brevo.welcomeListId) return null;
  const welcome = !sub.imported_from && !sub.welcome_sent_at;
  const listIds = [brevo.listId, welcome ? brevo.welcomeListId : null].filter(Boolean);
  return { listIds, welcome };
}

export async function syncContact({ db, brevo, fetch }, sub, { unblock = false } = {}) {
  const lists = contactLists(brevo, sub);
  if (!lists) {
    console.warn('[brevo] imported contact not synced: set BREVO_WELCOME_LIST_ID first', sub.id);
    return false;
  }
  try {
    const res = await upsertContact(brevo, {
      email: sub.email, attributes: brevoAttributes(sub), listIds: lists.listIds, unblock,
    }, fetch);
    if (!res.skipped) await markSynced(db, sub.id, res.id, lists.welcome && lists.listIds.length > 0);
    return !res.skipped;
  } catch (err) {
    console.error('[brevo] contact sync failed', sub.id, err?.status, err?.message);
    return false;
  }
}

/**
 * Admin: send a flagged (or any confirmed, imported) person the welcome email
 * by adding them to the welcome list. Only on Skyler's click.
 */
export async function sendCatchUpWelcome({ db, brevo, fetch }, email) {
  if (!brevo.welcomeListId) throw Object.assign(new Error('Set BREVO_WELCOME_LIST_ID first'), { status: 409 });
  const [sub] = await db.query(`SELECT * FROM subscribers WHERE email = $1`, [email]);
  if (!sub || sub.status !== 'confirmed') throw Object.assign(new Error('Only confirmed subscribers can get a welcome'), { status: 409 });
  const res = await upsertContact(brevo, {
    email: sub.email, attributes: brevoAttributes(sub), listIds: [brevo.listId, brevo.welcomeListId].filter(Boolean),
  }, fetch);
  if (res.skipped) throw Object.assign(new Error('Brevo is not set up'), { status: 503 });
  await markSynced(db, sub.id, res.id, true);
  await db.query(`UPDATE subscribers SET review_note = NULL WHERE id = $1`, [sub.id]);
  return { welcomed: true };
}

/**
 * A payment was captured. Writes the paid order, sends the confirmation once,
 * and handles the checkout newsletter box (only for the call that wins the
 * confirmation claim). Throws only when the confirmation
 * email failed, so the Stripe webhook returns 500 and Stripe retries.
 */
export async function recordPaid({ db, brevo, env, origin, fetch, catalog, schema }, session) {
  const { order, newlyPaid } = await markPaid(db, session, catalog, schema);
  if (!order) return { order: null };

  // The confirmation claim also gates the newsletter step, so it runs once
  // per order even when /api/order-status marked the order paid first.
  // A refund can be in before the order is: nothing to confirm then.
  if (order.status === 'refunded') return { order, newlyPaid };
  if (!order.email || !(await claimEmail(db, order.id, 'confirmation_email_at'))) return { order, newlyPaid };

  if (!(await mayEmail(db, order.email, 'transactional'))) {
    console.warn('[orders] confirmation not sent: address bounced', orderRef(order));
  } else {
    try {
      const items = await orderItems(db, order.id);
      const res = await sendEmail(brevo, {
        to: order.email, email: orderConfirmation({ order, items, siteUrl: siteUrl(env, origin) }, env),
        tags: ['order-confirmation'], idempotencyKey: `order-confirmation-${order.id}`,
      }, fetch);
      // Email is not set up: the record must not say one was sent.
      if (res.skipped) await releaseEmail(db, order.id, 'confirmation_email_at');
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
  if (!order) throw Object.assign(new Error('This order is not paid yet, or it is a pre-order that is still waiting'), { status: 409 });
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
        if (res.skipped) await releaseEmail(db, id, 'shipping_email_at');
      } catch (err) {
        await releaseEmail(db, id, 'shipping_email_at');
        throw err;
      }
    }
  }
  return { order: await getOrder(db, id), emailed };
}
