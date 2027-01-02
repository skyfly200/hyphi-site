// The shared 3D stage: clicks on the model, take apart, the bar, what the view shows, and turning without a drag. The stage runs without
// WebGL here, so this checks positions, colors and controls, not the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { openCustomizer, openPage, runWorker, tick, until } from './helpers/page.mjs';

let THREE;
const growing = async () => {
  const ask = await runWorker('customizer/smart-sprout/worker.js');
  let line = Promise.resolve();
  return (w, m) => { line = line.then(async () => { for (const r of await ask(m)) w.onmessage({ data: r }); }); };
};
const patterns = async () => { const ask = await runWorker('customizer/glowflora-home/pattern-worker.js'); let line = Promise.resolve(); return (w, m) => { line = line.then(async () => { for (const r of await ask(m)) w.onmessage({ data: r }); }); }; };
/** what draws the patterns of a page, with the settings to open it */
const drawn = async (name, hash) => ({ hash, worker: name === 'smart-sprout' ? await growing() : name === 'glowflora-home' ? await patterns() : undefined });
const grown = (p) => until(() => p.stage.parts.ornament.ready && p.$('busy').hidden, 'the bloom', 60000);
const pointer = (p, type, o = {}) => p.$('canvas').dispatchEvent({ type, pointerType: 'mouse', pointerId: 1, isPrimary: true, button: 0, buttons: 0, clientX: 0, clientY: 0, pageX: 0, pageY: 0, ...o });
/** Where on the screen the middle of a part is. */
function spot(p, id) {
  const { scene, camera, parts } = p.stage;
  scene.updateMatrixWorld(true); camera.updateMatrixWorld();
  const c = new THREE.Box3().setFromObject(parts[id].group).getCenter(new THREE.Vector3()).project(camera);
  return { clientX: ((c.x + 1) / 2) * 1300, clientY: ((1 - c.y) / 2) * 850 };
}

test('geometryOf leaves the mesh it is given alone', async () => {
  THREE = (await openCustomizer('smart-sprout')).stage.THREE;
  const { geometryOf } = await import('../customizer/shared/stage.js');
  const m = { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]) };
  const moved = geometryOf(m, new THREE.Matrix4().makeTranslation(5, 0, 0));
  assert.equal(moved.attributes.position.getX(0), 5);
  assert.deepEqual([...m.positions], [0, 0, 0, 1, 0, 0, 0, 1, 0]);
});

test('lights switched on the model stay as they were set when the pointer leaves', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() });
  THREE = p.stage.THREE;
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
  assert.match(p.$('status').textContent, /Lights off/);
  assert.deepEqual([...new Set(glass())], ['000000']);
  await visit();
  assert.match(p.$('status').textContent, /Lights on/);
  assert.deepEqual(glass(), lit);
});

test('only a plain click works the model: no right click, drag back to the start, or pinch', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() });
  THREE = p.stage.THREE;
  await grown(p);
  p.stage.controls.enabled = false;
  const at = spot(p, 'ornament'), on = () => p.$('status').textContent === 'Lights on';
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

/** the joint of the Sprout: the mesh that ends level with what stands on the stem */
const joint = (p) => p.stage.parts.joint.group.children[0];
const jointBox = (p) => { const g = joint(p).geometry; g.computeBoundingBox(); return g.boundingBox.clone().applyMatrix4(joint(p).matrixWorld); };
const wholeStem = (p) => { const box = new p.stage.THREE.Box3(); for (const id of ['stem', 'joint', 'collar']) box.expandByObject(p.stage.parts[id].group); return box; };
test('the Sprout has its 30 mm stem, and an ornament of 32 mm that stands with one corner in the cup', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() }), T = p.stage.THREE, v = new T.Vector3();
  await grown(p); await until(() => p.stage.parts.stem.ready, 'the stem', 20000);
  const { ornament, stem, shell, base, usb, board } = p.stage.parts;
  for (const [solid, across] of [['dodeca', 32], ['tetra', 36]]) {
    if (p.$('solid').value !== solid) { ornament.ready = false; p.set('solid', solid); await until(() => ornament.ready && p.$('busy').hidden, solid, 60000); }
    p.stage.scene.updateMatrixWorld(true);
    // the ornament fits in a ball round its middle; for the one with 4 sides, the ball is wider than its longest edge
    const all = []; ornament.group.traverse(m => { const at = m.isMesh && m.name !== 'edges' && m.geometry.attributes.position; for (let i = 0; at && i < at.count; i++) all.push(v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).clone()); });
    const box = new T.Box3().setFromPoints(all), cup = jointBox(p), ball = solid === 'tetra' ? across / Math.sqrt(8 / 3) : across / 2;
    const middle = ornament.group.children[0].getWorldPosition(new T.Vector3()), far = all.reduce((most, q) => Math.max(most, q.distanceTo(middle)), 0);
    assert.ok(Math.abs(far - ball) < 0.3, `${solid}: ${(2 * far).toFixed(1)} mm`);
    const into = cup.max.z - box.min.z;
    assert.ok(into > 0 && into < 8, `${solid}: ${into.toFixed(1)} mm into the cup`);
    const whole = wholeStem(p);
    assert.ok(whole.max.z - whole.min.z > 35 && whole.max.z - whole.min.z < 55, `the stem is ${(whole.max.z - whole.min.z).toFixed(1)} mm with both ends`);
  }
  // the lily: one light, about as wide as the ornaments, with its closed point in the cup
  ornament.ready = false; p.set('solid', 'lily'); await until(() => ornament.ready && p.$('busy').hidden, 'the lily', 60000);
  p.stage.scene.updateMatrixWorld(true);
  const lily = new T.Box3(); ornament.group.traverse(m => { if (m.isMesh) lily.expandByObject(m, true); });
  const size = lily.getSize(new T.Vector3()), into = jointBox(p).max.z - lily.min.z;
  assert.ok(size.x > 28 && size.x < 45 && size.z > 28 && size.z < 40, `the lily is ${size.x.toFixed(1)} mm wide and ${size.z.toFixed(1)} mm high`);
  assert.ok(into > 5 && into < 10, `the joint goes ${into.toFixed(1)} mm up round the lily`);
  assert.deepEqual(ways(p), ['Solid', 'See-through', 'Wireframe'], 'the lily has no folded board to cut to');
  assert.deepEqual(p.errors, []);
});

test('on the Sprout, the stem goes over into the lily or the ornament with no step and no gap, for every stem design', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=lily&seed=moss', worker: await growing() }), T = p.stage.THREE, { ornament, stem } = p.stage.parts;
  await grown(p); await until(() => stem.ready, 'the stem', 20000);
  const ray = new T.Raycaster(), n = new T.Vector3(), at = new T.Vector3(), shown = (g) => { const all = []; g.traverseVisible(m => { if (m.isMesh) { m.material.side = T.DoubleSide; all.push(m); } }); return all; };
  const designs = p.$('design').options.map(o => o.value);
  assert.deepEqual(p.$('design').options.map(o => o.textContent), ['Leaves', 'Diamond', 'Flowing ribs', 'Plain'], 'no heat shrink and no nylon on the Sprout');
  for (const solid of ['lily', 'dodeca', 'tetra']) {
    if (p.$('solid').value !== solid) { ornament.ready = false; p.set('solid', solid); await until(() => ornament.ready && p.$('busy').hidden, solid, 60000); }
    for (const design of designs) {
      const had = joint(p).geometry;
      if (p.$('design').value !== design) { p.set('design', design); await until(() => joint(p).geometry !== had, design, 20000); }
      p.stage.scene.updateMatrixWorld(true);
      const what = `${solid} on ${design}`, mesh = joint(p), { rings, turns } = mesh.geometry.userData, spot = mesh.geometry.attributes.position, top = shown(ornament.group), body = [...shown(stem.group), ...shown(p.stage.parts.collar.group)];
      const gaps = [], steps = [];
      for (let i = 0; i < turns; i += 5) {
        const a = (i / turns) * Math.PI * 2, out = n.set(Math.cos(a), Math.sin(a), 0).clone();
        // its lower edge is in the stem, or level with it
        const low = i * rings, r = Math.hypot(spot.getX(low), spot.getY(low));
        ray.set(mesh.localToWorld(at.set(0, 0, spot.getZ(low) + 0.02)).clone().addScaledVector(out, 8), out.clone().negate());
        const stemAt = 8 - ray.intersectObjects(body)[0].distance;
        steps.push(r - stemAt);
        // it only gets wider on the way up, bit by bit
        for (let j = 1; j < rings; j++) { const wide = Math.hypot(spot.getX(low + j), spot.getY(low + j)) - Math.hypot(spot.getX(low + j - 1), spot.getY(low + j - 1)); assert.ok(wide > -0.06 && wide < 0.6, `${what}: ${wide.toFixed(2)} mm wider at ${j}, side ${i}`); }
        // its upper edge touches what stands on it
        const rim = low + rings - 1, slope = at.fromBufferAttribute(mesh.geometry.attributes.normal, rim).transformDirection(mesh.matrixWorld).clone();
        ray.set(mesh.localToWorld(at.fromBufferAttribute(spot, rim)).clone().addScaledVector(slope, 1), slope.negate());
        const gap = ray.intersectObjects(top).map(h => h.distance - 1).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
        gaps.push(Math.abs(gap ?? 9));
      }
      // the seam of the stem and the folds of its design are grooves, and it goes over those
      steps.sort((x, y) => x - y);
      assert.ok(steps[Math.floor(steps.length * 0.6)] < 0.12, `${what}: ${steps.map(g => g.toFixed(2))} mm off the stem`);
      // the fold between two petals of the lily is a groove, so a few places are further from it. The joint also lies over the sharp edges of the folds
      gaps.sort((x, y) => x - y);
      assert.ok(gaps[Math.floor(gaps.length * 0.75)] < (solid === 'lily' ? 0.26 : 0.2), `${what}: ${gaps.map(g => g.toFixed(2))}`);
    }
  }
  assert.deepEqual(p.errors, []);
});

test('Cut open cuts the Sprout and its case open and shows the boards, the wires and the battery', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() }), { ornament, stem, joint: end, collar, shell, button, base, usb, board, battery, flex, wires } = p.stage.parts;
  await grown(p); await until(() => stem.ready, 'the stem', 20000); await tick(600);
  const cutParts = [ornament, stem, end, collar, shell, button, base, usb], cut = () => cutParts.flatMap(x => [...x.materials]).filter(m => m.clippingPlanes).length, all = () => cutParts.reduce((n, x) => n + x.materials.size, 0), inside = () => [flex, wires, board, battery].map(x => x.group.visible);
  assert.deepEqual(inside(), [false, false, false, false], 'nobody sees what is inside before it is open');
  const at = () => [...p.stage.camera.position.toArray(), ...p.stage.controls.target.toArray()].map(v => v.toFixed(1)).join(), was = at(), link = location.hash;
  assert.equal(cut(), 0);
  p.$('explore').click(); viewAs(p, 'Cut open'); await until(() => cut() && p.$('busy').hidden, 'the inside', 20000); await tick(900);
  assert.deepEqual([cut(), inside(), board.ready, at()], [all(), [true, true, true, true], true, was]);
  // the LED board, its small parts, 12 LEDs and two wires; each LED has the color of its window
  const leds = flex.group.children[0].children.filter(m => m.geometry.attributes.position.count === 36);
  assert.equal(leds.length, 12); assert.equal(wires.group.children[0].children.length, 2);
  const tones = new Set([...ornament.materials].filter(m => m.userData.face != null).map(m => m.emissive.getHexString())), colors = () => leds.map(l => l.material.emissive.clone().multiplyScalar(1 / 1.6).getHexString());
  for (const c of colors()) assert.ok(tones.has(c));
  // the board and its LEDs lie inside the ornament, and every window has one LED behind it
  p.stage.scene.updateMatrixWorld(true);
  const T = p.stage.THREE, middle = ornament.group.children[0].getWorldPosition(new T.Vector3()), out = leds.map(l => l.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(l.matrixWorld).sub(middle));
  assert.ok(out.every(v => v.length() > 9 && v.length() < 12.7));
  const windows = ornament.group.children[0].children.filter(m => m.isMesh && m.material.userData.face != null).map(m => m.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(m.matrixWorld).sub(middle));
  assert.equal(new Set(out.map(v => windows.findIndex(w => w.angleTo(v) < 0.2))).size, 12);
  viewAs(p, 'Solid'); await tick(1200);
  assert.deepEqual([cut(), inside(), at(), location.hash], [0, [false, false, false, false], was, link]);
  // closing Explore closes the cut, and another shape has no such board
  viewAs(p, 'Cut open'); await tick(900); assert.ok(cut() > 0);
  p.$('customize').click(); await tick(900); assert.equal(cut(), 0);
  ornament.ready = false; p.set('solid', 'cube'); await until(() => ornament.ready && p.$('busy').hidden, 'the cube', 60000);
  assert.deepEqual(ways(p), ['Solid', 'See-through', 'Wireframe']);
  assert.deepEqual(p.errors, []);
});

const wayNow = (p) => p.$('view-as').textContent;
/** press the view button of Explore until it says this */
function viewAs(p, name) { for (let i = 0; i < 4 && wayNow(p) !== name; i++) p.$('view-as').click(); assert.equal(wayNow(p), name); }
/** the ways to see it, in the order of the button */
function ways(p) { const all = [wayNow(p)]; for (;;) { p.$('view-as').click(); if (wayNow(p) === all[0]) return all; all.push(wayNow(p)); } }
/** the parts as they stand, once nothing moves any more */
async function settled(p) { for (let same = 0, was = ''; same < 3; await tick(120)) { const now = Object.values(p.stage.parts).map(x => x.group.position.toArray().map(v => v.toFixed(3))).join(); same = now === was ? same + 1 : 0; was = now; } }
const PRODUCTS = ['glowflora-clip', 'glowflora-home', 'smart-sprout'];
/** The parts that are away from their place, in no order. */
const away = (p) => Object.entries(p.stage.parts).filter(([, x]) => x.group.position.distanceTo(x.home) > 0.01).map(([id]) => id);

test('the case of the Sprout has its USB opening, and nothing shows before the whole product is there', async () => {
  let go; const held = new Promise(r => { go = r; }), real = await growing();
  const p = await openCustomizer('smart-sprout', { hash: '#solid=cube&seed=moss', worker: (w, m) => { held.then(() => real(w, m)); } }), { shell, stem } = p.stage.parts;
  await until(() => stem.ready, 'the stem', 20000); await tick(50);
  assert.equal(shell.group.parent.visible, false, 'not half of it');
  go(); await grown(p); assert.equal(shell.group.parent.visible, true);
  // rays from the USB end: through the opening the first thing is far inside, beside it the wall is near
  const T = p.stage.THREE, skin = shell.group.children.find(m => m.isMesh), hit = (y, z) => { const h = new T.Raycaster(new T.Vector3(60, y, z), new T.Vector3(-1, 0, 0)).intersectObject(skin)[0]; return h ? h.point.x : -99; };
  p.stage.scene.updateMatrixWorld(true);
  assert.ok(hit(0, 4.4) < 20, 'open'); assert.ok(hit(0, -3) > 26, 'closed under it');
});

test('Take apart: one press takes every part off, one after the other, and the next press puts all of them back', async () => {
  // the parts that stay where they are: the others come off them
  const STAY = { 'glowflora-clip': ['battery', 'contacts', 'holder', 'holderFlap'], 'glowflora-home': ['base'], 'smart-sprout': ['shell'] };
  for (const name of PRODUCTS) {
    const p = await openCustomizer(name, await drawn(name, name === 'smart-sprout' ? '#solid=dodeca&seed=moss' : undefined)), key = p.$('apart') ?? null;
    if (name === 'smart-sprout') await grown(p);
    const link = location.hash;
    assert.deepEqual([p.$('explore-panel').hidden, p.$('explore').getAttribute('aria-expanded')], [true, 'false']);
    p.$('explore').click();
    assert.deepEqual([p.$('explore-panel').hidden, p.$('explore').getAttribute('aria-expanded'), p.$('dock').classList.contains('is-panel'), key.textContent], [false, 'true', true, 'Take apart']);
    key.click();
    await until(() => away(p).length === 1, `${name}: the first part`, 20000);
    assert.equal(key.textContent, 'Put together');
    await until(() => p.$('busy').hidden && away(p).length >= Object.keys(p.stage.parts).length - STAY[name].length, `${name}: every part`, 20000);
    assert.deepEqual(Object.keys(p.stage.parts).filter(id => !away(p).includes(id)).sort(), STAY[name], name);
    await settled(p);
    if (name === 'smart-sprout') {                         // each one is clear of the next, seen from the front
      const T = p.stage.THREE, high = (id) => { const b = new T.Box3(); p.stage.parts[id].group.traverseVisible(m => { if (m.isMesh) b.expandByObject(m); }); return [b.min.z, b.max.z]; }, pile = ['ornament', 'joint', 'stem', 'collar', 'shell', 'board', 'battery', 'base', 'tape', 'clip'].map(high);
      p.stage.scene.updateMatrixWorld(true);
      for (const [i, [low]] of pile.slice(0, -1).entries()) assert.ok(low > pile[i + 1][1] - 3, `${i}: ${low.toFixed(1)} ${pile[i + 1][1].toFixed(1)}`);
    }
    key.click(); await tick(700);
    assert.equal(key.textContent, 'Take apart');
    key.click(); await tick(50); assert.equal(key.textContent, 'Put together', 'it turns round in the middle of its way');
    key.click(); await until(() => !away(p).length, `${name}: together again`, 20000);
    key.click(); await until(() => away(p).length > 1, 'apart once more', 20000);
    p.$('customize').click(); await until(() => !away(p).length, `${name}: leaving Explore puts it together`, 15000);
    assert.deepEqual([p.$('explore-panel').hidden, p.$('dock').classList.contains('is-panel'), key.textContent, location.hash, p.errors], [true, false, 'Take apart', link, []], name);
  }
});

test('Put together turns the move round at once, from wherever it is', async () => {
  const p = await openCustomizer('glowflora-clip'), key = p.$('apart');
  p.$('explore').click(); key.click();
  await until(() => away(p).includes('calyx'), 'the third part');
  await tick(60);                                        // in the middle of its move
  const at = p.stage.parts.calyx.group.position.clone();
  key.click();
  assert.ok(p.stage.parts.calyx.group.position.distanceTo(at) < 2, 'no jump');
  await until(() => !away(p).includes('calyx'), 'the third part back');
  assert.ok(away(p).includes('flower'), 'the first one comes last');
  await until(() => !away(p).length, 'together');
});

test('Wireframe shows every part as lines, inside and out, and the next press brings the product back', async () => {
  for (const name of PRODUCTS) {
    const p = await openCustomizer(name, await drawn(name, name === 'smart-sprout' ? '#solid=dodeca&seed=moss' : undefined));
    if (name === 'smart-sprout') await grown(p); else if (name === 'glowflora-clip') await caseReady(p); else await tick(500);
    const count = () => { let lines = 0, solid = 0; p.stage.device.traverseVisible(m => { if (m.isLineSegments) { assert.ok(m.geometry.attributes.position.count > 0); lines++; } else if (m.isMesh && m.material.visible && !m.material.wireframe) solid++; }); return [lines, solid]; };
    const was = count();
    p.$('explore').click(); viewAs(p, 'Wireframe'); await until(() => p.$('busy').hidden && count()[0] > 0, `${name}: the lines`, 20000);
    assert.ok(count()[0] >= was[1] && count()[1] === 0, `${name}: ${count()}`);
    let most = 0; p.stage.device.traverse(m => { if (m.isLineSegments) most += m.geometry.attributes.position.count / 2; });
    assert.ok(most < 160000, `${name}: ${most} lines are too many for a phone`);
    p.$('view-as').click(); await tick(100);
    const [lines, solid] = count();
    assert.deepEqual([wayNow(p), lines, solid >= was[1], p.errors], ['Solid', 0, true, []], name);      // more than before: what is inside has come
  }
});

test('See-through fades the case and the charm on every product, a tap still works them, and Solid brings all of it back', async () => {
  const shell = { 'glowflora-clip': ['flower', 'front', 'back'], 'glowflora-home': ['blooms', 'shell', 'lid'], 'smart-sprout': ['ornament', 'shell', 'base'] };
  const shown = { 'glowflora-clip': ['led', 'battery', 'switch'], 'glowflora-home': ['battery', 'board'], 'smart-sprout': ['board'] };
  for (const name of PRODUCTS) {
    const p = await openCustomizer(name, await drawn(name, name === 'smart-sprout' ? '#solid=dodeca&seed=moss' : undefined));
    if (name === 'smart-sprout') await grown(p); else if (name === 'glowflora-clip') await caseReady(p);
    await until(() => p.$('busy').hidden, `${name}: ready`, 20000);
    const mats = (id) => { const all = new Set(); p.stage.parts[id].group.traverse(m => { if (m.isMesh) [m.material].flat().forEach(x => all.add(x)); }); return [...all]; };
    const look = () => shell[name].map(id => mats(id).map(m => [m.opacity, m.transparent, m.depthWrite]).join()), was = look();
    p.$('explore').click();
    assert.deepEqual(ways(p), name === 'smart-sprout' ? ['Solid', 'See-through', 'Cut open', 'Wireframe'] : ['Solid', 'See-through', 'Wireframe']);
    await tick(900);
    viewAs(p, 'See-through');
    await until(() => shell[name].every(id => mats(id).some(m => m.opacity > 0.05 && m.opacity < 0.4)), `${name}: the case and the charm fade`, 20000);
    await tick(600);
    for (const id of shown[name]) assert.ok(p.stage.parts[id].group.visible && mats(id).some(m => m.opacity > 0.9), `${name}: ${id} shows`);
    assert.equal(p.$('explore').getAttribute('aria-expanded'), 'true');
    assert.equal(p.doc.querySelector('.cz-tags').hidden, true, 'no dots without Info');
    viewAs(p, 'Solid'); await tick(700);
    assert.deepEqual(look(), was, `${name}: as before`);
    viewAs(p, 'See-through'); await tick(900); p.$('customize').click(); await tick(700);
    assert.deepEqual([look(), p.errors], [was, []], `${name}: closing the panel too`);
  }
});

test('the metal clip: the same one on the Stem and the Sprout, on its tape, clear of the case, and it opens', async () => {
  for (const name of ['glowflora-clip', 'smart-sprout']) {
    const p = await openCustomizer(name, await drawn(name)), T = p.stage.THREE, { parts, scene } = p.stage;
    if (name === 'smart-sprout') await grown(p); else await caseReady(p);
    scene.updateMatrixWorld(true);
    // away from the case is +y on the Stem and -z on the Sprout; how far out each point of the metal is
    const metal = []; parts.clip.group.traverse(m => { if (m.isMesh && m.material.metalness === 1) metal.push(m); });
    assert.equal(metal.length, 2, 'the trough, and the prong with its lever');
    const out = (v) => (name === 'smart-sprout' ? -v.z : v.y), v = new T.Vector3(), range = (m) => { let lo = 1e9, hi = -1e9; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const d = out(v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); lo = Math.min(lo, d); hi = Math.max(hi, d); assert.ok(Number.isFinite(d)); } return [lo, hi]; };
    const back = name === 'smart-sprout' ? 4.5 : 8.6, [lo] = range(metal[0]), [low, high] = range(metal[1]);
    assert.ok(Math.abs(lo - back - 1.1) < 0.1, `${name}: it sits on the tape, ${lo}`);
    assert.ok(low > lo + 0.4 && high < lo + 12.5, `${name}: ${low} ${high}`);
    const size = new T.Box3(); for (const m of metal) size.expandByObject(m, true);
    const long = metal[0].geometry; long.computeBoundingBox();
    assert.ok(Math.abs(long.boundingBox.max.z - long.boundingBox.min.z - 47.5) < 0.6, 'as long as in the Blender model');
    if (name === 'smart-sprout') { const floor = scene.children.find(m => m.isMesh).position.z; assert.ok(size.min.z > floor && size.min.z < floor + 2, `it stands on the floor: ${size.min.z}, ${floor}`); }
    // a tap opens it, and another one closes it
    const prong = metal[1].parent, tap = p.doc.querySelectorAll('.cz-keys button').find(b => /clip$/.test(b.textContent));
    assert.match(tap.textContent, /Open clip/);
    tap.click(); await until(() => prong.rotation.x > 0.39, 'open', 5000);
    scene.updateMatrixWorld(true); assert.ok(range(metal[1])[0] > lo, `${name}: the lever stops before the case`);
    tap.click(); await until(() => prong.rotation.x === 0, 'shut', 5000);
    assert.deepEqual(p.errors, []);
  }
});

test('one panel at a time: Lights closes Explore, holds the switch and the sliders, and changes no link', async () => {
  for (const name of PRODUCTS) {
    const p = await openCustomizer(name, await drawn(name)), power = p.$('power');
    if (name === 'smart-sprout') await grown(p);
    p.$('explore').click(); p.$('apart').click();
    p.$('lights').click();
    assert.deepEqual([p.$('explore-panel').hidden, p.$('lights-panel').hidden, p.$('explore').getAttribute('aria-expanded')], [true, false, 'false'], name);
    await until(() => !away(p).length, `${name}: together`, 20000);
    assert.deepEqual([power.getAttribute('role'), power.getAttribute('aria-checked')], ['switch', 'true']);
    const link = location.hash;
    power.click(); await tick(30);
    assert.deepEqual([power.getAttribute('aria-checked'), power.textContent], ['false', 'Off']);
    power.click(); await tick(30);
    assert.equal(power.getAttribute('aria-checked'), 'true');
    assert.deepEqual(p.$('lights-panel').querySelectorAll('input').map(i => i.getAttribute('aria-label')), name === 'glowflora-clip' ? [] : ['Brightness', 'Speed']);
    assert.equal(location.hash, link);
    p.win.dispatchEvent({ type: 'keydown', key: 'Escape' });
    assert.equal(p.$('lights-panel').hidden, true, 'Escape closes it');
    assert.deepEqual(p.errors, []);
  }
});

/** What shows of these parts on the 1300 x 850 screen: the free part is from 78 (under the logo) to 642 (over the bar). */
function onScreen(p, ids) {
  const { scene, camera, parts } = p.stage, v = new THREE.Vector3(), b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
  scene.updateMatrixWorld(true); camera.updateMatrixWorld();
  for (const id of ids ?? Object.keys(parts)) if (parts[id].ready) parts[id].group.traverseVisible((m) => {
    const a = m.isMesh && m.geometry.attributes.position;
    for (let i = 0; a && i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).project(camera);
      const x = ((v.x + 1) / 2) * 1300, y = ((1 - v.y) / 2) * 850;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
    }
  });
  return b;
}
function wellPlaced(p, ids, what) {
  const b = onScreen(p, ids), box = JSON.stringify(b);
  assert.ok(b.y0 >= 78 && b.y1 <= 642 && b.x0 >= 0 && b.x1 <= 1300, `${what} is cut off or covered: ${box}`);
  assert.ok(Math.abs((b.x0 + b.x1) / 2 - 650) < 45 && Math.abs((b.y0 + b.y1) / 2 - 360) < 45, `${what} is off the middle: ${box}`);
  assert.ok(Math.max((b.y1 - b.y0) / 564, (b.x1 - b.x0) / 1300) > 0.72, `${what} is too small: ${box}`);
}

/** the Stem has cards in place of tabs: press these, one after the other, from the first level */
const press = (p, ...names) => {
  const back = p.doc.querySelector('.cz-back');
  while (!p.doc.querySelector('.cz-head').hidden) back.click();
  for (const name of names) p.doc.querySelectorAll('.cz-card').find(b => b.querySelector('.cz-label').textContent === name).click();
};

test('the product is large and in the middle in every view, clear of the title and the bar', async () => {
  for (const name of PRODUCTS) {
    const p = await openCustomizer(name, await drawn(name));
    THREE = p.stage.THREE;
    if (name === 'glowflora-clip') await caseReady(p); else if (name === 'smart-sprout') await grown(p); else await tick(500);
    await tick(800);
    wellPlaced(p, null, `${name}: whole`);
    const paths = { 'glowflora-clip': [[['Charm', 'Pattern'], ['flower']], [['Light'], ['flower']], [['Stem', 'Color'], ['stem']], [['Case', 'Color'], ['front', 'back']]],
      'glowflora-home': [[['Pot', 'Pattern'], ['shell', 'lid', 'base', 'band']], [['Charm', 'Color'], ['blooms']], [['Stem', 'Cover'], ['stems', 'blooms']]],
      'smart-sprout': [[['Charm'], ['ornament']], [['Stem', 'Design'], ['stem']]] }[name];
    for (const [path, ids] of paths) {
      press(p, ...path); await tick(800);
      const view = (p.stage.shown?.() ?? ids).filter(id => p.stage.parts[id].ready);
      if (!view.length) continue;                        // not grown in this test
      wellPlaced(p, view, `${name}: ${path.join(' ')}`);
      assert.equal(p.$('whole-view').hidden, false);
    }
    p.$('whole-view').click(); await tick(800);
    assert.equal(p.$('whole-view').hidden, true);
    p.$('explore').click();
    p.$('apart').click(); await until(() => away(p).length > 1, 'the parts', 20000); await settled(p);
    await tick(900);
    wellPlaced(p, null, `${name}: apart`);
  }
});

test('the Stem starts from a little above, the Case tab looks from lower down, and a turned flower stays turned', async () => {
  const p = await openCustomizer('glowflora-clip');
  await caseReady(p); await tick(800);
  const { camera, controls } = p.stage;
  const side = () => camera.position.clone().sub(controls.target).normalize(), open = async (name) => { press(p, name); await tick(900); };
  const start = side();
  assert.ok(start.z > 0.6, 'you look into the flower');
  await open('Case');
  assert.ok(side().z < 0.5, 'the logo faces you');
  await open('Charm');
  assert.ok(side().distanceTo(start) < 0.05, 'back to the light');
  p.doc.querySelectorAll('.cz-keys button').find(b => b.textContent === 'Turn left').click(); await tick(900);
  const turned = side();
  assert.ok(turned.distanceTo(start) > 0.2);
  // the next level shows the same parts
  p.doc.querySelectorAll('.cz-card').find(b => b.querySelector('.cz-label').textContent === 'Finish').click(); await tick(900);
  assert.ok(side().distanceTo(turned) < 0.05, 'the same parts, so the same side');
});

test('the bar of the Spire: one tab open at a time, and only where there is a choice', async () => {
  const p = await openPage('customizer/spire');
  await import('../customizer/spire/app.js?visit=bar');
  const tabs = () => p.doc.querySelectorAll('.cz-tabs button').filter(b => !b.hidden);
  const open = () => p.doc.querySelectorAll('.cz-group').filter(g => !g.hidden).map(g => g.querySelector('legend').textContent);
  assert.deepEqual(open(), ['Shape']);
  const last = tabs().at(-1);
  last.click();
  assert.deepEqual(open(), [last.textContent]);
  assert.deepEqual(p.errors, []);
});

test('the Planter and the Sprout have the cards too: every level of every part, with a picture that is there for each choice', async () => {
  const levels = {
    'glowflora-home': { Pot: ['Color', 'Pattern goes on', 'Pattern'], Charm: ['Shape', 'Pattern', 'Size', 'Color'], Stem: ['How many', 'Shape', 'Cover', 'Color'] },
    'smart-sprout': { Charm: ['Shape', 'Pattern', 'Color'], Stem: ['Design', 'Color'], Case: ['Color', 'Pattern'] },
  };
  for (const [page, parts] of Object.entries(levels)) {
    const p = await openCustomizer(page, { hash: page === 'smart-sprout' ? '#solid=lily&seed=moss' : '#seed=moss' });
    const cards = () => p.doc.querySelectorAll('.cz-card'), names = () => cards().map(b => b.querySelector('.cz-label').textContent);
    const here = () => { for (const b of cards()) { const img = b.querySelector('img'); assert.ok(!img.hidden && existsSync(new URL(img.src)), `${page}: ${b.textContent}: ${img.src}`); } };
    assert.deepEqual(names(), Object.keys(parts), page); here();
    for (const [part, choices] of Object.entries(parts)) {
      press(p, part);
      assert.deepEqual(names(), choices, `${page} ${part}`); here();
      for (const choice of choices) {
        press(p, part, choice); here();
        const all = cards().length, first = cards().findIndex(b => b.getAttribute('aria-checked') === 'true');
        assert.ok(all > 1, choice);
        for (let i = 0; i < all; i++) {                    // each pick, with the pictures of the others in it
          if (cards()[i].getAttribute('aria-checked') !== 'true') cards()[i].click();
          assert.equal(cards()[i].getAttribute('aria-checked'), 'true', `${choice} ${i}`);
          here();
        }
        cards()[first].click();
      }
    }
    // the price is not in the bar: it floats at the top
    assert.ok(p.$('dock').contains(p.$('random')));
    // the picked pattern, pressed again, is the next look of the seed
    press(p, page === 'smart-sprout' ? 'Case' : 'Pot', 'Pattern');
    const at = cards().find(b => b.getAttribute('aria-checked') === 'true'), look = () => Number(p.saved(page === 'smart-sprout' ? 'smart-sprout' : 'glow-flora-home').current.settings.look ?? 1), was = look();
    at.click();
    assert.equal(look(), was + 1);
    assert.deepEqual(p.errors, []);
  }
});

test('the frame of the Sprout stays whole when you come from the shape with 12 sides', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() });
  await grown(p);
  const deep = () => { let u; p.stage.parts.ornament.group.traverse(o => { if (o.material?.onBeforeCompile && o.name === 'edges') { const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <clipping_planes_fragment>' }; o.material.onBeforeCompile(sh); u = sh.uniforms.uDeep.value; } }); return u; };
  assert.ok(deep() > 0);
  p.set('solid', 'cube'); await tick(50); await grown(p);
  assert.equal(deep(), 0);
});

test('buttons and keys turn and zoom the model, and keys only while it has the focus', async () => {
  const p = await openCustomizer('glowflora-clip');
  const { camera, controls } = p.stage;
  const view = () => { const d = camera.position.clone().sub(controls.target); return { far: d.length(), side: Math.atan2(d.y, d.x), up: d.z }; };
  const press = (label) => p.doc.querySelectorAll('.cz-keys button').find(b => b.textContent === label).click();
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
  document.activeElement = p.$('explore');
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

test('the printed cup holds the flower on the Stem and on each branch of the Planter: the stem ends in it, straight, and the flower stands in it', async () => {
  const { CALYX_SEAT } = await import('../customizer/shared/calyx.js'), { LILY } = await import('../customizer/shared/lily.js');
  /** the stem goes in through the hole of the cup, and the closed base of the flower is inside its wall; k: how big the flower is */
  const fits = (T, cup, core, seat, thick, lily, what) => {
    const tip = core.getPointAt(1), up = core.getTangentAt(1).normalize(), v = new T.Vector3(), long = core.getLength(), way = new T.Vector3(0, 0, 1).applyQuaternion(cup.quaternion);
    assert.ok(way.angleTo(up) < 0.01 && cup.position.clone().addScaledVector(way, seat).distanceTo(tip) < 0.05, `${what}: the stem ends ${seat} mm up the cup`);
    const at = cup.geometry.attributes.position, all = Array.from({ length: at.count }, (_, i) => [Math.hypot(at.getX(i), at.getY(i)), at.getZ(i)]), foot = Math.min(...all.map(([, z]) => z)), hole = Math.min(...all.filter(([, z]) => z < foot + 2).map(([r]) => r));
    for (let z = 0; z <= seat - foot; z += 0.25) { v.copy(core.getPointAt(1 - z / long)).sub(tip); v.addScaledVector(up, -v.dot(up)); assert.ok(v.length() + thick < hole + 0.06, `${what}: ${(v.length() + thick).toFixed(2)} mm in a hole of ${hole.toFixed(2)}`); }
    assert.ok(lily.getWorldPosition(new T.Vector3()).distanceTo(cup.getWorldPosition(v)) < 0.05, `${what}: the cup and the flower share their closed point`);
    const k = lily.getWorldScale(new T.Vector3()).x;
    for (let a = 0; a < 6.28; a += 0.2) for (const z of [7, 8]) { const wall = Math.max(...all.filter(([, h]) => Math.abs(h - z * k) < 0.5).map(([r]) => r)); assert.ok(LILY.radius(z, a) * k < wall, `${what}: the flower is in the cup`); }
  };
  let p = await openCustomizer('glowflora-clip');
  await caseReady(p);
  const { calyx, stem, flower } = p.stage.parts;
  await until(() => calyx.group.children[0].visible, 'the cup', 20000);
  const bend = p.doc.querySelectorAll('.cz-keys button').find(b => /Bend stem/.test(b.textContent));
  for (const cover of ['shrink', 'nylon']) for (const len of ['120', '40']) {
    p.set('cover', cover); p.set('len', len, 'input'); await tick(60);
    for (let i = 0; i < 5; i++) {
      bend.click(); await tick(20);
      p.stage.scene.updateMatrixWorld(true);
      fits(p.stage.THREE, calyx.group.children[0], stem.group.children[0].userData.core, CALYX_SEAT.stem, cover === 'nylon' ? 1.61 : 1.5, flower.group.children[0].children[0], `${cover} ${len}, bend ${i}`);
    }
  }
  assert.deepEqual(p.errors, []);
  p = await openCustomizer('glowflora-home');
  const { blooms, stems } = p.stage.parts, T = p.stage.THREE;
  for (const size of ['150', '120']) for (const n of ['3', '4', '5']) {
    p.set('flower', size); p.set('blooms', n);
    const cups = () => blooms.group.children.filter(m => m.isMesh && m.geometry.attributes.position.count > 1000);
    await until(() => cups().length === Number(n), `${size}: a cup under each flower`, 20000);
    p.stage.scene.updateMatrixWorld(true);
    const lilies = []; blooms.group.traverse(m => { if (m.isMesh && m.material.aoMap) lilies.push(m); });
    const cores = stems.group.children.find(c => c.userData.branches).children.map(m => m.userData.core).filter(Boolean);
    assert.deepEqual([lilies.length, cores.length], [Number(n), Number(n)]);
    cups().forEach((cup, i) => fits(T, cup, cores[i], CALYX_SEAT[size], 2.1, lilies[i], `${size}, ${n} flowers, ${i}`));
  }
  assert.deepEqual(p.errors, []);
});

test('a tap on the flower, on the case or close to it switches the light; one in empty space does nothing', async () => {
  const p = await openCustomizer('glowflora-clip');
  THREE = p.stage.THREE;
  await caseReady(p);
  p.stage.controls.enabled = false;
  const light = () => p.$('status').textContent;
  assert.equal(light(), 'Light on');
  tap(p, spot(p, 'front')); assert.equal(light(), 'Light off', 'the case');
  tap(p, spot(p, 'flower')); assert.equal(light(), 'Light on', 'the flower');
  const { scene, camera, parts } = p.stage, v = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  let low = null;      // the lowest point of the case: the clip shows at its sides
  parts.front.group.traverse(m => { const a = m.geometry?.attributes.position; for (let i = 0; a && i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).project(camera); const x = ((v.x + 1) / 2) * 1300, y = ((1 - v.y) / 2) * 850; if (!low || y > low.clientY) low = { clientX: x, clientY: y }; } });
  const shape = stemShape(p);
  tap(p, { ...low, clientY: low.clientY + 20 }); assert.equal(light(), 'Light off', 'just below the case');
  tap(p, { clientX: 5, clientY: 5 }); assert.equal(light(), 'Light off', 'empty space');
  assert.equal(stemShape(p), shape);
});

test('the page stays simple: the short name, one bar, and no tray, part list or How it works', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [dir, name, slug] of [['glowflora-clip', 'Stem', 'glow-flora-clip'], ['glowflora-home', 'Planter', 'glow-flora-home'], ['smart-sprout', 'Sprout', 'smart-sprout']]) {
    const page = readFileSync(new URL(`../customizer/${dir}/index.html`, import.meta.url), 'utf8');
    assert.ok(page.includes(`aria-controls="product-menu"><span class="sr-only">Hyphi </span>${name}<`), dir);
    // each one shows its details in place, on the model
    assert.ok(page.includes('id="details"') && !page.includes(`href="/products/${slug}/"`), dir);
    assert.equal(page.match(/<section/g).length, 1, `${dir}: one bar`);
    assert.doesNotMatch(page, /how it works|CR2032|cz-sheet|cz-parts|<details/i, dir);
    assert.ok(page.match(/<fieldset/g).length <= 6, dir);
  }
});

test('each customizer shows the Hyphi loader until its picture is ready, and never the raw form', async () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  for (const dir of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    const page = read(`customizer/${dir}/index.html`);
    assert.match(page, /<main class="cz-stage is-loading" id="stage">\s*<div class="cz-load"><img src="(?:\/|\.\.\/\.\.\/)brand\/motion\/hyphi-loader\.svg"/, dir);
  }
  assert.match(read('customizer/shared/stage.css'), /\.is-loading > :not\(\.cz-load\) \{ visibility: hidden/);
  assert.match(read('brand/motion/hyphi-loader.svg'), /prefers-reduced-motion:reduce/);
  const p = await openCustomizer('glowflora-clip');
  await caseReady(p);
  assert.equal(p.$('stage').classList.contains('is-loading'), false, 'the page shows once the case is there');
});

test('the lily has depth on all three products: fold shadows, and light through the folds', async () => {
  for (const [page, part, set] of [['glowflora-clip', 'flower', []], ['glowflora-home', 'blooms', []], ['smart-sprout', 'ornament', [['solid', 'lily']]]]) {
    const p = await openCustomizer(page, page === 'smart-sprout' ? { worker: await growing() } : {}), T = p.stage.THREE;
    for (const [id, value] of set) p.set(id, value);
    let m;
    await until(() => { p.stage.parts[part].group.traverse((o) => { if (o.material?.userData?.foldLook) m = o.material; }); return m; }, `${page}: the lily`, 60000);
    // every piece finds its place in the shader of three.js, once
    const lib = m.isMeshPhysicalMaterial ? T.ShaderLib.physical : T.ShaderLib.standard, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(sh, p.stage.renderer);
    for (const piece of ['uniform float uPanelCurve;', 'vec2 lilyTurn', 'reflectedLight.directDiffuse *= lilyShade', 'lilyOther ).r']) assert.equal(sh.fragmentShader.split(piece).length, 2, `${page}: ${piece}`);
    assert.ok(sh.uniforms.uPanelCurve.value > 0.4 && sh.uniforms.uFoldShade.value > 0.5, page);
    // it glows from inside
    p.stage.scene.updateMatrixWorld(true); p.stage.scene.onBeforeRender?.(null, p.stage.scene, p.stage.camera);
    assert.ok(sh.fragmentShader.includes('uLilyLevel * lilyCast * lilyCast') && sh.uniforms.uLilyLevel.value > 0 && Math.max(...m.emissive.toArray()) > 0, `${page}: lit`);
    // the faces are flat: no drawn curve on them (Skyler, Dec 30: "pressed a little bit flatter", "more squared off")
    const { data } = m.aoMap.image;
    let turn = 0;
    for (let i = 0; i < data.length; i += 4) turn = Math.max(turn, Math.abs(data[i + 2] - 128), Math.abs(data[i + 3] - 128));
    assert.ok(turn < 3, `${page}: ${turn}`);
  }
});

test('the joint covers the sharp edges of the folds at the foot of the lily', async () => {
  const { LILY } = await import('../customizer/shared/lily.js'), { jointGeometry, lilyEnd } = await import('../customizer/shared/joint.js');
  const spots = LILY.geometry.attributes.position, z0 = -10, end = lilyEnd({ k: 1, z0, stem: 2.64 }), g = jointGeometry({ stem: () => 2.64, low: end.low, end }), top = end.at(0).z - z0, { rings, turns } = g.userData, joint = g.attributes.position;
  const out = (i, z) => { for (let j = (i % turns) * rings; ; j++) if (joint.getZ(j + 1) >= z) { const u = (z - joint.getZ(j)) / (joint.getZ(j + 1) - joint.getZ(j)); return Math.hypot(joint.getX(j), joint.getY(j)) * (1 - u) + Math.hypot(joint.getX(j + 1), joint.getY(j + 1)) * u; } };
  let seen = 0;
  for (let i = 0; i < spots.count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) for (let t = 0; t <= 1; t += 0.02) {
    const [x, y, z] = ['getX', 'getY', 'getZ'].map((get) => spots[get](i + a) * (1 - t) + spots[get](i + b) * t);
    if (z < end.low - z0 + 0.5 || z > top - 0.1) continue;
    const turn = ((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * turns, n = Math.floor(turn);
    assert.ok(Math.hypot(x, y) < Math.min(out(n, z + z0), out(n + 1, z + z0)), `the lily is inside the joint at ${z.toFixed(1)} mm`);
    seen++;
  }
  assert.ok(seen > 200, `${seen} places looked at`);
});

test('two panels of an ornament meet with no slit between them, on all five shapes', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() }), T = p.stage.THREE, { ornament } = p.stage.parts, { loadPolytope } = await import('../customizer/shared/polytope.js'), { facesOf } = await import('../customizer/shared/seams.js');
  await grown(p);
  const ray = new T.Raycaster(), side = new T.MeshBasicMaterial({ side: T.DoubleSide });
  /** along each edge: is there anything right under it? */
  const slits = (meshes, planes) => {
    let open = 0, seen = 0;
    for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
      const a = planes[i], b = planes[j], along = a.n.clone().cross(b.n), size = along.lengthSq();
      if (size < 1e-3) continue;
      const at = b.n.clone().cross(along).multiplyScalar(a.d).add(along.clone().cross(a.n).multiplyScalar(b.d)).divideScalar(size), out = a.n.clone().add(b.n).normalize();      // a point on both planes
      along.normalize();
      let from = -Infinity, to = Infinity;
      for (const f of planes) { if (f === a || f === b) continue; const k = f.n.dot(along), t = (f.d - f.n.dot(at)) / k; if (Math.abs(k) < 1e-6) continue; if (k > 0) to = Math.min(to, t); else from = Math.max(from, t); }
      if (to - from < 5) continue;                          // these two do not meet
      for (const u of [0.45, 0.5, 0.55]) {                  // near the middle: one corner is open for the stem
        ray.set(at.clone().addScaledVector(along, from + (to - from) * u).addScaledVector(out, 2), out.clone().negate());
        const hit = ray.intersectObjects(meshes, false)[0];
        seen++; if (!hit || hit.distance > 2.1) open++;
      }
    }
    return [open, seen];
  };
  const edges = { tetra: 6, cube: 12, octa: 12, dodeca: 30, icosa: 30 };
  for (const [solid, sides] of Object.entries({ dodeca: 12, tetra: 4, cube: 6, octa: 8, icosa: 20 })) {
    if (p.$('solid').value !== solid) { ornament.ready = false; p.set('solid', solid); await until(() => ornament.ready && p.$('busy').hidden, solid, 60000); }
    const holder = ornament.group.children[0], frame = holder.children.filter(m => m.isMesh && m.material.name !== 'glass' && !m.material.transparent), merged = [];
    for (const m of frame) merged.push(...m.geometry.attributes.position.array);
    const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(merged, 3));
    const [open, seen] = slits([new T.Mesh(g, side)], facesOf(g, sides));
    assert.ok(seen >= edges[solid] * 3, `${solid}: ${seen}`);
    assert.equal(open, 0, `the Sprout, ${solid}`);
    const shape = await loadPolytope(solid);
    assert.equal(slits([new T.Mesh(shape.frame, side)], facesOf(shape.panels, sides))[0], 0, `the Stem and the Planter, ${solid}`);
    assert.ok(slits([new T.Mesh(shape.panels, side)], facesOf(shape.panels, sides))[0] > 0, 'the print itself has slits');
  }
  assert.deepEqual(p.errors, []);
});

test('the name of the product stands in the logo line, right after Hyphi, and opens the other products', () => {
  for (const [page, name] of Object.entries({ 'glowflora-clip': 'Stem', 'glowflora-home': 'Planter', 'smart-sprout': 'Sprout', spire: 'Spire' })) {
    const html = readFileSync(new URL(`../customizer/${page}/index.html`, import.meta.url), 'utf8'), nav = /<nav>[^]*?<\/nav>/.exec(html)[0];
    assert.match(nav, new RegExp(`nav-wordmark">Hyphi</span>\\s*</a>\\s*<div class="cz-switch">\\s*<h1[^>]*><button[^>]*id="product-switch"[^>]*><span class="sr-only">Hyphi </span>${name}<`), page);
    assert.equal(html.match(/id="product-switch"/g).length, 1);
  }
});

test('a click sends the rainbow out from the place you clicked, and a drag does not', async () => {
  const p = await openCustomizer('glowflora-clip');
  THREE = p.stage.THREE;
  await caseReady(p);
  p.stage.controls.enabled = false;
  const shim = [...p.stage.parts.stem.materials][0].userData.shim, { uRipple: { value: from }, uRippleHow: { value: how } } = shim, at = stemOnScreen(p)[1], ray = new THREE.Raycaster();
  assert.ok(Object.values(p.stage.parts).every(q => [...q.materials].every(m => !m.userData.shim || m.userData.shim.uRipple === shim.uRipple)), 'one ripple for the whole product');
  assert.equal(how.z, 0);
  ray.setFromCamera(new THREE.Vector2((at.clientX / 1300) * 2 - 1, 1 - (at.clientY / 850) * 2), p.stage.camera);
  tap(p, at); await tick(120);
  assert.ok(how.z > 0 && ray.ray.distanceToPoint(from) < 0.5, 'it starts under the finger');
  const near = how.x; await tick(200);
  assert.ok(how.x > near, 'and runs outward');
  await until(() => how.z === 0, 'the end of the ripple', 4000);
  pointer(p, 'pointerdown', at); pointer(p, 'pointermove', { ...at, clientX: at.clientX + 90, buttons: 1 }); pointer(p, 'pointerup', { ...at, clientX: at.clientX + 90 }); await tick(80);
  assert.equal(how.z, 0, 'a drag is not a click');
  // a key press starts it in the middle of the part
  p.doc.querySelectorAll('.cz-keys button').find(b => /clip/.test(b.textContent)).click(); await tick(100);
  const box = new THREE.Box3().setFromObject(p.stage.parts.clip.group);
  assert.ok(how.z > 0 && box.expandByScalar(6).containsPoint(from));
  assert.deepEqual(p.errors, []);
});

test('the room gets darker when the light goes on and brighter when it goes off, on the Stem, Planter and Sprout', async () => {
  for (const page of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    const p = await openCustomizer(page, page === 'smart-sprout' ? { worker: await growing() } : {}), { scene } = p.stage;
    await tick(700);
    const room = () => { let sum = scene.environmentIntensity; scene.children.forEach(o => { if (o.isHemisphereLight || o.isDirectionalLight) { sum += o.intensity; assert.ok(o.color.r >= o.color.b, `${page}: warm`); } }); return sum; };
    const lit = room();
    p.doc.querySelectorAll('.cz-keys button').find(b => /Turn lights off/.test(b.textContent)).click();
    await until(() => room() > lit * 1.4, `${page}: brighter`, 3000);
    await tick(700);
    p.doc.querySelectorAll('.cz-keys button').find(b => /Turn lights on/.test(b.textContent)).click();
    await until(() => Math.abs(room() - lit) < 0.01, `${page}: as before`, 3000);
  }
});

test('every color of a light lights the flower about as well', async () => {
  const { evenly } = await import('../customizer/shared/lamp.js'), { Color } = await import('../customizer/vendor/three/three.module.js');
  const seen = (r, g, b) => { const c = new Color().setRGB(r, g, b), k = evenly(c); return k * (0.2126 * r + 0.7152 * g + 0.0722 * b); };
  const all = [[1, 0, 0.06], [0, 1, 0.08], [0.02, 0.02, 1], [1, 0.72, 0], [0, 0.5, 1], [0.42, 0, 1], [0.78, 0.9, 1]].map((c) => seen(...c));
  assert.ok(Math.max(...all) / Math.min(...all) < 4, all.map((v) => v.toFixed(2)).join());        // red, green and blue differ 10 times at the same power
  assert.equal(evenly(new Color(0)), 1);
});

test('a hint on the model is three words at most and starts with what it does', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const page of ['glowflora-clip', 'glowflora-home', 'smart-sprout', 'spire']) {
    const code = await readFile(new URL(`../customizer/${page}/app.js`, import.meta.url), 'utf8');
    const hints = [...code.matchAll(/hint: \(\) => ([^,\n]+)/g)].flatMap(m => [...m[1].matchAll(/"([^"]+)"/g)].map(t => t[1]));
    assert.ok(hints.length, page);
    for (const h of hints) { assert.ok(h.split(' ').length <= 3, `${page}: ${h}`); assert.match(h, /^(Turn|Open|Close|Bend) /, page); }
  }
});

test('no price shows on any customizer while they are hidden, and one switch brings them back', async () => {
  await openPage('customizer/glowflora-clip');            // the shared file needs a page to load in
  const { prices } = await import('../customizer/shared/stage.js');
  assert.equal(prices.shown, false, 'hidden for now');
  for (const name of PRODUCTS) for (const shown of [false, true]) {
    prices.shown = shown;
    try {
      const p = await openCustomizer(name);
      await tick(50);
      assert.match(p.$('price').textContent, shown ? /^\$\d+\.\d\d$/ : /^$/, name);
      const options = p.doc.querySelectorAll('option').map(o => o.textContent).join(' ') + p.doc.querySelectorAll('.cz-card').map(c => c.textContent).join(' ');
      if (!shown) assert.doesNotMatch(options, /\$/, name);
      if (name === 'glowflora-home' && shown) assert.match(options, /\+\$/);
    } finally { prices.shown = false; }
  }
});

test('Randomize all: a new pick for every choice and a new seed, the old design one step Back, and a second press adds no step', async () => {
  for (const slug of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    const p = await openCustomizer(slug, { blocked: true });
    await until(() => p.$('add-cart').textContent !== 'Add to cart' || !p.$('add-cart').disabled, `${slug} to be ready`);
    const names = [...p.$('dock').querySelectorAll('.cz-group select')].filter((n) => n.id !== 'face');
    const seen = new Set(), before = location.hash;
    p.$('random').click();
    assert.notEqual(location.hash, before, slug);
    assert.equal(history.steps, 1, 'the design from before is a step Back');
    for (let i = 0; i < 12; i++) { p.$('random').click(); seen.add(location.hash); for (const n of names) assert.ok(!n.options.length || [...n.options].some((o) => o.value === n.value) || n.id === 'pattern', `${slug} ${n.id} ${n.value}`); }
    assert.ok(seen.size > 10, `${slug}: ${seen.size} different designs in 12`);
    assert.equal(history.steps, 1, 'pressing on and on adds no steps');
    assert.deepEqual([p.$('error').hidden, p.$('error-text').textContent], [false, "This browser can't show 3D pictures. You can still pick options and save your design."], slug);
  }
});

test('Randomize all reaches every option of every choice in the bar, so a new one can not be left out', async () => {
  const KNOWN = ['len'];      // what is not a select. A new one: make random.js or the page pick it, then name it here
  for (const slug of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    const p = await openCustomizer(slug, { blocked: true });
    await until(() => p.$('add-cart').textContent !== 'Add to cart' || !p.$('add-cart').disabled, `${slug} to be ready`);
    const selects = [...p.$('dock').querySelectorAll('.cz-group select')], offered = new Map(selects.map((n) => [n.id, new Set()])), came = new Map(selects.map((n) => [n.id, new Set()]));
    for (const n of p.$('dock').querySelectorAll('.cz-group input, .cz-group button')) if (n.id) assert.ok(KNOWN.includes(n.id), `${slug}: does Randomize all change #${n.id}?`);
    const note = () => { for (const n of selects) for (const o of n.options) if (!o.disabled) offered.get(n.id).add(o.value); };
    const missing = () => selects.flatMap((n) => [...offered.get(n.id)].filter((v) => !came.get(n.id).has(v)).map((v) => `${n.id}=${v}`));
    const lengths = new Set(), seeds = new Set(), tops = new Set();
    note();
    for (let i = 0; i < 600 && (i < 40 || missing().length); i++) {
      const was = new Map(selects.map((n) => [n.id, n.value]));
      p.$('random').click();
      note();
      for (const n of selects) if (n.options.length) came.get(n.id).add(n.value);
      if (slug === 'glowflora-home') { for (const face of ['top', 'side']) { p.set('face', face); came.get('face').add(face); if (face === 'top') tops.add(p.$('pattern').value); else came.get('pattern').add(p.$('pattern').value); } came.get('face').add('both'); }
      if (slug === 'smart-sprout') for (const id of ['solid', 'design', 'pattern']) assert.notEqual(p.$(id).value, was.get(id), `press ${i}: ${id} is a new one each time`);
      if (p.$('len')) lengths.add(p.$('len').value);
      if (slug !== 'glowflora-clip') seeds.add(/0x[0-9a-f]{16}/.exec(location.hash)[0]);
    }
    assert.deepEqual(missing(), [], slug);
    if (p.$('len')) assert.equal(lengths.size, 9, 'every length');
    if (slug !== 'glowflora-clip') assert.ok(seeds.size > 30, 'a new seed each time');
    if (slug === 'glowflora-home') assert.ok(tops.size > 4, 'the top gets its own pattern');
  }
});

test('Randomize all is a small button with only its picture, beside the cards, and nobody has to see the seed', async () => {
  for (const slug of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    const p = await openCustomizer(slug, { blocked: true }), dice = p.$('random');
    assert.deepEqual([dice.textContent.trim(), dice.getAttribute('aria-label'), dice.parentElement.parentElement.className, dice.parentElement.children[0]], ['', 'Randomize all', 'cz-deck', dice], slug);
    const grow = p.$('regrow');
    assert.deepEqual([grow.textContent.trim(), grow.getAttribute('aria-label'), grow.parentElement], ['', 'New patterns', dice.parentElement], slug);
    assert.doesNotMatch(p.$('dock').textContent, /\bseed/i, slug);
    assert.doesNotMatch(readFileSync(new URL(`../customizer/${slug}/app.js`, import.meta.url), 'utf8'), /text: [^\n]*your seed/, slug);
    assert.ok(!p.$('seed') && !p.$('dock').querySelector('input[type=text]'), `${slug}: no box for a word`);
  }
});

test('New patterns: what is grown by code grows anew, every choice stays, and the button is only there when the design has something grown', async () => {
  const picks = (p) => [...p.$('dock').querySelectorAll('.cz-group select, .cz-group input')].map((n) => `${n.id}=${n.value}`).join();
  for (const [slug, hash] of [['glowflora-clip', '#petals=veins&color=red'], ['glowflora-home', '#sp=voronoi&tp=none&pot=black'], ['smart-sprout', '#solid=cube&pattern=hyphae']]) {
    const p = await openCustomizer(slug, { hash, blocked: true }), b = p.$('regrow');
    await tick(50); p.stage.refreshInfo();
    assert.equal(b.hidden, false, slug);
    const were = picks(p), links = new Set([location.hash]);
    for (let i = 0; i < 5; i++) { b.click(); await tick(5); links.add(location.hash); assert.equal(picks(p), were, `${slug}: the choices stay`); }
    assert.equal(links.size, 6, `${slug}: another one each time`);
    assert.equal(history.steps, 1, `${slug}: the design from before is one step Back`);
    if (slug === 'glowflora-clip') { p.set('petals', 'plain'); assert.ok(b.hidden, 'plain petals have nothing grown'); p.set('petals', 'cells'); assert.ok(!b.hidden); }
    assert.deepEqual(p.errors, []);
  }
});

test('A new design shows in one go: until all of it is there, the picture and the cards stay, and the Hyphi loader turns in place of the button', async () => {
  const css = readFileSync(new URL('../customizer/shared/stage.css', import.meta.url), 'utf8'), loader = readFileSync(new URL('../brand/motion/hyphi-loader.svg', import.meta.url), 'utf8');
  assert.match(css, /\.is-growing \.cz-dice\.is-pressed \{[^}]*hyphi-loader\.svg/);
  assert.ok([20, 30].includes(loader.split('<circle').length - 1), 'the logo has 20 or 30 dots');
  for (const slug of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    globalThis.flatPicture = () => {};                       // the picture for a browser without 3D is drawn for real
    const p = await openCustomizer(slug, await drawn(slug)), growing = () => p.$('dock').classList.contains('is-growing');
    await until(() => p.stage.device.visible && p.$('busy').hidden, `${slug}: ready`, 60000); await tick(900);
    let pictures = 0; p.stage.onDraw(() => pictures++);
    const cards = () => [...p.$('dock').querySelectorAll('.cz-card img')].map((n) => n.src).join();
    const were = cards(), from = p.jobs.length;
    pictures = 0; p.$('random').click();
    assert.ok(growing() && p.stage.growing, `${slug}: the loader turns`);
    if (slug !== 'glowflora-clip') { await until(() => p.jobs.length > from, `${slug}: the work`); await tick(20); }
    while (p.stage.growing) { assert.equal(pictures, 0, `${slug}: no half design`); assert.equal(cards(), were, `${slug}: nor its cards`); await tick(5); }
    await until(() => !growing(), `${slug}: the new one`, 20000);
    assert.ok(pictures > 0 && p.$('busy').hidden, slug);
    assert.ok(p.$('error').hidden, slug);
  }
  delete globalThis.flatPicture;
});

test('Sprout: the charm changes with Randomize all while the case is still growing, also when you press again and again', async () => {
  const p = await openCustomizer('smart-sprout'), from = p.jobs.length;
  await tick(20);
  p.$('random').click();
  await tick(20);
  const now = p.jobs.slice(from), charm = now.filter(([, m]) => m.type === 'ornament-preview'), shell = p.jobs.filter(([, m]) => m.type === 'case');
  assert.ok(charm.length <= 1, 'many changes at once are one job');
  const all = p.jobs.filter(([, m]) => m.type === 'ornament-preview');
  assert.ok(all.length && shell.length);
  for (const [w] of all) for (const [v] of shell) assert.notEqual(w, v, 'the charm does not stand in line behind the case');
});

test('the box that the draft host lays over the bottom of the page takes no taps, and the order button is in the bar', () => {
  const css = readFileSync(new URL('../customizer/shared/stage.css', import.meta.url), 'utf8');
  assert.match(css, /body > div\[data-netlify-site-id\][^{]*\{ display: none !important; \}/);
  for (const slug of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    const html = readFileSync(new URL(`../customizer/${slug}/index.html`, import.meta.url), 'utf8');
    assert.match(html, /id="dock"[\s\S]*id="random"[\s\S]*id="buy"[\s\S]*id="add-cart"[\s\S]*<\/section>/, `${slug}: Randomize all and the order button are in the bar at the bottom`);
  }
});

test('the USB cover of the Sprout opens and hangs on its strap, and the main board is there behind it', async () => {
  const p = await openCustomizer('smart-sprout');
  await until(() => p.stage.parts.usb.ready, 'the cover', 20000);
  const { usb, board } = p.stage.parts, T = p.stage.THREE, box = () => { usb.group.updateMatrixWorld(true); return new T.Box3().setFromObject(usb.group, true); };
  const key = () => p.doc.querySelectorAll('button').find((b) => /USB cover$/.test(b.textContent)), link = location.hash, shut = box();
  assert.equal(key().textContent, 'Open USB cover');
  key().click(); await until(() => key().textContent === 'Close USB cover' && box().max.x > shut.max.x + 6, 'the cover to open', 20000); await tick(1000);
  assert.ok(board.ready && board.group.visible, 'you see the port');
  const open = box();
  assert.ok(open.max.x > shut.max.x + 6 && open.min.z < shut.min.z, `it hangs outside and lower: ${[open.max.x, open.min.z]}`);
  assert.ok(Math.abs(open.min.x - shut.min.x) < 0.1 || open.min.x > shut.min.x - 0.1, 'the pin stays in its hole');
  key().click(); await until(() => key().textContent === 'Open USB cover' && box().max.distanceTo(shut.max) < 1e-4 && box().min.distanceTo(shut.min) < 1e-4, 'the cover to close', 20000);
  for (const [a, b] of [[box().min, shut.min], [box().max, shut.max]]) assert.ok(a.distanceTo(b) < 1e-4, 'back where it was');
  key().click(); await until(() => key().textContent === 'Close USB cover', 'the cover to open again', 20000);
  p.$('explore').click(); await until(() => box().max.distanceTo(shut.max) < 1e-3, 'Explore to shut it');
  assert.equal(location.hash, link, 'it is not part of the design');
});

test('the back of the Stem comes off by hand, then the battery door opens, and the back goes on with the door shut first', async () => {
  const p = await openCustomizer('glowflora-clip');
  await until(() => p.stage.parts.back.ready && p.$('busy').hidden, 'the case', 20000);
  const { back, holderFlap } = p.stage.parts, door = holderFlap.group.children[0].children[0], link = location.hash;
  const key = (re) => p.doc.querySelectorAll('button').find((b) => re.test(b.textContent) && b.textContent.length < 24);
  const start = back.group.position.clone(), turn = () => { p.stage.scene.onBeforeRender({}, p.stage.scene, p.stage.camera); return door.rotation.x; };
  assert.equal(key(/battery door$/).hidden, true, 'no way to the battery with the back on');
  key(/^Open back$/).click(); await until(() => key(/^Close back$/) && back.group.position.distanceTo(start) > 25, 'the back to come off', 20000); await tick(1600);
  assert.equal(Math.abs(turn()), 0);
  key(/^Open battery door$/).click(); await until(() => key(/^Close battery door$/) && turn() < -1.9, 'the door to open', 20000);
  key(/^Close back$/).click(); await until(() => key(/^Open back$/) && back.group.position.distanceTo(start) < 1e-6, 'the back to go on', 20000);
  assert.equal(Math.abs(turn()), 0);
  assert.equal(location.hash, link);
});

test('three modes, one at a time: Customize, Control and Explore, and nothing floats over the product but Recenter', async () => {
  const OPENS = { 'glowflora-clip': ['Open back', 'Open battery door', 'Open clip', 'Bend stem'], 'glowflora-home': [], 'smart-sprout': ['Open clip', 'Open USB cover'] };
  for (const [name, opens] of Object.entries(OPENS)) {
    const p = await openCustomizer(name), modes = p.doc.querySelectorAll('.cz-modes button'), link = location.hash;
    const at = () => [modes.find((b) => b.getAttribute('aria-pressed') === 'true').id, p.$('lights-panel').hidden, p.$('explore-panel').hidden];
    assert.deepEqual(modes.map((b) => b.textContent), ['Customize', 'Control', 'Explore'], name);
    assert.deepEqual(p.doc.querySelectorAll('.cz-acts button').map((b) => b.id), ['whole-view'], name);
    assert.deepEqual(at(), ['customize', true, true]);
    p.$('lights').click(); assert.deepEqual(at(), ['lights', false, true]);
    assert.deepEqual(p.$('lights-panel').querySelectorAll('.cz-opens button').filter((b) => !b.hidden).map((b) => b.textContent), opens, name);
    p.$('lights').click(); assert.deepEqual(at(), ['lights', false, true], 'a press on the mode you are in changes nothing');
    p.$('explore').click(); assert.deepEqual(at(), ['explore', true, false]);
    assert.ok(p.$('explore-panel').contains(p.$('details')));
    // Explore: three buttons, and the way out of Info is where you came in
    const info = p.$('details'), bar = p.$('details-bar'), dots = p.doc.querySelector('.cz-tags');
    assert.deepEqual(p.$('explore-panel').querySelectorAll('button').map((b) => b.textContent), ['Solid', 'Info', 'Take apart'], name);
    info.click(); assert.deepEqual([at()[0], bar.hidden, dots.hidden, info.textContent, info.getAttribute('aria-pressed'), p.$('explore-panel').hidden], ['explore', false, false, 'Close info', 'true', false], 'the buttons stay');
    info.click(); assert.deepEqual([at()[0], bar.hidden, dots.hidden, info.textContent, info.getAttribute('aria-pressed')], ['explore', true, true, 'Info', 'false']);
    info.click(); p.$('customize').click(); assert.deepEqual([...at(), bar.hidden, dots.hidden, info.textContent], ['customize', true, true, true, true, 'Info']);
    // Escape goes back one step at a time
    p.$('explore').click(); info.click(); p.doc.querySelectorAll('.cz-tag')[0].click();
    const esc = () => p.win.dispatchEvent({ type: 'keydown', key: 'Escape' }), open = () => p.doc.querySelectorAll('.cz-tag').some((t) => t.getAttribute('aria-pressed') === 'true');
    assert.equal(open(), true); esc(); assert.deepEqual([open(), dots.hidden], [false, false]); esc(); assert.deepEqual([dots.hidden, at()[0]], [true, 'explore']); esc(); assert.equal(at()[0], 'customize');
    assert.deepEqual([location.hash, p.errors], [link, []], name);
  }
  const p = await openCustomizer('glowflora-clip'), press = (label) => p.$('lights-panel').querySelectorAll('.cz-opens button').find((b) => b.textContent === label);
  p.$('lights').click(); press('Open battery door').click();
  await until(() => press('Close battery door') && press('Close back'), 'the back and then the door', 20000);
  press('Close back').click(); await until(() => press('Open back') && press('Open battery door'), 'both shut', 20000);
  press('Open back').click(); await until(() => press('Close back') && !p.$('whole-view').hidden, 'the back again', 20000);
  p.$('customize').click(); await until(() => p.$('whole-view').hidden && press('Open back'), 'Customize to shut it and show the whole Stem again', 20000);
});
