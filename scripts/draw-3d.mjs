// Opens a customizer in Node and draws it with software graphics, so that a script can take pictures of the page's own model.
// There is no browser: the page runs on the stand-in of tests/helpers/page.mjs, and a real WebGL 2 context draws for it.
// The site has no packages, so the two that this needs stay outside the repository: npm i gl@9.0.0-rc.9 @napi-rs/canvas in a folder of your
// own, and DRAW_TOOLS=<that folder>. On a machine with no screen, start it with xvfb-run -a.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { openPage, runShop, runWorker, tick, until, ROOT } from '../tests/helpers/page.mjs';

if (!process.env.DRAW_TOOLS) throw new Error('DRAW_TOOLS is the folder with the packages gl and @napi-rs/canvas');
const need = createRequire(join(process.env.DRAW_TOOLS, 'x.js')), createGl = need('gl'), { createCanvas } = need('@napi-rs/canvas');
export { createCanvas, tick, until };
const { drawImage } = Object.getPrototypeOf(createCanvas(1, 1).getContext('2d'));
Object.getPrototypeOf(createCanvas(1, 1).getContext('2d')).drawImage = function (from, ...a) { return drawImage.call(this, from.real ?? from, ...a); };

/** The pixels of a 2D canvas, as WebGL wants them. */
const dots = (c) => { const { width, height } = c; return { width, height, data: new Uint8Array(c.getContext('2d').getImageData(0, 0, width, height).data.buffer) }; };
function context(w, h) {
  const gl = createGl(w, h, { createWebGL2Context: true, preserveDrawingBuffer: true, alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) throw new Error('No WebGL context. With no screen, use xvfb-run -a.');
  const { texImage2D, texSubImage2D, getParameter } = gl;
  gl.texImage2D = (...a) => {
    if (a.length === 6 && a[5]?.getContext) { const d = dots(a[5]); return texImage2D.call(gl, a[0], a[1], a[2], d.width, d.height, 0, a[3], a[4], d.data); }
    return texImage2D.apply(gl, a);
  };
  gl.texSubImage2D = (...a) => {
    if (a.length === 7 && a[6]?.getContext) { const d = dots(a[6]); return texSubImage2D.call(gl, a[0], a[1], a[2], a[3], d.width, d.height, a[4], a[5], d.data); }
    return texSubImage2D.apply(gl, a);
  };
  gl.getParameter = (n) => (n === gl.VERSION ? 'WebGL 2.0 (software)' : getParameter.call(gl, n));
  gl.getContextAttributes = () => ({ alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
  return gl;
}

/** Opens customizer/<name> with a canvas of this size. hash: a design, "#d=...". grower: the file of the worker that grows its patterns. Returns the page of the test helper, with gl. */
export async function openDrawn(name, { width = 512, height = 512, hash = '', grower = null } = {}) {
  const ask = grower && await runWorker(`customizer/${name}/${grower}`);
  let line = Promise.resolve();
  const worker = ask && ((w, m) => { line = line.then(async () => { for (const r of await ask(m)) w.onmessage({ data: r }); }); });
  const page = await openPage(`customizer/${name}`, { hash, worker }), gl = context(width, height), stageCanvas = page.$('canvas');
  Object.assign(stageCanvas, { clientWidth: width, clientHeight: height, width, height, getContext: (kind) => (/webgl2/.test(kind) ? gl : null) });
  // the free part of the screen is the whole picture
  page.$('hero').getBoundingClientRect = () => ({ left: 0, top: 0, right: width, bottom: -4, width, height: 0 });
  page.$('dock').getBoundingClientRect = () => ({ left: 0, top: height + 8, right: width, bottom: height + 8, width, height: 0 });
  globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });      // reduced motion: every change is there at once
  const make = document.createElement;
  // a canvas that the page makes for itself: an element of the test page, with a real 2D canvas in it. It has no WebGL, so there is no moving backdrop
  document.createElement = (t) => {
    const el = make(t);
    if (t !== 'canvas') return el;
    const real = createCanvas(300, 150);
    for (const k of ['width', 'height']) Object.defineProperty(el, k, { get: () => real[k], set: (v) => { real[k] = v; }, configurable: true });
    return Object.assign(el, { real, getContext: (kind) => (kind === '2d' ? real.getContext('2d') : null) });
  };
  document.createElementNS = (_, t) => document.createElement(t);
  page.doc.body.append(make('nav'));
  await runShop();
  await import(new URL(`customizer/${name}/app.js?drawn=${Date.now()}`, ROOT));
  await until(() => !page.$('stage').classList.contains('is-loading') && page.$('busy').hidden, 'the model', 60000);
  await tick(300);
  return Object.assign(page, { gl, width, height });
}
/** The last picture as a 2D canvas, k times smaller, which makes its edges smooth. */
export function photo({ gl, width, height }, k = 2) {
  const raw = new Uint8Array(width * height * 4), full = createCanvas(width, height), at = full.getContext('2d'), img = at.createImageData(width, height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = ((height - 1 - y) * width + x) * 4, q = (y * width + x) * 4, a = Math.max(raw[p], raw[p + 1], raw[p + 2], raw[p + 3]);      // the glow in the air has color and no alpha: it adds light
    for (let c = 0; c < 3; c++) img.data[q + c] = a ? Math.min(255, (raw[p + c] * 255) / a) : 0;      // the canvas holds colors times alpha
    img.data[q + 3] = a;
  }
  at.putImageData(img, 0, 0);
  const small = createCanvas(width / k, height / k), to = small.getContext('2d');
  to.imageSmoothingEnabled = true; to.imageSmoothingQuality = 'high';
  to.drawImage(full, 0, 0, width / k, height / k);
  return small;
}
