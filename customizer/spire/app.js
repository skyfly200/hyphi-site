// Hyphi Spire full-page 3D customizer. A preview: Spire is not for sale, so there is no price and no cart here.
// The column is Skyler's Gaudí column script (column.js). It goes over a slim core that carries the light (lights.js;
// project files, hyphi/spire-customizer/light-core). Nothing is printed or measured yet: every size here is an ESTIMATE. Units are mm, z up, table at 0.
import * as THREE from "three";
import { $, fillSelect, hashState, loadGlb, glowTexture, GLOW, setupShare, createStage } from "../shared/stage.js";
import { createDetails } from "../shared/details.js";
import { outInOrder } from "../shared/stepper.js";
import { createExplore, createLights } from "../shared/panels.js";
import { BASE_TOP, SEAT, FLOOR, FOOT, CORE, AT, STRIP_LEDS, LIGHTS, WARM, OLD_COLORS, spiralFor, spiralAt, rainbow, nameOf } from "./lights.js";
import { SHAPES, RANGE, INSIDE, startOf, shapeOf, oldSecond, radiusAt, width, footWidth, columnMesh, printFile, moveTo, pullBack } from "./column.js";

// ---------------------------------------------------------------- layout, from slim.py and swap.py of the tube light
const SOCKET = 21.95;                                       // radius of the round hole in the base
const LIP = 3;                                              // height of the ring above the base
let spiral = spiralFor(RANGE.height[3]);                   // the light for the column's height

const HUE = [0, 355, 5, 330];                               // of the color light, in degrees: least, most, step, start

const PART_INFO = { base: { explode: [0, 0, 0] }, ring: { explode: [0, 0, 0] }, lights: { explode: [0, 0, 0] }, column: { explode: [0, 0, 0] } };
const STEPS = [[], ["column"]];

// ---------------------------------------------------------------- state + URL
const state = { shape: "crossed", light: "warm", hue: HUE[3], power: true, explode: 0 };
const hash = hashState(state, Object.fromEntries(["shape", "points", "depth", "twist", "height", "light", "points2", "depth2", "twist2", "extra", "hue", "round", "taper", "swell"].map((k) => [k, k])), "spire");
// the later ones have a default: a link or a saved shape without star 2 is from the first version, where the shape set it
hash.useCompact({ depth: { scale: 10 }, points2: { default: "" }, depth2: { scale: 10, default: "" }, twist2: { default: "" }, extra: { scale: 10, default: "" }, hue: { default: "" }, round: { default: "" }, taper: { scale: 10, default: "" }, swell: { scale: 10, default: "" } });
function readHash() {
  for (const k of [...Object.keys(RANGE), "hue"]) state[k] = "";
  hash.read();
  // a link can hold anything: keep only what this page offers
  let hue = HUE[3];
  if (Object.hasOwn(OLD_COLORS, state.light)) { hue = OLD_COLORS[state.light]; state.light = "color"; }
  if (!Object.hasOwn(LIGHTS, state.light)) state.light = "warm";
  const old = Object.hasOwn(SHAPES, state.shape) ? state.shape : "crossed";
  const fit = (k, start) => {
    const [lo, hi, step] = k === "hue" ? HUE : RANGE[k], n = state[k] === "" ? NaN : Number(state[k]);
    state[k] = Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n / step) * step)) : start;
  };
  for (const k of ["points", "depth", "twist", "height", "extra", "round", "taper", "swell"]) fit(k, RANGE[k][3]);
  for (const [k, start] of Object.entries(oldSecond(old, state))) fit(k, start);
  fit("hue", hue);
  Object.assign(state, pullBack(state));                      // a link can hold a shape that no printer can make
  state.shape = shapeOf(state);
}

// ---------------------------------------------------------------- the lit wall
// The wall is thin and milky. The light does three things to it: each turn of the two spirals lights the wall in front of
// it, what bounces around in the column lights all of it a little, and the turns show through softly where you look
// straight at them. All of it is worked out from the spiral itself, so there is no list of lights to go through.
const glow = { uLed: { value: new THREE.Color(0) }, uMany: { value: 0 }, uSpiral: { value: new THREE.Vector3() }, uLift: { value: new THREE.Vector3() } };
const wall = new THREE.MeshStandardMaterial({ color: 0xe9e6ef, roughness: 0.38, emissive: 0x000000, side: THREE.DoubleSide });
wall.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, glow);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt, vOut, vEye;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position; vOut = normal; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vAt, vOut, vEye;
      uniform vec3 uLed, uLift, uSpiral;                    // uSpiral: from, to, radians for each mm
      uniform float uMany;
      vec3 tint(float z) {                                  // the color of the light at this height
        float h = clamp((z - uSpiral.x) / (uSpiral.y - uSpiral.x), 0.0, 1.0) * ${(rainbow(1) / 360).toFixed(4)};
        vec3 many = clamp(abs(fract(h + vec3(0.0, 2.0, 1.0) / 3.0) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        return mix(uLed, uLed.r * many * many, uMany);
      }
      float lit(float z, float soft) { return smoothstep(-soft, soft, z - uSpiral.x) * smoothstep(-soft, soft, uSpiral.y - z); }`)
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      vec3 at = vAt + uLift, face = normalize(vOut), see = normalize(vAt - vEye), glowing = vec3(0.0);
      float r = length(at.xy), next = PI / uSpiral.z, slope = uSpiral.z * ${AT.toFixed(1)}, flat2 = slope * slope / (1.0 + slope * slope);
      vec2 out2 = at.xy / max(r, 0.001);
      // the turns in front of this spot of the wall, above and below it
      float zero = uSpiral.x + atan(at.y, at.x) / uSpiral.z, mid = zero + floor((at.z - zero) / next + 0.5) * next;
      for (int i = -3; i <= 3; i++) {
        float z = mid + float(i) * next;
        vec3 ray = at - vec3(out2 * ${AT.toFixed(1)}, z);
        glowing += tint(z) * lit(z, 1.5) * max(dot(ray, face), 0.0) / (dot(ray.xy, ray.xy) + ray.z * ray.z * flat2 + 12.0);
      }
      // what bounces around
      float far = sqrt(r * r + 90.0);
      glowing += tint(at.z) * 1.5 * (atan((at.z - uSpiral.x) / far) + atan((uSpiral.y - at.z) / far)) / far;
      // straight through the wall
      float a = dot(see.xy, see.xy), b = dot(at.xy, see.xy), hit = b * b - a * (r * r - ${(AT * AT).toFixed(2)});
      if (hit > 0.0) {
        float t = (-b - sqrt(hit)) / a, z0 = 0.0;
        vec3 q = at + see * t;
        z0 = uSpiral.x + atan(q.y, q.x) / uSpiral.z;
        z0 += floor((q.z - z0) / next + 0.5) * next;
        float off = (q.z - z0) * (q.z - z0) * flat2, soft = 3.0 + 0.16 * abs(t);
        if (t > 0.0) glowing += tint(z0) * lit(q.z, 7.0) * exp(-off / (2.0 * soft * soft)) * 0.3 * smoothstep(0.0, 70.0, hit / a);
      }
      totalEmissiveRadiance += glowing;`);
};
wall.customProgramCacheKey = () => "spire-wall";
const DARK = 0x3d3a48;
const ringMat = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.5 });
const coreMat = new THREE.MeshStandardMaterial({ color: 0xf2f0f4, roughness: 0.6 });
const filamentMat = new THREE.MeshStandardMaterial({ color: 0xffd9a0, roughness: 0.4, emissive: 0x000000 });
const stripMat = new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 0.6, side: THREE.DoubleSide });
const chipMat = new THREE.MeshBasicMaterial();

// ---------------------------------------------------------------- stage
const stage = createStage({
  hotspots: { column: { also: ["lights"], hint: () => (state.power ? "Turn light off" : "Turn light on"), run: () => { state.power = !state.power; paintLight(); stage.refreshInfo(); } } },
  partInfo: PART_INFO, state, explodeAt: outInOrder(STEPS, PART_INFO),
  heart: "column", room: { on: [0.2, 0.2], off: [0.75, 0.75] }, floor: [120, 120, 0], side: new THREE.Vector3(0.45, -0.95, 0.3),
  // the place of the price on the other pages: here, how big the whole light is
  describe: () => ({ status: `Light ${state.power ? "on" : "off"}`, price: `About ${Math.round(Math.max(58 * baseSize(state), width(state)) / 10)} × ${Math.round((FOOT + state.height) / 10)} cm` }),
});
const { scene, parts, busy, showError, applyExplode, refit, markDirty } = stage;
/** the color of the light at this part of its height */
const colorAt = (t) => (state.light === "warm" ? new THREE.Color(WARM) : new THREE.Color().setHSL((state.light === "rainbow" ? rainbow(t) : state.hue) / 360, 1, 0.5));
function paintLight() {
  const warm = state.light === "warm", on = state.power;
  // a color looks as bright as warm white here, only a little deeper; in the hand it will be weaker (see README)
  glow.uMany.value = state.light === "rainbow" ? 1 : 0;
  glow.uLed.value.copy(state.light === "rainbow" ? new THREE.Color(1, 1, 1) : colorAt(0)).multiplyScalar(on ? (warm ? 1.25 : 1.4) : 0);
  filamentMat.emissive.setHex(on ? WARM : 0).multiplyScalar(3);
  coreMat.emissive.copy(colorAt(0.5)).multiplyScalar(on && state.light !== "rainbow" ? 0.3 : 0);
  filaments.forEach((m) => { m.visible = warm; });
  [...strips, chips].forEach((m) => { m.visible = !warm; });
  for (let i = 0; i < 2 * STRIP_LEDS; i++) chips.setColorAt(i, on ? colorAt((i % STRIP_LEDS) / (STRIP_LEDS - 1)).lerp(new THREE.Color(1, 1, 1), 0.35) : new THREE.Color(0xc9c6d2));
  chips.instanceColor.needsUpdate = true;
  halos.forEach((h) => { h.visible = on; h.material.color.copy(colorAt(h.userData.t)).multiplyScalar(0.55); });
  stage.room(on);
  markDirty();
}

// ---------------------------------------------------------------- column and ring
/** The base is drawn for columns up to 53 mm across. For a wider foot it is drawn wider too, so that it still carries the ring. */
function baseSize(s) { return Math.max(1, (footWidth(s) / 2 + 2.3) / 29); }
const column = new THREE.Mesh(new THREE.BufferGeometry(), wall), ring = new THREE.Mesh(new THREE.BufferGeometry(), ringMat);
column.position.z = FOOT;
column.onBeforeRender = () => { glow.uLift.value.set(0, 0, FOOT + parts.column.group.position.z); };
parts.column.group.add(column); parts.column.materials.add(wall);
parts.ring.group.add(ring); parts.ring.materials.add(ringMat);

/** The ring between the round socket of the base and the foot of the column. Each outline needs its own. */
function ringGeometry(s) {
  const N = 360, foot = (a) => radiusAt(a, 0, s), socket = SOCKET * baseSize(s);
  const loops = [[() => socket, FLOOR], [() => socket, BASE_TOP], [(a) => foot(a) + 1.8, BASE_TOP], [(a) => foot(a) + 1.6, BASE_TOP + LIP], [(a) => foot(a) + 0.3, BASE_TOP + LIP],
    [(a) => foot(a) + 0.3, FOOT], [() => INSIDE - 1, FOOT], [() => INSIDE - 1, FLOOR]];
  const at = [];
  const p = (k, i) => { const [r, z] = loops[k % loops.length], a = (i / N) * 2 * Math.PI; return [r(a) * Math.cos(a), r(a) * Math.sin(a), z]; };
  for (let k = 0; k < loops.length; k++) for (let i = 0; i < N; i++) { const a = p(k, i), b = p(k, i + 1), c = p(k + 1, i + 1), d = p(k + 1, i); at.push(...a, ...b, ...c, ...a, ...c, ...d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}
let base = null;                                             // the base, which gets wider with the column
let woundFor = 0;
function shape(rough = false) {
  if (woundFor !== state.height) { woundFor = state.height; wind(); }
  const { positions, indices } = columnMesh(state, rough ? 0.5 : 1), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.computeVertexNormals();
  column.geometry.dispose(); ring.geometry.dispose();
  column.geometry = g; ring.geometry = ringGeometry(state);
  parts.column.ready = parts.ring.ready = true;
  base?.scale.set(baseSize(state), baseSize(state), 1);
  markDirty();
}

// ---------------------------------------------------------------- the core, and the two lights that fit its grooves
class Spiral extends THREE.Curve {
  constructor(k) { super(); this.k = k; }
  getPoint(t, to = new THREE.Vector3()) { return to.set(...spiralAt(spiral, this.k, t)); }
}
/** a flat band that lies on the core */
function band(k, half = 1.35, N = 260) {
  const at = [], index = [], r = AT - 0.35, lean = Math.hypot(1, 1 / (spiral.turn * r));
  for (let i = 0; i <= N; i++) for (const side of [-1, 1]) {
    const [x, y, z] = spiralAt(spiral, k, i / N, r);
    at.push(x, y, z + side * half * lean);
    if (i < N && side < 0) index.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const core = new THREE.Mesh(new THREE.CylinderGeometry(CORE - 0.7, CORE - 0.7, 1, 64).rotateX(Math.PI / 2).translate(0, 0, 0.5), coreMat);
const foot = new THREE.Mesh(new THREE.CylinderGeometry(21.9, 21.9, 1.5, 96).rotateX(Math.PI / 2).translate(0, 0, SEAT + 0.75), coreMat);
core.position.z = SEAT;
const filaments = [0, 1].map(() => new THREE.Mesh(new THREE.BufferGeometry(), filamentMat)), strips = [0, 1].map(() => new THREE.Mesh(new THREE.BufferGeometry(), stripMat));
const chips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 2, 2), chipMat, 2 * STRIP_LEDS);
const halos = Array.from({ length: 28 }, (_, i) => {
  const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, ...GLOW }));
  h.scale.setScalar(24);
  h.userData = { k: i % 2, t: Math.floor(i / 2) / 13 };
  return h;
});
parts.lights.group.add(core, foot, ...filaments, ...strips, chips, ...halos);
parts.lights.materials.add(coreMat);
/** Wind the light for this height: the same length, with more or fewer turns. */
function wind() {
  spiral = spiralFor(state.height);
  glow.uSpiral.value.set(spiral.low, spiral.high, spiral.turn);
  core.scale.z = spiral.top - SEAT;
  [0, 1].forEach((k) => {
    filaments[k].geometry.dispose(); strips[k].geometry.dispose();
    filaments[k].geometry = new THREE.TubeGeometry(new Spiral(k), 300, 1, 8);
    strips[k].geometry = band(k);
  });
  const spot = new THREE.Object3D();
  for (let i = 0; i < 2 * STRIP_LEDS; i++) {
    const [x, y, z] = spiralAt(spiral, Math.floor(i / STRIP_LEDS), ((i % STRIP_LEDS) + 0.5) / STRIP_LEDS);
    spot.position.set(x, y, z);
    spot.rotation.set(0, 0, Math.atan2(y, x));
    spot.rotateX(Math.atan(1 / (spiral.turn * AT)));
    spot.updateMatrix();
    chips.setMatrixAt(i, spot.matrix);
  }
  chips.instanceMatrix.needsUpdate = true;
  chips.computeBoundingSphere();
  halos.forEach((h) => h.position.set(...spiralAt(spiral, h.userData.k, h.userData.t)));
  PART_INFO.column.explode[2] = state.height + 4;            // Take apart lifts the column clear of the core
  parts.lights.ready = true;
  applyExplode();
  paintLight();
}

// ---------------------------------------------------------------- UI
const turn = (v) => `${v < 0 ? "\u2212" : ""}${Math.abs(v)}°`, mm = (v) => `${v < 0 ? "\u2212" : ""}${Math.abs(v)} mm`;
const SHOWN = { points: String, depth: mm, twist: turn, points2: String, depth2: mm, twist2: turn, round: (v) => `${v}%`, taper: mm, swell: mm, height: (v) => `${v / 10} cm`, extra: () => `${(width(state) / 10).toFixed(1)} cm` };
const LIMIT = "Print limit";
let limit = null;                                            // the slider that could go no further
function say(k) {
  const text = SHOWN[k](state[k]), row = $(k).parentElement;
  $(`${k}-out`).textContent = text;
  $(k).setAttribute("aria-valuetext", limit === k ? `${text}, ${LIMIT.toLowerCase()}` : text);
  row.classList.toggle("at-limit", limit === k);
}
/** put the state in the sliders and mark the starting point it is on, if any */
function syncAll() {
  for (const k of Object.keys(SHOWN)) { $(k).value = state[k]; say(k); }
  $("shape").value = state.shape = shapeOf(state);
  $("hue").value = state.hue;
  showHue();
}
/**
 * The first three sliders set both stars, as in Skyler's Patch, for as long as the second star follows the first: as many
 * points (or as many more), as deep, and turned the same way, the other way or not at all. Its own sliders set it free.
 */
const follow = { points: null, depth: null, twist: null };
function lookAt(s) {
  const more = s.points2 - s.points, was = follow.twist;
  follow.points = more === 0 || (more === 3 && s.depth === s.depth2) ? more : null;
  follow.depth = s.depth === s.depth2 ? 0 : null;
  if (s.twist || s.twist2) follow.twist = s.twist2 === -s.twist ? -1 : s.twist2 === s.twist ? 1 : s.twist2 === 0 ? 0 : null;
  else follow.twist = was ?? -1;                             // both straight: that says nothing new
}
const clamp = (k, v) => Math.min(RANGE[k][1], Math.max(RANGE[k][0], v));
const both = (k) => (v) => {
  const s = { ...state, [k]: v };
  if (k in follow && follow[k] !== null) s[`${k}2`] = clamp(k, k === "twist" ? v * follow.twist : v + follow[k]);
  return s;
};
let waiting = 0;
// one new shape for each picture, however fast the drag, and the fine one once the slider rests
const redraw = (rough) => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(() => { shape(rough); refit(); }); };
for (const k of Object.keys(SHOWN)) {
  const slider = $(k), change = both(k);
  ["min", "max", "step"].forEach((name, i) => slider.setAttribute(name, RANGE[k][i]));
  slider.oninput = () => {
    const { shape: next, stopped } = moveTo(state, k, Number(slider.value), change);
    Object.assign(state, next);
    limit = stopped ? k : null;
    if (k.endsWith("2")) lookAt(state);
    syncAll();
    redraw(true);
  };
  slider.onchange = () => { hash.write(); redraw(false); };
}
$("shape").onchange = () => {
  if (!SHAPES[$("shape").value]) return;
  Object.assign(state, pullBack({ ...state, ...startOf($("shape").value) }));
  limit = null; lookAt(state); syncAll(); hash.write(); redraw(false);
};
/** the color slider is there only for the light that can show any color */
function showHue() {
  $("hue-row").hidden = state.light !== "color";
  $("hue-out").textContent = nameOf(state.hue);
  $("hue").setAttribute("aria-valuetext", nameOf(state.hue));
  $("hue").style.accentColor = `hsl(${state.hue} 100% 55%)`;
}
$("light").onchange = () => { state.light = $("light").value; state.power = true; showHue(); hash.write(); paintLight(); };
["min", "max", "step"].forEach((name, i) => $("hue").setAttribute(name, HUE[i]));
$("hue").oninput = () => { state.hue = Number($("hue").value); state.power = true; showHue(); paintLight(); };
$("hue").onchange = hash.write;
createExplore({ stage, state, steps: STEPS, names: ["", "the column"], tags: () => details, shell: () => [wall] });
createLights({ stage, on: () => state.power, flip: () => { state.power = !state.power; paintLight(); } });
const details = createDetails({ stage, items: [
  { name: "Column", text: "One thin wall, twisted from two stars that you set yourself.", at: ["column"], from: [0.45, -0.95, 0.3], more: () => [`This one is about ${Math.round(state.height / 10)} cm high and ${(width(state) / 10).toFixed(1)} cm wide.`, "Made to print in one piece, without supports."] },
  { name: "Light", text: "Two spirals of light on a slim core shine through the wall, from the foot to the top.", inside: true, from: [0.45, -0.95, 0.3],
    at: () => { parts.lights.group.updateWorldMatrix(true, false); return [new THREE.Vector3(0, 0, (spiral.low + spiral.high) / 2).applyMatrix4(parts.lights.group.matrixWorld)]; },
    trace: () => { const a = new THREE.Vector3().subVectors(stage.camera.position, stage.controls.target), side = new THREE.Vector3(-a.y, a.x, 0).normalize(); return [[[-1, FLOOR], [1, FLOOR], [1, spiral.top], [-1, spiral.top]].map(([s, z]) => new THREE.Vector3(0, 0, z).addScaledVector(side, s * (AT + 1)).applyMatrix4(parts.lights.group.matrixWorld))]; } },
  { name: "Base", text: "Holds the column in a ring. The column lifts off.", at: ["base"], from: [0.45, -0.95, 0.22] },
] });
setupShare($("share"), { write: hash.write, shared() {} });     // the shop's database has no Spire, so nothing is sent there
$("print-file").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([printFile(state)], { type: "model/stl" }));
  a.download = `hyphi-spire-${["points", "depth", "twist", "points2", "depth2", "twist2", "round", "taper", "swell", "height"].map((k) => state[k]).join("_")}.stl`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

// ---------------------------------------------------------------- start
readHash();
hash.write();
fillSelect($("shape"), [...Object.entries(SHAPES).map(([id, { label }]) => [id, label]), ["own", "Your own"]], state.shape);
fillSelect($("light"), Object.entries(LIGHTS).map(([id, label]) => [id, label]), state.light);
lookAt(state);
syncAll();
shape();
stage.refreshInfo();
stage.start();
async function loadBase() {
  busy("Loading the base");
  try {
    const file = await loadGlb(new URL("./models/base.glb", import.meta.url).href);
    file.traverse((o) => { if (o.isMesh) { o.material.color.setHex(DARK); parts.base.materials.add(o.material); } });
    parts.base.group.add(base = file);
    parts.base.ready = true;
    shape();
    applyExplode();
    refit();
  } catch (err) { showError("The base did not load.", err, loadBase); } finally { busy(""); }
}
loadBase();
