// The Stem's lights and its details, on the real page without WebGL: shapes, joints and controls, not the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCustomizer, tick, until } from './helpers/page.mjs';

const ready = (p) => until(() => p.stage.parts.clip.ready && p.$('busy').hidden, 'the case', 20000);
const bend = (p) => p.doc.querySelectorAll('.cz-keys button').find(b => /Bend the stem/.test(b.textContent)).click();
/** the light's group, its fixed meshes and its joints, in its own coordinates */
function light(p) {
  const group = p.stage.parts.led.group.children[0], [body, joints] = group.children;
  return { group, body: body.children.filter(m => m.isMesh), joints };
}
const mats = (p) => { const [strip, tip, rubber, , , metal] = [...p.stage.parts.led.materials]; return { strip, tip, rubber, metal }; };
const box = (T, m) => { m.updateMatrix(); return new T.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrix); };

test('both filaments are the same rubber strip: one tab on each end, or both tabs on one end and a free end', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { strip, metal } = mats(p);
  const shape = {};
  for (const id of ['double', 'single']) {
    p.set('light', id);
    const { body } = light(p), rubber = body.filter(m => m.material === strip), tabs = body.filter(m => m.material === metal);
    assert.deepEqual([rubber.length, tabs.length, body.length], [1, 2, 3], id);
    const at = rubber[0].geometry.attributes.position, normal = rubber[0].geometry.attributes.normal, ring = 14, rows = at.count / ring, mid = [], v = new T.Vector3(), n = new T.Vector3();
    let wide = 0, long = 0, inward = 0;
    for (let i = 0; i < rows; i++) {
      const c = new T.Vector3();
      for (let k = 0; k < ring; k++) c.add(v.fromBufferAttribute(at, i * ring + k));
      mid.push(c.divideScalar(ring));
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

test('the stamens: three LEDs, each in a drop of rubber on its own thin tail, that come together at the base', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { tip, rubber } = mats(p);
  p.set('light', 'stamens');
  const { body } = light(p), leds = body.filter(m => m.material === tip), soft = body.filter(m => m.material === rubber);
  assert.deepEqual([leds.length, soft.length], [3, 6]);
  const drops = soft.filter(m => box(T, m).min.z > 10);
  for (const led of leds) assert.ok(drops.some(d => box(T, d).containsBox(box(T, led))), 'inside its drop');
  const at = leds.map(l => l.position), feet = soft.map(m => box(T, m)).filter(b => b.min.z < 3);
  for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) assert.ok(at[a].distanceTo(at[b]) > 3.4, 'apart at the top');
  assert.equal(feet.length, 3);
  // on sale later: the model shows it, the price is there, and it can't be ordered
  assert.equal(p.$('price').textContent, '$40.00');
  assert.equal(p.$('add-cart').disabled, true);
  assert.equal(p.$('add-cart').textContent, 'Coming soon');
  p.set('light', 'rgb');
  assert.deepEqual([p.$('add-cart').disabled, p.$('add-cart').textContent, p.$('price').textContent], [false, 'Add to cart', '$30.00']);
  assert.ok(p.doc.querySelectorAll('.cz-chip').some(c => c.textContent === 'Fairy light stamens +$10 (soon)'));
  assert.ok(!p.doc.querySelectorAll('.cz-chip').some(c => /morel/i.test(c.textContent)), 'the model has no morel to show');
});

test('every light stays clear of the inner petals, and the leads reach its contacts in every bend and length', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE;
  await ready(p);
  const v = new T.Vector3();
  // the free space inside the flower, from its own shape: how far it is from the middle to the first petal, at each height
  const flower = p.stage.parts.flower.group.children[0], ray = new T.Raycaster(), petals = [], out = new T.Vector3();
  p.stage.scene.updateMatrixWorld(true);
  for (let z = 7; z < 30; z++) {
    let r = 99;
    for (let k = 0; k < 24; k++) {
      ray.set(flower.localToWorld(v.set(0, 0, z)).clone(), out.set(Math.cos(k * Math.PI / 12), Math.sin(k * Math.PI / 12), 0).transformDirection(flower.matrixWorld));
      r = Math.min(r, ray.intersectObject(flower, true)[0]?.distance ?? 99);
    }
    petals[z] = r;
  }
  const free = (z) => Math.min(petals[Math.floor(z)] ?? 99, petals[Math.ceil(z)] ?? 99);
  for (const id of ['double', 'single', 'rgb', 'stamens']) {
    p.set('light', id);
    const { body } = light(p);
    let worst = 9;
    for (const m of body) { m.updateMatrix(); const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrix); if (v.z > 7.5) worst = Math.min(worst, free(v.z) - Math.hypot(v.x, v.y)); } }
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
  p.$('take-apart').click();
  await until(() => p.stage.parts.led.group.position.distanceTo(p.stage.parts.led.home) > 20, 'the light off', 15000);
  p.stage.scene.onBeforeRender();
  assert.equal(light(p).joints.visible, false);
});

test('Details: five tags on the model, one line in the bar, and back to the same view', async () => {
  const p = await openCustomizer('glowflora-clip'), { camera, controls } = p.stage;
  await ready(p); await tick(900);
  p.doc.querySelectorAll('.cz-tabs button').find(b => b.textContent === 'Case').click(); await tick(800);
  const at = () => [...camera.position.toArray(), ...controls.target.toArray()].map(v => v.toFixed(2)).join(), was = at(), link = location.hash;
  const tags = p.doc.querySelectorAll('.cz-tag'), said = () => p.$('detail-text').textContent;
  assert.deepEqual(tags.map(t => t.textContent), ['Flower', 'Light', 'Stem', 'Clip', 'Battery']);
  assert.equal(p.doc.querySelector('.cz-tags').hidden, true);
  p.$('details').click(); await tick(800);
  assert.deepEqual([p.doc.querySelector('.cz-tags').hidden, p.$('details-bar').hidden, p.$('details').textContent, p.$('details').getAttribute('aria-expanded')], [false, false, 'Close', 'true']);
  assert.match(said(), /^Flower /);
  assert.equal(p.$('whole-view').hidden, true, 'the whole product shows');
  p.$('detail-back').click();
  assert.match(said(), /^Flower /, 'nothing before the first');
  const seen = [at()];
  for (const name of ['Light', 'Stem', 'Clip', 'Battery', 'Battery']) {
    p.$('detail-next').click(); await tick(750);
    assert.ok(said().startsWith(`${name} `), said());
    assert.equal(tags.find(t => t.getAttribute('aria-pressed') === 'true').textContent, name);
    if (seen.at(-1) !== at()) seen.push(at());
    // the tags stay on the screen, clear of the title and the bar, and apart from each other
    const spots = tags.map(t => t.style.transform.match(/-?[\d.]+/g).map(Number));
    for (const [x, y] of spots) assert.ok(x >= 8 && x <= 1300 - 78 && y >= 104 - 1 && y + 46 <= 642 + 1, `${name}: ${x}, ${y}`);
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert.ok(Math.abs(a[0] - b[0]) > 70 || Math.abs(a[1] - b[1]) >= 44, `${name}: two tags overlap`);
  }
  assert.equal(seen.length, 5, 'the model turns for each one');
  tags[2].click();
  assert.match(said(), /^Stem /);
  p.$('detail-next').focus();
  p.win.dispatchEvent({ type: 'keydown', key: 'ArrowRight' });
  assert.match(said(), /^Clip /);
  p.win.dispatchEvent({ type: 'keydown', key: 'Escape' }); await tick(800);
  assert.deepEqual([p.doc.querySelector('.cz-tags').hidden, p.$('details-bar').hidden, p.$('details').textContent, document.activeElement.id], [true, true, 'Details', 'details']);
  assert.equal(at(), was, 'the same view');
  assert.equal(location.hash, link, 'the same design');
});

test('the light glows and is not a white patch: no lit part is near full white, and it is all off with the switch', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE;
  for (const id of ['double', 'single', 'rgb', 'stamens']) {
    p.set('light', id);
    const { group } = light(p), lamp = group.children.find(o => o.isPointLight), halos = [];
    group.traverse(o => { if (o.isSprite) halos.push(o.material.color.r); });
    // what the lamp puts on something 3 mm away, the closest anything gets: under the key light of the room
    assert.ok(lamp.intensity / 3 ** lamp.decay < 2.2, `${id}: the lamp`);
    assert.ok(Math.max(...halos) <= 0.12, `${id}: the glow in the air`);
    assert.ok(p.stage.parts.flower.group.children[0].children[0].material.emissive.r < 0.15, `${id}: the petals`);
  }
  p.doc.querySelectorAll('.cz-keys button').find(b => /Switch the light off/.test(b.textContent)).click();
  const { group } = light(p);
  assert.equal(group.children.find(o => o.isPointLight).intensity, 0);
  group.traverse(o => { for (const c of [o.material?.emissive, o.isSprite && o.material.color]) if (c) assert.equal(c.getHex(), 0); });
});
