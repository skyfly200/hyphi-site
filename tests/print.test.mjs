// Print queue: the rules, the database side (needs PG_MODULE and TEST_DATABASE_URL),
// the PC helper with a stand-in slicer, and the file checks.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localDb } from './helpers/pgdb.mjs';
import catalog from '../products/catalog.json' with { type: 'json' };
import { jobsFor, printFiles, settleHolds, testJob, allowed } from '../print/plan.mjs';
import { COLORS, PLATES, PRODUCTS } from '../print/recipes.mjs';
import { handle as admin } from '../netlify/functions/admin.mjs';
import { handle as helper } from '../netlify/functions/print-helper.mjs';
import { createInvite } from '../netlify/functions/lib/auth.mjs';
import { applyRefund, markFulfilled } from '../netlify/functions/lib/orders.mjs';
import { printQueue } from '../netlify/functions/lib/print.mjs';
import { pass, shopApi, fileName } from '../print/helper/run.mjs';
import { findFile } from '../print/helper/slice.mjs';
import { fullPreset } from '../print/helper/profiles.mjs';
import { checkSliced, setPrinterModel } from '../print/helper/check.mjs';
import { makeEntry, readZip, entryData, writeZip } from '../print/helper/zip.mjs';

const STEM = 'glow-flora-clip';
const temp = [];
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'hyphi-test-')); temp.push(d); return d; };
const hash = (s) => createHash('sha256').update(s).digest('hex');

/* ── Rules ── */
test('every choice the shop sells has a plate, a color and a file', () => {
  for (const p of catalog.products.filter(x => PRODUCTS[x.slug])) {
    const combos = p.options.reduce((all, o) => all.flatMap(c => o.choices.filter(x => !x.soon).map(x => ({ ...c, [o.id]: x.id }))), [{}]);
    for (const choices of combos) {
      const jobs = jobsFor({ slug: p.slug, name: p.name, choices });
      assert.ok(jobs.every(j => j.part !== 'none' && COLORS[j.color] && PLATES[j.plate] && /^[0-9a-f]{64}$/.test(j.spec.file.sha256)), JSON.stringify(choices));
    }
  }
});

test('the finish picks the plate, and an unknown choice waits instead of guessing', () => {
  const flower = (finish) => jobsFor({ slug: STEM, name: 'Hyphi Stem', choices: { color: 'red', finish } })[0];
  assert.deepEqual(['textured', 'glossy', 'holographic'].map(f => flower(f).plate), ['textured', 'smooth', 'holographic']);
  assert.equal(flower('glossy').spec.bedType, 'High Temp Plate');
  for (const choices of [{ color: 'red', finish: 'velvet' }, { finish: 'glossy' }, { color: 'constructor' }]) assert.equal(jobsFor({ slug: STEM, name: 'S', choices })[0].part, 'none');
  assert.equal(jobsFor({ slug: STEM, name: 'S', choices: { color: 'red', finish: 'glossy', topper: 'morel' } })[0].part, 'none');
  assert.equal(jobsFor({ slug: 'smart-sprout', name: 'Hyphi Sprout' })[0].part, 'none');
  assert.equal(testJob(STEM, 'case').title, 'Case fit test');
  assert.equal(testJob(STEM, 'case', true).title, 'Case');
  assert.equal(testJob(STEM, 'nope'), null);
});

test('a short roll stops the last job, and a hold by hand stays', () => {
  const j = (id, more) => ({ id, order_item_id: 1, part: 'flower', printer: 'a1-mini', color: 'red', material: 'PLA', grams: 3, priority: 0, state: 'queued', hold: null, sliced: null, spec: { file: { sha256: 'a' } }, ...more });
  const run = (jobs, grams) => settleHolds(jobs, { approved: new Set(['a']), filaments: grams == null ? [] : [{ color: 'red', material: 'PLA', grams_left: grams, slot: 1 }] });
  assert.deepEqual(run([j(1), j(2), j(3)], 7), [{ id: 3, state: 'held', hold: 'filament' }]);
  assert.deepEqual(run([j(1), j(2), j(3, { priority: 5 })], 7), [{ id: 2, state: 'held', hold: 'filament' }]);
  assert.deepEqual(run([j(1, { state: 'printing' }), j(2)], 5), [{ id: 2, state: 'held', hold: 'filament' }]);
  assert.deepEqual(run([j(1)], null), []);
  assert.deepEqual(run([j(1, { state: 'held', hold: 'manual' })], 100), []);
  assert.deepEqual(run([j(1, { state: 'held', hold: 'filament', sliced: {} })], 100), [{ id: 1, state: 'ready', hold: null }]);
  assert.deepEqual(run([j(1, { spec: { file: { sha256: 'new' } } })], 100), [{ id: 1, state: 'held', hold: 'test' }]);
  assert.equal(allowed(j(1, { state: 'held', hold: 'test' }), 'release'), false);
  assert.equal(allowed(j(1), 'toString'), false);
});

/* ── File checks ── */
const WANT = { machine: 'M', modelId: 'N1', nozzle: 0.4, bedType: 'Textured PEI Plate', material: 'PLA', bed: [180, 180, 180] };
function slicedFile({ x = 100, bed = WANT.bedType, badSum = false, model = '' } = {}) {
  const g = `; BambuStudio 02.09.02.62\n; total layer number: 2\n; printer_settings_id = M\n; nozzle_diameter = 0.4\n; curr_bed_type = ${bed}\nG1 X-13 Y5 E5\n; FEATURE: Outer wall\nG1 X10 Y10 Z0.2\nG1 X${x} Y20 E1\n; MACHINE_END_GCODE_START\nG1 X-13 Y180 E1\n`;
  const info = `<plate><metadata key="printer_model_id" value="${model}"/><metadata key="prediction" value="60"/><metadata key="weight" value="1.5"/><metadata key="outside" value="false"/><filament id="1" type="PLA" color="#FFFFFF" used_g="1.5"/><warning msg="not_support_traditional_timelapse"/></plate>`;
  const sum = createHash('md5').update(badSum ? 'x' : g).digest('hex').toUpperCase();
  return writeZip(new Map([['Metadata/plate_1.gcode', g], ['Metadata/plate_1.gcode.md5', sum], ['Metadata/slice_info.config', info]].map(([n, d]) => [n, makeEntry(n, d)])));
}

test('a sliced file passes only when it fits the job', () => {
  const good = setPrinterModel(slicedFile(), 'N1');
  assert.deepEqual(checkSliced(good, WANT).problems, []);
  assert.equal(checkSliced(good, WANT).seconds, 60);
  assert.deepEqual(checkSliced(good, WANT).warnings, []);
  const bad = (file, re) => assert.match(checkSliced(file, WANT).problems.join(' '), re);
  bad(slicedFile(), /printer model/);
  bad(slicedFile({ model: 'N1', x: 190 }), /outside the plate/);
  bad(slicedFile({ model: 'N1', bed: 'Cool Plate' }), /The plate is/);
  bad(slicedFile({ model: 'N1', badSum: true }), /checksum/);
  assert.throws(() => checkSliced(good.subarray(0, good.length - 40), WANT), /complete/);
  assert.equal(entryData(readZip(good).get('Metadata/plate_1.gcode')).toString().includes('FEATURE'), true);
});

test('a design file is found by content, and an edited one is refused', () => {
  const d = dir();
  mkdirSync(join(d, 'a', 'b'), { recursive: true });
  writeFileSync(join(d, 'a', 'part.stl'), 'old'); writeFileSync(join(d, 'a', 'b', 'part.stl'), 'good');
  assert.equal(findFile(d, { name: 'part.stl', sha256: hash('good') }), join(d, 'a', 'b', 'part.stl'));
  assert.throws(() => findFile(d, { name: 'part.stl', sha256: hash('new') }), /has changed/);
  assert.throws(() => findFile(d, { name: 'gone.stl', sha256: hash('x') }), /is not in/);
  assert.throws(() => findFile(d, { name: '../part.stl', sha256: hash('x') }), /not a file name/);
});

test('presets follow their parents and templates, and drop the links', () => {
  const d = dir(), put = (n, o) => writeFileSync(join(d, 'process', `${n}.json`), JSON.stringify(o));
  mkdirSync(join(d, 'process'));
  put('base', { name: 'base', layer_height: '0.2', wall: '2' }); put('tpl', { name: 'tpl', gcode: 'G28', instantiation: 'false' });
  put('fine', { name: 'fine', inherits: 'base', include: ['tpl'], layer_height: '0.16' });
  assert.deepEqual(fullPreset(d, 'process', 'fine', { wall: '3' }), { type: 'process', name: 'fine', from: 'system', layer_height: '0.16', wall: '3', gcode: 'G28' });
  assert.throws(() => fullPreset(d, 'process', 'none'), /no process preset/);
  assert.throws(() => fullPreset(d, 'process', '../process/base'), /not a preset name/);
});

/* ── Database, admin and helper ── */
const db = await localDb();
const skip = db ? false : 'set PG_MODULE and TEST_DATABASE_URL to run DB tests';
after(async () => { await db?.close(); for (const d of temp) rmSync(d, { recursive: true, force: true }); });
beforeEach(async () => { if (db) await db.reset(); });

const SITE = 'https://hyphi.test', env = {};
let cookie;
const call = async (path, body) => {
  const res = await admin(new Request(`${SITE}/api/admin/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'content-type': 'application/json', origin: SITE, ...(cookie && { cookie }) } }), { db, brevo: { key: null, sender: {} }, env });
  if (path === 'setup') cookie = res.headers.get('set-cookie').split(';')[0];
  return { status: res.status, ...(await res.json()) };
};
const signIn = async () => { cookie = null; await call('setup', { token: await createInvite(db), email: 'me@example.com', password: 'correct horse battery' }); };
let sold = 0;
async function order({ status = 'paid', live = false, slug = STEM, qty = 1, config = { color: 'white', finish: 'textured' }, preorder = false } = {}) {
  const [o] = await db.query(`INSERT INTO orders (stripe_checkout_session_id, stripe_payment_intent_id, status, livemode, paid_at, email) VALUES ($1, $2, $3, $4, now(), 'buyer@example.com') RETURNING id`,
    [`cs_${++sold}`, `pi_${sold}`, status, live]);
  await db.query(`INSERT INTO order_items (order_id, product_slug, product_name, config, quantity, unit_price_cents, preorder) VALUES ($1, $2, 'Hyphi Stem', $3, $4, 3000, $5)`, [o.id, slug, config, qty, preorder]);
  return { id: o.id, pi: `pi_${sold}` };
}
const approveAll = async () => { for (const p of printFiles()) for (const f of p.files) assert.equal((await call('print/files', { sha256: f.sha256, approved: true })).status, 200); };
const states = async () => (await call('print')).jobs.map(j => `${j.part}:${j.state}${j.hold ? `/${j.hold}` : ''}`).sort();
const helperFetch = (url, init) => helper(new Request(url, init), { db, env });
const fakeSlice = async (spec) => ({ data: Buffer.from(`sliced ${spec.file.name} ${spec.hex}`), sha256: hash(`sliced ${spec.file.name} ${spec.hex}`), seconds: 1200, grams: 4.5, layers: 41, warnings: [], slicer: 'BambuStudio test', box: {} });

test('paid orders become prints once; pre-orders, unpaid and other-mode orders do not', { skip }, async () => {
  await signIn();
  await order({ qty: 2 }); await order({ status: 'pending' }); await order({ live: true }); await order({ preorder: true }); await order({ slug: 'smart-sprout', config: {} });
  await Promise.all([printQueue(db), printQueue(db)].map(p => p.catch(e => assert.fail(e.message))));
  assert.deepEqual(await states(), ['case:held/test', 'case:held/test', 'flower:held/test', 'flower:held/test', 'none:held/no-file']);
  await approveAll();
  assert.deepEqual(await states(), ['case:queued', 'case:queued', 'flower:queued', 'flower:queued', 'none:held/no-file']);
  const first = printFiles()[0].files[0].sha256;
  await call('print/files', { sha256: first, approved: false });
  assert.deepEqual((await states()).filter(s => s.startsWith('flower')), ['flower:held/test', 'flower:held/test']);
  assert.equal((await call('print/files', { sha256: 'f'.repeat(64), approved: true })).status, 400);
});

test('a refund or an order packed from stock takes its prints off the list', { skip }, async () => {
  await signIn(); await approveAll();
  const a = await order(), b = await order();
  await call('print');
  await applyRefund(db, { payment_intent: a.pi, amount_refunded: 3000, amount_captured: 3000 });
  await markFulfilled(db, b.id);
  assert.deepEqual(await states(), ['case:cancelled', 'case:cancelled', 'flower:cancelled', 'flower:cancelled']);
});

test('the helper slices, a person prints, fails, retries and finishes', { skip }, async () => {
  await signIn(); await approveAll(); await order();
  for (const r of [{ color: 'white', name: 'White', material: 'PLA', grams: 100, slot: 2 }]) assert.equal((await call('print/filaments', r)).status, 200);
  const { key } = await call('print/key', {});
  const config = { site: SITE, key, out: dir() }, opts = { api: shopApi(config, helperFetch), slice: fakeSlice, say: () => {} };
  const ready = await pass(config, opts);
  assert.equal(ready.length, 2);
  assert.match(ready[0].label, /^\d{4} Flower sheet, White, Textured PEI plate$/);
  assert.equal((await call('summary')).print, 2);
  const id = ready[0].id, go = (what, body = {}) => call(`print/jobs/${id}/${what}`, body);
  const job = async () => (await call('print')).jobs.find(j => j.id === id);
  assert.equal((await go('done')).state, 'done');
  assert.equal((await call('print')).filaments[0].grams_left, 95.5);
  assert.equal((await go('again')).state, 'ready');
  assert.equal((await go('start')).state, 'printing');
  assert.equal((await go('cancel')).status, 409);
  assert.equal((await go('fail', { reason: 'Came off the plate' })).state, 'failed');
  assert.deepEqual([(await job()).error, (await job()).print_tries], ['Came off the plate', 1]);
  assert.equal((await call('print')).filaments[0].grams_left, 91);
  assert.equal((await go('again')).state, 'ready');
  assert.equal((await go('hold')).hold, 'manual');
  assert.equal((await job()).hold, 'manual');
  assert.equal((await go('release')).state, 'ready');
  // A file that went missing or was changed on the PC is made again.
  const name = readdirSync(config.out).find(f => f.startsWith('0001') || f.startsWith(String(id).padStart(4, '0')));
  writeFileSync(join(config.out, name), 'changed');
  assert.equal((await pass(config, opts)).length, 2);
  assert.match(readFileSync(join(config.out, name), 'utf8'), /^sliced/);
  await go('start'); await go('done');
  assert.equal((await pass(config, opts)).length, 1);
  assert.deepEqual(readdirSync(join(config.out, 'Finished')), [name]);
});

test('slicing that fails is tried twice, then waits for a person', { skip }, async () => {
  await signIn(); await call('print/test', { slug: STEM, part: 'case' });
  const { key } = await call('print/key', {});
  let tries = 0;
  const config = { site: SITE, key, out: dir() }, api = shopApi(config, helperFetch);
  const bad = async () => { tries++; throw new Error('"x.3mf" is not in the folder.'); };
  assert.deepEqual(await pass(config, { api, slice: bad, say: () => {} }), []);
  const [j] = (await call('print')).jobs;
  assert.deepEqual([tries, j.state, j.error, j.title], [2, 'failed', '"x.3mf" is not in the folder.', 'Case fit test']);
  await call(`print/jobs/${j.id}/again`, {});
  assert.equal((await pass(config, { api, slice: fakeSlice, say: () => {} })).length, 1);
  // A claim the PC never answered goes back in line.
  await call(`print/jobs/${j.id}/reslice`, {}); await api('next');
  assert.equal((await call('print')).jobs[0].state, 'slicing');
  await db.query(`UPDATE print_jobs SET claimed_at = now() - interval '1 hour'`);
  assert.equal((await call('print')).jobs[0].state, 'queued');
});

test('the helper key opens only the helper, holds no buyer details, and the old one stops', { skip }, async () => {
  await signIn(); await approveAll(); await order();
  assert.equal((await helperFetch(`${SITE}/api/print-helper/next`, { method: 'POST' })).status, 401);
  const old = (await call('print/key', {})).key, { key } = await call('print/key', {});
  const go = (k, path = 'next') => helperFetch(`${SITE}/api/print-helper/${path}`, { method: 'POST', headers: { authorization: `Bearer ${k}` }, body: '{}' });
  assert.equal((await go(old)).status, 401);
  const res = await go(key);
  assert.equal(res.status, 200);
  assert.doesNotMatch(await res.text(), /buyer@|cents|address/);
  assert.equal((await go(key, 'jobs/1/done')).status, 404);
  assert.equal((await go(key, 'jobs/1/sliced')).status, 400);
  const signedOut = cookie; cookie = null;
  assert.equal((await call('print')).status, 401);
  assert.equal((await call('print/key', {})).status, 401);
  cookie = signedOut;
  const stored = JSON.stringify(await db.query(`SELECT encode(token_hash, 'hex') AS h FROM print_helpers`));
  assert.ok(!stored.includes(key));
});

test('rolls: a slot holds one, bad input is refused, and a new recipe reaches waiting prints', { skip }, async () => {
  await signIn(); await approveAll();
  const save = (r) => call('print/filaments', { color: 'red', name: 'Red', material: 'PLA', grams: 50, slot: 1, ...r });
  await save({}); await save({ name: 'New red' });
  assert.deepEqual((await call('print')).filaments.map(f => [f.name, f.slot]), [['New red', 1], ['Red', null]]);
  for (const r of [{ grams: '' }, { grams: -1 }, { slot: 5 }, { color: 'plaid' }, { material: 'constructor' }]) assert.equal((await save(r)).status, 400, JSON.stringify(r));
  await order({ config: { color: 'pink', finish: 'glossy' } });
  assert.deepEqual(await states(), ['case:held/filament', 'flower:held/filament']);
  await call('print/filaments', { id: (await call('print')).filaments[1].id, remove: true });
  await db.query(`UPDATE print_jobs SET spec = jsonb_set(spec, '{process}', '"old"'), seconds = 1 WHERE part = 'flower'`);
  const { jobs } = await call('print');
  assert.equal(jobs.find(j => j.part === 'flower').seconds, 1320);
});

test('admin answers without the print tables', { skip }, async () => {
  await signIn();
  await db.query('DROP TABLE print_jobs');
  assert.equal((await call('summary')).print, 0);
});

test('file names are safe on Windows', () => {
  assert.equal(fileName({ id: 7, title: 'A/B: "c"', color: null, plate: null }, { colors: {}, plates: {} }), '0007 AB c.gcode.3mf');
});

test('the sample queue runs the same rules', async () => {
  const { default: sample } = await import('../admin/sample.js');
  const jobs = async () => (await sample('print')).jobs;
  const first = await jobs();
  assert.deepEqual([...new Set(first.map(j => j.hold ?? j.state))].sort(), ['filament', 'queued', 'ready', 'test']);
  const ready = first.find(j => j.state === 'ready');
  await sample(`print/jobs/${ready.id}/start`, {});
  await sample(`print/jobs/${ready.id}/fail`, { reason: 'Warped' });
  assert.deepEqual((await jobs()).filter(j => j.id === ready.id).map(j => [j.state, j.error, j.print_tries]), [['failed', 'Warped', 1]]);
  assert.equal((await sample('summary')).print, 1);
  await assert.rejects(sample(`print/jobs/${ready.id}/start`, {}), /moved on/);
  for (const p of (await sample('print')).parts) await sample('print/files', { sha256: p.files[0].sha256, approved: true });
  assert.ok(!(await jobs()).some(j => j.hold === 'test'));
});
