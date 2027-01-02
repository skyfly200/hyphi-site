// Looks: one seed (later, one chip's public key) and a number the buyer picks.
// These values are the contract with anything else that grows a look again, so
// a change here means a new "hyphi.look.v2|", never an edit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lookSeed, MAX_LOOK } from '../customizer/shared/look.js';
import { cleanDesign, attachDesigns, designFile } from '../netlify/functions/lib/designs.mjs';
import { priceCart } from '../netlify/functions/lib/pricing.mjs';
import catalog from '../products/catalog.json' with { type: 'json' };
import schema from '../products/design-schema.json' with { type: 'json' };

const KEY = `0x${'ab'.repeat(32)}${'cd'.repeat(32)}`;   // a P-256 public key: x, then y

test('look 1 is the seed itself, so older designs grow the same', () => {
  assert.equal(lookSeed('moss'), 'moss');
  assert.equal(lookSeed(KEY, '1'), KEY);
});

test('the other looks are fixed values', () => {
  assert.equal(lookSeed('moss', 2), '0x1d05b61a8aa110e6cbf77333ae600e587624c57097104fa1579e1fe62c18b121');
  const plain = createHash('sha256').update('hyphi.look.v1|hex:').update(Buffer.from(KEY.slice(2), 'hex')).update('|7').digest('hex');
  assert.equal(lookSeed(KEY, 7), `0x${plain}`);
  assert.equal(new Set(Array.from({ length: 50 }, (_, i) => lookSeed(KEY, i + 1))).size, 50);
});

test('only whole looks from 1 up', () => {
  for (const bad of [0, -1, 1.5, 'x', MAX_LOOK + 1]) assert.throws(() => lookSeed('moss', bad));
});

test('a saved design keeps its look, and its file says what to grow from', () => {
  const ctx = { schema, catalog };
  const a = cleanDesign(ctx, 'smart-sprout', { seed: 'moss' }), b = cleanDesign(ctx, 'smart-sprout', { seed: 'moss', look: '2' });
  assert.equal(a.fingerprint, cleanDesign(ctx, 'smart-sprout', { seed: 'moss', look: 1 }).fingerprint);
  assert.notEqual(a.fingerprint, b.fingerprint);
  assert.equal(b.settings.look, 2);
  assert.equal(cleanDesign(ctx, 'smart-sprout', { seed: 'moss', look: '0' }).settings.look, undefined);
  const row = (d) => ({ id: d.id, product_slug: d.slug, product_name: d.name, details: d.details, settings: d.settings });
  assert.equal(designFile(row(a)).hyphi.growFrom, 'moss');
  assert.equal(designFile(row(b)).hyphi.growFrom, lookSeed('moss', 2));
  assert.equal(designFile(row(cleanDesign(ctx, 'glow-flora-clip', {}))).hyphi.growFrom, null);

  const open = { ...catalog, products: catalog.products.map(p => ({ ...p, status: 'preorder' })) };
  const items = [{ slug: 'smart-sprout', qty: 1, design: { seed: 'moss', look: 3 } }];
  assert.match(attachDesigns({ schema, catalog: open }, priceCart(open, items), items)[0].description, /Seed: moss · Look: 3$/);
});
