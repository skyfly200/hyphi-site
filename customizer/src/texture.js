// Seeded top/side depth maps, side displacement and the top cutter mesh (mirrors python/smartsprout_texgen_v2.py).
import { DOMAIN_SIDE, DOMAIN_TOP, Rng, seedDigest, toHex } from "./seed.js";
import { Grid, PATTERN_FUNCS, TAU, arange, convexSd, ss } from "./patterns.js";

// patterns offered by "auto" (reaction is slow and kept as an explicit choice only)
export const AUTO_PATTERNS = ["voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"];
export const ALL_PATTERNS = Object.keys(PATTERN_FUNCS);

export function pickPattern(digest, pattern = "auto") {
  if (pattern && pattern !== "auto") {
    if (!PATTERN_FUNCS[pattern]) throw new Error(`unknown pattern ${pattern}`);
    return pattern;
  }
  return AUTO_PATTERNS[digest[0] % AUTO_PATTERNS.length];
}

function finish(h, fade) {
  for (let k = 0; k < h.length; k++) {
    let v = 1 - (1 - h[k]) * fade[k];
    v = v > 0.96 ? 1 : v / 0.96;
    h[k] = v;
  }
  return h;
}

// ---------------------------------------------------------------- top
export function topDepthMap(manifest, seed, pattern = "auto", overrides = {}) {
  const P = { ...manifest.top.P };
  const prm = {};
  for (const [k, v] of Object.entries(overrides)) (k in P ? P : prm)[k] = v;
  const digest = seedDigest(seed, DOMAIN_TOP);
  const rng = new Rng(digest);
  const pat = pickPattern(digest, pattern);
  const hull = manifest.top.hull;
  const bounds = manifest.top.bounds;
  const keepouts = manifest.top.keepouts;
  const G = new Grid(arange(bounds[0] - 0.3, bounds[2] + 0.3 + 1e-9, P.RES), arange(bounds[1] - 0.3, bounds[3] + 0.3 + 1e-9, P.RES));
  const hullSd = convexSd(hull);
  const fade = new Float64Array(G.n);
  const M = new Uint8Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const x = G.X[k];
    const y = G.Y[k];
    let f = ss(0, P.FADE, hullSd(x, y) - P.EDGE_INSET);
    for (const [cx, cy, r] of keepouts) f = f * ss(0, P.FADE, Math.hypot(x - cx, y - cy) - r - P.KEEPOUT);
    fade[k] = f;
    M[k] = f > 0 ? 1 : 0;
  }
  const regionSd = (x, y) => hullSd(x, y) - P.EDGE_INSET;
  const ctx = {
    res: manifest.top.P.RES,
    free(x, y, margin = 0.3) {
      if (regionSd(x, y) < margin) return false;
      for (const [cx, cy, r] of keepouts) if (Math.hypot(x - cx, y - cy) < r + P.KEEPOUT + margin * 0.5) return false;
      return true;
    },
    roots(rng_, nMain, nExtra) {
      const out = [];
      for (const [[cx, cy, r], n] of [[keepouts[1], nMain], [keepouts[0], nExtra]]) {   // stem first, then button
        const r0 = r + P.KEEPOUT + 0.2;
        const phase = rng_.uniform(0, TAU);
        for (let k = 0; k < n; k++) {
          const a = phase + (TAU * k) / n + rng_.uniform(-0.25, 0.25);
          out.push([cx + r0 * Math.cos(a), cy + r0 * Math.sin(a), a]);
        }
      }
      return out;
    },
  };
  const h = finish(PATTERN_FUNCS[pat](rng, G, M, bounds, prm, ctx), fade);
  return { grid: G, h, pattern: pat, digest: toHex(digest), params: prm, P };
}

// ---------------------------------------------------------------- sides
export function sideDepthMap(manifest, seed, pattern) {
  const S = manifest.side.SIDE;
  const { ZMIN, ZMAX, PER, sMinusX } = manifest.side;
  const digest = seedDigest(seed, DOMAIN_SIDE);
  const rng = new Rng(digest);
  const prm = { min_w: 0.16, tip_w: 0.16 };
  const G = new Grid(arange(0, PER + 1e-9, S.RES), arange(ZMIN, ZMAX + 1e-9, S.RES));
  const rects = [[[sMinusX - 1.6, sMinusX + 1.6], [-0.1, 2.4]], [[sMinusX - 3.6, sMinusX + 3.6], [ZMIN - 1, -2.6]]];
  const U = S.USB_HALF;
  const rectSd = (x, y, [[a, b], [c, d]]) => Math.max(Math.max(a - x, x - b), Math.max(c - y, y - d));
  const regionSd = (x, y) => {
    const sd = Math.min(y - (ZMIN + S.EDGE), ZMAX - S.EDGE - y);
    return Math.min(sd, Math.min(x - U, PER - U - x));
  };
  const fade = new Float64Array(G.n);
  const M = new Uint8Array(G.n);
  for (let k = 0; k < G.n; k++) {
    let f = ss(0, S.FADE, regionSd(G.X[k], G.Y[k]));
    for (const r of rects) f = f * ss(0, S.FADE, rectSd(G.X[k], G.Y[k], r));
    fade[k] = f;
    M[k] = f > 0 ? 1 : 0;
  }
  const free = (x, y, margin = 0.3) => {
    if (regionSd(x, y) < margin) return false;
    return rects.every((r) => rectSd(x, y, r) > margin);
  };
  const ctx = {
    res: manifest.top.P.RES,
    free,
    roots(rng_, nMain, nExtra) {
      const out = [];
      const span = PER - 2 * U;
      for (let k = 0; k < nMain; k++) {             // from the bottom rim, growing up
        const s = U + (span * (k + rng_.uniform(0.2, 0.8))) / nMain;
        out.push([s, ZMIN + S.EDGE + 0.4, Math.PI / 2 + rng_.uniform(-0.5, 0.5)]);
      }
      for (let k = 0; k < nExtra; k++) {            // from the top rim, growing down
        const s = U + (span * (k + rng_.uniform(0.2, 0.8))) / nExtra;
        out.push([s, ZMAX - S.EDGE - 0.4, -Math.PI / 2 + rng_.uniform(-0.5, 0.5)]);
      }
      return out.filter((r) => free(r[0], r[1], 0.1));
    },
  };
  const h = finish(PATTERN_FUNCS[pattern](rng, G, M, [0, ZMIN, PER, ZMAX], prm, ctx), fade);
  return { grid: G, h, digest: toHex(digest), params: prm };
}

const FLAT = 0.98;

// |horizontal component| of each vertex's area-weighted normal over the non-flat faces: 1 on vertical walls
export function verticality(positions, indices) {
  const nv = positions.length / 3;
  const acc = new Float64Array(nv * 3);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.abs(nz) > FLAT * Math.hypot(nx, ny, nz)) continue;   // flat caps (seam, bottom, top) do not count
    for (const p of [a, b, c]) {
      acc[p] += nx;
      acc[p + 1] += ny;
      acc[p + 2] += nz;
    }
  }
  const out = new Float64Array(nv);
  for (let v = 0; v < nv; v++) {
    const L = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]);
    out[v] = L > 0 ? Math.hypot(acc[v * 3], acc[v * 3 + 1]) / L : 0;
  }
  return out;
}

// SIDE_SLOPE: grooves keep full depth where the wall is within ~40 degrees of vertical and fade out
// where it curves under (bottom bulge) or over (top edge), so horizontal push-in cannot fold the skin.
export const SIDE_SLOPE = [0.45, 0.8];

/** Groove depth per vertex: min(DEPTH * (1 - h), cap) * slope weight. */
export function sideDepths(mesh, sideMap, depth, vert = null) {
  const { positions, side } = mesh;
  const G = sideMap.grid;
  const h = sideMap.h;
  const res = G.gx[1] - G.gx[0];
  const nv = positions.length / 3;
  const d = new Float64Array(nv);
  for (let v = 0; v < nv; v++) {
    const s = side[v * 5];
    const z = side[v * 5 + 1];
    const cap = side[v * 5 + 4];
    const fi = Math.min(Math.max(s / res, 0), G.nx - 1.001);
    const fj = Math.min(Math.max((z - G.gy[0]) / res, 0), G.ny - 1.001);
    const i0 = Math.floor(fi);
    const j0 = Math.floor(fj);
    const a = fi - i0;
    const b = fj - j0;
    const r0 = j0 * G.nx;
    const r1 = (j0 + 1) * G.nx;
    const hv = (h[r0 + i0] * (1 - a) + h[r0 + i0 + 1] * a) * (1 - b) + (h[r1 + i0] * (1 - a) + h[r1 + i0 + 1] * a) * b;
    d[v] = Math.min(depth * (1 - hv), cap) * (vert ? ss(SIDE_SLOPE[0], SIDE_SLOPE[1], vert[v]) : 1);
  }
  return d;
}

export function applyDepths(mesh, d, out = new Float64Array(mesh.positions.length)) {
  const { positions, side } = mesh;
  for (let v = 0; v < d.length; v++) {
    out[v * 3] = positions[v * 3] - side[v * 5 + 2] * d[v];
    out[v * 3 + 1] = positions[v * 3 + 1] - side[v * 5 + 3] * d[v];
    out[v * 3 + 2] = positions[v * 3 + 2];
  }
  return out;
}

/** Halve the displacement on vertices of any non-flat triangle the displacement flips; returns flips left. */
export function relaxFolds(mesh, d, out, passes = 12) {
  const { positions, indices } = mesh;
  let flips = 0;
  for (let pass = 0; pass < passes; pass++) {
    flips = 0;
    for (let t = 0; t < indices.length; t += 3) {
      if (!d[indices[t]] && !d[indices[t + 1]] && !d[indices[t + 2]]) continue;
      if (isFlat(positions, indices, t)) continue;   // in-plane slivers of the flat caps; the union removes them
      if (triDot(positions, out, indices, t) <= 0) {
        flips++;
        d[indices[t]] *= 0.5;
        d[indices[t + 1]] *= 0.5;
        d[indices[t + 2]] *= 0.5;
      }
    }
    if (!flips) break;
    applyDepths(mesh, d, out);
  }
  return flips;
}

/** Pairs (shell vertex, lid vertex) on the shared seam ring: shell top ring vs lid bottom ring, matched by x/y. */
export function seamPairs(shell, lid) {
  let zs = -Infinity, zl = Infinity;
  for (let v = 2; v < shell.positions.length; v += 3) zs = Math.max(zs, shell.positions[v]);
  for (let v = 2; v < lid.positions.length; v += 3) zl = Math.min(zl, lid.positions[v]);
  const key = (P, v) => `${P[v * 3].toFixed(4)},${P[v * 3 + 1].toFixed(4)}`;
  const ring = new Map();
  for (let v = 0; v < lid.positions.length / 3; v++) if (Math.abs(lid.positions[v * 3 + 2] - zl) < 1e-4) ring.set(key(lid.positions, v), v);
  const pairs = [];
  for (let v = 0; v < shell.positions.length / 3; v++) {
    if (Math.abs(shell.positions[v * 3 + 2] - zs) > 1e-4) continue;
    const u = ring.get(key(shell.positions, v));
    if (u !== undefined) pairs.push(v, u);
  }
  return Int32Array.from(pairs);
}

/**
 * Displace the shell and lid side meshes together (mesh-local positions). Seam vertices get the same depth
 * on both meshes (the smaller one), folds are relaxed, and the seam is re-equalised after relaxation.
 */
export function displacePair(shell, lid, sideMap, depth) {
  for (const m of [shell, lid]) if (!m.verticality) m.verticality = verticality(m.positions, m.indices);
  if (!shell.seam) shell.seam = seamPairs(shell, lid);
  const ds = sideDepths(shell, sideMap, depth, shell.verticality);
  const dl = sideDepths(lid, sideMap, depth, lid.verticality);
  const seam = shell.seam;
  const unify = () => {
    for (let k = 0; k < seam.length; k += 2) {
      const m = Math.min(ds[seam[k]], dl[seam[k + 1]]);
      ds[seam[k]] = m;
      dl[seam[k + 1]] = m;
    }
  };
  unify();
  const os = applyDepths(shell, ds);
  const ol = applyDepths(lid, dl);
  let flips = 0;
  for (let round = 0; round < 4; round++) {
    flips = relaxFolds(shell, ds, os) + relaxFolds(lid, dl, ol);
    unify();
    applyDepths(shell, ds, os);
    applyDepths(lid, dl, ol);
    if (!flips) break;
  }
  return { shell: os, lid: ol, flipsLeft: flips, seamVertices: seam.length / 2 };
}

/** Single-mesh displacement (no seam handling); kept for tests and the Python twin comparison. */
export function displaceSides(positions, side, sideMap, depth, indices = null, vert = null) {
  const mesh = { positions, side, indices };
  const d = sideDepths(mesh, sideMap, depth, vert ?? (indices ? verticality(positions, indices) : null));
  const out = applyDepths(mesh, d);
  if (indices) out.flipsLeft = relaxFolds(mesh, d, out);
  return out;
}

function isFlat(P, idx, t) {
  const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return Math.abs(nz) > FLAT * Math.hypot(nx, ny, nz);
}

function triDot(P0, P1, idx, t) {
  const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
  const n = (P) => {
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  const n0 = n(P0);
  const n1 = n(P1);
  return n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2];
}

// closed height-field cutter over the top grid (lid-local), grooves cut DEPTH below the top face
export function topCutterMesh(topMap) {
  const { grid: G, h, P } = topMap;
  const top = P.TOP_Z;
  const { nx, ny } = G;
  const nGrid = nx * ny;
  const border = [];
  for (let i = 0; i < nx; i++) border.push(i);                         // row 0
  for (let j = 1; j < ny; j++) border.push(j * nx + nx - 1);           // last column
  for (let i = nx - 2; i >= 0; i--) border.push((ny - 1) * nx + i);    // last row, backwards
  for (let j = ny - 2; j >= 1; j--) border.push(j * nx);               // first column, upwards
  const nb = border.length;
  const pos = new Float32Array((nGrid + nb + 1) * 3);
  for (let k = 0; k < nGrid; k++) {
    pos[k * 3] = G.X[k];
    pos[k * 3 + 1] = G.Y[k];
    pos[k * 3 + 2] = top + 0.01 - (P.DEPTH + 0.01) * (1 - h[k]);
  }
  let cxs = 0, cys = 0;
  for (let k = 0; k < nb; k++) {
    const g = border[k];
    pos[(nGrid + k) * 3] = G.X[g];
    pos[(nGrid + k) * 3 + 1] = G.Y[g];
    pos[(nGrid + k) * 3 + 2] = top + 0.25;
    cxs += G.X[g];
    cys += G.Y[g];
  }
  const c = nGrid + nb;
  pos[c * 3] = cxs / nb;
  pos[c * 3 + 1] = cys / nb;
  pos[c * 3 + 2] = top + 0.25;
  const tris = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      tris.push(a, e, b, a, d, e);
    }
  }
  for (let k = 0; k < nb; k++) {
    const a = border[k];
    const b = border[(k + 1) % nb];
    const ca = nGrid + k;
    const cb = nGrid + ((k + 1) % nb);
    tris.push(a, b, cb, a, cb, ca);
    tris.push(c, ca, cb);
  }
  const idx = Uint32Array.from(tris);
  orientOutward(pos, idx);
  return { positions: pos, indices: idx };
}

export function signedVolume(pos, idx) {
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1])
      - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c])
      + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return v / 6;
}

function orientOutward(pos, idx) {
  if (signedVolume(pos, idx) < 0) {
    for (let t = 0; t < idx.length; t += 3) {
      const tmp = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = tmp;
    }
  }
}

/**
 * One closed outer mesh from the shell and lid side meshes: both flat seam caps are dropped and the lid's
 * seam ring is welded onto the shell's (they share every vertex). Avoids a coplanar-face union at the seam.
 * shellPos / lidPos: world positions (Float32Array or Float64Array) in the meshes' own vertex order.
 */
export function stitchShellLid(shell, lid, shellPos, lidPos) {
  if (!shell.seam) shell.seam = seamPairs(shell, lid);
  const seam = shell.seam;
  const nS = shell.positions.length / 3;
  const nL = lid.positions.length / 3;
  const onS = new Uint8Array(nS);
  const remap = new Int32Array(nL).fill(-1);
  for (let k = 0; k < seam.length; k += 2) {
    onS[seam[k]] = 1;
    remap[seam[k + 1]] = seam[k];
  }
  let next = nS;
  for (let u = 0; u < nL; u++) if (remap[u] < 0) remap[u] = next++;
  const pos = new Float32Array(next * 3);
  for (let v = 0; v < nS * 3; v++) pos[v] = shellPos[v];
  for (let u = 0; u < nL; u++) {
    if (remap[u] < nS) continue;
    pos[remap[u] * 3] = lidPos[u * 3];
    pos[remap[u] * 3 + 1] = lidPos[u * 3 + 1];
    pos[remap[u] * 3 + 2] = lidPos[u * 3 + 2];
  }
  const tris = [];
  let capS = 0, capL = 0;
  const si = shell.indices;
  for (let t = 0; t < si.length; t += 3) {
    if (onS[si[t]] && onS[si[t + 1]] && onS[si[t + 2]]) { capS++; continue; }
    tris.push(si[t], si[t + 1], si[t + 2]);
  }
  const li = lid.indices;
  for (let t = 0; t < li.length; t += 3) {
    const a = remap[li[t]], b = remap[li[t + 1]], c = remap[li[t + 2]];
    if (a < nS && b < nS && c < nS && onS[a] && onS[b] && onS[c]) { capL++; continue; }
    tris.push(a, b, c);
  }
  return { positions: pos, indices: Uint32Array.from(tris), capTriangles: [capS, capL], seamVertices: seam.length / 2 };
}
