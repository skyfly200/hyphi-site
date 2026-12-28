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
