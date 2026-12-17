// Shared 3D stage for the full-page product customizers (Smart Sprout, GlowFlora Home, ...).
// It owns the renderer, camera, view tools, part groups, take-apart, see-through, part picking and labels,
// the mode tabs, the phone sheet and the busy / error banners. Each product page adds its own parts,
// options and light simulation. Units are mm, z up.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export const $ = (id) => document.getElementById(id);
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
export const MODES = ["customize", "how", "control"];
const MODE_TITLES = { customize: "Customize", how: "How it works", control: "Control" };

// ---------------------------------------------------------------- small helpers
export function randomSeed() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return "0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
export function fillSelect(sel, entries, value) {
  sel.replaceChildren(...entries.map(([v, label]) => new Option(label, v, false, v === value)));
}
/** URL hash <-> state, for the keys a page shares in its link. */
export function hashState(state, keys) {
  return {
    read() {
      const p = new URLSearchParams(location.hash.slice(1));
      for (const [k, s] of Object.entries(keys)) if (p.has(k)) state[s] = p.get(k);
      if (!MODES.includes(state.mode)) state.mode = "customize";
    },
    write() {
      const p = new URLSearchParams();
      for (const [k, s] of Object.entries(keys)) p.set(k, state[s]);
      history.replaceState(null, "", `#${p}`);
    },
  };
}
export function geometryOf(m, matrix) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(m.positions instanceof Float32Array ? m.positions : new Float32Array(m.positions), 3));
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
export function setupShare(button, beforeCopy) {
  button.onclick = async () => {
    beforeCopy?.();
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = "Link copied";
    } catch {
      button.textContent = "Copy the address bar";
    }
    setTimeout(() => (button.textContent = "Copy link"), 2500);
  };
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
 */
export function createStage(o) {
  const { partInfo, state } = o;
  const canvas = $("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a0f);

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
    const [w, d, z] = o.floor ?? [130, 70, -4.8];
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    floor.position.z = z;
    scene.add(floor);
  }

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

  // ---------------------------------------------------------------- take apart / see through / selection
  function applyExplode() {
    const t = state.explode;
    for (const [id, p] of Object.entries(parts)) {
      const e = partInfo[id].explode;
      p.group.position.set(p.home.x + e[0] * t, p.home.y + e[1] * t, p.home.z + e[2] * t);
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
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, select, textarea")) return;
    const map = { Numpad1: e.ctrlKey ? "back" : "front", Numpad3: e.ctrlKey ? "left" : "side", Numpad7: e.ctrlKey ? "bottom" : "top" };
    if (map[e.code]) { e.preventDefault(); userMoved = true; moveCamera(VIEWS[map[e.code]]); }
    else if (e.code === "Home" || e.code === "NumpadDecimal") { e.preventDefault(); userMoved = true; fit(); }
  });

  // ---------------------------------------------------------------- tap to pick a part, labels, part list
  const ray = new THREE.Raycaster();
  let downAt = null;
  canvas.addEventListener("pointerdown", (e) => (downAt = [e.clientX, e.clientY]));
  canvas.addEventListener("pointerup", (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    if (state.mode !== "how") return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObject(device, true).find((h) => h.object.isMesh && h.object.material.opacity > 0.3);
    let obj = hit?.object;
    while (obj && !obj.userData.part) obj = obj.parent;
    select(obj?.userData.part ?? null);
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
      if (!p.ready) { el.hidden = true; continue; }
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

  // ---------------------------------------------------------------- modes and the phone sheet
  const tabs = MODES.map((m) => `tab-${m === "customize" ? "customize" : m === "how" ? "how" : "control"}`);
  function setMode(mode) {
    state.mode = mode;
    MODES.forEach((m, i) => {
      const on = m === mode;
      $(tabs[i]).setAttribute("aria-selected", String(on));
      $(tabs[i]).tabIndex = on ? 0 : -1;
      $(`panel-${m}`).hidden = !on;
    });
    $("sheet-title").textContent = MODE_TITLES[mode];
    if (mode !== "how" && state.explode) { state.explode = 0; $("explode").value = 0; $("explode-out").textContent = "0%"; applyExplode(); }
    o.onMode?.(mode);
    applySelection();
    o.saveState?.();
    dirty = true;
  }
  tabs.forEach((id, i) => {
    $(id).onclick = () => setMode(MODES[i]);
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
  reduceMotion.addEventListener("change", () => { controls.enableDamping = !reduceMotion.matches; });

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
    if (o.animated?.()) { o.tick?.(t); dirty = true; }
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    placeTags();
  }

  const api = {
    THREE, scene, camera, renderer, controls, device, parts,
    markDirty: () => (dirty = true),
    busy, busyText, showError,
    applyExplode, applyXray, applySelection, setMode, select, fit, refit, resize,
    start() { resize(); requestAnimationFrame(frame); },
  };
  if (new URLSearchParams(location.search).has("debug")) window.__stage = api;   // for browser tests
  return api;
}

// ---------------------------------------------------------------- worker client
/** Promise wrapper around a module worker that answers {id, type: "progress" | "error" | ...}. */
export function workerClient(url, onStartError) {
  const worker = new Worker(url, { type: "module" });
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
  worker.onerror = (e) => onStartError?.(e);
  return function call(type, payload = {}, progress) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, progress });
      worker.postMessage({ id, type, ...payload });
    });
  };
}
