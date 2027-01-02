// Shipping labels from the admin page, with a stand-in EasyPost: nothing here
// reaches the network. The database parts need Postgres (tests/helpers/pgdb.mjs).
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { localDb } from './helpers/pgdb.mjs';
import catalog from '../products/catalog.json' with { type: 'json' };
import { quoteLabel, buyLabel, cancelLabel, packedWeight } from '../netlify/functions/lib/labels.mjs';
import { createPendingOrder, getOrder } from '../netlify/functions/lib/orders.mjs';
import { priceCart } from '../netlify/functions/lib/pricing.mjs';

const db = await localDb();
const skip = db ? false : 'set PG_MODULE and TEST_DATABASE_URL to run DB tests';
after(() => db?.close());
let calls, shipments, lose;
beforeEach(async () => { calls = []; shipments = new Map(); lose = null; if (db) await db.reset(); });

const ENV = { EASYPOST_API_KEY: 'EZTKtest', SHIP_FROM_ZIP: '00000', SHIP_FROM_STREET1: '1 Test St', SHIP_FROM_CITY: 'Testville', SHIP_FROM_STATE: 'CO' };
const RATES = [
  { id: 'rate_fast', carrier: 'USPS', service: 'Priority', rate: '14.21', currency: 'USD', delivery_days: 2 },
  { id: 'rate_cheap', carrier: 'USPS', service: 'GroundAdvantage', rate: '6.61', currency: 'USD', delivery_days: 4 },
];
/** A small EasyPost: quotes, sells each shipment one label, refunds. */
async function fetch(url, { method, body }) {
  const [, id, act] = new URL(url).pathname.match(/^\/v2\/shipments(?:\/(\w+))?(?:\/(\w+))?$/);
  const sent = body && JSON.parse(body);
  calls.push([method, act ?? (id ? 'get' : 'create'), sent]);
  const answer = (data, status = 200) => new Response(JSON.stringify(data), { status });
  if (!id) {
    const s = { id: `shp_${shipments.size + 1}`, rates: RATES, forms: [] };
    shipments.set(s.id, s);
    return answer(s);
  }
  const s = shipments.get(id);
  if (act === 'buy') {
    if (s.postage_label) return answer({ error: { code: 'SHIPMENT.POSTAGE.EXISTS', message: 'Postage already exists' } }, 422);
    Object.assign(s, { postage_label: { label_url: `https://labels.test/${id}.pdf` }, selected_rate: RATES.find(r => r.id === sent.rate.id), tracking_code: `9400${id}` });
    if (lose === 'buy') { lose = null; throw new TypeError('connection lost'); }
  }
  if (act === 'forms') {
    if (lose === 'forms') return answer({ error: { message: 'not here' } }, 422);
    s.forms = [{ form_type: sent.form.type, form_url: `https://labels.test/${id}-code.pdf` }];
  }
  if (act === 'refund') s.refund_status = 'submitted';
  return answer(s);
}
const did = (act) => calls.filter(c => c[1] === act).length;

let n = 0;
async function order(over = {}) {
  const id = await createPendingOrder(db, { sessionId: `cs_test_${++n}`, currency: 'usd', lines: priceCart(catalog, [{ slug: 'glow-flora-clip', qty: 2 }]) });
  const o = { status: 'paid', livemode: false, shipping_service: 'USPS Ground Advantage', country: 'US', ...over };
  await db.query(`UPDATE orders SET status = $2, livemode = $3, shipping_service = $4, shipping_name = 'Robin', shipping_address = $5 WHERE id = $1`,
    [id, o.status, o.livemode, o.shipping_service, { line1: '100 Example Street', city: 'Sampletown', state: 'CO', postal_code: '00000', country: o.country }]);
  return id;
}
const ctx = (env = ENV) => ({ db, env, catalog, fetch });
const refuses = (promise, status, text) => assert.rejects(promise, e => e.status === status && text.test(e.message));

test('the weight guess comes from the catalog', () => {
  // two Stems at 1.3 oz and 3 oz of packing, rounded up
  assert.equal(packedWeight(catalog, [{ slug: 'glow-flora-clip', qty: 2 }]), 6);
});

test('quote, buy and print: the price shown is the price paid', { skip }, async () => {
  const id = await order();
  const q = await quoteLabel(ctx(), id, { weightOz: 5.25 });
  assert.deepEqual([q.cents, q.service, q.asPicked, q.weightOz, q.test, q.bought], [661, 'USPS Ground Advantage', true, 5.3, true, false]);
  const { shipment } = calls[0][2];
  assert.deepEqual(shipment.options, { label_format: 'PDF', label_size: '4x6' });
  assert.equal(shipment.to_address.street1, '100 Example Street');
  assert.deepEqual([shipment.parcel.weight, shipment.parcel.length], [5.3, 8]);
  assert.equal(did('buy'), 0);                         // a quote spends nothing

  await refuses(buyLabel(ctx(), id, { ...q, cents: 1 }), 409, /out of date/);
  await refuses(buyLabel(ctx(), id, { ...q, shipment: 'shp_9' }), 409, /out of date/);
  const label = await buyLabel(ctx(), id, q);
  assert.deepEqual([label.url, label.qr, label.cents, label.number], ['https://labels.test/shp_1.pdf', 'https://labels.test/shp_1-code.pdf', 661, '9400shp_1']);
  const o = await getOrder(db, id);
  assert.deepEqual([o.status, o.tracking_carrier, o.tracking_number, o.label_cents], ['paid', 'USPS', '9400shp_1', 661]);
  assert.equal(o.shipping_email_at, null);             // the buyer hears when it ships, not before

  // A second press, or a new quote, gives the same label and buys nothing.
  assert.equal((await buyLabel(ctx(), id, q)).url, label.url);
  assert.equal((await quoteLabel(ctx(), id)).bought, true);
  assert.equal(did('buy'), 1);
});

test('a purchase whose answer got lost is found again, not bought twice', { skip }, async () => {
  const id = await order();
  const q = await quoteLabel(ctx(), id);
  lose = 'buy';
  await assert.rejects(buyLabel(ctx(), id, q), /connection lost/);
  assert.equal((await getOrder(db, id)).label_url, null);
  assert.equal((await buyLabel(ctx(), id, q)).url, 'https://labels.test/shp_1.pdf');
  assert.equal(did('buy'), 1);

  const second = await order();
  const q2 = await quoteLabel(ctx(), second);
  lose = 'buy';
  await assert.rejects(buyLabel(ctx(), second, q2));
  assert.equal((await quoteLabel(ctx(), second)).bought, true);   // asking for the price again finds it too
  assert.equal(did('buy'), 2);
});

test('the service the buyer picked wins; without it, the cheapest', { skip }, async () => {
  assert.equal((await quoteLabel(ctx(), await order({ shipping_service: 'USPS Priority' }))).cents, 1421);
  const q = await quoteLabel(ctx(), await order({ shipping_service: 'UPS Ground' }));
  assert.deepEqual([q.cents, q.asPicked], [661, false]);
});

test('no post office code still leaves a label to print', { skip }, async () => {
  const id = await order();
  lose = 'forms';
  const label = await buyLabel(ctx(), id, await quoteLabel(ctx(), id));
  assert.deepEqual([label.bought, label.qr], [true, null]);
});

test('test and live never mix, and an order must be ready to ship', { skip }, async () => {
  await refuses(quoteLabel(ctx(), await order({ livemode: true })), 409, /real order/);
  await refuses(quoteLabel(ctx({ ...ENV, EASYPOST_API_KEY: 'EZAKlive' }), await order()), 409, /real money/);
  await refuses(quoteLabel(ctx({}), await order()), 503, /EASYPOST_API_KEY/);
  await refuses(quoteLabel(ctx({ ...ENV, SHIP_FROM_STREET1: '' }), await order()), 503, /ship-from/);
  await refuses(quoteLabel(ctx(), await order({ status: 'shipped' })), 409, /ready to ship/);
  await refuses(quoteLabel(ctx(), await order({ status: 'pending' })), 409, /ready to ship/);
  await refuses(quoteLabel(ctx(), await order({ country: 'CA' })), 409, /customs form/);
  const waiting = await order();
  await db.query(`UPDATE order_items SET preorder = true WHERE order_id = $1`, [waiting]);
  await refuses(quoteLabel(ctx(), waiting), 409, /ready to ship/);
  await refuses(quoteLabel(ctx(), await order(), { weightOz: -1 }), 400, /ounces/);
  await refuses(quoteLabel(ctx(), 999), 404, /No such order/);
  assert.equal(did('create') + did('buy'), 0);
});

test('a cancelled label is refunded, and the next one is new', { skip }, async () => {
  const id = await order();
  await refuses(cancelLabel(ctx(), id), 409, /no label/);
  await buyLabel(ctx(), id, await quoteLabel(ctx(), id));
  assert.deepEqual(await cancelLabel(ctx(), id), { cancelled: true, refund: 'submitted' });
  const o = await getOrder(db, id);
  assert.deepEqual([o.label_url, o.tracking_number, o.label_shipment_id], [null, null, null]);
  const q = await quoteLabel(ctx(), id);
  assert.deepEqual([q.bought, q.shipment], [false, 'shp_2']);

  const shipped = await order();
  await buyLabel(ctx(), shipped, await quoteLabel(ctx(), shipped));
  await db.query(`UPDATE orders SET status = 'shipped' WHERE id = $1`, [shipped]);
  await refuses(cancelLabel(ctx(), shipped), 409, /already marked as shipped/);
});
