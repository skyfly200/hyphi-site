// Smart Sprout full-page 3D customizer.
// Geometry for the case and the ornament comes from the customizer worker (../web/worker.js, unchanged).
// Board, stem, slide base and USB cover are baked GLB parts (./models). Units are mm, z up.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const $ = (id) => document.getElementById(id);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

// ---------------------------------------------------------------- data
const SHAPES = { tetra: "Tetrahedron", cube: "Cube", octa: "Octahedron", dodeca: "Dodecahedron", icosa: "Icosahedron" };
const SHAPE_FALLBACK = [
  ["tetra", "Tetrahedron", "4 faces · 4 LEDs"], ["cube", "Cube", "6 faces · 6 LEDs"], ["octa", "Octahedron", "8 faces · 8 LEDs"],
  ["dodeca", "Dodecahedron", "12 faces · 12 LEDs"], ["icosa", "Icosahedron", "20 faces · 20 LEDs"],
];
const CASE_COLOURS = { sage: ["Sage", 0x9fb8a4], bone: ["Bone", 0xe6e0d2], charcoal: ["Charcoal", 0x34363a], violet: ["Violet", 0x7b5cfa], ember: ["Ember", 0xff6b35] };
const STEM_COLOURS = { natural: ["Natural white", 0xf2f0ea], black: ["Black", 0x26262b], mint: ["Mint", 0x3dffc0], violet: ["Violet", 0x7b5cfa] };
const PATTERN_NAMES = { voronoi: "Voronoi", pebbles: "Pebbles", hyphae: "Hyphae", contours: "Contours", truchet: "Truchet", moire: "Moire", reaction: "Reaction", none: "Clear windows" };

// Assembly placement (case frame, mm). Approximate: worked out from the part bounding boxes and the hand-offs.
const BOARD = { ox: -25.58, oy: -7, top: 2.43 };          // board OBJ frame -> case frame (rotated 90 deg about z)
const STEM_BOARD_XY = [7.0, 23.1];                          // stem axis in board coords (stem hand-off, 2026-12-12)
const STEM_X = STEM_BOARD_XY[1] + BOARD.ox;                 // board (x, y) -> case (y + ox, x + oy)
const STEM_Y = STEM_BOARD_XY[0] + BOARD.oy;
const LID_TOP = 7.4;                                        // manifest top.P.TOP_Z
const STEM_LEN = 50;
const PLAIN_END = 2;                                        // stem plain end that seats in the ornament

const PART_INFO = {
  ornament: { name: "Bloom ornament", what: "Folds from one flat print into the bloom shape. Each face is a window with its own rib pattern from your seed, and one LED lights each face.", explode: [0, 0, 26] },
  stem: { name: "Stem", what: "50 mm of flexible NinjaFlex TPU with three aluminium posing wires inside, so you can bend it and it stays put. The LED flex runs up through its bore.", explode: [0, 0, 14] },
  shell: { name: "Case", what: "The textured shell. Your seed grows the pattern on the top and all the way round the sides.", explode: [0, 0, 0] },
  board: { name: "Main board", what: "14 x 50 mm board with the nRF54L15 radio chip, the battery charger and 14 LEDs that light the case from inside.", explode: [0, 0, -12] },
  base: { name: "Slide base", what: "Closes the case from below and holds the board in place.", explode: [0, 0, -22] },
  usb: { name: "USB cover", what: "Soft TPU cover over the USB-C charging port.", explode: [16, 0, 0] },
};

// ---------------------------------------------------------------- worker
const worker = new Worker(new URL("../web/worker.js", import.meta.url), { type: "module" });
let nextId = 1;
const pending = new Map();
worker.onmessage = (ev) => {
  const msg = ev.data;
  const job = pending.get(msg.id);
  if (!job) return;
  if (msg.type === "progress") { job.progress?.(msg); return; }
  pending.delete(msg.id);
  if (msg.type === "error") job.reject(new Error(msg.message));
  else job.resolve(msg);
};
worker.onerror = (e) => showError("The 3D engine could not start in this browser.", e);
function call(type, payload = {}, progress) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, progress });
    worker.postMessage({ id, type, ...payload });
  });
}

// ---------------------------------------------------------------- state + URL
const state = {
  solid: "dodeca", seed: "", pattern: "auto", opattern: "auto", caseColour: "sage", stemColour: "natural", mode: "customize",
  effect: "seed", colour: "#ff6b35", brightness: 0.8, speed: 0.5, power: true, caseGlow: true,
  explode: 0, xray: false, flat: false, labels: true, selected: null,
};
const HASH_KEYS = { solid: "solid", seed: "seed", pattern: "pattern", opattern: "opattern", case: "caseColour", stem: "stemColour", mode: "mode" };

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const [k, s] of Object.entries(HASH_KEYS)) if (p.has(k)) state[s] = p.get(k);
  if (!SHAPES[state.solid]) state.solid = "dodeca";
  if (!CASE_COLOURS[state.caseColour]) state.caseColour = "sage";
  if (!STEM_COLOURS[state.stemColour]) state.stemColour = "natural";
  if (!["customize", "how", "control"].includes(state.mode)) state.mode = "customize";
}
function writeHash() {
  const p = new URLSearchParams();
  for (const [k, s] of Object.entries(HASH_KEYS)) p.set(k, state[s]);
  history.replaceState(null, "", `#${p}`);
}
function randomSeed() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- scene
const canvas = $("canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a0f);

const camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
camera.up.set(0, 0, 1);
camera.position.set(140, -190, 120);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = !reduceMotion.matches;
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
controls.target.set(0, 0, 25);
controls.addEventListener("change", () => (dirty = true));
// until the person moves the view, keep refitting as parts arrive
controls.addEventListener("start", () => (userMoved = true));

scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a1420, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(80, -120, 160);
scene.add(key);
const rim = new THREE.DirectionalLight(0x9d86ff, 1.0);
rim.position.set(-120, 140, 60);
scene.add(rim);

// soft floor shadow
{
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(130, 70), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  floor.position.z = -4.8;
  scene.add(floor);
}

const device = new THREE.Group();
scene.add(device);
const parts = {};
for (const id of Object.keys(PART_INFO)) {
  const g = new THREE.Group();
  g.name = id;
  g.userData.part = id;
  device.add(g);
  parts[id] = { group: g, home: new THREE.Vector3(), anchor: new THREE.Vector3(), materials: new Set(), ready: false };
}

const caseMat = new THREE.MeshStandardMaterial({ color: CASE_COLOURS.sage[1], roughness: 0.6, metalness: 0.0, emissive: 0x000000 });
const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a3d3c, roughness: 0.55 });
parts.shell.materials.add(caseMat);
parts.ornament.materials.add(frameMat);

let dirty = true;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  applyViewOffset();
  dirty = true;
}
// The drawer (wide screens) or the sheet (phones) covers part of the canvas.
// Shift the projection so the middle of the view sits in the part you can see.
function freeRect() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const panel = $("panel").getBoundingClientRect();
  const top = Math.max($("modes").getBoundingClientRect().bottom, 0) + 8;
  if (innerWidth > 720) return { x0: 0, y0: top, x1: Math.min(W, panel.left - 8), y1: H, W, H };
  const tools = $("viewtools").getBoundingClientRect().bottom + 8;
  return { x0: 0, y0: tools, x1: W, y1: Math.max(tools + 120, Math.min(H, panel.top)), W, H };
}
function applyViewOffset() {
  const r = freeRect();
  if (!r.W || !r.H) return;
  camera.setViewOffset(r.W, r.H, r.W / 2 - (r.x0 + r.x1) / 2, r.H / 2 - (r.y0 + r.y1) / 2, r.W, r.H);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);

// ---------------------------------------------------------------- busy / error
let busyCount = 0;
function busy(text) {
  if (text) { busyCount++; $("busy-text").textContent = text; $("busy").hidden = false; }
  else if (--busyCount <= 0) { busyCount = 0; $("busy").hidden = true; }
}
function busyText(text) { if (busyCount) $("busy-text").textContent = text; }
let retry = null;
function showError(text, err, again) {
  console.error(err);
  $("error-text").textContent = text;
  $("error-retry").hidden = !again;
  retry = again;
  $("error").hidden = false;
}
$("error-retry").onclick = () => { $("error").hidden = true; retry?.(); };
const STEP_WORDS = { "texture maps": "Growing the texture", "cutting the top": "Cutting the top pattern" };

// ---------------------------------------------------------------- geometry helpers
function geometryOf(m, matrix) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(m.positions), 3));
  geo.setIndex(new THREE.BufferAttribute(m.indices, 1));
  if (matrix) geo.applyMatrix4(matrix);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  geo.dispose();
  return flat;
}
function clear(group) {
  for (const child of [...group.children]) {
    child.traverse((o) => o.geometry?.dispose());
    group.remove(child);
  }
}

// ---------------------------------------------------------------- static parts (GLB)
const loader = new GLTFLoader();
function loadGlb(name) {
  return new Promise((resolve, reject) => loader.load(new URL(`./models/${name}.glb`, import.meta.url).href, (g) => resolve(g.scene), undefined, reject));
}
async function loadStaticParts() {
  const [board, stem, base, usb] = await Promise.all(["pcb", "stem", "slide_base", "usb_cover"].map(loadGlb));
  // board: OBJ frame (x 0..14, y -50.9..0, top at z 0) -> case frame
  board.rotation.z = Math.PI / 2;
  board.position.set(BOARD.ox, BOARD.oy, BOARD.top);
  parts.board.group.add(board);
  // stem: axis +z, base at z 0
  stem.position.set(STEM_X, STEM_Y, LID_TOP);
  parts.stem.group.add(stem);
  // slide base sits at the bottom of the case, USB cover over the port end (+x)
  base.position.set(0, 0, -4.7);
  parts.base.group.add(base);
  usb.position.set(0, 0, 1.0);
  parts.usb.group.add(usb);
  const tint = (root, part, fn) => root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    fn?.(o.material, o);
    parts[part].materials.add(o.material);
  });
  tint(board, "board");
  tint(stem, "stem", (m) => { if (/ninjaflex|tpu/i.test(m.name)) { m.userData.stemBody = true; m.color.setHex(STEM_COLOURS[state.stemColour][1]); m.roughness = 0.5; } });
  tint(base, "base", (m) => { m.color.setHex(0x2c2c34); m.roughness = 0.7; });
  tint(usb, "usb", (m) => { m.color.setHex(0x1d1d22); m.roughness = 0.8; });
  parts.board.anchor.set(-8, 0, BOARD.top + 1);
  parts.stem.anchor.set(STEM_X, STEM_Y, LID_TOP + STEM_LEN * 0.55);
  parts.base.anchor.set(-14, 0, -4.2);
  parts.usb.anchor.set(30, 0, 4);
  for (const id of ["board", "stem", "base", "usb"]) parts[id].ready = true;
  dirty = true;
}

// ---------------------------------------------------------------- case (worker)
let caseInfo = null;
let caseJob = 0;
async function growCase() {
  const job = ++caseJob;
  busy("Growing the case texture");
  try {
    const r = await call("preview", { seed: seedValue(), pattern: state.pattern }, (m) => busyText(`${STEP_WORDS[m.step] ?? "Growing the case"} ${Math.round(m.fraction * 100)}%`));
    if (job !== caseJob) return;
    clear(parts.shell.group);
    for (const p of r.parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(p.positions, 3));
      geo.setIndex(new THREE.BufferAttribute(p.indices, 1));
      const flat = geo.toNonIndexed();
      flat.computeVertexNormals();
      geo.dispose();
      const mesh = new THREE.Mesh(flat, caseMat);
      mesh.renderOrder = 2;
      parts.shell.group.add(mesh);
    }
    parts.shell.anchor.set(14, 9.2, 5);
    parts.shell.ready = true;
    caseInfo = r.info;
    applyXray();
    renderSummary();
    dirty = true;
  } catch (err) {
    if (job === caseJob) showError("The case texture did not grow.", err, growCase);
  } finally {
    busy("");
  }
}

// ---------------------------------------------------------------- ornament (worker)
let ornInfo = null;
let ornFaces = null;
let ornJob = 0;
const ledSprites = [];
const ornLight = new THREE.PointLight(0xffffff, 0, 90, 1.6);
const caseLight = new THREE.PointLight(0xffffff, 0, 60, 1.6);
caseLight.position.set(0, 0, 3);
scene.add(caseLight);
const glowTexture = (() => {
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

async function growOrnament() {
  const job = ++ornJob;
  busy("Growing the bloom");
  try {
    const r = await call("ornament-preview", { seed: seedValue(), shape: SHAPES[state.solid], pattern: state.opattern });
    if (job !== ornJob) return;
    ornInfo = r.info;
    ornFaces = r.faces;
    buildOrnament();
    renderSummary();
  } catch (err) {
    if (job === ornJob) showError("The bloom did not grow.", err, growOrnament);
  } finally {
    busy("");
  }
}

function buildOrnament() {
  const g = parts.ornament.group;
  clear(g);
  ledSprites.length = 0;
  for (const m of [...parts.ornament.materials]) if (m !== frameMat) parts.ornament.materials.delete(m);
  const holder = new THREE.Group();
  const folded = !state.flat;
  ornFaces.forEach((f, i) => {
    const M = folded ? new THREE.Matrix4().set(...f.fold.flat()) : null;
    holder.add(new THREE.Mesh(geometryOf(f.panel, M), frameMat));
    if (f.rib) holder.add(new THREE.Mesh(geometryOf(f.rib, M), frameMat));
    const glass = new THREE.MeshStandardMaterial({ color: 0xe9ecef, emissive: 0x000000, roughness: 0.35, transparent: true, opacity: 0.9 });
    glass.userData.face = i;
    parts.ornament.materials.add(glass);
    holder.add(new THREE.Mesh(geometryOf(f.glass, M), glass));
    if (folded && f.led) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.position.fromArray(f.led.position);
      s.scale.setScalar(9);
      s.userData.glass = glass;
      holder.add(s);
      ledSprites.push(s);
    }
  });
  // stand the bloom on the stem tip: bottom of its box on the stem top, centred on the stem axis
  const box = new THREE.Box3().setFromObject(holder);
  const c = box.getCenter(new THREE.Vector3());
  holder.position.set(-c.x, -c.y, -box.min.z);
  if (!folded) holder.position.z += 4;
  g.add(holder);
  g.position.copy(parts.ornament.home);
  holder.add(ornLight);
  ornLight.position.set(c.x, c.y, c.z);
  const top = LID_TOP + STEM_LEN - PLAIN_END;
  parts.ornament.home.set(STEM_X, STEM_Y, top);
  parts.ornament.anchor.set(STEM_X + (box.max.x - box.min.x) / 2 + 2, STEM_Y, top + (box.max.z - box.min.z) / 2);
  parts.ornament.ready = true;
  applyExplode();
  applyXray();
  applySelection();
  updateLights(performance.now());
  if (!userMoved) { fitted = false; fit(true); }
  dirty = true;
}

// ---------------------------------------------------------------- explode / x-ray / selection
function applyExplode() {
  const t = state.explode;
  for (const [id, p] of Object.entries(parts)) {
    const e = PART_INFO[id].explode;
    p.group.position.set(p.home.x + e[0] * t, p.home.y + e[1] * t, p.home.z + e[2] * t);
  }
  dirty = true;
}
function applyXray() {
  const see = state.xray && state.mode === "how";
  caseMat.transparent = see;
  caseMat.opacity = see ? 0.22 : 1;
  caseMat.depthWrite = !see;
  caseMat.needsUpdate = true;
  dirty = true;
}
function applySelection() {
  const sel = state.mode === "how" ? state.selected : null;
  for (const [id, p] of Object.entries(parts)) {
    for (const m of p.materials) {
      if (m.userData.baseOpacity == null) m.userData.baseOpacity = m.opacity;
      const fade = sel && id !== sel;
      if (m === caseMat) { applyXray(); if (fade) { m.transparent = true; m.opacity = 0.15; m.depthWrite = false; } continue; }
      m.transparent = fade || m.userData.baseOpacity < 1;
      m.opacity = fade ? 0.15 : m.userData.baseOpacity;
      m.depthWrite = !fade;
      m.needsUpdate = true;
    }
  }
  document.querySelectorAll("[data-part]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.part === sel)));
  dirty = true;
}

// ---------------------------------------------------------------- lights (simulation)
const tmp = new THREE.Color();
const userColour = new THREE.Color();
function faceColour(i, n, t, out) {
  const speed = 0.15 + state.speed * 1.6;
  const tt = reduceMotion.matches ? 0 : t / 1000;
  switch (state.effect) {
    case "seed": {
      const c = ornFaces?.[i]?.color ?? [1, 1, 1];
      return out.setRGB(c[0], c[1], c[2]);
    }
    case "solid": return out.copy(userColour);
    case "breathe": return out.copy(userColour).multiplyScalar(0.2 + 0.8 * (0.5 + 0.5 * Math.sin(tt * speed * 2.2 - (reduceMotion.matches ? Math.PI / 2 : 0))));
    case "rainbow": return out.setHSL((tt * speed * 0.15 + i / n) % 1, 0.9, 0.5);
    case "chase": {
      const head = (tt * speed * 4) % n;
      const d = Math.min(Math.abs(i - head), n - Math.abs(i - head));
      return out.copy(userColour).multiplyScalar(Math.max(0.08, 1 - d * 0.45));
    }
    case "sparkle": {
      const s = Math.sin(i * 12.9898 + Math.floor(tt * speed * 6) * 78.233) * 43758.5453;
      const r = s - Math.floor(s);
      return out.copy(userColour).multiplyScalar(r > 0.7 ? 1 : 0.12);
    }
  }
  return out.setRGB(1, 1, 1);
}
function updateLights(t) {
  userColour.set(state.colour);
  const n = ornFaces?.length ?? 0;
  const on = state.power;
  const k = on ? state.brightness : 0;
  const avg = new THREE.Color(0, 0, 0);
  for (const m of parts.ornament.materials) {
    if (m.userData.face == null) continue;
    faceColour(m.userData.face, n, t, tmp);
    m.emissive.copy(tmp).multiplyScalar(1.3 * k);
    avg.add(tmp);
  }
  for (const s of ledSprites) {
    s.material.color.copy(s.userData.glass.emissive).multiplyScalar(0.8);
    s.visible = on;
  }
  if (n) avg.multiplyScalar(1 / n);
  ornLight.color.copy(avg);
  ornLight.intensity = on ? 900 * k : 0;
  const glow = on && state.caseGlow;
  faceColour(0, 1, t, tmp);
  caseLight.color.copy(state.effect === "seed" ? avg : tmp);
  caseLight.intensity = glow ? 500 * k : 0;
  caseMat.emissive.copy(caseLight.color).multiplyScalar(glow ? 0.08 * k : 0);
  dirty = true;
}
const animated = () => state.power && !reduceMotion.matches && ["breathe", "rainbow", "chase", "sparkle"].includes(state.effect);

// ---------------------------------------------------------------- camera
let fitted = false;
let userMoved = false;
let tween = null;
function visibleBox() {
  const box = new THREE.Box3();
  for (const p of Object.values(parts)) if (p.ready) box.expandByObject(p.group);
  return box;
}
function moveCamera(dir, instant) {
  const box = visibleBox();
  if (box.isEmpty()) return;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  // fit the model in the part of the canvas that the drawer or sheet does not cover
  const r = freeRect();
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const fov = Math.atan(tanV * Math.max(0.2, (r.y1 - r.y0) / (r.H || 1)));
  const fovH = Math.atan(tanV * camera.aspect * Math.max(0.2, (r.x1 - r.x0) / (r.W || 1)));
  const dist = (sphere.radius / Math.sin(Math.min(fov, fovH))) * 1.08;
  const toPos = sphere.center.clone().add(dir.clone().normalize().multiplyScalar(dist));
  const toTarget = sphere.center.clone();
  camera.near = Math.max(0.5, dist / 100);
  camera.far = dist * 20;
  camera.updateProjectionMatrix();
  if (instant || reduceMotion.matches) {
    camera.position.copy(toPos);
    controls.target.copy(toTarget);
    tween = null;
  } else {
    tween = { t0: performance.now(), fromPos: camera.position.clone(), fromTarget: controls.target.clone(), toPos, toTarget };
  }
  dirty = true;
}
const VIEWS = { iso: new THREE.Vector3(0.62, -0.95, 0.55), front: new THREE.Vector3(0, -1, 0.0001), back: new THREE.Vector3(0, 1, 0.0001), side: new THREE.Vector3(1, 0, 0.0001), left: new THREE.Vector3(-1, 0, 0.0001), top: new THREE.Vector3(0, -0.0001, 1), bottom: new THREE.Vector3(0, -0.0001, -1) };
function fit(instant) {
  const dir = fitted ? camera.position.clone().sub(controls.target) : VIEWS.iso.clone();
  fitted = true;
  moveCamera(dir, instant);
}
$("v-fit").onclick = () => { userMoved = true; fit(); };
$("v-front").onclick = () => { userMoved = true; moveCamera(VIEWS.front); };
$("v-side").onclick = () => { userMoved = true; moveCamera(VIEWS.side); };
$("v-top").onclick = () => { userMoved = true; moveCamera(VIEWS.top); };
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, select, textarea")) return;
  const map = { Numpad1: e.ctrlKey ? "back" : "front", Numpad3: e.ctrlKey ? "left" : "side", Numpad7: e.ctrlKey ? "bottom" : "top" };
  if (map[e.code]) { e.preventDefault(); userMoved = true; moveCamera(VIEWS[map[e.code]]); }
  else if (e.code === "Home" || e.code === "NumpadDecimal") { e.preventDefault(); userMoved = true; fit(); }
});

// ---------------------------------------------------------------- tap to pick a part
const ray = new THREE.Raycaster();
let downAt = null;
canvas.addEventListener("pointerdown", (e) => (downAt = [e.clientX, e.clientY]));
canvas.addEventListener("pointerup", (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  if (state.mode !== "how") return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObject(device, true).find((h) => h.object.isMesh && h.object.material.opacity > 0.3);
  let o = hit?.object;
  while (o && !o.userData.part) o = o.parent;
  select(o?.userData.part ?? null);
});
function select(id) {
  state.selected = state.selected === id ? null : id;
  applySelection();
  if (state.selected) document.querySelector(`.cz-parts [data-part="${state.selected}"]`)?.scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
}

// labels that follow the parts
const tagEls = {};
for (const [id, info] of Object.entries(PART_INFO)) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cz-tag";
  b.dataset.part = id;
  b.textContent = info.name;
  b.setAttribute("aria-pressed", "false");
  b.onclick = () => select(id);
  $("tags").append(b);
  tagEls[id] = b;
}
const v3 = new THREE.Vector3();
function placeTags() {
  const show = state.mode === "how" && state.labels;
  $("tags").hidden = !show;
  if (!show) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  for (const [id, p] of Object.entries(parts)) {
    const el = tagEls[id];
    if (!p.ready) { el.hidden = true; continue; }
    v3.copy(p.anchor).sub(p.home).add(p.group.position).project(camera);
    const off = v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1;
    el.hidden = off;
    if (!off) el.style.transform = `translate(${((v3.x + 1) / 2) * w}px, ${((1 - v3.y) / 2) * h}px) translate(-50%, -50%)`;
  }
}

// ---------------------------------------------------------------- loop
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
  if (controls.update()) dirty = true;
  if (animated()) updateLights(t);
  if (!dirty) return;
  dirty = false;
  renderer.render(scene, camera);
  placeTags();
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- UI
let catalogProduct = null;
const seedValue = () => state.seed.trim() || "hyphi";

function fillSelect(sel, entries, value) {
  sel.replaceChildren(...entries.map(([v, label]) => new Option(label, v, false, v === value)));
}
function shapeMeta() {
  const o = catalogProduct?.options?.find((x) => x.id === "solid");
  const c = o?.choices.find((x) => x.id === state.solid);
  $("solid-meta").textContent = c?.meta ?? SHAPE_FALLBACK.find((s) => s[0] === state.solid)[2];
}
function renderSummary() {
  const shape = catalogProduct?.options?.find((x) => x.id === "solid")?.choices.find((x) => x.id === state.solid)?.label ?? SHAPES[state.solid];
  const rows = [
    ["Bloom", shape],
    ["Seed", seedValue()],
    ["Case", caseInfo ? PATTERN_NAMES[caseInfo.pattern] ?? caseInfo.pattern : "growing"],
    ["Windows", ornInfo ? PATTERN_NAMES[ornInfo.pattern] ?? ornInfo.pattern : "growing"],
  ];
  if (caseInfo?.topDigest) rows.push(["Fingerprint", caseInfo.topDigest.slice(0, 16)]);
  $("summary").replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; return [dt, dd]; }));
  $("back-link").href = `/products/smart-sprout/#solid=${state.solid}`;
}

function setMode(mode) {
  state.mode = mode;
  for (const [m, tab] of [["customize", "tab-customize"], ["how", "tab-how"], ["control", "tab-control"]]) {
    const on = m === mode;
    $(tab).setAttribute("aria-selected", String(on));
    $(tab).tabIndex = on ? 0 : -1;
    $(`panel-${m}`).hidden = !on;
  }
  $("sheet-title").textContent = { customize: "Customize", how: "How it works", control: "Control" }[mode];
  if (mode !== "how" && state.explode) { state.explode = 0; $("explode").value = 0; $("explode-out").textContent = "0%"; applyExplode(); }
  if (mode !== "how" && state.flat) { state.flat = false; $("flat").checked = false; if (ornFaces) buildOrnament(); }
  applyXray();
  applySelection();
  writeHash();
  dirty = true;
}
const tabs = ["tab-customize", "tab-how", "tab-control"];
tabs.forEach((id, i) => {
  $(id).onclick = () => setMode(["customize", "how", "control"][i]);
  $(id).onkeydown = (e) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const next = tabs[(i + d + tabs.length) % tabs.length];
    $(next).focus();
    $(next).click();
  };
});
$("sheet-toggle").onclick = () => {
  const collapsed = $("panel").classList.toggle("collapsed");
  $("stage").classList.toggle("sheet-collapsed", collapsed);
  $("sheet-toggle").setAttribute("aria-expanded", String(!collapsed));
  applyViewOffset();
  if (!userMoved) { fitted = false; fit(); }
};

// customize controls
let seedTimer = 0;
$("seed").addEventListener("input", () => {
  state.seed = $("seed").value;
  clearTimeout(seedTimer);
  seedTimer = setTimeout(() => { writeHash(); renderSummary(); growCase(); growOrnament(); }, 600);
});
$("seed-random").onclick = () => {
  state.seed = randomSeed();
  $("seed").value = state.seed;
  writeHash(); renderSummary(); growCase(); growOrnament();
};
$("solid").onchange = () => { state.solid = $("solid").value; shapeMeta(); writeHash(); renderSummary(); growOrnament(); };
$("opattern").onchange = () => { state.opattern = $("opattern").value; writeHash(); growOrnament(); };
$("pattern").onchange = () => { state.pattern = $("pattern").value; writeHash(); growCase(); };
$("case-colour").onchange = () => { state.caseColour = $("case-colour").value; caseMat.color.setHex(CASE_COLOURS[state.caseColour][1]); writeHash(); dirty = true; };
$("stem-colour").onchange = () => {
  state.stemColour = $("stem-colour").value;
  for (const m of parts.stem.materials) if (m.userData.stemBody) m.color.setHex(STEM_COLOURS[state.stemColour][1]);
  writeHash(); dirty = true;
};
$("share").onclick = async () => {
  writeHash();
  try {
    await navigator.clipboard.writeText(location.href);
    $("share").textContent = "Link copied";
  } catch {
    $("share").textContent = "Copy the address bar";
  }
  setTimeout(() => ($("share").textContent = "Copy link"), 2500);
};

// how-it-works controls
$("explode").oninput = () => { state.explode = $("explode").value / 100; $("explode-out").textContent = `${$("explode").value}%`; applyExplode(); };
$("xray").onchange = () => { state.xray = $("xray").checked; applyXray(); applySelection(); };
$("flat").onchange = () => { state.flat = $("flat").checked; if (ornFaces) buildOrnament(); };
$("labels").onchange = () => { state.labels = $("labels").checked; dirty = true; };
$("parts").replaceChildren(...Object.entries(PART_INFO).map(([id, info]) => {
  const li = document.createElement("li");
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.part = id;
  b.setAttribute("aria-pressed", "false");
  b.innerHTML = `<span class="name"></span><span class="what"></span>`;
  b.querySelector(".name").textContent = info.name;
  b.querySelector(".what").textContent = info.what;
  b.onclick = () => select(id);
  li.append(b);
  return li;
}));

// control controls
function syncColourInput() {
  const off = state.effect === "seed" || state.effect === "rainbow";
  $("colour").disabled = off;
  $("colour-reason").hidden = !off;
  $("colour-reason").textContent = state.effect === "seed" ? "Seed colours come from your seed. Pick another effect to choose a colour." : "Rainbow uses every colour. Pick another effect to choose one.";
}
$("power").onchange = () => { state.power = $("power").checked; updateLights(performance.now()); };
$("effect").onchange = () => { state.effect = $("effect").value; syncColourInput(); updateLights(performance.now()); };
$("colour").oninput = () => { state.colour = $("colour").value; updateLights(performance.now()); };
$("brightness").oninput = () => { state.brightness = $("brightness").value / 100; $("brightness-out").textContent = `${$("brightness").value}%`; updateLights(performance.now()); };
$("speed").oninput = () => { state.speed = $("speed").value / 100; $("speed-out").textContent = `${$("speed").value}%`; updateLights(performance.now()); };
$("case-glow").onchange = () => { state.caseGlow = $("case-glow").checked; updateLights(performance.now()); };
const syncMotion = () => { $("motion-note").hidden = !reduceMotion.matches; controls.enableDamping = !reduceMotion.matches; updateLights(performance.now()); };
reduceMotion.addEventListener("change", syncMotion);

// cart: only when the shop sells Smart Sprout. The cart carries the catalog options (bloom shape) only.
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const res = await fetch("/products/catalog.json", { cache: "no-cache" });
    const catalog = await res.json();
    catalogProduct = catalog.products.find((p) => p.slug === "smart-sprout") ?? null;
    const o = catalogProduct?.options?.find((x) => x.id === "solid");
    if (o) fillSelect($("solid"), o.choices.map((c) => [c.id, c.label]), state.solid);
    shapeMeta();
    renderSummary();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "Smart Sprout is coming soon. Orders are not open yet." : "Smart Sprout is not on sale right now.";
      return;
    }
    $("add-cart").disabled = false;
    reason.textContent = "Your bloom shape goes in the cart. Save the link to keep your seed.";
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      window.HyphiCart.add("smart-sprout", { solid: state.solid }, 1);
      reason.textContent = "Added to your cart.";
      document.querySelector(".cart-btn")?.click();
    };
  } catch {
    reason.textContent = "Could not check if orders are open. Refresh to try again.";
  }
}

// ---------------------------------------------------------------- start
readHash();
if (!state.seed) state.seed = randomSeed();
writeHash();
fillSelect($("solid"), SHAPE_FALLBACK.map(([v, l]) => [v, l]), state.solid);
fillSelect($("case-colour"), Object.entries(CASE_COLOURS).map(([k, [l]]) => [k, l]), state.caseColour);
fillSelect($("stem-colour"), Object.entries(STEM_COLOURS).map(([k, [l]]) => [k, l]), state.stemColour);
caseMat.color.setHex(CASE_COLOURS[state.caseColour][1]);
$("seed").value = state.seed;
$("pattern").value = state.pattern;
$("opattern").value = state.opattern;
shapeMeta();
renderSummary();
syncColourInput();
syncMotion();
setMode(state.mode);
setupCart();
resize();

busy("Loading the parts");
loadStaticParts()
  .then(() => { applyExplode(); if (!userMoved) { fitted = false; fit(true); } })
  .catch((err) => showError("Some parts did not load.", err, () => location.reload()))
  .finally(() => busy(""));
growOrnament();
growCase();
// when the parts are pulled apart, zoom out to keep them in view, unless the person has framed the view
$("explode").addEventListener("change", () => { if (!userMoved) fit(); });
