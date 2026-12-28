// Batch caps: stop selling a product when its current batch is used up.
//
// Skyler sets each product's batch size in /admin/ (table `batches`, migration
// 003). The size is private: shoppers only ever learn "sold out", never how
// many are left. A product with no batches row has no cap.
//
// Taken = units in this mode's orders since the batch started that are paid,
// fulfilled or shipped, plus pending checkouts that can still be paid (a
// Checkout Session lives SESSION_MINUTES, and an expired one is marked cancelled).
// Test-mode orders never count against live stock, and the other way round.
//
// Two buyers checking out the very last units at the same moment can both get
// through. At Hyphi's volume that is accepted; the admin page shows any
// overshoot as a negative "left".
import { SESSION_MINUTES } from './session.mjs';

/** A few minutes more than the session, for a payment made at the last moment. */
export const HOLD_MINUTES = SESSION_MINUTES + 9;

const TAKEN_SQL = `
  SELECT b.product_slug, b.cap, b.started_at, b.note,
         COALESCE(sum(i.quantity) FILTER (
           WHERE o.status IN ('paid', 'fulfilled', 'shipped')
              OR (o.status = 'pending' AND o.created_at > now() - make_interval(mins => ${HOLD_MINUTES}))
         ), 0)::int AS taken
  FROM batches b
  LEFT JOIN order_items i ON i.product_slug = b.product_slug
  LEFT JOIN orders o ON o.id = i.order_id AND o.livemode = $1 AND o.created_at >= b.started_at
  GROUP BY b.product_slug, b.cap, b.started_at, b.note`;

/** Map of slug -> { cap, taken, left, startedAt, note } for products that have a cap. */
export async function batchState(db, { live = false } = {}) {
  const rows = await db.query(TAKEN_SQL, [!!live]);
  return new Map(rows.map(r => [r.product_slug, {
    cap: r.cap, taken: r.taken, left: r.cap - r.taken, startedAt: r.started_at, note: r.note,
  }]));
}

/**
 * Check priced cart lines against the caps. Returns { ok: true } or
 * { ok: false, slug, name, soldOut } where soldOut is true when nothing is left.
 */
export function checkLines(state, lines) {
  const want = new Map();
  for (const l of lines) {
    const slug = l.product.slug;
    want.set(slug, { name: l.product.name, qty: (want.get(slug)?.qty ?? 0) + l.qty });
  }
  for (const [slug, w] of want) {
    const b = state.get(slug);
    if (b && w.qty > b.left) return { ok: false, slug, name: w.name, soldOut: b.left <= 0 };
  }
  return { ok: true };
}

/** The buyer-facing message. Never says how many are left. */
export function batchMessage(r) {
  return r.soldOut
    ? `${r.name} is sold out for this batch. Join the list on its page to hear when the next batch opens.`
    : `There aren't enough ${r.name} left in this batch for that quantity. Try fewer.`;
}

/** Slugs whose batch is used up (for the public /api/availability). */
export function soldOutSlugs(state) {
  return [...state].filter(([, b]) => b.left <= 0).map(([slug]) => slug).sort();
}

/**
 * Set or change a product's cap. `restart: true` starts a new batch now, so
 * earlier orders stop counting. cap null removes the cap.
 */
export async function setBatch(db, slug, { cap, restart = false, note } = {}) {
  if (cap === null) {
    await db.query('DELETE FROM batches WHERE product_slug = $1', [slug]);
    return null;
  }
  if (!Number.isInteger(cap) || cap < 0 || cap > 100000) throw new RangeError('cap must be a whole number from 0 to 100000');
  const rows = await db.query(
    `INSERT INTO batches (product_slug, cap, note) VALUES ($1, $2, $3)
     ON CONFLICT (product_slug) DO UPDATE SET
       cap = EXCLUDED.cap,
       note = COALESCE(EXCLUDED.note, batches.note),
       started_at = CASE WHEN $4 THEN now() ELSE batches.started_at END,
       updated_at = now()
     RETURNING product_slug, cap, started_at, note`,
    [slug, cap, note ?? null, !!restart]);
  return rows[0];
}
