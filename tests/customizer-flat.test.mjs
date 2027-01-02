// The picture for a browser without 3D (customizer/shared/flat.js): it shows the product that you picked, and the page works as always.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openCustomizer, openPage, tick, until } from './helpers/page.mjs';

let image = null, count = 0;
globalThis.flatPicture = (im) => { image = { w: im.width, h: im.height, data: im.data.slice() }; count++; };
after(() => { delete globalThis.flatPicture; });
/** the mean color of what is drawn, and how much of the picture it covers */
function look({ w, h, data }) {
  let n = 0, all = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250) { n++; for (let c = 0; c < 3; c++) all[c] += data[i + c]; }
  return { part: n / (w * h), color: all.map((v) => v / n), bright: all.reduce((a, b) => a + b) / n };
}
/** the next picture that rests: the fine one */
async function rest(p, ms = 30000) {
  p.stage.markDirty();
  const from = count;
  await until(() => count > from + 1 && image.w > 1300, 'the fine picture', ms);
  return image;
}
const open = async (page, o) => {
  image = null;
  let p;
  if (page === 'spire') { p = await openPage('customizer/spire', o); await import('../customizer/spire/app.js'); Object.defineProperty(p, 'stage', { get: () => globalThis.__stage }); }      // it has no shop
  else p = await openCustomizer(page, o);
  globalThis.devicePixelRatio = 1.5;                         // so that the fine picture is larger than a rough one
  if (page === 'smart-sprout') { await until(() => p.stage.parts.usb.ready, 'the cover', 20000); p.stage.device.visible = true; }      // nothing grows its case here
  else if (page !== 'glowflora-home') await until(() => p.$('busy').hidden && Object.values(p.stage.parts).every((q) => q.ready), 'the parts', 20000);
  await tick(900);
  return p;
};

test('without 3D, the Stem shows as a picture that follows what you pick, and nothing says that it is missing', async () => {
  const p = await open('glowflora-clip');
  assert.equal(p.stage.renderer.missing, true);
  assert.equal(p.$('error').hidden, true, p.$('error-text').textContent);
  const white = look(await rest(p));
  assert.ok(white.part > 0.004 && white.part < 0.5, `the product, not a full or an empty picture: ${white.part}`);
  p.set('color', 'red'); await tick(200);
  const red = look(await rest(p));
  assert.ok(red.color[0] - red.color[1] > white.color[0] - white.color[1] + 20, `${red.color} against ${white.color}`);
  p.set('petals', 'cells'); await tick(900);
  const cells = look(await rest(p));
  assert.ok(cells.color[1] > red.color[1] + 5, `white windows in the red: ${cells.color}`);
  const before = image.data.slice();
  p.stage.camera.position.applyAxisAngle(p.stage.camera.up, 0.7); p.stage.controls.update();
  await rest(p);
  assert.ok(image.data.some((v, i) => Math.abs(v - before[i]) > 60), 'you can turn it');
});

test('the picture without 3D: the light of the product lights it, and goes out', async () => {
  const p = await open('glowflora-clip');
  const lit = look(await rest(p));
  p.doc.querySelectorAll('.cz-keys button').find((b) => /Turn lights off/.test(b.textContent)).click();
  await tick(1600);
  const off = look(await rest(p));
  assert.ok(lit.color[0] - lit.color[2] > off.color[0] - off.color[2] + 3, `warm light: ${lit.color} against ${off.color}`);
});

test('the picture without 3D: the USB cover of the Sprout is drawn where it is, open or shut', async () => {
  const p = await open('smart-sprout', { hash: '#d=1.cube.moss.a.a.gray.natural' }), key = (name) => p.doc.querySelectorAll('.cz-keys button').find((b) => b.textContent.startsWith(name));
  for (const [id, { group }] of Object.entries(p.stage.parts)) if (id !== 'usb') group.traverse((o) => { if (o.isMesh || o.isSprite) o.layers.set(5), o.scale.setScalar(1e-6); });      // only the cover shows
  p.stage.look(['usb'], [1, -0.5, 0.35]); await tick(900);
  const covers = async () => { const { data } = await rest(p); let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 250) n++; return { n, data: data.slice() }; };
  const shut = await covers();
  key('Open USB cover').click(); await until(() => key('Close USB cover'), 'the cover to open', 20000); await tick(900);
  const wide = await covers();
  let moved = 0;
  for (let i = 3; i < wide.data.length; i += 4) if (shut.data[i] > 250 && wide.data[i] < 5) moved++;
  assert.ok(moved > shut.n * 0.2, `${moved} of ${shut.n} dots of the cover are free now`);
});

for (const page of ['glowflora-home', 'spire']) test(`without 3D, ${page} shows as a picture too`, async () => {
  const p = await open(page);
  assert.ok(!p.errors.some((e) => /3D|WebGL/.test(String(e?.message ?? e))), String(p.errors));
  p.stage.device.visible = true;
  const { part } = look(await rest(p));
  assert.ok(part > 0.004 && part < 0.6, String(part));
});

test('a 3D picture that is lost and does not come back gives its place to the plain one', async () => {
  delete globalThis.flatPicture;
  const { createFlat } = await import('../customizer/shared/flat.js'), over = [];
  const canvas = { getContext: () => null, parentNode: {}, after: (c) => over.push(c) }, real = document.createElement;
  document.createElement = () => ({ setAttribute() {}, getContext: () => ({ canvas: over[0] }), remove() { over.pop(); } });
  const flat = createFlat(canvas);
  document.createElement = real;
  assert.equal(over.length, 1); assert.equal(over[0].className, 'cz-flat'); assert.equal(flat.flat, true);
  flat.remove();
  assert.equal(over.length, 0);
});
