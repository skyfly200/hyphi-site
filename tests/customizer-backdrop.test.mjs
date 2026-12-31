// The slow picture behind the model (customizer/shared/backdrop.js), with a stand-in for the page and for WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PICTURES, fragment } from '../customizer/shared/backdrop-pictures.js';

let frames, listeners, store, draws, reduced, slow, canvas;
/** A page with one canvas. gl: "ok", "none" or "bad" (a shader that does not link). */
function page({ gl = 'ok', search = '', still = false, ms = 1, beside = null } = {}) {
  frames = []; listeners = {}; store ??= new Map(); draws = []; reduced = { matches: still, on: [], addEventListener(_, f) { this.on.push(f); }, removeEventListener() { this.on = []; } }; slow = ms;
  let now = 1000, given = {};
  const target = { addEventListener: (t, f) => (listeners[t] ??= []).push(f), removeEventListener: (t, f) => { listeners[t] = (listeners[t] ?? []).filter((x) => x !== f); } };
  const fake = () => new Proxy({}, { get: (_, k) => ({
    getProgramParameter: (_p, n) => (n === 'built' ? beside.built : gl !== 'bad'), getError: () => 0, getExtension: (n) => (/parallel/.test(n) && beside ? { COMPLETION_STATUS_KHR: 'built' } : null), getAttribLocation: () => 0, getUniformLocation: (_p, n) => n,
    uniform1f: (n, v) => { given[n] = v; }, uniform2f: (n, ...v) => { given[n] = v; }, uniform4f: (n, ...v) => { given[n] = v; },
    drawArrays: () => { draws.push({ ...given }); }, readPixels: () => { now += slow; },
  })[k] ?? (/^[A-Z_0-9]+$/.test(String(k)) ? k : () => ({})) });
  const siblings = [];
  canvas = { clientWidth: 390, clientHeight: 844, before: (v) => siblings.push(v) };
  Object.assign(globalThis, {
    document: { hidden: false, ...target, createElement: () => Object.assign({ style: {}, on: {}, setAttribute() {}, getContext: () => (gl === 'none' ? null : fake()), addEventListener(t, f) { this.on[t] = f; }, remove() { siblings.splice(siblings.indexOf(this), 1); } }) },
    ...target, location: { search }, matchMedia: () => reduced,
    requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame: () => { frames = []; },
    sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  });
  Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true, writable: true });
  return { siblings, run(seconds) { for (const end = now + seconds * 1000; now < end;) { now += 1000 / 60; const f = frames; frames = []; f.forEach((x) => x(now)); } }, pass: (s) => { now += s * 1000; } };
}
const { createBackdrop, pickBackdrop } = await import('../customizer/shared/backdrop.js');

test('a random picture for each page, never the same one twice in a row, and all six come up', () => {
  page(); store.clear();
  const seen = new Set();
  for (let i = 0, last = 0; i < 300; i++) { const id = pickBackdrop(''); assert.notEqual(id, last); assert.ok(PICTURES[id]); seen.add(last = id); }
  assert.deepEqual([...seen].sort((a, b) => a - b), [6, 7, 8, 9, 10, 11]);
});
test('the address can ask for one picture or for none', () => {
  page({ search: '?debug&backdrop=9' });
  assert.equal(createBackdrop({ canvas }).id, 9);
  const p = page({ search: '?backdrop=0' });
  assert.equal(createBackdrop({ canvas }).id, 0);
  assert.equal(p.siblings.length, 0);
  assert.ok(PICTURES[pickBackdrop('?backdrop=99')], 'an unknown number is a random one');
});
test('without WebGL2, with a shader that fails or after a lost context, the grey studio stays', () => {
  for (const gl of ['none', 'bad']) {
    const p = page({ gl }), b = createBackdrop({ canvas, id: 6 });
    assert.equal(b.id, 0); assert.equal(p.siblings.length, 0); b.light(false); p.run(1); assert.equal(frames.length, 0);
  }
  const p = page(), b = createBackdrop({ canvas, id: 6 });
  p.siblings[0].on.webglcontextlost();
  assert.equal(p.siblings.length, 0); b.light(false); b.layout(); p.run(0.2); assert.equal(frames.length, 0);
});
test('a browser that builds shaders beside the page is not kept waiting, and the picture comes when its shader is ready', async () => {
  const beside = { built: false }, p = page({ beside }), b = createBackdrop({ canvas, id: 7 });
  b.light(false); b.layout(); p.run(0.2);
  assert.equal(draws.length, 0); assert.equal(p.siblings.length, 1);
  beside.built = true; await new Promise((r) => setTimeout(r, 150)); p.run(0.2);
  assert.ok(draws.length > 0);
  for (const end of [() => page({ beside, gl: 'bad' })]) { const q = end(); createBackdrop({ canvas, id: 7 }); assert.equal(q.siblings.length, 0, 'a shader that fails: the studio stays'); }
});
test('it draws at most 20 times a second, and stands still in a hidden tab without a jump after it', () => {
  const p = page(); createBackdrop({ canvas, id: 11 });
  draws = []; p.run(5);
  assert.ok(draws.length >= 80 && draws.length <= 101, `${draws.length} in 5 seconds`);
  const before = draws.at(-1).uT;
  document.hidden = true; p.run(1); const n = draws.length; p.pass(600); assert.equal(frames.length, 0);
  document.hidden = false; listeners.visibilitychange.forEach((f) => f()); p.run(0.2);
  assert.ok(draws.length > n); assert.ok(draws[n].uT - before <= 0.2, 'time goes on from where it was');
});
test('with reduced motion there is one still picture, and the light still counts', () => {
  const p = page({ still: true }), b = createBackdrop({ canvas, id: 8 });
  draws = []; p.run(3); assert.equal(draws.length, 0); assert.ok(b.still);
  b.light(false); assert.equal(draws.length, 1); assert.equal(draws[0].uLit, 0); assert.equal(draws[0].uT, 0);
});
test('the room follows the light slowly', () => {
  const p = page(), b = createBackdrop({ canvas, id: 7 });
  p.run(0.2); assert.equal(draws.at(-1).uLit, 1);
  b.light(false); p.run(0.4); assert.ok(draws.at(-1).uLit > 0.2 && draws.at(-1).uLit < 0.9); p.run(1); assert.equal(draws.at(-1).uLit, 0);
  b.light(true); p.run(1.5); assert.equal(draws.at(-1).uLit, 1);
});
test('a slow graphics chip gets a coarser picture, then a still one; a large screen never gets more than 0.9 million pixels', () => {
  let p = page({ ms: 1 }); createBackdrop({ canvas, id: 6 }); assert.equal(p.siblings[0].width, 390);
  p = page({ ms: 30 }); const b = createBackdrop({ canvas, id: 6 }); assert.equal(p.siblings[0].width, 195); assert.ok(b.still);
  draws = []; p.run(2); assert.equal(draws.length, 0);
  p = page(); Object.assign(canvas, { clientWidth: 2560, clientHeight: 1440 }); createBackdrop({ canvas, id: 9 }); assert.ok(p.siblings[0].width * p.siblings[0].height < 905_000);
});
test('the hyperbolic sky slides round without a seam, and the shaders name no file', () => {
  const s = PICTURES[7].values, lap = 5.877 / 0.022;
  assert.ok(Math.abs(s(lap / 2 - 0.01).uSlide + s(lap / 2 + 0.01).uSlide) < 0.001);
  for (const id of Object.keys(PICTURES)) assert.match(fragment(id), /^#version 300 es[\s\S]*vec3 picture\(vec2 uv, vec2 p\)[\s\S]*void main\(\)/);
});
