// The show or hide switch of each product (table product_shown, migration 012). No row means hidden.
import lineup from '../../../products/lineup.json' with { type: 'json' };

const known = new Set(lineup.products.map((p) => p.slug));

/** The products that are switched on, for the public /api/availability and the admin page. */
export async function shownSlugs(db) {
  return (await db.query('SELECT product_slug FROM product_shown WHERE shown ORDER BY product_slug')).map((r) => r.product_slug).filter((s) => known.has(s));
}
/** Turn one on or off. False for a product that is not in the list. */
export async function setShown(db, slug, shown) {
  if (!known.has(slug)) return false;
  await db.query(`INSERT INTO product_shown (product_slug, shown) VALUES ($1, $2)
                  ON CONFLICT (product_slug) DO UPDATE SET shown = $2, updated_at = now()`, [slug, shown]);
  return true;
}
