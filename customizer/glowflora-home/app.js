// GlowFlora Home full-page 3D customizer.
// Case parts are the current CAD rebuild (hardware/glowflora-home/v2-rebuild, "v2r"), baked to GLB in ./models.
// The shell and the lid are drawn here as surfaces of revolution, so the seeded pattern can be pressed into them
// and so a new case profile (the tapered redesign) only needs new numbers below.
// Patterns grow in ./pattern-worker.js with the shared engine (../src/patterns.js, unchanged). Units are mm, z up.
import * as THREE from "three";
import { $, reduceMotion, randomSeed, fillSelect, hashState, clear, glowTexture, loadGlb, setupShare, createStage, workerClient } from "../shared/stage.js";

// ---------------------------------------------------------------- case geometry (v2r, gfh_v2r_model.py)
const R = 53;                     // outside radius (OD 106)
const SHELL_Z0 = 26, SHELL_TOP = 84, SHELL_IR = 101.2 / 2;
const LID_Z0 = 81.6, LID_R = 101.2 / 2 - 0.1, HOLE_R = 6.2;
const SKIRT_R = 103.4 / 2 + 0.1;
const SIDE_Z0 = SHELL_Z0 + 0.6, SIDE_Z1 = SHELL_TOP - 1.2;   // the straight outside wall, where the side pattern goes
const TOP_R1 = LID_R - 0.6;                                     // flat top of the lid, inside its rim chamfer
const TOP_R0 = 12.5;                                            // keep-out round the nut (hex base is 19 across flats)
const NUT_TOP = 113;                                            // top of the strain-relief column
const LED_R = 45.5, LED_N = 12, LED_AZ0 = 15, LED_Z = 16.2;     // the 12 LEDs on the underside of the board
const SEAM = 24;                                                // flat band at the back, where the side pattern meets
// outside of the shell, bottom to top (r, z). Only the straight wall is patterned.
const SHELL_REST = [[R, SIDE_Z1], [R - 1.2, SHELL_TOP], [SHELL_IR, SHELL_TOP], [SHELL_IR, LID_Z0], [49.4, LID_Z0], [49.4, LID_Z0 - 0.6],
  [SHELL_IR, LID_Z0 - 1.8], [SHELL_IR, SHELL_Z0 + 5.2], [SKIRT_R, SHELL_Z0 + 4], [SKIRT_R, SHELL_Z0], [R - 0.6, SHELL_Z0], [R, SIDE_Z0]];
const LID_REST = [[TOP_R1, SHELL_TOP], [LID_R, SHELL_TOP - 0.6], [LID_R, LID_Z0], [10.4, LID_Z0], [10.4, LID_Z0 - 3], [8.4, LID_Z0 - 3], [8.4, LID_Z0], [HOLE_R, LID_Z0], [HOLE_R, SHELL_TOP]];

// ---------------------------------------------------------------- options
const PATTERNS = [["auto", "Chosen by the seed"], ["voronoi", "Voronoi"], ["pebbles", "Pebbles"], ["hyphae", "Hyphae"], ["contours", "Contours"], ["truchet", "Truchet"], ["moire", "Moire"], ["reaction", "Reaction (slow to grow)"], ["none", "Smooth"]];
const PATTERN_NAMES = Object.fromEntries(PATTERNS);
const BLOOM_FALLBACK = [["3", "3 blooms"], ["4", "4 blooms"], ["5", "5 blooms"]];
const POT_FALLBACK = { black: ["Matte black", "#1b1b22"], terracotta: ["Terracotta", "#c4693f"] };
const PAPERS = { white: ["Iridescent white", 0xf4f1ff], pink: ["Iridescent pink", 0xffc4e6], violet: ["Iridescent violet", 0xc9b6ff], gold: ["Iridescent gold", 0xffe2a8] };
const EFFECTS = [["solid", "One colour"], ["breathe", "Breathe"], ["rainbow", "Rainbow"], ["chase", "Chase"], ["sparkle", "Sparkle"], ["music", "Music (simulated beat)"]];

const PART_INFO = {
  blooms: { name: "Blooms", what: "Origami flowers folded from iridescent paper. LEDs at the base of each bloom light it from inside. This is the blooms light zone.", explode: [0, 0, 150] },
  stems: { name: "Stems", what: "6 mm stems with a 14 AWG solid copper core. The core carries power up to the blooms and holds any pose you bend it into. Three thin wires run round it under heat shrink.", explode: [0, 0, 112] },
  nut: { name: "Strain-relief nut", what: "Threads onto the collar and clamps the lid. Its twisted column narrows toward the stem so the stem cannot bend sharply where it leaves the case.", explode: [0, 0, 96] },
  lid: { name: "Lid", what: "Closes the top. Your seed grows the pattern across it, out from the stem.", explode: [0, 0, 76] },
  collar: { name: "Collar", what: "Two rigid halves clamp the stem and snap into the top frame plate. The M12 thread on top takes the nut.", explode: [0, 0, 56] },
  shell: { name: "Shell", what: "The case wall. Your seed grows the pattern all the way round. The pattern fades flat at the back, behind the port.", explode: [0, 0, 36] },
  frame: { name: "Frame plates", what: "Three flat plates on three spacers. The bottom plate screws to the board and catches the stem core. The top plate holds the collar high up, for leverage.", explode: [0, 0, 14] },
  board: { name: "Main board", what: "100 mm round board with an ESP32-C3 running WLED, the navigation switch, the IR receiver and the charger. 12 LEDs on its underside shine down into the base.", explode: [0, 0, -16] },
  battery: { name: "Battery", what: "18650 lithium cell that lets the lamp run without the cable.", explode: [0, 0, -16] },
  band: { name: "Glow band", what: "Translucent ring round the base. The 12 board LEDs light it from inside. This is the base ring light zone.", explode: [0, 0, -44] },
  bezel: { name: "Port bezel", what: "Frames the USB-C port and the thumb wheel at the back.", explode: [0, -64, -44] },
  base: { name: "Base", what: "The foot. It holds the board, and its ridges take the hit in a drop so the LEDs do not. Its floor reflects the LED light out through the glow band.", explode: [0, 0, -72] },
};

// ---------------------------------------------------------------- state + URL
const state = {
  seed: "", sidePattern: "auto", topPattern: "auto", scale: "3", depth: "0.8", blooms: "3", pot: "black", paper: "white", mode: "customize",
  power: true, speed: 0.5,
  zones: { f: { effect: "breathe", colour: "#ff6bd5", bright: 0.8 }, r: { effect: "rainbow", colour: "#7b5cfa", bright: 0.7 } },
  explode: 0, xray: false, labels: true, selected: null,
};
const hash = hashState(state, { seed: "seed", sp: "sidePattern", tp: "topPattern", size: "scale", depth: "depth", blooms: "blooms", pot: "pot", paper: "paper", mode: "mode" }, "glow-flora-home");
const okPattern = (p) => PATTERN_NAMES[p] != null;
function readHash() {
  hash.read();
  if (!okPattern(state.sidePattern)) state.sidePattern = "auto";
  if (!okPattern(state.topPattern)) state.topPattern = "auto";
  const sc = Number(state.scale); state.scale = String(Number.isFinite(sc) ? Math.min(5, Math.max(2, sc)) : 3);
  const d = Number(state.depth); state.depth = String(Number.isFinite(d) ? Math.min(1.2, Math.max(0, d)) : 0.8);
  if (!["3", "4", "5"].includes(state.blooms)) state.blooms = "3";
  if (!POT_FALLBACK[state.pot]) state.pot = "black";
  if (!PAPERS[state.paper]) state.paper = "white";
}
const writeHash = hash.write;
const seedValue = () => state.seed.trim() || "hyphi";

// ---------------------------------------------------------------- stage
// one material per part, so a part can fade on its own when another is picked
const potBase = new THREE.MeshStandardMaterial({ color: POT_FALLBACK.black[1], roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
const POT = Object.fromEntries(["shell", "lid", "base", "nut", "bezel"].map((id) => [id, potBase.clone()]));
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
  animated: () => animated(),
  tick: (t) => updateLights(t),
  saveState: () => writeHash(),
  describe: () => ({
    status: `${bloomLabel()} · Lights ${state.power ? "on" : "off"}`, on: state.power,
    customize: `${potLabel()} pot · ${patternInfo ? PATTERN_NAMES[patternInfo.side] ?? patternInfo.side : "pattern growing"}`,
    control: state.power ? `Blooms ${$("f-effect").selectedOptions[0]?.text ?? ""} · Ring ${$("r-effect").selectedOptions[0]?.text ?? ""}` : "Off",
    order: catalogProduct?.price ? `$${(catalogProduct.price / 100).toFixed(2)} each` : undefined,
  }),
});
const { scene, parts, busy, busyText, showError, applyExplode, applyXray, applySelection, setMode, refit, markDirty } = stage;
const call = workerClient(new URL("./pattern-worker.js", import.meta.url), (e) => showError("The pattern engine could not start in this browser.", e));
for (const [id, m] of [...Object.entries(POT), ...Object.entries(FRAME), ["band", bandMat], ["board", boardMat], ["stems", stemMat], ["blooms", petalMat]]) parts[id].materials.add(m);

// ---------------------------------------------------------------- static parts (GLB)
const PART_FILES = {
  base: ["base"], band: ["glow_band"], bezel: ["port_bezel"], frame: ["plate_a_stem_catch", "plate_b", "plate_c", "spacer_1", "spacer_2", "spacer_3", "catch_cap"],
  collar: ["collar_half_a", "collar_half_b"], nut: ["strain_relief_nut"], battery: ["ref_battery_18650"], board: ["ref_board_leds", "ref_wires"], stems: ["ref_stem"],
};
const PART_MATS = { base: POT.base, band: bandMat, bezel: POT.bezel, frame: FRAME.frame, collar: FRAME.collar, nut: POT.nut, stems: stemMat };
const SPECIAL = {
  ref_battery_18650: new THREE.MeshStandardMaterial({ color: 0x3a6fd8, roughness: 0.4 }),
  ref_board_leds: new THREE.MeshStandardMaterial({ color: 0xf6f6f0, roughness: 0.3, emissive: 0x000000 }),
  ref_wires: new THREE.MeshStandardMaterial({ color: 0xb8412d, roughness: 0.5 }),
};
for (const [k, m] of Object.entries(SPECIAL)) parts[k === "ref_battery_18650" ? "battery" : "board"].materials.add(m);
const ANCHORS = { base: [-48, 0, 3], band: [52, 0, 20], bezel: [10, -54, 24], frame: [30, 30, 52], collar: [9, 0, 74], nut: [10, 0, 100], battery: [30, 16, 20], board: [-30, -20, 18.7], stems: [0, 0, 150] };
let bandGeo = null;

async function loadStaticParts() {
  const jobs = Object.entries(PART_FILES).flatMap(([part, files]) => files.map((f) => [part, f]));
  const scenes = await Promise.all(jobs.map(([, f]) => loadGlb(new URL(`./models/${f}.glb`, import.meta.url).href)));
  jobs.forEach(([part, f], i) => {
    const root = scenes[i];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.material = SPECIAL[f] ?? PART_MATS[part];
      if (f === "glow_band") bandGeo = o.geometry;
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
const SIDE_COLS = 769, SIDE_ROWS = Math.round((SIDE_Z1 - SIDE_Z0) / 0.4) + 1;
const TOP_SEGS = 513, TOP_RINGS = Math.round((TOP_R1 - HOLE_R) / 0.4) + 1;
const SEAM_AZ = -Math.PI / 2;  // s = 0 at the port side
function buildCase() {
  const depth = Number(state.depth);
  const per = 2 * Math.PI * R;
  const side = gridSurface(SIDE_ROWS, SIDE_COLS, (i, j) => {
    const s = (per * i) / (SIDE_COLS - 1), z = SIDE_Z0 + ((SIDE_Z1 - SIDE_Z0) * j) / (SIDE_ROWS - 1);
    const r = R - depth * (1 - sample(maps?.side, s, z));
    const a = SEAM_AZ + s / R;
    return [r * Math.cos(a), r * Math.sin(a), z];
  });
  const top = gridSurface(TOP_RINGS, TOP_SEGS, (i, j) => {
    const r = HOLE_R + ((TOP_R1 - HOLE_R) * j) / (TOP_RINGS - 1), a = (2 * Math.PI * i) / (TOP_SEGS - 1);
    const x = r * Math.cos(a), y = r * Math.sin(a);
    return [x, y, SHELL_TOP - depth * (1 - sample(maps?.top, x, y))];
  });
  clear(parts.shell.group);
  clear(parts.lid.group);
  parts.shell.group.add(new THREE.Mesh(side, POT.shell), new THREE.Mesh(lathe(SHELL_REST), POT.shell));
  parts.lid.group.add(new THREE.Mesh(top, POT.lid), new THREE.Mesh(lathe(LID_REST), POT.lid));
  for (let k = 0; k < 6; k++) {    // underside ribs
    const rib = new THREE.Mesh(new THREE.BoxGeometry(35.6, 1.6, 3), POT.lid);
    const a = THREE.MathUtils.degToRad(30 + 60 * k);
    rib.position.set(27.8 * Math.cos(a), 27.8 * Math.sin(a), LID_Z0 - 1.5);
    rib.rotation.z = a;
    parts.lid.group.add(rib);
  }
  parts.shell.anchor.set(0, -R - 1, 56);
  parts.lid.anchor.set(-30, 0, SHELL_TOP + 1);
  parts.shell.ready = parts.lid.ready = true;
  applyXray();
  applySelection();
  markDirty();
}

let growJob = 0;
async function growPattern() {
  const job = ++growJob;
  const scale = Number(state.scale);
  const none = (p) => p === "none";
  busy("Growing the pattern");
  try {
    const r = await call("grow", {
      seed: seedValue(), scale,
      sidePattern: none(state.sidePattern) ? "auto" : state.sidePattern, topPattern: none(state.topPattern) ? "auto" : state.topPattern,
      side: { per: 2 * Math.PI * R, z0: SIDE_Z0, z1: SIDE_Z1, edge: 2.0, seam: SEAM },
      top: { r0: TOP_R0, r1: TOP_R1, edge: 1.5 },
    }, (m) => busyText(m.step === "top" ? "Growing the top pattern" : "Growing the pattern"));
    if (job !== growJob) return;
    maps = { side: none(state.sidePattern) ? null : r.side, top: none(state.topPattern) ? null : r.top };
    patternInfo = { side: none(state.sidePattern) ? "none" : r.side.pattern, top: none(state.topPattern) ? "none" : r.top.pattern, digest: r.side.digest };
    buildCase();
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
  const start = new THREE.Vector3(0, 0, 134);
  let top = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n + 0.35;
    const reach = 34 + 14 * ((k * 7) % 3);
    const h = 228 + 34 * ((k * 5) % n) / n + 14 * (k % 2);
    const tip = new THREE.Vector3(reach * Math.cos(a), reach * Math.sin(a), h);
    const curve = new THREE.CatmullRomCurve3([start, new THREE.Vector3(0, 0, 150), new THREE.Vector3(tip.x * 0.35, tip.y * 0.35, 170 + (h - 170) * 0.3), new THREE.Vector3(tip.x * 0.85, tip.y * 0.85, h - 34), tip]);
    branches.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 3, 10, false), stemMat));
    const b = bloomMesh();
    b.position.copy(tip);
    // face the bloom along the stem end, tipped out a little
    const dir = curve.getTangent(1).normalize();
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    parts.blooms.group.add(b);
    const light = new THREE.PointLight(0xffffff, 0, 120, 1.6);
    light.position.copy(tip).addScaledVector(dir, 10);
    parts.blooms.group.add(light);
    bloomLights.push(light);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.position.copy(tip).addScaledVector(dir, 6);
    s.scale.setScalar(34);
    parts.blooms.group.add(s);
    bloomSprites.push(s);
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
  const l = new THREE.PointLight(0xffffff, 0, 140, 1.4);
  const a = (2 * Math.PI * k) / 3;
  l.position.set(40 * Math.cos(a), 40 * Math.sin(a), 10);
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
    ["Sides", patternInfo ? name(patternInfo.side) : "growing"],
    ["Top", patternInfo ? name(patternInfo.top) : "growing"],
    ["Pattern size", `${Number(state.scale).toFixed(1)}x`],
    ["Blooms", bloomLabel()],
    ["Pot", potLabel()],
  ];
  if (patternInfo?.digest) rows.push(["Fingerprint", patternInfo.digest.slice(0, 16)]);
  $("summary").replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; return [dt, dd]; }));
  stage.refreshInfo();
  $("back-link").href = `/products/glow-flora-home/`;
}
function fillOptions() {
  fillSelect($("blooms"), (optionChoices("blooms") ?? BLOOM_FALLBACK.map(([id, label]) => ({ id, label }))).map((c) => [c.id, c.label]), state.blooms);
  fillSelect($("pot"), (optionChoices("pot") ?? Object.entries(POT_FALLBACK).map(([id, [label]]) => ({ id, label }))).map((c) => [c.id, c.label]), state.pot);
}

let seedTimer = 0;
const regrow = () => { writeHash(); renderSummary(); growPattern(); };
$("seed").addEventListener("input", () => {
  state.seed = $("seed").value;
  clearTimeout(seedTimer);
  seedTimer = setTimeout(regrow, 600);
});
$("seed-random").onclick = () => { state.seed = randomSeed(); $("seed").value = state.seed; regrow(); };
$("side-pattern").onchange = () => { state.sidePattern = $("side-pattern").value; regrow(); };
$("top-pattern").onchange = () => { state.topPattern = $("top-pattern").value; regrow(); };
let scaleTimer = 0;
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
$("blooms").onchange = () => { state.blooms = $("blooms").value; writeHash(); renderSummary(); buildBlooms(); refit(); };
$("pot").onchange = () => { state.pot = $("pot").value; applyPot(); writeHash(); renderSummary(); };
$("paper").onchange = () => { state.paper = $("paper").value; petalMat.color.setHex(PAPERS[state.paper][1]); writeHash(); markDirty(); };
setupShare($("share"), hash);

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

// cart: only when the shop sells GlowFlora Home. The whole design goes with it; blooms and pot set the price.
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
      reason.textContent = catalogProduct?.status === "coming-soon" ? "GlowFlora Home is coming soon. Orders are not open yet." : "GlowFlora Home is not on sale right now.";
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
writeHash();
fillSelect($("side-pattern"), PATTERNS, state.sidePattern);
fillSelect($("top-pattern"), PATTERNS, state.topPattern);
fillSelect($("paper"), Object.entries(PAPERS).map(([k, [l]]) => [k, l]), state.paper);
fillOptions();
petalMat.color.setHex(PAPERS[state.paper][1]);
applyPot();
$("seed").value = state.seed;
$("scale").value = Math.round(Number(state.scale) * 10);
$("scale-out").textContent = `${Number(state.scale).toFixed(1)}x`;
$("depth").value = Math.round(Number(state.depth) * 10);
$("depth-out").textContent = `${Number(state.depth).toFixed(1)} mm`;
renderSummary();
syncMotion();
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
