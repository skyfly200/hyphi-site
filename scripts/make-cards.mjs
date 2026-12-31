// Draws the small pictures on the cards of the customizer from the page's own model and options, so they always match it.
// Run it again after any change to the model, the lights, a color or the list of options:
//   DRAW_TOOLS=<folder with gl and @napi-rs/canvas> xvfb-run -a node scripts/make-cards.mjs [only this kind, for example "finish"]
// It writes customizer/glowflora-clip/cards/*.webp, and takes away the pictures of options that are gone. See scripts/draw-3d.mjs for the tools.
// A new option in products/catalog.json gets its picture by itself. A new kind of choice needs a line in KINDS here and in cardOf() of cards.js.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { openDrawn, photo, tick, until, createCanvas } from './draw-3d.mjs';
import { readJson, ROOT } from '../tests/helpers/page.mjs';

const W = 216, H = 162, SMOOTH = 4;                        // the size of a picture in dots, and how much bigger it is drawn
const only = process.argv[2], out = new URL('customizer/glowflora-clip/cards/', ROOT);
mkdirSync(out, { recursive: true });
const options = Object.fromEntries(readJson('products/catalog.json').products.find((p) => p.slug === 'glow-flora-clip').options.map((o) => [o.id, o.choices.filter((c) => !c.hidden && (!c.soon || c.preview)).map((c) => c.id)]));
const page = await openDrawn('glowflora-clip', { width: W * SMOOTH, height: H * SMOOTH }), { stage } = page, { THREE, scene, camera, renderer, device, parts, controls } = stage;
if (page.errors.length) throw new Error(page.errors.join('\n'));
controls.enabled = false;
const petal = () => { let m; parts.flower.group.traverse((o) => { if (o.isMesh && o.material.userData.holo) m = o.material; }); return m; };

/** Change a choice as a visitor does, and wait until the model shows it. */
async function pick(all) {
  for (const [id, value] of Object.entries(all)) if (page.$(id).value !== value) page.set(id, value);
  await tick(60);
  await until(() => page.$('busy').hidden, 'the model');
  if (all.petals && all.petals !== 'plain') { await until(() => petal().map?.image.width > 1, 'the pattern', 30000); }
  if (all.topper) await until(() => { let n = 0; parts.flower.group.traverseVisible((o) => { if (o.isMesh) n++; }); return n > 0; }, 'the shape', 30000);
}
/** The picture of these parts from dir. zoom, side, up: closer in on a place of it, that far from the middle of the whole picture (1: its edge). bright: more light, for a black part. around: turned about, so the lights of the front fall on the back. */
function shoot(ids, dir, { fill = 0.92, zoom = 1, side = 0, up = 0, light = null, points = null, upright = [0, 0, 1], bright = 1, around = false } = {}) {
  for (const [id, p] of Object.entries(parts)) p.group.visible = ids.includes(id);
  const hidden = scene.children.filter((o) => o.isMesh && o.visible);
  hidden.forEach((o) => { o.visible = false; });
  camera.clearViewOffset(); camera.zoom = 1;
  camera.aspect = W / H;
  const z = new THREE.Vector3(...dir).normalize(), box = new THREE.Box3(), at = new THREE.Vector3();
  const { z: facing } = device.rotation, { toneMappingExposure } = renderer;
  if (around) device.rotation.z += Math.PI;
  renderer.toneMappingExposure *= bright;
  device.updateMatrixWorld(true);
  const all = points ?? (() => { const list = []; for (const id of ids) parts[id].group.traverseVisible((m) => { if (!m.isMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 3000))) list.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); }); return list; })();
  box.setFromPoints(all).getCenter(at);
  let far = box.getSize(new THREE.Vector3()).length() * 2;
  for (let round = 0; round < 8; round++) {
    camera.position.copy(at).addScaledVector(z, far); camera.up.set(...upright); camera.lookAt(at);
    camera.near = Math.max(1, far - 150); camera.far = far + 250; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    const b = new THREE.Box2().setFromPoints(all.map((p) => { const q = p.clone().project(camera); return new THREE.Vector2(q.x, q.y); }));
    const c = b.getCenter(new THREE.Vector2()), s = b.getSize(new THREE.Vector2()), high = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * far;
    at.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), c.x * high * camera.aspect).addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), c.y * high);
    far *= Math.max(s.x, s.y) / 2 / fill;
  }
  if (zoom > 1) { camera.setViewOffset(W, H, (W * (side - 1 / zoom + 1)) / 2, (H * (1 - up - 1 / zoom)) / 2, W / zoom, H / zoom); camera.updateProjectionMatrix(); }
  if (light) petal().userData.holo.uHoloLight.value.set(...light).normalize();
  // no rainbow of the hint, and no answer to a click
  for (const { materials } of Object.values(parts)) for (const m of materials) if (m.userData.shim) Object.assign(m.userData.shim.uShim.value, { z: 0, w: 0 });
  renderer.clear();
  renderer.render(scene, camera);
  const picture = photo(page, SMOOTH);
  hidden.forEach((o) => { o.visible = true; });
  Object.assign(renderer, { toneMappingExposure }); device.rotation.z = facing;
  stage.applyExplode();                                     // every part shows again
  return picture;
}
const names = new Set();
function save(name, canvas) {
  names.add(`${name}.webp`);
  writeFileSync(new URL(`${name}.webp`, out), canvas.toBuffer('image/webp', 82));
}
/** The brightest dot of several pictures: a hologram shows only part of its design at a time. */
function brightest(list) {
  const c = createCanvas(W, H), at = c.getContext('2d');
  list.forEach((p, i) => { at.globalCompositeOperation = i ? 'lighten' : 'source-over'; at.drawImage(p, 0, 0); });
  return c;
}

const CHARM = ['flower', 'led', 'calyx'], CASE = ['front', 'back', 'switch'], INTO = [0.4, -0.8, 0.82], DARK = 1.9;
const lit = (on) => { if ((page.$('power').getAttribute('aria-checked') === 'true') !== on) page.$('power').click(); };
const solids = options.topper.filter((t) => t !== 'lily'), base = { topper: 'lily', petals: 'plain', finish: 'textured', color: 'white', case: 'white', edge: 'smooth', cover: 'shrink', covercolor: 'black', light: 'double' };
const KINDS = {
  /** each pattern in each color: the cards of Petal and of Color */
  async petals() {
    for (const petals of options.petals) for (const color of petals === 'stargazer' ? ['white'] : options.color) {
      await pick({ ...base, petals, color });
      save(petals === 'stargazer' ? 'petals-stargazer' : `petals-${petals}-${color}`, shoot(['flower'], INTO));
    }
  },
  async shape() {
    for (const topper of solids) for (const color of options.color) { await pick({ ...base, topper, color }); save(`shape-${topper}-${color}`, shoot(['flower'], [0.5, -1, 0.45], { fill: 0.86 })); }
  },
  /** close up, or a finish does not show */
  async finish() {
    lit(false);
    for (const color of options.color) for (const finish of options.finish) {
      await pick({ ...base, finish, color });
      const near = (light) => shoot(['flower'], [0.4, -0.8, 0.82], { zoom: 3.5, side: 0.16, up: 0.54, light });      // the tip of the back petal
      save(`finish-${finish}-${color}`, finish.startsWith('holo') ? brightest([0, 1, 2, 3, 4, 5].map((i) => near([Math.cos(i) * 0.75, Math.sin(i) * 0.75, 0.6]))) : near(null));
    }
  },
  async light() {
    page.$('explore').click();                             // see-through: the page then gives each light its full glare
    page.set(page.$('explore-panel').querySelector('select').id ||= 'see', 'through');
    await tick(700);
    for (const light of options.light) {
      await pick({ ...base, light });
      const { matrixWorld } = parts.led.group.children[0], axis = new THREE.Vector3(0, 0, 1).transformDirection(matrixWorld), across = new THREE.Vector3(1, 0, 0).transformDirection(matrixWorld), front = across.clone().cross(axis);
      const at = (x, z) => new THREE.Vector3(x, 0, z).applyMatrix4(matrixWorld);      // the light itself, without the wires under it
      save(`light-${light}`, shoot(['led'], front.addScaledVector(axis, 0.3).addScaledVector(across, 0.45).negate().addScaledVector(axis, 0.6).toArray(), { upright: axis.toArray(), points: [at(-4, 3), at(4, 3), at(-4, 28), at(4, 28)] }));
    }
  },
  /** a piece of the stem, close up: the cards of Cover and of its Color */
  async cover() {
    lit(false);
    for (const cover of options.cover) for (const covercolor of options.covercolor) {
      await pick({ ...base, cover, covercolor });
      save(`cover-${cover}-${covercolor}`, shoot(['stem', 'holder'], [0.3, -1, 0.25], { points: piece(), bright: DARK }));
    }
    function piece() { const curve = parts.stem.group.children[0].userData.core; return [0.45, 0.545].map((u) => curve.getPointAt(u)); }
  },
  async case() {
    lit(false);
    for (const color of options.case) { await pick({ ...base, case: color }); save(`case-${color}`, shoot(CASE, [0.35, -1, 0.25], { bright: DARK })); }
  },
  async edge() {
    lit(false);
    for (const color of options.case) for (const edge of options.edge) {
      await pick({ ...base, case: color, edge });
      await tick(120);
      save(`edge-${edge}-${color}`, shoot(CASE, [1, -0.22, 0.12], { zoom: 1.8, bright: DARK }));
    }
  },
  async back() {
    lit(false);
    for (const color of options.case) {
      await pick({ ...base, case: color });
      for (const id of ['clip', 'magnet', 'blank']) { page.set('back', id); await tick(150); save(`back-${id}-${color}`, shoot(id === 'clip' ? [...CASE, 'clip', 'tape'] : CASE, [0.55, -1, 0.45], { around: true, bright: DARK })); }
    }
  },
  /** the whole Stem, all lengths at one scale */
  async len() {
    const whole = Object.keys(parts), size = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 215), new THREE.Vector3(75, 0, 215)];
    for (let len = 40; len <= 120; len += 10) { page.set('len', String(len)); await tick(80); save(`len-${len}`, shoot(whole, [0.2, -1, 0.2], { points: size })); }
  },
};
for (const [kind, draw] of Object.entries(KINDS)) if (!only || only === kind) {
  const t0 = Date.now(), before = names.size;
  lit(true);
  await draw();
  console.log(kind, names.size - before, 'pictures', ((Date.now() - t0) / 1000).toFixed(1), 's');
}
if (!only) for (const f of readdirSync(out)) if (!names.has(f)) rmSync(new URL(f, out));
process.exit(0);
