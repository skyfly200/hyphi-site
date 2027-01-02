// Makes two small parts of the Sprout's case for the customizer, both in the frame of the case (mm, z up, the outside of the lid at z = 7.4):
//   node scripts/make-sprout-cover.mjs hyphi-sprout.glb
//   customizer/smart-sprout/models/usb_cover.glb   the rubber cover in the USB opening
//   customizer/smart-sprout/models/button.glb      the power button with the lit logo. It is drawn for the product pictures, not a print file.
// hyphi-sprout.glb is the model of the product pictures (Dec 28): 1 unit is 1 m, y up, the bottom of the case at 0.
import Module from "../customizer/vendor/manifold-3d/manifold.js";
import { initManifold } from "../customizer/src/shell.js";
import { readGlb, writeGlb } from "./glb.mjs";

const model = readGlb(process.argv[2]);
const part = (from, name, down, material) => ({ name, material, triangles: model.get(from).map((t) => t.map(([x, y, z]) => [x * 1000, -z * 1000, y * 1000 - down])) });
// the case is 12.1 high there, and its lid is at 7.4 here
writeGlb("smart-sprout/models/button.glb", [part("button", "button", 4.7, { color: [0.017, 0.017, 0.023], rough: 0.5 }), part("LIGHT button logo", "logo", 4.7, { color: [0.9, 0.88, 0.96], rough: 0.5 })]);
// the cover sits 0.3 mm higher than in the pictures, so that its strap is in the opening and not in the wall under it
const cover = part("case USB cover", "usb_cover", 4.4, { color: [0.012, 0.012, 0.016], rough: 0.8 });

// In the files, the strap of the cover stands straight out of the case. Here it is folded: down along the wall and into the anchor hole under the
// opening, so that it holds the cover while the port is in use (Skyler, Dec 28). THE STRAP IS DRAWN. In the files it is a flat tab of 2.4 x 0.8 mm,
// 3.9 mm long, with an eye of 2.8 mm; the anchor hole is 1.3 mm wide and goes 3 mm through the wall. That tab can't go in: a real one must be
// thinner, longer and end in a barb, or the hole must be a slot.
const { Manifold, Mesh } = await initManifold(Module);
const FACE = 28.38, IN = 25.19, HOLE = -1;                          // the outside of the cover, the inside of the wall, the height of the hole
const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
const ids = new Map(), points = [], tri = [];
for (const t of cover.triangles) {
  const f = t.map((p) => { const k = p.map((v) => Math.round(v * 1e4)).join(); if (!ids.has(k)) { ids.set(k, points.length / 3); points.push(...p); } return ids.get(k); });
  if (new Set(f).size === 3) tri.push(...f);
}
const mesh = new Mesh({ numProp: 3, vertProperties: Float32Array.from(points), triVerts: Uint32Array.from(tri) });
mesh.merge();
let rubber = new Manifold(mesh).subtract(box(FACE, 40, -2, 2, 0, 2.4));
// the strap: across at each of these points [x, z, the way it runs in degrees (0 is out of the case, -90 is down), wide, thick]
const path = [[27.4, 1.62, 0, 2.4, 0.6], [28.3, 1.62, 0, 2.4, 0.6]];
for (const a of [-22, -45, -67, -90]) path.push([28.3 + 0.32 * Math.sin(-a * Math.PI / 180), 1.3 + 0.32 * Math.cos(a * Math.PI / 180), a, 2.3, 0.6]);
path.push([28.62, 0.5, -90, 2, 0.6], [28.62, HOLE + 0.4, -90, 1.4, 0.6]);
for (const a of [-112, -135, -157, -180]) path.push([28.22 + 0.4 * Math.sin(-a * Math.PI / 180), HOLE + 0.4 + 0.4 * Math.cos(a * Math.PI / 180), a, 1.15, 0.7]);
path.push([27.6, HOLE, -180, 1.1, 1.1], [IN - 0.05, HOLE, -180, 1.1, 1.1]);
const ring = ([x, z, a, wide, thick]) => Array.from({ length: 24 }, (_, i) => {
  const t = (i / 12) * Math.PI, soft = (v) => Math.sign(v) * Math.abs(v) ** 0.5, c = soft(Math.cos(t)) * wide / 2, s = soft(Math.sin(t)) * thick / 2, r = a * Math.PI / 180;
  const round = wide === thick;                                // a round pin in the hole, a flat strap outside
  const [u, v] = round ? [Math.cos(t) * wide / 2, Math.sin(t) * thick / 2] : [c, s];
  return [x - Math.sin(r) * v, u, z + Math.cos(r) * v];
});
for (let i = 1; i < path.length; i++) rubber = rubber.add(Manifold.hull([...ring(path[i - 1]), ...ring(path[i])]));
rubber = rubber.add(Manifold.hull([...ring([IN - 0.05, HOLE, -180, 1.9, 1.9]), ...ring([IN - 0.3, HOLE, -180, 1.9, 1.9]), ...ring([IN - 1.3, HOLE, -180, 0.8, 0.8])]));
if (rubber.status() !== "NoError" || rubber.decompose().length !== 1) throw new Error("the cover is not one piece");
const made = rubber.getMesh(), at = (v) => [0, 1, 2].map((k) => made.vertProperties[v * made.numProp + k]);
writeGlb("smart-sprout/models/usb_cover.glb", [{ ...cover, triangles: Array.from({ length: made.triVerts.length / 3 }, (_, t) => [0, 1, 2].map((k) => at(made.triVerts[t * 3 + k]))) }]);
