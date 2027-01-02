// POST /api/confirm  { token }  ->  { state: confirmed | already | expired | invalid }
//
// Called by the script on /subscribe/confirm/ as soon as the emailed link opens in
// a browser. Opening or fetching that page on its own confirms nobody: only this
// POST does, so mail scanners that just follow links can't sign people up.
// Without JavaScript, the page's button posts to the page's own address, with the
// token in it, and gets a small page back. Confirming adds the contact to the Brevo
// list, which starts the welcome automation.
import { db } from './lib/db.mjs';
import { brevoConfig } from './lib/brevo.mjs';
import { confirm } from './lib/flows.mjs';
import { json, readBody } from './lib/http.mjs';

const PAGES = {
  confirmed: ["You're in", 'Thanks for confirming. You will hear from us when there is something really cool to share.'],
  expired: ['This link expired', 'Links last 7 days. Sign up again from the home page and we will send a fresh one.'],
  invalid: ['This link does not work', 'It may be incomplete. Try copying the whole link from the email, or sign up again.'],
  error: ['Something went wrong', 'We could not confirm right now. Go back and try again in a minute.'],
};
const page = ({ state }, status = 200) => {
  const [title, copy] = PAGES[state === 'already' ? 'confirmed' : state] ?? PAGES.error;
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} - Hyphi</title><link rel="stylesheet" href="/products/product.css"></head>
<body><main class="checkout-page"><h1>${title}</h1><p>${copy}</p><div class="actions"><a class="btn-ghost" href="/">Hyphi home</a></div></main></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
};

export default async (req) => {
  const isPage = new URL(req.url).pathname.startsWith('/subscribe/');
  const reply = isPage ? page : json;
  if (req.method !== 'POST') return reply({ state: 'error' }, 405);
  if (!process.env.DATABASE_URL) return reply({ state: 'error' }, 503);
  let token;
  try { token = isPage ? new URL(req.url).searchParams.get('token') : (await readBody(req)).token; } catch { return reply({ state: 'invalid' }, 400); }
  try {
    const state = await confirm({ db: db(), brevo: brevoConfig() }, token);
    return reply({ state });
  } catch (err) {
    console.error('[confirm] failed', err?.code, err?.message);
    return reply({ state: 'error' }, 502);
  }
};

// Only POST, so the static page keeps answering GET at its own address.
export const config = { path: ['/api/confirm', '/subscribe/confirm/'], method: 'POST' };
