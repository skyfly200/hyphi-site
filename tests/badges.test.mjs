import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

function loadBadges() {
  const window = {};
  vm.runInNewContext(read('products/badges.js'), { window });
  return window.HyphiBadges;
}

test('every catalog badge id exists in badges.js', () => {
  const badges = loadBadges();
  const catalog = JSON.parse(read('products/catalog.json'));
  for (const p of catalog.products) {
    for (const b of p.badges || []) {
      const id = typeof b === 'string' ? b : b.id;
      assert.ok(badges[id], `${p.slug}: unknown badge "${id}"`);
    }
  }
});

test('every product is marked right to repair', () => {
  const catalog = JSON.parse(read('products/catalog.json'));
  for (const p of catalog.products) {
    assert.ok((p.badges || []).includes('right-to-repair'), p.slug);
  }
});

test('outside marks exist and carry a credit', () => {
  const badges = loadBadges();
  for (const [id, def] of Object.entries(badges)) {
    if (typeof def !== 'object' || !def.icon) continue;
    const m = def.icon.match(/\/media\/badges\/([\w.-]+\.svg)/);
    if (!m) continue;
    assert.ok(existsSync(new URL(`media/badges/${m[1]}`, root)), `${id}: missing ${m[1]}`);
    assert.ok(badges.credits[id], `${id}: no credit line`);
  }
});

test('entries() keeps known ids and notes, drops unknown ones', () => {
  const { entries } = loadBadges();
  assert.deepEqual(
    JSON.parse(JSON.stringify(entries(['right-to-repair', { id: 'recycled-petg', note: 'Case only.' }, 'nope', null]))),
    [{ id: 'right-to-repair' }, { id: 'recycled-petg', note: 'Case only.' }],
  );
});

test('badge text makes no certification-style claims', () => {
  const src = read('products/badges.js').split('*/').slice(1).join('*/');
  for (const word of ['eco-friendly', 'biodegradable', 'compostable', 'certified']) {
    assert.ok(!src.toLowerCase().includes(word), word);
  }
});

test('home legend shows only badges a product uses', () => {
  const { inUse } = loadBadges();
  const catalog = JSON.parse(read('products/catalog.json'));
  const ids = JSON.parse(JSON.stringify(inUse(catalog)));
  assert.ok(ids.includes('right-to-repair'));
  // Held back by Skyler: recycled PETG until a topper ships; reused batteries unanswered.
  assert.ok(!ids.includes('recycled-petg'));
  assert.ok(!ids.includes('reused-batteries'));
});

test('badge links go to the Hyphi wiki', () => {
  const badges = loadBadges();
  for (const [id, def] of Object.entries(badges)) {
    if (typeof def !== 'object' || !def.href) continue;
    assert.match(def.href, /^https:\/\/wiki\.hyphi\.art\//, id);
    assert.ok(def.linkLabel, `${id}: no link label`);
  }
  assert.ok(badges['right-to-repair'].href);
});

test('home page keeps its original, simple layout (Skyler, Dec 28: do not change it)', () => {
  const html = read('index.html');
  for (const extra of ['video-slot', 'build-guide', 'build-steps', 'data-badge-legend', 'badge-mark', 'talk-frame', 'motion-toggle', 'signup-label']) assert.ok(!html.includes(extra), extra);
  assert.deepEqual([...html.matchAll(/<section[^>]*?(?:id="([\w-]+)")?>/g)].length, 6);
});

test('Hyphi Planter page links its design on OSHWLab', () => {
  assert.ok(read('products/glow-flora-home/index.html').includes('https://oshwlab.com/skyfly200/glow-flora-home'));
});

test('open hardware doc names CERN-OHL-S 2.0, CC BY-SA 4.0 for docs, and rules out NC', () => {
  const doc = readFileSync(new URL('../docs/open-hardware-links.md', import.meta.url), 'utf8');
  assert.ok(doc.includes('CERN-OHL-S 2.0'));
  assert.ok(doc.includes('CC BY-SA 4.0'));
  assert.match(doc, /Never a non-commercial/);
});

test('Clip and Hyphi Sprout open hardware badge says files come at launch', () => {
  const cat = JSON.parse(readFileSync(new URL('../products/catalog.json', import.meta.url), 'utf8'));
  const list = Array.isArray(cat) ? cat : (cat.products || []);
  for (const slug of ['glow-flora-clip', 'smart-sprout']) {
    const p = list.find((x) => x.slug === slug);
    const oh = p.badges.find((b) => (typeof b === 'string' ? b : b.id) === 'open-hardware');
    assert.ok(oh && typeof oh === 'object' && /CERN-OHL-S 2\.0 once this product ships/.test(oh.note), slug);
  }
});

test('license set: CERN-OHL-S for hardware, CC BY-SA for Charms and docs, MIT for scripts', () => {
  const doc = readFileSync(new URL('../docs/open-hardware-links.md', import.meta.url), 'utf8');
  assert.match(doc, /Generator scripts \(code that makes designs\) \| \*\*MIT\*\*/);
});
