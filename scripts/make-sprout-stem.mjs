// Makes the Sprout's stem for the customizer, from the model of the stem with the short ends (v8, Dec 29: 33 mm of stem shows, for the 32 mm ornament, and the cup and base are level with the stem):
//   node scripts/make-sprout-stem.mjs sprout_stem_short_ends.glb
//   customizer/smart-sprout/models/stem.glb    the two ends: the base at the case and the holder at the ornament
//   customizer/smart-sprout/models/stem_<design>.glb  the sleeve between them, one file for each design; the page loads the one you pick
//   customizer/smart-sprout/models/inside.glb  what is in it, for "Look inside": the folded LED board and the two aluminum wires
// Units mm. z = 0 is the outside of the case lid and the stem stands on z.
import { readGlb, writeGlb } from "./glb.mjs";

if (!process.argv[2]) throw new Error("Give the model of the stem.");
const model = readGlb(process.argv[2]), part = (from, material, name = from) => ({ name, material, triangles: model.get(from) });
// "TPU" in the name of a material marks what takes the color you pick
const TPU = [0.88, 0.87, 0.82];
writeGlb("smart-sprout/models/stem.glb", [
  part("base", { name: "Base PETG", color: [0.03, 0.03, 0.035] }),
  part("holder", { name: "Holder PETG, in the color of the TPU", color: TPU }),
]);
for (const [design, from] of Object.entries({ leaves: "sleeve_C_leaves", column: "sleeve_A_column", ribs: "sleeve_B_flowing_ribs", plain: "sleeve_plain" })) {
  writeGlb(`smart-sprout/models/stem_${design}.glb`, [part(from, { name: "Sleeve TPU", color: TPU }, "sleeve")]);
}
const wire = { name: "wire", color: [0.48, 0.52, 0.56], metal: 0.75, rough: 0.35 };
writeGlb("smart-sprout/models/inside.glb", [
  part("flex_pcb_board", { color: [0.69, 0.25, 0.014], rough: 0.45 }, "board"),
  part("flex_pcb_stiffeners", { color: [0.46, 0.13, 0.012], rough: 0.5 }, "stiffeners"),
  part("flex_pcb_leds", { color: [0.9, 0.9, 0.85], rough: 0.4 }, "leds"),
  part("flex_pcb_caps", { color: [0.15, 0.1, 0.06] }, "caps"),
  part("flex_pcb_pads", { color: [0.8, 0.55, 0.14], metal: 0.6, rough: 0.35 }, "pads"),
  part("wire_1", wire), part("wire_2", wire),
]);
