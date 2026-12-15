import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priceLine } from '../netlify/functions/lib/pricing.mjs';
import {
  parcelFor, customsFor, toEasyPostAddress, fromAddress, pickRates, toStripeOptions,
} from '../netlify/functions/lib/shipping.mjs';

const catalog = JSON.parse(readFileSync(new URL('../products/catalog.json', import.meta.url)));
const clip = (qty = 1) => priceLine(catalog, { slug: 'glow-flora-clip', qty, options: {} });
const sprout = (qty = 1) => priceLine(catalog, { slug: 'smart-sprout', qty, options: { solid: 'icosa' } });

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
  assert.deepEqual([p.length, p.width, p.height], biggest);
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
