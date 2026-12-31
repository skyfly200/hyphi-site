// The metal clip on the back of the Stem and under the Sprout: a single-prong alligator clip with teeth, the kind that hair bows sit on.
// A long trough with teeth on both edges is stuck to the case. A narrow prong presses into it. A wire spring round the pin holds it shut.
//
// Its shape is read from Skyler's product photos (products/glow-flora-clip/images/03.jpg and 04.jpg). Its size, 47.5 x 8 mm, is that of the stand-in
// clip in the Blender model of the Sprout, which is the same on both products. The rest is an estimate by eye: the metal (0.5 mm), the teeth
// (every 3 mm), the pin, the spring and how far it opens.
import * as THREE from "three";
import { reduceMotion } from "./stage.js";

export const CLIP = { jaw: 35.6, lever: 11.9, wide: 8, pin: 4.2, high: 11.9 };      // mm. pin: from the case to the middle of the pin
const SHEET = 0.5, OPEN = 0.4;                                                       // OPEN: how far the prong turns, in radians
/**
 * What the metal mirrors: a bright room with windows, a dark line at the horizon and a grey floor. The studio of the page is mostly dark, and
 * nickel would be black in it. One small picture, for the clip only.
 */
function room() {
  const W = 128, H = 64, data = new Uint8Array(W * H * 4), near = (v, at, wide) => Math.exp(-(((v - at) / wide) ** 2));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const up = (j + 0.5) / H, round = Math.abs(Math.sin(((i + 0.5) / W) * Math.PI * 3 + 0.6)) ** 4;      // up: 0 at the floor, 1 overhead
    const v = 0.24 + 0.16 * up - 0.24 * near(up, 0.47, 0.06) + 0.74 * round * near(up, 0.66, 0.1) + 0.4 * near(up, 0.97, 0.12) + 0.14 * near(up, 0.2, 0.1);
    const c = Math.round(255 * Math.min(1, Math.max(0, v)));
    data.set([c * 0.985, c * 0.99, c, 255], (j * W + i) * 4);
  }
  const t = new THREE.DataTexture(data, W, H);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** The metal: bright nickel. */
export const nickel = () => Object.assign(new THREE.MeshStandardMaterial({ color: 0xe6e7ea, roughness: 0.16, metalness: 1, envMap: room(), envMapIntensity: 1.5 }), { envMapRotation: new THREE.Euler(Math.PI / 2, 0, 0) });

/** One shape from many, so the clip is quick to draw. */
function join(list) {
  const all = list.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3]]) {
    const data = new Float32Array(all.reduce((n, g) => n + g.attributes[name].array.length, 0));
    let at = 0;
    for (const g of all) { data.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  return out;
}
/** A strip of sheet metal along a path of [z, y, width], a little round across it. Smooth along the path, crisp at its edges. */
function strip(path, dome = 0.12) {
  const curve = new THREE.CatmullRomCurve3(path.map(([z, y, w]) => new THREE.Vector3(w, y, z)), false, "centripetal"), N = path.length * 6, ACROSS = 6, rows = [];
  for (let i = 0; i <= N; i++) {
    const p = curve.getPoint(i / N), t = curve.getTangent(i / N), l = Math.hypot(t.y, t.z), up = [t.z / l, -t.y / l];      // square to the path, away from the case
    rows.push(Array.from({ length: ACROSS + 1 }, (_, k) => {
      const u = (k / ACROSS) * 2 - 1, at = (h) => [(u * p.x) / 2, p.y + up[0] * h, p.z + up[1] * h], bump = dome * (1 - u * u);
      return { over: at(SHEET / 2 + bump), under: at(bump - SHEET / 2) };
    }));
  }
  const faces = [];
  /** a face from rows of points, seen from the side that the points turn round to the left */
  const face = (grid) => {
    const g = new THREE.BufferGeometry(), w = grid[0].length, index = [];
    g.setAttribute("position", new THREE.Float32BufferAttribute(grid.flat(2), 3));
    for (let i = 0; i + 1 < grid.length; i++) for (let k = 0; k + 1 < w; k++) { const a = i * w + k; index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    g.setIndex(index); g.computeVertexNormals(); faces.push(g);
  };
  face(rows.map((r) => r.map((c) => c.over)));
  face(rows.map((r) => r.map((c) => c.under).reverse()));
  face(rows.map((r) => [r.at(-1).over, r.at(-1).under]));
  face(rows.map((r) => [r[0].under, r[0].over]));
  face([rows[0].map((c) => c.under), rows[0].map((c) => c.over)]);
  face([rows.at(-1).map((c) => c.over), rows.at(-1).map((c) => c.under)]);
  return join(faces);
}
/** A side wall: its outline as [z, y], one sheet thick, from x on toward the middle or away from it. */
function wall(outline, x) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y))), { depth: SHEET, bevelEnabled: false });
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0))).translate(x, 0, 0);
}
const round = (r, from, to, y = 0, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [Math.cos(a) * r, y + Math.sin(a) * r]; });
const wire = (points, r = 0.36) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal"), points.length * 5, r, 8, false);

/**
 * The clip: { group, prong, open(v) }. Its flat side is at y = 0, on the case; the pin is over z = 0; the prong points at -z and the levers at +z.
 * open(v): 0 shut, 1 wide open.
 */
export function makeClip(metal) {
  const { jaw, lever, wide, pin } = CLIP, group = new THREE.Group(), prong = new THREE.Group();
  // ---- the trough: a flat strip with a lip at both ends, and two walls with teeth that rise into ears for the pin
  const teeth = [];
  for (let z = -jaw + 1.2; z < -6; z += 3) teeth.push([z, 1.15], [z + 2.1, 2.3], [z + 3, 1.15]);
  const outline = [[-jaw + 0.5, 0.2], [-jaw + 0.5, 1.15], ...teeth, [-3.9, 1.4], [-2.7, 2.6], ...round(2.4, Math.PI, 0, pin), [2.8, 2.7], [4.4, 1.4], [lever - 1.6, 1], [lever - 0.8, 0.2]];
  const fixed = [
    strip([[-jaw + 0.15, 2.1, wide], [-jaw + 0.25, 1.1, wide], [-jaw + 0.65, 0.48, wide], [-jaw + 1.4, 0.26, wide], [-jaw + 3, 0.25, wide], [-jaw / 2, 0.25, wide], [0, 0.25, wide], [lever - 3, 0.25, wide], [lever - 1.7, 0.28, wide], [lever - 0.7, 0.6, wide - 0.2], [lever - 0.2, 1.3, wide - 0.8]], 0),
    wall(outline, wide / 2), wall(outline, -wide / 2 + SHEET),
  ];
  // ---- the pin through both ears, its two heads, and the spring round it with one leg on the trough
  const bar = (r, long, x = 0) => new THREE.CylinderGeometry(r, r, long, 24).rotateZ(Math.PI / 2).translate(x, pin, 0);
  fixed.push(bar(0.8, wide + 0.9), ...[-1, 1].flatMap((s) => [bar(1.35, 0.35, s * (wide / 2 + 0.18)), bar(0.75, 0.3, s * (wide / 2 + 0.42))]));
  const coil = Array.from({ length: 41 }, (_, i) => { const a = Math.PI * 1.5 + (i / 40) * Math.PI * 2 * 3.4; return [-1.7 + (i / 40) * 3.4, pin + Math.sin(a) * 1.35, Math.cos(a) * 1.35]; });
  fixed.push(wire([[-1.9, 0.95, lever - 3.2], [-1.8, 1.3, lever - 6], [-1.75, 2.3, 1.7], ...coil]));
  // ---- the other half turns on the pin: a narrow prong, two ears inside the first ones, and the lever you press
  const top = [[-31.4, -2.6, 1.9], [-30.6, -3.05, 2.1], [-27, -2.75, 2.3], [-20, -1.7, 2.7], [-12, -0.2, 3.1], [-6, 1.2, 3.8], [-3.6, 1.75, 6], [0, 2.3, 6.5], [3, 3, 6.6], [7, 4.75, 6.7], [lever - 1.2, 6.6, 6.8], [lever - 0.3, 7.6, 6.5]];
  const ear = [[-3.4, 1.7], [-2, -0.7], ...round(2, Math.PI * 1.15, Math.PI * 1.85), [2.2, -0.4], [8.6, 5.4], [7, 4.8], [3, 3], [0, 2.3]];
  const moving = [strip(top), wall(ear, wide / 2 - 0.65), wall(ear, -wide / 2 + 0.65 + SHEET), wire([[1.7, 0.9, 1], [1.8, 2.2, 3], [1.85, 4.1, 7.4]].map(([x, y, z]) => [x, y, z]))];
  prong.position.y = pin;
  for (const [to, list] of [[group, fixed], [prong, moving]]) { const m = new THREE.Mesh(join(list), metal); m.castShadow = m.receiveShadow = true; to.add(m); }
  group.add(prong);
  return { group, prong, open(v) { prong.rotation.x = v * OPEN; } };
}

/** Opens the clip all the way, or closes it, as a hand would. state.clipOpen holds where it is. */
export function clipHand(clip, state, markDirty) {
  let run = 0;
  return () => new Promise((done) => {                      // it is done when the clip has stopped
    const from = state.clipOpen, to = from > 0.5 ? 0 : 1, t0 = performance.now(), dur = reduceMotion.matches ? 0 : 380;
    cancelAnimationFrame(run);
    const step = (now) => {
      const u = dur ? Math.min(1, Math.max(0, (now - t0) / dur)) : 1;
      state.clipOpen = from + (to - from) * (1 - (1 - u) ** 3);
      clip.open(state.clipOpen);
      markDirty();
      if (u < 1) run = requestAnimationFrame(step); else done();
    };
    step(t0);
  });
}
