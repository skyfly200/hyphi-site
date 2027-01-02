// Saved designs: what is accepted, how ids are made, and that the schema stays
// in step with the catalog and the customizers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import catalog from '../products/catalog.json' with { type: 'json' };
import schema from '../products/design-schema.json' with { type: 'json' };
import { cleanDesign, attachDesigns, canonical, designFile, designId, MAX_SEED } from '../netlify/functions/lib/designs.mjs';
import { priceCart } from '../netlify/functions/lib/pricing.mjs';
import { checkoutParams } from '../netlify/functions/lib/session.mjs';

const ctx = { schema, catalog };
const sprout = { solid: 'cube', seed: 'moss', pattern: 'hyphae', opattern: 'auto', case: 'white', stem: 'black' };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('a design keeps every known setting and a readable copy', () => {
  const d = cleanDesign(ctx, 'smart-sprout', sprout);
  assert.deepEqual(d.settings, sprout);
  assert.equal(d.details.find(x => x.key === 'solid').text, 'Cube');
  assert.equal(d.details.find(x => x.key === 'pattern').role, 'build');
  assert.equal(d.details.find(x => x.key === 'case').role, 'preview');
  assert.match(d.fingerprint, /^[0-9a-f]{64}$/);
  assert.match(d.id, /^[0-9a-z]{16}$/);
});

test('the same design has the same id, in any key order; a change or a new engine gives another', () => {
  const a = cleanDesign(ctx, 'smart-sprout', sprout);
  assert.equal(a.id, cleanDesign(ctx, 'smart-sprout', Object.fromEntries(Object.entries(sprout).reverse())).id);
  assert.notEqual(a.id, cleanDesign(ctx, 'smart-sprout', { ...sprout, seed: 'moss2' }).id);
  assert.notEqual(designId('smart-sprout', 'v1', a.settings), designId('smart-sprout', 'v2', a.settings));
  assert.equal(canonical({ b: [1, { d: 1, c: 2 }], a: null }), '{"a":null,"b":[1,{"c":2,"d":1}]}');
});

test('unknown keys and bad values are dropped, never stored', () => {
  const d = cleanDesign(ctx, 'glow-flora-home', {
    seed: 'x'.repeat(MAX_SEED + 1), sp: '<script>', tp: 'constructor', size: '9', depth: 'abc', blooms: '4', pot: 'gold', email: 'a@b.c', __proto__: { x: 1 },
  });
  assert.deepEqual(d.settings, { blooms: '4' });
  assert.equal(d.fingerprint, null);
  assert.equal(cleanDesign(ctx, 'nope', {}), null);
  assert.equal(cleanDesign(ctx, 'constructor', {}), null);
  for (const raw of [null, 'x', [], 5]) assert.deepEqual(cleanDesign(ctx, 'smart-sprout', raw).settings, {});
});

test('a choice that got another name is kept under its new name', () => {
  const kept = (slug, raw) => cleanDesign(ctx, slug, raw).settings;
  assert.deepEqual(kept('smart-sprout', { solid: 'lily', design: 'nylon', petals: 'loops' }), { solid: 'lily', design: 'plain', petals: 'drops' });
  assert.equal(kept('glow-flora-home', { petals: 'ripples' }).petals, 'streams');
  assert.equal(kept('smart-sprout', { design: 'constructor' }).design, undefined);
  assert.equal(cleanDesign(ctx, 'smart-sprout', { design: 'column' }).details[0].text, 'Diamond');
});

test('numbers are rounded, seeds are trimmed, a bad hex seed has no fingerprint', () => {
  const d = cleanDesign(ctx, 'glow-flora-home', { size: '3.14159', depth: 0, seed: '  fern\u0000 ' });
  assert.deepEqual(d.settings, { seed: 'fern', size: 3.1, depth: 0 });
  assert.equal(d.details.find(x => x.key === 'depth').text, '0.0 mm');
  assert.equal(cleanDesign(ctx, 'smart-sprout', { seed: '0xzz' }).fingerprint, null);
});

test('a cart line keeps its design, at the catalog price, with the charged options', () => {
  const items = [{ slug: 'glow-flora-clip', qty: 2, options: { color: 'pink', light: 'rgb' }, design: { color: 'red', light: 'single', bend: '0.5', price: 1 } }];
  const [line] = attachDesigns(ctx, priceCart(catalog, items), items);
  assert.equal(line.unitAmount, 3000);
  assert.equal(line.design.settings.color, 'pink');       // what was charged wins
  assert.equal(line.design.settings.finish, 'textured');  // the default is written down
  assert.equal(line.design.settings.light, 'rgb');
  assert.doesNotMatch(line.description, /Seed/);
  const p = checkoutParams(catalog, [line], 'https://hyphi.test');
  assert.equal(p.line_items[0].price_data.product_data.metadata.design, line.design.id);
  assert.deepEqual(JSON.parse(p.metadata.design_0), line.design.settings);
  // A line added on the product page still gets a record.
  assert.ok(attachDesigns(ctx, priceCart(catalog, [{ slug: 'glow-flora-clip', qty: 1 }]), [{}])[0].design.id);
});

test('the seed is on the receipt line; long settings stay out of Stripe metadata', () => {
  const open = { ...catalog, products: catalog.products.map(p => ({ ...p, status: 'preorder' })) };
  const items = [{ slug: 'smart-sprout', qty: 1, options: { solid: 'icosa' }, design: { ...sprout, seed: '🍄'.repeat(100) } }];
  const [line] = attachDesigns({ schema, catalog: open }, priceCart(open, items), items);
  assert.match(line.description, /^Charm: Icosahedron · Seed: 🍄/u);
  for (const v of Object.values(checkoutParams(open, [line], 'https://hyphi.test').metadata)) assert.ok(v.length <= 500);
});

test('the design file follows the PhysNFT twin manifest', () => {
  const d = cleanDesign(ctx, 'smart-sprout', sprout);
  const f = designFile({ id: d.id, product_slug: d.slug, product_name: d.name, schema_version: d.version, engine: d.engine, settings: d.settings, details: d.details, fingerprint: d.fingerprint, created_at: 'now' });
  assert.deepEqual(Object.keys(f), ['name', 'description', 'image', 'attributes', 'relic', 'hyphi']);
  assert.deepEqual(Object.keys(f.relic), ['version', 'previous', 'mainKey', 'appKeys', 'designFiles', 'state']);
  assert.deepEqual(f.hyphi.settings, sprout);
  assert.deepEqual(f.hyphi.previewOnly, ['case', 'stem']);
  assert.doesNotMatch(f.description, /Bone/); // preview picks are not a promise
});

// Adding a color or a pattern in one place and not the other fails here.
const PAGES = { 'smart-sprout': 'smart-sprout', 'glow-flora-home': 'glowflora-home', 'glow-flora-clip': 'glowflora-clip' };
for (const [slug, dir] of Object.entries(PAGES)) {
  test(`schema matches the catalog and the ${dir} customizer`, () => {
    const product = catalog.products.find(p => p.slug === slug);
    const spec = schema.products[slug];
    assert.equal(product.customizer, `/customizer/${dir}/`);
    assert.deepEqual(spec.fields.filter(f => f.kind === 'option').map(f => f.key).sort(), product.options.map(o => o.id).sort());
    const app = read(`customizer/${dir}/app.js`);
    const [, keys, used] = app.match(/hashState\(state, \{([^}]*)\}, "([^"]+)"\)/);
    assert.equal(used, slug);
    assert.deepEqual([...keys.matchAll(/(\w+): "/g)].map(m => m[1]).filter(k => k !== 'mode').sort(), spec.fields.map(f => f.key).sort());
    const source = app + read(`customizer/${dir}/index.html`) + read('customizer/shared/sizes.js') + read('customizer/shared/cover.js') + read('customizer/shared/petals.js') + read('customizer/shared/polytope.js');
    for (const f of spec.fields.filter(x => x.kind === 'choice')) {
      for (const v of Object.keys(f.values)) assert.match(source, new RegExp(`(["']${v}["']|\\b${v}: [\\[{"])`), `${f.key}=${v}`);
    }
  });
}

test('a Stem keeps its case color and length, on the order and on the receipt', () => {
  const ctx = { schema, catalog };
  const cart = (extra) => { const items = [{ slug: 'glow-flora-clip', qty: 1, ...extra }]; return attachDesigns(ctx, priceCart(catalog, items), items)[0]; };
  const text = (line, key) => line.design.details.find(d => d.key === key)?.text;
  const made = cart({ options: { case: 'black-purple' }, design: { case: 'white', len: '80' } });
  assert.deepEqual([text(made, 'case'), text(made, 'len'), made.design.settings.len], ['Black with purple logo', '8 cm', 80]);
  assert.match(made.description, /Case color: Black with purple logo .* Stem length: 8 cm$/);
  assert.equal(made.unitAmount, 3000);                        // no case color costs more
  // bought on the product page, or with a length we don't make: the standard one
  assert.deepEqual([text(cart({}), 'case'), text(cart({}), 'len')], ['White with black logo', '12 cm']);
  assert.equal(text(cart({ design: { len: 200 } }), 'len'), '12 cm');
  assert.equal(cleanDesign(ctx, 'glow-flora-clip', { len: 40 }).details.at(-1).text, '4 cm');
});

test('a light that is not on sale yet stays in a saved design, but can never be bought', () => {
  const { settings } = cleanDesign({ schema, catalog }, 'glow-flora-clip', { light: 'stamens', topper: 'morel' });
  assert.equal(settings.light, 'stamens');
  assert.equal(settings.topper, undefined, 'the model has no morel to show');
  assert.throws(() => priceCart(catalog, [{ slug: 'glow-flora-clip', qty: 1, options: { light: 'stamens' } }]), /isn't ready yet/);
});

test('a saved closed shape never keeps a light that does not fit it', () => {
  for (const light of ['single', 'stamens']) {
    const d = cleanDesign({ schema, catalog }, 'glow-flora-clip', { topper: 'cube', light });
    assert.equal(d.settings.light, 'double');
    assert.equal(d.details.find(x => x.key === 'light').text, 'Double-ended filament');
    assert.equal(d.id, cleanDesign({ schema, catalog }, 'glow-flora-clip', { topper: 'cube', light: 'double' }).id);
  }
  assert.equal(cleanDesign({ schema, catalog }, 'glow-flora-clip', { topper: 'cube', light: 'rgb' }).settings.light, 'rgb');
});
