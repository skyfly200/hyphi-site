// Smart Sprout texture patterns - JS port of case_top_texture_generator.py (pattern section).
// Every function mirrors the numpy reference operation for operation (same evaluation order) so
// python/smartsprout_texgen_v2.py and this file produce the same depth maps for the same seed.
// Grids are row-major Float64Arrays: index = j * nx + i, X[j, i] = gx[i], Y[j, i] = gy[j].
import { roundTo } from "./seed.js";

export const TAU = 2 * Math.PI;

export function ss(e0, e1, x) {
  let t = (x - e0) / (e1 - e0);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

// numpy.arange for floats: length ceil((stop - start) / step), values start + i * delta with
// delta = (start + step) - start (numpy fills from its first two elements)
export function arange(start, stop, step) {
  const n = Math.max(0, Math.ceil((stop - start) / step));
  const out = new Float64Array(n);
  const delta = start + step - start;
  for (let i = 0; i < n; i++) out[i] = start + i * delta;
  return out;
}

export class Grid {
  constructor(gx, gy) {
    this.gx = gx;
    this.gy = gy;
    this.nx = gx.length;
    this.ny = gy.length;
    this.n = this.nx * this.ny;
    this.X = new Float64Array(this.n);
    this.Y = new Float64Array(this.n);
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        this.X[j * this.nx + i] = gx[i];
        this.Y[j * this.nx + i] = gy[j];
      }
    }
  }
}

// >0 inside a CCW convex polygon: distance to the nearest edge line.
// Edge normals are computed once per edge (as numpy does), then reused for every point.
export function convexSd(hull) {
  const edges = [];
  const m = hull.length;
  for (let k = 0; k < m; k++) {
    const [ax, ay] = hull[k];
    const [bx, by] = hull[(k + 1) % m];
    const ex = bx - ax;
    const ey = by - ay;
    const L = Math.hypot(ex, ey);
    if (L < 1e-9) continue;
    edges.push(ax, ay, -ey / L, ex / L);
  }
  const E = Float64Array.from(edges);
  const n = E.length;
  return (x, y) => {
    let d = Infinity;
    for (let k = 0; k < n; k += 4) {
      const v = (x - E[k]) * E[k + 2] + (y - E[k + 1]) * E[k + 3];
      if (v < d) d = v;
    }
    return d;
  };
}

export function signedDistConvex(x, y, hull) {
  return convexSd(hull)(x, y);
}

export function poisson(rng, x0, y0, x1, y1, r) {
  const cell = r / Math.sqrt(2);
  const grid = new Map();
  const key = (p) => Math.trunc((p[0] - x0) / cell) + "," + Math.trunc((p[1] - y0) / cell);
  const ok = (p) => {
    const gx = Math.trunc((p[0] - x0) / cell);
    const gy = Math.trunc((p[1] - y0) / cell);
    for (let i = gx - 2; i < gx + 3; i++) {
      for (let j = gy - 2; j < gy + 3; j++) {
        const q = grid.get(i + "," + j);
        if (q !== undefined) {
          const dx = p[0] - q[0];
          const dy = p[1] - q[1];
          if (dx * dx + dy * dy < r * r) return false;
        }
      }
    }
    return true;
  };
  const first = [rng.uniform(x0, x1), rng.uniform(y0, y1)];
  const pts = [first];
  const active = [first];
  grid.set(key(first), first);
  while (active.length) {
    const i = rng.randrange(active.length);
    const b = active[i];
    let placed = false;
    for (let t = 0; t < 30; t++) {
      const rr = rng.uniform(r, 2 * r);
      const a = rng.uniform(0, TAU);
      const p = [b[0] + rr * Math.cos(a), b[1] + rr * Math.sin(a)];
      if (x0 <= p[0] && p[0] <= x1 && y0 <= p[1] && p[1] <= y1 && ok(p)) {
        pts.push(p);
        active.push(p);
        grid.set(key(p), p);
        placed = true;
        break;
      }
    }
    if (!placed) active.splice(i, 1);
  }
  return pts;
}

// ---------------------------------------------------------------- voronoi / pebbles
export function patVoronoi(rng, G, M, bounds, prm, ctx, wide = false) {
  setDefault(prm, "spacing", roundTo(rng.uniform(1.6, 2.4), 3));
  setDefault(prm, "groove_w", wide ? 0.18 : roundTo(rng.uniform(0.26, 0.34), 3));
  setDefault(prm, "bevel", wide ? roundTo(rng.uniform(0.45, 0.65), 3) : roundTo(rng.uniform(0.16, 0.24), 3));
  const [x0, y0, x1, y1] = bounds;
  const S = poisson(rng, x0 - 4, y0 - 4, x1 + 4, y1 + 4, prm.spacing);
  // bin the sites so each point only scans nearby cells; exact two nearest are still found
  const bin = new SiteBins(S, prm.spacing);
  const h = new Float64Array(G.n).fill(1);
  const e0 = prm.groove_w / 2;
  const e1 = prm.groove_w / 2 + prm.bevel;
  for (let k = 0; k < G.n; k++) {
    if (!M[k]) continue;
    const [d1, d2] = bin.twoNearest(G.X[k], G.Y[k]);
    const e = (Math.sqrt(d2) - Math.sqrt(d1)) / 2;
    h[k] = ss(e0, e1, e);
  }
  return h;
}

class SiteBins {
  constructor(S, spacing) {
    this.S = S;
    this.cell = spacing;
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const [x, y] of S) {
      minx = Math.min(minx, x); miny = Math.min(miny, y);
      maxx = Math.max(maxx, x); maxy = Math.max(maxy, y);
    }
    this.x0 = minx; this.y0 = miny;
    this.cx = Math.floor((maxx - minx) / this.cell) + 1;
    this.cy = Math.floor((maxy - miny) / this.cell) + 1;
    this.bins = Array.from({ length: this.cx * this.cy }, () => []);
    S.forEach((p, idx) => {
      const i = Math.floor((p[0] - minx) / this.cell);
      const j = Math.floor((p[1] - miny) / this.cell);
      this.bins[j * this.cx + i].push(idx);
    });
  }

  twoNearest(x, y) {
    // squared distances computed as numpy does: (px - sx)**2 + (py - sy)**2
    let b1 = Infinity, b2 = Infinity;
    const ci = Math.floor((x - this.x0) / this.cell);
    const cj = Math.floor((y - this.y0) / this.cell);
    for (let ring = 0; ; ring++) {
      for (let j = cj - ring; j <= cj + ring; j++) {
        for (let i = ci - ring; i <= ci + ring; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
          if (i < 0 || j < 0 || i >= this.cx || j >= this.cy) continue;
          for (const idx of this.bins[j * this.cx + i]) {
            const dx = x - this.S[idx][0];
            const dy = y - this.S[idx][1];
            const d = dx * dx + dy * dy;
            if (d < b1) { b2 = b1; b1 = d; } else if (d < b2) { b2 = d; }
          }
        }
      }
      // every site outside this ring is at least ring * cell away (in x or y)
      const reach = ring * this.cell;
      if (b2 < reach * reach) break;
      if (ring > this.cx + this.cy) break;
    }
    return [b1, b2];
  }
}

export function patPebbles(rng, G, M, bounds, prm, ctx) {
  return patVoronoi(rng, G, M, bounds, prm, ctx, true);
}

// ---------------------------------------------------------------- hyphae (space colonisation)
export function patHyphae(rng, G, M, bounds, prm, ctx) {
  setDefault(prm, "attractor_gap", roundTo(rng.uniform(1.0, 1.4), 3));
  setDefault(prm, "influence", roundTo(rng.uniform(3.0, 4.5), 3));
  setDefault(prm, "kill", roundTo(rng.uniform(0.6, 0.85), 3));
  setDefault(prm, "roots", rng.randint(6, 10));
  setDefault(prm, "button_roots", rng.randint(3, 5));
  setDefault(prm, "tip_w", roundTo(rng.uniform(0.11, 0.14), 3));
  setDefault(prm, "root_w", roundTo(rng.uniform(0.26, 0.32), 3));
  setDefault(prm, "jitter", roundTo(rng.uniform(0.15, 0.35), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.16, 0.22), 3));
  const step = 0.3;
  const [x0, y0, x1, y1] = bounds;
  const att = poisson(rng, x0, y0, x1, y1, prm.attractor_gap).filter((q) => ctx.free(q[0], q[1], 0.4));
  const pos = [];
  const parent = [];
  for (const [x, y] of ctx.roots(rng, prm.roots, prm.button_roots)) {
    pos.push([x, y]);
    parent.push(-1);
  }
  const alive = new Uint8Array(att.length).fill(1);
  for (let it = 0; it < 400; it++) {
    if (!alive.some((v) => v)) break;
    const N = pos.slice();
    const A = [];
    for (let k = 0; k < att.length; k++) if (alive[k]) A.push(att[k]);
    const grow = new Map();
    for (let ai = 0; ai < A.length; ai++) {
      let best = Infinity, near = 0;
      for (let ni = 0; ni < N.length; ni++) {
        const dx = A[ai][0] - N[ni][0];
        const dy = A[ai][1] - N[ni][1];
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) { best = d; near = ni; }
      }
      if (!(best < prm.influence)) continue;
      const vx = A[ai][0] - N[near][0];
      const vy = A[ai][1] - N[near][1];
      const nv = Math.sqrt(vx * vx + vy * vy) + 1e-9;
      if (!grow.has(near)) grow.set(near, [0, 0]);
      const g = grow.get(near);
      g[0] += vx / nv;
      g[1] += vy / nv;
    }
    let added = 0;
    for (const [ni, g] of grow) {
      const ng = Math.sqrt(g[0] * g[0] + g[1] * g[1]) + 1e-9;
      const vx = g[0] / ng;
      const vy = g[1] / ng;
      const ang = Math.atan2(vy, vx) + rng.gauss(0, prm.jitter);
      const p = [N[ni][0] + step * Math.cos(ang), N[ni][1] + step * Math.sin(ang)];
      if (ctx.free(p[0], p[1], 0.15)) {
        pos.push(p);
        parent.push(ni);
        added++;
      }
    }
    for (let k = 0; k < att.length; k++) {
      if (!alive[k]) continue;
      let dmin = Infinity;
      for (let ni = 0; ni < pos.length; ni++) {
        const dx = att[k][0] - pos[ni][0];
        const dy = att[k][1] - pos[ni][1];
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < dmin) dmin = d;
      }
      if (dmin < prm.kill) alive[k] = 0;
    }
    if (added === 0) break;
  }
  const count = new Float64Array(pos.length).fill(1);
  for (let i = pos.length - 1; i >= 0; i--) if (parent[i] >= 0) count[parent[i]] += count[i];
  let leaf = Infinity;
  for (const c of count) leaf = Math.min(leaf, c);
  const segs = [];
  for (let i = 0; i < pos.length; i++) {
    if (parent[i] < 0) continue;
    let w = prm.tip_w * Math.pow(count[i] / leaf, 0.35);
    w = Math.min(Math.max(w, prm.tip_w), prm.root_w);
    segs.push([pos[parent[i]][0], pos[parent[i]][1], pos[i][0], pos[i][1], w]);
  }
  prm.segments = segs.length;
  return segmentsField(G, M, segs, prm.bevel);
}

// h = ss(0, bevel, min over segments of (distance - width)); segments farther than bevel + width
// cannot change h (ss saturates), so a binned search gives the same values as the full scan
export function segmentsField(G, M, segs, bevel) {
  const h = new Float64Array(G.n).fill(1);
  if (!segs.length) return h;
  let wmax = 0;
  for (const s of segs) wmax = Math.max(wmax, s[4]);
  const reach = bevel + wmax + 1e-6;
  const cell = Math.max(0.5, reach);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (let k = 0; k < G.n; k++) {
    minx = Math.min(minx, G.X[k]); maxx = Math.max(maxx, G.X[k]);
    miny = Math.min(miny, G.Y[k]); maxy = Math.max(maxy, G.Y[k]);
  }
  const cx = Math.floor((maxx - minx) / cell) + 1;
  const cy = Math.floor((maxy - miny) / cell) + 1;
  const bins = Array.from({ length: cx * cy }, () => []);
  const pre = segs.map(([ax, ay, bx, by, w]) => {
    const abx = bx - ax;
    const aby = by - ay;
    const L2 = Math.max(abx * abx + aby * aby, 1e-12);
    return [ax, ay, abx, aby, L2, w];
  });
  pre.forEach((s, idx) => {
    const [ax, ay, abx, aby] = s;
    const lx = Math.min(ax, ax + abx) - reach, hx = Math.max(ax, ax + abx) + reach;
    const ly = Math.min(ay, ay + aby) - reach, hy = Math.max(ay, ay + aby) + reach;
    const i0 = Math.max(0, Math.floor((lx - minx) / cell)), i1 = Math.min(cx - 1, Math.floor((hx - minx) / cell));
    const j0 = Math.max(0, Math.floor((ly - miny) / cell)), j1 = Math.min(cy - 1, Math.floor((hy - miny) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) bins[j * cx + i].push(idx);
  });
  for (let k = 0; k < G.n; k++) {
    if (!M[k]) continue;
    const px = G.X[k];
    const py = G.Y[k];
    const list = bins[Math.floor((py - miny) / cell) * cx + Math.floor((px - minx) / cell)];
    let out = Infinity;
    for (const idx of list) {
      const [ax, ay, abx, aby, L2, w] = pre[idx];
      let t = ((px - ax) * abx + (py - ay) * aby) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = px - (ax + t * abx);
      const qy = py - (ay + t * aby);
      const d = Math.sqrt(qx * qx + qy * qy) - w;
      if (d < out) out = d;
    }
    h[k] = ss(0, bevel, out);
  }
  return h;
}

// ---------------------------------------------------------------- noise-based
export function perlin(rng, G, cell) {
  const x0 = G.gx[0] - cell;
  const y0 = G.gy[0] - cell;
  const gxN = Math.trunc((G.gx[G.nx - 1] - x0) / cell) + 3;
  const gyN = Math.trunc((G.gy[G.ny - 1] - y0) / cell) + 3;
  const gcos = new Float64Array(gxN * gyN);
  const gsin = new Float64Array(gxN * gyN);
  for (let k = 0; k < gxN * gyN; k++) {
    const a = rng.uniform(0, TAU);
    gcos[k] = Math.cos(a);
    gsin[k] = Math.sin(a);
  }
  const out = new Float64Array(G.n);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let k = 0; k < G.n; k++) {
    const u = (G.X[k] - x0) / cell;
    const v = (G.Y[k] - y0) / cell;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const dot = (di, dj) => {
      const g = (j + dj) * gxN + (i + di);
      return gcos[g] * (fu - di) + gsin[g] * (fv - dj);
    };
    const a = fade(fu);
    const b = fade(fv);
    const n0 = dot(0, 0) * (1 - a) + dot(1, 0) * a;
    const n1 = dot(0, 1) * (1 - a) + dot(1, 1) * a;
    out[k] = n0 * (1 - b) + n1 * b;
  }
  return out;
}

export function patContours(rng, G, M, bounds, prm, ctx) {
  setDefault(prm, "scale", roundTo(rng.uniform(5.0, 9.0), 3));
  setDefault(prm, "line_spacing", roundTo(rng.uniform(1.2, 1.8), 3));
  setDefault(prm, "groove_w", roundTo(rng.uniform(0.24, 0.32), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.14, 0.22), 3));
  const p1 = perlin(rng, G, prm.scale);
  const p2 = perlin(rng, G, prm.scale / 2);
  const p3 = perlin(rng, G, prm.scale / 4);
  const f = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) f[k] = p1[k] + 0.5 * p2[k] + 0.25 * p3[k];
  const res = ctx.res;
  const { nx, ny } = G;
  const g = new Float64Array(G.n);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let gy;
      if (j === 0) gy = (f[k + nx] - f[k]) / res;
      else if (j === ny - 1) gy = (f[k] - f[k - nx]) / res;
      else gy = (f[k + nx] - f[k - nx]) / (2 * res);
      let gx;
      if (i === 0) gx = (f[k + 1] - f[k]) / res;
      else if (i === nx - 1) gx = (f[k] - f[k - 1]) / res;
      else gx = (f[k + 1] - f[k - 1]) / (2 * res);
      g[k] = Math.sqrt(gx * gx + gy * gy) + 1e-6;
    }
  }
  const masked = [];
  for (let k = 0; k < G.n; k++) if (M[k]) masked.push(g[k]);
  const level = median(masked) * prm.line_spacing;
  const e0 = prm.groove_w / 2;
  const e1 = prm.groove_w / 2 + prm.bevel;
  const h = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const q = f[k] / level;
    const d = (Math.abs(q - roundHalfEven(q)) * level) / g[k];
    h[k] = ss(e0, e1, d);
  }
  return h;
}

export function patTruchet(rng, G, M, bounds, prm) {
  setDefault(prm, "tile", roundTo(rng.uniform(1.8, 2.6), 3));
  setDefault(prm, "groove_w", roundTo(rng.uniform(0.26, 0.34), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.16, 0.24), 3));
  const T = prm.tile;
  const x0 = G.gx[0];
  const y0 = G.gy[0];
  const I = new Int32Array(G.n);
  const J = new Int32Array(G.n);
  let imax = 0, jmax = 0;
  for (let k = 0; k < G.n; k++) {
    I[k] = Math.floor((G.X[k] - x0) / T);
    J[k] = Math.floor((G.Y[k] - y0) / T);
    imax = Math.max(imax, I[k]);
    jmax = Math.max(jmax, J[k]);
  }
  const bits = new Uint8Array((imax + 1) * (jmax + 1));
  for (let k = 0; k < bits.length; k++) bits[k] = rng.random() < 0.5 ? 1 : 0;
  const e0 = prm.groove_w / 2;
  const e1 = prm.groove_w / 2 + prm.bevel;
  const h = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const u = G.X[k] - x0 - I[k] * T;
    const v = G.Y[k] - y0 - J[k] * T;
    let d;
    if (bits[J[k] * (imax + 1) + I[k]]) {
      d = Math.min(Math.abs(Math.hypot(u, v) - T / 2), Math.abs(Math.hypot(u - T, v - T) - T / 2));
    } else {
      d = Math.min(Math.abs(Math.hypot(u - T, v) - T / 2), Math.abs(Math.hypot(u, v - T) - T / 2));
    }
    h[k] = ss(e0, e1, d);
  }
  return h;
}

export function patReaction(rng, G, M, bounds, prm) {
  const presets = { coral: [0.0545, 0.062], spots: [0.035, 0.065], maze: [0.029, 0.057] };
  setDefault(prm, "style", rng.choice(Object.keys(presets).sort()));
  setDefault(prm, "iters", 6000);
  setDefault(prm, "cell", 0.3);
  const [feed, kill] = presets[prm.style];
  const c = prm.cell;
  const x0 = G.gx[0];
  const y0 = G.gy[0];
  const nx = Math.trunc((G.gx[G.nx - 1] - x0) / c) + 2;
  const ny = Math.trunc((G.gy[G.ny - 1] - y0) / c) + 2;
  let A = new Float64Array(nx * ny).fill(1);
  let B = new Float64Array(nx * ny);
  const specks = Math.trunc((nx * ny) / 120);
  for (let s = 0; s < specks; s++) {
    const cx = rng.randrange(0, nx - 4);
    const cy = rng.randrange(0, ny - 4);
    for (let j = cy; j < cy + 4; j++) {
      for (let i = cx; i < cx + 4; i++) {
        A[j * nx + i] = 0.5;
        B[j * nx + i] = 0.25;
      }
    }
  }
  for (let k = 0; k < nx * ny; k++) {
    const v = B[k] + rng.uniform(-0.01, 0.01);
    B[k] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  let A2 = new Float64Array(nx * ny);
  let B2 = new Float64Array(nx * ny);
  // periodic neighbours (np.roll), summed in numpy's order: up + down + left + right - 4 * centre
  const nUp = new Int32Array(nx * ny), nDn = new Int32Array(nx * ny), nLf = new Int32Array(nx * ny), nRt = new Int32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      nUp[k] = ((j - 1 + ny) % ny) * nx + i;
      nDn[k] = ((j + 1) % ny) * nx + i;
      nLf[k] = j * nx + ((i - 1 + nx) % nx);
      nRt[k] = j * nx + ((i + 1) % nx);
    }
  }
  const total = nx * ny;
  const fk = feed + kill;
  for (let it = 0; it < prm.iters; it++) {
    for (let k = 0; k < total; k++) {
      const a = A[k];
      const b = B[k];
      const abb = a * b * b;
      const lapA = A[nUp[k]] + A[nDn[k]] + A[nLf[k]] + A[nRt[k]] - 4 * a;
      const lapB = B[nUp[k]] + B[nDn[k]] + B[nLf[k]] + B[nRt[k]] - 4 * b;
      A2[k] = a + 0.2 * lapA - abb + feed * (1 - a);
      B2[k] = b + 0.1 * lapB + abb - fk * b;
    }
    [A, A2] = [A2, A];
    [B, B2] = [B2, B];
  }
  const h = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const fu = (G.X[k] - x0) / c;
    const fv = (G.Y[k] - y0) / c;
    const i = Math.min(Math.max(Math.floor(fu), 0), nx - 2);
    const j = Math.min(Math.max(Math.floor(fv), 0), ny - 2);
    const a = fu - i;
    const b = fv - j;
    const Bf = B[j * nx + i] * (1 - a) * (1 - b) + B[j * nx + i + 1] * a * (1 - b)
      + B[(j + 1) * nx + i] * (1 - a) * b + B[(j + 1) * nx + i + 1] * a * b;
    h[k] = 1 - ss(0.2, 0.29, Bf);
  }
  return h;
}

export function patMoire(rng, G, M, bounds, prm) {
  setDefault(prm, "style", rng.choice(["linear", "rings", "mixed"]));
  setDefault(prm, "pitch", roundTo(rng.uniform(0.85, 1.05), 3));
  setDefault(prm, "pitch_ratio", roundTo(rng.uniform(1.0, 1.06), 4));
  setDefault(prm, "angle", roundTo(rng.uniform(0, Math.PI), 4));
  const du = rng.uniform(4 * (Math.PI / 180), 11 * (Math.PI / 180));
  setDefault(prm, "delta", roundTo(du * rng.choice([-1, 1]), 4));
  const [x0, y0, x1, y1] = bounds;
  const cx = rng.uniform(x0, x1);
  const cy = rng.uniform(y0, y1);
  setDefault(prm, "offset", roundTo(rng.uniform(1.2, 3.0), 3));
  setDefault(prm, "groove_w", roundTo(rng.uniform(0.26, 0.3), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.1, 0.14), 3));
  const p1 = prm.pitch;
  const p2 = p1 * prm.pitch_ratio;
  const oa = rng.uniform(0, TAU);
  const ox = Math.cos(oa) * prm.offset;
  const oy = Math.sin(oa) * prm.offset;
  const lines = (x, y, a, p) => {
    const f = (x * Math.cos(a) + y * Math.sin(a)) / p;
    return Math.abs(f - roundHalfEven(f)) * p;
  };
  const rings = (x, y, px, py, p) => {
    const f = Math.hypot(x - px, y - py) / p;
    return Math.abs(f - roundHalfEven(f)) * p;
  };
  const e0 = prm.groove_w / 2;
  const e1 = prm.groove_w / 2 + prm.bevel;
  const h = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const x = G.X[k];
    const y = G.Y[k];
    let d;
    if (prm.style === "linear") d = Math.min(lines(x, y, prm.angle, p1), lines(x, y, prm.angle + prm.delta, p2));
    else if (prm.style === "rings") d = Math.min(rings(x, y, cx, cy, p1), rings(x, y, cx + ox, cy + oy, p2));
    else d = Math.min(rings(x, y, cx, cy, p1), lines(x, y, prm.angle, p2));
    h[k] = ss(e0, e1, d);
  }
  return h;
}

// ---------------------------------------------------------------- helpers
// Python's prm.setdefault(k, expr) always evaluates expr (and draws from the RNG) before checking k
function setDefault(prm, key, value) {
  if (!(key in prm)) prm[key] = value;
  return prm[key];
}

function median(values) {
  const a = Float64Array.from(values).sort();
  const n = a.length;
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
}

// numpy.round (half to even)
export function roundHalfEven(x) {
  const r = Math.round(x);
  if (Math.abs(x % 1) === 0.5 && r % 2 !== 0) return r - 1;
  return r;
}

export const PATTERN_FUNCS = {
  voronoi: patVoronoi,
  pebbles: patPebbles,
  hyphae: patHyphae,
  contours: patContours,
  truchet: patTruchet,
  reaction: patReaction,
  moire: patMoire,
};
