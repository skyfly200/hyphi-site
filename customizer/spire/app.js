// Hyphi Spire full-page 3D customizer. A preview: Spire is not for sale, so there is no price and no cart here.
// The column is Skyler's Gaudí column script (column.js). It stands on the base of the tube light design, over seven
// stalks of one folded fairy light string (lights.js; project files, hyphi/tube-light). Nothing is printed or measured yet: every
// size here is an ESTIMATE from those drawings. Units are mm, z up, table at 0.
import * as THREE from "three";
import { $, fillSelect, hashState, loadGlb, glowTexture, GLOW, setupShare, createStage } from "../shared/stage.js";
import { createStepper, outInOrder } from "../shared/stepper.js";
import { BASE_TOP, FLOOR, FOOT, STALKS, MOST, foldFor } from "./lights.js";
import { SHAPES, RANGE, STEEP, INSIDE, startOf, shapeOf, oldSecond, radiusAt, width, steepest, columnMesh, printFile } from "./column.js";

// ---------------------------------------------------------------- layout, from slim.py and swap.py of the tube light
const SOCKET = 21.95;                                       // radius of the round hole in the base
const LIP = 3;                                              // height of the ring above the base
let fold = foldFor(RANGE.height[3]);                        // the lights for the column's height
const ROOM = { on: 0.2, off: 0.75 };                       // how bright it is around the light: dusk while it is on

// example colors: which colors Skyler's three strings have is not noted
const LIGHTS = { warm: ["Warm white", 0xffb066], amber: ["Amber", 0xff7a1c], pink: ["Pink", 0xff4f8b], violet: ["Violet", 0x8a5cff], blue: ["Blue", 0x3f8cff] };

const PART_INFO = { base: { explode: [0, 0, 0] }, ring: { explode: [0, 0, 0] }, lights: { explode: [0, 0, 0] }, column: { explode: [0, 0, 0] } };
const STEPS = [[], ["column"]];

// ---------------------------------------------------------------- state + URL
const state = { shape: "crossed", light: "warm", power: true, explode: 0 };
const hash = hashState(state, Object.fromEntries(["shape", "points", "depth", "twist", "height", "light", "points2", "depth2", "twist2", "extra"].map((k) => [k, k])), "spire");
// the last four came later: a link or a saved shape without them is from the first version, where the shape set star 2
hash.useCompact({ depth: { scale: 10 }, points2: { default: "" }, depth2: { scale: 10, default: "" }, twist2: { default: "" }, extra: { scale: 10, default: "" } });
function readHash() {
  for (const k of Object.keys(RANGE)) state[k] = "";
  hash.read();
  // a link can hold anything: keep only what this page offers
  if (!Object.hasOwn(LIGHTS, state.light)) state.light = "warm";
  const old = Object.hasOwn(SHAPES, state.shape) ? state.shape : "crossed";
  const fit = (k, start) => {
    const [lo, hi, step] = RANGE[k], n = state[k] === "" ? NaN : Number(state[k]);
    state[k] = Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n / step) * step)) : start;
  };
  for (const k of ["points", "depth", "twist", "height", "extra"]) fit(k, RANGE[k][3]);
  for (const [k, start] of Object.entries(oldSecond(old, state))) fit(k, start);
  state.shape = shapeOf(state);
}

// ---------------------------------------------------------------- the lit wall
// The wall is thin and milky. Each light does two things to it: it lights the wall from inside, more where the wall is
// near and faces it, and it shows through as a soft spot where you look straight at it.
const spots = Array.from({ length: MOST }, () => new THREE.Vector3());
const glow = { uLeds: { value: spots }, uCount: { value: 0 }, uLed: { value: new THREE.Color(0) }, uLift: { value: new THREE.Vector3() } };
const wall = new THREE.MeshStandardMaterial({ color: 0xe9e6ef, roughness: 0.38, emissive: 0x000000, side: THREE.DoubleSide });
wall.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, glow);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt, vOut, vEye;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position; vOut = normal; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt, vOut, vEye;\nuniform vec3 uLeds[${MOST}], uLed, uLift;\nuniform int uCount;`)
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      vec3 eye = normalize(vEye - vAt), face = normalize(vOut);
      float fill = 0.0, spot = 0.0;
      for (int i = 0; i < ${MOST}; i++) {
        if (i >= uCount) break;
        vec3 ray = vAt + uLift - uLeds[i];
        float d2 = dot(ray, ray), near = 1.0 / (d2 + 40.0);
        ray *= inversesqrt(d2);
        fill += max(dot(ray, face), 0.0) * near + 0.55 / (d2 + 1100.0);      // straight, and after some bounces in the tube
        float s = max(dot(ray, eye), 0.0);
        s *= s; s *= s; s *= s; s *= s; s *= s; s *= s;             // to the power of 64
        spot += s * near;
      }
      totalEmissiveRadiance += uLed * (fill * 46.0 + spot * 260.0);`);
};
wall.customProgramCacheKey = () => "spire-wall";
const DARK = 0x3d3a48;
const ringMat = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.5 });
const wireMat = new THREE.MeshStandardMaterial({ color: 0xb87345, roughness: 0.35, metalness: 0.8 });
const coreMat = new THREE.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 0.5 });     // floral wire: it keeps a high stalk straight
const ledMat = new THREE.MeshStandardMaterial({ color: 0xfff1d8, roughness: 0.3, emissive: 0x000000 });
const haloMat = new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, ...GLOW });

// ---------------------------------------------------------------- stage
const stage = createStage({
  hotspots: { column: { also: ["lights"], hint: () => (state.power ? "Click to switch the light off" : "Click to switch the light on"), run: () => { state.power = !state.power; paintLight(); stage.refreshInfo(); } } },
  partInfo: PART_INFO, state, explodeAt: outInOrder(STEPS, PART_INFO),
  floor: [120, 120, 0], side: new THREE.Vector3(0.45, -0.95, 0.3),
  // the place of the price on the other pages: here, how big the whole light is
  describe: () => ({ status: `Light ${state.power ? "on" : "off"}`, price: `About ${Math.round((58 * baseSize(state)) / 10)} × ${Math.round((FOOT + state.height) / 10)} cm` }),
});
const { scene, parts, busy, showError, applyExplode, refit, markDirty } = stage;
const room = [[scene, "environmentIntensity", scene.environmentIntensity]];
scene.traverse((o) => { if (o.isLight) room.push([o, "intensity", o.intensity]); });

function paintLight() {
  const c = new THREE.Color(state.power ? LIGHTS[state.light][1] : 0);
  glow.uLed.value.copy(c).multiplyScalar(20 / fold.leds.length);     // one coin cell: the more lights share it, the weaker each one is
  ledMat.emissive.copy(c).multiplyScalar(5);
  haloMat.color.copy(c);
  for (const [o, key, full] of room) o[key] = full * (state.power ? ROOM.on : ROOM.off);
  markDirty();
}

// ---------------------------------------------------------------- column and ring
/** The base is drawn for columns up to 53 mm across. For a wider one it is drawn wider too, so that it still carries the ring. */
function baseSize(s) { return Math.max(1, (width(s) / 2 + 2.3) / 29); }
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
let base = null;                                             // the part of the base that gets wider with the column
let foldedFor = 0;
function shape(rough = false) {
  if (foldedFor !== state.height) { foldedFor = state.height; foldString(); }
  const { positions, indices } = columnMesh(state, rough), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.computeVertexNormals();
  column.geometry.dispose(); ring.geometry.dispose();
  column.geometry = g; ring.geometry = ringGeometry(state);
  parts.column.ready = parts.ring.ready = true;
  base?.scale.set(baseSize(state), baseSize(state), 1);
  $("note").textContent = steepest(state) > STEEP ? "Very steep. This one may need supports to print." : "";
  markDirty();
}

// ---------------------------------------------------------------- the lights: seven stalks of twisted wire, as high as the column
class Twist extends THREE.Curve {
  constructor(x, y, from, high) { super(); Object.assign(this, { x, y, from, high }); }
  getPoint(t, out = new THREE.Vector3()) { const a = this.from + (t * this.high) / 3.6, r = 0.8 * Math.min(1, (1 - t) * 30); return out.set(this.x + r * Math.cos(a), this.y + r * Math.sin(a), FLOOR + t * this.high); }
}
const wires = STALKS.flatMap(() => [0, Math.PI].map(() => new THREE.Mesh(new THREE.BufferGeometry(), wireMat)));
const cores = STALKS.map(([x, y]) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), coreMat); m.position.set(x, y, FLOOR); return m; });
const drop = new THREE.SphereGeometry(1.3, 16, 12).scale(1, 1, 1.35);
const lights = spots.map(() => { const led = new THREE.Mesh(drop, ledMat), halo = new THREE.Sprite(haloMat); halo.scale.setScalar(16); led.add(halo); return led; });
parts.lights.group.add(...wires, ...cores, ...lights);
parts.lights.materials.add(ledMat);
function foldString() {
  fold = foldFor(state.height);
  STALKS.forEach(([x, y], i) => {
    [0, 1].forEach((k) => { const m = wires[i * 2 + k]; m.geometry.dispose(); m.geometry = new THREE.TubeGeometry(new Twist(x, y, k * Math.PI, fold.stalk), Math.round(fold.stalk), 0.2, 5); });
    cores[i].scale.z = fold.stalk - 3;
  });
  lights.forEach((led, i) => { led.visible = i < fold.leds.length; if (led.visible) { spots[i].set(...fold.leds[i]); led.position.copy(spots[i]); } });
  glow.uCount.value = fold.leds.length;
  PART_INFO.column.explode[2] = fold.stalk + 9;              // Take apart lifts the column clear of the stalks
  parts.lights.ready = true;
  applyExplode();
  paintLight();
}

// ---------------------------------------------------------------- UI
const turn = (v) => `${v < 0 ? "\u2212" : ""}${Math.abs(v)}°`, mm = (v) => `${v} mm`;
const SHOWN = { points: String, depth: mm, twist: turn, points2: String, depth2: mm, twist2: turn, height: (v) => `${v / 10} cm`, extra: () => `${(width(state) / 10).toFixed(1)} cm` };
const say = (k) => { const text = SHOWN[k](state[k]); $(`${k}-out`).textContent = text; $(k).setAttribute("aria-valuetext", text); };
/** put the state in the sliders and mark the starting point it is on, if any */
function syncAll() {
  for (const k of Object.keys(SHOWN)) { $(k).value = state[k]; say(k); }
  $("shape").value = state.shape = shapeOf(state);
}
let waiting = 0;
// one new shape for each picture, however fast the drag, and the fine one once the slider rests
const redraw = (rough) => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(() => { shape(rough); refit(); }); };
for (const k of Object.keys(SHOWN)) {
  const slider = $(k);
  ["min", "max", "step"].forEach((name, i) => slider.setAttribute(name, RANGE[k][i]));
  slider.oninput = () => {
    state[k] = Number(slider.value);
    say(k);
    say("extra");                                           // the width follows the depth too
    $("shape").value = state.shape = shapeOf(state);
    redraw(true);
  };
  slider.onchange = () => { hash.write(); redraw(false); };
}
$("shape").onchange = () => { Object.assign(state, startOf($("shape").value)); syncAll(); hash.write(); redraw(false); };
$("light").onchange = () => { state.light = $("light").value; state.power = true; hash.write(); paintLight(); };
createStepper({ stage, state, steps: STEPS });
setupShare($("share"), { write: hash.write, shared() {} });     // the shop's database has no Spire, so nothing is sent there
$("print-file").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([printFile(state)], { type: "model/stl" }));
  a.download = `hyphi-spire-${["points", "depth", "twist", "points2", "depth2", "twist2", "height"].map((k) => state[k]).join("_")}.stl`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

// ---------------------------------------------------------------- start
readHash();
hash.write();
fillSelect($("shape"), Object.entries(SHAPES).map(([id, { label }]) => [id, label]), state.shape);
fillSelect($("light"), Object.entries(LIGHTS).map(([id, [label, c]]) => [id, label, false, `#${c.toString(16).padStart(6, "0")}`]), state.light);
syncAll();
shape();
stage.refreshInfo();
stage.start();
async function loadBase() {
  busy("Loading the base");
  try {
    const file = await loadGlb(new URL("./models/base.glb", import.meta.url).href);
    file.traverse((o) => { if (o.isMesh) { if (o.name === "base") base = o; o.material.color.setHex(DARK); parts.base.materials.add(o.material); } });
    parts.base.group.add(file);
    parts.base.ready = true;
    shape();
    applyExplode();
    refit();
  } catch (err) { showError("The base did not load.", err, loadBase); } finally { busy(""); }
}
loadBase();
