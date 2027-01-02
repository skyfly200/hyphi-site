// Hyphi Planter pattern worker: grows the side and top height maps from a seed. Height 1 = surface, lower = groove.
//
// This is the same code as the print files use (hardware/glowflora-home/src/gfh_v2s_gen_maps.mjs, Dec 22), so a
// seed gives the same pattern here as on the printed 14 mm base. Patterns come from the shared engine
// (../src/patterns.js, unchanged) plus the Hyphi patterns in ../src/hyphi/ (cellular, ripples).
//
// Sides: the shell is unrolled into a strip, x = arc length at the reference radius, y = z. The two ends meet above the
// IR window, and each pattern goes on over that join (../src/hyphi/around.js). Top: the lid disk, with the pattern fading out at the rim
// and round the calyx. The maps go back in mm, with a light blur that rounds the groove edges like the print files.
import { Rng, seedDigest, toHex } from "../src/seed.js";
import { AROUND, Grid, PATTERN_FUNCS, TAU, arange, convexSd, ss } from "../src/hyphi/patterns.js";

const DOMAIN_SIDE = "glowflorahome.side.v1|";
const DOMAIN_TOP = "glowflorahome.top.v1|";

function finish(h, fade) {
  for (let i = 0; i < h.length; i++) {
    const v = 1 - (1 - h[i]) * fade[i];
    h[i] = v > 0.96 ? 1 : v / 0.96;
  }
  return h;
}
/** separable gaussian blur of a nx x ny map, sigma in cells, edges clamped. round: the first and the last column are the same place */
function blur(h, nx, ny, sigma, round = false) {
  if (sigma <= 0.3) return h;
  const r = Math.ceil(sigma * 3), w = [];
  let sum = 0;
  for (let k = -r; k <= r; k++) { const v = Math.exp(-(k * k) / (2 * sigma * sigma)); w.push(v); sum += v; }
  for (let k = 0; k < w.length; k++) w[k] /= sum;
  const t = new Float32Array(h.length), at = round ? (i) => (i + nx - 1) % (nx - 1) : (i) => Math.min(nx - 1, Math.max(0, i));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += w[k + r] * h[j * nx + at(i + k)];
    t[j * nx + i] = s;
  }
  const out = new Float32Array(h.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += w[k + r] * t[Math.min(ny - 1, Math.max(0, j + k)) * nx + i];
    out[j * nx + i] = s;
  }
  return out;
}

/** side: k = mm per pattern unit, rRef = reference radius (mm), z0..z1 (mm), res, edge, fade (mm) */
function side({ seed, pattern, prm: prm0, k, rRef, z0, z1, res, edge, fade: fadeMm, blurMm }) {
  const PER = (TAU * rRef) / k, ZMIN = z0 / k, ZMAX = z1 / k;
  const RES = res / k, COLS = Math.round(PER / RES), EDGE = edge / k, FADE = fadeMm / k;
  const digest = seedDigest(seed, DOMAIN_SIDE);
  const rng = new Rng(digest);
  const prm = { ...(prm0 || {}) };
  const G = new Grid(Float64Array.from({ length: COLS + 1 }, (_, i) => (PER * i) / COLS), arange(ZMIN, ZMAX + 1e-9, RES));
  const regionSd = (x, y) => Math.min(y - (ZMIN + EDGE), ZMAX - EDGE - y);
  const fade = new Float64Array(G.n), M = new Uint8Array(G.n);
  for (let i = 0; i < G.n; i++) {
    const f = ss(0, FADE, regionSd(G.X[i], G.Y[i]));
    fade[i] = f;
    M[i] = f > 0 ? 1 : 0;
  }
  const free = (x, y, margin = 0.3) => regionSd(x, y) >= margin;
  const ctx = {
    res: RES, free,
    roots(rng_, nMain, nExtra) {
      // hyphae grow up from the shell edge and down from the lip, all the way round
      const out = [];
      for (let i = 0; i < nMain; i++) out.push([(PER * (i + rng_.uniform(0.2, 0.8))) / nMain, ZMIN + EDGE + 0.4, Math.PI / 2 + rng_.uniform(-0.5, 0.5)]);
      for (let i = 0; i < nExtra; i++) out.push([(PER * (i + rng_.uniform(0.2, 0.8))) / nExtra, ZMAX - EDGE - 0.4, -Math.PI / 2 + rng_.uniform(-0.5, 0.5)]);
      return out.filter((r) => free(r[0], r[1], 0.1));
    },
  };
  const h = finish(AROUND[pattern](rng, G, M, [0, ZMIN, PER, ZMAX], prm, ctx), fade);
  for (let j = 0; j < G.ny; j++) h[(j + 1) * G.nx - 1] = h[j * G.nx];      // the same place, so the same height to the last digit
  const hb = blur(Float32Array.from(h), G.nx, G.ny, blurMm / res, true);
  return { nx: G.nx, ny: G.ny, x0: 0, y0: ZMIN * k, step: res, stepX: (PER * k) / COLS, round: true, h: hb, pattern, digest: toHex(digest), params: prm };
}

/** top: disk of radius rLid (mm), keep-out of radius rCalyx + keepout round the middle */
function top({ seed, pattern, prm: prm0, k, rLid, rCalyx, res, edge, keepout, fade: fadeMm, blurMm }) {
  const RL = rLid / k, RC = rCalyx / k, RES = res / k;
  const digest = seedDigest(seed, DOMAIN_TOP);
  const rng = new Rng(digest);
  const prm = { ...(prm0 || {}) };
  const hull = Array.from({ length: 96 }, (_, i) => [RL * Math.cos((TAU * i) / 96), RL * Math.sin((TAU * i) / 96)]);
  const EDGE = edge / k, KEEP = keepout / k, FADE = fadeMm / k;
  const G = new Grid(arange(-RL - 0.3, RL + 0.3 + 1e-9, RES), arange(-RL - 0.3, RL + 0.3 + 1e-9, RES));
  const hullSd = convexSd(hull);
  const fade = new Float64Array(G.n), M = new Uint8Array(G.n);
  for (let i = 0; i < G.n; i++) {
    let f = ss(0, FADE, hullSd(G.X[i], G.Y[i]) - EDGE);
    f *= ss(0, FADE, Math.hypot(G.X[i], G.Y[i]) - RC - KEEP);
    fade[i] = f;
    M[i] = f > 0 ? 1 : 0;
  }
  const regionSd = (x, y) => hullSd(x, y) - EDGE;
  const ctx = {
    res: RES,
    free(x, y, margin = 0.3) { return regionSd(x, y) >= margin && Math.hypot(x, y) >= RC + KEEP + margin * 0.5; },
    roots(rng_, nMain, nExtra) {
      // hyphae grow out from the calyx, like roots
      const out = [];
      const n = nMain + nExtra;
      const r0 = RC + KEEP + 0.2;
      const phase = rng_.uniform(0, TAU);
      for (let i = 0; i < n; i++) {
        const a = phase + (TAU * i) / n + rng_.uniform(-0.25, 0.25);
        out.push([r0 * Math.cos(a), r0 * Math.sin(a), a]);
      }
      return out;
    },
  };
  const h = finish(PATTERN_FUNCS[pattern](rng, G, M, [-RL, -RL, RL, RL], prm, ctx), fade);
  const hb = blur(Float32Array.from(h), G.nx, G.ny, blurMm / res);
  return { nx: G.nx, ny: G.ny, x0: G.gx[0] * k, y0: G.gy[0] * k, step: res, h: hb, pattern, digest: toHex(digest), params: prm };
}

self.onmessage = (ev) => {
  const { id, type, ...a } = ev.data;
  try {
    if (type !== "grow") throw new Error(`unknown job ${type}`);
    for (const [f, known] of [[a.side, AROUND], [a.top, PATTERN_FUNCS]]) if (f && !Object.hasOwn(known, f.pattern)) throw new Error(`unknown pattern ${f.pattern}`);
    const s = a.side ? side({ ...a.side, seed: a.seed }) : null;
    self.postMessage({ id, type: "progress", step: "top", fraction: 0.6 });
    const t = a.top ? top({ ...a.top, seed: a.seed }) : null;
    self.postMessage({ id, type: "done", side: s, top: t }, [s, t].filter(Boolean).map((m) => m.h.buffer));
  } catch (err) {
    self.postMessage({ id, type: "error", message: err?.message ?? String(err) });
  }
};
