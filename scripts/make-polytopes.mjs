// Makes the polytope tops of the Stem and the Planter, from the folded ornaments of Dec 28 (32 mm from corner to corner, 36 mm for the one with 4 sides):
//   node scripts/make-polytopes.mjs <.../sprout-ornaments/2026-12-28-32mm/folded>
//   customizer/shared/models/poly_<shape>.glb    "frame" and "windows"; the corner that stands on the stem is the origin, and the stem is z
import { readFileSync } from "node:fs";
import { writeGlb } from "./glb.mjs";

if (!process.argv[2]) throw new Error("Give the folder of the folded ornaments.");
const stl = (file) => {
  const b = readFileSync(`${process.argv[2]}/${file}.stl`), n = b.readUInt32LE(80);
  return Array.from({ length: n }, (_, i) => [0, 1, 2].map((k) => [0, 1, 2].map((d) => b.readFloatLE(84 + 50 * i + 12 + 12 * k + 4 * d))));
};
for (const [shape, sides] of Object.entries({ tetra: "04", cube: "06", octa: "08", dodeca: "12", icosa: "20" })) {
  writeGlb(`shared/models/poly_${shape}.glb`, [
    { name: "frame", material: { color: [0.8, 0.8, 0.8], rough: 0.55 }, triangles: stl(`${sides}_sided_folded_frame`) },
    { name: "windows", material: { color: [0.9, 0.9, 0.85], rough: 0.5 }, triangles: stl(`${sides}_sided_folded_windows`) },
  ]);
}
