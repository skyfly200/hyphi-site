// Makes customizer/smart-sprout/models/stem.glb from the print files of the stem: the lower collar, the sleeve and the cup.
//   node scripts/make-sprout-stem.mjs PRINT_DIR
// PRINT_DIR holds lower_collar_PETG.stl, sleeve_C_leaves_30mm_TPU.stl and cup_32mm_ornament_PETG.stl (Smart Sprout, 30 mm stem, Dec 28).
// In the model, z = 0 is the outside of the case lid and the stem stands on z. The places are those of the product pictures.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("Give the folder with the print files.");
// "TPU" in the name of a material marks the part that takes the color you pick
const PARTS = [
  { file: "lower_collar_PETG.stl", material: { name: "Collar PETG", color: [0.03, 0.03, 0.035] }, at: ([x, y, z]) => [x, y, z - 2.4] },
  { file: "sleeve_C_leaves_30mm_TPU.stl", material: { name: "Sleeve TPU", color: [0.88, 0.87, 0.82] }, at: ([x, y, z]) => [z - 2.05, -y, x + 6] },       // it is printed lying on its back
  { file: "cup_32mm_ornament_PETG.stl", material: { name: "Cup PETG, in the color of the TPU", color: [0.88, 0.87, 0.82] }, at: ([x, y, z]) => [x, y, z + 35] },
];

const json = { asset: { version: "2.0", generator: "scripts/make-sprout-stem.mjs" }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
const chunks = [];
let size = 0;
function view(array, target) {
  const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: b.length, target });
  chunks.push(b, pad);
  size += b.length + pad.length;
  return json.bufferViews.length - 1;
}
for (const { file, material, at } of PARTS) {
  const stl = readFileSync(join(dir, file)), n = stl.readUInt32LE(80), index = [], points = [], seen = new Map();
  for (let i = 0; i < n; i++) {
    const tri = [0, 1, 2].map((k) => {
      const o = 84 + i * 50 + 12 + k * 12, p = at([stl.readFloatLE(o), stl.readFloatLE(o + 4), stl.readFloatLE(o + 8)]).map((v) => Math.round(v * 200) / 200), key = p.join();
      if (!seen.has(key)) { seen.set(key, points.length / 3); points.push(...p); }
      return seen.get(key);
    });
    if (new Set(tri).size === 3) index.push(...tri);
  }
  if (points.length / 3 > 65535) throw new Error(`${file} has too many points`);
  const axis = (k, f) => points.reduce((m, v, i) => (i % 3 === k ? f(m, v) : m), f === Math.min ? Infinity : -Infinity);
  json.accessors.push({ bufferView: view(new Float32Array(points), 34962), componentType: 5126, count: points.length / 3, type: "VEC3", min: [0, 1, 2].map((k) => axis(k, Math.min)), max: [0, 1, 2].map((k) => axis(k, Math.max)) });
  json.accessors.push({ bufferView: view(new Uint16Array(index), 34963), componentType: 5123, count: index.length, type: "SCALAR" });
  json.materials.push({ name: material.name, pbrMetallicRoughness: { baseColorFactor: [...material.color, 1], metallicFactor: 0, roughnessFactor: 0.6 } });
  // no normals: the page then shades each face flat, which keeps the leaves crisp
  json.meshes.push({ name: file.replace(/\.stl$/, ""), primitives: [{ attributes: { POSITION: json.accessors.length - 2 }, indices: json.accessors.length - 1, material: json.materials.length - 1 }] });
  json.nodes.push({ mesh: json.meshes.length - 1, name: file.replace(/\.stl$/, "") });
  json.scenes[0].nodes.push(json.nodes.length - 1);
  console.log(file, points.length / 3, "points", index.length / 3, "triangles");
}
json.buffers.push({ byteLength: size });
let text = Buffer.from(JSON.stringify(json));
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const head = (length, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(length, 0); b.writeUInt32LE(type, 4); return b; };
const top = Buffer.alloc(12);
top.writeUInt32LE(0x46546c67, 0); top.writeUInt32LE(2, 4); top.writeUInt32LE(12 + 8 + text.length + 8 + size, 8);
const out = new URL("../customizer/smart-sprout/models/stem.glb", import.meta.url);
writeFileSync(out, Buffer.concat([top, head(text.length, 0x4e4f534a), text, head(size, 0x004e4942), ...chunks]));
console.log("stem.glb", 28 + text.length + size, "bytes");
