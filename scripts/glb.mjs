// Read and write small GLB files for the 3D customizers. Used by the scripts/make-sprout-*.mjs scripts.
import { readFileSync, writeFileSync } from "node:fs";

const STEP = 0.0025;                                           // points are stored as whole steps of 2.5 micrometers, in 2 bytes each: up to 81 mm

/** The meshes of a GLB file: name -> list of triangles, each three [x, y, z]. Only plain nodes that are moved, not turned. */
export function readGlb(file) {
  const bytes = readFileSync(file), length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length)), data = bytes.subarray(28 + length);
  const read = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], wide = { SCALAR: 1, VEC3: 3 }[a.type], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const [size, get] = { 5126: [4, "readFloatLE"], 5125: [4, "readUInt32LE"], 5123: [2, "readUInt16LE"] }[a.componentType], step = v.byteStride ?? size * wide;
    return Array.from({ length: a.count * wide }, (_, k) => data[get](from + Math.floor(k / wide) * step + (k % wide) * size));
  };
  const out = new Map();
  for (const node of json.nodes) {
    if (node.mesh == null) continue;
    if (node.rotation || node.scale || node.matrix) throw new Error(`${node.name} is turned or scaled`);
    const at = node.translation ?? [0, 0, 0];
    out.set(node.name, json.meshes[node.mesh].primitives.flatMap((p) => {
      const xyz = read(p.attributes.POSITION), ids = p.indices == null ? xyz.slice(0, xyz.length / 3).map((_, i) => i) : read(p.indices);
      return Array.from({ length: ids.length / 3 }, (_, t) => [0, 1, 2].map((k) => [0, 1, 2].map((d) => xyz[ids[t * 3 + k] * 3 + d] + at[d])));
    }));
  }
  return out;
}

/**
 * Write parts to customizer/<name>. No normals: the page then shades each face flat, which keeps edges crisp.
 * @param {{name: string, material: {name?: string, color: number[], metal?: number, rough?: number}, triangles: number[][][]}[]} parts
 */
export function writeGlb(name, parts) {
  const json = { asset: { version: "2.0", generator: "scripts/glb.mjs" }, extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"], scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [];
  let size = 0, all = 0;
  const view = (array, target, stride) => {
    const b = Buffer.from(array.buffer), pad = Buffer.alloc((4 - (b.length % 4)) % 4);
    json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: b.length, target, ...(stride && { byteStride: stride }) });
    chunks.push(b, pad);
    size += b.length + pad.length;
    return json.bufferViews.length - 1;
  };
  for (const part of parts) {
    const at = [], index = [], seen = new Map();
    for (const t of part.triangles) {
      const ids = t.map((p) => { const q = p.map((v) => Math.round(v / STEP)), k = q.join(); if (!seen.has(k)) { seen.set(k, at.length / 4); at.push(...q, 0); } return seen.get(k); });
      if (new Set(ids).size === 3) index.push(...ids);
    }
    if (at.length / 4 > 65535) throw new Error(`${part.name} has too many points`);
    if (at.some((v) => Math.abs(v) > 32767)) throw new Error(`${part.name} is too large for the step`);
    const end = (k, f) => at.reduce((m, v, i) => (i % 4 === k ? f(m, v) : m), f === Math.min ? Infinity : -Infinity), min = [0, 1, 2].map((k) => end(k, Math.min)), max = [0, 1, 2].map((k) => end(k, Math.max));
    json.accessors.push({ bufferView: view(new Int16Array(at), 34962, 8), componentType: 5122, count: at.length / 4, type: "VEC3", min, max });
    json.accessors.push({ bufferView: view(new Uint16Array(index), 34963), componentType: 5123, count: index.length, type: "SCALAR" });
    json.materials.push({ name: part.material.name ?? part.name, pbrMetallicRoughness: { baseColorFactor: [...part.material.color, 1], metallicFactor: part.material.metal ?? 0, roughnessFactor: part.material.rough ?? 0.6 } });
    json.meshes.push({ name: part.name, primitives: [{ attributes: { POSITION: json.accessors.length - 2 }, indices: json.accessors.length - 1, material: json.materials.length - 1 }] });
    json.nodes.push({ mesh: json.meshes.length - 1, name: part.name, scale: [STEP, STEP, STEP] });
    json.scenes[0].nodes.push(json.nodes.length - 1);
    all += index.length / 3;
    console.log(" ", part.name, index.length / 3, "triangles", min.map((v) => (v * STEP).toFixed(2)).join(" "), "to", max.map((v) => (v * STEP).toFixed(2)).join(" "));
  }
  json.buffers.push({ byteLength: size });
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = (n, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(n, 0); b.writeUInt32LE(type, 4); return b; }, top = Buffer.alloc(12);
  top.writeUInt32LE(0x46546c67, 0); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + text.length + size, 8);
  writeFileSync(new URL(`../customizer/${name}`, import.meta.url), Buffer.concat([top, head(text.length, 0x4e4f534a), text, head(size, 0x004e4942), ...chunks]));
  console.log(name, all, "triangles", 28 + text.length + size, "bytes");
}
