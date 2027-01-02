// Integration tests against a real Postgres (see tests/helpers/pgdb.mjs).
// Skipped unless PG_MODULE and TEST_DATABASE_URL are set. Brevo and Stripe are faked.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { localDb } from './helpers/pgdb.mjs';
import catalog from '../products/catalog.json' with { type: 'json' };
import { priceCart } from '../netlify/functions/lib/pricing.mjs';
import { subscribe, confirm, recordPaid, ship } from '../netlify/functions/lib/flows.mjs';
import { applyBrevoEvent, mayEmail, eraseSubscriber } from '../netlify/functions/lib/subscribers.mjs';
import { createPendingOrder, applyRefund, orderBySession, orderItems, beginEvent, finishEvent } from '../netlify/functions/lib/orders.mjs';
import { handleEvent, processWebhook } from '../netlify/functions/lib/webhook.mjs';
import { route as adminRoute } from '../netlify/functions/admin.mjs';

const db = await localDb();
const skip = db ? false : 'set PG_MODULE and TEST_DATABASE_URL to run DB tests';
after(() => db?.close());
beforeEach(async () => { if (db) await db.reset(); });

/** Fake Brevo: records sends and contact upserts; can be told to fail. */
function fakeBrevo() {
  const sent = [], contacts = [];
  let failNext = 0;
  const fetch = async (url, init) => {
    if (failNext > 0) { failNext--; return new Response(JSON.stringify({ message: 'down' }), { status: 503 }); }
    const body = JSON.parse(init.body ?? '{}');
    if (url.endsWith('/smtp/email')) { sent.push(body); return new Response(JSON.stringify({ messageId: `<m${sent.length}>` }), { status: 201 }); }
    if (url.endsWith('/contacts')) { contacts.push(body); return new Response(JSON.stringify({ id: 100 + contacts.length }), { status: 201 }); }
    return new Response('{}', { status: 404 });
  };
  return { sent, contacts, fetch, fail: (n = 1) => { failNext = n; } };
}
const cfg = { key: 'xkeysib-test', sender: { email: 'hello@example.com', name: 'Hyphi' }, listId: 7 };
const env = { SITE_URL: 'https://hyphi.test' };
const deps = (b) => ({ db, brevo: cfg, env, origin: 'https://ignored.test', fetch: b.fetch, catalog });
const tokenFrom = (mail) => mail.textContent.match(/token=([A-Za-z0-9_-]+)/)[1];

test('double opt-in: send, throttle, confirm, sync to the Brevo list', { skip }, async () => {
  const b = fakeBrevo();
  assert.equal(await subscribe(deps(b), { email: ' Ada@Example.com ', source: 'product', interests: ['glow-flora-clip'], ip: '203.0.113.9', ua: 'UA' }), 'send');
  assert.equal(b.sent.length, 1);
  assert.match(b.sent[0].textContent, /https:\/\/hyphi\.test\/subscribe\/confirm\/\?token=/);
  assert.equal(await subscribe(deps(b), { email: 'ada@example.com', interests: ['smart-sprout'] }), 'throttled');
  assert.equal(b.sent.length, 1);

  const [row] = await db.query(`SELECT status, interests, host(consent_ip) AS ip, encode(confirm_token_hash, 'hex') AS h FROM subscribers`);
  assert.equal(row.status, 'pending');
  assert.deepEqual(row.interests.sort(), ['glow-flora-clip', 'smart-sprout']);
  assert.equal(row.ip, '203.0.113.9');
  assert.notEqual(row.h, tokenFrom(b.sent[0])); // only the hash is stored

  const token = tokenFrom(b.sent[0]);
  assert.equal(await confirm(deps(b), token), 'confirmed');
  assert.equal(b.contacts.length, 1);
  assert.deepEqual(b.contacts[0].listIds, [7]);
  assert.equal(b.contacts[0].attributes.SOURCE, 'product');
  assert.equal(await confirm(deps(b), token), 'already');
  assert.equal(await confirm(deps(b), 'x'.repeat(43)), 'invalid');
  const [s] = await db.query(`SELECT status, tags, brevo_contact_id, brevo_synced_at FROM subscribers`);
  assert.deepEqual([s.status, s.tags, s.brevo_contact_id], ['confirmed', ['subscriber'], 101]);
  assert.ok(s.brevo_synced_at);
  assert.equal(await subscribe(deps(b), { email: 'ada@example.com' }), 'already');
  assert.equal(b.sent.length, 1);
});

test('confirm links expire after 7 days; a failed send can be retried at once', { skip }, async () => {
  const b = fakeBrevo();
  b.fail();
  await assert.rejects(subscribe(deps(b), { email: 'bo@example.com' }));
  assert.equal(await subscribe(deps(b), { email: 'bo@example.com' }), 'send');
  await db.query(`UPDATE subscribers SET confirm_sent_at = now() - interval '8 days'`);
  assert.equal(await confirm(deps(b), tokenFrom(b.sent[0])), 'expired');
});

test('Brevo webhook events suppress email; duplicates are ignored', { skip }, async () => {
  const b = fakeBrevo();
  await subscribe(deps(b), { email: 'cy@example.com' });
  await confirm(deps(b), tokenFrom(b.sent[0]));
  const ev = { event: 'unsubscribe', email: 'cy@example.com', ts_event: 1765900000, camp_id: 3 };
  assert.equal(await applyBrevoEvent(db, ev), 'applied');
  assert.equal(await applyBrevoEvent(db, ev), 'duplicate');
  assert.equal(await mayEmail(db, 'cy@example.com', 'marketing'), false);
  assert.equal(await mayEmail(db, 'cy@example.com', 'transactional'), true);
  // Signing up again is a new, explicit request: it starts a fresh opt-in
  // (after the resend window, so an address can't be bounced back in at once).
  assert.equal(await subscribe(deps(b), { email: 'cy@example.com' }), 'throttled');
  await db.query(`UPDATE subscribers SET confirm_sent_at = now() - interval '11 minutes'`);
  assert.equal(await subscribe(deps(b), { email: 'cy@example.com' }), 'send');

  assert.equal(await applyBrevoEvent(db, { event: 'hard_bounce', email: 'gone@example.com', ts_event: 1 }), 'applied');
  assert.equal(await mayEmail(db, 'gone@example.com', 'transactional'), false);
  const before = b.sent.length;
  assert.equal(await subscribe(deps(b), { email: 'gone@example.com' }), 'suppressed');
  assert.equal(b.sent.length, before);
});

// A finished, captured Checkout Session as settle() returns it.
function paidSession(id, over = {}) {
  return {
    id, livemode: false, currency: 'usd', status: 'complete',
    amount_subtotal: 6000, amount_total: 6650, total_details: { amount_tax: 0 },
    customer_details: { email: 'Dee@Example.com', name: 'Dee' },
    collected_information: { shipping_details: { name: 'Dee D', address: { line1: '1 Main', city: 'Boulder', state: 'CO', postal_code: '80302', country: 'US' } } },
    shipping_cost: { amount_total: 650, shipping_rate: { display_name: 'USPS Ground Advantage' } },
    payment_intent: { id: `pi_${id}`, status: 'succeeded' },
    metadata: { cart_0: JSON.stringify(['glow-flora-clip', 2, { color: 'pink' }, 3000]) },
    ...over,
  };
}
const lines = () => priceCart(catalog, [{ slug: 'glow-flora-clip', qty: 2, options: { color: 'pink' } }]);

test('checkout -> paid: one order row, one confirmation, safe to repeat', { skip }, async () => {
  const b = fakeBrevo();
  const id = await createPendingOrder(db, { sessionId: 'cs_test_1', livemode: false, currency: 'usd', lines: lines() });
  assert.ok(id);
  assert.equal(await createPendingOrder(db, { sessionId: 'cs_test_1', livemode: false, currency: 'usd', lines: lines() }), null);

  b.fail(); // Brevo down on the first try: Stripe will retry
  await assert.rejects(recordPaid(deps(b), paidSession('cs_test_1')));
  let o = await orderBySession(db, 'cs_test_1');
  assert.equal(o.status, 'paid');
  assert.equal(o.confirmation_email_at, null);

  await recordPaid(deps(b), paidSession('cs_test_1'));
  await recordPaid(deps(b), paidSession('cs_test_1'));
  assert.equal(b.sent.length, 1);
  assert.equal(b.sent[0].subject, `Order H-${String(id).padStart(5, '0')} confirmed`);
  assert.deepEqual(b.sent[0].to, [{ email: 'dee@example.com' }]);
  o = await orderBySession(db, 'cs_test_1');
  assert.deepEqual([o.email, o.total_cents, o.shipping_cents, o.shipping_service, o.stripe_payment_intent_id], ['dee@example.com', 6650, 650, 'USPS Ground Advantage', 'pi_cs_test_1']);
  assert.equal(o.shipping_address.city, 'Boulder');
  const items = await orderItems(db, id);
  assert.deepEqual(items.map(i => [i.product_slug, i.quantity, i.unit_price_cents, i.config.color]), [['glow-flora-clip', 2, 3000, 'pink']]);
});

test('paid session with no pending row is rebuilt from cart metadata', { skip }, async () => {
  const b = fakeBrevo();
  await recordPaid(deps(b), paidSession('cs_test_2'));
  const o = await orderBySession(db, 'cs_test_2');
  assert.equal(o.status, 'paid');
  assert.equal((await orderItems(db, o.id)).length, 1);
});

test('checkout newsletter box sends the opt-in email, not a direct add', { skip }, async () => {
  const b = fakeBrevo();
  await createPendingOrder(db, { sessionId: 'cs_test_3', livemode: false, currency: 'usd', lines: lines(), newsletter: true });
  await recordPaid(deps(b), paidSession('cs_test_3', { metadata: { ...paidSession('x').metadata, newsletter: 'yes' } }));
  assert.deepEqual(b.sent.map(m => m.tags[0]), ['order-confirmation', 'double-opt-in']);
  const [s] = await db.query(`SELECT status, source FROM subscribers`);
  assert.deepEqual([s.status, s.source], ['pending', 'checkout']);
  assert.equal(b.contacts.length, 0);
});

test('webhook: expired cancels, refunds recorded, repeated events skipped', { skip }, async () => {
  const b = fakeBrevo();
  const d = { ...deps(b), key: 'sk_test_x' };
  await createPendingOrder(db, { sessionId: 'cs_test_4', livemode: false, currency: 'usd', lines: lines() });
  await handleEvent({ type: 'checkout.session.expired', data: { object: { id: 'cs_test_4' } } }, d);
  assert.equal((await orderBySession(db, 'cs_test_4')).status, 'cancelled');

  await createPendingOrder(db, { sessionId: 'cs_test_5', livemode: false, currency: 'usd', lines: lines() });
  await handleEvent({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_5' } } },
    { ...d, settle: async () => ({ state: 'paid', session: paidSession('cs_test_5') }) });
  // A late "expired" never un-pays an order.
  await handleEvent({ type: 'checkout.session.expired', data: { object: { id: 'cs_test_5' } } }, d);
  assert.equal((await orderBySession(db, 'cs_test_5')).status, 'paid');

  await applyRefund(db, { payment_intent: 'pi_cs_test_5', amount_refunded: 1000, amount_captured: 6650 });
  let o = await orderBySession(db, 'cs_test_5');
  assert.deepEqual([o.status, o.refunded_cents], ['paid', 1000]);
  await handleEvent({ type: 'charge.refunded', data: { object: { payment_intent: 'pi_cs_test_5', amount_refunded: 6650, amount_captured: 6650 } } }, d);
  o = await orderBySession(db, 'cs_test_5');
  assert.deepEqual([o.status, o.refunded_cents], ['refunded', 6650]);

  const ev = { id: 'evt_1', type: 'checkout.session.expired', livemode: false, data: { object: { id: 'cs_x' } } };
  const first = await beginEvent(db, ev);
  assert.equal(first.duplicate, false);
  assert.equal((await beginEvent(db, ev)).duplicate, false); // not finished yet: a retry runs again
  await finishEvent(db, first.id);
  assert.equal((await beginEvent(db, ev)).duplicate, true);
});

test('webhook endpoint: signature, event log and duplicate delivery', { skip }, async () => {
  const b = fakeBrevo();
  await createPendingOrder(db, { sessionId: 'cs_test_6', livemode: false, currency: 'usd', lines: lines() });
  const payload = JSON.stringify({ id: 'evt_6', type: 'checkout.session.expired', livemode: false, data: { object: { id: 'cs_test_6' } } });
  const t = Math.floor(Date.now() / 1000);
  const sig = `t=${t},v1=${createHmac('sha256', 'whsec_test').update(`${t}.${payload}`).digest('hex')}`;
  const d = { ...deps(b), key: 'sk_test_x', secret: 'whsec_test' };
  assert.equal((await processWebhook(payload, 't=1,v1=bad', d)).status, 400);
  assert.deepEqual(await processWebhook(payload, sig, d), { status: 200, body: 'ok' });
  assert.deepEqual(await processWebhook(payload, sig, d), { status: 200, body: 'ok (duplicate)' });
  const [e] = await db.query(`SELECT type, processed_at FROM stripe_events WHERE stripe_event_id = 'evt_6'`);
  assert.ok(e.processed_at);
  assert.equal((await orderBySession(db, 'cs_test_6')).status, 'cancelled');

  // A failing step keeps the error and asks Stripe to retry.
  const bad = JSON.stringify({ id: 'evt_7', type: 'checkout.session.completed', livemode: false, data: { object: { id: 'cs_test_7x' } } });
  const sig2 = `t=${t},v1=${createHmac('sha256', 'whsec_test').update(`${t}.${bad}`).digest('hex')}`;
  const r = await processWebhook(bad, sig2, { ...d, settle: async () => { throw new Error('stripe down'); } });
  assert.equal(r.status, 500);
  const [e2] = await db.query(`SELECT processed_at, error FROM stripe_events WHERE stripe_event_id = 'evt_7'`);
  assert.deepEqual([e2.processed_at, e2.error], [null, 'stripe down']);
});

test('ship sends tracking once; admin CSV and erasure', { skip }, async () => {
  const b = fakeBrevo();
  const id = await createPendingOrder(db, { sessionId: 'cs_test_7', livemode: false, currency: 'usd', lines: lines() });
  await assert.rejects(ship(deps(b), id, { carrier: 'USPS', number: '9400' }), { status: 409 });
  await recordPaid(deps(b), paidSession('cs_test_7'));
  const r1 = await ship(deps(b), id, { carrier: 'USPS', number: '9400 111' });
  assert.equal(r1.emailed, true);
  assert.equal(r1.order.status, 'shipped');
  assert.equal((await ship(deps(b), id, { carrier: 'USPS', number: '9400 222' })).emailed, false);
  assert.equal((await ship(deps(b), id, { carrier: 'USPS', number: '9400 222', resend: true })).emailed, true);
  assert.deepEqual(b.sent.map(m => m.tags[0]), ['order-confirmation', 'order-shipped', 'order-shipped']);
  assert.match(b.sent[2].textContent, /9400 222/);

  await subscribe(deps(b), { email: 'eve@example.com', source: 'footer' });
  const admin = (path, init) => adminRoute(new Request(`https://hyphi.test/api/admin/${path}`, init), { db, brevo: { ...cfg, key: null }, env: {} });
  const csv = await (await admin('subscribers.csv')).text();
  assert.match(csv, /^email,status,source/);
  assert.match(csv, /eve@example\.com,pending,footer/);
  const res = await admin('subscribers/erase', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'eve@example.com' }) });
  assert.deepEqual(await res.json(), { erased: true });
  assert.doesNotMatch(await (await admin('subscribers.csv')).text(), /eve@/);
  const summary = await (await admin('summary')).json();
  assert.equal(summary.subscribers.erased, 1);
  assert.equal(await eraseSubscriber(db, 'nobody@example.com'), null);
  const list = await (await admin('orders?view=shipped')).json();
  assert.equal(list.orders[0].items[0].qty, 2);
});
