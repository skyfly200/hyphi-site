// The Hyphi Spire customizer: the column itself, its print file, and the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage, until, tick } from './helpers/page.mjs';
import { INSIDE, LIMITS, RANGE, SHAPES, columnMesh, flare, limits, middle, moveTo, oldSecond, printFile, prints, pullBack, radiusAt, room, shapeOf, startOf, width } from '../customizer/spire/column.js';
import { AT, CORE, FOOT, LENGTH, LIGHTS, nameOf, spiralAt, spiralFor } from '../customizer/spire/lights.js';

const START = Object.fromEntries(Object.entries(RANGE).map(([k, r]) => [k, r[3]]));
const some = [...Object.keys(SHAPES).map((id) => ({ ...START, ...startOf(id) })), ...[
  { points: 3, depth: 0, twist: 0, points2: 3, depth2: 0, twist2: 0, height: 175 },
  { points: 20, depth: 1.5, twist: 40, points2: 20, depth2: 1.5, twist2: -40, height: 100, extra: 20 },
  { points: 5, depth: 9, twist: -135, points2: 14, depth2: 2.5, twist2: 100, height: 160, extra: 6.5 },
  { points: 19, depth: 3, twist: 45, points2: 20, depth2: 2, twist2: 60, extra: 10, round: 80, taper: -9, swell: 7.5 }].map((s) => ({ ...START, ...s }))];
let seed = 7;
const chance = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
/** any setting at all, as a link could hold it */
const anything = () => Object.fromEntries(Object.entries(RANGE).map(([k, [lo, hi, step]]) => [k, lo + Math.round((chance() * (hi - lo)) / step) * step]));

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
  for (const s of some.map((x) => ({ ...x, round: 50, taper: 0, swell: 0 }))) {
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
    assert.ok(Math.abs(most - width(s) / 2) < 0.2, `${JSON.stringify(s)}: ${most}`);
  }
});

/** How far a layer of 0.2 mm hangs out past the layer it is printed on, straight from the outlines. It prints from the closed end down. */
function hang(s, z) {
  const N = 1400, spot = (a, up) => { const r = radiusAt(a, up / s.height, s); return [r * Math.cos(a), r * Math.sin(a)]; }, turn = (2 * Math.PI) / N;
  const near = (a, wide, fine, up) => { const [x, y] = spot(a, up); let least = Infinity; for (let d = -wide; d <= wide; d++) { const [u, v] = spot(a + d * fine, up + 0.2); least = Math.min(least, (x - u) ** 2 + (y - v) ** 2); } return Math.sqrt(least); };
  const below = Array.from({ length: N }, (_, i) => spot(i * turn, z + 0.2));
  let worst = 0;
  for (let i = 0; i < N; i++) {
    const [x, y] = spot(i * turn, z);
    let least = Infinity;
    for (let d = -25; d <= 25; d++) { const [u, v] = below[(i + d + N) % N]; least = Math.min(least, (x - u) ** 2 + (y - v) ** 2); }
    if (Math.sqrt(least) > Math.max(0.17, worst)) worst = Math.max(worst, near(i * turn, 500, 2e-4, z));
  }
  return worst;
}
test('no setting leaves what prints: no layer hangs out past 45 degrees, and no ridge gets too thin', () => {
  let close = 0;
  for (let n = 0; n < 60; n++) {
    let s = pullBack(anything());
    for (let k = 0; k < 4; k++) { const key = Object.keys(RANGE)[Math.floor(chance() * 11)]; s = moveTo(s, key, RANGE[key][chance() < 0.5 ? 0 : 1]).shape; }   // to where a slider stops
    const { lean, curl, side } = limits(s), what = JSON.stringify(s);
    assert.ok(prints(s) && lean <= LIMITS.lean && curl >= LIMITS.curl && side <= LIMITS.side, what);
    for (const [k, [lo, hi]] of Object.entries(RANGE)) assert.ok(s[k] >= lo && s[k] <= hi, `${k}: ${what}`);
    if (lean > 40) close++;
    for (let k = 0; k < 2; k++) { const out = hang(s, 1 + chance() * (s.height - 2)); assert.ok(out <= 0.2, `${(Math.atan(out / 0.2) * 180) / Math.PI} degrees: ${what}`); }
  }
  assert.ok(close > 8, `only ${close} shapes were near the limit`);
});

test('a starting point keeps its shape, and a slider stops where it would no longer print', () => {
  for (const id of Object.keys(SHAPES)) { const s = { ...START, ...startOf(id) }; assert.ok(prints(s), id); assert.deepEqual(pullBack(s), s); }
  const wide = moveTo(START, 'depth', 12, (v) => ({ ...START, depth: v, depth2: v }));
  assert.ok(wide.stopped && wide.shape.depth > START.depth && wide.shape.depth < 12);
  assert.ok(!prints({ ...wide.shape, depth: wide.shape.depth + 0.5, depth2: wide.shape.depth + 0.5 }), 'it could have gone on');
  assert.deepEqual(moveTo(START, 'height', 100), { shape: { ...START, height: 100 }, stopped: false });
  assert.ok(RANGE.height[1] <= 178, 'higher than the printer');
});

test('taper and swell only add room', () => {
  for (const [taper, swell] of [[15, 0], [-15, 0], [0, 12], [0, -12], [-9, 7]]) for (let h = 0; h <= 1; h += 0.05) assert.ok(flare({ taper, swell }, h) >= -1e-9);
  assert.deepEqual([flare({ taper: 10, swell: 0 }, 0), flare({ taper: 10, swell: 0 }, 1), flare({ taper: -10, swell: 0 }, 1)], [10, 0, 10]);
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
const first = { shape: 'crossed', points: '8', depth: '5', twist: '90', points2: '8', depth2: '5', twist2: '-90', height: '140', extra: '0', round: '50', taper: '0', swell: '0', light: 'warm', hue: '330' };

test('each star has its own settings, and a shape can be found again and shared', async () => {
  const disk = new Map(), want = { points: '9', depth: '3', twist: '100', points2: '4', depth2: '6', twist2: '-45', height: '125', extra: '7.5', round: '45', taper: '4.5', swell: '-3', light: 'color', hue: '215' };
  let p = await open('', disk);
  assert.deepEqual(shows(p), first);
  for (const [k, v] of Object.entries(want)) p.set(k, v);
  await tick(20);
  assert.equal(p.$('twist2-out').textContent, '\u221245°');
  p.$('share').click();
  const link = location.hash;
  assert.equal(link, '#d=1.own.9.30.100.125.color.4.60.-45.75.215.45.45.-30');
  assert.deepEqual(shows(await open('', disk)), { ...want, shape: 'own' });
  p = await open(link);
  assert.deepEqual(shows(p), { ...want, shape: 'own' });
  assert.deepEqual([p.sent, p.errors], [[], []]);
  p.set('shape', 'spiral');                  // a starting point sets both stars and leaves the size alone
  assert.deepEqual(shows(p), { ...want, shape: 'spiral', ...Object.fromEntries(Object.entries(startOf('spiral')).map(([k, v]) => [k, String(v)])) });
  p.set('depth2', '4');
  assert.equal(p.$('shape').value, 'own', 'no longer the starting point');
});

test('links from the first version of the page open the same column, or the nearest one that prints', async () => {
  for (const shape of Object.keys(SHAPES)) {
    const p = await open(`#d=1.${shape}.7.35.70.160.pink`), now = shows(p), second = oldSecond(shape, { points: 7, depth: 3.5, twist: 70 });
    assert.deepEqual([now.points, now.depth, now.twist, now.height, now.extra, now.light, now.hue], ['7', '3.5', '70', '160', '0', 'color', '340']);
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
    for (const hash of [`#d=1.${Array(14).fill(v).join('.')}`, `#shape=${v}&points=${v}&depth=${v}&twist=${v}&height=${v}&light=${v}&points2=${v}&depth2=${v}&twist2=${v}&extra=${v}&hue=${v}&round=${v}&taper=${v}&swell=${v}`]) {
      const p = await open(hash), now = shows(p);
      for (const [k, [lo, hi]] of Object.entries(RANGE)) assert.ok(Number(now[k]) >= lo && Number(now[k]) <= hi, `${k} from ${bad.slice(0, 20)}: ${now[k]}`);
      assert.ok(now.light in LIGHTS && now.hue >= 0 && now.hue <= 355);
      assert.deepEqual(p.errors, []);
    }
  }
});

test('the first sliders turn both stars, until the second one gets its own', async () => {
  const p = await open(), two = () => ['points2', 'depth2', 'twist2'].map((k) => p.$(k).value);
  p.set('points', '6'); p.set('depth', '4'); p.set('twist', '120');
  assert.deepEqual(two(), ['6', '4', '-120']);
  p.set('shape', 'spiral'); p.set('twist', '100');
  assert.equal(p.$('twist2').value, '100');
  p.set('shape', 'leaning'); p.set('twist', '100');
  assert.equal(p.$('twist2').value, '0');
  p.set('points2', '7'); p.set('points', '10'); p.set('depth', '3');
  assert.deepEqual(two(), ['7', '3', '0']);
  assert.deepEqual(p.errors, []);
});

test('a slider at the print limit stops and says so, also for a link past it', async () => {
  const p = await open(), row = () => p.$('twist').parentElement;
  p.set('twist', '360');
  assert.ok(Number(p.$('twist').value) > 90 && Number(p.$('twist').value) < 360);
  assert.match(p.$('twist').getAttribute('aria-valuetext'), /print limit/);
  assert.ok(row().classList.contains('at-limit'));
  p.set('twist', '100');
  assert.ok(!row().classList.contains('at-limit') && p.$('twist').value === '100');
  const past = shows(await open('#d=1.own.12.60.360.100.warm.12.60.-360.0'));
  assert.ok(prints(Object.fromEntries(Object.keys(RANGE).map((k) => [k, Number(past[k])]))), JSON.stringify(past));
});

test('the page has no price, cart or radio name, and its hints are short', () => {
  const read = (f) => readFileSync(new URL(`../customizer/spire/${f}`, import.meta.url), 'utf8'), page = read('index.html') + read('app.js');
  assert.doesNotMatch(page, /bluetooth|\bBLE\b|add-cart|shop\.js|\$\d/i);
  assert.match(page, /name="robots" content="noindex"/);
  for (const [, a, b] of page.matchAll(/hint: \(\) => \(state\.power \? "([^"]+)" : "([^"]+)"/g)) for (const h of [a, b]) assert.ok(h.split(' ').length <= 3, h);
});
