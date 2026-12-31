// The filament library: every color that is printed has a roll, looks like it, and can't be ordered while the roll is out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMING, ROLLS, PRINTED, placeOf, colorOf, hasRoll, inStock, withStock } from '../products/filaments.js';
import { priceLine } from '../netlify/functions/lib/pricing.mjs';
import { filamentSwitches, setFilament } from '../netlify/functions/lib/filaments.mjs';
import { readJson, openCustomizer, until, tick } from './helpers/page.mjs';

const catalog = readJson('products/catalog.json'), schema = readJson('products/design-schema.json');
const every = (v) => Object.fromEntries(Object.keys(ROLLS).map((id) => [id, v]));

test('each printed color of each product has a roll that is in the library, or none on purpose', () => {
  for (const [slug, options] of Object.entries(PRINTED)) for (const [option, choices] of Object.entries(options)) {
    const field = schema.products[slug].fields.find((f) => f.key === option), offered = field.kind === 'option' ? catalog.products.find((p) => p.slug === slug).options.find((o) => o.id === option).choices.map((c) => c.id) : Object.keys(field.values);
    assert.deepEqual(Object.keys(choices).sort(), [...offered].sort(), `${slug} ${option}`);
    for (const id of Object.values(choices).flat()) assert.ok(id === null || ROLLS[id], `${slug} ${option} ${id}`);
  }
  for (const [id, r] of Object.entries(ROLLS)) { assert.match(r.hex, /^#[0-9a-f]{6}$/, id); assert.ok(['photo', 'estimate'].includes(r.from), id); }
});

test('a switch goes before the library, and a case needs both of its rolls', () => {
  assert.equal(hasRoll('inland-gray'), true);
  assert.equal(hasRoll('inland-gray', { 'inland-gray': false }), false);
  assert.equal(inStock('glow-flora-clip', 'case', 'gray-white'), true);
  assert.equal(inStock('glow-flora-clip', 'case', 'gray-white', { 'inland-white': false }), false);
  assert.equal(inStock('glow-flora-clip', 'finish', 'glossy'), true, 'no filament makes a finish');
  assert.equal(inStock('glow-flora-home', 'pot', 'terracotta', every(true)), false, 'no roll at all');
});

test('a roll on the way is in the library, and its colors wait until it is here', () => {
  for (const id of COMING) { assert.equal(placeOf(id), 'On the way', id); assert.equal(hasRoll(id), false, id); assert.equal(placeOf(id, { [id]: true }), 'In stock', id); }
  assert.equal(placeOf('protopasta-pink', { 'protopasta-pink': false }), 'Out', 'it came, and ran out');
  assert.equal(inStock('smart-sprout', 'petalcolor', 'pink'), false);
  assert.equal(inStock('smart-sprout', 'petalcolor', 'pink', { 'protopasta-pink': true }), true);
  assert.deepEqual([placeOf('inland-gray'), placeOf('inland-black')], ['In stock', 'Out']);
});

test('the switch of the admin page is saved for rolls of the library only', async () => {
  const rows = new Map(), db = { query: async (sql, [id, on] = []) => { if (/^\s*INSERT/.test(sql)) { rows.set(id, on); return []; } return [...rows].map(([roll_id, in_stock]) => ({ roll_id, in_stock })); } };
  assert.deepEqual(await filamentSwitches(db), {});
  assert.equal(await setFilament(db, 'inland-black', true), true);
  for (const bad of ['nope', null, '__proto__', 'constructor']) assert.equal(await setFilament(db, bad, true), false);
  rows.set('a-roll-from-before', true);
  assert.deepEqual(await filamentSwitches(db), { 'inland-black': true });
});

test('a color that is out can be looked at and not ordered, and what it costs stays the same', () => {
  const line = (switches, color) => priceLine(withStock(catalog, switches), { slug: 'glow-flora-clip', qty: 1, options: { color, case: 'gray-white' } });
  assert.throws(() => line(every(false), 'red'), /Red is out of stock/);
  assert.doesNotThrow(() => line(every(true), 'red'));
  assert.throws(() => line(every(true), 'gray'), /isn't ready yet/, 'in stock is not the same as on sale');
  const red = withStock(catalog, every(false)).products[0].options.find((o) => o.id === 'color').choices.find((c) => c.id === 'red');
  assert.deepEqual([red.swatch, red.out, red.soon, red.preview], [colorOf('glow-flora-clip', 'color', 'red'), true, true, true]);
  assert.deepEqual(catalog, readJson('products/catalog.json'), 'the catalog itself is not touched');
});

test('the cards say what is out, a new visitor starts with colors that are there, and a design somebody made keeps its own', async () => {
  const out = { ...every(true), 'inland-black': false, 'protopasta-pink': false };
  let p = await openCustomizer('glowflora-clip', { filaments: out });
  await until(() => p.$('case').value === 'gray-white', 'a case that can be printed');
  assert.match(p.$('color').options.find((o) => o.value === 'pink').textContent, / \(out\)$/);
  assert.equal(p.$('add-cart').disabled, false);
  p.set('color', 'pink'); assert.deepEqual([p.$('add-cart').disabled, p.$('add-cart').textContent], [true, 'Out of stock']);
  p.set('color', 'red'); assert.equal(p.$('add-cart').disabled, false);
  const link = location.hash.replace(/gw/, 'w');
  p = await openCustomizer('glowflora-clip', { filaments: out, hash: link });
  await until(() => p.$('add-cart').textContent === 'Out of stock', 'the case of the link');
  assert.equal(p.$('case').value, 'white');
  for (let i = 0; i < 15; i++) { p.$('random').click(); assert.ok(!p.$('color').selectedOptions[0]?.textContent.endsWith('(out)') && !p.$('case').selectedOptions[0].textContent.endsWith('(out)'), 'Randomize all leaves them out'); }
});

test('the Sprout has no charcoal: old links open in the nearest color that is a real roll, and its gray is the gray of the roll', async () => {
  for (const [was, now] of [['charcoal', 'gray'], ['sage', 'green'], ['bone', 'white']]) {
    const p = await openCustomizer('smart-sprout', { hash: `#d=1.cube.moss.a.a.${was}.mint` });
    assert.deepEqual([p.$('case-colour').value, p.$('stem-colour').value], [now, 'green']);
    await tick(20);
  }
  assert.equal(colorOf('smart-sprout', 'case', 'gray'), ROLLS['inland-gray'].hex);
});
