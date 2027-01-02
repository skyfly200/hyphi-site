// The seed on the screen is the seed that is stored, and both grow the same shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_SEED, cleanSeed, seedProblem, usableSeed } from '../customizer/shared/seed-check.js';
import { lookSeed } from '../customizer/shared/look.js';
import { seedDigest, toHex } from '../customizer/src/seed.js';
import { cleanDesign, designProblem } from '../netlify/functions/lib/designs.mjs';
import { runWorker } from './helpers/page.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const ctx = { schema: read('products/design-schema.json'), catalog: read('products/catalog.json') };
const SEEDS = ['moss', '  Moss and fern ', 'a\tb', 'x'.repeat(300), `${'y'.repeat(MAX_SEED - 1)}🌱`, '0xABC', '0x', 'flower 🌸', 'half \ud83c', '\udf38'];

test('the page and the server keep the same seed, and grow the same pattern from it', () => {
  for (const typed of SEEDS) {
    const page = cleanSeed(typed);
    const stored = cleanDesign(ctx, 'smart-sprout', { seed: page, look: 3 });
    assert.equal(stored.settings.seed, page, JSON.stringify(typed));
    assert.equal(stored.fingerprint, toHex(seedDigest(lookSeed(page, 3), 'smartsprout.top.v2|')));
    assert.ok(page.isWellFormed() && page.length <= MAX_SEED);
    assert.equal(cleanSeed(page), page, 'cleaning again changes nothing');
    encodeURIComponent(page);
  }
});

test('a seed the server gets as typed is stored in the same form', () => {
  for (const typed of ['  Moss ', 'a\tb', 'half \ud83c']) assert.equal(cleanDesign(ctx, 'smart-sprout', { seed: typed }).settings.seed, cleanSeed(typed));
});

test('only hex can follow 0x', () => {
  for (const ok of ['0x', '0xAb12', 'oxide', '0 x', 'hello 0xzz']) assert.equal(seedProblem(ok), '', ok);
  for (const bad of ['0xhello', '0Xzz', ' 0x12 34', '0x🌸']) assert.match(seedProblem(bad), /0 to 9 and a to f/, bad);
  assert.equal(usableSeed('0xhello'), '');
  assert.equal(usableSeed(undefined), '');
  assert.equal(usableSeed(5), '5');
});

test('the Planter page and the server show the same fingerprint', async () => {
  const grow = await runWorker('customizer/glowflora-home/pattern-worker.js');
  const face = { pattern: 'voronoi', k: 5, rRef: 55, z0: 0, z1: 20, res: 1.5, edge: 1.8, fade: 1.4, blurMm: 0.6 };
  for (const [seed, look] of [['moss', 1], ['0xab', 2]]) {
    const done = (await grow({ id: 1, type: 'grow', seed: lookSeed(seed, look), side: face })).at(-1);
    assert.equal(done.type, 'done', done.message);
    assert.equal(cleanDesign(ctx, 'glow-flora-home', { seed, look }).fingerprint, done.side.digest);
  }
});

test('a piece that grows from a seed needs one that can grow', () => {
  assert.equal(designProblem(ctx, 'smart-sprout', { seed: 'moss' }), null);
  assert.match(designProblem(ctx, 'smart-sprout', {}), /Hyphi Sprout needs a seed/);
  assert.match(designProblem(ctx, 'smart-sprout', undefined), /needs a seed/);
  assert.match(designProblem(ctx, 'glow-flora-home', { seed: '0xzz' }), /Hyphi Planter: A word that starts with 0x/);
  assert.match(designProblem(ctx, 'smart-sprout', { seed: 'x'.repeat(201) }), /needs a seed/);
  assert.equal(designProblem(ctx, 'glow-flora-clip', {}), null, 'the Stem has no seed');
  assert.equal(designProblem(ctx, 'constructor', {}), null);
});

test('each side pattern of the Planter goes all the way round with no line where its two ends meet', async () => {
  const { AROUND } = await import('../customizer/src/hyphi/around.js');
  const grow = await runWorker('customizer/glowflora-home/pattern-worker.js'), res = 0.5;
  for (const pattern of Object.keys(AROUND)) {
    let near = 0, all = 0, jump = 0, usual = 0;
    for (const seed of ['fern', 'moss', 'creek stones']) {
      const done = (await grow({ id: 1, type: 'grow', seed, side: { pattern, k: 5, rRef: 55, z0: 0, z1: 84, res, edge: 1.8, fade: 1.4, blurMm: 0.6 } })).at(-1);
      assert.equal(done.type, 'done', done.message);
      const { nx, ny, h, round, stepX } = done.side, at = (i, j) => h[j * nx + i], wide = Math.round(5 / stepX);
      assert.ok(round && Math.abs(stepX * (nx - 1) - 2 * Math.PI * 55) < 1e-6, 'once round the pot');
      for (let j = 0; j < ny; j++) {
        assert.equal(at(0, j), at(nx - 1, j), 'the first and the last column are the same place');
        for (let i = 0; i < nx - 1; i++) {
          const deep = 1 - at(i, j), step = Math.abs(at(i + 1, j) - at(i, j));
          all += deep / (nx - 1); if (i < wide || i >= nx - 1 - wide) near += deep / (2 * wide);
          if (i === 0 || i === nx - 2) jump += step / 2; else usual += step / (nx - 3);
        }
      }
    }
    assert.ok(near > all * 0.45, `${pattern}: ${(near / all).toFixed(2)} of its usual grooves near the join`);
    assert.ok(jump < usual * 2.5, `${pattern}: steps at the join are ${(jump / usual).toFixed(2)} times the usual ones`);
  }
});

test('the sides of the Sprout have only the new pattern in them, and light goes over them evenly', async () => {
  const { readSkin, fineSkin } = await import('../customizer/smart-sprout/skin.js');
  const file = readFileSync(new URL('../customizer/smart-sprout/models/case-skin.bin', import.meta.url)), skin = readSkin(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  const { rows, P, N, v } = fineSkin(skin);
  // the plain side: each place is upright, with none of the dents of an older pattern
  for (let c = 0; c < P.length / 3 / rows; c++) {
    const side = []; for (let r = 0; r < rows; r++) if (v[r] > -2 && v[r] < 4.8) side.push((c * rows + r) * 3);
    const [x, y] = side[side.length >> 1] === undefined ? [] : [P[side[side.length >> 1]], P[side[side.length >> 1] + 1]];
    for (const k of side) { assert.ok(Math.hypot(P[k] - x, P[k + 1] - y) < 0.06, `${Math.hypot(P[k] - x, P[k + 1] - y).toFixed(2)} mm`); assert.ok(Math.abs(N[k + 2]) < 0.12); }
  }
  const grow = await runWorker('customizer/smart-sprout/worker.js');
  for (const pattern of ['voronoi', 'hyphae', 'truchet', 'contours']) {
    const done = (await grow({ id: 1, type: 'case', seed: 'moss', pattern })).at(-1);
    assert.equal(done.type, 'case', done.message);
    const { positions: p, normals: n } = done.parts[0];
    assert.equal(p.length, n.length);
    let turned = 0, faces = 0, deep = 0;
    for (let i = 0; i < p.length; i += 9) {
      const a = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], b = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
      const f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...f);
      if (Math.abs(p[i]) > 18 || p[i + 1] < 8.3 || p[i + 2] < -2 || p[i + 2] > 4.8 || l < 1e-4) continue;
      faces++;
      if (p[i + 1] < 8.85) deep++;
      if ((f[0] * n[i] + f[1] * n[i + 1] + f[2] * n[i + 2]) / l < 0.8) turned++;
    }
    assert.ok(faces > 5000 && deep > faces / 50, `${pattern}: ${faces} faces, ${deep} in its grooves`);
    assert.ok(turned < faces / 25, `${pattern}: ${turned} of ${faces} faces are lit from the wrong side`);
  }
});
