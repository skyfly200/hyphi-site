// Makes customizer/smart-sprout/models/case-skin.bin: the plain outside of the Sprout's case, for customizer/smart-sprout/skin.js to press a pattern into.
//   node scripts/make-sprout-skin.mjs
// The sides in customizer/assets/v4.2 are not plain. They were made smooth from a case that had a pattern, and its grooves are still in them as dents of up
// to 0.28 mm. Each new pattern came on top of those dents, so the sides looked noisy. This script fills the dents and keeps the outline.
// File: 3 x uint32 (columns, rows, number of the row in the middle), 4 x float32 (length round the case, z of that row, length below and above it), then float32 x y z for
// each row of each column. Columns go round the case, and the last one is next to the first. Rows go from the bottom to the top. Units mm, z up.
import { writeFileSync } from "node:fs";
import { loadAssetsNode } from "../customizer/src/assets-node.js";

const { manifest, shellBase, lidBase } = await loadAssetsNode(new URL("../customizer/assets/v4.2/", import.meta.url));
const { PER, ZMIN, ZMAX } = manifest.side, COLS = 232, LOW = 26, HIGH = 26, MIDDLE = 1.4, FINE = 1160, step = PER / FINE;

// the rings of points in the two meshes, each sampled at the same places round the case
const rings = new Map();
for (const { positions: p, side } of [shellBase, lidBase]) for (let i = 0; i < p.length / 3; i++) {
  const z = p[i * 3 + 2].toFixed(3);
  if (!rings.has(z)) rings.set(z, []);
  rings.get(z).push([side[i * 5], p[i * 3], p[i * 3 + 1]]);
}
const zs = [...rings.keys()].map(Number).sort((a, b) => a - b);
const sampled = zs.map((z) => {
  const ring = rings.get(z.toFixed(3)).sort((a, b) => a[0] - b[0]), out = [];
  for (let i = 0, j = 0; i < FINE; i++) {
    const s = i * step;
    while (j < ring.length - 1 && ring[j + 1][0] <= s) j++;
    const a = ring[j], b = ring[j + 1] ?? [ring[0][0] + PER, ring[0][1], ring[0][2]], t = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0] || 1)));
    out.push([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
});
const round = (i) => ((i % FINE) + FINE) % FINE;
/** a list of numbers round the case, made smooth: sigma in mm */
function smooth(line, sigma) {
  const w = [], r = Math.ceil((3 * sigma) / step);
  for (let k = -r; k <= r; k++) w.push(Math.exp(-((k * step) ** 2) / (2 * sigma * sigma)));
  const sum = w.reduce((a, b) => a + b);
  return line.map((_, i) => w.reduce((a, v, k) => a + v * line[round(i + k - r)], 0) / sum);
}
const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
const wide = (line, r, pick) => line.map((_, i) => { let m = line[i]; for (let k = -r; k <= r; k++) m = pick(m, line[round(i + k)]); return m; });

// the outline, and how far each ring is outside it
const upright = zs.map((z, j) => (z > -2.5 && z < 5.3 ? j : -1)).filter((j) => j >= 0);
const outline = [0, 1].map((k) => smooth(Array.from({ length: FINE }, (_, i) => median(upright.map((j) => sampled[j][i][k]))), 0.8));
const out = Array.from({ length: FINE }, (_, i) => { const x = outline[0][round(i + 1)] - outline[0][round(i - 1)], y = outline[1][round(i + 1)] - outline[1][round(i - 1)], l = Math.hypot(x, y); return [y / l, -x / l]; });
if (out.reduce((a, n, i) => a + n[0] * outline[0][i] + n[1] * outline[1][i], 0) < 0) for (const n of out) { n[0] *= -1; n[1] *= -1; }
const reach = Math.round(4 / step);
let off = sampled.map((ring) => {
  const d = ring.map(([x, y], i) => (x - outline[0][i]) * out[i][0] + (y - outline[1][i]) * out[i][1]);
  return smooth(wide(wide(d, reach, Math.max), reach, Math.min), 2.2);           // fills each dent narrower than 8 mm
});
// the sides stand upright, so between the two rounded edges each place has one distance for all heights; the edges go over into it
const level = smooth(Array.from({ length: FINE }, (_, i) => upright.map((j) => off[j][i]).sort((a, b) => a - b)[Math.floor(upright.length * 0.85)]), 2.2);
off = off.map((line, j) => (upright.includes(j) ? level : line.map((v, i) => Math.min(v, level[i]))));
off = off.map((line, j) => line.map((_, i) => { const n = Math.min(5, j, off.length - 1 - j); let a = 0, b = 0; for (let k = -n; k <= n; k++) { const w = Math.exp(-k * k / 6); a += w * off[j + k][i]; b += w; } return a / b; }));

// each column again, with its rows at even distances along the surface
const mid = zs.findIndex((z) => z >= MIDDLE), xyz = new Float32Array(COLS * (LOW + HIGH + 1) * 3);
const lengths = [[], []];
for (let c = 0; c < COLS; c++) {
  const i = (c * FINE) / COLS, at = zs.map((z, j) => [off[j][i], z]);
  at.splice(mid, 0, [off[mid][i], MIDDLE]);
  for (const [half, line, n] of [[0, at.slice(0, mid + 1).reverse(), LOW], [1, at.slice(mid), HIGH]]) {
    const far = [0]; for (let k = 1; k < line.length; k++) far.push(far[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
    lengths[half].push(far.at(-1));
    for (let r = 0, k = 1; r <= n; r++) {
      const s = (far.at(-1) * r) / n;
      while (k < far.length - 1 && far[k] < s) k++;
      const t = (s - far[k - 1]) / (far[k] - far[k - 1] || 1), d = line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, z = line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t;
      xyz.set([outline[0][i] + out[i][0] * d, outline[1][i] + out[i][1] * d, z], (c * (LOW + HIGH + 1) + (half ? LOW + r : LOW - r)) * 3);
    }
  }
}
const [low, high] = lengths.map((l) => median(l));
writeFileSync(new URL("../customizer/smart-sprout/models/case-skin.bin", import.meta.url), Buffer.concat([Uint32Array.of(COLS, LOW + HIGH + 1, LOW), Float32Array.of(PER, MIDDLE, low, high), xyz].map((a) => Buffer.from(a.buffer))));
console.log(`case-skin.bin: ${COLS} x ${LOW + HIGH + 1}, from ${low.toFixed(2)} mm below to ${high.toFixed(2)} mm above; z ${ZMIN} to ${ZMAX}`, lengths.map((l) => [Math.min(...l).toFixed(2), Math.max(...l).toFixed(2)].join(" to ")));
