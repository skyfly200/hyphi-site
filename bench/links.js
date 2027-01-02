// The keys and short codes of each customizer's design link, as in its app.js. tests/bench.test.mjs checks that they still match.
const PATTERNS = { any: "y", auto: "a", voronoi: "v", pebbles: "p", hyphae: "h", contours: "c", truchet: "t", moire: "m", reaction: "r", cellular: "x", panels: "i", petals: "l", none: "n" };
const keys = (list) => list.split(" ");
export const LINKS = {
  "smart-sprout": {
    path: /smart-sprout/,
    keys: keys("solid seed pattern opattern case stem look design petals petalcolor"),
    spec: { pattern: { map: PATTERNS }, opattern: { map: PATTERNS }, look: { default: "1" },
      design: { default: "leaves", map: { leaves: "l", column: "c", ribs: "r", plain: "p", shrink: "s", nylon: "n" } }, petals: { default: "plain" }, petalcolor: { default: "white" } },
  },
  "glow-flora-home": {
    path: /glow-?flora-home/,
    keys: keys("seed sp tp size depth blooms pot paper look tips flower plant cover covercolor top petals"),
    spec: { sp: { map: PATTERNS }, tp: { map: PATTERNS }, size: { scale: 10 }, depth: { scale: 10 }, look: { default: "1" },
      tips: { gone: "p" }, flower: { default: "150" }, plant: { default: "standard", map: { standard: "s", open: "o", upright: "u" } },
      cover: { default: "shrink", map: { shrink: "s", nylon: "n" } }, covercolor: { default: "green" }, top: { default: "lily" }, petals: { default: "plain" } },
  },
  "glow-flora-clip": {
    path: /glow-?flora-clip/,
    keys: keys("color finish light topper case len tips edge cover covercolor petals back look"),
    spec: { light: { map: { double: "d", single: "s", rgb: "r" } }, topper: { default: "lily" },
      case: { default: "white", map: { white: "w", "black-purple": "bp", "black-white": "bw", "gray-white": "gw", "white-purple": "wp", "purple-white": "pw", "white-mystic": "wm" } }, len: { default: "1200" },
      tips: { gone: "p" }, edge: { default: "smooth", map: { smooth: "s", cellular: "x", voronoi: "v", pebbles: "p", hyphae: "h", truchet: "t", moire: "m", contours: "c" } },
      cover: { default: "shrink", map: { shrink: "s", nylon: "n" } }, covercolor: { default: "black" }, petals: { default: "plain" },
      back: { default: "clip", map: { clip: "c", magnet: "m", blank: "b", "clip-magnet": "cm", "clip-blank": "cb", "magnet-blank": "mb", "clip-magnet-blank": "cmb" } }, look: { default: "1" } },
  },
};

/** { slug, settings } from a design link, or null. decode: decodeCompact of customizer/shared/design-state.js. */
export function readLink(text, decode) {
  let url;
  try { url = new URL(String(text).trim(), "https://hyphi.art/"); } catch { return null; }
  const slug = Object.keys(LINKS).find((s) => LINKS[s].path.test(url.pathname));
  if (!slug) return null;
  const hash = url.hash.slice(1), short = /(?:^|&)d=([^&]*)/.exec(hash)?.[1];
  const settings = short != null ? decode(short, LINKS[slug].keys, LINKS[slug].spec) : Object.fromEntries(new URLSearchParams(hash));
  return settings && Object.keys(settings).length ? { slug, settings } : null;
}

const SHAPES = { tetra: "04", cube: "06", octa: "08", dodeca: "12", icosa: "20" };
const file = (name, label) => ({ file: name, label });
const polytope = (shape) => [
  file(`poly-${SHAPES[shape]}-wireframe.3mf`, "Folding polytope, wireframe"),
  file(`poly-${SHAPES[shape]}-panels.3mf`, "Folding polytope, thin panels"),
  file("poly-calyx.3mf", "Cup for the polytope"),
];

/**
 * The printed parts of one design: { make } opens a generator with these settings, { file } is a ready print file, { missing } can't be made here yet.
 * grow: lookSeed of customizer/shared/look.js.
 */
export function partsOf({ slug, settings: s }, grow) {
  const parts = [];
  let seed = s.seed || "hyphi";
  try { seed = grow(seed, s.look || 1); } catch { /* a look that is not a number: the seed as it is */ }
  const topper = s.top ?? s.topper ?? s.solid;
  const patterned = s.petals && s.petals !== "plain";
  const lily = (size) => ({ make: "lily", label: `Lily sheet, ${size} mm`, set: { size } });
  if (slug === "smart-sprout") {
    const pattern = (p, list) => (list.includes(p) ? p : "auto");
    const window = ["auto", "none", "voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"];
    parts.push({ make: "case", label: "Case shell", set: { seed, pattern: pattern(s.pattern, ["voronoi", "pebbles", "hyphae", "contours", "truchet", "moire", "reaction"]) } });
    if (SHAPES[topper]) {
      parts.push({ make: "ornament", label: "Ornament, customizer design", set: { seed, shape: topper, pattern: pattern(s.opattern, window) } });
      parts.push(...polytope(topper));
    } else parts.push(lily(100));
    const sleeve = { leaves: "C_leaves", column: "A_column", ribs: "B_flowing_ribs" }[s.design || "leaves"];
    parts.push(file("base_collar_slim_PETG.3mf", "Stem base"), file("holder_slim_PETG.3mf", "Stem holder"),
      file(sleeve ? `sleeve_${sleeve}_39mm_slim_TPU.3mf` : "sleeve_plain_39mm_slim_TPU.3mf", "Stem sleeve"));
    parts.push({ missing: "USB cover, slide base and button" });
  } else if (slug === "glow-flora-home") {
    if (SHAPES[topper]) parts.push(...polytope(topper));
    else parts.push(lily(Number(s.flower) === 120 ? 120 : 150));
    parts.push({ missing: "Pot with its patterns, branches, and a cup in the Planter size" });
  } else {
    if (topper === "morel") parts.push({ missing: "Morel topper" });
    else if (SHAPES[topper]) parts.push(...polytope(topper));
    else parts.push(lily(100), { make: "calyx", label: "Calyx cup and lock bead", set: {} });
    parts.push({ missing: "Stem case (the approved print files are not on the site)" });
  }
  if (patterned) parts.push({ missing: `Petal pattern "${s.petals}" (the sheet is made plain)` });
  return parts;
}
