import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL('../products/catalog.json', import.meta.url), 'utf8'));
import { priceCart } from '../netlify/functions/lib/pricing.mjs';
import { checkoutParams } from '../netlify/functions/lib/session.mjs';
import { toStripeOptions } from '../netlify/functions/lib/shipping.mjs';
import { taxEnabled, taxCode, isTaxSetupError } from '../netlify/functions/lib/tax.mjs';

const clip = catalog.products.find(p => p.slug === 'glow-flora-clip');
const lines = () => priceCart(catalog, [{ slug: clip.slug, qty: 2, options: {} }]);

test('automatic tax follows STRIPE_AUTOMATIC_TAX exactly', () => {
  assert.equal(taxEnabled({ STRIPE_AUTOMATIC_TAX: 'true' }), true);
  for (const v of [undefined, '', 'false', 'TRUE', '1', 'yes']) assert.equal(taxEnabled({ STRIPE_AUTOMATIC_TAX: v }), false, String(v));
  assert.equal(checkoutParams(catalog, lines(), 'https://x.test', { STRIPE_AUTOMATIC_TAX: 'true' }).automatic_tax.enabled, true);
  assert.equal(checkoutParams(catalog, lines(), 'https://x.test', {}).automatic_tax.enabled, false);
});

test('items and every shipping rate add tax on top of the price', () => {
  const p = checkoutParams(catalog, lines(), 'https://x.test', { STRIPE_AUTOMATIC_TAX: 'true' });
  for (const li of p.line_items) assert.equal(li.price_data.tax_behavior, 'exclusive');
  assert.equal(p.shipping_options[0].shipping_rate_data.tax_behavior, 'exclusive');
  const [opt] = toStripeOptions([{ carrier: 'USPS', service: 'GroundAdvantage', cents: 650, days: 3, id: 'r' }], catalog, 'US:80302');
  assert.equal(opt.shipping_rate_data.tax_behavior, 'exclusive');
});

test('tax codes come from the Stripe preset unless the catalog sets a valid one', () => {
  const p = checkoutParams(catalog, lines(), 'https://x.test', {});
  assert.equal(p.line_items[0].price_data.product_data.tax_code, undefined);
  const withCode = lines().map(l => ({ ...l, product: { ...l.product, taxCode: 'txcd_12345678' } }));
  assert.equal(checkoutParams(catalog, withCode, 'https://x.test', {}).line_items[0].price_data.product_data.tax_code, 'txcd_12345678');
  assert.equal(taxCode('txcd_123'), undefined);
  assert.equal(taxCode('general goods'), undefined);
  const [opt] = toStripeOptions([{ carrier: 'USPS', service: 'Priority', cents: 900, id: 'r' }],
    { ...catalog, shipping: { ...catalog.shipping, taxCode: 'txcd_87654321' } });
  assert.equal(opt.shipping_rate_data.tax_code, 'txcd_87654321');
});

test('a Stripe Tax setup error is recognised', () => {
  assert.equal(isTaxSetupError({ param: 'automatic_tax[enabled]', message: 'x' }), true);
  assert.equal(isTaxSetupError({ message: 'Stripe Tax has not been activated on your account.' }), true);
  assert.equal(isTaxSetupError({ param: 'line_items', message: 'Invalid integer' }), false);
});

test('the shop ships to the US and Canada only', () => {
  assert.deepEqual(catalog.shipping.countries, ['US', 'CA']);
  assert.deepEqual(checkoutParams(catalog, lines(), 'https://x.test', {}).shipping_address_collection.allowed_countries, ['US', 'CA']);
});
