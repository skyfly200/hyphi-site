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
import { allowed, combine, jobsFor, maxOnPlate, moves, printFiles, settleHolds, shareOf, testJob, tidyRuns } from '../print/plan.mjs';
import { planWork, printBatches } from '../print/batch.mjs';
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
import { partsOf3mf, stl, writePlate } from '../print/helper/plate.mjs';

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
      assert.ok(jobs.every(j => j.part !== 'none' && COLORS[j.color] && (j.accent === null || COLORS[j.accent]) && PLATES[j.plate] && /^[0-9a-f]{64}$/.test(j.spec.file.sha256)), JSON.stringify(choices));
    }
  }
});

test('the finish picks the plate, and an unknown choice waits instead of guessing', () => {
  const flower = (finish) => jobsFor({ slug: STEM, name: 'Hyphi Stem', choices: { color: 'red', finish } })[0];
  assert.deepEqual(['textured', 'glossy', 'holo-shards', 'holo-stars', 'holo-swirl', 'holo-waves', 'holographic'].map(f => flower(f).plate), ['textured', 'smooth', 'holo-shards', 'holo-stars', 'holo-swirl', 'holo-waves', 'holographic']);
  assert.equal(flower('glossy').spec.bedType, 'High Temp Plate');
  for (const choices of [{ color: 'red', finish: 'velvet' }, { finish: 'glossy' }, { color: 'constructor' }]) assert.equal(jobsFor({ slug: STEM, name: 'S', choices })[0].part, 'none');
  assert.equal(jobsFor({ slug: STEM, name: 'S', choices: { color: 'red', finish: 'glossy', topper: 'morel' } })[0].part, 'none');
  assert.equal(jobsFor({ slug: 'smart-sprout', name: 'Hyphi Sprout' })[0].part, 'none');
  assert.equal(testJob(STEM, 'case').title, 'Case fit test');
  assert.equal(testJob(STEM, 'case', true).title, 'Case');
  assert.equal(testJob(STEM, 'nope'), null);
});

test('the case color sets one or two filaments', () => {
  const box = (c) => jobsFor({ slug: STEM, name: 'S', choices: { color: 'red', finish: 'glossy', ...(c && { case: c }) } })[1];
  assert.deepEqual([undefined, 'white', 'black-purple', 'black-white', 'gray-white'].map(c => [box(c).color, box(c).accent]),
    [['white', 'black'], ['white', 'black'], ['black', 'purple'], ['black', 'white'], ['gray', 'white']]);
  assert.deepEqual(['white-purple', 'purple-white', 'white-mystic'].map(c => [box(c).color, box(c).accent]), [['white', 'purple'], ['purple', 'white'], ['white', 'mystic']]);
  assert.deepEqual(box('black-purple').spec.accent, { hex: COLORS.purple.hex, parts: ['Logo', 'HYPHI'] });
  assert.equal(jobsFor({ slug: STEM, name: 'S', choices: { color: 'red', finish: 'glossy', case: 'plaid' } })[0].part, 'none');
  assert.equal(testJob(STEM, 'case').accent, null);
});

/** Print jobs as the database returns them. */
const rowsOf = (list) => list.map((c, n) => ({ id: n + 1, order_item_id: n + 1, order_id: n + 1, piece: 1, product_slug: STEM, run: null, priority: 0, state: 'queued', hold: null, sliced: null, ...jobsFor({ slug: STEM, name: 'Hyphi Stem', choices: { color: 'white', finish: 'textured', ...c } })[c.part === 'flower' ? 0 : 1], ...c.more }));

const PLAIN = { more: { accent: null } };          // a case in one color, as the shop had until Dec 27

test('pieces share a plate only when they fit and match, and the time is shared', () => {
  const white = rowsOf(Array(9).fill(PLAIN)), put = (jobs, changes) => { for (const c of changes) Object.assign(jobs.find(j => j.id === c.id), c); return jobs; };
  assert.throws(() => combine(white, [1, 2, 3, 4, 5, 6, 7, 8, 9]), /8 fit on one plate/);
  assert.throws(() => combine(rowsOf([{}, { case: 'gray-white' }]), [1, 2]), /same colors/);
  assert.throws(() => combine(rowsOf([{ part: 'flower' }, { part: 'flower' }]), [1, 2]), /same part/);   // one lily fills the plate
  assert.throws(() => combine(white, [1, 99]), /at least two/);
  assert.throws(() => combine(white, [1, 1]), /at least two/);
  const two = rowsOf(Array(8).fill({ case: 'black-purple' }));
  assert.deepEqual([maxOnPlate(two[0]), maxOnPlate(white[0])], [7, 8]);
  const eight = shareOf(white[0], 8);
  assert.ok(Math.abs(eight.seconds * 8 - 5930) < 30 && Math.abs(eight.grams * 8 - 41.67) < 0.2);        // what Bambu Studio gave
  assert.ok(Math.abs(shareOf(two[0], 7).seconds * 7 - 6173) < 60 && Math.abs(shareOf(two[0], 7).grams * 7 - 37.6) < 0.5);
  put(white, combine(white, [2, 3, 4]));
  assert.deepEqual(white.slice(0, 5).map(j => j.run), [null, 2, 2, 2, null]);
  assert.deepEqual(tidyRuns(white), []);
  // One of them goes on hold: it leaves, and the two others are sliced again as a smaller plate.
  Object.assign(white[1], { state: 'held', hold: 'manual' });
  put(white, tidyRuns(white));
  assert.deepEqual(white.slice(0, 5).map(j => [j.run, j.state]), [[null, 'queued'], [null, 'held'], [3, 'queued'], [3, 'queued'], [null, 'queued']]);
  // On the printer nothing is taken apart; one bad piece fails alone.
  for (const j of white.slice(2, 4)) j.state = 'printing';
  assert.deepEqual(tidyRuns(white), []);
  assert.deepEqual(moves(white, 3, 'fail', { pieces: [4] }).map(m => [m.id, m.to, m.failed, m.leave]), [[3, 'done', false, true], [4, 'failed', true, true]]);
  assert.deepEqual(moves(white, 4, 'fail').map(m => m.to), ['failed', 'failed']);
  assert.equal(moves(white, 4, 'hold'), null);
});

test('two colors take filament from two rolls', () => {
  const jobs = rowsOf([{ case: 'black-purple' }]), roll = (color, grams_left) => ({ color, material: 'PLA', grams_left, slot: null });
  const hold = (filaments) => settleHolds(jobs, { approved: new Set([jobs[0].spec.file.sha256]), filaments })[0]?.hold;
  assert.equal(hold([roll('black', 100)]), 'filament');
  assert.equal(hold([roll('black', 5), roll('purple', 100)]), 'filament');
  assert.equal(hold([roll('black', 6), roll('purple', 1)]), undefined);
});

test('batches: fewest changes first, and steps wait for what they need', () => {
  const f = { part: 'flower' }, jobs = rowsOf([{ ...f, finish: 'glossy' }, f, { case: 'black-purple' }, PLAIN, PLAIN, PLAIN]);
  const got = printBatches(jobs, [{ color: 'white', grams_left: 500, slot: 2 }]);
  // The oldest order needs the smooth plate. Then the textured plate: white is loaded, black and purple are not.
  assert.deepEqual(got.map(g => [g.title, g.plate, g.color, g.now.length, g.change, g.load.join()]), [
    ['Flower sheet', 'smooth', 'white', 1, 'smooth', ''], ['Case', 'textured', 'white', 3, 'textured', ''], ['Flower sheet', 'textured', 'white', 1, null, ''], ['Case', 'textured', 'black', 1, null, 'black,purple']]);
  assert.equal(got[1].saves.plates, 2);
  assert.ok(got[1].saves.seconds > 900 && !got[1].exact);
  const item = (id, choices) => ({ id, order_id: id, slug: STEM, name: 'Hyphi Stem', quantity: 2, choices: { color: 'white', topper: 'lily', light: 'double', ...choices } });
  const facts = { jobs: [], filaments: [], items: [item(1), item(2, { case: 'gray-white' })], printed: [{ item: 1, piece: 1, part: 'flower' }], done: [], times: { 'stem-fold': 5 }, orders: [{ id: 1, status: 'paid' }, { id: 2, status: 'paid' }, { id: 3, status: 'fulfilled' }] };
  const step = (p, id) => p.hand.filter(b => b.step === id).map(b => [b.now.length, b.later.length, b.seconds]);
  let p = planWork(facts);
  assert.deepEqual(step(p, 'stem-fold'), [[1, 3, 300]]);
  assert.deepEqual(step(p, 'stem-solder'), [[4, 0, null]]);                       // not timed: no made-up time
  assert.deepEqual(step(p, 'stem-case'), [[0, 2, null], [0, 2, null]]);            // white and gray are two batches
  assert.deepEqual(p.ship.map(s => [s.kind, s.orders]), [['label', [3]]]);
  for (const id of ['stem-fold', 'stem-solder', 'stem-shrink', 'stem-case']) for (const piece of [1, 2]) facts.done.push({ item: 1, piece, step: id });
  p = planWork(facts);
  assert.deepEqual(p.ship.map(s => [s.kind, s.orders]), [['label', [3]], ['pack', [1]]]);
  assert.deepEqual(p.next.map(n => n.row.split('-')[0]), ['label', 'pack', 'stem']);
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

const MODEL = `<model><resources><object id="1" name="Front"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>
<object id="2" name="Logo"><mesh><vertices><vertex x="5" y="5" z="0"/><vertex x="6" y="5" z="0"/><vertex x="5" y="6" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>
<object id="3" name="Cover"><components><component objectid="1"/><component objectid="2"/></components></object></resources><build><item objectid="3" transform="1 0 0 0 1 0 0 0 1 60 85 0"/><item objectid="1"/></build></model>`;
const threeMf = (xml) => writeZip(new Map([['3D/3dmodel.model', makeEntry('3D/3dmodel.model', xml)]]));

test('a plate list keeps the parts of one thing together and gives the logo the second filament', () => {
  const d = dir(), path = join(d, 'case.3mf');
  writeFileSync(path, threeMf(MODEL));
  const { list, objects } = writePlate(d, [{ path, count: 2 }], ['Logo']);
  const parts = JSON.parse(readFileSync(list, 'utf8')).plates[0].objects;
  assert.equal(objects, 4);
  assert.deepEqual(parts.map(p => [p.count, p.filaments, p.assemble_index]), [[2, [1], [1, 2]], [2, [2], [1, 2]], [2, [1], undefined]]);
  const logo = readFileSync(parts[1].path);
  assert.deepEqual([logo.length, logo.readUInt32LE(80), logo.readFloatLE(96)], [134, 1, 5]);
  assert.throws(() => writePlate(d, [{ path, count: 1 }], ['Name']), /no part named Name/);
  assert.throws(() => partsOf3mf(threeMf(MODEL.replace('1 0 0 0 1 0 0 0 1 60', '0 1 0 -1 0 0 0 0 1 60'))), /turned or scaled/);
  assert.throws(() => partsOf3mf(threeMf(MODEL.replace('v3="2"', 'v3="9"'))), /damaged/);
  assert.equal(stl([]).length, 84);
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
  for (const r of [{ color: 'white', name: 'White', material: 'PLA', grams: 100, slot: 2 }, { color: 'black', name: 'Black', material: 'PLA', grams: 100, slot: 3 }]) assert.equal((await call('print/filaments', r)).status, 200);
  const { key } = await call('print/key', {});
  const config = { site: SITE, key, out: dir() }, opts = { api: shopApi(config, helperFetch), slice: fakeSlice, say: () => {} };
  const ready = await pass(config, opts);
  assert.equal(ready.length, 2);
  assert.match(ready[0].label, /^\d{4} Flower sheet, White, Textured PEI plate$/);
  assert.equal((await call('summary')).print, 2);
  const id = ready[0].id, go = (what, body = {}) => call(`print/jobs/${id}/${what}`, body);
  const job = async () => (await call('print')).jobs.find(j => j.id === id);
  assert.equal((await go('done')).state, 'done');
  assert.equal((await call('print')).filaments.find(f => f.color === 'white').grams_left, 95.5);
  assert.equal((await go('again')).state, 'ready');
  assert.equal((await go('start')).state, 'printing');
  assert.equal((await go('cancel')).status, 409);
  assert.equal((await go('fail', { reason: 'Came off the plate' })).state, 'failed');
  assert.deepEqual([(await job()).error, (await job()).print_tries], ['Came off the plate', 1]);
  assert.equal((await call('print')).filaments.find(f => f.color === 'white').grams_left, 91);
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

test('several cases on one plate: one file, one start, one bad piece', { skip }, async () => {
  await signIn(); await approveAll();
  await order({ qty: 3, config: { color: 'white', finish: 'textured', case: 'black-purple' } }); const other = await order({ config: { color: 'white', finish: 'textured', case: 'black-purple' } });
  for (const [color, slot] of [['white', 1], ['black', 2], ['purple', 3]]) await call('print/filaments', { color, name: color, material: 'PLA', grams: 100, slot });
  const cases = async () => (await call('print')).jobs.filter(j => j.part === 'case');
  const ids = (await cases()).map(j => j.id);
  assert.equal((await call('print/plate', { ids: ids.slice(0, 1) })).status, 409);
  assert.equal((await call('print/plate', {})).status, 400);
  assert.equal((await call('print/plate', { ids })).status, 200);
  const { key } = await call('print/key', {}), config = { site: SITE, key, out: dir() }, specs = [];
  const slice = async (spec) => { specs.push(spec); return { ...(await fakeSlice(spec)), ...(spec.parts && { seconds: 4000, grams: 24, accentGrams: 1.2 }) }; };
  const opts = { api: shopApi(config, helperFetch), slice, say: () => {} };
  let ready = await pass(config, opts);
  const plate = specs.find(s => s.parts);
  assert.deepEqual([specs.length, plate.parts.map(p => p.count), plate.accent.parts], [5, [4], ['Logo', 'HYPHI']]);
  assert.match(ready.find(r => r.count > 1).label, /^\d{4} Case x4, Black and Purple, Textured PEI plate$/);
  assert.equal(ready.find(r => r.count > 1).seconds, 4000);
  assert.deepEqual((await cases()).map(j => [j.state, j.seconds, j.grams, j.accent_grams]), ids.map(() => ['ready', 1000, 6, 0.3]));
  assert.equal((await call('summary')).print, 5);
  // A refund takes its piece off the plate, and the PC slices the rest again.
  await applyRefund(db, { payment_intent: other.pi, amount_refunded: 3000, amount_captured: 3000 });
  assert.deepEqual((await cases()).map(j => [j.state, j.run]).sort(), [['cancelled', null], ...Array(3).fill(['queued', ids[0]])].sort());
  specs.length = 0;
  ready = await pass(config, opts);
  assert.deepEqual(specs.map(s => s.parts?.[0].count), [3]);
  // One press starts all three. One comes out bad: two are done, one waits to be printed again.
  await call(`print/jobs/${ids[1]}/start`, {});
  assert.deepEqual((await cases()).filter(j => j.state === 'printing').length, 3);
  await call(`print/jobs/${ids[0]}/fail`, { pieces: [ids[2]], reason: 'Stringy' });
  assert.deepEqual((await cases()).filter(j => ids.slice(0, 3).includes(j.id)).sort((a, b) => a.id - b.id).map(j => [j.state, j.run, j.error, j.print_tries]), [['done', null, null, 0], ['done', null, null, 0], ['failed', null, 'Stringy', 1]]);
  const left = Object.fromEntries((await call('print')).filaments.map(f => [f.color, f.grams_left]));
  assert.deepEqual([left.black, left.purple, left.white], [77.2, 98.8, 100]);
  assert.equal((await call(`print/jobs/${ids[2]}/again`, {})).state, 'queued');
});

test('hand work: steps and times are written down once and can be taken back', { skip }, async () => {
  await signIn(); await approveAll();
  const o = await order({ qty: 2 });
  let work = await call('work');
  assert.equal(work.status, 200);
  const item = work.items[0].id, mark = (more) => call('work/steps', { step: 'stem-solder', pieces: [{ item, piece: 1 }, { item, piece: 2 }], ...more });
  assert.deepEqual([work.items.length, work.items[0].order_id, work.items[0].choices.color, work.orders.map(x => x.id)], [1, o.id, 'white', [o.id]]);
  assert.equal((await mark()).changed, 2);
  assert.equal((await mark()).changed, 0);
  assert.equal((await mark({ pieces: [{ item, piece: 3 }] })).changed, 0);        // there is no third piece
  assert.equal((await mark({ done: false, pieces: [{ item, piece: 2 }] })).changed, 1);
  for (const bad of [{ step: 'dance' }, { pieces: [] }, { pieces: [{ item: 'x', piece: 1 }] }]) assert.equal((await mark(bad)).status, 400);
  await call('work/times', { step: 'stem-solder', minutes: '7.5' });
  for (const minutes of [0, -1, 9999, 'long']) assert.equal((await call('work/times', { step: 'stem-solder', minutes })).status, 400);
  await db.query(`UPDATE print_jobs SET state = 'done', hold = NULL WHERE part = 'flower' AND piece = 1`);
  work = await call('work');
  assert.deepEqual([work.done, work.times, work.printed], [[{ item, piece: 1, step: 'stem-solder' }], { 'stem-solder': 7.5 }, [{ item, piece: 1, part: 'flower' }]]);
  await call('work/times', { step: 'stem-solder', minutes: '' });
  assert.deepEqual((await call('work')).times, {});
  await markFulfilled(db, o.id);
  work = await call('work');
  assert.deepEqual([work.items, work.orders.map(x => x.status)], [[], ['fulfilled']]);
  cookie = null;
  assert.equal((await call('work')).status, 401);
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
  assert.deepEqual([...new Set(first.map(j => j.hold ?? j.state))].sort(), ['done', 'filament', 'queued', 'ready']);
  const ready = first.find(j => j.state === 'ready');
  await sample(`print/jobs/${ready.id}/start`, {});
  await sample(`print/jobs/${ready.id}/fail`, { reason: 'Warped' });
  assert.deepEqual((await jobs()).filter(j => j.id === ready.id).map(j => [j.state, j.error, j.print_tries]), [['failed', 'Warped', 1]]);
  assert.equal((await sample('summary')).print, 2);
  await assert.rejects(sample(`print/jobs/${ready.id}/start`, {}), /moved on/);
  for (const p of (await sample('print')).parts) await sample('print/files', { sha256: p.files[0].sha256, approved: true });
  assert.ok(!(await jobs()).some(j => j.hold === 'test'));
});

test('the shop can not send the helper a setting that runs a program', async () => {
  const { fullPreset } = await import('../print/helper/profiles.mjs');
  for (const k of ['post_process', 'machine_start_gcode', 'layer_change_gcode']) assert.throws(() => fullPreset('/nowhere', 'process', 'x', { [k]: 'calc' }), /may not change/);
  const { fileName } = await import('../print/helper/run.mjs');
  assert.ok(!/[\\/]/.test(fileName({ id: '../../x', title: 'Flower', color: 'c', plate: 'p' }, { colors: {}, plates: {} })));
});
