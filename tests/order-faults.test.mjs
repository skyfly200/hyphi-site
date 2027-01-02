// What happens to an order when something goes wrong around it: Stripe or Brevo
// down, two calls at once, a reload, a refund, a database that was away.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import catalog from '../products/catalog.json' with { type: 'json' };
import schema from '../products/design-schema.json' with { type: 'json' };
import { localDb } from './helpers/pgdb.mjs';
import { setDb } from '../netlify/functions/lib/db.mjs';
import { processWebhook } from '../netlify/functions/lib/webhook.mjs';
import { checkoutParams, SESSION_MINUTES } from '../netlify/functions/lib/session.mjs';
import { priceCart } from '../netlify/functions/lib/pricing.mjs';
import { attachDesigns } from '../netlify/functions/lib/designs.mjs';
import { setBatch, batchState } from '../netlify/functions/lib/batches.mjs';
import { recordPaid, subscribe, confirm, unsubscribe } from '../netlify/functions/lib/flows.mjs';
import { applyBrevoEvent, mayEmail, eraseSubscriber, PER_IP_HOUR, PER_DAY } from '../netlify/functions/lib/subscribers.mjs';
import * as O from '../netlify/functions/lib/orders.mjs';
import { quoteLabel, buyLabel, cancelLabel } from '../netlify/functions/lib/labels.mjs';
import checkout from '../netlify/functions/checkout.mjs';
import orderStatus from '../netlify/functions/order-status.mjs';
import signUp from '../netlify/functions/subscribe.mjs';

const db = await localDb();
const skip = db ? false : 'no TEST_DATABASE_URL';
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; return db?.close(); });
beforeEach(async () => {
  globalThis.fetch = async (url) => { throw new Error(`unexpected call to ${url}`); };
  Object.assign(process.env, { DATABASE_URL: 'test', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PUBLISHABLE_KEY: 'pk_test_x', BREVO_API_KEY: 'x', BREVO_SENDER_EMAIL: 'hello@example.com' });
  if (db) { setDb(db); await db.reset(); }
});

const STEM = 'glow-flora-clip';
const reply = (d, status = 200) => new Response(JSON.stringify(d), { status });
const stem = (qty = 1) => priceCart(catalog, [{ slug: STEM, qty }]);
const session = (id, over = {}) => ({
  id, livemode: false, currency: 'usd', status: 'complete', amount_subtotal: 3000, amount_total: 3650, total_details: { amount_tax: 0 },
  customer_details: { email: 'dee@example.com', name: 'Dee' },
  collected_information: { shipping_details: { name: 'Dee', address: { line1: '1 Main', city: 'Boulder', state: 'CO', postal_code: '80302', country: 'US' } } },
  shipping_cost: { amount_subtotal: 650, amount_total: 650, shipping_rate: { display_name: 'USPS Ground Advantage', metadata: { source: 'easypost', quoted_for: 'US:80302' } } },
  payment_intent: { id: `pi_${id}`, status: 'requires_capture' }, metadata: { cart_0: JSON.stringify([STEM, 1, {}, 3000]) }, ...over,
});
const succeeded = (id, over) => session(id, { payment_intent: { id: `pi_${id}`, status: 'succeeded' }, ...over });
function mail() {
  const sent = [];
  return { sent, fetch: async (url, init) => { if (url.endsWith('/smtp/email')) sent.push(JSON.parse(init.body)); return reply({ id: 5, messageId: 'm' }, 201); } };
}
const deps = (m, over = {}) => ({ db, key: 'sk_test_x', secret: 'whsec', env: {}, origin: 'https://s.test', catalog, schema, fetch: m.fetch,
  brevo: { key: 'x', sender: { email: 'hello@example.com', name: 'Hyphi' }, listId: 7, welcomeListId: 8 }, ...over });
/** Deliver one Stripe event, signed. */
function deliver(type, object, d, n = 1) {
  const raw = JSON.stringify({ id: `evt_${type}_${n}`, type, livemode: false, data: { object } }), t = Math.floor(Date.now() / 1000);
  return processWebhook(raw, `t=${t},v1=${createHmac('sha256', 'whsec').update(`${t}.${raw}`).digest('hex')}`, d);
}
/** Stripe with one session, whose capture answers from `captures` in turn (null = it works). */
function stripe(id, captures) {
  let status = 'requires_capture';
  globalThis.fetch = async (url) => {
    if (/\/capture$/.test(url)) {
      const bad = captures.shift();
      if (bad) return reply({ error: bad }, bad.status);
      status = 'succeeded';
      return reply({ id: `pi_${id}`, status });
    }
    if (/line_items/.test(url)) return reply({ data: [] });
    if (/payment_intents/.test(url)) return reply({ id: `pi_${id}`, status });
    return reply(session(id, { payment_intent: { id: `pi_${id}`, status } }));
  };
}

for (const bad of [{ status: 500, message: 'down' }, { status: 429, code: 'lock_timeout', message: 'locked' }]) {
  test(`capture answers ${bad.status}: Stripe is asked to come back, then the order is paid with one email`, { skip }, async () => {
    const m = mail();
    await O.createPendingOrder(db, { sessionId: 'cs_test_a', currency: 'usd', lines: stem() });
    stripe('cs_test_a', [bad, null]);
    assert.equal((await deliver('checkout.session.completed', { id: 'cs_test_a' }, deps(m))).status, 500);
    assert.equal((await O.orderBySession(db, 'cs_test_a')).status, 'pending');
    assert.equal((await deliver('checkout.session.completed', { id: 'cs_test_a' }, deps(m))).status, 200);
    assert.equal((await O.orderBySession(db, 'cs_test_a')).status, 'paid');
    await deliver('checkout.session.completed', { id: 'cs_test_a' }, deps(m));
    assert.equal(m.sent.length, 1);
  });
}

test('the order page says "pending", not "error", while a capture waits for its next try', { skip }, async () => {
  stripe('cs_test_p', [{ status: 500, message: 'down' }]);
  const r = await orderStatus(new Request('https://s.test/api/order-status?session_id=cs_test_p'));
  assert.deepEqual([r.status, (await r.json()).state], [200, 'pending']);
});

test('order page and webhook at the same moment: one paid order, one email', { skip }, async () => {
  const m = mail(), s = succeeded('cs_test_b');
  await O.createPendingOrder(db, { sessionId: s.id, currency: 'usd', lines: stem() });
  await Promise.all([O.markPaid(db, s, catalog, schema), recordPaid(deps(m), s), recordPaid(deps(m), s)]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM orders'))[0].n, 1);
  assert.equal(m.sent.length, 1);
});

/** /api/checkout with a stand-in Stripe that remembers which sessions are open. */
function shop() {
  const open = new Set(), made = [];
  globalThis.fetch = async (url, init) => {
    const id = url.match(/sessions\/(cs_test_\w+)\/expire$/)?.[1];
    if (id) return open.delete(id) ? reply({ id, status: 'expired' }) : reply({ error: { message: 'not open' } }, 400);
    const s = `cs_test_s${made.length}`;
    made.push(new URLSearchParams(init.body.toString())); open.add(s);
    return reply({ id: s, client_secret: `${s}_secret_z`, livemode: false });
  };
  const start = async (items, previous) => {
    const r = await checkout(new Request('https://s.test/api/checkout', { method: 'POST', body: JSON.stringify({ items, previous }) }));
    return { status: r.status, ...(await r.json()) };
  };
  return { made, open, start };
}

test('reloading checkout again and again never sells out a batch', { skip }, async () => {
  const s = shop(), one = [{ slug: STEM, qty: 1 }];
  await setBatch(db, STEM, { cap: 2 });
  let last;
  for (let i = 0; i < 6; i++) {
    const r = await s.start(one, last);
    assert.equal(r.status, 200, `visit ${i + 1}`);
    last = r.clientSecret.split('_secret_')[0];
  }
  assert.equal(s.open.size, 1);
  assert.equal((await batchState(db)).get(STEM).taken, 1);
  assert.equal((await s.start([{ slug: STEM, qty: 2 }])).code, 'sold_out', 'a real second shopper still counts');
});

test('a checkout holds stock only as long as it can be paid', { skip }, async () => {
  const s = shop();
  await setBatch(db, STEM, { cap: 1 });
  await db.query(`UPDATE batches SET started_at = now() - interval '1 day'`);
  await s.start([{ slug: STEM, qty: 1 }]);
  const minutes = (Number(s.made[0].get('expires_at')) - Date.now() / 1000) / 60;
  assert.ok(minutes >= 30 && minutes <= SESSION_MINUTES, `Stripe wants 30 minutes or more, got ${minutes}`);
  assert.equal((await batchState(db)).get(STEM).left, 0);
  await db.query(`UPDATE orders SET created_at = now() - interval '45 minutes'`);
  assert.equal((await batchState(db)).get(STEM).left, 1);
});

test('a paid checkout is never closed by the next one, and a made-up id is ignored', { skip }, async () => {
  const s = shop(), one = [{ slug: STEM, qty: 1 }];
  await O.markPaid(db, succeeded('cs_test_done'), catalog, schema);
  for (const previous of ['cs_test_done', '../../customers', { a: 1 }, null]) assert.equal((await s.start(one, previous)).status, 200);
  assert.equal((await O.orderBySession(db, 'cs_test_done')).status, 'paid');
});

test('the quantity limit is per product, whatever the designs', () => {
  assert.throws(() => priceCart(catalog, [{ slug: STEM, qty: 6 }, { slug: STEM, qty: 5, options: { color: 'pink' } }]), /up to 10/);
  assert.equal(priceCart(catalog, [{ slug: STEM, qty: 5 }, { slug: STEM, qty: 5, options: { color: 'pink' } }]).length, 2);
});

test('database away at checkout: ten different Stems come back with their choices and prices', { skip }, async () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ slug: STEM, qty: 1,
    options: { color: ['white', 'red', 'pink'][i % 3], finish: 'holographic', case: 'black-purple', light: 'double' }, design: { len: 40 + i * 5 } }));
  const { metadata } = checkoutParams(catalog, attachDesigns({ catalog, schema }, priceCart(catalog, items), items), 'https://s.test');
  assert.ok(Object.keys(metadata).length <= 50 && Object.values(metadata).every(v => v.length <= 500), "Stripe's limits");
  const { order } = await O.markPaid(db, succeeded('cs_test_ten', { metadata }), catalog, schema);
  const got = await O.orderItems(db, order.id);
  assert.deepEqual(got.map(i => i.config.color), items.map(i => i.options.color));
  assert.ok(got.every(i => i.unit_price_cents === 3000 && i.design_id));
});

test('a paid item stays on the order, at its paid price, after the catalog changed', { skip }, async () => {
  const later = structuredClone(catalog), p = later.products.find(x => x.slug === STEM);
  p.status = 'coming-soon'; p.price = 9900;
  const meta = { cart_0: JSON.stringify([STEM, 2, { color: 'pink' }, 3000]), cart_1: JSON.stringify(['gone-product', 1, { size: 'big' }, 500]) };
  const { order } = await O.markPaid(db, succeeded('cs_test_old', { metadata: meta }), later, schema);
  const items = await O.orderItems(db, order.id);
  assert.deepEqual(items.map(i => [i.product_name, i.quantity, i.unit_price_cents]), [['Hyphi Stem', 2, 3000], ['gone-product', 1, 500]]);
  assert.match(items[0].description, /Pink/);
});

test('a paid order whose items are unknown says so', { skip }, async () => {
  const { order } = await O.markPaid(db, succeeded('cs_test_none', { metadata: {} }), catalog, schema);
  assert.match((await O.getOrder(db, order.id)).notes, /Open the payment in Stripe/);
});

const refund = (id, cents) => ({ payment_intent: `pi_${id}`, amount: 3650, amount_captured: 3650, amount_refunded: cents });
test('a refund that arrives before the order is kept, and no confirmation goes out', { skip }, async () => {
  const m = mail();
  await deliver('charge.refunded', refund('cs_test_r', 3650), deps(m));
  await recordPaid(deps(m), succeeded('cs_test_r'));
  const o = await O.orderBySession(db, 'cs_test_r');
  assert.deepEqual([o.status, o.refunded_cents, m.sent.length], ['refunded', 3650, 0]);
});
test('part refunds out of order keep the highest total', { skip }, async () => {
  await O.markPaid(db, succeeded('cs_test_r2'), catalog, schema);
  await O.applyRefund(db, refund('cs_test_r2', 2000));
  await O.applyRefund(db, refund('cs_test_r2', 500));
  const o = await O.orderBySession(db, 'cs_test_r2');
  assert.deepEqual([o.status, o.refunded_cents], ['paid', 2000]);
});

test('the lines of an order add up to what was charged, tax on shipping included', () => {
  const f = O.sessionFacts(session('x', { amount_subtotal: 3000, amount_total: 3972, total_details: { amount_tax: 322 },
    shipping_cost: { amount_subtotal: 650, amount_tax: 57, amount_total: 707, shipping_rate: { display_name: 'x' } } }));
  assert.equal(f.subtotal + f.shipping + f.tax, f.total);
});

test('Brevo off, then on: the order is not marked as emailed, and the next try sends it once', { skip }, async () => {
  const m = mail(), s = succeeded('cs_test_m');
  await recordPaid(deps(m, { brevo: { key: null, sender: {} } }), s);
  assert.equal((await O.orderBySession(db, s.id)).confirmation_email_at, null);
  await recordPaid(deps(m), s); await recordPaid(deps(m), s);
  assert.equal(m.sent.length, 1);
});
test('every call to Brevo and Stripe has a time limit', { skip }, async () => {
  let limit;
  await recordPaid(deps({ fetch: async (_, init) => { limit ??= init.signal; return reply({}, 201); } }), succeeded('cs_test_t'));
  assert.ok(limit instanceof AbortSignal);
});

const PRE = (() => { const c = structuredClone(catalog); for (const p of c.products) if (p.slug !== STEM) p.status = 'preorder'; return c; })();
test('releasing one pre-order product leaves an order that waits for another one', { skip }, async () => {
  const add = async (id, slugs) => {
    const items = slugs.map(slug => ({ slug, qty: 1 }));
    await O.createPendingOrder(db, { sessionId: id, currency: 'usd', lines: priceCart(PRE, items) });
    return (await O.markPaid(db, succeeded(id), PRE, schema)).order.id;
  };
  const one = await add('cs_test_1', ['smart-sprout', STEM]), both = await add('cs_test_2', ['smart-sprout', 'glow-flora-home']);
  assert.equal(await O.releaseProduct(db, 'smart-sprout'), 1);
  assert.deepEqual((await O.listOrders(db, { view: 'pack' })).map(o => o.id), [one]);
  assert.ok(await O.releasePreorder(db, both));
});

// ── Labels ──
const shipFrom = { EASYPOST_API_KEY: 'EZTKtest', SHIP_FROM_ZIP: '80302', SHIP_FROM_STREET1: '1 Test', SHIP_FROM_CITY: 'Boulder', SHIP_FROM_STATE: 'CO' };
function easypost({ slow = 0, buy } = {}) {
  const ships = new Map(), bought = [], refunds = [], RATE = { id: 'r1', carrier: 'USPS', service: 'GroundAdvantage', rate: '6.61', currency: 'USD', delivery_days: 4 };
  const wait = () => new Promise(r => setTimeout(r, slow));
  return { bought, refunds, fetch: async (url) => {
    const [, id, act] = new URL(url).pathname.match(/shipments(?:\/(\w+))?(?:\/(\w+))?$/);
    if (!id) { const s = { id: `shp_${ships.size + 1}`, rates: [RATE] }; ships.set(s.id, s); return reply(s); }
    const s = ships.get(id);
    if (act === 'buy') {
      if (buy) return buy();
      bought.push(id); await wait();
      Object.assign(s, { postage_label: { label_url: `https://l.test/${id}.pdf` }, selected_rate: RATE, tracking_code: `94${id}` });
    }
    if (act === 'refund') {
      if (s.refund_status) return reply({ error: { message: 'already requested' } }, 422);
      s.refund_status = 'submitted'; refunds.push(id);
    }
    return reply(s);
  } };
}
const labelled = async (id, ep) => ({ ctx: { db, env: shipFrom, catalog, fetch: ep.fetch }, order: (await O.markPaid(db, succeeded(id), catalog, schema)).order.id });

test('a second tab can not price or buy while a label is being bought', { skip }, async () => {
  const ep = easypost({ slow: 120 }), { ctx, order } = await labelled('cs_test_l1', ep);
  const price = await quoteLabel(ctx, order), first = buyLabel(ctx, order, price);
  await new Promise(r => setTimeout(r, 50));
  await assert.rejects(quoteLabel(ctx, order), /being bought right now/);
  await assert.rejects(buyLabel(ctx, order, price), /being bought right now/);
  assert.equal((await first).bought, true);
  assert.deepEqual(ep.bought, ['shp_1']);
  assert.equal((await quoteLabel(ctx, order)).bought, true);
});
test('EasyPost refuses the purchase: the order is free to try again at once', { skip }, async () => {
  const ep = easypost({ buy: () => reply({ error: { message: 'no funds' } }, 402) }), { ctx, order } = await labelled('cs_test_l2', ep);
  await assert.rejects(buyLabel(ctx, order, await quoteLabel(ctx, order)), /no funds/);
  assert.equal((await quoteLabel(ctx, order)).bought, false);
});
test('a label can be cancelled after a refund, once, even when the answer got lost', { skip }, async () => {
  const ep = easypost(), { ctx, order } = await labelled('cs_test_l3', ep);
  await buyLabel(ctx, order, await quoteLabel(ctx, order));
  await O.applyRefund(db, refund('cs_test_l3', 3650));
  const blip = { ...db, query: (q, p) => { if (/label_shipment_id = NULL/.test(q)) throw new Error('blip'); return db.query(q, p); } };
  await assert.rejects(cancelLabel({ ...ctx, db: blip }, order), /blip/);
  assert.equal((await cancelLabel(ctx, order)).cancelled, true);
  assert.deepEqual(ep.refunds, ['shp_1']);
  assert.equal((await O.getOrder(db, order)).label_url, null);
});

// ── Email list ──
const tokenIn = (msg) => msg.textContent.match(/token=([\w-]+)/)[1];
async function joined(m, email) { await subscribe(deps(m), { email }); assert.equal(await confirm(deps(m), tokenIn(m.sent.at(-1))), 'confirmed'); }
const later = () => db.query(`UPDATE subscribers SET confirm_sent_at = now() - interval '1 hour'`);
const statusOf = async (email) => (await db.query('SELECT status FROM subscribers WHERE email = $1', [email]))[0]?.status;

test('someone else typing the address does not undo an unsubscribe; the link does', { skip }, async () => {
  const m = mail(); await joined(m, 'ann@example.com');
  await unsubscribe(deps(m), 'ann@example.com'); await later();
  assert.equal(await subscribe(deps(m), { email: 'ann@example.com' }), 'send');
  assert.equal(await statusOf('ann@example.com'), 'unsubscribed');
  assert.equal(await confirm(deps(m), tokenIn(m.sent.at(-1))), 'confirmed');
  assert.equal(await mayEmail(db, 'ann@example.com', 'marketing'), true);
});
test('an old confirm link does not undo an unsubscribe made in Brevo', { skip }, async () => {
  const m = mail(); await joined(m, 'ben@example.com');
  const old = tokenIn(m.sent.at(-1));
  assert.equal(await applyBrevoEvent(db, { event: 'unsubscribe', email: 'ben@example.com', ts_event: 1 }), 'applied');
  assert.equal(await confirm(deps(m), old), 'invalid');
  assert.equal(await statusOf('ben@example.com'), 'unsubscribed');
});
test('a Brevo opt-out is recorded and applied together, once', { skip }, async () => {
  const m = mail(); await joined(m, 'cat@example.com');
  const ev = { event: 'spam', email: 'Cat@example.com', ts_event: 2 };
  await assert.rejects(applyBrevoEvent({ query: async () => { throw new Error('blip'); } }, ev));
  assert.deepEqual([await applyBrevoEvent(db, ev), await applyBrevoEvent(db, ev)], ['applied', 'duplicate']);
  assert.equal(await statusOf('cat@example.com'), 'unsubscribed');
  assert.equal(await applyBrevoEvent(db, { event: 'hard_bounce', email: 'new@example.com', ts_event: 3 }), 'applied');
  assert.equal(await mayEmail(db, 'new@example.com', 'transactional'), false);
});
test('sign-ups are limited per connection and per day', { skip }, async () => {
  const m = mail(), from = (i, ip) => subscribe(deps(m), { email: `v${i}@example.com`, ip });
  for (let i = 0; i < PER_IP_HOUR; i++) await from(i, '203.0.113.5');
  await assert.rejects(from(900, '203.0.113.5'), { status: 429 });
  assert.equal(await from(901, '203.0.113.6'), 'send');
  await db.query(`INSERT INTO subscribers (email, confirm_sent_at) SELECT 'x' || n || '@example.com', now() FROM generate_series(1, $1::int) n`, [PER_DAY]);
  await assert.rejects(from(902, '203.0.113.7'), /tomorrow/);
  assert.equal(m.sent.length, PER_IP_HOUR + 1);
});
test('interests stay a short list, and erasing takes the address out of the event log', { skip }, async () => {
  const m = mail(); await joined(m, 'eve@example.com');
  for (let i = 0; i < 5; i++) await subscribe(deps(m), { email: 'eve@example.com', interests: Array.from({ length: 10 }, (_, k) => `j-${i}-${k}`) });
  assert.ok((await db.query('SELECT cardinality(interests) AS n FROM subscribers'))[0].n <= 20);
  await applyBrevoEvent(db, { event: 'unsubscribe', email: 'eve@example.com', ts_event: 4 });
  await eraseSubscriber(db, 'eve@example.com');
  assert.ok(!JSON.stringify([await db.query('SELECT * FROM brevo_events'), await db.query('SELECT * FROM subscribers')]).includes('eve@'));
});
test('the sign-up form: odd bodies get 400, and no email service means a plain "not now"', { skip }, async () => {
  const post = async (body) => (await signUp(new Request('https://s.test/api/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body }), {})).status;
  for (const body of ['null', '[]', '5', '{', '{"email":5}']) assert.equal(await post(body), 400, body);
  delete process.env.BREVO_API_KEY;
  assert.equal(await post('{"email":"a@example.com"}'), 503);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM subscribers'))[0].n, 0);
});
