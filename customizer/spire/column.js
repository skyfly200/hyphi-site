// The shape of the Hyphi Spire: Skyler's Gaudí column script (skyfly200/algorithmic-sketchbook, commit 65a7053,
// sketches/gaudi-column/sketch.js). Two stars go up the column, each with its own twist. At each angle and height the
// smaller of the two radii counts: that is where both stars overlap. No three.js here, so tests and other tools can use it.
//
// Every shape setting of the script is here: points, depth and twist of each star, the height and the width. Its later
// version in Patch (src/lib/patch/geometry.js, buildGaudiColumn) sets both stars at once: the page can do that too.
// What differs from the script:
// - It turned the second star the wrong way: its starting values gave a spiral, not the crossed column of its own notes.
//   Here a minus sign on a twist turns that star the other way, for both stars.
// - The script sets the middle radius. Here the width sets the free room inside, never less than the light needs, and the
//   ridges, the taper and the swell only add to it. So every shape goes over the light.
// - Roundness, taper and swell are new. At 50, 0 and 0 the shape is the one of the script.
// - No setting may leave what a printer can make in one piece without supports: see limits() below.
// Units are mm, z up, 0 at the foot of the column.

// Free radius inside. The light on its core reaches about 10 mm from the middle. The rest is distance to the wall: it makes
// the glow even and keeps the wall cool. ESTIMATE: nothing is printed or measured yet.
export const INSIDE = 16.5;

/**
 * number settings: [least, most, step, start]. The script's own ranges, at 20 mm for its 1: points 3 to 20, depth 0 to 0.6,
 * twist 360 degrees either way. Height: Skyler's printer, the A1 mini, prints 180 mm high; 5 mm stay free. "extra" is room
 * beyond what the light needs. Taper: how much further out the foot is than the top, or the top than the foot below 0.
 * Swell: how much further out the middle is than the ends, or the ends than the middle below 0.
 */
const POINTS = [3, 20, 1], DEPTH = [0, 12, 0.5], TWIST = [-360, 360, 5];
export const RANGE = {
  points: [...POINTS, 8], depth: [...DEPTH, 5], twist: [...TWIST, 90],
  points2: [...POINTS, 8], depth2: [...DEPTH, 5], twist2: [...TWIST, -90],
  height: [100, 175, 5, 140], extra: [0, 20, 0.5, 0],
  round: [0, 100, 5, 50], taper: [-15, 15, 0.5, 0], swell: [-12, 12, 0.5, 0],
};
const STARS = ["points", "depth", "twist", "points2", "depth2", "twist2"], LOOK = [...STARS, "round", "taper", "swell"];

/** Starting points: star 1, star 2, then roundness, taper and swell where they are not 50, 0 and 0. */
export const SHAPES = {
  crossed: { label: "Crossed", start: [8, 5, 90, 8, 5, -90] },
  spiral: { label: "Spiral", start: [6, 6, 180, 6, 6, 180] },
  leaning: { label: "Leaning", start: [9, 4, 180, 9, 4, 0] },
  wild: { label: "Wild", start: [7, 5, 120, 10, 5, -120] },
  vase: { label: "Vase", start: [10, 4, 60, 10, 4, -60, 60, 0, 12] },
  hourglass: { label: "Hourglass", start: [6, 5, 90, 6, 5, -90, 50, 0, -12] },
  tower: { label: "Tower", start: [12, 3.5, 60, 12, 3.5, -60, 30, 13, 0] },
  petals: { label: "Petals", start: [5, 8, 60, 5, 8, -60, 85, -5, 0] },
};
export const startOf = (shape) => Object.fromEntries(LOOK.map((k, i) => [k, SHAPES[shape].start[i] ?? RANGE[k][3]]));
/** the starting point this shape is on, or "own" */
export const shapeOf = (s) => Object.keys(SHAPES).find((id) => Object.entries(startOf(id)).every(([k, v]) => s[k] === v)) ?? "own";
/** Star 2 in a link from the first version of the page (Dec 29), where the shape set it from star 1. */
export const oldSecond = (shape, { points, depth, twist }) => ({ points2: shape === "wild" ? points + 3 : points, depth2: depth, twist2: { spiral: twist, leaning: 0 }[shape] ?? -twist });

export const room = ({ extra }) => INSIDE + extra;
export const middle = (s) => room(s) + Math.max(s.depth, s.depth2);
/** how far the taper and the swell put the wall out at a height from 0 to 1 */
export const flare = ({ taper, swell }, h) => Math.max(taper, 0) * (1 - h) - Math.min(taper, 0) * h + (swell > 0 ? swell * Math.sin(Math.PI * h) : -swell * (1 - Math.sin(Math.PI * h)));
const across = (s, out) => 2 * (middle(s) + Math.min(s.depth, s.depth2) + out);
/** widest point, across: a ridge shows only as far as both stars reach. With a taper or a swell it is measured. */
export function width(s) {
  if (!s.taper && !s.swell) return across(s, 0);
  let most = 0;
  for (let j = 0; j <= 40; j++) for (let i = 0; i < 360; i++) most = Math.max(most, radiusAt(i * RAD, j / 40, s));
  return 2 * most;
}
export const footWidth = (s) => across(s, flare(s, 0));

const RAD = Math.PI / 180;
/** One ridge and the groove beside it, for an angle that makes a full turn from ridge to ridge. bend 0: the cosine of the script. */
const bendOf = ({ round }) => (50 - round) / 50 * 0.6;         // above 0 the ridges get narrow and pointed, below 0 wide and round
const star = (angle, points, radius, depth, bend) => { const p = angle * points; return radius + depth * Math.cos(p + bend * Math.sin(p)); };
/** radius at an angle (radians) and a height (0 to 1) */
export function radiusAt(angle, h, s) {
  const r = middle(s) + flare(s, h), bend = bendOf(s);
  return Math.min(star(angle - h * s.twist * RAD, s.points, r, s.depth, bend), star(angle - h * s.twist2 * RAD, s.points2, r, s.depth2, bend));
}

// ---------------------------------------------------------------- what prints in one piece, with one wall and no supports
/**
 * The limits, for a 0.4 mm nozzle and 0.2 mm layers. ESTIMATES: sliced, but no print has confirmed them yet.
 * - lean: past 45 degrees a layer moves over by more than its own height, and nearly half of the line hangs in the air.
 * - side: how steep the side of a ridge stands, seen from above. In PrusaSlicer the line still follows every ridge at 69
 *   degrees; from 72 on it leaves the tips out.
 * - curl: the tightest bend of the wall, in mm: one line wide. In a tighter one the line runs into itself.
 */
export const LIMITS = { lean: 45, curl: 0.45, side: 69 };
/** The worst of each, anywhere on the wall. Only the star that forms the wall at a spot counts there. */
export function limits(s) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a), bend = bendOf(s), mid = middle(s), part = gcd(s.points, s.points2), N = Math.ceil((26 * Math.max(s.points, s.points2)) / part), step = (2 * Math.PI) / part / N, UP = 16;
  const one = [s.points, s.depth, s.twist * RAD], two = [s.points2, s.depth2, s.twist2 * RAD];
  let lean = 0, curl = 0, side = 0;
  const at = (h) => { const hi = Math.min(1, h + 1e-4), lo = Math.max(0, h - 1e-4); return [mid + flare(s, h), (flare(s, hi) - flare(s, lo)) / (hi - lo)]; };
  /** one star at q, from ridge to ridge: its radius, and how that changes round the column, twice, and up it */
  const spot = ([n, d, t], q, [base, out]) => {
    const sq = Math.sin(q), w = q + bend * sq, k = 1 + bend * Math.cos(q), sw = Math.sin(w), cw = Math.cos(w), r1 = -d * n * sw * k;
    return { r: base + d * cw, r1, r2: d * n * n * (sw * bend * sq - cw * k * k), up: (out - r1 * t) / s.height };
  };
  for (let j = 0; j <= UP; j++) for (let i = 0, h = j / UP, here = at(h); i < N; i++) {
    const A = spot(one, s.points * (i * step - h * one[2]), here), B = spot(two, s.points2 * (i * step - h * two[2]), here), { r, r1, r2, up } = A.r <= B.r ? A : B, flat = Math.hypot(r, r1);
    lean = Math.max(lean, (Math.abs(up) * r) / flat);
    curl = Math.max(curl, Math.abs(r * r + 2 * r1 * r1 - r * r2) / flat ** 3);
    side = Math.max(side, Math.abs(r1) / r);
  }
  // The edges where the wall goes from one star to the other. It prints from the closed end down, so going down an edge may
  // not run out into the air: it hangs out further than either wall does.
  const edge = (P, Q) => {
    if (Math.abs(P.r1 - Q.r1) < 0.01 * P.r) return;                 // side by side there: no edge
    const turn = (P.up - Q.up) / (P.r1 - Q.r1), rise = P.r1 * turn - P.up, along = P.r * turn;      // one mm lower: how far out it is, and round
    const [left, right] = (P.r1 > Q.r1 ? [P, Q] : [Q, P]).map(({ r, r1 }) => { const l = Math.hypot(r, r1); return { away: (rise * r - along * r1) / l, on: (rise * r1 + along * r) / l }; });
    if (left.away <= 0 && right.away <= 0) return;
    lean = Math.max(lean, left.on > 0 && right.on < 0 ? Math.hypot(rise, along) : Math.max(left.on > 0 ? 0 : Math.abs(left.away), right.on < 0 ? 0 : Math.abs(right.away)));
  };
  const apart = two[2] - one[2], round = (2 * Math.PI * part) / (s.points * s.points2), ends = [at(0), at(0.25), at(0.5), at(0.75), at(1)];
  // each spot of the first star, with the two spots of the other that are as far out: does the column bring them together, and where?
  if (s.depth && s.depth2) for (let i = 0; i < 180; i++) {
    const q = (i / 90) * Math.PI, level = (s.depth * Math.cos(q + bend * Math.sin(q))) / s.depth2;
    if (Math.abs(level) > 1) continue;
    let lo = 0, hi = Math.PI;
    for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (Math.cos(m + bend * Math.sin(m)) > level) lo = m; else hi = m; }
    for (const q2 of [lo, -lo]) {
      const off = q / s.points - q2 / s.points2, first = off - Math.floor(off / round) * round;       // the turn between the stars that does it
      const least = Math.min(0, apart), most = Math.max(0, apart), from = first + Math.ceil((least - first) / round) * round, slack = apart ? 0 : 0.012 / Math.max(s.points, s.points2);
      if (apart ? from > most + 1e-9 : Math.min(first, round - first) > slack) continue;
      if (Math.abs(apart) < 1e-9 || most - least > round * 4) for (const here of ends) edge(spot(one, q, here), spot(two, q2, here));
      else for (let turn = from; turn <= most + 1e-9; turn += round) { const here = at(Math.min(1, Math.max(0, turn / apart))); edge(spot(one, q, here), spot(two, q2, here)); }
    }
  }
  return { lean: Math.atan(lean) / RAD, curl: 1 / curl, side: Math.atan(side) / RAD };
}
/** true when it prints. The net of points is a little coarse, so it stops just before the limit. */
export function prints(s) {
  const { lean, curl, side } = limits(s);
  return lean <= LIMITS.lean - 1 && curl >= LIMITS.curl * 1.02 && side <= LIMITS.side - 0.3;
}
const snap = (k, v) => { const [lo, hi, step] = RANGE[k]; return Math.min(hi, Math.max(lo, Math.round(v / step) * step)); };
/**
 * Moves one setting toward a value and stops where it would no longer print. change(v) gives the whole shape for a value
 * of it, because a slider can move both stars. Returns the shape, and whether it had to stop.
 */
export function moveTo(s, key, want, change = (v) => ({ ...s, [key]: v })) {
  const whole = change(want);
  if (prints(whole)) return { shape: whole, stopped: false };
  const step = RANGE[key][2], from = s[key], steps = Math.round(Math.abs(want - from) / step), at = (i) => change(from + Math.sign(want - from) * i * step);
  let good = 0, bad = steps;
  while (bad - good > 1) { const i = (good + bad) >> 1; if (prints(at(i))) good = i; else bad = i; }
  return { shape: good ? at(good) : s, stopped: true };
}
/** For a shape from a link or a new height: takes its ridges, turns and flare back evenly until it prints. */
export function pullBack(s) {
  for (let k = 1; k > 0; k -= 0.05) {
    const less = { ...s };
    for (const key of ["depth", "depth2", "twist", "twist2", "taper", "swell"]) less[key] = snap(key, s[key] * k);
    less.round = snap("round", 50 + (s.round - 50) * k);
    if (prints(less)) return less;
  }
  return { ...s, depth: 0, depth2: 0, twist: 0, twist2: 0, taper: 0, swell: 0, round: 50 };
}

/**
 * Rows and steps of the net, and how far it turns with the column. Where two like stars cross there is a sharp edge; with
 * these numbers it lies on the net. Any other net turns with the stronger star, so that its ridges run along the net.
 * detail: 0.5 while a slider moves, 1 on the page, 2 for the print file. That one also gets rows close enough that no
 * ridge moves on by more than a part of its own width: else the flat facets between two rows lean more than the wall does.
 */
function net(s, detail) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a), every = (2 * s.points * s.points2) / gcd(s.points, s.points2);
  const mirrored = s.points === s.points2 && s.depth === s.depth2 && s.twist === -s.twist2;
  const { curl } = detail > 1 ? limits(s) : { curl: 9 }, r = width(s) / 2, turn = mirrored ? 0 : s.points * s.depth >= s.points2 * s.depth2 ? s.twist : s.twist2;
  const fine = Math.max((mirrored ? 288 : 480) * Math.min(1, detail), Math.min(720, (2 * Math.PI * r) / (0.7 * curl))), slip = r * RAD * Math.max(Math.abs(s.twist - turn), Math.abs(s.twist2 - turn));
  const around = every > fine ? Math.round(fine) : every * Math.max(1, Math.round(fine / every));
  const up = Math.round(Math.max((s.height / (mirrored ? 0.9 : 0.7)) * Math.min(1, detail), Math.min(s.height / 0.25, slip / (0.6 * curl))));
  const rows = mirrored ? Math.abs(s.points * s.twist) / 180 : 0;
  return { around, up: Number.isInteger(rows) && rows ? rows * Math.max(1, Math.ceil(up / rows)) : up, turn: turn * RAD };
}
/** The wall and the closed end on top. The foot is open. */
export function columnMesh(s, detail = 1) {
  const { around, up, turn } = net(s, detail), at = new Float32Array((around * (up + 1) + 1) * 3), index = [];
  for (let j = 0, k = 0; j <= up; j++) for (let i = 0; i < around; i++) {
    const a = (i / around) * 2 * Math.PI + (j / up) * turn, r = radiusAt(a, j / up, s);
    at[k++] = r * Math.cos(a); at[k++] = r * Math.sin(a); at[k++] = (j / up) * s.height;
  }
  /** for the print file: of the two ways to fold a square of the net, is the other one nearer to the wall? */
  const far = (a, b) => Math.hypot(at[a * 3] + at[b * 3], at[a * 3 + 1] + at[b * 3 + 1]) / 2;
  const other = (i, j, a, b, c, d) => { const r = radiusAt(((i + 0.5) / around) * 2 * Math.PI + ((j + 0.5) / up) * turn, (j + 0.5) / up, s); return Math.abs(far(b, d) - r) < Math.abs(far(a, c) - r); };
  const top = around * (up + 1);
  at[top * 3 + 2] = s.height;
  for (let i = 0; i < around; i++) {
    const n = (i + 1) % around;
    for (let j = 0; j < up; j++) {
      const a = j * around + i, b = j * around + n, c = b + around, d = a + around;
      if (detail > 1 && other(i, j, a, b, c, d)) index.push(a, b, d, b, c, d); else index.push(a, b, c, a, c, d);
    }
    index.push(top, up * around + i, up * around + n);
  }
  return { positions: at, indices: new Uint32Array(index), around, up };
}

/**
 * The column as a print file: one closed body, to slice with one wall and no top ("spiral vase"). It stands on its closed
 * end, so nothing has to bridge the top.
 */
export function printFile(s) {
  const { positions: p, indices, around } = columnMesh(s, 2), tris = indices.length / 3 + around, out = new DataView(new ArrayBuffer(84 + 50 * tris));
  let o = 84;
  const point = (i) => (i < 0 ? [0, 0, s.height] : [p[i * 3], -p[i * 3 + 1], s.height - p[i * 3 + 2]]);     // turned over, not mirrored
  const add = (...ids) => {
    const [a, b, c] = ids.map(point), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
    for (const v of [...n.map((x) => x / l), ...a, ...b, ...c]) { out.setFloat32(o, v, true); o += 4; }
    o += 2;
  };
  for (let i = 0; i < indices.length; i += 3) add(indices[i], indices[i + 1], indices[i + 2]);
  for (let i = 0; i < around; i++) add(-1, (i + 1) % around, i);
  out.setUint32(80, tris, true);
  return out.buffer;
}
