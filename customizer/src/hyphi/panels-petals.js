// Two patterns for the Planter that Skyler picked on Dec 29: panels that are each filled with fine ripples, and rows of overlapping petals.
// Both work on the side, where bounds start at x = 0 and the band meets itself, and on the lid, a disk round (0, 0). Units are pattern units (mm / k).
import { roundTo } from "../seed.js";
import { poisson, ss } from "../patterns.js";
import { sites } from "./around.js";

const TAU = Math.PI * 2;
const setDefault = (prm, key, value) => { if (!(key in prm)) prm[key] = value; };
const mod = (i, n) => ((i % n) + n) % n;

/** Cells with a groove round each one. In a cell the ripples follow its edge, run one way, or go out in rings from its middle. */
export function patPanels(rng, G, M, [x0, y0, x1, y1], prm) {
  setDefault(prm, "spacing", 2.6);
  setDefault(prm, "pitch", 0.42);              // from ripple to ripple
  setDefault(prm, "ripple", 0.7);              // how deep the ripples are, next to the groove round the cell
  const per = x1 - x0, round = x0 === 0, B = [x0 - 3, y0 - 3, x1 + 3, y1 + 3];
  const pts = round ? sites(rng, B, per, prm.spacing) : poisson(rng, ...B, prm.spacing);
  const short = round ? (d) => d - per * Math.round(d / per) : (d) => d;
  const kind = pts.map(() => ({ a: rng.uniform(0, Math.PI), t: rng.uniform(0, 1), p: rng.uniform(0, TAU) }));
  // the points in squares, so each place only looks at the ones near it
  const cols = Math.max(1, Math.floor((round ? per : B[2] - B[0]) / prm.spacing)), wide = (round ? per : B[2] - B[0]) / cols, left = round ? 0 : B[0], bins = new Map();
  pts.forEach(([x, y], n) => { const key = `${Math.min(cols - 1, Math.floor((x - left) / wide))},${Math.floor((y - B[1]) / wide)}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(n); });
  const h = new Float64Array(G.n).fill(1);
  for (let k = 0; k < G.n; k++) {
    if (!M[k]) continue;
    const x = G.X[k], y = G.Y[k], ci = Math.floor((x - left) / wide), cj = Math.floor((y - B[1]) / wide);
    let a = Infinity, b = Infinity, n = 0, m = 0;
    for (let ring = 0; b >= ((ring - 1) * wide) ** 2 && ring < 12; ring++) {
      for (let j = cj - ring; j <= cj + ring; j++) for (let i = ci - ring; i <= ci + ring; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
        for (const q of bins.get(`${round ? mod(i, cols) : i},${j}`) ?? []) {
          const d = short(x - pts[q][0]) ** 2 + (y - pts[q][1]) ** 2;
          if (d < a) { b = a; m = n; a = d; n = q; } else if (d < b) { b = d; m = q; }
        }
      }
    }
    const dx = short(x - pts[n][0]), dy = y - pts[n][1], c = kind[n];
    const edge = (b - a) / (2 * Math.hypot(short(x - pts[m][0]) - dx, pts[n][1] - pts[m][1]));      // how far the edge of the cell is
    const s = c.t < 0.4 ? edge : c.t < 0.85 ? dx * Math.cos(c.a) + dy * Math.sin(c.a) : Math.sqrt(a);
    const ripple = 0.5 + 0.5 * Math.cos((TAU * s) / prm.pitch + (c.t < 0.4 ? 0 : c.p));
    h[k] = Math.min(ss(0.03, 0.2, edge), 1 - prm.ripple * ss(0.2, 0.34, edge) * (1 - ripple));
  }
  return h;
}

/** How far inside a petal a place is. x: across, 1 = half the way to the next petal; t: 0 at its foot, 1 at its tip. Below 0: not on it. */
const inPetal = (x, t) => (t < 0 || t > 1 ? -1 : 1.12 * Math.pow(1 - Math.pow(t, 2.4), 0.8) - Math.abs(x));
/** Its height there: it lifts toward the tip, with a rib, side veins and a thin rim. */
function petalHeight(edge, x, t) {
  const lift = 0.12 + 0.88 * ss(0.3, 0.95, t), rib = 1 - 0.55 * (1 - ss(0, 0.1, Math.abs(x))) * (1 - ss(0.8, 0.95, t));
  const v = (t - Math.abs(x) * 0.28) * 9, vein = 1 - 0.4 * (1 - ss(0, 0.2, Math.abs(v - Math.round(v)))) * ss(0.08, 0.2, edge) * (1 - ss(0.75, 0.9, t));
  return lift * rib * vein * (0.91 + 0.09 * ss(0, 0.05, edge));
}
/** Rows of petals, each over the feet of the row above it. On the lid they open out from the flower's stem. The seed turns them. */
export function patPetals(rng, G, M, [x0, y0, x1, y1], prm) {
  setDefault(prm, "row", 2.6);                 // from row to row
  setDefault(prm, "wide", 4.7);                // from petal to petal on the side
  setDefault(prm, "turn", roundTo(rng.uniform(0, 1), 3));
  const h = new Float64Array(G.n).fill(1), round = x0 === 0, inner = round ? y0 : 0.17 * x1;
  const rows = Math.max(2, Math.round(((round ? y1 : x1) - inner) / prm.row)), step = ((round ? y1 : x1) - inner) / rows;
  const count = round ? Math.max(3, Math.round((x1 - x0) / prm.wide)) : Math.max(5, Math.round((x1 * 3.35) / prm.wide));
  for (let k = 0; k < G.n; k++) {
    if (!M[k]) continue;
    const x = G.X[k], y = G.Y[k], along = round ? y : Math.hypot(x, y), turn = (round ? (x - x0) / (x1 - x0) : Math.atan2(y, x) / TAU + 1) * count + prm.turn;
    h[k] = 0;
    for (let j = Math.floor((along - inner) / step) - 1; j <= Math.floor((along - inner) / step) + 1; j++) {
      const t = (along - (inner + (j - 1) * step)) / (2.05 * step), q = turn + mod(j, 2) * 0.5, across = (q - Math.round(q)) * 2, edge = inPetal(across, t);
      if (edge > 0) { h[k] = petalHeight(edge, across, t); break; }      // the lowest row that reaches this far lies on top
    }
  }
  return h;
}
