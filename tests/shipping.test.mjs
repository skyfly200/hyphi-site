import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priceLine } from '../netlify/functions/lib/pricing.mjs';
import {
  parcelFor, customsFor, toEasyPostAddress, fromAddress, pickRates, toStripeOptions,
} from '../netlify/functions/lib/shipping.mjs';

const catalog = JSON.parse(readFileSync(new URL('../products/catalog.json', import.meta.url)));
// Shipping logic is tested with every product buyable; the real statuses are tested in pricing.test.mjs.
const forSale = (c) => ({ ...c, products: c.products.map(p => ({ ...p, status: 'available' })) });
const clip = (qty = 1) => priceLine(catalog, { slug: 'glow-flora-clip', qty, options: {} });
const sprout = (qty = 1) => priceLine(forSale(catalog), { slug: 'smart-sprout', qty, options: { solid: 'icosa' } });

test('every product has a shipping size', () => {
  for (const p of catalog.products) {
    assert.ok(p.ship?.weightOz > 0 && p.ship.lengthIn && p.ship.widthIn && p.ship.heightIn && p.ship.hsCode, p.slug);
  }
});

test('one parcel: weights add up, biggest box wins', () => {
  const pkg = catalog.shipping.packaging.weightOz;
  const p = parcelFor(catalog, [clip(2), sprout(1)]);
  assert.equal(p.weight, Math.ceil(pkg + 2 * clip().product.ship.weightOz + sprout().product.ship.weightOz));
  const boxes = [clip().product.ship, sprout().product.ship].map((s) => [s.lengthIn, s.widthIn, s.heightIn]);
  const biggest = boxes.reduce((a, b) => (b[0] * b[1] * b[2] > a[0] * a[1] * a[2] ? b : a));
  assert.ok(p.length * p.width * p.height >= biggest[0] * biggest[1] * biggest[2]);
  assert.deepEqual((({ length, width, height }) => [length, width, height])(parcelFor(catalog, [clip(1)])), boxes[0]);
});

test('one parcel: several pieces get a box with room for all of them', () => {
  const s = clip().product.ship, one = s.lengthIn * s.widthIn * s.heightIn;
  for (const n of [2, 3, 7, 10]) {
    const p = parcelFor(catalog, [clip(n)]);
    assert.ok(p.length * p.width * p.height >= n * one, `${n} pieces`);
    assert.ok(p.length <= 24, `${n} pieces: ${p.length} in is not a long tube`);
  }
});

test('customs lines carry line totals and no certification', () => {
  const c = customsFor(catalog, [clip(2)]);
  assert.equal(c.customs_certify, false);
  assert.equal(c.customs_items[0].quantity, 2);
  assert.equal(c.customs_items[0].value, ((clip().unitAmount * 2) / 100).toFixed(2));
  assert.equal(c.customs_items[0].origin_country, 'US');
});

test('Stripe address maps to EasyPost, nested or flat', () => {
  const nested = toEasyPostAddress({ name: 'A B', address: { line1: '1 Main', city: 'Toronto', state: 'ON', postal_code: 'M5V 2T6', country: 'CA' } });
  assert.deepEqual(nested, { name: 'A B', street1: '1 Main', street2: undefined, city: 'Toronto', state: 'ON', zip: 'M5V 2T6', country: 'CA' });
  assert.equal(toEasyPostAddress({ postal_code: '80302', country: 'US' }).zip, '80302');
});

test('ship-from address only comes from env', () => {
  assert.equal(fromAddress({}), null);
  assert.equal(fromAddress({ SHIP_FROM_ZIP: '80302' }).country, 'US');
});

const rates = [
  { id: 'r1', carrier: 'USPS', service: 'GroundAdvantage', rate: '6.03', currency: 'USD', delivery_days: 5 },
  { id: 'r2', carrier: 'USPS', service: 'Priority', rate: '9.10', currency: 'USD', delivery_days: 2 },
  { id: 'r3', carrier: 'UPS', service: 'Ground', rate: '11.00', currency: 'USD', delivery_days: 4 },
  { id: 'r4', carrier: 'USPS', service: 'Express', rate: '31.20', currency: 'USD', delivery_days: 1 },
  { id: 'r5', carrier: 'X', service: 'Odd', rate: '1.00', currency: 'CAD', delivery_days: 9 },
];

test('picks cheapest first, then only faster ones', () => {
  assert.deepEqual(pickRates(rates, 'usd', 3).map(r => r.id), ['r1', 'r2', 'r4']);
  assert.deepEqual(pickRates(rates, 'usd', 1).map(r => r.id), ['r1']);
  assert.deepEqual(pickRates([], 'usd'), []);
});

test('Stripe options in cents with handling and estimates', () => {
  const [opt] = toStripeOptions(pickRates(rates, 'usd', 1), { ...catalog, shipping: { ...catalog.shipping, handling: 150 } });
  assert.equal(opt.shipping_rate_data.fixed_amount.amount, 603 + 150);
  assert.equal(opt.shipping_rate_data.display_name, 'USPS Ground Advantage');
  assert.deepEqual(opt.shipping_rate_data.delivery_estimate.minimum, { unit: 'business_day', value: 5 });
  assert.equal(opt.shipping_rate_data.metadata.easypost_rate, 'r1');
});

test('catalog has no flat shipping fallback', () => {
  assert.equal(catalog.shipping.rates, undefined);
});

test('packing cost is built into every shipping rate, once per order', async () => {
  const { packagingCents } = await import('../netlify/functions/lib/shipping.mjs');
  const env = { SHIP_PACKAGING_CENTS: '{"glow-flora-clip": 50}' };
  assert.equal(packagingCents(catalog, [clip()], {}), 0, 'unset adds nothing');
  assert.equal(packagingCents(catalog, [clip(2)], env), 50, 'one box per order');
  assert.equal(packagingCents(catalog, [sprout()], env), 0, 'no cost set for this product');
  assert.equal(packagingCents(catalog, [clip(), sprout()], env), 50);
  assert.equal(packagingCents(catalog, [clip(), sprout()], { SHIP_PACKAGING_CENTS: '40' }), 40, 'one number for all');
  assert.equal(packagingCents(catalog, [clip()], { SHIP_PACKAGING_CENTS: 'oops' }), 0);
  assert.equal(packagingCents(catalog, [clip()], { SHIP_PACKAGING_CENTS: '{"glow-flora-clip": -5}' }), 0);
  const [opt] = toStripeOptions(pickRates(rates, 'usd', 1), catalog, 'US:80302', packagingCents(catalog, [clip()], env));
  assert.equal(opt.shipping_rate_data.fixed_amount.amount, 603 + 50);
  assert.equal(catalog.shipping.handling, 0);
});

test('label: carrier account names and upper-case service codes read cleanly', async () => {
  const { label } = await import('../netlify/functions/lib/shipping.mjs');
  assert.equal(label({ carrier: 'FedExDefault', service: 'FEDEX_GROUND' }), 'FedEx Ground');
  assert.equal(label({ carrier: 'USPS', service: 'GroundAdvantage' }), 'USPS Ground Advantage');
});
