import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priceLine, priceCart, checkKey } from '../netlify/functions/lib/pricing.mjs';

const catalog = JSON.parse(readFileSync(new URL('../products/catalog.json', import.meta.url)));
const forSale = { ...catalog, products: catalog.products.map(p => ({ ...p, status: 'available' })) };

test('base price with default options', () => {
  const l = priceLine(catalog, { slug: 'glow-flora-clip', qty: 2 });
  assert.equal(l.unitAmount, 3000);
  assert.deepEqual(l.options, { color: 'white', finish: 'textured' });
});

test('option deltas add to the unit price', () => {
  const l = priceLine(forSale, { slug: 'glow-flora-home', qty: 1, options: { blooms: '5', pot: 'terracotta' } });
  assert.equal(l.unitAmount, 14900 + 4000);
  assert.match(l.description, /5 blooms/);
});

test('default flag picks the default choice', () => {
  const l = priceLine(forSale, { slug: 'smart-sprout', qty: 1 });
  assert.equal(l.options.solid, 'dodeca');
});

test('client-sent prices are ignored', () => {
  const l = priceLine(catalog, { slug: 'glow-flora-clip', qty: 1, price: 1, unitAmount: 1 });
  assert.equal(l.unitAmount, 3000);
});

test('rejects bad input', () => {
  assert.throws(() => priceLine(catalog, { slug: 'nope', qty: 1 }), /Unknown product/);
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-home', qty: 1 }), /isn't for sale/);
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-clip', qty: 0 }), /Quantity/);
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-clip', qty: 1.5 }), /Quantity/);
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-clip', qty: 99 }), /Quantity/);
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-clip', qty: 1, options: { color: 'gold' } }), /Unknown Flower color/);
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-clip', qty: 1, options: { hack: 'x' } }), /Unknown option/);
  assert.throws(() => priceCart(catalog, []), /empty/);
  assert.throws(() => priceCart(catalog, 'x'), /empty/);
});

test('test-mode guard refuses live keys', () => {
  assert.equal(checkKey(catalog, undefined, {}).ok, false);
  assert.equal(checkKey(catalog, 'sk_test_abc', {}).ok, true);
  assert.equal(checkKey(catalog, 'sk_live_abc', {}).ok, false);
  assert.equal(checkKey(catalog, 'sk_live_abc', { SHOP_LIVE: 'true' }).ok, false, 'catalog still testMode');
  assert.equal(checkKey({ ...catalog, testMode: false }, 'sk_live_abc', {}).ok, false, 'env flag missing');
  assert.equal(checkKey({ ...catalog, testMode: false }, 'sk_live_abc', { SHOP_LIVE: 'true' }).ok, true);
  assert.equal(checkKey(catalog, 'pk_test_abc', {}).ok, false);
});

test('every catalog option has valid choices and integer amounts', () => {
  for (const p of catalog.products) {
    assert.ok(Number.isInteger(p.price) && p.price > 0, p.slug);
    for (const o of p.options ?? []) {
      assert.ok(o.choices.length > 0, `${p.slug}.${o.id}`);
      assert.ok(o.choices.filter(c => c.default).length <= 1);
      for (const c of o.choices) assert.ok(Number.isInteger(c.delta ?? 0));
    }
  }
});

test('Hyphi Sprout is coming soon: no checkout until it is priced', () => {
  assert.equal(catalog.products.find(p => p.slug === 'smart-sprout').status, 'coming-soon');
  assert.throws(() => priceLine(catalog, { slug: 'smart-sprout', qty: 1 }), /isn't for sale yet/);
});

test('pre-orders still work when a product is set to preorder', () => {
  const pre = { ...catalog, products: catalog.products.map(p => (p.slug === 'smart-sprout' ? { ...p, status: 'preorder' } : p)) };
  const l = priceLine(pre, { slug: 'smart-sprout', qty: 1, options: { solid: 'icosa' } });
  assert.equal(l.product.status, 'preorder');
  assert.equal(l.options.solid, 'icosa');
});

test('at launch only the Clip can be bought', () => {
  const buyable = catalog.products.filter(p => ['available', 'preorder'].includes(p.status)).map(p => p.slug);
  assert.deepEqual(buyable, ['glow-flora-clip']);
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-home', qty: 1 }), /isn't for sale yet/);
});
