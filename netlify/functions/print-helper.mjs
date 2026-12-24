// /api/print-helper/*  (print/helper/run.mjs on Skyler's PC -> us)
//
//   POST next                 -> { job, keep, labels }  claims the next file to slice
//                                a job with spec.parts is one plate with several pieces
//   POST jobs/:id/sliced      { sha256, seconds, grams, accentGrams, layers, slicer, warnings }
//   POST jobs/:id/failed      { error }
//   POST jobs/:id/lost        the sliced file is gone from the PC
//
// "Authorization: Bearer <key>", with the key made on the admin page. The key
// opens these four calls only. No name, address, email or price is ever sent.
import { db } from './lib/db.mjs';
import { json, readBody } from './lib/http.mjs';
import { helperOk, helperNext, helperSliced, helperFailed, helperLost } from './lib/print.mjs';

export async function handle(req, { db, env }) {
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  try {
    const key = req.headers.get('authorization')?.match(/^Bearer (\S{20,100})$/)?.[1];
    if (!(await helperOk(db, key))) return json({ error: 'This key does not work. Make a new one on the admin page, under Print.' }, 401);
    const path = new URL(req.url).pathname.replace(/^\/api\/print-helper\/?/, '');
    if (path === 'next') return json(await helperNext(db, { live: /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? '') }));
    const [, id, what] = path.match(/^jobs\/(\d{1,15})\/(sliced|failed|lost)$/) ?? [];
    if (!id) return json({ error: 'Not found' }, 404);
    const body = (await readBody(req).catch(() => null)) ?? {};
    if (what === 'sliced') return json({ ok: await helperSliced(db, Number(id), body) });
    if (what === 'lost') return json({ ok: await helperLost(db, Number(id)) });
    return json({ state: await helperFailed(db, Number(id), body.error) });
  } catch (err) {
    if (err?.status && err.name === 'Error') return json({ error: err.message }, err.status);
    console.error('[print-helper]', err?.name, err?.code, err?.message);
    return json({ error: 'The shop had a problem. The helper will try again.' }, 500);
  }
}

export default async (req) => {
  if (!process.env.DATABASE_URL) return json({ error: 'The shop database is not connected yet.' }, 503);
  return handle(req, { db: db(), env: process.env });
};

export const config = { path: '/api/print-helper/*' };
