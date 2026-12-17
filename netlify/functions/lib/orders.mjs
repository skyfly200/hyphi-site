// Order records in Neon, written from Stripe Checkout Sessions.
//
// Flow: /api/checkout inserts a `pending` order (with its priced lines) before
// the buyer pays. The Stripe webhook (and /api/order-status, whichever is
// first) turns it `paid` once settle() captures the card hold. Every write is
// safe to repeat: rows key on the Checkout Session id, status changes are
// guarded by the current status, and emails are claimed with a timestamp
// column before sending, so a retry never double-sends.
import { priceCart } from './pricing.mjs';

/** Insert a pending order for a new Checkout Session. Does nothing if it exists. */
export async function createPendingOrder(db, { sessionId, livemode, currency, lines, newsletter = false }) {
  const subtotal = lines.reduce((s, l) => s + l.unitAmount * l.qty, 0);
  const items = lines.map(l => ({
    product_slug: l.product.slug, product_name: l.product.name, config: l.options ?? {},
    description: l.description || null, quantity: l.qty, unit_price_cents: l.unitAmount,
  }));
  const rows = await db.query(
    `WITH o AS (
       INSERT INTO orders (stripe_checkout_session_id, livemode, currency, subtotal_cents, total_cents, newsletter_opt_in)
       VALUES ($1, $2, $3, $4, $4, $5)
       ON CONFLICT (stripe_checkout_session_id) DO NOTHING RETURNING id)
     INSERT INTO order_items (order_id, product_slug, product_name, config, description, quantity, unit_price_cents)
     SELECT o.id, x.product_slug, x.product_name, x.config, x.description, x.quantity, x.unit_price_cents
     FROM o, jsonb_to_recordset($6::jsonb)
       AS x(product_slug text, product_name text, config jsonb, description text, quantity int, unit_price_cents int)
     RETURNING order_id`,
    [sessionId, !!livemode, currency, subtotal, !!newsletter, JSON.stringify(items)]);
  return rows[0]?.order_id ?? null;
}

/** The buyer-facing fields of a finished Checkout Session. */
export function sessionFacts(session) {
  const ship = session.collected_information?.shipping_details ?? session.shipping_details ?? null;
  const rate = session.shipping_cost?.shipping_rate;
  const pi = session.payment_intent;
  return {
    email: session.customer_details?.email?.trim().toLowerCase() || null,
    payment_intent: typeof pi === 'object' && pi ? pi.id : (pi ?? null),
    subtotal: session.amount_subtotal ?? 0,
    shipping: session.shipping_cost?.amount_total ?? 0,
    tax: session.total_details?.amount_tax ?? 0,
    total: session.amount_total ?? 0,
    shipping_name: ship?.name ?? session.customer_details?.name ?? null,
    shipping_address: ship?.address ?? null,
    shipping_service: rate && typeof rate === 'object' ? rate.display_name : null,
    newsletter: session.metadata?.newsletter === 'yes',
  };
}

/** Lines from the session's `cart` metadata, for a paid session with no pending row. */
function linesFromMetadata(catalog, session) {
  try {
    const cart = JSON.parse(session.metadata?.cart ?? '[]');
    return priceCart(catalog, cart.map(([slug, qty, options]) => ({ slug, qty, options })));
  } catch (err) {
    console.warn('[orders] could not rebuild lines from metadata', session.id, err?.message);
    return [];
  }
}

/**
 * Record a captured payment. Returns { order, newlyPaid }.
 * If checkout never wrote a pending row (DB was down then), the row is
 * rebuilt from the session's cart metadata, re-priced from the catalog.
 */
export async function markPaid(db, session, catalog) {
  const f = sessionFacts(session);
  const exists = await db.query(`SELECT id FROM orders WHERE stripe_checkout_session_id = $1`, [session.id]);
  if (!exists.length) {
    await createPendingOrder(db, {
      sessionId: session.id, livemode: session.livemode, currency: session.currency,
      lines: linesFromMetadata(catalog, session), newsletter: f.newsletter,
    });
  }
  const [paid] = await db.query(
    `UPDATE orders SET status = 'paid', paid_at = now(), email = $2, stripe_payment_intent_id = $3,
       subtotal_cents = $4, shipping_cents = $5, tax_cents = $6, total_cents = $7,
       shipping_name = $8, shipping_address = $9, shipping_service = $10, livemode = $11,
       newsletter_opt_in = newsletter_opt_in OR $12, cancel_reason = NULL
     WHERE stripe_checkout_session_id = $1 AND status IN ('pending', 'cancelled')
     RETURNING *`,
    [session.id, f.email, f.payment_intent, f.subtotal, f.shipping, f.tax, f.total,
     f.shipping_name, f.shipping_address, f.shipping_service, !!session.livemode, f.newsletter]);
  if (paid) return { order: paid, newlyPaid: true };
  const [order] = await db.query(`SELECT * FROM orders WHERE stripe_checkout_session_id = $1`, [session.id]);
  return { order, newlyPaid: false };
}

/** Checkout expired, or settle() released the hold. Only touches pending orders. */
export async function markCancelled(db, sessionId, reason) {
  const [row] = await db.query(
    `UPDATE orders SET status = 'cancelled', cancel_reason = $2
     WHERE stripe_checkout_session_id = $1 AND status = 'pending' RETURNING id`, [sessionId, reason ?? null]);
  return row ?? null;
}

/** charge.refunded: record the refunded total; a full refund sets status refunded. */
export async function applyRefund(db, charge) {
  const pi = typeof charge.payment_intent === 'object' ? charge.payment_intent?.id : charge.payment_intent;
  if (!pi) return null;
  const [row] = await db.query(
    `UPDATE orders SET refunded_cents = $2::int,
       status = CASE WHEN $2::int >= $3::int THEN 'refunded' ELSE status END
     WHERE stripe_payment_intent_id = $1 RETURNING id, status, refunded_cents`,
    [pi, charge.amount_refunded ?? 0, charge.amount_captured || charge.amount || 0]);
  return row ?? null;
}

const EMAIL_COLUMNS = new Set(['confirmation_email_at', 'shipping_email_at']);

/** Claim the right to send one order email. True for exactly one caller. */
export async function claimEmail(db, orderId, column) {
  if (!EMAIL_COLUMNS.has(column)) throw new Error('bad email column');
  const rows = await db.query(`UPDATE orders SET ${column} = now() WHERE id = $1 AND ${column} IS NULL RETURNING id`, [orderId]);
  return rows.length === 1;
}
/** Give the claim back after a failed send, so a retry can try again. */
export async function releaseEmail(db, orderId, column) {
  if (!EMAIL_COLUMNS.has(column)) throw new Error('bad email column');
  await db.query(`UPDATE orders SET ${column} = NULL WHERE id = $1`, [orderId]);
}

export async function orderItems(db, orderId) {
  return db.query(`SELECT * FROM order_items WHERE order_id = $1 ORDER BY id`, [orderId]);
}

export async function getOrder(db, id) {
  const [order] = await db.query(`SELECT * FROM orders WHERE id = $1`, [id]);
  return order ?? null;
}

export async function orderBySession(db, sessionId) {
  const [order] = await db.query(`SELECT * FROM orders WHERE stripe_checkout_session_id = $1`, [sessionId]);
  return order ?? null;
}

export async function listOrders(db, { status, limit = 100 } = {}) {
  return db.query(
    `SELECT o.*, COALESCE(json_agg(json_build_object('name', i.product_name, 'description', i.description, 'qty', i.quantity))
              FILTER (WHERE i.id IS NOT NULL), '[]') AS items
     FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
     WHERE ($1::text IS NULL OR o.status = $1)
     GROUP BY o.id ORDER BY o.created_at DESC LIMIT $2`, [status ?? null, Math.min(Number(limit) || 100, 500)]);
}

/** Paid -> fulfilled (packed). */
export async function markFulfilled(db, id) {
  const [row] = await db.query(`UPDATE orders SET status = 'fulfilled' WHERE id = $1 AND status = 'paid' RETURNING *`, [id]);
  return row ?? null;
}

/** Paid or fulfilled -> shipped, with tracking. Re-running updates the tracking only. */
export async function markShipped(db, id, { carrier, number }) {
  const [row] = await db.query(
    `UPDATE orders SET status = 'shipped', shipped_at = COALESCE(shipped_at, now()), tracking_carrier = $2, tracking_number = $3
     WHERE id = $1 AND status IN ('paid', 'fulfilled', 'shipped') RETURNING *`,
    [id, String(carrier ?? '').slice(0, 40) || null, String(number ?? '').slice(0, 80)]);
  return row ?? null;
}

// ── Stripe event log (webhook idempotency) ─────────────────────────────────

/**
 * Record an incoming event. Returns { id, duplicate }. duplicate is true when
 * a previous delivery of the same event already finished.
 */
export async function beginEvent(db, event) {
  const [row] = await db.query(
    `INSERT INTO stripe_events (stripe_event_id, type, livemode, payload) VALUES ($1, $2, $3, $4)
     ON CONFLICT (stripe_event_id) DO UPDATE SET error = stripe_events.error
     RETURNING id, processed_at`, [event.id, event.type, !!event.livemode, event]);
  return { id: row.id, duplicate: row.processed_at != null };
}

export async function finishEvent(db, id, error) {
  if (error) await db.query(`UPDATE stripe_events SET error = $2 WHERE id = $1`, [id, String(error).slice(0, 1000)]);
  else await db.query(`UPDATE stripe_events SET processed_at = now(), error = NULL WHERE id = $1`, [id]);
}
