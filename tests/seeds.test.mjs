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
  const face = { pattern: 'voronoi', k: 5, rRef: 55, z0: 0, z1: 20, res: 1.5, seamHalf: 3, edge: 1.8, fade: 1.4, blurMm: 0.6 };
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
  assert.match(designProblem(ctx, 'glow-flora-home', { seed: '0xzz' }), /Hyphi Planter: A seed that starts with 0x/);
  assert.match(designProblem(ctx, 'smart-sprout', { seed: 'x'.repeat(201) }), /needs a seed/);
  assert.equal(designProblem(ctx, 'glow-flora-clip', {}), null, 'the Stem has no seed');
  assert.equal(designProblem(ctx, 'constructor', {}), null);
});
