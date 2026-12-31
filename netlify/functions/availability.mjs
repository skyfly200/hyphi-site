// GET /api/availability  ->  { soldOut: ["slug", ...], shown: ["slug", ...], filaments: { roll: true | false } }
//
// shown: the products whose customizer the site lists (the switches on the admin page). Everything else is hidden.
//
// filaments: the rolls whose stock was switched on the admin page (products/filaments.js has the rest).
//
// Product pages ask this to show "Sold out" when a batch is used up. It only
// says which products are sold out, never how many are left (Skyler, Dec 18:
// batch sizes stay private). No database, or a database error, answers an
// empty list: checkout still enforces the cap on its own.
import catalog from '../../products/catalog.json' with { type: 'json' };
import { db } from './lib/db.mjs';
import { batchState, soldOutSlugs } from './lib/batches.mjs';
import { checkKey } from './lib/pricing.mjs';
import { shownSlugs } from './lib/shown.mjs';
import { filamentSwitches } from './lib/filaments.mjs';

export default async () => {
  let soldOut = [], shown = [], filaments = {};
  if (process.env.DATABASE_URL) {
    try {
      const key = checkKey(catalog, process.env.STRIPE_SECRET_KEY, process.env);
      const live = key.ok && key.live;
      soldOut = soldOutSlugs(await batchState(db(), { live }));
    } catch (err) {
      console.error('[availability]', err?.code, err?.message);
    }
    try { shown = await shownSlugs(db()); } catch (err) { console.error('[availability] shown', err?.code, err?.message); }
    try { filaments = await filamentSwitches(db()); } catch (err) { console.error('[availability] filaments', err?.code, err?.message); }
  }
  return new Response(JSON.stringify({ soldOut, shown, filaments }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30' },
  });
};

export const config = { path: '/api/availability' };
