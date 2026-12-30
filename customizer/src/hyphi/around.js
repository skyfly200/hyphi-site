// The patterns on a band that goes all the way round: the side of the Planter. Each one meets itself, so there is no line where the two ends of the
// unrolled band come together. The seed draws the same things in the same order as in ../patterns.js, so away from that place a pattern looks as
// before. Tiles, cells and noise get up to a few percent smaller or bigger, so a whole number of them fits round the band.
// bounds: [0, y0, PER, y1]. The first and the last column of the grid are the same place. Units are pattern units (mm / k).
import { roundTo } from "../seed.js";
import { poisson, roundHalfEven, segmentsField, ss } from "../patterns.js";
import { patCellular } from "./cellular.js";
import { patRipples } from "./ripples.js";
import { patPanels, patPetals } from "./panels-petals.js";

const setDefault = (prm, key, value) => { if (!(key in prm)) prm[key] = value; };
/** the short way round from 0 to dx */
const short = (dx, per) => dx - per * Math.round(dx / per);
const mod = (i, n) => ((i % n) + n) % n;

/** Points at least r apart, also over the join: those of the flat band, less the ones too close to a point from the other end, and new ones in the gaps. */
export function sites(rng, [x0, y0, x1, y1], per, r) {
  const out = [], all = poisson(rng, x0, y0, x1, y1, r).filter((p) => p[0] >= 0 && p[0] < per);
  const fits = ([x, y]) => out.every((q) => short(x - q[0], per) ** 2 + (y - q[1]) ** 2 >= r * r);
  for (const p of all.sort((a, b) => Math.abs(a[0] - per / 2) - Math.abs(b[0] - per / 2))) if (fits(p)) out.push(p);
  for (let i = 0; i < 4000; i++) { const p = [mod(rng.uniform(-3 * r, 3 * r), per), rng.uniform(y0, y1)]; if (fits(p)) out.push(p); }
  return out;
}

function voronoi(rng, G, M, bounds, prm, ctx, wide = false) {
  setDefault(prm, "spacing", roundTo(rng.uniform(1.6, 2.4), 3));
  setDefault(prm, "groove_w", wide ? 0.18 : roundTo(rng.uniform(0.26, 0.34), 3));
  setDefault(prm, "bevel", wide ? roundTo(rng.uniform(0.45, 0.65), 3) : roundTo(rng.uniform(0.16, 0.24), 3));
  const [x0, y0, x1, y1] = bounds, per = x1 - x0;
  const S = sites(rng, [x0 - 4, y0 - 4, x1 + 4, y1 + 4], per, prm.spacing);
  // the points in squares, so each place only looks at the ones near it
  const cols = Math.floor(per / prm.spacing), wide1 = per / cols, bottom = y0 - 4, bins = new Map();
  for (const s of S) { const key = `${Math.floor(s[0] / wide1) % cols},${Math.floor((s[1] - bottom) / wide1)}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(s); }
  const h = new Float64Array(G.n).fill(1), e0 = prm.groove_w / 2, e1 = e0 + prm.bevel;
  for (let k = 0; k < G.n; k++) {
    if (!M[k]) continue;
    const x = G.X[k], y = G.Y[k], ci = Math.floor(x / wide1), cj = Math.floor((y - bottom) / wide1);
    let a = Infinity, b = Infinity;
    for (let ring = 0; b >= ((ring - 1) * wide1) ** 2 && ring < 12; ring++) {
      for (let j = cj - ring; j <= cj + ring; j++) for (let i = ci - ring; i <= ci + ring; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
        for (const s of bins.get(`${mod(i, cols)},${j}`) ?? []) {
          const d = short(x - s[0], per) ** 2 + (y - s[1]) ** 2;
          if (d < a) { b = a; a = d; } else if (d < b) b = d;
        }
      }
    }
    h[k] = ss(e0, e1, (Math.sqrt(b) - Math.sqrt(a)) / 2);
  }
  return h;
}

function hyphae(rng, G, M, bounds, prm, ctx) {
  setDefault(prm, "attractor_gap", roundTo(rng.uniform(1.0, 1.4), 3));
  setDefault(prm, "influence", roundTo(rng.uniform(3.0, 4.5), 3));
  setDefault(prm, "kill", roundTo(rng.uniform(0.6, 0.85), 3));
  setDefault(prm, "roots", rng.randint(6, 10));
  setDefault(prm, "button_roots", rng.randint(3, 5));
  setDefault(prm, "tip_w", roundTo(rng.uniform(0.11, 0.14), 3));
  setDefault(prm, "root_w", roundTo(rng.uniform(0.26, 0.32), 3));
  setDefault(prm, "jitter", roundTo(rng.uniform(0.15, 0.35), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.16, 0.22), 3));
  const step = 0.3, per = bounds[2] - bounds[0];
  const pos = ctx.roots(rng, prm.roots, prm.button_roots).map(([x, y]) => [mod(x, per), y]), parent = pos.map(() => -1);
  const near = (p, q) => Math.hypot(short(p[0] - q[0], per), p[1] - q[1]);
  let food = sites(rng, bounds, per, prm.attractor_gap).filter((q) => ctx.free(q[0], q[1], 0.4)).map((at) => ({ at, d: Infinity, i: -1 }));
  let seen = 0;
  for (let it = 0; it < 400 && food.length; it++) {
    for (const f of food) for (let i = seen; i < pos.length; i++) { const d = near(f.at, pos[i]); if (d < f.d) { f.d = d; f.i = i; } }
    seen = pos.length;
    if (it) food = food.filter((f) => f.d >= prm.kill);
    const grow = new Map();
    for (const f of food) {
      if (!(f.d < prm.influence)) continue;
      const g = grow.get(f.i) ?? grow.set(f.i, [0, 0]).get(f.i), n = f.d + 1e-9;
      g[0] += short(f.at[0] - pos[f.i][0], per) / n; g[1] += (f.at[1] - pos[f.i][1]) / n;
    }
    for (const [i, g] of grow) {
      const a = Math.atan2(g[1], g[0]) + rng.gauss(0, prm.jitter), p = [mod(pos[i][0] + step * Math.cos(a), per), pos[i][1] + step * Math.sin(a)];
      if (ctx.free(p[0], p[1], 0.15)) { pos.push(p); parent.push(i); }
    }
    if (pos.length === seen) break;
  }
  const count = new Float64Array(pos.length).fill(1), segs = [];
  for (let i = pos.length - 1; i >= 0; i--) if (parent[i] >= 0) count[parent[i]] += count[i];
  for (let i = 0; i < pos.length; i++) {
    if (parent[i] < 0) continue;
    const w = Math.min(Math.max(prm.tip_w * count[i] ** 0.35, prm.tip_w), prm.root_w), [bx, by] = pos[i], ax = bx - short(bx - pos[parent[i]][0], per);
    for (const turn of [0, -per, per]) if (bx + turn > -2 && bx + turn < per + 2) segs.push([ax + turn, pos[parent[i]][1], bx + turn, by, w]);
  }
  prm.segments = segs.length;
  return segmentsField(G, M, segs, prm.bevel);
}

/** Perlin noise whose last column of squares is next to its first */
function noise(rng, G, per, cell) {
  const wide = Math.trunc((per + cell) / cell) + 3, high = Math.trunc((G.gy[G.ny - 1] - G.gy[0] + cell) / cell) + 3, n = Math.max(1, Math.round(per / cell));
  const C = new Float64Array(wide * high), S = new Float64Array(wide * high), out = new Float64Array(G.n), fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let k = 0; k < wide * high; k++) { const a = rng.uniform(0, 2 * Math.PI); C[k] = Math.cos(a); S[k] = Math.sin(a); }
  for (let k = 0; k < G.n; k++) {
    const u = (G.X[k] / per) * n, v = (G.Y[k] - G.gy[0]) / cell + 1, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const dot = (di, dj) => { const g = (j + dj) * wide + mod(i + di, n) + 1; return C[g] * (fu - di) + S[g] * (fv - dj); };
    const a = fade(fu), b = fade(fv);
    out[k] = (dot(0, 0) * (1 - a) + dot(1, 0) * a) * (1 - b) + (dot(0, 1) * (1 - a) + dot(1, 1) * a) * b;
  }
  return out;
}
function contours(rng, G, M, bounds, prm) {
  setDefault(prm, "scale", roundTo(rng.uniform(5.0, 9.0), 3));
  setDefault(prm, "line_spacing", roundTo(rng.uniform(1.2, 1.8), 3));
  setDefault(prm, "groove_w", roundTo(rng.uniform(0.24, 0.32), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.14, 0.22), 3));
  const per = bounds[2] - bounds[0], { nx, ny } = G, [p1, p2, p3] = [1, 2, 4].map((d) => noise(rng, G, per, prm.scale / d));
  const f = p1.map((v, k) => v + 0.5 * p2[k] + 0.25 * p3[k]), g = new Float64Array(G.n), dx = G.gx[1] - G.gx[0], dy = G.gy[1] - G.gy[0], turn = nx - 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const up = Math.min(ny - 1, j + 1), down = Math.max(0, j - 1), row = j * nx;
    g[row + i] = Math.hypot((f[row + mod(i + 1, turn)] - f[row + mod(i - 1, turn)]) / (2 * dx), (f[up * nx + i] - f[down * nx + i]) / ((up - down) * dy)) + 1e-6;
  }
  const sorted = g.filter((_, k) => M[k]).sort(), level = sorted[sorted.length >> 1] * prm.line_spacing, e0 = prm.groove_w / 2;
  return f.map((v, k) => ss(e0, e0 + prm.bevel, (Math.abs(v / level - roundHalfEven(v / level)) * level) / g[k]));
}

function truchet(rng, G, M, bounds, prm) {
  setDefault(prm, "tile", roundTo(rng.uniform(1.8, 2.6), 3));
  setDefault(prm, "groove_w", roundTo(rng.uniform(0.26, 0.34), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.16, 0.24), 3));
  const [x0, y0, x1, y1] = bounds, per = x1 - x0, wide = Math.floor(per / prm.tile) + 1, n = Math.round(per / prm.tile), T = per / n, high = Math.ceil((y1 - y0) / T) + 1;
  const bits = Array.from({ length: wide * high }, () => rng.random() < 0.5), e0 = prm.groove_w / 2, h = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const i = Math.floor(G.X[k] / T), j = Math.floor((G.Y[k] - y0) / T), u = G.X[k] - i * T, v = G.Y[k] - y0 - j * T, r = T / 2;
    const s = bits[j * wide + mod(i, n)] ? v : T - v;       // the other tile is this one upside down
    h[k] = ss(e0, e0 + prm.bevel, Math.min(Math.abs(Math.hypot(u, s) - r), Math.abs(Math.hypot(u - T, s - T) - r)));
  }
  return h;
}

const cellular = (rng, G, M, bounds, prm) => patCellular(rng, G, M, bounds, Object.assign(prm, { wrap: true }));
const ripples = (rng, G, M, bounds, prm) => patRipples(rng, G, M, bounds, Object.assign(prm, { wrap: true }));

export const AROUND = { voronoi, pebbles: (...a) => voronoi(...a, true), hyphae, contours, truchet, cellular, ripples, panels: patPanels, petals: patPetals };
