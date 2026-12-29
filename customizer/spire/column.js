// The shape of the Hyphi Spire: Skyler's Gaudí column script (skyfly200/algorithmic-sketchbook, commit 65a7053,
// sketches/gaudi-column/sketch.js). Two stars go up the column, each with its own twist. At each angle and height the
// smaller of the two radii counts: that is where both stars overlap. No three.js here, so tests and other tools can use it.
//
// Two things differ from the script:
// - It turned the second star the wrong way: its starting values gave a spiral, not the crossed column of its own notes.
//   Here "crossed" is crossed, and the spiral is a shape of its own.
// - The script sets the middle radius. Here the free room inside is fixed, and the ridges grow outward from it, so every
//   shape goes over the lights.
// Units are mm, z up, 0 at the foot of the column.

// The lights are seven folded stalks, 13 mm apart (project files, hyphi/tube-light). They reach 14.5 mm from the middle,
// and a wall can take 0.8 mm. ESTIMATE: nothing is printed or measured yet.
export const INSIDE = 16.5;

export const SHAPES = {
  crossed: { label: "Crossed", points: (n) => n, turn: -1 },     // the second star twists the other way
  spiral: { label: "Spiral", points: (n) => n, turn: 1 },        // both the same way: one twisted star
  leaning: { label: "Leaning", points: (n) => n, turn: 0 },      // the second star stands straight
  wild: { label: "Wild", points: (n) => n + 3, turn: -1 },       // the second star has three more points: no row is like the next
};
/** number settings: [least, most, step, start] */
export const RANGE = { points: [4, 12, 1, 8], depth: [2, 6, 0.5, 5], twist: [0, 360, 15, 90], height: [100, 200, 10, 140] };

export const middle = ({ depth }) => INSIDE + depth;
/** widest point, across */
export const width = ({ depth }) => 2 * (INSIDE + 2 * depth);

const star = (angle, points, radius, depth) => radius + Math.cos(angle * points) * depth;
/** radius at an angle (radians) and a height (0 to 1) */
export function radiusAt(angle, h, { shape, points, depth, twist }) {
  const { points: other, turn } = SHAPES[shape], t = (h * twist * Math.PI) / 180, r = INSIDE + depth;
  return Math.min(star(angle - t, points, r, depth), star(angle - turn * t, other(points), r, depth));
}

/**
 * How far the steepest part of the wall leans from upright, in degrees. A printer lays each layer on the one below:
 * past about 45 degrees too much of it hangs in the air. On a ridge's side the wall leans depth x points x turn per mm,
 * less where the side itself faces round the column.
 */
export function steepest({ shape, points, depth, twist, height }) {
  const n = SHAPES[shape].turn < 0 ? SHAPES[shape].points(points) : points, slope = depth * n;
  return (Math.atan((slope * ((twist * Math.PI) / 180 / height)) / Math.hypot(1, slope / middle({ depth }))) * 180) / Math.PI;
}
export const STEEP = 45;

/** Rows and steps of the net. Where the two stars cross there is a sharp edge; with these numbers it lies on the net. */
function net({ shape, points, twist, height }) {
  const other = SHAPES[shape].points(points), every = other === points ? 2 * points : 2 * points * other;
  const around = every * Math.max(1, Math.round(288 / every)), rows = (points * twist) / 180, up = Math.round(height / 0.9);
  return { around, up: Number.isInteger(rows) && rows ? rows * Math.max(1, Math.round(up / rows)) : up };
}
/** The wall and the closed end on top. The foot is open. */
export function columnMesh(s) {
  const { around, up } = net(s), at = new Float32Array((around * (up + 1) + 1) * 3), index = [];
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
