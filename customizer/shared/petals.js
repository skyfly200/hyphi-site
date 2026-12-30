// The patterns of the folded lily, printed in two or more colors. Used by the Stem, the Planter and the Sprout.
// petals/*.bin come from scripts/make-petals.py: small pictures of the flat sheet. A pattern with a border has the flower's color on its
// borders and lines, and white windows; a white flower has gray windows. Stargazer has its own colors. All colors are estimates, not matched to a print.
import * as THREE from "three";
import { plainMap } from "./lily.js";

export const PETALS = { plain: "Plain", cells: "Cells", veins: "Leaf veins", streams: "Streams", drops: "Drops", triangles: "Triangles", stargazer: "Stargazer" };
/** A link or a saved design from before Dec 30 can hold Ripples or Loops: Streams and Drops took their places. */
const WERE = { ripples: "streams", loops: "drops" };
export const petalsNow = (id) => (Object.hasOwn(WERE, id) ? WERE[id] : id);
/** The colors of a flower: those of the Stem in the catalog. */
export const PETAL_COLORS = { white: ["White", 0xf4efe6], pink: ["Pink", 0xf2a7b8], red: ["Red", 0xc8202f], green: ["Green", 0x4f9e86], violet: ["Violet", 0x7a55c0], gray: ["Gray", 0x6f6f73] };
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
  if (!quarter) return { sides, n, cells };
  const N = n * 2, whole = new Uint8Array(sides * N * N);
  for (let s = 0; s < sides; s++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) whole[(s * N + y) * N + x] = cells[(s * n + Math.min(y, N - 1 - y)) * n + Math.min(x, N - 1 - x)];
  return { sides, n: N, cells: whole };
}
/** The sheet as a picture. With two sides, they are next to each other as in the map of the folds: the side of the plate is the right one. */
function paint({ sides, n, cells }, colors) {
  const data = new Uint8Array(sides * n * n * 4), out = new Uint32Array(data.buffer), ink = new Uint32Array(Uint8Array.from(colors.flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255))).buffer);
  for (let s = 0; s < sides; s++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n * sides + (sides - 1 - s) * n + x] = ink[cells[(s * n + y) * n + x]];
  const t = new THREE.DataTexture(data, sides * n, n);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/**
 * Lets a petal material wear a pattern. Its aoMap must be the map of the folds, whose place also tells the two sides of the sheet apart.
 * Returns dress(pattern, color): color is the flower's color, "#rrggbb".
 */
export function patterned(m, changed) {
  const u = { uSides: { value: 0 }, uInks: { value: 0 } }, before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uSides, uInks;")
      .replace("#include <map_fragment>", "diffuseColor *= texture2D(map, uSides > 0.5 ? vAoMapUv : vMapUv);")
      // light in the flower shows the pattern too
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(vec3(1.0), diffuseColor.rgb, uInks);");
  };
  m.customProgramCacheKey = () => `${key()}|petals`;
  let run = 0, worn = "";
  return async function dress(pattern, color) {
    if (worn === `${pattern} ${color}`) return;
    const mine = ++run, name = Object.hasOwn(PETALS, pattern) && pattern !== "plain" ? pattern : null;
    if (name && !sheets.has(name)) sheets.set(name, sheet(name).catch((err) => { sheets.delete(name); throw err; }));
    const s = name && await sheets.get(name);
    if (mine !== run) return;                              // another one was picked meanwhile
    if (m.map !== none && m.map?.image.width > 1) m.map.dispose();
    const light = parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16) + parseInt(color.slice(5, 7), 16) > 620;
    m.map = s ? paint(s, name === "stargazer" ? STARGAZER : [color, light ? GRAY : WHITE]) : none;
    m.color.set(s ? "#ffffff" : color);
    u.uSides.value = s?.sides === 2 ? 1 : 0;
    u.uInks.value = s ? 1 : 0;
    worn = `${pattern} ${color}`;
    m.needsUpdate = true;
    changed?.();
  };
}
