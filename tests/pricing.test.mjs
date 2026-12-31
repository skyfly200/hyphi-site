import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priceLine, priceCart, checkKey } from '../netlify/functions/lib/pricing.mjs';

const catalog = JSON.parse(readFileSync(new URL('../products/catalog.json', import.meta.url)));
const forSale = { ...catalog, products: catalog.products.map(p => ({ ...p, status: 'available' })) };

test('base price with default options', () => {
  const l = priceLine(catalog, { slug: 'glow-flora-clip', qty: 2 });
  assert.equal(l.unitAmount, 3000);
  assert.deepEqual(l.options, { color: 'white', finish: 'textured', case: 'white', edge: 'smooth', back: 'clip', cover: 'shrink', covercolor: 'black', topper: 'lily', petals: 'plain', light: 'double' });
});

test('option deltas add to the unit price', () => {
  const l = priceLine(forSale, { slug: 'glow-flora-home', qty: 1, options: { blooms: '5', pot: 'terracotta' } });
  assert.equal(l.unitAmount, 34500);
  assert.match(l.description, /5 blooms/);
  // the Planter's prices, set by Skyler on Dec 29. Four blooms are picked at the start.
  const planter = (options) => { const { unitAmount, options: { blooms } } = priceLine(forSale, { slug: 'glow-flora-home', qty: 1, options }); return [blooms, unitAmount]; };
  assert.deepEqual([planter({ blooms: '3' }), planter({ blooms: '4' }), planter({})], [['3', 31500], ['4', 33300], ['4', 33300]]);
});

test('default flag picks the default choice', () => {
  const l = priceLine(forSale, { slug: 'smart-sprout', qty: 1 });
  assert.equal(l.options.solid, 'dodeca');
});

test('the Stem price follows its light and flower top; what is not ready cannot be bought', () => {
  const stem = (options, cat = catalog) => priceLine(cat, { slug: 'glow-flora-clip', qty: 1, options });
  assert.equal(stem({ light: 'rgb' }).unitAmount, 3000);
  assert.throws(() => stem({ topper: 'morel' }), /isn't ready yet/);
  const ready = structuredClone(catalog);
  const clip = ready.products.find(p => p.slug === 'glow-flora-clip');
  for (const c of clip.options.flatMap(o => o.choices)) delete c.soon;
  const adds = (id, choice) => clip.options.find(o => o.id === id).choices.find(c => c.id === choice).delta;
  assert.equal(stem({ topper: 'morel', light: 'rgb' }, ready).unitAmount, 3000 + adds('topper', 'morel') + adds('light', 'rgb'));
  assert.equal(stem({ topper: 'lily', light: 'stamens' }, ready).unitAmount, 3000 + adds('light', 'stamens'));
  // a closed shape takes only the double-ended filament and the color-cycling LED (Skyler, Dec 30)
  for (const topper of ['cube', 'octa', 'dodeca', 'icosa', 'morel']) {
    for (const light of ['double', 'rgb']) assert.ok(stem({ topper, light }, ready));
    for (const light of ['single', 'stamens']) assert.throws(() => stem({ topper, light }, ready), /doesn't fit this design/);
  }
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
  assert.throws(() => priceLine(catalog, { slug: 'glow-flora-clip', qty: 1, options: { color: 'gold' } }), /Unknown Charm color/);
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
      const first = o.choices.find(c => c.default) ?? o.choices.find(c => !c.soon);
      assert.ok(first && !first.soon && !first.delta, `${p.slug}.${o.id}: the starting choice is ready and included in the price`);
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
