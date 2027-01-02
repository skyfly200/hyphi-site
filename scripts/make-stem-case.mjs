// The Hyphi Stem's case, Cover V8, for its customizer: customizer/glowflora-clip/models/case.glb and one back_<texture>.glb per edge texture.
//   node scripts/make-stem-case.mjs <folder with the print files of Cover V8 (Cover V8 - Front.stl, ...)>
// The print files lie flat on the bed. Here they go back to where they are in the closed case: face down, neck at +y, the front face at z -0.8, the
// back at z 8.6. The slider stands on its foot: it goes to its slot, with its middle at x 0 (the page slides it). The parts are simplified to 0.02 mm and the textured edges to 0.05 mm, which
// no screen shows (the grooves are 0.4 to 0.5 mm wide).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Module from "../customizer/vendor/manifold-3d/manifold.js";
import { writeGlb } from "./glb.mjs";

const dir = process.argv[2], wasm = await Module();
wasm.setup();
const TOL = 0.02;
const TEXTURES = { smooth: "Smooth", cellular: "Cellular", truchet: "Truchet", voronoi: "Voronoi", moire: "Moire ripples", hyphae: "Hyphae", contours: "Contours", pebbles: "Pebbles" };

/** One print file as triangles in the closed case. place: (x, y, z) on the bed -> in the case */
function part(file, place, tolerance = TOL) {
  const b = readFileSync(join(dir, `Cover V8 - ${file}.stl`)), n = b.readUInt32LE(80), at = [], ids = [], seen = new Map();
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const p = [0, 1, 2].map((d) => b.readFloatLE(84 + 50 * i + 12 + 12 * k + 4 * d)), key = p.map((v) => v.toFixed(5)).join();
    if (!seen.has(key)) { seen.set(key, at.length / 3); at.push(...p); }
    ids.push(seen.get(key));
  }
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(at), triVerts: new Uint32Array(ids) });
  mesh.merge();
  const small = new wasm.Manifold(mesh).simplify(tolerance), m = small.getMesh();
  const point = (v) => place(...m.vertProperties.subarray(v * 3, v * 3 + 3));
  return Array.from({ length: m.triVerts.length / 3 }, (_, t) => [0, 1, 2].map((k) => point(m.triVerts[t * 3 + k])));
}
const front = (x, y, z) => [x, y, z - 0.8], back = (x, y, z) => [-x, y, 8.6 - z];
const plastic = { color: [0.5, 0.5, 0.5], rough: 0.55 };
writeGlb("glowflora-clip/models/case.glb", [["front", "Front"], ["logo", "Logo"], ["name", "HYPHI"]].map(([name, file]) => ({ name, material: plastic, triangles: part(file, front), crease: 32 }))
  .concat({ name: "slider", material: plastic, triangles: part("Slider", (x, y, z) => [x, z + 19, 3.5 - y]), crease: 32 }));
for (const [id, file] of Object.entries(TEXTURES)) writeGlb(`glowflora-clip/models/back_${id}.glb`, [{ name: "back", material: plastic, triangles: part(`Back ${file}`, back, id === "smooth" ? TOL : 0.05), crease: 32 }]);
