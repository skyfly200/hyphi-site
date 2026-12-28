// Hyphi Stem full-page 3D customizer.
// The case (front, back, switch cover and the inlaid logo) is Cover V2.blend (Drive, Hyphi folder, June 2026), baked to GLB in ./models.
// The flower, stem, light top, calyx, battery holder, coin cell and alligator clip are drawn here from the assembly steps,
// the photos and Skyler's notes (Dec 17). The holder is a stock black CR2032 holder with a slide switch and red and black leads.
// Units are mm, z up. The front of the light faces -y.
import * as THREE from "three";
import { createStepper } from "../shared/stepper.js";
import { $, reduceMotion, fillSelect, choiceEntries, priceOf, hashState, soldOut, clear, glowTexture, loadGlb, setupShare, createStage } from "../shared/stage.js";

// ---------------------------------------------------------------- layout
const CASE_Z = 20;              // centre of the round case, in the world
// Stem length, case to flower: 4 to 12 cm, the customer's choice. 12 cm is about today's length (Skyler: "11 or 12
// centimeters", Dec 23; it varies with where the lily is mounted and how far up the wires are twisted). Old links and
// saved designs, made before this choice, open at the default.
const STEM_MIN = 40, STEM_MAX = 120, STEM_STEP = 10, STEM_DEFAULT = 120;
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
// how far each pose bends when you click the stem through them, and the order the clicks go in
const POSE_BEND = { straight: 0, curve: 0.5, s: 0.55, droop: 0.6, ship: 1 };
const POSE_CYCLE = ["curve", "s", "droop", "straight", "ship"];
const nextPose = () => POSE_CYCLE[(POSE_CYCLE.indexOf(state.pose) + 1) % POSE_CYCLE.length];
const ROOMS = [["day", "Daylight"], ["dusk", "Dusk"], ["night", "Night"]];
const ROOM_LIGHT = { day: 1, dusk: 0.6, night: 0.15 };
// Light tops that fit inside the flower. Filaments are flexible strips with solder tabs; the effect LEDs are 5 mm through-hole parts.
const LIGHTS = [
  { id: "double", label: "Double-ended filament", color: 0xffb35c, kind: "Warm white, steady",
    what: "A flexible COB LED filament, about 40 mm long, with a solder tab at each end. It is curled into a loop in the heart of the flower and runs straight from the coin cell." },
  { id: "single", label: "Single-ended filament", color: 0xff9a3c, kind: "2200 K warm, steady",
    what: "A 25 mm flexible LED filament with both solder tabs at one end, so it can coil up from the stem with nothing to wire at its tip. It runs straight from the coin cell." },
  { id: "chase", label: "5 mm animated LED", color: 0xffc27a, kind: "Its LEDs light one after another", animated: true,
    what: "A 5 mm through-hole LED with several small LEDs inside, wired in series, that light one after another by themselves. The color and pattern drawn here are a guess." },
  { id: "rgb", label: "5 mm colour-cycling LED", color: 0xff3030, kind: "Slowly cycles through colours", animated: true,
    what: "A 5 mm through-hole RGB LED with a tiny chip inside that slowly fades through the colors by itself. No firmware on the light." },
  { id: "stamens", label: "Three glowing stamens", color: 0xffc98a, kind: "Three warm points, steady",
    what: "Three small LEDs, each in a droplet at the end of a thin, flexible tail, like the stamens of a lily. They run straight from the coin cell. The shape drawn here is a sketch." },
];
const TOPPER_FALLBACK = [{ id: "lily", label: "Folded lily" }];
// the same list as products/catalog.json, for before the catalog loads: body colour, then the logo and name (accent)
const CASE_FALLBACK = [
  { id: "white", label: "White", swatch: "#efebe2", accent: "#efebe2" },
  { id: "black-purple", label: "Black with purple logo", swatch: "#1c1c22", accent: "#b49cf2" },
  { id: "black-white", label: "Black with white logo", swatch: "#1c1c22", accent: "#efebe2" },
  { id: "gray-white", label: "Gray with white logo", swatch: "#8b8d92", accent: "#efebe2" },
];
const caseOf = () => choices("case", CASE_FALLBACK).find((c) => c.id === state.case) ?? CASE_FALLBACK[0];
const stemLen = () => Math.min(STEM_MAX, Math.max(STEM_MIN, Math.round(Number(state.len) / STEM_STEP) * STEM_STEP || STEM_DEFAULT));
const lightLabel = () => label(choices("light", LIGHTS), state.light);
const lightOf = () => LIGHTS.find((l) => l.id === state.light) ?? LIGHTS[0];

const PART_INFO = {
  flower: { name: "Flower", what: "A classic folded lily, 3D printed thin enough to fold and to glow. Each color passes a hinge crack test before it is sold. The petals are heat formed by hand.", explode: [0, 0, 70] },
  led: { name: "Light", what: LIGHTS[0].what, explode: [0, 0, 30] },
  calyx: { name: "Calyx", what: "For now, a second short piece of heat shrink that joins the stem to the base of the flower. Under it, hot glue covers the solder joints where the stem leads meet the light. A custom 3D printed calyx will replace it.", explode: [0, 0, 10] },
  stem: { name: "Stem heat shrink", what: "Black heat shrink over the stem core, from the case to the flower. Bend the stem to any pose and it stays there. It is bent about 90 degrees to ship, and you bend it back.", explode: [16, 0, 0] },
  front: { name: "Front cover", what: "The printed front of the case, about 28 mm across, with the Hyphi logo and name set into its face. The stem leaves through a hole in its top.", explode: [0, -26, 0] },
  back: { name: "Back cover", what: "Slides onto rails on the front cover. Spring arms with small nubs snap it shut.", explode: [0, 20, 0] },
  switch: { name: "Switch cover", what: "A printed cap that slots onto the battery holder's slide switch through the top of the case. Slide it to turn the flower on and off.", explode: [0, -6, 16] },
  holder: { name: "Battery holder and stem core", what: "A stock CR2032 holder with a slide switch built in and red and black leads. The leads come straight out of the top of the holder and twist around the aluminium wire from where it bends up into the stem. Along the case the wire runs bare, and its end is glued to the base of the holder. The holder sits inside the case and the switch cover slots onto its switch. The holder comes with its leads, so the leads and the aluminium wire twisted around them form the bare core of the stem, all one part.", explode: [0, -6, 0] },
  holderFlap: { name: "Holder flap", what: "The battery holder's lid. Two small tabs latch it shut; unlatch them and the flap opens on one side.", explode: [0, 0, 0] },
  contacts: { name: "Battery contacts", what: "Two thin metal arms inside the holder, one along the bottom and one on the side. The coin cell slides in between them.", explode: [0, 0, 0] },
  battery: { name: "Coin cell", what: "One CR2032 lithium coin cell in the holder powers the light. Runtime is still being measured.", explode: [0, 0, 0] },
  clip: { name: "Alligator clip", what: "The same steel alligator hair clip as the Hyphi Sprout, stuck across the back with 3M foam tape. It sits at an angle, pointing away from the stem and clear of the switch. Squeeze the end to open it.", explode: [0, 46, 0] },
  tape: { name: "3M foam tape", what: "A pad of 3M double-sided foam tape that holds the clip on the back cover.", explode: [0, 31, 0] },
};

// ---------------------------------------------------------------- state + URL
const state = {
  color: "white", finish: "textured", pose: "curve", bend: "0.35", light: "double", topper: "lily", case: "white", len: String(STEM_DEFAULT), mode: "customize",
  power: true, room: "dusk", clipOpen: 0,
  explode: 0, xray: false, labels: true, selected: null,
};
// The link and the saved design hold the product: colour, finish, light and flower top. The stem pose is only a preview, so it
// stays out of both. Links are short ("#d=1.white.textured.d&m=c"); old long links, with or without a pose, still open.
const hash = hashState(state, { color: "color", finish: "finish", light: "light", topper: "topper", case: "case", len: "len", mode: "mode" }, "glow-flora-clip");
hash.useCompact({ light: { map: { double: "d", single: "s", chase: "c", rgb: "r" } }, topper: { default: "lily" },
  case: { default: "white", map: { white: "w", "black-purple": "bp", "black-white": "bw", "gray-white": "gw" } }, len: { default: String(STEM_DEFAULT) } });
let catalogProduct = null;
const choices = (id, fallback) => catalogProduct?.options?.find((x) => x.id === id)?.choices ?? fallback;
function readHash() {
  hash.read();
  // an old long link can still carry a pose and bend: show them, but they are not saved again
  const old = hash.legacy();
  if (old.has("pose")) state.pose = old.get("pose");
  if (old.has("bend")) state.bend = old.get("bend");
  if (!POSE_IDS.includes(state.pose)) state.pose = "curve";
  const b = Number(state.bend); state.bend = String(Number.isFinite(b) ? Math.min(1, Math.max(0, b)) : 0.35);
}
/**
 * Change what the shop doesn't sell to its first choice. Options are only checked once the catalog is here: a link or a
 * saved design may hold a choice newer than the lists in this file. Returns true when something changed.
 */
function checkChoices() {
  let fixed = false;
  const fix = (key, value) => { if (state[key] !== value) { state[key] = value; fixed = true; } };
  fix("len", String(stemLen()));
  for (const o of catalogProduct?.options ?? []) {
    if (!(o.id in state) || o.choices.some((c) => c.id === state[o.id] && !c.soon)) continue;
    fix(o.id, (o.choices.find((c) => c.default && !c.soon) ?? o.choices.find((c) => !c.soon) ?? o.choices[0]).id);
  }
  return fixed;
}
const writeHash = hash.write;

// ---------------------------------------------------------------- materials (one per part, so a picked part can stand out)
const caseMat = new THREE.MeshStandardMaterial({ color: 0x44444e, roughness: 0.55 });
const backMat = caseMat.clone();
const inlayMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.5 });
const switchMat = new THREE.MeshStandardMaterial({ color: 0x2a2a31, roughness: 0.55 });
const contactMat = new THREE.MeshStandardMaterial({ color: 0xc8895a, roughness: 0.32, metalness: 0.9 });
const cellMat = new THREE.MeshStandardMaterial({ color: 0xd9dbe0, roughness: 0.22, metalness: 0.95 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.3, metalness: 0.9 });
const tapeMat = new THREE.MeshStandardMaterial({ color: 0xd8d4ca, roughness: 0.95 });
const holderMat = new THREE.MeshStandardMaterial({ color: 0x141417, roughness: 0.6 });
const flapMat = holderMat.clone();
const nubMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.5 });
const redMat = new THREE.MeshStandardMaterial({ color: 0xc4231f, roughness: 0.5 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.5 });
const alMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.35, metalness: 0.85 });
const glueMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.3, transparent: true, opacity: 0.85 });
const stemMat = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.45 });
const calyxMat = stemMat.clone();
const ledMat = new THREE.MeshStandardMaterial({ color: 0xf1d37a, roughness: 0.5, emissive: 0x000000 });
const epoxyMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.25, transparent: true, opacity: 0.45, emissive: 0x000000 });
const dieMats = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ color: 0xfff2d6, roughness: 0.4, emissive: 0x000000 }));
const ledGlueMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.25, transparent: true, opacity: 0.6 });
const tabMat = new THREE.MeshStandardMaterial({ color: 0xc59a52, roughness: 0.35, metalness: 0.8 });
const legMat = new THREE.MeshStandardMaterial({ color: 0xc8cbd0, roughness: 0.35, metalness: 0.85 });
// the wires inside the stem: their own materials, so they stand out with the stem and not with the holder
const stemAlMat = alMat.clone();
const stemRedMat = redMat.clone();
const stemBlackMat = blackMat.clone();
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

// Take it apart in steps, like the Planter: each step moves the parts it takes off and shows only their labels.
// Parts stay where they were moved, so the last step is the whole exploded view. The holder and stem core stay put.
const STEPS = [
  { title: "Put together", text: "The Stem as it ships, ready to bend. Press Take it apart to watch it come apart, one part at a time.", parts: [], tags: ["flower", "clip"] },
  { title: "Cut off the calyx", text: "For now the calyx is a second piece of heat shrink over the joint between the stem and the flower. Under it, hot glue covers the solder joints. A custom 3D printed calyx will replace it.", parts: ["calyx"], elevation: 20 },
  { title: "Pull the flower off the light", text: "The folded flower lifts off the light top. The light's legs are soldered to the red and black leads at the top of the stem.", parts: ["flower", "led"], elevation: 20 },
  { title: "Slide off the stem heat shrink", text: "Under the black heat shrink is the stem core: the battery holder's own red and black leads, twisted around the aluminium wire.", parts: ["stem"], tags: ["stem", "holder"], focus: ["stem"], elevation: 18 },
  { title: "Peel the clip off the back", text: "The alligator clip is stuck to the back cover with a pad of 3M foam tape.", parts: ["clip", "tape"], elevation: 26 },
  { title: "Slide off the back cover", text: "It slides off the rails on the front cover. Spring arms with small nubs hold it shut.", parts: ["back"], elevation: 26 },
  { title: "Take off the front cover and the switch cover", text: "The stem leaves through the hole in the top of the front cover. The switch cover slots onto the holder's slide switch.", parts: ["front", "switch"], elevation: 26 },
  { title: "Open the battery holder", text: "Unlatch the two small tabs at the round end, and the flap folds back on its hinge toward the wires.", parts: ["holderFlap"], elevation: 34, azimuth: 62 },
  { title: "Slide out the coin cell", text: "The coin cell tips up at the round end and slides out from under the side spring. The strip on the floor touches its minus side.", parts: ["battery"], tags: ["battery", "contacts"], elevation: 34 },
];
const LAST = STEPS.length - 1;
const STEP_OF = {};
STEPS.forEach((st, k) => st.parts.forEach((id) => (STEP_OF[id] = k)));
/** where a part is at take-apart position t (the range's step number / 100): it moves out at its own step and stays */
function explodeAt(id, t) {
  const k = STEP_OF[id];
  if (k == null) return { offset: [0, 0, 0], visible: true };
  const out = Math.min(1, Math.max(0, t * 100 - (k - 1)));
  return { offset: PART_INFO[id].explode.map((v) => v * out), visible: true };
}
const showTag = (id) => { const st = STEPS[Math.round(state.explode * 100)] ?? STEPS[0]; return (st.tags ?? st.parts).includes(id); };

const stage = createStage({
  partInfo: PART_INFO,
  explodeAt,
  showTag,
  state,
  floor: [160, 120, -0.2],
  cameraStart: new THREE.Vector3(170, -330, 210),
  xrayMaterials: () => [caseMat, backMat, inlayMat, stemMat, calyxMat],
  // work the clip and the switch on the model: hover shows what a click does, a click or tap does it
  hotspots: {
    clip: { hint: () => (state.clipOpen > 0.5 ? "Click to close the clip" : "Click to open the clip"), run: () => toggleClip() },
    // the flower and the case work the switch too: the switch itself is only 10 mm wide
    switch: { also: ["flower", "led", "front", "back"], hint: () => (state.power ? "Click to switch the light off" : "Click to switch the light on"), run: () => { state.power = !state.power; applySwitch(); applyGlow(); stage.refreshInfo(); } },
    // the stem: each click bends it to the next pose (a preview; the pose is not part of the order)
    stem: { also: ["calyx"], hint: () => `Click to bend the stem: ${POSES.find(([id]) => id === nextPose())[1].toLowerCase()}`, run: () => { state.pose = nextPose(); state.bend = String(POSE_BEND[state.pose]); buildStem(); refit(false); } },
  },
  animated: () => state.power && !!lightOf().animated && !reduceMotion.matches,
  tick: (t) => paintGlow(t),
  saveState: () => writeHash(),
  describe: () => {
    const room = ROOMS.find(([id]) => id === state.room)?.[1] ?? state.room;
    return {
      status: `Light ${state.power ? "on" : "off"}`, on: state.power,
      customize: `${label(choices("color", COLOR_FALLBACK), state.color)} · ${label(choices("finish", FINISH_FALLBACK), state.finish)} · ${lightLabel()}`,
      control: `${state.power ? "On" : "Off"} · ${room}`,
      order: catalogProduct?.price ? priceEach() : undefined,
    };
  },
});
const { scene, parts, busy, showError, applyExplode, applySelection, setMode, refit, markDirty } = stage;
const PART_MATS = { flower: [petalMat], led: [ledMat, epoxyMat, ...dieMats, tabMat, legMat, ledGlueMat], calyx: [calyxMat], stem: [stemMat], front: [caseMat, inlayMat], back: [backMat], switch: [switchMat], holder: [holderMat, nubMat, redMat, blackMat, alMat, glueMat, stemAlMat, stemRedMat, stemBlackMat], holderFlap: [flapMat], contacts: [contactMat], battery: [cellMat], clip: [steelMat], tape: [tapeMat] };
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
  holderNub.position.x = switchSlide.position.x;
  markDirty();
}

// ---------------------------------------------------------------- battery holder, leads and coin cell
// The red and black leads are wound around the 0.9 mm aluminium wire: close turns with a little of the wire showing between them.
const LEAD_R = 0.34, LEAD_COIL = 0.45 + LEAD_R * 0.92, LEAD_PITCH = 2.4;
// Points on a helix of radius r around part of a curve (u0..u1), one turn every `pitch` mm.
function twistPoints(curve, u0, u1, r, phase, pitch) {
  const len = curve.getLength() * (u1 - u0);
  const n = Math.max(8, Math.ceil(len / pitch * 12));
  const up = new THREE.Vector3(0, 0, 1), side = new THREE.Vector3(1, 0, 0);
  const pts = [];
  let normal = null;
  for (let i = 0; i <= n; i++) {
    const u = Math.min(1, u0 + (u1 - u0) * (i / n));
    const p = curve.getPointAt(u), t = curve.getTangentAt(u).normalize();
    // carry the normal along the curve so the twist does not flip
    if (!normal) normal = new THREE.Vector3().crossVectors(t, Math.abs(t.z) < 0.9 ? up : side).normalize();
    else normal.sub(t.clone().multiplyScalar(normal.dot(t))).normalize();
    const bin = new THREE.Vector3().crossVectors(t, normal);
    const a = phase + (len * i / n / pitch) * Math.PI * 2;
    pts.push(p.add(normal.clone().multiplyScalar(Math.cos(a) * r)).add(bin.multiplyScalar(Math.sin(a) * r)));
  }
  return pts;
}
// Drawn in Cover V2's CAD frame. The holder fills the inside of the case: round at the bottom, square at the top,
// where its slide switch pokes up into the switch channel. The switch cover's slot (x 3..5, z 2.5..4.5) takes the nub.
const holderNub = new THREE.Group();
// What the photos of the holder will settle: which side the flap hinges on, and where its two tabs are (placeholders).
const HOLDER = { hingeY: 7, tabAngles: [-128, -52] };
const holderFlapPivot = new THREE.Group();
const cellPivot = new THREE.Group();     // turns about CAD x at the hinge: the flap folds back toward the wires
{
  const cs = coverSpace();
  const R = 11.6, TOP = 18.2, Z0 = 0.9, H = 5.8;
  const outline = new THREE.Shape();
  outline.moveTo(-R, TOP);
  outline.lineTo(-R, 0);
  outline.absarc(0, 0, R, Math.PI, 2 * Math.PI, false);
  outline.lineTo(R, TOP);
  outline.lineTo(-R, TOP);
  // Modelled from Skyler's photos of the holder (Dec 24), sized to the room the case was built around (23.2 x 29.8 x
  // 5.8 mm; the photos suggest a little longer, 1.34 to 1, but carry no scale). Seen from the lid with the wires up:
  // wires at the left corner, switch right of centre. The lid faces CAD +z. The base holds the cell pocket and has two
  // screws near the straight end. The lid's straight end is fixed (ON / OFF); its round part is a flap on a living
  // hinge (two grooves straight across), held by two tabs at the round end with a fingernail gap between them.
  // Inside: a copper side spring on the left wall and an L-shaped strip on the pocket floor (negative, under the cell).
  const SEAM = Z0 + 3.4, LID = Z0 + H, PLATE = 0.8, WALL = 0.8;
  const ext = (shape, depth) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 });
  const dShape = (r, top, y0 = 0) => {            // the D outline, or the part of it below y0 when y0 is given as a cut
    const sh = new THREE.Shape();
    sh.moveTo(-r, top); sh.lineTo(-r, 0); sh.absarc(0, 0, r, Math.PI, 2 * Math.PI, false); sh.lineTo(r, top); sh.lineTo(-r, top);
    return sh;
  };
  const ring = (top) => { const sh = dShape(R, top); const h = new THREE.Path(); const r = R - WALL, t = top - WALL;
    h.moveTo(-r, t); h.lineTo(-r, 0); h.absarc(0, 0, r, Math.PI, 2 * Math.PI, false); h.lineTo(r, t); h.lineTo(-r, t); sh.holes = [h]; return sh; };
  // base: floor and walls up to the seam
  const floor = new THREE.Mesh(ext(dShape(R, TOP), PLATE), holderMat);
  floor.position.z = Z0;
  const baseWalls = new THREE.Mesh(ext(ring(TOP), SEAM - Z0 - PLATE), holderMat);
  baseWalls.position.z = Z0 + PLATE;
  cs.add(floor, baseWalls);
  // the rectangular cutout in the right wall at the pocket, and the two screws in the base
  const cut = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 1.6), new THREE.MeshBasicMaterial({ color: 0x050506 }));
  cut.position.set(R + 0.02, -1, SEAM - 1);
  cs.add(cut);
  for (const x of [-8.4, 8.4]) {
    const sc = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 20), contactMat.clone());
    sc.material.color.set(0xd6d8dc);
    sc.rotation.x = Math.PI / 2;
    sc.position.set(x, 15.6, Z0 - 0.1);
    cs.add(sc);
  }
  // lid: the fixed straight end, from the hinge to the top
  const fixed = new THREE.Shape();
  fixed.moveTo(-R, HOLDER.hingeY); fixed.lineTo(R, HOLDER.hingeY); fixed.lineTo(R, TOP); fixed.lineTo(-R, TOP); fixed.lineTo(-R, HOLDER.hingeY);
  const fixedLid = new THREE.Mesh(ext(fixed, LID - SEAM), holderMat);
  fixedLid.position.z = SEAM;
  cs.add(fixedLid);
  // the switch lever's metal frame in the straight end
  const frame = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 2.6), contactMat);
  frame.position.set(4, TOP + 0.1, SEAM);
  cs.add(frame);
  // the flap: the round part of the lid, a top plate and a rim down to the seam, on a pivot at the hinge
  const flapCs = coverSpace();
  holderFlapPivot.position.set(0, HOLDER.hingeY, LID);
  flapCs.add(holderFlapPivot);
  const flapOutline = dShape(R, HOLDER.hingeY);
  const flapTop = new THREE.Mesh(ext(flapOutline, PLATE), flapMat);
  flapTop.position.set(0, -HOLDER.hingeY, -PLATE);
  const rimShape = ring(HOLDER.hingeY);
  const flapRim = new THREE.Mesh(ext(rimShape, LID - SEAM - PLATE), flapMat);
  flapRim.position.set(0, -HOLDER.hingeY, -(LID - SEAM));
  holderFlapPivot.add(flapTop, flapRim);
  // the two hinge grooves, just on the fixed side of the fold
  for (const dy of [0.5, 1.4]) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(2 * R - 0.4, 0.35, 0.1), new THREE.MeshBasicMaterial({ color: 0x050506 }));
    g.position.set(0, HOLDER.hingeY + dy, LID + 0.02);
    cs.add(g);
  }
  // the two latch tabs at the round end, left and right of the fingernail gap; each springs out as the flap opens
  for (const a of HOLDER.tabAngles) {
    const tab = new THREE.Group();
    const ang = THREE.MathUtils.degToRad(a);
    tab.position.set(Math.cos(ang) * R, Math.sin(ang) * R - HOLDER.hingeY, -(LID - SEAM));
    tab.rotation.z = ang + Math.PI / 2;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 2.4), flapMat);
    plate.position.set(0, 0.3, -0.9);
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.62, 0.8), new THREE.MeshBasicMaterial({ color: 0x050506 }));
    win.position.set(0, 0.3, -1.2);
    tab.add(plate, win);
    tab.userData.tab = true;
    holderFlapPivot.add(tab);
  }
  parts.holderFlap.group.add(flapCs);
  parts.holderFlap.anchor.set(0, 18, CASE_Z + 8);
  parts.holderFlap.ready = true;
  // contacts, copper
  const conCs = coverSpace();
  const strip = (pts, w, t = 0.25) => {
    const c = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(c, 40, 1, 4, false);
    const m = new THREE.Mesh(g, contactMat);
    m.scale.set(1, 1, 1);
    const pos = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {      // flatten the tube into a strip w wide (in z) and t thick
      const u = Math.floor(i / 5) / 40, ctr = c.getPointAt(Math.min(1, u));
      v.fromBufferAttribute(pos, i).sub(ctr);
      pos.setXYZ(i, ctr.x + v.x * t, ctr.y + v.y * t, ctr.z + v.z * w);
    }
    g.computeVertexNormals();
    return m;
  };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // side spring along the left wall, bent in with a rounded tip against the cell's edge
  conCs.add(strip([V3(-R + WALL + 0.2, 9, 3.6), V3(-R + WALL + 0.2, 4, 3.6), V3(-R + WALL + 0.5, -1, 3.6), V3(-10.1, -4, 3.6), V3(-9.6, -6, 3.6)], 1.2));
  // L-shaped strip on the pocket floor, with a curved finger rising under the middle of the cell
  conCs.add(strip([V3(3.2, 9, Z0 + PLATE + 0.15), V3(3.2, 2, Z0 + PLATE + 0.15), V3(3, -2.4, Z0 + PLATE + 0.15), V3(0.5, -3.2, Z0 + PLATE + 0.4), V3(-2.6, -2.6, Z0 + PLATE + 0.6)], 1.2));
  parts.contacts.group.add(conCs);
  parts.contacts.anchor.set(-13, 3.5, CASE_Z - 2);
  parts.contacts.ready = true;
  // switch housing on top of the holder, and its sliding nub
  const housing = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 4), holderMat);
  housing.position.set(3.5, TOP + 0.5, 3.5);
  cs.add(housing);
  const nub = new THREE.Mesh(new THREE.BoxGeometry(1.9, 3.6, 1.9), nubMat);
  nub.position.set(4, TOP + 2.3, 3.5);
  holderNub.add(nub);
  cs.add(holderNub);
  // The aluminium wire comes down the stem, bends over the top left corner of the holder (beside the switch housing)
  // and runs down the wire channel on the left side, where its end is glued to the base of the holder.
  // The red and black leads come straight up out of the top of the holder beside the wire's bend. From the bend they
  // twist around the wire up into the stem; along the case the wire runs bare.
  const tube = (pts, r, mat, n = 64) => new THREE.Mesh(new THREE.TubeGeometry(pts instanceof THREE.Curve ? pts : new THREE.CatmullRomCurve3(pts), n, r, 8, false), mat);
  const wire = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-12.4, 10.6, 3.6), new THREE.Vector3(-12.45, 13, 3.6), new THREE.Vector3(-12.45, 17.6, 3.6),
    new THREE.Vector3(-12.2, 18.75, 3.6), new THREE.Vector3(-11.3, 19.15, 3.6), new THREE.Vector3(-9.3, 19.2, 3.6),
    new THREE.Vector3(-8.3, 19.7, 3.6), new THREE.Vector3(-8, 20.8, 3.5), new THREE.Vector3(-8, 22.6, 3.5),
  ], false, "centripetal");
  cs.add(tube(wire, 0.45, alMat, 96));
  let uBend = 0.5;
  while (uBend < 1 && wire.getPointAt(uBend).y < 19.75) uBend += 0.005;
  const leadIn = (dx) => [new THREE.Vector3(-7.2 + dx, TOP + 0.3, 3.5), new THREE.Vector3(-7.25 + dx, 19.1, 3.5)];
  for (const [mat, phase, dx] of [[redMat, 0, 0.5], [blackMat, Math.PI, -0.3]]) {
    const pts = leadIn(dx).concat(twistPoints(wire, uBend, 1, LEAD_COIL, phase, LEAD_PITCH));
    cs.add(tube(new THREE.CatmullRomCurve3(pts), LEAD_R, mat, pts.length * 2));
  }
  const glue = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), glueMat);
  glue.scale.set(0.9, 1.6, 1.1);
  glue.position.set(-12.3, 11.6, 3.6);
  cs.add(glue);
  parts.holder.group.add(cs);
  parts.holder.ready = true;
}
// coin cell, in the holder
{
  const cs = coverSpace();
  const cell = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 3.2, 64), cellMat);
  cell.rotation.x = Math.PI / 2;        // cylinder axis to CAD z
  // it tips about its edge at the straight end, then slides out toward the round end
  cellPivot.position.set(0, 10, 2.2);
  cell.position.set(0, -10, 1.6);
  cellPivot.add(cell);
  cs.add(cellPivot);
  parts.battery.group.add(cs);
  parts.battery.ready = true;
}
parts.front.anchor.set(-9, -1, CASE_Z - 7);
parts.back.anchor.set(12, BACK_Y, CASE_Z - 9);
parts.switch.anchor.set(-4, 3.5, CASE_Z + 25);
parts.holder.anchor.set(-11, 3.5, CASE_Z + 4);
parts.battery.anchor.set(4, 13, CASE_Z - 17);

// ---------------------------------------------------------------- alligator clip on the back cover
// the Hyphi Sprout's alligator hair clip, on a 3M foam tape pad across the back. It is turned 45 degrees so its jaws
// point down and away from the stem (which leaves the top right, seen from the front) and its lever stays off the switch.
const clipJaw = new THREE.Group();
{
  const mount = new THREE.Group();
  // raised so the lever end just clears the top corner on the stem side, where a finger can reach it
  mount.position.set(0, 0, CASE_Z + 9.4);
  mount.rotation.y = Math.PI / 4;          // local +z (lever) to the upper right as seen from the front
  parts.clip.group.add(mount);
  const TAPE = 1.1;
  const Y0 = BACK_Y + TAPE;
  const HINGE = new THREE.Vector3(0, Y0 + 3, 6);
  const JAW = 30, LEVER = 14, W = 6;
  const bar = (from, to, w = W, t = 0.6) => {
    const v = new THREE.Vector3().subVectors(to, from);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, t, v.length()), steelMat);
    m.position.copy(from).addScaledVector(v, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.normalize());
    return m;
  };
  // foam tape pad under the fixed jaw, on the case only: its own part, so it lifts off the clip when taken apart
  const tapeMount = new THREE.Group();
  tapeMount.position.copy(mount.position);
  tapeMount.rotation.copy(mount.rotation);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(W + 2, TAPE, 24), tapeMat);
  tape.position.set(0, BACK_Y + TAPE / 2, -2);
  tapeMount.add(tape);
  parts.tape.group.add(tapeMount);
  parts.tape.anchor.set(-4, BACK_Y + TAPE, CASE_Z + 2);
  parts.tape.ready = true;
  // fixed jaw on the tape
  mount.add(bar(new THREE.Vector3(0, Y0 + 0.3, HINGE.z - JAW), new THREE.Vector3(0, Y0 + 0.3, HINGE.z + LEVER)));
  for (let i = 0; i < 8; i++) for (const sx of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1, 0.8), steelMat);
    tooth.position.set(sx * 2.6, Y0 + 1, HINGE.z - JAW + 1 + i * 1.6);
    mount.add(tooth);
  }
  // hinge: rivet and spring
  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, W + 2, 16), steelMat);
  rivet.rotation.z = Math.PI / 2;
  rivet.position.copy(HINGE);
  mount.add(rivet);
  for (const sx of [-1.8, 1.8]) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.35, 8, 24), steelMat);
    coil.rotation.y = Math.PI / 2;
    coil.position.copy(HINGE).add(new THREE.Vector3(sx, 0, 0));
    mount.add(coil);
  }
  for (const sx of [-W / 2, W / 2]) mount.add(bar(new THREE.Vector3(sx, Y0 + 0.6, HINGE.z), new THREE.Vector3(sx, HINGE.y, HINGE.z), 0.6, 1.6));
  // moving jaw: tip down to the teeth, lever up and away from the case
  clipJaw.position.copy(HINGE);
  const O = new THREE.Vector3();
  clipJaw.add(bar(O, new THREE.Vector3(0, -2.1, -JAW)));
  clipJaw.add(bar(O, new THREE.Vector3(0, 3.2, LEVER)));
  for (let i = 0; i < 8; i++) for (const sx of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.8), steelMat);
    tooth.position.set(sx * 2.6, -2.2 + (i * 1.6 / JAW) * 2.1, -JAW + 0.5 + i * 1.6);
    clipJaw.add(tooth);
  }
  mount.add(clipJaw);
  // label point: the lever end, upper right of the back
  parts.clip.anchor.set(14, Y0 + 9, CASE_Z + 23.5);
  parts.clip.ready = true;
}
function applyClipOpen() {
  clipJaw.rotation.x = state.clipOpen * 0.42;
  markDirty();
}
let clipAnim = 0;
/** open the clip all the way, or close it, as a hand would */
function toggleClip() {
  const from = state.clipOpen, to = from > 0.5 ? 0 : 1, t0 = performance.now(), dur = reduceMotion.matches ? 0 : 380;
  cancelAnimationFrame(clipAnim);
  const run = (now) => {
    const u = dur ? Math.min(1, (now - t0) / dur) : 1;
    state.clipOpen = from + (to - from) * (1 - (1 - u) ** 3);
    applyClipOpen();
    if (u < 1) clipAnim = requestAnimationFrame(run);
  };
  run(t0);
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
  const g = new THREE.LatheGeometry(pts, 32);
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
// The light top in the heart of the flower. It is rebuilt when the light type changes.
const ledGroup = new THREE.Group();
const lightBody = new THREE.Group();
ledGroup.add(lightBody);
parts.led.group.add(ledGroup);
const strip = (pts, w = 1, t = 0.45) => {
  // a flat flexible filament strip, about 2 mm wide: a tube squashed thin in the plane it is curled in
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 1, 10, false);
  const pos = g.attributes.position, c = new THREE.CatmullRomCurve3(pts);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const seg = Math.floor(i / 11), u = seg / 160;
    const centre = c.getPointAt(Math.min(1, u));
    v.fromBufferAttribute(pos, i).sub(centre);
    // squash the offset in y (strip thickness) and keep x/z (width)
    const flat = new THREE.Vector3(v.x * t, v.y * w, v.z * t);   // thin across the loop, wide out of its plane
    pos.setXYZ(i, centre.x + flat.x, centre.y + flat.y, centre.z + flat.z);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, ledMat);
};
// a lumpy blob of hot glue over the solder joints where the stem leads meet the light
const hotGlue = (z, r) => {
  const g = new THREE.SphereGeometry(r, 40, 28);
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 1 + 0.05 * Math.sin(v.x * 1.3 + v.z * 1.7) + 0.04 * Math.cos(v.y * 1.9 + v.z);
    pos.setXYZ(i, v.x * k * 1.05, v.y * k * 1.05, v.z * k * (v.z > 0 ? 0.7 : 0.9));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, ledGlueMat);
  m.position.z = z;
  m.userData.joint = true;
  return m;
};
const tab = (x, z, w = 1.6) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, 1.8), tabMat); m.position.set(x, 0, z); return m; };
const legs = (xs, z0, z1, r = 0.22, mat = legMat) => xs.map((x) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, 6), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, 0, (z0 + z1) / 2);
  return m;
});
// Solder joints and hot glue only exist on the assembled light: taken apart, each part shows on its own.
let joints = [];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
let holderPose = -1;
/** the battery holder's last two steps: tabs spring free and the flap folds back, then the cell tips up and slides out */
function applyHolder() {
  const t = state.explode * 100;
  if (t === holderPose) return;
  holderPose = t;
  const kFlap = STEP_OF.holderFlap, kCell = STEP_OF.battery;
  const p = clamp01(t - (kFlap - 1)), q = clamp01(t - (kCell - 1));
  const spring = p < 0.25 ? Math.sin((p / 0.25) * Math.PI / 2) : 1 - 0.6 * clamp01((p - 0.25) / 0.3);
  for (const c of holderFlapPivot.children) if (c.userData.tab) c.rotation.x = 0.4 * spring;
  holderFlapPivot.rotation.x = -2.0 * ease(clamp01((p - 0.2) / 0.8));
  cellPivot.rotation.x = -0.45 * ease(clamp01(q / 0.4));
  const slide = ease(clamp01((q - 0.4) / 0.6));
  cellPivot.position.set(0, 10 - 16 * slide, 2.2 + 9 * slide);
  // this runs just before the frame is drawn, after the scene's matrices were updated, so update these two now
  holderFlapPivot.updateMatrixWorld(true);
  cellPivot.updateMatrixWorld(true);
}
scene.onBeforeRender = () => { const together = state.explode * 100 < 1.05; for (const m of joints) m.visible = together; applyHolder(); };
function buildLight() {
  for (const c of [...lightBody.children]) { c.geometry?.dispose(); lightBody.remove(c); }
  const L = lightOf();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  if (L.id === "double") {
    // about 40 mm, bent into a loop: one tab at each end, both soldered at the base
    lightBody.add(strip([V(-1.4, 0, 4.6), V(-3.6, 0, 7.5), V(-3.6, 0, 11.6), V(-1.6, 0, 14), V(1.6, 0, 14), V(3.6, 0, 11.6), V(3.6, 0, 7.5), V(1.4, 0, 4.6)]));
    lightBody.add(tab(-1.4, 3.9), tab(1.4, 3.9), ...legs([-1.2, 1.2], 0, 3.2, 0.25, stemRedMat));
    lightBody.children.at(-1).material = stemBlackMat;
    lightBody.children.at(-1).userData.joint = lightBody.children.at(-2).userData.joint = true;
    lightBody.add(hotGlue(2.6, 2.6));
  } else if (L.id === "single") {
    // 25 mm, both tabs at the bottom end: it coils up from the stem with a free tip
    const pts = [];
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 3; pts.push(V(Math.sin(a) * 2.6, Math.cos(a) * 2.6 - 2.6, 4.6 + i / 40 * 10)); }
    pts[0] = V(0, 0, 4.4);
    lightBody.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.55, 10, false), ledMat));
    lightBody.add(tab(0, 3.7, 2.2), ...legs([-0.6, 0.6], 0, 3, 0.22, stemRedMat));
    lightBody.children.at(-1).material = stemBlackMat;
    lightBody.children.at(-1).userData.joint = lightBody.children.at(-2).userData.joint = true;
    lightBody.add(hotGlue(2.5, 2.2));
  } else if (L.id === "stamens") {
    // three droplets on thin tails that lean out from the middle
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 6 + (i * 2 * Math.PI) / 3, at = (r, z) => V(Math.cos(a) * r, Math.sin(a) * r, z);
      lightBody.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.5, 3.6), at(0.9, 8), at(2.2, 13), at(4.2, 17)]), 40, 0.22, 8, false), tabMat));
      const drop = new THREE.Mesh(new THREE.SphereGeometry(1.05, 20, 14), ledMat);
      drop.scale.set(1, 1, 1.5); drop.position.copy(at(4.3, 17.6));
      lightBody.add(drop);
    }
    lightBody.add(...legs([-0.6, 0.6], 0, 3, 0.22, stemRedMat));
    lightBody.children.at(-1).material = stemBlackMat;
    lightBody.children.at(-1).userData.joint = lightBody.children.at(-2).userData.joint = true;
    lightBody.add(hotGlue(2.5, 2.2));
  } else {
    // 5 mm through-hole package: flange, body, dome; legs down into the calyx
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 1, 28), epoxyMat);
    flange.rotation.x = Math.PI / 2; flange.position.z = 5;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 5.6, 28, 1, true), epoxyMat);
    body.rotation.x = Math.PI / 2; body.position.z = 8.3;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), epoxyMat);
    dome.rotation.x = Math.PI / 2; dome.position.z = 11.1;
    lightBody.add(flange, body, dome, ...legs([-1.27, 1.27], 0, 6.5), hotGlue(2.4, 2.6));
    // the tiny chips inside the dome: three for the animated LED, one for the colour cycler
    const n = L.id === "chase" ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.4), dieMats[i]);
      d.position.set(n === 1 ? 0 : (i - 1) * 1.1, 0, n === 1 ? 7.6 : 7.2 + i * 1.3);
      lightBody.add(d);
    }
  }
  joints = lightBody.children.filter((m) => m.userData.joint);
  PART_INFO.led.what = L.what;
  const card = document.querySelector('#parts [data-part="led"] .what');
  if (card) card.textContent = L.what;
  markDirty();
}
const glowLight = new THREE.PointLight(0xffb35c, 0, 140, 1.6);
glowLight.position.set(0, 0, 9);
ledGroup.add(glowLight);
const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
glowSprite.position.set(0, 0, 10);
glowSprite.scale.setScalar(46);
ledGroup.add(glowSprite);
// The calyx is, for now, a second short piece of heat shrink, shrunk over the two solder joints and the base of the flower. Shrunk, it
// hugs what is under it: tight on the 3 mm stem, a soft swell over the joints, then up round the flower's point.
// It bends with the stem under it: each ring sits square on the stem's curve (bendCalyx).
const calyxMesh = (() => {
  const prof = [[STEM_R + 0.06, -13], [STEM_R + 0.16, -12.8], [STEM_R + 0.18, -10.5], [1.88, -8], [2.02, -6.2], [1.96, -4.4], [2.0, -2.6],
    [2.12, -1.2], [2.24, 0.0], [2.27, 0.5], [2.2, 0.7]];   // the top edge ends just inside the flower's point
  // rings every half millimetre, so a bend stays smooth
  for (let i = prof.length - 1; i > 0; i--) {
    const [[r0, z0], [r1, z1]] = [prof[i - 1], prof[i]], n = Math.ceil((z1 - z0) / 0.5);
    prof.splice(i, 0, ...Array.from({ length: n - 1 }, (_, k) => [r0 + ((r1 - r0) * (k + 1)) / n, z0 + ((z1 - z0) * (k + 1)) / n]));
  }
  const g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), 32);
  g.rotateX(Math.PI / 2);
  return new THREE.Mesh(g, calyxMat);
})();
// To swap in the printed calyx later: load its GLB here in place of calyxMesh (same origin: the tip of the stem, +z up the flower).
parts.calyx.group.add(calyxMesh);
const calyxRest = { position: calyxMesh.geometry.attributes.position.clone(), normal: calyxMesh.geometry.attributes.normal.clone() };
const Z_UP = new THREE.Vector3(0, 0, 1);
/** lay the calyx along the last 13 mm of the stem; above the tip it goes straight on, up the flower's point */
function bendCalyx(curve) {
  const { position, normal } = calyxMesh.geometry.attributes, length = curve.getLength();
  const v = new THREE.Vector3(), at = new THREE.Vector3(), q = new THREE.Quaternion(), rings = new Map();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(calyxRest.position, i);
    const z = v.z, key = z.toFixed(4);
    if (!rings.has(key)) {
      const u = Math.min(1, 1 + z / length), dir = curve.getTangentAt(u).normalize();
      at.copy(curve.getPointAt(u)).addScaledVector(dir, Math.max(0, z));
      rings.set(key, [at.clone(), q.setFromUnitVectors(Z_UP, dir).clone()]);
    }
    const [centre, turn] = rings.get(key);
    v.z = 0;
    v.applyQuaternion(turn).add(centre);
    position.setXYZ(i, v.x, v.y, v.z);
    v.fromBufferAttribute(calyxRest.normal, i).applyQuaternion(turn);
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  position.needsUpdate = normal.needsUpdate = true;
  calyxMesh.geometry.computeBoundingBox();
  calyxMesh.geometry.computeBoundingSphere();
}

// ---------------------------------------------------------------- the posable stem
// Each pose is the stem's angle from vertical along its length (s from 0 at the case to 1 at the flower).
const POSE_FN = {
  straight: () => 0,
  curve: (s, b) => b * 1.25 * s,
  s: (s, b) => b * 0.9 * Math.sin(2 * Math.PI * s),
  droop: (s, b) => b * 2.5 * Math.pow(s, 2),
  ship: (s) => (s < 0.38 ? 0 : s < 0.48 ? ((s - 0.38) / 0.1) * (Math.PI / 2) : Math.PI / 2),
};
const STIFF_END = 8;     // mm at the tip that stay straight: the glued solder joints under the calyx
// the nod goes sideways as the page opens, so the flower does not come down in front of the stem you tap
const POSE_DIR = { straight: [1, 0], curve: [1, 0], s: [1, 0], droop: [-0.84, -0.55], ship: [0, 1] };
let stemMesh = null;
let stemWires = null;
function buildStem() {
  const fn = POSE_FN[state.pose];
  const b = Number(state.bend);
  const [px, py] = POSE_DIR[state.pose];
  const N = 60;
  const pts = [];
  const p = new THREE.Vector3(8, 3.5, CASE_Z + 22.5);   // out of the stem hole in the top of the neck
  pts.push(p.clone());
  for (let i = 0; i < N; i++) {
    const a = fn(Math.min(1, (i + 0.5) / N / (1 - STIFF_END / stemLen())), b);
    p.add(new THREE.Vector3(Math.sin(a) * px, Math.sin(a) * py, Math.cos(a)).multiplyScalar(stemLen() / N));
    pts.push(p.clone());
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  if (stemMesh) { stemMesh.geometry.dispose(); parts.stem.group.remove(stemMesh); }
  stemMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, STEM_R, 12, false), stemMat);
  parts.stem.group.add(stemMesh);
  // the aluminium wire and the twisted red and black leads, all the way up inside the heat shrink
  // the holder comes with its leads, so the core is part of the holder; the heat shrink slides off it
  if (stemWires) { stemWires.traverse((m) => m.geometry?.dispose()); parts.holder.group.remove(stemWires); }
  stemWires = new THREE.Group();
  stemWires.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.45, 6, false), stemAlMat));
  for (const [m, phase] of [[stemRedMat, 0], [stemBlackMat, Math.PI]]) {
    const pts = twistPoints(curve, 0, 1, LEAD_COIL, phase, LEAD_PITCH);
    stemWires.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, LEAD_R, 6, false), m));
  }
  parts.holder.group.add(stemWires);
  const tip = curve.getPoint(1);
  const dir = curve.getTangent(1).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  // the flower and the LED ride on the end of the stem, and the calyx bends along it
  bendCalyx(curve);
  for (const id of ["flower", "led"]) {
    const g = parts[id].group.children[0];
    g.position.copy(tip);
    g.quaternion.copy(q);
  }
  flowerGroup.position.addScaledVector(dir, 1);
  ledGroup.position.addScaledVector(dir, 1);
  // take apart along the stem's end, not straight up
  // the light and the flower come well apart, so the light shows clear of the petals
  PART_INFO.flower.explode = dir.clone().multiplyScalar(62).toArray();
  PART_INFO.led.explode = dir.clone().multiplyScalar(26).toArray();
  // the heat shrink slides off sideways, square to the stem, so the bare core shows beside it; the calyx goes the other way
  const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir);
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  side.normalize();
  PART_INFO.stem.explode = side.clone().multiplyScalar(16).toArray();
  PART_INFO.calyx.explode = side.clone().multiplyScalar(-11).addScaledVector(dir, 3).toArray();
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
const BLACK = new THREE.Color(0);
const hsl = new THREE.Color();
// The colour and level of the light right now. The animated parts change these every frame.
function lightNow(t) {
  const L = lightOf();
  const base = new THREE.Color(L.color);
  const still = reduceMotion.matches || !state.power;
  if (L.id === "rgb") {
    if (still) return { color: base, level: 1, dies: [1, 0, 0] };
    hsl.setHSL(((t / 1000) / 15) % 1, 1, 0.5);   // slow cycle: about 15 s round the colour wheel
    return { color: hsl.clone(), level: 1, dies: [1, 0, 0] };
  }
  if (L.id === "chase") {
    if (still) return { color: base, level: 1, dies: [1, 1, 1] };
    const step = (t / 1000) * 3;                 // three chips, about a third of a second each
    const dies = [0, 1, 2].map((i) => { const d = ((step - i) % 3 + 3) % 3; return d < 1 ? 1 - d * 0.6 : 0.08; });
    return { color: base, level: 0.55 + 0.45 * Math.max(...dies), dies };
  }
  return { color: base, level: 1, dies: [0, 0, 0] };
}
function paintGlow(t = performance.now()) {
  const on = state.power;
  const room = ROOM_LIGHT[state.room] ?? 0.4;
  const { color, level, dies } = lightNow(t);
  const k = on ? level : 0;
  // the thin print glows in its own colour, tinted by the light
  const tint = new THREE.Color(swatch()).lerp(color, 0.5);
  petalMat.emissive.copy(tint).multiplyScalar(on ? (0.1 + 0.3 * (1 - room)) * k : 0);
  ledMat.emissive.copy(on ? color : BLACK).multiplyScalar(on ? 2.2 * k : 0);
  epoxyMat.emissive.copy(on ? color : BLACK).multiplyScalar(on ? 0.5 * k : 0);
  dieMats.forEach((m, i) => m.emissive.copy(on ? color : BLACK).multiplyScalar(on ? 4 * dies[i] : 0));
  glowLight.intensity = on ? 900 * k : 0;
  glowLight.color.copy(tint);
  glowSprite.material.color.copy(on ? tint : BLACK).multiplyScalar(on ? (0.35 + 0.5 * (1 - room)) * k : 0);
  markDirty();
}
function applyGlow() {
  const room = ROOM_LIGHT[state.room] ?? 0.4;
  for (const [l, i] of baseLights) l.intensity = i * room;
  const L = lightOf();
  $("glow-colour").value = `#${new THREE.Color(L.color).getHexString()}`;
  $("glow-reason").textContent = `Hyphi Stem has no firmware, so the light you fit sets the glow. ${L.label}: ${L.kind.charAt(0).toLowerCase() + L.kind.slice(1)}. A Hyphi Stem with color control is in design.`;
  paintGlow();
}

// ---------------------------------------------------------------- UI
const label = (list, id) => list.find((c) => c.id === id)?.label ?? id;
function renderSummary() {
  const rows = [
    ["Colour", label(choices("color", COLOR_FALLBACK), state.color)],
    ["Finish", label(choices("finish", FINISH_FALLBACK), state.finish)],
    ["Flower top", label(choices("topper", TOPPER_FALLBACK), state.topper)],
    ["Light", lightLabel()],
    ["Case", caseOf().label],
    ["Stem length", `about ${stemLen() / 10} cm`],
  ];
  if (catalogProduct?.price) rows.push(["Price", priceEach()]);
  $("summary").replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; return [dt, dd]; }));
  stage.refreshInfo();
}
const priceEach = () => `$${(priceOf(catalogProduct, state) / 100).toFixed(2)} each`;
function fillOptions() {
  for (const [id, fallback] of [["color", COLOR_FALLBACK], ["finish", FINISH_FALLBACK], ["topper", TOPPER_FALLBACK], ["case", CASE_FALLBACK], ["light", LIGHTS]]) {
    fillSelect($(id), choiceEntries(choices(id, fallback)), state[id]);
  }
  $("qty").max = catalogProduct?.maxQty ?? 10;
  syncTopper();
}
/** Only the folded lily is drawn, so say so when another top is picked. */
function syncTopper() {
  $("topper-note").textContent = state.topper === "lily" ? "" : `The picture shows the folded lily. Your order has: ${label(choices("topper", TOPPER_FALLBACK), state.topper)}.`;
}

$("color").onchange = () => { state.color = $("color").value; applyFlower(); writeHash(); renderSummary(); };
$("finish").onchange = () => { state.finish = $("finish").value; applyFlower(); writeHash(); renderSummary(); };
$("topper").onchange = () => { state.topper = $("topper").value; syncTopper(); writeHash(); renderSummary(); };
$("case").onchange = () => { state.case = $("case").value; applyCase(); writeHash(); renderSummary(); featurePart(["front", "back"]); };
let lenFrame = 0;
$("len").oninput = () => {
  state.len = $("len").value;
  syncLen();
  cancelAnimationFrame(lenFrame);
  lenFrame = requestAnimationFrame(() => buildStem());
};
$("len").addEventListener("change", () => { writeHash(); renderSummary(); refit(false); });
function syncLen() { $("len").value = stemLen(); $("len-out").textContent = `about ${stemLen() / 10} cm`; }
/** the case body and the logo and name set into its front */
function applyCase() {
  const c = caseOf();
  caseMat.color.set(c.swatch); backMat.color.set(c.swatch); switchMat.color.set(c.swatch);
  inlayMat.color.set(c.accent ?? c.swatch);
  markDirty();
}
/** zoom to what a choice changes, as the Planter does; Fit view goes back to the whole Stem */
function featurePart(ids) {
  const b = new THREE.Box3();
  for (const id of ids) if (parts[id]?.ready) b.expandByObject(parts[id].group);
  if (!b.isEmpty()) stage.focus(b.expandByScalar(18), 18);
}
$("light").onchange = () => { state.light = $("light").value; buildLight(); applyGlow(); writeHash(); renderSummary(); };
$("room").onchange = () => { state.room = $("room").value; applyGlow(); };
setupShare($("share"), hash);

// cart: Hyphi Stem is on sale, so this adds the options from catalog.json, which set the price
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const res = await fetch("/products/catalog.json", { cache: "no-cache" });
    const catalog = await res.json();
    catalogProduct = catalog.products.find((p) => p.slug === "glow-flora-clip") ?? null;
    const fixed = checkChoices();
    fillOptions();
    buildLight();
    applyCase();
    applyFlower();
    if (fixed) hash.settle();
    renderSummary();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "Hyphi Stem is coming soon. Orders are not open yet." : "Hyphi Stem is not on sale right now.";
      return;
    }
    if (await soldOut("glow-flora-clip")) {
      $("add-cart").textContent = "Sold out";
      $("qty").disabled = true;
      reason.textContent = "This batch is sold out. Get updates on the product page to hear when the next one opens.";
      return;
    }
    $("add-cart").disabled = false;
    $("add-cart").textContent = catalogProduct.status === "preorder" ? "Pre-order" : "Add to cart";
    reason.textContent = "Your color, finish, flower top and light go in the cart. You bend the stem yourself when it arrives.";
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      const max = catalogProduct.maxQty ?? 10;
      const n = Math.max(1, Math.min(max, parseInt($("qty").value, 10) || 1));
      $("qty").value = n;
      const { added } = window.HyphiCart.add("glow-flora-clip", { color: state.color, finish: state.finish, topper: state.topper, case: state.case, light: state.light }, n, hash.settings());
      const said = added === 1 ? "Added 1 Hyphi Stem to your cart." : added ? `Added ${added} Hyphi Stems to your cart.` : "";
      reason.textContent = [said, added < n ? `${max} is the most you can order at once.` : ""].filter(Boolean).join(" ");
      document.querySelector(".cart-btn")?.click();
    };
  } catch {
    reason.textContent = "Could not check if orders are open. Refresh to try again.";
  }
}

// ---------------------------------------------------------------- take it apart, step by step
const stepper = createStepper({ stage, state, steps: STEPS, pad: 30, homeElevation: 24 });

// ---------------------------------------------------------------- start
readHash();
checkChoices();
writeHash();
fillSelect($("room"), ROOMS, state.room);
buildLight();
fillOptions();
syncLen();
applyCase();
renderSummary();
applyFlower();
applyClipOpen();
setMode(state.mode);
stepper.sync();
setupCart();
stage.start();
buildStem();
busy("Loading the case");
loadCase()
  .then(() => { applyExplode(); applySelection(); refit(); })
  .catch((err) => showError("The case did not load.", err, () => location.reload()))
  .finally(() => busy(""));
reduceMotion.addEventListener("change", () => paintGlow());
