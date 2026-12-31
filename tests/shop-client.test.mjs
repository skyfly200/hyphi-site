// products/shop.js in a stand-in page: a damaged or blocked cart, limits, and what the cart says about each line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDisk, openCustomizer, openPage, readJson, runShop, tick } from './helpers/page.mjs';
import { attachDesigns } from '../netlify/functions/lib/designs.mjs';
import { priceCart } from '../netlify/functions/lib/pricing.mjs';

const catalog = readJson('products/catalog.json'), schema = readJson('products/design-schema.json');
const STEM = 'glow-flora-clip';
const open = (o) => openCustomizer('glowflora-clip', o);
const lines = (p) => p.doc.querySelectorAll('.cart-line-main').map(l => l.children.map(c => c.textContent));
const buttons = (p) => p.doc.querySelectorAll('.cart-lines button');

test('a damaged cart is repaired and the shop still works', async () => {
  const good = { slug: STEM, qty: 2, options: {} };
  const cases = [['{}', 0], ['5', 0], ['"x"', 0], ['null', 0], ['[null]', 0], ['{oops', 0], ['[[]]', 0], [[null, good, 'x'], 2], [[{ slug: STEM }], 1],
    [[{ slug: STEM, qty: 'abc', options: 7, design: 'no' }], 1], [[{ slug: STEM, qty: -4 }], 1], [[{ slug: STEM, qty: 2.7 }], 2], [[{ slug: 'constructor', qty: 1 }], 0]];
  for (const [bad, qty] of cases) {
    const p = await open({ disk: newDisk({ 'hyphi-cart-v1': bad }) });
    const what = JSON.stringify(bad);
    assert.deepEqual(p.errors, [], what);
    assert.ok(p.doc.querySelector('.cart-btn'), what);
    assert.equal(p.cart().reduce((n, l) => n + l.qty, 0), qty, what);
    p.$('add-cart').click();
    assert.equal(p.cart().reduce((n, l) => n + l.qty, 0), qty + 1, what);
    priceCart(catalog, p.cart());       // the server takes what the page keeps
  }
});

test('with storage blocked the cart works on the page, and says why it cannot check out', async () => {
  const p = await open({ blocked: true });
  assert.deepEqual(p.errors, []);
  p.$('add-cart').click();
  assert.equal(lines(p).length, 1);
  p.doc.querySelector('.cart-checkout').click();
  assert.equal(location.went, undefined);
  assert.match(p.doc.querySelector('.cart-status').textContent, /can't reach checkout/);
});

test('a full disk is handled like blocked storage', async () => {
  const p = await open();
  localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  p.$('add-cart').click();
  assert.equal(lines(p).length, 1);
  p.doc.querySelector('.cart-checkout').click();
  assert.equal(location.went, undefined);
});

test('two Stems that differ only in length read differently, the same as on the receipt', async () => {
  const p = await open();
  p.$('add-cart').click();
  p.set('len', '60');
  p.$('add-cart').click();
  const shown = lines(p).map(l => l[1]);
  assert.match(shown[0], /Stem length: 12 cm/);
  assert.match(shown[1], /Stem length: 6 cm/);
  const receipt = attachDesigns({ catalog, schema }, priceCart(catalog, p.cart()), p.cart());
  assert.deepEqual(receipt.map(l => l.description), shown);
  const names = buttons(p).map(b => b.getAttribute('aria-label'));
  assert.equal(new Set(names).size, 4, 'each button says which light it changes');
});

test('the limit counts every design of a product, and the page reports what was really added', async () => {
  const p = await open(), add = (n) => { for (let i = 0; i < n; i++) p.$('add-cart').click(); };
  add(7);
  p.set('color', 'pink');
  add(3);
  assert.equal(p.$('cart-reason').textContent, '');
  p.set('color', 'red');
  add(1);
  assert.match(p.$('cart-reason').textContent, /10, the most/);
  assert.deepEqual(p.cart().map(l => l.qty), [7, 3]);
  buttons(p)[3].click();                             // one more pink
  assert.deepEqual(p.cart().map(l => l.qty), [7, 3]);
  assert.match(p.doc.querySelector('.cart-status').textContent, /10 is the most/);
});

test('a cart over a lowered limit is brought down to it', async () => {
  const less = structuredClone(catalog);
  less.products.find(x => x.slug === STEM).maxQty = 4;
  const p = await open({ catalog: less, disk: newDisk({ 'hyphi-cart-v1': [{ slug: STEM, qty: 3, options: { color: 'pink' } }, { slug: STEM, qty: 9, options: {} }, { slug: STEM, qty: 1, options: { color: 'red' } }] }) });
  assert.deepEqual(p.cart().map(l => l.qty), [3, 1]);
  priceCart(less, p.cart());
});

test('the quantity buttons keep the focus and say the new amount', async () => {
  const p = await open({ disk: newDisk({ 'hyphi-cart-v1': [{ slug: STEM, qty: 1, options: {} }] }) });
  const status = () => p.doc.querySelector('.cart-status').textContent;
  let more = buttons(p)[1];
  more.focus(); more.click();
  assert.notEqual(document.activeElement, more, 'the list was drawn again');
  assert.equal(document.activeElement, buttons(p)[1]);
  assert.match(status(), /^2 in cart, subtotal \$60/);
  assert.deepEqual([p.doc.querySelector('.cart-count').hidden, p.doc.querySelector('.cart-count').textContent], [false, '2']);
  for (let i = 0; i < 2; i++) { buttons(p)[0].focus(); buttons(p)[0].click(); }
  assert.equal(document.activeElement, p.doc.querySelector('.signup-close'));
  assert.equal(status(), 'Your cart is empty.');
  assert.equal(p.doc.querySelector('.cart-btn').getAttribute('aria-label'), null, 'the count is part of its name');
  assert.deepEqual([p.doc.querySelector('.cart-count').hidden, p.doc.querySelector('.cart-count').textContent, p.doc.querySelector('.cart-btn .sr-only').textContent], [true, '', 'Cart '], 'an empty cart has no number');
  await tick();
});

test('the product page shows the stem length that goes in the cart', async () => {
  const p = await openPage(`products/${STEM}`, { disk: newDisk({ 'hyphi-designs-v1': { [STEM]: { current: { settings: { color: 'pink', len: '60' }, touched: true } } } }) });
  await runShop();
  assert.match(p.doc.querySelector('.buy-summary').textContent, /Charm color: Pink .* Stem length: 6 cm/);
  p.doc.querySelector('[data-add-to-cart]').click();
  assert.equal(p.cart()[0].design.len, '60');
  assert.match(lines(p)[0][1], /Stem length: 6 cm/);
});

test('a seeded piece added on the product page gets a seed the buyer can see', async () => {
  const sale = structuredClone(catalog);
  sale.products.find(x => x.slug === 'smart-sprout').status = 'preorder';
  const p = await openPage('products/smart-sprout', { catalog: sale });
  await runShop();
  p.doc.querySelector('[data-add-to-cart]').click();
  const [line] = p.cart();
  assert.match(line.design.seed, /^0x[0-9a-f]{16}$/);
  assert.equal(p.saved('smart-sprout').current.settings.seed, line.design.seed);
  assert.ok(lines(p)[0].includes(`Seed: ${line.design.seed}`));
});

test('a choice that is not announced yet shows nowhere on the product page', async () => {
  const p = await openPage(`products/${STEM}`);
  await runShop();
  assert.doesNotMatch(p.doc.querySelector('.buy').textContent, /morel/i);
  assert.match(p.doc.querySelector('.buy').textContent, /Fairy light stamens/);
});
