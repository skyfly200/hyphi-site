// Shared 3D stage for the full-page product customizers (Hyphi Sprout, GlowFlora Home, ...).
// It owns the renderer, camera, view tools, part groups, take-apart, see-through, part picking and labels,
// the studio floor and reflection, the hero title and status, the quick actions, the section rows,
// the phone sheet and the busy / error banners. Each product page adds its own parts,
// options and light simulation. Units are mm, z up.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MODES, hashState } from "./design-state.js";
import { workerClient, latestOnly } from "./jobs.js";
import { cleanSeed, seedProblem } from "./seed-check.js";

export const $ = (id) => document.getElementById(id);
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
export { MODES, hashState, workerClient, latestOnly, cleanSeed };

// line icons for the hero, rows and quick actions (24 x 24, stroke only)
const ICONS = {
  power: '<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>',
  seed: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 16v4M16.5 18h4"/>',
  apart: '<rect x="9" y="9" width="6" height="6" rx="1"/><path d="M4 4l3 3M20 4l-3 3M4 20l3-3M20 20l-3-3"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  full: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5M4 4l6 6M20 4l-6 6M4 20l6-6M20 20l-6-6"/>',
  edit: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  clip: '<path d="M3 10.5h11l6-3.5M3 13.5h11l6 3.5"/><circle cx="7" cy="12" r="1.2"/>',
  customize: '<path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.9 2-2 0-1-.8-1.4-.8-2.4 0-1 .8-1.6 1.8-1.6h2a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="9.5" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/>',
  how: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 16.5l9 5 9-5"/>',
  control: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  order: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  turnleft: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>',
  turnright: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] ?? ""}</svg>`;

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
  try { return !!(await (await fetch("/api/availability")).json()).soldOut?.includes(slug); } catch { return false; }
}
export function randomSeed() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
export function fillSelect(sel, entries, value) {
  sel.replaceChildren(...entries.map(([v, label, soon]) => {
    const o = new Option(label, v, false, v === value);
    o.disabled = !!soon;
    return o;
  }));
}
const plusPrice = (cents) => `+$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;
/** Catalog choices as entries for fillSelect: what each one adds to the price, and "coming soon" ones that can't be picked. */
export const choiceEntries = (choices) => choices.map((c) => [c.id, [c.label, c.delta ? `(${plusPrice(c.delta)})` : "", c.soon ? "coming soon" : ""].filter(Boolean).join(" "), c.soon]);
/** The price in cents of a product with these options picked. */
export const priceOf = (product, picked) => (product.options ?? []).reduce((sum, o) => sum + (o.choices.find((c) => c.id === picked[o.id])?.delta ?? 0), product.price);

/**
 * The "Look" stepper under a seed: one seed grows many looks (look.js).
 * changed() runs after a step, and the caller calls reset() when the seed itself changes.
 */
export function lookStepper(state, max, changed) {
  const draw = () => {
    $("look").value = state.look;
    setOff($("look-prev"), Number(state.look) <= 1);
    setOff($("look-next"), Number(state.look) >= max);
  };
  const go = (n) => { state.look = String(Math.min(max, Math.max(1, Math.round(n) || 1))); draw(); };
  const step = (by) => (e) => { if (isOff(e.currentTarget ?? $(by < 0 ? "look-prev" : "look-next"))) return; go(Number(state.look) + by); changed(); };
  $("look-prev").onclick = step(-1);
  $("look-next").onclick = step(1);
  $("look").onchange = () => { go(Number($("look").value)); changed(); };
  go(Number(state.look));
  return { reset: () => go(1) };
}
/**
 * The seed box. A seed is used once the visitor pauses or leaves the box. One that can't grow is not used or saved:
 * the box says why and the design keeps its last seed.
 */
export function seedInput(state, grow) {
  const box = $("seed"), note = document.createElement("p");
  note.id = "seed-note";
  note.className = "cz-hint cz-problem";
  note.setAttribute("role", "status");
  box.closest(".cz-row").after(note);
  box.setAttribute("aria-describedby", "seed-note");
  let timer = 0, typed = false;
  const say = (text) => { note.textContent = text; box.setAttribute("aria-invalid", String(!!text)); };
  const use = () => {
    clearTimeout(timer);
    if (!typed) return;
    typed = false;
    const problem = seedProblem(box.value);
    say(problem && `${problem} The picture still shows your last seed.`);
    if (problem || cleanSeed(box.value) === cleanSeed(state.seed)) return;
    state.seed = box.value;
    grow();
  };
  box.addEventListener("input", () => { typed = true; clearTimeout(timer); timer = setTimeout(use, 600); });
  box.addEventListener("change", use);
  return { set(seed) { clearTimeout(timer); typed = false; state.seed = box.value = seed; say(""); grow(); } };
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
const loader = new GLTFLoader();
export function loadGlb(url) {
  return new Promise((resolve, reject) => loader.load(url, (g) => resolve(g.scene), undefined, reject));
}
/** Copy link button: keeps the design in the URL. */
export function setupShare(button, hash) {
  button.onclick = async () => {
    hash.write();
    hash.shared();
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = "Link copied";
    } catch {
      button.textContent = "Copy the address bar";
    }
    announce(button.textContent);
    setTimeout(() => (button.textContent = "Copy link"), 2500);
  };
}

// ---------------------------------------------------------------- studio lighting for reflections
// A soft grey dome with three soft boxes, baked to an environment map: metals and gloss get
// something to reflect, like a photo studio. Built once per page, no image file.
function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 vDir; void main() { float h = vDir.z * 0.5 + 0.5; vec3 c = mix(vec3(0.015, 0.015, 0.02), vec3(0.32, 0.33, 0.37), smoothstep(0.35, 1.0, h)); gl_FragColor = vec4(c, 1.0); }",
  }));
  env.add(dome);
  const box = (w, h, power, pos, look, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    env.add(m);
  };
  box(40, 22, 3.2, [0, 0, 42], [0, 0, 0]);            // big soft box overhead
  box(12, 30, 2.2, [-40, -22, 14], [0, 0, 0]);        // strip at the front left
  box(10, 26, 1.4, [38, 26, 10], [0, 0, 0], 0xc8c0ff); // cool rim at the back right
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  env.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return tex;
}

/** Without WebGL the picture stays empty, but options, share link, saved design and cart still work. */
function createRenderer(canvas) {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    const none = () => {};
    return { missing: true, setPixelRatio: none, setClearColor: none, setSize: none, clear: none, clearDepth: none, render: none };
  }
}

// ---------------------------------------------------------------- stage
/**
 * @param {object} o
 * @param {Record<string, {name, what, explode: number[]}>} o.partInfo   parts in label order
 * @param {object} o.state          page state; the stage reads and writes mode, explode, xray, labels, selected
 * @param {number[]} o.floor        [width, depth, z] of the soft floor shadow
 * @param {number} [o.yaw]          turn of the whole product about z, in radians
 * @param {THREE.Vector3} o.cameraStart
 * @param {() => THREE.Material[]} o.xrayMaterials  materials that turn see-through with "See through the case"
 * @param {(mode) => void} o.onMode  called after the mode changes
 * @param {() => boolean} o.animated true while a light effect moves
 * @param {(t) => void} o.tick       called each frame while animated
 * @param {() => void} o.saveState   writes the URL
 * @param {() => {status, on, customize, control, order, how}} o.describe  text for the status line and the row subtitles
 * @param {(id, t) => ({offset: number[], visible: boolean})} [o.explodeAt]  a page's own take-apart (for example in steps);
 *        without it every part moves along its partInfo explode vector times t
 * @param {(id) => boolean} [o.showTag]  which part labels to show now (default: all)
 * @param {Record<string, {hint: () => string, run: () => void, also?: string[]}>} [o.hotspots]  parts you work on the
 *        model itself: hovering one shows its hint and a click (or a tap) runs it, outside How it works, where a tap picks a
 *        part. A tap close to a part counts too. also: other parts that do the same, for a bigger target
 */
export function createStage(o) {
  const { partInfo, state } = o;
  const canvas = $("canvas");
  // transparent canvas: the studio gradient behind it is CSS, so it matches the page at any size
  const renderer = createRenderer(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  if (!renderer.missing) scene.environment = studioEnvironment(renderer);
  // the graphics driver can drop the picture (a sleeping laptop): three.js sets itself up again, the baked light does not
  canvas.addEventListener("webglcontextrestored", () => {
    scene.environment?.dispose();
    scene.environment = studioEnvironment(renderer);
    resize();
  });
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
  camera.up.set(0, 0, 1);
  camera.position.copy(o.cameraStart ?? new THREE.Vector3(140, -190, 120));
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reduceMotion.matches;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  let dirty = true;
  let fitted = false;
  let userMoved = false;      // until the person moves the view, keep refitting as parts arrive
  let tween = null;
  controls.addEventListener("change", () => (dirty = true));
  controls.addEventListener("start", () => (userMoved = true));

  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a1420, 0.8));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(80, -120, 160);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9d86ff, 1.0);
  rim.position.set(-120, 140, 60);
  scene.add(rim);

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
    const fade = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor,
    }));
    fade.position.z = floorZ;
    fadeScene.add(fade);
  }
  const underFloor = [new THREE.Plane(new THREE.Vector3(0, 0, -1), floorZ)];

  const device = new THREE.Group();
  device.rotation.z = o.yaw ?? 0;          // turn the product so its front faces the start view
  scene.add(device);
  const parts = {};
  for (const id of Object.keys(partInfo)) {
    const g = new THREE.Group();
    g.name = id;
    g.userData.part = id;
    device.add(g);
    parts[id] = { group: g, home: new THREE.Vector3(), anchor: new THREE.Vector3(), materials: new Set(), ready: false };
  }

  // ---------------------------------------------------------------- size and the part of the canvas you can see
  // The drawer (wide screens) or the sheet (phones) covers part of the canvas.
  // Shift the projection so the middle of the view sits in the part you can see.
  // The product sits between the title and the quick actions, beside the drawer (wide screens) or above the sheet (phones).
  function freeRect() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const panel = $("panel").getBoundingClientRect();
    const y0 = Math.max($("hero").getBoundingClientRect().bottom, 0) + 8;
    const quick = $("quick").getBoundingClientRect().top - 12;
    if (innerWidth > 720) return { x0: 0, y0, x1: Math.min(W, panel.left - 8), y1: Math.max(y0 + 120, Math.min(H, quick)), W, H };
    return { x0: 0, y0, x1: W, y1: Math.max(y0 + 120, Math.min(H, quick, panel.top)), W, H };
  }
  function applyViewOffset() {
    const r = freeRect();
    if (!r.W || !r.H) return;
    camera.setViewOffset(r.W, r.H, r.W / 2 - (r.x0 + r.x1) / 2, r.H / 2 - (r.y0 + r.y1) / 2, r.W, r.H);
    camera.updateProjectionMatrix();
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    applyViewOffset();
    dirty = true;
  }
  new ResizeObserver(resize).observe(canvas);

  // ---------------------------------------------------------------- busy / error
  // The banner is for the eye; screen readers hear when work starts and when it is all done, not each percent.
  let busyCount = 0, readyTimer = 0;
  function busy(text) {
    if (text) {
      if (!busyCount++ && !readyTimer) announce(text);
      clearTimeout(readyTimer);
      readyTimer = 0;
      $("busy-text").textContent = text; $("busy").hidden = false;
    } else if (--busyCount <= 0) {
      busyCount = 0; $("busy").hidden = true; startShimmer?.();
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
  if (renderer.missing) showError("This browser can't show 3D pictures. You can still pick options and save your design.", new Error("WebGL is not available"));

  // ---------------------------------------------------------------- take apart / see through / selection
  function applyExplode() {
    const t = state.explode;
    for (const [id, p] of Object.entries(parts)) {
      const at = o.explodeAt?.(id, t);
      const e = at ? at.offset : partInfo[id].explode.map((v) => v * t);
      p.group.position.set(p.home.x + e[0], p.home.y + e[1], p.home.z + e[2]);
      p.group.visible = at ? at.visible !== false : true;
    }
    dirty = true;
  }
  const xrayMats = () => new Set(o.xrayMaterials?.() ?? []);
  function setSeeThrough(m, see, opacity) {
    if (m.userData.baseOpacity == null) m.userData.baseOpacity = m.opacity;
    m.transparent = see || m.userData.baseOpacity < 1;
    m.opacity = see ? opacity : m.userData.baseOpacity;
    m.depthWrite = !see;
    m.needsUpdate = true;
  }
  function applyXray() {
    const see = state.xray && state.mode === "how";
    for (const m of xrayMats()) setSeeThrough(m, see, 0.22);
    dirty = true;
  }
  function applySelection() {
    const sel = state.mode === "how" ? state.selected : null;
    const xr = xrayMats();
    applyXray();
    for (const [id, p] of Object.entries(parts)) {
      for (const m of p.materials) {
        const fade = sel && id !== sel;
        if (xr.has(m)) { if (fade) setSeeThrough(m, true, 0.15); continue; }
        setSeeThrough(m, fade, 0.15);
      }
    }
    document.querySelectorAll("[data-part]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.part === sel)));
    dirty = true;
  }

  // ---------------------------------------------------------------- camera
  function visibleBox() {
    const box = new THREE.Box3();
    for (const p of Object.values(parts)) if (p.ready) box.expandByObject(p.group);
    return box;
  }
  function moveCamera(dir, instant, box = visibleBox()) {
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
  /**
   * Zoom in on part of the product, to show what a setting just changed. box: what to show (world space).
   * elevation: view angle above the horizon in degrees; the camera keeps its current direction round the product.
   */
  /** frame a box; azimuth (degrees round z, 0 = from +x) turns the view too, otherwise it keeps the current side */
  function focus(box, elevation = 30, azimuth) {
    if (!box || box.isEmpty()) return;
    const d = camera.position.clone().sub(controls.target);
    const az = azimuth == null ? Math.atan2(d.y, d.x) : THREE.MathUtils.degToRad(azimuth), el = THREE.MathUtils.degToRad(elevation);
    userMoved = true;            // keep the close view; Fit view goes back to the whole product
    fitted = true;
    moveCamera(new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)), false, box);
  }
  /** Fit again from the start view, unless the person has framed the view themselves. */
  function refit(instant = true) {
    if (userMoved) return;
    fitted = false;
    fit(instant);
  }
  $("v-fit").onclick = () => { userMoved = true; fit(); };
  $("v-front").onclick = () => { userMoved = true; moveCamera(VIEWS.front); };
  $("v-side").onclick = () => { userMoved = true; moveCamera(VIEWS.side); };
  $("v-top").onclick = () => { userMoved = true; moveCamera(VIEWS.top); };
  // ---- turn and zoom without a drag, a wheel or a pinch: buttons, and keys while the model has the focus
  /** az, el: turn round the product and over it, in radians */
  function turn(az, el = 0) {
    const d = camera.position.clone().sub(controls.target), r = d.length();
    const a = Math.atan2(d.y, d.x) + az, b = Math.min(1.5, Math.max(-1.5, Math.asin(d.z / r) + el));
    camera.position.copy(controls.target).add(new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)).multiplyScalar(r));
    tween = null;
    userMoved = fitted = dirty = true;
  }
  function zoom(k) {
    const d = camera.position.clone().sub(controls.target);
    d.setLength(Math.min(camera.far * 0.6, Math.max(camera.near * 20, d.length() * k)));
    camera.position.copy(controls.target).add(d);
    tween = null;
    userMoved = fitted = dirty = true;
  }
  const STEP = Math.PI / 8;
  const turnBar = document.createElement("div");
  turnBar.className = "cz-viewtools cz-turn"; turnBar.setAttribute("role", "group"); turnBar.setAttribute("aria-label", "Turn and zoom");
  for (const [name, icon, run] of [["Turn left", "turnleft", () => turn(STEP)], ["Turn right", "turnright", () => turn(-STEP)],
    ["Zoom in", "plus", () => zoom(0.8)], ["Zoom out", "minus", () => zoom(1.25)]]) {
    const b = document.createElement("button");
    b.type = "button"; b.title = name; b.setAttribute("aria-label", name); b.innerHTML = svg(icon); b.onclick = run;
    turnBar.append(b);
  }
  $("viewtools").after(turnBar);
  const KEYS = { ArrowLeft: () => turn(STEP), ArrowRight: () => turn(-STEP), ArrowUp: () => turn(0, STEP), ArrowDown: () => turn(0, -STEP),
    "+": () => zoom(0.8), "=": () => zoom(0.8), "-": () => zoom(1.25), _: () => zoom(1.25) };
  addEventListener("keydown", (e) => {
    if (document.activeElement !== canvas) return;       // single keys only work on the model itself
    if (KEYS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey && !/^Numpad\d/.test(e.code ?? "")) { e.preventDefault(); KEYS[e.key](); return; }
    const map = { Numpad1: e.ctrlKey ? "back" : "front", Numpad3: e.ctrlKey ? "left" : "side", Numpad7: e.ctrlKey ? "bottom" : "top" };
    if (map[e.code]) { e.preventDefault(); userMoved = true; moveCamera(VIEWS[map[e.code]]); }
    else if (e.code === "Home" || e.code === "NumpadDecimal") { e.preventDefault(); userMoved = true; fit(); }
  });

  // ---------------------------------------------------------------- tap to pick a part, labels, part list
  const ray = new THREE.Raycaster();
  let downAt = null;
  /** the part under a point on the canvas, or null */
  function partAt(x, y) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const shown = (obj) => { for (let q = obj; q; q = q.parent) if (!q.visible) return false; return true; };
    const hit = ray.intersectObject(device, true).find((h) => h.object.isMesh && h.object.material.opacity > 0.3 && shown(h.object));
    let obj = hit?.object;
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
        const at = m.isMesh && m.material.opacity > 0.3 ? m.geometry.attributes.position : null;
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
    if (o.hotspots[hit]) return hit;
    // on a part that does the same as a hotspot, a small hotspot right beside the finger still goes first
    return partNear(Object.keys(o.hotspots), x, y, sameAs[hit] ? reach / 2 : reach)
      ?? sameAs[hit] ?? sameAs[partNear(Object.keys(sameAs), x, y, reach)] ?? null;
  }
  // hotspots: a hint follows the pointer over a part you can work, and that part lights up a little
  const hotHint = document.createElement("div");
  hotHint.className = "cz-hot-hint";
  hotHint.hidden = true;
  hotHint.setAttribute("aria-hidden", "true");
  document.body.append(hotHint);
  let hotPart = null, hotFrame = 0;
  function lightUp(id, on) {
    for (const m of parts[id]?.materials ?? []) {
      if (!m.emissive) continue;
      if (on) { m.userData.restEmissive ??= m.emissive.getHex(); m.emissive.setHex(0x3a2c5c); }
      else if (m.userData.restEmissive != null) { m.emissive.setHex(m.userData.restEmissive); delete m.userData.restEmissive; }
    }
    dirty = true;
  }
  function setHot(id, x, y) {
    const spot = id && state.mode !== "how" ? o.hotspots?.[id] : null;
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
  // "Click to open the clip" on the model is "Open the clip" on its button
  const keyLabel = (id) => { const t = o.hotspots[id].hint().replace(/^(Click|Tap) to /, ""); return t[0].toUpperCase() + t.slice(1); };
  function runSpot(id) {
    // put the part's own light back first, so what the click changes isn't undone when the pointer leaves
    lightUp(id, false);
    o.hotspots[id].run();
    if (hotPart === id) lightUp(id, true);
    shimmer.used.add(id);
    outline();
    // relabel once the action has settled (the clip takes a moment to open)
    const relabel = () => { for (const [k, b] of Object.entries(spotButtons)) b.textContent = keyLabel(k); };
    requestAnimationFrame(relabel);
    setTimeout(relabel, 500);
  }
  if (o.hotspots) {
    const box = document.createElement("div");
    box.className = "cz-spot-keys"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Work the model");
    for (const id of Object.keys(o.hotspots)) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = keyLabel(id);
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
  function patchShimmer(m) {
    if (shimmer.patched.has(m) || !m.isMeshStandardMaterial) return;
    shimmer.patched.add(m);
    m.userData.shim = { uShim: { value: new THREE.Vector4(0, 6, 0, 0) }, uShimAxis: { value: shimmer.axis } };
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, rr) => {
      prev?.call(m, sh, rr);
      Object.assign(sh.uniforms, m.userData.shim);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vShimW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvShimW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vShimW;\nuniform vec4 uShim;\nuniform vec3 uShimAxis;")
        .replace("#include <opaque_fragment>", `if (uShim.z > 0.0) {
          float d = dot(vShimW, uShimAxis) - uShim.x;
          vec3 holo = 0.5 + 0.5 * cos(6.2832 * (dot(vShimW, vec3(0.045, 0.03, 0.038)) + vec3(0.0, 0.33, 0.67)));
          outgoingLight += holo * exp(-d * d / (uShim.y * uShim.y)) * uShim.z;
        }
        if (uShim.w > 0.0) {
          float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          outgoingLight += vec3(0.72, 0.58, 1.0) * edge * edge * edge * uShim.w;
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
  /** the answer to a click: the edges of the whole product light up for a moment. It is on the picture, not on the light. */
  let outlineFrame = 0;
  function outline(dur = 700) {
    if (reduceMotion.matches) return;
    cancelAnimationFrame(outlineFrame);
    const mats = Object.values(parts).flatMap((p) => [...p.materials]);
    mats.forEach(patchShimmer);
    const t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, Math.max(0, (now - t0) / dur));
      for (const m of mats) if (m.userData.shim) m.userData.shim.uShim.value.w = u < 1 ? 1.6 * Math.sin(Math.PI * Math.sqrt(u)) : 0;
      dirty = true;
      if (u < 1) outlineFrame = requestAnimationFrame(step);
    };
    outlineFrame = requestAnimationFrame(step);
  }
  async function shimmerRound() {
    if (reduceMotion.matches || document.hidden || state.mode === "how") return;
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
    if (state.mode !== "how") {
      const id = o.hotspots ? spotAt(e.clientX, e.clientY, e.pointerType) : null;
      if (id) {
        runSpot(id);
        if (e.pointerType !== "touch") setHot(id, e.clientX, e.clientY);   // the hint now says what a click does next
      }
      return;
    }
    select(partAt(e.clientX, e.clientY));
  });
  function select(id) {
    state.selected = state.selected === id ? null : id;
    applySelection();
    if (state.selected) document.querySelector(`.cz-parts [data-part="${state.selected}"]`)?.scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
  }
  const tagEls = {};
  for (const [id, info] of Object.entries(partInfo)) {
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
      if (!p.ready || !p.group.visible || (o.showTag && !o.showTag(id))) { el.hidden = true; continue; }
      v3.copy(p.anchor).sub(p.home).add(p.group.position).applyMatrix4(device.matrixWorld).project(camera);
      const off = v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1;
      el.hidden = off;
      if (!off) el.style.transform = `translate(${((v3.x + 1) / 2) * w}px, ${((1 - v3.y) / 2) * h}px) translate(-50%, -50%)`;
    }
  }
  $("parts").replaceChildren(...Object.entries(partInfo).map(([id, info]) => {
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
  $("explode").oninput = () => { state.explode = $("explode").value / 100; $("explode-out").textContent = `${$("explode").value}%`; applyExplode(); };
  // when the parts are pulled apart, zoom out to keep them in view, unless the person has framed the view
  $("explode").addEventListener("change", () => { if (!userMoved) fit(); });
  $("xray").onchange = () => { state.xray = $("xray").checked; applySelection(); };
  $("labels").onchange = () => { state.labels = $("labels").checked; dirty = true; };

  // ---------------------------------------------------------------- overview rows, detail views and the phone sheet
  // "home" shows the section rows; customize, how and control each open as a detail view with a back button.
  const rowTitle = (mode) => document.querySelector(`[data-open="${mode}"] .cz-row-t`)?.textContent ?? mode;
  let openedFrom = null;
  const modeListeners = [];      // stage.onMode(fn): called with the new section, before the model is put back together
  function setMode(mode, opts = {}) {
    if (!MODES.includes(mode)) mode = "home";
    state.mode = mode;
    const home = mode === "home";
    $("panel-home").hidden = !home;
    $("detail-head").hidden = home;
    for (const m of MODES.slice(1)) $(`panel-${m}`).hidden = m !== mode;
    $("panel").classList.toggle("is-home", home);
    if (!home) $("sheet-title").textContent = rowTitle(mode);
    $("panel-body").scrollTop = 0;
    modeListeners.forEach((fn) => fn(mode));
    if (mode !== "how" && mode !== "home" && (state.explode || Number($("explode").value))) resetExplode();
    o.onMode?.(mode);
    applySelection();
    o.saveState?.();
    refreshInfo();
    if (opts.focus) {
      if (home) (openedFrom ?? $("panel-home").querySelector("button"))?.focus();
      else $("sheet-title").focus();
    }
    // the drawer changes height between the rows and a detail view: keep the product framed
    requestAnimationFrame(() => { applyViewOffset(); if (!userMoved) { fitted = false; fit(true); } dirty = true; });
    dirty = true;
  }
  function resetExplode() { state.explode = 0; $("explode").value = 0; $("explode-out").textContent = "0%"; applyExplode(); }
  document.querySelectorAll("[data-open]").forEach((b) => {
    b.onclick = () => {
      openedFrom = b;
      setMode(b.dataset.open, { focus: !b.dataset.scrollTo });
      if (b.dataset.scrollTo) {
        const el = $(b.dataset.scrollTo);
        showGroupOf(el);
        el.scrollIntoView({ block: "start", behavior: "auto" });
        el.focus({ preventScroll: true });
      }
    };
  });
  $("panel-back").onclick = () => setMode("home", { focus: true });
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("product-menu").hidden) { openMenu(false); $("product-switch").focus(); return; }
    if (state.mode !== "home" && e.target.closest?.("#panel")) { e.preventDefault(); setMode("home", { focus: true }); }
  });
  // ---------------------------------------------------------------- layout: the model and the settings side by side
  // Three states. "view": the model fills the screen and the settings fold away (a rail of 48 px on phones).
  // "edit": the settings beside the model (wide screens) or in a sheet under it (phones). "max" (phones only): a taller
  // sheet, with the model still in view above it. The full screen button toggles view and the last edit state; on
  // phones the sheet's handle drags between the three and a tap on it goes to the next one.
  const stageEl = $("stage"), panelEl = $("panel"), handle = $("sheet-toggle");
  const phone = () => innerWidth <= 720;
  let layout = "edit", lastEdit = "edit";
  const sheetPx = (st) => (st === "view" ? 48 : innerHeight * (st === "max" ? 0.74 : 0.46));
  const fullBtn = document.createElement("button");
  fullBtn.type = "button"; fullBtn.className = "cz-qa"; fullBtn.id = "qa-layout";
  fullBtn.innerHTML = `<span class="cz-ico">${svg("full")}</span><span>Full screen</span>`;
  $("quick").append(fullBtn);
  const fold = document.createElement("button");      // wide screens: a tab on the drawer's edge folds it away
  fold.type = "button"; fold.className = "cz-fold"; fold.id = "panel-fold";
  fold.innerHTML = svg("chevron");
  stageEl.append(fold);
  function setLayout(st, { animate = true } = {}) {
    if (!phone() && st === "max") st = "edit";
    layout = st;
    if (st !== "view") lastEdit = st;
    for (const x of ["view", "edit", "max"]) stageEl.classList.toggle(`layout-${x}`, st === x);
    panelEl.classList.toggle("collapsed", st === "view");
    stageEl.classList.toggle("sheet-collapsed", st === "view");
    stageEl.classList.toggle("no-anim", !animate);
    stageEl.style.removeProperty("--sheet-h");
    const open = st !== "view";
    handle.setAttribute("aria-expanded", String(open));
    handle.setAttribute("aria-label", st === "view" ? "Show the settings" : st === "edit" ? "Make the settings taller" : "Hide the settings");
    fold.setAttribute("aria-expanded", String(open));
    fold.setAttribute("aria-label", open ? "Hide the settings" : "Show the settings");
    fullBtn.classList.toggle("is-on", !open);        // its label says what it does, so it is not a pressed state
    fullBtn.lastElementChild.textContent = open ? "Full screen" : "Settings";
    fullBtn.firstElementChild.innerHTML = svg(open ? "full" : "edit");
    reframe();
  }
  // keep the model framed in the part of the screen you can see, while the drawer or sheet moves and after
  let reframeUntil = 0;
  function reframe() {
    reframeUntil = performance.now() + 320;
    const step = () => {
      applyViewOffset();
      if (!userMoved) { fitted = false; fit(true); }
      dirty = true;
      if (performance.now() < reframeUntil) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const toggleFull = () => setLayout(layout === "view" ? lastEdit : "view");
  fullBtn.onclick = toggleFull;
  fold.onclick = toggleFull;
  // the sheet's handle: drag between the three heights, or tap for the next one
  let drag = null;
  handle.addEventListener("pointerdown", (e) => {
    if (!phone()) return;
    drag = { y: e.clientY, h: sheetPx(layout), moved: false, id: e.pointerId };
    handle.setPointerCapture(e.pointerId);
    stageEl.classList.add("no-anim");
  });
  handle.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = drag.y - e.clientY;
    if (Math.abs(dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    const h = Math.min(innerHeight * 0.8, Math.max(48, drag.h + dy));
    stageEl.style.setProperty("--sheet-h", `${h}px`);
    panelEl.classList.toggle("collapsed", h < 80);
    applyViewOffset();
    dirty = true;
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    const h = parseFloat(stageEl.style.getPropertyValue("--sheet-h")) || sheetPx(layout);
    const near = ["view", "edit", "max"].map((st) => [st, Math.abs(sheetPx(st) - h)]).sort((a, b) => a[1] - b[1])[0][0];
    handle.dataset.dragged = "1";
    setLayout(near);
  };
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);
  handle.onclick = () => {
    if (handle.dataset.dragged) { delete handle.dataset.dragged; return; }
    setLayout({ view: "edit", edit: "max", max: "view" }[layout]);     // a tap reaches the same three heights as a drag
  };
  // phones open in edit; a narrow window that grows wide drops "max"
  addEventListener("resize", () => { if (!phone() && layout === "max") setLayout("edit", { animate: false }); });
  setLayout("edit", { animate: false });

  // ---------------------------------------------------------------- one group of settings at a time
  // A section with two or more groups gets a row of tabs, one for each group, and shows one group at a time.
  function showGroupOf(el) {
    const g = el?.closest?.(".cz-group");
    const tab = g && document.querySelector(`[role="tab"][aria-controls="${g.id}"]`);
    if (tab) tab.click();
  }
  let groupN = 0;
  for (const m of MODES.slice(1)) {
    const sec = $(`panel-${m}`);
    const groups = sec ? [...sec.children].filter((c) => c.classList.contains("cz-group")) : [];
    if (groups.length < 2) continue;
    const bar = document.createElement("div");
    bar.className = "cz-tabs"; bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", `${rowTitle(m)} groups`);
    const tabs = groups.map((g) => {
      g.id ||= `cz-group-${++groupN}`;
      const name = (g.querySelector(":scope > legend, :scope > h2")?.textContent ?? "More").replace(/\s*\(.*\)$/, "");
      const t = document.createElement("button");
      t.type = "button"; t.setAttribute("role", "tab"); t.setAttribute("aria-controls", g.id); t.textContent = name;
      t.onclick = () => {
        for (const [x, y] of tabs.map((b, i) => [b, groups[i]])) { const on = x === t; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; y.hidden = !on; }
        $("panel-body").scrollTop = 0;
      };
      bar.append(t);
      return t;
    });
    bar.addEventListener("keydown", (e) => {
      const i = tabs.indexOf(document.activeElement);
      if (i < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const j = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      tabs[j].focus(); tabs[j].click();
    });
    groups[0].before(bar);
    tabs[0].click();
  }

  // ---------------------------------------------------------------- product switcher in the title
  function openMenu(open) {
    $("product-menu").hidden = !open;
    $("product-switch").setAttribute("aria-expanded", String(open));
    if (open) $("product-menu").querySelector("a")?.focus();
  }
  $("product-switch").onclick = () => openMenu($("product-menu").hidden);
  document.addEventListener("click", (e) => { if (!$("product-menu").hidden && !e.target.closest(".cz-switch")) openMenu(false); });

  // ---------------------------------------------------------------- quick actions under the product
  // data-quick-toggle="id": flips a checkbox; data-quick-range="id": slides a range between 0 and its max;
  // data-quick-click="id": presses a button; data-quick-fit: frames the whole product.
  const fire = (el, ...types) => types.forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));
  function syncQuick() {
    document.querySelectorAll("[data-quick-toggle]").forEach((b) => {
      const t = $(b.dataset.quickToggle);
      b.setAttribute("aria-pressed", String(!!t?.checked));
      b.disabled = !t || t.disabled;
    });
    document.querySelectorAll("[data-quick-range]").forEach((b) => {
      const t = $(b.dataset.quickRange);
      b.setAttribute("aria-pressed", String(Number(t?.value) > 0));
      b.disabled = !t || t.disabled;
    });
  }
  document.querySelectorAll("[data-quick-toggle]").forEach((b) => (b.onclick = () => {
    const t = $(b.dataset.quickToggle);
    t.checked = !t.checked;
    fire(t, "input", "change");
  }));
  document.querySelectorAll("[data-quick-range]").forEach((b) => (b.onclick = () => {
    const t = $(b.dataset.quickRange);
    t.value = Number(t.value) > 0 ? t.min || 0 : t.max;
    fire(t, "input", "change");
  }));
  document.querySelectorAll("[data-quick-click]").forEach((b) => (b.onclick = () => $(b.dataset.quickClick).click()));
  document.querySelectorAll("[data-quick-fit]").forEach((b) => (b.onclick = () => { userMoved = false; fitted = false; fit(); }));

  // ---------------------------------------------------------------- status line and row subtitles
  function refreshInfo() {
    const d = o.describe?.() ?? {};
    if ($("status-text").textContent !== (d.status ?? "")) $("status-text").textContent = d.status ?? "";   // read out when it changes
    $("status").classList.toggle("on", !!d.on);
    const sub = { how: `${Object.keys(partInfo).length} parts · take it apart`, order: "Copy the link or add to cart", ...d };
    for (const k of MODES.slice(1).concat("order")) { const el = $(`row-${k}-s`); if (el && sub[k] != null) el.textContent = sub[k]; }
    syncQuick();
  }
  document.addEventListener("input", refreshInfo);
  document.addEventListener("change", refreshInfo);
  document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = svg(el.dataset.icon)));
  reduceMotion.addEventListener("change", () => { controls.enableDamping = !reduceMotion.matches; });

  // ---------------------------------------------------------------- loop
  function render() {
    renderer.clear();
    if (camera.position.z > floorZ + 0.5) {
      // mirror the product through the floor plane, keep only what lies under the floor, then fade it
      const pz = device.position.z;
      device.scale.z = -1;
      device.position.z = 2 * floorZ - pz;
      floorShadow.visible = false;
      renderer.clippingPlanes = underFloor;
      renderer.render(scene, camera);
      renderer.clippingPlanes = [];
      device.scale.z = 1;
      device.position.z = pz;
      floorShadow.visible = true;
      renderer.render(fadeScene, camera);
      renderer.clearDepth();
    }
    renderer.render(scene, camera);
  }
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
    if (o.animated?.()) { o.tick?.(t); dirty = true; }
    if (!dirty) return;
    dirty = false;
    render();
    placeTags();
  }

  const api = {
    THREE, scene, camera, renderer, controls, device, parts,
    markDirty: () => (dirty = true),
    busy, busyText, showError, clearError, onMode: (fn) => modeListeners.push(fn),
    applyExplode, applyXray, applySelection, setMode, select, fit, refit, focus, resize, refreshInfo,
    start() { resize(); requestAnimationFrame(frame); },
  };
  if (new URLSearchParams(location.search).has("debug")) window.__stage = api;   // for browser tests
  return api;
}
