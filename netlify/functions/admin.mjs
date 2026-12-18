// /api/admin/*  (the /admin/ page -> us), bearer ADMIN_TOKEN
//
//   GET  /api/admin/summary                     subscriber counts + order counts
//   GET  /api/admin/orders?status=paid          orders with items
//   GET  /api/admin/subscribers.csv?status=     CSV export (erased rows left out)
//   POST /api/admin/orders/:id/fulfil           paid -> fulfilled (packed)
//   POST /api/admin/orders/:id/ship             { carrier, number, resend? } -> shipped + shipping email
//   POST /api/admin/subscribers/erase           { email } anonymize in Neon, delete in Brevo
//   POST /api/admin/subscribers/resync          push confirmed, unsynced contacts to Brevo
//   GET  /api/admin/review                      people flagged for a decision (e.g. no welcome on record)
//   POST /api/admin/subscribers/review          { email, action: 'welcome' | 'dismiss' }
//   GET  /api/admin/batches                     each product's batch size, units taken, units left
//   POST /api/admin/batches                     { slug, cap (whole number, or null to remove), restart?, note? }
//
// Without ADMIN_TOKEN every route answers 503, so nothing is open by default.
import { db } from './lib/db.mjs';
import { brevoConfig, deleteContact, webhookAuthorized } from './lib/brevo.mjs';
import { ship, syncContact, sendCatchUpWelcome } from './lib/flows.mjs';
import { mailingAddress, campaignBatches } from './lib/campaign.mjs';
import { listOrders, markFulfilled } from './lib/orders.mjs';
import { subscriberCounts, listSubscribers, eraseSubscriber, normalizeEmail, toCsv, reviewList } from './lib/subscribers.mjs';
import { json, readBody } from './lib/http.mjs';
import { batchState, setBatch } from './lib/batches.mjs';

const STATUSES = new Set(['pending', 'paid', 'fulfilled', 'shipped', 'cancelled', 'refunded', 'confirmed', 'unsubscribed', 'bounced']);
const isLive = (env) => /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? '');
const status = (url) => (STATUSES.has(url.searchParams.get('status')) ? url.searchParams.get('status') : null);

export async function route(req, { db, brevo, env }) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/admin\/?/, '');
  const m = path.match(/^orders\/(\d+)\/(fulfil|ship)$/);

  if (req.method === 'GET' && path === 'summary') {
    const orders = await db.query(`SELECT status, count(*)::int AS n, COALESCE(sum(total_cents), 0)::int AS cents FROM orders GROUP BY status`);
    const subscribers = await subscriberCounts(db);
    const [{ n: review }] = await db.query(`SELECT count(*)::int AS n FROM subscribers WHERE review_note IS NOT NULL AND status <> 'erased'`);
    const addr = mailingAddress(env);
    const campaign = {
      ready: addr.ok, reason: addr.ok ? null : addr.reason,
      recipients: subscribers.confirmed ?? 0, days: campaignBatches(subscribers.confirmed ?? 0),
      welcomeList: !!brevo.welcomeListId,
    };
    return json({ subscribers, orders, review, campaign, test: !isLive(env) });
  }
  if (req.method === 'GET' && path === 'batches') {
    // The admin page joins this with /products/catalog.json for names.
    const state = await batchState(db, { live: isLive(env) });
    return json({ batches: Object.fromEntries(state) });
  }
  if (req.method === 'GET' && path === 'review') return json({ people: await reviewList(db) });
  if (req.method === 'GET' && path === 'orders') return json({ orders: await listOrders(db, { status: status(url) }) });
  if (req.method === 'GET' && path === 'subscribers.csv') {
    const rows = await listSubscribers(db, { status: status(url) });
    return new Response(toCsv(rows, ['email', 'status', 'source', 'source_detail', 'interests', 'tags', 'signup_at', 'consent_at', 'confirmed_at', 'unsubscribed_at', 'created_at']), {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="hyphi-subscribers.csv"', 'cache-control': 'no-store' },
    });
  }
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const body = await readBody(req).catch(() => ({}));

  if (m && m[2] === 'fulfil') {
    const order = await markFulfilled(db, Number(m[1]));
    return order ? json({ order }) : json({ error: 'Only paid orders can be marked fulfilled' }, 409);
  }
  if (m && m[2] === 'ship') {
    return json(await ship({ db, brevo, env }, Number(m[1]), { carrier: body.carrier, number: String(body.number ?? '').trim(), resend: body.resend === true }));
  }
  if (path === 'subscribers/erase') {
    const email = normalizeEmail(body.email);
    if (!email) return json({ error: 'Valid email required' }, 400);
    const row = await eraseSubscriber(db, email);
    await deleteContact(brevo, email);
    return json({ erased: !!row });
  }
  if (path === 'subscribers/review') {
    const email = normalizeEmail(body.email);
    if (!email) return json({ error: 'Valid email required' }, 400);
    if (body.action === 'welcome') return json(await sendCatchUpWelcome({ db, brevo }, email));
    if (body.action === 'dismiss') {
      const rows = await db.query(`UPDATE subscribers SET review_note = NULL WHERE email = $1 RETURNING id`, [email]);
      return json({ dismissed: rows.length > 0 });
    }
    return json({ error: 'action must be welcome or dismiss' }, 400);
  }
  if (path === 'batches') {
    const slug = String(body.slug ?? '');
    if (!/^[a-z0-9-]{1,60}$/.test(slug)) return json({ error: 'Unknown product' }, 400);
    const cap = body.cap === null || body.cap === '' ? null : Number(body.cap);
    try {
      const batch = await setBatch(db, slug, { cap, restart: body.restart === true, note: body.note ? String(body.note).slice(0, 200) : undefined });
      return json({ batch });
    } catch (err) {
      if (err instanceof RangeError) return json({ error: err.message }, 400);
      throw err;
    }
  }
  if (path === 'subscribers/resync') {
    // Imported people wait until a separate welcome list exists (see lib/flows.mjs contactLists).
    const subs = await db.query(`SELECT * FROM subscribers WHERE status = 'confirmed' AND brevo_synced_at IS NULL
                                 AND ($1 OR imported_from IS NULL) ORDER BY id LIMIT 50`, [!!brevo.welcomeListId]);
    let synced = 0;
    for (const s of subs) if (await syncContact({ db, brevo }, s)) synced++;
    return json({ candidates: subs.length, synced });
  }
  return json({ error: 'Not found' }, 404);
}

export default async (req) => {
  const token = process.env.ADMIN_TOKEN;
  if (!token || token.length < 24 || !process.env.DATABASE_URL) return json({ error: 'Admin is not configured' }, 503);
  if (!webhookAuthorized(req.headers.get('authorization'), token)) return json({ error: 'Unauthorized' }, 401);
  try {
    return await route(req, { db: db(), brevo: brevoConfig(), env: process.env });
  } catch (err) {
    console.error('[admin]', err?.code, err?.message);
    return json({ error: err?.status ? err.message : 'Server error' }, err?.status ?? 500);
  }
};

export const config = { path: ['/api/admin', '/api/admin/*'] };
