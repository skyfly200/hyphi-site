// The shared 3D stage: folding, clicks on the model, take apart, and turning without a drag. The stage runs without
// WebGL here, so this checks positions, colors and controls, not the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCustomizer, runWorker, tick, until } from './helpers/page.mjs';

let THREE;
const growing = async () => {
  const ask = await runWorker('customizer/web/worker.js');
  let line = Promise.resolve();
  return (w, m) => { line = line.then(async () => { for (const r of await ask(m)) w.onmessage({ data: r }); }); };
};
const grown = (p) => until(() => p.stage.parts.ornament.ready && p.$('busy').hidden, 'the bloom', 60000);
const size = (p) => { p.stage.scene.updateMatrixWorld(true); return new THREE.Box3().setFromObject(p.stage.parts.ornament.group).getSize(new THREE.Vector3()).toArray().map(v => Number(v.toFixed(2))); };
const pointer = (p, type, o = {}) => p.$('canvas').dispatchEvent({ type, pointerType: 'mouse', pointerId: 1, isPrimary: true, button: 0, buttons: 0, clientX: 0, clientY: 0, pageX: 0, pageY: 0, ...o });
/** Where on the screen the middle of a part is. */
function spot(p, id) {
  const { scene, camera, parts } = p.stage;
  scene.updateMatrixWorld(true); camera.updateMatrixWorld();
  const c = new THREE.Box3().setFromObject(parts[id].group).getCenter(new THREE.Vector3()).project(camera);
  return { clientX: ((c.x + 1) / 2) * 1300, clientY: ((1 - c.y) / 2) * 850 };
}

test('the bloom keeps its shape through flat and folded', async () => {
  const worker = await growing();
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker });
  THREE = p.stage.THREE;
  await grown(p);
  const folded = size(p);
  p.set('flat', true, 'change');
  const flat = size(p);
  assert.ok(Math.max(...flat) > 2 * Math.max(...folded), `flat ${flat}, folded ${folded}`);
  assert.ok(Math.min(...flat) < 10, 'the flat print is thin');
  p.set('flat', false, 'change');
  assert.deepEqual(size(p), folded);
  p.set('flat', true, 'change');
  assert.deepEqual(size(p), flat);
});

test('geometryOf leaves the mesh it is given alone', async () => {
  const { geometryOf } = await import('../customizer/shared/stage.js');
  const m = { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]) };
  const moved = geometryOf(m, new THREE.Matrix4().makeTranslation(5, 0, 0));
  assert.equal(moved.attributes.position.getX(0), 5);
  assert.deepEqual([...m.positions], [0, 0, 0, 1, 0, 0, 0, 1, 0]);
});

test('lights switched on the model stay as they were set when the pointer leaves', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() });
  await grown(p);
  const glass = () => [...p.stage.parts.ornament.materials].filter(m => m.userData.face != null).map(m => m.emissive.getHexString());
  const lit = glass(), at = spot(p, 'ornament');
  const visit = async () => {
    pointer(p, 'pointermove', at); await tick(20);
    assert.equal(p.$('canvas').style.cursor, 'pointer');
    pointer(p, 'pointerdown', at); pointer(p, 'pointerup', at); await tick(10);
    pointer(p, 'pointerleave', at); await tick(20);
  };
  await visit();
  assert.match(p.$('status-text').textContent, /Lights off/);
  assert.deepEqual([...new Set(glass())], ['000000']);
  await visit();
  assert.match(p.$('status-text').textContent, /Lights on/);
  assert.deepEqual(glass(), lit);
});

test('only a plain click works the model: no right click, drag back to the start, or pinch', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() });
  await grown(p);
  p.stage.controls.enabled = false;
  const at = spot(p, 'ornament'), on = () => p.$('power').checked;
  pointer(p, 'pointerdown', { ...at, button: 2 }); pointer(p, 'pointerup', { ...at, button: 2 });
  assert.equal(on(), true, 'right click');
  pointer(p, 'pointerdown', at); pointer(p, 'pointermove', { ...at, clientX: at.clientX + 200, buttons: 1 }); pointer(p, 'pointerup', at);
  assert.equal(on(), true, 'drag out and back');
  const touch = { ...at, pointerType: 'touch' }, second = { ...touch, pointerId: 2, isPrimary: false, clientX: 50 };
  pointer(p, 'pointerdown', touch); pointer(p, 'pointerdown', second); pointer(p, 'pointerup', second); pointer(p, 'pointerup', touch);
  assert.equal(on(), true, 'pinch');
  pointer(p, 'pointerdown', touch); pointer(p, 'pointercancel', touch); pointer(p, 'pointerup', touch);
  assert.equal(on(), true, 'cancelled');
  pointer(p, 'pointerdown', touch); pointer(p, 'pointerup', touch);
  assert.equal(on(), false, 'a tap still works after all that');
});

test('leaving Take apart puts the model together, and stops the play', async () => {
  const p = await openCustomizer('glowflora-clip');
  const apart = () => Object.values(p.stage.parts).some(x => x.group.position.distanceTo(x.home) > 0.01);
  p.doc.querySelector('[data-quick-range="explode"]').click();
  await tick(150);
  assert.ok(apart());
  p.doc.querySelector('[data-open="customize"]').click();
  await tick(700);
  assert.equal(apart(), false);
  assert.equal(p.$('explode').value, '0');
  assert.equal(p.$('step-title').textContent, 'Put together');
  // Escape goes back to the overview: the play stops there too
  p.$('panel-back').click();
  p.doc.querySelector('[data-open="how"]').click();
  p.$('step-play').click();
  assert.equal(p.$('step-play').textContent, 'Pause');
  p.win.dispatchEvent({ type: 'keydown', key: 'Escape', target: p.$('step-play') });
  await tick(5);
  assert.notEqual(p.$('step-play').textContent, 'Pause');
});

test('Back and Next stay focusable at the ends and do nothing there', async () => {
  const p = await openCustomizer('glowflora-clip');
  assert.equal(p.$('step-back').getAttribute('aria-disabled'), 'true');
  assert.equal(p.$('step-back').disabled, false);
  p.$('step-back').click();
  assert.equal(p.$('explode').value, '0');
  p.$('step-next').click();
  assert.equal(p.$('explode').value, '1');
  assert.equal(p.$('step-back').getAttribute('aria-disabled'), 'false');
});

test('buttons and keys turn and zoom the model, and keys only while it has the focus', async () => {
  const p = await openCustomizer('glowflora-clip');
  const { camera, controls } = p.stage;
  const view = () => { const d = camera.position.clone().sub(controls.target); return { far: d.length(), side: Math.atan2(d.y, d.x), up: d.z }; };
  const press = (label) => p.doc.querySelectorAll('.cz-turn button').find(b => b.getAttribute('aria-label') === label).click();
  const key = (k, o = {}) => p.win.dispatchEvent({ type: 'keydown', key: k, code: '', ...o });
  let was = view();
  press('Turn left');
  assert.ok(Math.abs(view().side - was.side - Math.PI / 8) < 1e-6 && Math.abs(view().far - was.far) < 1e-6);
  press('Turn right');
  assert.ok(Math.abs(view().side - was.side) < 1e-6);
  press('Zoom in');
  assert.ok(view().far < was.far);
  press('Zoom out');
  assert.ok(Math.abs(view().far - was.far) < 1e-6);
  document.activeElement = p.$('panel-back');
  key('ArrowLeft'); key('1', { code: 'Numpad1' });
  assert.ok(Math.abs(view().side - was.side) < 1e-6);
  p.$('canvas').focus();
  key('ArrowUp');
  assert.ok(view().up > was.up);
  for (let i = 0; i < 60; i++) key('+');
  assert.ok(view().far > 0);
  key('+', { ctrlKey: true });
  for (let i = 0; i < 200; i++) key('-');
  assert.ok(view().far < camera.far);
  for (let i = 0; i < 20; i++) key('ArrowUp');
  assert.ok(Number.isFinite(view().side) && Math.abs(view().up / view().far) < 1);
});

test('on a phone, taps on the sheet handle reach all three heights', async () => {
  const p = await openCustomizer('glowflora-clip');
  globalThis.innerWidth = 390;
  const has = (c) => p.$('stage').classList.contains(c);
  const seen = [];
  for (let i = 0; i < 3; i++) { p.$('sheet-toggle').click(); seen.push(['view', 'edit', 'max'].find(x => has(`layout-${x}`))); }
  assert.deepEqual(seen, ['max', 'view', 'edit']);
});

/** Points along the stem on the screen, with the screen direction across it. */
function stemOnScreen(p) {
  const { scene, camera, parts } = p.stage;
  scene.updateMatrixWorld(true); camera.updateMatrixWorld();
  const mesh = parts.stem.group.children[0], at = mesh.geometry.attributes.position, ring = 13, rows = at.count / ring, v = new THREE.Vector3();
  const mid = (i) => {
    const c = new THREE.Vector3();
    for (let k = 0; k < ring - 1; k++) c.add(v.fromBufferAttribute(at, i * ring + k));
    c.divideScalar(ring - 1).applyMatrix4(mesh.matrixWorld).project(camera);
    return { clientX: ((c.x + 1) / 2) * 1300, clientY: ((1 - c.y) / 2) * 850 };
  };
  return [0.15, 0.3, 0.45, 0.6].map((u) => mid(Math.round(u * (rows - 1))));
}
const tap = (p, at, o = {}) => { const e = { pointerType: 'touch', ...at, ...o }; pointer(p, 'pointerdown', e); pointer(p, 'pointerup', e); };
const stemShape = (p) => [...p.stage.parts.stem.group.children[0].geometry.attributes.position.array.slice(-30)].map(n => n.toFixed(2)).join();
const caseReady = (p) => until(() => p.stage.parts.front.ready && p.stage.parts.clip.ready && p.$('busy').hidden, 'the case', 20000);

test('a tap on or near the stem bends it from every pose, all the way round', async () => {
  const p = await openCustomizer('glowflora-clip');
  THREE = p.stage.THREE;
  await caseReady(p);
  p.stage.controls.enabled = false;
  const seen = [];
  for (let i = 0; i < 6; i++) {
    await tick(900);                                    // the view settles after a bend
    const before = stemShape(p);
    // beside the stem, as a finger lands, and at a different height each time
    const at = stemOnScreen(p)[i % 4];
    tap(p, { clientX: at.clientX + (i % 2 ? 18 : -18), clientY: at.clientY });
    assert.notEqual(stemShape(p), before, `tap ${i + 1} did not bend it`);
    seen.push(stemShape(p));
  }
  assert.equal(new Set(seen).size, 5);
  assert.equal(seen[5], seen[0], 'five taps go once round the bends');
});

test('the calyx bends with the stem in every pose and length', async () => {
  const p = await openCustomizer('glowflora-clip');
  THREE = p.stage.THREE;
  await caseReady(p);
  const bend = p.doc.querySelectorAll('.cz-spot-keys button').find(b => /Bend the stem/.test(b.textContent));
  for (const len of ['120', '40']) {
    p.set('len', len, 'input'); await tick(60);
    for (let i = 0; i < 5; i++) {
      bend.click(); await tick(20);
      const stem = p.stage.parts.stem.group.children[0].geometry, calyx = p.stage.parts.calyx.group.children[0].geometry.attributes.position;
      const { path } = stem.parameters, on = path.getSpacedPoints(600), v = new THREE.Vector3(), tip = path.getPoint(1), up = path.getTangent(1);
      let out = 0, inside = 9;
      for (let k = 0; k < calyx.count; k++) {
        v.fromBufferAttribute(calyx, k);
        if (v.clone().sub(tip).dot(up) > 0) continue;   // past the tip it is the flower's point
        const d = Math.min(...on.map(q => q.distanceTo(v)));
        out = Math.max(out, d); inside = Math.min(inside, d);
      }
      assert.ok(out < 2.4 && inside > 1.5, `length ${len}, bend ${i}: ${inside.toFixed(2)} to ${out.toFixed(2)} mm from the middle of the stem`);
    }
  }
});

test('a tap on the flower, on the case or close to it switches the light; one in empty space does nothing', async () => {
  const p = await openCustomizer('glowflora-clip');
  THREE = p.stage.THREE;
  await caseReady(p);
  p.stage.controls.enabled = false;
  const light = () => p.$('status-text').textContent;
  assert.equal(light(), 'Light on');
  tap(p, spot(p, 'front')); assert.equal(light(), 'Light off', 'the case');
  tap(p, spot(p, 'flower')); assert.equal(light(), 'Light on', 'the flower');
  const { scene, camera, parts } = p.stage, v = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  let left = null;
  parts.front.group.traverse(m => { const a = m.geometry?.attributes.position; for (let i = 0; a && i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).project(camera); const x = ((v.x + 1) / 2) * 1300, y = ((1 - v.y) / 2) * 850; if (!left || x < left.clientX) left = { clientX: x, clientY: y }; } });
  const shape = stemShape(p);
  tap(p, { ...left, clientX: left.clientX - 20 }); assert.equal(light(), 'Light off', 'just beside the case');
  tap(p, { clientX: 5, clientY: 5 }); assert.equal(light(), 'Light off', 'empty space');
  assert.equal(stemShape(p), shape);
});

test('the top of each customizer shows the short name, and the specs sit with the order', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [dir, name, slug] of [['glowflora-clip', 'Stem', 'glow-flora-clip'], ['glowflora-home', 'Planter', 'glow-flora-home'], ['smart-sprout', 'Sprout', 'smart-sprout']]) {
    const page = readFileSync(new URL(`../customizer/${dir}/index.html`, import.meta.url), 'utf8');
    assert.ok(page.includes(`aria-controls="product-menu"><span class="sr-only">Hyphi </span>${name}<`), dir);
    const order = page.slice(page.indexOf('id="sum-h"'), page.indexOf('</section>', page.indexOf('id="sum-h"')));
    assert.match(order, /<summary>Specs<\/summary>/);
    assert.ok(order.includes(`href="/products/${slug}/"`), 'a way back to the product page');
    assert.ok(!page.slice(0, page.indexOf('id="panel"')).includes('CR2032'));
  }
});
