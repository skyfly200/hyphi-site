// Hyphi Sprout full-page 3D customizer.
// Geometry for the case and the ornament comes from the customizer worker (../web/worker.js, unchanged).
// Board, stem, slide base and USB cover are baked GLB parts (./models). Units are mm, z up.
// The stage (renderer, camera, view tools, parts, modes) is shared: ../shared/stage.js.
import * as THREE from "three";
import { $, reduceMotion, randomSeed, fillSelect, lookStepper, seedInput, cleanSeed, latestOnly, soldOut, hashState, geometryOf, clear, glowTexture, loadGlb, setupShare, createStage, workerClient } from "../shared/stage.js";
import { lookSeed, MAX_LOOK } from "../shared/look.js";
// ---------------------------------------------------------------- data
const SHAPES = { tetra: "Tetrahedron", cube: "Cube", octa: "Octahedron", dodeca: "Dodecahedron", icosa: "Icosahedron" };
const SHAPE_FALLBACK = [
  ["tetra", "Tetrahedron", "4 faces · 4 LEDs"], ["cube", "Cube", "6 faces · 6 LEDs"], ["octa", "Octahedron", "8 faces · 8 LEDs"],
  ["dodeca", "Dodecahedron", "12 faces · 12 LEDs"], ["icosa", "Icosahedron", "20 faces · 20 LEDs"],
];
const CASE_COLOURS = { sage: ["Sage", 0x9fb8a4], bone: ["Bone", 0xe6e0d2], charcoal: ["Charcoal", 0x34363a], violet: ["Violet", 0x7b5cfa], ember: ["Ember", 0xff6b35] };
const STEM_COLOURS = { natural: ["Natural white", 0xf2f0ea], black: ["Black", 0x26262b], mint: ["Mint", 0x3dffc0], violet: ["Violet", 0x7b5cfa] };
const PATTERN_NAMES = { voronoi: "Voronoi", pebbles: "Pebbles", hyphae: "Hyphae", contours: "Contours", truchet: "Truchet", moire: "Moire", reaction: "Reaction", none: "Clear windows" };
const CASE_PATTERNS = ["auto", "voronoi", "pebbles", "hyphae", "contours", "truchet", "moire", "reaction"];
const WINDOW_PATTERNS = ["auto", "none", "voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"];

// Assembly placement (case frame, mm). Approximate: worked out from the part bounding boxes and the hand-offs.
const BOARD = { ox: -25.58, oy: -7, top: 2.43 };          // board OBJ frame -> case frame (rotated 90 deg about z)
const STEM_BOARD_XY = [7.0, 23.1];                          // stem axis in board coords (stem hand-off, 2026-12-12)
const STEM_X = STEM_BOARD_XY[1] + BOARD.ox;                 // board (x, y) -> case (y + ox, x + oy)
const STEM_Y = STEM_BOARD_XY[0] + BOARD.oy;
const LID_TOP = 7.4;                                        // manifest top.P.TOP_Z
const STEM_LEN = 50;
const PLAIN_END = 2;                                        // stem plain end that seats in the ornament

const PART_INFO = {
  ornament: { name: "Bloom ornament", what: "Folds from one flat print into the bloom shape. Each face is a window with its own rib pattern from your seed, and one LED lights each face.", explode: [0, 0, 26] },
  stem: { name: "Stem", what: "50 mm of flexible NinjaFlex TPU with three aluminium posing wires inside, so you can bend it and it stays put. The LED flex runs up through its bore.", explode: [0, 0, 14] },
  shell: { name: "Case", what: "The textured shell. Your seed grows the pattern on the top and all the way round the sides.", explode: [0, 0, 0] },
  board: { name: "Main board", what: "14 x 50 mm board with the nRF54L15 radio chip, the battery charger and 14 LEDs that light the case from inside.", explode: [0, 0, -12] },
  base: { name: "Slide base", what: "Closes the case from below and holds the board in place.", explode: [0, 0, -22] },
  usb: { name: "USB cover", what: "Soft TPU cover over the USB-C charging port.", explode: [16, 0, 0] },
};

// ---------------------------------------------------------------- state + URL
const state = {
  solid: "dodeca", seed: "", look: "1", pattern: "auto", opattern: "auto", caseColour: "sage", stemColour: "natural", mode: "customize",
  effect: "seed", colour: "#ff6b35", brightness: 0.8, speed: 0.5, power: true, caseGlow: true,
  explode: 0, xray: false, flat: false, labels: true, selected: null,
};
const hash = hashState(state, { solid: "solid", seed: "seed", pattern: "pattern", opattern: "opattern", case: "caseColour", stem: "stemColour", look: "look", mode: "mode" }, "smart-sprout");
// short links: "#d=1.<solid>.<seed>.<pattern>.<window>.<case>.<stem>.<look>&m=c"; old long links still open
const PATTERN_CODES = { auto: "a", voronoi: "v", pebbles: "p", hyphae: "h", contours: "c", truchet: "t", moire: "m", reaction: "r", cellular: "x", none: "n" };
hash.useCompact({ pattern: { map: PATTERN_CODES }, opattern: { map: PATTERN_CODES }, look: { default: "1" } });
function readHash() {
  hash.read();
  // a link can hold anything: keep only what this page offers
  if (!Object.hasOwn(SHAPES, state.solid)) state.solid = "dodeca";
  if (!CASE_PATTERNS.includes(state.pattern)) state.pattern = "auto";
  if (!WINDOW_PATTERNS.includes(state.opattern)) state.opattern = "auto";
  if (!Object.hasOwn(CASE_COLOURS, state.caseColour)) state.caseColour = "sage";
  if (!Object.hasOwn(STEM_COLOURS, state.stemColour)) state.stemColour = "natural";
}
const writeHash = hash.write;

// ---------------------------------------------------------------- stage
const caseMat = new THREE.MeshStandardMaterial({ color: CASE_COLOURS.sage[1], roughness: 0.6, metalness: 0.0, emissive: 0x000000 });
const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a3d3c, roughness: 0.55 });
const stage = createStage({
  // click the bloom on the model to switch the lights on and off (the Light panel has the same switch)
  hotspots: { ornament: { hint: () => (state.power ? "Click to switch the lights off" : "Click to switch the lights on"), run: () => { $("power").checked = !state.power; $("power").dispatchEvent(new Event("change", { bubbles: true })); stage.refreshInfo(); } } },
  partInfo: PART_INFO,
  state,
  floor: [130, 70, -4.8],
  xrayMaterials: () => [caseMat],
  onMode: (mode) => { if (mode !== "how" && state.flat) { state.flat = false; $("flat").checked = false; if (ornFaces) buildOrnament(); } },
  animated: () => animated(),
  tick: (t) => updateLights(t),
  saveState: () => writeHash(),
  describe: () => {
    const shape = $("solid").selectedOptions[0]?.text ?? SHAPES[state.solid];
    return {
      status: `${shape} · Lights ${state.power ? "on" : "off"}`, on: state.power,
      customize: `${shape} · ${CASE_COLOURS[state.caseColour]?.[0] ?? state.caseColour} case`,
      control: state.power ? $("effect").selectedOptions[0]?.text ?? "On" : "Off",
      order: catalogProduct?.price ? `$${(catalogProduct.price / 100).toFixed(2)} each` : undefined,
    };
  },
});
const { scene, parts, busy, busyText, showError, clearError, applyExplode, applyXray, applySelection, setMode, refit } = stage;
const markDirty = stage.markDirty;
parts.shell.materials.add(caseMat);
parts.ornament.materials.add(frameMat);
const call = workerClient(new URL("../web/worker.js", import.meta.url), (e) => showError("The 3D engine could not start in this browser.", e));
const STEP_WORDS = { "texture maps": "Growing the texture", "cutting the top": "Cutting the top pattern" };

// ---------------------------------------------------------------- static parts (GLB)
const glb = (name) => loadGlb(new URL(`./models/${name}.glb`, import.meta.url).href);
async function loadStaticParts() {
  const [board, stem, base, usb] = await Promise.all(["pcb", "stem", "slide_base", "usb_cover"].map(glb));
  // board: OBJ frame (x 0..14, y -50.9..0, top at z 0) -> case frame
  board.rotation.z = Math.PI / 2;
  board.position.set(BOARD.ox, BOARD.oy, BOARD.top);
  parts.board.group.add(board);
  // stem: axis +z, base at z 0
  stem.position.set(STEM_X, STEM_Y, LID_TOP);
  parts.stem.group.add(stem);
  // slide base sits at the bottom of the case, USB cover over the port end (+x)
  base.position.set(0, 0, -4.7);
  parts.base.group.add(base);
  usb.position.set(0, 0, 1.0);
  parts.usb.group.add(usb);
  const tint = (root, part, fn) => root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    fn?.(o.material, o);
    parts[part].materials.add(o.material);
  });
  tint(board, "board");
  tint(stem, "stem", (m) => { if (/ninjaflex|tpu/i.test(m.name)) { m.userData.stemBody = true; m.color.setHex(STEM_COLOURS[state.stemColour][1]); m.roughness = 0.5; } });
  tint(base, "base", (m) => { m.color.setHex(0x2c2c34); m.roughness = 0.7; });
  tint(usb, "usb", (m) => { m.color.setHex(0x1d1d22); m.roughness = 0.8; });
  parts.board.anchor.set(-8, 0, BOARD.top + 1);
  parts.stem.anchor.set(STEM_X, STEM_Y, LID_TOP + STEM_LEN * 0.55);
  parts.base.anchor.set(-14, 0, -4.2);
  parts.usb.anchor.set(30, 0, 4);
  for (const id of ["board", "stem", "base", "usb"]) parts[id].ready = true;
  markDirty();
}

// ---------------------------------------------------------------- case (worker)
let caseInfo = null;
const growCase = latestOnly(async (fresh) => {
  busy("Growing the case texture");
  try {
    const r = await call("preview", { seed: lookSeed(seedValue(), state.look), pattern: state.pattern }, (m) => busyText(`${STEP_WORDS[m.step] ?? "Growing the case"} ${Math.round(m.fraction * 100)}%`));
    if (!fresh()) return;
    clearError(growCase);
    clear(parts.shell.group);
    for (const p of r.parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(p.positions, 3));
      geo.setIndex(new THREE.BufferAttribute(p.indices, 1));
      const flat = geo.toNonIndexed();
      flat.computeVertexNormals();
      geo.dispose();
      const mesh = new THREE.Mesh(flat, caseMat);
      mesh.renderOrder = 2;
      parts.shell.group.add(mesh);
    }
    parts.shell.anchor.set(14, 9.2, 5);
    parts.shell.ready = true;
    caseInfo = r.info;
    applyXray();
    renderSummary();
    markDirty();
  } catch (err) {
    if (fresh()) showError("The case texture did not grow.", err, growCase);
  } finally {
    busy("");
  }
});

// ---------------------------------------------------------------- ornament (worker)
let ornInfo = null;
let ornFaces = null;
const ledSprites = [];
const ornLight = new THREE.PointLight(0xffffff, 0, 90, 1.6);
const caseLight = new THREE.PointLight(0xffffff, 0, 60, 1.6);
caseLight.position.set(0, 0, 3);
scene.add(caseLight);
const growOrnament = latestOnly(async (fresh) => {
  busy("Growing the bloom");
  try {
    const r = await call("ornament-preview", { seed: lookSeed(seedValue(), state.look), shape: SHAPES[state.solid], pattern: state.opattern });
    if (!fresh()) return;
    clearError(growOrnament);
    ornInfo = r.info;
    ornFaces = r.faces;
    buildOrnament();
    renderSummary();
  } catch (err) {
    if (fresh()) showError("The bloom did not grow.", err, growOrnament);
  } finally {
    busy("");
  }
});

function buildOrnament() {
  const g = parts.ornament.group;
  clear(g);
  for (const s of ledSprites) s.material.dispose();
  ledSprites.length = 0;
  for (const m of [...parts.ornament.materials]) if (m !== frameMat) { parts.ornament.materials.delete(m); m.dispose(); }
  const holder = new THREE.Group();
  const folded = !state.flat;
  ornFaces.forEach((f, i) => {
    const M = folded ? new THREE.Matrix4().set(...f.fold.flat()) : null;
    holder.add(new THREE.Mesh(geometryOf(f.panel, M), frameMat));
    if (f.rib) holder.add(new THREE.Mesh(geometryOf(f.rib, M), frameMat));
    const glass = new THREE.MeshStandardMaterial({ color: 0xe9ecef, emissive: 0x000000, roughness: 0.35, transparent: true, opacity: 0.9 });
    glass.userData.face = i;
    parts.ornament.materials.add(glass);
    holder.add(new THREE.Mesh(geometryOf(f.glass, M), glass));
    if (folded && f.led) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.position.fromArray(f.led.position);
      s.scale.setScalar(9);
      s.userData.glass = glass;
      holder.add(s);
      ledSprites.push(s);
    }
  });
  // stand the bloom on the stem tip: bottom of its box on the stem top, centred on the stem axis
  const box = new THREE.Box3().setFromObject(holder);
  const c = box.getCenter(new THREE.Vector3());
  holder.position.set(-c.x, -c.y, -box.min.z);
  if (!folded) holder.position.z += 4;
  g.add(holder);
  g.position.copy(parts.ornament.home);
  holder.add(ornLight);
  ornLight.position.set(c.x, c.y, c.z);
  const top = LID_TOP + STEM_LEN - PLAIN_END;
  parts.ornament.home.set(STEM_X, STEM_Y, top);
  parts.ornament.anchor.set(STEM_X + (box.max.x - box.min.x) / 2 + 2, STEM_Y, top + (box.max.z - box.min.z) / 2);
  parts.ornament.ready = true;
  applyExplode();
  applyXray();
  applySelection();
  updateLights(performance.now());
  refit();
  markDirty();
}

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
function updateLights(t) {
  userColour.set(state.colour);
  const n = ornFaces?.length ?? 0;
  const on = state.power;
  const k = on ? state.brightness : 0;
  const avg = new THREE.Color(0, 0, 0);
  for (const m of parts.ornament.materials) {
    if (m.userData.face == null) continue;
    faceColour(m.userData.face, n, t, tmp);
    m.emissive.copy(tmp).multiplyScalar(1.3 * k);
    avg.add(tmp);
  }
  for (const s of ledSprites) {
    s.material.color.copy(s.userData.glass.emissive).multiplyScalar(0.8);
    s.visible = on;
  }
  if (n) avg.multiplyScalar(1 / n);
  ornLight.color.copy(avg);
  ornLight.intensity = on ? 900 * k : 0;
  const glow = on && state.caseGlow;
  faceColour(0, 1, t, tmp);
  caseLight.color.copy(state.effect === "seed" ? avg : tmp);
  caseLight.intensity = glow ? 500 * k : 0;
  caseMat.emissive.copy(caseLight.color).multiplyScalar(glow ? 0.08 * k : 0);
  markDirty();
}
const animated = () => state.power && !reduceMotion.matches && ["breathe", "rainbow", "chase", "sparkle"].includes(state.effect);

// ---------------------------------------------------------------- UI
let catalogProduct = null;
const seedValue = () => cleanSeed(state.seed) || "hyphi";

function shapeMeta() {
  const o = catalogProduct?.options?.find((x) => x.id === "solid");
  const c = o?.choices.find((x) => x.id === state.solid);
  $("solid-meta").textContent = c?.meta ?? SHAPE_FALLBACK.find((s) => s[0] === state.solid)[2];
}
function renderSummary() {
  const shape = catalogProduct?.options?.find((x) => x.id === "solid")?.choices.find((x) => x.id === state.solid)?.label ?? SHAPES[state.solid];
  const rows = [
    ["Bloom", shape],
    ["Seed", seedValue()],
    ["Look", state.look],
    ["Case", caseInfo ? PATTERN_NAMES[caseInfo.pattern] ?? caseInfo.pattern : "growing"],
    ["Windows", ornInfo ? PATTERN_NAMES[ornInfo.pattern] ?? ornInfo.pattern : "growing"],
  ];
  if (caseInfo?.topDigest) rows.push(["Fingerprint", caseInfo.topDigest.slice(0, 16)]);
  $("summary").replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; return [dt, dd]; }));
  stage.refreshInfo();
  $("back-link").href = `/products/smart-sprout/#solid=${state.solid}`;
}

// customize controls
const regrow = () => { writeHash(); renderSummary(); growCase(); growOrnament(); };
const seedBox = seedInput(state, () => { looks.reset(); regrow(); });
$("seed-random").onclick = () => seedBox.set(randomSeed());
$("solid").onchange = () => { state.solid = $("solid").value; shapeMeta(); writeHash(); renderSummary(); growOrnament(); };
$("opattern").onchange = () => { state.opattern = $("opattern").value; writeHash(); growOrnament(); };
$("pattern").onchange = () => { state.pattern = $("pattern").value; writeHash(); growCase(); };
$("case-colour").onchange = () => { state.caseColour = $("case-colour").value; caseMat.color.setHex(CASE_COLOURS[state.caseColour][1]); writeHash(); markDirty(); };
$("stem-colour").onchange = () => {
  state.stemColour = $("stem-colour").value;
  for (const m of parts.stem.materials) if (m.userData.stemBody) m.color.setHex(STEM_COLOURS[state.stemColour][1]);
  writeHash(); markDirty();
};
setupShare($("share"), hash);


// how-it-works: the flat view of the bloom (explode, see-through, labels and the part list are in the stage)
$("flat").onchange = () => { state.flat = $("flat").checked; if (ornFaces) buildOrnament(); };

// control controls
function syncColourInput() {
  const off = state.effect === "seed" || state.effect === "rainbow";
  $("colour").disabled = off;
  $("colour-reason").hidden = !off;
  $("colour-reason").textContent = state.effect === "seed" ? "Seed colours come from your seed. Pick another effect to choose a colour." : "Rainbow uses every colour. Pick another effect to choose one.";
}
$("power").onchange = () => { state.power = $("power").checked; updateLights(performance.now()); };
$("effect").onchange = () => { state.effect = $("effect").value; syncColourInput(); updateLights(performance.now()); };
$("colour").oninput = () => { state.colour = $("colour").value; updateLights(performance.now()); };
$("brightness").oninput = () => { state.brightness = $("brightness").value / 100; $("brightness-out").textContent = `${$("brightness").value}%`; updateLights(performance.now()); };
$("speed").oninput = () => { state.speed = $("speed").value / 100; $("speed-out").textContent = `${$("speed").value}%`; updateLights(performance.now()); };
$("case-glow").onchange = () => { state.caseGlow = $("case-glow").checked; updateLights(performance.now()); };
const syncMotion = () => { $("motion-note").hidden = !reduceMotion.matches; updateLights(performance.now()); };
reduceMotion.addEventListener("change", syncMotion);

// cart: only when the shop sells Hyphi Sprout. The whole design goes with it; the bloom shape sets the price.
async function setupCart() {
  const reason = $("cart-reason");
  try {
    const res = await fetch("/products/catalog.json", { cache: "no-cache" });
    const catalog = await res.json();
    catalogProduct = catalog.products.find((p) => p.slug === "smart-sprout") ?? null;
    const o = catalogProduct?.options?.find((x) => x.id === "solid");
    if (o) fillSelect($("solid"), o.choices.map((c) => [c.id, c.label]), state.solid);
    shapeMeta();
    renderSummary();
    const buyable = catalog.enabled && ["available", "preorder"].includes(catalogProduct?.status);
    if (!buyable) {
      reason.textContent = catalogProduct?.status === "coming-soon" ? "Hyphi Sprout is coming soon. Orders are not open yet." : "Hyphi Sprout is not on sale right now.";
      return;
    }
    if (await soldOut("smart-sprout")) {
      $("add-cart").textContent = "Sold out";
      reason.textContent = "This batch is sold out. Get updates on the product page to hear when the next one opens.";
      return;
    }
    $("add-cart").disabled = false;
    reason.textContent = "Your whole design goes in the cart: seed, patterns and bloom shape.";
    $("add-cart").onclick = () => {
      if (!window.HyphiCart) { reason.textContent = "The cart did not load. Refresh the page and try again."; return; }
      const { added, max } = window.HyphiCart.add("smart-sprout", { solid: state.solid }, 1, hash.settings());
      reason.textContent = added ? "Added to your cart." : `Your cart already holds ${max}, the most you can order at once.`;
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
fillSelect($("case-colour"), Object.entries(CASE_COLOURS).map(([k, [l]]) => [k, l]), state.caseColour);
fillSelect($("stem-colour"), Object.entries(STEM_COLOURS).map(([k, [l]]) => [k, l]), state.stemColour);
caseMat.color.setHex(CASE_COLOURS[state.caseColour][1]);
$("seed").value = state.seed;
$("pattern").value = state.pattern;
$("opattern").value = state.opattern;
shapeMeta();
renderSummary();
syncColourInput();
syncMotion();
setMode(state.mode);
setupCart();
stage.start();

busy("Loading the parts");
loadStaticParts()
  .then(() => { applyExplode(); refit(); })
  .catch((err) => showError("Some parts did not load.", err, () => location.reload()))
  .finally(() => busy(""));
growOrnament();
growCase();
