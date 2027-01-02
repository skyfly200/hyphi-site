// Hyphi Stem full-page 3D customizer.
// The case (front, back with its textured edge, switch slider, logo and name) is Cover V8, the version that Skyler printed in Dec 2026. Its print files
// (project files, hardware/stem-case/v8-2026-12-25) are baked to GLB in ./models with scripts/make-stem-case.mjs.
// The flower, stem, light top, calyx, battery holder, coin cell and alligator clip are drawn here from the assembly steps,
// the photos and Skyler's notes (Dec 17). The holder is a stock black CR2032 holder with a slide switch and red and black leads.
// Units are mm, z up. The front of the light faces -y.
import { isOffered } from "../../products/offered.js";
import * as THREE from "three";
import { createDetails } from "../shared/details.js";
import { setupRandom } from "../shared/random.js";
import { hand } from "../shared/hand.js";
import { BACKS, BACK_IDS, backsOf, createBacks } from "./backs.js";
import { LILY, plainMap } from "../shared/lily.js";
import { plainIfItFails, foldLook } from "../shared/lily-look.js";
import { CAST, castLily, castWindows, aimCast } from "../shared/light-cast.js";
import { petalLamp, evenly } from "../shared/lamp.js";
import { CLIP, clipHand, makeClip, nickel } from "../shared/clip.js";
import { CALYX_SEAT, loadCalyx } from "../shared/calyx.js";
import { cornerEnd, jointGeometry, layAlong } from "../shared/joint.js";
import { petalsNow, PETALS, patterned } from "../shared/petals.js";
import { GROWN } from "../shared/petal-grow.js";
import { lookSeed, MAX_LOOK } from "../shared/look.js";
import { HOLE, POLYTOPES, WINDOW, loadPolytope } from "../shared/polytope.js";
import { COVERS, COVER_COLORS, NYLON_MORE, braidTube, paintCover } from "../shared/cover.js";
import { HOLO, holographic, holoLight } from "../shared/holo.js";
import { outInOrder, stepsOf } from "../shared/stepper.js";
import { createExplore, createLights } from "../shared/panels.js";
import { ROLLS, colorOf, strandOf } from "../../products/filaments.js";
import { $, asWork, reduceMotion, fillSelect, choiceEntries, priceTag, hashState, soldOut, loadCatalog, loadGlb, GLOW, setupShare, svg, createStage } from "../shared/stage.js";

// ---------------------------------------------------------------- layout
const CASE_Z = 20;              // centre of the round case, in the world
// Stem length, case to flower: 4 to 12 cm, the customer's choice. 12 cm is about today's length (Skyler: "11 or 12
// centimeters", Dec 23; it varies with where the lily is mounted and how far up the wires are twisted). Old links and
// saved designs, made before this choice, open at the default.
const STEM_MIN = 40, STEM_MAX = 120, STEM_STEP = 10, STEM_DEFAULT = 120;
// Heat shrink over the aluminium wire and the LED leads. The bundle is 2.2 mm wide and two walls of heat shrink add 0.8 to 1 mm, so the real one is
// 3.0 to 3.2 mm on paper. It is drawn at 3.3 mm, to fill more of the 5 mm hole in the case (Skyler, Dec 30). Not measured on a real stem.
const STEM_R = 1.65;
const HOLE_IN = 1.7;            // the cover of the stem goes this far down into the hole (mm), below the place where the stem starts to count
// Cover V8 CAD: the case lies face down in x-y, the round body centred on the origin, the neck and
// the stem hole at +y, the front (logo) face at z = -0.8 and the back at z = +8.6.
// Stand it up: neck up, logo to the front (-y). The x axis turns over so this stays a rotation.
const COVER = new THREE.Matrix4().set(
  -1, 0, 0, 0,
  0, 0, 1, 0,
  0, 1, 0, CASE_Z,
  0, 0, 0, 1);
const SWITCH = { x: 3, travel: 1.55 };      // the slider: the middle of its slot, and how far it goes each way (which end is on is a guess)
const BACK_Y = 8.6;               // world y of the flat back of the case

// ---------------------------------------------------------------- options
const COLOR_FALLBACK = [["white", "White"], ["red", "Red"], ["pink", "Pink"]].map(([id, label]) => ({ id, label, swatch: colorOf("glow-flora-clip", "color", id) }));
const FINISH_FALLBACK = [{ id: "textured", label: "Textured" }, { id: "glossy", label: "Glossy" }, { id: "holo-shards", label: "Holo shards" }, { id: "holo-stars", label: "Holo stars" }, { id: "holo-swirl", label: "Holo swirl" }, { id: "holo-waves", label: "Holo waves" }];
const POSES = [["straight", "Straight"], ["curve", "Gentle curve"], ["s", "S curve"], ["droop", "Nodding"], ["ship", "Bent to ship (90°)"]];
const POSE_IDS = POSES.map(([id]) => id);
// how far each pose bends when you click the stem through them, and the order the clicks go in
const POSE_BEND = { straight: 0, curve: 0.5, s: 0.55, droop: 0.6, ship: 1 };
const POSE_CYCLE = ["curve", "s", "droop", "straight", "ship"];
const nextPose = () => POSE_CYCLE[(POSE_CYCLE.indexOf(state.pose) + 1) % POSE_CYCLE.length];
const SHEEN = 0.75;               // how strong the rainbow of a holographic finish is, where it shows
// Light tops that fit inside the flower. Filaments are flexible strips with solder tabs; the color-cycling LED is a 5 mm through-hole part.
const LIGHTS = [
  { id: "double", label: "Double-ended filament", color: 0xffb35c },
  { id: "single", label: "Single-ended filament", color: 0xff9a3c, only: { topper: ["lily"] } },
  { id: "rgb", label: "5 mm color-cycling LED", color: 0xff3030, animated: true },
  { id: "stamens", label: "Fairy light stamens", color: 0xffc98a, only: { topper: ["lily"] } },
];
const TOPPER_FALLBACK = [{ id: "lily", label: "Folded lily" }];
// the same list as products/catalog.json, for before the catalog loads: body colour, then the logo and name (accent)
const CASE_FALLBACK = [["white", "White with black logo"], ["black-purple", "Black with purple logo"], ["black-white", "Black with white logo"], ["gray-white", "Gray with white logo"],
  ["white-purple", "White with purple logo"], ["purple-white", "Purple with white logo"], ["white-mystic", "White with Mystic logo"]]
  .map(([id, label]) => ({ id, label, swatch: colorOf("glow-flora-clip", "case", id), accent: colorOf("glow-flora-clip", "case", id, 1) }));
// the texture on the edge of the back, one file each
const EDGE_FALLBACK = [["smooth", "Smooth"], ["cellular", "Cellular"], ["voronoi", "Voronoi"], ["pebbles", "Pebbles"], ["hyphae", "Hyphae"], ["truchet", "Truchet"], ["moire", "Moire ripples"], ["contours", "Contours"]].map(([id, label]) => ({ id, label }));
const BACK_FALLBACK = BACK_IDS.map((id) => ({ id, label: BACKS[id] }));
const PETALS_FALLBACK = Object.entries(PETALS).map(([id, label]) => ({ id, label }));
const POLYTOPE_K = 36 / 32;                                // on the Stem, a polytope is 36 mm from corner to corner: an estimate, just big enough for each light
const isPolytope = () => Object.hasOwn(POLYTOPES, state.topper) && state.topper !== "tetra";      // the one with 4 sides is too low for the lights
const COVER_FALLBACK = Object.entries(COVERS).map(([id, label]) => ({ id, label }));
const COVER_COLOR_FALLBACK = Object.entries(COVER_COLORS).map(([id, [label, hex]]) => ({ id, label, swatch: `#${hex.toString(16).padStart(6, "0")}` }));
const coverOf = () => (Object.hasOwn(COVERS, state.cover) ? state.cover : "shrink");
const stemR = () => STEM_R + (coverOf() === "nylon" ? NYLON_MORE : 0);
const edgeOf = () => (EDGE_FALLBACK.some((e) => e.id === state.edge) ? state.edge : "smooth");
const caseOf = () => choices("case", CASE_FALLBACK).find((c) => c.id === state.case) ?? CASE_FALLBACK[0];
const stemLen = () => Math.min(STEM_MAX, Math.max(STEM_MIN, Math.round(Number(state.len) / STEM_STEP) * STEM_STEP || STEM_DEFAULT));
const lightOf = () => LIGHTS.find((l) => l.id === state.light) ?? LIGHTS[0];

const PART_INFO = {
  flower: { explode: [0, 0, 70] },
  led: { explode: [0, 0, 30] },
  calyx: { explode: [0, 0, 10] },
  stem: { explode: [16, 0, 0] },
  front: { explode: [0, -26, 0] },
  back: { explode: [0, 20, 0] },
  switch: { explode: [0, -6, 16] },
  holder: { explode: [0, -6, 0] },
  holderFlap: { explode: [0, 0, 0] },
  contacts: { explode: [0, 0, 0] },
  battery: { explode: [0, 0, 0] },
  clip: { explode: [0, 46, 0] },
  tape: { explode: [0, 31, 0] },
};

// ---------------------------------------------------------------- state + URL
const state = {
  color: "white", finish: "textured", pose: "curve", bend: "0.35", light: "double", topper: "lily", case: "white", edge: "smooth", back: "clip", cover: "shrink", covercolor: "black", petals: "plain", look: "1", len: String(STEM_DEFAULT),
  power: true, clipOpen: 0, explode: 0,
};
// The link and the saved design hold the product: colour, finish, light and flower top. The stem pose is only a preview, so it
// stays out of both. Links are short ("#d=1.white.textured.d"); old long links, with or without a pose, still open.
const hash = hashState(state, { color: "color", finish: "finish", light: "light", topper: "topper", case: "case", len: "len", tips: null, edge: "edge", cover: "cover", covercolor: "covercolor", petals: "petals", back: "back", look: "look" }, "glow-flora-clip");
hash.useCompact({ light: { map: { double: "d", single: "s", rgb: "r" } }, topper: { default: "lily" },
  case: { default: "white", map: { white: "w", "black-purple": "bp", "black-white": "bw", "gray-white": "gw", "white-purple": "wp", "purple-white": "pw", "white-mystic": "wm" } }, len: { default: String(STEM_DEFAULT) },
  tips: { gone: "p" }, edge: { default: "smooth", map: { smooth: "s", cellular: "x", voronoi: "v", pebbles: "p", hyphae: "h", truchet: "t", moire: "m", contours: "c" } },
  cover: { default: "shrink", map: { shrink: "s", nylon: "n" } }, covercolor: { default: "black" }, petals: { default: "plain" },
  back: { default: "clip", map: { clip: "c", magnet: "m", blank: "b", "clip-magnet": "cm", "clip-blank": "cb", "magnet-blank": "mb", "clip-magnet-blank": "cmb" } }, look: { default: "1" } });          // links from before Dec 29 also held the petal tips
let catalogProduct = null;
const choices = (id, fallback) => catalogProduct?.options?.find((x) => x.id === id)?.choices ?? fallback;
function readHash() {
  hash.read();
  state.petals = petalsNow(state.petals);
  if (!/^[1-9]\d{0,3}$/.test(state.look)) state.look = "1";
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
  fix("back", backsOf(state.back).join("-"));
  if (state.finish === "holographic") fix("finish", "holo-waves");      // from before each design had a name
  if (state.finish === "holo-carbon") fix("finish", "holo-shards");     // its name for one evening
  for (const o of catalogProduct?.options ?? []) {
    // a new visitor starts with colors that are in stock; a design that somebody made keeps its own
    if (!(o.id in state) || o.choices.some((c) => c.id === state[o.id] && (!c.soon || c.preview) && !(c.out && hash.untouched))) continue;
    fix(o.id, (o.choices.find((c) => c.default && !c.soon) ?? o.choices.find((c) => !c.soon) ?? o.choices[0]).id);
  }
  // a closed shape has no place for some lights
  const lights = choices("light", LIGHTS);
  if (!isOffered(lights.find((c) => c.id === state.light), state)) fix("light", lights.find((c) => !c.soon && isOffered(c, state)).id);
  return fixed;
}
const writeHash = hash.write;

// ---------------------------------------------------------------- materials (one per part, so a picked part can stand out)
const caseMat = new THREE.MeshStandardMaterial({ color: 0x44444e, roughness: 0.55 });
const backMat = caseMat.clone();
const inlayMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.5 });
const switchMat = new THREE.MeshStandardMaterial({ color: 0x2a2a31, roughness: 0.55 });
const contactMat = new THREE.MeshStandardMaterial({ color: 0xc8895a, roughness: 0.32, metalness: 0.9 });
const cellMat = new THREE.MeshStandardMaterial({ color: 0xd9dbe0, roughness: 0.34, metalness: 0.65 });
const steelMat = nickel();
const tapeMat = new THREE.MeshStandardMaterial({ color: 0xd8d4ca, roughness: 0.95 });
const holderMat = new THREE.MeshStandardMaterial({ color: 0x141417, roughness: 0.6 });
const flapMat = holderMat.clone();
const nubMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.5 });
const redMat = new THREE.MeshStandardMaterial({ color: 0xc4231f, roughness: 0.5 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.5 });
const alMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.35, metalness: 0.85 });
const glueMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.3, transparent: true, opacity: 0.85 });
const blobMat = new THREE.MeshPhysicalMaterial({ color: 0xe4dfd0, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.25 });      // hot glue in the hole: cloudy, so nothing shows through
const stemMat = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.45, side: THREE.DoubleSide });   // open tubes: you can look in
const calyxMat = stemMat.clone();
/**
 * A lit body: brightest where you look straight into it, darker toward its outline, where its gloss catches the room.
 */
function glowing(m, edge, power) {
  m.userData.glow = { edge, power };
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      totalEmissiveRadiance *= mix(${edge.toFixed(2)}, 1.0, pow(saturate(abs(dot(normal, normalize(vViewPosition)))), ${power.toFixed(2)}));`);
  };
  m.customProgramCacheKey = () => `glow ${edge} ${power}`;
  return m;
}
/** Makes the glow of a shape one-sided: full toward its own +x, and very little toward -x. */
function oneSided(m) {
  const glow = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, renderer) => {
    glow(sh, renderer);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vFront;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFront = normal.x;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFront;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(0.06, 1.0, smoothstep(-0.35, 0.8, vFront));");
  };
  m.customProgramCacheKey = () => `${key} one side`;
  return m;
}
// a filament is a row of tiny LEDs under yellow rubber: bright points about 1.2 mm apart on both flat faces, and a softer line between them
const DOTS = { pitch: 1.2, base: 0.55 };
const dotsAt = (u, v) => { const x = (u - 0.5) * 2, y = ((((v * 2) % 1) + 1) % 1 - 0.5) * 2; return DOTS.base + (1 - DOTS.base) * Math.exp(-(x * x * 5 + y * y * 7)); };
const dotsMap = (() => {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data.fill(255 * dotsAt((x + 0.5) / n, (y + 0.5) / n), (y * n + x) * 4, (y * n + x) * 4 + 4);
  const map = new THREE.DataTexture(data, n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
})();
// the rubber of a filament, the LED in a stamen, the clear epoxy of a 5 mm LED and the lit chip that its lens shows
const RUBBER = 0xe0b04c;
const ledMat = glowing(new THREE.MeshPhysicalMaterial({ color: RUBBER, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.16, emissive: 0x000000, emissiveMap: dotsMap }), 0.3, 1.2);
// the LED of a stamen: a white body with a small yellow window on one side only
const tipMat = glowing(new THREE.MeshStandardMaterial({ color: 0xf1d37a, roughness: 0.5, emissive: 0x000000 }), 0.25, 1.5);
const chipMat = new THREE.MeshStandardMaterial({ color: 0xefeadd, roughness: 0.55 });
const epoxyMat = glowing(new THREE.MeshPhysicalMaterial({ color: 0x8f8d88, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, transparent: true, opacity: 0.45, depthWrite: false, emissive: 0x000000 }), 0.15, 1.5);
const dieMat = glowing(new THREE.MeshStandardMaterial({ color: 0xfff2d6, roughness: 0.4, emissive: 0x000000 }), 0.1, 2.5);
const ledGlueMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.25, transparent: true, opacity: 0.6 });
// the clear epoxy round the LED of a stamen. It glows on the side the LED shines to; the back only gets what goes round the LED
const dropMat = oneSided(glowing(new THREE.MeshPhysicalMaterial({ color: 0x9a8f80, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, transparent: true, opacity: 0.34, depthWrite: false, emissive: 0x000000 }), 0.3, 1.4));
// light in the air: strongest at the source and gone softly, with no rim you can see
const softGlow = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 16; i++) grad.addColorStop(i / 16, `rgba(255,255,255,${((1 - i / 16) ** 2.6).toFixed(4)})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
// one for each stamen: how much of its light reaches you depends on the way it faces
const tipGlowMats = [0, 1, 2].map(() => new THREE.SpriteMaterial({ map: softGlow, color: 0x000000, ...GLOW }));
const tabMat = new THREE.MeshStandardMaterial({ color: 0xc59a52, roughness: 0.35, metalness: 0.8 });
const legMat = new THREE.MeshStandardMaterial({ color: 0xc8cbd0, roughness: 0.35, metalness: 0.85 });
// the wires inside the stem: their own materials, so they stand out with the stem and not with the holder
const stemAlMat = alMat.clone();
const stemRedMat = redMat.clone();
const stemBlackMat = blackMat.clone();
const petalMat = foldLook(holographic(castLily(new THREE.MeshPhysicalMaterial({ color: 0xf4efe6, roughness: 0.85, map: plainMap(), aoMap: LILY.folds }), LILY.cast("double", "single", "rgb", "stamens")), LILY.geometry));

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
  t.channel = 1;
  return t;
})();
petalMat.bumpMap = grainTex;

// What each step of Take apart takes off, one part at a time. A part stays where it was moved. The holder with the stem core stays put.
const STEPS = [[], ["flower"], ["led"], ["calyx"], ["stem"], ["clip"], ["tape"], ["back"], ["switch"], ["front"], ["holderFlap"], ["battery"]];
const STEP_OF = stepsOf(STEPS);
const inOrder = outInOrder(STEPS, PART_INFO);       // each part moves out at its own step and stays there
const ON_BACK = ["back", "clip", "tape"];           // these go together when the back is swapped
let backs = null;
function explodeAt(id, t) {
  const at = inOrder(id, t);
  if (!backs || !ON_BACK.includes(id)) return at;
  const by = backs.offset();
  return { offset: at.offset.map((v, i) => v + by[i]), visible: id === "back" || backs.on === "clip" };
}

let holo = null;                                    // the light that shows the holographic finish
/**
 * The picture of a card: scripts/make-cards.mjs draws them all from this page's own model. Each shows its option on what you have picked so far:
 * the patterns in your color, and the colors in your pattern.
 */
function cardOf(id, value) {
  const is = { ...state, [id]: value }, charm = () => (is.topper !== "lily" ? `shape-${is.topper}-${is.color}` : is.petals === "stargazer" ? "petals-stargazer" : `petals-${is.petals}-${is.color}`);
  const name = { topper: charm, petals: charm, color: charm, finish: () => `finish-${is.finish}-${is.color}`, light: () => `light-${is.light}`, length: () => `len-${stemLen()}`, cover: () => `cover-${is.cover}-${is.covercolor}`,
    covercolor: () => `cover-${is.cover}-${is.covercolor}`, case: () => `case-${is.case}`, edge: () => `edge-${is.edge}-${is.case}`, back: () => `back-${value}-${is.case}` }[id]();
  return new URL(`./cards/${name}.webp`, import.meta.url).href;
}
const backHand = hand((v) => backs.lift(v), 1500), doorHand = hand(() => stage.markDirty(), 700);      // the back and the battery door, opened by hand
const stage = createStage({
  cards: { picture: cardOf, press: (id, value) => {
    if (id === "back") { pressBack(value); return true; }
    if (id !== "petals" || !GROWN.includes(value)) return false;
    redraw();                                              // the picked pattern, pressed again
    return true;
  } },
  partInfo: PART_INFO,
  explodeAt,
  state,
  floor: [160, 120, -0.2],
  heart: "flower", room: { on: [0.28, 0.5], off: [0.62, 1.15] },
  // from a little above: you look into the flower, at the light, and the soft box above shines along the back petal
  side: new THREE.Vector3(0.35, -0.75, 0.95),
  sides: { front: new THREE.Vector3(0.62, -0.95, 0.55) },     // the case and its logo, from lower down
  // work the clip and the switch on the model: hover shows what a click does, a click or tap does it
  hotspots: {
    clip: { off: () => backs?.on !== "clip", hint: () => (state.clipOpen > 0.5 ? "Close clip" : "Open clip"), run: () => toggleClip() },
    // the flower and the case work the switch too: the switch itself is only 10 mm wide
    switch: { also: ["flower", "led", "front"], hint: () => (state.power ? "Turn lights off" : "Turn lights on"), run: () => { flipLight(); stage.refreshInfo(); } },
    // the back comes off, and then the door of the battery holder opens. A tap beside the case still works the light
    back: { exact: true, off: () => state.explode > 0, hint: () => (backHand.open ? "Close back" : "Open back"), run: () => openBack() },
    holderFlap: { also: ["holder", "battery"], off: () => state.explode > 0 || !backHand.open, hint: () => (doorHand.open ? "Close battery door" : "Open battery door"), run: () => openDoor() },
    // the stem: each click bends it to the next pose (a preview; the pose is not part of the order)
    stem: { also: ["calyx"], hint: () => "Bend stem", says: () => `Bend stem: ${POSES.find(([id]) => id === nextPose())[1].toLowerCase()}`, run: () => bendStem() },
  },
  animated: () => (state.power && !!lightOf().animated && !reduceMotion.matches) || holo?.due(),
  tick: (t) => { holo?.step(); paintGlow(t); },
  describe: () => ({ status: `Light ${state.power ? "on" : "off"}`, price: priceTag(catalogProduct, state) }),
});
const { scene, parts, busy, showError, applyExplode, refit, markDirty } = stage;
function bendStem() { state.pose = nextPose(); state.bend = String(POSE_BEND[state.pose]); buildStem(); refit(false); }
function flipLight() { state.power = !state.power; cycleFrom = performance.now(); applySwitch(); applyGlow(); }
const lightName = () => choices("light", LIGHTS).find((c) => c.id === state.light)?.label ?? lightOf().label;
plainIfItFails(stage);
holo = holoLight({ canvas: $("canvas"), controls: stage.controls }, () => holoDesign() >= 0 && flowerGroup.visible);
const PART_MATS = { flower: [petalMat], led: [ledMat, tipMat, chipMat, dropMat, epoxyMat, dieMat, tabMat, legMat, ledGlueMat], calyx: [calyxMat], stem: [stemMat], front: [caseMat, inlayMat], back: [backMat], switch: [switchMat], holder: [holderMat, nubMat, redMat, blackMat, alMat, glueMat, stemAlMat, stemRedMat, stemBlackMat], holderFlap: [flapMat], contacts: [contactMat], battery: [cellMat], clip: [steelMat], tape: [tapeMat] };
for (const [id, ms] of Object.entries(PART_MATS)) for (const m of ms) parts[id].materials.add(m);

function coverSpace() {
  const g = new THREE.Group();
  g.matrixAutoUpdate = false;
  g.matrix.copy(COVER);
  return g;
}

// ---------------------------------------------------------------- case (GLB)
const model = (name) => new URL(`./models/${name}.glb`, import.meta.url).href;
const backSpace = coverSpace(), edges = new Map();       // the back with each texture that was looked at
parts.back.group.add(backSpace);
/** Show the back with the picked texture. The old one stays until the new one is here. */
const loadEdge = asWork(async () => {
  const id = edgeOf();
  if (!edges.has(id)) edges.set(id, loadGlb(model(`back_${id}`)).catch((err) => { edges.delete(id); throw err; }));
  const root = await edges.get(id);
  if (id !== edgeOf()) return;                           // another one was picked meanwhile
  root.traverse((o) => { if (o.isMesh) o.material = backMat; });
  backSpace.clear();
  backSpace.add(root);
  markDirty();
});
const switchSlide = new THREE.Group();   // slides along CAD x in the switch channel
async function loadCase() {
  const [root] = await Promise.all([loadGlb(model("case")), loadEdge()]), cs = coverSpace();
  for (const [name, mat] of [["front", caseMat], ["logo", inlayMat], ["name", inlayMat], ["slider", switchMat]]) {
    const m = root.getObjectByName(name);
    m.material = mat;
    (name === "slider" ? switchSlide : cs).add(m);
  }
  parts.front.group.add(cs);
  const ss = coverSpace();
  ss.add(switchSlide);
  parts.switch.group.add(ss);
  for (const id of ["front", "back", "switch"]) parts[id].ready = true;
  applyCase();                                             // the logo has its colors on its own corners
  applySwitch();
  markDirty();
}
function applySwitch() {
  switchSlide.position.x = SWITCH.x + (state.power ? SWITCH.travel : -SWITCH.travel);
  holderNub.position.x = switchSlide.position.x;
  markDirty();
}

// ---------------------------------------------------------------- the backs: the picked ones, and the one on the case
const padSpace = coverSpace();
parts.back.group.add(padSpace);
backs = createBacks({
  material: backMat, fades: [backMat, steelMat, tapeMat], space: padSpace, moved: () => applyExplode(),
  // from behind, with room below for the back that comes off
  watch(out, home) { out(); stage.look(["front", "back", "switch"], [-0.8, 1, 0.42]); home(); return true; },
  changed: () => { details?.refresh(); },
});
let details = null;
/** The back off, or on again. The view turns to it, with room beside it for the back. The battery door goes shut first. */
async function openBack(open = !backHand.open, turn = true) {
  if (state.explode > 0) return;
  if (!open) await doorHand.to(0);
  if (turn) { const at = backHand.at; backs.lift(1); stage.look(["front", "back", "switch"], [-0.8, 1, 0.42]); backs.lift(at); }
  await backHand.to(open ? 1 : 0);
  stage.refreshInfo(); details?.refresh();
}
/** The battery door: it opens only with the back off. */
async function openDoor(open = !doorHand.open) {
  if (open && !backHand.open) await openBack(true);
  await doorHand.to(open ? 1 : 0);
  stage.refreshInfo(); details?.refresh();
}
/** the picked backs, and which one of them you see */
function showBack(quiet) {
  const picked = backsOf(state.back);
  return backs.show(picked.includes(backs.on) && quiet ? backs.on : picked[0], quiet || state.explode > 0);
}
/** a back joins the picked ones, or leaves them */
function pressBack(id) {
  const now = backsOf(state.back), has = now.includes(id), next = has ? now.filter((x) => x !== id) : [...now, id];
  if (!next.length) return;                                // a Stem comes with one back at least
  $("back").value = backsOf(next.join("-")).join("-");
  $("back").onchange(null, has ? null : id);
}
// the picked mix, as the shop knows it; its cards change it. look: the back to show, or null for one that is still picked
$("back").onchange = (_, look = null) => {
  state.back = $("back").value;
  if (look) backs.show(look, state.explode > 0); else if (!backsOf(state.back).includes(backs.on)) showBack();
  writeHash(); stage.refreshInfo(); syncBuy();
};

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
// Drawn in the CAD frame of the case. The holder fills the inside of the case: round at the bottom, square at the top,
// where its slide switch pokes up into the slot of the slider.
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
  parts.contacts.ready = true;
  // switch housing on top of the holder, and its sliding nub
  const housing = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 4), holderMat);
  housing.position.set(3.5, TOP + 0.5, 3.5);
  cs.add(housing);
  const nub = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.3, 2.4), nubMat);        // the lever, read from photos (Cover V8 notes)
  nub.position.set(0, TOP + 1.65, 3.5);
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
  // A blob of hot glue fills the hole of the case round the stem. It holds on to the wires, so it stays on the holder when the stem or the case comes off.
  // It is a little uneven, and its top stays under the edge of the hole.
  {
    const rise = [[0, 20.1], [1.6, 20.15], [2.25, 20.6], [2.44, 21.1], [2.44, 21.6], [2.36, 21.95], [2.1, 22.12], [1.75, 22.3], [1.3, 22.42], [0, 22.42]];
    const g = new THREE.LatheGeometry(new THREE.SplineCurve(rise.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(36).map((v) => v.set(Math.max(0, v.x), v.y)), 48), at = g.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), z = at.getZ(i), a = Math.atan2(z, x), up = Math.max(0, at.getY(i) - 21.5);
      const lump = 0.5 * Math.sin(2 * a + 0.6) + 0.35 * Math.sin(3 * a + 2.1) + 0.15 * Math.sin(7 * a);
      at.setY(i, at.getY(i) + 0.22 * lump * Math.min(1, up * 2) * Math.min(1, Math.hypot(x, z)));
    }
    g.computeVertexNormals();
    const blob = new THREE.Mesh(g, blobMat);
    blob.name = "blob";
    blob.position.set(-8, 0, 3.5);
    cs.add(blob);
  }
  parts.holder.group.add(cs);
  parts.holder.ready = true;
}
// coin cell, in the holder
let coin = null;
{
  const cs = coverSpace();
  const cell = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 3.2, 64), cellMat);
  cell.rotation.x = Math.PI / 2;        // cylinder axis to CAD z
  coin = cell;
  // it tips about its edge at the straight end, then slides out toward the round end
  cellPivot.position.set(0, 10, 2.2);
  cell.position.set(0, -10, 1.6);
  cellPivot.add(cell);
  cs.add(cellPivot);
  parts.battery.group.add(cs);
  parts.battery.ready = true;
}

// ---------------------------------------------------------------- alligator clip on the back cover
// the Hyphi Sprout's alligator hair clip, on a 3M foam tape pad across the back. It is turned 45 degrees so its jaws
// point down and away from the stem (which leaves the top right, seen from the front) and its lever stays off the switch.
const TAPE = 1.1;                                          // foam tape pad under the clip, on the case only
const clip = makeClip(steelMat);
{
  // on the back at a slant, so that its levers clear the top corner on the stem side, where a finger can reach them
  const at = (y) => { const g = new THREE.Group(); g.position.set(0, y, CASE_Z + 9.4); g.rotation.y = Math.PI / 4; return g; };      // local +z (levers) to the upper right as seen from the front
  const mount = at(BACK_Y + TAPE), under = at(BACK_Y);
  clip.group.position.z = 7.5;
  mount.add(clip.group);
  parts.clip.group.add(mount);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(CLIP.wide - 0.6, TAPE, 24), tapeMat);
  tape.position.set(0, TAPE / 2, -2);
  under.add(tape);
  parts.tape.group.add(under);                             // its own part, so it lifts off the clip when taken apart
  parts.clip.ready = parts.tape.ready = true;
}
const toggleClip = clipHand(clip, state, markDirty);

// ---------------------------------------------------------------- folded lily
// The finished origami lily, on the 100 mm sheet that the shop prints. Its closed point takes the end of the stem. Its wires run on up
// inside the cone, so the light sits in the mouth of the flower, where you can see it.
const FLOWER_UP = 1;                                     // the flower group sits this far above the tip of the stem
const POINT = -CALYX_SEAT.stem - FLOWER_UP;               // and the closed point of the lily this far up the group: the stem ends in its cup, just inside the flower
const LIGHT_FROM = 22;                                   // the light starts this far up the lily (mm)
const LIGHT_UP = LIGHT_FROM + POINT;                      // and this far above the flower group
const lightUp = () => (isPolytope() ? 0 : LIGHT_UP);     // a polytope is only 32 mm high, so its light starts at the stem
const flowerGroup = new THREE.Group(), lily = new THREE.Mesh(LILY.geometry, petalMat);
lily.position.z = POINT;
flowerGroup.add(lily);
const dress = patterned(petalMat, () => markDirty()), lamp = petalLamp(petalMat, stage, LILY.geometry);
// a polytope in place of the lily: its frame has the color of the flower, and its white windows take the light
const polyFrame = new THREE.MeshStandardMaterial({ roughness: 0.6 }), polyWindow = castWindows(new THREE.MeshStandardMaterial({ color: WINDOW, roughness: 0.5 }));
const polytope = new THREE.Group();
flowerGroup.add(polytope);
for (const m of [polyFrame, polyWindow]) parts.flower.materials.add(m);
const CORNER = -1.5;                                        // the corner of a polytope, from the tip of the stem
let shapeOn = null;                                        // the polytope that is on the stem
/** the lily, or the polytope you picked */
const applyTopper = asWork(async () => {
  const id = state.topper, shape = isPolytope() ? await loadPolytope(id, POLYTOPE_K) : null;
  if (id !== state.topper) return;                         // another one was picked meanwhile
  polytope.clear();
  shapeOn = shape && { id, windows: shape.windows, end: cornerEnd([shape.panels, shape.windows], { hole: HOLE * POLYTOPE_K, up: CORNER }) };
  polytope.position.z = CORNER - FLOWER_UP;
  if (shape) polytope.add(new THREE.Mesh(shape.frame, polyFrame), new THREE.Mesh(shape.windows, polyWindow));
  lily.visible = !shape;
  buildLight();
  buildStem();
  applyGlow();
});
parts.flower.group.add(flowerGroup);
// The light top in the heart of the flower. It is rebuilt when the light type changes.
const ledGroup = new THREE.Group();
const lightBody = new THREE.Group();
ledGroup.add(lightBody);
parts.led.group.add(ledGroup);
// Both filaments are the same part: a flexible strip of tiny LEDs under yellow rubber, about 2 mm wide. The rubber is rounded at both ends.
const STRIP = { w: 1.05, t: 0.55, end: 1.1 };             // half the width, half the thickness, and how long an end takes to round off
/** pts: the middle of the strip, a curve in the xz plane; its width goes across that plane */
const strip = (pts) => {
  const curve = new THREE.CatmullRomCurve3(pts), rows = 140, ring = 14, long = curve.getLength(), pos = [], uv = [], idx = [];
  const Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= rows; i++) {
    const u = i / rows, s = u * long, c = curve.getPointAt(u), out = new THREE.Vector3().crossVectors(Y, curve.getTangentAt(u)).normalize();
    const left = Math.min(s, long - s) / STRIP.end, k = left < 1 ? Math.sqrt(Math.max(0, 1 - (1 - left) ** 2)) : 1;
    for (let n = 0; n <= ring; n++) {
      const a = (n / ring) * Math.PI * 2, y = Math.cos(a) * STRIP.w * k, o = Math.sin(a) * STRIP.t * k;
      pos.push(c.x + out.x * o, c.y + y, c.z + out.z * o);
      uv.push(s / DOTS.pitch, n / ring);                    // the middle of each flat face is at v 0.25 and 0.75
      if (i < rows && n < ring) { const p = i * (ring + 1) + n, q = p + 1, up = ring + 1; idx.push(p, p + up, q, q, p + up, q + up); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the strip closes on itself: one normal along the seam
  const nrm = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= rows; i++) { const p = i * (ring + 1), q = p + ring; a.fromBufferAttribute(nrm, p).add(b.fromBufferAttribute(nrm, q)).normalize(); nrm.setXYZ(p, a.x, a.y, a.z); nrm.setXYZ(q, a.x, a.y, a.z); }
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
  return m;
};
/** a metal solder tab that comes out of the end of a filament, from its rubber at z = 4 down to z = 1.6 */
const tab = (x, y, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.28, w, 2.4), tabMat); m.position.set(x, y, 2.8); return m; };
const thin = (pts, r, m) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 8, r, 8, false), m);
const legs = (xs, z0, z1, r = 0.22, mat = legMat) => xs.map((x) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, 6), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, 0, (z0 + z1) / 2);
  return m;
});
// Solder joints, the ends of the leads and the hot glue only exist on the assembled light: taken apart, each part shows on its own.
const joints = new THREE.Group();
ledGroup.add(joints);
let ends = [];               // where the two leads are soldered to the light, in its own coordinates
let glue = [2.2, 2.2];       // height and size of the hot glue over them
let leadTips = null;         // where the twisted leads come out of the stem
/** solder the leads to the light: from where they really end, in this bend and length, to the two contacts of this light */
function joinLight() {
  for (const m of [...joints.children]) { m.geometry.dispose(); joints.remove(m); }
  if (!leadTips || !ends.length) return;
  const turn = ledGroup.quaternion.clone().invert(), from = leadTips.map((v) => v.clone().sub(ledGroup.position).applyQuaternion(turn));
  // each lead goes to the contact on its own side, so the two never cross
  const straight = from[0].distanceTo(ends[0]) + from[1].distanceTo(ends[1]) <= from[0].distanceTo(ends[1]) + from[1].distanceTo(ends[0]);
  from.forEach((a, i) => {
    const b = ends[straight ? i : 1 - i], up = new THREE.Vector3(0, 0, Math.max(0.3, (b.z - a.z) * 0.4));
    joints.add(thin([a, a.clone().add(up), b.clone().sub(up), b], LEAD_R, i ? stemBlackMat : stemRedMat));
    const solder = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), legMat);
    solder.position.copy(b);
    joints.add(solder);
  });
  joints.add(hotGlue(...glue));
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
let holderPose = -1;
/** the battery holder's last two steps: tabs spring free and the flap folds back, then the cell tips up and slides out */
function applyHolder() {
  const t = state.explode * 100, now = t + doorHand.at / 1000;
  if (now === holderPose) return;
  holderPose = now;
  const kFlap = STEP_OF.holderFlap, kCell = STEP_OF.battery;
  const p = Math.max(clamp01(t - (kFlap - 1)), doorHand.at), q = clamp01(t - (kCell - 1));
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
scene.onBeforeRender = (renderer, scene, camera) => { const together = state.explode * 100 < STEP_OF.led - 0.95; joints.visible = together; applyHolder(); aimGlow(camera); };
// A fairy light, in mm (estimates: the drop is read from a photo of the string, the LED is a common small part). A clear drop of epoxy, round on
// top, that slowly gets thinner down to the two wires. In it an LED is soldered across the gap between the wires. It shines to one side, +x;
// from the other side you see its small square body. z = 0 is the middle of the LED.
const LED_DROP = { r: 1.2, up: 1.75, down: 5.2, neck: 0.36 };
const DROP = (() => {
  const { r, up, down, neck } = LED_DROP, pts = [];
  for (let i = 0; i <= 20; i++) { const u = i / 20, s = u * u * (3 - 2 * u); pts.push([neck + (r - neck) * (0.45 * u + 0.55 * s), -down + down * u]); }
  for (let i = 1; i <= 14; i++) { const a = (i / 14) * (Math.PI / 2); pts.push([r * Math.cos(a), up * Math.sin(a)]); }
  return new THREE.LatheGeometry([[0, -down], ...pts].map(([x, z]) => new THREE.Vector2(Math.max(0, x), z)), 28).rotateX(Math.PI / 2);
})();
const CHIP = { body: new THREE.BoxGeometry(0.55, 1.25, 1.1), window: new THREE.BoxGeometry(0.12, 0.85, 0.8), pad: new THREE.BoxGeometry(0.5, 0.18, 0.8) };
const SHARED = new Set([DROP, ...Object.values(CHIP)]);
function buildLight() {
  for (const c of [...lightBody.children]) { if (c.isMesh && !SHARED.has(c.geometry)) c.geometry.dispose(); lightBody.remove(c); }
  const L = lightOf();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  glue = [2.2, 2.2];
  if (L.id === "double") {
    // about 40 mm, bent into a loop that fits between the petals: one tab at each end
    const half = [[0.65, 3.6], [0.66, 6], [0.9, 9], [1.75, 12.7], [2.7, 16.5], [2.8, 19.5], [1.8, 21.8]];
    lightBody.add(strip([...half.map(([x, z]) => V(-x, 0, z)), V(0, 0, 22.7), ...half.map(([x, z]) => V(x, 0, z)).reverse()]), tab(-0.65, 0, 1.3), tab(0.65, 0, 1.3));
    ends = [V(-0.75, 0, 1.8), V(0.75, 0, 1.8)];
  } else if (L.id === "single") {
    // 25 mm, both tabs side by side at the bottom end. It stands almost straight: about 1 mm of bend in all. The other end is free and just stops in the rubber
    const pts = [0, 0.25, 0.5, 0.75, 1].map((s) => V(1.1 * s * s, 0, 3.6 + 25 * s));
    lightBody.add(strip(pts), tab(0, -0.55, 0.6), tab(0, 0.55, 0.6));
    ends = [V(0, -0.65, 1.8), V(0, 0.65, 1.8)];
  } else if (L.id === "stamens") {
    // Three fairy lights, each cut from the string with its own pair of thin wires, and each a different length. Each stands in one of the four open
    // sides of the flower and is turned its own way, so you see the lit side of one and the back of another. They come together at the base, where the six wires meet the two leads.
    ends = [V(-0.9, 0, 1), V(0.9, 0, 1)];
    [[19.5, 2.2, -0.1, 0.9], [23, 2.4, 1.65, 2.6], [17, 1.8, 3.25, -0.5]].forEach(([top, out, a, turned], n) => {
      const at = (r, z) => V(Math.cos(a) * r, Math.sin(a) * r, z), curve = new THREE.CatmullRomCurve3([at(0.6, 2.6), at(0.65, 6.5), at(0.65 + (out - 0.65) * 0.45, 6.5 + (top - 6.5) * 0.55), at(out, top)]);
      const up = curve.getTangent(1), side = V(0, 0, 1).cross(at(1, 0)).normalize().applyAxisAngle(up, turned), face = side.clone().cross(up).normalize();      // the way the LED shines; turned 0 is straight out from the middle
      const light = new THREE.Group(), body = new THREE.Mesh(CHIP.body, chipMat), glass = new THREE.Mesh(CHIP.window, tipMat), halo = new THREE.Sprite(tipGlowMats[n]);
      light.position.copy(curve.getPoint(1));
      light.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(face, side, up));
      glass.position.x = 0.3;
      const place = (m) => { m.position.applyQuaternion(light.quaternion).add(light.position); m.quaternion.copy(light.quaternion); lightBody.add(m); };
      const pads = [-0.68, 0.68].map((y) => { const pad = new THREE.Mesh(CHIP.pad, legMat); pad.position.y = y; return pad; });
      [body, glass, ...pads, new THREE.Mesh(DROP, dropMat)].forEach(place);
      halo.position.copy(light.position).addScaledVector(face, 0.9);
      halo.userData = { at: halo.position.clone(), face };
      lightBody.add(halo);
      // the two wires: apart at the LED, one at each end of it, then close together out of the drop, in a light twist, and on to the two contacts
      const long = curve.getLength(), drop = LED_DROP.down / long;
      ends.forEach((end, k) => {
        const sign = k ? 1 : -1, path = [];
        for (let i = 0; i <= 26; i++) {
          const u = i / 26, p = curve.getPointAt(u), q = curve.getTangentAt(u), y = side.clone(), x = y.clone().cross(q).normalize();
          const open = clamp01((u - (1 - drop)) / drop) ** 1.6, turn = ((1 - u) * long) / 5 * Math.PI * 2 * (1 - open), gap = 0.17 + (0.62 - 0.17) * open;
          path.push(p.addScaledVector(y, sign * gap * Math.cos(turn)).addScaledVector(x, sign * gap * Math.sin(turn)));
        }
        path.push(light.position.clone().addScaledVector(side, sign * 0.66).addScaledVector(up, 0.35));
        lightBody.add(thin([end, end.clone().lerp(path[0], 0.5).add(V(0, 0, 0.2)), ...path], 0.1, tabMat));
      });
    });
    glue = [1.6, 1.9];
  } else {
    // 5 mm through-hole package: flange, body, dome, up where the petals leave room for it; legs down into the calyx
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 1, 28), epoxyMat);
    flange.rotation.x = Math.PI / 2; flange.position.z = 18;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 5.6, 28, 1, true), epoxyMat);
    body.rotation.x = Math.PI / 2; body.position.z = 21.3;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), epoxyMat);
    dome.rotation.x = Math.PI / 2; dome.position.z = 24.1;
    lightBody.add(flange, body, dome, ...legs([-1.27, 1.27], 0, 19.5));
    ends = [V(-1.27, 0, 0.2), V(1.27, 0, 0.2)];
    glue = [2.4, 2.4];
    // the chip as the lens shows it: a small bright point in the dome
    const die = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12), dieMat);
    die.position.set(0, 0, 22.6);
    lightBody.add(die);
  }
  lightBody.traverse((o) => { o.renderOrder = 1; });          // after the see-through petals, so the light stays clear behind them
  lamp.place(LIGHT_FROM + CAST[L.id].spot[0], ...CAST[L.id].spot.slice(1));
  petalMat.userData.cast.light(L.id);
  if (shapeOn) aimCast(polyWindow, CAST[L.id], shapeOn.windows, FLOWER_UP - CORNER);
  joinLight();
  markDirty();
}
// Each light shines up and out of the flower, strongest along its axis, and the petals stop it: they cast shadows. Where it falls inside the
// charm, and where its lamp sits: CAST in ../shared/light-cast.js. Size (mm) and strength of the glare: side, from the side in the flower, where it must
// not reach past the petals; bare, from the side with the flower taken off; down, when you look straight down into the light.
// tip and heart: how far up the glare sits, seen from above and from the side.
// strength: how much more light than the others it puts on the petals. The color LED colors the whole flower, as in Skyler's video of it.
const LAMP = {
  double: { tip: 21.5, heart: 14, side: [9, 0.12], bare: [30, 0.16], down: [30, 0.45] },
  single: { tip: 28, heart: 16, side: [8, 0.12], bare: [32, 0.16], down: [26, 0.45] },
  rgb: { tip: 24, heart: 22.6, side: [9, 0.35], bare: [22, 0.45], down: [38, 0.8], strength: 1.6 },
  stamens: { side: [5.5, 0.35], bare: [9, 0.4], down: [9, 0.4] },
};
let gone = 0;                                                // how far the charm has faded, for the see-through view: 0 to 1
const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softGlow, color: 0x000000, ...GLOW }));
ledGroup.add(glowSprite);
/** just before each picture: how much light the charm still gets, and the glare, which depends on where you look from */
const ledAt = new THREE.Vector3(), ledAxis = new THREE.Vector3(), toEye = new THREE.Vector3(), flowerAt = new THREE.Vector3();
function aimGlow(camera) {
  const { side, bare, down, tip = 0, heart = 0 } = LAMP[lightOf().id];
  ledAxis.set(0, 0, 1).transformDirection(ledGroup.matrixWorld);
  ledAt.setFromMatrixPosition(ledGroup.matrixWorld);
  toEye.setFromMatrixPosition(camera.matrixWorld).sub(ledAt).normalize();
  const into = Math.max(0, toEye.dot(ledAxis)) ** 8;       // 1 straight down into the light, under a third from 30 degrees off
  const apart = clamp01(flowerAt.setFromMatrixPosition(flowerGroup.matrixWorld).distanceTo(ledAt) / 25 - lightUp() / 25), off = Math.max(gone, apart);      // the flower is taken off, or faded out
  petalMat.emissive.copy(inFlower).multiplyScalar(1 - apart);
  lamp.light([lampColor], 1 - apart);
  polyWindow.emissive.copy(inFlower).multiplyScalar(0.4 * (1 - apart));      // 0.4: the mean glow of its windows
  const shut = isPolytope() ? off : 1;                       // a polytope is closed: its light only shows through its windows
  const mix = (k) => { const a = side[k] + (bare[k] - side[k]) * off; return a + (down[k] - a) * into; };
  const size = mix(0), power = mix(1) * shut, halos = lightBody.children.filter((o) => o.isSprite);
  // glare is in the eye and not on the petals: looking in, it lies over them; from the side, it stays inside and they cover it
  glowSprite.userData.at = new THREE.Vector3(0, 0, heart + (tip - heart) * into);
  const eye = ledGroup.worldToLocal(toEye.setFromMatrixPosition(camera.matrixWorld));
  for (const s of halos.length ? halos : [glowSprite]) {
    const { at } = s.userData;                             // toward the eye along its own line of sight, so it stays on its light
    s.position.copy(at).addScaledVector(eye.clone().sub(at).normalize(), 26 * into);
    s.scale.setScalar(size);
    s.updateMatrixWorld(true);
  }
  // a stamen shines to one side: from behind, only a little light comes round its LED
  halos.forEach((s) => s.material.color.copy(glare).multiplyScalar(power * (0.12 + 0.88 * THREE.MathUtils.smoothstep(eye.clone().sub(s.userData.at).normalize().dot(s.userData.face), -0.35, 0.7))));
  glowSprite.material.color.copy(glare).multiplyScalar(halos.length ? 0 : power);
  epoxyMat.emissiveIntensity = 1 + 1.4 * into;
}
// The calyx holds the flower on the stem. Under the lily it is the printed cup (../shared/calyx.js), on the last, straight part of the stem.
// A polytope has no cup yet: a drawn joint goes from the stem over to it with no step, and bends with the stem (../shared/joint.js).
const calyxMesh = new THREE.Mesh(undefined, calyxMat);
let cup = null, joint = null, calyxFits = "";
const getCup = () => loadCalyx("stem").then((shape) => { cup = shape; calyxFits = ""; buildStem(); }).catch((err) => showError("The cup under the charm did not load.", err, getCup));
/** the calyx on a stem this thick, whose end is at tip and points along turn */
function fitCalyx(r, curve, tip, dir, turn) {
  const fits = `${r} ${shapeOn?.id}`;
  if (fits !== calyxFits) {
    joint?.shape.dispose();
    joint = shapeOn && { shape: jointGeometry({ stem: () => r, low: shapeOn.end.low, end: shapeOn.end }) };
    if (joint) joint.rest = { position: joint.shape.attributes.position.clone(), normal: joint.shape.attributes.normal.clone() };
    calyxFits = fits;
  }
  calyxMesh.visible = !!(joint || cup);
  if (joint) { calyxMesh.geometry = joint.shape; calyxMesh.position.set(0, 0, 0); calyxMesh.quaternion.identity(); layAlong(joint.shape, joint.rest, curve); }
  else if (cup) { calyxMesh.geometry = cup; calyxMesh.position.copy(tip).addScaledVector(dir, -CALYX_SEAT.stem); calyxMesh.quaternion.copy(turn); }
}
parts.calyx.group.add(calyxMesh);
getCup();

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
  if (stemMesh) { stemMesh.traverse((m) => m.geometry?.dispose()); parts.stem.group.remove(stemMesh); }
  const r = stemR();
  stemMesh = new THREE.Mesh(braidTube(new THREE.TubeGeometry(curve, 120, r, 20, false), stemLen(), r), stemMat);
  stemMesh.userData.core = curve;
  // the end of it in the hole of the case, down in the glue
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, HOLE_IN + 0.1, 24, 1, true), r > STEM_R ? calyxMat : stemMat), wide = r > STEM_R ? r + 0.2 : r;
  foot.rotation.x = Math.PI / 2; foot.scale.set(wide, 1, wide);
  foot.position.copy(pts[0]); foot.position.z -= HOLE_IN / 2 - 0.05;
  stemMesh.add(foot);
  if (r > STEM_R) {                                      // a short piece of heat shrink holds the lower end of the sleeve; the calyx holds the upper end
    const low = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => curve.getPointAt(((i / 8) * 10) / stemLen())));
    stemMesh.add(new THREE.Mesh(new THREE.TubeGeometry(low, 16, r + 0.2, 20, false), calyxMat));
  }
  parts.stem.group.add(stemMesh);
  // the aluminium wire and the twisted red and black leads, all the way up inside the cover
  // the holder comes with its leads, so the core is part of the holder; the heat shrink slides off it
  if (stemWires) { stemWires.traverse((m) => m.geometry?.dispose()); parts.holder.group.remove(stemWires); }
  stemWires = new THREE.Group();
  leadTips = [];
  stemWires.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.45, 6, false), stemAlMat));
  for (const [m, phase] of [[stemRedMat, 0], [stemBlackMat, Math.PI]]) {
    const pts = twistPoints(curve, 0, 1, LEAD_COIL, phase, LEAD_PITCH);
    leadTips.push(pts.at(-1).clone());
    stemWires.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, LEAD_R, 6, false), m));
  }
  parts.holder.group.add(stemWires);
  const tip = curve.getPoint(1);
  const dir = curve.getTangent(1).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  // the flower, its cup and the LED ride on the end of the stem
  fitCalyx(r, curve, tip, dir, q);
  for (const id of ["flower", "led"]) {
    const g = parts[id].group.children[0];
    g.position.copy(tip);
    g.quaternion.copy(q);
  }
  flowerGroup.position.addScaledVector(dir, FLOWER_UP);
  ledGroup.position.addScaledVector(dir, FLOWER_UP + lightUp());
  joinLight();
  // take apart along the stem's end, not straight up
  // the light and the flower come well apart, so the light shows clear of the petals
  PART_INFO.flower.explode = dir.clone().multiplyScalar(68).toArray();
  PART_INFO.led.explode = dir.clone().multiplyScalar(8).toArray();
  // the heat shrink slides off sideways, square to the stem, so the bare core shows beside it; the calyx goes the other way
  const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir);
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  side.normalize();
  PART_INFO.stem.explode = side.clone().multiplyScalar(16).toArray();
  PART_INFO.calyx.explode = side.clone().multiplyScalar(-15).addScaledVector(dir, 3).toArray();
  for (const id of ["flower", "led", "calyx", "stem"]) parts[id].ready = true;
  applyExplode();
  markDirty();
}

// ---------------------------------------------------------------- finish, colour, glow
const swatch = () => choices("color", COLOR_FALLBACK).find((c) => c.id === state.color)?.swatch ?? ROLLS["inland-white"].hex;
/** which holographic design the finish has, or -1 */
const holoDesign = () => HOLO.indexOf(state.finish.replace(/^holo-/, ""));
function applyFlower() {
  // look 1 is the approved drawing; every other one grows from its number
  dress(state.petals, swatch(), state.look === "1" ? null : [lookSeed("hyphi", state.look)]).catch((err) => showError("That pattern did not load.", err, applyFlower));
  polyFrame.color.set(swatch());
  const f = state.finish;
  // a holographic plate prints plain gloss; its design only shows where the light catches it
  petalMat.roughness = f === "textured" ? 0.88 : 0.3;
  // The gloss and the grain are always there, and only their strength changes: with one of them left out, the graphics card has to build another program.
  petalMat.clearcoat = f === "textured" ? 1e-4 : 0.8;
  petalMat.clearcoatRoughness = 0.12;
  const { uHolo, uHoloDesign } = petalMat.userData.holo, design = holoDesign();
  uHolo.value = design >= 0 ? SHEEN : 0;
  uHoloDesign.value = Math.max(0, design);
  petalMat.bumpScale = f === "textured" ? 1.2 : 0;
  applyGlow();
}
const BLACK = new THREE.Color(0);
const hsl = new THREE.Color();
// The color-cycling LED, as in Skyler's video of it (Dec 28): it starts on red, holds each color, then fades straight into the next one with no dark
// gap. One round takes about 41 seconds. It has three chips, red, green and blue; the numbers are how bright each one is.
const CYCLE = { hold: 3, fade: 2.83, colors: [[1, 0, 0.06], [0, 1, 0.08], [0.02, 0.02, 1], [1, 0.72, 0], [0, 0.5, 1], [0.42, 0, 1], [0.78, 0.9, 1]].map((c) => new THREE.Color().setRGB(...c)) };
let cycleFrom = performance.now();                         // it starts again each time it is switched on, like the real one
function cycleNow(t) {
  const { hold, fade, colors } = CYCLE, at = (Math.max(0, t - cycleFrom) / 1000 / (hold + fade)) % colors.length, i = Math.floor(at);
  return hsl.lerpColors(colors[i], colors[(i + 1) % colors.length], ease(clamp01(((at - i) * (hold + fade) - hold) / fade)));
}
/** the color of the light right now; the color-cycling LED changes it every frame. Reduced motion: it stays red */
function lightNow(t) {
  const L = lightOf();
  if (L.id !== "rgb" || !state.power) return new THREE.Color(L.color);
  return reduceMotion.matches ? CYCLE.colors[0] : cycleNow(t);
}
const inFlower = new THREE.Color(0);                       // the light that the charm gets from inside
const lampColor = new THREE.Color(0);                      // the light of the lamp on the petals it sees
const LAMP_POWER = 6.5, THROUGH = 5.2, PALE = new THREE.Color(0xfff0d8);                    // how strong the lamp is, and how much of it comes through the petals (by eye)
const glare = new THREE.Color(0);                          // the colour of the glare, black while the light is off
function paintGlow(t = performance.now()) {
  const on = state.power, color = lightNow(t), strength = (LAMP[lightOf().id].strength ?? 1) * evenly(color);
  const lit = (c, m, k) => c.copy(on ? m : BLACK).multiplyScalar(on ? k : 0);
  // The LED itself is a small, very bright point. What is around it stays low enough to keep its colour and its shape.
  lit(ledMat.emissive, color, 3.6);
  ledMat.color.setHex(RUBBER).multiplyScalar(on ? 0.4 : 1);
  lit(tipMat.emissive, color, 9);
  lit(dropMat.emissive, color, 0.7);
  lit(dieMat.emissive, color, 9);
  lit(epoxyMat.emissive, color, 0.8);
  lit(glare, color, 1);
  // the plastic spreads the light of a filament, so on the petals it looks paler than the filament itself
  if (lightOf().id !== "rgb") color.lerp(PALE, 0.22);
  lit(inFlower, color, THROUGH * strength);
  lit(lampColor, color, isPolytope() ? 0 : LAMP_POWER * strength);
  markDirty();
}
function applyGlow() {
  stage.room(state.power);
  paintGlow();
}

// ---------------------------------------------------------------- UI
function fillOptions() {
  for (const [id, fallback] of [["color", COLOR_FALLBACK], ["finish", FINISH_FALLBACK], ["topper", TOPPER_FALLBACK], ["petals", PETALS_FALLBACK], ["case", CASE_FALLBACK], ["edge", EDGE_FALLBACK], ["back", BACK_FALLBACK], ["cover", COVER_FALLBACK], ["covercolor", COVER_COLOR_FALLBACK], ["light", LIGHTS]]) {
    fillSelect($(id), (["petals", "finish"].includes(id) && isPolytope()) || (id === "color" && state.petals === "stargazer" && !isPolytope()) ? [] : choiceEntries(choices(id, fallback).filter((c) => isOffered(c, state))), state[id]);      // only the lily has petals and a finish, and Stargazer has its own colors
  }
  stage.refreshInfo();
}
$("color").onchange = () => { state.color = $("color").value; applyFlower(); writeHash(); stage.refreshInfo(); syncBuy(); };
$("finish").onchange = () => { state.finish = $("finish").value; applyFlower(); writeHash(); stage.refreshInfo(); };
const showTopper = () => applyTopper().then(() => refit(false)).catch((err) => showError("That top did not load.", err, showTopper));
$("topper").onchange = () => { state.topper = $("topper").value; if (checkChoices()) buildLight(); fillOptions(); showTopper(); applyGlow(); writeHash(); stage.refreshInfo(); syncBuy(); };
$("petals").onchange = () => { state.petals = $("petals").value; fillOptions(); applyFlower(); writeHash(); stage.refreshInfo(); syncBuy(); };
/** the same pattern, drawn anew: another flower with it */
function redraw() {
  state.look = String((Number(state.look) % MAX_LOOK) + 1);
  applyFlower(); writeHash(); stage.refreshInfo();
}
$("case").onchange = () => { state.case = $("case").value; applyCase(); writeHash(); stage.refreshInfo(); };
$("edge").onchange = () => { state.edge = $("edge").value; loadEdge().catch((err) => showError("That edge did not load.", err, () => location.reload())); writeHash(); stage.refreshInfo(); syncBuy(); stage.look(["front", "back", "switch"], [1, -0.55, 0.3]); };       // turned, so that the edge shows
/** the cover of the stem; the calyx has the same color */
function applyCover() {
  const hex = parseInt((choices("covercolor", COVER_COLOR_FALLBACK).find((c) => c.id === state.covercolor)?.swatch ?? "#15151a").slice(1), 16);
  paintCover(stemMat, coverOf(), hex);
  paintCover(calyxMat, "shrink", hex);
  markDirty();
}
$("cover").onchange = () => { state.cover = $("cover").value; applyCover(); buildStem(); writeHash(); stage.refreshInfo(); syncBuy(); };
$("covercolor").onchange = () => { state.covercolor = $("covercolor").value; applyCover(); writeHash(); stage.refreshInfo(); syncBuy(); };
let lenFrame = 0;
$("len").oninput = () => {
  state.len = $("len").value;
  syncLen();
  cancelAnimationFrame(lenFrame);
  lenFrame = requestAnimationFrame(() => buildStem());
};
$("len").addEventListener("change", () => { writeHash(); stage.refreshInfo(); refit(false); });
function syncLen() { $("len").value = stemLen(); $("len-out").textContent = $("length").dataset.now = `${stemLen() / 10} cm`; }
/** colors that take turns across a part, slanting. base: the color of its material */
function strands(g, colors, base) {
  const p = g.attributes.position, out = new Float32Array(p.count * 3), c = new THREE.Color();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, [a, b] = ["x", "y", "z"].sort((q, r) => max[r] - min[r] - (max[q] - min[q]));      // the two long sides of it
  for (let i = 0; i < p.count; i++) {
    const at = { x: p.getX(i), y: p.getY(i), z: p.getZ(i) }, u = (((at[a] - min[a]) + 0.35 * (at[b] - min[b])) / (max[a] - min[a])) * 1.5 * colors.length / 1.35, k = Math.floor(u) % colors.length, w = u % 1;
    c.copy(colors[k]).lerp(colors[(k + 1) % colors.length], Math.min(1, Math.max(0, (w - 0.35) / 0.3)));
    out.set([c.r / Math.max(base.r, 1e-3), c.g / Math.max(base.g, 1e-3), c.b / Math.max(base.b, 1e-3)], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
}
/** the case body and the logo and name set into its front */
function applyCase() {
  const c = caseOf();
  caseMat.color.set(c.swatch); backMat.color.set(c.swatch); switchMat.color.set(c.swatch);
  inlayMat.color.set(c.accent ?? c.swatch);
  // a strand with more colors: they run across the logo and the name. The color of a corner goes over the color of the material, so it is written as a part of that
  const strand = strandOf("glow-flora-clip", "case", state.case);
  if (inlayMat.vertexColors !== !!strand) { inlayMat.vertexColors = !!strand; inlayMat.needsUpdate = true; }
  Object.assign(inlayMat, strand ? { roughness: 0.32, metalness: 0.15 } : { roughness: 0.5, metalness: 0 });      // silk shines
  if (strand) parts.front.group.traverse((m) => { if (m.isMesh && m.material === inlayMat) strands(m.geometry, strand.map((hex) => new THREE.Color(hex)), inlayMat.color); });
  markDirty();
}
$("light").onchange = () => { state.light = $("light").value; cycleFrom = performance.now(); buildLight(); applyGlow(); writeHash(); stage.refreshInfo(); syncBuy(); };
setupShare($("share"), hash);
/** only the pattern of the petals is grown here */
const grows = () => GROWN.includes(state.petals) && !isPolytope();
const newLook = () => { const was = state.look; do state.look = String(1 + Math.floor(Math.random() * MAX_LOOK)); while (state.look === was); applyFlower(); writeHash(); };
setupRandom({ stage, also() { if (grows()) newLook(); }, regrow: newLook, grows });

// ---------------------------------------------------------------- details, on the model itself
// Facts from the product page, the print files and the assembly steps, and only what is settled there.
const LIGHT_SAYS = {
  double: "The light is a warm LED filament, bent into a loop.", single: "The light is a warm LED filament that stands almost straight.",
  rgb: "The light is one LED that fades through seven colors by itself.", stamens: "The light is three fairy lights on thin wires, like stamens.",
};
const labelOf = (id, fallback) => (choices(id, fallback).find((c) => c.id === state[id])?.label ?? "").toLowerCase();
/** places in the frame of the case (x, y, z of the print files), on this part, in the world */
const onCase = (part, list) => () => { const { group } = parts[part]; group.updateWorldMatrix(true, false); return list().map((p) => new THREE.Vector3(...p).applyMatrix4(COVER).applyMatrix4(group.matrixWorld)); };
const slider = new THREE.Box3();
const BACK_SAYS = {
  clip: ["A clip for bags, costumes, tents and gear. The back slides off, so you can swap it.", "Tap the clip to open it."],
  magnet: ["A magnet in place of the clip, for things made of steel."],
  blank: ["A plain back, so you can attach it your own way.", "It is the slimmest one."],
};
const off = (id) => () => (state.explode > 0 && parts[id].ready && parts[id].group.visible ? [id] : []);
// a back you only looked at goes away again with the tags
details = createDetails({ stage, closed: () => { if (!backsOf(state.back).includes(backs.on)) showBack(true); }, items: [
  { name: "Charm", at: ["flower"], from: [0.5, -0.9, 0.7],
    text: () => (isPolytope() ? `A simple ${labelOf("topper", TOPPER_FALLBACK)} that glows from the inside.` : "A folded lily that glows from the inside."),
    more: () => [LIGHT_SAYS[lightOf().id], isPolytope() ? "3D printed flat, then folded up." : "3D printed flat, then folded by hand in Boulder."] },
  { name: "Posable stem", text: "Bend it the way you like. It stays there.", at: ["stem"], from: [0.62, -0.95, 0.35],
    more: () => ["An aluminum wire inside holds the bend.", `This one is ${stemLen() / 10} cm long, in ${coverOf() === "nylon" ? "braided nylon" : "heat shrink"}.`] },
  { name: "Switch", text: "Slide it to switch the light on or off.", from: [0.45, -0.85, 0.75], show: ["front", "back", "switch"],
    at: onCase("switch", () => { if (switchSlide.children[0]) slider.setFromBufferAttribute(switchSlide.children[0].geometry.attributes.position); return [[switchSlide.position.x + (slider.min.x + slider.max.x) / 2, slider.max.y, 3.5]]; }),
    more: ["No app and no setup."],
    act: { label: () => (state.power ? "Switch it off" : "Switch it on"), run: () => { flipLight(); stage.refreshInfo(); } } },
  { name: "Case", text: "Holds the battery and the switch.", from: [0.62, -0.95, 0.35], show: ["front", "back", "switch"],
    at: () => [...onCase("front", () => [[-10.4, -5, -0.8], [10.4, -5, -0.8], [-10.8, 3, -0.8], [10.8, 3, -0.8], [0, -11.6, -0.8]])(), ...onCase("back", () => [[-10.4, 3, 8.6], [10.4, 3, 8.6], [0, 12, 8.6], [-15.2, 4, 4], [15.2, 4, 4]])()],
    more: () => ["3D printed in PLA, a plastic made from plants.", `About 3 cm wide and 4 cm high${edgeOf() === "smooth" ? "" : `, with a ${labelOf("edge", EDGE_FALLBACK)} edge`}.`] },
  { name: "Battery", text: "Runs on one CR2032 coin cell, inside the case.", from: [0.3, -1, 0.2], show: ["front", "back", "switch"], inside: true,
    at: () => [coin.getWorldPosition(new THREE.Vector3())],
    trace: () => { coin.updateWorldMatrix(true, false); return [Array.from({ length: 48 }, (_, i) => new THREE.Vector3(10 * Math.cos((i / 48) * 2 * Math.PI), 0, 10 * Math.sin((i / 48) * 2 * Math.PI)).applyMatrix4(coin.matrixWorld))]; },
    more: ["The back comes off, so you can change the battery yourself.", "Keep coin cells away from children."],
    act: { label: () => (doorHand.open ? "Close it up" : "Open it up"), run: () => (doorHand.open ? openBack(false) : openDoor(true)) } },
  { name: "Swappable back", from: [-0.8, 1, 0.42], show: ["front", "back", "switch", "clip"], at: () => [backs.on === "clip" ? "clip" : "back"],
    text: () => BACK_SAYS[backs.on][0], more: () => [BACK_SAYS[backs.on][1], "The arms of the back bend out, and it slides off the bottom."], trace: () => backs.magnets(),
    act: { label: () => `Swap to ${BACKS[backs.next].toLowerCase()}`, run: () => backs.show(backs.next, state.explode > 0) } },
  // the parts that show once they are off
  { name: "Light", at: off("led"), text: () => LIGHT_SAYS[lightOf().id] },
  { name: "Calyx", at: off("calyx"), text: "Joins the stem to the charm." },
  { name: "Tape", at: off("tape"), text: "Foam tape holds the clip on the back." },
  { name: "Battery door", at: off("holderFlap"), text: "Holds the coin cell in its place." },
] });

// a choice that is not sold yet can be looked at, but not ordered
let sale = { on: false, text: "Add to cart" };
function syncBuy(now = sale) {
  sale = now;
  const waits = (catalogProduct?.options ?? []).map((o) => o.choices.find((c) => c.id === state[o.id])).filter((c) => c?.soon), soon = waits.length > 0;
  if (sale.on) $("cart-reason").textContent = "";
  $("add-cart").disabled = !sale.on || soon;
  $("add-cart").textContent = soon && sale.text !== "Sold out" ? (waits.every((c) => c.out) ? "Out of stock" : "Coming soon") : sale.text;
}

// cart: Hyphi Stem is on sale, so this adds the options from catalog.json, which set the price
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const catalog = await loadCatalog();
    catalogProduct = catalog.products.find((p) => p.slug === "glow-flora-clip") ?? null;
    const fixed = checkChoices();
    fillOptions();
    buildLight();
    applyCase();
    applyFlower();
    applyCover();
    if (fixed) { hash.settle(); showBack(true); buildStem(); showTopper(); loadEdge().catch(() => {}); }
    stage.refreshInfo();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "" : "Not on sale right now.";
      if (catalogProduct?.status === "coming-soon") syncBuy({ on: false, text: "Coming soon" });
      return;
    }
    if (await soldOut("glow-flora-clip")) {
      syncBuy({ on: false, text: "Sold out" });
      reason.textContent = "This batch is sold out.";
      return;
    }
    syncBuy({ on: true, text: catalogProduct.status === "preorder" ? "Pre-order" : "Add to cart" });
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      const { added, max } = window.HyphiCart.add("glow-flora-clip", { color: state.color, finish: state.finish, topper: state.topper, petals: isPolytope() ? "plain" : state.petals, case: state.case, edge: state.edge, back: state.back, cover: state.cover, covercolor: state.covercolor, light: state.light }, 1, hash.settings());
      reason.textContent = added ? "" : `Your cart already holds ${max}, the most you can order at once.`;
      document.querySelector(".cart-btn")?.click();
    };
  } catch {
    reason.textContent = "Could not check if orders are open. Refresh to try again.";
  }
}

// see-through: the charm and the case fade, so you see the light, the battery, its holder, the switch and the wires
createExplore({
  stage, state, steps: STEPS, tags: () => details,
  shell: () => [petalMat, polyFrame, polyWindow, caseMat, inlayMat, backMat, flapMat, [holderMat, 0.3]],
  faded(v) { gone = v; lamp.stop(1 - v); },
});
createLights({ stage, on: () => state.power, flip: flipLight, note: () => `${lightName()}. The switch is on the case.`, opens: [
  { label: () => (backHand.open ? "Close back" : "Open back"), run: () => openBack() },
  { label: () => (doorHand.open ? "Close battery door" : "Open battery door"), run: () => openDoor() },
  { label: () => (state.clipOpen > 0.5 ? "Close clip" : "Open clip"), off: () => backs.on !== "clip" || backHand.open, run: () => { stage.look(["front", "back", "switch"], [-0.8, 1, 0.42]); return toggleClip(); } },
  { label: () => "Bend stem", run: () => { stage.look(null); bendStem(); } },
], shut() { openBack(false, false); if (state.clipOpen > 0.5) toggleClip(); } });

// Explore starts from a Stem that is shut
$("explore").addEventListener("click", () => { if (backHand.open) openBack(false, false); });

stage.warm(() => {
  const nylon = stemMat.clone();
  paintCover(nylon, "nylon", 0x15151a);
  return [nylon, ledMat, tipMat, chipMat, dropMat, epoxyMat, dieMat, tabMat, legMat, polyFrame, polyWindow];
});

// ---------------------------------------------------------------- start
readHash();
checkChoices();
writeHash();
showBack(true);
buildLight();
fillOptions();
syncLen();
applyCase();
applyCover();
stage.refreshInfo();
applyFlower();
clip.open(state.clipOpen);
setupCart();
stage.start();
buildStem();
if (isPolytope()) showTopper();
busy("Loading the case");
loadCase()
  .then(() => { applyExplode(); refit(); })
  .catch((err) => showError("The case did not load.", err, () => location.reload()))
  .finally(() => busy(""));
reduceMotion.addEventListener("change", () => paintGlow());
