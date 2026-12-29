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
  flat.computeBoundingSphere();
  return flat;
}

// The hinges of the printed sheet, in mm on the 100 mm sheet: from x, y to x, y, and how wide. They are thin, so they look a little darker,
// and more light comes through them.
export const HINGES = [[22.69,9.31,32.07,7.28,1.2],[22.69,9.31,29.68,19.65,1.2],[22.69,9.31,0,0,1.2],[22.69,9.31,35.05,14.38,1.2],[32.07,7.28,29.01,0,0.8],[32.07,7.28,35.05,14.38,0.8],[32.07,7.28,35.21,6.59,0.8],[24.68,24.68,29.68,19.65,0.8],[24.68,24.68,19.65,29.68,0.8],[24.68,24.68,0,0,0.8],[24.68,24.68,47.92,47.92,0.8],[29.68,19.65,35.05,14.38,0.8],[29.68,19.65,48.37,47.56,1.2],[9.31,22.69,19.65,29.68,1.2],[9.31,22.69,0,0,1.2],[9.31,22.69,7.28,32.07,1.2],[9.31,22.69,14.38,35.05,1.2],[19.65,29.68,14.38,35.05,0.8],[19.65,29.68,47.56,48.37,1.2],[7.28,32.07,0,29.01,0.8],[7.28,32.07,6.59,35.21,0.8],[7.28,32.07,14.38,35.05,0.8],[6.59,35.21,0,35.35,0.8],[6.59,35.21,7.32,38.37,0.8],[6.59,35.21,14.38,35.05,0.8],[7.32,38.37,0,41.81,0.8],[7.32,38.37,8.08,41.6,0.8],[7.32,38.37,14.38,35.05,0.8],[8.08,41.6,14.19,42.83,1.2],[8.08,41.6,0,50,0.8],[8.08,41.6,14.38,35.05,0.8],[14.21,50,14.19,42.83,0.8],[14.21,50,14.19,57.17,0.8],[14.21,50,0,50,0.8],[14.21,50,47.06,50,0.8],[14.19,42.83,14.38,35.05,0.8],[14.19,42.83,47.12,49.42,1.2],[8.08,58.4,14.19,57.17,1.2],[8.08,58.4,0,50,0.8],[8.08,58.4,7.32,61.63,0.8],[8.08,58.4,14.38,64.95,0.8],[14.19,57.17,14.38,64.95,0.8],[14.19,57.17,47.12,50.58,1.2],[7.32,61.63,0,58.19,0.8],[7.32,61.63,6.59,64.79,0.8],[7.32,61.63,14.38,64.95,0.8],[6.59,64.79,0,64.65,0.8],[6.59,64.79,7.28,67.93,0.8],[6.59,64.79,14.38,64.95,0.8],[7.28,67.93,0,70.99,0.8],[7.28,67.93,9.31,77.31,1.2],[7.28,67.93,14.38,64.95,0.8],[9.31,77.31,19.65,70.32,1.2],[9.31,77.31,0,100,1.2],[9.31,77.31,14.38,64.95,1.2],[24.68,75.32,19.65,70.32,0.8],[24.68,75.32,29.68,80.35,0.8],[24.68,75.32,0,100,0.8],[24.68,75.32,47.92,52.08,0.8],[19.65,70.32,14.38,64.95,0.8],[19.65,70.32,47.56,51.63,1.2],[22.69,90.69,29.68,80.35,1.2],[22.69,90.69,0,100,1.2],[22.69,90.69,32.07,92.72,1.2],[22.69,90.69,35.05,85.62,1.2],[29.68,80.35,35.05,85.62,0.8],[29.68,80.35,48.37,52.44,1.2],[32.07,92.72,29.01,100,0.8],[32.07,92.72,35.05,85.62,0.8],[32.07,92.72,35.21,93.41,0.8],[14.38,35.05,47.28,48.87,0.8],[14.38,64.95,47.28,51.13,0.8],[35.05,14.38,35.21,6.59,0.8],[35.05,14.38,38.37,7.32,0.8],[35.05,14.38,41.6,8.08,0.8],[35.05,14.38,42.83,14.19,0.8],[35.05,14.38,48.87,47.28,0.8],[35.05,85.62,35.21,93.41,0.8],[35.05,85.62,38.37,92.68,0.8],[35.05,85.62,42.83,85.81,0.8],[35.05,85.62,41.6,91.92,0.8],[35.05,85.62,48.87,52.72,0.8],[35.21,6.59,35.35,0,0.8],[35.21,6.59,38.37,7.32,0.8],[35.21,93.41,35.35,100,0.8],[35.21,93.41,38.37,92.68,0.8],[38.37,7.32,41.81,0,0.8],[38.37,7.32,41.6,8.08,0.8],[38.37,92.68,41.81,100,0.8],[38.37,92.68,41.6,91.92,0.8],[41.6,8.08,42.83,14.19,1.2],[41.6,8.08,50,0,0.8],[42.83,14.19,50,14.21,0.8],[42.83,14.19,49.42,47.12,1.2],[42.83,85.81,41.6,91.92,1.2],[42.83,85.81,50,85.78,0.8],[42.83,85.81,49.42,52.88,1.2],[41.6,91.92,50,100,0.8],[50,14.21,57.17,14.19,0.8],[50,14.21,50,0,0.8],[50,14.21,50,47.06,0.8],[50,85.78,57.17,85.81,0.8],[50,85.78,50,100,0.8],[50,85.78,50,52.94,0.8],[57.17,14.19,58.4,8.08,1.2],[57.17,14.19,64.95,14.38,0.8],[57.17,14.19,50.58,47.12,1.2],[58.4,8.08,50,0,0.8],[58.4,8.08,64.95,14.38,0.8],[58.4,8.08,61.63,7.32,0.8],[64.95,14.38,61.63,7.32,0.8],[64.95,14.38,70.32,19.65,0.8],[64.95,14.38,64.79,6.59,0.8],[64.95,14.38,67.93,7.28,0.8],[64.95,14.38,77.31,9.31,1.2],[64.95,14.38,51.13,47.28,0.8],[57.17,85.81,64.95,85.62,0.8],[57.17,85.81,58.4,91.92,1.2],[57.17,85.81,50.58,52.88,1.2],[64.95,85.62,58.4,91.92,0.8],[64.95,85.62,61.63,92.68,0.8],[64.95,85.62,70.32,80.35,0.8],[64.95,85.62,64.79,93.41,0.8],[64.95,85.62,77.31,90.69,1.2],[64.95,85.62,67.93,92.72,0.8],[64.95,85.62,51.13,52.72,0.8],[58.4,91.92,50,100,0.8],[58.4,91.92,61.63,92.68,0.8],[61.63,92.68,58.19,100,0.8],[61.63,92.68,64.79,93.41,0.8],[61.63,7.32,58.19,0,0.8],[61.63,7.32,64.79,6.59,0.8],[70.32,19.65,75.32,24.68,0.8],[70.32,19.65,77.31,9.31,1.2],[70.32,19.65,51.63,47.56,1.2],[75.32,24.68,80.35,29.68,0.8],[75.32,24.68,100,0,0.8],[75.32,24.68,52.08,47.92,0.8],[80.35,29.68,90.69,22.69,1.2],[80.35,29.68,85.62,35.05,0.8],[80.35,29.68,52.44,48.37,1.2],[85.81,42.83,85.78,50,0.8],[85.81,42.83,91.92,41.6,1.2],[85.81,42.83,85.62,35.05,0.8],[85.81,42.83,52.88,49.42,1.2],[85.78,50,85.81,57.17,0.8],[85.78,50,100,50,0.8],[85.78,50,52.94,50,0.8],[85.81,57.17,85.62,64.95,0.8],[85.81,57.17,91.92,58.4,1.2],[85.81,57.17,52.88,50.58,1.2],[85.62,64.95,80.35,70.32,0.8],[85.62,64.95,90.69,77.31,1.2],[85.62,64.95,91.92,58.4,0.8],[85.62,64.95,92.68,61.63,0.8],[85.62,64.95,93.41,64.79,0.8],[85.62,64.95,92.72,67.93,0.8],[85.62,64.95,52.72,51.13,0.8],[80.35,70.32,75.32,75.32,0.8],[80.35,70.32,90.69,77.31,1.2],[80.35,70.32,52.44,51.63,1.2],[75.32,75.32,70.32,80.35,0.8],[75.32,75.32,100,100,0.8],[75.32,75.32,52.08,52.08,0.8],[70.32,80.35,77.31,90.69,1.2],[70.32,80.35,51.63,52.44,1.2],[64.79,6.59,64.65,0,0.8],[64.79,6.59,67.93,7.28,0.8],[64.79,93.41,64.65,100,0.8],[64.79,93.41,67.93,92.72,0.8],[67.93,7.28,70.99,0,0.8],[67.93,7.28,77.31,9.31,1.2],[77.31,9.31,100,0,1.2],[77.31,90.69,67.93,92.72,1.2],[77.31,90.69,100,100,1.2],[67.93,92.72,70.99,100,0.8],[90.69,22.69,100,0,1.2],[90.69,22.69,92.72,32.07,1.2],[90.69,22.69,85.62,35.05,1.2],[100,100,90.69,77.31,1.2],[90.69,77.31,92.72,67.93,1.2],[92.72,32.07,93.41,35.21,0.8],[92.72,32.07,85.62,35.05,0.8],[92.72,32.07,100,29.01,0.8],[93.41,35.21,92.68,38.37,0.8],[93.41,35.21,85.62,35.05,0.8],[93.41,35.21,100,35.35,0.8],[92.68,38.37,91.92,41.6,0.8],[92.68,38.37,85.62,35.05,0.8],[92.68,38.37,100,41.81,0.8],[91.92,41.6,85.62,35.05,0.8],[91.92,41.6,100,50,0.8],[85.62,35.05,52.72,48.87,0.8],[91.92,58.4,100,50,0.8],[91.92,58.4,92.68,61.63,0.8],[92.68,61.63,93.41,64.79,0.8],[92.68,61.63,100,58.19,0.8],[93.41,64.79,92.72,67.93,0.8],[93.41,64.79,100,64.65,0.8],[92.72,67.93,100,70.99,0.8]];
export const HINGE_TONE = 226;                              // of 255
export function hingeMap() {
  const n = 1024, k = n / 100, c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = c.height = n;
  g.fillStyle = "#fff"; g.fillRect(0, 0, n, n);
  g.strokeStyle = `rgb(${HINGE_TONE}, ${HINGE_TONE}, ${HINGE_TONE})`;
  for (const [x, y, u, v, wide] of HINGES) { g.lineWidth = wide * k; g.beginPath(); g.moveTo(x * k, y * k); g.lineTo(u * k, v * k); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;                                          // y runs down the sheet, as in the model
  t.anisotropy = 4;
  return t;
}
