// Sign-in, saved designs, pre-orders and unsubscribe against a real Postgres
// (see tests/helpers/pgdb.mjs). Skipped unless PG_MODULE and TEST_DATABASE_URL are set.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { localDb } from './helpers/pgdb.mjs';
import catalog from '../products/catalog.json' with { type: 'json' };
import schema from '../products/design-schema.json' with { type: 'json' };
import { handle } from '../netlify/functions/admin.mjs';
import { createInvite, hashPassword, checkPassword, readCookie, sessionCookie, sameOrigin, COOKIE, MAX_FAILS } from '../netlify/functions/lib/auth.mjs';
import { attachDesigns, cleanDesign, saveDesign, getDesign } from '../netlify/functions/lib/designs.mjs';
import { priceCart } from '../netlify/functions/lib/pricing.mjs';
import { checkoutParams } from '../netlify/functions/lib/session.mjs';
import { createPendingOrder, markPaid } from '../netlify/functions/lib/orders.mjs';
import { subscribe, confirm, unsubscribe, syncUnsubscribe } from '../netlify/functions/lib/flows.mjs';
import { mayEmail } from '../netlify/functions/lib/subscribers.mjs';

const db = await localDb();
const skip = db ? false : 'set PG_MODULE and TEST_DATABASE_URL to run DB tests';
after(() => db?.close());
beforeEach(async () => { if (db) await db.reset(); });

const SITE = 'https://hyphi.test';
const PASS = 'correct horse battery';
const brevoOff = { key: null, sender: {} };
const call = (path, { method = 'GET', body, cookie, origin = SITE } = {}) => handle(new Request(`${SITE}/api/admin/${path}`, {
  method, body: body && JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...(cookie && { cookie }), ...(origin && { origin }) },
}), { db, brevo: brevoOff, env: {} });
const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0];
async function signedIn() {
  const res = await call('setup', { method: 'POST', body: { token: await createInvite(db), email: 'Me@Example.com', password: PASS } });
  assert.equal(res.status, 200);
  return cookieOf(res);
}

test('password hashes are salted and check only the right password', async () => {
  const [a, b] = [await hashPassword(PASS), await hashPassword(PASS)];
  assert.notEqual(a, b);
  assert.equal(await checkPassword(PASS, a), true);
  assert.equal(await checkPassword('nope', a), false);
  assert.equal(await checkPassword(PASS, 'plain'), false);
});

test('the session cookie is closed to scripts and other sites', () => {
  assert.match(sessionCookie('abc'), /Path=\/api\/admin; .*HttpOnly; Secure; SameSite=Strict/);
  assert.equal(readCookie(`a=1; ${COOKIE}=xyz; b=2`), 'xyz');
  assert.equal(readCookie(null), null);
  const req = (origin) => new Request(`${SITE}/x`, { headers: origin ? { origin } : {} });
  assert.deepEqual([SITE, 'https://evil.test', 'null', null].map(o => sameOrigin(req(o))), [true, false, false, false]);
});

test('nothing answers without a sign-in, and changes must come from this site', { skip }, async () => {
  for (const p of ['summary', 'orders', 'preorders', 'designs', 'batches', 'products', 'review', 'subscribers.csv', 'session', 'designs/0123456789abcdef/file']) {
    assert.equal((await call(p)).status, 401, p);
  }
  assert.equal((await call('batches', { method: 'POST', body: {} })).status, 401);
  assert.equal((await call('orders/1/ship', { method: 'POST', body: {}, cookie: `${COOKIE}=made-up` })).status, 401);
  const cookie = await signedIn();
  assert.equal((await call('batches', { method: 'POST', body: { slug: 'x', cap: 1 }, cookie, origin: 'https://evil.test' })).status, 403);
  assert.equal((await call('batches', { method: 'POST', body: { slug: 'x', cap: 1 }, cookie, origin: null })).status, 403);
});

test('a setup link works once, then sign in and out', { skip }, async () => {
  const token = await createInvite(db);
  const setup = (over) => call('setup', { method: 'POST', body: { token, email: 'me@example.com', password: PASS, ...over } });
  assert.equal((await setup({ password: 'short' })).status, 400);
  assert.equal((await setup({ email: 'nope' })).status, 400);
  assert.equal((await setup({ token: 'wrong' })).status, 410);
  const first = await setup();
  assert.equal(first.status, 200);
  assert.equal((await setup({ email: 'thief@example.com' })).status, 410);
  const old = cookieOf(first);
  assert.deepEqual(await (await call('session', { cookie: old })).json(), { email: 'me@example.com' });

  const res = await call('session', { method: 'POST', body: { email: ' ME@example.com', password: PASS } });
  const cookie = cookieOf(res);
  assert.equal((await call('summary', { cookie })).status, 200);
  assert.equal((await call('session', { method: 'DELETE', cookie })).status, 200);
  assert.equal((await call('summary', { cookie })).status, 401);
  assert.equal((await call('summary', { cookie: old })).status, 200);
  // Nothing readable is stored.
  const dump = JSON.stringify(await db.query(`SELECT u.*, encode(s.token_hash, 'hex') AS t FROM admin_users u, admin_sessions s`));
  assert.ok(!dump.includes(PASS) && !dump.includes(old.split('=')[1]));

  // A new link resets the password and ends every session.
  const again = await call('setup', { method: 'POST', body: { token: await createInvite(db), email: 'me@example.com', password: 'another long one' } });
  assert.equal(again.status, 200);
  assert.equal((await call('summary', { cookie: old })).status, 401);
  assert.equal((await call('session', { method: 'POST', body: { email: 'me@example.com', password: PASS } })).status, 401);
});

test('expired links and sessions are refused', { skip }, async () => {
  const token = await createInvite(db);
  await db.query(`UPDATE admin_invites SET expires_at = now() - interval '1 minute'`);
  assert.equal((await call('setup', { method: 'POST', body: { token, email: 'me@example.com', password: PASS } })).status, 410);
  const cookie = await signedIn();
  await db.query(`UPDATE admin_sessions SET expires_at = now() - interval '1 minute'`);
  assert.equal((await call('summary', { cookie })).status, 401);
});

test('five wrong passwords lock the account for a while', { skip }, async () => {
  await signedIn();
  const tryIt = async (password, email = 'me@example.com') => (await call('session', { method: 'POST', body: { email, password } })).status;
  for (let i = 0; i < MAX_FAILS; i++) assert.equal(await tryIt('wrong'), 401);
  assert.equal(await tryIt(PASS), 401, 'locked, and the answer does not say so');
  await db.query(`UPDATE admin_users SET locked_until = now() - interval '1 minute'`);
  assert.equal(await tryIt(PASS), 200);
  assert.equal(await tryIt(PASS, 'who@example.com'), 401);
});

test('tries sent at the same moment do not get past the lock', { skip }, async () => {
  await signedIn();
  const send = (password) => call('session', { method: 'POST', body: { email: 'me@example.com', password } });
  const answers = await Promise.all([...Array.from({ length: 20 }, (_, i) => send(`guess ${i}`)), send(PASS)]);
  assert.ok(answers.every(r => r.status === 401), 'the right password came after five wrong ones');
  assert.equal((await db.query('SELECT locked_until > now() AS locked FROM admin_users'))[0].locked, true);
});

// A catalog where Hyphi Sprout takes pre-orders; the real one stays "coming soon".
const open = { ...catalog, products: catalog.products.map(p => (p.slug === 'smart-sprout' ? { ...p, status: 'preorder' } : p)) };
const SPROUT = { slug: 'smart-sprout', qty: 2, options: { solid: 'cube' }, design: { seed: 'moss', pattern: 'hyphae', case: 'white' } };
const CLIP = { slug: 'glow-flora-clip', qty: 1, options: { color: 'pink', light: 'rgb' }, design: {} };
const linesOf = (items) => attachDesigns({ schema, catalog: open }, priceCart(open, items), items);
const paid = (id, over = {}) => ({ id, livemode: false, currency: 'usd', amount_subtotal: 100, amount_total: 100, customer_details: { email: 'b@example.com' }, payment_intent: `pi_${id}`, metadata: {}, ...over });
async function order(id, items) {
  const oid = await createPendingOrder(db, { sessionId: id, currency: 'usd', lines: linesOf(items) });
  await markPaid(db, paid(id), open, schema);
  return oid;
}

test('an order keeps each full design; the admin list and the file show it', { skip }, async () => {
  const cookie = await signedIn();
  await order('cs_test_a', [CLIP, SPROUT]);
  const { orders: [o] } = await (await call('orders?view=all', { cookie })).json();
  assert.equal(o.items.length, 2);
  const s = o.items[1];
  assert.deepEqual(s.settings, { solid: 'cube', seed: 'moss', pattern: 'hyphae', case: 'white' });
  assert.equal(s.preorder, true);
  assert.match(s.description, /Seed: moss/);
  assert.equal(o.items[0].details.find(d => d.key === 'light').role, 'option');
  await db.query(`INSERT INTO product_terms (product_slug, line) VALUES ('smart-sprout', 'Test line')`);
  const file = await call(`designs/${s.design}/file`, { cookie });
  assert.match(file.headers.get('content-disposition'), /smart-sprout-/);
  const { hyphi } = await file.json();
  assert.deepEqual([hyphi.settings.seed, hyphi.terms.line, hyphi.terms.form], ['moss', 'Test line', null]);
  const { totals } = await (await call('designs', { cookie })).json();
  assert.equal(totals.find(t => t.product_slug === 'smart-sprout').ordered, 2);
});

test('an order rebuilt from Stripe alone still has its designs', { skip }, async () => {
  const { metadata } = checkoutParams(open, linesOf([SPROUT, CLIP]), SITE);
  await markPaid(db, paid('cs_test_b', { metadata }), open, schema);
  const rows = await db.query(`SELECT d.settings FROM order_items i JOIN designs d ON d.id = i.design_id ORDER BY i.id`);
  assert.equal(rows[0].settings.seed, 'moss');
  assert.equal(rows[1].settings.light, 'rgb');
});

test('pre-orders wait, then join the orders to pack', { skip }, async () => {
  const cookie = await signedIn();
  const post = (path, body = {}) => call(path, { method: 'POST', body, cookie });
  const view = async (v) => (await (await call(`orders?view=${v}`, { cookie })).json()).orders.map(o => o.id);
  const clip = await order('cs_test_1', [CLIP]);
  const pre1 = await order('cs_test_2', [SPROUT]);
  const pre2 = await order('cs_test_3', [SPROUT, CLIP]);
  await createPendingOrder(db, { sessionId: 'cs_test_4', currency: 'usd', lines: linesOf([SPROUT]) }); // not paid
  assert.deepEqual([await view('pack'), await view('preorder')], [[clip], [pre1, pre2]]);
  const { waiting } = await (await call('preorders', { cookie })).json();
  assert.deepEqual([waiting[0].slug, waiting[0].units, waiting[0].orders], ['smart-sprout', 4, 2]);

  assert.equal((await post(`orders/${pre1}/fulfil`)).status, 409);
  assert.equal((await post(`orders/${pre1}/ship`, { carrier: 'USPS', number: '1' })).status, 409);
  assert.equal((await post(`orders/${pre1}/release`)).status, 200);
  assert.equal((await post(`orders/${pre1}/release`)).status, 409);
  assert.deepEqual(await view('pack'), [clip, pre1]);
  assert.equal((await post(`orders/${pre1}/fulfil`)).status, 200);
  assert.equal((await post(`orders/${pre1}/ship`, { carrier: 'USPS', number: '1' })).status, 200);
  assert.deepEqual(await (await post('preorders/release', { slug: 'smart-sprout' })).json(), { released: 1 });
  assert.deepEqual([await view('preorder'), await view('shipped')], [[], [pre1]]);
  const { orders } = await (await call('summary', { cookie })).json();
  assert.deepEqual([orders.pack, orders.preorder, orders.shipped, orders.unpaid], [2, 0, 1, 1]);

  assert.deepEqual(await (await post(`orders/${clip}/notes`, { notes: ' gift wrap ' })).json(), { notes: 'gift wrap' });
  assert.equal((await post('orders/9999/notes', { notes: 'x' })).status, 404);
});

test('saving a design twice counts it once, and a flood is refused', { skip }, async () => {
  const d = cleanDesign({ schema, catalog }, 'smart-sprout', { seed: 'moss' });
  assert.equal(await saveDesign(db, d, 'share'), true);
  assert.equal(await saveDesign(db, d, 'cart'), true);
  const row = await getDesign(db, d.id);
  assert.deepEqual([row.share_count, row.cart_count], [1, 1]);
  await db.query(`INSERT INTO designs (id, product_slug, product_name, schema_version, engine, settings)
                  SELECT 'x' || g, 'p', 'P', 1, 'e', '{}' FROM generate_series(1, 500) g`);
  assert.equal(await saveDesign(db, cleanDesign({ schema, catalog }, 'smart-sprout', { seed: 'new' }), 'share'), false);
  assert.equal(await saveDesign(db, d, 'share'), true); // one we already have is fine
});

test('unsubscribing on our page reaches Neon at once and Brevo too, even after an outage', { skip }, async () => {
  const calls = []; let down = false;
  const fetch = async (url, init) => {
    if (down) return new Response('{"message":"down"}', { status: 503 });
    calls.push([init.method, url.split('/v3')[1], JSON.parse(init.body)]);
    return init.method === 'PUT' ? new Response(null, { status: 204 }) : new Response('{"id":7}', { status: 201 });
  };
  const deps = { db, brevo: { key: 'k', sender: { email: 'hello@example.com' }, listId: 1 }, env: { SITE_URL: SITE }, fetch };
  const join = async (email) => {
    await subscribe(deps, { email });
    const mail = calls.findLast(c => c[1] === '/smtp/email')[2];
    assert.equal(await confirm(deps, mail.textContent.match(/token=([\w-]+)/)[1]), 'confirmed');
  };
  await join('ada@example.com');
  assert.equal(await unsubscribe(deps, 'ADA@example.com '), true);
  assert.equal(await mayEmail(db, 'ada@example.com', 'marketing'), false);
  assert.equal(await mayEmail(db, 'ada@example.com', 'transactional'), true);
  assert.deepEqual(calls.at(-1), ['PUT', '/contacts/ada%40example.com?identifierType=email_id', { emailBlacklisted: true }]);
  assert.equal(await unsubscribe(deps, 'ada@example.com'), false);
  assert.equal(await unsubscribe(deps, 'nobody@example.com'), false);

  await join('bo@example.com');
  down = true;
  assert.equal(await unsubscribe(deps, 'bo@example.com'), true);
  const [left] = await db.query(`SELECT * FROM subscribers WHERE email = 'bo@example.com'`);
  assert.deepEqual([left.status, left.brevo_synced_at], ['unsubscribed', null]);
  down = false;
  assert.equal(await syncUnsubscribe(deps, left), true);

  // Coming back is their own choice: a new confirm lifts the block.
  await db.query(`UPDATE subscribers SET confirm_sent_at = now() - interval '1 hour'`);
  await join('ada@example.com');
  assert.equal(calls.at(-1)[2].emailBlacklisted, false);
});
