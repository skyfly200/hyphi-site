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
