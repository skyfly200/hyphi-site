// The Hyphi Spire customizer: the column itself, its print file, and the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage, until, tick } from './helpers/page.mjs';
import { INSIDE, RANGE, SHAPES, columnMesh, middle, printFile, radiusAt, steepest, width } from '../customizer/spire/column.js';

const START = { shape: 'crossed', ...Object.fromEntries(Object.entries(RANGE).map(([k, r]) => [k, r[3]])) };
const some = Object.keys(SHAPES).flatMap((shape) => [START, { points: 4, depth: 2, twist: 0, height: 200 }, { points: 12, depth: 6, twist: 360, height: 100 }, { points: 5, depth: 3.5, twist: 135, height: 160 }].map((s) => ({ ...s, shape })));

/** The formula of the script, as it is in the sketchbook (commit 65a7053). */
function script(angle, v, p) {
  const r = (a, flutes, depth) => p.baseRadius + Math.cos(((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * flutes) * depth;
  return Math.min(r(angle - v * p.twistA * Math.PI / 180, p.flutesA, p.depthA), r(angle + v * p.twistB * Math.PI / 180, p.flutesB, p.depthB));
}
test('the column is the one of the Gaudí script: its Twist B of 90 is Crossed, and its starting values are Spiral', () => {
  for (const [shape, twistB] of [['crossed', 90], ['spiral', -90]]) {
    const s = { ...START, shape, twist: 90 }, p = { baseRadius: middle(s), flutesA: 8, flutesB: 8, depthA: s.depth, depthB: s.depth, twistA: 90, twistB };
    for (let a = 0; a < 6.3; a += 0.05) for (let v = 0; v <= 1; v += 0.05) assert.ok(Math.abs(radiusAt(a, v, s) - script(a, v, p)) < 1e-9);
  }
});

test('every shape leaves room for the lights and is as wide as the page says', () => {
  for (const s of some) {
    const { positions: p, around, up } = columnMesh(s);
    let least = Infinity, most = 0;
    for (let i = 0; i < around * (up + 1); i++) { const r = Math.hypot(p[i * 3], p[i * 3 + 1]); least = Math.min(least, r); most = Math.max(most, r); }
    assert.ok(least > INSIDE - 1e-3, `${JSON.stringify(s)}: ${least}`);
    assert.ok(most <= width(s) / 2 + 1e-3 && (s.shape === 'wild' || most > width(s) / 2 - 0.1), `${JSON.stringify(s)}: ${most}`);
  }
});

test('the steepest lean is the one of the wall itself', () => {
  for (const s of some.filter((x) => x.twist)) {
    let worst = 0;
    const e = 1e-5;
    for (let a = 0; a < 2 * Math.PI; a += 0.004) for (let h = 0.05; h < 0.95; h += 0.013) {
      const at = radiusAt(a, h, s), bend = (x, y) => Math.abs(x + y - 2 * at) / e;
      if (bend(radiusAt(a + e, h, s), radiusAt(a - e, h, s)) > 0.1 || bend(radiusAt(a, h + e, s), radiusAt(a, h - e, s)) > 0.1) continue;     // on the edge between the two stars there is no one slope
      const r = at, round = (radiusAt(a + e, h, s) - radiusAt(a - e, h, s)) / (2 * e) / r, rise = (radiusAt(a, h + e, s) - radiusAt(a, h - e, s)) / (2 * e) / s.height;
      worst = Math.max(worst, (Math.atan(Math.abs(rise) / Math.hypot(1, round)) * 180) / Math.PI);
    }
    assert.ok(Math.abs(worst - steepest(s)) < 5, `${JSON.stringify(s)}: ${worst.toFixed(1)} measured, ${steepest(s).toFixed(1)} said`);
  }
});

test('the print file is one closed body that stands on its closed end', () => {
  for (const s of some) {
    const file = new DataView(printFile(s)), n = file.getUint32(80, true), edges = new Map();
    assert.equal(file.byteLength, 84 + 50 * n);
    let volume = 0, low = Infinity, high = -Infinity;
    for (let i = 0; i < n; i++) {
      const p = [0, 1, 2].map((k) => [0, 1, 2].map((d) => file.getFloat32(84 + 50 * i + 12 + 12 * k + 4 * d, true)));
      const [a, b, c] = p;
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      const ids = p.map((v) => { low = Math.min(low, v[2]); high = Math.max(high, v[2]); return v.map((x) => (x + 0).toFixed(4).replace(/^-(0\.0+)$/, '$1')).join(); });
      for (let k = 0; k < 3; k++) { const at = `${ids[k]}|${ids[(k + 1) % 3]}`; edges.set(at, (edges.get(at) ?? 0) + 1); }
    }
    for (const [at, count] of edges) { const [x, y] = at.split('|'); assert.ok(count === 1 && edges.get(`${y}|${x}`) === 1, `${JSON.stringify(s)}: open edge`); }
    assert.ok(volume > Math.PI * INSIDE ** 2 * s.height, 'the faces look outward');
    assert.deepEqual([low, high], [0, s.height]);
  }
});

let visit = 0;
async function open(hash = '', disk = new Map()) {
  const page = await openPage('customizer/spire', { hash, disk }), error = console.error;
  console.error = (...a) => { const said = a.map(String).join(' '); if (!/WebGL/.test(said)) page.errors.push(said); };
  try {
    await import(new URL(`../customizer/spire/app.js?visit=${++visit}`, import.meta.url));
    await until(() => page.stage.parts.base.ready, 'the base');
  } finally { console.error = error; }
  return page;
}
const shows = (p) => Object.fromEntries(['shape', 'points', 'depth', 'twist', 'height', 'light'].map((k) => [k, p.$(k).value]));

test('a shape can be made, found again and shared, and nothing goes to the shop', async () => {
  const disk = new Map(), want = { shape: 'wild', points: '11', depth: '3.5', twist: '300', height: '120', light: 'violet' };
  let p = await open('', disk);
  assert.deepEqual(shows(p), { shape: 'crossed', points: '8', depth: '5', twist: '90', height: '140', light: 'warm' });
  for (const [k, v] of Object.entries(want)) p.set(k, v);
  await tick(20);
  assert.equal(p.$('twist-out').textContent, '300°');
  p.$('share').click();
  const link = location.hash;
  assert.match(link, /^#d=1\.wild\.11\.35\.300\.120\.violet$/);
  assert.deepEqual(shows(await open('', disk)), want);
  p = await open(link);
  assert.deepEqual(shows(p), want);
  assert.deepEqual([p.sent, p.errors], [[], []]);
});

test('a broken link opens a working page', async () => {
  for (const bad of ['constructor', '__proto__', 'NaN', '', '1e999', '-5', '<img src=x onerror=alert(1)>', 'x'.repeat(3000)]) {
    const v = encodeURIComponent(bad);
    for (const hash of [`#d=1.${Array(6).fill(v).join('.')}`, `#shape=${v}&points=${v}&depth=${v}&twist=${v}&height=${v}&light=${v}`]) {
      const p = await open(hash), now = shows(p);
      assert.ok(Object.hasOwn(SHAPES, now.shape), bad.slice(0, 20));
      for (const [k, [lo, hi]] of Object.entries(RANGE)) assert.ok(Number(now[k]) >= lo && Number(now[k]) <= hi, `${k} from ${bad.slice(0, 20)}: ${now[k]}`);
      assert.deepEqual(p.errors, []);
    }
  }
});

test('a steep shape says so, and the page has no price, cart or radio name', async () => {
  const p = await open('#d=1.crossed.12.60.360.100.warm');
  assert.match(p.$('note').textContent, /steep/i);
  p.set('twist', '90');
  await until(() => p.$('note').textContent === '', 'the note to go');
  const page = readFileSync(new URL('../customizer/spire/index.html', import.meta.url), 'utf8') + readFileSync(new URL('../customizer/spire/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /bluetooth|\bBLE\b|add-cart|shop\.js|\$\d/i);
  assert.match(page, /name="robots" content="noindex"/);
});
