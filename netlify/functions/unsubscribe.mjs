// POST /api/unsubscribe  { email }  ->  { ok }
//
// The form on /unsubscribe/. One step: no sign-in, no reason asked, no "are you
// sure" email. It takes effect in Neon at once and is passed on to Brevo. The
// answer is the same for every address, so it never shows who is on the list.
// Marketing emails also carry Brevo's own one-click link, which comes back
// through /api/brevo-webhook.
import { db } from './lib/db.mjs';
import { brevoConfig } from './lib/brevo.mjs';
import { unsubscribe } from './lib/flows.mjs';
import { normalizeEmail } from './lib/subscribers.mjs';
import { json, readBody } from './lib/http.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  // Without JavaScript the form posts here directly and gets a page back.
  const isJson = (req.headers.get('content-type') ?? '').includes('json');
  const reply = (body, status, page) => (isJson ? json(body, status)
    : new Response(null, { status: 303, headers: { location: `/unsubscribe/?status=${page}` } }));
  let body;
  try { body = await readBody(req); } catch { return reply({ error: 'Bad request' }, 400, 'error'); }
  const email = normalizeEmail(body?.email);
  if (!email) return reply({ error: 'Please enter a valid email address.' }, 400, 'invalid');
  if (!process.env.DATABASE_URL) return reply({ error: 'This page is not working right now. Email inquiry@hyphi.art and we will take you off the list.' }, 503, 'error');
  try {
    console.log('[unsubscribe]', await unsubscribe({ db: db(), brevo: brevoConfig() }, email));
    return reply({ ok: true }, 200, 'done');
  } catch (err) {
    console.error('[unsubscribe] failed', err?.code, err?.message);
    return reply({ error: 'That did not work. Try again in a minute, or email inquiry@hyphi.art.' }, 502, 'error');
  }
};

export const config = { path: '/api/unsubscribe' };
