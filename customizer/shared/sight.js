// Is a place on the model in sight, or is something in front of it? The tags ask this while you turn the model, so it has to be quick: testing every
// triangle of a grown case takes a tenth of a second. So each mesh gets a tree of boxes, made the first time it is asked about, and a look goes through
// a few dozen triangles only.
import * as THREE from "three";

const LEAF = 6;                                             // triangles in the smallest box
/** the tree of a geometry: boxes (6 numbers each), and for each box where its triangles are, or its second child */
function treeOf(geometry) {
  const at = geometry.attributes.position, had = geometry.userData.tree;
  if (had?.version === at.version) return had;
  const index = geometry.index?.array, count = Math.floor((index?.length ?? at.count) / 3), p = at.array, tri = new Float32Array(count * 9), mid = new Float32Array(count * 3), order = new Uint32Array(count);
  for (let f = 0; f < count; f++) {
    order[f] = f;
    for (let k = 0; k < 3; k++) { const i = (index ? index[f * 3 + k] : f * 3 + k) * 3; for (let c = 0; c < 3; c++) { tri[f * 9 + k * 3 + c] = p[i + c]; mid[f * 3 + c] += p[i + c] / 3; } }
  }
  const boxes = [], from = [], many = [];                    // many: 0 for a box with two others in it; then from is where the second one is
  (function split(lo, hi) {
    const me = from.length, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], m = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = lo; i < hi; i++) {
      const f = order[i];
      for (let k = 0; k < 9; k++) { const v = tri[f * 9 + k], c = k % 3; if (v < b[c]) b[c] = v; if (v > b[c + 3]) b[c + 3] = v; }
      for (let c = 0; c < 3; c++) { const v = mid[f * 3 + c]; if (v < m[c]) m[c] = v; if (v > m[c + 3]) m[c + 3] = v; }
    }
    boxes.push(...b); from.push(lo); many.push(hi - lo);
    if (hi - lo <= LEAF) return;
    const size = [0, 1, 2].map((c) => m[c + 3] - m[c]), axis = size.indexOf(Math.max(...size)), half = (m[axis] + m[axis + 3]) / 2;
    let i = lo, j = hi - 1;
    while (i <= j) { if (mid[order[i] * 3 + axis] < half) i++; else { const o = order[i]; order[i] = order[j]; order[j--] = o; } }
    if (i === lo || i === hi) i = (lo + hi) >> 1;           // all in one place
    many[me] = 0;
    split(lo, i);
    from[me] = from.length;
    split(i, hi);
  })(0, count);
  return (geometry.userData.tree = { version: at.version, tri, order, boxes: Float32Array.from(boxes), from: Uint32Array.from(from), many: Uint32Array.from(many) });
}
const inverse = new THREE.Matrix4(), O = new THREE.Vector3(), E = new THREE.Vector3(), H = new THREE.Vector3(), stack = new Uint32Array(128);
/** true when the straight way from a to b (in the world) runs into this mesh; not counting the last bit of it, slack mm */
export function blocks(mesh, a, b, slack) {
  if (!mesh.geometry.attributes.position.count) return false;
  const { tri, order, boxes, from, many } = treeOf(mesh.geometry);
  const planes = mesh.material.clippingPlanes, far = 1 - slack / Math.max(slack, a.distanceTo(b));
  inverse.copy(mesh.matrixWorld).invert();
  O.copy(a).applyMatrix4(inverse); E.copy(b).applyMatrix4(inverse).sub(O);
  const o = [O.x, O.y, O.z], d = [E.x, E.y, E.z], inv = d.map((v) => 1 / (v || 1e-12));
  let n = 0;
  stack[n++] = 0;
  while (n) {
    const i = stack[--n], k = i * 6;
    let t0 = 0, t1 = far;
    for (let c = 0; c < 3; c++) { const u = (boxes[k + c] - o[c]) * inv[c], v = (boxes[k + c + 3] - o[c]) * inv[c]; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
    if (t0 > t1) continue;
    if (!many[i]) { stack[n++] = from[i]; stack[n++] = i + 1; continue; }
    for (let j = from[i]; j < from[i] + many[i]; j++) {
      // Moeller and Trumbore: where the line meets the plane of the triangle, and if that is inside it
      const f = order[j] * 9, ax = tri[f], ay = tri[f + 1], az = tri[f + 2], ux = tri[f + 3] - ax, uy = tri[f + 4] - ay, uz = tri[f + 5] - az, vx = tri[f + 6] - ax, vy = tri[f + 7] - ay, vz = tri[f + 8] - az;
      const px = d[1] * vz - d[2] * vy, py = d[2] * vx - d[0] * vz, pz = d[0] * vy - d[1] * vx, det = ux * px + uy * py + uz * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const t = (vx * qx + vy * qy + vz * qz) / det;
      if (t <= 0 || t >= far) continue;
      if (planes?.some((c) => c.distanceToPoint(H.copy(b).sub(a).multiplyScalar(t).add(a)) < 0)) continue;      // cut away
      return true;
    }
  }
  return false;
}
