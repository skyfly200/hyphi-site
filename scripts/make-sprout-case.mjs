// Makes customizer/smart-sprout/models/case-cut.bin: what is cut out of the Sprout's case and what stands inside it, as one body.
//   node scripts/make-sprout-case.mjs
// The engine (customizer/src) lists each cut of the V4.1 case, 14 mm board. Replaying that list takes several seconds on a phone, and the same
// cuts come back for every pattern. So this script does them once, on a plain block. The page then keeps the part of the patterned skin that is
// inside the block: one step, and the case has its USB opening, its holes and its inside.
// The changes of version 3 of the case (Dec 28) are in here too: a smaller hole for the new stem, no side button, wider mic holes, the eject hole
// 0.5 mm nearer to the open side, a shorter board pin. File: 2 x uint32 (points, triangles), then float32 x y z, then uint16 a b c. Units mm, z up.
import { writeFileSync } from "node:fs";
import Module from "../customizer/vendor/manifold-3d/manifold.js";
import { loadAssetsNode } from "../customizer/src/assets-node.js";
import { initManifold } from "../customizer/src/shell.js";

const wasm = await initManifold(Module), { Manifold, Mesh } = wasm;
const { manifest, operands } = await loadAssetsNode(new URL("../customizer/assets/v4.2/", import.meta.url));
const TOP = 7.4, LID = 6;                                       // the outside and the inside of the lid
const STEM = { x: -1.1, r: 3.15, old: -2 };
const cylinder = (x, y, z0, z1, r, r2 = r) => Manifold.cylinder(z1 - z0, r, r2, 96).translate([x, y, z0]);
const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
const LEFT_OUT = /Stem Boot Hole|Boot Key Pockets|Side Plunger Hole|Latch Release Hole/;

let body = Manifold.cube([70, 26, 22], true).translate([0, 0, 1.4]);
for (const step of manifest.stack) {
  if (typeof step.operand === "string" || step.unsupported || LEFT_OUT.test(step.operand.object)) continue;
  const { positions, indices } = operands[step.name], mesh = new Mesh({ numProp: 3, vertProperties: positions, triVerts: indices });
  mesh.merge();
  const part = new Manifold(mesh);
  body = step.op === "UNION" ? body.add(part) : body.subtract(part);
}
// the hole for the stem, with two pockets inside that stop it from turning, and room for the collar's flange at the coil shelf
body = body.subtract(cylinder(STEM.x, 0, LID - 1, TOP + 2, STEM.r));
for (const y of [-3.9, 3.9]) body = body.subtract(box(STEM.x - 0.85, STEM.x + 0.85, y - 0.55, y + 0.55, LID - 0.2, LID + 0.8));
body = body.subtract(box(-7.3, -3.1, 3, 7, LID - 2.4, LID - 0.001).intersect(cylinder(STEM.x, 0, LID - 4, LID, 4.65)));
for (const [x, y] of [[-13.59, 3.5], [2.16, -5]]) body = body.subtract(cylinder(x, y, 4, TOP + 1, 0.8)).subtract(cylinder(x, y, TOP - 0.35, TOP + 0.2, 0.8, 1.35));
body = body.subtract(Manifold.cylinder(6, 0.8, 0.8, 64).rotate([0, 90, 0]).translate([-31.4, 0, 1.03]));
body = body.subtract(cylinder(-23.09, 4.3, 1.2, 1.9, 1.5));

const mesh = body.getMesh(), n = mesh.vertProperties.length / mesh.numProp, tri = Uint16Array.from(mesh.triVerts);
if (body.status() !== "NoError" || n > 65535) throw new Error(`the body is not right: ${body.status()}, ${n} points`);
const xyz = Float32Array.from({ length: n * 3 }, (_, i) => mesh.vertProperties[Math.floor(i / 3) * mesh.numProp + (i % 3)]);
const out = Buffer.concat([Buffer.from(Uint32Array.of(n, tri.length / 3).buffer), Buffer.from(xyz.buffer), Buffer.from(tri.buffer)]);
writeFileSync(new URL("../customizer/smart-sprout/models/case-cut.bin", import.meta.url), out);
console.log("case-cut.bin", n, "points", tri.length / 3, "triangles", out.length, "bytes");
