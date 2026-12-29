// Makes two small parts of the Sprout's case for the customizer, both in the frame of the case (mm, z up, the outside of the lid at z = 7.4):
//   node scripts/make-sprout-cover.mjs hyphi-sprout.glb
//   customizer/smart-sprout/models/usb_cover.glb   the rubber cover in the USB opening
//   customizer/smart-sprout/models/button.glb      the power button with the lit logo. It is drawn for the product pictures, not a print file.
// hyphi-sprout.glb is the model of the product pictures (Dec 28): 1 unit is 1 m, y up, the bottom of the case at 0.
import { readGlb, writeGlb } from "./glb.mjs";

const model = readGlb(process.argv[2]);
const part = (from, name, down, material) => ({ name, material, triangles: model.get(from).map((t) => t.map(([x, y, z]) => [x * 1000, -z * 1000, y * 1000 - down])) });
// the case is 12.1 high there, and its lid is at 7.4 here
writeGlb("smart-sprout/models/button.glb", [part("button", "button", 4.7, { color: [0.017, 0.017, 0.023], rough: 0.5 }), part("LIGHT button logo", "logo", 4.7, { color: [0.9, 0.88, 0.96], rough: 0.5 })]);
// the cover sits 0.3 mm higher than in the pictures, so that its strap is in the opening and not in the wall under it
writeGlb("smart-sprout/models/usb_cover.glb", [part("case USB cover", "usb_cover", 4.4, { color: [0.012, 0.012, 0.016], rough: 0.8 })]);
