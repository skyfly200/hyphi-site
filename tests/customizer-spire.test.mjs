// The Hyphi Spire customizer: the column itself, its print file, and the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage, until, tick } from './helpers/page.mjs';
import { INSIDE, RANGE, SHAPES, columnMesh, middle, oldSecond, printFile, radiusAt, room, shapeOf, startOf, steepest, width } from '../customizer/spire/column.js';
import { AT, CORE, FOOT, LENGTH, LIGHTS, nameOf, spiralAt, spiralFor } from '../customizer/spire/lights.js';

const START = Object.fromEntries(Object.entries(RANGE).map(([k, r]) => [k, r[3]]));
const some = [...Object.keys(SHAPES).map((id) => ({ ...START, ...startOf(id) })),
  { points: 3, depth: 0, twist: 0, points2: 3, depth2: 0, twist2: 0, height: 200, extra: 0 },
  { points: 20, depth: 12, twist: 360, points2: 20, depth2: 12, twist2: -360, height: 100, extra: 20 },
  { points: 5, depth: 9, twist: -135, points2: 14, depth2: 2.5, twist2: 200, height: 160, extra: 6.5 },
  { points: 19, depth: 3, twist: 45, points2: 20, depth2: 7, twist2: 300, height: 185, extra: 0 }];

test('the light goes from the foot to the top of every column, always the same length, and fits in it', () => {
  for (let height = RANGE.height[0]; height <= RANGE.height[1]; height += RANGE.height[2]) {
    const spiral = spiralFor(height), what = `${height} mm`;
    let length = 0, last = spiralAt(spiral, 0, 0);
    for (let i = 1; i <= 2000; i++) { const p = spiralAt(spiral, 0, i / 2000); length += Math.hypot(...p.map((v, k) => v - last[k])); last = p; }
    assert.ok(Math.abs(length - LENGTH) < 0.1, `${what}: ${length} mm of light`);
    assert.ok(spiral.low - FOOT < 6 && FOOT + height - spiral.high < 8 && spiral.top < FOOT + height - 2, `${what}: a dark end, or it touches the top`);
    assert.ok(Math.PI / spiral.turn < 23, `${what}: the two spirals leave a dark band`);
    assert.ok((1 + (1 / (spiral.turn * AT)) ** 2) * AT > 9.5, `${what}: bent too tightly`);
  }
  assert.ok(Math.max(CORE, AT + 1) < INSIDE - 5, 'too close to the wall to look even');
});

/** The formula of the script, as it is in the sketchbook (commit 65a7053). */
function script(angle, v, p) {
  const r = (a, flutes, depth) => p.baseRadius + Math.cos(((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * flutes) * depth;
  return Math.min(r(angle - v * p.twistA * Math.PI / 180, p.flutesA, p.depthA), r(angle + v * p.twistB * Math.PI / 180, p.flutesB, p.depthB));
}
test('the column is the one of the Gaudí script, with its second twist turned the right way', () => {
  for (const s of some) {
    const p = { baseRadius: middle(s), flutesA: s.points, flutesB: s.points2, depthA: s.depth, depthB: s.depth2, twistA: s.twist, twistB: -s.twist2 };
    for (let a = 0; a < 6.3; a += 0.05) for (let v = 0; v <= 1; v += 0.05) assert.ok(Math.abs(radiusAt(a, v, s) - script(a, v, p)) < 1e-9);
  }
  assert.equal(shapeOf(START), 'crossed');
});

test('every shape leaves room for the lights and is as wide as the page says', () => {
  for (const s of some) {
    const { positions: p, around, up } = columnMesh(s);
    let least = Infinity, most = 0;
    for (let i = 0; i < around * (up + 1); i++) { const r = Math.hypot(p[i * 3], p[i * 3 + 1]); least = Math.min(least, r); most = Math.max(most, r); }
    assert.ok(room(s) >= INSIDE && least > room(s) - 1e-3, `${JSON.stringify(s)}: ${least}`);
    assert.ok(most <= width(s) / 2 + 1e-3 && most > width(s) / 2 - 0.1, `${JSON.stringify(s)}: ${most}`);
  }
});

test('the steepest lean is the one of the wall itself', () => {
  for (const s of some.filter((x) => x.twist && x.points !== 19)) {
    let worst = 0;
    const e = 1e-5;
    for (let a = 0; a < 2 * Math.PI; a += 0.004) for (let h = 0.05; h < 0.95; h += 0.013) {
      const at = radiusAt(a, h, s), bend = (x, y) => Math.abs(x + y - 2 * at) / e;
      if (bend(radiusAt(a + e, h, s), radiusAt(a - e, h, s)) > 0.1 || bend(radiusAt(a, h + e, s), radiusAt(a, h - e, s)) > 0.1) continue;     // on the edge between the two stars there is no one slope
      const r = at, round = (radiusAt(a + e, h, s) - radiusAt(a - e, h, s)) / (2 * e) / r, rise = (radiusAt(a, h + e, s) - radiusAt(a, h - e, s)) / (2 * e) / s.height;
      worst = Math.max(worst, (Math.atan(Math.abs(rise) / Math.hypot(1, round)) * 180) / Math.PI);
    }
    assert.ok(worst < steepest(s) + 1.5 && worst > steepest(s) - 6, `${JSON.stringify(s)}: ${worst.toFixed(1)} measured, ${steepest(s).toFixed(1)} said`);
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
    assert.ok(volume > 0.99 * Math.PI * INSIDE ** 2 * s.height, 'the faces look outward');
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
const KEYS = ['shape', ...Object.keys(RANGE), 'light', 'hue'];
const shows = (p) => Object.fromEntries(KEYS.map((k) => [k, p.$(k).value]));
const first = { shape: 'crossed', points: '8', depth: '5', twist: '90', points2: '8', depth2: '5', twist2: '-90', height: '140', extra: '0', light: 'warm', hue: '330' };

test('each star has its own settings, and a shape can be found again and shared', async () => {
  const disk = new Map(), want = { points: '11', depth: '3.5', twist: '300', points2: '4', depth2: '8.5', twist2: '-45', height: '125', extra: '7.5', light: 'color', hue: '215' };
  let p = await open('', disk);
  assert.deepEqual(shows(p), first);
  for (const [k, v] of Object.entries(want)) p.set(k, v);
  await tick(20);
  assert.equal(p.$('twist2-out').textContent, '\u221245°');
  p.$('share').click();
  const link = location.hash;
  assert.equal(link, '#d=1.own.11.35.300.125.color.4.85.-45.75.215');
  assert.deepEqual(shows(await open('', disk)), { ...want, shape: '' });
  p = await open(link);
  assert.deepEqual(shows(p), { ...want, shape: '' });
  assert.deepEqual([p.sent, p.errors], [[], []]);
  p.set('shape', 'spiral');                  // a starting point sets both stars and leaves the size alone
  assert.deepEqual(shows(p), { ...want, shape: 'spiral', ...Object.fromEntries(Object.entries(startOf('spiral')).map(([k, v]) => [k, String(v)])) });
  p.set('depth2', '1');
  assert.equal(p.$('shape').value, '', 'no longer the starting point');
});

test('links from the first version of the page open the same column', async () => {
  for (const shape of Object.keys(SHAPES)) {
    const p = await open(`#d=1.${shape}.9.45.120.160.pink`), now = shows(p), second = oldSecond(shape, { points: 9, depth: 4.5, twist: 120 });
    assert.deepEqual([now.points, now.depth, now.twist, now.height, now.extra, now.light, now.hue], ['9', '4.5', '120', '160', '0', 'color', '340']);
    assert.deepEqual([now.points2, now.depth2, now.twist2], [second.points2, second.depth2, second.twist2].map(String));
  }
});

test('the color slider is there only for the light that can show any color', async () => {
  const p = await open();
  for (const [light, hidden] of [['warm', true], ['color', false], ['rainbow', true]]) { p.set('light', light); assert.equal(p.$('hue-row').hidden, hidden, light); }
  p.set('hue', '120');
  assert.equal(p.$('hue-out').textContent, 'Green');
  assert.deepEqual([0, 30, 60, 180, 215, 260, 330, 355].map(nameOf), ['Red', 'Orange', 'Yellow', 'Teal', 'Blue', 'Violet', 'Pink', 'Red']);
});

test('a broken link opens a working page', async () => {
  for (const bad of ['constructor', '__proto__', 'NaN', '', '1e999', '-5', '<img src=x onerror=alert(1)>', 'x'.repeat(3000)]) {
    const v = encodeURIComponent(bad);
    for (const hash of [`#d=1.${Array(11).fill(v).join('.')}`, `#shape=${v}&points=${v}&depth=${v}&twist=${v}&height=${v}&light=${v}&points2=${v}&depth2=${v}&twist2=${v}&extra=${v}&hue=${v}`]) {
      const p = await open(hash), now = shows(p);
      for (const [k, [lo, hi]] of Object.entries(RANGE)) assert.ok(Number(now[k]) >= lo && Number(now[k]) <= hi, `${k} from ${bad.slice(0, 20)}: ${now[k]}`);
      assert.ok(now.light in LIGHTS && now.hue >= 0 && now.hue <= 355);
      assert.deepEqual(p.errors, []);
    }
  }
});

test('a steep shape says so, and the page has no price, cart or radio name', async () => {
  const p = await open('#d=1.own.12.60.360.100.warm.12.60.-360.0');
  assert.match(p.$('note').textContent, /steep/i);
  p.set('twist', '90');
  p.set('twist2', '-90');
  await until(() => p.$('note').textContent === '', 'the note to go');
  const page = readFileSync(new URL('../customizer/spire/index.html', import.meta.url), 'utf8') + readFileSync(new URL('../customizer/spire/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /bluetooth|\bBLE\b|add-cart|shop\.js|\$\d/i);
  assert.match(page, /name="robots" content="noindex"/);
});
