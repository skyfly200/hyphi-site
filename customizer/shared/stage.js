// Shared 3D stage for the full-page product customizers (Hyphi Stem, Planter and Sprout).
// It owns the renderer, camera, part groups, take-apart, clicks on the model, the studio floor and reflection, the title
// with its product menu, and the busy / error banners. The bar with the options is dock.js. Each product page adds its
// own parts, options and light. Units are mm, z up.
// Keep it simple: the product, one bar and two buttons. The rest of the screen belongs to the product.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { hashState } from "./design-state.js";
import { setupCards } from "./cards.js";
import { fillSelect, setupDock } from "./dock.js";
import { asWork, latestOnly, settled, workerClient } from "./jobs.js";
import { cleanSeed, seedProblem } from "./seed-check.js";
import { blocks } from "./sight.js";
import { createBackdrop } from "./backdrop.js";
import { createFlat } from "./flat.js";
import { lineup } from "../../products/lineup.js";
import { availability } from "../../products/availability.js";
import { colorOf, inStock, withStock } from "../../products/filaments.js";

export const $ = (id) => document.getElementById(id);
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
export { fillSelect, hashState, workerClient, latestOnly, asWork, cleanSeed };

// line icons (24 x 24, stroke only)
const PETALS = "M12 13C9 10 8.6 6.4 12 3c3.4 3.4 3 7 0 10ZM12 13c-3.6.3-6.6-1.4-8-5 3.8-1 7 .8 8 5ZM12 13c3.6.3 6.6-1.4 8-5-3.8-1-7 .8-8 5ZM12 13v8";
const CUBE = "M12 3.4 19.5 7.7v8.6L12 20.6 4.5 16.3V7.7Z";
const ICONS = {
  flower: `<path d="${PETALS}"/>`,
  flowerThrough: `<path d="${PETALS}" opacity=".5"/><circle cx="12" cy="9" r="1.6" fill="currentColor"/>`,
  flowerOff: `<path d="${PETALS}"/><path d="M4 20 20 4"/>`,
  apart: '<rect x="9" y="9" width="6" height="6" rx="1"/><path d="M4 4l3 3M20 4l-3 3M4 20l3-3M20 20l-3-3"/>',
  together: '<rect x="9" y="9" width="6" height="6" rx="1"/><path d="M7 4v3H4M17 4v3h3M7 20v-3H4M17 20v-3h3"/>',
  reset: '<path d="M5 12a7 7 0 1 0 2.3-5.2"/><path d="M7 3.2v4h4"/>',
  cut: '<path d="M12 4a8 8 0 0 0 0 16Z" fill="currentColor" fill-opacity=".35"/><path d="M12 4a8 8 0 0 1 0 16" stroke-dasharray="2.4 2.6"/><path d="M12 2v20"/>',
  solid: `<path d="${CUBE}" fill="currentColor" fill-opacity=".3"/><path d="M4.5 7.7 12 12l7.5-4.3M12 12v8.6"/>`,
  through: `<path d="${CUBE}"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>`,
  wire: `<path d="${CUBE}"/><path d="M4.5 7.7 12 12l7.5-4.3M12 12v8.6M4.5 7.7 12 20.6l7.5-12.9M4.5 7.7h15"/>`,
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17.5" cy="5.5" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="M8.2 10.8l7-4M8.2 13.2l7 4"/>',
  sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  minus: '<path d="M6 12h12"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.2v5"/><path d="M12 7.9v.1" stroke-width="2.2"/>',
  shuffle: '<path d="M3.5 7h3.2c4.6 0 6 10 10.6 10h3.2M3.5 17h3.2c1.7 0 2.9-1.4 3.9-3.1M13.4 10.1c1-1.7 2.2-3.1 3.9-3.1h3.2M17.8 4.2 20.6 7l-2.8 2.8M17.8 14.2l2.8 2.8-2.8 2.8"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
export const svg = (name) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] ?? ""}</svg>`;

// ---------------------------------------------------------------- small helpers
/** Say something to screen readers only. The element is always there, because text in a new one is often skipped. */
export function announce(text) {
  let live = $("cz-said");
  if (!live) {
    live = document.createElement("p");
    live.id = "cz-said";
    live.className = "sr-only";
    live.setAttribute("role", "status");
    document.body.append(live);
  }
  live.textContent = text;
}
/** A button that can't be used right now but keeps the focus, unlike a disabled one. Its handler must check it. */
export const setOff = (b, off) => b.setAttribute("aria-disabled", String(!!off));
export const isOff = (b) => b.getAttribute("aria-disabled") === "true";
/** True when this product's batch is sold out. When the shop doesn't answer, checkout still checks. */
export async function soldOut(slug) {
  return (await availability()).soldOut.includes(slug);
}
/** The catalog as the shop sells it today: the colors of the filament library, and which of them are out. */
export async function loadCatalog() {
  const [catalog, { filaments }] = await Promise.all([fetch(`${globalThis.HyphiBase ?? ""}/products/catalog.json`, { cache: "no-cache" }).then((r) => r.json()), availability()]);
  return withStock(catalog, filaments);
}
/**
 * Colors that are printed, as entries for fillSelect: { white: ["White", ...] }, in the color of their roll (products/filaments.js). One whose roll is
 * out still shows, and its card says so. option: as in products/design-schema.json. switches: from availability()
 */
export const filamentEntries = (slug, option, colors, switches) => Object.entries(colors).map(([id, [label, hex]]) => [id, label + (inStock(slug, option, id, switches) ? "" : " (out)"), false, colorOf(slug, option, id) ?? `#${hex.toString(16).padStart(6, "0")}`]);
export function randomSeed() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
/** THE SWITCH FOR ALL PRICES IN THE CUSTOMIZERS. false: no price shows in the bar or on a choice (Skyler, Dec 31: "hide all the prices on the customizer
 * for now"). Make it true to bring them back. The prices themselves stay in products/catalog.json, and the shop and the cart still work with them. */
export const prices = { shown: false };
const plusPrice = (cents) => { const c = Math.abs(cents); return `${cents < 0 ? "\u2212" : "+"}$${c % 100 ? (c / 100).toFixed(2) : c / 100}`; };
/** Catalog choices as entries for fillSelect: what each one adds to the price, if it can be picked here, and its color.
 * A choice with "preview" is not sold yet, but the model can show it. */
export const choiceEntries = (choices) => choices.filter((c) => !c.hidden).map((c) => [c.id, `${c.label}${c.delta && prices.shown ? ` ${plusPrice(c.delta)}` : ""}${c.out ? " (out)" : c.soon ? " (soon)" : ""}`, c.soon && !c.preview, c.swatch]);
/** The price in cents of a product with these options picked. */
export const priceOf = (product, picked) => (product.options ?? []).reduce((sum, o) => sum + (o.choices.find((c) => c.id === picked[o.id])?.delta ?? 0), product.price);
/** That price for the bar, or nothing: when the prices are hidden, or the catalog is not here yet. */
export const priceTag = (product, picked) => (prices.shown && product?.price ? `$${(priceOf(product, picked) / 100).toFixed(2)}` : "");

/**
 * One seed grows many looks (look.js). next() goes to the one after this: the picked pattern, pressed again. changed() runs after it, and the
 * caller calls reset() when the seed itself changes.
 */
export function lookSteps(state, max, changed) {
  const go = (n) => { state.look = String(Math.min(max, Math.max(1, Math.round(n) || 1))); };
  go(Number(state.look));
  return { reset: () => go(1), next() { go((Number(state.look) % max) + 1); changed(); } };
}
/** A seed that the page made itself. Its box stays empty then: a long code says nothing to a visitor. */
const isCode = (seed) => /^0x[0-9a-f]{16}$/.test(seed);
/**
 * The seed box. A seed is used once the visitor pauses or leaves the box. One that can't grow is not used or saved:
 * the box says why and the design keeps its last seed.
 */
export function seedInput(state, grow) {
  const box = $("seed"), note = document.createElement("p");
  note.id = "seed-note";
  note.className = "cz-hint cz-problem";
  note.setAttribute("role", "status");
  box.closest(".cz-own-layer").append(note);
  box.setAttribute("aria-describedby", "seed-note");
  let timer = 0, typed = false;
  const say = (text) => { note.textContent = text; box.setAttribute("aria-invalid", String(!!text)); };
  const use = () => {
    clearTimeout(timer);
    if (!typed) return;
    typed = false;
    if (!box.value.trim()) { say(""); if (!isCode(state.seed)) { state.seed = randomSeed(); grow(); } return; }       // no word: a pattern of its own again
    const problem = seedProblem(box.value);
    say(problem && `${problem} The picture still shows your last word.`);
    if (problem || cleanSeed(box.value) === cleanSeed(state.seed)) return;
    state.seed = box.value;
    grow();
  };
  box.addEventListener("input", () => { typed = true; clearTimeout(timer); timer = setTimeout(use, 600); });
  box.addEventListener("change", use);
  const show = () => { box.value = isCode(state.seed) ? "" : state.seed; };
  return { show, set(seed) { clearTimeout(timer); typed = false; state.seed = seed; show(); say(""); grow(); } };
}
export function geometryOf(m, matrix) {
  const geo = new THREE.BufferGeometry();
  // folding moves the points in place, so it works on a copy: the worker's flat mesh is used again
  geo.setAttribute("position", new THREE.BufferAttribute(m.positions instanceof Float32Array && !matrix ? m.positions : new Float32Array(m.positions), 3));
  geo.setIndex(new THREE.BufferAttribute(m.indices, 1));
  if (matrix) geo.applyMatrix4(matrix);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  geo.dispose();
  return flat;
}
export function clear(group) {
  for (const child of [...group.children]) {
    child.traverse((o) => o.geometry?.dispose());
    group.remove(child);
  }
}
export const glowTexture = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
/** Light in the air: it adds to what is behind it. The alpha stays as it is, or the glow would darken the studio behind the canvas. */
export const GLOW = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, transparent: true };
const loader = new GLTFLoader();
export function loadGlb(url) {
  return new Promise((resolve, reject) => loader.load(url, (g) => { g.scene.traverse(unpack); resolve(g.scene); }, undefined, reject));
}
/** Our small files hold the points as whole steps, packed (scripts/glb.mjs). Here they become plain mm, as in every other mesh. */
function unpack(m) {
  const at = m.geometry?.attributes.position;
  if (!at?.isInterleavedBufferAttribute) return;
  const points = new Float32Array(at.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) v.fromBufferAttribute(at, i).multiply(m.scale).toArray(points, i * 3);
  m.geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
  m.geometry.boundingBox = m.geometry.boundingSphere = null;
  m.scale.setScalar(1);
}
/** Copy link button: keeps the design in the URL. */
export function setupShare(button, hash) {
  const [icon, word] = button.children;
  const say = (name, text, is) => { icon.innerHTML = svg(name); word.textContent = text; button.setAttribute("aria-label", is); };
  say("share", "Share", "Share: copy the link to this design");
  button.onclick = async () => {
    hash.write();
    hash.shared();
    let done = true;
    try { await navigator.clipboard.writeText(location.href); } catch { done = false; }
    if (done) say("check", "Copied", "Link copied"); else say("share", "Not copied", "The link was not copied. Copy it from the address bar");
    announce(button.getAttribute("aria-label"));
    setTimeout(() => say("share", "Share", "Share: copy the link to this design"), 2500);
  };
}

// ---------------------------------------------------------------- studio lighting for reflections
// A soft grey dome with three soft boxes, baked to an environment map: metals and gloss get
// something to reflect, like a photo studio. It is a little warm, like the filaments (Skyler, Dec 30). The boxes fade toward their edges: a hard edge shows as a line across a
// gently bent, glossy petal, which looks like a crease. Built once per page, no image file.
function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 vDir; void main() { float h = vDir.z * 0.5 + 0.5; vec3 c = mix(vec3(0.02, 0.016, 0.013), vec3(0.36, 0.335, 0.305), smoothstep(0.35, 1.0, h)); gl_FragColor = vec4(c, 1.0); }",
  }));
  env.add(dome);
  const box = (w, h, power, pos, look, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { light: { value: new THREE.Color(tint).multiplyScalar(power * 1.35) } },
      vertexShader: "varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 light; varying vec2 at; void main() { vec2 e = 1.0 - smoothstep(0.35, 1.0, abs(at)); gl_FragColor = vec4(light * e.x * e.y, 1.0); }",
    }));
    m.position.set(...pos);
    m.lookAt(...look);
    env.add(m);
  };
  box(40, 22, 3.2, [0, 0, 42], [0, 0, 0], 0xfff6ea);  // big soft box overhead
  box(12, 30, 2.2, [-40, -22, 14], [0, 0, 0], 0xfff2e2); // strip at the front left
  box(10, 26, 1.2, [38, 26, 10], [0, 0, 0], 0xffe0d0); // soft rose rim at the back right
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  env.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

/** Without WebGL the processor draws the picture (flat.js), and options, share link, saved design and cart work as always. */
function createRenderer(canvas) {
  // a browser that is short of memory can refuse the smooth edges, and still give a plain picture
  for (const how of [{ antialias: true }, { antialias: false, powerPreference: "low-power" }]) {
    try {
      return new THREE.WebGLRenderer({ canvas, alpha: true, ...how });
    } catch { /* the next one */ }
  }
  return createFlat(canvas);
}

// ---------------------------------------------------------------- stage
/**
 * @param {object} o
 * @param {Record<string, {explode?: number[]}>} o.partInfo   parts
 * @param {object} o.state          page state; the stage reads explode
 * @param {{on: number[], off: number[]}} [o.room]   how bright the room is with the light of the product on and off: [its lamps, its soft light], 1 = full
 * @param {number[]} o.floor        [width, depth, z] of the soft floor shadow
 * @param {string} [o.heart]       the part with the light: some backdrops are drawn round it
 * @param {number} [o.yaw]          turn of the whole product about z, in radians
 * @param {THREE.Vector3} [o.side]   the side the product is seen from at the start and with "Recenter"
 * @param {Record<string, THREE.Vector3>} [o.sides]   first part of a tab -> the side to see that tab from; other tabs use o.side
 * @param {{picture: (id: string, value: string) => string, press?: (id: string, value: string) => boolean}} [o.cards]   the choices are cards with pictures (cards.js), in place of tabs and dropdowns
 * @param {() => boolean} o.animated true while a light effect moves
 * @param {(t) => void} o.tick       called each frame while animated
 * @param {() => {status: string, price?: string}} o.describe  what screen readers hear about the light, and the price
 * @param {(id, t) => ({offset: number[], visible: boolean})} [o.explodeAt]  a page's own take-apart (for example in steps);
 *        without it every part moves along its partInfo explode vector times t
 * @param {Record<string, {hint: () => string, says?: () => string, run: () => void, also?: string[], off?: () => boolean, exact?: boolean}>} [o.hotspots]  parts you work on the
 *        model itself: hovering one shows its hint (three words at most; says: more for screen readers) and a click (or a tap) runs it. A tap close to a part counts too. also: other parts that do the same, for a bigger target
 */
export function createStage(o) {
  const { partInfo, state } = o;
  const canvas = $("canvas");
  // transparent canvas: the studio gradient behind it is CSS, so it matches the page at any size
  const renderer = createRenderer(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  renderer.localClippingEnabled = true;                 // only a material with clippingPlanes is cut
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  if (!renderer.missing) scene.environment = studioEnvironment(renderer);
  // the graphics driver can drop the picture (a sleeping laptop): three.js sets itself up again, the baked light does not
  // A browser keeps only a few 3D pictures alive. So the backdrop gives way to the product, and a page that you leave gives its pictures back:
  // the browser may keep that page for the Back button, and then it starts again.
  canvas.addEventListener("webglcontextlost", () => {
    backdrop?.destroy();
    clearTimeout(gone);
    gone = setTimeout(standIn, 4000);                        // it mostly comes back at once. If not, the processor draws the picture
  });
  let gone = 0, back = null;
  function standIn() {
    if (back || renderer.missing) return;
    const flat = createFlat(canvas);
    if (!flat.flat) return;
    const { setSize } = renderer;
    Object.assign(renderer, { missing: true, flat: true, picture: flat.picture, setSize: flat.setSize });
    back = () => { back = null; Object.assign(renderer, { missing: false, flat: false, setSize }); flat.remove(); };
    resize();
  }
  addEventListener("pagehide", (e) => { if (e.persisted && !renderer.missing) { backdrop?.destroy(); renderer.forceContextLoss(); } });
  addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
  canvas.addEventListener("webglcontextrestored", () => {
    clearTimeout(gone);
    back?.();
    scene.environment?.dispose();
    scene.environment = studioEnvironment(renderer);
    resize();
  });

  const camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
  camera.up.set(0, 0, 1);
  camera.position.set(140, -190, 120);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reduceMotion.matches;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  let dirty = true;
  let still = false, arriving = false, resized = false, designs = 0;      // for together()
  let tween = null;
  controls.addEventListener("change", () => (dirty = true));

  const sky = new THREE.HemisphereLight(0xfff4e9, 0x1e1815, 0.8);
  const key = new THREE.DirectionalLight(0xfff1e2, 2.2);
  key.position.set(80, -120, 160);
  const rim = new THREE.DirectionalLight(0xe8b8a8, 0.7);
  rim.position.set(-120, 140, 60);
  scene.add(sky, key, rim);
  // It gets dark round the product when its light goes on, so that its own light is what you see (Skyler, Dec 30).
  const lamps = [sky, key, rim].map((l) => [l, l.intensity]), SOFT = 0.55, levels = o.room ?? { on: [0.35, 0.45], off: [1, 1] };
  const now = [...levels.on];
  let goes = null;
  function setRoom(level) {
    for (const [l, full] of lamps) l.intensity = full * level[0];
    scene.environmentIntensity = SOFT * level[1];
    now.splice(0, 2, ...level);
    dirty = true;
  }
  /** the light of the product is on or off: the room follows */
  function room(lit) {
    const to = lit ? levels.on : levels.off;
    if ((goes?.to ?? now).every((v, i) => v === to[i])) return;
    goes = { from: [...now], to, t0: performance.now() };
    if (reduceMotion.matches || !started) { goes = null; setRoom(to); }
  }
  setRoom(levels.on);

  // soft floor shadow
  const [floorW, floorD, floorZ] = o.floor ?? [130, 70, -4.8];
  let floorShadow;
  {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,0.55)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    floorShadow = new THREE.Mesh(new THREE.PlaneGeometry(floorW, floorD), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    floorShadow.position.z = floorZ;
    scene.add(floorShadow);
  }
  // glossy floor: the product is drawn a second time, mirrored under the floor, then faded out with distance
  const fadeScene = new THREE.Scene();
  let fade = null;
  // Where the take-apart moves parts down through the floor (the Sprout), the floor with its shadow and its mirror goes away
  const sinks = Object.values(partInfo).some((p) => p.explode?.[2] < 0), floorLeft = () => (sinks ? 1 - Math.min(1, o.state.explode * 100) : 1);
  {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,0.24)");
    grad.addColorStop(0.05, "rgba(255,255,255,0.14)");
    grad.addColorStop(0.13, "rgba(255,255,255,0)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const size = Math.max(floorW, floorD) * 8;
    // keeps only (reflection x the texture alpha): colour and alpha both scale, so the CSS studio shows through
    fade = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor,
    }));
    fade.position.z = floorZ;
    fadeScene.add(fade);
  }
  // One plane cuts the mirrored product at the floor. The product itself is drawn with the same plane, far above it: without a plane, the graphics card
  // would need a second program for each material, and building programs is what makes a page stand still.
  const FAR_UP = 1e5, cut = new THREE.Plane(new THREE.Vector3(0, 0, -1), FAR_UP);
  renderer.clippingPlanes = [cut];

  const device = new THREE.Group();
  device.rotation.z = o.yaw ?? 0;          // turn the product so its front faces the start view
  scene.add(device);
  const parts = {};
  for (const id of Object.keys(partInfo)) {
    const g = new THREE.Group();
    g.name = id;
    g.userData.part = id;
    device.add(g);
    parts[id] = { group: g, home: new THREE.Vector3(), materials: new Set(), ready: false };
  }

  // ---------------------------------------------------------------- size and the part of the canvas you can see
  // The product has the screen between the title and the bar. Shift the projection so its middle sits in the middle of that.
  function freeRect() {
    const W = canvas.clientWidth, H = canvas.clientHeight, { top } = canvas.getBoundingClientRect();
    // with the modes in the bar there is only Recenter up there, in the corner: the product starts right under the logo
    const hero = $("hero").getBoundingClientRect(), y0 = Math.max(($("dock").querySelector(".cz-modes") ? hero.top : hero.bottom) - top, 0) + 4;
    const bar = $("dock").getBoundingClientRect(), beside = bar.left > W * 0.4;     // on a phone on its side the bar is beside the product
    return { x0: 0, y0, x1: beside ? bar.left : W, y1: beside ? H : Math.max(y0 + 120, Math.min(H, bar.top - top - 8)), W, H };
  }
  function applyViewOffset() {
    const r = freeRect();
    if (!r.W || !r.H) return;
    camera.setViewOffset(r.W, r.H, r.W / 2 - (r.x0 + r.x1) / 2, r.H / 2 - (r.y0 + r.y1) / 2, r.W, r.H);
    camera.updateProjectionMatrix();
  }
  function resize(instant = true) {
    if (still) { resized = true; return; }                 // a new size clears the picture
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    applyViewOffset();
    refit(instant);
    dirty = true;
  }
  // when only the bar changes its height, for another tab or a panel, the product moves to its new place and does not jump
  const watch = new ResizeObserver((all) => resize(!(started && all.length === 1 && all[0].target === $("dock"))));
  watch.observe(canvas);
  watch.observe($("dock"));

  // ---------------------------------------------------------------- busy / error
  // The banner is for the eye; screen readers hear when work starts and when it is all done, not each percent.
  let busyCount = 0, readyTimer = 0;
  // the page shows the Hyphi loader until the first picture is whole. A long job, such as growing a pattern on a slow phone,
  // goes on behind the page after a while, with its own banner.
  // The product itself is not drawn before it is whole: half of it, or what is inside it, looks broken.
  const page = $("stage").classList, whole = () => { page.remove("is-loading", "is-growing"); device.visible = floorShadow.visible = true; dirty = true; };
  device.visible = floorShadow.visible = false;
  setTimeout(() => { if (page.contains("is-loading")) { page.remove("is-loading"); page.add("is-growing"); } }, 8000);
  // the slow picture behind the model, one of six. It starts with the first whole picture, when the place of the flower is known.
  let backdrop = null, heart = null, wholeNow = false;
  function startBackdrop() {
    if (backdrop || renderer.missing || !wholeNow || tween) return;
    const place = () => {                                  // where the flower is at the start, in shares of the free height from its middle: the same after a resize
      const f = freeRect(), mid = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2], high = f.y1 - f.y0;
      if (!heart) {
        device.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(parts[o.heart]?.group ?? device), at = toScreen(box.isEmpty() ? controls.target : box.getCenter(new THREE.Vector3()));
        heart = [(at.x - mid[0]) / high, (at.y - mid[1]) / high];
      }
      return [mid[0] + heart[0] * high, mid[1] + heart[1] * high];
    };
    backdrop = createBackdrop({ canvas, calm: $("hero"), free: freeRect, flower: place, on: state.power !== false });
  }
  function busy(text) {
    if (text) {
      if (!busyCount++ && !readyTimer) announce(text);
      clearTimeout(readyTimer);
      readyTimer = 0;
      $("busy-text").textContent = text; $("busy").hidden = false;
    } else if (--busyCount <= 0) {
      busyCount = 0; $("busy").hidden = true; startShimmer?.();
      if (built()) whole(); else building.then(whole);      // the loader stays until the product can be drawn
      if (!wholeNow) setTimeout(warmUp, 1500);
      wholeNow = true;
      clearTimeout(readyTimer);
      readyTimer = setTimeout(() => { readyTimer = 0; if ($("error").hidden) announce("The picture is ready."); }, 400);
    }
  }
  function busyText(text) { if (busyCount) $("busy-text").textContent = text; }
  const retries = new Map();         // what "Try again" runs -> what went wrong
  function showError(text, err, again) {
    console.error(err);
    if (again) retries.set(again, text);
    $("error").hidden = false;
    $("error-text").textContent = text;
    $("error-retry").hidden = !again;
  }
  /** The work behind an error went well after all: take its message away. */
  function clearError(again) {
    if (!retries.delete(again)) return;
    $("error").hidden = !retries.size;
    if (retries.size) $("error-text").textContent = [...retries.values()].at(-1);
  }
  $("error-retry").onclick = () => {
    const all = [...retries.keys()];
    retries.clear();
    $("error").hidden = true;
    all.forEach((again) => again());
  };
  if (renderer.missing && !renderer.flat) showError("This browser can't show 3D pictures. You can still pick options and save your design.", new Error("WebGL is not available"));

  // ---------------------------------------------------------------- take apart
  function applyExplode() {
    floorShadow.material.opacity = floorLeft();
    const t = state.explode;
    for (const [id, p] of Object.entries(parts)) {
      const at = o.explodeAt?.(id, t);
      const e = at ? at.offset : partInfo[id].explode.map((v) => v * t);
      p.group.position.set(p.home.x + e[0], p.home.y + e[1], p.home.z + e[2]);
      p.group.visible = at ? at.visible !== false : true;
    }
    dirty = true;
  }
  // ---------------------------------------------------------------- camera
  // The view always fits what it shows into the free part of the screen, as large as it goes and in the middle: the whole
  // product, or the parts the open tab is about. It fits again when the product, the screen or the side you look from
  // changes. Only a zoom or a shift by hand is left alone, until "Recenter", a tab or Take apart.
  const VIEWS = { iso: o.side ?? new THREE.Vector3(0.62, -0.95, 0.55), front: new THREE.Vector3(0, -1, 0.0001), back: new THREE.Vector3(0, 1, 0.0001), side: new THREE.Vector3(1, 0, 0.0001), left: new THREE.Vector3(-1, 0, 0.0001), top: new THREE.Vector3(0, -0.0001, 1), bottom: new THREE.Vector3(0, -0.0001, -1) };
  const OUT = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).filter((d) => d.some(Boolean)).map((d) => { const n = Math.hypot(...d); return d.map((v) => v / n); });
  let shows = null;            // the parts in view, or null for the whole product
  let byHand = false;          // the person zoomed or shifted the view
  let started = false;
  /** the points of a mesh that stick out furthest, in 26 directions: enough to fit it closely, unlike a box or a ball round it */
  function outline3d(geometry) {
    const at = geometry.attributes.position, seen = geometry.userData.outline;
    if (seen?.version === at.version) return seen.points;
    const a = at.array, best = OUT.map(() => -Infinity), which = OUT.map(() => 0);
    for (let i = 0; i < at.count; i++) {
      const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
      for (let k = 0; k < OUT.length; k++) { const d = OUT[k][0] * x + OUT[k][1] * y + OUT[k][2] * z; if (d > best[k]) { best[k] = d; which[k] = i; } }
    }
    const points = at.count ? [...new Set(which)].map((i) => new THREE.Vector3().fromBufferAttribute(at, i)) : [];
    geometry.userData.outline = { version: at.version, points };
    return points;
  }
  function pointsOf(ids) {
    const out = [];
    device.updateMatrixWorld(true);
    for (const id of ids ?? Object.keys(parts)) if (parts[id]?.ready) parts[id].group.traverseVisible((m) => {
      if (m.isMesh) for (const v of outline3d(m.geometry)) out.push(v.clone().applyMatrix4(m.matrixWorld));
    });
    return out;
  }
  /** the closest camera that shows all the points in the free part of the screen, looking from dir */
  function fitTo(points, dir) {
    const z = dir.clone().normalize(), x = new THREE.Vector3(0, 0, 1).cross(z).normalize(), y = z.clone().cross(x), r = freeRect();
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.9;            // a tenth stays free round it
    const tanX = tan * camera.aspect * (r.x1 - r.x0) / (r.W || 1), tanY = tan * (r.y1 - r.y0) / (r.H || 1);
    const p = points.map((v) => [v.dot(x), v.dot(y), v.dot(z)]);
    const mid = (k) => { let lo = Infinity, hi = -Infinity; for (const q of p) { lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]); } return (lo + hi) / 2; };
    let cx = mid(0), cy = mid(1), far = 0;
    const cz = mid(2);
    // near parts look bigger than far ones, so the middle on the screen is not quite the middle in space: a few rounds find it
    for (let round = 0; round < 6; round++) {
      far = -Infinity;
      for (const [a, b, c] of p) far = Math.max(far, c + Math.abs(a - cx) / tanX, c + Math.abs(b - cy) / tanY);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [a, b, c] of p) { const d = far - c, u = (a - cx) / d, v = (b - cy) / d; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
      cx += ((x0 + x1) / 2) * (far - cz);
      cy += ((y0 + y1) / 2) * (far - cz);
    }
    for (const [a, b, c] of p) far = Math.max(far, c + Math.abs(a - cx) / tanX, c + Math.abs(b - cy) / tanY);
    const target = new THREE.Vector3().addScaledVector(x, cx).addScaledVector(y, cy).addScaledVector(z, cz);
    return { target, position: target.clone().addScaledVector(z, far - cz) };
  }
  function moveCamera(points, dir, instant) {
    if (!points.length) return;
    const { target, position } = fitTo(points, dir), dist = position.distanceTo(target);
    camera.near = Math.max(0.5, dist / 100);
    camera.far = dist * 20;
    camera.updateProjectionMatrix();
    started = true;
    if (instant || reduceMotion.matches) {
      camera.position.copy(position);
      controls.target.copy(target);
      tween = null;
    } else {
      tween = { t0: performance.now(), fromPos: camera.position.clone(), fromTarget: controls.target.clone(), toPos: position, toTarget: target };
    }
    dirty = true;
  }
  const sideNow = () => (tween ? tween.toPos.clone().sub(tween.toTarget) : started ? camera.position.clone().sub(controls.target) : VIEWS.iso.clone());
  const syncWhole = () => { $("whole-view").hidden = !byHand && !shows; };
  /** fit what is in view again, from the side it is seen from */
  function refit(instant = true) {
    if (!byHand) moveCamera(pointsOf(shows), sideNow(), instant);
  }
  /** show these parts, or the whole product for null; dir: from which side */
  function look(ids, dir = sideNow()) {
    shows = ids;
    byHand = false;
    syncWhole();
    moveCamera(pointsOf(ids), Array.isArray(dir) ? new THREE.Vector3(...dir) : dir, false);
  }
  /** follow a move of the take-apart: fit the whole product as it will stand at t */
  function frameAt(t) {
    const now = o.state.explode;
    if (shows || (byHand && !now)) { shows = null; byHand = false; syncWhole(); }
    if (byHand) return;
    o.state.explode = t;
    applyExplode();
    const points = pointsOf(null);
    o.state.explode = now;
    applyExplode();
    moveCamera(points, sideNow(), false);
  }
  /** the view as it is, and back to one from before: for something that borrows the camera */
  const view = () => ({ shows, byHand, position: (tween?.toPos ?? camera.position).clone(), target: (tween?.toTarget ?? controls.target).clone() });
  function setView(v) {
    ({ shows, byHand } = v);
    syncWhole();
    if (!byHand) { moveCamera(pointsOf(shows), v.position.clone().sub(v.target), false); return; }
    tween = { t0: reduceMotion.matches ? -1e9 : performance.now(), fromPos: camera.position.clone(), fromTarget: controls.target.clone(), toPos: v.position, toTarget: v.target };
    dirty = true;
  }
  /** the box round these parts, or the points a function gives, on the screen, in CSS pixels; null: the whole product */
  function screenBox(ids) {
    const points = typeof ids === "function" ? ids() : pointsOf(ids);
    if (!points.length) return null;
    camera.updateMatrixWorld();
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const p of points) {
      p.project(camera);
      const x = ((p.x + 1) / 2) * canvas.clientWidth, y = ((1 - p.y) / 2) * canvas.clientHeight;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
    }
    return b;
  }
  /** places spread over the surface of these parts, about `many` for each mesh: { mesh, at }, with at in the frame of the mesh, so they move with it */
  function surface(ids, many = 40) {
    const out = [];
    for (const id of ids) if (parts[id]?.ready && parts[id].group.visible) parts[id].group.traverseVisible((mesh) => {
      const p = mesh.isMesh && (mesh.material.opacity > 0.3 || mesh.material.userData.ghost) ? mesh.geometry.attributes.position : null;
      if (!p?.count) return;
      const { index, userData } = mesh.geometry, faces = Math.floor((index?.count ?? p.count) / 3), step = Math.max(1, faces / many), v = new THREE.Vector3(), seen = userData.surface;
      if (seen?.version !== p.version || seen.many !== many) {
        const spots = [];
        for (let n = 0; n * step < faces; n++) {
          const mid = new THREE.Vector3(), f = Math.min(faces - 1, Math.floor((n + ((n * 0.618) % 1)) * step));      // uneven steps, or a tube gives them all on one side
          for (let k = 0; k < 3; k++) { const i = f * 3 + k; mid.add(v.fromBufferAttribute(p, index ? index.getX(i) : i)); }
          spots.push(mid.divideScalar(3));
        }
        userData.surface = { version: p.version, many, spots };
      }
      for (const at of userData.surface.spots) out.push({ mesh, at });
    });
    return out;
  }
  /** a place from surface(), or a point, in the world */
  const inWorld = (p) => (p.mesh ? p.at.clone().applyMatrix4(p.mesh.matrixWorld) : p.clone());
  /** false once the mesh of this place is gone from the product, or hidden */
  function stands({ mesh }) {
    for (let q = mesh; q; q = q.parent) { if (!q.visible) return false; if (q === device) return true; }
    return false;
  }
  /** where a point in the world is on the screen, in CSS pixels */
  function toScreen(p) {
    const v = p.clone().project(camera);
    return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight };
  }
  /** true while nothing of the product stands between the eye and this point in the world */
  function sees(p) {
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    let clear = true;
    device.traverseVisible((m) => { if (clear && m.isMesh && m.material.opacity > 0.3 && blocks(m, eye, p, 0.8)) clear = false; });
    return clear;
  }
  $("whole-view").onclick = () => look(null, VIEWS.iso);
  // a drag that only turns the product keeps it fitted; one that zooms or shifts it is the person's own view
  let before = null, settling = 0;
  controls.addEventListener("start", () => {
    tween = null;
    clearTimeout(settling);
    before ??= { far: camera.position.distanceTo(controls.target), target: controls.target.clone() };
  });
  controls.addEventListener("end", () => { clearTimeout(settling); settling = setTimeout(settle, 300); });
  function settle() {
    const far = camera.position.distanceTo(controls.target);
    if (before && (Math.abs(far / before.far - 1) > 0.02 || controls.target.distanceTo(before.target) > far * 0.01)) byHand = true;
    before = null;
    syncWhole();
    refit(false);
  }
  // ---- turn and zoom without a drag, a wheel or a pinch: keys while the model has the focus, and buttons that show once
  // one of them takes the focus
  /** az, el: turn round the product and over it, in radians */
  function turn(az, el = 0) {
    const d = camera.position.clone().sub(controls.target), r = d.length();
    const a = Math.atan2(d.y, d.x) + az, b = Math.min(1.5, Math.max(-1.5, Math.asin(d.z / r) + el));
    camera.position.copy(controls.target).add(new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)).multiplyScalar(r));
    tween = null;
    dirty = true;
    clearTimeout(settling);
    settling = setTimeout(settle, 300);
  }
  function zoom(k) {
    const d = camera.position.clone().sub(controls.target);
    d.setLength(Math.min(camera.far * 0.6, Math.max(camera.near * 20, d.length() * k)));
    camera.position.copy(controls.target).add(d);
    tween = null;
    byHand = dirty = true;
    syncWhole();
  }
  const STEP = Math.PI / 8;
  const turnBar = document.createElement("div");
  turnBar.className = "cz-keys"; turnBar.setAttribute("role", "group"); turnBar.setAttribute("aria-label", "Turn and zoom");
  for (const [name, run] of [["Turn left", () => turn(STEP)], ["Turn right", () => turn(-STEP)], ["Zoom in", () => zoom(0.8)], ["Zoom out", () => zoom(1.25)]]) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = name; b.onclick = run;
    turnBar.append(b);
  }
  canvas.after(turnBar);
  const KEYS = { ArrowLeft: () => turn(STEP), ArrowRight: () => turn(-STEP), ArrowUp: () => turn(0, STEP), ArrowDown: () => turn(0, -STEP),
    "+": () => zoom(0.8), "=": () => zoom(0.8), "-": () => zoom(1.25), _: () => zoom(1.25) };
  addEventListener("keydown", (e) => {
    if (document.activeElement !== canvas) return;       // single keys only work on the model itself
    if (KEYS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey && !/^Numpad\d/.test(e.code ?? "")) { e.preventDefault(); KEYS[e.key](); return; }
    const map = { Numpad1: e.ctrlKey ? "back" : "front", Numpad3: e.ctrlKey ? "left" : "side", Numpad7: e.ctrlKey ? "bottom" : "top" };
    if (map[e.code]) { e.preventDefault(); look(shows, VIEWS[map[e.code]]); }
    else if (e.code === "Home" || e.code === "NumpadDecimal") { e.preventDefault(); look(null); }
  });

  // ---------------------------------------------------------------- work the product itself
  const ray = new THREE.Raycaster(), solid = (m) => m.opacity > 0.3 || m.userData.ghost;      // what a tap hits; see-through parts of Explore count too
  let downAt = null;
  /** what is under a point on the canvas, or undefined */
  function hitAt(x, y) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const shown = (obj) => { for (let q = obj; q; q = q.parent) if (!q.visible) return false; return true; };
    return ray.intersectObject(device, true).find((h) => h.object.isMesh && solid(h.object.material) && shown(h.object));
  }
  /** the part under a point on the canvas, or null */
  function partAt(x, y) {
    let obj = hitAt(x, y)?.object;
    while (obj && !obj.userData.part) obj = obj.parent;
    return obj?.userData.part ?? null;
  }
  // A thin stem or a small switch is hard to hit, above all with a finger, so a tap close to a hotspot counts as well.
  const REACH = { touch: 34, pen: 22, mouse: 12 };     // screen pixels
  const sameAs = {};                                   // part -> the hotspot that also works it
  for (const [id, spot] of Object.entries(o.hotspots ?? {})) for (const part of spot.also ?? []) sameAs[part] = id;
  /** the closest of these parts that shows within reach pixels of a point on the canvas, or null */
  function partNear(ids, x, y, reach) {
    const r = canvas.getBoundingClientRect(), v = new THREE.Vector3(), near = [];
    for (const id of ids) {
      const p = parts[id];
      if (!p?.ready || !p.group.visible) continue;
      const found = [];
      p.group.traverseVisible((m) => {
        const at = m.isMesh && solid(m.material) ? m.geometry.attributes.position : null;
        if (!at) return;
        for (let i = 0, step = Math.max(1, Math.floor(at.count / 150)); i < at.count; i += step) {
          v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).project(camera);
          if (Math.abs(v.z) > 1) continue;
          const sx = r.left + ((v.x + 1) / 2) * r.width, sy = r.top + ((1 - v.y) / 2) * r.height, d = Math.hypot(sx - x, sy - y);
          if (d <= reach) found.push({ id, d, x: sx, y: sy });
        }
      });
      found.sort((a, b) => a.d - b.d);
      // a few points spread over what is in reach: enough to tell a part that shows from one behind another
      for (let k = 0; k < 5 && found.length; k++) { const c = found[Math.floor((k * (found.length - 1)) / 4)]; if (!near.includes(c)) near.push(c); }
    }
    return near.sort((a, b) => a.d - b.d).find((c) => partAt(c.x, c.y) === c.id)?.id ?? null;
  }
  /** which hotspot a pointer at this point works, or null */
  function spotAt(x, y, pointerType) {
    const hit = partAt(x, y), reach = REACH[pointerType] ?? REACH.mouse;
    const can = (id) => o.hotspots[id] && !o.hotspots[id].off?.();
    if (can(hit)) return hit;
    // on a part that does the same as a hotspot, a small hotspot right beside the finger still goes first
    return partNear(Object.keys(o.hotspots).filter((id) => can(id) && !o.hotspots[id].exact), x, y, sameAs[hit] ? reach / 2 : reach)
      ?? sameAs[hit] ?? sameAs[partNear(Object.keys(sameAs), x, y, reach)] ?? null;
  }
  // hotspots: a hint follows the pointer over a part you can work, and that part lights up a little
  const hotHint = document.createElement("div");
  hotHint.className = "cz-hot-hint";
  hotHint.hidden = true;
  hotHint.setAttribute("aria-hidden", "true");
  document.body.append(hotHint);
  let hotPart = null, hotFrame = 0;
  /** the edges of the part shine a little. Its own light stays as it is. */
  function lightUp(id, on) {
    for (const m of parts[id]?.materials ?? []) { patchShimmer(m); if (m.userData.shim) m.userData.shim.uShim.value.w = on ? 0.5 : 0; }
    dirty = true;
  }
  function setHot(id, x, y) {
    const spot = id ? o.hotspots?.[id] : null;
    if (!spot) id = null;
    if (id !== hotPart) { if (hotPart) lightUp(hotPart, false); if (id) lightUp(id, true); hotPart = id; }
    canvas.style.cursor = id ? "pointer" : "";
    hotHint.hidden = !id;
    if (id) { hotHint.textContent = spot.hint(); hotHint.style.left = `${x + 16}px`; hotHint.style.top = `${y + 16}px`; }
  }
  if (o.hotspots) {
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || e.buttons) { setHot(null); return; }
      cancelAnimationFrame(hotFrame);
      hotFrame = requestAnimationFrame(() => setHot(spotAt(e.clientX, e.clientY, e.pointerType), e.clientX, e.clientY));
    });
    canvas.addEventListener("pointerleave", () => { cancelAnimationFrame(hotFrame); setHot(null); });
  }
  // Every hotspot has a button for keyboards and screen readers. The buttons are hidden until one takes the focus,
  // so the screen shows only the model.
  const spotButtons = {};
  const keyLabel = (id) => (o.hotspots[id].says ?? o.hotspots[id].hint)();
  const relabel = () => { for (const [k, b] of Object.entries(spotButtons)) { b.textContent = keyLabel(k); b.hidden = !!o.hotspots[k].off?.(); } };
  /** from: where on the model you clicked. A key press has no place, so it starts in the middle of the part. */
  function runSpot(id, from = middleOf(id)) {
    ripple(from);
    o.hotspots[id].run();
    shimmer.used.add(id);
    // once the action has settled (the clip takes a moment to open)
    requestAnimationFrame(relabel);
    setTimeout(relabel, 500);
  }
  if (o.hotspots) {
    const box = document.createElement("div");
    box.className = "cz-keys"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Work the model");
    for (const id of Object.keys(o.hotspots)) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = keyLabel(id); b.hidden = !!o.hotspots[id].off?.();
      b.onclick = () => runSpot(id);
      spotButtons[id] = b;
      box.append(b);
    }
    canvas.after(box);
  }

  // ---------------------------------------------------------------- shimmer: a holographic band passes over what you can click
  // A hint, not a show: it runs once soon after the model loads and then now and then, and never again on a part that
  // has been used. No shimmer with reduced motion.
  const shimmer = { used: new Set(), patched: new WeakSet(), axis: new THREE.Vector3(0.62, -0.35, 0.7).normalize(), timer: 0 };
  const ripples = { at: { value: new THREE.Vector3() }, how: { value: new THREE.Vector3(0, 8, 0) } };      // shared by all parts; how: radius, width (mm), strength
  function patchShimmer(m) {
    if (shimmer.patched.has(m) || !m.isMeshStandardMaterial) return;
    shimmer.patched.add(m);
    m.userData.shim = { uShim: { value: new THREE.Vector4(0, 6, 0, 0) }, uShimAxis: { value: shimmer.axis }, uRipple: ripples.at, uRippleHow: ripples.how };
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, rr) => {
      prev?.call(m, sh, rr);
      Object.assign(sh.uniforms, m.userData.shim);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vShimW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvShimW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vShimW;\nuniform vec4 uShim;\nuniform vec3 uShimAxis;\nuniform vec3 uRipple;\nuniform vec3 uRippleHow;")
        .replace("#include <opaque_fragment>", `if (uShim.z > 0.0) {
          float d = dot(vShimW, uShimAxis) - uShim.x;
          vec3 holo = 0.5 + 0.5 * cos(6.2832 * (dot(vShimW, vec3(0.045, 0.03, 0.038)) + vec3(0.0, 0.33, 0.67)));
          outgoingLight += holo * exp(-d * d / (uShim.y * uShim.y)) * uShim.z;
        }
        if (uShim.w > 0.0) {
          float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          outgoingLight += vec3(0.72, 0.58, 1.0) * edge * edge * edge * uShim.w;
        }
        if (uRippleHow.z > 0.0) {
          // a ring that grows from the place of the click, with a weaker one behind it; the colors run outward
          float from = distance(vShimW, uRipple), d = from - uRippleHow.x, behind = d + 2.6 * uRippleHow.y;
          float ring = exp(-d * d / (uRippleHow.y * uRippleHow.y)) + 0.4 * exp(-behind * behind / (uRippleHow.y * uRippleHow.y));
          vec3 holo = 0.5 + 0.5 * cos(6.2832 * (d / (2.4 * uRippleHow.y) + vec3(0.0, 0.33, 0.67)));
          outgoingLight = outgoingLight * (1.0 - 0.5 * min(ring, 1.0) * uRippleHow.z) + holo * ring * uRippleHow.z;
        }
        #include <opaque_fragment>`);
    };
    const key = m.customProgramCacheKey?.bind(m);
    m.customProgramCacheKey = () => `${key ? key() : ""}|shim`;
    m.needsUpdate = true;
  }
  function sweep(id, dur = 1100) {
    return new Promise((done) => {
      const mats = [...(parts[id]?.materials ?? [])];
      mats.forEach(patchShimmer);
      const b = new THREE.Box3().setFromObject(parts[id].group);
      if (b.isEmpty()) return done();
      const pts = [b.min, b.max, new THREE.Vector3(b.min.x, b.max.y, b.min.z), new THREE.Vector3(b.max.x, b.min.y, b.max.z),
        new THREE.Vector3(b.min.x, b.min.y, b.max.z), new THREE.Vector3(b.max.x, b.max.y, b.min.z)].map((v) => v.dot(shimmer.axis));
      const lo = Math.min(...pts), hi = Math.max(...pts), w = Math.max(3, (hi - lo) * 0.18), t0 = performance.now();
      const step = (now) => {
        const u = Math.min(1, (now - t0) / dur);
        for (const m of mats) if (m.userData.shim) { const s = m.userData.shim.uShim.value; s.x = lo - w + (hi - lo + 2 * w) * u; s.y = w; s.z = 0.55 * Math.sin(Math.PI * u); }
        dirty = true;
        if (u < 1) requestAnimationFrame(step); else { for (const m of mats) if (m.userData.shim) m.userData.shim.uShim.value.z = 0; dirty = true; done(); }
      };
      requestAnimationFrame(step);
    });
  }
  /** the answer to a click: the rainbow of the shimmer runs out over the whole product from where you clicked */
  let rippleFrame = 0;
  function ripple(from, dur = 1000) {
    if (reduceMotion.matches || !from) return;
    cancelAnimationFrame(rippleFrame);
    for (const p of Object.values(parts)) p.materials.forEach(patchShimmer);
    const box = new THREE.Box3().setFromObject(device), far = Math.max(20, new THREE.Vector3().subVectors(box.max, from).max(new THREE.Vector3().subVectors(from, box.min)).length());
    const { at, how } = ripples, wide = Math.min(14, Math.max(5, far * 0.07)), t0 = performance.now();
    at.value.copy(from);
    const step = (now) => {
      const u = Math.min(1, Math.max(0, (now - t0) / dur));
      how.value.set((far + 3 * wide) * (1 - (1 - u) ** 1.7), wide, u < 1 ? 0.95 * Math.min(1, u * 12) * (1 - u) ** 0.8 : 0);
      dirty = true;
      if (u < 1) rippleFrame = requestAnimationFrame(step);
    };
    rippleFrame = requestAnimationFrame(step);
  }
  function middleOf(id) {
    const box = new THREE.Box3().setFromObject(parts[id].group);
    return box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
  }
  async function shimmerRound() {
    if (reduceMotion.matches || document.hidden || state.explode) return;
    for (const id of Object.keys(o.hotspots ?? {})) {
      if (shimmer.used.has(id) || !parts[id]?.ready || !parts[id].group.visible) continue;
      await sweep(id);
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  function startShimmer() {
    if (!o.hotspots || shimmer.timer) return;
    for (const p of Object.values(parts)) p.materials.forEach(patchShimmer);   // now, so the first click doesn't wait for it
    shimmer.timer = setTimeout(function again() { shimmerRound(); shimmer.timer = setTimeout(again, 45000); }, 2500);
  }
  // a click is one pointer, the main button, and no move away in between: not a drag back to its start, not a pinch
  const down = new Set();
  canvas.addEventListener("pointerdown", (e) => {
    if (e.isPrimary) down.clear();
    down.add(e.pointerId);
    downAt = down.size === 1 && !e.button ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  });
  const slack = (e) => (e.pointerType === "touch" ? 12 : 6);     // a finger rolls a little during a tap
  canvas.addEventListener("pointermove", (e) => {
    if (downAt?.id === e.pointerId && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > slack(e)) downAt = null;
  });
  canvas.addEventListener("pointercancel", (e) => { down.delete(e.pointerId); downAt = null; });
  canvas.addEventListener("pointerup", (e) => {
    const at = downAt;
    down.delete(e.pointerId);
    downAt = null;
    if (!at || at.id !== e.pointerId || Math.hypot(e.clientX - at.x, e.clientY - at.y) > slack(e)) return;
    const id = o.hotspots ? spotAt(e.clientX, e.clientY, e.pointerType) : null;
    if (!id) return;
    // a tap beside a thin part: the place on it that is closest to the finger, about
    const from = hitAt(e.clientX, e.clientY)?.point ?? ray.ray.closestPointToPoint(middleOf(id) ?? controls.target, new THREE.Vector3());
    runSpot(id, from);
    if (e.pointerType !== "touch") setHot(id, e.clientX, e.clientY);   // the hint now says what a click does next
  });

  // ---------------------------------------------------------------- the bar with the options
  // a tab turns the view to the side where its parts look best, but tabs about the same parts keep the side you turned to
  const sideOf = (ids) => (o.sides && String(ids) !== String(shows) ? (o.sides[ids?.[0]] ?? VIEWS.iso) : undefined);
  const toView = (ids, dir) => look(ids, dir ?? (ids ? sideOf(ids) : VIEWS.iso));
  const syncDock = o.cards ? setupCards($("dock"), toView, o.cards) : setupDock($("dock"), (ids) => look(ids, sideOf(ids)));
  // ---------------------------------------------------------------- product switcher in the title
  function openMenu(open) {
    $("product-menu").hidden = !open;
    $("product-switch").setAttribute("aria-expanded", String(open));
    if (open) $("product-menu").querySelector("a")?.focus();
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("product-menu").hidden) { openMenu(false); $("product-switch").focus(); } });
  $("product-switch").onclick = () => { if ($("product-menu").children.length > 1) openMenu($("product-menu").hidden); };
  // The menu holds this page and the products that are switched on. With nothing else to show, the title is only a title.
  const arrow = $("product-switch").querySelector("[data-icon]");
  if (arrow) arrow.hidden = true;
  lineup().then((list) => {
    const menu = $("product-menu"), here = menu.querySelector("a"), at = here.getAttribute("href");
    const rows = list.filter((p) => !p.customizer.endsWith(at)).map((p) => {
      const a = document.createElement("a");
      a.href = p.customizer;
      a.textContent = p.name.replace(/^Hyphi /, "") + (p.shown ? "" : " (hidden)");
      const li = document.createElement("li");
      li.append(a);
      return li;
    });
    menu.append(...rows);
    if (arrow) arrow.hidden = !rows.length;
  });
  document.addEventListener("click", (e) => { if (!$("product-menu").hidden && !e.target.closest(".cz-switch")) openMenu(false); });

  // ---------------------------------------------------------------- the light, the price and the picked choices
  function refreshInfo() {
    if (still || arriving) return;                         // together(): the cards change with the picture
    const d = o.describe?.() ?? {};
    if ($("status").textContent !== (d.status ?? "")) $("status").textContent = d.status ?? "";   // read out when it changes
    $("price").textContent = d.price ?? "";
    syncDock();
    relabel();
    told.forEach((fn) => fn());
    backdrop?.light(state.power !== false);
  }
  const told = [];           // run after the light, the price or a choice changed
  document.addEventListener("input", refreshInfo);
  document.addEventListener("change", refreshInfo);
  document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = svg(el.dataset.icon)));
  reduceMotion.addEventListener("change", () => { controls.enableDamping = !reduceMotion.matches; });

  // ---------------------------------------------------------------- loop
  // Without a graphics card (flat.js) a picture takes some time: a rough one while something moves, as rough as this device needs, and a fine one after it.
  let coarse = 1, fine = 0, work = null, spent = 0, next = 0, seenOnce = false;      // dots for one pixel of the page; when the fine one is due; the fine one, half done, and its ms
  function renderFlat(t) {
    const now = performance.now();
    if (dirty) {
      dirty = false;
      work = null;                                           // what it shows is old
      if (!device.visible) return;                         // the loader is there
      first.forEach((fn) => fn());
      for (const _ of renderer.picture(scene, camera, coarse, 1));
      const took = performance.now() - now;
      if (seenOnce) coarse = Math.min(1, Math.max(0.35, coarse * Math.sqrt(Math.min(1.5, Math.max(0.4, 45 / took)))));      // the first one also reads the shapes
      seenOnce = true;
      fine = performance.now() + 140;
      drawn.forEach((fn) => fn());
      return;
    }
    // a light that changes its color does so in slow steps, so that the page stays quick
    if (!work && !fine && t > next && o.animated?.()) { o.tick?.(t); dirty = false; fine = 1; }
    if (fine && t > fine) { fine = 0; spent = 0; first.forEach((fn) => fn()); work = renderer.picture(scene, camera, Math.min(devicePixelRatio, 1.5), 2); }
    if (!work) return;
    let done = false;
    while (!done && performance.now() - now < 24) done = work.next().done;
    spent += performance.now() - now;
    if (done) { work = null; next = t + Math.max(500, 3 * spent); drawn.forEach((fn) => fn()); }
  }
  function render() {
    first.forEach((fn) => fn());
    renderer.clear();
    const floor = floorLeft();
    fade.material.opacity = floor;
    if (floor > 0 && camera.position.z > floorZ + 0.5) {
      // mirror the product through the floor plane, keep only what lies under the floor, then fade it
      const pz = device.position.z;
      device.scale.z = -1;
      device.position.z = 2 * floorZ - pz;
      floorShadow.visible = false;
      cut.constant = floorZ;
      renderer.render(scene, camera);
      cut.constant = FAR_UP;
      device.scale.z = 1;
      device.position.z = pz;
      floorShadow.visible = true;
      renderer.render(fadeScene, camera);
      renderer.clearDepth();
    }
    renderer.render(scene, camera);
  }
  // The graphics card builds a program for each new kind of material, and a picture that needs one makes the page stand still until it is there:
  // up to 15 seconds on Skyler's computer. So the programs are built first, beside the page, and the old picture stays until they are ready.
  const known = new WeakMap(), SLOWEST = 20000;
  let building = null;
  const others = [[fadeScene, camera]];       // small scenes of their own, such as the shade of a lamp
  function build() {
    const mine = Promise.race([Promise.all([renderer.compileAsync(scene, camera), ...others.splice(0).map(([s, eye]) => renderer.compileAsync(s, eye))]), new Promise((done) => setTimeout(done, SLOWEST))]).catch(() => {}), all = Promise.all([building, mine]).then(() => { if (building === all) building = null; dirty = true; });
    building = all;
  }
  // three.js draws a see-through material with two sides in two passes, and counts its version up for each: that is not a change
  const versionOf = (m) => (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass ? "two passes" : m.version);
  function built() {
    if (renderer.missing) return true;
    let fresh = false;
    scene.traverse((q) => {
      for (const m of Array.isArray(q.material) ? q.material : q.material ? [q.material] : []) if (known.get(m) !== versionOf(m)) { known.set(m, versionOf(m)); fresh = true; }
    });
    if (fresh) build();
    return !building;
  }
  /** What a later click needs: list() gives the materials that are not on the product yet, or that turn see-through later. It is asked once, soon after the start. */
  const later = [], warm = (list) => later.push(list);
  const seeThrough = (m) => Object.assign(Object.create(m), { transparent: true });      // the same material, for a program of its own
  function warmUp() {
    if (renderer.missing || !renderer.extensions.has("KHR_parallel_shader_compile")) return;      // without it, building ahead would stop the page too
    const box = new THREE.BoxGeometry(), g = new THREE.Group();
    for (const m of new Set(later.splice(0).flatMap((list) => list()))) { patchShimmer(m); g.add(new THREE.Mesh(box, m), new THREE.Mesh(box, seeThrough(m))); }
    warmed.push(g);
    renderer.compileAsync(g, camera, scene).catch(() => {});      // the picture does not wait for these
  }
  const warmed = [];                      // kept, so that three.js keeps the programs
  const first = [], drawn = [];          // run before and after each new picture
  /**
   * Makes a whole new design and shows it in one go (Skyler, Jan 1: "wait till all of the changes are ready"). Until every part of it is there, the picture
   * and the cards stay as they were, and a small Hyphi loader turns in place of Randomize all. Something that takes very long does not hold up the rest.
   */
  const LONGEST = 15000;
  async function together(change) {
    if (renderer.missing && !renderer.flat) { change(); return; }      // there is no picture to wait for
    const mine = ++designs;
    still = true;
    $("dock").classList.add("is-growing");
    change();
    await Promise.race([settled(), new Promise((done) => setTimeout(done, LONGEST))]);
    if (mine !== designs) return;                             // another design is on its way: that one shows
    still = false; arriving = true;
    if (resized) { resized = false; resize(); }
    tween = null;
    refit(true);
    dirty = true;
    if (!device.visible) arrived();                        // the page is still loading, or a part of it did not come
  }
  /** the first picture of it is there */
  function arrived() { if (!arriving || still) return; arriving = false; $("dock").classList.remove("is-growing"); refreshInfo(); }
  drawn.push(arrived);
  let held = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (tween) {
      const k = Math.min(1, (t - tween.t0) / 650);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
      if (k >= 1) tween = null;
      dirty = true;
    }
    if (goes) {
      const k = Math.min(1, (t - goes.t0) / 450), { from, to } = goes;
      setRoom(k < 1 ? from.map((v, i) => v + (to[i] - v) * Math.max(0, k)) : to);
      if (k >= 1) goes = null;
    }
    if (still) return;                                     // together() is not ready yet
    if (controls.update()) dirty = true;
    if (renderer.missing && renderer.flat) { renderFlat(t); return; }
    if (o.animated?.()) { o.tick?.(t); dirty = true; }
    if (!dirty) return;
    if (!built()) {
      held ||= t;
      if (t - held < SLOWEST) return;                      // whatever is slow there: a late picture is better than none
    }
    held = 0;
    dirty = false;
    render();
    startBackdrop();
    drawn.forEach((fn) => fn());
  }

  const api = {
    THREE, scene, camera, renderer, controls, device, parts,
    markDirty: () => (dirty = true),
    busy, busyText, showError, clearError, warm, together,
    get growing() { return still; },
    applyExplode, refit, look, frameAt, view, setView, screenBox, toScreen, surface, inWorld, stands, sees, freeRect, room, onBeforeDraw: (fn, scene, eye) => { first.push(fn); if (scene) others.push([scene, eye]); }, onDraw: (fn) => drawn.push(fn), onInfo: (fn) => { told.push(fn); fn(); }, resize, refreshInfo,
    start() { resize(); requestAnimationFrame(frame); },
    get backdrop() { return backdrop; },
  };
  if (new URLSearchParams(location.search).has("debug")) window.__stage = api;   // for browser tests
  return api;
}
