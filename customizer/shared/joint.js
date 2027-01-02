// The joint between a stem and what stands on it (Skyler, Dec 29: "a perfect mesh between the stem and the topper"): under a polytope, and on the Sprout.
// Under the lily of the Stem and the Planter is the printed cup of ./calyx.js.
// It starts level with the stem and ends level with the topper, with the same slope at both ends, so there is no step, ring or gap.
// It has the color of the stem. It has to be printed, and it is drawn: no print file has this shape yet.
import * as THREE from "three";
import { LILY } from "./lily.js";

const THIN = 0.05;                                         // so it lies just over the two surfaces it meets
const REACH = 4.5, FOOT = 2.5;                              // how far it goes up the flower and down the stem from there, mm
const OVER_FOLDS = 0.1;                                    // over a lily it lies this much further out, for a 100 mm sheet: the sharp edges of the folds stand out between the places where it is measured

/** The lily as a topper: made k times as big as its 100 mm sheet, with its closed point at height z0, on a stem with radius stem. The joint is short: it starts
 *  just below the place where the flower is as wide as the stem, and ends just above it (Skyler, Dec 30: it "shouldn't be so long"). low: where it starts. */
export function lilyEnd({ k, z0, stem }) {
  let level = 5;
  while (level < 16 && LILY.radius(level, 0) * k < stem) level += 0.1;
  const top = Math.min(level + REACH / k, 19);
  // the table of the lily ends 16 mm up, and it goes on opening evenly there
  const grow = (a) => (LILY.radius(16, a) - LILY.radius(11, a)) / 5, r = (h, a) => (h > 16 ? LILY.radius(16, a) + (h - 16) * grow(a) : LILY.radius(h, a));
  const least = 3.2;                                       // below this, the point is open
  return {
    over: THIN + OVER_FOLDS * k, low: z0 + level * k - FOOT,
    at: (a) => ({ r: r(top, a) * k, z: z0 + top * k, slope: grow(a) }),
    inside: (z, a) => { const h = (z - z0) / k; return h > least ? r(h, a) * k : 0; },
    floor: z0 + least * k,
  };
}
/** A polytope as a topper, standing on one corner. meshes: its shapes, z along the stem. hole: how wide the open corner is, as a radius. */
export function cornerEnd(meshes, { hole, up = 0 }) {
  // the faces that meet in the corner: outside planes that go past the middle of the stem near its lowest place
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), all = [], found = new Map();
  for (const m of meshes) {
    const g = m.geometry ?? m, p = g.attributes.position, index = g.index, matrix = m.matrix, get = (v, i) => { v.fromBufferAttribute(p, index ? index.getX(i) : i); if (matrix) v.applyMatrix4(matrix); return v; };
    for (let i = 0; i < p.count; i++) all.push(get0(p, i, matrix));
    for (let i = 0; i < (index ?? p).count; i += 3) {
      get(a, i); get(b, i + 1).sub(a); get(c, i + 2).sub(a); n.crossVectors(b, c);
      const size = n.length();
      if (size < 1e-6) continue;
      n.divideScalar(size);
      if (n.z > -0.05) continue;
      const key = `${n.x.toFixed(2)},${n.y.toFixed(2)},${n.z.toFixed(2)}`, had = found.get(key);
      if (had) { had.size += size; had.at = Math.max(had.at, n.dot(a)); } else found.set(key, { n: n.clone(), size, at: n.dot(a) });
    }
  }
  const most = Math.max(...[...found.values()].map((f) => f.size));
  const faces = [...found.values()].filter((f) => f.size > most / 6).map(({ n, at }) => ({ n, at, d: all.reduce((far, p) => Math.max(far, n.dot(p)), -Infinity) }))
    .filter((f) => f.d - f.at < 0.4);                      // not the insides of the faces above
  // each plane is over the middle of the stem at d / n.z; the corner is where the highest of them is
  const corner = Math.max(...faces.map((f) => f.d / f.n.z));
  const near = faces.filter((f) => Math.abs(f.d / f.n.z - corner) < 1.5 * Math.max(1, hole / 3.5));
  /** the face on this side, and how high it is this far from the middle */
  const height = (r, a) => near.reduce((top, { n, d }) => Math.max(top, (d - r * (n.x * Math.cos(a) + n.y * Math.sin(a))) / n.z), -Infinity);
  const wide = hole + 0.9;
  return {
    corner: corner + up, low: up + corner - 3.5,             // it starts just below the corner
    at: (a) => ({ r: wide, z: up + height(wide, a), slope: 1 / Math.max(0.05, height(wide + 0.5, a) * 2 - height(wide, a) * 2) }),
    cone: (r, a) => up + height(r, a),
  };
}
const get0 = (p, i, matrix) => { const v = new THREE.Vector3().fromBufferAttribute(p, i); return matrix ? v.applyMatrix4(matrix) : v; };

/**
 * The shape of the joint, z along the stem. stem: how far the outside of the stem is from its middle, at angle a and height z. low: where the joint starts, just inside
 * the stem, so that it comes out of it with no edge. The joint is never inside the stem further up.
 * end: what lilyEnd or cornerEnd gives. hole: the way for the wires, as a radius.
 */
export function jointGeometry({ stem, low, end, hole = 0.6 }) {
  const turns = 96, rows = 36, deep = 8, pos = [], idx = [], seams = [], over = end.over ?? THIN;
  const outer = [], inner = [];
  for (let i = 0; i <= turns; i++) {
    const a = ((i % turns) / turns) * Math.PI * 2, s = stem(a, low) - THIN, { r, z, slope } = end.at(a), long = Math.hypot(r + over - s, z - low), size = Math.hypot(1, slope);
    const line = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, t2 = t * t, t3 = t2 * t, h1 = 3 * t2 - 2 * t3, g0 = t3 - 2 * t2 + t, g1 = t3 - t2;
      const zz = low * (1 - h1) + z * h1 + long * g0 + (long * g1) / size;
      let rr = s * (1 - h1) + (r + over) * h1 + (long * g1 * slope) / size;
      const body = stem(a, zz) - THIN + 2 * THIN * Math.min(1, t * 3);
      rr = (rr + body + Math.sqrt((rr - body) ** 2 + 0.01 * t * (1 - t))) / 2;
      if (end.inside) { const under = end.inside(zz, a) + over; rr = (rr + under + Math.sqrt((rr - under) ** 2 + 0.02 * (1 - t) ** 2)) / 2; }      // never into the lily
      line.push([rr, zz]);
    }
    outer.push(line);
    const [er, ez] = line[rows], cup = [[er - 0.02, ez]];
    for (let j = 1; j <= deep; j++) {
      if (end.inside) { const q = ez + ((end.floor - ez) * j) / deep; cup.push([Math.max(hole, end.inside(q, a) - 0.05), q]); }
      else { const q = er + ((hole - er) * j) / deep; cup.push([q, end.cone(q, a) + 0.05]); }
    }
    cup.push([hole, low + 1]);
    inner.push(cup);
  }
  for (const lines of [outer, inner]) {
    const ring = lines[0].length, from = pos.length / 3;
    lines.forEach((line, i) => {
      const a = ((i % turns) / turns) * Math.PI * 2;
      line.forEach(([r, z], j) => {
        pos.push(r * Math.cos(a), r * Math.sin(a), z);
        if (i < turns && j < ring - 1) { const p = from + i * ring + j, q = p + ring; idx.push(p, q, p + 1, q, q + 1, p + 1); }
      });
    });
    for (let j = 0; j < ring; j++) seams.push([from + j, from + turns * ring + j]);
  }
  const g = new THREE.BufferGeometry(), u = new THREE.Vector3(), v = new THREE.Vector3();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (const [p, q] of seams) { u.fromBufferAttribute(n, p).add(v.fromBufferAttribute(n, q)).normalize(); n.setXYZ(p, u.x, u.y, u.z); n.setXYZ(q, u.x, u.y, u.z); }      // the first and the last column are the same place
  g.userData = { rings: rows + 1, turns };
  return g;
}

const Z = new THREE.Vector3(0, 0, 1);
/** Lays a joint along the end of a stem: below z = 0 it bends with the stem, above it goes straight on. rest: its straight shape. k: how much bigger the stem is. */
export function layAlong(geometry, rest, curve, k = 1) {
  const { position, normal } = geometry.attributes, length = curve.getLength(), v = new THREE.Vector3(), at = new THREE.Vector3(), q = new THREE.Quaternion(), rings = new Map();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(rest.position, i).multiplyScalar(k);
    const z = v.z, key = z.toFixed(3);
    if (!rings.has(key)) {
      const u = Math.min(1, 1 + z / length), dir = curve.getTangentAt(u).normalize();
      at.copy(curve.getPointAt(u)).addScaledVector(dir, Math.max(0, z));
      rings.set(key, [at.clone(), q.setFromUnitVectors(Z, dir).clone()]);
    }
    const [middle, turn] = rings.get(key);
    v.z = 0;
    v.applyQuaternion(turn).add(middle);
    position.setXYZ(i, v.x, v.y, v.z);
    v.fromBufferAttribute(rest.normal, i).applyQuaternion(turn);
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  position.needsUpdate = normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
