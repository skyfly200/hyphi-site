// Makes the folded lilies that the customizers draw (customizer/shared/lily-pointed.js and lily-rounded.js) from the 3D exports of the
// finished fold.
//
//   node scripts/make-lily.mjs <lily.glb> customizer/shared/lily-pointed.js
//
// The GLB is in metres with y up and the closed point at the origin, for a 100 mm sheet. Its faces are one-sided and carry their own
// normals. A folded sheet has many layers: only what can be seen is kept, so a phone draws little. The data has z up, in millimetres.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const [from, out] = process.argv.slice(2);
if (!out) { console.error('node scripts/make-lily.mjs <lily.glb> <file.js>'); process.exit(1); }
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

// ---------------------------------------------------------------- read the GLB
const file = readFileSync(from);
if (file.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a GLB file');
const size = file.readUInt32LE(12), gltf = JSON.parse(file.toString('utf8', 20, 20 + size)), bin = file.subarray(28 + size);
if (gltf.nodes.some((n) => n.matrix || n.rotation || n.translation || n.scale) || gltf.extensionsRequired?.length) throw new Error('export it with no node transforms and no compression');
const READ = { 5121: ['readUInt8', 1], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4] };
function rows(k, n) {
  const a = gltf.accessors[k], v = gltf.bufferViews[a.bufferView], [read, bytes] = READ[a.componentType], step = v.byteStride ?? n * bytes, from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: n }, (_, j) => bin[read](from + i * step + j * bytes)));
}
const tris = [];                                             // [[corner, corner, corner], [normal, normal, normal], [place on the sheet, ...]]
for (const { primitives } of gltf.meshes) for (const p of primitives) {
  if ((p.mode ?? 4) !== 4) throw new Error('triangles only');
  const turn = ([x, y, z]) => [x, -z, y], pos = rows(p.attributes.POSITION, 3).map((v) => turn(v).map((x) => x * 1000)), nor = rows(p.attributes.NORMAL, 3).map(turn), uv = rows(p.attributes.TEXCOORD_0, 2);
  const idx = p.indices == null ? pos.map((_, i) => i) : rows(p.indices, 1).flat();
  for (let i = 0; i < idx.length; i += 3) {
    const k = idx.slice(i, i + 3), t = k.map((j) => pos[j]);
    if (Math.hypot(...cross(sub(t[1], t[0]), sub(t[2], t[0]))) > 1e-4) tris.push([t, k.map((j) => unit(nor[j])), k.map((j) => uv[j])]);
  }
}

// ---------------------------------------------------------------- a tree of boxes, so a ray meets few triangles
const boxOf = (list) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of list) for (const p of tris[i][0]) for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } return [lo, hi]; };
const mid = tris.map(([t]) => [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3));
function tree(list) {
  const box = boxOf(list);
  if (list.length <= 6) return { box, list };
  const k = [0, 1, 2].reduce((a, b) => (box[1][b] - box[0][b] > box[1][a] - box[0][a] ? b : a)), s = [...list].sort((a, b) => mid[a][k] - mid[b][k]), h = s.length >> 1;
  return { box, kids: [tree(s.slice(0, h)), tree(s.slice(h))] };
}
const root = tree(tris.map((_, i) => i));
/** every hit of a ray, as [distance, triangle]; or, with first, whether there is one */
function hits(o, d, { first = false, skip = -1 } = {}) {
  const found = [], stack = [root];
  while (stack.length) {
    const { box, kids, list } = stack.pop();
    let t0 = 0, t1 = 1e9;
    for (let k = 0; k < 3; k++) {
      const inv = 1 / (d[k] || 1e-12), a = (box[0][k] - o[k]) * inv, b = (box[1][k] - o[k]) * inv;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 > t1 + 1e-9) continue;
    if (kids) { stack.push(...kids); continue; }
    for (const i of list) {
      if (i === skip) continue;
      const [a, b, c] = tris[i][0], e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
      if (Math.abs(det) < 1e-10) continue;
      const s = sub(o, a), u = dot(s, h) / det; if (u < 0 || u > 1) continue;
      const q = cross(s, e1), v = dot(d, q) / det; if (v < 0 || u + v > 1) continue;
      const t = dot(e2, q) / det;
      if (t > 1e-6) { if (first) return true; found.push([t, i]); }
    }
  }
  return first ? false : found.sort((a, b) => a[0] - b[0]);
}

// ---------------------------------------------------------------- keep what can be seen: does any straight line from its front get out?
const N = 160, dirs = Array.from({ length: N }, (_, i) => { const z = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - z * z), a = i * 2.39996; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
const inside = [[1 / 3, 1 / 3], [0.08, 0.08], [0.84, 0.08], [0.08, 0.84], [0.46, 0.46], [0.46, 0.08], [0.08, 0.46]];
const seen = tris.filter(([[a, b, c], ns], i) => {
  const flat = unit(cross(sub(b, a), sub(c, a))), side = Math.sign(dot(flat, ns[0]) + dot(flat, ns[1]) + dot(flat, ns[2])) || 1, n = flat.map((x) => x * side);
  return inside.some(([u, v]) => {
    const o = a.map((x, k) => x + u * (b[k] - x) + v * (c[k] - x) + 0.002 * n[k]);
    return dirs.some((d) => dot(d, n) > 0.02 && !hits(o, d, { first: true, skip: i }));
  });
});

// ---------------------------------------------------------------- how far out the closed point reaches, for the calyx: a row of angles for each half millimetre
const TURNS = 64, RISE = 0.5, ROWS = 33;
const reach = Array.from({ length: ROWS }, (_, r) => Array.from({ length: TURNS }, (_, k) => {
  const a = (k / TURNS) * Math.PI * 2, d = [-Math.cos(a), -Math.sin(a), 0], z = Math.max(0.02, r * RISE), hit = hits([-30 * d[0], -30 * d[1], z], d)[0];
  return Math.max(0, Math.round((30 - (hit?.[0] ?? 30)) * 100));
}));
// a ray can slip through the slit between two folds, so each place takes the furthest of itself and its two neighbors
const outline = reach.map((row) => row.map((r, k) => Math.max(r, row[(k + 1) % TURNS], row[(k + TURNS - 1) % TURNS])));

// ---------------------------------------------------------------- write it small: corners that agree are shared
const points = new Map(), pos = [], nor = [], uv = [], idx = [], all = seen.flatMap(([t]) => t), span = (k) => Math.max(...all.map((p) => p[k])) - Math.min(...all.map((p) => p[k]));
for (const [t, ns, sheet] of seen) {
  const flat = cross(sub(t[1], t[0]), sub(t[2], t[0])), order = dot(flat, ns[0]) + dot(flat, ns[1]) + dot(flat, ns[2]) < 0 ? [0, 2, 1] : [0, 1, 2];
  for (const k of order) {
    const id = [...t[k].map((x) => Math.round(x * 200)), ...ns[k].map((x) => Math.round(x * 127)), ...sheet[k].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 10000))], key = id.join();
    if (!points.has(key)) { points.set(key, points.size); pos.push(...id.slice(0, 3)); nor.push(...id.slice(3, 6)); uv.push(...id.slice(6)); }
    idx.push(points.get(key));
  }
}
if (points.size > 65535) throw new Error('too many points for a phone');
const pack = (A, v) => JSON.stringify(Buffer.from(A.from(v).buffer).toString('base64'));
writeFileSync(out, `// Made by scripts/make-lily.mjs from ${basename(from)}. Do not edit by hand.
// 100 mm sheet, in millimetres; the closed point at the origin, +z up the flower.
export const height = ${Math.max(...all.map((p) => p[2])).toFixed(1)}, across = ${Math.max(span(0), span(1)).toFixed(1)};
export const position = ${pack(Int16Array, pos)};      // 16 bit, 200 to a millimetre
export const normal = ${pack(Int8Array, nor)};      // 8 bit
export const sheet = ${pack(Uint16Array, uv)};      // 16 bit, the place on the flat sheet, 100 to a millimetre
export const index = ${pack(Uint16Array, idx)};      // 16 bit
// how far the closed point reaches from the axis, in hundredths: a row for each ${RISE} mm of height, ${TURNS} places around in each
export const outline = { rise: ${RISE}, turns: ${TURNS}, at: ${JSON.stringify(outline)} };
`);
console.log(`${tris.length} triangles in the file, ${seen.length} that can be seen, ${points.size} points`);
