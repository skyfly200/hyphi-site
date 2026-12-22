// GlowFlora Home pattern worker: grows the side and top height maps from a seed with the shared
// pattern engine (../src/patterns.js and ../src/seed.js, unchanged). Height 1 = surface, lower = groove.
//
// The engine draws at Hyphi Sprout size (cells about 2 mm). GlowFlora Home is 106 mm across, so the
// pattern is drawn in "pattern units" and every unit is SCALE mm on the case.
//
// Sides: the round shell is unrolled into a strip, s = arc length (0 .. 2 pi R) by z. The strip ends meet
// at the back, behind the port, where the pattern fades flat so there is no visible seam.
// Top: the lid disk, with the pattern fading out at the rim and round the nut in the middle.
import { Rng, seedDigest, toHex } from "../src/seed.js";
import { Grid, PATTERN_FUNCS, TAU, arange, ss } from "../src/patterns.js";

const DOMAIN_SIDE = "glowflora-home.side.v1|";
const DOMAIN_TOP = "glowflora-home.top.v1|";
const AUTO = ["voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"];
const RES = 0.1;           // pattern units per grid cell (same as Hyphi Sprout)
const FADE = 0.35;         // pattern units

function pick(digest, pattern) {
  if (pattern && pattern !== "auto") {
    if (!PATTERN_FUNCS[pattern]) throw new Error(`unknown pattern ${pattern}`);
    return pattern;
  }
  return AUTO[digest[0] % AUTO.length];
}
function finish(h, fade) {
  const out = new Float32Array(h.length);
  for (let k = 0; k < h.length; k++) {
    let v = 1 - (1 - h[k]) * fade[k];
    out[k] = v > 0.96 ? 1 : v / 0.96;
  }
  return out;
}

/** side: per = circumference (mm), z0..z1 = patterned band (mm), seam = flat width at the seam (mm) */
function side({ seed, pattern, scale, per, z0, z1, edge, seam }) {
  const P = per / scale, Z0 = z0 / scale, Z1 = z1 / scale, E = edge / scale, U = seam / 2 / scale;
  const digest = seedDigest(seed, DOMAIN_SIDE);
  const rng = new Rng(digest);
  const pat = pick(digest, pattern);
  const G = new Grid(arange(0, P + 1e-9, RES), arange(Z0, Z1 + 1e-9, RES));
  const regionSd = (x, y) => Math.min(Math.min(y - (Z0 + E), Z1 - E - y), Math.min(x - U, P - U - x));
  const fade = new Float64Array(G.n);
  const M = new Uint8Array(G.n);
  for (let k = 0; k < G.n; k++) {
    fade[k] = ss(0, FADE, regionSd(G.X[k], G.Y[k]));
    M[k] = fade[k] > 0 ? 1 : 0;
  }
  const free = (x, y, margin = 0.3) => regionSd(x, y) >= margin;
  const ctx = {
    res: RES,
    free,
    roots(rng_, nMain, nExtra) {
      // hyphae grow up from the glow band and down from the lid, all the way round
      const out = [];
      const span = P - 2 * U;
      const main = Math.round(nMain * 2.5), extra = Math.round(nExtra * 2.5);
      for (let k = 0; k < main; k++) out.push([U + (span * (k + rng_.uniform(0.2, 0.8))) / main, Z0 + E + 0.4, Math.PI / 2 + rng_.uniform(-0.5, 0.5)]);
      for (let k = 0; k < extra; k++) out.push([U + (span * (k + rng_.uniform(0.2, 0.8))) / extra, Z1 - E - 0.4, -Math.PI / 2 + rng_.uniform(-0.5, 0.5)]);
      return out.filter((r) => free(r[0], r[1], 0.1));
    },
  };
  const prm = { min_w: 0.16, tip_w: 0.16 };
  const h = finish(PATTERN_FUNCS[pat](rng, G, M, [0, Z0, P, Z1], prm, ctx), fade);
  return { nx: G.nx, ny: G.ny, x0: 0, y0: Z0 * scale, step: RES * scale, h, pattern: pat, digest: toHex(digest), params: prm };
}

/** top: a disk of radius r1 (mm) with a keep-out of radius r0 round the middle */
function top({ seed, pattern, scale, r0, r1, edge }) {
  const R0 = r0 / scale, R1 = r1 / scale, E = edge / scale;
  const digest = seedDigest(seed, DOMAIN_TOP);
  const rng = new Rng(digest);
  const pat = pick(digest, pattern);
  const b = R1 + 0.3;
  const G = new Grid(arange(-b, b + 1e-9, RES), arange(-b, b + 1e-9, RES));
  const regionSd = (x, y) => { const r = Math.hypot(x, y); return Math.min(R1 - E - r, r - R0 - E); };
  const fade = new Float64Array(G.n);
  const M = new Uint8Array(G.n);
  for (let k = 0; k < G.n; k++) {
    fade[k] = ss(0, FADE, regionSd(G.X[k], G.Y[k]));
    M[k] = fade[k] > 0 ? 1 : 0;
  }
  const free = (x, y, margin = 0.3) => regionSd(x, y) >= margin;
  const ctx = {
    res: RES,
    free,
    roots(rng_, nMain, nExtra) {
      // hyphae grow out from round the stem, like roots
      const out = [];
      const n = nMain + nExtra;
      const r = R0 + E + 0.3;
      const phase = rng_.uniform(0, TAU);
      for (let k = 0; k < n; k++) {
        const a = phase + (TAU * k) / n + rng_.uniform(-0.25, 0.25);
        out.push([r * Math.cos(a), r * Math.sin(a), a]);
      }
      return out;
    },
  };
  const prm = {};
  const h = finish(PATTERN_FUNCS[pat](rng, G, M, [-b, -b, b, b], prm, ctx), fade);
  return { nx: G.nx, ny: G.ny, x0: -b * scale, y0: -b * scale, step: RES * scale, h, pattern: pat, digest: toHex(digest), params: prm };
}

self.onmessage = (ev) => {
  const { id, type, ...a } = ev.data;
  try {
    if (type !== "grow") throw new Error(`unknown job ${type}`);
    const s = side({ ...a.side, seed: a.seed, pattern: a.sidePattern, scale: a.scale });
    self.postMessage({ id, type: "progress", step: "top", fraction: 0.6 });
    const t = top({ ...a.top, seed: a.seed, pattern: a.topPattern, scale: a.scale });
    self.postMessage({ id, type: "done", side: s, top: t }, [s.h.buffer, t.h.buffer]);
  } catch (err) {
    self.postMessage({ id, type: "error", message: err?.message ?? String(err) });
  }
};
