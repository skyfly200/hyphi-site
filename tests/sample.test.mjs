// The sample orders on /admin/?sample must look like what the server sends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sample from '../admin/sample.js';
import { cleanDesign } from '../netlify/functions/lib/designs.mjs';

const load = (f) => JSON.parse(readFileSync(new URL(`../products/${f}`, import.meta.url)));
const ctx = { schema: load('design-schema.json'), catalog: load('catalog.json') };

test('sample designs are designs the shop would save', async () => {
  const { designs } = await sample('designs');
  assert.ok(designs.length);
  for (const d of designs) {
    const real = cleanDesign(ctx, d.product_slug, d.settings);
    assert.deepEqual([d.id, d.settings, d.details], [real.id, real.settings, real.details]);
  }
});

test('sample pre-orders move to the orders to pack, then ship', async () => {
  const before = (await sample('summary')).orders;
  const { waiting } = await sample('preorders');
  assert.equal((await sample('preorders/release', { slug: waiting[0].slug })).released, waiting[0].orders);
  const after = (await sample('summary')).orders;
  assert.equal(after.pack, before.pack + waiting[0].orders);
  assert.equal(after.preorder, before.preorder - waiting[0].orders);
  const [first] = (await sample('orders?view=pack')).orders;
  await sample(`orders/${first.id}/fulfil`, {});
  await sample(`orders/${first.id}/ship`, { carrier: 'USPS', number: 'X' });
  assert.ok((await sample('orders?view=shipped')).orders.some(o => o.id === first.id));
});
