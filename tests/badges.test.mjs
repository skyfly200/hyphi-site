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

test('home page shows the Clip build steps and links the full guide', () => {
  const html = read('index.html');
  const block = html.slice(html.indexOf('id="build-clip"'));
  assert.ok(html.includes('id="build-clip"'));
  const steps = block.slice(block.indexOf('<ol class="build-steps">'), block.indexOf('</ol>'));
  assert.equal((steps.match(/<li>/g) || []).length, 9);
  assert.ok(block.includes('https://wiki.hyphi.art/diy/build-clip'));
  assert.ok(html.includes('href="#build-clip"'));
});

test('open hardware pillar links OSHWLab designs and the SparkFun talk', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('href="https://oshwlab.com/skyfly200/glow-flora-home"'));
  assert.ok(html.includes('href="https://oshwlab.com/skyfly200"'));
  assert.ok(html.includes('data-video="Rfu_MKgu2Ik"'));
  assert.ok(html.includes('https://tedxboulder.com/speakers/nathan-seidle'));
  // YouTube loads only on click: no iframe in the static HTML.
  assert.ok(!/<iframe[^>]*youtube/.test(html));
  const home = readFileSync(new URL('../products/glow-flora-home/index.html', import.meta.url), 'utf8');
  assert.ok(home.includes('https://oshwlab.com/skyfly200/glow-flora-home'));
});

test('Clip build steps carry no first-Clip note (Skyler: steps still match)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('class="build-note"'));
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
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('Every schematic, PCB layout, and BOM is published.'));
});

test('license set: CERN-OHL-S for hardware, CC BY-SA for Charms and docs, MIT for scripts', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /Boards, cases, mounts and stems are published under CERN-OHL-S 2\.0/);
  assert.match(html, /Charm designs, build guides and photos are CC BY-SA 4\.0/);
  assert.match(html, /scripts that generate designs are MIT/);
  const doc = readFileSync(new URL('../docs/open-hardware-links.md', import.meta.url), 'utf8');
  assert.match(doc, /Generator scripts \(code that makes designs\) \| \*\*MIT\*\*/);
});
