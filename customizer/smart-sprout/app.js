// Hyphi Sprout full-page 3D customizer.
// Geometry for the case and the ornament comes from ./worker.js: the shared engine, plus the openings and the inside of the case.
// Board, stem, slide base and USB cover are baked GLB parts (./models). Units are mm, z up.
// The stage (renderer, camera, view tools, parts, modes) is shared: ../shared/stage.js.
import * as THREE from "three";
import { availability } from "../../products/availability.js";
import { hexNumber } from "../../products/filaments.js";
import { $, reduceMotion, randomSeed, fillSelect, choiceEntries, lookStepper, seedInput, cleanSeed, latestOnly, soldOut, loadCatalog, filamentEntries, hashState, geometryOf, clear, glowTexture, loadGlb, GLOW, setupShare, createStage, workerClient, priceTag } from "../shared/stage.js";
import { createDetails } from "../shared/details.js";
import { setupRandom } from "../shared/random.js";
import { hand } from "../shared/hand.js";
import { makeUsbCover } from "./usb-cover.js";
import { outInOrder } from "../shared/stepper.js";
import { createExplore, createLights } from "../shared/panels.js";
import { SPROUT } from "../shared/sizes.js";
import { LILY, plainMap } from "../shared/lily.js";
import { plainIfItFails, foldLook } from "../shared/lily-look.js";
import { aimCast, castLily, castWindows, panelOf } from "../shared/light-cast.js";
import { petalLamp, evenly } from "../shared/lamp.js";
import { CLIP, clipHand, makeClip, nickel } from "../shared/clip.js";
import { cornerEnd, jointGeometry, lilyEnd } from "../shared/joint.js";
import { edgeBars } from "../shared/seams.js";
import { HOLE } from "../shared/polytope.js";
import { GROWN } from "../shared/petal-grow.js";
import { PETALS, petalsNow, PETAL_COLORS, patterned, hexOf } from "../shared/petals.js";
import { createInside, cuttable } from "./inside.js";
import { lookSeed, MAX_LOOK } from "../shared/look.js";
// ---------------------------------------------------------------- data
const SHAPES = { tetra: "Tetrahedron", cube: "Cube", octa: "Octahedron", dodeca: "Dodecahedron", icosa: "Icosahedron", lily: "Lily" };
const SHAPE_FALLBACK = [
  ["tetra", "Tetrahedron", "4 faces · 4 LEDs"], ["cube", "Cube", "6 faces · 6 LEDs"], ["octa", "Octahedron", "8 faces · 8 LEDs"],
  ["dodeca", "Dodecahedron", "12 faces · 12 LEDs"], ["icosa", "Icosahedron", "20 faces · 20 LEDs"], ["lily", "Lily", "1 LED"],
];
// Case and stem are printed, so their colors are those of our rolls (products/filaments.js). WAS: colors from before that, which no roll has
const CASE_COLOURS = { gray: ["Gray", hexNumber("inland-gray")], white: ["White", hexNumber("inland-white")], green: ["Green", hexNumber("inland-green")], blue: ["Blue", hexNumber("inland-blue")], purple: ["Purple", hexNumber("inland-shimmer-purple")], black: ["Black", hexNumber("inland-black")], orange: ["Orange", hexNumber("inland-orange")] };
const CASE_WAS = { sage: "green", bone: "white", charcoal: "gray", violet: "purple", ember: "orange" }, STEM_WAS = { mint: "green", violet: "natural", red: "natural" };
const STEM_COLOURS = { natural: ["Natural white", 0xf2f0ea], black: ["Black", hexNumber("ninjaflex-black")], green: ["Green", hexNumber("inland-tpu-green")] };
// The four printed sleeves. Heat shrink and nylon are for the Stem and the Planter (Skyler, Dec 29); a link from before that opens the plain sleeve.
const STEM_DESIGNS = { leaves: "Leaves", column: "Diamond", ribs: "Flowing ribs", plain: "Plain" };
const PATTERN_NAMES = { voronoi: "Voronoi", pebbles: "Pebbles", hyphae: "Hyphae", contours: "Contours", truchet: "Truchet", moire: "Moire", reaction: "Reaction", none: "Clear windows" };
const EFFECTS = [["seed", "Design colors"], ["solid", "One color"], ["breathe", "Breathe"], ["rainbow", "Rainbow"], ["chase", "Chase"], ["sparkle", "Sparkle"]];
const CASE_PATTERNS = ["auto", "voronoi", "pebbles", "hyphae", "contours", "truchet", "moire", "reaction"];
const WINDOW_PATTERNS = ["auto", "none", "voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"];

// Where the parts sit in the case (frame of the case, mm): from the fit check of version 3 of the case (Dec 28).
const BOARD = { ox: -25.09, oy: -7, top: 2.73 };            // the board's own frame -> frame of the case, turned 90 degrees round z
const STEM_X = -1.1, STEM_Y = 0;
const BASE_Z = -4.5;
const BATTERY = { x: -2, long: 30, wide: 12, high: 3.5, z: -2.1 };   // drawn: 12 mm wide is the plan, the rest is what fits under the board
const TAPE = 1.1;                                          // foam tape between the case and the clip (estimate, as on the Stem)
const FLOOR = BASE_Z - TAPE - CLIP.high - 0.3;              // it stands on its clip
const LID_TOP = 7.4;                                        // manifest top.P.TOP_Z

// Where each part stands when all of it is apart: over the case what goes in the stem, with the light board and the wires beside it, and under the
// case what is in it and on it. No two of them overlap from the side the page looks from.
const PART_INFO = {
  ornament: { explode: [0, 0, 42] },
  joint: { explode: [0, 0, 30] },
  stem: { explode: [0, 0, 16] },
  flex: { explode: [24, 0, 10] },
  wires: { explode: [-14, 0, 20] },
  collar: { explode: [0, 0, 9] },
  button: { explode: [0, 0, 9] },
  shell: { explode: [0, 0, 0] },
  board: { explode: [0, 0, -14] },
  battery: { explode: [0, 0, -22] },
  base: { explode: [0, 0, -32] },
  usb: { explode: [16, 0, 0] },
  tape: { explode: [0, 0, -40] },
  clip: { explode: [0, 0, -50] },
};

// ---------------------------------------------------------------- take apart, one step at a time
const STEPS = [[], ["ornament"], ["joint"], ["stem"], ["flex"], ["wires"], ["collar"], ["button"], ["usb"], ["clip"], ["tape"], ["base"], ["battery"], ["board"]];
const TOP = ["stem", "joint", "collar"];                    // the stem as you see it

// ---------------------------------------------------------------- state + URL
const state = {
  solid: "dodeca", seed: "", look: "1", pattern: "auto", opattern: "auto", caseColour: "gray", stemColour: "natural", design: "leaves", petals: "plain", petalColour: "white",
  effect: "seed", colour: "#ff6b35", brightness: 0.8, speed: 0.5, power: true, caseGlow: true,
  explode: 0, clipOpen: 0,
};
const hash = hashState(state, { solid: "solid", seed: "seed", pattern: "pattern", opattern: "opattern", case: "caseColour", stem: "stemColour", look: "look", design: "design", petals: "petals", petalcolor: "petalColour" }, "smart-sprout");
// short links: "#d=1.<solid>.<seed>.<pattern>.<window>.<case>.<stem>.<look>&m=c"; old long links still open
const PATTERN_CODES = { auto: "a", voronoi: "v", pebbles: "p", hyphae: "h", contours: "c", truchet: "t", moire: "m", reaction: "r", cellular: "x", none: "n" };
hash.useCompact({ pattern: { map: PATTERN_CODES }, opattern: { map: PATTERN_CODES }, look: { default: "1" },
  design: { default: "leaves", map: { leaves: "l", column: "c", ribs: "r", plain: "p", shrink: "s", nylon: "n" } }, petals: { default: "plain" }, petalcolor: { default: "white" } });
function readHash() {
  hash.read();
  // a link can hold anything: keep only what this page offers
  if (!Object.hasOwn(SHAPES, state.solid)) state.solid = "dodeca";
  if (!CASE_PATTERNS.includes(state.pattern)) state.pattern = "auto";
  if (!WINDOW_PATTERNS.includes(state.opattern)) state.opattern = "auto";
  state.caseColour = CASE_WAS[state.caseColour] ?? state.caseColour;
  if (!Object.hasOwn(CASE_COLOURS, state.caseColour)) state.caseColour = "gray";
  state.stemColour = STEM_WAS[state.stemColour] ?? state.stemColour;
  if (!Object.hasOwn(STEM_COLOURS, state.stemColour)) state.stemColour = "natural";
  if (["shrink", "nylon"].includes(state.design)) state.design = "plain";
  if (!Object.hasOwn(STEM_DESIGNS, state.design)) state.design = "leaves";
  state.petals = petalsNow(state.petals);
  if (!Object.hasOwn(PETALS, state.petals)) state.petals = "plain";
  if (!Object.hasOwn(PETAL_COLORS, state.petalColour)) state.petalColour = "white";
}
const writeHash = hash.write;

// ---------------------------------------------------------------- stage
const caseMat = cuttable(new THREE.MeshStandardMaterial({ color: CASE_COLOURS.gray[1], roughness: 0.6, metalness: 0.0, emissive: 0x000000 }));
const logoMat = cuttable(new THREE.MeshStandardMaterial({ color: 0xe9e4f6, roughness: 0.5, emissive: 0x000000, flatShading: true }));      // flat: the file says nothing about its faces, and without that the logo came out black
const frameWalls = { uWalls: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uDeep: { value: 0 } };
const frameMat = cuttable(new THREE.MeshStandardMaterial({ color: 0x3a3d3c, roughness: 0.55 }), frameWalls);
// A folded lily in place of the ornament, on a small sheet. It has one light, not the LED on each face of the ornaments.
const petalMat = foldLook(castLily(new THREE.MeshStandardMaterial({ roughness: 0.55, map: plainMap(), aoMap: LILY.folds }), LILY.cast("cone")));
petalMat.userData.cast.light("cone");
const dress = patterned(petalMat, () => markDirty());
const isLily = () => state.solid === "lily";
const inOrder = outInOrder(STEPS, PART_INFO);
let through = 0;                                             // 1 while the charm and the case are see-through
let cutOpen = 0;                                             // 1 while you look inside
/**
 * The picture of a card. scripts/make-cards.mjs draws them from this page's own model, each on what you have picked so far: the patterns in your
 * color, and the colors in your pattern.
 */
function cardOf(id, value) {
  const is = { ...state, [{ "petal-colour": "petalColour", "stem-colour": "stemColour", "case-colour": "caseColour" }[id] ?? id]: value };
  const charm = () => (is.solid !== "lily" ? `shape-${is.solid}` : is.petals === "stargazer" ? "petals-stargazer" : `petals-${is.petals}-${is.petalColour}`), stem = () => `stem-${is.design}-${is.stemColour}`;
  const box = (near) => `${near ? "pattern" : "case"}-${is.pattern === "reaction" ? "auto" : is.pattern}-${is.caseColour}`;      // old links can hold "reaction"
  const name = { seeds: () => "seed", solid: charm, petals: charm, "petal-colour": charm, design: stem, "stem-colour": stem, pattern: () => box(true), "case-colour": () => box(false) }[id]();
  return new URL(`./cards/${name}.webp`, import.meta.url).href;
}
let openUsb = () => {};
const usbHand = hand((v) => { openUsb(v); applyExplode(); markDirty(); }, 900);
const stage = createStage({
  cards: { picture: cardOf, press: (id, value) => {
    if (!(id === "petals" ? GROWN.includes(value) : id === "pattern")) return false;
    $("look-next").click();                                // the picked pattern, pressed again: the next look of the seed
    return true;
  } },
  // click the bloom on the model to switch the lights on and off
  hotspots: { ornament: { also: ["shell", "button"], hint: () => (state.power ? "Turn lights off" : "Turn lights on"), run: () => { state.power = !state.power; updateLights(performance.now()); stage.refreshInfo(); } },
    clip: { hint: () => (state.clipOpen > 0.5 ? "Close clip" : "Open clip"), run: () => toggleClip() },
    usb: { off: () => state.explode > 0, hint: () => (usbHand.open ? "Close USB cover" : "Open USB cover"), run: () => toggleUsb() } },
  partInfo: PART_INFO,
  heart: "ornament", room: { on: [0.42, 0.6], off: [1, 1.05] },
  // what is inside is only drawn when you can see it. The light board is only known for the shape with 12 sides
  explodeAt(id, t) {
    const open = cutOpen > 0 || through > 0, at = { board: open || usbHand.at > 0, battery: open || usbHand.at > 0, flex: open, wires: open && inside.fits() }[id];
    return { ...inOrder(id, t), visible: at == null || ((at || t > 0) && (id !== "flex" || inside.fits())) };
  },
  state,
  floor: [130, 70, FLOOR],
  animated: () => animated(),
  tick: (t) => updateLights(t),
  describe: () => ({ status: `Lights ${state.power ? "on" : "off"}`, price: priceTag(catalogProduct, state) }),
});
const { scene, parts, busy, busyText, showError, clearError, applyExplode, refit } = stage;
const lamp = petalLamp(petalMat, stage, LILY.geometry);
lamp.place(30, 1.4);
const markDirty = stage.markDirty;
plainIfItFails(stage);
parts.shell.materials.add(caseMat);
parts.ornament.materials.add(frameMat);
parts.ornament.materials.add(petalMat);
const engineError = (e) => showError("The 3D engine could not start in this browser.", e);
const call = workerClient(new URL("./worker.js", import.meta.url), engineError);
/** The charm has a worker of its own. The case takes much longer to grow, and the charm stood in line behind it: on a phone it kept its old shape while you pressed Randomize all. */
const callCharm = workerClient(new URL("../web/worker.js", import.meta.url), engineError);
const STEP_WORDS = { "texture maps": "Growing the texture", "cutting the top": "Cutting the top pattern" };

// ---------------------------------------------------------------- static parts (GLB)
const glb = (name) => loadGlb(new URL(`./models/${name}.glb`, import.meta.url).href);
const own = (root, part, fn) => root.traverse((o) => {
  if (!o.isMesh) return;
  o.material = o.material.clone();
  fn?.(o.material, o);
  parts[part].materials.add(o.material);
});
let button = null;
// The stem between its two ends. Its materials stay the same ones when another design comes in, so the cut of "Look inside" stays in them.
const sleeveMat = cuttable(new THREE.MeshStandardMaterial({ roughness: 0.5 }));
parts.stem.materials.add(sleeveMat);
const sleeve = new THREE.Group(), sleeves = new Map();
sleeve.position.set(STEM_X, STEM_Y, LID_TOP);
parts.stem.group.add(sleeve);
// The joint between the stem and what stands on it: ../shared/joint.js. It takes the place of the cup in models/stem.glb, starts level with the stem and ends
// level with the ornament or the lily. Drawn, not printed. All heights are above the case, as for the sleeve.
const JOINT_LOW = 33.2, TO = 38, LILY_POINT = SPROUT.corner - 8;   // where it starts, where the widest part of the sleeve ends, and where the closed point of the lily is
const calyxMat = cuttable(new THREE.MeshStandardMaterial({ roughness: 0.5 }));
calyxMat.userData.stemBody = true;
parts.joint.materials.add(calyxMat);
const calyx = new THREE.Mesh(undefined, calyxMat);
calyx.position.copy(sleeve.position);
/** the joint for this stem and what is on it now. ornament: the group of the ornament, or null */
function fitEnd(ornament) {
  // every sleeve is round with a flat back. It is 2 mm thick from its middle, more where its design stands out, and 2.6 mm at its end
  const stem = (a, z) => {
    const up = Math.max(0, (z - JOINT_LOW) / (TO - JOINT_LOW)), r = 2.02 + (up < 1 ? 0.62 * up ** 1.5 : 0.62 + 0.2325 * (1 - Math.exp(4 - 4 * up)));
    const c = -Math.cos(a), flat = c > 0.01 ? 2.03 / c : 99;
    return -Math.log(Math.exp(-14 * r) + Math.exp(-14 * flat)) / 14;
  };
  if (ornament !== undefined) {
    ornament?.updateMatrix();
    calyx.userData.end = ornament ? cornerEnd(ornament.children.filter((m) => m.isMesh).map((m) => ({ geometry: m.geometry, matrix: ornament.matrix })), { hole: HOLE, up: SPROUT.corner }) : lilyEnd({ k: SPROUT.lily / 100, z0: LILY_POINT, stem: 2.64 });
  }
  if (!calyx.userData.end) return;
  calyx.geometry.dispose();
  calyx.geometry = jointGeometry({ stem, low: JOINT_LOW, end: calyx.userData.end, hole: 1.4 });
  parts.joint.group.add(calyx);
  parts.joint.ready = true;
}
async function loadStem() {
  const id = state.design;
  if (!sleeves.has(id)) sleeves.set(id, glb(`stem_${id}`).then((root) => { root.traverse((o) => { if (o.isMesh) o.material = sleeveMat; }); return root; }).catch((err) => { sleeves.delete(id); throw err; }));
  const root = await sleeves.get(id);
  if (id !== state.design) return;                         // another one was picked meanwhile
  for (const m of sleeve.children) if (m.isMesh) m.geometry.dispose();
  sleeve.clear();
  sleeve.add(root);
  fitEnd();
  paintStem();
}
/** the color of the stem and of its joint */
function paintStem() {
  const hex = STEM_COLOURS[state.stemColour][1];
  for (const m of [sleeveMat, calyxMat]) m.color.setHex(hex);
  markDirty();
}
// The clip lies along the bottom of the case, with its levers out past the USB end, as in Skyler's Blender model and in the renders.
const clip = makeClip(nickel());
{
  const mount = new THREE.Group(), tape = new THREE.Mesh(new THREE.BoxGeometry(CLIP.wide - 0.6, TAPE, 28), new THREE.MeshStandardMaterial({ color: 0xd8d4ca, roughness: 0.95 }));
  mount.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0)));      // away from the case is down
  mount.position.set(19, 0, BASE_Z);
  clip.group.position.y = TAPE;
  tape.position.set(0, TAPE / 2, -14);
  const under = mount.clone();                             // the tape is a part of its own, in the same place
  mount.add(clip.group); under.add(tape);
  for (const [id, group] of [["clip", mount], ["tape", under]]) {
    parts[id].group.add(group);
    group.traverse((m) => { if (m.isMesh) parts[id].materials.add(m.material); });
    parts[id].ready = true;
  }
}
/**
 * The collar at the foot of the stem has a slit of 0.65 mm, on the side of the front, so that it goes round the wires. Here the light of the case
 * shone out through it, so a plug closes it. The plug is wider than the slit and lies 0.012 mm over the collar: no light gets past its edges.
 */
function closeSlit(stem) {
  let collar = null;
  stem.traverse((o) => { if (o.isMesh && /base/i.test(o.name)) collar = o; });
  if (!collar) return;
  const outside = [[5.25, 4.5], [6.1, 4.5], [6.2, 3], [7.36, 3], [7.38, 3.24], [7.66, 3.24], [8.01, 3.01], [8.05, 3], [8.4, 2.96], [8.75, 2.88], [9.1, 2.78], [9.45, 2.68], [9.8, 2.62], [10.15, 2.6], [12.15, 2.6]].map(([z, r]) => [z - LID_TOP, r + 0.012]);
  const fill = new THREE.LatheGeometry([[1.95, outside[0][0]], ...outside.map(([z, r]) => [r, z]), [1.95, outside.at(-1)[0]], [1.95, outside[0][0]]].map(([r, z]) => new THREE.Vector2(r, z)), 6, -0.2, 0.4);
  fill.rotateX(Math.PI / 2);
  const plug = new THREE.Mesh(fill, collar.material);
  plug.name = "slit";
  // the edge of its foot slopes in below, and the light in the case lit that slope through the lid: a ring down to the lid covers it
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(3.26, 3.26, 0.31, 64, 1, true).rotateX(Math.PI / 2).translate(0, 0, 7.53 - LID_TOP), collar.material);
  for (const m of [plug, foot]) { m.position.copy(stem.position); parts.collar.group.add(m); }
}
const toggleClip = clipHand(clip, state, markDirty);
/** The cover of the USB port. Behind it you see the port of the main board, so the board has to be there first. */
async function toggleUsb(open = !usbHand.open, turn = false) {
  if (open) try { await needBoard(); } catch { /* the error is on the screen; the cover opens all the same */ }
  if (turn) { const at = usbHand.at; openUsb(open ? 1 : 0); stage.look(["shell", "base", "usb"], [1, -0.55, 0.5]); openUsb(at); }
  await usbHand.to(open ? 1 : 0);
  stage.refreshInfo(); details?.refresh();
}
async function loadStaticParts() {
  const [stem, base, usb, power] = await Promise.all([...["stem", "slide_base", "usb_cover", "button"].map(glb), loadStem()]);
  // stem: axis +z, base at z 0
  stem.position.set(STEM_X, STEM_Y, LID_TOP);
  parts.collar.group.add(stem);                            // of this file only the collar at the foot shows
  stem.traverse((o) => { if (/holder/.test(o.name)) o.visible = false; });      // the joint is there instead
  base.position.set(0, 0, BASE_Z);
  parts.base.group.add(base);
  parts.usb.group.add(usb);                                 // these two are in the frame of the case already
  button = power;
  parts.button.group.add(button);
  own(stem, "collar", (m) => cuttable(m));
  closeSlit(stem);
  paintStem();
  own(base, "base", (m) => { cuttable(m).color.setHex(0x2c2c34); m.roughness = 0.7; });
  own(usb, "usb", (m) => cuttable(m));
  usb.traverse((o) => { if (o.isMesh) openUsb = makeUsbCover(o); });
  button.traverse((o) => { if (o.isMesh) { if (/logo/.test(o.name + o.parent.name)) o.material = logoMat; else cuttable(o.material); parts.button.materials.add(o.material); } });
  for (const id of ["stem", "collar", "button", "base", "usb"]) parts[id].ready = true;
  markDirty();
}
// The main board is the largest file and nobody sees it until the case is open. So it comes after the first picture.
let boardFile = null;
const loadBoard = () => (boardFile ??= glb("pcb").then((board) => {
  board.rotation.z = Math.PI / 2;
  board.position.set(BOARD.ox, BOARD.oy, BOARD.top);
  parts.board.group.add(board); parts.battery.group.add(battery());
  for (const id of ["board", "battery"]) { own(parts[id].group, id); parts[id].ready = true; }
  markDirty();
}).catch((err) => { boardFile = null; throw err; }));
function battery() {
  const { x, long, wide, high, z } = BATTERY, r = 1, g = new THREE.Group();
  const shape = new THREE.Shape(), w = wide / 2;
  shape.moveTo(-w + r, 0); shape.lineTo(w - r, 0); shape.quadraticCurveTo(w, 0, w, r); shape.lineTo(w, high - r); shape.quadraticCurveTo(w, high, w - r, high);
  shape.lineTo(-w + r, high); shape.quadraticCurveTo(-w, high, -w, high - r); shape.lineTo(-w, r); shape.quadraticCurveTo(-w, 0, -w + r, 0);
  const slab = (from, to, color, metalness, bigger) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false, curveSegments: 6 }), new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness })); m.rotation.set(Math.PI / 2, Math.PI / 2, 0); m.scale.set(bigger, bigger, 1); m.position.set(from, 0, -(bigger - 1) * high / 2); g.add(m); };
  slab(0, long, 0xc4c8ce, 0.45, 1);
  slab(long - 3.5, long + 0.3, 0xd6a02a, 0, 1.02);
  g.name = "battery";
  g.position.set(x - long / 2, 0, z);
  return g;
}

// ---------------------------------------------------------------- case (worker)
const growCase = latestOnly(async (fresh) => {
  busy("Growing the case texture");
  try {
    const r = await call("case", { seed: lookSeed(seedValue(), state.look), pattern: state.pattern }, (m) => busyText(`${STEP_WORDS[m.step] ?? "Growing the case"} ${Math.round(m.fraction * 100)}%`));
    if (!fresh()) return;
    clearError(growCase);
    clear(parts.shell.group);
    for (const p of r.parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(p.positions, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(p.normals, 3));
      const mesh = new THREE.Mesh(geo, caseMat);
      mesh.renderOrder = 2;
      parts.shell.group.add(mesh);
    }
    parts.shell.ready = true;
    refit();
    stage.refreshInfo();
    markDirty();
  } catch (err) {
    if (fresh()) showError("The case texture did not grow.", err, growCase);
  } finally {
    busy("");
  }
});

// ---------------------------------------------------------------- ornament (worker)
let ornFaces = null;
const ledSprites = [];
const ornLight = new THREE.PointLight(0xffffff, 0, 90, 1.6);
const caseLight = new THREE.PointLight(0xffffff, 0, 60, 1.6);
caseLight.position.set(0, 0, 3);
scene.add(caseLight);
const growOrnament = latestOnly(async (fresh) => {
  busy("Growing the bloom");
  try {
    const r = await callCharm("ornament-preview", { seed: lookSeed(seedValue(), state.look), shape: isLily() ? SHAPES.octa : SHAPES[state.solid], pattern: isLily() ? "none" : state.opattern });
    if (!fresh()) return;
    clearError(growOrnament);
    ornFaces = isLily() ? r.faces.slice(0, 1) : r.faces;    // the lily has one light, in the first color of the seed
    buildOrnament();
    stage.refreshInfo();
  } catch (err) {
    if (fresh()) showError("The bloom did not grow.", err, growOrnament);
  } finally {
    busy("");
  }
});

const LED_GAP = 1.6;                                         // the LEDs of the folded board sit 1 mm behind the middle of their windows; the bloom is drawn 1.58 times as big
function buildOrnament() {
  const g = parts.ornament.group;
  for (const h of g.children) for (const m of [...h.children]) if (m.material === petalMat) h.remove(m);      // keep its shape
  clear(g);
  for (const s of ledSprites) s.material.dispose();
  ledSprites.length = 0;
  for (const m of [...parts.ornament.materials]) if (m !== frameMat && m !== petalMat) { parts.ornament.materials.delete(m); m.dispose(); }
  const holder = isLily() ? lilyHolder() : new THREE.Group();
  if (!isLily()) ornFaces.forEach((f, i) => {
    const M = new THREE.Matrix4().set(...f.fold.flat());
    holder.add(new THREE.Mesh(geometryOf(f.panel, M), frameMat));
    if (f.rib) holder.add(new THREE.Mesh(geometryOf(f.rib, M), frameMat));
    const glass = castWindows(cuttable(new THREE.MeshStandardMaterial({ color: 0xe9ecef, emissive: 0x000000, roughness: 0.35, transparent: true, opacity: 0.9 }))), pane = geometryOf(f.glass, M);
    aimCast(glass, panelOf(pane, LED_GAP), pane);
    glass.userData.face = i;
    parts.ornament.materials.add(glass);
    holder.add(new THREE.Mesh(pane, glass));
    if (f.led) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, ...GLOW }));
      s.position.fromArray(f.led.position);
      s.scale.setScalar(9);
      s.userData.glass = glass;
      holder.add(s);
      ledSprites.push(s);
    }
  });
  if (!isLily()) standOnCorner(holder);
  fitEnd(isLily() ? null : holder);
  if (!isLily()) {
    // the outside of each panel is its flat side, z = 0 before it folds. A panel ends up to 0.54 from its edge, before the scale
    const planes = ornFaces.map((f) => { const M = new THREE.Matrix4().set(...f.fold.flat()), n = new THREE.Vector3().setFromMatrixColumn(M, 2), d = n.dot(new THREE.Vector3().setFromMatrixPosition(M)); return d < 0 ? { n: n.negate(), d: -d } : { n, d }; });
    const edges = new THREE.Mesh(edgeBars(planes, holder.children.filter((m) => m.material === frameMat).map((m) => m.geometry), { half: 0.57, hole: 3.5 }), frameMat);
    edges.name = "edges";
    holder.add(edges);
  }
  g.add(holder);
  g.position.copy(parts.ornament.home);
  holder.add(ornLight);
  parts.ornament.home.set(STEM_X, STEM_Y, LID_TOP + SPROUT.corner);
  parts.ornament.ready = true;
  applyExplode();
  updateLights(performance.now());
  (inside.sync(), explore.refresh());
  refit();
  markDirty();
}
/** The bloom is drawn round its middle, with one corner straight down: the corner with the opening for the stem, except on the one with 12 sides.
 *  That corner stands in the cup, and the bloom is as big as it is printed. */
function standOnCorner(holder) {
  const v = new THREE.Vector3();
  let far = 0;
  holder.updateMatrixWorld(true);
  holder.traverse((m) => { const at = m.isMesh && m.material === frameMat ? m.geometry.attributes.position : null; for (let i = 0; at && i < at.count; i++) far = Math.max(far, v.fromBufferAttribute(at, i).length()); });
  const wide = state.solid === "tetra" ? far * Math.sqrt(8 / 3) : far * 2, k = SPROUT.ornament[state.solid] / wide;
  holder.scale.setScalar(k);
  holder.position.set(0, 0, far * k);
  // the three lower windows of the one with 12 sides stand over the three petals of the cup
  frameWalls.uDeep.value = 0;                              // only the one with 12 sides has its inside taken out: on the others that cut took the frame away
  if (state.solid === "dodeca") {
    const low = windows(holder).sort((a, b) => a.center.z - b.center.z)[0].center;
    holder.rotation.z = -Math.PI / 6 - Math.atan2(low.y, low.x);
    // which way each window looks, one of each opposite pair; the walls start 17.9 from the middle, before the scale
    const ways = [];
    for (const f of ornFaces) { const w = new THREE.Vector3().setFromMatrixColumn(new THREE.Matrix4().set(...f.fold.flat()), 2).normalize(); if (!ways.some((x) => Math.abs(x.dot(w)) > 0.99)) ways.push(w); }
    ways.slice(0, 6).forEach((w, i) => frameWalls.uWalls.value[i].copy(w));
    frameWalls.uDeep.value = 17.9;
  }
}
/** the lily with its closed point in the cup of the stem */
function lilyHolder() {
  const g = new THREE.Group(), halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, ...GLOW }));
  halo.position.z = 32;
  halo.scale.setScalar(26);
  ledSprites.push(halo);
  g.add(new THREE.Mesh(LILY.geometry, petalMat), halo);
  g.scale.setScalar(SPROUT.lily / 100);
  g.position.z = LILY_POINT - SPROUT.corner;
  return g;
}
/** the middle of each window of the ornament, from its own middle when it stands alone, and its light now */
function windows(holder) {
  holder.updateWorldMatrix(true, true);
  return holder.children.filter((m) => m.isMesh && m.material.userData.face != null).map((m) => { m.geometry.computeBoundingBox(); return { center: m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld), color: m.material.emissive }; });
}
const inside = createInside({
  stage, at: new THREE.Vector3(STEM_X, STEM_Y, LID_TOP),
  materials: () => ["ornament", ...TOP, "shell", "button", "base", "usb"].flatMap((id) => [...parts[id].materials]),
  faces: () => (parts.ornament.group.children[0] ? windows(parts.ornament.group.children[0]) : []),
  // the light in the middle stands in for the LEDs. With the ornament open you see the LEDs themselves, so it goes down
  opened: (v) => { cutOpen = v; applyExplode(); updateLights(performance.now()); },
  fits: () => state.solid === "dodeca",
  need: loadBoard,
});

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
const LAMP_POWER = 4, THROUGH = 1.5;                        // how strong the lamp in the lily is, and how much of it comes through the petals (by eye)
/** The light that falls on the case, mostly white: in the full color of the lights a gray case looked green. The windows and the logo keep the color. */
const CALM = 0.8;
function calm(c) { const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return c.lerp(tmpWhite.setRGB(y, y, y), CALM); }
const tmpWhite = new THREE.Color();
function updateLights(t) {
  stage.room(state.power);
  userColour.set(state.colour);
  const n = ornFaces?.length ?? 0;
  const on = state.power;
  const k = on ? state.brightness : 0;
  const avg = new THREE.Color(0, 0, 0);
  for (const m of parts.ornament.materials) {
    if (m.userData.face == null) continue;
    faceColour(m.userData.face, n, t, tmp);
    m.emissive.copy(tmp).multiplyScalar(1.3 * k * evenly(tmp, 2));
    avg.add(tmp);
  }
  if (isLily()) {
    faceColour(0, 1, t, avg);
    petalMat.emissive.copy(avg).multiplyScalar(THROUGH * k * evenly(avg));
    lamp.light([avg], LAMP_POWER * k * evenly(avg));
  }
  for (const s of ledSprites) {
    s.material.color.copy(s.userData.glass?.emissive ?? avg).multiplyScalar(0.8 - 0.45 * cutOpen);
    s.visible = on;
  }
  if (n && !isLily()) avg.multiplyScalar(1 / n);
  calm(ornLight.color.copy(avg));
  ornLight.intensity = on ? (isLily() ? 0 : 900) * k * (1 - 0.96 * cutOpen) : 0;
  const glow = on && state.caseGlow;
  faceColour(0, 1, t, tmp);
  caseLight.color.copy(state.effect === "seed" ? avg : tmp);
  calm(caseLight.color);
  caseLight.intensity = glow ? 500 * k * (1 - 0.97 * cutOpen) : 0;
  caseMat.emissive.copy(caseLight.color).multiply(caseMat.color).multiplyScalar(glow ? 0.12 * k : 0);      // light through plastic takes the color of the plastic, so a gray case stays gray
  logoMat.emissive.copy(state.effect === "seed" ? avg : tmp).multiplyScalar(on ? 0.9 * k : 0);
  inside.light();
  markDirty();
}
const MOVING = ["breathe", "rainbow", "chase", "sparkle"];
const animated = () => state.power && !reduceMotion.matches && MOVING.includes(state.effect);

// ---------------------------------------------------------------- UI
let catalogProduct = null;
const seedValue = () => cleanSeed(state.seed) || "hyphi";

const regrow = () => { writeHash(); stage.refreshInfo(); growCase(); growOrnament(); paintPetals(); };
const seedBox = seedInput(state, () => { looks.reset(); regrow(); });
$("seed-random").onclick = () => seedBox.set(randomSeed());
let switches = {};                                          // the filament switches of the shop
/** the pattern and the color of the petals: only for the lily, and Stargazer has its own colors */
function fillPetals() {
  fillSelect($("petals"), isLily() ? Object.entries(PETALS) : [], state.petals);
  fillSelect($("petal-colour"), isLily() && state.petals !== "stargazer" ? filamentEntries("smart-sprout", "petalcolor", PETAL_COLORS, switches) : [], state.petalColour);
}
/** The studio light is a little warm, and a gray case looked brown in it. This takes that much warmth out of the color, so that the picture matches the roll. */
function paintCase() { const { color } = caseMat; color.setHex(CASE_COLOURS[state.caseColour][1]); color.setRGB(color.r * 0.93, color.g, Math.min(1, color.b * 1.13), THREE.LinearSRGBColorSpace); }
function fillColours() {
  fillSelect($("case-colour"), filamentEntries("smart-sprout", "case", CASE_COLOURS, switches), state.caseColour);
  fillSelect($("stem-colour"), filamentEntries("smart-sprout", "stem", STEM_COLOURS, switches), state.stemColour);
}
function paintPetals() { dress(state.petals, hexOf(PETAL_COLORS[state.petalColour][1]), [lookSeed(seedValue(), state.look)]).catch((err) => showError("That pattern did not load.", err, paintPetals)); }
for (const [id, key] of [["petals", "petals"], ["petal-colour", "petalColour"]]) $(id).onchange = () => { state[key] = $(id).value; fillPetals(); paintPetals(); writeHash(); stage.refreshInfo(); };
$("solid").onchange = () => { state.solid = $("solid").value; fillPetals(); writeHash(); stage.refreshInfo(); growOrnament(); };
// one pattern for the case and the windows; a link or a saved design can still hold two
$("pattern").onchange = () => { state.pattern = state.opattern = $("pattern").value; writeHash(); growCase(); growOrnament(); };
$("design").onchange = () => { state.design = $("design").value; loadStem().catch((err) => showError("That stem did not load.", err, () => location.reload())); writeHash(); stage.refreshInfo(); };
$("stem-colour").onchange = () => { state.stemColour = $("stem-colour").value; paintStem(); writeHash(); stage.refreshInfo(); };
$("case-colour").onchange = () => { state.caseColour = $("case-colour").value; paintCase(); writeHash(); markDirty(); };
setupShare($("share"), hash);
setupRandom({ stage, also: () => seedBox.set(randomSeed()) });

// the main board is only fetched when you can see it, or a while after the page has opened
async function needBoard() {
  if (parts.board.ready) return;
  busy("Loading the board");
  try { await loadBoard(); } catch (err) { showError("The main board did not load.", err, () => needBoard().catch(() => {})); throw err; } finally { busy(""); }
}
/** what is in the case and in the stem */
async function needInside() {
  await needBoard();
  if (inside.loaded) return;
  busy("Loading the inside");
  try { await inside.load(); } catch (err) { showError("The inside did not load.", err, () => needInside().catch(() => {})); throw err; } finally { busy(""); }
}
const explore = createExplore({
  stage, state, steps: STEPS, tags: () => details,
  has: (id) => id !== "flex" || inside.fits(),
  first: () => (parts.board.ready && inside.loaded ? null : needInside()),
  shell: () => ["ornament", "shell", "button", "base"].flatMap((id) => [...parts[id].materials]),
  inside: needInside,
  faded(v) { through = v; applyExplode(); inside.light(); },
  cut: inside,
});
createLights({
  stage, on: () => state.power, flip: () => { state.power = !state.power; updateLights(performance.now()); },
  sliders: [
    { label: "Brightness", get: () => state.brightness, set: (v) => { state.brightness = v; updateLights(performance.now()); } },
    { label: "Speed", get: () => state.speed, set: (v) => { state.speed = v; updateLights(performance.now()); }, shown: () => MOVING.includes(state.effect) },
  ],
  opens: [
    { label: () => (state.clipOpen > 0.5 ? "Close clip" : "Open clip"), run: () => { stage.look(["shell", "base", "usb", "clip"], [0.75, -1, -0.15]); return toggleClip(); } },
    { label: () => (usbHand.open ? "Close USB cover" : "Open USB cover"), run: () => toggleUsb(!usbHand.open, true) },
  ],
  shut() { usbHand.to(0); if (state.clipOpen > 0.5) toggleClip(); },
});

$("explore").addEventListener("click", () => usbHand.to(0));         // Explore starts from a Sprout that is shut

// ---------------------------------------------------------------- details, on the model itself
// Facts from the product page and the parts' own files.
const FACES_OF = { tetra: 4, cube: 6, octa: 8, dodeca: 12, icosa: 20 };
const seen = (id, off = false) => () => (parts[id].ready && parts[id].group.visible && (!off || state.explode > 0) ? [id] : []);
const details = createDetails({ stage, items: [
  { name: "Charm", at: ["ornament"], from: [0.62, -0.95, 0.4],
    text: () => (isLily() ? "A small folded lily that glows from the inside." : `A glowing ${SHAPES[state.solid].toLowerCase()}. Each of its ${FACES_OF[state.solid]} panels has its own LED.`),
    more: () => [isLily() ? "It has one light, in a color from your design." : "So every panel can have its own color.", "The light reacts to sound and motion."] },
  { name: "Bendable stem", text: "Two aluminum wires inside hold it the way you bend it.", at: ["stem"], from: [0.62, -0.95, 0.25],
    more: () => [`This one has the ${STEM_DESIGNS[state.design].toLowerCase()} design.`, "Pick another design and color under Stem."] },
  { name: "Grown case", text: "The texture on it grows from your word.", show: ["shell", "base", "usb"], from: [0.62, -0.95, 0.75],
    at: () => { const all = stage.surface(["shell"], 160).map((p) => ({ p, w: stage.inWorld(p) })), box = new THREE.Box3().setFromPoints(all.map(({ w }) => w)), front = new THREE.Vector3(box.min.x * 0.45, box.min.y, (box.min.z + box.max.z) / 2); return all.sort((a, b) => a.w.distanceToSquared(front) - b.w.distanceToSquared(front)).filter((_, i) => i % 5 === 0).map(({ p }) => p); },        // its side wall, clear of the button
    more: ["Inside are two microphones, a motion sensor and a rechargeable battery."] },
  { name: "Power button", text: "Switches your Sprout on and off.", show: ["shell", "base", "usb"], from: [0.3, -0.7, 1],
    at: () => { if (!button?.parent) return []; button.updateWorldMatrix(true, true); const box = new THREE.Box3().setFromObject(button), c = box.getCenter(new THREE.Vector3()); return [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].map(([x, y]) => new THREE.Vector3(c.x + (x * (box.max.x - box.min.x)) / 2, c.y + (y * (box.max.y - box.min.y)) / 2, box.max.z)); } },
  { name: "USB-C", text: "Charges by USB-C, behind a small cover.", show: ["shell", "base", "usb"], at: ["usb"], from: [1, -0.5, 0.35],
    more: ["The battery holds 120 mAh."], act: { label: () => (usbHand.open ? "Close it" : "Open it"), run: () => toggleUsb(!usbHand.open, true) } },
  { name: "Clip", text: "It clips onto your clothes or your gear.", show: ["shell", "base", "usb", "clip"], at: ["clip"], from: [0.6, -0.8, -0.7],
    more: ["Tap it to open it.", "The bottom piece slides off to open the case."] },
  // what is inside, once you can see it
  { name: "Flex PCB", at: seen("flex"), text: "One custom board, folded into 12 panels with an LED on each.", more: ["Its flat tail runs down the stem and plugs into the main board."] },
  { name: "Wires", at: seen("wires"), text: "Two aluminum wires hold the stem the way you bend it." },
  { name: "Main board", at: seen("board"), text: "Runs the lights, listens to the music and charges by USB-C." },
  { name: "Battery", at: seen("battery"), text: "A 120 mAh rechargeable cell under the main board." },
  // and the small parts, once they are off
  { name: "Joint", at: seen("joint", true), text: "Joins the stem to the charm." },
  { name: "Collar", at: seen("collar", true), text: "Holds the foot of the stem in the case." },
  { name: "Tape", at: seen("tape", true), text: "Foam tape holds the clip on the case." },
  { name: "Bottom piece", at: seen("base", true), text: "Slides off to open the case." },
] });

$("effect").onchange = () => { state.effect = $("effect").value; updateLights(performance.now()); };
reduceMotion.addEventListener("change", () => updateLights(performance.now()));

// cart: only when the shop sells Hyphi Sprout. The whole design goes with it; the bloom shape sets the price.
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const catalog = await loadCatalog();
    catalogProduct = catalog.products.find((p) => p.slug === "smart-sprout") ?? null;
    const o = catalogProduct?.options?.find((x) => x.id === "solid");
    if (o) fillSelect($("solid"), choiceEntries(o.choices), state.solid);
    stage.refreshInfo();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "" : "Not on sale right now.";
      if (catalogProduct?.status === "coming-soon") $("add-cart").textContent = "Coming soon";
      return;
    }
    if (await soldOut("smart-sprout")) {
      $("add-cart").textContent = "Sold out";
      reason.textContent = "This batch is sold out.";
      return;
    }
    $("add-cart").disabled = false;
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      const { added, max } = window.HyphiCart.add("smart-sprout", { solid: state.solid }, 1, hash.settings());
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
writeHash();
fillSelect($("solid"), SHAPE_FALLBACK.map(([v, l]) => [v, l]), state.solid);
fillPetals();
paintPetals();
fillColours();
fillSelect($("pattern"), [["auto", "Surprise"], ...["voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"].map((p) => [p, PATTERN_NAMES[p]])], state.pattern);
fillSelect($("design"), Object.entries(STEM_DESIGNS), state.design);
availability().then((a) => { switches = a.filaments; fillPetals(); fillColours(); stage.refreshInfo(); });
fillSelect($("effect"), EFFECTS, state.effect);
paintCase();
$("seed").value = state.seed;
stage.refreshInfo();
setupCart();
stage.start();

busy("Loading the parts");
loadStaticParts()
  .then(() => { applyExplode(); refit(); setTimeout(() => loadBoard().catch(() => {}), 1500); })
  .catch((err) => showError("Some parts did not load.", err, () => location.reload()))
  .finally(() => busy(""));
growOrnament();
growCase();
