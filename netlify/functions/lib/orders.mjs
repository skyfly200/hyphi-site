// Order records in Neon, written from Stripe Checkout Sessions.
//
// Flow: /api/checkout inserts a `pending` order (with its priced lines) before
// the buyer pays. The Stripe webhook (and /api/order-status, whichever is
// first) turns it `paid` once settle() captures the card hold. Every write is
// safe to repeat: rows key on the Checkout Session id, status changes are
// guarded by the current status, and emails are claimed with a timestamp
// column before sending, so a retry never double-sends.
import { priceLine } from './pricing.mjs';
import { attachDesigns, storeDesigns } from './designs.mjs';

/** Insert a pending order for a new Checkout Session. Does nothing if it exists. */
export async function createPendingOrder(db, { sessionId, livemode, currency, lines, newsletter = false }) {
  const subtotal = lines.reduce((s, l) => s + l.unitAmount * l.qty, 0);
  await storeDesigns(db, lines.map(l => l.design));
  const items = lines.map(l => ({
    product_slug: l.product.slug, product_name: l.product.name, config: l.options ?? {},
    description: l.description || null, quantity: l.qty, unit_price_cents: l.unitAmount,
    design_id: l.design?.id ?? null, preorder: l.product.status === 'preorder',
  }));
  const rows = await db.query(
    `WITH o AS (
       INSERT INTO orders (stripe_checkout_session_id, livemode, currency, subtotal_cents, total_cents, newsletter_opt_in)
       VALUES ($1, $2, $3, $4, $4, $5)
       ON CONFLICT (stripe_checkout_session_id) DO NOTHING RETURNING id)
     INSERT INTO order_items (order_id, product_slug, product_name, config, description, quantity, unit_price_cents, design_id, preorder)
     SELECT o.id, x.product_slug, x.product_name, x.config, x.description, x.quantity, x.unit_price_cents, x.design_id, x.preorder
     FROM o, jsonb_to_recordset($6::jsonb)
       AS x(product_slug text, product_name text, config jsonb, description text, quantity int, unit_price_cents int, design_id text, preorder boolean)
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
    // Before tax: Stripe counts the tax on shipping in amount_tax too.
    shipping: session.shipping_cost?.amount_subtotal ?? session.shipping_cost?.amount_total ?? 0,
    tax: session.total_details?.amount_tax ?? 0,
    total: session.amount_total ?? 0,
    shipping_name: ship?.name ?? session.customer_details?.name ?? null,
    shipping_address: ship?.address ?? null,
    shipping_service: rate && typeof rate === 'object' ? rate.display_name : null,
    newsletter: session.metadata?.newsletter === 'yes',
  };
}

/**
 * One paid line from its metadata. The buyer paid for it, so it is kept even if
 * the catalog has since changed, and at the price that was charged.
 */
function rebuildLine(catalog, [slug, qty, options, unitAmount]) {
  try {
    const line = priceLine(catalog, { slug, qty, options });
    return { ...line, unitAmount: unitAmount ?? line.unitAmount };
  } catch {
    const product = catalog.products.find(p => p.slug === slug) ?? { slug: String(slug), name: String(slug) };
    const names = Object.entries(options ?? {}).map(([id, v]) => {
      const o = product.options?.find(x => x.id === id);
      return `${o?.label ?? id}: ${o?.choices.find(c => c.id === v)?.label ?? v}`;
    });
    return { product, qty, options: options ?? {}, unitAmount: unitAmount ?? 0, description: names.join(' · ') };
  }
}

/** Lines from the session's metadata (lib/session.mjs), for a paid session with no pending row. */
function linesFromMetadata(catalog, schema, session) {
  const meta = session.metadata ?? {};
  try {
    const cart = [];
    for (let i = 0; meta[`cart_${i}`]; i++) cart.push(JSON.parse(meta[`cart_${i}`]));
    const lines = cart.map(l => rebuildLine(catalog, l));
    if (!schema) return lines;
    const designs = lines.map((_, i) => {
      try { return { design: JSON.parse(meta[`design_${i}`]) }; } catch { return {}; }
    });
    return attachDesigns({ catalog, schema }, lines, designs);
  } catch (err) {
    console.warn('[orders] could not rebuild lines from metadata', session.id, err?.message);
    return [];
  }
}

/** Written on a paid order whose items are not known, so it is never packed as an empty box. */
const NO_ITEMS = 'The items of this order were not saved. Open the payment in Stripe to see them.';

/** A refund that Stripe reported before this order was recorded. */
async function missedRefund(db, order) {
  if (!order.stripe_payment_intent_id) return null;
  const [ev] = await db.query(
    `SELECT payload->'data'->'object' AS charge FROM stripe_events
     WHERE type = 'charge.refunded' AND payload->'data'->'object'->>'payment_intent' = $1
     ORDER BY (payload->'data'->'object'->>'amount_refunded')::bigint DESC NULLS LAST LIMIT 1`, [order.stripe_payment_intent_id]);
  return ev && applyRefund(db, ev.charge);
}

/**
 * Record a captured payment. Returns { order, newlyPaid }.
 * If checkout never wrote a pending row (DB was down then), the row is
 * rebuilt from the session's cart metadata, at the prices that were charged.
 */
export async function markPaid(db, session, catalog, schema) {
  const f = sessionFacts(session);
  const exists = await db.query(`SELECT id FROM orders WHERE stripe_checkout_session_id = $1`, [session.id]);
  if (!exists.length) {
    const lines = linesFromMetadata(catalog, schema, session);
    await createPendingOrder(db, {
      sessionId: session.id, livemode: session.livemode, currency: session.currency, lines, newsletter: f.newsletter,
    });
    if (!lines.length) await db.query(`UPDATE orders SET notes = $2 WHERE stripe_checkout_session_id = $1 AND notes IS NULL`, [session.id, NO_ITEMS]);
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
  if (paid) return { order: (await missedRefund(db, paid)) ? await getOrder(db, paid.id) : paid, newlyPaid: true };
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

/** charge.refunded: record the refunded total; a full refund sets status refunded. Events can arrive out of order. */
export async function applyRefund(db, charge) {
  const pi = typeof charge.payment_intent === 'object' ? charge.payment_intent?.id : charge.payment_intent;
  if (!pi) return null;
  const [row] = await db.query(
    `UPDATE orders SET refunded_cents = GREATEST(refunded_cents, $2::int),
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

// A paid order with a pre-order item waits until it is released.
const WAITING = `(o.preorder_released_at IS NULL AND EXISTS (SELECT 1 FROM order_items w WHERE w.order_id = o.id AND w.preorder))`;

/** The lists on the admin page. */
export const VIEWS = {
  pack: `o.status = 'paid' AND NOT ${WAITING}`,
  preorder: `o.status = 'paid' AND ${WAITING}`,
  packed: `o.status = 'fulfilled'`,
  shipped: `o.status = 'shipped'`,
  unpaid: `o.status IN ('pending', 'cancelled')`,
  refunded: `o.status = 'refunded'`,
  all: 'true',
};

export async function listOrders(db, { view = 'all', limit = 200 } = {}) {
  const where = Object.hasOwn(VIEWS, view) ? VIEWS[view] : VIEWS.all;
  // Work to do comes oldest first; everything else newest first.
  const order = view === 'pack' || view === 'preorder' ? 'o.created_at' : 'o.created_at DESC';
  return db.query(
    `SELECT o.*, o.status = 'paid' AND ${WAITING} AS waiting,
            COALESCE(json_agg(json_build_object('slug', i.product_slug, 'name', i.product_name, 'description', i.description,
              'qty', i.quantity, 'cents', i.unit_price_cents, 'preorder', i.preorder, 'design', i.design_id,
              'settings', d.settings, 'details', d.details, 'fingerprint', d.fingerprint) ORDER BY i.id)
              FILTER (WHERE i.id IS NOT NULL), '[]') AS items
     FROM orders o LEFT JOIN order_items i ON i.order_id = o.id LEFT JOIN designs d ON d.id = i.design_id
     WHERE ${where}
     GROUP BY o.id ORDER BY ${order} LIMIT $1`, [limit]);
}

/** Orders and money per view, for the page's tabs. */
export async function orderCounts(db) {
  const cols = Object.entries(VIEWS).map(([k, sql]) => `count(*) FILTER (WHERE ${sql})::int AS "${k}"`).join(', ');
  const [row] = await db.query(
    `SELECT ${cols}, COALESCE(sum(o.total_cents - o.refunded_cents) FILTER (WHERE o.status IN ('paid', 'fulfilled', 'shipped')), 0)::int AS net_cents
     FROM orders o`);
  return row;
}

/** Waiting pre-orders per product, and how many people asked for updates on each. */
export async function preorderSummary(db) {
  const waiting = await db.query(
    `SELECT i.product_slug AS slug, max(i.product_name) AS name, count(DISTINCT o.id)::int AS orders, sum(i.quantity)::int AS units, min(o.created_at) AS oldest
     FROM orders o JOIN order_items i ON i.order_id = o.id
     WHERE i.preorder AND ${VIEWS.preorder} GROUP BY i.product_slug ORDER BY oldest`);
  const interest = await db.query(
    `SELECT slug, count(*)::int AS people FROM subscribers, unnest(interests) AS slug
     WHERE status = 'confirmed' GROUP BY slug ORDER BY people DESC`);
  return { waiting, interest };
}

/** The pre-order is ready to build or pack: move it to the orders to pack. */
export async function releasePreorder(db, id) {
  const [row] = await db.query(
    `UPDATE orders o SET preorder_released_at = now() WHERE o.id = $1 AND ${VIEWS.preorder} RETURNING o.id`, [id]);
  return row ?? null;
}

/**
 * Release the waiting orders whose pre-order items are all this product. An
 * order that also waits for another product stays, to be released on its own.
 * Returns how many were released.
 */
export async function releaseProduct(db, slug) {
  const rows = await db.query(
    `UPDATE orders o SET preorder_released_at = now()
     WHERE ${VIEWS.preorder} AND EXISTS (SELECT 1 FROM order_items p WHERE p.order_id = o.id AND p.preorder AND p.product_slug = $1)
       AND NOT EXISTS (SELECT 1 FROM order_items p WHERE p.order_id = o.id AND p.preorder AND p.product_slug <> $1)
     RETURNING o.id`, [slug]);
  return rows.length;
}

/** Skyler's own note on an order. Buyers never see it. */
export async function setNotes(db, id, notes) {
  const [row] = await db.query(`UPDATE orders SET notes = $2 WHERE id = $1 RETURNING id, notes`,
    [id, String(notes ?? '').trim().slice(0, 2000) || null]);
  return row ?? null;
}

/** Paid -> fulfilled (packed). A waiting pre-order must be released first. */
export async function markFulfilled(db, id) {
  const [row] = await db.query(`UPDATE orders o SET status = 'fulfilled' WHERE o.id = $1 AND ${VIEWS.pack} RETURNING o.*`, [id]);
  return row ?? null;
}

/** Paid (and not a waiting pre-order) or fulfilled -> shipped, with tracking. Re-running updates the tracking only. */
export async function markShipped(db, id, { carrier, number }) {
  const [row] = await db.query(
    `UPDATE orders o SET status = 'shipped', shipped_at = COALESCE(shipped_at, now()), tracking_carrier = $2, tracking_number = $3
     WHERE o.id = $1 AND (o.status IN ('fulfilled', 'shipped') OR (${VIEWS.pack})) RETURNING o.*`,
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
