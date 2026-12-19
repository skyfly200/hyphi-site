import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLines, batchMessage, soldOutSlugs, setBatch, batchState } from '../netlify/functions/lib/batches.mjs';

const line = (slug, qty, name = slug) => ({ product: { slug, name }, qty });
const state = (o) => new Map(Object.entries(o).map(([k, [cap, taken]]) => [k, { cap, taken, left: cap - taken }]));

test('no cap means no limit', () => {
  assert.deepEqual(checkLines(new Map(), [line('clip', 50)]), { ok: true });
});

test('quantities of one product add up across lines', () => {
  const s = state({ clip: [10, 7] });
  assert.equal(checkLines(s, [line('clip', 2), line('clip', 1)]).ok, true);
  const r = checkLines(s, [line('clip', 2), line('clip', 2, 'Glow Flora Clip')]);
  assert.deepEqual(r, { ok: false, slug: 'clip', name: 'Glow Flora Clip', soldOut: false });
});

test('sold out at zero left, and the message never says how many', () => {
  const r = checkLines(state({ clip: [5, 5] }), [line('clip', 1, 'Glow Flora Clip')]);
  assert.equal(r.soldOut, true);
  assert.match(batchMessage(r), /sold out/);
  const partial = batchMessage({ ok: false, name: 'Glow Flora Clip', soldOut: false });
  assert.doesNotMatch(partial + batchMessage(r), /\d/);
});

test('soldOutSlugs lists only used-up batches', () => {
  assert.deepEqual(soldOutSlugs(state({ a: [3, 3], b: [3, 1], c: [2, 4] })), ['a', 'c']);
});

test('setBatch checks the size before writing', async () => {
  const calls = [];
  const db = { query: async (sql, params) => { calls.push(params); return [{ product_slug: params[0], cap: params[1] }]; } };
  for (const bad of [-1, 1.5, NaN, 200000]) await assert.rejects(setBatch(db, 'clip', { cap: bad }), RangeError);
  assert.equal(calls.length, 0);
  await setBatch(db, 'clip', { cap: 25, restart: true });
  assert.deepEqual(calls[0], ['clip', 25, null, true]);
  assert.equal(await setBatch(db, 'clip', { cap: null }), null);
});

test('batchState counts by mode and works out what is left', async () => {
  let seen;
  const db = { query: async (sql, params) => { seen = params; return [{ product_slug: 'clip', cap: 10, taken: 4, started_at: 't', note: null }]; } };
  const s = await batchState(db, { live: true });
  assert.deepEqual(seen, [true]);
  assert.equal(s.get('clip').left, 6);
});
