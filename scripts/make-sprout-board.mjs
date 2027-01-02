// Makes customizer/smart-sprout/models/pcb.glb from the board export of EasyEDA.
//   node scripts/make-sprout-board.mjs SmartSprout_Main_PCB.obj
// (Dec 10, folder models_all_2026-12-10, with its .mtl file beside it.) Each part keeps its real shape. Only two things change: the bare board, which
// is 190 000 triangles of copper inside it, becomes a plate with the same outline, 0.8 mm thick as it is ordered, in solder mask green; and the plain
// colors of the export become the colors of the real parts. Frame: mm, x 0 to 14, y 0 to -50 (USB end), z = 0 the top of the board.
import { readFileSync } from "node:fs";
import * as THREE from "../customizer/vendor/three/three.module.js";
import { writeGlb } from "./glb.mjs";

const file = process.argv[2];
if (!file) throw new Error("Give the .obj file of the board.");
const BOARD = "mtl36", THICK = 0.8;
const METAL = { color: [0.72, 0.72, 0.74], metal: 0.75, rough: 0.35 }, GOLD = { color: [0.83, 0.67, 0.3], metal: 0.7, rough: 0.35 };
const LOOK = {
  mtl1: { color: [0.05, 0.3, 0.17] }, mtl2: GOLD, mtl24: GOLD, mtl25: GOLD, mtl33: GOLD, mtl5: GOLD,
  mtl3: METAL, mtl8: METAL, mtl9: METAL, mtl19: METAL, mtl27: METAL, mtl32: METAL, mtl34: METAL, mtl35: METAL,
  mtl10: { color: [0.8, 0.76, 0.68] }, mtl29: { color: [0.05, 0.3, 0.17] },
  "copper under the mask": { color: [0.045, 0.27, 0.16], rough: 0.4 },
  [BOARD]: { color: [0.03, 0.2, 0.12], rough: 0.4 },
};
const colors = {};
let name = "";
for (const line of readFileSync(file.replace(/\.obj$/i, ".mtl"), "utf8").split("\n")) {
  const [key, ...v] = line.trim().split(/\s+/);
  if (key === "newmtl") name = v[0]; else if (key === "Kd") colors[name] = v.map(Number);
}
const points = [], faces = new Map();
for (const line of readFileSync(file, "utf8").split("\n")) {
  const [key, ...v] = line.trim().split(/\s+/);
  if (key === "v") points.push(v.slice(0, 3).map(Number));
  else if (key === "usemtl") { name = v[0]; if (!faces.has(name)) faces.set(name, []); }
  else if (key === "f") { const i = v.map((s) => parseInt(s, 10) - 1); for (let k = 1; k < i.length - 1; k++) faces.get(name).push([i[0], i[k], i[k + 1]]); }
}

// the copper on top is flat, at z = 0, and black in the export: on the real board it is under the solder mask
const COPPER = "copper under the mask", flat = (t) => t.every((i) => Math.abs(points[i][2]) < 0.012);
faces.set(COPPER, faces.get("mtl22").filter(flat));
faces.set("mtl22", faces.get("mtl22").filter((t) => !flat(t)));

/** the outline of the board and its larger holes, from its top face: the edges that only one triangle has */
function plate(list) {
  const top = list.filter((t) => t.every((i) => Math.abs(points[i][2] + 0.05) < 0.002)), key = (i) => points[i].slice(0, 2).map((v) => v.toFixed(3)).join(), edges = new Map();
  for (const t of top) for (let k = 0; k < 3; k++) { const a = key(t[k]), b = key(t[(k + 1) % 3]); if (edges.has(`${b} ${a}`)) edges.delete(`${b} ${a}`); else edges.set(`${a} ${b}`, [a, b]); }
  const next = new Map([...edges.values()]), loops = [];
  while (next.size) {
    const [start] = next.keys(), loop = [];
    for (let at = start; next.has(at);) { loop.push(new THREE.Vector2(...at.split(",").map(Number))); const to = next.get(at); next.delete(at); at = to; }
    if (loop.length > 2) loops.push(loop);
  }
  const big = loops.map((p) => ({ p, area: THREE.ShapeUtils.area(p) })).filter((l) => Math.abs(l.area) > 0.7).sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  const shape = new THREE.Shape(big[0].p);
  shape.holes = big.slice(1).map((l) => new THREE.Path(l.p));
  console.log("board outline", big.map((l) => l.area.toFixed(1)).join(" "));
  const g = new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false }).translate(0, 0, -0.01 - THICK);
  return Array.from({ length: g.attributes.position.count / 3 }, (_, i) => [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i * 3 + k).toArray()));
}

writeGlb("smart-sprout/models/pcb.glb", [...faces].map(([id, list]) => ({
  name: id === BOARD ? "board" : id,
  material: { color: colors[id], rough: 0.55, ...LOOK[id] },
  triangles: id === BOARD ? plate(list) : list.map((t) => t.map((i) => points[i])),
})));
