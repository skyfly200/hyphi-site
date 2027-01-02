// Hyphi Planter full-page 3D customizer.
// The base is the 14 mm design (hardware/glowflora-home/v2s-shell-redesign, variant E6d3, Dec 29, Skyler's pick): a pot taper from
// 110 mm at the foot to 118 mm at the rim, the shell edge at z 14, a glow band under it that goes down to the table with no
// ribs, an inset lid with a small calyx round a faceted nut, and the USB port, thumb wheel and IR window in the shell wall. The base, glow band and nut are the print files, baked to
// GLB in ./models (v2s_*). The board, frame and collar are the v2r parts. The shell and the lid are drawn here
// from the same numbers as gfh_v2s_model.py, so the seeded pattern can be pressed into them.
// Patterns grow in ./pattern-worker.js, the same code as the print files. Units are mm, z up.
import * as THREE from "three";
import { LILY, plainMap } from "../shared/lily.js";
import { plainIfItFails, foldLook } from "../shared/lily-look.js";
import { CAST, castLily, castWindows, aimCast } from "../shared/light-cast.js";
import { petalLamp, evenly } from "../shared/lamp.js";
import { GROWN } from "../shared/petal-grow.js";
import { petalsNow, PETALS, PETAL_COLORS, patterned, inFlower, hexOf } from "../shared/petals.js";
import { BRANCH_END, CALYX_SEAT, loadCalyx } from "../shared/calyx.js";
import { cornerEnd, jointGeometry, layAlong } from "../shared/joint.js";
import { HOLE, POLYTOPES, WINDOW, loadPolytope } from "../shared/polytope.js";
import { COVERS, COVER_COLORS, NYLON_MORE, braidTube, coverColors, paintCover } from "../shared/cover.js";
import { HOLO, holographic, holoLight } from "../shared/holo.js";
import { createDetails } from "../shared/details.js";
import { oneOf, openIn, setupRandom } from "../shared/random.js";
import { partOut, stepsOf } from "../shared/stepper.js";
import { createExplore, createLights } from "../shared/panels.js";
import { availability } from "../../products/availability.js";
import { ROLLS } from "../../products/filaments.js";
import { $, reduceMotion, randomSeed, fillSelect, choiceEntries, priceTag, lookStepper, seedInput, cleanSeed, latestOnly, soldOut, loadCatalog, filamentEntries, hashState, clear, glowTexture, loadGlb, GLOW, setupShare, createStage, workerClient } from "../shared/stage.js";
import { seedDigest } from "../src/seed.js";
import { lookSeed, MAX_LOOK } from "../shared/look.js";
import { PLANTER } from "../shared/sizes.js";

// ---------------------------------------------------------------- case geometry (v2s E6d3, gfh_v2s_model.py; the shell is the same as in E4)
const R0 = 55, R1 = 59;                         // pot taper: foot and top radius
const NUT_SEAT = 84, LID_Z0 = 81.6;             // v2r: the collar and lid underside do not change
const DS = 1.0, DT = 0.8;                       // the design depths (side, top) that set the shell and lid
const TOP = NUT_SEAT + DT;                      // lid top, 84.8
const NUT_TOP = 113;                             // models/v2s_nut.glb
const INSET = 2, RIM_TOP = TOP + INSET;         // the lid sits 2 mm below the shell rim
const LIP_OUT = 1.5, LIP_H = 8, RIM_W = 5;      // pot lip and the flat rim ring
const S0 = 14;                                  // shell bottom edge, all the way round
const LIP_R = 103.4 / 2, SK = LIP_R + 0.1;      // glow band lip under the shell
const PLATE_R = 50.3, MIN_WALL = 2;
const Rz = (z) => R0 + ((R1 - R0) * z) / RIM_TOP;
const rIn = (z) => Math.max(Rz(z) - DS - MIN_WALL, PLATE_R + 0.9);
const R_REF = (Rz(26) + Rz(RIM_TOP)) / 2;       // the side pattern is drawn at this radius
const R_SEAT = Math.min(...[0, 1, 2, 3, 4].map((k) => rIn(LID_Z0 + ((TOP - LID_Z0) * k) / 4)), Rz(RIM_TOP) + LIP_OUT - RIM_W);
const R_LID = R_SEAT - 0.1, R_HF = R_LID - 0.9; // lid edge, and the edge of its patterned top
// the center of the lid, measured on the E6d3 lid file
const WELL_R = 9.3, WELL_EDGE = 0.6;            // the calyx well round the nut, and the bevel at its top edge
const SEPAL = [2.4, 8];                         // sepal length, shortest and longest
const R_KEEP = WELL_R + 0.5;                    // the top pattern starts here, so it runs over the sepals, up to the nut
const CALYX_AMP = 2.2;                          // how high the sepals stand at the nut
const SEAM_AZ = Math.PI / 2;                    // where the two ends of the side pattern meet, above the IR window
const deg = THREE.MathUtils.degToRad;
const LED_R = 45.5, LED_N = 12, LED_AZ0 = 15;  // the 12 LEDs on the underside of the board
// openings in the shell wall (az in degrees, z in mm): USB-C slot, thumb wheel window with its dish, IR window
const USB = { az: -90, z: 21.3, w: 12.4, h: 6.8, r: 54 };
const WHEEL = { a0: -67.8, a1: -52.5, z0: 18.3, z1: 21.5, dish: [15, 6, 5.8] };
WHEEL.az = (WHEEL.a0 + WHEEL.a1) / 2; WHEEL.zc = (WHEEL.z0 + WHEEL.z1) / 2;
const IR = { az: 90, z: (18.7 + 1.2 + 25) / 2, h: 25 - 19.9, r: 52.6 };
IR.w = (2 * Math.PI * 52.6 * 6) / 360;
// the pattern fades flat about 1 mm outside each opening (az, z, half width, half height)
const FADES = [[USB.az, USB.z, 9.2, 6.3], [WHEEL.az, WHEEL.zc, 13.2, 5.7], [IR.az, IR.z, 7.4, 6.6]];

// ---------------------------------------------------------------- options
// The first seven are the base patterns from /mnt/project-files/hyphi/patterns/presets.json (home_base_14mm, Dec 22); the last two are from Dec 29. Each one has
// its own pattern size k (mm per pattern unit) and fixed settings, the same as its print files.
const OPTIONS = {
  "voronoi": { label: "Voronoi", pattern: "voronoi", k: 4.5, kTop: 4.0 },
  "hyphae": { label: "Hyphae", pattern: "hyphae", k: 3.5, prm: { attractor_gap: 1.0, influence: 3.6, kill: 0.7, roots: 10, button_roots: 5 } },
  "contours": { label: "Contours", pattern: "contours", k: 4.0 },
  "pebbles": { label: "Pebbles", pattern: "pebbles", k: 2.2 },
  "truchet": { label: "Truchet", pattern: "truchet", k: 4.0 },
  "cellular": { label: "Cellular automata", pattern: "cellular", k: 3.0, prm: { rule: 30 } },
  "moire": { label: "Moire ripples", pattern: "ripples", k: 4.0, prmSide: { wrap: true, pair: 0, spacing: 16 }, prmTop: { wrap: false, pair: 0, spacing: 16 } },
  "panels": { label: "Rippled panels", pattern: "panels", k: 4.5, kTop: 4.0 },
  "petals": { label: "Petals", pattern: "petals", k: 4.0 },
};
const OPTION_IDS = Object.keys(OPTIONS), FIRST_SEVEN = OPTION_IDS.slice(0, 7);      // an "auto" link picks from the seven there were then
const PATTERNS = [...OPTION_IDS.map((id) => [id, OPTIONS[id].label]), ["none", "Smooth"]];
// The two values that leave the pattern to the seed. "any": the seed picks one for each face. "auto": one for both; only links and designs from before Dec 29 hold it.
const BY_SEED = ["any", "auto"];
const FACES = [["both", "Side and top"], ["side", "Side"], ["top", "Top"]];
const BLOOM_FALLBACK = [["3", "3 blooms"], ["4", "4 blooms"], ["5", "5 blooms"]];
const POT_FALLBACK = { black: ["Matte black", ROLLS["inland-black"].hex], gray: ["Gray", ROLLS["inland-gray"].hex], white: ["White", ROLLS["inland-white"].hex], terracotta: ["Terracotta", "#c4693f"] };
// the colors of the flowers, those of the Stem, all with an iridescent finish. Gold is gone: that roll is silk, which does not work for folded flowers
const PAPERS = PETAL_COLORS;
const TOPS = { lily: "Lily", ...POLYTOPES };               // a polytope is drawn as big as the flowers: an estimate, nobody has made one
const EFFECTS = [["solid", "One color"], ["breathe", "Breathe"], ["rainbow", "Rainbow"], ["chase", "Chase"], ["sparkle", "Sparkle"], ["music", "Music"]];

const PARTS = ["blooms", "stems", "nut", "lid", "collar", "shell", "frame", "board", "battery", "band", "base"];

// ---------------------------------------------------------------- take apart, one step at a time
// The order is the v2r assembly order (hardware/glowflora-home/v2-rebuild/README.md, steps 9 to 2) run backwards, with
// the v2s shell and lid in place of the v2r ones and no port bezel. The nut, the lid, the shell and the collar go up along
// the stems and stay under the blooms. The frame, stems and blooms are one piece by then: when that piece lifts off, what hangs on its stems
// goes up with it. At the end the stems come out of the frame and the blooms off the stems. LIFT: how far each step lifts its parts, in mm.
const STEPS = [[], ["nut"], ["lid"], ["shell"], ["collar"], ["frame"], ["battery"], ["board"], ["band"], ["stems"], ["blooms"]];
const RIDE = { nut: ["frame"], lid: ["frame"], shell: ["frame"], collar: ["frame"], stems: ["frame"], blooms: ["frame", "stems"], battery: ["board"] };      // what lifts a part before or after its own step
const LIFT = [0, 126, 104, 80, 30, 65, 16, 38, 22, 34, 30];
const STEP_OF = stepsOf(STEPS);
/** where a part is at take-apart position t (the step number / 100) */
function explodeAt(id, t) {
  if (STEP_OF[id] == null) return { offset: [0, 0, 0] };         // the base stays put
  return { offset: [0, 0, [id, ...(RIDE[id] ?? [])].reduce((up, x) => up + LIFT[STEP_OF[x]] * partOut(t, STEP_OF[x]), 0)] };
}

// ---------------------------------------------------------------- state + URL
const state = {
  seed: "", look: "1", sidePattern: "cellular", topPattern: "cellular", scale: "", depth: "1", blooms: "4", pot: "black", paper: "white", flower: "150", plant: "standard", cover: "shrink", covercolor: "green", top: "lily", petals: "plain",
  power: true, speed: 0.5,
  zones: { f: { effect: "breathe", colour: "#ff6bd5", bright: 0.8 }, r: { effect: "breathe", colour: "#7b5cfa", bright: 0.7 } },
  explode: 0,
};
const hash = hashState(state, { seed: "seed", sp: "sidePattern", tp: "topPattern", size: "scale", depth: "depth", blooms: "blooms", pot: "pot", paper: "paper", look: "look", tips: null, flower: "flower", plant: "plant", cover: "cover", covercolor: "covercolor", top: "top", petals: "petals" }, "glow-flora-home");
// short links: "#d=1.<seed>.<side>.<top>.<size x10>.<depth x10>.<blooms>.<pot>.<paper>.<look>&m=c"; old long links still open
const PATTERN_CODES = { any: "y", auto: "a", voronoi: "v", pebbles: "p", hyphae: "h", contours: "c", truchet: "t", moire: "m", reaction: "r", cellular: "x", panels: "i", petals: "l", none: "n" };
hash.useCompact({ sp: { map: PATTERN_CODES }, tp: { map: PATTERN_CODES }, size: { scale: 10 }, depth: { scale: 10 }, look: { default: "1" },
  tips: { gone: "p" }, flower: { default: "150" }, plant: { default: "standard", map: { standard: "s", open: "o", upright: "u" } },
  cover: { default: "shrink", map: { shrink: "s", nylon: "n" } }, covercolor: { default: "green" }, top: { default: "lily" }, petals: { default: "plain" } });
const okPattern = (p) => Object.hasOwn(OPTIONS, p) || p === "none" || BY_SEED.includes(p);
function readHash() {
  if (location.hash.length > 1) state.sidePattern = state.topPattern = "auto";       // a link that names no pattern leaves it to the seed, as always
  hash.read();
  if (!okPattern(state.sidePattern)) state.sidePattern = "auto";
  if (!okPattern(state.topPattern)) state.topPattern = "auto";
  // size: the side pattern's k in mm. Empty (a new design) takes the chosen pattern's own size.
  const sc = Number(state.scale); state.scale = state.scale !== "" && Number.isFinite(sc) ? String(Math.min(5, Math.max(2, sc))) : "";
  const d = Number(state.depth); state.depth = String(Number.isFinite(d) && state.depth !== "" ? Math.min(1.2, Math.max(0, d)) : DS);
  if (!/^[1-9]$/.test(state.blooms)) state.blooms = "4";     // something that can be drawn
  if (!Object.hasOwn(PAPERS, state.paper)) state.paper = "white";
  if (!Object.hasOwn(PLANTER.flowers, state.flower)) state.flower = "150";
  if (!Object.hasOwn(PLANTER.stems, state.plant)) state.plant = "standard";
  if (!Object.hasOwn(COVERS, state.cover)) state.cover = "shrink";
  if (!Object.hasOwn(COVER_COLORS, state.covercolor)) state.covercolor = "green";
  if (!Object.hasOwn(TOPS, state.top)) state.top = "lily";
  state.petals = petalsNow(state.petals);
  if (!Object.hasOwn(PETALS, state.petals)) state.petals = "plain";
}
/** Blooms and pot against the catalog, once it is here: a link may hold a choice newer than the lists in this file. */
function checkChoices() {
  let fixed = false;
  for (const [id, first] of [["blooms", "4"], ["pot", "black"]]) {
    const list = optionChoices(id);
    if (!list || list.some((c) => c.id === state[id] && (!c.soon || c.preview))) continue;
    state[id] = list.find((c) => c.id === first && !c.soon)?.id ?? list.find((c) => !c.soon)?.id ?? first;
    fixed = true;
  }
  return fixed;
}
const writeHash = hash.write;
const seedValue = () => cleanSeed(state.seed) || "hyphi";
const growSeed = () => lookSeed(seedValue(), state.look);
/** the option a face shows: its own pick, or one picked by the seed */
function optionFor(face) {
  const p = face === "side" ? state.sidePattern : state.topPattern;
  if (p === "none") return null;
  if (Object.hasOwn(OPTIONS, p)) return p;
  if (p === "any") return OPTION_IDS[seedDigest(growSeed(), "glowflorahome.pick.v1|")[face === "side" ? 0 : 1] % OPTION_IDS.length];
  return FIRST_SEVEN[seedDigest(growSeed(), "glowflorahome.top.v1|")[0] % FIRST_SEVEN.length];
}
let sizeFor = null;                // the side option that the size slider was set for
function syncSize() {
  const id = optionFor("side") ?? optionFor("top");
  if (state.scale === "" || (sizeFor && id !== sizeFor)) state.scale = String(id ? OPTIONS[id].k : 4);
  sizeFor = id;
}

// ---------------------------------------------------------------- stage
// one material per part, so a part can fade on its own when another is picked
const potBase = new THREE.MeshStandardMaterial({ color: POT_FALLBACK.black[1], roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
const POT = Object.fromEntries(["shell", "lid", "base", "nut"].map((id) => [id, potBase.clone()]));
POT.lid.vertexColors = true;                 // the shade in the grooves of its top, set in buildCase
const frameBase = new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.6 });
const FRAME = { frame: frameBase.clone(), collar: frameBase.clone() };
const bandMat = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.45, transparent: true, opacity: 0.88 });
const boardMat = new THREE.MeshStandardMaterial({ color: 0x00429a, roughness: 0.5 });
const stemMat = new THREE.MeshStandardMaterial({ color: 0x2c3a2e, roughness: 0.55 });
const jointMat = stemMat.clone();                          // the heat shrink under the flowers, and on the joints of a braided sleeve
const petalMat = foldLook(holographic(castLily(new THREE.MeshPhysicalMaterial({ color: PAPERS.white[1], roughness: 0.42, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 720, emissive: 0x000000, map: plainMap(), aoMap: LILY.folds }), LILY.cast("cone")), LILY.geometry), { curve: 0.65 });
petalMat.userData.cast.light("cone");
petalMat.userData.holo.uHolo.value = 0.6;               // every petal paper here is iridescent, and shows waves where the light catches it
petalMat.userData.holo.uHoloDesign.value = HOLO.indexOf("waves");
const dress = patterned(petalMat, () => markDirty());
const polyFrame = new THREE.MeshStandardMaterial({ roughness: 0.6 }), polyWindow = castWindows(new THREE.MeshStandardMaterial({ color: WINDOW, roughness: 0.5 }));

let holo = null;                                    // the light that shows the iridescent petals
/**
 * The picture of a card. scripts/make-cards.mjs draws them from this page's own model, each on what you have picked so far: the patterns in your
 * color, and the colors in your pattern. The covers of a stem are the Stem's own pictures, because the cover and its colors are the same.
 */
function cardOf(id, value) {
  const is = { ...state, [id]: value }, pattern = id === "pattern" ? value : $("pattern").value || "cellular";
  const charm = () => (is.top !== "lily" ? `shape-${is.top}-${is.paper}` : is.petals === "stargazer" ? "petals-stargazer" : `petals-${is.petals}-${is.paper}`), pot = () => `pot-${pattern}-${is.pot}`, plant = () => `stems-${is.plant}-${is.blooms}`;
  const cover = () => `../../glowflora-clip/cards/cover-${is.cover}-${is.covercolor}`;
  const name = { seeds: () => "seed", pot, pattern: () => `pattern-${pattern}-${is.pot}`, face: () => `face-${value}-${is.pot}`, top: charm, petals: charm, paper: charm, flower: () => `size-${is.flower}`, blooms: plant, plant, cover, covercolor: cover }[id]();
  return new URL(`./cards/${name}.webp`, import.meta.url).href;
}
const stage = createStage({
  cards: { picture: cardOf, press: (id, value) => {
    if (!(id === "petals" ? GROWN.includes(value) : id === "pattern" && value !== "none")) return false;
    $("look-next").click();                                // the picked pattern, pressed again: the next look of the seed
    return true;
  } },
  // click the blooms on the model to switch the lights on and off
  hotspots: { blooms: { also: ["stems"], hint: () => (state.power ? "Turn lights off" : "Turn lights on"), run: () => { state.power = !state.power; updateLights(performance.now()); stage.refreshInfo(); } } },
  partInfo: Object.fromEntries(PARTS.map((id) => [id, {}])),      // explodeAt says where they go
  state,
  floor: [260, 260, -0.2],
  heart: "blooms", room: { on: [0.55, 0.75], off: [1, 1.05] },
  yaw: Math.PI,                    // port to the back
  explodeAt,
  animated: () => animated() || holo?.due(),
  tick: (t) => { holo?.step(); if (animated()) updateLights(t); },
  describe: () => ({ status: `Lights ${state.power ? "on" : "off"}`, price: priceTag(catalogProduct, state) }),
});
const { parts, busy, busyText, showError, clearError, applyExplode, refit, markDirty } = stage;
const lamp = petalLamp(petalMat, stage, LILY.geometry);
lamp.place(30, 1.4);                                       // in the heart of each flower, as in light-cast.js
plainIfItFails(stage);
holo = holoLight({ canvas: $("canvas"), controls: stage.controls }, () => state.blooms > 0);
const call = workerClient(new URL("./pattern-worker.js", import.meta.url), (e) => showError("The pattern engine could not start in this browser.", e));
for (const [id, m] of [...Object.entries(POT), ...Object.entries(FRAME), ["band", bandMat], ["board", boardMat], ["stems", stemMat], ["stems", jointMat], ["blooms", petalMat], ["blooms", polyFrame], ["blooms", polyWindow], ["blooms", jointMat]]) parts[id].materials.add(m);

// ---------------------------------------------------------------- static parts (GLB)
const PART_FILES = {
  base: ["v2s_base"], band: ["v2s_glow_band"], frame: ["plate_a_stem_catch", "plate_b", "plate_c", "spacer_1", "spacer_2", "spacer_3", "catch_cap"],
  collar: ["collar_half_a", "collar_half_b"], nut: ["v2s_nut"], battery: ["ref_battery_18650"], board: ["ref_board_leds", "ref_wires"], stems: ["ref_stem"],
};
const PART_MATS = { base: POT.base, band: bandMat, frame: FRAME.frame, collar: FRAME.collar, nut: POT.nut, stems: jointMat };
const SPECIAL = {
  ref_battery_18650: new THREE.MeshStandardMaterial({ color: 0x3a6fd8, roughness: 0.4 }),
  ref_board_leds: new THREE.MeshStandardMaterial({ color: 0xf6f6f0, roughness: 0.3, emissive: 0x000000 }),
  ref_wires: new THREE.MeshStandardMaterial({ color: 0xb8412d, roughness: 0.5 }),
};
for (const [k, m] of Object.entries(SPECIAL)) parts[k === "ref_battery_18650" ? "battery" : "board"].materials.add(m);

// The main board, from the real board file (scripts/make-planter-board.py). Its plate is drawn here, with the slot for the battery, the slot under the
// controller and the three screw holes. Its print and copper, two pictures, and the parts on it come when they can first be seen.
const BOARD_TOP = 18.7, BOARD_R = 50;
const plate = (() => {
  const shape = new THREE.Shape().absarc(0, 0, BOARD_R, 0, Math.PI * 2);
  for (const [x0, y0, x1, y1] of [[-33.1, 6.1, 33.6, 26.4], [-5.8, -43.8, 5.7, -23.8]]) shape.holes.push(new THREE.Path().moveTo(x0, y0).lineTo(x0, y1).lineTo(x1, y1).lineTo(x1, y0).closePath());
  for (const [x, y] of [[0, 35.5], [-22.6, -22.6], [22.6, -22.6]]) shape.holes.push(new THREE.Path().absarc(x, y, 1.6, 0, Math.PI * 2, true));
  const flat = new THREE.ShapeGeometry(shape, 48), at = flat.attributes.position, uv = flat.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getX(i) / (2 * BOARD_R), 0.5 + at.getY(i) / (2 * BOARD_R));
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 1.7, bevelEnabled: false, curveSegments: 48 }).translate(0, 0, BOARD_TOP - 1.7), boardMat);
  body.userData.face = (map, up) => {
    const m = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ map, roughness: 0.45, side: up ? THREE.FrontSide : THREE.BackSide }));
    m.position.z = up ? BOARD_TOP + 0.02 : BOARD_TOP - 1.72;
    return m;
  };
  return body;
})();
let boardThere = null;
/** the print and the parts of the board. Without them the plate still shows, so a failure stops nothing */
const needBoard = () => (boardThere ??= (async () => {
  busy("Loading the board");
  try {
    const url = (name) => new URL(`./models/${name}`, import.meta.url).href, pictures = new THREE.TextureLoader();
    const [on, top, under] = await Promise.all([loadGlb(url("board.glb")), pictures.loadAsync(url("board-top.png")), pictures.loadAsync(url("board-under.png"))]);
    for (const t of [top, under]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
    on.traverse((m) => { if (m.isMesh) m.material.flatShading = true; });
    on.position.z = BOARD_TOP;
    parts.board.group.add(on, plate.userData.face(top, true), plate.userData.face(under, false));
    markDirty();
  } catch (err) { console.warn("The board did not load.", err); boardThere = null; } finally { busy(""); }
})());

async function loadStaticParts() {
  const jobs = Object.entries(PART_FILES).flatMap(([part, files]) => files.map((f) => [part, f]));
  const scenes = await Promise.all(jobs.map(([, f]) => loadGlb(new URL(`./models/${f}.glb`, import.meta.url).href)));
  jobs.forEach(([part, f], i) => {
    const root = scenes[i];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.material = SPECIAL[f] ?? PART_MATS[part];
    });
    parts[part].group.add(root);
  });
  parts.board.group.add(plate);
  for (const part of Object.keys(PART_FILES)) parts[part].ready = true;
  updateLights(performance.now());
  markDirty();
}

// ---------------------------------------------------------------- shell and lid, with the pattern pressed in
let maps = null;               // { side, top } height maps from the worker
function sample(m, x, y) {
  if (!m) return 1;
  const turn = m.nx - 1, far = (x - m.x0) / (m.stepX ?? m.step), fx = m.round ? ((far % turn) + turn) % turn : far, fy = (y - m.y0) / m.step;
  const i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= m.nx - 1 || j >= m.ny - 1) return 1;
  const tx = fx - i, ty = fy - j, k = j * m.nx + i;
  const a = m.h[k] + (m.h[k + 1] - m.h[k]) * tx;
  const b = m.h[k + m.nx] + (m.h[k + m.nx + 1] - m.h[k + m.nx]) * tx;
  return a + (b - a) * ty;
}
function lathe(points, segs = 192) {
  const g = new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), segs);
  g.rotateX(Math.PI / 2);      // lathe turns round y; the case turns round z
  return g;
}
/** grid surface: rows x cols of points from fn(i, j) -> [x, y, z]. The last column is the first one again, so the light runs on over it. */
function gridSurface(rows, cols, fn) {
  const pos = new Float32Array(rows * cols * 3);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) pos.set(fn(i, j), (j * cols + i) * 3);
  const idx = new Uint32Array((rows - 1) * (cols - 1) * 6);
  let n = 0;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx.set([a, b, d, a, d, c], n); n += 6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const at = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j < rows; j++) {
    const first = j * cols, last = first + cols - 1;
    a.fromBufferAttribute(at, first).add(b.fromBufferAttribute(at, last)).normalize();
    at.setXYZ(first, a.x, a.y, a.z); at.setXYZ(last, a.x, a.y, a.z);
  }
  return g;
}
// side skin: rows from the shell edge to the rim, columns all the way round
const SIDE_COLS = 1153, SIDE_ROWS = Math.round((RIM_TOP - S0) / 0.35) + 1;
const TOP_SEGS = 1025, TOP_RINGS = Math.round((R_HF - WELL_R) / 0.35) + 1;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const wrapDeg = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
/** signed distance (mm) outside a rounded rectangle w x h with corner radius rc, centred on 0 */
function roundRectSd(x, y, w, h, rc) {
  const qx = Math.abs(x) - (w / 2 - rc), qy = Math.abs(y) - (h / 2 - rc);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rc;
}
const HOLE_R = 49;                // how deep an opening looks from outside
/** outside radius of the shell at azimuth azd (deg) and height z, before the pattern */
function shellRadius(azd, z) {
  let r = Rz(z) + LIP_OUT * clamp01((z - (RIM_TOP - LIP_H - LIP_OUT)) / LIP_OUT);   // pot lip, 45 degree underside
  r = Math.min(r, Rz(S0) - 0.6 + (z - S0), Rz(RIM_TOP) + LIP_OUT - 0.8 + (RIM_TOP - z));
  // USB-C slot with a 45 degree countersink
  const tu = deg(wrapDeg(azd - USB.az)) * Rz(z);
  const su = roundRectSd(tu, z - USB.z, USB.w, USB.h, USB.h / 2);
  r = Math.min(r, su >= 0 ? USB.r + su : HOLE_R);
  // thumb wheel: a soft elliptical dish, and the window through it
  const tw = deg(wrapDeg(azd - WHEEL.az)) * Rz(z), [ea, er, ez] = WHEEL.dish;
  const e = 1 - (tw / ea) ** 2 - ((z - WHEEL.zc) / ez) ** 2;
  if (e > 0) r = Math.min(r, 53.4 + er - er * Math.sqrt(e));
  if (wrapDeg(azd - WHEEL.a0) >= 0 && wrapDeg(WHEEL.a1 - azd) >= 0 && z > WHEEL.z0 && z < WHEEL.z1) r = HOLE_R;
  // IR window with a 45 degree flare
  const ti = deg(wrapDeg(azd - IR.az)) * Rz(z);
  const si = roundRectSd(ti, z - IR.z, IR.w, IR.h, 1);
  r = Math.min(r, si >= 0 ? IR.r + si : HOLE_R);
  return r;
}
/** how much of the pattern shows here: 0 at the openings and under the lip, 1 elsewhere */
function patternShare(azd, z) {
  let f = 1 - clamp01((z - (RIM_TOP - LIP_H - LIP_OUT - 1.5)) / 1.5);
  for (const [az, zc, ea, eb] of FADES) {
    const e = Math.hypot((deg(wrapDeg(azd - az)) * Rz(z)) / ea, (z - zc) / eb);
    f *= clamp01((e - 1) / 0.25) ** 2;
  }
  return f;
}
function buildCase() {
  const ds = Number(state.depth), dt = ds * (DT / DS);
  const side = gridSurface(SIDE_ROWS, SIDE_COLS, (i, j) => {
    const th = i / (SIDE_COLS - 1), z = S0 + ((RIM_TOP - S0) * j) / (SIDE_ROWS - 1);
    const a = SEAM_AZ + 2 * Math.PI * th, azd = THREE.MathUtils.radToDeg(a);
    const r = shellRadius(azd, z) - ds * (1 - sample(maps?.side, th * 2 * Math.PI * R_REF, z)) * patternShare(azd, z);
    return [r * Math.cos(a), r * Math.sin(a), z];
  });
  // inside of the shell: flat rim ring, the seat the lid drops into, the inner wall and the bottom edge
  const zl = LID_Z0 - 0.6 - Math.max(1.2, Math.max(rIn(LID_Z0 - 0.6) - (R_SEAT - 1.2), 0) + 0.1);
  const zs = 30 + (rIn(30) - SK);
  const inner = [[Rz(RIM_TOP) + LIP_OUT - 0.8, RIM_TOP], [R_SEAT + 0.6, RIM_TOP], [R_SEAT, RIM_TOP - 0.6], [R_SEAT, LID_Z0], [R_SEAT - 1.2, LID_Z0], [R_SEAT - 1.2, LID_Z0 - 0.6]];
  for (let k = 0; k <= 5; k++) { const z = zl + ((zs - zl) * k) / 5; inner.push([rIn(z), z]); }
  inner.push([SK, 30], [SK, S0], [Rz(S0) - 0.6, S0]);
  // lid: patterned top with the six-sepal calyx round the nut well, then the rim and the underside
  const top = gridSurface(TOP_RINGS, TOP_SEGS, (i, j) => {
    const r = WELL_R + ((R_HF - WELL_R) * j) / (TOP_RINGS - 1), a = (2 * Math.PI * i) / (TOP_SEGS - 1);
    const x = r * Math.cos(a), y = r * Math.sin(a);
    if (j === TOP_RINGS - 1) return [x, y, TOP];
    const lobe = Math.abs(Math.cos(3 * (a - SEAM_AZ - deg(30)))) ** 3;
    const s = clamp01((r - WELL_R) / (SEPAL[0] + (SEPAL[1] - SEPAL[0]) * lobe));
    const g = (1 - s) ** 2 * (1 + 0.6 * s);
    return [x, y, TOP - dt * (1 - sample(maps?.top, x, y)) + CALYX_AMP * g - Math.max(0, WELL_EDGE - (r - WELL_R))];
  });
  const well = gridSurface(2, TOP_SEGS, (i, j) => {
    const a = (2 * Math.PI * i) / (TOP_SEGS - 1), x = WELL_R * Math.cos(a), y = WELL_R * Math.sin(a);
    if (j === 0) return [x, y, NUT_SEAT];
    const p = top.attributes.position;
    return [x, y, p.getZ(i)];
  });
  const lidRest = [[R_HF, TOP], [R_LID - 0.8, TOP], [R_LID, TOP - 0.8], [R_LID, LID_Z0], [6.2, LID_Z0], [6.2, NUT_SEAT], [WELL_R, NUT_SEAT]];
  clear(parts.shell.group);
  clear(parts.lid.group);
  parts.shell.group.add(new THREE.Mesh(side, POT.shell), new THREE.Mesh(lathe(inner), POT.shell));
  // The lid faces the light, so its grooves would hardly show: they get less light the deeper they are, as in a real groove.
  const rest = lathe(lidRest), lit = (x, y) => 1 - 0.55 * Math.min(1, dt / DT) * (1 - sample(maps?.top, x, y));
  for (const g of [top, well, rest]) {
    const at = g.attributes.position, c = new Float32Array(at.count * 3).fill(1);
    if (g === top) for (let i = 0; i < at.count; i++) if (Math.hypot(at.getX(i), at.getY(i)) < R_HF - 0.01) c.fill(lit(at.getX(i), at.getY(i)), 3 * i, 3 * i + 3);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  parts.lid.group.add(new THREE.Mesh(top, POT.lid), new THREE.Mesh(well, POT.lid), new THREE.Mesh(rest, POT.lid));
  parts.shell.ready = parts.lid.ready = true;
  markDirty();
}

/** what the worker grows for one face: the option's pattern, size and fixed settings */
function faceJob(face) {
  const id = optionFor(face);
  if (!id) return null;
  const o = OPTIONS[id], side = OPTIONS[optionFor("side") ?? id];
  // the size slider sets the side; the top keeps the same ratio to its own size as in the print files
  const k = face === "side" ? Number(state.scale) : ((o.kTop ?? o.k) * Number(state.scale)) / side.k;
  const prm = (face === "side" ? o.prmSide : o.prmTop) ?? o.prm;
  const common = { pattern: o.pattern, prm, k, res: 0.35, edge: 1.8, fade: 1.4 };
  return face === "side"
    ? { ...common, rRef: R_REF, z0: S0 - 0.5, z1: RIM_TOP, blurMm: 0.6 }
    : { ...common, rLid: R_HF, rCalyx: R_KEEP, keepout: 0, blurMm: 0.5 };
}
const growPattern = latestOnly(async (fresh) => {
  syncSize();
  busy("Growing the pattern");
  try {
    const r = await call("grow", { seed: growSeed(), side: faceJob("side"), top: faceJob("top") },
      (m) => busyText(m.step === "top" ? "Growing the top pattern" : "Growing the pattern"));
    if (!fresh()) return;
    clearError(growPattern);
    maps = { side: r.side, top: r.top };
    buildCase();
    writeHash();
    stage.refreshInfo();
  } catch (err) {
    if (fresh()) showError("The pattern did not grow.", err, growPattern);
  } finally {
    busy("");
  }
});

// ---------------------------------------------------------------- stems and stand-in blooms
const bloomLights = [];
const bloomSprites = [];
// the same folded lily as on the Stem, on a bigger sheet
/** The flower, or the polytope, on the end of a stem. It is drawn as on the Stem and made k times as big: the stem ends in the cup of the lily, just inside the flower. */
const pointOf = (k) => -CALYX_SEAT[state.flower] / k;
const CORNER = -1.5;                                       // the corner of a polytope, from the tip of the stem
let polytope = null;                                       // the shape that is on the stems, or null for the lily
function bloomMesh(k, i) {
  const g = new THREE.Group(), meshes = polytope ? [new THREE.Mesh(polytope.frame, polyFrame), new THREE.Mesh(polytope.windows, polyWindow)] : [new THREE.Mesh(inFlower(LILY.geometry, i), petalMat)];
  for (const m of meshes) m.position.z = polytope ? CORNER : pointOf(k);
  g.add(...meshes);
  g.scale.setScalar(k);
  return g;
}
/** the drawn joint under a polytope, along the end of its stem (../shared/joint.js) */
function bloomJoint(curve, r, k, foot) {
  const long = curve.getLength(), thick = (a, z) => (r + (foot - r) * Math.max(0, (-z * k) / long)) / k;      // the stem gets thicker toward its foot
  const end = cornerEnd([polytope.panels, polytope.windows], { hole: HOLE, up: CORNER });
  const g = jointGeometry({ stem: thick, low: end.low, end });
  layAlong(g, { position: g.attributes.position.clone(), normal: g.attributes.normal.clone() }, curve, k);
  return new THREE.Mesh(g, jointMat);
}
/** a stem along a curve, r[0] thick at its foot and r[1] at its end */
function stemMesh(curve, r) {
  const N = 48, ring = 25, g = new THREE.TubeGeometry(curve, N, r[0], ring - 1, false), p = g.attributes.position, at = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    curve.getPointAt(i / N, at);
    const k = 1 + ((r[1] / r[0] - 1) * i) / N;
    for (let j = i * ring; j < (i + 1) * ring; j++) { v.fromBufferAttribute(p, j).sub(at).multiplyScalar(k).add(at); p.setXYZ(j, v.x, v.y, v.z); }
  }
  const m = new THREE.Mesh(braidTube(g, curve.getLength(), r[0]), stemMat);
  m.userData.core = curve;
  return m;
}
const cups = {};
/** the cup of this flower size: it comes in as soon as it is loaded */
function getCup(id = state.flower) {
  if (!cups[id]) loadCalyx(id).then((shape) => { cups[id] = shape; buildBlooms(); }).catch((err) => showError("The cups under the flowers did not load.", err, () => getCup(id)));
}
function buildBlooms() {
  getCup();
  for (const b of parts.blooms.group.children) for (const m of [...b.children]) if (m.material === petalMat || m.material === polyFrame || m.material === polyWindow) b.remove(m);   // shared by the blooms: keep its shape
  clear(parts.blooms.group);
  for (const c of [...parts.stems.group.children]) if (c.userData.branches) { clear(c); parts.stems.group.remove(c); }
  bloomLights.length = bloomSprites.length = 0;
  const n = Number(state.blooms);
  const branches = new THREE.Group();
  branches.userData.branches = true;
  // One stem rises from the nut and leans a little: its bloom is the highest. The others branch off lower down.
  // Each branch only bends outward from where it joins (no S bend back up), so its bloom faces out. The sizes are in ../shared/sizes.js.
  const { from, sideR } = PLANTER, main = { ...PLANTER.main, turn: PLANTER.main.turn[n] ?? PLANTER.main.turn[5], long: PLANTER.main.long[n] ?? PLANTER.main.long[5] }, plant = PLANTER.stems[state.plant], k = Number(state.flower) / 100;
  petalMat.userData.holo.uHoloMm.value = Number(state.flower);
  // A stem ends lower in its flower since it has a cup. So it is that much shorter, and the flowers stay where Skyler liked them.
  const trim = (r) => (polytope ? 0 : 4 * r - CALYX_SEAT[state.flower]), endOf = (r) => (polytope ? r : [r[0], BRANCH_END]);
  const arc = (start, az, tilt0, tilt1, len) => {
    // a curve whose lean from vertical goes evenly from tilt0 to tilt1 along its length
    const pts = [start.clone()], dir = new THREE.Vector3(Math.cos(az), Math.sin(az), 0);
    const p = start.clone(), N = 24;
    for (let i = 1; i <= N; i++) {
      const t = THREE.MathUtils.lerp(tilt0, tilt1, (i - 0.5) / N);
      p.addScaledVector(dir, (Math.sin(t) * len) / N).add(new THREE.Vector3(0, 0, (Math.cos(t) * len) / N));
      pts.push(p.clone());
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  const stems = [{ curve: arc(new THREE.Vector3(0, 0, from), deg(main.turn), deg(main.lean[0]), deg(main.lean[1]), main.long - trim(main.r[1])), r: endOf(main.r) }];
  for (const [up, turn, lean0, lean1, long] of PLANTER.sides[n] ?? PLANTER.sides[5]) {
    stems.push({ curve: arc(stems[0].curve.getPointAt((up * main.long) / (main.long - trim(main.r[1]))), deg(main.turn + turn), deg(lean0), deg(lean1 + plant.lean), long + plant.reach - trim(sideR[1])), r: endOf(sideR) });
  }
  const nylon = state.cover === "nylon", wall = nylon ? NYLON_MORE : 0;
  /** a short piece of heat shrink that holds the end of a sleeve, from a to b (mm along it) */
  const hold = (curve, r, a, b) => {
    const L = curve.getLength(), pts = Array.from({ length: 7 }, (_, i) => curve.getPointAt(Math.min(1, Math.max(0, (a + ((b - a) * i) / 6) / L))));
    branches.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, r + 0.25, 16, false), jointMat));
  };
  if (nylon) {                                             // the sleeve starts at the nut
    const low = new THREE.LineCurve3(new THREE.Vector3(0, 0, NUT_TOP), new THREE.Vector3(0, 0, from)), r = main.r[0] + wall;
    branches.add(stemMesh(low, [r, r]));
    hold(low, r, 0, 10);
    for (const [i, [up]] of (PLANTER.sides[n] ?? PLANTER.sides[5]).entries()) {
      const at = up * stems[0].curve.getLength();
      hold(stems[0].curve, THREE.MathUtils.lerp(main.r[0], main.r[1], up) + wall, at - 4, at + 8);
      hold(stems[i + 1].curve, sideR[0] + wall, 0, 13);
    }
  }
  for (const { curve, r: bare } of stems) {
    const r = bare.map((v) => v + wall);
    branches.add(stemMesh(curve, r));
    const tip = curve.getPointAt(1), dir = curve.getTangentAt(1).normalize(), point = pointOf(k);
    const b = bloomMesh(k, bloomSprites.length);
    b.position.copy(tip);
    // the bloom faces along the end of its stem, so the side blooms face out
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    parts.blooms.group.add(b);
    if (polytope) parts.blooms.group.add(bloomJoint(curve, r[1], k, r[0]));
    else if (cups[state.flower]) {                         // its real size: the cup is made for this flower
      const cup = new THREE.Mesh(cups[state.flower], jointMat);
      cup.position.copy(tip).addScaledVector(dir, -CALYX_SEAT[state.flower]);
      cup.quaternion.copy(b.quaternion);
      parts.blooms.group.add(cup);
    }
    bloomLights.push(new THREE.Color(0));                  // the light in the heart of this flower
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, ...GLOW }));
    sp.position.copy(tip).addScaledVector(dir, (point + 40) * k);
    sp.scale.setScalar(18 * k);
    parts.blooms.group.add(sp);
    bloomSprites.push(sp);
  }
  parts.stems.group.add(branches);
  parts.blooms.ready = true;
  updateLights(performance.now());
  markDirty();
}

// ---------------------------------------------------------------- the base ring light: 12 LEDs glow through the band and light the table
// A skin just over the band holds the light. It is brightest at the height of the LEDs, softer to the edges, and has only a weak spot at each LED:
// the wall of the band is 1.6 mm, with nothing behind it between the LEDs (the light simulation of E6d).
const RING_ROWS = 15, RING_COLS = 193, FOOT = 1.2;
const ringAz = (i) => (2 * Math.PI * i) / (RING_COLS - 1);
const ringUp = Array.from({ length: RING_ROWS }, (_, j) => { const z = (S0 * j) / (RING_ROWS - 1); return 0.4 + 0.6 * Math.exp(-(((z - 7.5) / 3.6) ** 2)); });
const ringGlow = new THREE.Mesh(gridSurface(RING_ROWS, RING_COLS, (i, j) => {
  const z = (S0 * j) / (RING_ROWS - 1), r = Rz(z) - Math.max(0, FOOT - z) + 0.15;
  return [r * Math.cos(ringAz(i)), r * Math.sin(ringAz(i)), z];
}), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
ringGlow.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(RING_ROWS * RING_COLS * 3), 3));
ringGlow.renderOrder = 3;
parts.band.group.add(ringGlow);
// the light on the table, from the foot of the band outward. It lies on the floor of the scene, so it does not count for the view.
const POOL = [54, 57, 61, 66, 73, 82, 94, 110];
const pool = new THREE.Mesh(gridSurface(POOL.length, RING_COLS, (i, j) => [POOL[j] * Math.cos(ringAz(i)), POOL[j] * Math.sin(ringAz(i)), -0.1]), new THREE.MeshBasicMaterial({ vertexColors: true, ...GLOW, side: THREE.DoubleSide }));
pool.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(POOL.length * RING_COLS * 3), 3));
let poolLit = false;
Object.defineProperty(pool, "visible", { get: () => poolLit && stage.device.visible });      // it comes and goes with the product
stage.scene.add(pool);
const ringLights = [0, 1, 2].map((k) => {
  // just outside the glow band, so they light the table and the shell edge, not the case wall from inside
  const l = new THREE.PointLight(0xffffff, 0, 70, 2);
  const a = (2 * Math.PI * k) / 3;
  l.position.set(64 * Math.cos(a), 64 * Math.sin(a), 8);
  parts.band.group.add(l);
  return l;
});

// ---------------------------------------------------------------- light effects (simulation)
const tmp = new THREE.Color();
const zoneColour = { f: new THREE.Color(), r: new THREE.Color() };
const ledCol = Array.from({ length: LED_N }, () => new THREE.Color());
function effectColour(zone, i, n, t, out) {
  const z = state.zones[zone];
  const base = zoneColour[zone];
  const speed = 0.15 + state.speed * 1.6;
  const tt = reduceMotion.matches ? 0 : t / 1000;
  switch (z.effect) {
    case "solid": return out.copy(base);
    case "breathe": return out.copy(base).multiplyScalar(0.2 + 0.8 * (0.5 + 0.5 * Math.sin(tt * speed * 2.2 - (reduceMotion.matches ? Math.PI / 2 : 0))));
    case "rainbow": return out.setHSL((tt * speed * 0.15 + i / n) % 1, 0.9, 0.5);
    case "chase": {
      const head = (tt * speed * 4) % n;
      const d = Math.min(Math.abs(i - head), n - Math.abs(i - head));
      return out.copy(base).multiplyScalar(Math.max(0.06, 1 - d * 0.45));
    }
    case "sparkle": {
      const s = Math.sin(i * 12.9898 + Math.floor(tt * speed * 6) * 78.233) * 43758.5453;
      return out.copy(base).multiplyScalar(s - Math.floor(s) > 0.7 ? 1 : 0.12);
    }
    case "music": {
      // a made-up 120 BPM beat with a little swing, so you can see the effect; not real audio
      const beat = (tt * 2) % 1;
      const kick = Math.exp(-beat * 6);
      const bar = Math.floor(tt * 2) % 4;
      const hue = (bar / 4 + i / (n * 3)) % 1;
      return out.setHSL(hue, 0.85, 0.5).lerp(base, 0.5).multiplyScalar(0.15 + 0.85 * kick);
    }
  }
  return out.setRGB(1, 1, 1);
}
const LAMP_POWER = 5, THROUGH = 1.7;                        // how strong the lamp in a flower is, and how much of it comes through the petals (by eye)
function updateLights(t) {
  stage.room(state.power);
  zoneColour.f.set(state.zones.f.colour);
  zoneColour.r.set(state.zones.r.colour);
  const on = state.power;
  // blooms
  const kf = on ? state.zones.f.bright : 0;
  const avgF = new THREE.Color();
  bloomLights.forEach((l, i) => {
    effectColour("f", i, bloomLights.length, t, tmp);
    l.copy(tmp).multiplyScalar(evenly(tmp));                 // every color lights its flower about as well
    bloomSprites[i].material.color.copy(tmp).multiplyScalar(0.6 * kf);
    bloomSprites[i].visible = kf > 0 && !polytope;
    avgF.add(l);
  });
  if (bloomLights.length) avgF.multiplyScalar(1 / bloomLights.length);
  petalMat.emissive.copy(avgF).multiplyScalar(THROUGH * kf);
  if (bloomLights.length) lamp.light(bloomLights, LAMP_POWER * kf);
  polyWindow.emissive.copy(avgF).multiplyScalar(0.9 * kf);
  // base ring
  const kr = on ? state.zones.r.bright : 0;
  const avgR = new THREE.Color();
  for (let i = 0; i < LED_N; i++) { effectColour("r", i, LED_N, t, ledCol[i]); avgR.add(ledCol[i]); }
  avgR.multiplyScalar(1 / LED_N);
  SPECIAL.ref_board_leds.emissive.copy(avgR).multiplyScalar(kr);
  ringLights.forEach((l, k) => {
    effectColour("r", k * 4, LED_N, t, tmp);
    l.color.copy(tmp);
    l.intensity = 1500 * kr;
  });
  bandMat.emissive.copy(avgR).multiplyScalar(0.18 * kr);
  const light = ringGlow.geometry.attributes.color, table = pool.geometry.attributes.color, a0 = deg(LED_AZ0), step = (2 * Math.PI) / LED_N;
  for (let i = 0; i < RING_COLS; i++) {
    // each place takes light from its two nearest LEDs
    const f = (((ringAz(i) - a0) / step) % LED_N + LED_N) % LED_N, w = f - Math.floor(f), a = ledCol[Math.floor(f)], b = ledCol[(Math.floor(f) + 1) % LED_N];
    const s = (0.88 + 0.12 * Math.cos(w * Math.PI * 2)) * kr;
    tmp.setRGB((a.r * (1 - w) + b.r * w) * s, (a.g * (1 - w) + b.g * w) * s, (a.b * (1 - w) + b.b * w) * s);
    for (let j = 0; j < RING_ROWS; j++) light.setXYZ(j * RING_COLS + i, tmp.r * ringUp[j], tmp.g * ringUp[j], tmp.b * ringUp[j]);
    for (let j = 0; j < POOL.length; j++) { const e = 0.34 * ((POOL.at(-1) - POOL[j]) / (POOL.at(-1) - POOL[0])) ** 2.4; table.setXYZ(j * RING_COLS + i, tmp.r * e, tmp.g * e, tmp.b * e); }
  }
  light.needsUpdate = table.needsUpdate = true;
  poolLit = kr > 0;
  markDirty();
}
const MOVING = ["breathe", "rainbow", "chase", "sparkle", "music"];
const animated = () => state.power && !reduceMotion.matches && (MOVING.includes(state.zones.f.effect) || MOVING.includes(state.zones.r.effect));

// ---------------------------------------------------------------- UI
let catalogProduct = null;
const optionChoices = (id) => catalogProduct?.options?.find((x) => x.id === id)?.choices ?? null;
const potOf = () => (Object.hasOwn(POT_FALLBACK, state.pot) ? POT_FALLBACK[state.pot] : POT_FALLBACK.black);
function applyPot() {
  const sw = optionChoices("pot")?.find((c) => c.id === state.pot)?.swatch ?? potOf()[1];
  for (const m of Object.values(POT)) { m.color.set(sw); m.roughness = state.pot === "terracotta" ? 0.9 : 0.78; }
  markDirty();
}
function fillOptions() {
  fillSelect($("blooms"), choiceEntries(optionChoices("blooms") ?? BLOOM_FALLBACK.map(([id, label]) => ({ id, label }))), state.blooms);
  fillSelect($("pot"), choiceEntries(optionChoices("pot") ?? Object.entries(POT_FALLBACK).map(([id, [label]]) => ({ id, label }))), state.pot);
}

const regrow = () => { syncSize(); syncPattern(); writeHash(); stage.refreshInfo(); growPattern(); applyFlower(); };
const seedBox = seedInput(state, () => { looks.reset(); regrow(); });
$("seed-random").onclick = () => seedBox.set(randomSeed());
// The pattern of the side and of the top: the same one, or one each. The seed only shapes them, unless its box says that it picks them too.
const seedPicks = () => BY_SEED.includes(state.sidePattern) && BY_SEED.includes(state.topPattern);
const picked = (face) => optionFor(face) ?? "none";
/** What the seed picked becomes the visitor's own pick. */
function keepPicks() { [state.sidePattern, state.topPattern] = [picked("side"), picked("top")]; }
function syncPattern() {
  $("seed-picks").checked = seedPicks();
  if (picked("side") !== picked("top") && $("face").value === "both") $("face").value = "side";
  $("pattern").value = picked($("face").value === "top" ? "top" : "side");
}
$("seed-picks").onchange = () => {
  if ($("seed-picks").checked) state.sidePattern = state.topPattern = "any";
  else keepPicks();
  regrow();
};
$("face").onchange = () => {
  const face = $("face").value;
  if (face === "both" && picked("side") !== picked("top")) { keepPicks(); state.topPattern = state.sidePattern; regrow(); return; }
  syncPattern();
  stage.refreshInfo();
};
$("pattern").onchange = () => {
  const face = $("face").value, to = $("pattern").value;
  keepPicks();
  if (face !== "top") state.sidePattern = to;
  if (face !== "side") state.topPattern = to;
  regrow();
};
$("blooms").onchange = () => { state.blooms = $("blooms").value; writeHash(); stage.refreshInfo(); buildBlooms(); applyFlower(); refit(false); };
/** the cover of the stems; the pieces of heat shrink have the same color */
function applyCover() {
  const hex = COVER_COLORS[state.covercolor][1];
  paintCover(stemMat, state.cover, hex, 0.55);
  paintCover(jointMat, "shrink", hex, 0.55);
  markDirty();
}
$("cover").onchange = () => { state.cover = $("cover").value; applyCover(); buildBlooms(); writeHash(); stage.refreshInfo(); };
$("covercolor").onchange = () => { state.covercolor = $("covercolor").value; applyCover(); writeHash(); stage.refreshInfo(); };
for (const id of ["flower", "plant"]) $(id).onchange = () => { state[id] = $(id).value; writeHash(); stage.refreshInfo(); buildBlooms(); refit(false); };
let switches = {};                                          // the filament switches of the shop
/** what stands on the stems: its shape, pattern and color */
function fillFlower() {
  const lily = state.top === "lily";
  fillSelect($("top"), Object.entries(TOPS), state.top);
  fillSelect($("petals"), lily ? Object.entries(PETALS) : [], state.petals);
  fillSelect($("paper"), lily && state.petals === "stargazer" ? [] : filamentEntries("glow-flora-home", "paper", PAPERS, switches), state.paper);      // Stargazer has its own colors
}
/** each flower grows from the seed and its own number, so they are of one kind and no two are the same */
const flowerSeeds = () => Array.from({ length: Number(state.blooms) }, (_, i) => (i ? lookSeed(growSeed(), i + 1) : growSeed()));
function applyFlower() {
  const color = hexOf(PAPERS[state.paper][1]);
  polyFrame.color.set(color);
  dress(state.petals, color, flowerSeeds()).catch((err) => showError("That pattern did not load.", err, applyFlower));
  markDirty();
}
const showTop = async () => {
  const id = state.top;
  try {
    const shape = id === "lily" ? null : await loadPolytope(id);
    if (id !== state.top) return;                          // another one was picked meanwhile
    polytope = shape;
    if (shape) aimCast(polyWindow, CAST.cone, shape.windows, -2);         // the LED sits 4 mm above the corner on the stem (estimate)
    buildBlooms();
    refit(false);
  } catch (err) { showError("That shape did not load.", err, showTop); }
};
$("top").onchange = () => { state.top = $("top").value; fillFlower(); writeHash(); stage.refreshInfo(); showTop(); };
for (const id of ["petals", "paper"]) $(id).onchange = () => { state[id] = $(id).value; fillFlower(); applyFlower(); writeHash(); stage.refreshInfo(); };
$("pot").onchange = () => { state.pot = $("pot").value; applyPot(); writeHash(); stage.refreshInfo(); };
setupShare($("share"), hash);
setupRandom({ stage, skip: (id) => id === "face" || id === "pattern", also() {
  // the side and the top each get a pattern, half of the time the same one. If the seed picks them, the new seed does it
  if (!seedPicks()) { const all = openIn($("pattern")); state.sidePattern = oneOf(all.filter((v) => v !== picked("side"))); state.topPattern = Math.random() < 0.5 ? state.sidePattern : oneOf(all); syncPattern(); }
  seedBox.set(randomSeed());
} });

// see-through: the charms and the pot fade, so you see the frame, the board with its LEDs, and the battery
createExplore({
  stage, state, steps: STEPS, tags: () => details, first: needBoard, inside: needBoard,
  shell: () => [petalMat, polyFrame, polyWindow, ...Object.values(POT), FRAME.collar, bandMat, [FRAME.frame, 0.3]],
});
stage.warm(() => { const nylon = stemMat.clone(); paintCover(nylon, "nylon", 0x15151a); return [nylon]; });
createLights({
  stage, on: () => state.power, flip: () => { state.power = !state.power; updateLights(performance.now()); },
  sliders: [
    { label: "Brightness", get: () => state.zones.f.bright, set: (v) => { state.zones.f.bright = v; state.zones.r.bright = v * 0.875; updateLights(performance.now()); } },
    { label: "Speed", get: () => state.speed, set: (v) => { state.speed = v; updateLights(performance.now()); }, shown: () => MOVING.includes(state.zones.f.effect) && state.zones.f.effect !== "music" },
  ],
});

// ---------------------------------------------------------------- details, on the model itself
// Facts from the product page and the base's own files. What the wheel and the infrared window do is not written down there, so neither has a tag.
/** a place on the wall of the pot, in the world: az in degrees */
const onPot = (list, part = "shell") => () => { const { group } = parts[part]; group.updateWorldMatrix(true, false); return list.map(([az, z, r = Rz(z) + 0.4]) => new THREE.Vector3(r * Math.cos(deg(az)), r * Math.sin(deg(az)), z).applyMatrix4(group.matrixWorld)); };
const round = (z, part) => onPot([80, 100, 60, 120, 40, 140, 10, 170, -20, 200, -45, 225].map((az) => [az, z]), part);
/** the outline of the battery: a box round it, seen from the long side */
function cellOutline() {
  const { group } = parts.battery;
  group.updateWorldMatrix(true, true);
  const cell = group.children[0], box = new THREE.Box3().setFromObject(cell), { min: a, max: b } = box, r = (b.z - a.z) / 2, mid = box.getCenter(new THREE.Vector3()), long = b.x - a.x > b.y - a.y ? "x" : "y", at = (s, u) => { const p = mid.clone(); p[long] = s; p.z += u * r; return p; };
  return [[at(a[long], -1), at(b[long], -1), at(b[long], 1), at(a[long], 1)]];
}
const off = (id) => () => (state.explode > 0 && parts[id].ready ? [id] : []);
const details = createDetails({ stage, items: [
  { name: "Charms", at: () => stage.surface(["blooms"], 60).map((p) => [stage.inWorld(p).z, p]).sort(([a], [b]) => b - a).map(([, p]) => p).slice(3), from: [0.62, -0.95, 0.5],
    text: () => `${{ 3: "Three", 4: "Four", 5: "Five" }[state.blooms] ?? state.blooms} ${state.top === "lily" ? "folded lilies" : "shapes"}, each with its own light.`,
    more: ["3D printed in PLA, a plastic made from plants.", "They can glow in one color, fade, chase or follow a beat."] },
  { name: "Stems", text: "The side stems branch off one main stem, like a small bouquet.", at: ["stems"], from: [0.62, -0.95, 0.3],
    more: () => [`Covered in ${state.cover === "nylon" ? "braided nylon" : "heat shrink"}, in a color you pick.`] },
  { name: "Patterned pot", text: "Its pattern grows from your word.", show: ["shell", "lid", "nut", "band"], at: round(58), from: [0.62, -0.95, 0.5],
    more: ["The side and the top can each have their own pattern.", "About 12 cm wide."] },
  { name: "Glow ring", text: "Twelve LEDs light the foot of the pot and the table round it.", show: ["shell", "band"], at: round(7, "band"), from: [0.62, -0.95, 0.12],
    more: ["Each LED has its own color, so the light can move round the pot."] },
  { name: "Battery inside", text: "One rechargeable 18650 cell. No outlet needed.", show: ["shell", "lid", "nut", "band"], inside: true, from: [0.62, -0.95, 0.4],
    at: () => { const [ring] = parts.battery.ready ? cellOutline() : [[]]; return ring.length ? [ring[0].clone().add(ring[2]).multiplyScalar(0.5)] : []; }, trace: cellOutline,
    more: ["An ESP32 beside it runs WLED, so you can set the lights over Wi-Fi."] },
  { name: "USB-C", text: "Charge it here.", show: ["shell", "band"], at: onPot([[USB.az, USB.z, USB.r + 1], [USB.az - 8, USB.z], [USB.az, USB.z + 6]]), from: [0.35, 1, 0.3],
    more: ["Open hardware and firmware, so you can change how it works."] },
  // the parts that show once they are off
  { name: "Nut", at: off("nut"), text: "Screws on over the lid and holds the pot together." },
  { name: "Lid", at: off("lid"), text: "Has its own pattern, picked under Pot." },
  { name: "Collar", at: off("collar"), text: "Two halves that close round the stems." },
  { name: "Frame", at: off("frame"), text: "Carries the stems inside the pot." },
  { name: "Main board", at: off("board"), text: "Runs the lights and charges the battery." },
] });

// the glow: one effect for the blooms and the ring, each in its own color
$("effect").onchange = () => { for (const zone of Object.values(state.zones)) zone.effect = $("effect").value; updateLights(performance.now()); };
reduceMotion.addEventListener("change", () => updateLights(performance.now()));

// cart: only when the shop sells Hyphi Planter. The whole design goes with it; blooms and pot set the price.
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const catalog = await loadCatalog();
    switches = (await availability()).filaments;
    fillFlower();
    catalogProduct = catalog.products.find((p) => p.slug === "glow-flora-home") ?? null;
    const fixed = checkChoices();
    fillOptions();
    applyPot();
    if (fixed) { buildBlooms(); hash.settle(); }
    stage.refreshInfo();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "" : "Not on sale right now.";
      if (catalogProduct?.status === "coming-soon") $("add-cart").textContent = "Coming soon";
      return;
    }
    if (await soldOut("glow-flora-home")) {
      $("add-cart").textContent = "Sold out";
      reason.textContent = "This batch is sold out.";
      return;
    }
    $("add-cart").disabled = false;
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      const { added, max } = window.HyphiCart.add("glow-flora-home", { blooms: state.blooms, pot: state.pot }, 1, hash.settings());
      reason.textContent = added ? "" : `Your cart already holds ${max}, the most you can order at once.`;
      document.querySelector(".cart-btn")?.click();
    };
  } catch {
    reason.textContent = "Could not check if orders are open. Refresh to try again.";
  }
}

// ---------------------------------------------------------------- start
readHash();
if (!state.seed) state.seed = randomSeed();
const looks = lookStepper(state, MAX_LOOK, regrow);
syncSize();
writeHash();
fillSelect($("face"), FACES, picked("side") === picked("top") ? "both" : "side");
fillSelect($("pattern"), PATTERNS, picked("side"));
syncPattern();
fillSelect($("effect"), EFFECTS, state.zones.f.effect);
fillSelect($("flower"), Object.entries(PLANTER.flowers).sort(([a], [b]) => b - a), state.flower);
fillSelect($("cover"), Object.entries(COVERS), state.cover);
fillSelect($("covercolor"), coverColors(), state.covercolor);
applyCover();
fillSelect($("plant"), Object.entries(PLANTER.stems).map(([id, { label }]) => [id, label]), state.plant);
fillOptions();
fillFlower();
applyFlower();
applyPot();
$("seed").value = state.seed;
stage.refreshInfo();
setupCart();
stage.start();

buildCase();          // smooth until the pattern grows
buildBlooms();
if (state.top !== "lily") showTop();
busy("Loading the parts");
loadStaticParts()
  .then(() => { applyExplode(); refit(); })
  .catch((err) => showError("Some parts did not load.", err, () => location.reload()))
  .finally(() => busy(""));
growPattern();
