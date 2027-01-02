// The patterns of the folded lily, printed in two or more colors. Used by the Stem, the Planter and the Sprout.
// Each pattern grows from a seed (./petal-grow.js); Stargazer is a drawing. petals/*.bin come from scripts/make-petals.py: small pictures of the
// flat sheet. panels.bin holds its panels, and the others are the approved drawings, which the Stem shows first.
// A pattern has the flower's color on its borders and lines, and white windows; a white flower has gray windows. Stargazer has its own colors, by eye.
import { asWork } from "./jobs.js";
import * as THREE from "three";
import { plainMap } from "./lily.js";
import { growPetals, GROWN } from "./petal-grow.js";
import { colorOf } from "../../products/filaments.js";

export const PETALS = { plain: "Plain", cells: "Cells", veins: "Leaf veins", streams: "Streams", drops: "Drops", triangles: "Triangles", stargazer: "Stargazer" };
/** A link or a saved design from before Dec 30 can hold Ripples or Loops: Streams and Drops took their places. */
const WERE = { ripples: "streams", loops: "drops" };
export const petalsNow = (id) => (Object.hasOwn(WERE, id) ? WERE[id] : id);
/** The colors of the folded lily, each one the color of its roll (products/filaments.js). */
export const PETAL_COLORS = Object.fromEntries([["white", "White"], ["pink", "Pink"], ["red", "Red"], ["green", "Green"], ["violet", "Violet"], ["gray", "Gray"]].map(([id, label]) => [id, [label, parseInt(colorOf("smart-sprout", "petalcolor", id).slice(1), 16)]]));
/** a color number as "#rrggbb" */
export const hexOf = (n) => `#${n.toString(16).padStart(6, "0")}`;
const WHITE = "#f4efe6", GRAY = "#6f6f73";
const STARGAZER = [WHITE, "#d02034", "#4f9e86", "#ec7a90", "#a01c30"];       // white, red, green, white over red, red over gray

const sheets = new Map(), none = plainMap();
async function sheet(name) {
  const res = await fetch(new URL(`./petals/${name}.bin`, import.meta.url));
  if (!res.ok) throw new Error(`${name}.bin: ${res.status}`);
  const b = new Uint8Array(await res.arrayBuffer()), sides = b[2], quarter = b[3], n = b[4] | (b[5] << 8), cells = new Uint8Array(sides * n * n);
  for (let i = 6, at = 0; i < b.length;) {
    const v = b[i++]; let run = 0, shift = 0, x;
    do { x = b[i++]; run += (x & 127) * 2 ** shift; shift += 7; } while (x & 128);
    cells.fill(v, at, at += run);
  }
  return { sides, quarter, n, cells };
}
const load = (name) => {
  if (!sheets.has(name)) sheets.set(name, sheet(name).catch((err) => { sheets.delete(name); throw err; }));
  return sheets.get(name);
};
const grown = new Map(), KEEP = 16;                        // the last ones, so that another color is there at once
/** The sheets of these seeds, one after the other, so that the page can draw between two of them; null when nobody waits for them any more. */
async function grow(pattern, seeds, wanted) {
  const panels = await load("panels"), out = [];
  for (const seed of seeds) {
    const id = `${pattern}|${seed}`;
    if (!wanted()) return null;
    if (!grown.has(id)) {
      await new Promise((go) => setTimeout(go));
      if (!wanted()) return null;
      grown.set(id, growPetals(pattern, seed, panels));
      if (grown.size > KEEP) grown.delete(grown.keys().next().value);
    }
    out.push(grown.get(id));
  }
  return out;
}
/** Quarters of sheets as one picture, one flower above the other. The shader mirrors each quarter to a whole sheet. */
function paint(list, colors) {
  const [{ sides, quarter, n }] = list;
  if (!quarter) return picture(sides, n, n, list[0].cells, colors);
  // a dot at the edge of a window takes some of both colors, so that the edge is not a stair
  const soft = new Uint8Array(n * n * list.length), at = (v) => Math.max(0, Math.min(n - 1, v)), [ink, window] = colors.map((c) => parseInt(c.slice(1), 16));
  list.forEach(({ cells }, i) => {
    for (let y = 0; y < n; y++) {
      const up = at(y - 1) * n, mid = y * n, low = at(y + 1) * n;
      for (let x = 0; x < n; x++) {
        const l = at(x - 1), r = at(x + 1);
        soft[i * n * n + mid + x] = cells[up + l] + cells[up + r] + cells[low + l] + cells[low + r] + 2 * (cells[up + x] + cells[low + x] + cells[mid + l] + cells[mid + r]) + 4 * cells[mid + x];
      }
    }
  });
  const mixed = Array.from({ length: 17 }, (_, k) => hexOf([16, 8, 0].reduce((all, s) => all | Math.round(((ink >> s) & 255) * (1 - k / 16) + ((window >> s) & 255) * (k / 16)) << s, 0)));
  return picture(1, n, n * list.length, soft, mixed);
}
/** With two sides, they are next to each other as in the map of the folds: the side of the plate is the right one. */
function picture(sides, n, high, cells, colors) {
  const data = new Uint8Array(sides * n * high * 4), out = new Uint32Array(data.buffer), ink = new Uint32Array(Uint8Array.from(colors.flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255))).buffer);
  for (let s = 0; s < sides; s++) for (let y = 0; y < high; y++) for (let x = 0; x < n; x++) out[y * n * sides + (sides - 1 - s) * n + x] = ink[cells[(s * high + y) * n + x]];
  const t = new THREE.DataTexture(data, sides * n, high);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/**
 * Lets a petal material wear a pattern. Its aoMap must be the map of the folds, whose place also tells the two sides of the sheet apart.
 * Returns dress(pattern, color, seeds): color is the flower's color, "#rrggbb"; seeds has one seed for each flower that wears it (inFlower
 * says which one a shape is). Without seeds, every flower wears the approved drawing.
 */
export function patterned(m, changed) {
  const u = { uSides: { value: 0 }, uInks: { value: 0 }, uFlowers: { value: 0 } }, before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float flower;\nvarying float vFlower;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvFlower = flower;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uSides, uInks, uFlowers;\nvarying float vFlower;\n" +
      "vec2 petalPlace(vec2 at) {\nvec2 q = clamp(1.0 - abs(1.0 - 2.0 * at), 0.001, 0.999);\nreturn vec2(q.x, (q.y + min(floor(vFlower + 0.5), uFlowers - 1.0)) / uFlowers);\n}")
      .replace("#include <map_fragment>", "diffuseColor *= texture2D(map, uFlowers > 0.5 ? petalPlace(vMapUv) : uSides > 0.5 ? vAoMapUv : vMapUv);")
      // light in the flower shows the pattern too
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(vec3(1.0), diffuseColor.rgb, uInks);");
  };
  m.customProgramCacheKey = () => `${key()}|petals`;
  let run = 0, worn = "";
  return asWork(async (pattern, color, seeds = null) => {
    const id = [pattern, color, ...(GROWN.includes(pattern) && seeds || [])].join(" ");
    if (worn === id) return;
    const mine = ++run, name = Object.hasOwn(PETALS, pattern) && pattern !== "plain" ? pattern : null;
    const list = !name ? null : seeds && GROWN.includes(name) ? await grow(name, seeds, () => mine === run) : [await load(name)], s = list?.[0];
    if (mine !== run) return;                              // another one was picked meanwhile
    if (m.map !== none && m.map?.image.width > 1) m.map.dispose();
    const light = parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16) + parseInt(color.slice(5, 7), 16) > 620;
    m.map = s ? paint(list, name === "stargazer" ? STARGAZER : [color, light ? GRAY : WHITE]) : none;
    m.color.set(s ? "#ffffff" : color);
    u.uSides.value = s?.sides === 2 ? 1 : 0;
    u.uInks.value = s ? 1 : 0;
    u.uFlowers.value = s?.quarter ? list.length : 0;
    worn = id;
    m.needsUpdate = true;
    changed?.();
  });
}
/** The shape of flower number i: the same shape, which also tells the shader which sheet it wears. */
const numbered = new Map();
export function inFlower(geometry, i) {
  if (!i) return geometry;
  const id = `${geometry.uuid} ${i}`;
  if (!numbered.has(id)) {
    const g = new THREE.BufferGeometry(), n = geometry.attributes.position.count;
    g.setIndex(geometry.index);
    for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name, a);
    g.setAttribute("flower", new THREE.BufferAttribute(new Uint8Array(n).fill(i), 1));
    g.boundingBox = geometry.boundingBox; g.boundingSphere = geometry.boundingSphere;
    numbered.set(id, g);
  }
  return numbered.get(id);
}
