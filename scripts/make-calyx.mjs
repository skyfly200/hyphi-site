// Makes the models of the calyx, the printed cup that holds the lily on its stem, for the customizers (customizer/shared/models/calyx_*.glb):
//   node scripts/make-calyx.mjs <calyx folder>/round2/web
// The design and its sizes are in that folder: calyx/round2/HAND-OVER-customizer.md. z is up the flower, 0 is its closed point.
import { readGlb, writeGlb } from "./glb.mjs";

const from = process.argv[2];
for (const [name, file] of [["stem", "calyx_stem_lily"], ["120", "calyx_planter_120"], ["150", "calyx_planter_150"]]) {
  const triangles = [...readGlb(`${from}/${file}.glb`).values()].flat();
  writeGlb(`shared/models/calyx_${name}.glb`, [{ name: "calyx", material: { color: [0.2, 0.2, 0.2], rough: 0.55 }, triangles, crease: 40 }]);
}
