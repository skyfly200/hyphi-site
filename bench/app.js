// The owner's print bench: run the print file generators, open a saved or shared design, and download its parts.
// Only for someone signed in to /admin/. The page's code is public; the saved designs come from the signed-in API.
import Module from "../customizer/vendor/manifold-3d/manifold.js";
import { decodeCompact } from "../customizer/shared/design-state.js";
import { lookSeed } from "../customizer/shared/look.js";
import { cleanSeed } from "../customizer/shared/seed-check.js";
import * as column from "../customizer/spire/column.js";
import FOLD from "./data/lily-fold.js";
import TEMPLATE from "./data/lily-template.js";
import { calyx, lily, CALYX_V5, LILY_V11, SWEEPS, makeTracker } from "./geom.js";
import { stl, plain3mf, lily3mf } from "./export.js";
import { viewer } from "./viewer.js";
import { partsOf, readLink } from "./links.js";

const $ = (id) => document.getElementById(id);
const GREEN = [0.36, 0.66, 0.45], AMBER = [0.9, 0.68, 0.28], GREY = [0.66, 0.7, 0.72], DARK = [0.42, 0.45, 0.45];
const NAMES = { tetra: "Tetrahedron", cube: "Cube", octa: "Octahedron", dodeca: "Dodecahedron", icosa: "Icosahedron" };
const options = (list) => list.map((v) => [v, v[0].toUpperCase() + v.slice(1)]);

// [key, label, min, max, step]; an array in place of min makes a drop-down; "text" a text box
const SPIRE = { shape: "crossed", ...column.startOf("crossed"), height: column.RANGE.height[3], extra: column.RANGE.extra[3] };
const range = (key, label) => [key, label, column.RANGE[key][0], column.RANGE[key][1], column.RANGE[key][2]];
const MAKERS = {
  lily: {
    label: "Lily sheet", base: LILY_V11,
    presets: [["v11: wide folds, not printed yet", {}], ["v11B: one side cut out, not printed", { mode: "right" }], ["v10: before the wider folds", { stressed: 1.2, flow: 0.98 }]],
    main: [["mode", "Stressed folds", [["wide", "Widened on all sides"], ["right", "Cut through on one side"], ["all", "Cut through on all sides"]]],
      ["stressed", "Stressed fold width (mm)", 0.8, 4, 0.1], ["hole", "Center hole (mm)", 4, 20, 0.5], ["cut", "Corner cut (mm)", 0, 8, 0.5], ["size", "Sheet size (mm)", 60, 170, 5]],
    advanced: [["tipFold", "Short tip folds (mm)", 0.8, 2.4, 0.1], ["fold", "Fold width (mm)", 0.5, 1.6, 0.05], ["doubleFold", "Double-layer fold width (mm)", 0.6, 2.4, 0.05],
      ["layer", "Layer height (mm)", 0.08, 0.2, 0.02], ["minLine", "Narrowest panel (mm)", 0.3, 0.8, 0.02], ["slotInset", "Film left at slot ends (mm)", 0.4, 2, 0.1], ["flow", "Flow ratio (3MF only)", 0.9, 1.1, 0.001]],
  },
  calyx: {
    label: "Calyx", base: CALYX_V5,
    presets: [["v5: latest, not printed yet", {}], ["v5 test set: three base holes", { sweep: "baseHole", sweepStep: 0.2, baseHole: 5.2 }]],
    main: [["baseHole", "Stem base hole (mm)", 4.4, 7, 0.1], ["ribGap", "Rib gap (mm)", 3.6, 6, 0.1], ["fit", "Flower fit, wider per side (mm)", 0, 1.8, 0.1], ["wireHole", "Wire hole (mm)", 3, 5, 0.1]],
    advanced: [["cups", "Cups on the plate", 1, 6, 1], ["beads", "Lock beads on the plate", 0, 6, 1], ["sweep", "Test set: step one size over 3 cups", [["none", "Off"], ...Object.entries(SWEEPS)]],
      ["sweepStep", "Test set step (mm)", -0.6, 0.6, 0.05], ["ribCount", "Ribs in the base", 0, 8, 1], ["grip", "Base depth (mm)", 4, 7, 0.1], ["beadSize", "Bead size, wider per side (mm)", 0, 1.2, 0.05],
      ["beadWire", "Bead wire hole (mm)", 3, 5, 0.1], ["flapRib", "Bead flap rib height (mm)", 0, 0.6, 0.05], ["slotGap", "Flap slot clearance (mm)", 0.15, 0.7, 0.05], ["wireGrooves", "Wire grooves in the bead", 0, 2, 1]],
  },
  case: {
    label: "Sprout case shell", base: { seed: "hyphi", pattern: "auto" },
    main: [["seed", "Seed", "text"], ["pattern", "Case texture", options(["auto", "voronoi", "pebbles", "hyphae", "contours", "truchet", "moire", "reaction"])]], advanced: [],
  },
  ornament: {
    label: "Sprout ornament", base: { shape: "dodeca", seed: "hyphi", pattern: "auto" },
    main: [["shape", "Shape", Object.entries(NAMES)], ["seed", "Seed", "text"], ["pattern", "Window pattern", options(["auto", "none", "voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"])]], advanced: [],
  },
  spire: {
    label: "Spire column", base: SPIRE,
    main: [["shape", "Shape", Object.entries(column.SHAPES).map(([id, s]) => [id, s.label])], range("height", "Height (mm)"), range("extra", "Extra width (mm)"), range("round", "Roundness"), range("taper", "Taper (mm)"), range("swell", "Swell (mm)")],
    advanced: [range("points", "Star 1 points"), range("depth", "Star 1 depth (mm)"), range("twist", "Star 1 twist (degrees)"), range("points2", "Star 2 points"), range("depth2", "Star 2 depth (mm)"), range("twist2", "Star 2 twist (degrees)")],
  },
};

const KEY = "hyphi-bench-v1";
const state = { maker: "lily", view: "plate", ...Object.fromEntries(Object.entries(MAKERS).map(([k, m]) => [k, { ...m.base }])) };
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (MAKERS[saved?.maker]) state.maker = saved.maker;
  for (const k of Object.keys(MAKERS)) Object.assign(state[k], saved?.[k]);
} catch { /* nothing kept */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } };

const view = viewer($("c"));
const params = () => state[state.maker];
let wasm, tracker, worker, result = null, timer = 0, turn = 0, framed = "";

// ---------------------------------------------------------------- the customizer's worker (Sprout case and ornament)
const waiting = new Map();
let calls = 0;
function ask(message) {
  if (!worker) {
    worker = new Worker(new URL("../customizer/web/worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      if (!w) return;
      if (data.type === "progress") { if (w.turn === turn) $("msg").textContent = `Working: ${data.step} ${Math.round(data.fraction * 100)}%`; return; }
      waiting.delete(data.id);
      data.type === "error" ? w.fail(new Error(data.message.split("\n")[0])) : w.done(data);
    };
    worker.onerror = (e) => { for (const w of waiting.values()) w.fail(new Error(e.message || "The generator did not load.")); waiting.clear(); worker = null; };
  }
  return new Promise((done, fail) => { const id = ++calls; waiting.set(id, { done, fail, turn }); worker.postMessage({ id, ...message }); });
}
/** A binary STL as { v, t } */
function meshOfStl(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = d.getUint32(80, true), v = new Float64Array(n * 9);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) v[i * 9 + k] = d.getFloat32(84 + i * 50 + 12 + k * 4, true);
  return { v, t: Uint32Array.from({ length: n * 3 }, (_, i) => i) };
}
const grow = (p) => cleanSeed(p.seed) || "hyphi";
const ornament = (p, format) => ask({ type: "ornament-build", shape: NAMES[p.shape], seed: grow(p), pattern: p.pattern, format });

// Each maker: { parts: [{ name, kind, mesh }], line, warn } and files(), which returns [[name, bytes]] for "3mf" or "stl"
async function make(id, p) {
  if (id === "lily" || id === "calyx") {
    try {
      const r = id === "calyx" ? calyx(wasm, tracker, p) : lily(wasm, tracker, p, FOLD);
      const grams = r.parts.reduce((s, x) => s + x.stats.volume, 0) * 1.24e-3, warn = [];
      const broken = r.parts.filter((x) => x.stats.pieces !== 1).map((x) => x.name);
      if (broken.length) warn.push(`In more than one piece: ${broken.join(", ")}.`);
      let line;
      if (id === "calyx") {
        line = `${r.parts.length} parts, ${grams.toFixed(1)} g of PLA.${r.notes.length ? ` ${r.notes.join(". ")}.` : ""}`;
        if (p.slotGap < 0.3) warn.push("The flap slot clearance is tighter than the printed bead (0.3 mm).");
      } else {
        line = `${r.panels} panels, ${grams.toFixed(1)} g of PLA.${p.mode !== "wide" ? " The side with slots is on the right." : ""}`;
        if (r.panels !== 128) warn.push(`The approved sheet has 128 panels; this one has ${r.panels}.`);
        if (r.filmPieces !== 1) warn.push("The hinge film is in more than one piece.");
        if (Math.min(p.fold, p.doubleFold, p.stressed) < 0.5) warn.push("A fold under 0.5 mm can print closed.");
      }
      const name = id === "calyx" ? "Calyx plate" : `Lily sheet ${p.size}mm`;
      return { ...r, line, warn, files: async (kind) => [[`${name}.${kind}`,
        kind === "stl" ? stl(r.parts) : id === "calyx" ? plain3mf(r.parts) : lily3mf(TEMPLATE, r.parts[0], p, name, await picture(r, p))]] };
    } finally { tracker.free(); }
  }
  if (id === "spire") {
    const s = { ...p }, warn = [];
    const shape = column.prints(s) ? s : column.pullBack(s);
    if (shape !== s) warn.push("Past the print limit, so the ridges and twist are pulled back to what prints.");
    const bytes = new Uint8Array(column.printFile(shape)), mesh = meshOfStl(bytes);
    return { parts: [{ name: "spire column", kind: "cup", mesh }], line: `${shape.height} mm tall. Print in spiral vase mode.`, warn,
      files: async (kind) => [[`Spire column ${shape.height}mm.${kind}`, kind === "stl" ? bytes : plain3mf([{ name: "spire column", mesh }])]] };
  }
  if (id === "case") {
    const r = await ask({ type: "preview", seed: grow(p), pattern: p.pattern });
    const parts = r.parts.map((x) => ({ name: x.name, kind: "sheet", mesh: { v: x.positions, t: x.indices } }));
    return { parts, line: `Pattern: ${r.info.pattern}. The preview shows the outside only.`, warn: [],
      files: async (kind) => [[`Sprout case ${r.info.pattern}.${kind}`, (await ask({ type: "build", seed: grow(p), pattern: p.pattern, format: kind })).bytes]] };
  }
  const frame = await ornament(p, "frame-stl"), windows = await ornament(p, "windows-stl");
  const parts = [{ name: "frame", kind: "dark", mesh: meshOfStl(frame.bytes) }, { name: "windows", kind: "sheet", mesh: meshOfStl(windows.bytes) }];
  const name = `Sprout ornament ${NAMES[p.shape]}`;
  return { parts, line: `Pattern: ${frame.info.pattern}. Flat net, frame and windows in two materials.`, warn: [],
    files: async (kind) => kind === "stl" ? [[`${name} frame.stl`, frame.bytes], [`${name} windows.stl`, windows.bytes]] : [[`${name}.3mf`, (await ornament(p, "3mf")).bytes]] };
}
function picture(r, p) {                 // top view of the sheet, for the project thumbnail
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d"), k = 480 / p.size;
  const path = (polys) => { g.beginPath(); for (const q of polys) { q.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](256 + x * k, 256 - y * k)); g.closePath(); } };
  g.fillStyle = "#5f6466"; path(r.outlines.film); g.fill("evenodd"); g.fillStyle = "#b4b9bb"; path(r.outlines.panels); g.fill("evenodd");
  g.globalCompositeOperation = "destination-out"; path(r.outlines.slots); g.fill();
  return new Promise((done) => c.toBlob(async (b) => done(b ? new Uint8Array(await b.arrayBuffer()) : null), "image/png"));
}

// ---------------------------------------------------------------- controls
function field([key, label, a, b, step]) {
  const p = params(), d = document.createElement("div"), id = `p-${key}`;
  const l = document.createElement("label"); l.htmlFor = id; l.textContent = label;
  if (Array.isArray(a) || a === "text") {
    d.className = "f sel";
    const s = document.createElement(a === "text" ? "input" : "select"); s.id = id;
    if (a === "text") { s.type = "text"; s.spellcheck = false; } else for (const [v, t] of a) s.add(new Option(t, v));
    s.value = p[key];
    s.onchange = () => {
      p[key] = s.value;
      if (state.maker === "spire" && key === "shape") { Object.assign(p, column.startOf(s.value)); build(); }
      run();
    };
    d.append(l, s);
    return d;
  }
  d.className = "f";
  const n = document.createElement("input"), r = document.createElement("input");
  Object.assign(n, { type: "number", id, min: a, max: b, step }); Object.assign(r, { type: "range", min: a, max: b, step });
  n.value = r.value = p[key];
  r.setAttribute("aria-label", label);
  const put = (v) => { if (!Number.isFinite(v)) return; p[key] = Math.min(b, Math.max(a, v)); run(); };
  r.oninput = () => { n.value = r.value; put(+r.value); };
  n.onchange = () => { put(+n.value); n.value = r.value = p[key]; };
  d.append(l, n, r);
  return d;
}
function build() {
  const m = MAKERS[state.maker];
  $("maker").value = state.maker;
  $("preset-row").hidden = !m.presets;
  $("preset").replaceChildren(new Option("Your changes", ""), ...(m.presets ?? []).map(([t], i) => new Option(t, i)));
  $("controls").replaceChildren(...m.main.map(field));
  $("advanced").replaceChildren(...m.advanced.map(field));
  $("adv").hidden = !m.advanced.length;
  $("views").hidden = state.maker !== "calyx";
}
function matchPreset() {
  const m = MAKERS[state.maker], p = params();
  const i = (m.presets ?? []).findIndex(([, o]) => Object.entries({ ...m.base, ...o }).every(([k, v]) => p[k] === v));
  $("preset").value = i < 0 ? "" : String(i);
}
const enable = (on) => { $("d3mf").disabled = $("dstl").disabled = !on; };
function run(now) {
  save(); matchPreset(); enable(false);
  clearTimeout(timer); turn++;
  $("msg").textContent = "Working";
  timer = setTimeout(generate, now ? 0 : 200);
}
async function generate() {
  const mine = turn, id = state.maker, p = { ...params() };
  let warn = [];
  try {
    const r = await make(id, p);
    if (mine !== turn) return;
    result = r; warn = r.warn;
    $("msg").textContent = `${r.line} Not checked in a slicer.`;
    enable(true); show();
  } catch (e) {
    if (mine !== turn) return;
    result = null; $("msg").textContent = "Not generated.";
    warn = [e?.message || "The generator failed on these sizes."];
  }
  $("warn").textContent = warn.join(" "); $("warn").hidden = !warn.length;
}
function show() {
  if (!view || !result) return;
  const cut = state.maker === "calyx" && state.view === "cut";
  $("v-plate").setAttribute("aria-pressed", String(!cut)); $("v-cut").setAttribute("aria-pressed", String(cut));
  const colour = { bead: AMBER, sheet: GREY, cup: GREEN, dark: DARK };
  view.set((cut ? result.assembled : result.parts).map((x) => ({ mesh: x.mesh, colour: colour[x.kind] })), { cut, film: state.maker === "lily" ? params().layer : 0 });
  const shape = state.maker + cut;
  if (shape === framed) return;
  framed = shape;
  if (state.maker === "lily" || state.maker === "ornament") view.look(0, 0.35);
  else if (cut) view.look(0, 1.45);
  else view.look(0.55, state.maker === "spire" ? 1.25 : 0.75);
}
async function give(kind) {
  if (!result) return;
  const r = result;
  enable(false);
  try {
    if (state.maker === "case" || state.maker === "ornament") $("msg").textContent = "Making the print file. This can take a minute.";
    for (const [name, bytes] of await r.files(kind)) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes])); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    $("msg").textContent = "Saved to your downloads.";
  } catch (e) { $("warn").textContent = e?.message || "The file was not made."; $("warn").hidden = false; }
  if (r === result) enable(true);
}

// ---------------------------------------------------------------- open a design
function openDesign(design) {
  const li = (child) => { const el = document.createElement("li"); el.append(child); return el; };
  $("parts").replaceChildren(...partsOf(design, (seed, look) => lookSeed(cleanSeed(seed) || "hyphi", look)).map((part) => {
    if (part.missing) { const p = document.createElement("p"); p.className = "missing"; p.textContent = `Not yet: ${part.missing}`; return li(p); }
    if (part.file) { const a = document.createElement("a"); a.className = "get"; a.href = `./files/${part.file}`; a.download = part.file; a.textContent = `${part.label} (download)`; return li(a); }
    const b = document.createElement("button"); b.type = "button"; b.className = "get"; b.textContent = part.label;
    b.onclick = () => { state.maker = part.make; Object.assign(state[part.make], MAKERS[part.make].base, part.set); build(); run(true); };
    return li(b);
  }));
}
let designs = [];
async function loadDesigns() {
  try {
    const res = await fetch("/api/admin/designs");
    if (!res.ok) throw new Error();
    designs = (await res.json()).designs;
    $("saved").replaceChildren(new Option(designs.length ? "Choose one" : "No saved designs yet", ""),
      ...designs.map((d, i) => new Option(`${d.product_name}, ${String(d.last_seen_at).slice(0, 10)}, ${d.id.slice(0, 6)}`, i)));
  } catch { $("saved").replaceChildren(new Option("The saved designs did not load", "")); }
}
$("saved").onchange = () => {
  const d = designs[$("saved").value];
  if (!d) return;
  $("link-say").textContent = "";
  openDesign({ slug: d.product_slug, settings: d.settings });
};
$("link").onchange = () => {
  if (!$("link").value.trim()) return;
  const design = readLink($("link").value, decodeCompact);
  $("link-say").textContent = design ? "" : "That is not a design link this page can read.";
  if (design) openDesign(design); else $("parts").replaceChildren();
};

for (const [id, m] of Object.entries(MAKERS)) $("maker").add(new Option(m.label, id));
$("maker").onchange = () => { state.maker = $("maker").value; build(); run(true); };
$("preset").onchange = () => {
  const i = $("preset").value, m = MAKERS[state.maker];
  if (i === "") return;
  state[state.maker] = { ...m.base, ...m.presets[i][1] };
  build(); run(true);
};
$("d3mf").onclick = () => give("3mf");
$("dstl").onclick = () => give("stl");
$("v-plate").onclick = () => { state.view = "plate"; save(); show(); };
$("v-cut").onclick = () => { state.view = "cut"; save(); show(); };

// ---------------------------------------------------------------- start: only for the signed-in owner
async function start() {
  $("gate").hidden = false;
  let res;
  try { res = await fetch("/api/admin/session"); } catch { res = null; }
  if (!res?.ok) {
    $("gate-say").textContent = res?.status === 401 ? "This page is for the shop's owner." : "The sign-in can't be reached here.";
    return;
  }
  $("gate").hidden = true; $("app").hidden = false;
  loadDesigns();
  build();
  wasm = await Module(); wasm.setup(); tracker = makeTracker(wasm);
  run(true);
}
start().catch((e) => { $("msg").textContent = "The page did not start."; $("warn").textContent = e?.message || String(e); $("warn").hidden = false; });
