// Glow Flora Clip full-page 3D customizer.
// The case (front, back, switch cover and the inlaid logo) is Cover V2.blend (Drive, Hyphi folder, June 2026), baked to GLB in ./models.
// The flower, stem, LED filament, calyx, coin cell and alligator clip are drawn here from the assembly steps and photos.
// Units are mm, z up. The front of the Clip faces -y.
import * as THREE from "three";
import { $, reduceMotion, fillSelect, hashState, clear, glowTexture, loadGlb, setupShare, createStage } from "../shared/stage.js";

// ---------------------------------------------------------------- layout
const CASE_Z = 20;              // centre of the round case, in the world
const STEM_L = 150;             // flexible stem, case to flower (about 9 in overall with the case and flower)
const STEM_R = 1.5;             // heat shrink over the aluminium wire and the LED leads
// Cover V2 CAD: the case lies face down in x-y, the round body centred on the origin, the neck and
// the stem hole at +y, the front (logo) face at z = -0.4 and the back at z = +8.2.
// Stand it up: neck up, logo to the front (-y). The x axis turns over so this stays a rotation.
const COVER = new THREE.Matrix4().set(
  -1, 0, 0, 0,
  0, 0, 1, 0,
  0, 1, 0, CASE_Z,
  0, 0, 0, 1);
const SWITCH_TRAVEL = 2;          // the switch cover is 10 mm wide in a 12 mm channel (on/off direction is a guess)
const BACK_Y = 8.2;               // world y of the flat back of the case

// ---------------------------------------------------------------- options
const COLOR_FALLBACK = [{ id: "white", label: "White", swatch: "#f4efe6" }, { id: "red", label: "Red", swatch: "#c8202f" }, { id: "pink", label: "Pink", swatch: "#f2a7b8" }];
const FINISH_FALLBACK = [{ id: "textured", label: "Textured" }, { id: "glossy", label: "Glossy" }, { id: "holographic", label: "Glossy holographic" }];
const POSES = [["straight", "Straight"], ["curve", "Gentle curve"], ["s", "S curve"], ["droop", "Nodding"], ["ship", "Bent to ship (90°)"]];
const POSE_IDS = POSES.map(([id]) => id);
const ROOMS = [["day", "Daylight"], ["dusk", "Dusk"], ["night", "Night"]];
const ROOM_LIGHT = { day: 1, dusk: 0.6, night: 0.15 };
const WARM = new THREE.Color(0xffb35c);   // LED filament, about 2200 K

const PART_INFO = {
  flower: { name: "Flower", what: "A classic folded lily, 3D printed thin enough to fold and to glow. Each colour passes a hinge crack test before it is sold. The petals are heat formed by hand.", explode: [0, 0, 60] },
  led: { name: "LED filament", what: "A flexible COB LED filament curled into the heart of the flower. It runs straight from the coin cell. No driver board and no firmware.", explode: [0, 0, 30] },
  calyx: { name: "Calyx", what: "A short piece of heat shrink that holds the base of the flower onto the stem and covers the solder joints.", explode: [0, 0, 15] },
  stem: { name: "Stem", what: "Aluminium wire twisted with the LED leads, under black heat shrink. Bend it to any pose and it stays there. It is bent about 90 degrees to ship, and you bend it back.", explode: [0, 0, 6] },
  front: { name: "Front cover", what: "The printed front of the case, about 28 mm across, with the Hyphi logo and name set into its face. The stem leaves through a hole in its top.", explode: [0, -26, 0] },
  back: { name: "Back cover", what: "Slides onto rails on the front cover. Spring arms with small nubs snap it shut.", explode: [0, 20, 0] },
  switch: { name: "Switch", what: "Slide the switch cover along the top of the case to turn the flower on and off.", explode: [0, -4, 14] },
  battery: { name: "Coin cell", what: "One CR2032 lithium coin cell powers the LED filament. Runtime is still being measured.", explode: [24, -12, 0] },
  clip: { name: "Alligator clip", what: "A steel clip on the back cover. Squeeze the top to open it, and clip the flower onto bags, costumes, tents and gear.", explode: [0, 44, 0] },
};

// ---------------------------------------------------------------- state + URL
const state = {
  color: "white", finish: "textured", pose: "curve", bend: "0.35", mode: "customize",
  power: true, room: "dusk", clipOpen: 0,
  explode: 0, xray: false, labels: true, selected: null,
};
const hash = hashState(state, { color: "color", finish: "finish", pose: "pose", bend: "bend", mode: "mode" });
let catalogProduct = null;
const choices = (id, fallback) => catalogProduct?.options?.find((x) => x.id === id)?.choices ?? fallback;
function readHash() {
  hash.read();
  if (!POSE_IDS.includes(state.pose)) state.pose = "curve";
  const b = Number(state.bend); state.bend = String(Number.isFinite(b) ? Math.min(1, Math.max(0, b)) : 0.35);
}
function checkChoices() {
  if (!choices("color", COLOR_FALLBACK).some((c) => c.id === state.color)) state.color = choices("color", COLOR_FALLBACK)[0].id;
  if (!choices("finish", FINISH_FALLBACK).some((c) => c.id === state.finish)) state.finish = choices("finish", FINISH_FALLBACK)[0].id;
}
const writeHash = hash.write;

// ---------------------------------------------------------------- materials (one per part, so a picked part can stand out)
const caseMat = new THREE.MeshStandardMaterial({ color: 0x44444e, roughness: 0.55 });
const backMat = caseMat.clone();
const inlayMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.5 });
const switchMat = new THREE.MeshStandardMaterial({ color: 0x2a2a31, roughness: 0.55 });
const cellMat = new THREE.MeshStandardMaterial({ color: 0xd9dbe0, roughness: 0.22, metalness: 0.95 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.3, metalness: 0.9 });
const stemMat = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.45 });
const calyxMat = stemMat.clone();
const ledMat = new THREE.MeshStandardMaterial({ color: 0xf1d37a, roughness: 0.5, emissive: 0x000000 });
const petalMat = new THREE.MeshPhysicalMaterial({ color: 0xf4efe6, side: THREE.DoubleSide, roughness: 0.85 });

// small noise map for the textured print finish
const grainTex = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const img = g.createImageData(128, 128);
  let s = 1234567;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const row = Math.floor(i / 4 / 128);
    const v = 110 + ((s >> 8) % 70) + (row % 2) * 30;   // fine layer lines plus grain
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
})();

const stage = createStage({
  partInfo: PART_INFO,
  state,
  floor: [160, 120, -0.2],
  cameraStart: new THREE.Vector3(170, -330, 210),
  xrayMaterials: () => [caseMat, backMat, inlayMat],
  animated: () => false,
  saveState: () => writeHash(),
  describe: () => {
    const room = ROOMS.find(([id]) => id === state.room)?.[1] ?? state.room;
    return {
      status: `CR2032 coin cell · ${state.power ? "On" : "Off"} · ${room}`, on: state.power,
      customize: `${label(choices("color", COLOR_FALLBACK), state.color)} · ${label(choices("finish", FINISH_FALLBACK), state.finish)}`,
      control: `${state.power ? "On" : "Off"} · ${room}`,
      order: catalogProduct?.price ? `$${(catalogProduct.price / 100).toFixed(2)} each` : undefined,
    };
  },
});
const { scene, parts, busy, showError, applyExplode, applySelection, setMode, refit, markDirty } = stage;
const PART_MATS = { flower: [petalMat], led: [ledMat], calyx: [calyxMat], stem: [stemMat], front: [caseMat, inlayMat], back: [backMat], switch: [switchMat], battery: [cellMat], clip: [steelMat] };
for (const [id, ms] of Object.entries(PART_MATS)) for (const m of ms) parts[id].materials.add(m);

function coverSpace() {
  const g = new THREE.Group();
  g.matrixAutoUpdate = false;
  g.matrix.copy(COVER);
  return g;
}

// ---------------------------------------------------------------- case (GLB)
const switchSlide = new THREE.Group();   // slides along CAD x in the switch channel
async function loadCase() {
  const files = [["front", "cover_front", caseMat], ["front", "cover_logo", inlayMat], ["front", "cover_name", inlayMat],
    ["back", "cover_back", backMat], ["switch", "cover_switch", switchMat]];
  const roots = await Promise.all(files.map(([, f]) => loadGlb(new URL(`./models/${f}.glb`, import.meta.url).href)));
  files.forEach(([part, , mat], i) => {
    roots[i].traverse((o) => { if (o.isMesh) o.material = mat; });
    if (part === "switch") switchSlide.add(roots[i]);
    else { const cs = coverSpace(); cs.add(roots[i]); parts[part].group.add(cs); }
  });
  const ss = coverSpace();
  ss.add(switchSlide);
  parts.switch.group.add(ss);
  for (const id of ["front", "back", "switch"]) parts[id].ready = true;
  applySwitch();
  markDirty();
}
function applySwitch() {
  // the CAD has the switch cover at the +x end of its channel; call that on
  switchSlide.position.x = state.power ? 0 : -SWITCH_TRAVEL;
  markDirty();
}

// coin cell, inside the round body between the front and back covers
{
  const cs = coverSpace();
  const cell = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 3.2, 64), cellMat);
  cell.rotation.x = Math.PI / 2;        // cylinder axis to CAD z
  cell.position.z = 3.6;
  cs.add(cell);
  parts.battery.group.add(cs);
  parts.battery.ready = true;
}
parts.front.anchor.set(-9, -1, CASE_Z - 7);
parts.back.anchor.set(12, BACK_Y, CASE_Z - 9);
parts.switch.anchor.set(-4, 3.5, CASE_Z + 25);
parts.battery.anchor.set(4, 3.5, CASE_Z + 4);

// ---------------------------------------------------------------- alligator clip on the back cover
const clipJaw = new THREE.Group();
{
  const g = parts.clip.group;
  const Y0 = BACK_Y;
  const HINGE = new THREE.Vector3(0, Y0 + 3.4, CASE_Z + 10);
  const JAW = 22, LEVER = 13;
  const bar = (from, to, w = 7, t = 0.6) => {
    const v = new THREE.Vector3().subVectors(to, from);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, t, v.length()), steelMat);
    m.position.copy(from).addScaledVector(v, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.normalize());
    return m;
  };
  // fixed jaw, glued along the back cover
  g.add(bar(new THREE.Vector3(0, Y0 + 0.3, HINGE.z - JAW), new THREE.Vector3(0, Y0 + 0.3, HINGE.z + LEVER)));
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.9), steelMat);
    tooth.position.set(sx * 3.1, Y0 + 1.1, HINGE.z - JAW + 1 + i * 1.8);
    g.add(tooth);
  }
  // hinge: rivet and spring
  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 9, 16), steelMat);
  rivet.rotation.z = Math.PI / 2;
  rivet.position.copy(HINGE);
  g.add(rivet);
  for (const sx of [-2.2, 2.2]) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.4, 8, 24), steelMat);
    coil.rotation.y = Math.PI / 2;
    coil.position.copy(HINGE).add(new THREE.Vector3(sx, 0, 0));
    g.add(coil);
  }
  for (const sx of [-3.2, 3.2]) g.add(bar(new THREE.Vector3(sx, Y0 + 0.6, HINGE.z), new THREE.Vector3(sx, HINGE.y, HINGE.z), 0.6, 1.6));
  // moving jaw: tip down to the teeth, lever up and away from the case
  clipJaw.position.copy(HINGE);
  const O = new THREE.Vector3();
  clipJaw.add(bar(O, new THREE.Vector3(0, -2.4, -JAW)));
  clipJaw.add(bar(O, new THREE.Vector3(0, 3.6, LEVER)));
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.9), steelMat);
    tooth.position.set(sx * 3.1, -2.5 + (i * 1.8 / JAW) * 2.4, -JAW + 0.5 + i * 1.8);
    clipJaw.add(tooth);
  }
  g.add(clipJaw);
  parts.clip.anchor.set(0, Y0 + 10, HINGE.z + 12);
  parts.clip.ready = true;
}
function applyClipOpen() {
  clipJaw.rotation.x = state.clipOpen * 0.42;
  markDirty();
}

// ---------------------------------------------------------------- folded lily
// A petal is a kite folded along its centre line: it rises from the base, flares and curls back at the tip.
function petalGeometry(len, width, lift, curl, ridge, peak = 0.55) {
  const U = 28;
  const path = [];
  let x = 0, z = 0;
  for (let i = 0; i <= U; i++) {
    const u = i / U;
    const ang = lift + curl * Math.pow(u, 2.4);   // angle away from the flower's axis
    path.push([x, z, ang]);
    x += (len / U) * Math.sin(ang);
    z += (len / U) * Math.cos(ang);
  }
  const pos = [];
  for (let i = 0; i <= U; i++) {
    const u = i / U;
    const [px, pz, ang] = path[i];
    const k = u < peak ? u / peak : (1 - u) / (1 - peak);
    const w = width * Math.pow(Math.max(k, 0), 0.92) + 0.25;
    const nx = Math.cos(ang), nz = -Math.sin(ang);     // outward normal of the centre line
    const r = ridge * w;                                 // the centre crease stands out, like a mountain fold
    pos.push(px, -w, pz, px + nx * r, 0, pz + nz * r, px, w, pz);
  }
  const idx = [];
  for (let i = 0; i < U; i++) for (let j = 0; j < 2; j++) {
    const a = i * 3 + j, b = a + 1, c = a + 3, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = g.toNonIndexed();                                  // flat facets: it is folded, not moulded
  g.computeVertexNormals();
  // UVs for the grain map: along and across the petal
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getY(i) / 8; uv[i * 2 + 1] = (p.getX(i) + p.getZ(i)) / 8; }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}
const OUTER = petalGeometry(44, 11.5, 0.24, 2.1, 0.22);
const INNER = petalGeometry(29, 6.5, 0.1, 0.55, 0.3, 0.5);
const BODY = (() => {
  // the folded layers taper into a narrow point where the stem goes in
  const pts = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(1.6 + 5.2 * Math.pow(t, 1.4), t * 14 - 4)); }
  const g = new THREE.LatheGeometry(pts, 8);
  g.rotateX(Math.PI / 2);
  return g;
})();
const flowerGroup = new THREE.Group();
{
  for (let k = 0; k < 4; k++) {
    const o = new THREE.Mesh(OUTER, petalMat);
    o.rotation.z = (Math.PI / 2) * k;
    flowerGroup.add(o);
    const n = new THREE.Mesh(INNER, petalMat);
    n.rotation.z = (Math.PI / 2) * k + Math.PI / 4;
    n.position.z = 1.2;
    flowerGroup.add(n);
  }
  const body = new THREE.Mesh(BODY, petalMat);
  flowerGroup.add(body);
  parts.flower.group.add(flowerGroup);
}
// LED filament curled into a small ring in the heart of the flower
const ledGroup = new THREE.Group();
const ledRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.75, 10, 40), ledMat);
ledRing.position.z = 9;
ledGroup.add(ledRing);
for (const sx of [-0.8, 0.8]) {
  const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 9, 6), new THREE.MeshStandardMaterial({ color: 0xc08a4a, metalness: 0.7, roughness: 0.4 }));
  lead.rotation.x = Math.PI / 2;
  lead.position.set(sx, 0, 3.5);
  ledGroup.add(lead);
}
parts.led.group.add(ledGroup);
const glowLight = new THREE.PointLight(0xffb35c, 0, 140, 1.6);
glowLight.position.set(0, 0, 9);
ledGroup.add(glowLight);
const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
glowSprite.position.set(0, 0, 10);
glowSprite.scale.setScalar(46);
ledGroup.add(glowSprite);
const calyxMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.8, 12, 20), calyxMat);
calyxMesh.rotation.x = Math.PI / 2;
calyxMesh.position.z = -3;
parts.calyx.group.add(calyxMesh);

// ---------------------------------------------------------------- the posable stem
// Each pose is the stem's angle from vertical along its length (s from 0 at the case to 1 at the flower).
const POSE_FN = {
  straight: () => 0,
  curve: (s, b) => b * 1.25 * s,
  s: (s, b) => b * 0.9 * Math.sin(2 * Math.PI * s),
  droop: (s, b) => b * 2.5 * Math.pow(s, 2),
  ship: (s) => (s < 0.38 ? 0 : s < 0.48 ? ((s - 0.38) / 0.1) * (Math.PI / 2) : Math.PI / 2),
};
const POSE_DIR = { straight: [1, 0], curve: [1, 0], s: [1, 0], droop: [0.55, -0.83], ship: [0, 1] };
let stemMesh = null;
function buildStem() {
  const fn = POSE_FN[state.pose];
  const b = Number(state.bend);
  const [px, py] = POSE_DIR[state.pose];
  const N = 60;
  const pts = [];
  const p = new THREE.Vector3(8, 3.5, CASE_Z + 22.5);   // out of the stem hole in the top of the neck
  pts.push(p.clone());
  for (let i = 0; i < N; i++) {
    const a = fn((i + 0.5) / N, b);
    p.add(new THREE.Vector3(Math.sin(a) * px, Math.sin(a) * py, Math.cos(a)).multiplyScalar(STEM_L / N));
    pts.push(p.clone());
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  if (stemMesh) { stemMesh.geometry.dispose(); parts.stem.group.remove(stemMesh); }
  stemMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, STEM_R, 12, false), stemMat);
  parts.stem.group.add(stemMesh);
  const tip = curve.getPoint(1);
  const dir = curve.getTangent(1).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  // flower, LED and calyx ride on the end of the stem
  for (const id of ["flower", "led", "calyx"]) {
    const g = parts[id].group.children[0];
    g.position.copy(tip);
    g.quaternion.copy(q);
  }
  flowerGroup.position.addScaledVector(dir, 1);
  ledGroup.position.addScaledVector(dir, 1);
  // take apart along the stem's end, not straight up
  PART_INFO.flower.explode = dir.clone().multiplyScalar(44).toArray();
  PART_INFO.led.explode = dir.clone().multiplyScalar(24).toArray();
  PART_INFO.calyx.explode = dir.clone().multiplyScalar(12).toArray();
  parts.flower.anchor.copy(tip).addScaledVector(dir, 34).add(new THREE.Vector3(26, 0, 0));
  parts.led.anchor.copy(tip).addScaledVector(dir, 10);
  parts.calyx.anchor.copy(tip).addScaledVector(dir, -4);
  parts.stem.anchor.copy(curve.getPoint(0.45));
  for (const id of ["flower", "led", "calyx", "stem"]) parts[id].ready = true;
  applyExplode();
  applySelection();
  markDirty();
}

// ---------------------------------------------------------------- finish, colour, glow
const swatch = () => choices("color", COLOR_FALLBACK).find((c) => c.id === state.color)?.swatch ?? "#f4efe6";
function applyFlower() {
  petalMat.color.set(swatch());
  const f = state.finish;
  petalMat.roughness = f === "textured" ? 0.88 : f === "glossy" ? 0.3 : 0.22;
  petalMat.clearcoat = f === "textured" ? 0 : f === "glossy" ? 0.8 : 1;
  petalMat.clearcoatRoughness = 0.12;
  petalMat.iridescence = f === "holographic" ? 1 : 0;
  petalMat.iridescenceIOR = 1.6;
  petalMat.iridescenceThicknessMinimum = 250;
  petalMat.iridescenceThicknessMaximum = 800;
  petalMat.metalness = f === "holographic" ? 0.12 : 0;
  petalMat.bumpMap = f === "textured" ? grainTex : null;
  petalMat.bumpScale = 1.2;
  petalMat.needsUpdate = true;
  applyGlow();
}
const baseLights = [];
scene.traverse((o) => { if (o.isLight && !o.isPointLight) baseLights.push([o, o.intensity]); });
function applyGlow() {
  const on = state.power;
  const room = ROOM_LIGHT[state.room] ?? 0.4;
  for (const [l, i] of baseLights) l.intensity = i * room;
  // the thin print glows in its own colour, a little warmer
  const tint = new THREE.Color(swatch()).lerp(WARM, 0.15);
  petalMat.emissive.copy(on ? tint : new THREE.Color(0)).multiplyScalar(on ? 0.1 + 0.3 * (1 - room) : 0);
  ledMat.emissive.copy(on ? WARM : new THREE.Color(0)).multiplyScalar(on ? 2.2 : 0);
  glowLight.intensity = on ? 900 : 0;
  glowLight.color.copy(tint);
  glowSprite.material.color.copy(on ? tint : new THREE.Color(0)).multiplyScalar(on ? 0.35 + 0.5 * (1 - room) : 0);
  markDirty();
}

// ---------------------------------------------------------------- UI
const label = (list, id) => list.find((c) => c.id === id)?.label ?? id;
function renderSummary() {
  const rows = [
    ["Colour", label(choices("color", COLOR_FALLBACK), state.color)],
    ["Finish", label(choices("finish", FINISH_FALLBACK), state.finish)],
    ["Pose", `${POSES.find(([id]) => id === state.pose)[1]}, preview`],
  ];
  if (catalogProduct?.price) rows.push(["Price", `$${(catalogProduct.price / 100).toFixed(2)} each`]);
  $("summary").replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; return [dt, dd]; }));
  stage.refreshInfo();
}
function fillOptions() {
  checkChoices();
  fillSelect($("color"), choices("color", COLOR_FALLBACK).map((c) => [c.id, c.label]), state.color);
  fillSelect($("finish"), choices("finish", FINISH_FALLBACK).map((c) => [c.id, c.label]), state.finish);
  $("qty").max = catalogProduct?.maxQty ?? 10;
}
function syncBend() {
  const fixed = state.pose === "straight" || state.pose === "ship";
  $("bend").disabled = fixed;
  $("bend-reason").hidden = !fixed;
  $("bend-reason").textContent = fixed ? (state.pose === "ship" ? "The shipping bend is a fixed 90 degrees." : "A straight stem has no bend.") : "";
  $("bend").value = Math.round(Number(state.bend) * 100);
  $("bend-out").textContent = `${Math.round(Number(state.bend) * 100)}%`;
}

$("color").onchange = () => { state.color = $("color").value; applyFlower(); writeHash(); renderSummary(); };
$("finish").onchange = () => { state.finish = $("finish").value; applyFlower(); writeHash(); renderSummary(); };
$("pose").onchange = () => { state.pose = $("pose").value; syncBend(); buildStem(); writeHash(); renderSummary(); refit(false); };
let bendFrame = 0;
$("bend").oninput = () => {
  state.bend = String($("bend").value / 100);
  $("bend-out").textContent = `${$("bend").value}%`;
  cancelAnimationFrame(bendFrame);
  bendFrame = requestAnimationFrame(() => { buildStem(); writeHash(); });
};
$("bend").addEventListener("change", () => refit(false));
$("clip-open").oninput = () => { state.clipOpen = $("clip-open").value / 100; $("clip-open-out").textContent = `${$("clip-open").value}%`; applyClipOpen(); };
$("power").onchange = () => { state.power = $("power").checked; applySwitch(); applyGlow(); };
$("room").onchange = () => { state.room = $("room").value; applyGlow(); };
setupShare($("share"), writeHash);

// cart: the Clip is on sale, so this adds the colour and finish from catalog.json
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const res = await fetch("/products/catalog.json", { cache: "no-cache" });
    const catalog = await res.json();
    catalogProduct = catalog.products.find((p) => p.slug === "glow-flora-clip") ?? null;
    fillOptions();
    applyFlower();
    renderSummary();
    writeHash();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "The Glow Flora Clip is coming soon. Orders are not open yet." : "The Glow Flora Clip is not on sale right now.";
      return;
    }
    $("add-cart").disabled = false;
    $("add-cart").textContent = catalogProduct.status === "preorder" ? "Pre-order" : "Add to cart";
    reason.textContent = "Your colour and finish go in the cart. You bend the stem yourself when it arrives.";
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      const max = catalogProduct.maxQty ?? 10;
      const n = Math.max(1, Math.min(max, parseInt($("qty").value, 10) || 1));
      $("qty").value = n;
      window.HyphiCart.add("glow-flora-clip", { color: state.color, finish: state.finish }, n);
      reason.textContent = n === 1 ? "Added 1 Clip to your cart." : `Added ${n} Clips to your cart.`;
      document.querySelector(".cart-btn")?.click();
    };
  } catch {
    reason.textContent = "Could not check if orders are open. Refresh to try again.";
  }
}

// ---------------------------------------------------------------- start
readHash();
checkChoices();
writeHash();
fillSelect($("pose"), POSES, state.pose);
fillSelect($("room"), ROOMS, state.room);
fillOptions();
syncBend();
renderSummary();
applyFlower();
applyClipOpen();
setMode(state.mode);
setupCart();
stage.start();
buildStem();
busy("Loading the case");
loadCase()
  .then(() => { applyExplode(); applySelection(); refit(); })
  .catch((err) => showError("The case did not load.", err, () => location.reload()))
  .finally(() => busy(""));
reduceMotion.addEventListener("change", markDirty);
