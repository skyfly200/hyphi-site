// The owner's print bench (bench/): design links open the right parts, and the generators still make sound meshes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LINKS, partsOf, readLink } from '../bench/links.js';
import { calyx, lily, CALYX_V5, LILY_V11, makeTracker } from '../bench/geom.js';
import FOLD from '../bench/data/lily-fold.js';
import Module from '../customizer/vendor/manifold-3d/manifold.js';
import { decodeCompact, encodeCompact } from '../customizer/shared/design-state.js';
import { lookSeed } from '../customizer/shared/look.js';

const app = (p) => readFileSync(new URL(`../customizer/${p}/app.js`, import.meta.url), 'utf8');
const PAGES = { 'smart-sprout': 'smart-sprout', 'glow-flora-home': 'glowflora-home', 'glow-flora-clip': 'glowflora-clip' };

for (const [slug, dir] of Object.entries(PAGES)) {
  test(`bench links: ${slug} has the same keys as its customizer`, () => {
    const src = app(dir), literal = src.match(new RegExp(`hashState\\(state, (\\{[^}]*\\}), "${slug}"\\)`))[1];
    assert.deepEqual(LINKS[slug].keys, Object.keys(Function(`return (${literal})`)()));
  });

  test(`bench links: a short link to ${slug} opens its parts, and every ready file exists`, () => {
    const settings = Object.fromEntries(LINKS[slug].keys.map((k) => [k, LINKS[slug].spec[k]?.default ?? (k === 'seed' ? 'my word' : '1')]));
    for (const top of ['lily', 'cube', 'icosa']) {
      Object.assign(settings, { top, topper: top, solid: top });
      const d = encodeCompact(settings, LINKS[slug].keys, LINKS[slug].spec);
      const design = readLink(`https://hyphi.art/customizer/${dir}/#d=${d}`, decodeCompact);
      assert.equal(design.slug, slug);
      const parts = partsOf(design, lookSeed);
      assert.ok(parts.some((p) => p.make || p.file));
      for (const p of parts) if (p.file) assert.ok(existsSync(new URL(`../bench/files/${p.file}`, import.meta.url)), p.file);
    }
  });
}

test('bench links: other text is not a design', () => {
  for (const text of ['', 'hello', 'https://example.com/#d=1.a', 'https://hyphi.art/customizer/smart-sprout/']) assert.equal(readLink(text, decodeCompact), null);
});

test('bench generators: one closed piece each, and the lily keeps its panels at every flower size', async () => {
  const wasm = await Module(); wasm.setup();
  const T = makeTracker(wasm);
  for (const size of [100, 120, 150]) {
    const r = lily(wasm, T, { ...LILY_V11, size }, FOLD);
    assert.equal(r.panels, 128, `${size} mm`);
    assert.equal(r.parts[0].stats.pieces, 1);
  }
  for (const part of calyx(wasm, T, CALYX_V5).parts) assert.equal(part.stats.pieces, 1, part.name);
  T.free();
});
