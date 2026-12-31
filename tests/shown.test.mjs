// The show or hide switch of each product: the list, the public answer, and the menu of the customizers.
import { test } from 'node:test';
import { forget } from '../products/availability.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { shownSlugs, setShown } from '../netlify/functions/lib/shown.mjs';
import catalog from '../products/catalog.json' with { type: 'json' };
import lineup from '../products/lineup.json' with { type: 'json' };

const root = new URL('../', import.meta.url);

/** A table product_shown in memory. */
function table() {
  const rows = new Map();
  return { query: async (sql, [slug, shown] = []) => {
    if (/^\s*INSERT/.test(sql)) { rows.set(slug, shown); return []; }
    return [...rows].filter(([, on]) => on).map(([product_slug]) => ({ product_slug })).sort((a, b) => (a.product_slug < b.product_slug ? -1 : 1));
  } };
}

test('every customizer has one switch, and the shop uses the same names', () => {
  const pages = readdirSync(new URL('customizer/', root)).filter(d => existsSync(new URL(`customizer/${d}/index.html`, root))).map(d => `/customizer/${d}/`);
  assert.deepEqual(lineup.products.map(p => p.customizer).sort(), pages.sort());
  for (const p of lineup.products) assert.ok(existsSync(new URL('..' + p.picture, import.meta.url)), `${p.name} has no picture`);
  for (const p of catalog.products) assert.deepEqual(lineup.products.filter(l => l.slug === p.slug).map(l => [l.name, l.customizer]), [[p.name, p.customizer]]);
});

test('all are hidden until switched on, one by one', async () => {
  const db = table();
  assert.deepEqual(await shownSlugs(db), []);
  assert.equal(await setShown(db, 'glow-flora-clip', true), true);
  assert.equal(await setShown(db, 'spire', true), true);
  assert.deepEqual(await shownSlugs(db), ['glow-flora-clip', 'spire']);
  await setShown(db, 'spire', false);
  assert.deepEqual(await shownSlugs(db), ['glow-flora-clip']);
  for (const bad of ['nope', null, '__proto__']) assert.equal(await setShown(db, bad, true), false);
});

test('the live site lists only what is on, a preview lists all of them', async () => {
  const fetchWas = globalThis.fetch, locationWas = Object.getOwnPropertyDescriptor(globalThis, 'location');
  let n = 0;
  const ask = async (hostname, shown) => {
    Object.defineProperty(globalThis, 'location', { value: { hostname }, configurable: true, writable: true });
    forget();
    globalThis.fetch = async (url) => { if (url === '/api/availability' && !shown) throw new Error('offline'); return { json: async () => (url === '/api/availability' ? { shown } : lineup) }; };
    return (await (await import(`../products/lineup.js?ask=${++n}`)).lineup()).map(p => [p.slug, p.shown]);
  };
  try {
    const all = lineup.products.map(p => p.slug);
    for (const host of ['hyphi.art', 'www.hyphi.art']) {
      assert.deepEqual(await ask(host, []), []);
      assert.deepEqual(await ask(host, null), []);
      assert.deepEqual(await ask(host, ['glow-flora-clip']), [['glow-flora-clip', true]]);
    }
    for (const host of ['deploy-preview-22--hyphi.netlify.app', 'localhost', 'nothyphi.art.example']) assert.deepEqual(await ask(host, ['spire']), all.map(s => [s, s === 'spire']));
  } finally {
    globalThis.fetch = fetchWas;
    if (locationWas) Object.defineProperty(globalThis, 'location', locationWas); else delete globalThis.location;
  }
});

test('no page names another customizer by itself, and the product pages wait for the switch', () => {
  for (const p of lineup.products) {
    const page = readFileSync(new URL(`.${p.customizer}index.html`, root), 'utf8');
    assert.deepEqual([...page.matchAll(/href="(\/customizer\/[^"]+)"/g)].map(m => m[1]), [p.customizer]);
  }
  for (const p of catalog.products) assert.match(readFileSync(new URL(`products/${p.slug}/index.html`, root), 'utf8'), new RegExp(`data-customize="${p.slug}" hidden>`));
});
