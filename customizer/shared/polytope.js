// Polytopes on a stem, in place of a flower: the fold-up ornaments of the Sprout, with a frame in one color and white windows.
// Nobody has made one on a Stem or a Planter. The size is that of the Sprout's ornament; on the Planter it grows with the size of the flowers.
import * as THREE from "three";
import { loadGlb } from "./stage.js";

export const POLYTOPES = { tetra: "Tetrahedron", cube: "Cube", octa: "Octahedron", dodeca: "Dodecahedron", icosa: "Icosahedron" };
export const WINDOW = 0xe6e0d3;                             // the white of its windows

const flat = (g) => { const out = g.index ? g.toNonIndexed() : g.clone(); out.computeVertexNormals(); return out; };      // crisp edges
const loaded = new Map();
const HOLE = 3.5;                                          // each open corner is a round hole along the stem, 7 mm wide
/** { frame, windows, foot, collar }: two shapes, and how high the open corner starts. collar: what goes in the hole on a thinner stem, as sleeveGeometry
 *  takes it, and how far up it goes. It is drawn, not designed. k: how much bigger than on the Sprout. The corner that stands on the stem is the origin, and the stem is z. */
export function loadPolytope(id, k = 1) {
  if (!loaded.has(id)) loaded.set(id, loadGlb(new URL(`./models/poly_${id}.glb`, import.meta.url).href).then((root) => {
    const out = {};
    root.updateMatrixWorld(true);
    root.traverse((m) => { if (m.isMesh) out[/frame/.test(m.name + m.parent.name) ? "frame" : "windows"] = flat(m.geometry).applyMatrix4(m.matrixWorld).scale(k, k, k); });
    const p = out.frame.attributes.position, hole = HOLE * k;
    let foot = Infinity, top = 0;
    for (let i = 0; i < p.count; i++) {
      foot = Math.min(foot, p.getZ(i));
      if (p.getZ(i) < 12 * k && Math.hypot(p.getX(i), p.getY(i)) < hole + 0.02) top = Math.max(top, p.getZ(i));
    }
    return { ...out, foot, collar: { top: top + 0.2, radius: (z) => (hole - 0.3) * THREE.MathUtils.smoothstep(z, foot - 4, foot - 0.3) } };
  }).catch((err) => { loaded.delete(id); throw err; }));
  return loaded.get(id);
}
