// POST /api/confirm  { token }  ->  { state: confirmed | already | expired | invalid }
//
// Called by the button on /subscribe/confirm/. The emailed link opens that
// page instead of confirming on GET, so email link scanners can't confirm
// addresses on their own. Confirming adds the contact to the Brevo list,
// which starts the welcome automation.
import { db } from './lib/db.mjs';
import { brevoConfig } from './lib/brevo.mjs';
import { confirm } from './lib/flows.mjs';
import { json, readBody } from './lib/http.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ state: 'error' }, 405);
  if (!process.env.DATABASE_URL) return json({ state: 'error' }, 503);
  let body;
  try { body = await readBody(req); } catch { return json({ state: 'invalid' }, 400); }
  try {
    const state = await confirm({ db: db(), brevo: brevoConfig() }, body.token);
    return json({ state });
  } catch (err) {
    console.error('[confirm] failed', err?.code, err?.message);
    return json({ state: 'error' }, 502);
  }
};

export const config = { path: '/api/confirm' };
