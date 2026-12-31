// /api/admin/*  (the /admin/ page -> us). Signed in with a session cookie (lib/auth.mjs).
//
//   GET    session                      { email } of the signed-in person
//   POST   session                      { email, password } sign in
//   DELETE session                      sign out
//   POST   setup                        { token, email, password } use a setup link
//   GET    google                       off to Google's sign-in (lib/google.mjs)
//   GET    google/callback              back from Google: signed in, or /admin/?google=<why not>
//
//   GET    summary                      orders per list, subscribers, campaign state
//   GET    orders?view=pack             orders with items and designs (views: lib/orders.mjs VIEWS)
//   POST   orders/:id/fulfil            to pack -> packed
//   POST   orders/:id/label             { weightOz? } what a label costs, or the label it has
//   POST   orders/:id/label/buy         { shipment, rate, cents } buy it: spends money with a live key
//   POST   orders/:id/label/cancel      ask for the postage back
//   POST   orders/:id/ship              { carrier, number, resend? } -> shipped + shipping email
//   POST   orders/:id/release           waiting pre-order -> to pack
//   POST   orders/:id/notes             { notes } private note
//   GET    preorders                    waiting per product, and people who asked for updates
//   POST   preorders/release            { slug } release every waiting order of a product
//   GET    designs?product=             saved designs and totals per product
//   GET    designs/:id/file             one design as a file, for generators and slicers
//   GET    batches                      each product's batch size, units taken, units left
//   POST   batches                      { slug, cap (whole number, or null to remove), restart?, note? }
//
//   GET    products                     the products that the site lists
//   POST   products                     { slug, shown } list a product's customizer on the site, or hide it
//   GET    filaments                    which rolls of filament were switched in or out of stock
//   POST   filaments                    { id, inStock } switch one (products/filaments.js)
//
//   GET    print                        print queue, print files, filament (rules: print/plan.mjs)
//   POST   print/jobs/:id/:action       hold, release, start, done, fail { reason, pieces? }, again, reslice, cancel, first
//   POST   print/plate                  { ids } put these waiting prints on one plate, or { run } take a plate apart
//   POST   print/test                   { slug, part, whole? } queue a try-out print
//   POST   print/files                  { sha256, approved } a design file is good to sell
//   POST   print/filaments              { id?, color, name, material, grams, slot, remove? }
//   POST   print/key                    new key for the helper on the PC; the old one stops
//   GET    work                         prints, hand work and orders to batch (rules: print/batch.mjs)
//   POST   work/steps                   { step, pieces: [{ item, piece }], done? } a step is finished, or not after all
//   POST   work/times                   { step, minutes } what one piece takes; empty when not known
//
//   GET    subscribers.csv?status=      CSV export (erased rows left out)
//   POST   subscribers/erase            { email } anonymize in Neon, delete in Brevo
//   POST   subscribers/resync           push contacts and unsubscribes Brevo doesn't have yet
//   GET    review                       people flagged for a decision (e.g. no welcome on record)
//   POST   subscribers/review           { email, action: 'welcome' | 'dismiss' }
//
// Without DATABASE_URL every route answers 503. Everything but session,
// setup and google needs a signed-in person, and every change must come from this site.
import { db } from './lib/db.mjs';
import { brevoConfig, deleteContact } from './lib/brevo.mjs';
import { ship, syncContact, syncUnsubscribe, sendCatchUpWelcome } from './lib/flows.mjs';
import { mailingAddress, campaignBatches } from './lib/campaign.mjs';
import { listOrders, orderCounts, markFulfilled, preorderSummary, releasePreorder, releaseProduct, setNotes } from './lib/orders.mjs';
import { subscriberCounts, listSubscribers, eraseSubscriber, normalizeEmail, toCsv, reviewList } from './lib/subscribers.mjs';
import { quoteLabel, buyLabel, cancelLabel } from './lib/labels.mjs';
import catalog from '../../products/catalog.json' with { type: 'json' };
import { json, readBody } from './lib/http.mjs';
import { batchState, setBatch } from './lib/batches.mjs';
import { shownSlugs, setShown } from './lib/shown.mjs';
import { filamentSwitches, setFilament } from './lib/filaments.mjs';
import { printCount, printRoute } from './lib/print.mjs';
import { workRoute } from './lib/work.mjs';
import { listDesigns, getDesign, designFile } from './lib/designs.mjs';
import { signIn, signInVerified, signOut, useInvite, currentUser, sessionCookie, readCookie, sameOrigin } from './lib/auth.mjs';
import { googleConfig, startGoogle, finishGoogle, endFlow } from './lib/google.mjs';

const LIST_STATUSES = new Set(['pending', 'confirmed', 'unsubscribed', 'bounced']);
const isLive = (env) => /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? '');
const slugOf = (s) => (/^[a-z0-9-]{1,60}$/.test(String(s ?? '')) ? String(s) : null);

/** A redirect inside or out of the site, never cached, with any number of cookies. */
function goTo(location, cookies = []) {
  const headers = new Headers({ location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}

/** Google sign-in. Returns a Response, or null when the path is something else. */
async function google(req, path, { db, env, fetch }) {
  if (req.method !== 'GET' || (path !== 'google' && path !== 'google/callback')) return null;
  const config = googleConfig(env);
  if (!config) return goTo('/admin/?google=off');
  if (path === 'google') {
    const { location, cookie } = startGoogle(req, config);
    return goTo(location, [cookie]);
  }
  try {
    const { token } = await signInVerified(db, await finishGoogle(req, config, { fetch }));
    return goTo('/admin/', [endFlow(), sessionCookie(token)]);
  } catch (err) {
    // This is a page visit, not a call from admin.js, so every end is a redirect.
    console.warn('[admin] google sign-in:', err?.name, err?.code ?? '', err?.message);
    return goTo(`/admin/?google=${err?.name === 'GoogleStop' ? err.why : 'failed'}`, [endFlow()]);
  }
}

/** Sign-in, sign-out and setup. Returns a Response, or null when the path is something else. */
async function session(req, path, { db, env }) {
  const token = readCookie(req.headers.get('cookie'));
  if (path === 'session' && req.method === 'GET') {
    const user = await currentUser(db, token);
    return user ? json({ email: user.email }) : json({ error: 'Signed out', google: !!googleConfig(env) }, 401);
  }
  if (path === 'session' && req.method === 'DELETE') {
    await signOut(db, token);
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }
  if (req.method === 'POST' && (path === 'session' || path === 'setup')) {
    const body = await readBody(req).catch(() => ({}));
    const r = await (path === 'setup' ? useInvite : signIn)(db, body ?? {});
    return json({ email: r.email }, 200, { 'set-cookie': sessionCookie(r.token) });
  }
  return null;
}

/** Everything behind the sign-in. */
export async function route(req, { db, brevo, env, fetch }) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/admin\/?/, '');

  const making = { print: printRoute, work: workRoute }[path.split('/')[0]];
  if (making) {
    const body = req.method === 'POST' ? (await readBody(req).catch(() => null)) ?? {} : {};
    const answer = await making(req.method, path, body, { db, live: isLive(env) });
    return answer ? json(answer) : json({ error: 'Not found' }, 404);
  }
  if (req.method === 'GET') {
    if (path === 'summary') {
      const orders = await orderCounts(db);
      const subscribers = await subscriberCounts(db);
      const [{ n: review }] = await db.query(`SELECT count(*)::int AS n FROM subscribers WHERE review_note IS NOT NULL AND status <> 'erased'`);
      const addr = mailingAddress(env);
      const campaign = {
        ready: addr.ok, reason: addr.ok ? null : addr.reason,
        recipients: subscribers.confirmed ?? 0, days: campaignBatches(subscribers.confirmed ?? 0),
        welcomeList: !!brevo.welcomeListId,
      };
      const print = await printCount(db);
      return json({ orders, subscribers, review, campaign, print, email: !!brevo.key, test: !isLive(env) });
    }
    if (path === 'orders') return json({ orders: await listOrders(db, { view: url.searchParams.get('view') ?? 'all' }) });
    if (path === 'preorders') return json(await preorderSummary(db));
    if (path === 'designs') return json(await listDesigns(db, { product: slugOf(url.searchParams.get('product')) }));
    const file = path.match(/^designs\/([a-z0-9]{16})\/file$/);
    if (file) {
      const row = await getDesign(db, file[1]);
      if (!row) return json({ error: 'No such design' }, 404);
      return new Response(JSON.stringify(designFile(row), null, 2), { headers: {
        'content-type': 'application/json', 'cache-control': 'no-store',
        'content-disposition': `attachment; filename="${row.product_slug}-${row.id}.json"` } });
    }
    // The admin page joins this with /products/catalog.json for names.
    if (path === 'batches') return json({ batches: Object.fromEntries(await batchState(db, { live: isLive(env) })) });
    if (path === 'products') return json({ shown: await shownSlugs(db) });
    if (path === 'filaments') return json({ filaments: await filamentSwitches(db) });
    if (path === 'review') return json({ people: await reviewList(db) });
    if (path === 'subscribers.csv') {
      const status = url.searchParams.get('status');
      const rows = await listSubscribers(db, { status: LIST_STATUSES.has(status) ? status : null });
      return new Response(toCsv(rows, ['email', 'status', 'source', 'source_detail', 'interests', 'tags', 'signup_at', 'consent_at', 'confirmed_at', 'unsubscribed_at', 'created_at']), {
        headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="hyphi-subscribers.csv"', 'cache-control': 'no-store' },
      });
    }
  }
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const body = (await readBody(req).catch(() => null)) ?? {};

  const m = path.match(/^orders\/(\d{1,15})\/(fulfil|ship|release|notes)$/);
  if (m) {
    const id = Number(m[1]);
    if (m[2] === 'ship') {
      return json(await ship({ db, brevo, env }, id, { carrier: body.carrier, number: String(body.number ?? '').trim(), resend: body.resend === true }));
    }
    if (m[2] === 'notes') {
      const row = await setNotes(db, id, body.notes);
      return row ? json({ notes: row.notes }) : json({ error: 'No such order' }, 404);
    }
    if (m[2] === 'release') {
      return (await releasePreorder(db, id)) ? json({ released: true }) : json({ error: 'This order is not a waiting pre-order' }, 409);
    }
    const order = await markFulfilled(db, id);
    return order ? json({ order }) : json({ error: 'Only paid orders that are not waiting pre-orders can be packed' }, 409);
  }
  const lab = path.match(/^orders\/(\d{1,15})\/label(?:\/(buy|cancel))?$/);
  if (lab) {
    const run = { buy: buyLabel, cancel: cancelLabel }[lab[2]] ?? quoteLabel;
    return json(await run({ db, env, catalog, fetch }, Number(lab[1]), body));
  }
  if (path === 'preorders/release') {
    const slug = slugOf(body.slug);
    return slug ? json({ released: await releaseProduct(db, slug) }) : json({ error: 'Unknown product' }, 400);
  }
  if (path === 'products') {
    if (typeof body.shown !== 'boolean') return json({ error: 'shown must be true or false' }, 400);
    return (await setShown(db, slugOf(body.slug), body.shown)) ? json({ shown: body.shown }) : json({ error: 'Unknown product' }, 400);
  }
  if (path === 'filaments') {
    if (typeof body.inStock !== 'boolean') return json({ error: 'inStock must be true or false' }, 400);
    return (await setFilament(db, body.id, body.inStock)) ? json({ inStock: body.inStock }) : json({ error: 'Unknown filament' }, 400);
  }
  if (path === 'batches') {
    const slug = slugOf(body.slug);
    if (!slug) return json({ error: 'Unknown product' }, 400);
    const cap = body.cap === null || body.cap === '' ? null : Number(body.cap);
    try {
      return json({ batch: await setBatch(db, slug, { cap, restart: body.restart === true, note: body.note ? String(body.note).slice(0, 200) : undefined }) });
    } catch (err) {
      if (err instanceof RangeError) return json({ error: err.message }, 400);
      throw err;
    }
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
  if (path === 'subscribers/resync') {
    // Unsubscribes made on our own page go first: those people must not get a campaign.
    const gone = await db.query(`SELECT * FROM subscribers WHERE status = 'unsubscribed' AND brevo_synced_at IS NULL
                                 AND brevo_contact_id IS NOT NULL ORDER BY id LIMIT 50`);
    // Imported people wait until a separate welcome list exists (see lib/flows.mjs contactLists).
    const subs = await db.query(`SELECT * FROM subscribers WHERE status = 'confirmed' AND brevo_synced_at IS NULL
                                 AND ($1 OR imported_from IS NULL) ORDER BY id LIMIT 50`, [!!brevo.welcomeListId]);
    let synced = 0;
    for (const s of gone) if (await syncUnsubscribe({ db, brevo }, s)) synced++;
    for (const s of subs) if (await syncContact({ db, brevo }, s)) synced++;
    return json({ candidates: gone.length + subs.length, synced });
  }
  return json({ error: 'Not found' }, 404);
}

/** The whole request: origin check, sign-in, then the route. `deps` is { db, brevo, env } and, in tests, a stand-in `fetch` for Google. */
export async function handle(req, deps) {
  try {
    if (req.method !== 'GET' && !sameOrigin(req)) return json({ error: 'Open the admin page and try again' }, 403);
    const path = new URL(req.url).pathname.replace(/^\/api\/admin\/?/, '');
    const answer = await google(req, path, deps) ?? await session(req, path, deps);
    if (answer) return answer;
    if (!(await currentUser(deps.db, readCookie(req.headers.get('cookie'))))) return json({ error: 'Signed out' }, 401);
    return await route(req, deps);
  } catch (err) {
    // Our own errors carry a status and a message for the page. A provider's
    // status (Brevo, Neon) must not pass for ours: its 401 is not a sign-out.
    if (err?.status && err.name === 'Error') return json({ error: err.message }, err.status);
    console.error('[admin]', err?.name, err?.code, err?.message);
    if (err?.name === 'EasyPostError') return json({ error: `EasyPost said: ${err.message}` }, 502);
    return err?.name === 'BrevoError' ? json({ error: `Brevo said: ${err.message}` }, 502)
      : json({ error: 'Something went wrong here. Try again in a minute.' }, 500);
  }
}

export default async (req) => {
  if (!process.env.DATABASE_URL) return json({ error: 'The shop database is not connected yet (DATABASE_URL).' }, 503);
  return handle(req, { db: db(), brevo: brevoConfig(), env: process.env });
};

export const config = { path: ['/api/admin', '/api/admin/*'] };
