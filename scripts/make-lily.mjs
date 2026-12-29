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

// ---------------------------------------------------------------- smooth bends
// In the export, the petals bend like a pipe: flat, then all at once an even curve, then flat. Gloss shows a line where the curve starts. Here a
// petal is one curve that starts softly. And where the square body gets rounder, the export has few corners, so more are put in, on the exact shape.
// This follows web2.py of the lily model: a petal is a sheet that bends in one direction only, then the body is rounded (warp), then each
// side of the sheet stands HALF from its middle.
const HALF = 0.15, ROUND = 5;                               // mm; the exponent of the rounding
const swell = (x, y) => { const m = Math.max(Math.abs(x), Math.abs(y)); return m < 1e-9 ? 1 : m / (Math.abs(x) ** ROUND + Math.abs(y) ** ROUND) ** (1 / ROUND); };
const warp = ([x, y, z]) => { const g = swell(x, y); return [x * g, y * g, z]; };
const unwarp = ([x, y, z]) => { const g = swell(x, y); return [x / g, y / g, z]; };      // the swell depends on the direction only
/** the slopes of the warp at a place, by columns */
const slopes = (p) => [0, 1, 2].map((k) => { const e = 1e-4, a = [...p], b = [...p]; a[k] += e; b[k] -= e; return sub(warp(a), warp(b)).map((v) => v / (2 * e)); });
const warpNormal = (p, n) => { const [a, b, c] = slopes(p), det = dot(a, cross(b, c)); return unit([0, 1, 2].map((k) => (n[0] * cross(b, c)[k] + n[1] * cross(c, a)[k] + n[2] * cross(a, b)[k]) / det)); };
const unwarpNormal = (p, n) => unit(slopes(p).map((c) => dot(c, n)));

// the middle of a petal from the side: how far out and how high, for each distance s along the sheet from the closed point. Angles from the axis.
const RAD = Math.PI / 180, RIM = 47.77, STEP = 0.01, COUNT = 7072;
const bends = [[RIM, 2.5, 38.5], ...Array.from({ length: 8 }, (_, k) => [RIM + 10.227 + 1.589 * k, 0.7945, 12.5])];   // [where, half its width, degrees]
// Skyler, Dec 28: one continuous curve. The export bends 38.5 degrees at the rim, is nearly flat for 7 mm, then bends 100 degrees more. Here the same
// 138.5 degrees start at FROM, grow over GROW mm, and then go on evenly to the tip.
const FROM = 44.3, GROW = 9, TIP = 70.71, LAST = 150;
const oneCurve = (s) => { const x = Math.max(0, s - FROM), rate = (LAST - 11.5) / (TIP - FROM - GROW / 2), g = Math.min(1, x / GROW); return 11.5 + rate * (GROW * (g ** 3 - g ** 4 / 2) + Math.max(0, x - GROW)); };
const speedAt = (s) => { for (const [at, half, by] of bends) if (Math.abs(s - at) < half) { const u = (s - at + half) / (2 * half); return Math.hypot(1 - u + u * Math.cos(by * RAD), u * Math.sin(by * RAD)); } return 1; };
const inBend = (s) => { let a = 11.5; for (const [at, half, by] of bends) { if (s >= at + half) { a += by; continue; } if (s > at - half) { const u = (s - at + half) / (2 * half); return a + Math.atan2(u * Math.sin(by * RAD), 1 - u + u * Math.cos(by * RAD)) / RAD; } } return a; };
function profile(angle, speed) {
  const at = [[0, 0, angle(0)]];
  for (let i = 1; i <= COUNT; i++) { const s = (i - 0.5) * STEP, a = angle(s) * RAD, v = speed(s) * STEP, [u, z] = at[i - 1]; at.push([u + Math.sin(a) * v, z + Math.cos(a) * v, angle(i * STEP)]); }
  return at;
}
const sharp = profile(inBend, speedAt), eased = profile(oneCurve, () => 1);
const along = (line, s) => { const x = Math.min(COUNT - 1e-6, Math.max(0, s / STEP)), i = Math.floor(x), f = x - i; return line[i].map((v, k) => v + (line[i + 1][k] - v) * f); };
/** where a corner is on a petal: which one, s along it, t across it, h out of its middle, and the angle of its normal against the sheet; or null */
// near a corner of the body both of its sides can fit: the one that faces the same way counts
const onPetal = (p, n) => [0, 1].map((k) => onSide(p, n, k)).filter(Boolean).sort((a, b) => Math.abs(b.n[0]) - Math.abs(a.n[0]))[0] ?? null;
function onSide(p, n, k) {
  const side = Math.sign(p[k]) || 1, u = p[k] * side, z = p[2];
  let best = 1e9, s = 0;
  for (let i = 0; i < COUNT; i++) { const d = (sharp[i][0] - u) ** 2 + (sharp[i][1] - z) ** 2; if (d < best) { best = d; s = i; } }
  const [cu, cz, a] = sharp[s], ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), h = (u - cu) * ca - (z - cz) * sa, ds = (u - cu) * sa + (z - cz) * ca;
  if (Math.abs(h) > 0.6) return null;
  const nu = n[k] * side, nh = nu * ca - n[2] * sa, ns = nu * sa + n[2] * ca, nt = n[1 - k];
  return Math.abs(nh) > 0.8 ? { k, side, s: s * STEP + ds, t: p[1 - k], h, n: [nh, ns, nt] } : null;
}
function fromPetal({ k, side, s, t, h, n }) {
  const [u, z, a] = along(eased, s), ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), p = [0, 0, 0], q = [0, 0, 0];
  p[k] = side * (u + h * ca); p[1 - k] = t; p[2] = z - h * sa;
  q[k] = side * (n[0] * ca + n[1] * sa); q[1 - k] = n[2]; q[2] = -n[0] * sa + n[1] * ca;
  return [p, unit(q)];
}
/** a corner of the finished flower from its place on the unrounded one */
function corner(c) { const [p, n] = c.petal ? fromPetal(c.petal) : [c.flat, c.n0], w = warp(p), n1 = warpNormal(p, n); return Object.assign(c, { p: w.map((x, k) => x + HALF * n1[k]), n: n1 }); }
// The export has corners that should be one but are up to 0.03 mm apart: tiny cracks that would sparkle. One place for each such group.
function welder(size = 0.03) {
  const cells = new Map(), cell = (p) => p.map((x) => Math.floor(x / size));
  return (p) => {
    const k = cell(p);
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const q of cells.get(`${k[0] + x},${k[1] + y},${k[2] + z}`) ?? []) if (Math.hypot(...sub(p, q)) < size) return q;
    const name = k.join();
    if (!cells.has(name)) cells.set(name, []);
    cells.get(name).push(p);
    return p;
  };
}
const oneBefore = welder();
let moved = 0;
const smooth = seen.map(([t, ns, sheet]) => t.map(oneBefore).map((p, k) => {
  const flat = unwarp(p.map((x, j) => x - HALF * ns[k][j])), n0 = unwarpNormal(flat, ns[k]), c = corner({ flat, n0, petal: onPetal(flat, n0), uv: sheet[k], was: p });
  moved = Math.max(moved, Math.hypot(...sub(c.p, p)));
  return c;
}));
const mean = (a, b) => a.map((x, k) => (x + b[k]) / 2), apart = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) / RAD;
/** the point at f of the way from one corner to another */
function part(a, b, f) {
  const mix = (x, y) => x.map((v, k) => v + (y[k] - v) * f), one = (x, y) => x + (y - x) * f, both = a.petal && b.petal && a.petal.k === b.petal.k && a.petal.side === b.petal.side;
  return corner({ flat: mix(a.flat, b.flat), n0: unit(mix(a.n0, b.n0)), uv: mix(a.uv, b.uv), was: mix(a.was, b.was),
    petal: both ? { ...a.petal, s: one(a.petal.s, b.petal.s), t: one(a.petal.t, b.petal.t), h: one(a.petal.h, b.petal.h), n: unit(mix(a.petal.n, b.petal.n)) } : null });
}
// Some corners of the export lie halfway along another triangle's edge. Bent, that would open a crack, so that triangle gets a corner there too.
const CELL = 2, cells = new Map(), cell = (p) => p.map((x) => Math.floor(x / CELL));
for (const c of new Map(smooth.flat().map((c) => [c.was.map((x) => Math.round(x * 100)).join(), c])).values()) { const k = cell(c.was).join(); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c.was); }
function onEdge(a, b) {
  const d = sub(b.was, a.was), l = dot(d, d), lo = cell(a.was.map((x, k) => Math.min(x, b.was[k]) - 0.03)), hi = cell(a.was.map((x, k) => Math.max(x, b.was[k]) + 0.03));
  let best = null, far = 1;
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (const p of cells.get(`${x},${y},${z}`) ?? []) {
    const q = sub(p, a.was), f = dot(q, d) / l;
    if (f * Math.sqrt(l) > 0.03 && (1 - f) * Math.sqrt(l) > 0.03 && Math.hypot(...q.map((v, k) => v - f * d[k])) < 0.03 && Math.abs(f - 0.5) < far) { best = f; far = Math.abs(f - 0.5); }
  }
  return best;
}
function close(tri, deep = 0) {
  if (deep < 12) for (let k = 0; k < 3; k++) {
    const [a, b, c] = [tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]], f = onEdge(a, b);
    if (f !== null) { const m = part(a, b, f); return [...close([a, m, c], deep + 1), ...close([m, b, c], deep + 1)]; }
  }
  return [tri];
}
/** true when light sees no line along this edge: the drawn direction stays within a small angle of the exact one. The open petals show it most */
const even = (a, b) => [0.25, 0.5, 0.75].every((f) => apart(part(a, b, f).n, unit(a.n.map((x, k) => x + (b.n[k] - x) * f))) < (Math.max(a.p[2], b.p[2]) > 44 ? 0.4 : 1.2));
/** the point between two corners, when the straight edge between them is too coarse; it depends on the edge only, so both sides of it agree */
const between = new Map(), name = (c) => [...c.p, ...c.n].map((x) => Math.round(x * 500)).join();
function middle(a, b) {
  const [x, y] = [name(a), name(b)], key = x < y ? `${x}|${y}` : `${y}|${x}`;
  if (between.has(key)) return between.get(key);
  let m = null;
  if (dot(a.n, b.n) > 0.5 && Math.hypot(...sub(a.p, b.p)) > 1.5) {
    m = part(a, b, 0.5);
    if (apart(a.n, b.n) < 16 && even(a, b) && Math.hypot(...sub(m.p, mean(a.p, b.p))) < 0.06) m = null;
  }
  between.set(key, m);
  return m;
}
let fine = smooth.flatMap((t) => close(t));
for (let round = 0; round < 6; round++) fine = fine.flatMap(([a, b, c]) => {
  const ab = middle(a, b), bc = middle(b, c), ca = middle(c, a), cuts = [ab, bc, ca].filter(Boolean).length;
  if (!cuts) return [[a, b, c]];
  if (cuts === 3) return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  const [p, q, r, pq, qr] = ab && bc ? [a, b, c, ab, bc] : bc && ca ? [b, c, a, bc, ca] : ca && ab ? [c, a, b, ca, ab] : [];
  if (cuts === 2) return [[pq, q, qr], [p, pq, qr], [p, qr, r]];
  return ab ? [[a, ab, c], [ab, b, c]] : bc ? [[b, bc, a], [bc, c, a]] : [[c, ca, b], [ca, a, b]];
});

// ---------------------------------------------------------------- write it small: corners that agree are shared
const oneAfter = welder();
for (const c of new Set(fine.flat())) c.p = oneAfter(c.p);
fine = fine.filter(([a, b, c]) => a.p !== b.p && b.p !== c.p && c.p !== a.p);

const points = new Map(), pos = [], nor = [], uv = [], idx = [], all = fine.flatMap((t) => t.map((c) => c.p)), span = (k) => Math.max(...all.map((p) => p[k])) - Math.min(...all.map((p) => p[k]));
// a normal in two numbers: the sphere folded out to a square
const square = ([x, y, z]) => { const l = Math.abs(x) + Math.abs(y) + Math.abs(z), a = x / l, b = y / l; return z >= 0 ? [a, b] : [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)]; };
for (const f of fine) {
  const t = f.map((c) => c.p), ns = f.map((c) => c.n), sheet = f.map((c) => c.uv);
  const flat = cross(sub(t[1], t[0]), sub(t[2], t[0])), order = dot(flat, ns[0]) + dot(flat, ns[1]) + dot(flat, ns[2]) < 0 ? [0, 2, 1] : [0, 1, 2];
  for (const k of order) {
    const id = [...t[k].map((x) => Math.round(x * 200)), ...square(ns[k]).map((x) => Math.round(x * 32767)), ...sheet[k].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 10000))], key = id.join();
    if (!points.has(key)) { points.set(key, points.size); pos.push(...id.slice(0, 3)); nor.push(...id.slice(3, 5)); uv.push(...id.slice(5)); }
    idx.push(points.get(key));
  }
}
if (points.size > 65535) throw new Error('too many points for a phone');
const pack = (A, v) => JSON.stringify(Buffer.from(A.from(v).buffer).toString('base64'));
writeFileSync(out, `// Made by scripts/make-lily.mjs from ${basename(from)}. Do not edit by hand.
// 100 mm sheet, in millimetres; the closed point at the origin, +z up the flower.
export const height = ${Math.max(...all.map((p) => p[2])).toFixed(1)}, across = ${Math.max(span(0), span(1)).toFixed(1)};
export const position = ${pack(Int16Array, pos)};      // 16 bit, 200 to a millimetre
export const normal = ${pack(Int16Array, nor)};      // 16 bit, the sphere folded out to a square
export const sheet = ${pack(Uint16Array, uv)};      // 16 bit, the place on the flat sheet, 100 to a millimetre
export const index = ${pack(Uint16Array, idx)};      // 16 bit
// how far the closed point reaches from the axis, in hundredths: a row for each ${RISE} mm of height, ${TURNS} places around in each
export const outline = { rise: ${RISE}, turns: ${TURNS}, at: ${JSON.stringify(outline)} };
`);
console.log(`${tris.length} triangles in the file, ${seen.length} that can be seen, ${fine.length} with smooth bends, ${points.size} points; moved up to ${moved.toFixed(2)} mm`);
