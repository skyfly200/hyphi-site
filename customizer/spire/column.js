// The shape of the Hyphi Spire: Skyler's Gaudí column script (skyfly200/algorithmic-sketchbook, commit 65a7053,
// sketches/gaudi-column/sketch.js). Two stars go up the column, each with its own twist. At each angle and height the
// smaller of the two radii counts: that is where both stars overlap. No three.js here, so tests and other tools can use it.
//
// Every shape setting of the script is here: points, depth and twist of each star, the height and the width.
// Two things differ from the script:
// - It turned the second star the wrong way: its starting values gave a spiral, not the crossed column of its own notes.
//   Here a minus sign on a twist turns that star the other way, for both stars.
// - The script sets the middle radius. Here the width sets the free room inside, never less than the lights need, and the
//   ridges grow outward from it. So every shape goes over the lights.
// Units are mm, z up, 0 at the foot of the column.

// The lights are seven folded stalks, 13 mm apart (project files, hyphi/tube-light). They reach 14.5 mm from the middle,
// and a wall can take 0.8 mm. ESTIMATE: nothing is printed or measured yet.
export const INSIDE = 16.5;

/**
 * number settings: [least, most, step, start]. The script's own ranges, at 20 mm for its 1: points 3 to 20, depth 0 to 0.6,
 * twist 360 degrees either way. The column is never shorter than the lights. "extra" is room beyond what the lights need.
 */
const POINTS = [3, 20, 1], DEPTH = [0, 12, 0.5], TWIST = [-360, 360, 5];
export const RANGE = {
  points: [...POINTS, 8], depth: [...DEPTH, 5], twist: [...TWIST, 90],
  points2: [...POINTS, 8], depth2: [...DEPTH, 5], twist2: [...TWIST, -90],
  height: [100, 200, 5, 140], extra: [0, 20, 0.5, 0],
};
const STARS = ["points", "depth", "twist", "points2", "depth2", "twist2"];

/** Starting points. The first three numbers are star 1, the rest star 2. Any setting can be changed from there. */
export const SHAPES = {
  crossed: { label: "Crossed", start: [8, 5, 90, 8, 5, -90] },
  spiral: { label: "Spiral", start: [6, 6, 180, 6, 6, 180] },
  leaning: { label: "Leaning", start: [9, 4, 180, 9, 4, 0] },
  wild: { label: "Wild", start: [7, 5, 120, 10, 5, -120] },
};
export const startOf = (shape) => Object.fromEntries(STARS.map((k, i) => [k, SHAPES[shape].start[i]]));
/** the starting point these stars are on, or "own" */
export const shapeOf = (s) => Object.keys(SHAPES).find((id) => STARS.every((k, i) => s[k] === SHAPES[id].start[i])) ?? "own";
/** Star 2 in a link from the first version of the page (Dec 29), where the shape set it from star 1. */
export const oldSecond = (shape, { points, depth, twist }) => ({ points2: shape === "wild" ? points + 3 : points, depth2: depth, twist2: { spiral: twist, leaning: 0 }[shape] ?? -twist });

export const room = ({ extra }) => INSIDE + extra;
export const middle = (s) => room(s) + Math.max(s.depth, s.depth2);
/** widest point, across: a ridge shows only as far as both stars reach */
export const width = (s) => 2 * (middle(s) + Math.min(s.depth, s.depth2));

const RAD = Math.PI / 180, star = (angle, points, radius, depth) => radius + Math.cos(angle * points) * depth;
/** radius at an angle (radians) and a height (0 to 1) */
export function radiusAt(angle, h, s) {
  const r = middle(s);
  return Math.min(star(angle - h * s.twist * RAD, s.points, r, s.depth), star(angle - h * s.twist2 * RAD, s.points2, r, s.depth2));
}

/**
 * How far the steepest part of the wall leans from upright, in degrees. A printer lays each layer on the one below:
 * past about 45 degrees too much of it hangs in the air. On a ridge's side the wall leans depth x points x turn per mm,
 * less where the side itself faces round the column.
 */
export function steepest(s) {
  const lean = (points, depth, twist) => Math.atan((depth * points * ((Math.abs(twist) * RAD) / s.height)) / Math.hypot(1, (depth * points) / middle(s))) / RAD;
  return Math.max(lean(s.points, s.depth, s.twist), lean(s.points2, s.depth2, s.twist2));
}
export const STEEP = 45;

/** Rows and steps of the net. Where two like stars cross there is a sharp edge; with these numbers it lies on the net. */
function net(s, rough) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a), every = (2 * s.points * s.points2) / gcd(s.points, s.points2);
  const mirrored = s.points === s.points2 && s.depth === s.depth2 && s.twist === -s.twist2, fine = (mirrored ? 288 : 480) / (rough ? 2 : 1);     // other edges run at a slant and need a finer net
  const around = every > fine ? fine : every * Math.max(1, Math.round(fine / every)), up = Math.round(s.height / (mirrored ? 0.9 : 0.7) / (rough ? 2 : 1));
  const rows = mirrored ? Math.abs(s.points * s.twist) / 180 : 0;
  return { around, up: Number.isInteger(rows) && rows ? rows * Math.max(1, Math.round(up / rows)) : up };
}
/** The wall and the closed end on top. The foot is open. rough: a quarter of the points, for while a slider moves. */
export function columnMesh(s, rough = false) {
  const { around, up } = net(s, rough), at = new Float32Array((around * (up + 1) + 1) * 3), index = [];
  for (let j = 0, k = 0; j <= up; j++) for (let i = 0; i < around; i++) {
    const a = (i / around) * 2 * Math.PI, r = radiusAt(a, j / up, s);
    at[k++] = r * Math.cos(a); at[k++] = r * Math.sin(a); at[k++] = (j / up) * s.height;
  }
  const top = around * (up + 1);
  at[top * 3 + 2] = s.height;
  for (let i = 0; i < around; i++) {
    const n = (i + 1) % around;
    for (let j = 0; j < up; j++) { const a = j * around + i, b = j * around + n; index.push(a, b, b + around, a, b + around, a + around); }
    index.push(top, up * around + i, up * around + n);
  }
  return { positions: at, indices: new Uint32Array(index), around, up };
}

/**
 * The column as a print file: one closed body, to slice with one wall and no top ("spiral vase"). It stands on its closed
 * end, so nothing has to bridge the top.
 */
export function printFile(s) {
  const { positions: p, indices, around } = columnMesh(s), tris = indices.length / 3 + around, out = new DataView(new ArrayBuffer(84 + 50 * tris));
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
