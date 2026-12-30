// The shared 3D stage: clicks on the model, take apart, the bar, what the view shows, and turning without a drag. The stage runs without
// WebGL here, so this checks positions, colors and controls, not the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openCustomizer, runWorker, tick, until } from './helpers/page.mjs';

let THREE;
const growing = async () => {
  const ask = await runWorker('customizer/smart-sprout/worker.js');
  let line = Promise.resolve();
  return (w, m) => { line = line.then(async () => { for (const r of await ask(m)) w.onmessage({ data: r }); }); };
};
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
const joint = (stem) => stem.group.children.find(m => m.geometry?.userData.rings);
const jointBox = (stem) => { const g = joint(stem).geometry; g.computeBoundingBox(); return g.boundingBox.clone().applyMatrix4(joint(stem).matrixWorld); };
test('the Sprout has its 30 mm stem, and an ornament of 32 mm that stands with one corner in the cup', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() }), T = p.stage.THREE, v = new T.Vector3();
  await grown(p); await until(() => p.stage.parts.stem.ready, 'the stem', 20000);
  const { ornament, stem, shell, base, usb, board } = p.stage.parts;
  for (const [solid, across] of [['dodeca', 32], ['tetra', 36]]) {
    if (p.$('solid').value !== solid) { ornament.ready = false; p.set('solid', solid); await until(() => ornament.ready && p.$('busy').hidden, solid, 60000); }
    p.stage.scene.updateMatrixWorld(true);
    // the ornament fits in a ball round its middle; for the one with 4 sides, the ball is wider than its longest edge
    const all = []; ornament.group.traverse(m => { const at = m.isMesh && m.geometry.attributes.position; for (let i = 0; at && i < at.count; i++) all.push(v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).clone()); });
    const box = new T.Box3().setFromPoints(all), cup = jointBox(stem), ball = solid === 'tetra' ? across / Math.sqrt(8 / 3) : across / 2;
    const middle = ornament.group.children[0].getWorldPosition(new T.Vector3()), far = all.reduce((most, q) => Math.max(most, q.distanceTo(middle)), 0);
    assert.ok(Math.abs(far - ball) < 0.3, `${solid}: ${(2 * far).toFixed(1)} mm`);
    const into = cup.max.z - box.min.z;
    assert.ok(into > 0 && into < 8, `${solid}: ${into.toFixed(1)} mm into the cup`);
    const whole = new T.Box3().setFromObject(stem.group);
    assert.ok(whole.max.z - whole.min.z > 35 && whole.max.z - whole.min.z < 55, `the stem is ${(whole.max.z - whole.min.z).toFixed(1)} mm with both ends`);
  }
  // the lily: one light, about as wide as the ornaments, with its closed point in the cup
  ornament.ready = false; p.set('solid', 'lily'); await until(() => ornament.ready && p.$('busy').hidden, 'the lily', 60000);
  p.stage.scene.updateMatrixWorld(true);
  const lily = new T.Box3(); ornament.group.traverse(m => { if (m.isMesh) lily.expandByObject(m, true); });
  const size = lily.getSize(new T.Vector3()), into = jointBox(stem).max.z - lily.min.z;
  assert.ok(size.x > 28 && size.x < 45 && size.z > 28 && size.z < 40, `the lily is ${size.x.toFixed(1)} mm wide and ${size.z.toFixed(1)} mm high`);
  assert.ok(into > 5 && into < 10, `the joint goes ${into.toFixed(1)} mm up round the lily`);
  assert.equal(p.$('look-inside').hidden, true);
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
      const had = joint(stem).geometry;
      if (p.$('design').value !== design) { p.set('design', design); await until(() => joint(stem).geometry !== had, design, 20000); }
      p.stage.scene.updateMatrixWorld(true);
      const what = `${solid} on ${design}`, mesh = joint(stem), { rings, turns } = mesh.geometry.userData, spot = mesh.geometry.attributes.position, top = shown(ornament.group), body = shown(stem.group).filter(m => m !== mesh);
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
      // the fold between two petals of the lily is a groove, so a few places are further from it
      gaps.sort((x, y) => x - y);
      assert.ok(gaps[Math.floor(gaps.length * 0.75)] < 0.2, `${what}: ${gaps.map(g => g.toFixed(2))}`);
    }
  }
  assert.deepEqual(p.errors, []);
});

test('Look inside cuts the Sprout and its case open and shows the boards, the wires and the battery, in the same bar', async () => {
  const p = await openCustomizer('smart-sprout', { hash: '#solid=dodeca&seed=moss', worker: await growing() }), b = p.$('look-inside'), { ornament, stem, shell, base, usb, board } = p.stage.parts;
  await grown(p); await until(() => stem.ready, 'the stem', 20000); await tick(600);
  const cutParts = [ornament, stem, shell, base, usb], cut = () => cutParts.flatMap(x => [...x.materials]).filter(m => m.clippingPlanes).length, all = () => cutParts.reduce((n, x) => n + x.materials.size, 0);
  assert.equal(board.group.visible, false, 'nobody sees the main board before the case is open');
  const at = () => [...p.stage.camera.position.toArray(), ...p.stage.controls.target.toArray()].map(v => v.toFixed(1)).join(), was = at(), link = location.hash;
  assert.deepEqual([b.hidden, b.children[1].textContent, p.$('details-bar').hidden, cut()], [false, 'Look inside', true, 0]);
  b.click(); await until(() => !p.$('details-bar').hidden && p.$('busy').hidden, 'the inside', 20000); await tick(900);
  assert.deepEqual([b.children[1].textContent, b.getAttribute('aria-expanded'), cut()], ['Close', 'true', all()]);
  assert.deepEqual([board.ready, board.group.visible, !!board.group.getObjectByName('battery')], [true, true, true]);
  // the LED board, its small parts, 12 LEDs and two wires; each LED has the color of its window
  const inside = stem.group.children.find(g => g.children.some(m => m.material?.name === 'wire')), leds = inside.children.filter(m => m.geometry.attributes.position.count === 36);
  assert.equal(inside.visible, true); assert.equal(leds.length, 12); assert.equal(inside.children.filter(m => m.material.name === 'wire').length, 2);
  const tones = new Set([...ornament.materials].filter(m => m.userData.face != null).map(m => m.emissive.getHexString()));
  for (const l of leds) assert.ok(tones.has(l.material.emissive.clone().multiplyScalar(1 / 1.6).getHexString()));
  // the board and its LEDs lie inside the ornament, and every window has one LED behind it
  p.stage.scene.updateMatrixWorld(true);
  const T = p.stage.THREE, middle = ornament.group.children[0].getWorldPosition(new T.Vector3()), out = leds.map(l => l.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(l.matrixWorld).sub(middle));
  assert.ok(out.every(v => v.length() > 9 && v.length() < 12.7));
  const windows = ornament.group.children[0].children.filter(m => m.isMesh && m.material.userData.face != null).map(m => m.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(m.matrixWorld).sub(middle));
  assert.equal(new Set(out.map(v => windows.findIndex(w => w.angleTo(v) < 0.2))).size, 12);
  const said = [p.$('detail-text').textContent];
  for (let i = 0; i < 4; i++) { p.$('detail-next').click(); said.push(p.$('detail-text').textContent); }
  assert.deepEqual(said.map((s, i) => s.startsWith(['Flex PCB ', 'Wires ', 'Flex tail ', 'Main board ', 'Battery '][i])), [true, true, true, true, true], said.join(' | '));
  b.click(); await tick(1200);
  assert.deepEqual([cut(), inside.visible || board.group.visible, p.$('details-bar').hidden, b.children[1].textContent, at(), location.hash], [0, false, true, 'Look inside', was, link]);
  // Take apart shows the whole parts, and another shape has no such board
  b.click(); await tick(900); assert.ok(cut() > 0);
  p.$('take-apart').click(); await tick(900); assert.equal(cut(), 0); assert.equal(p.$('details-bar').hidden, true);
  ornament.ready = false; p.set('solid', 'cube'); await until(() => ornament.ready && p.$('busy').hidden, 'the cube', 60000);
  assert.equal(b.hidden, true);
  assert.deepEqual(p.errors, []);
});

const PRODUCTS = ['glowflora-clip', 'glowflora-home', 'smart-sprout'];
/** The parts that are away from their place, in no order. */
const away = (p) => Object.entries(p.stage.parts).filter(([, x]) => x.group.position.distanceTo(x.home) > 0.01).map(([id]) => id);
const word = (p) => p.$('take-apart').children[1].textContent;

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

test('Take apart takes the parts off one after another, and Assemble puts them back in the opposite order', async () => {
  for (const name of PRODUCTS) {
    const p = await openCustomizer(name);
    // which parts each frame of the move changes; the same ones in a row count once
    const { applyExplode } = p.stage, spots = () => Object.fromEntries(Object.entries(p.stage.parts).map(([id, x]) => [id, x.group.position.clone()]));
    let seen = [], still = 0, was = spots();
    p.stage.applyExplode = () => {
      applyExplode();
      const now = spots(), moved = Object.keys(now).filter(id => now[id].distanceTo(was[id]) > 1e-9).sort().join('+');
      was = now;
      if (moved) { still = 0; if (moved !== seen.at(-1)) seen.push(moved); }
    };
    const record = async () => {
      seen = []; was = spots();
      p.$('take-apart').click();
      for (still = 0; still < 25; still++) await tick(80);
      return seen;
    };
    assert.equal(word(p), 'Take apart');
    const out = await record();
    const apart = away(p);
    assert.equal(word(p), 'Assemble');
    const back = await record();
    assert.deepEqual(away(p), [], `${name}: together again`);
    assert.equal(word(p), 'Take apart');
    if (name === 'glowflora-clip') {
      // the flap of the battery holder opens in its place between the front and the battery
      assert.deepEqual(out, ['calyx', 'flower', 'led', 'stem', 'clip', 'tape', 'back', 'switch', 'front']);
      assert.equal(apart.length, 9);
    }
    if (name === 'glowflora-home') assert.deepEqual(out, ['nut', 'lid', 'shell', 'collar', 'blooms+collar+frame+lid+nut+shell+stems', 'battery+board', 'band']);
    if (name === 'smart-sprout') assert.deepEqual(out, ['ornament', 'stem', 'usb', 'base', 'board']);
    assert.deepEqual(back, [...out].reverse(), name);
  }
});

test('the button turns the move round at once, from wherever it is', async () => {
  const p = await openCustomizer('glowflora-clip'), state = () => away(p);
  p.$('take-apart').click();
  assert.equal(word(p), 'Assemble', 'as soon as it is pressed');
  await until(() => state().includes('led'), 'the third part');
  await tick(100);                                       // in the middle of its move
  const at = p.stage.parts.led.group.position.clone();
  p.$('take-apart').click();
  assert.equal(word(p), 'Take apart');
  assert.ok(p.stage.parts.led.group.position.distanceTo(at) < 2, 'no jump');
  await until(() => !state().includes('led'), 'the third part back');
  assert.deepEqual(state().sort(), ['calyx', 'flower'], 'the others are still off');
  p.$('take-apart').click();
  await until(() => state().includes('stem'), 'and off again');
  p.$('take-apart').click();
  await until(() => !state().length && word(p) === 'Take apart', 'together');
});

/** What shows of these parts on the 1300 x 850 screen: the free part is from 104 (under the title) to 642 (over the bar). */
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
  assert.ok(b.y0 >= 104 && b.y1 <= 642 && b.x0 >= 0 && b.x1 <= 1300, `${what} is cut off or covered: ${box}`);
  assert.ok(Math.abs((b.x0 + b.x1) / 2 - 650) < 45 && Math.abs((b.y0 + b.y1) / 2 - 373) < 45, `${what} is off the middle: ${box}`);
  assert.ok(Math.max((b.y1 - b.y0) / 538, (b.x1 - b.x0) / 1300) > 0.72, `${what} is too small: ${box}`);
}

test('the product is large and in the middle in every view, clear of the title and the bar', async () => {
  for (const name of PRODUCTS) {
    const p = await openCustomizer(name, name === 'glowflora-clip' ? {} : { worker: name === 'smart-sprout' ? await growing() : undefined });
    THREE = p.stage.THREE;
    if (name === 'glowflora-clip') await caseReady(p); else if (name === 'smart-sprout') await grown(p); else await tick(500);
    await tick(800);
    wellPlaced(p, null, `${name}: whole`);
    for (const tab of p.doc.querySelectorAll('.cz-tabs button').filter(b => !b.hidden)) {
      tab.click(); await tick(800);
      const group = p.$(tab.getAttribute('aria-controls')), ids = group.dataset.view?.split(' ').filter(id => p.stage.parts[id].ready);
      if (ids && !ids.length) continue;                  // not grown in this test
      wellPlaced(p, ids, `${name}: ${tab.textContent}`);
      assert.equal(p.$('whole-view').hidden, !ids, `${name}: ${tab.textContent}`);
    }
    p.$('whole-view').click(); await tick(800);
    assert.equal(p.$('whole-view').hidden, true);
    p.$('take-apart').click();
    for (let same = 0, was = ''; same < 3; await tick(300)) { const now = away(p).join(); same = now && now === was ? same + 1 : 0; was = now; }      // one part at a time, each about 0.7 s
    await tick(900);
    wellPlaced(p, null, `${name}: apart`);
  }
});

test('the Stem starts from a little above, the Case tab looks from lower down, and a turned flower stays turned', async () => {
  const p = await openCustomizer('glowflora-clip');
  await caseReady(p); await tick(800);
  const { camera, controls } = p.stage;
  const side = () => camera.position.clone().sub(controls.target).normalize(), open = async (name) => { p.doc.querySelectorAll('.cz-tabs button').find(b => b.textContent === name).click(); await tick(900); };
  const start = side();
  assert.ok(start.z > 0.6, 'you look into the flower');
  await open('Case');
  assert.ok(side().z < 0.5, 'the logo faces you');
  await open('Finish');
  assert.ok(side().distanceTo(start) < 0.05, 'back to the light');
  p.doc.querySelectorAll('.cz-keys button').find(b => b.textContent === 'Turn left').click(); await tick(900);
  const turned = side();
  assert.ok(turned.distanceTo(start) > 0.2);
  await open('Color');
  assert.ok(side().distanceTo(turned) < 0.05, 'the same parts, so the same side');
});

test('the bar: one tab open at a time, a tab only where there is a choice, and the picked choice marked', async () => {
  const p = await openCustomizer('glowflora-clip');
  const tabs = () => p.doc.querySelectorAll('.cz-tabs button').filter(b => !b.hidden);
  assert.deepEqual(tabs().map(b => b.textContent), ['Color', 'Finish', 'Flower', 'Light', 'Stem', 'Case']);
  const open = () => p.doc.querySelectorAll('.cz-group').filter(g => !g.hidden).map(g => g.querySelector('legend').textContent);
  assert.deepEqual(open(), ['Color']);
  tabs().at(-1).click();
  assert.deepEqual(open(), ['Case']);
  const chips = p.doc.querySelectorAll('.cz-group').find(g => !g.hidden).querySelectorAll('.cz-chips')[0].querySelectorAll('.cz-chip');   // the first row: the color
  assert.ok(chips.length > 1);
  chips[1].click();
  assert.equal(p.$('case').value, chips[1].dataset.value);
  assert.deepEqual(chips.map(c => c.getAttribute('aria-checked')), chips.map((_, i) => String(i === 1)));
  assert.equal(p.saved('glow-flora-clip').current.settings.case, chips[1].dataset.value);
  assert.match(p.$('price').textContent, /^\$\d+\.\d\d$/);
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
  document.activeElement = p.$('take-apart');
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

test('the calyx covers the seam where the flower comes down over the stem, and nothing there is thinner than the stem, in every bend', async () => {
  const p = await openCustomizer('glowflora-clip');
  THREE = p.stage.THREE;
  await caseReady(p);
  const bend = p.doc.querySelectorAll('.cz-keys button').find(b => /Bend the stem/.test(b.textContent));
  const middle = (g, ring, i) => { const c = new THREE.Vector3(), v = new THREE.Vector3(); for (let k = 0; k < ring; k++) c.add(v.fromBufferAttribute(g.attributes.position, i + k)); return c.divideScalar(ring); };
  for (const len of ['120', '40']) {
    p.set('len', len, 'input'); await tick(60);
    for (let i = 0; i < 5; i++) {
      bend.click(); await tick(20);
      const what = `length ${len}, bend ${i}`;
      const mesh = p.stage.parts.stem.group.children[0], core = mesh.userData.core, on = core.getSpacedPoints(600), v = new THREE.Vector3();
      const tip = core.getPoint(1), up = core.getTangent(1), long = core.getLength();
      const { attributes: { position: calyx }, userData: { rings: across, turns } } = p.stage.parts.calyx.group.children[0].geometry;
      const rings = [];                                  // [place along the stem from its tip, distance from its middle]
      for (let k = 0; k < across * (turns + 1); k++) {         // its outside
        v.fromBufferAttribute(calyx, k);
        const past = v.clone().sub(tip).dot(up);
        if (past > 0) { rings.push([past, v.clone().sub(tip).addScaledVector(up, -past).length()]); continue; }
        let best = 1e9, at = 0;
        on.forEach((q, n) => { const d = q.distanceTo(v); if (d < best) { best = d; at = n; } });
        rings.push([(at / 600 - 1) * long, best]);
      }
      const near = (z, w = 0.4) => rings.filter(([a]) => Math.abs(a - z) < w).map(([, d]) => d);
      const sleeveEnd = (() => { const g = mesh.geometry, n = g.attributes.position.count; const c = middle(g, 20, n - 21); return -c.distanceTo(tip); })();
      const from = Math.min(...rings.map(([a]) => a)), to = Math.max(...rings.map(([a]) => a));
      assert.ok(Math.abs(sleeveEnd) < 0.2, `${what}: the stem's own heat shrink runs up into the flower, to ${sleeveEnd.toFixed(1)}`);
      assert.ok(from < -11 && to > 0.8, `${what}: from the stem up over the flower's base, ${from.toFixed(1)} to ${to.toFixed(1)}`);
      assert.ok(Math.min(...near(-11.5)) > 1.42 && Math.max(...near(-11.5)) < 1.6, `${what}: tight on the stem ${near(-11.5).slice(0, 3)}`);
      let below = 0;
      for (let z = -11.5; z <= 0.8; z += 0.5) {
        const all = near(z), thin = Math.min(...all), wide = Math.max(...all);
        assert.ok(thin > 1.42, `${what}: ${thin.toFixed(2)} at ${z}, never thinner than the stem`);
        assert.ok(wide > below - 0.06, `${what}: never steps in, ${wide.toFixed(2)} after ${below.toFixed(2)} at ${z}`);
        below = wide;
      }
      assert.ok(Math.min(...near(0.8)) > Math.max(...near(-11.5)) + 0.1, `${what}: flares out over the flower`);
    }
  }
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
  let left = null;
  parts.front.group.traverse(m => { const a = m.geometry?.attributes.position; for (let i = 0; a && i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).project(camera); const x = ((v.x + 1) / 2) * 1300, y = ((1 - v.y) / 2) * 850; if (!left || x < left.clientX) left = { clientX: x, clientY: y }; } });
  const shape = stemShape(p);
  tap(p, { ...left, clientX: left.clientX - 20 }); assert.equal(light(), 'Light off', 'just beside the case');
  tap(p, { clientX: 5, clientY: 5 }); assert.equal(light(), 'Light off', 'empty space');
  assert.equal(stemShape(p), shape);
});

test('the page stays simple: the short name, one bar, and no tray, panel, part list or How it works', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [dir, name, slug] of [['glowflora-clip', 'Stem', 'glow-flora-clip'], ['glowflora-home', 'Planter', 'glow-flora-home'], ['smart-sprout', 'Sprout', 'smart-sprout']]) {
    const page = readFileSync(new URL(`../customizer/${dir}/index.html`, import.meta.url), 'utf8');
    assert.ok(page.includes(`aria-controls="product-menu"><span class="sr-only">Hyphi </span>${name}<`), dir);
    // the Stem shows its details in place; the two others still link to the product page
    assert.equal(page.includes(`href="/products/${slug}/"`), dir !== 'glowflora-clip');
    assert.equal(page.match(/<section/g).length, 1, `${dir}: one bar`);
    assert.doesNotMatch(page, /how it works|CR2032|cz-sheet|cz-panel|cz-parts|<details/i, dir);
    assert.ok(page.match(/<fieldset/g).length <= 6, dir);
  }
});

test('each customizer shows the Hyphi loader until its picture is ready, and never the raw form', async () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  for (const dir of ['glowflora-clip', 'glowflora-home', 'smart-sprout']) {
    const page = read(`customizer/${dir}/index.html`);
    assert.match(page, /<main class="cz-stage is-loading" id="stage">\s*<div class="cz-load"><img src="\/brand\/motion\/hyphi-loader\.svg"/, dir);
  }
  assert.match(read('customizer/shared/stage.css'), /\.is-loading > :not\(\.cz-load\) \{ visibility: hidden/);
  assert.match(read('brand/motion/hyphi-loader.svg'), /prefers-reduced-motion:reduce/);
  const p = await openCustomizer('glowflora-clip');
  await caseReady(p);
  assert.equal(p.$('stage').classList.contains('is-loading'), false, 'the page shows once the case is there');
});

test('the lily has depth on all three products: round panels, fold shadows, and light through the folds', async () => {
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
    // the light in the flower: its own lamp on the Stem, one light in each flower's own millimetres on the other two
    if (page !== 'glowflora-clip') { assert.ok(sh.fragmentShader.includes('uLilyColor * diffuseColor.rgb') && sh.vertexShader.includes('vLilyAt = position;'), page); assert.ok(Math.max(...sh.uniforms.uLilyColor.value.toArray()) > 0, `${page}: lit`); }
    // which way the faces turn: not at all in most of the open petals, and clearly beside the folds
    const { data } = m.aoMap.image, turn = [];
    for (let i = 0; i < data.length; i += 4) turn.push(Math.hypot(data[i + 2] - 128, data[i + 3] - 128));
    assert.ok(turn.filter((x) => x < 3).length > turn.length / 5 && turn.filter((x) => x > 40).length > turn.length / 50, `${page}: ${turn.filter((x) => x < 3).length / turn.length}, ${turn.filter((x) => x > 40).length / turn.length}`);
  }
});
