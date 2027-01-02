// The edges of a polytope, closed. An ornament prints flat and folds, so there is a slit of 0.3 to 1 mm between two panels along each edge. On the page light
// showed through it as broken bright lines (Skyler, Dec 30: "small gaps between the panels"). A thin bar of the frame's own color now fills each edge, just
// under the faces, so two panels meet in one clean line, and the corners, which are cut off a little in the print, come to a point. It is only drawn: the print files keep their slits, which the folds and the snaps need.
import * as THREE from "three";

const UNDER = 0.006;                                       // mm below the faces: a panel lies on the bar, and the step is too low for the side of the panel to catch the light

/** the outside planes of a folded frame: { n, d }, as many as it has sides */
export function facesOf(geometry, sides) {
  const p = geometry.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), found = new Map(), out = [];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); n.crossVectors(b, c);
    const size = n.length();
    if (size < 1e-6) continue;
    n.divideScalar(size);
    const d = n.dot(a), key = [n.x, n.y, n.z, d / 2].map((v) => Math.round(v * 10)).join(), had = found.get(key);
    if (!had) found.set(key, { n: n.clone(), d, size, most: size });
    else { had.size += size; if (size > had.most) Object.assign(had, { n: n.clone(), d, most: size }); }      // the points are rounded, so the largest triangle knows best
  }
  for (const f of [...found.values()].sort((x, y) => y.size - x.size)) {
    if (out.length === sides) break;
    if (out.some((o) => o.n.dot(f.n) > 0.99)) continue;
    let far = -Infinity;
    for (let i = 0; i < p.count; i++) far = Math.max(far, a.fromBufferAttribute(p, i).dot(f.n));
    if (far - f.d < 0.3) out.push({ n: f.n, d: f.d });     // not the inside of a panel
  }
  return out;
}

/** One geometry with a bar in each edge. planes: the outside of each face. frames: the panels, to find the corner that is open for the stem.
 *  half: how far a panel can stay from its edge. hole: the radius of the opening in that corner; the bars start
 *  a little further out, under the joint of the stem. */
export function edgeBars(planes, frames, { half, hole }) {
  const corners = [], m = new THREE.Matrix3(), v = new THREE.Vector3(), middle = new THREE.Vector3(), pos = [];
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let k = j + 1; k < planes.length; k++) {
    const [a, b, c] = [planes[i], planes[j], planes[k]];
    m.set(...a.n.toArray(), ...b.n.toArray(), ...c.n.toArray());
    if (Math.abs(m.determinant()) < 1e-3) continue;
    v.set(a.d, b.d, c.d).applyMatrix3(m.invert());
    if (planes.every((f) => f.n.dot(v) < f.d + 0.1) && !corners.some((q) => q.at.distanceTo(v) < 0.5)) corners.push({ at: v.clone(), near: Infinity });
  }
  for (const c of corners) middle.addScaledVector(c.at, 1 / corners.length);
  for (const g of frames) for (let i = 0, p = g.attributes.position; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const c of corners) c.near = Math.min(c.near, c.at.distanceTo(v)); }
  const quad = (a, b, c, d) => pos.push(...[a, b, c, a, c, d].flatMap((q) => q.toArray()));
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) {
    const ends = corners.filter((c) => [planes[i], planes[j]].every((f) => Math.abs(f.n.dot(c.at) - f.d) < 0.1));
    if (ends.length !== 2) continue;
    const out = planes[i].n.clone().add(planes[j].n).normalize(), length = ends[0].at.distanceTo(ends[1].at);
    const rings = ends.map(({ at, near }, e) => {
      const along = ends[1 - e].at.clone().sub(at).normalize(), axis = at.clone().sub(middle).normalize(), open = near > hole * 0.6;
      const from = open ? (hole * 1.15) / Math.hypot(...along.clone().cross(axis).toArray()) : 0, start = at.clone().addScaledVector(out, -UNDER).addScaledVector(along, from);
      /** into the face with this plane, square to the edge; at a corner the bar gets narrow, so it stays on its face */
      const into = ({ n }) => { const u = n.clone().cross(along).normalize(); if (u.dot(out) > 0) u.negate(); return u; };
      const slope = open ? 0 : 1 / Math.tan(cornerAngle(corners, planes[i], at) / 2), side = (f, wide, deep = 0) => start.clone().addScaledVector(into(f), wide).addScaledVector(along, Math.min(wide * slope, length * 0.4)).addScaledVector(f.n, -deep);
      // a and b: just past the slit. a2 and b2: a little further and well below, so the end of the bar never shows through the panel
      return { top: start, a: side(planes[i], half), b: side(planes[j], half), a2: side(planes[i], half + 0.15, 0.1), b2: side(planes[j], half + 0.15, 0.1), in: start.clone().addScaledVector(axis, open ? 0 : -1).addScaledVector(out, open ? -1 : 0), open };
    });
    let [s, t] = rings;
    // outward: the first face is on the side of its own plane
    if (s.top.clone().sub(s.a).cross(t.top.clone().sub(s.top)).dot(planes[i].n) < 0) [s, t] = [t, s];
    quad(s.a, s.top, t.top, t.a); quad(s.top, s.b, t.b, t.top); quad(s.a2, s.a, t.a, t.a2); quad(s.b, s.b2, t.b2, t.b); quad(s.b2, s.in, t.in, t.b2); quad(s.in, s.a2, t.a2, t.in);
    for (const [r, turn] of [[s, 0], [t, 1]]) for (const [a, b] of [[r.b2, r.b], [r.b, r.top], [r.top, r.a], [r.a, r.a2]]) pos.push(...(turn ? [r.in, b, a] : [r.in, a, b]).flatMap((q) => q.toArray()));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** the angle of this face at this corner */
function cornerAngle(corners, { n, d }, at) {
  const [a, b] = corners.filter((c) => c.at !== at && Math.abs(n.dot(c.at) - d) < 0.1).sort((x, y) => x.at.distanceTo(at) - y.at.distanceTo(at)).map((c) => c.at.clone().sub(at));
  return a.angleTo(b);
}
