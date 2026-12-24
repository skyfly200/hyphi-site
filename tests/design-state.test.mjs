// What a visitor finds on their next visit: products/designs.js and
// customizer/shared/design-state.js, run with a stand-in page.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const KEYS = { solid: 'solid', seed: 'seed', case: 'caseColour', mode: 'mode' };
const FULL = '#solid=icosa&seed=theirs&case=ember';
let disk, sent, events, note, reloads;

// Just enough page: localStorage, the address, history and one message element.
globalThis.History = class { replaceState(_, __, url) { location.hash = url.startsWith('#') ? url : ''; } };
globalThis.history = new History();
const element = () => ({ children: [], setAttribute() {}, append(...k) { this.children.push(...k); }, remove() { note = null; } });
globalThis.document = { createElement: element, getElementById: (id) => (id === 'design-note' ? note : { append: (n) => { note = n; } }) };
globalThis.window = globalThis;
globalThis.HyphiTrack = (name, p) => events.push([name, p]);
const { hashState } = await import('../customizer/shared/design-state.js');
const source = readFileSync(new URL('../products/designs.js', import.meta.url), 'utf8');

beforeEach(() => {
  disk = new Map(); sent = []; events = []; note = null; reloads = 0;
  globalThis.localStorage = { getItem: k => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) };
  globalThis.fetch = async (url, init) => { sent.push([url, JSON.parse(init.body)]); return {}; };
  vm.runInThisContext(source);
});

/** Open the page: read the address, settle (a new visitor gets a random seed), first write. */
function open(hash = '') {
  note = null;
  globalThis.location = { hash, pathname: '/customizer/smart-sprout/', reload: () => { reloads++; } };
  const state = { solid: 'dodeca', seed: '', caseColour: 'sage', mode: 'customize' };
  const h = hashState(state, KEYS, 'smart-sprout');
  h.read();
  if (!state.seed) state.seed = `random${Math.random()}`;
  h.write();
  return { state, set(k, v) { state[k] = v; h.write(); }, h };
}
const text = () => note?.children[0].textContent;
const press = () => note.children[1].onclick();

test('an unfinished design is there on the next visit', () => {
  const a = open();
  assert.equal(note, null);
  a.set('seed', 'moss'); a.set('solid', 'cube');
  const b = open();
  assert.deepEqual([b.state.seed, b.state.solid], ['moss', 'cube']);
  assert.match(text(), /still here/);
  assert.match(location.hash, /seed=moss/);
});

test('a new visitor keeps the seed they saw, without a message', () => {
  const { state: { seed } } = open();
  assert.equal(open().state.seed, seed);
  assert.equal(note, null);
});

test("someone else's link never overwrites your design", () => {
  open().set('seed', 'mine');
  const b = open(FULL);
  assert.equal(b.state.seed, 'theirs');
  assert.match(text(), /shared design/);
  assert.equal(HyphiDesigns.current('smart-sprout').settings.seed, 'mine');
  press();                                   // "Open mine"
  assert.equal(reloads, 1);
  assert.equal(open(location.hash).state.seed, 'mine');
  // Changing the shared one makes it yours; the old one is kept aside.
  open(FULL).set('caseColour', 'bone');
  assert.equal(note, null);
  assert.equal(HyphiDesigns.current('smart-sprout').settings.seed, 'theirs');
  assert.equal(HyphiDesigns.previous('smart-sprout').settings.seed, 'mine');
});

test('start fresh can be undone', () => {
  open().set('seed', 'mine');
  open(); press();                           // "Start fresh"
  const b = open(location.hash);
  assert.notEqual(b.state.seed, 'mine');
  assert.match(text(), /new design/);
  press();                                   // "Bring back my last one"
  assert.equal(open(location.hash).state.seed, 'mine');
});

test('reloading your own link is not a shared link; a part link keeps the rest', () => {
  open().set('seed', 'mine');
  open(location.hash);
  assert.match(text(), /still here/);
  const c = open('#solid=tetra');
  assert.deepEqual([c.state.solid, c.state.seed], ['tetra', 'mine']);
});

test('changes are counted after a pause, and the seed is never sent to analytics', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = open();
  for (const s of ['m', 'mo', 'my name']) a.set('seed', s);
  a.set('caseColour', 'bone'); a.set('mode', 'how');
  t.mock.timers.tick(1300);
  assert.deepEqual(events.map(([n, p]) => [n, p.option, p.choice]), [
    ['customizer_open', undefined, undefined], ['customizer_start', undefined, undefined],
    ['customizer_change', 'seed', 'typed'], ['customizer_change', 'case', 'bone']]);
  assert.doesNotMatch(JSON.stringify(events), /my name/);
});

test('copying the link sends the design to the shop; an empty seed box is "hyphi"', () => {
  const a = open();
  assert.equal(sent.length, 0);              // browsing alone sends nothing
  a.set('seed', ' ');
  a.h.shared();
  assert.deepEqual(sent, [['/api/designs', { slug: 'smart-sprout', settings: { solid: 'dodeca', seed: 'hyphi', case: 'sage' }, source: 'share' }]]);
});

test('broken or blocked storage never stops the page', () => {
  disk.set('hyphi-designs-v1', '{oops');
  assert.ok(open().state.seed);
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  open().set('seed', 'x');
});

// Short links: one "d" with the values in key order. Long links still open.
test('short links write d=1.<values> and read back, and old long links still open', async () => {
  const { encodeCompact, decodeCompact } = await import('../customizer/shared/design-state.js');
  const keys = ['seed', 'sp', 'size'], spec = { sp: { map: { voronoi: 'v' } }, size: { scale: 10 } };
  const d = encodeCompact({ seed: 'moss.garden ~x', sp: 'voronoi', size: '4.5' }, keys, spec);
  assert.equal(d, '1.moss%2Egarden%20%7Ex.v.45');
  assert.deepEqual(decodeCompact(d, keys, spec), { seed: 'moss.garden ~x', sp: 'voronoi', size: '4.5' });
  assert.equal(decodeCompact('2.a.b.c', keys, spec), null);
  assert.equal(decodeCompact('1.a.b', keys, spec), null);
  // a key added later: links from before it get its default
  assert.deepEqual(decodeCompact('1.a.v', keys, { ...spec, size: { default: '4' } }), { seed: 'a', sp: 'voronoi', size: '4' });

  globalThis.location = { hash: '#solid=icosa&seed=theirs&case=ember&mode=how', pathname: '/customizer/smart-sprout/', reload() {} };
  const state = { solid: 'dodeca', seed: '', caseColour: 'sage', mode: 'customize' };
  const h = hashState(state, KEYS, 'smart-sprout');
  h.useCompact({ case: { map: { ember: 'e' } } });
  h.read();
  assert.deepEqual([state.solid, state.seed, state.caseColour, state.mode], ['icosa', 'theirs', 'ember', 'how']);
  h.write();
  assert.equal(location.hash, '#d=1.icosa.theirs.e&m=w');
  const again = { solid: '', seed: '', caseColour: '', mode: '' };
  const h2 = hashState(again, KEYS, 'smart-sprout');
  h2.useCompact({ case: { map: { ember: 'e' } } });
  h2.read();
  assert.deepEqual([again.solid, again.seed, again.caseColour, again.mode], ['icosa', 'theirs', 'ember', 'how']);
});

test('a link from before a setting existed is still a whole design', () => {
  const page = (hash) => {
    globalThis.location = { hash, pathname: '/customizer/smart-sprout/', reload() {} };
    const state = { solid: 'dodeca', seed: '', caseColour: 'sage', look: '1', mode: 'customize' };
    const h = hashState(state, { solid: 'solid', seed: 'seed', case: 'caseColour', look: 'look', mode: 'mode' }, 'smart-sprout');
    h.useCompact({ look: { default: '1' } });
    h.read();
    return { state, h };
  };
  const mine = page('#solid=cube&seed=mine&case=sage&look=5');
  mine.h.write(); mine.state.caseColour = 'bone'; mine.h.write();
  assert.equal(HyphiDesigns.current('smart-sprout').settings.look, '5');
  for (const old of ['#d=1.icosa.theirs.ember&m=c', FULL]) {
    const { state, h } = page(old);
    assert.deepEqual([state.seed, state.look], ['theirs', '1']);       // not my look 5
    h.write();
    assert.equal(HyphiDesigns.current('smart-sprout').settings.seed, 'mine');
  }
});
