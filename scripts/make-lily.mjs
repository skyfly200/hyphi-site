// Makes customizer/shared/lily-data.js, the folded lily that the customizers draw, from the last pose of the fold-by-fold
// paper lily (its viewer's steps23.json and steps.js, in the lily project's files).
//
//   node scripts/make-lily.mjs <folder with steps23.json and steps.js>
//
// A folded sheet has many layers. Only what can be seen from outside or from above is kept, so a phone draws little. Sizes are for a
// 100 mm sheet, with the closed point at the origin and the flower up +z.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? '.');
await import(pathToFileURL(resolve(dir, 'steps.js')).href);
const data = JSON.parse(readFileSync(resolve(dir, 'steps23.json'), 'utf8'));
const M = globalThis.LilySteps.prep(data), P = M.Pend;
const at = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
const sub = (a, b) => a.map((x, k) => x - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };

const tris = [];
M.faces.forEach((n, f) => { const o = M.offs[f]; for (let k = 1; k < n - 1; k++) tris.push([at(o), at(o + k), at(o + k + 1)]); });
const solid = tris.filter(([a, b, c]) => Math.hypot(...cross(sub(b, a), sub(c, a))) > 1e-4);

// what can be seen: from points on each side of a triangle, does any straight line get out of the flower?
const dirs = Array.from({ length: 160 }, (_, i) => { const z = 1 - (2 * i + 1) / 160, r = Math.sqrt(1 - z * z), a = i * 2.39996; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
const blocks = (o, d, skip) => solid.some(([a, b, c], i) => {
  if (i === skip) return false;
  const e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-10) return false;
  const s = sub(o, a), u = dot(s, h) / det; if (u < 0 || u > 1) return false;
  const q = cross(s, e1), v = dot(d, q) / det; if (v < 0 || u + v > 1) return false;
  return dot(e2, q) / det > 1e-6;
});
const inside = [[1 / 3, 1 / 3], [0.08, 0.08], [0.84, 0.08], [0.08, 0.84], [0.46, 0.46], [0.46, 0.08], [0.08, 0.46], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]];
const seen = solid.filter(([a, b, c], i) => {
  const n = unit(cross(sub(b, a), sub(c, a)));
  return inside.some(([u, v]) => [1, -1].some((side) => {
    const o = a.map((x, k) => x + u * (b[k] - x) + v * (c[k] - x) + side * 0.004 * n[k]);
    return dirs.some((d) => dot(d, n) * side > 0.02 && !blocks(o, d, i));
  }));
});

// faces that lie nearly in line shade as one curve; the folds stay sharp
const SHARP = Math.cos((32 * Math.PI) / 180), key = (p) => p.map(x => Math.round(x * 20)).join();
const normals = seen.map(([a, b, c]) => unit(cross(sub(b, a), sub(c, a)))), round = new Map();
seen.forEach((t, i) => t.forEach((p) => { const k = key(p); if (!round.has(k)) round.set(k, []); round.get(k).push(i); }));
const points = new Map(), pos = [], nor = [], idx = [];
seen.forEach((t, i) => t.forEach((p) => {
  const sum = [0, 0, 0], n = normals[i];
  for (const j of round.get(key(p))) { const c = dot(n, normals[j]); if (Math.abs(c) >= SHARP) for (let k = 0; k < 3; k++) sum[k] += normals[j][k] * Math.sign(c); }
  const m = unit(sum), id = [...p.map(x => Math.round(x * 100)), ...m.map(x => Math.round(x * 100))];
  const k = id.join();
  if (!points.has(k)) { points.set(k, points.size); pos.push(...id.slice(0, 3)); nor.push(...id.slice(3)); }
  idx.push(points.get(k));
}));
// each flap was cut in a fixed corner order, so a triangle can be wound against its smooth normal: turn it to match
for (let i = 0; i < idx.length; i += 3) {
  const p = (k) => pos.slice(idx[k] * 3, idx[k] * 3 + 3), n = nor.slice(idx[i] * 3, idx[i] * 3 + 3);
  if (dot(cross(sub(p(i + 1), p(i)), sub(p(i + 2), p(i))), n) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
}
writeFileSync(new URL('../customizer/shared/lily-data.js', import.meta.url), `// Made by scripts/make-lily.mjs from the fold-by-fold paper lily, last pose. Do not edit by hand.
// 100 mm sheet; the closed point at the origin, +z up the flower. Positions and normals in hundredths.
export const position = [${pos}];
export const normal = [${nor}];
export const index = [${idx}];
`);
console.log(`${tris.length} triangles in the fold, ${seen.length} that can be seen, ${points.size} points`);
