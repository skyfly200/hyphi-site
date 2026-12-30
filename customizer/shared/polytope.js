// Polytopes on a stem, in place of a flower: the fold-up ornaments of the Sprout, with a frame in one color and white windows.
// Nobody has made one on a Stem or a Planter. The size is that of the Sprout's ornament; on the Planter it grows with the size of the flowers.
import { loadGlb } from "./stage.js";

export const POLYTOPES = { tetra: "Tetrahedron", cube: "Cube", octa: "Octahedron", dodeca: "Dodecahedron", icosa: "Icosahedron" };
export const WINDOW = 0xe6e0d3;                             // the white of its windows

const flat = (g) => { const out = g.index ? g.toNonIndexed() : g.clone(); out.computeVertexNormals(); return out; };      // crisp edges
const loaded = new Map();
export const HOLE = 3.5;                                       // each open corner is a round hole along the stem, 7 mm wide
/** { frame, windows }: two shapes. k: how much bigger than on the Sprout. The corner that stands on the stem is the origin, and the stem is z. */
export function loadPolytope(id, k = 1) {
  if (!loaded.has(id)) loaded.set(id, loadGlb(new URL(`./models/poly_${id}.glb`, import.meta.url).href).then((root) => {
    const out = {};
    root.updateMatrixWorld(true);
    root.traverse((m) => { if (m.isMesh) out[/frame/.test(m.name + m.parent.name) ? "frame" : "windows"] = flat(m.geometry).applyMatrix4(m.matrixWorld).scale(k, k, k); });
    return out;
  }).catch((err) => { loaded.delete(id); throw err; }));
  return loaded.get(id);
}
