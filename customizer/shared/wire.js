// The wireframe view of Explore: the net of lines that a part is made of, and nothing between them. The real nets are so fine that a case would look
// solid again, so each part gets a coarser one: corners that lie close together count as one (CELL), and a line runs where they were joined.
import * as THREE from "three";

const CELL = 1 / 55;                                         // of the longest side of the product
const done = new WeakMap();                                  // geometry -> its net

/** the net of one mesh. most: how close two corners are to count as one, in the frame of the mesh. Less for a small part, or nothing of it was left */
function netOf(g, most) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, cell = Math.min(most, Math.max(max.x - min.x, max.y - min.y, max.z - min.z, 1e-6) / 3);
  const p = g.attributes.position, had = done.get(g);
  if (had && had.version === p.version && had.cell === cell) return had.net;
  const index = g.index, n = index ? index.count : p.count, at = new Uint32Array(p.count), cells = new Map(), sum = [], edges = new Set();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = (Math.round((x - min.x) / cell) * 4096 + Math.round((y - min.y) / cell)) * 4096 + Math.round((z - min.z) / cell);
    let k = cells.get(key);
    if (k === undefined) { cells.set(key, k = sum.length); sum.push([0, 0, 0, 0]); }
    const s = sum[k];
    s[0] += x; s[1] += y; s[2] += z; s[3]++;
    at[i] = k;
  }
  const many = sum.length, join = (a, b) => { if (a !== b) edges.add(a < b ? a * many + b : b * many + a); };
  for (let i = 0; i + 2 < n; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at[index ? index.getX(i + k) : i + k]);
    if (a === b && b === c) continue;
    join(a, b); join(b, c); join(c, a);
  }
  const out = new Float32Array(edges.size * 6), put = (k, o) => { const s = sum[k]; for (let q = 0; q < 3; q++) out[o + q] = s[q] / s[3]; };
  let o = 0;
  for (const e of edges) { put(Math.floor(e / many), o); put(e % many, o + 3); o += 6; }
  const net = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(out, 3));
  done.set(g, { version: p.version, cell, net });
  return net;
}

/** @returns {(on: boolean) => void}   shows the product as its lines, or as it is. On again after new parts: they get lines too */
export function createWire(stage) {
  const lines = new Map(), was = new Map(), color = new THREE.Color(), size = new THREE.Vector3();
  let on = false;
  function draw(m, long) {
    const mat = m.material, scale = m.getWorldScale(size).x || 1;
    // the color of the part, light enough to see on the dark
    color.copy(mat.color ?? color.set(0xffffff));
    if (mat.emissive) color.add(mat.emissive);
    const top = Math.max(color.r, color.g, color.b, 1e-3);
    color.multiplyScalar(Math.min(1, 1 / top)).lerp(new THREE.Color(1, 1, 1), 0.3 * (1 - Math.min(1, top)));
    const l = lines.get(m) ?? new THREE.LineSegments(undefined, new THREE.LineBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false }));
    l.material.color.copy(color);
    l.geometry = netOf(m.geometry, (long * CELL) / scale);
    l.userData.version = m.geometry.attributes.position.version;
    l.visible = l.geometry.attributes.position.count > 0;    // a stand-in for a part that is still to come has no lines
    if (!lines.has(m)) { lines.set(m, l); m.add(l); }
  }
  let long = 100;
  // a stem that bends takes its lines along
  stage.onDraw(() => { if (on) for (const [m, l] of lines) if (m.geometry.attributes.position.version !== l.userData.version) draw(m, long); });
  return (want) => {
    on = want;
    if (!on) {
      for (const [m, l] of lines) { m.remove(l); l.material.dispose(); }
      for (const [mat, { visible, wireframe }] of was) Object.assign(mat, { visible, wireframe });
      lines.clear(); was.clear();
      return;
    }
    const box = new THREE.Box3(), all = [];
    stage.device.updateMatrixWorld(true);
    stage.device.traverse((m) => { if (m.isMesh && !Array.isArray(m.material) && m.geometry.attributes.position?.count) all.push(m); });
    for (const p of Object.values(stage.parts)) if (p.ready && p.group.visible) box.expandByObject(p.group);
    if (!box.isEmpty()) { box.getSize(size); long = Math.max(size.x, size.y, size.z); }
    for (const m of all) {
      const { material: mat } = m, { visible, wireframe } = mat;
      if (!was.has(mat)) was.set(mat, { visible, wireframe });
      if (!was.get(mat).visible) continue;                   // it does not show at all
      if (m.isInstancedMesh) mat.wireframe = true; else { draw(m, long); mat.visible = false; }
    }
  };
}
