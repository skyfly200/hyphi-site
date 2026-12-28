// GET /api/availability  ->  { soldOut: ["slug", ...] }
//
// Product pages ask this to show "Sold out" when a batch is used up. It only
// says which products are sold out, never how many are left (Skyler, Dec 18:
// batch sizes stay private). No database, or a database error, answers an
// empty list: checkout still enforces the cap on its own.
import catalog from '../../products/catalog.json' with { type: 'json' };
import { db } from './lib/db.mjs';
import { batchState, soldOutSlugs } from './lib/batches.mjs';
import { checkKey } from './lib/pricing.mjs';

export default async () => {
  let soldOut = [];
  if (process.env.DATABASE_URL) {
    try {
      const key = checkKey(catalog, process.env.STRIPE_SECRET_KEY, process.env);
      const live = key.ok && key.live;
      soldOut = soldOutSlugs(await batchState(db(), { live }));
    } catch (err) {
      console.error('[availability]', err?.code, err?.message);
    }
  }
  return new Response(JSON.stringify({ soldOut }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30' },
  });
};

export const config = { path: '/api/availability' };
