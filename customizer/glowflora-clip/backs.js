// The three backs of the Stem and the way one is swapped for another.
//
// On case V8 the back is held by its own two side arms: each has a catch at the top corner that hooks onto the front. To take it off, both arms
// bend out until the catches are free, the back slides 3 mm toward the round end, out of its rails, and then lifts off (project files,
// hardware/stem-case/v8-2026-12-25). The move here is the same, only slower, and then the back goes away below.
//
//   clip     the back as it is printed, with the alligator clip on a piece of foam tape
//   magnet   DRAWN HERE, there is no such part yet: a round pad on the same back, with two 10 x 2 mm magnets shut inside
//   blank    the back as it is printed, with nothing on it
import * as THREE from "three";
import { reduceMotion } from "../shared/stage.js";

export const BACKS = { clip: "Clip back", magnet: "Magnet back", blank: "Blank back" };
export const BACK_IDS = Object.keys(BACKS);
/** "clip-magnet" -> ["clip", "magnet"]; always at least one, and in one order */
export const backsOf = (value) => { const on = BACK_IDS.filter((id) => String(value).split("-").includes(id)); return on.length ? on : ["clip"]; };

const ARM = { out: 1.45, long: 22, x: 12.6, slide: 3 };     // mm: how far the end of an arm bends out (its catch reaches in 1.3), its length, where it starts, and the slide that frees the back
const PAD = { r: 12.4, high: 3, edge: 1.1, from: 8.6 };     // mm, in the frame of the case: from is the flat outside of the back
const MAGNET = { r: 5, x: 5.7, z: 10.2 };
const OFF = 1700, ON = 1700, TURN = 650;                     // ms; the view turns first, so you see the arms bend

/** lets the two arms of the back bend out: each is fixed at the round end, like a springboard */
function bendArms(m) {
  const bend = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uArms = bend;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uArms;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
      if (position.y > 0.0 && (abs(position.x) > ${ARM.x.toFixed(1)} || (position.z < 7.3 && position.y > 19.0))) {
        float along = min(position.y / ${ARM.long.toFixed(1)}, 1.0);
        transformed.x += sign(position.x) * uArms * along * along * (3.0 - along) / 2.0;
      }`);
  };
  m.customProgramCacheKey = () => "arms";
  return bend;
}
const part = (v, a, b) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
/** where the back is at v: 0 on the case, 1 gone */
const pose = (v) => ({
  arms: ARM.out * (part(v, 0, 0.22) - part(v, 0.42, 0.55)),
  offset: [0, 16 * part(v, 0.42, 0.78), -ARM.slide * part(v, 0.22, 0.4) - 27 * part(v, 0.54, 1)],
  shows: 1 - part(v, 0.68, 0.97),
});

/** the same move by hand, to look inside: here the back stays in view, beside the case */
const lifted = (v) => ({
  arms: ARM.out * (part(v, 0, 0.25) - part(v, 0.5, 0.65)),
  offset: [30 * part(v, 0.62, 1), 13 * part(v, 0.45, 0.75) + 9 * part(v, 0.7, 1), -ARM.slide * part(v, 0.25, 0.45) + ARM.slide * part(v, 0.7, 1)],
});

/**
 * @param {object} o
 * @param {THREE.Material} o.material     of the back
 * @param {THREE.Material[]} o.fades      of all that goes with it
 * @param {THREE.Group} o.space           a group in the frame of the case, in the part "back"
 * @param {() => void} o.moved            draw the parts at their new places
 * @param {(out: () => void, home: () => void) => boolean} o.watch   turn the view to the back, and say if it had to turn; out and home put it where it will go and back again
 * @param {(id: string) => void} [o.changed]   another back is on the case
 */
export function createBacks({ material, fades, space, moved, watch, changed }) {
  const arms = bendArms(material);
  let on = "clip", want = "clip", at = 0, up = 0, busy = null;
  // the magnet back: a low round pad with a 45 degree edge. The magnets are inside it, so all you see is the pad
  const { r, high, edge, from } = PAD;
  const pad = new THREE.Mesh(new THREE.LatheGeometry([[r, 0], [r, high - edge], [r - edge * 0.3, high - edge * 0.45], [r - edge, high], [0, high]].map(([x, y]) => new THREE.Vector2(x, y)), 72).rotateX(Math.PI / 2), material);
  pad.position.z = from - 0.01;
  pad.visible = false;
  space.add(pad);
  const magnets = [-1, 1].map((s) => Array.from({ length: 36 }, (_, i) => new THREE.Vector3(s * MAGNET.x + MAGNET.r * Math.cos((i / 36) * 2 * Math.PI), MAGNET.r * Math.sin((i / 36) * 2 * Math.PI), MAGNET.z)));

  for (const m of fades) m.userData.whole = { opacity: 1, transparent: false, depthWrite: true };
  function put(v) {
    at = v;
    const { arms: bent, shows } = pose(v);
    arms.value = bent;
    for (const m of fades) {
      const left = m.userData.left ?? 1;                    // less than 1 while Explore has it see-through (../shared/panels.js)
      if (m.transparent !== shows * left < 1) { m.transparent = shows * left < 1; m.needsUpdate = true; }
      m.opacity = shows * left;
    }
    moved();
  }
  function change(id) { on = id; pad.visible = id === "magnet"; changed?.(id); }
  const run = (a, b, ms) => new Promise((done) => {
    const t0 = performance.now(), step = () => { const u = Math.min(1, (performance.now() - t0) / ms); put(a + (b - a) * u); if (u < 1) requestAnimationFrame(step); else done(); };
    step();
  });
  async function play() {
    if (watch(() => { at = 0.55; moved(); }, () => { at = 0; moved(); })) await new Promise((r) => setTimeout(r, TURN));
    while (on !== want) {
      await run(0, 1, OFF);
      change(want);
      await run(1, 0, ON);
    }
    busy = null;
  }
  return {
    get on() { return on; },
    get next() { return BACK_IDS[(BACK_IDS.indexOf(want) + 1) % BACK_IDS.length]; },
    /** put this back on the case. quiet: at once, with no move */
    show(id, quiet = false) {
      want = id;
      if (busy) return busy;
      if (on === id) return null;
      if (up) { change(id); moved(); return null; }          // it is off already
      if (quiet || reduceMotion.matches) { change(id); put(0); if (!quiet) watch(() => {}, () => {}); return null; }
      return (busy = play());
    },
    /** what a swap adds to the place of the back, and of what is on it */
    offset: () => (up ? lifted(up) : pose(at)).offset,
    /** take the back off to look inside: 0 on the case, 1 off, in view beside it */
    lift(v) { up = v; arms.value = lifted(v).arms; moved(); },
    /** the outlines of the magnets, for the tag */
    magnets: () => { space.updateWorldMatrix(true, false); return on === "magnet" && !busy ? magnets.map((ring) => ring.map((p) => p.clone().applyMatrix4(space.matrixWorld))) : []; },
    /** for tests */
    get place() { return at; }, arms,
  };
}
