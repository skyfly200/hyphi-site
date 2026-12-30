// The calyx: the printed cup that holds the lily on its stem (Skyler, Dec 30: "the cup or cup and lock design"). Used by the Stem and the Planter.
// The models come from scripts/make-calyx.mjs. Nothing is printed yet, so the sizes can still change: a new model, and its seat here.
// The lock bead of the second design is hidden in the flower, so it is not drawn. The Sprout has a wider stem and needs a cup of its own.
import { loadGlb } from "./stage.js";

/** For each cup, how far above the closed point of the lily its stem ends, in mm. 120 and 150 are the flower sizes of the Planter. */
export const CALYX_SEAT = { stem: 3.5, 120: 4.4, 150: 5.7 };
/** the end of a branch of the Planter fits a cup of 4.2 mm */
export const BRANCH_END = 2.1;
const cups = new Map();
/** The shape of a cup, in mm. z is up the flower, and 0 is the closed point of the lily. */
export function loadCalyx(id) {
  if (!cups.has(id)) cups.set(id, loadGlb(new URL(`./models/calyx_${id}.glb`, import.meta.url).href).then((root) => {
    let shape;
    root.updateMatrixWorld(true);
    root.traverse((m) => { if (m.isMesh) shape = m.geometry.applyMatrix4(m.matrixWorld); });
    return shape;
  }).catch((err) => { cups.delete(id); throw err; }));
  return cups.get(id);
}
