// Hyphi Planter full-page 3D customizer.
// The base is the 14 mm design (hardware/glowflora-home/v2s-shell-redesign, variant E4, Dec 22): a pot taper from
// 110 mm at the foot to 118 mm at the rim, the shell edge at z 14 above the glow band, an inset lid with a calyx,
// and the USB port, thumb wheel and IR window in the shell wall. The base and glow band are the print files, baked to
// GLB in ./models (v2s_*). The board, frame, collar and nut are the v2r parts. The shell and the lid are drawn here
// from the same numbers as gfh_v2s_model.py, so the seeded pattern can be pressed into them.
// Patterns grow in ./pattern-worker.js, the same code as the print files. Units are mm, z up.
import * as THREE from "three";
import { $, reduceMotion, randomSeed, fillSelect, choiceEntries, priceOf, lookStepper, hashState, clear, glowTexture, loadGlb, setupShare, createStage, workerClient } from "../shared/stage.js";
import { seedDigest } from "../src/seed.js";
import { lookSeed, MAX_LOOK } from "../shared/look.js";

// ---------------------------------------------------------------- case geometry (v2s E4, gfh_v2s_model.py)
const R0 = 55, R1 = 59;                         // pot taper: foot and top radius
const NUT_SEAT = 84, LID_Z0 = 81.6;             // v2r: the collar, nut and lid underside do not change
const DS = 1.0, DT = 0.8;                       // the design depths (side, top) that set the shell and lid
const TOP = NUT_SEAT + DT;                      // lid top, 84.8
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
const WELL_R = 19 / Math.sqrt(3) + 0.6;         // the calyx well round the nut
const SEPAL = [4, 17];                          // sepal length, shortest and longest
const R_KEEP = WELL_R + SEPAL[0] + 1.5;         // the top pattern starts here and runs onto the sepals
const CALYX_AMP = Math.max(NUT_SEAT + 7 + 1 - TOP, 3);
const SEAM_AZ = Math.PI / 2;                    // pattern seam, above the IR window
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
// The seven base patterns from /mnt/project-files/hyphi/patterns/presets.json (home_base_14mm, Dec 22). Each one has
// its own pattern size k (mm per pattern unit) and fixed settings, the same as its print files.
const OPTIONS = {
  "voronoi": { label: "Voronoi", pattern: "voronoi", k: 4.5, kTop: 4.0 },
  "hyphae": { label: "Hyphae", pattern: "hyphae", k: 3.5, prm: { attractor_gap: 1.0, influence: 3.6, kill: 0.7, roots: 10, button_roots: 5 } },
  "contours": { label: "Contours", pattern: "contours", k: 4.0 },
  "pebbles": { label: "Pebbles", pattern: "pebbles", k: 2.2 },
  "truchet": { label: "Truchet", pattern: "truchet", k: 4.0 },
  "cellular": { label: "Cellular automata", pattern: "cellular", k: 3.0, prm: { rule: 30 } },
  "moire": { label: "Moire ripples", pattern: "ripples", k: 4.0, prmSide: { wrap: true, pair: 0, spacing: 16 }, prmTop: { wrap: false, pair: 0, spacing: 16 } },
};
const OPTION_IDS = Object.keys(OPTIONS);
const PATTERNS = [["auto", "Chosen by the seed"], ...OPTION_IDS.map((id) => [id, OPTIONS[id].label]), ["none", "Smooth"]];
const PATTERN_NAMES = Object.fromEntries(PATTERNS);
const BLOOM_FALLBACK = [["3", "3 blooms"], ["4", "4 blooms"], ["5", "5 blooms"]];
const POT_FALLBACK = { black: ["Matte black", "#1b1b22"], terracotta: ["Terracotta", "#c4693f"] };
const PAPERS = { white: ["Iridescent white", 0xf4f1ff], pink: ["Iridescent pink", 0xffc4e6], violet: ["Iridescent violet", 0xc9b6ff], gold: ["Iridescent gold", 0xffe2a8] };
const EFFECTS = [["solid", "One colour"], ["breathe", "Breathe"], ["rainbow", "Rainbow"], ["chase", "Chase"], ["sparkle", "Sparkle"], ["music", "Music (simulated beat)"]];

const PART_INFO = {
  blooms: { name: "Blooms", what: "Origami flowers folded from iridescent paper. LEDs at the base of each bloom light it from inside. This is the blooms light zone.", explode: [0, 0, 150] },
  stems: { name: "Stems", what: "6 mm stems with a 14 AWG solid copper core. The core carries power up to the blooms and holds any pose you bend it into. Three thin wires run round it under heat shrink.", explode: [0, 0, 112] },
  nut: { name: "Strain-relief nut", what: "Threads onto the collar and clamps the lid. Its twisted column narrows toward the stem so the stem cannot bend sharply where it leaves the case.", explode: [0, 0, 96] },
  lid: { name: "Lid", what: "Sits 2 mm down inside the shell rim. Your seed grows the pattern across it, out from a six-sepal calyx that hides the nut.", explode: [0, 0, 76] },
  collar: { name: "Collar", what: "Two rigid halves clamp the stem and snap into the top frame plate. The M12 thread on top takes the nut.", explode: [0, 0, 56] },
  shell: { name: "Shell", what: "The case wall, wider at the top like a pot, with a lip round the rim. Your seed grows the pattern all the way round. It fades flat just round the USB-C port, the thumb wheel and the IR window, which are all in the shell wall.", explode: [0, 0, 36] },
  frame: { name: "Frame plates", what: "Three flat plates on three spacers. The bottom plate screws to the board and catches the stem core. The top plate holds the collar high up, for leverage.", explode: [0, 0, 14] },
  board: { name: "Main board", what: "100 mm round board with an ESP32-C3 running WLED, the navigation switch, the IR receiver and the charger. 12 LEDs on its underside shine down into the base.", explode: [0, 0, -16] },
  battery: { name: "Battery", what: "18650 lithium cell that lets the lamp run without the cable.", explode: [0, 0, -16] },
  band: { name: "Glow band", what: "Translucent ring round the foot, below the shell edge. The 12 LEDs under the board shine down at an angle and light it from inside. This is the base ring light zone.", explode: [0, 0, -44] },
  base: { name: "Base", what: "The foot, 110 mm across. It holds the board, and its ridges take the hit in a drop so the LEDs do not. Its floor reflects the LED light out through the glow band.", explode: [0, 0, -72] },
};

// ---------------------------------------------------------------- take apart, one step at a time
// The order is the v2r assembly order (hardware/glowflora-home/v2-rebuild/README.md, steps 9 to 2) run backwards, with
// the v2s shell and lid in place of the v2r ones and no port bezel. Each step lifts the parts it takes off and shows
// only their labels; the parts from the step before are set aside, so the view never gets busy.
const STEPS = [
  { title: "Put together", text: "The planter as it stands on a table. Press Next step to take it apart, one part at a time, in the order it is put together, backwards.", parts: [], tags: ["blooms", "shell"] },
  { title: "Unscrew the strain-relief nut", text: "It threads off the collar and slides up the stem. It is the one part that holds the top on.", parts: ["nut"], lift: 40, elevation: 38 },
  { title: "Lift off the lid", text: "The lid sits 2 mm down inside the shell rim, on the three spacer tabs.", parts: ["lid"], lift: 45, elevation: 40 },
  { title: "Lift off the shell", text: "The shell lifts straight up off the glow band. Its channels slide up past the USB-C port and the thumb wheel.", parts: ["shell"], lift: 95, elevation: 24 },
  { title: "Open the collar", text: "The two collar halves clamp the stem and snap into the top frame plate. Unsnap them and slide them up the stem.", parts: ["collar"], lift: 28, elevation: 34 },
  { title: "Lift out the frame and the stem", text: "Undo the three M3 screws through the bottom plate. The plates, spacers and stem come out together: the bent end of the stem's copper core is caught in the bottom plate.", parts: ["frame", "stems", "blooms"], tags: ["frame", "stems"], focus: ["frame"], lift: 70, elevation: 28 },
  { title: "Lift out the board", text: "The 100 mm board, with the 12 LEDs on its underside, and the 18650 battery.", parts: ["board", "battery"], lift: 40, elevation: 46 },
  { title: "Lift the glow band off the base", text: "The translucent band snaps onto the base. The base holds the board, and its floor reflects the LED light out through the band.", parts: ["band"], tags: ["band", "base"], focus: ["band", "base"], lift: 28, elevation: 30 },
];
const LAST = STEPS.length - 1;
const STEP_OF = {};
STEPS.forEach((st, k) => st.parts.forEach((id) => (STEP_OF[id] = k)));
/** where a part is at take-apart position t (the range's step number / 100): lifted at its own step, set aside after */
function explodeAt(id, t) {
  const k = STEP_OF[id], pos = t * 100;
  if (k == null) return { offset: [0, 0, 0], visible: true };    // the base stays put
  const up = Math.min(1, Math.max(0, pos - (k - 1))), aside = Math.min(1, Math.max(0, pos - k));
  return { offset: [0, 0, STEPS[k].lift * up + 80 * aside], visible: aside < 0.5 };
}
const showTag = (id) => { const st = STEPS[Math.round(state.explode * 100)] ?? STEPS[0]; return (st.tags ?? st.parts).includes(id); };

// ---------------------------------------------------------------- state + URL
const state = {
  seed: "", look: "1", sidePattern: "auto", topPattern: "auto", scale: "", depth: "1", blooms: "3", pot: "black", paper: "white", mode: "customize",
  power: true, speed: 0.5,
  zones: { f: { effect: "breathe", colour: "#ff6bd5", bright: 0.8 }, r: { effect: "rainbow", colour: "#7b5cfa", bright: 0.7 } },
  explode: 0, xray: false, labels: true, selected: null,
};
const hash = hashState(state, { seed: "seed", sp: "sidePattern", tp: "topPattern", size: "scale", depth: "depth", blooms: "blooms", pot: "pot", paper: "paper", look: "look", mode: "mode" }, "glow-flora-home");
// short links: "#d=1.<seed>.<side>.<top>.<size x10>.<depth x10>.<blooms>.<pot>.<paper>.<look>&m=c"; old long links still open
const PATTERN_CODES = { auto: "a", voronoi: "v", pebbles: "p", hyphae: "h", contours: "c", truchet: "t", moire: "m", reaction: "r", cellular: "x", none: "n" };
hash.useCompact({ sp: { map: PATTERN_CODES }, tp: { map: PATTERN_CODES }, size: { scale: 10 }, depth: { scale: 10 }, look: { default: "1" } });
const okPattern = (p) => PATTERN_NAMES[p] != null;
function readHash() {
  hash.read();
  if (!okPattern(state.sidePattern)) state.sidePattern = "auto";
  if (!okPattern(state.topPattern)) state.topPattern = "auto";
  // size: the side pattern's k in mm. Empty (a new design) takes the chosen pattern's own size.
  const sc = Number(state.scale); state.scale = state.scale !== "" && Number.isFinite(sc) ? String(Math.min(5, Math.max(2, sc))) : "";
  const d = Number(state.depth); state.depth = String(Number.isFinite(d) && state.depth !== "" ? Math.min(1.2, Math.max(0, d)) : DS);
  if (!["3", "4", "5"].includes(state.blooms)) state.blooms = "3";
  if (!POT_FALLBACK[state.pot]) state.pot = "black";
  if (!PAPERS[state.paper]) state.paper = "white";
}
const writeHash = hash.write;
const seedValue = () => state.seed.trim() || "hyphi";
const growSeed = () => lookSeed(seedValue(), state.look);
/** the option a face shows: its own pick, or for "Chosen by the seed" one of the seven, picked by the seed */
function optionFor(face) {
  const p = face === "side" ? state.sidePattern : state.topPattern;
  if (p === "none") return null;
  if (OPTIONS[p]) return p;
  return OPTION_IDS[seedDigest(growSeed(), "glowflorahome.top.v1|")[0] % OPTION_IDS.length];
}
let sizeFor = null;                // the side option that the size slider was set for
function syncSize() {
  const id = optionFor("side") ?? optionFor("top");
  if (state.scale === "" || (sizeFor && id !== sizeFor)) state.scale = String(id ? OPTIONS[id].k : 4);
  sizeFor = id;
  $("scale").value = Math.round(Number(state.scale) * 10);
  $("scale-out").textContent = `${Number(state.scale).toFixed(1)}x`;
}

// ---------------------------------------------------------------- stage
// one material per part, so a part can fade on its own when another is picked
const potBase = new THREE.MeshStandardMaterial({ color: POT_FALLBACK.black[1], roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
const POT = Object.fromEntries(["shell", "lid", "base", "nut"].map((id) => [id, potBase.clone()]));
const frameBase = new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.6 });
const FRAME = { frame: frameBase.clone(), collar: frameBase.clone() };
const bandMat = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.45, transparent: true, opacity: 0.88 });
const boardMat = new THREE.MeshStandardMaterial({ color: 0x1d2a22, roughness: 0.5 });
const stemMat = new THREE.MeshStandardMaterial({ color: 0x2c3a2e, roughness: 0.55 });
const petalMat = new THREE.MeshPhysicalMaterial({ color: PAPERS.white[1], roughness: 0.42, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 720, side: THREE.DoubleSide, emissive: 0x000000 });

const stage = createStage({
  partInfo: PART_INFO,
  state,
  floor: [260, 260, -0.2],
  yaw: Math.PI,                    // port and pattern seam to the back
  xrayMaterials: () => [POT.shell, POT.lid],
  explodeAt,
  showTag,
  animated: () => animated(),
  tick: (t) => updateLights(t),
  saveState: () => writeHash(),
  describe: () => ({
    status: `${bloomLabel()} · Lights ${state.power ? "on" : "off"}`, on: state.power,
    customize: `${potLabel()} pot · ${patternInfo ? PATTERN_NAMES[patternInfo.side] ?? patternInfo.side : "pattern growing"}`,
    control: state.power ? `Blooms ${$("f-effect").selectedOptions[0]?.text ?? ""} · Ring ${$("r-effect").selectedOptions[0]?.text ?? ""}` : "Off",
    order: catalogProduct?.price ? `$${(priceOf(catalogProduct, state) / 100).toFixed(2)} each` : undefined,
  }),
});
const { scene, parts, busy, busyText, showError, applyExplode, applyXray, applySelection, setMode, refit, markDirty } = stage;
// When a setting changes, zoom in on what it changes: the pattern on the base, or the blooms.
const ELEVATION = { side: 18, top: 58, both: 32 };
function featureBase(face = "both") {
  const box = new THREE.Box3().expandByObject(parts.shell.group).expandByObject(parts.lid.group);
  if (face === "side") box.max.z -= 18;     // the wall, without most of the lid
  stage.focus(box, ELEVATION[face]);
}
function featureBlooms() {
  stage.focus(new THREE.Box3().expandByObject(parts.blooms.group), 20);
}
const call = workerClient(new URL("./pattern-worker.js", import.meta.url), (e) => showError("The pattern engine could not start in this browser.", e));
for (const [id, m] of [...Object.entries(POT), ...Object.entries(FRAME), ["band", bandMat], ["board", boardMat], ["stems", stemMat], ["blooms", petalMat]]) parts[id].materials.add(m);

// ---------------------------------------------------------------- static parts (GLB)
const PART_FILES = {
  base: ["v2s_base"], band: ["v2s_glow_band"], frame: ["plate_a_stem_catch", "plate_b", "plate_c", "spacer_1", "spacer_2", "spacer_3", "catch_cap"],
  collar: ["collar_half_a", "collar_half_b"], nut: ["strain_relief_nut"], battery: ["ref_battery_18650"], board: ["ref_board_leds", "ref_wires"], stems: ["ref_stem"],
};
const PART_MATS = { base: POT.base, band: bandMat, frame: FRAME.frame, collar: FRAME.collar, nut: POT.nut, stems: stemMat };
const SPECIAL = {
  ref_battery_18650: new THREE.MeshStandardMaterial({ color: 0x3a6fd8, roughness: 0.4 }),
  ref_board_leds: new THREE.MeshStandardMaterial({ color: 0xf6f6f0, roughness: 0.3, emissive: 0x000000 }),
  ref_wires: new THREE.MeshStandardMaterial({ color: 0xb8412d, roughness: 0.5 }),
};
for (const [k, m] of Object.entries(SPECIAL)) parts[k === "ref_battery_18650" ? "battery" : "board"].materials.add(m);
const ANCHORS = { base: [-55, 0, 3], band: [56, 0, 9], frame: [30, 30, 52], collar: [9, 0, 74], nut: [10, 0, 100], battery: [36, 16, 34], board: [-36, -24, 17], stems: [0, 0, 104] };
let bandGeo = null;

async function loadStaticParts() {
  const jobs = Object.entries(PART_FILES).flatMap(([part, files]) => files.map((f) => [part, f]));
  const scenes = await Promise.all(jobs.map(([, f]) => loadGlb(new URL(`./models/${f}.glb`, import.meta.url).href)));
  jobs.forEach(([part, f], i) => {
    const root = scenes[i];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.material = SPECIAL[f] ?? PART_MATS[part];
      if (f === "v2s_glow_band") bandGeo = o.geometry;
    });
    parts[part].group.add(root);
  });
  // the board itself is not in the CAD set: a plain 100 mm disk stands in for it
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(50, 50, 1.7, 96), boardMat);
  disk.rotation.x = Math.PI / 2;
  disk.position.z = 17 + 0.85;
  parts.board.group.add(disk);
  buildRingGlow();
  for (const [part, a] of Object.entries(ANCHORS)) { parts[part].anchor.set(...a); parts[part].ready = true; }
  updateLights(performance.now());
  markDirty();
}

// ---------------------------------------------------------------- shell and lid, with the pattern pressed in
let maps = null;               // { side, top } height maps from the worker
let patternInfo = null;
function sample(m, x, y) {
  if (!m) return 1;
  const fx = (x - m.x0) / m.step, fy = (y - m.y0) / m.step;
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
/** grid surface: rows x cols of points from fn(i, j) -> [x, y, z], closed round when wrap */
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
  return g;
}
// side skin: rows from the shell edge to the rim, columns all the way round from the seam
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
    return [x, y, TOP - dt * (1 - sample(maps?.top, x, y)) + CALYX_AMP * g];
  });
  const well = gridSurface(2, TOP_SEGS, (i, j) => {
    const a = (2 * Math.PI * i) / (TOP_SEGS - 1), x = WELL_R * Math.cos(a), y = WELL_R * Math.sin(a);
    if (j === 0) return [x, y, NUT_SEAT - 0.5];
    const p = top.attributes.position;
    return [x, y, p.getZ(i)];
  });
  const lidRest = [[R_HF, TOP], [R_LID - 0.8, TOP], [R_LID, TOP - 0.8], [R_LID, LID_Z0], [6.2, LID_Z0], [6.2, NUT_SEAT - 0.5], [WELL_R, NUT_SEAT - 0.5]];
  clear(parts.shell.group);
  clear(parts.lid.group);
  parts.shell.group.add(new THREE.Mesh(side, POT.shell), new THREE.Mesh(lathe(inner), POT.shell));
  parts.lid.group.add(new THREE.Mesh(top, POT.lid), new THREE.Mesh(well, POT.lid), new THREE.Mesh(lathe(lidRest), POT.lid));
  parts.shell.anchor.set(0, -Rz(50) - 2, 50);
  parts.lid.anchor.set(-32, 0, TOP + 2);
  parts.shell.ready = parts.lid.ready = true;
  applyXray();
  applySelection();
  markDirty();
}

let growJob = 0;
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
    ? { ...common, rRef: R_REF, z0: S0 - 0.5, z1: RIM_TOP, seamHalf: 3, blurMm: 0.6 }
    : { ...common, rLid: R_HF, rCalyx: R_KEEP, keepout: 1, blurMm: 0.5 };
}
async function growPattern() {
  const job = ++growJob;
  syncSize();
  busy("Growing the pattern");
  try {
    const r = await call("grow", { seed: growSeed(), side: faceJob("side"), top: faceJob("top") },
      (m) => busyText(m.step === "top" ? "Growing the top pattern" : "Growing the pattern"));
    if (job !== growJob) return;
    maps = { side: r.side, top: r.top };
    patternInfo = { side: optionFor("side") ?? "none", top: optionFor("top") ?? "none", digest: r.side?.digest ?? r.top?.digest };
    buildCase();
    writeHash();
    renderSummary();
  } catch (err) {
    if (job === growJob) showError("The pattern did not grow.", err, growPattern);
  } finally {
    busy("");
  }
}

// ---------------------------------------------------------------- stems and stand-in blooms
const bloomLights = [];
const bloomSprites = [];
function petalGeometry(len, width, lift, curl, fold) {
  // a tepal: rises from the centre, curves out and back at the tip, with a centre crease like folded paper
  const U = 22, V = 9;
  const pos = [];
  let x = 0, z = 0;
  const path = [];
  for (let i = 0; i <= U; i++) {
    const u = i / U;
    const ang = lift + curl * u * u;            // angle from straight up
    path.push([x, z, ang]);
    x += (len / U) * Math.sin(ang);
    z += (len / U) * Math.cos(ang);
  }
  for (let i = 0; i <= U; i++) {
    const u = i / U;
    const [px, pz, ang] = path[i];
    const w = width * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 0.75) * (1 - 0.35 * u) + 0.4;
    const nx = Math.cos(ang), nz = -Math.sin(ang);   // normal of the centre line in the x-z plane
    for (let j = 0; j <= V; j++) {
      const v = (j / V) * 2 - 1;
      const crease = fold * Math.abs(v) * w;         // folded up along the centre line
      pos.push(px + nx * crease, v * w, pz + nz * crease);
    }
  }
  const idx = [];
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
    const a = i * (V + 1) + j, b = a + 1, c = a + V + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const OUTER = petalGeometry(46, 9, 0.35, 1.5, 0.28);
const INNER = petalGeometry(42, 7.5, 0.25, 1.35, 0.32);
function bloomMesh() {
  const g = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const m = new THREE.Mesh(k % 2 ? INNER : OUTER, petalMat);
    m.rotation.z = (Math.PI / 3) * k;
    m.position.z = k % 2 ? 1.5 : 0;
    g.add(m);
  }
  const cup = new THREE.Mesh(new THREE.ConeGeometry(4, 8, 18, 1, true), stemMat);
  cup.rotation.x = -Math.PI / 2;
  cup.position.z = -3;
  g.add(cup);
  return g;
}
function buildBlooms() {
  clear(parts.blooms.group);
  for (const c of [...parts.stems.group.children]) if (c.userData.branches) { clear(c); parts.stems.group.remove(c); }
  for (const l of bloomLights) l.removeFromParent();
  bloomLights.length = bloomSprites.length = 0;
  const n = Number(state.blooms);
  const branches = new THREE.Group();
  branches.userData.branches = true;
  // One stem rises from the nut. The top bloom ends the stem, leaning a little; the others branch off lower down.
  // Each branch only bends outward from where it joins (no S bend back up), so its bloom faces out.
  const BASE_Z = 134, TOP_Z = 228 + 8 * (n - 3);
  let top = new THREE.Vector3();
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
  const stems = [];
  const lead = 0.35;   // azimuth of the top bloom's lean
  stems.push(arc(new THREE.Vector3(0, 0, BASE_Z), lead, 0, deg(18), TOP_Z - BASE_Z + 4));
  for (let k = 0; k < n - 1; k++) {
    // spread round the main stem: with 3 blooms, the two branches lean left and right of the top bloom
    // (4 blooms: turned so that no branch hides straight behind the main stem from the starting view)
    const a = n === 3 ? lead + Math.PI * (k ? 1.88 : 1.12) : n === 4 ? lead + Math.PI / 2 + (2 * Math.PI * k) / 3 : lead + (2 * Math.PI * (k + 0.5)) / (n - 1);
    const u = (k + 1) / n;                                       // up the main stem
    const start = stems[0].getPointAt(Math.min(0.85, 0.28 + 0.6 * u));
    const len = 40 + 12 * (1 - u);                               // lower branches reach further
    stems.push(arc(start, a, deg(20), deg(58 + 10 * (1 - u)), len));
  }
  for (const curve of stems) {
    branches.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 3, 10, false), stemMat));
    const tip = curve.getPointAt(1), dir = curve.getTangentAt(1).normalize();
    const b = bloomMesh();
    b.position.copy(tip);
    // the bloom faces along the end of its stem, so the side blooms face out
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    parts.blooms.group.add(b);
    const light = new THREE.PointLight(0xffffff, 0, 120, 1.6);
    light.position.copy(tip).addScaledVector(dir, 10);
    parts.blooms.group.add(light);
    bloomLights.push(light);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.position.copy(tip).addScaledVector(dir, 6);
    sp.scale.setScalar(34);
    parts.blooms.group.add(sp);
    bloomSprites.push(sp);
    if (tip.z > top.z) top = tip;
  }
  parts.stems.group.add(branches);
  parts.blooms.anchor.copy(top).add(new THREE.Vector3(30, 0, 18));
  parts.blooms.ready = true;
  updateLights(performance.now());
  applySelection();
  markDirty();
}

// ---------------------------------------------------------------- the base ring light: 12 LEDs glow through the band
let ringGlow = null;
let ringAz = null;
function buildRingGlow() {
  if (!bandGeo) return;
  const g = bandGeo.clone();
  const p = g.attributes.position;
  ringAz = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) ringAz[i] = Math.atan2(p.getY(i), p.getX(i));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
  ringGlow = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  ringGlow.scale.setScalar(1.003);
  ringGlow.renderOrder = 3;
  parts.band.group.add(ringGlow);
}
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
function updateLights(t) {
  zoneColour.f.set(state.zones.f.colour);
  zoneColour.r.set(state.zones.r.colour);
  const on = state.power;
  // blooms
  const kf = on ? state.zones.f.bright : 0;
  const avgF = new THREE.Color();
  bloomLights.forEach((l, i) => {
    effectColour("f", i, bloomLights.length, t, tmp);
    l.color.copy(tmp);
    l.intensity = 2600 * kf;
    bloomSprites[i].material.color.copy(tmp).multiplyScalar(0.9 * kf);
    bloomSprites[i].visible = kf > 0;
    avgF.add(tmp);
  });
  if (bloomLights.length) avgF.multiplyScalar(1 / bloomLights.length);
  petalMat.emissive.copy(avgF).multiplyScalar(0.35 * kf);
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
  if (ringGlow) {
    const c = ringGlow.geometry.attributes.color;
    const step = (2 * Math.PI) / LED_N, a0 = THREE.MathUtils.degToRad(LED_AZ0);
    for (let v = 0; v < ringAz.length; v++) {
      // each vertex takes light from its two nearest LEDs
      let f = (ringAz[v] - a0) / step;
      f = ((f % LED_N) + LED_N) % LED_N;
      const i0 = Math.floor(f) % LED_N, i1 = (i0 + 1) % LED_N, w = f - Math.floor(f);
      const s = 0.55 + 0.45 * Math.cos(w * Math.PI * 2);       // brighter right over each LED
      const a = ledCol[i0], b = ledCol[i1];
      c.setXYZ(v, (a.r * (1 - w) + b.r * w) * s * kr * 0.9, (a.g * (1 - w) + b.g * w) * s * kr * 0.9, (a.b * (1 - w) + b.b * w) * s * kr * 0.9);
    }
    c.needsUpdate = true;
  }
  markDirty();
}
const MOVING = ["breathe", "rainbow", "chase", "sparkle", "music"];
const animated = () => state.power && !reduceMotion.matches && (MOVING.includes(state.zones.f.effect) || MOVING.includes(state.zones.r.effect));

// ---------------------------------------------------------------- UI
let catalogProduct = null;
const optionChoices = (id) => catalogProduct?.options?.find((x) => x.id === id)?.choices ?? null;
const bloomLabel = () => optionChoices("blooms")?.find((c) => c.id === state.blooms)?.label ?? `${state.blooms} blooms`;
const potLabel = () => optionChoices("pot")?.find((c) => c.id === state.pot)?.label ?? POT_FALLBACK[state.pot]?.[0] ?? state.pot;
function applyPot() {
  const sw = optionChoices("pot")?.find((c) => c.id === state.pot)?.swatch ?? POT_FALLBACK[state.pot]?.[1] ?? "#1b1b22";
  for (const m of Object.values(POT)) { m.color.set(sw); m.roughness = state.pot === "terracotta" ? 0.9 : 0.78; }
  markDirty();
}
function renderSummary() {
  const name = (p) => PATTERN_NAMES[p] ?? p;
  const rows = [
    ["Seed", seedValue()],
    ["Look", state.look],
    ["Sides", patternInfo ? name(patternInfo.side) : "growing"],
    ["Top", patternInfo ? name(patternInfo.top) : "growing"],
    ["Pattern size", `${Number(state.scale).toFixed(1)}x`],
    ["Blooms", bloomLabel()],
    ["Pot", potLabel()],
  ];
  if (catalogProduct?.price) rows.push(["Price", `$${(priceOf(catalogProduct, state) / 100).toFixed(2)} each`]);
  if (patternInfo?.digest) rows.push(["Fingerprint", patternInfo.digest.slice(0, 16)]);
  $("summary").replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; return [dt, dd]; }));
  stage.refreshInfo();
  $("back-link").href = `/products/glow-flora-home/`;
}
function fillOptions() {
  fillSelect($("blooms"), choiceEntries(optionChoices("blooms") ?? BLOOM_FALLBACK.map(([id, label]) => ({ id, label }))), state.blooms);
  fillSelect($("pot"), (optionChoices("pot") ?? Object.entries(POT_FALLBACK).map(([id, [label]]) => ({ id, label }))).map((c) => [c.id, c.label]), state.pot);
}

let seedTimer = 0;
const regrow = () => { syncSize(); writeHash(); renderSummary(); growPattern(); };
$("seed").addEventListener("input", () => {
  state.seed = $("seed").value;
  looks.reset();
  featureBase();
  clearTimeout(seedTimer);
  seedTimer = setTimeout(regrow, 600);
});
$("seed-random").onclick = () => { state.seed = randomSeed(); $("seed").value = state.seed; looks.reset(); featureBase(); regrow(); };
$("side-pattern").onchange = () => { state.sidePattern = $("side-pattern").value; featureBase("side"); regrow(); };
$("top-pattern").onchange = () => { state.topPattern = $("top-pattern").value; featureBase("top"); regrow(); };
let scaleTimer = 0;
$("scale").addEventListener("change", () => featureBase());
$("depth").addEventListener("change", () => featureBase("side"));
$("scale").oninput = () => {
  state.scale = String($("scale").value / 10);
  $("scale-out").textContent = `${Number(state.scale).toFixed(1)}x`;
  clearTimeout(scaleTimer);
  scaleTimer = setTimeout(regrow, 350);
};
let depthFrame = 0;
$("depth").oninput = () => {
  state.depth = String($("depth").value / 10);
  $("depth-out").textContent = `${Number(state.depth).toFixed(1)} mm`;
  cancelAnimationFrame(depthFrame);
  depthFrame = requestAnimationFrame(() => { buildCase(); writeHash(); });
};
$("blooms").onchange = () => { state.blooms = $("blooms").value; writeHash(); renderSummary(); buildBlooms(); featureBlooms(); };
$("pot").onchange = () => { state.pot = $("pot").value; applyPot(); writeHash(); renderSummary(); featureBase(); };
$("paper").onchange = () => { state.paper = $("paper").value; petalMat.color.setHex(PAPERS[state.paper][1]); writeHash(); markDirty(); featureBlooms(); };
setupShare($("share"), hash);

// take apart, in steps
let stepAnim = 0;
function boxAtStep(k, ids) {
  const keep = state.explode;
  state.explode = k / 100;
  applyExplode();
  const b = new THREE.Box3();
  for (const id of ids) if (parts[id].ready && parts[id].group.visible) b.expandByObject(parts[id].group);
  state.explode = keep;
  applyExplode();
  return b;
}
function syncStepper() {
  const k = Number($("explode").value), st = STEPS[k];
  $("step-title").textContent = st.title;
  $("step-text").textContent = st.text;
  $("explode-out").textContent = `Step ${k} of ${LAST}`;
  $("step-back").disabled = k === 0;
  $("step-next").textContent = k === LAST ? "Put it back together" : "Next step";
}
function goToStep(k) {
  k = Math.max(0, Math.min(LAST, Math.round(k)));
  const from = state.explode * 100, t0 = performance.now();
  const dur = reduceMotion.matches ? 0 : 550 * Math.min(3, Math.max(1, Math.abs(k - from)));
  $("explode").value = k;
  syncStepper();
  // frame the parts this step is about, where they start and where they end up
  if (k === 0) { stage.focus(boxAtStep(0, Object.keys(PART_INFO)), 28); }
  else {
    const st = STEPS[k], ids = st.focus ?? st.parts;
    const b = boxAtStep(k, ids).union(boxAtStep(k - 1, ids));
    // small parts (the nut, the collar) get some of the planter round them, so you see where they came from
    const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    b.expandByPoint(c.clone().addScalar(45)).expandByPoint(c.clone().subScalar(45));
    stage.focus(size.length() > 0 ? b : boxAtStep(k, Object.keys(PART_INFO)), st.elevation);
  }
  cancelAnimationFrame(stepAnim);
  const run = (now) => {
    const u = dur ? Math.min(1, (now - t0) / dur) : 1, e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    state.explode = (from + (k - from) * e) / 100;
    applyExplode();
    if (u < 1) stepAnim = requestAnimationFrame(run);
  };
  run(t0);
  stage.refreshInfo();
}
$("explode").oninput = () => goToStep(Number($("explode").value));
$("step-next").onclick = () => goToStep(Number($("explode").value) >= LAST ? 0 : Number($("explode").value) + 1);
$("step-back").onclick = () => goToStep(Number($("explode").value) - 1);
// the quick Take apart button takes off the next part each time it is pressed
const quickApart = document.querySelector('[data-quick-range="explode"]');
if (quickApart) quickApart.onclick = () => $("step-next").click();
// tapping a part in the list goes to the step that takes it off
$("parts").addEventListener("click", (e) => {
  const id = e.target.closest("[data-part]")?.dataset.part;
  if (id && Number($("explode").value) !== (STEP_OF[id] ?? LAST)) goToStep(STEP_OF[id] ?? LAST);
});
// leaving How it works puts it back together; keep the step text in line
document.addEventListener("click", (e) => { if (e.target.closest("[data-open], #panel-back")) queueMicrotask(syncStepper); });

// control
for (const sel of document.querySelectorAll("[data-effects]")) fillSelect(sel, EFFECTS, "solid");
function syncZone(z) {
  const zs = state.zones[z];
  const off = zs.effect === "rainbow";
  $(`${z}-colour`).disabled = off;
  $(`${z}-colour-reason`).hidden = !off;
  $(`${z}-colour-reason`).textContent = off ? "Rainbow uses every colour. Pick another effect to choose one." : "";
}
for (const z of ["f", "r"]) {
  const zs = state.zones[z];
  $(`${z}-effect`).value = zs.effect;
  $(`${z}-colour`).value = zs.colour;
  $(`${z}-bright`).value = Math.round(zs.bright * 100);
  $(`${z}-bright-out`).textContent = `${Math.round(zs.bright * 100)}%`;
  $(`${z}-effect`).onchange = () => { zs.effect = $(`${z}-effect`).value; syncZone(z); updateLights(performance.now()); };
  $(`${z}-colour`).oninput = () => { zs.colour = $(`${z}-colour`).value; updateLights(performance.now()); };
  $(`${z}-bright`).oninput = () => { zs.bright = $(`${z}-bright`).value / 100; $(`${z}-bright-out`).textContent = `${$(`${z}-bright`).value}%`; updateLights(performance.now()); };
  syncZone(z);
}
$("power").onchange = () => { state.power = $("power").checked; updateLights(performance.now()); };
$("speed").oninput = () => { state.speed = $("speed").value / 100; $("speed-out").textContent = `${$("speed").value}%`; updateLights(performance.now()); };
const syncMotion = () => { $("motion-note").hidden = !reduceMotion.matches; updateLights(performance.now()); };
reduceMotion.addEventListener("change", syncMotion);

// cart: only when the shop sells Hyphi Planter. The whole design goes with it; blooms and pot set the price.
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const res = await fetch("/products/catalog.json", { cache: "no-cache" });
    const catalog = await res.json();
    catalogProduct = catalog.products.find((p) => p.slug === "glow-flora-home") ?? null;
    fillOptions();
    applyPot();
    renderSummary();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "Hyphi Planter is coming soon. Orders are not open yet." : "Hyphi Planter is not on sale right now.";
      return;
    }
    $("add-cart").disabled = false;
    reason.textContent = "Your whole design goes in the cart: seed, patterns, blooms and pot.";
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      window.HyphiCart.add("glow-flora-home", { blooms: state.blooms, pot: state.pot }, 1, hash.settings());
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
const looks = lookStepper(state, MAX_LOOK, () => { featureBase(); regrow(); });
syncSize();
writeHash();
fillSelect($("side-pattern"), PATTERNS, state.sidePattern);
fillSelect($("top-pattern"), PATTERNS, state.topPattern);
fillSelect($("paper"), Object.entries(PAPERS).map(([k, [l]]) => [k, l]), state.paper);
fillOptions();
petalMat.color.setHex(PAPERS[state.paper][1]);
applyPot();
$("seed").value = state.seed;
$("depth").value = Math.round(Number(state.depth) * 10);
$("depth-out").textContent = `${Number(state.depth).toFixed(1)} mm`;
renderSummary();
syncMotion();
syncStepper();
setMode(state.mode);
setupCart();
stage.start();

buildCase();          // smooth until the pattern grows
buildBlooms();
busy("Loading the parts");
loadStaticParts()
  .then(() => { applyExplode(); applySelection(); refit(); })
  .catch((err) => showError("Some parts did not load.", err, () => location.reload()))
  .finally(() => busy(""));
growPattern();
