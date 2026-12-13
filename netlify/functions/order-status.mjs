// GET /api/order-status?session_id=cs_...  ->  { state, reason?, order? }
//
// Called by the success page so the buyer sees what happened to their order
// right away, without waiting for the webhook. It runs the same settle() as
// the webhook (safe to run twice), so the card hold is captured or released
// here if the webhook hasn't done it yet.
//
// state: paid | not_charged | pending | open | expired. Returns no personal
// details: only the outcome, a short reason the page can show, and for a paid
// or pending order a summary of what was bought (see lib/summary.mjs).
import catalog from '../../products/catalog.json';
import { checkKey } from './lib/pricing.mjs';
import { settle } from './lib/settle.mjs';
import { stripeRequest } from './lib/stripe.mjs';
import { orderSummary } from './lib/summary.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default async (req) => {
  if (req.method !== 'GET') return json({ state: 'error' }, 405);
  const key = checkKey(catalog, process.env.STRIPE_SECRET_KEY, process.env);
  if (!key.ok) return json({ state: 'error' }, 503);

  const sessionId = new URL(req.url).searchParams.get('session_id') ?? '';
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) return json({ state: 'error' }, 400);

  try {
    const { state, reason, session } = await settle(process.env.STRIPE_SECRET_KEY, sessionId);
    let order;
    if (state === 'paid' || state === 'pending') {
      // The summary is a nice-to-have: if it fails, the page still shows the outcome.
      try {
        const items = await stripeRequest(process.env.STRIPE_SECRET_KEY, 'GET',
          `/checkout/sessions/${encodeURIComponent(sessionId)}/line_items?limit=100&expand%5B%5D=data.price.product`);
        order = orderSummary(session, items, new URL(req.url).origin, catalog);
      } catch (err) {
        console.warn('[order-status] summary failed', err?.status, err?.message);
      }
    }
    return json({ state, ...(state === 'not_charged' && { reason: reason ? 'shipping' : 'cancelled' }), ...(order && { order }) });
  } catch (err) {
    console.error('[order-status]', err?.status, err?.message);
    return json({ state: 'error' }, err?.status === 404 ? 404 : 502);
  }
};

export const config = { path: '/api/order-status' };
