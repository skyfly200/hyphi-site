// Shipping labels for the admin page: quote, buy, print, cancel.
//
// Buying spends money, so it takes two presses there: "Get label price" makes an
// EasyPost shipment and shows what it costs, then "Buy" pays for exactly that
// shipment at exactly that price. With an EasyPost test key a label is free and
// marked as a sample. A live key only buys for live orders, and a test key only
// for test orders.
//
// Labels are 4 x 6 inch PDFs: they fit a label printer, and print at actual size
// on plain paper too. US labels can also be a USPS QR code that the post office
// prints from, so no printer is needed at all.
import { easypost } from './easypost.mjs';
import { parcelFor, toEasyPostAddress, fromAddress, pickRates, label as serviceName } from './shipping.mjs';
import { orderItems, getOrder } from './orders.mjs';

const stop = (status, message) => Object.assign(new Error(message), { status });
/** How long one purchase may run before another press can take over. EasyPost gets 20 seconds to answer. */
const BUYING = `label_url IS NULL AND label_bought_at > now() - interval '2 minutes'`;
const BUSY = 'This label is being bought right now, maybe in another tab. Look again in two minutes.';
const isTestKey = (key) => /^EZTK/.test(key);

function setup(env, order) {
  const key = env.EASYPOST_API_KEY;
  if (!key) throw stop(503, 'EasyPost is not set up yet (EASYPOST_API_KEY).');
  if (isTestKey(key) === !!order.livemode) {
    throw stop(409, order.livemode ? 'This is a real order, and EasyPost is on its test key.' : 'This is a test order, and EasyPost is on its live key. A label here would cost real money.');
  }
  const from = fromAddress(env);
  if (!from?.street1 || !from.city || !from.state) {
    throw stop(503, 'A label needs your full ship-from address: SHIP_FROM_STREET1, SHIP_FROM_CITY, SHIP_FROM_STATE and SHIP_FROM_ZIP.');
  }
  return { key, from };
}

async function shippable(db, id) {
  const order = await getOrder(db, id);
  if (!order) throw stop(404, 'No such order');
  const items = await orderItems(db, id);
  if (!['paid', 'fulfilled'].includes(order.status) || (items.some(i => i.preorder) && !order.preorder_released_at)) {
    throw stop(409, 'Only an order that is ready to ship can get a label.');
  }
  if (!order.shipping_address?.country) throw stop(409, 'This order has no shipping address.');
  // A customs form is a signed statement about what is in the box, so it stays a person's step.
  if (order.shipping_address.country !== 'US') {
    throw stop(409, 'Labels outside the US need a customs form that you sign. Buy this one on easypost.com, then paste its tracking number here.');
  }
  return { order, items };
}

/** The catalog's guess at the packed weight in ounces, for the page's weight box. */
export function packedWeight(catalog, items) {
  return parcelOf(catalog, items).weight;
}
function parcelOf(catalog, items) {
  const lines = items.map((i) => {
    const product = catalog.products.find(p => p.slug === (i.product_slug ?? i.slug));
    if (!product) throw stop(409, 'A product in this order is not in the catalog any more.');
    return { product, qty: i.quantity ?? i.qty };
  });
  return parcelFor(catalog, lines);
}

/** Write a bought shipment on its order. Safe to repeat. */
async function record(db, id, shipment) {
  const [row] = await db.query(
    `UPDATE orders SET label_shipment_id = $2, label_url = $3, label_service = $4, label_cents = $5, label_qr_url = $6,
       label_bought_at = COALESCE(label_bought_at, now()), tracking_carrier = $7, tracking_number = $8
     WHERE id = $1 RETURNING *`,
    [id, shipment.id, shipment.postage_label.label_pdf_url || shipment.postage_label.label_url, serviceName(shipment.selected_rate),
     Math.round(Number(shipment.selected_rate.rate) * 100), shipment.forms?.find(f => f.form_type === 'label_qr_code')?.form_url ?? null,
     shipment.selected_rate.carrier, shipment.tracking_code]);
  return row;
}
const facts = (o) => ({
  bought: true, url: o.label_url, qr: o.label_qr_url, service: o.label_service, cents: o.label_cents,
  carrier: o.tracking_carrier, number: o.tracking_number,
});

/** What the label costs: the service the buyer picked, or the cheapest when it is gone. */
export async function quoteLabel({ db, env, catalog, fetch }, id, { weightOz } = {}) {
  const { order, items } = await shippable(db, id);
  if (order.label_url) return facts(order);
  const { key, from } = setup(env, order);
  if (order.label_shipment_id) {
    // A purchase whose answer never came back: EasyPost knows if it went through.
    const old = await easypost(key, 'GET', `/shipments/${order.label_shipment_id}`, null, { fetch });
    if (old.postage_label && old.refund_status == null) return facts(await record(db, id, old));
  }
  if ((await db.query(`SELECT 1 FROM orders WHERE id = $1 AND ${BUYING}`, [id])).length) throw stop(409, BUSY);
  const parcel = parcelOf(catalog, items);
  if (weightOz != null) {
    const w = Number(weightOz);
    if (!(w > 0 && w <= 1120)) throw stop(400, 'Type the packed weight in ounces.');
    parcel.weight = Math.round(w * 10) / 10;
  }
  const shipment = await easypost(key, 'POST', '/shipments', { shipment: {
    to_address: toEasyPostAddress({ name: order.shipping_name, address: order.shipping_address }), from_address: from, parcel,
    reference: `H-${String(id).padStart(5, '0')}`, options: { label_format: 'PDF', label_size: '4x6' },
  } }, { fetch });
  const rates = (shipment.rates ?? []).filter(r => String(r.currency).toLowerCase() === order.currency);
  const same = rates.filter(r => serviceName(r) === order.shipping_service).sort((a, b) => a.rate - b.rate)[0];
  const rate = same ?? pickRates(rates, order.currency, 1)[0];
  if (!rate) throw stop(409, 'EasyPost has no service for this address and weight.');
  const kept = await db.query(
    `UPDATE orders SET label_shipment_id = $2, label_bought_at = NULL WHERE id = $1 AND label_url IS NULL AND NOT COALESCE(${BUYING}, false) RETURNING id`, [id, shipment.id]);
  if (!kept.length) throw stop(409, BUSY);
  return {
    bought: false, shipment: shipment.id, rate: rate.id, cents: Math.round(Number(rate.rate) * 100), service: serviceName(rate),
    asPicked: !!same, weightOz: parcel.weight, test: isTestKey(key),
  };
}

/** Pay for the quoted shipment. Pressing twice, or again after a lost answer, never buys twice. */
export async function buyLabel({ db, env, fetch }, id, { shipment: sid, rate: rid, cents } = {}) {
  const { order } = await shippable(db, id);
  if (order.label_url) return facts(order);
  const { key } = setup(env, order);
  if (!sid || sid !== order.label_shipment_id) throw stop(409, 'That price is out of date. Get the label price again.');
  let shipment = await easypost(key, 'GET', `/shipments/${sid}`, null, { fetch });
  if (!shipment.postage_label) {
    const rate = shipment.rates?.find(r => r.id === rid);
    if (!rate || Math.round(Number(rate.rate) * 100) !== cents) throw stop(409, 'That price is out of date. Get the label price again.');
    // Claimed first, so no other tab can ask for a new price and buy that one too.
    const claim = await db.query(
      `UPDATE orders SET label_bought_at = now() WHERE id = $1 AND label_shipment_id = $2 AND label_url IS NULL AND NOT COALESCE(${BUYING}, false) RETURNING id`, [id, sid]);
    if (!claim.length) throw stop(409, BUSY);
    try {
      // One EasyPost shipment holds one label, so a second purchase of it is refused there too.
      shipment = await easypost(key, 'POST', `/shipments/${sid}/buy`, { rate: { id: rid } }, { fetch, timeoutMs: 20000 });
    } catch (err) {
      // EasyPost said no: nothing was bought. With no answer at all, the claim stays until it runs out.
      if (err?.name === 'EasyPostError' && err.status < 500) await db.query('UPDATE orders SET label_bought_at = NULL WHERE id = $1 AND label_url IS NULL', [id]);
      throw err;
    }
  }
  const row = await record(db, id, shipment);
  if (shipment.selected_rate.carrier !== 'USPS') return facts(row);
  // The post office code is a bonus: without it there is still a label to print.
  try {
    const withCode = await easypost(key, 'POST', `/shipments/${sid}/forms`, { form: { type: 'label_qr_code' } }, { fetch });
    const qr = withCode.forms?.find(f => f.form_type === 'label_qr_code')?.form_url;
    if (qr) return facts((await db.query(`UPDATE orders SET label_qr_url = $2 WHERE id = $1 RETURNING *`, [id, qr]))[0]);
  } catch (err) { console.warn('[labels] no post office code', id, err?.status, err?.message); }
  return facts(row);
}

/** Ask for the postage back and clear the label. USPS takes unused labels back for 30 days. */
export async function cancelLabel({ db, env, fetch }, id) {
  const order = await getOrder(db, id);
  if (!order?.label_url) throw stop(409, 'This order has no label.');
  // A refunded order is the usual reason to want the postage back.
  if (!['paid', 'fulfilled', 'refunded'].includes(order.status) || order.shipped_at) throw stop(409, 'This order is already marked as shipped.');
  const { key } = setup(env, order);
  const at = `/shipments/${order.label_shipment_id}`;
  // Asked for before, and the answer never reached the database? Then don't ask twice.
  let { refund_status: refund } = await easypost(key, 'GET', at, null, { fetch });
  if (!refund || refund === 'rejected') ({ refund_status: refund } = await easypost(key, 'POST', `${at}/refund`, null, { fetch }));
  if (refund === 'rejected') throw stop(409, 'The carrier refused the refund, so the label stays.');
  await db.query(
    `UPDATE orders SET label_shipment_id = NULL, label_url = NULL, label_service = NULL, label_cents = NULL, label_qr_url = NULL,
       label_bought_at = NULL, tracking_carrier = NULL, tracking_number = NULL WHERE id = $1`, [id]);
  return { cancelled: true, refund };
}
