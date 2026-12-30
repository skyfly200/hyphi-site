// The cutaway ("Cut open" in the Explore panel): it cuts the ornament, the stem and the case in half and shows what is inside, with a tag on each thing. It uses the tags and
// the line in the bar that the Stem has for its details, so there is no panel. It changes only the view, not the design.
//
// Where each thing comes from:
//   the case and its bottom piece   the real print files, version 3 of the case (scripts/make-sprout-case.mjs)
//   the main board                  the real board file from Dec 10 (scripts/make-sprout-board.mjs)
//   the LED board and the wires     models/inside.glb, from the model of the stem with short ends (scripts/make-sprout-stem.mjs). The LED board is at the
//                                   size it needs for the 32 mm ornament with 12 sides; it is not drawn as a board yet. No other shape has one, so the
//                                   button is only there for the one with 12 sides
//   the battery, and the last bend of the tail to its connector     drawn here: there is no model of them. The space under the main board is real
import * as THREE from "three";
import { reduceMotion, loadGlb } from "../shared/stage.js";
import { createDetails } from "../shared/details.js";

const TIME = 450;                                            // ms for the cut
const FRONT = [0.3, -1, 0.16];                              // the side to look from: at the cut

/** Lets a material show a cut: where you see the back of a face through the cut, it is one even color, like the solid inside of the part.
 *  walls: for the frame of the one with 12 sides. The model still has its first hinges, thick rods inside along each edge, where the board sits
 *  now. While it is open, only the walls show: axes are the directions of the windows (one of each opposite pair), deep is how far out the walls start. */
export function cuttable(m, walls) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    if (walls) {
      Object.assign(sh.uniforms, walls);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCutAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCutAt = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vCutAt;\nuniform vec3 uWalls[6];\nuniform float uDeep;").replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        #if NUM_CLIPPING_PLANES > 0
          { float out_ = 0.0; for (int i = 0; i < 6; i++) out_ = max(out_, abs(dot(vCutAt, uWalls[i]))); if (out_ < uDeep) discard; }
        #endif`);
    }
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
      #if NUM_CLIPPING_PLANES > 0
        if (!gl_FrontFacing) { outgoingLight = diffuse * 0.62 + 0.05; diffuseColor.a = 1.0; }
      #endif
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (walls ? "cut walls" : "cut");
  return m;
}

/** the end of the flat tail: out of the stem, round a bend and into the connector on the main board. Frame of the stem. */
function tailEnd() {
  const path = [[0, -2.1]], R = 1.7, Z = -3.97, T = 0.15;
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * (Math.PI / 2); path.push([-R + R * Math.cos(a), Z + R - R * Math.sin(a)]); }
  path.push([-5.9, Z]);
  const side = (k) => path.map(([x, z], i) => { const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return new THREE.Vector2(x - ((b[1] - a[1]) / d) * k, z + ((b[0] - a[0]) / d) * k); });
  return new THREE.ExtrudeGeometry(new THREE.Shape([...side(T), ...side(-T).reverse()]), { depth: 2.5, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 1.25, 0);
}

/**
 * @param {object} o.stage
 * @param {THREE.Vector3} o.at          where the stem leaves the case
 * @param {() => THREE.Material[]} o.materials   what the cut goes through
 * @param {() => {center: THREE.Vector3, color: THREE.Color}[]} o.faces   the windows of the ornament: where they are in the world, and their light now
 * @param {(v: number) => void} o.opened   how far it is cut now, 0 to 1
 * @param {() => boolean} o.fits        true while the ornament is the one the board is made for
 * @param {() => Promise} o.need        loads the main board, if it is not there yet
 * @param {() => void} o.closed         it was closed from here, with Escape or because another ornament came
 * @param {() => THREE.Vector3[]} o.battery   where the battery is in the world, for its tag
 */
export function createInside({ stage, at, materials, faces, opened, fits, need, closed, battery }) {
  const group = new THREE.Group(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const leds = [], spots = { board: [], tail: [], wires: [] };
  let open = false, seen = false, run = 0, loaded = null;
  group.visible = false;
  group.position.copy(at);
  stage.parts.stem.group.add(group);

  /** the triangles of a mesh, each on its own, in the frame of the file */
  function flat(m) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position, at = new Float32Array(p.count * 3), v = new THREE.Vector3(), out = new THREE.BufferGeometry();
    m.updateWorldMatrix(true, false);
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(at, i * 3);
    out.setAttribute("position", new THREE.BufferAttribute(at, 3)); out.computeVertexNormals();
    return out;
  }
  async function load() {
    const model = await loadGlb(new URL("./models/inside.glb", import.meta.url).href), meshes = [];
    model.traverse((m) => { if (m.isMesh) meshes.push(m); });
    for (const m of meshes) {
      const g = flat(m), name = m.name || m.parent?.name;
      if (name !== "leds") { group.add(new THREE.Mesh(g, m.material)); if (name === "board") spots.board.push(...points(g, 40, (p) => p.z > 44)); continue; }
      // each LED is a box of 12 faces: they go apart, so each one can have the color of its own window
      const p = g.attributes.position, boxes = [], c = new THREE.Vector3();
      for (let i = 0; i < p.count; i += 3) {
        c.set(0, 0, 0); for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(p, i + k)); c.divideScalar(3);
        let box = boxes.find((b) => b.middle.distanceTo(c) < 1.6);
        if (!box) boxes.push(box = { middle: c.clone(), at: [] });
        for (let k = 0; k < 9; k++) box.at.push(p.array[i * 3 + k]);
      }
      for (const { at: list } of boxes) {
        const one = new THREE.BufferGeometry();
        one.setAttribute("position", new THREE.Float32BufferAttribute(list, 3)); one.computeVertexNormals(); one.computeBoundingBox();
        const led = new THREE.Mesh(one, new THREE.MeshStandardMaterial({ color: 0xf4f4ee, roughness: 0.4, emissive: 0x000000 }));
        leds.push(led); group.add(led);
      }
    }
    group.add(new THREE.Mesh(tailEnd(), new THREE.MeshStandardMaterial({ color: 0xb5651d, roughness: 0.5, side: THREE.DoubleSide })));
    spots.tail.push(new THREE.Vector3(0, 0, 12)); spots.wires.push(new THREE.Vector3(0.93, 0, 24));
  }
  function points(g, step, keep) { const out = [], p = g.attributes.position; for (let i = 0; i < p.count; i += step) { const v = new THREE.Vector3().fromBufferAttribute(p, i); if (keep(v)) out.push(v); } return out; }
  const world = (key) => () => { group.updateWorldMatrix(true, false); return spots[key].map((v) => v.clone().applyMatrix4(group.matrixWorld)); };

  /** v: 0 whole, 1 cut to the middle. The cut comes in from the front. */
  function cut(v) {
    const list = v > 0 ? [plane] : null;
    plane.constant = 24 * (1 - v) - at.y;
    for (const m of materials()) if (!!m.clippingPlanes !== !!list) {
      m.clippingPlanes = list;
      if (list) { m.userData.side = m.side; m.side = THREE.DoubleSide; } else m.side = m.userData.side ?? m.side;
      m.needsUpdate = true;
    }
    group.visible = v > 0 || (seen && fits());
    opened(v);
    light();
    stage.markDirty();
  }
  /** each LED has the color of the window in front of it */
  function light() {
    if (!group.visible || !leds.length) return;
    const all = faces(), c = new THREE.Vector3();
    group.updateWorldMatrix(true, false);
    for (const l of leds) {
      l.geometry.boundingBox.getCenter(c).applyMatrix4(group.matrixWorld);
      let best = null, far = Infinity;
      for (const f of all) { const d = f.center.distanceTo(c); if (d < far) { far = d; best = f; } }
      if (best) l.material.emissive.copy(best.color).multiplyScalar(1.6);
    }
  }
  function slide(to) {
    const me = ++run, t0 = performance.now(), from = 1 - to;
    const step = () => {
      if (me !== run) return;
      const u = reduceMotion.matches ? 1 : Math.min(1, (performance.now() - t0) / TIME), e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
      cut(u < 1 ? from + (to - from) * e : to);
      if (u < 1) requestAnimationFrame(step);
    };
    step();
  }
  const details = createDetails({
    stage, button: document.createElement("button"),        // the Explore panel opens it
    items: [
      { name: "Flex PCB", text: "One custom board, folded into 12 panels with an LED on each.", at: world("board"), from: FRONT },
      { name: "Wires", text: "Two aluminum wires hold the stem the way you bend it.", at: world("wires"), from: FRONT },
      { name: "Flex tail", text: "The flat end of the board runs down the stem and plugs in here.", at: world("tail"), from: [0.55, -1, 0.1] },
      { name: "Main board", text: "Runs the lights, listens to the music and charges by USB-C.", at: ["board"], from: [0.25, -1, 0.5] },
      { name: "Battery", text: "A 120 mAh rechargeable cell under the main board.", at: battery, from: [0.25, -1, 0.05] },
    ],
    opened(is) {
      open = is;
      slide(is ? 1 : 0);
    },
  });
  const get = () => (loaded ??= load().catch((err) => { loaded = null; throw err; }));
  return {
    light, fits, load: get,
    /** cut it open, or close it; what is inside comes first. wanted(): still so, after the wait */
    async open(on, wanted) {
      if (on && !open) {
        stage.busy("Opening the Sprout");
        try { await Promise.all([get(), need()]); } catch (err) { stage.showError("The inside did not load.", err); throw err; } finally { stage.busy(""); }
      }
      if (!on || wanted()) details.toggle(on);
    },
    /** the board in the ornament, for the see-through view. Only the one the board is made for has it */
    show(on) { seen = on; group.visible = open || (seen && fits()); light(); },
    /** after a new ornament: a cut goes through the new parts too */
    sync() { if (open && !fits()) { details.toggle(false); closed(); } else if (open) cut(1); else if (seen) group.visible = fits(); },
  };
}
