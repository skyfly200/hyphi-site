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
  const light0 = light(p).group;
  for (let z = -2; z < 34; z++) {                    // heights along the light, from its own foot
    let r = 99;
    for (let k = 0; k < 24; k++) {
      ray.set(light0.localToWorld(v.set(0, 0, z)).clone(), out.set(Math.cos(k * Math.PI / 12), Math.sin(k * Math.PI / 12), 0).transformDirection(flower.matrixWorld));
      r = Math.min(r, ray.intersectObject(flower, true)[0]?.distance ?? 99);
    }
    petals[z] = r;
  }
  const free = (z) => Math.min(petals[Math.floor(z)] ?? 99, petals[Math.ceil(z)] ?? 99);
  for (const id of ['double', 'single', 'rgb', 'stamens']) {
    p.set('light', id);
    const { body } = light(p);
    let worst = 9;
    for (const m of body) { m.updateMatrix(); const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrix); if (v.z > -1.5) worst = Math.min(worst, free(v.z) - Math.hypot(v.x, v.y)); } }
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
  await until(() => p.stage.parts.led.group.position.distanceTo(p.stage.parts.led.home) > 6, 'the light off', 15000);
  p.stage.scene.onBeforeRender(null, p.stage.scene, p.stage.camera);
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

test('the light shines up and out of the flower, its petals block it, and the glare depends on where you look from', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, { scene } = p.stage;
  await ready(p);
  const petals = [], flower = p.stage.parts.flower.group;
  flower.traverse(m => { if (m.isMesh) petals.push(m); });
  assert.ok(petals.length && petals.every(m => m.castShadow && m.receiveShadow));
  const power = p.doc.querySelectorAll('.cz-keys button').find(b => /Switch the light/.test(b.textContent));
  for (const id of ['double', 'single', 'rgb', 'stamens']) {
    p.set('light', id);
    const { group } = light(p), lamps = [], at = new T.Vector3(), to = new T.Vector3(), up = new T.Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o.isPointLight || o.isSpotLight) lamps.push(o); });
    assert.equal(lamps.length, 1, 'one light, and none that shines all round through the walls');
    const [lamp] = lamps;
    assert.ok(lamp.isSpotLight && lamp.castShadow && lamp.intensity > 0);
    lamp.target.getWorldPosition(to).sub(lamp.getWorldPosition(at)).normalize();
    up.set(0, 0, 1).transformDirection(group.matrixWorld);
    assert.ok(to.dot(up) > 0.999 && lamp.angle < Math.PI / 2, `${id}: up along the light, nothing behind it`);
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
  // the petals let a little of it through, near the light
  const through = petals[0].material.userData.through;
  assert.ok(through.uLedColor.value.r > 0 && through.uReach.value < 15);
  power.click();
  const { group } = light(p);
  assert.equal(group.children.find(o => o.isSpotLight).intensity, 0);
  assert.equal(through.uLedColor.value.getHex(), 0);
  scene.onBeforeRender(null, scene, p.stage.camera);
  group.traverse(o => { for (const c of [o.material?.emissive, o.isSprite && o.material.color]) if (c) assert.equal(c.getHex(), 0); });
});

test('the flower is the finished paper lily, on the 100 mm sheet, and the calyx holds its closed point', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE;
  const group = p.stage.parts.flower.group.children[0], [lily] = group.children, box = new T.Box3().setFromBufferAttribute(lily.geometry.attributes.position), size = box.getSize(new T.Vector3());
  // the sizes that the lily's own export gives
  assert.deepEqual([size.x, size.y, size.z].map(x => Number(x.toFixed(1))), [56.2, 56.2, 54.6]);
  assert.ok(lily.geometry.attributes.position.count / 3 < 500, 'light enough for a phone');
  const v = new T.Vector3(), n = new T.Vector3(), calyx = p.stage.parts.calyx.group.children[0], ray = new T.Raycaster();
  for (const len of ['120', '40']) {
    p.set('len', len, 'input'); await tick(40);
    for (let i = 0; i < 5; i++) {
      bend(p); await tick(10);
      p.stage.scene.updateMatrixWorld(true);
      calyx.material.side = lily.material.side = T.DoubleSide;
      // looking in from all sides at the closed point: the calyx is always the first thing there, and the lily just above it
      for (const [z, first] of [[-3, calyx], [0, calyx], [2.5, calyx], [5, lily]]) for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8 + 0.01;
        n.set(Math.cos(a), Math.sin(a), 0).transformDirection(group.matrixWorld);
        ray.set(group.localToWorld(v.set(0, 0, z)).addScaledVector(n, 12), n.negate());
        assert.equal(ray.intersectObjects([calyx, lily])[0]?.object, first, `${len} ${i}: ${z} mm, side ${k}`);
      }
    }
  }
});

test('the Planter wears the same lily, and its blooms do not run through each other', async () => {
  const p = await openCustomizer('glowflora-home'), T = p.stage.THREE;
  for (const n of ['3', '4', '5']) {
    p.set('blooms', n); await tick(20);
    p.stage.scene.updateMatrixWorld(true);
    const lilies = [];
    p.stage.parts.blooms.group.traverse(m => { if (m.isMesh && m.geometry.attributes.position.count > 900) lilies.push(m); });
    assert.equal(lilies.length, Number(n));
    // each edge of one flower against the faces of the others
    const ray = new T.Raycaster(), a = new T.Vector3(), b = new T.Vector3();
    for (const one of lilies) {
      const at = one.geometry.attributes.position, rest = lilies.filter(m => m !== one);
      for (let i = 0; i < at.count; i += 3) for (let k = 0; k < 3; k++) {
        a.fromBufferAttribute(at, i + k).applyMatrix4(one.matrixWorld); b.fromBufferAttribute(at, i + (k + 1) % 3).applyMatrix4(one.matrixWorld);
        const far = a.distanceTo(b);
        if (far < 0.5) continue;
        ray.set(a, b.sub(a).normalize()); ray.far = far;
        assert.equal(ray.intersectObjects(rest).length, 0, `${n} blooms`);
      }
    }
  }
});

test('one button makes the flower see-through, then hides it, then brings it back', async () => {
  const p = await openCustomizer('glowflora-clip'), T = p.stage.THREE, b = p.$('see-inside');
  const group = p.stage.parts.flower.group.children[0], [lily] = group.children, word = () => b.children[1].textContent;
  let lampLight; p.stage.parts.led.group.traverse(o => { if (o.isSpotLight) lampLight = o; });
  const shade = lampLight.shadow.intensity;
  const solid = () => { assert.equal(group.visible, true); assert.equal(lily.material.opacity, 1); assert.equal(lily.material.transparent, false); assert.equal(lily.material.depthWrite, true); assert.equal(lampLight.shadow.intensity, shade); assert.equal(word(), 'See-through'); };
  solid();
  b.click(); await tick(700);
  assert.equal(word(), 'Hide flower'); assert.equal(group.visible, true);
  assert.ok(lily.material.transparent && lily.material.opacity > 0.1 && lily.material.opacity < 0.3, 'a hint of the flower stays');
  // a new color keeps the view
  p.set('color', [...p.$('color').options].filter(o => !o.disabled)[1].value); await tick(20);
  assert.ok(lily.material.opacity < 0.3);
  b.click(); await tick(700);
  assert.equal(word(), 'Show flower'); assert.equal(group.visible, false);
  assert.equal(light(p).group.visible, true, 'the light stays');
  b.click(); await tick(700); solid();
  // two quick presses end hidden, and Take apart and Details show every part
  for (const id of ['take-apart', 'details']) {
    b.click(); b.click(); await tick(700); assert.equal(group.visible, false, id);
    p.$(id).click(); await tick(700); solid();
  }
});
