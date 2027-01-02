// Ripples: overlapping ring sets from several centres (Hyphi pattern module, Dec 22).
// Made for the Planter base side after "moire" read as one-way ribs on a long band. Rings from
// centres spread along the surface cross each other, so the interference runs in many directions.
// Each centre can carry a second ring set with a slightly different pitch and a small offset
// (a true moire pair). Grooves use the same groove_w / bevel profile as truchet, moire, cellular.
// wrap = true joins the pattern across x = x0 / x1 (a band that goes all the way round).
// Units are pattern units (mm / k).
import { roundTo } from "../seed.js";
import { ss, roundHalfEven, TAU } from "../patterns.js";

function setDefault(prm, key, value) {
  if (!(key in prm)) prm[key] = value;
  return prm[key];
}

export function patRipples(rng, G, M, bounds, prm) {
  const [x0, y0, x1, y1] = bounds;
  const W = x1 - x0, H = y1 - y0;
  setDefault(prm, "spacing", roundTo(rng.uniform(16, 22), 3));          // mean distance between centres
  setDefault(prm, "pitch", roundTo(rng.uniform(0.9, 1.1), 3));
  setDefault(prm, "pair", 1);                                           // 1: second ring set per centre
  setDefault(prm, "pitch_ratio", roundTo(rng.uniform(1.04, 1.08), 4));
  setDefault(prm, "pair_offset", roundTo(rng.uniform(1.5, 3.0), 3));
  setDefault(prm, "groove_w", roundTo(rng.uniform(0.26, 0.3), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.12, 0.16), 3));
  setDefault(prm, "wrap", false);
  const n = Math.max(2, Math.round((W * H) / (prm.spacing * prm.spacing)));
  // centres on a jittered grid so they spread evenly along a long band
  const cols = Math.max(1, Math.round(Math.sqrt((n * W) / H)));
  const rows = Math.max(1, Math.ceil(n / cols));
  const C = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = x0 + (W * (c + rng.uniform(0.2, 0.8))) / cols;
      const cy = y0 + (H * (r + rng.uniform(0.15, 0.85))) / rows;
      const a = rng.uniform(0, TAU);
      C.push([cx, cy, cx + Math.cos(a) * prm.pair_offset, cy + Math.sin(a) * prm.pair_offset]);
    }
  }
  prm.centres = C.length;
  const p1 = prm.pitch, p2 = prm.pitch * prm.pitch_ratio;
  const ring = (dx, dy, p) => {
    const f = Math.hypot(dx, dy) / p;
    return Math.abs(f - roundHalfEven(f)) * p;
  };
  const wrapDx = (dx) => (prm.wrap ? dx - W * Math.round(dx / W) : dx);
  const e0 = prm.groove_w / 2;
  const e1 = prm.groove_w / 2 + prm.bevel;
  const h = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const x = G.X[k], y = G.Y[k];
    // each point takes its ripple from the nearest one or two centres, so pools meet and cross
    let best = Infinity, second = Infinity, ib = 0, is = 0;
    for (let i = 0; i < C.length; i++) {
      const dd = Math.hypot(wrapDx(x - C[i][0]), y - C[i][1]);
      if (dd < best) { second = best; is = ib; best = dd; ib = i; }
      else if (dd < second) { second = dd; is = i; }
    }
    let d = Infinity;
    for (const i of [ib, is]) {
      d = Math.min(d, ring(wrapDx(x - C[i][0]), y - C[i][1], p1));
      if (prm.pair) d = Math.min(d, ring(wrapDx(x - C[i][2]), y - C[i][3], p2));
    }
    h[k] = ss(e0, e1, d);
  }
  return h;
}
