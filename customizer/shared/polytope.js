// Polytopes on a stem, in place of a flower: the fold-up ornaments of the Sprout, with a frame in one color and white windows.
// Nobody has made one on a Stem or a Planter. The size is that of the Sprout's ornament; on the Planter it grows with the size of the flowers.
import { loadGlb } from "./stage.js";
import { edgeBars, facesOf } from "./seams.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const POLYTOPES = { tetra: "Tetrahedron", cube: "Cube", octa: "Octahedron", dodeca: "Dodecahedron", icosa: "Icosahedron" };
export const WINDOW = 0xe6e0d3;                             // the white of its windows

const flat = (g) => { const out = g.index ? g.toNonIndexed() : g.clone(); out.computeVertexNormals(); return out; };      // crisp edges
const SIDES = { tetra: 4, cube: 6, octa: 8, dodeca: 12, icosa: 20 };
const loaded = new Map();
export const HOLE = 3.5;                                       // each open corner is a round hole along the stem, 7 mm wide
/** { frame, windows }: two shapes, and panels: the frame without the bars in its edges, for the joint to stand against. k: how much bigger than on the Sprout. The corner that stands on the stem is the origin, and the stem is z. */
export function loadPolytope(id, k = 1) {
  if (!loaded.has(id)) loaded.set(id, loadGlb(new URL(`./models/poly_${id}.glb`, import.meta.url).href).then((root) => {
    const out = {};
    root.updateMatrixWorld(true);
    root.traverse((m) => { if (m.isMesh) out[/frame/.test(m.name + m.parent.name) ? "frame" : "windows"] = flat(m.geometry).applyMatrix4(m.matrixWorld); });
    const plain = out.panels = out.frame, keep = (g) => { for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name); return g; };
    out.frame = mergeGeometries([keep(plain), edgeBars(facesOf(plain, SIDES[id]), [plain], { half: 0.45, hole: HOLE })]);
    for (const g of Object.values(out)) g.scale(k, k, k);
    return out;
  }).catch((err) => { loaded.delete(id); throw err; }));
  return loaded.get(id);
}
