// The picture of the product for a browser that can't draw in 3D (Skyler, Dec 30: "show a visualization that's not 3D in that circumstance").
// It is the same scene as the real one, with everything you pick, drawn by the processor into a plain picture. So nothing has to be kept up to
// date by hand, and you can still turn the product. It costs time: a rough picture while something moves, and a fine one when it rests.
//
// The light is worked out at the corners of the triangles: the lamps of the room, its soft boxes, and the light of the product itself, with
// the same numbers as the shaders have (they are read from the materials). What it leaves out: the mirror in the floor, the grain of the print,
// the moving rainbow of the holographic finishes, and shadows other than those of the lamp in the lily.
import * as THREE from "three";

const PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const SHOWN = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });

// ---------------------------------------------------------------- the room: the same dome and soft boxes as studioEnvironment() in stage.js
const DOME = (() => {                                        // the light of the dome that a face gets, for 65 slopes of the face
  const sky = (z) => { const k = step(0.35, 1, z * 0.5 + 0.5); return [0.02 + 0.34 * k, 0.016 + 0.319 * k, 0.013 + 0.292 * k]; };
  return Array.from({ length: 65 }, (_, i) => {
    const nz = i / 32 - 1, nx = Math.sqrt(1 - nz * nz), sum = [0, 0, 0];
    let all = 0;
    for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) {
      const z = (b + 0.5) / 12 - 1, c = nx * Math.sqrt(1 - z * z) * Math.cos(((a + 0.5) * PI) / 12) + nz * z;
      if (c <= 0) continue;
      sky(z).forEach((v, k) => (sum[k] += v * c)); all += c;
    }
    return sum.map((v) => v / all);
  });
})();
const box = (power, size, [x, y, z], tint) => { const far = Math.hypot(x, y, z), c = new THREE.Color(tint); return { d: [x / far, y / far, z / far], wide: (size * 0.456) / (far * far), light: [c.r, c.g, c.b].map((v) => v * power * 1.35) }; };
const BOXES = [box(3.2, 880, [0, 0, 42], 0xfff6ea), box(2.2, 360, [-40, -22, 14], 0xfff2e2), box(1.2, 260, [38, 26, 10], 0xffe0d0)];

// ---------------------------------------------------------------- what is read from the materials and the pictures on them
const probes = new WeakMap();
/** the numbers that the shader of a material gets: a material with a shader of its own hands them out here as it does to three.js */
function uniformsOf(m) {
  if (!probes.has(m)) {
    const sh = { uniforms: {}, vertexShader: "", fragmentShader: "" };
    try { m.onBeforeCompile(sh); } catch { /* it has none that count here */ }
    probes.set(m, sh.uniforms);
  }
  return probes.get(m);
}
const pixels = new WeakMap();
/** the colors of a texture as { w, h, data, flip }, with smaller copies for places that are far away */
function pixelsOf(t) {
  const had = pixels.get(t);
  if (had && had.version === t.version) return had;
  let { data, width: w, height: h } = t.image ?? {}, flip = false;
  if (!data && w) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(t.image, 0, 0);
    data = g.getImageData(0, 0, w, h).data;
    flip = t.flipY;
  }
  if (!data || data.length < w * h * 4) return null;
  const small = [{ w, h, data }];
  while (small.at(-1).w > 16 && small.at(-1).h > 16) {
    const a = small.at(-1), b = { w: a.w >> 1, h: a.h >> 1 };
    b.data = new Uint8Array(b.w * b.h * 4);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) for (let c = 0; c < 4; c++) { const i = (2 * y * a.w + 2 * x) * 4 + c; b.data[(y * b.w + x) * 4 + c] = (a.data[i] + a.data[i + 4] + a.data[i + a.w * 4] + a.data[i + a.w * 4 + 4]) >> 2; }
    small.push(b);
  }
  const out = { version: t.version, small, flip, repeat: t.wrapS === THREE.RepeatWrapping, srgb: t.colorSpace === THREE.SRGBColorSpace };
  pixels.set(t, out);
  return out;
}
function sample(p, u, v, c) {
  const { w, h, data } = p.small[0];
  if (p.flip) v = 1 - v;
  if (p.repeat) { u -= Math.floor(u); v -= Math.floor(v); }
  const x = clamp(u * w - 0.5, 0, w - 1), y = clamp(v * h - 0.5, 0, h - 1), i = x | 0, j = y | 0, i1 = Math.min(i + 1, w - 1), j1 = Math.min(j + 1, h - 1), fx = x - i, fy = y - j;
  return ((data[(j * w + i) * 4 + c] * (1 - fx) + data[(j * w + i1) * 4 + c] * fx) * (1 - fy) + (data[(j1 * w + i) * 4 + c] * (1 - fx) + data[(j1 * w + i1) * 4 + c] * fx) * fy) / 255;
}
/** an attribute as a plain list of numbers */
function listOf(g, name, size) {
  const a = g.attributes[name];
  if (!a) return null;
  if (!a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === size && a.array instanceof Float32Array) return a.array;
  const lists = (g.userData.flat ??= {}), id = `${name}${a.version ?? a.data.version}`;
  if (!lists[id]) { const out = (lists[id] = new Float32Array(a.count * size)); for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c); }
  return lists[id];
}
/** the way a shape faces at its corners; worked out here for a shape that came without it */
function facesOf(g) {
  if (g.attributes.normal) return listOf(g, "normal", 3);
  const lists = (g.userData.flat ??= {}), id = `faces${g.attributes.position.version}`;
  if (!lists[id]) { const like = new THREE.BufferGeometry(); like.setAttribute("position", g.attributes.position); like.setIndex(g.index); like.computeVertexNormals(); lists[id] = like.attributes.normal.array; }
  return lists[id];
}
/** The same shape in small triangles. The light is worked out at the corners, so the window of a polytope, one large face, needs more of them for the spot of its LED. */
function finer(g) {
  const lists = (g.userData.flat ??= {}), LONGEST = 2.5;
  if (lists.finer) return lists.finer;
  const flat = g.index ? g.toNonIndexed() : g, p = listOf(flat, "position", 3), n = facesOf(flat), at = [], way = [];
  const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const cut = (a, b, c) => {
    const ab = far(a, b), bc = far(b, c), ca = far(c, a), most = Math.max(ab, bc, ca);
    if (most <= LONGEST || at.length > 6e5) { for (const v of [a, b, c]) { at.push(v[0], v[1], v[2]); way.push(v[3], v[4], v[5]); } return; }
    if (most === ab) { const m = mid(a, b); cut(a, m, c); cut(m, b, c); } else if (most === bc) { const m = mid(b, c); cut(a, b, m); cut(a, m, c); } else { const m = mid(c, a); cut(a, b, m); cut(m, b, c); }
  };
  for (let i = 0; i < p.length; i += 9) cut(...[0, 3, 6].map((k) => [p[i + k], p[i + k + 1], p[i + k + 2], n[i + k], n[i + k + 1], n[i + k + 2]]));
  lists.finer = new THREE.BufferGeometry();
  lists.finer.setAttribute("position", new THREE.BufferAttribute(new Float32Array(at), 3));
  lists.finer.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(way), 3));
  return lists.finer;
}
/** The same shape with flat faces, for a material that asks for them. */
function faceted(g) {
  const lists = (g.userData.flat ??= {}), { version } = g.attributes.position;
  if (!lists.faceted || lists.facetedAt !== version) { lists.facetedAt = version;      // its points can move: the USB cover of the Sprout opens
    lists.faceted = g.index ? g.toNonIndexed() : g.clone(); lists.faceted.userData = {}; lists.faceted.computeVertexNormals(); }
  return lists.faceted;
}
const shapeOf = (mesh, m) => (uniformsOf(m).uCastAt && !m.map ? finer(mesh.geometry) : m.flatShading ? faceted(mesh.geometry) : mesh.geometry);
/** The normals of the lily with the small bulge of each panel: foldLook() in lily-look.js. */
function bulged(g, folds, curve) {
  const lists = (g.userData.flat ??= {}), id = `bulged${curve}`;
  if (lists[id]) return lists[id];
  const p = listOf(g, "position", 3), n = facesOf(g), uv = listOf(g, "uv", 2), at = listOf(g, "uv2", 2), out = (lists[id] = Float32Array.from(n)), map = pixelsOf(folds), T = [0, 0, 0], B = [0, 0, 0];
  if (!map || g.index) return out;
  for (let i = 0; i < p.length / 3; i += 3) {
    const [a, b, c] = [i * 3, i * 3 + 3, i * 3 + 6], du1 = uv[i * 2 + 2] - uv[i * 2], dv1 = uv[i * 2 + 3] - uv[i * 2 + 1], du2 = uv[i * 2 + 4] - uv[i * 2], dv2 = uv[i * 2 + 5] - uv[i * 2 + 1], det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-9) continue;                      // the thin rim of the sheet
    for (let k = 0; k < 3; k++) { const e1 = p[b + k] - p[a + k], e2 = p[c + k] - p[a + k]; T[k] = (e1 * dv2 - e2 * dv1) / det; B[k] = (e2 * du1 - e1 * du2) / det; }
    const long = Math.max(Math.hypot(...T), Math.hypot(...B));
    for (let v = i; v < i + 3; v++) {
      const x = (sample(map, at[v * 2], at[v * 2 + 1], 2) * 2 - 1) * curve / long, y = (sample(map, at[v * 2], at[v * 2 + 1], 3) * 2 - 1) * curve / long;
      const q = [0, 1, 2].map((k) => n[v * 3 + k] - x * T[k] - y * B[k]), l = Math.hypot(...q);
      for (let k = 0; k < 3; k++) out[v * 3 + k] = q[k] / l;
    }
  }
  return out;
}
/** What the lamp in the lily sees: how far the nearest petal is in each direction, like the drawing in lamp.js. */
const SEEN = 384;
function seenBy(g, at, wide) {
  const lists = (g.userData.flat ??= {}), id = `${at.z.toFixed(2)} ${wide.toFixed(3)}`;
  if (lists.seen?.id === id) return lists.seen.far;
  const p = listOf(g, "position", 3), index = g.index?.array, count = (index?.length ?? p.length / 3) - 2, far = new Float32Array(SEEN * SEEN).fill(1e9), q = new Float32Array(9);
  for (let i = 0; i < count; i += 3) {
    let front = true;
    for (let k = 0; k < 3; k++) {
      const v = (index ? index[i + k] : i + k) * 3, x = p[v] - at.x, y = p[v + 1] - at.y, z = p[v + 2] - at.z;
      if (z < 0.5) { front = false; break; }
      q[k * 3] = (0.5 + (0.5 * x) / (z * wide)) * SEEN; q[k * 3 + 1] = (0.5 + (0.5 * y) / (z * wide)) * SEEN; q[k * 3 + 2] = Math.hypot(x, y, z);
    }
    if (!front) continue;
    const [ax, ay, ad, bx, by, bd, cx, cy, cd] = q, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (!area) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(SEEN - 1, Math.ceil(Math.max(ay, by, cy))); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(SEEN - 1, Math.ceil(Math.max(ax, bx, cx))); x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area, c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
      if (b < -0.01 || c < -0.01 || b + c > 1.01) continue;
      const d = ad + b * (bd - ad) + c * (cd - ad);
      if (d < far[y * SEEN + x]) far[y * SEEN + x] = d;
    }
  }
  lists.seen = { id, far };
  return far;
}

// ---------------------------------------------------------------- the light on one mesh
const V = new THREE.Vector3(), M3 = new THREE.Matrix3(), INV = new THREE.Matrix4();
/**
 * Fills D (light that the color of the place takes up) and S (light on top of it: reflections), three numbers for each corner.
 * side: 1 for the front of the faces, -1 for their back.
 */
function* lightUp(mesh, m, side, lamps, eye, D, S) {
  const g = shapeOf(mesh, m), u = uniformsOf(m), p = listOf(g, "position", 3), count = p.length / 3, e = mesh.matrixWorld.elements;
  D.fill(0, 0, count * 3); S.fill(0, 0, count * 3);
  if (m.isMeshBasicMaterial) { D.fill(1, 0, count * 3); return; }
  const folds = u.uPanelCurve && m.aoMap ? m.aoMap : null, n = folds ? bulged(g, folds, u.uPanelCurve.value) : facesOf(g);
  const nm = M3.getNormalMatrix(mesh.matrixWorld).elements, at2 = folds && listOf(g, "uv2", 2), fold = folds && pixelsOf(folds), shade = u.uFoldShade?.value ?? 0, through = u.uRoomThrough?.value ?? 0;
  const metal = m.metalness ?? 0, rough = Math.max(0.12, m.roughness ?? 1), col = m.color, f0 = [col.r, col.g, col.b].map((c) => 0.04 * (1 - metal) + c * metal), coat = m.clearcoat ?? 0;
  const emits = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) * (m.emissiveIntensity ?? 1) > 0, glow = m.userData.glow, em = emits ? [m.emissive.r, m.emissive.g, m.emissive.b].map((c) => c * (m.emissiveIntensity ?? 1)) : null;
  const cast = u.uLilyCast && pixelsOf(u.uLilyCast.value), pick = cast && u.uLilyPick.value.toArray(), level = cast && u.uLilyLevel.value;
  const lamp = u.uLampColor && u.uLampAt.value, seen = lamp && u.uLampStop.value > 0 ? seenBy(g, lamp, u.uLampCone.value.z) : null, flower = listOf(g, "flower", 1), cone = lamp && u.uLampCone.value;
  const own = em && m.emissiveMap && pixelsOf(m.emissiveMap), uv = own && listOf(g, "uv", 2), spiral = u.uSpiral?.value;
  const { sky, dirs, points, soft } = lamps, a2 = rough ** 4, envSpec = m.envMap ? 1.3 * m.envMapIntensity : soft;      // a metal can have a brighter room of its own
  const local = points.map((l) => ({ ...l }));
  for (let i = 0; i < count; i++) {
    if (i % 8000 === 7999) yield;
    const i3 = i * 3, ox = n[i3], oy = n[i3 + 1], oz = n[i3 + 2], px = p[i3], py = p[i3 + 1], pz = p[i3 + 2];
    let x = nm[0] * ox + nm[3] * oy + nm[6] * oz, y = nm[1] * ox + nm[4] * oy + nm[7] * oz, z = nm[2] * ox + nm[5] * oy + nm[8] * oz;
    const l = side / (Math.hypot(x, y, z) || 1); x *= l; y *= l; z *= l;
    const wx = e[0] * px + e[4] * py + e[8] * pz + e[12], wy = e[1] * px + e[5] * py + e[9] * pz + e[13], wz = e[2] * px + e[6] * py + e[10] * pz + e[14];
    let vx = eye.x - wx, vy = eye.y - wy, vz = eye.z - wz;
    const vl = 1 / Math.hypot(vx, vy, vz); vx *= vl; vy *= vl; vz *= vl;
    const facing = Math.max(0.02, x * vx + y * vy + z * vz), fresnel = (1 - facing) ** 5;
    // the soft light of the room
    const dome = DOME[clamp(Math.round((z + 1) * 32), 0, 64)], up = z * 0.5 + 0.5;
    let r = dome[0] * soft, gr = dome[1] * soft, b = dome[2] * soft;
    for (const q of BOXES) { const c = x * q.d[0] + y * q.d[1] + z * q.d[2]; if (c > 0) { const k = (c * q.wide * soft) / PI; r += q.light[0] * k; gr += q.light[1] * k; b += q.light[2] * k; } }
    r += (sky.low.r + (sky.high.r - sky.low.r) * up) * sky.power / PI; gr += (sky.low.g + (sky.high.g - sky.low.g) * up) * sky.power / PI; b += (sky.low.b + (sky.high.b - sky.low.b) * up) * sky.power / PI;
    let open = 1, dark = 1;
    if (fold) {
      const fu = at2[i * 2], fv = at2[i * 2 + 1];
      open = sample(fold, fu, fv, 0); dark = 1 + (open - 1) * shade;
      const k = open + through * sample(fold, fu < 0.5 ? fu + 0.5 : fu - 0.5, fv, 0);
      r *= k; gr *= k; b *= k;
    }
    // the reflections: what the place mirrors of the dome and of the boxes
    const rz = 2 * facing * z - vz, rx = 2 * facing * x - vx, ry = 2 * facing * y - vy, sky2 = DOME[clamp(Math.round((rz + 1) * 32), 0, 64)], spread = 0.02 + 1.6 * a2;
    let sr = sky2[0], sg = sky2[1], sb = sky2[2], hard = 0;
    for (const q of BOXES) { const c = rx * q.d[0] + ry * q.d[1] + rz * q.d[2]; if (c > 0) { const k = (q.wide / (q.wide + PI * spread)) * Math.exp(-(1 - c) / (spread + q.wide * 0.25)); sr += q.light[0] * k; sg += q.light[1] * k; sb += q.light[2] * k; } }
    for (const q of dirs) {
      const c = x * q.d.x + y * q.d.y + z * q.d.z;
      if (c <= 0) continue;
      const k = (c * dark) / PI; r += q.c.r * k; gr += q.c.g * k; b += q.c.b * k;
      const hx = q.d.x + vx, hy = q.d.y + vy, hz = q.d.z + vz, h = Math.max(0, (x * hx + y * hy + z * hz) / Math.hypot(hx, hy, hz)), t = h * h * (a2 - 1) + 1;
      hard += ((a2 / (PI * t * t)) * c * 0.25 * dark * q.c.r) / Math.max(0.1, facing * 0.5 + c * 0.5);
    }
    for (const q of local) {
      const lx = q.at.x - wx, ly = q.at.y - wy, lz = q.at.z - wz, far = Math.hypot(lx, ly, lz), c = (x * lx + y * ly + z * lz) / far;
      if (c <= 0 || (q.end && far > q.end) || (lamp && q.lily)) continue;
      const k = (c / PI) * Math.min(4, 1 / Math.max(far ** q.decay, 0.01)) * (q.end ? (1 - (far / q.end) ** 4) ** 2 : 1);
      r += q.c.r * k; gr += q.c.g * k; b += q.c.b * k;
    }
    // the lamp in the heart of the lily: lamp.js
    if (lamp) {
      const fx = px - lamp.x, fy = py - lamp.y, fz = pz - lamp.z, far = Math.hypot(fx, fy, fz), face = -(ox * fx + oy * fy + oz * fz) / far;
      let gets = step(cone.x, cone.y, fz / far) * step(0, 0.12, face);
      if (gets > 0) {
        if (seen) {
          const qx = fx + 0.2 * ox, qy = fy + 0.2 * oy, qz = fz + 0.2 * oz, d = Math.hypot(qx, qy, qz);
          if (qz < 0.6) gets = 0;
          else {
            const cx = (0.5 + (0.5 * qx) / (qz * cone.z)) * SEEN | 0, cy = (0.5 + (0.5 * qy) / (qz * cone.z)) * SEEN | 0;
            let clear = 0, all = 0;
            for (let sy = -1; sy <= 1; sy++) for (let sx = -1; sx <= 1; sx++) { const a = cx + sx * 3, c = cy + sy * 3; if (a < 0 || c < 0 || a >= SEEN || c >= SEEN) continue; all++; clear += 1 - step(0.35, 1.2, d - seen[c * SEEN + a]); }
            gets *= 1 + ((all ? clear / all : 0) - 1) * u.uLampStop.value;
          }
        }
        const c = u.uLampColor.value[flower ? flower[i] : 0], k = (gets * 30) / (far + (far * far) / 30) * Math.max(0, face) / PI;
        r += c.r * k; gr += c.g * k; b += c.b * k;
      }
    }
    // the glow of the material itself
    if (em) {
      let k = 1;
      if (own) k *= sample(own, uv[i * 2], uv[i * 2 + 1], 0);
      if (glow) k *= glow.edge + (1 - glow.edge) * facing ** glow.power;
      if (cast) {
        const fu = at2[i * 2], fv = at2[i * 2 + 1]; let c = 0;
        for (let q = 0; q < 4; q++) if (pick[q]) c += pick[q] * sample(cast, fu, fv, q);
        k *= level * c * c;
        r += em[0] * k; gr += em[1] * k; b += em[2] * k; k = 0;
      } else if (u.uCastAt) {
        let sum = 0; const lobe = u.uCastLobe.value;
        for (let q = 0; q < u.uCastCount.value; q++) {
          const a = u.uCastAt.value[q], axis = u.uCastAxis.value[q], tx = a.x - px, ty = a.y - py, tz = a.z - pz, f2 = tx * tx + ty * ty + tz * tz, f = 1 / Math.sqrt(Math.max(f2, 1e-6)), cos = -(tx * axis.x + ty * axis.y + tz * axis.z) * f;
          sum += ((lobe.x + lobe.y * Math.max(cos, 1e-4) ** lobe.z) * (cos < -0.3 ? lobe.w : 1) * (0.25 + 0.75 * Math.abs((ox * tx + oy * ty + oz * tz) * f))) / (f2 + 9);
        }
        k *= u.uCastNorm.value * sum + u.uCastFill.value;
      }
      S[i3] += em[0] * k; S[i3 + 1] += em[1] * k; S[i3 + 2] += em[2] * k;
    }
    if (spiral && u.uLed) {                                  // the wall of the Spire: two spirals of light inside it
      const lift = u.uLift.value, ax = px + lift.x, ay = py + lift.y, az = pz + lift.z, R = Math.hypot(ax, ay), far = Math.sqrt(R * R + 90), led = u.uLed.value, out = Math.abs((ox * ax + oy * ay) / (R || 1));
      const h = clamp((az - spiral.x) / (spiral.y - spiral.x), 0, 1), many = u.uMany?.value, near = (1.5 + 2.4 * out) * (Math.atan((az - spiral.x) / far) + Math.atan((spiral.y - az) / far)) / far;
      for (let c = 0; c < 3; c++) S[i3 + c] += near * (many ? led.r * clamp(Math.abs((((h * 0.8 + [0, 2 / 3, 1 / 3][c]) % 1) * 6) - 3) - 1, 0, 1) ** 2 : led.getComponent?.(c) ?? [led.r, led.g, led.b][c]);
    }
    const matte = 1 - metal, F = (c) => c + (Math.max(1 - rough, c) - c) * fresnel;
    D[i3] = r * matte; D[i3 + 1] = gr * matte; D[i3 + 2] = b * matte;
    const k = envSpec * open, over = coat * (0.04 + 0.96 * fresnel) * envSpec * open;
    S[i3] += F(f0[0]) * (sr * k + hard) + over * sr; S[i3 + 1] += F(f0[1]) * (sg * k + hard) + over * sg; S[i3 + 2] += F(f0[2]) * (sb * k + hard) + over * sb;
  }
}

// ---------------------------------------------------------------- the picture
/** The stand-in for the renderer of three.js. missing tells the page that there is no graphics card behind it. */
export function createFlat(canvas) {
  let to = null;
  try { to = canvas.getContext("2d"); } catch { /* it has had another kind of picture */ }
  if (!to && canvas.parentNode) {                          // the 3D picture is lost, and its canvas can't take another kind: a new one lies over it
    const over = document.createElement("canvas");
    over.className = "cz-flat"; over.setAttribute("aria-hidden", "true");
    canvas.after(over);
    to = over.getContext("2d");
  }
  let rough = false, turned = "", width = 0, height = 0, W = 0, H = 0, color = null, alpha = null, depth = null, image = null;
  const none = () => {}, r = { missing: true, flat: !!to, shadowMap: {}, debug: {}, toneMappingExposure: 1.05, setPixelRatio: none, setClearColor: none, clear: none, clearDepth: none, render: none, setSize(w, h) { width = w; height = h; }, remove() { if (to?.canvas !== canvas) to?.canvas.remove(); } };
  if (!to) return r;
  const light = new Map();                                   // mesh -> its light the last time, while nothing about it changes
  const see = new THREE.Matrix4(), full = new THREE.Matrix4(), eye = new THREE.Vector3();

  function lampsOf(scene) {
    const sky = { low: new THREE.Color(0), high: new THREE.Color(0), power: 0 }, dirs = [], points = [];
    scene.traverseVisible((l) => {
      if (!l.isLight || !l.intensity) return;
      const c = l.color.clone().multiplyScalar(l.intensity);
      if (l.isHemisphereLight) Object.assign(sky, { low: l.groundColor, high: l.color, power: l.intensity });
      else if (l.isDirectionalLight) dirs.push({ c, d: l.getWorldPosition(new THREE.Vector3()).sub(l.target.getWorldPosition(new THREE.Vector3())).normalize() });
      else if (l.isPointLight || l.isSpotLight) points.push({ c, at: l.getWorldPosition(new THREE.Vector3()), decay: l.decay, end: l.distance, lily: true });
    });
    return { sky, dirs, points, soft: scene.environmentIntensity };
  }
  // the colors of film, as in three.js: light goes in, and what the screen shows comes out
  const film = [0, 0, 0], bright = r.toneMappingExposure / 0.6, curve = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  function develop(R, G, B) {
    R *= bright; G *= bright; B *= bright;
    const a = curve(0.59719 * R + 0.35458 * G + 0.04823 * B), b = curve(0.076 * R + 0.90834 * G + 0.01566 * B), c = curve(0.0284 * R + 0.13383 * G + 0.83777 * B);
    film[0] = SHOWN[clamp(1.60475 * a - 0.53108 * b - 0.07367 * c, 0, 1) * 4096 | 0]; film[1] = SHOWN[clamp(-0.10208 * a + 1.10813 * b - 0.00605 * c, 0, 1) * 4096 | 0]; film[2] = SHOWN[clamp(-0.00327 * a - 0.07276 * b + 1.07602 * c, 0, 1) * 4096 | 0];
  }

  /** One mesh into the picture. Solid things keep their light, and turn into colors at the end; see-through ones go over them at once. */
  function* draw(mesh, m, world, lamps, tag, tint) {
    const g = shapeOf(mesh, m), p = listOf(g, "position", 3), count = p.length / 3, index = g.index?.array, e = full.multiplyMatrices(see, world).elements;
    if (!count) return;
    const X = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      X[i * 4] = ((e[0] * x + e[4] * y + e[8] * z + e[12]) * w * 0.5 + 0.5) * W; X[i * 4 + 1] = (0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) * w * 0.5) * H; X[i * 4 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w; X[i * 4 + 3] = w;
    }
    const mirror = world.determinant() < 0, two = m.side === THREE.DoubleSide;
    let had = light.get(mesh);
    if (!had || had.tag !== tag || (!rough && had.seen !== turned)) {
      had = { tag, seen: turned, sides: [null, null] };
      for (const back of two ? [0, 1] : [m.side === THREE.BackSide ? 1 : 0]) { const d = new Float32Array(count * 3), s = new Float32Array(count * 3); yield* lightUp(mesh, m, back ? -1 : 1, lamps, eye, d, s); had.sides[back] = [d, s]; }
      light.set(mesh, had);
    }
    const u = uniformsOf(m), wears = u.uFlowers?.value > 0.5 ? 2 : u.uSides?.value > 0.5 ? 1 : 0, map = m.map && m.map.image?.width > 1 ? pixelsOf(m.map) : null, uv = map && listOf(g, wears === 1 ? "uv2" : m.map.channel ? `uv${m.map.channel}` : "uv", 2);
    const flowers = u.uFlowers?.value || 1, flower = wears === 2 && listOf(g, "flower", 1), cols = m.vertexColors && listOf(g, "color", g.attributes.color?.itemSize ?? 3), cs = g.attributes.color?.itemSize ?? 3;
    const cr = m.color.r * (tint?.r ?? 1), cg = m.color.g * (tint?.g ?? 1), cb = m.color.b * (tint?.b ?? 1), solid = !m.transparent, adds = m.blending === THREE.AdditiveBlending || m.blending === THREE.CustomBlending, op = m.opacity;
    const cuts = m.clippingPlanes?.length ? m.clippingPlanes : null, we = world.elements, writes = m.depthWrite, tests = m.depthTest, n = index?.length ?? count;
    for (let t = 0; t + 2 < n; t += 3) {
      if (t % 36000 === 35997) yield;
      const i = index ? index[t] : t, j = index ? index[t + 1] : t + 1, k = index ? index[t + 2] : t + 2, wa = X[i * 4 + 3], wb = X[j * 4 + 3], wc = X[k * 4 + 3];
      if (wa <= 0 || wb <= 0 || wc <= 0) continue;
      const ax = X[i * 4], ay = X[i * 4 + 1], bx = X[j * 4], by = X[j * 4 + 1], cx = X[k * 4], cy = X[k * 4 + 1], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (!area) continue;
      const back = area > 0 !== mirror ? 1 : 0;              // y goes down in the picture
      if (!two && back !== (m.side === THREE.BackSide ? 1 : 0)) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      if (x0 > x1 || y0 > y1) continue;
      const [d, s] = had.sides[back], za = X[i * 4 + 2], zb = X[j * 4 + 2], zc = X[k * 4 + 2], inv = 1 / area, bxs = (cy - ay) * inv, bys = -(cx - ax) * inv, cxs = -(by - ay) * inv, cys = (bx - ax) * inv;
      let pic = null;
      if (map) {                                             // the smaller copy that fits the size on the screen
        const all = map.small, size = Math.abs((uv[j * 2] - uv[i * 2]) * (uv[k * 2 + 1] - uv[i * 2 + 1]) - (uv[k * 2] - uv[i * 2]) * (uv[j * 2 + 1] - uv[i * 2 + 1])) * all[0].w * all[0].h / Math.abs(area) * (wears === 2 ? 4 / flowers : 1);
        pic = all[clamp(Math.round(Math.log2(Math.max(1, size)) / 2 - 0.3), 0, all.length - 1)];
      }
      for (let y = y0; y <= y1; y++) for (let x = x0, dy = y + 0.5 - ay; x <= x1; x++) {
        const dx = x + 0.5 - ax, b = dx * bxs + dy * bys, c = dx * cxs + dy * cys, a = 1 - b - c;
        if (a < 0 || b < 0 || c < 0) continue;
        const at = y * W + x, z = a * za + b * zb + c * zc;
        if ((tests && z >= depth[at]) || z < -1) continue;
        if (cuts) {
          const w = 1 / (a * wa + b * wb + c * wc), pa = a * wa * w, pb = b * wb * w, pc = c * wc * w, [px, py, pz] = [0, 1, 2].map((q) => pa * p[i * 3 + q] + pb * p[j * 3 + q] + pc * p[k * 3 + q]);
          V.set(we[0] * px + we[4] * py + we[8] * pz + we[12], we[1] * px + we[5] * py + we[9] * pz + we[13], we[2] * px + we[6] * py + we[10] * pz + we[14]);
          if (cuts.some((q) => q.distanceToPoint(V) < 0)) continue;
        }
        let R = cr, G = cg, B = cb, o = op;
        if (pic) {
          const w = 1 / (a * wa + b * wb + c * wc), pa = a * wa * w, pb = b * wb * w, pc = c * wc * w;
          let mu = pa * uv[i * 2] + pb * uv[j * 2] + pc * uv[k * 2], mv = pa * uv[i * 2 + 1] + pb * uv[j * 2 + 1] + pc * uv[k * 2 + 1];
          if (wears === 2) { mu = clamp(1 - Math.abs(1 - 2 * mu), 0.001, 0.999); mv = (clamp(1 - Math.abs(1 - 2 * mv), 0.001, 0.999) + Math.min(flower ? flower[i] : 0, flowers - 1)) / flowers; }
          if (map.flip) mv = 1 - mv;
          if (map.repeat) { mu -= Math.floor(mu); mv -= Math.floor(mv); }
          const q = (clamp(mv * pic.h | 0, 0, pic.h - 1) * pic.w + clamp(mu * pic.w | 0, 0, pic.w - 1)) * 4, px = pic.data;
          if (map.srgb) { R *= LINEAR[px[q]]; G *= LINEAR[px[q + 1]]; B *= LINEAR[px[q + 2]]; } else { R *= px[q] / 255; G *= px[q + 1] / 255; B *= px[q + 2] / 255; }
          o *= px[q + 3] / 255;
        }
        if (cols) { R *= a * cols[i * cs] + b * cols[j * cs] + c * cols[k * cs]; G *= a * cols[i * cs + 1] + b * cols[j * cs + 1] + c * cols[k * cs + 1]; B *= a * cols[i * cs + 2] + b * cols[j * cs + 2] + c * cols[k * cs + 2]; if (cs === 4) o *= a * cols[i * 4 + 3] + b * cols[j * 4 + 3] + c * cols[k * 4 + 3]; }
        if (cuts && back) { R = R * 0.62 + 0.05; G = G * 0.62 + 0.05; B = B * 0.62 + 0.05; }      // the solid inside of a part that is cut: inside.js of the Sprout
        else {
          R = R * (a * d[i * 3] + b * d[j * 3] + c * d[k * 3]) + a * s[i * 3] + b * s[j * 3] + c * s[k * 3];
          G = G * (a * d[i * 3 + 1] + b * d[j * 3 + 1] + c * d[k * 3 + 1]) + a * s[i * 3 + 1] + b * s[j * 3 + 1] + c * s[k * 3 + 1];
          B = B * (a * d[i * 3 + 2] + b * d[j * 3 + 2] + c * d[k * 3 + 2]) + a * s[i * 3 + 2] + b * s[j * 3 + 2] + c * s[k * 3 + 2];
        }
        if (writes) depth[at] = z;
        if (solid) { color[at * 3] = R; color[at * 3 + 1] = G; color[at * 3 + 2] = B; alpha[at] = 1; } else over(at, R, G, B, o, adds);
      }
    }
  }
  /** the lines of the wireframe view (wire.js), one dot of the screen wide */
  function* strokes(net) {
    const p = net.geometry.attributes.position, m = net.material, e = full.multiplyMatrices(see, net.matrixWorld).elements, wide = Math.max(1, Math.round(W / width)), { r: R, g: G, b: B } = m.color;
    const put = (i) => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = e[3] * x + e[7] * y + e[11] * z + e[15]; return w > 0 && [((e[0] * x + e[4] * y + e[8] * z + e[12]) / w * 0.5 + 0.5) * W, (0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w * 0.5) * H]; };
    for (let i = 0; i + 1 < p.count; i += 2) {
      if (i % 6000 === 5998) yield;
      const a = put(i), b = put(i + 1);
      if (!a || !b) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)))), flat = Math.abs(dx) > Math.abs(dy);
      for (let k = 0; k < n; k++) for (let q = 0; q < wide; q++) { const x = Math.floor(a[0] + (dx * k) / n) + (flat ? 0 : q), y = Math.floor(a[1] + (dy * k) / n) + (flat ? q : 0); if (x >= 0 && y >= 0 && x < W && y < H) over(y * W + x, R, G, B, m.opacity, false); }
    }
  }
  function over(at, R, G, B, o, adds) {
    if (o <= 0.002) return;
    develop(R, G, B);
    const keep = adds ? 1 : 1 - o;
    for (let c = 0; c < 3; c++) color[at * 3 + c] = color[at * 3 + c] * keep + film[c] * o;
    if (!adds) alpha[at] = alpha[at] * keep + o;
  }
  function glowOf(sprite) {
    const m = sprite.material, map = m.map && pixelsOf(m.map), e = sprite.matrixWorld.elements;
    if (!map || m.color.r + m.color.g + m.color.b <= 0) return;
    V.set(e[12], e[13], e[14]).applyMatrix4(see);
    const wide = Math.hypot(e[0], e[1], e[2]), w = see.elements[3] * e[12] + see.elements[7] * e[13] + see.elements[11] * e[14] + see.elements[15], r = (wide / 2 / w) * see.userData * H / 2, cx = (V.x * 0.5 + 0.5) * W, cy = (0.5 - V.y * 0.5) * H;
    if (w <= 0) return;
    for (let y = Math.max(0, Math.ceil(cy - r)), y1 = Math.min(H - 1, cy + r); y <= y1; y++) for (let x = Math.max(0, Math.ceil(cx - r)), x1 = Math.min(W - 1, cx + r); x <= x1; x++) {
      const at = y * W + x;
      if (m.depthTest && V.z >= depth[at]) continue;
      const o = sample(map, (x - cx) / r / 2 + 0.5, (y - cy) / r / 2 + 0.5, 3) * m.opacity;
      over(at, m.color.r * sample(map, (x - cx) / r / 2 + 0.5, (y - cy) / r / 2 + 0.5, 0), m.color.g, m.color.b, o, true);
    }
  }

  /** Draws the scene, in parts, so that a fine picture does not make the page stand still: go on until it is done, or drop it when something moved. size: dots of the picture for one CSS pixel; smooth: every dot from this many small ones each way. With 1, for a picture that moves, the reflections stay as they were. */
  r.picture = function* (scene, camera, size, smooth) {
    if (!width || !height) return;
    rough = smooth === 1;
    const w = Math.round(width * size), h = Math.round(height * size), n = w * h * smooth * smooth;
    W = w * smooth; H = h * smooth;
    if (!color || color.length < n * 3) { color = new Float32Array(n * 3); alpha = new Float32Array(n); depth = new Float32Array(n); }
    color.fill(0, 0, n * 3); alpha.fill(0, 0, n); depth.fill(1, 0, n);
    scene.updateMatrixWorld(); camera.updateMatrixWorld();
    scene.onBeforeRender(r, scene, camera);                  // the pages set the light of the product here, and on some meshes
    see.multiplyMatrices(camera.projectionMatrix, INV.copy(camera.matrixWorld).invert());
    see.userData = camera.projectionMatrix.elements[5];
    eye.setFromMatrixPosition(camera.matrixWorld);
    const lamps = lampsOf(scene), solid = [], clear = [], glows = [], nets = [];
    (function walk(q) {
      if (!q.visible) return;
      if (q.isSprite) glows.push(q);
      else if (q.isLineSegments) nets.push(q);
      else if (q.isMesh && q.material.visible !== false && !Array.isArray(q.material) && (q.material.opacity > 0.01 || !q.material.transparent)) (q.material.transparent ? clear : solid).push(q);
      q.children.forEach(walk);
    })(scene);
    const room = [lamps.soft, lamps.sky.power, ...lamps.dirs.map((q) => q.c.r), ...lamps.points.flatMap((q) => [q.c.getHex(), q.c.r, ...q.at])].join();
    turned = `${eye.x.toFixed(0)} ${eye.y.toFixed(0)} ${eye.z.toFixed(0)}`;
    for (const mesh of light.keys()) if (!solid.includes(mesh) && !clear.includes(mesh)) light.delete(mesh);
    const one = new THREE.Matrix4(), tint = new THREE.Color();
    const put = function* (mesh) {
      mesh.onBeforeRender(r, scene, camera, mesh.geometry, mesh.material, null);
      const m = mesh.material, u = uniformsOf(m), told = Object.values(u).map(({ value: v }) => (v?.isTexture ? v.id : Array.isArray(v) ? v.map((q) => q.toArray?.()).join() : v?.toArray?.() ?? v)).join();
      const tag = [room, m.uuid, m.color.getHex(), m.roughness, m.emissive && m.emissive.toArray().join(), m.emissiveIntensity, m.envMapIntensity, told, mesh.geometry.uuid, mesh.geometry.attributes.position.version, mesh.matrixWorld.elements.map((v) => v.toFixed(3)).join()].join("|");
      if (!mesh.isInstancedMesh) { yield* draw(mesh, m, mesh.matrixWorld, lamps, tag); return; }
      for (let i = 0; i < mesh.count; i++) { if (i % 40 === 39) yield; mesh.getMatrixAt(i, one); if (mesh.instanceColor) mesh.getColorAt(i, tint); else tint.set(0xffffff); yield* draw(mesh, m, one.premultiply(mesh.matrixWorld), lamps, tag, tint); }
    };
    for (const mesh of solid) { yield* put(mesh); yield; }
    for (let i = 0; i < n; i++) { if (i % 200000 === 199999) yield; if (!alpha[i]) continue; develop(color[i * 3], color[i * 3 + 1], color[i * 3 + 2]); color[i * 3] = film[0]; color[i * 3 + 1] = film[1]; color[i * 3 + 2] = film[2]; }
    const far = new Map(clear.map((q) => [q, (q.geometry.boundingSphere ?? (q.geometry.computeBoundingSphere(), q.geometry.boundingSphere)).center.clone().applyMatrix4(q.matrixWorld).distanceTo(eye)]));
    for (const mesh of clear.sort((a, b) => a.renderOrder - b.renderOrder || far.get(b) - far.get(a))) { yield* put(mesh); yield; }
    for (const net of nets) yield* strokes(net);
    glows.forEach(glowOf);
    if (image?.width !== w || image?.height !== h) image = to.createImageData(w, h);
    const out = image.data, parts = 1 / (smooth * smooth);
    for (let y = 0; y < h; y++) { if (y % 60 === 59) yield; for (let x = 0; x < w; x++) {
      let R = 0, G = 0, B = 0, a = 0;
      for (let sy = 0; sy < smooth; sy++) for (let sx = 0, i = (y * smooth + sy) * W + x * smooth; sx < smooth; sx++, i++) { R += color[i * 3]; G += color[i * 3 + 1]; B += color[i * 3 + 2]; a += alpha[i]; }
      const i = (y * w + x) * 4;
      R *= parts; G *= parts; B *= parts; a = Math.min(1, Math.max(a * parts, R / 255, G / 255, B / 255));      // a glow on the empty background has to bring its own cover
      out[i] = a ? R / a : 0; out[i + 1] = a ? G / a : 0; out[i + 2] = a ? B / a : 0; out[i + 3] = a * 255;
    } }
    if (to.canvas.width !== w || to.canvas.height !== h) { to.canvas.width = w; to.canvas.height = h; }
    to.putImageData(image, 0, 0);
  };
  return r;
}
