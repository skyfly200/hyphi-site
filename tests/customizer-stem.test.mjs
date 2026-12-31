// The Stem's lights and its details, on the real page without WebGL: shapes, joints and controls, not the picture.
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { openCustomizer, tick, until } from './helpers/page.mjs';

const ready = (p) => until(() => p.stage.parts.clip.ready && p.$('busy').hidden, 'the case', 20000);
const bend = (p) => p.doc.querySelectorAll('.cz-keys button').find(b => /Bend stem/.test(b.textContent)).click();
/** the light's group, its fixed meshes and its joints, in its own coordinates */
function light(p) {
  const group = p.stage.parts.led.group.children[0], [body, joints] = group.children;
  return { group, body: body.children.filter(m => m.isMesh), joints };
}
const mats = (p) => { const [strip, tip, chip, epoxy, , , metal] = [...p.stage.parts.led.materials]; return { strip, tip, chip, epoxy, metal }; };
const box = (T, m) => { m.updateMatrix(); return new T.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrix); };

// the prices are hidden for now (prices in stage.js). These tests switch them on, so they stay right for the day they come back
globalThis.showPrices = true;

test('both filaments are the same rubber strip: one tab on each end, or both tabs on one end and a free end', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { strip, metal } = mats(p);
  const shape = {};
  for (const id of ['double', 'single']) {
    p.set('light', id);
    const { body } = light(p), rubber = body.filter(m => m.material === strip), tabs = body.filter(m => m.material === metal);
    assert.deepEqual([rubber.length, tabs.length, body.length], [1, 2, 3], id);
    const at = rubber[0].geometry.attributes.position, normal = rubber[0].geometry.attributes.normal, ring = 15, rows = at.count / ring, mid = [], v = new T.Vector3(), n = new T.Vector3();
    let wide = 0, long = 0, inward = 0;
    for (let i = 0; i < rows; i++) {
      const c = new T.Vector3();
      for (let k = 0; k < ring - 1; k++) c.add(v.fromBufferAttribute(at, i * ring + k));
      mid.push(c.divideScalar(ring - 1));
      if (i) long += mid[i].distanceTo(mid[i - 1]);
      for (let k = 0; k < ring; k++) { v.fromBufferAttribute(at, i * ring + k).sub(c); wide = Math.max(wide, v.length()); if (i > 5 && i < rows - 6 && n.fromBufferAttribute(normal, i * ring + k).dot(v) <= 0) inward++; }
    }
    assert.equal(inward, 0, `${id}: the outside faces out`);
    // rounded off in rubber at both ends
    for (const i of [0, rows - 1]) assert.ok(v.fromBufferAttribute(at, i * ring).distanceTo(mid[i]) < 0.01, `${id}: end ${i}`);
    const near = (end) => tabs.filter(t => box(T, t).distanceToPoint(end) < 0.6).length;
    shape[id] = { wide: wide.toFixed(2), ends: [near(mid[0]), near(mid.at(-1))], long, bend: mid.at(-1).clone().sub(mid[0]).angleTo(mid[Math.floor(rows / 2)].clone().sub(mid[0])) };
  }
  assert.equal(shape.double.wide, shape.single.wide);
  assert.deepEqual(shape.double.ends, [1, 1]);
  assert.deepEqual(shape.single.ends, [2, 0], 'no metal on the free end');
  assert.ok(shape.single.bend > 0.02 && shape.single.bend < 0.1, `the free one stands almost straight: ${shape.single.bend}`);
  assert.ok(Math.abs(shape.double.long - 40) < 4 && Math.abs(shape.single.long - 25) < 1, JSON.stringify(shape));
});

test('the stamens: three fairy lights, each a one-sided LED across two wires in a drop that slowly gets thinner', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { tip, chip, epoxy, metal } = mats(p);
  p.set('light', 'stamens');
  const { body, group } = light(p), of = (m) => body.filter(x => x.material === m), windows = of(tip), chips = of(chip), drops = of(epoxy), wires = of(metal);
  assert.deepEqual([windows, chips, drops, wires].map(l => l.length), [3, 3, 3, 6]);
  const halos = []; group.traverse(o => { if (o.userData.face) halos.push(o); });
  for (let i = 0; i < 3; i++) {
    assert.ok(box(T, drops[i]).containsBox(box(T, chips[i])), 'inside its drop');
    const out = windows[i].position.clone().sub(chips[i].position).normalize(), { face } = halos[i].userData;
    assert.ok(out.dot(face) > 0.99, 'the light is on one side of the body');
    // one wire ends at each end of the LED, and both reach the foot
    const across = new T.Vector3(0, 1, 0).applyQuaternion(chips[i].quaternion), ends = wires.slice(i * 2, i * 2 + 2).map(w => w.geometry.parameters.path.getPoint(1).sub(chips[i].position).dot(across));
    assert.ok(ends[0] * ends[1] < 0 && ends.every(e => Math.abs(Math.abs(e) - 0.66) < 0.05), `${ends}`);
  }
  for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) assert.ok(chips[a].position.distanceTo(chips[b].position) > 3.4, 'apart at the top');
  // from round to thin without a step: no point of the drop turns in faster than a third of its way down
  const at = drops[0].geometry.attributes.position, wide = new Map();
  for (let i = 0; i < at.count; i++) { const z = Math.round(at.getZ(i) * 100) / 100 || 0; wide.set(z, Math.max(wide.get(z) ?? 0, Math.hypot(at.getX(i), at.getY(i)))); }
  const down = [...wide].filter(([z, r]) => z <= 0 && r > 0).sort((a, b) => b[0] - a[0]);
  assert.ok(down.length > 15 && down[0][1] > 1.1 && down.at(-1)[1] < 0.4);
  for (let i = 1; i < down.length; i++) { const slope = (down[i - 1][1] - down[i][1]) / (down[i - 1][0] - down[i][0]); assert.ok(slope >= 0 && slope < 0.34, `${down[i]} ${slope}`); }
  // on sale later: the model shows it, the price is there, and it can't be ordered
  assert.equal(p.$('price').textContent, '$40.00');
  assert.equal(p.$('add-cart').disabled, true);
  assert.equal(p.$('add-cart').textContent, 'Coming soon');
  p.set('light', 'rgb');
  assert.deepEqual([p.$('add-cart').disabled, p.$('add-cart').textContent, p.$('price').textContent], [false, 'Add to cart', '$30.00']);
  assert.ok(p.$('light').options.some(o => o.textContent === 'Fairy light stamens +$10 (soon)' && !o.disabled));
  assert.ok(!p.doc.querySelectorAll('.cz-dock option').some(o => /morel/i.test(o.textContent)), 'the model has no morel to show');
});

test('every light stays clear of the inner petals, and the leads reach its contacts in every bend and length', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE;
  await ready(p);
  const v = new T.Vector3();
  // the free space inside the flower, from its own shape: how far it is from the middle to the first petal, at each height and direction
  const flower = p.stage.parts.flower.group.children[0], ray = new T.Raycaster(), out = new T.Vector3(), TURN = 48;
  p.stage.scene.updateMatrixWorld(true);
  const room = Array.from({ length: 34 }, (_, z) => Array.from({ length: TURN }, (_, k) => {
    ray.set(light(p).group.localToWorld(v.set(0, 0, z - 2)).clone(), out.set(Math.cos(k * 2 * Math.PI / TURN), Math.sin(k * 2 * Math.PI / TURN), 0).transformDirection(flower.matrixWorld));
    return ray.intersectObject(flower, true)[0]?.distance ?? 99;
  }));
  const free = ({ x, y, z }) => { const k = Math.atan2(y, x) / (2 * Math.PI) * TURN + TURN; return Math.min(...[Math.floor(z), Math.ceil(z)].flatMap(h => [Math.floor(k), Math.ceil(k)].map(n => room[h + 2]?.[n % TURN] ?? 99))); };
  for (const id of ['double', 'single', 'rgb', 'stamens']) {
    p.set('light', id);
    const { body } = light(p);
    let worst = 9;
    for (const m of body) { m.updateMatrix(); const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrix); if (v.z > -1.5 && v.z < 31) worst = Math.min(worst, free(v) - Math.hypot(v.x, v.y)); } }
    assert.ok(worst > -0.1, `${id} cuts ${(-worst).toFixed(2)} mm into the petals`);
    for (const len of ['120', '70', '40']) {
      p.set('len', len, 'input'); await tick(40);
      for (let i = 0; i < 5; i++) {
        bend(p); await tick(10);
        const { group, joints, body: solid } = light(p), leads = joints.children.slice(0, 4).filter(m => m.geometry.type === 'TubeGeometry');
        assert.equal(leads.length, 2);
        group.updateMatrix();
        const cores = p.stage.parts.holder.group.children.at(-1).children.slice(1).map(m => { const a = m.geometry.attributes.position, c = new T.Vector3(); for (let k = 1; k <= 7; k++) if (k < 7) c.add(v.fromBufferAttribute(a, a.count - 1 - k)); return c.divideScalar(6); });
        for (const lead of leads) {
          const path = lead.geometry.parameters.path, start = path.getPoint(0).applyMatrix4(group.matrix), end = path.getPoint(1);
          assert.ok(Math.min(...cores.map(c => c.distanceTo(start))) < 0.12, `${id} ${len} ${i}: the lead starts where the stem's wire ends`);
          assert.ok(solid.some(m => { const b = box(T, m); return b.distanceToPoint(end) < 0.05; }), `${id}: the lead ends on a contact`);
        }
      }
    }
  }
  // taken apart, the light has no solder, glue or lead on it
  p.$('explore').click(); for (let i = 0; i < 3; i++) p.$('apart-more').click();
  await until(() => p.stage.parts.led.group.position.distanceTo(p.stage.parts.led.home) > 6, 'the light off', 15000);
  p.stage.scene.onBeforeRender(null, p.stage.scene, p.stage.camera);
  assert.equal(light(p).joints.visible, false);
});

test('the color LED goes through the seven colors of the real one, in its order and at its speed', async () => {
  const p = await openCustomizer('glowflora-clip'), now = performance.now, { reduceMotion } = await import('../customizer/shared/stage.js');
  await ready(p); await until(() => p.$('busy').hidden, 'the lily');
  const inside = p.stage.parts.flower.group.children[0].children[0].material.emissive;
  /** which of the three chips are bright */
  const chips = () => { const c = inside.toArray(), top = Math.max(...c); return c.map((v, i) => (v > top * 0.35 ? 'RGB'[i] : '')).join(''); };
  let from; const at = async (s) => { performance.now = () => from + s * 1000; await tick(25); p.stage.scene.onBeforeRender(null, p.stage.scene, p.stage.camera); return chips(); };
  try {
    p.set('light', 'double'); from = now.call(performance) + 5000; await at(0);
    p.set('light', 'rgb');
    const seen = []; for (let i = 0; i < 8; i++) seen.push(await at(i * 5.83 + 1.5));
    assert.deepEqual(seen, ['R', 'G', 'B', 'RG', 'GB', 'RB', 'RGB', 'R']);
    // it holds a color, then fades into the next one, and it is never dark between two colors
    await at(0.2); const red = inside.toArray().join(); await at(2.8); assert.equal(inside.toArray().join(), red);
    for (let s = 3; s < 41; s += 0.7) { await at(s); assert.ok(Math.max(...inside.toArray()) > 0.5, `dark at ${s}`); }
    reduceMotion.matches = true; reduceMotion.dispatchEvent?.({ type: 'change' });
    p.set('light', 'double'); p.set('light', 'rgb'); assert.equal(await at(9), 'R', 'reduced motion: it stays red');
  } finally { performance.now = now; reduceMotion.matches = false; }
  assert.deepEqual(p.errors, []);
});

const spots = (tags) => tags.filter(t => t.style.opacity !== '0').map(t => t.style.transform.match(/-?[\d.]+/g).map(Number));
/** the tags stay on the screen, clear of the title and the bar, and apart from each other */
function tidy(tags, what) {
  const at = spots(tags);
  for (const [x, y] of at) assert.ok(x >= 7.9 && x <= 1300 - 77.9 && y >= 78 - 1 && y + 40 <= 642 + 1, `${what}: ${x}, ${y}`);
  for (const [i, a] of at.entries()) for (const b of at.slice(i + 1)) assert.ok(Math.abs(a[0] - b[0]) > 70 || Math.abs(a[1] - b[1]) >= 28, `${what}: two tags overlap ${a} ${b}`);
}
/** how far from its part the dot of each tag is, on the screen: 0 when it is on it */
const dotsOf = (p) => p.doc.querySelector('.cz-tags').children[0].children.filter(c => c.tagName === 'CIRCLE').map(c => ({ x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')), shown: c.style.opacity !== '0' }));

/** a card of the open level, by its name */
const cardNamed = (p, name) => p.doc.querySelectorAll('.cz-card').find(b => b.querySelector('.cz-label').textContent === name);

test('Details: six tags that say what each part does, one line in the bar with a little more behind it, and back to the same view', async () => {
  const p = await openCustomizer('glowflora-clip'), { camera, controls } = p.stage;
  await ready(p); await tick(900);
  cardNamed(p, 'Case').click(); await tick(800);
  const at = () => [...camera.position.toArray(), ...controls.target.toArray()].map(v => v.toFixed(2)).join(), was = at(), link = location.hash;
  const tags = p.doc.querySelectorAll('.cz-tag'), said = () => p.$('detail-text').textContent, act = (name) => p.$('detail-acts').children.find(b => b.textContent === name);
  assert.equal(p.doc.querySelector('.cz-tags').hidden, true);
  p.$('details').click(); await tick(900);
  const names = ['Charm', 'Posable stem', 'Switch', 'Case', 'Battery', 'Swappable back'];
  assert.deepEqual(tags.map(t => t.textContent), names);
  assert.deepEqual([p.doc.querySelector('.cz-tags').hidden, p.$('details-bar').hidden, p.$('details').getAttribute('aria-expanded')], [false, false, 'true']);
  assert.match(said(), /^Charm A folded lily/);
  assert.equal(p.$('whole-view').hidden, true, 'the whole product shows');
  p.$('detail-back').click();
  assert.match(said(), /^Charm A folded lily/, 'nothing before the first');
  const seen = [at()];
  for (const name of [...names.slice(1), names[5]]) {
    p.$('detail-next').click(); await tick(1100);
    assert.ok(said().startsWith(`${name} `), said());
    assert.equal(tags.find(t => t.getAttribute('aria-pressed') === 'true').textContent, name);
    if (seen.at(-1) !== at()) seen.push(at());
    tidy(tags, name);
    // "More" adds to the line, and takes it away again, without turning the model
    const short = said(), here = at();
    act('More').click(); assert.ok(said().startsWith(short) && said().length > short.length); act('Less').click(); assert.equal(said(), short); await tick(50); assert.equal(at(), here);
    assert.doesNotMatch(said(), /bluetooth|\bble\b|morel/i);
  }
  assert.equal(seen.length, 6, 'the model turns for each one');
  // the switch works from its tag
  tags[2].click(); act('Switch it off').click();
  assert.equal(p.$('status').textContent, 'Light off'); act('Switch it on').click(); assert.equal(p.$('status').textContent, 'Light on');
  tags[1].click();
  assert.match(said(), /^Posable stem /);
  p.$('detail-next').focus();
  p.win.dispatchEvent({ type: 'keydown', key: 'ArrowRight' });
  assert.match(said(), /^Switch /);
  p.win.dispatchEvent({ type: 'keydown', key: 'Escape' }); await tick(800);
  assert.deepEqual([p.doc.querySelector('.cz-tags').hidden, p.$('details-bar').hidden, p.$('details').getAttribute('aria-expanded'), document.activeElement.id], [true, true, 'false', 'details']);
  assert.equal(at(), was, 'the same view');
  assert.equal(location.hash, link, 'the same design');
  // the tags follow the picked options
  p.set('topper', 'cube'); await until(() => p.stage.parts.flower.group.children[0].children[1].children.length, 'the cube');
  p.$('details').click(); await tick(100); assert.match(said(), /^Charm A simple cube /);
  assert.deepEqual(p.errors, []);
});

test('the tags ride on their parts while the model turns and comes apart, and let go of a part you can\'t see', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { camera, controls, parts } = p.stage, tags = p.doc.querySelectorAll('.cz-tag');
  await ready(p); await tick(600);
  p.$('details').click(); await tick(900);
  /** the dots of the flower, the stem, the switch and the back lie on a part that is there */
  const check = (what) => {
    p.stage.scene.updateMatrixWorld(true);
    const dots = dotsOf(p), ray = new T.Raycaster();
    let shown = 0;
    for (const [k, ids] of [[0, ['flower']], [1, ['stem']], [2, ['switch']], [3, ['front', 'back']], [5, ['clip']]]) {
      if (!dots[k].shown) continue;
      shown++;
      ray.setFromCamera(new T.Vector2((dots[k].x / 1300) * 2 - 1, 1 - (dots[k].y / 850) * 2), camera);
      // within a few pixels: the thin parts have edges
      const near = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].some(([x, y]) => { ray.setFromCamera(new T.Vector2(((dots[k].x + x) / 1300) * 2 - 1, 1 - ((dots[k].y + y) / 850) * 2), camera); let q = ray.intersectObject(p.stage.device, true).find(h => h.object.isMesh && h.object.material.opacity > 0.3)?.object; while (q && !q.userData.part) q = q.parent; return ids.includes(q?.userData.part); });
      assert.ok(near, `${what}: the dot of ${tags[k].textContent} is on its part`);
    }
    tidy(tags, what);
    return shown;
  };
  assert.equal(check('from the front'), 5);
  const turnBy = async (a) => { const d = camera.position.clone().sub(controls.target).applyAxisAngle(new T.Vector3(0, 0, 1), a); camera.position.copy(controls.target).add(d); controls.update(); p.stage.markDirty(); await tick(900); };
  for (const a of [0.8, 0.8, 0.8, 0.8]) { await turnBy(a); assert.ok(check(`turned by ${a}`) >= 3); }
  // a part behind the product: its line and dot are gone
  tags[3].click(); await tick(1200);
  const dots = dotsOf(p), clipSeen = dots[5].shown;
  camera.position.set(0, -160, 20).add(new T.Vector3(controls.target.x, 0, 0)); controls.target.set(0, 0, 20); controls.update(); p.stage.markDirty(); await tick(1500);
  assert.ok(clipSeen || !dotsOf(p)[5].shown);
  assert.deepEqual(p.errors, []);
});

test('in Explore the tags float over what is see-through or taken off, a tap says what one is, and the view stays yours', async () => {
  const p = await openCustomizer('glowflora-clip'), { camera, controls, parts } = p.stage, tags = p.doc.querySelectorAll('.cz-tag');
  await ready(p); await tick(600);
  const layer = p.doc.querySelector('.cz-tags'), chip = (label) => p.$('explore-panel').querySelectorAll('.cz-chip').find(b => b.textContent === label), at = () => [...camera.position.toArray(), ...controls.target.toArray()].map(v => v.toFixed(2)).join();
  const shown = () => tags.filter(t => t.style.opacity > 0.9).length, back = [...parts.back.materials][0];
  p.$('explore').click(); await tick(300);
  assert.equal(layer.hidden, true, 'whole and solid: no tags in the way');
  chip('See-through').click(); await tick(1300);
  assert.deepEqual([layer.hidden, p.$('details-bar').hidden, p.$('details').getAttribute('aria-expanded')], [false, true, 'false']);
  assert.ok(shown() >= 5, String(shown())); tidy(tags, 'see-through');
  const was = at();
  tags[4].click(); await tick(700);
  assert.match(p.$('detail-text').textContent, /^Battery /);
  assert.deepEqual([p.$('details-bar').hidden, at(), p.$('explore-panel').hidden], [false, was, false]);
  tags[4].click(); assert.equal(p.$('details-bar').hidden, true, 'a second tap closes its line');
  // a back that is swapped here is see-through too
  tags[5].click(); p.$('detail-acts').children.find(b => /^Swap to magnet/.test(b.textContent)).click(); await tick(5200);
  assert.deepEqual([parts.clip.group.visible, back.transparent, back.opacity.toFixed(2)], [false, true, '0.16']);
  chip('Solid').click(); await tick(700);
  assert.deepEqual([layer.hidden, back.transparent, back.opacity, back.depthWrite, parts.clip.group.visible], [true, false, 1, true, true], 'as before, with the picked back');
  for (let i = 0; i < 3; i++) { p.$('apart-more').click(); await tick(500); }
  // a tag that has to pass another one slides slowly on a busy computer: wait until they all stand still
  for (let was = '', i = 0; i < 60; i++) { await tick(500); const now = JSON.stringify(spots(tags)); if (now === was && i > 5) break; was = now; }
  assert.equal(layer.hidden, false); tidy(tags, 'three parts off');
  p.$('customize').click(); await tick(1200);
  assert.deepEqual([layer.hidden, p.$('details-bar').hidden, back.opacity], [true, true, 1]);
  // Details opens from Explore, and Explore from Details
  p.$('explore').click(); chip('See-through').click(); await tick(700); p.$('details').click(); await tick(900);
  assert.deepEqual([layer.hidden, p.$('details-bar').hidden, p.$('explore-panel').hidden, p.$('details').getAttribute('aria-expanded')], [false, false, true, 'true']);
  p.$('explore').click(); await tick(300);
  assert.deepEqual([layer.hidden, p.$('details-bar').hidden, p.$('details').getAttribute('aria-expanded')], [true, true, 'false']);
  assert.deepEqual(p.errors, []);
});

test('Backs: pick one or more; the arms bend out, the back slides off the bottom, and the next one slides on', async () => {
  const p = await openCustomizer('glowflora-clip'), { parts } = p.stage;
  await ready(p); await tick(300);
  cardNamed(p, 'Case').click(); cardNamed(p, 'Back side').click();
  const chips = () => p.doc.querySelectorAll('.cz-card'), picked = () => chips().filter(b => b.getAttribute('aria-checked') === 'true').map(b => b.querySelector('.cz-label').textContent), hides = () => [parts.clip.group.visible, parts.tape.group.visible, parts.back.group.visible];
  assert.deepEqual(chips().map(b => b.textContent), ['Clip back', 'Magnet back', 'Blank back']);
  assert.deepEqual(chips().map(b => b.classList.contains('is-soon')), [false, true, true]);
  assert.deepEqual([picked(), hides()], [['Clip back'], [true, true, true]]);
  chips()[0].click(); assert.deepEqual(picked(), ['Clip back'], 'one back at least');
  assert.equal(p.$('add-cart').disabled, false);
  const home = parts.back.group.position.clone(), low = [], arms = [];
  const material = [...parts.back.materials][0], sh = { uniforms: {}, vertexShader: '', fragmentShader: '' }; material.onBeforeCompile(sh);
  chips()[1].click();
  assert.deepEqual([picked(), p.$('add-cart').disabled, p.$('add-cart').textContent, /\.cm(\.|$)/.test(location.hash.replace(/&m=.*/, ''))], [['Clip back', 'Magnet back'], true, 'Coming soon', true]);
  assert.equal(p.$('cart-reason').textContent, '', '"Coming soon" says enough');
  for (let i = 0; i < 260 && (i < 60 || low.at(-1) !== 0 || arms.at(-1) || parts.clip.group.visible); i++) { await tick(20); low.push(Number((parts.back.group.position.z - home.z).toFixed(3))); arms.push(sh.uniforms.uArms.value); if (parts.clip.group.visible) assert.deepEqual(parts.clip.group.position.toArray().map(v => v.toFixed(2)), parts.back.group.position.toArray().map(v => v.toFixed(2)), 'the clip goes with its back'); }
  assert.ok(Math.max(...arms) > 1.4 && Math.max(...arms) < 1.5, 'the arms bend 1.45 mm, more than the 1.3 mm of the catch');
  assert.ok(low.every((z, i) => z > -0.01 || arms[i] > 1.4 || z < -2.9), 'the back only slides in its rails while the arms are out');
  assert.ok(Math.min(...low) < -25, 'and it leaves below');
  assert.deepEqual([low.at(-1), arms.at(-1), hides(), material.transparent, material.opacity], [0, 0, [false, false, true], false, 1]);
  // take one away again, and the one that is left goes on
  chips()[0].click(); chips()[2].click(); chips()[1].click();
  assert.deepEqual(picked(), ['Blank back']);
  await tick(6500);
  assert.deepEqual([hides(), parts.back.group.position.z], [[false, false, true], home.z]);
  // a link brings the backs along
  const again = await openCustomizer('glowflora-clip', { hash: location.hash }); await ready(again).catch(() => {});
  cardNamed(again, 'Case').click(); cardNamed(again, 'Back side').click();
  assert.deepEqual(again.doc.querySelectorAll('.cz-card').filter(b => b.getAttribute('aria-checked') === 'true').map(b => b.getAttribute('aria-label')), ['Blank back, coming soon']);
  assert.equal(again.stage.parts.clip.group.visible, false);
  assert.deepEqual([...p.errors, ...again.errors], []);
});

test('the light shines up and out of the flower, its petals block it, and the glare depends on where you look from', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { scene } = p.stage;
  await ready(p);
  const petals = [], flower = p.stage.parts.flower.group;
  flower.traverse(m => { if (m.isMesh) petals.push(m); });
  const lamp = petals[0].material.userData.lamp, { uLampAt, uLampCone, uLampColor } = lamp.uniforms, bright = () => uLampColor.value[0].r + uLampColor.value[0].g + uLampColor.value[0].b;
  // it finds its place in the shader of three.js, once, and no other lamp gets to the petals from inside the case
  {
    const sh = { uniforms: {}, vertexShader: T.ShaderLib.physical.vertexShader, fragmentShader: T.ShaderLib.physical.fragmentShader };
    petals[0].material.onBeforeCompile(sh, p.stage.renderer);
    for (const piece of ['float lampSees( vec3 p )', 'RE_Direct( lampLight']) assert.equal(sh.fragmentShader.split(piece).length, 2, piece);
    assert.ok(!sh.fragmentShader.includes('NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )') && !sh.fragmentShader.includes('NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'));
  }
  const power = p.doc.querySelectorAll('.cz-keys button').find(b => /Turn lights/.test(b.textContent));
  for (const id of ['double', 'single', 'rgb', 'stamens']) {
    p.set('light', id);
    const { group } = light(p), lamps = [], at = new T.Vector3(), up = new T.Vector3();
    scene.updateMatrixWorld(true);
    scene.onBeforeRender(null, scene, p.stage.camera);
    scene.traverse(o => { if (o.isPointLight || o.isSpotLight) lamps.push(o); });
    assert.equal(lamps.length, 0, 'none that shines all round through the walls');
    assert.ok(bright() > 0 && uLampAt.value.x === 0 && uLampAt.value.z > 30 && uLampAt.value.z < 50, `${id}: in the heart of the lily`);
    assert.ok(uLampCone.value.x > 0 && uLampCone.value.y > uLampCone.value.x, `${id}: nothing behind it`);
    group.getWorldPosition(at);
    up.set(0, 0, 1).transformDirection(group.matrixWorld);
    at.addScaledVector(up, uLampAt.value.z - 22);
    // the glare, from the side and straight down
    const glare = (dir) => {
      const cam = new T.PerspectiveCamera(30, 1, 1, 4000), out = [];
      cam.position.copy(at).addScaledVector(dir, 150); cam.lookAt(at); cam.updateMatrixWorld(true);
      scene.onBeforeRender(null, scene, cam);
      group.traverse(o => { if (o.isSprite) out.push(o); });
      const on = out.filter(o => o.material.color.r + o.material.color.g + o.material.color.b > 0);
      return { size: Math.max(...on.map(o => o.scale.x)), sum: on[0].material.color.r + on[0].material.color.g + on[0].material.color.b };
    };
    const side = glare(new T.Vector3(1, 0, 0).cross(up).normalize()), down = glare(up);
    assert.ok(side.size <= 9.01, `${id}: from the side it stays inside the petals`);
    assert.ok(down.size > 1.5 * side.size && down.sum > 1.1 * side.sum, `${id}: it only dazzles from straight above`);
  }
  // the petals glow from inside with it
  assert.ok(petals[0].material.emissive.r > 0);
  power.click();
  const { group } = light(p);
  scene.onBeforeRender(null, scene, p.stage.camera);
  assert.equal(bright(), 0);
  assert.equal(petals[0].material.emissive.getHex(), 0);
  group.traverse(o => { for (const c of [o.material?.emissive, o.isSprite && o.material.color]) if (c) assert.equal(c.getHex(), 0); });
});

test('the lily is the finished fold on the 100 mm sheet, and the calyx holds the closed point', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE;
  const group = p.stage.parts.flower.group.children[0], [lily] = group.children;
  const v = new T.Vector3(), n = new T.Vector3(), calyx = p.stage.parts.calyx.group.children[0], ray = new T.Raycaster();
  // the sizes of the model, which the page uses as it is; the sheet has a 10 mm hole, so the flower starts 4.7 mm above the point
  {
    const { position, normal, uv, uv1 } = lily.geometry.attributes, box = new T.Box3().setFromBufferAttribute(position), size = box.getSize(new T.Vector3());
    [size.x, size.y, box.max.z].forEach((x, k) => assert.ok(Math.abs(x - [57.0, 57.0, 55.45][k]) < 0.25, `${x}`));
    assert.ok(Math.abs(box.min.z - 4.7) < 0.35, `starts at ${box.min.z}`);
    // the space between the layers takes twice the triangles of the flat fold: 39,399. Four of these are on the Planter, so no more than this
    assert.ok(position.count / 3 < 40000, 'light enough for a phone');
    assert.ok([normal, uv, uv1].every(a => a.count === position.count));
    assert.equal(lily.material.map.channel, 0); assert.equal(lily.material.bumpMap.channel, 1);
    // the folds are shaded by the shape itself: open petals get nearly all the light of the room, the folds inside get little
    const { aoMap } = lily.material, shade = Array.from({ length: aoMap.image.data.length / 4 }, (_, k) => aoMap.image.data[k * 4]).sort((a, b) => a - b), part = (f) => shade[Math.floor(f * (shade.length - 1))];
    assert.equal(aoMap.channel, 2); assert.equal(lily.geometry.attributes.uv2.count, position.count);
    assert.ok(part(0.1) < 110 && part(0.9) > 190, `from ${part(0.1)} to ${part(0.9)}`);
    // each face shows its front along its normals
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    let wrong = 0;
    for (let i = 0; i < position.count; i += 3) { a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, i + 1).sub(a); c.fromBufferAttribute(position, i + 2).sub(a); b.cross(c); let faces = 0; for (let k = i; k < i + 3; k++) faces += b.dot(n.fromBufferAttribute(normal, k)); if (faces < 0) wrong++; }
    assert.ok(wrong < position.count / 3 / 100, `${wrong} faces turned`);
    // the petal tips are cut straight across, with no notch. The two halves of the inner layer lie over each other a little at the tip, so one side is a sheet higher
    const tip = new T.Mesh(lily.geometry, new T.MeshBasicMaterial()), down = new T.Vector3(), look = new T.Raycaster();
    for (let k = 0; k < 4; k++) {
      const out = new T.Vector3(Math.cos(k * Math.PI / 2), Math.sin(k * Math.PI / 2), 0), aside = new T.Vector3(-out.y, out.x, 0);
      const far = [-0.7, -0.35, 0.02, 0.35, 0.7].map((w) => { look.set(new T.Vector3(0, 0, 51.89 + 5 + 0.25).addScaledVector(out, 28.28 + 5 - 0.25).addScaledVector(aside, w), down.copy(out).negate().setZ(-1).normalize()); return look.intersectObject(tip)[0]?.distance; });
      assert.ok(Math.max(...far) - Math.min(...far) < 0.45, `petal ${k}: ${far}`);
    }
    for (const len of ['120', '40']) {
      p.set('len', len, 'input'); await tick(40);
      for (let i = 0; i < 5; i++) {
        bend(p); await tick(10);
        p.stage.scene.updateMatrixWorld(true);
        calyx.material.side = lily.material.side = T.DoubleSide;
        // looking in from all sides: the cup is always the first thing round the base of the flower, and the lily just above it
        for (const [z, first] of [[-4.5, 'calyx'], [-2, 'calyx'], [1, 'calyx'], [4, 'calyx'], [8.5, 'lily']]) for (let k = 0; k < 16; k++) {
          const at = k * Math.PI / 8 + 0.01;
          n.set(Math.cos(at), Math.sin(at), 0).transformDirection(group.matrixWorld);
          ray.set(group.localToWorld(v.set(0, 0, z)).addScaledVector(n, 12), n.negate());
          assert.equal({ [calyx.id]: 'calyx', [lily.id]: 'lily' }[ray.intersectObjects([calyx, lily])[0]?.object.id], first, `${len} ${i}: ${z} mm, side ${k}`);
        }
      }
    }
  }
  // the petal tips are no choice any more; a link that still holds them opens, with the rest of its design
  assert.equal(p.$('tips'), null);
  const old = await openCustomizer('glowflora-clip', { hash: '#d=1.red.glossy.d.lily.bp.80.h' });
  assert.deepEqual([['color', 'finish', 'case', 'len'].map(id => old.$(id).value), old.errors], [['red', 'glossy', 'black-purple', '80'], []]);
});

test('the Planter wears the same lily, and its blooms do not run through each other', async () => {
  const p = await openCustomizer('glowflora-home'), T = p.stage.THREE;
  // a sheet of 150 mm on the usual plant; the smaller flower and the two other stem shapes are there to pick
  assert.deepEqual([p.$('blooms').value, p.$('flower').value, p.$('plant').value], ['4', '150', 'standard']);
  await until(() => p.$('price').textContent, 'the price');
  assert.deepEqual([p.$('price').textContent, [...p.$('blooms').options].map(o => o.textContent)], ['$333.00', ['3 blooms \u2212$18', '4 blooms', '5 blooms +$12']]);
  assert.deepEqual(['flower', 'plant'].map(id => [...p.$(id).options].map(o => o.textContent)), [['Large flowers', 'Medium flowers'], ['Standard', 'Open', 'Upright']]);
  const wide = { 150: 85.5, 120: 68.4 }, size = new T.Vector3();
  for (const [n, plant, sheet] of ['3', '4', '5'].flatMap(n => [...['standard', 'open', 'upright'].map(plant => [n, plant, '150']), [n, 'standard', '120']])) {
    p.set('blooms', n); p.set('plant', plant); p.set('flower', sheet); await tick(20);
    p.stage.scene.updateMatrixWorld(true);
    const lilies = [];
    p.stage.parts.blooms.group.traverse(m => { if (m.isMesh && !m.geometry.index) lilies.push(m); });
    assert.equal(lilies.length, Number(n));
    for (const m of lilies) { new T.Box3().setFromBufferAttribute(m.geometry.attributes.position).getSize(size); assert.ok(Math.abs(size.x * m.parent.scale.x - wide[sheet]) < 0.4, `${sheet}: ${size.x * m.parent.scale.x} mm wide`); }
    // the 1.5 mm cells of space that each flower goes through: none of them is shared
    const cells = lilies.map(m => {
      const at = m.geometry.attributes.position, own = new Set(), v = [0, 1, 2].map(() => new T.Vector3()), q = new T.Vector3();
      for (let i = 0; i < at.count; i += 3) {
        v.forEach((c, k) => c.fromBufferAttribute(at, i + k).applyMatrix4(m.matrixWorld));
        const n = Math.ceil(Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0])));
        for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) {
          q.set(0, 0, 0).addScaledVector(v[0], a / n).addScaledVector(v[1], b / n).addScaledVector(v[2], (n - a - b) / n);
          own.add(`${Math.floor(q.x / 1.5)},${Math.floor(q.y / 1.5)},${Math.floor(q.z / 1.5)}`);
        }
      }
      return own;
    });
    cells.forEach((one, i) => cells.slice(i + 1).forEach((two, k) => assert.equal([...one].filter(c => two.has(c)).length, 0, `${n} blooms, ${plant}, ${sheet}: ${i} and ${i + 1 + k}`)));
  }
  // the glow band goes down to the table, and its light too: all the way round, brightest just outside it, and gone when the light is off
  const band = new T.Box3().setFromObject(p.stage.parts.band.group), pool = p.stage.scene.children.find(m => m.isMesh && m.geometry.attributes.color), glow = pool.geometry.attributes.color, last = glow.count - 1;
  assert.ok(Math.abs(band.min.z) < 0.01 && band.max.z > 14, `the band is from ${band.min.z} to ${band.max.z}`);
  p.set('effect', 'solid'); await tick(20);
  assert.ok(glow.getZ(0) > 0.1); assert.ok(glow.getZ(last) < 1e-6);
  // the flower size and the stem shape come back from the saved design, and from a link that still holds the petal tips
  p.set('flower', '120'); p.set('plant', 'open'); await tick(20);
  const { tips, flower, plant } = p.saved('glow-flora-home').current.settings;
  assert.deepEqual([tips, flower, plant], [undefined, '120', 'open']);
  const again = await openCustomizer('glowflora-home', { disk: p.disk });
  assert.deepEqual(['tips', 'flower', 'plant'].map(id => again.$(id)?.value), [undefined, '120', 'open']);
  const old = await openCustomizer('glowflora-home', { hash: '#d=1.fern.x.x.20.10.3.black.gold.1.h.120.u' });
  assert.deepEqual([['blooms', 'flower', 'plant'].map(id => old.$(id).value), old.errors], [['3', '120', 'upright'], []]);
});

test('each light falls in its own way in the lily and in a polytope, with the same mean glow', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { CAST, panelOf, aimCast, castWindows } = await import('../customizer/shared/light-cast.js');
  await ready(p); await until(() => p.$('busy').hidden, 'the lily');
  const petals = p.stage.parts.flower.group.children[0].children[0].material, { uLilyCast, uLilyPick, uLilyLevel } = petals.userData.cast.uniforms, { data } = uLilyCast.value.image, seen = new Set();
  const { uLampAt, uLampCone } = petals.userData.lamp.uniforms;
  // every piece finds its place in the shader of three.js, once
  const compiled = (m, lib) => { const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; m.onBeforeCompile(sh, p.stage.renderer); return sh; };
  assert.equal(compiled(petals, T.ShaderLib.physical).fragmentShader.split('totalEmissiveRadiance *= diffuseColor.rgb * ( uLilyLevel').length, 2);
  for (const [k, id] of ['double', 'single', 'rgb', 'stamens'].entries()) {
    p.set('light', id); await tick(20);
    assert.deepEqual([uLilyPick.value.toArray(), uLampAt.value.z, uLampCone.value.x], [[0, 1, 2, 3].map(i => +(i === k)), 22 + CAST[id].spot[0], Math.cos(CAST[id].spot[1])]);
    let sum = 0; for (let i = k; i < data.length; i += 4) sum += (data[i] / 255) ** 2;
    const mean = (sum / (data.length / 4)) * uLilyLevel.value;
    assert.ok(mean > 0.05 && mean < 0.2, `${id}: ${mean.toFixed(3)}`);
    seen.add([...data].filter((_, i) => i % 4 === k).slice(5000, 5200).join());
  }
  assert.equal(seen.size, 4, 'no two alike');
  // a polytope: the points of the light in its middle, and the mean over the windows stays 1
  const ball = new T.IcosahedronGeometry(14, 2).translate(0, 0, 16), m = castWindows(new T.MeshStandardMaterial()), { uCastAt, uCastCount, uCastNorm, uCastFill } = m.userData.cast;
  assert.equal(compiled(m, T.ShaderLib.standard).fragmentShader.split('totalEmissiveRadiance *= uCastNorm').length, 2);
  for (const id of ['double', 'single', 'rgb', 'stamens', 'cone']) {
    aimCast(m, CAST[id], ball, 1);
    assert.deepEqual([uCastCount.value, uCastAt.value[0].z - 1], [CAST[id].at.length, CAST[id].at[0][2]]);
    assert.ok(uCastNorm.value > 0 && uCastFill.value === 0.5, id);
  }
  // a panel of the Sprout: its LED is behind the middle and faces out
  const { at: [at], axis: [axis] } = panelOf(new T.PlaneGeometry(10, 10).translate(0, 0, 20), 1.6);
  assert.deepEqual([at, axis], [[0, 0, 18.4], [0, 0, 1]]);
  // taken apart, the light is out of the flower, and the flower does not glow
  p.$('explore').click(); for (let i = 0; i < 2; i++) p.$('apart-more').click();
  await until(() => { p.stage.scene.updateMatrixWorld(true); p.stage.scene.onBeforeRender(null, p.stage.scene, p.stage.camera); return petals.emissive.getHex() === 0; }, 'dark', 15000);
  assert.deepEqual(p.errors, []);
});

test('the see-through Stem: a hint of the charm stays, a new color keeps the view, and its shade fades with it', async () => {
  const p = await openCustomizer('glowflora-clip'), group = p.stage.parts.flower.group.children[0], [lily] = group.children;
  await ready(p); await until(() => p.$('busy').hidden, 'the lily');
  const { uLampStop } = lily.material.userData.lamp.uniforms, shade = uLampStop.value, chip = (name) => p.$('explore-panel').querySelectorAll('.cz-chip').find(b => b.textContent === name);
  const solid = () => assert.deepEqual([group.visible, lily.material.opacity, lily.material.transparent, lily.material.depthWrite, uLampStop.value], [true, 1, false, true, shade]);
  solid();
  p.$('explore').click(); chip('See-through').click(); await tick(700);
  assert.ok(group.visible && lily.material.transparent && lily.material.opacity > 0.1 && lily.material.opacity < 0.3, 'a hint of the charm stays');
  assert.ok(uLampStop.value < shade * 0.5, 'and hardly any shade of it');
  p.set('color', [...p.$('color').options].filter(o => !o.disabled)[1].value); await tick(20);
  assert.ok(lily.material.opacity < 0.3);
  assert.equal(light(p).group.visible, true, 'the light stays');
  // two quick presses end where the last one says, and Details shows every part
  chip('Solid').click(); chip('See-through').click(); await tick(700); assert.ok(lily.material.opacity < 0.3);
  p.$('details').click(); await tick(700); solid();
  assert.equal(p.$('explore-panel').hidden, true);
  assert.deepEqual(p.errors, []);
});

test('the holographic finishes: plain gloss with one of four designs, a light goes slowly round it, and waits while the model is touched', async () => {
  const { reduceMotion } = await import('../customizer/shared/stage.js');
  const p = await openCustomizer('glowflora-clip');
  await ready(p); await until(() => p.$('busy').hidden, 'the lily');
  const petals = p.stage.parts.flower.group.children[0].children[0].material, { uHolo, uHoloDesign, uHoloLight } = petals.userData.holo;
  const canvas = p.$('canvas'), at = () => uHoloLight.value.toArray().join(), touch = (type) => { const e = new Event(type, { bubbles: true }); Object.assign(e, { clientX: 5, clientY: 5, pointerId: 1, button: 0 }); return e; };
  const moves = async (ms = 250) => { const was = at(); await tick(ms); return at() !== was; };
  p.set('light', 'double');
  for (const finish of ['textured', 'glossy']) { p.set('finish', finish); await tick(20); assert.deepEqual([uHolo.value, await moves()], [0, false], finish); }
  // apart from the design, each one is the glossy finish
  const gloss = () => [petals.roughness, petals.clearcoat, petals.iridescence, petals.metalness, petals.bumpMap], plain = gloss();
  for (const [i, finish] of ['holo-shards', 'holo-stars', 'holo-swirl', 'holo-waves'].entries()) {
    p.set('finish', finish); await tick(5);
    assert.deepEqual([uHoloDesign.value, uHolo.value > 0, gloss()], [i, true, plain], finish);
  }
  assert.deepEqual([...p.$('finish').options].map(o => o.textContent), ['Textured', 'Glossy', 'Holo shards', 'Holo stars', 'Holo swirl', 'Holo waves']);
  assert.ok(uHolo.value > 0 && await moves(), 'it moves by itself');
  // one turn takes about 14 seconds
  const angle = () => Math.atan2(uHoloLight.value.y, uHoloLight.value.x), a = angle(), t = performance.now(); await tick(400);
  const speed = ((angle() - a + 9 * Math.PI) % (2 * Math.PI) - Math.PI) / ((performance.now() - t) / 1000);
  assert.ok(speed > 0.1 && speed < 0.6, `slow: ${speed.toFixed(2)} rad/s`);
  p.stage.controls.dispatchEvent({ type: 'start' }); await tick(20);
  assert.equal(await moves(), false, 'still while it is turned');
  p.stage.controls.dispatchEvent({ type: 'end' }); await tick(20);
  assert.equal(await moves(), false, 'and for a moment after');
  await tick(2600);
  assert.equal(await moves(), true, 'then it goes on');
  reduceMotion.matches = true;
  try { await tick(20); assert.equal(await moves(), false, 'reduced motion'); assert.ok(uHolo.value > 0, 'the colors stay'); } finally { reduceMotion.matches = false; }
  // a link from before the designs had names still opens a holographic flower
  const old = await openCustomizer('glowflora-clip', { hash: '#color=pink&finish=holographic' });
  assert.deepEqual([old.$('finish').value, old.$('color').value], ['holo-waves', 'pink']);
  assert.deepEqual(p.errors, []);
});

test('the hole in the case is filled: the cover of the stem goes down into it, and a blob of glue stays on the holder', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { stem, holder } = p.stage.parts, HOLE = 2.5, TOP = 42.9;
  await ready(p);
  for (const [cover, color, length] of [['shrink', 'black', '120'], ['shrink', 'white', '40'], ['nylon', 'blue', '80']]) {
    p.set('cover', cover); p.set('covercolor', color); p.set('len', length); await tick(60);
    p.stage.scene.updateMatrixWorld(true);
    let blob; holder.group.traverse(o => { if (o.name === 'blob') blob = o; });
    const glue = new T.Box3().setFromObject(blob), foot = new T.Box3().setFromObject(stem.group.children[0].children[0]), wide = (b) => Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2;
    assert.ok(glue.max.z < TOP && glue.max.z > TOP - 1 && wide(glue) <= HOLE, `${cover}: in the hole, under its edge: ${glue.max.z}, ${wide(glue)}`);
    assert.ok(foot.min.z < glue.max.z - 0.8 && wide(foot) < HOLE - 0.4 && wide(foot) > 1.6, `${cover}: the cover ends in the glue: ${foot.min.z}, ${wide(foot)}`);
    assert.equal(blob.material.transparent, false, 'no wire shows through');
  }
  assert.deepEqual(p.errors, []);
});

test('a closed shape offers two lights; the lily keeps all four, and an old link with another pair opens with the double-ended filament', async () => {
  const lights = (p) => p.$('light').options.filter(o => !o.disabled).map(o => o.value);
  let p = await openCustomizer('glowflora-clip');
  assert.deepEqual(lights(p), ['double', 'single', 'rgb', 'stamens']);
  p.set('light', 'stamens'); assert.equal(p.$('price').textContent, '$40.00');
  p.set('topper', 'cube'); await tick(60);
  assert.deepEqual([lights(p), p.$('light').value, p.$('price').textContent], [['double', 'rgb'], 'double', '$30.00']);
  p.set('light', 'rgb'); p.set('topper', 'octa'); await tick(60);
  assert.equal(p.$('light').value, 'rgb', 'a light that fits stays');
  p.set('topper', 'lily'); await tick(60);
  assert.deepEqual([lights(p).length, p.$('light').value], [4, 'rgb']);
  p = await openCustomizer('glowflora-clip', { hash: '#topper=dodeca&light=single' });
  assert.deepEqual([lights(p), p.$('light').value], [['double', 'rgb'], 'double']);
  assert.deepEqual(p.errors, []);
});

test('Cards: three levels, one at a time; each option has a picture that matches what is picked, and every picture is there', async () => {
  const p = await openCustomizer('glowflora-clip'), all = () => p.doc.querySelectorAll('.cz-card'), names = () => all().map(b => b.querySelector('.cz-label').textContent), title = () => p.$('cz-level').textContent;
  const pictures = () => all().map(b => b.querySelector('img').src.split('/').pop()), here = () => { for (const b of all()) assert.ok(existsSync(new URL(b.querySelector('img').src)), b.querySelector('img').src); };
  const head = p.doc.querySelector('.cz-head'), [back, , next] = head.children;
  assert.deepEqual([names(), head.hidden], [['Charm', 'Light', 'Stem', 'Case'], true]); here();
  cardNamed(p, 'Charm').click();
  assert.deepEqual([names(), title(), next.hidden], [['Shape', 'Pattern', 'Finish', 'Color'], 'Charm', true]); here();
  cardNamed(p, 'Pattern').click(); here();
  assert.deepEqual([title(), names().length, pictures()[1], next.getAttribute('aria-label')], ['Pattern', 7, 'petals-cells-white.webp', 'Next: Finish']);
  assert.deepEqual(all().map(b => b.classList.contains('is-soon')), [false, true, true, true, true, true, true]);
  cardNamed(p, 'Cells').click(); await tick(20);
  assert.deepEqual([all().filter(b => b.getAttribute('aria-checked') === 'true').length, p.$('petals').value, p.$('add-cart').textContent], [1, 'cells', 'Coming soon']);
  const link = location.hash; cardNamed(p, 'Cells').click(); await tick(20);
  assert.notEqual(location.hash, link, 'pressed again, the pattern is drawn anew');
  next.click(); next.click();
  assert.equal(title(), 'Color'); assert.deepEqual(pictures().slice(0, 2), ['petals-cells-white.webp', 'petals-cells-red.webp'], 'the colors show the picked pattern'); here();
  cardNamed(p, 'Red').click(); back.click(); cardNamed(p, 'Finish').click(); here();
  assert.equal(pictures()[0], 'finish-textured-red.webp');
  // a cube has no petals and no finish
  back.click(); cardNamed(p, 'Shape').click(); here(); assert.equal(next.getAttribute('aria-label'), 'Next: Pattern'); cardNamed(p, 'Cube').click(); assert.equal(next.getAttribute('aria-label'), 'Next: Color'); back.click();
  assert.deepEqual(names(), ['Shape', 'Color']); here();
  // a part with one choice goes straight to its options, and Back leads to the parts
  back.click(); cardNamed(p, 'Light').click(); here();
  assert.deepEqual([title(), pictures()], ['Light', ['light-double.webp', 'light-rgb.webp']], 'a closed shape offers two lights');
  back.click(); assert.equal(head.hidden, true);
  cardNamed(p, 'Stem').click(); here(); cardNamed(p, 'Length').click();
  assert.deepEqual([title(), names().length, p.$('length').hidden], ['Length', 0, false]);
  next.click(); next.click(); assert.deepEqual([title(), names().length, p.$('length').hidden], ['Color', 9, true]); here();
  next.click(); next.click(); assert.equal(title(), 'Edge'); here();
  assert.deepEqual(p.errors, []);
});
