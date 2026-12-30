// The outside of the Sprout's case with a pattern in it. The plain outside is models/case-skin.bin (scripts/make-sprout-skin.mjs). The patterns are the
// engine's own (../src/texture.js). The top keeps its map. The sides have a map that follows the surface over both rounded edges, so nothing is stretched there,
// and each groove goes straight into the surface. The points are on an even grid, and each has its own normal, so light goes over the case with no noise.
import { sideDepthMap, topCutterMesh, topDepthMap } from "../src/texture.js";

const COLS = 760, LOW = 38, HIGH = 42, SOFT = 1.1;          // a point each 0.18 x 0.16 mm; SOFT: blur of the maps, in their cells of 0.1 mm

export function readSkin(data) {
  const [cols, rows, middle] = new Uint32Array(data, 0, 3), [around, z, low, high] = new Float32Array(data, 12, 4);
  return { cols, rows, middle, around, z, low, high, at: new Float32Array(data, 28, cols * rows * 3) };
}
/** a soft copy of a map, so that the edge of a groove has no steps */
function soften(h, nx, ny) {
  const w = [-3, -2, -1, 0, 1, 2, 3].map((k) => Math.exp(-k * k / (2 * SOFT * SOFT))), sum = w.reduce((a, b) => a + b), t = new Float64Array(h.length), out = new Float64Array(h.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let a = 0; for (let k = -3; k <= 3; k++) a += w[k + 3] * h[j * nx + Math.min(nx - 1, Math.max(0, i + k))]; t[j * nx + i] = a / sum; }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let a = 0; for (let k = -3; k <= 3; k++) a += w[k + 3] * t[Math.min(ny - 1, Math.max(0, j + k)) * nx + i]; out[j * nx + i] = a / sum; }
  return out;
}
/** Catmull-Rom: a smooth line through four points */
const curve = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** the plain outside on the fine grid: { rows, P, N, v }. P and N: place and normal of each point, column by column; v: how high it is in the map of the sides */
export function fineSkin(skin) {
  const { cols, rows, middle, at } = skin, R = LOW + HIGH + 1, P = new Float64Array(COLS * R * 3), N = new Float64Array(COLS * R * 3), v = new Float64Array(R), get = (c, r, k) => at[(((c + cols) % cols) * rows + r) * 3 + k];
  const row = (r) => (r <= LOW ? (r / LOW) * middle : middle + ((r - LOW) / HIGH) * (rows - 1 - middle));
  for (let r = 0; r < R; r++) v[r] = r <= LOW ? skin.z - skin.low * (1 - r / LOW) : skin.z + (skin.high * (r - LOW)) / HIGH;
  const tall = new Float64Array(cols * R);
  for (let k = 0; k < 3; k++) {
    for (let c = 0; c < cols; c++) for (let r = 0; r < R; r++) {
      const y = Math.min(row(r), rows - 1 - 1e-9), j = Math.floor(y), first = j === 0 ? 2 * get(c, 0, k) - get(c, 1, k) : get(c, j - 1, k), last = j + 2 > rows - 1 ? 2 * get(c, rows - 1, k) - get(c, rows - 2, k) : get(c, j + 2, k);
      tall[c * R + r] = curve(first, get(c, j, k), get(c, j + 1, k), last, y - j);
    }
    for (let i = 0; i < COLS; i++) {
      const x = (i * cols) / COLS, c = Math.floor(x), q = (n, r) => tall[((n + cols) % cols) * R + r];
      for (let r = 0; r < R; r++) P[(i * R + r) * 3 + k] = curve(q(c - 1, r), q(c, r), q(c + 1, r), q(c + 2, r), x - c);
    }
  }
  normals(P, R, N);
  return { rows: R, P, N, v };
}
/** The normal at each point of the grid, facing out. Returns 1 when the columns go round clockwise, seen from above, and -1 when they do not. */
function normals(P, R, N) {
  const at = (i, r, k) => P[(((i + COLS) % COLS) * R + r) * 3 + k];
  const first = Math.sign((at(1, LOW, 0) - at(0, LOW, 0)) * at(0, LOW, 1) - (at(1, LOW, 1) - at(0, LOW, 1)) * at(0, LOW, 0)) || 1;
  for (let i = 0; i < COLS; i++) for (let r = 0; r < R; r++) {
    const up = Math.min(R - 1, r + 1), down = Math.max(0, r - 1), a = [0, 1, 2].map((k) => at(i + 1, r, k) - at(i - 1, r, k)), b = [0, 1, 2].map((k) => at(i, up, k) - at(i, down, k));
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = -first * (Math.hypot(...n) || 1);
    for (let k = 0; k < 3; k++) N[(i * R + r) * 3 + k] = n[k] / l;
  }
  return first;
}

/** the two maps of a seed */
export function caseMaps(manifest, skin, seed, pattern) {
  const top = topDepthMap(manifest, seed, pattern), side = sideDepthMap({ ...manifest, side: { ...manifest.side, ZMIN: skin.z - skin.low, ZMAX: skin.z + skin.high } }, seed, top.pattern);
  for (const m of [top, side]) m.h = soften(m.h, m.grid.nx, m.grid.ny);
  return { top, side };
}
/** The closed outside with the pattern of the sides in it, as { vertProperties, triVerts } with 6 numbers for each point: its place and its normal. */
export function sideSkin(fine, side, around, depth) {
  const { rows: R, P, N, v } = fine, D = new Float64Array(P.length), M = new Float64Array(P.length), { grid: G, h } = side, res = G.gx[1] - G.gx[0];
  for (let i = 0; i < COLS; i++) {
    const x = Math.min(((i / COLS) * around) / res, G.nx - 1.001), a = Math.floor(x), t = x - a;
    for (let r = 0; r < R; r++) {
      const y = Math.min(Math.max((v[r] - G.gy[0]) / res, 0), G.ny - 1.001), b = Math.floor(y), u = y - b, k = b * G.nx + a, at = (i * R + r) * 3;
      const deep = depth * (1 - ((h[k] * (1 - t) + h[k + 1] * t) * (1 - u) + (h[k + G.nx] * (1 - t) + h[k + G.nx + 1] * t) * u));
      for (let q = 0; q < 3; q++) D[at + q] = P[at + q] - N[at + q] * (r && r < R - 1 ? deep : 0);
    }
  }
  const way = normals(D, R, M), n = COLS * R, out = new Float32Array((n + 2) * 6), tri = [];
  const put = (i, p, q) => { out.set(p, i * 6); out.set(q, i * 6 + 3); }, face = (a, b, c) => tri.push(a, way > 0 ? b : c, way > 0 ? c : b);
  for (let i = 0; i < n; i++) put(i, D.subarray(i * 3, i * 3 + 3), M.subarray(i * 3, i * 3 + 3));
  for (let i = 0; i < COLS; i++) {
    const j = (i + 1) % COLS;
    for (let r = 0; r < R - 1; r++) { const a = i * R + r, b = j * R + r; if ((i + r) & 1) { face(a, a + 1, b); face(b, a + 1, b + 1); } else { face(a, a + 1, b + 1); face(a, b + 1, b); } }
  }
  // the flat top and the flat bottom
  for (const [middle, r, up] of [[n, 0, -1], [n + 1, R - 1, 1]]) {
    put(middle, [0, 0, D[r * 3 + 2]], [0, 0, up]);
    for (let i = 0; i < COLS; i++) { const a = i * R + r, b = ((i + 1) % COLS) * R + r; if (up > 0) face(a, middle, b); else face(a, b, middle); }
  }
  return { vertProperties: out, triVerts: Uint32Array.from(tri) };
}
/** what is cut out of the flat top, in the same form; the normals are those of the grooves it leaves */
export function topCut(top) {
  const { positions: p, indices } = topCutterMesh(top), { nx, ny } = top.grid, res = top.grid.gx[1] - top.grid.gx[0], out = new Float32Array((p.length / 3) * 6);
  for (let i = 0; i < p.length / 3; i++) {
    out.set(p.subarray(i * 3, i * 3 + 3), i * 6);
    if (i >= nx * ny) { out[i * 6 + 5] = 1; continue; }
    const x = i % nx, y = Math.floor(i / nx), z = (a, b) => p[(Math.min(ny - 1, Math.max(0, b)) * nx + Math.min(nx - 1, Math.max(0, a))) * 3 + 2];
    const dx = (z(x - 1, y) - z(x + 1, y)) / (2 * res), dy = (z(x, y - 1) - z(x, y + 1)) / (2 * res), l = Math.hypot(dx, dy, 1);
    out.set([dx / l, dy / l, 1 / l], i * 6 + 3);
  }
  return { vertProperties: out, triVerts: indices };
}
