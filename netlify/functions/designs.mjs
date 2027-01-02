// POST /api/designs  { slug, settings, source: 'share' | 'cart' }  ->  { id }
//
// Saves a design when someone copies its link or puts it in their cart.
// Unfinished designs stay in the visitor's browser (products/designs.js).
// Nothing about the visitor is stored: no address, no cookie, no account.
//
// Saving is never in the visitor's way: the pages don't wait for the answer.
import catalog from '../../products/catalog.json' with { type: 'json' };
import schema from '../../products/design-schema.json' with { type: 'json' };
import { db } from './lib/db.mjs';
import { cleanDesign, saveDesign } from './lib/designs.mjs';
import { json, readBody } from './lib/http.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!process.env.DATABASE_URL) return json({ error: 'Not set up' }, 503);
  let body;
  try { body = await readBody(req); } catch { return json({ error: 'Bad request' }, 400); }
  const source = body?.source === 'cart' ? 'cart' : 'share';
  const design = cleanDesign({ schema, catalog }, body?.slug, body?.settings);
  if (!design || !design.details.length) return json({ error: 'Unknown design' }, 400);
  try {
    if (!(await saveDesign(db(), design, source))) return json({ error: 'Try again later' }, 429);
    return json({ id: design.id });
  } catch (err) {
    console.error('[designs]', err?.code, err?.message);
    return json({ error: 'Not saved' }, 502);
  }
};

export const config = { path: '/api/designs' };
