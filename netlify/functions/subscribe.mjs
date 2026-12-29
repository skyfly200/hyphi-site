// POST /api/subscribe  { email, source?, interest?, website? }  ->  { ok }
//
// Newsletter signup with double opt-in. Records consent in Neon and emails a
// confirm link through Brevo. The answer is the same whether the address is
// new, pending, confirmed or suppressed, so the form never reveals who is on
// the list. `website` is a honeypot: people leave it empty, bots fill it.
//
// A plain HTML form post (no JavaScript) gets a 303 to /subscribe/ instead of JSON.
import { db } from './lib/db.mjs';
import { brevoConfig, setupReport } from './lib/brevo.mjs';
import { subscribe } from './lib/flows.mjs';
import { normalizeEmail } from './lib/subscribers.mjs';
import { json, readBody, clientIp } from './lib/http.mjs';

export default async (req, context) => {
  // On a deploy preview, before launch, opening this address says which email settings are missing and if Brevo takes the key. It never holds a value.
  const preview = context?.deploy?.context === 'deploy-preview' && !/^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? '');
  if (req.method === 'GET' && preview) return json({ error: 'Method not allowed', setup: await setupReport(brevoConfig()) }, 405);
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const reply = (req.headers.get('content-type') ?? '').includes('json') ? json
    : (body, status = 200) => new Response(null, { status: 303, headers: {
      location: `/subscribe/${status === 200 ? '' : status === 400 ? '?status=invalid' : '?status=error'}` } });
  return handle(req, context, reply);
};

async function handle(req, context, json) {
  if (!process.env.DATABASE_URL) {
    console.error('[subscribe] DATABASE_URL is not set');
    return json({ error: 'Sign-up is not available right now. Please try again later.' }, 503);
  }
  // No email, no confirm link: say so instead of "check your inbox".
  const brevo = brevoConfig();
  if (!brevo.key || !brevo.sender.email) {
    console.error('[subscribe] Brevo is not set up');
    return json({ error: 'Sign-up is not available right now. Please try again later.' }, 503);
  }
  let body;
  try { body = await readBody(req); } catch { return json({ error: 'Bad request' }, 400); }
  if (body.website) return json({ ok: true }); // honeypot
  const email = normalizeEmail(body.email);
  if (!email) return json({ error: 'Please enter a valid email address.' }, 400);

  try {
    const action = await subscribe({ db: db(), brevo, env: process.env, origin: new URL(req.url).origin }, {
      email, source: body.source, interests: [body.interest, ...(Array.isArray(body.interests) ? body.interests : [])],
      ip: clientIp(req, context), ua: req.headers.get('user-agent'),
    });
    console.log('[subscribe]', action);
    return json({ ok: true });
  } catch (err) {
    console.error('[subscribe] failed', err?.status ?? err?.code, err?.message);
    if (err?.status === 429 && err.name === 'Error') return json({ error: err.message }, 429);
    return json({ error: 'Something went wrong. Please try again in a minute.' }, 502);
  }
}

// See checkout.mjs: the free plan allows two of these.
export const config = { path: '/api/subscribe', rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
