// The GlowFlora lily: the finished fold, from its 3D export, on a 100 mm sheet. It points at +z, with its closed point at the origin.
// scripts/make-lily.mjs makes the data of each shape. The faces are one-sided and carry their own normals.
import * as THREE from "three";
import * as pointed from "./lily-pointed.js";

/** The shapes of the sheet: pointed corners, or rounded corners with a hole in the center. The second one loads when it is picked. */
export const TIPS = ["pointed", "rounded"];
const shapes = { pointed: shapeOf(pointed) };
export const loadLily = async (tips) => (shapes[tips] ??= shapeOf(await import(`./lily-${tips}.js`)));
/** The shape that is here already */
export const POINTED = shapes.pointed;

function shapeOf(data) {
  const { rise, turns, at } = data.outline;
  return {
    height: data.height, across: data.across,              // mm
    geometry: geometryOf(data),
    folds: foldsOf(data.folds),
    /** The closed part: how far its outside is from the axis, at height z (up to 16 mm) and angle a. 0 where there is no flower. */
    radius(z, a) {
      if (z < 0) return 0;
      const h = Math.min(z / rise, at.length - 1), k = (((a / (Math.PI * 2)) % 1) + 1) % 1 * turns;
      const i = Math.min(Math.floor(h), at.length - 2), j = Math.floor(k), u = h - i, v = k - j, r = (row, n) => at[row][n % turns] / 100;
      return (r(i, j) * (1 - v) + r(i, j + 1) * v) * (1 - u) + (r(i + 1, j) * (1 - v) + r(i + 1, j + 1) * v) * u;
    },
  };
}
/** Heat shrink over the seam where the closed base of the lily comes down over a stem. r: the stem's radius. point, from and to: the height of
 *  the lily's closed point and of the two ends, from the tip of the stem. It is tight on the stem and gets wider over the flower, never thinner. */
export function sleeveGeometry(lily, { r: stem, point, from, to, wall }) {
  const turns = 32, pos = [], idx = [];
  const zs = [from];
  for (let z = from + 0.05; z < to; z += 0.25) zs.push(z);
  zs.push(to);
  const ring = zs.length + 2;
  for (let k = 0; k <= turns; k++) {
    // over the lily it is square like the lily, so it lies on the flat sides too
    const a = (k / turns) * Math.PI * 2, under = (z) => Math.max(stem, lily.radius(z - point, a));
    // the sleeve can't follow a sharp step: it spans it over about a millimetre, and never cuts into what is inside
    const over = (z) => { let sum = 0, n = 0; for (let d = -1; d <= 1.001; d += 0.125) { sum += under(z + d); n++; } return Math.max(sum / n, under(z) + 0.04) + wall; };
    const prof = [[under(from) + 0.04, from], ...zs.map((z) => [over(z), z]), [under(to + 0.05) - 0.05, to + 0.05]];      // the cut edges, down onto what is inside
    for (const [r, z] of prof) pos.push(r * Math.cos(a), r * Math.sin(a), z);
    if (k < turns) for (let i = 0; i < ring - 1; i++) { const p = k * ring + i, q = p + ring; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** The light and shadow of the folds, worked out on the shape by scripts/make-lily.mjs. Red: how much of the room's light gets to a place.
 *  Green: how much of the light in the flower comes through to it. Left half: the side of the sheet that is out; right half: the other side. */
function foldsOf({ size, data }) {
  const two = unpack(Uint8Array, data), rgba = new Uint8Array(size * size * 2 * 4);
  for (let i = 0; i < size * size * 2; i++) rgba.set([two[i * 2] * 255 / 252, two[i * 2 + 1] * 255 / 252, 0, 255], i * 4);
  const map = new THREE.DataTexture(rgba, size * 2, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.channel = 2;
  map.needsUpdate = true;
  return map;
}
function unpack(Type, text) { return new Type(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer); }
function geometryOf(data) {
  const index = unpack(Uint16Array, data.index), g = new THREE.BufferGeometry(), grain = new Float32Array(index.length * 2);
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(unpack(Int16Array, data.position), (v) => v / 200), 3));
  // the normals are exact to a hundredth of a degree: gloss shows every step that is coarser
  const two = unpack(Int16Array, data.normal), normal = new Float32Array((two.length / 2) * 3), n = new THREE.Vector3();
  for (let i = 0; i < two.length / 2; i++) {
    let x = two[i * 2] / 32767, y = two[i * 2 + 1] / 32767;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
    n.set(x, y, z).normalize().toArray(normal, i * 3);
  }
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(unpack(Uint16Array, data.sheet), (v) => v / 10000), 2));   // the place on the flat sheet
  g.setIndex(new THREE.BufferAttribute(index, 1));
  const flat = g.toNonIndexed(), p = flat.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3();
  // the grain of the print lies in each face, level with the ground: its own coordinates, uv1
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c).normalize();
    across.set(-b.y, b.x, 0); if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    up.crossVectors(b, across.normalize());
    for (let k = i; k < i + 3; k++) { a.fromBufferAttribute(p, k); grain[k * 2] = a.dot(across) / 8; grain[k * 2 + 1] = a.dot(up) / 8; }
  }
  flat.setAttribute("uv1", new THREE.BufferAttribute(grain, 2));
  // which side of the sheet a face is: seen from its front, the other side lies mirrored on the sheet. Its place in the map of the folds: uv2
  const sheet = flat.attributes.uv, folds = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const [u, v] = [sheet.getX(i), sheet.getY(i)], side = (sheet.getX(i + 1) - u) * (sheet.getY(i + 2) - v) - (sheet.getX(i + 2) - u) * (sheet.getY(i + 1) - v) < 0 ? 1 : 0;
    for (let k = i; k < i + 3; k++) { folds[k * 2] = (Math.min(0.997, Math.max(0.003, sheet.getX(k))) + side) / 2; folds[k * 2 + 1] = sheet.getY(k); }
  }
  flat.setAttribute("uv2", new THREE.BufferAttribute(folds, 2));
  flat.computeBoundingSphere();
  return flat;
}

/** One white pixel. The petals are one even material: the thin hinge lines and edge bands of the sheet do not show. A material needs a map to know the place on the flat sheet. */
export function plainMap() {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
