// The rubber cover of the USB port, opened as a hand would: you pull it out by its top edge, it tips over, and it hangs on its strap below the port.
//
// The strap is drawn (scripts/make-sprout-cover.mjs): a pin in the hole under the port, and a flat strap folded up along the wall to the cover. The
// pin stays in its hole. The strap bends along a curve from the pin to wherever the cover is. The way it hangs is an estimate, not a test with rubber.
// All in the frame of the case, in mm: x out of the case, z up. The model has no normals of its own, so only its points move.
import * as THREE from "three";

const PIN = [27.6, -1], JOIN = [28.3, 1.62];                 // [x, z] where the strap starts, and where it meets the cover
const WAY = [[28.3, 1.62], [33.2, 1.4], [30.9, -2.1]], TIP = 1.85;          // the way of that join, and how far the cover tips over, in radians
const part = (v, a, b) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
/** the middle line of the folded strap, from the pin to the cover, as in the maker */
const FOLDED = (() => {
  const p = [[27.6, -1], [28.22, -1]];
  for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; p.push([28.22 + 0.4 * Math.sin(a), -0.6 - 0.4 * Math.cos(a)]); }
  p.push([28.62, 0.5]);
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; p.push([28.3 + 0.32 * Math.cos(a), 1.3 + 0.32 * Math.sin(a)]); }
  return p;
})();
const LONG = FOLDED.reduce((l, p, i) => (i ? [...l, l[i - 1] + Math.hypot(p[0] - FOLDED[i - 1][0], p[1] - FOLDED[i - 1][1])] : [0]), []);

/** where a point of the strap is on its folded line: how far along, 0 to 1, and how far to the left of it */
function onStrap(x, z) {
  let best = [Infinity];
  for (let i = 1; i < FOLDED.length; i++) {
    const [ax, az] = FOLDED[i - 1], dx = FOLDED[i][0] - ax, dz = FOLDED[i][1] - az, l = Math.hypot(dx, dz), u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (l * l)));
    const ox = x - ax - dx * u, oz = z - az - dz * u, far = Math.hypot(ox, oz);
    if (far < best[0]) best = [far, (LONG[i - 1] + l * u) / LONG.at(-1), (dx * oz - dz * ox) / l];
  }
  return best.slice(1);
}

/** Returns open(v): 0 shut, 1 hanging open. */
export function makeUsbCover(mesh) {
  const at = mesh.geometry.attributes.position, shut = Float32Array.from(at.array), kind = new Uint8Array(at.count), along = new Float32Array(at.count), left = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = shut.subarray(i * 3, i * 3 + 3);
    if (z < 0 && x <= PIN[0] + 0.01) continue;               // the pin
    kind[i] = z < 1.25 || (x > 28.4 && z < 1.95 && Math.abs(y) < 1.22) ? 1 : 2;
    if (kind[i] === 1) [along[i], left[i]] = onStrap(x, z);
  }
  const bezier = (p, u) => { const w = 1 - u; return p.length === 3 ? [0, 1].map((k) => w * w * p[0][k] + 2 * w * u * p[1][k] + u * u * p[2][k]) : [0, 1].map((k) => w ** 3 * p[0][k] + 3 * w * w * u * p[1][k] + 3 * w * u * u * p[2][k] + u ** 3 * p[3][k]); };
  return (v) => {
    const join = bezier(WAY, part(v, 0, 1)), a = TIP * part(v, 0.22, 1), c = Math.cos(a), s = Math.sin(a), loose = part(v, 0, 0.4);
    const line = [PIN, [PIN[0] + 1.7, PIN[1]], [join[0] + c * 1.3, join[1] - s * 1.3], join];      // out of the hole, and into the outer face of the cover
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = shut.subarray(i * 3, i * 3 + 3);
      if (!kind[i]) continue;
      let to;
      if (kind[i] === 2) { const dx = x - JOIN[0], dz = z - JOIN[1]; to = [join[0] + dx * c + dz * s, join[1] - dx * s + dz * c]; }
      else {
        const p = bezier(line, along[i]), q = bezier(line, Math.min(1, along[i] + 0.01)), o = bezier(line, Math.max(0, along[i] - 0.01)), l = Math.hypot(q[0] - o[0], q[1] - o[1]), tx = (q[0] - o[0]) / l, tz = (q[1] - o[1]) / l;
        to = [p[0] - tz * left[i], p[1] + tx * left[i]].map((n, k) => (k ? z : x) + (n - (k ? z : x)) * loose);
      }
      at.setXYZ(i, to[0], y, to[1]);
    }
    at.needsUpdate = true;
    mesh.geometry.boundingBox = null; mesh.geometry.computeBoundingSphere();
  };
}
