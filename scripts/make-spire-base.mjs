// The base of the Hyphi Spire for its customizer: customizer/spire/models/base.glb
//   node scripts/make-spire-base.mjs <folder with spire_base.stl and spire_lid.stl>
// The two files come from project files, hyphi/spire-customizer/light-core/spire_light.py. Binary STL, mm, z up, table at 0.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeGlb } from "./glb.mjs";

const stl = (file) => {
  const b = readFileSync(file);
  return Array.from({ length: b.readUInt32LE(80) }, (_, i) => [0, 1, 2].map((k) => [0, 1, 2].map((d) => b.readFloatLE(84 + 50 * i + 12 + 12 * k + 4 * d))));
};
const dark = { color: [0.024, 0.022, 0.032], rough: 0.5 };
writeGlb("spire/models/base.glb", ["base", "lid"].map((name) => ({ name, material: dark, triangles: stl(join(process.argv[2], `spire_${name}.stl`)) })));
