// The unlisted address for friends: the same customizers under /some-word/customizer/, for looking only (products/place.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import lineup from '../products/lineup.json' with { type: 'json' };

const text = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const pages = ['customizer/index.html', ...lineup.products.filter((p) => p.friends !== false).map((p) => `${p.customizer.slice(1)}index.html`)];
/** place.js on a page at this address */
function at(pathname) {
  const link = (href) => ({ href, getAttribute: () => href }), logo = link('/'), menu = link('/customizer/spire/'), classes = new Set();
  let ready = () => {};
  const window = {};
  vm.runInNewContext(text('products/place.js'), { window, location: { pathname }, addEventListener: (_, f) => { ready = f; },
    document: { documentElement: { classList: classes }, querySelectorAll: (q) => (q === '.nav-logo' ? [logo] : [menu]) } });
  ready();
  return { base: window.HyphiBase, shared: classes.has('is-shared'), logo: logo.href, menu: menu.href };
}

test('on the site itself nothing changes, and under an unlisted address the links stay inside it', () => {
  for (const p of ['/customizer/', '/customizer/spire/', '/products/smart-sprout/', '/']) assert.deepEqual(at(p), { base: '', shared: false, logo: '/', menu: '/customizer/spire/' }, p);
  assert.deepEqual(at('/word/customizer/spire/'), { base: '/word', shared: true, logo: '/word/customizer/', menu: '/word/customizer/spire/' });
});

test('the customizer pages load each of their files by an address that works under any folder, and stay out of search', () => {
  for (const page of pages) {
    const html = text(page), from = [...html.matchAll(/(?:src|href)="(\/[^"]*)"/g)].map((m) => m[1]).filter((a) => !/^\/(favicon[^/]*|customizer\/[\w-]+\/)?$/.test(a));
    assert.deepEqual(from, [], page);
    assert.match(html, /<meta name="robots" content="noindex/, page);
    assert.ok(html.indexOf('products/place.js') < html.indexOf('<body'), `${page}: place.js comes first`);
  }
});

test('the list for friends has the products that are ready, whatever the switches say, and asks the shop nothing', async () => {
  const before = [globalThis.HyphiBase, globalThis.fetch, globalThis.location], asked = [];
  try {
    globalThis.HyphiBase = '/word';
    globalThis.location = { hostname: 'hyphi.art' };
    globalThis.fetch = async (url) => { asked.push(url); return { json: async () => structuredClone(lineup) }; };
    const list = await (await import('../products/lineup.js?friends')).lineup();
    assert.deepEqual(list.map((p) => [p.name, p.customizer, p.shown]), [['Hyphi Stem', '/word/customizer/glowflora-clip/', true], ['Hyphi Planter', '/word/customizer/glowflora-home/', true], ['Hyphi Sprout', '/word/customizer/smart-sprout/', true]]);
    assert.ok(list.every((p) => p.picture.startsWith('/word/products/cards/')));
    assert.deepEqual(asked, ['/word/products/lineup.json']);
  } finally { [globalThis.HyphiBase, globalThis.fetch, globalThis.location] = before; }
});
