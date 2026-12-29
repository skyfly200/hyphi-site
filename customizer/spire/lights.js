// The lights in the Hyphi Spire: one uncut fairy light string, folded into seven thin stalks (project files,
// hyphi/tube-light, section 000: "The folded string sounds good", Skyler, Dec 29). There a stalk was 93.5 mm high, for
// the tubes of the box, so the top of a taller column stayed dark. Here the stalks are folded as high as the column, from
// the same string: a longer fold only uses more of it. No three.js here, so tests can use it.
//
// ESTIMATE, nothing is built yet. A stalk this high is too soft to stand by itself: a piece of the green floral wire goes
// in the twist. One coin cell gives about the same light however many LEDs share it, so each one is weaker in a tall column.
// Units are mm, z up, table at 0.
export const BASE_TOP = 18, FLOOR = 11.5;                   // the base, and the plate that the stalks stand on
export const FOOT = BASE_TOP + 1;                           // the column stands in its ring, 1 mm above the base
export const PITCH = 13;                                    // from one stalk to the next
export const STALKS = [[0, 0], ...[0, 1, 2, 3, 4, 5].map((i) => [PITCH * Math.cos((i * Math.PI) / 3), PITCH * Math.sin((i * Math.PI) / 3)])];
const SPACING = 100;                                        // Skyler's strings: a light every 4 in
const FREE = 4;                                             // from the end of a stalk to the closed top of the column
export const MOST = 32;                                     // lights the page can draw; the tallest column needs 28

/** Where the lights come out for stalks this high, with the first light this far along the string. */
function along(stalk, first) {
  const turn = 2 * stalk + PITCH, leds = [];                // one stalk: up, down, and over to the next
  for (let s = first; s < turn * STALKS.length; s += SPACING) {
    const i = Math.floor(s / turn), at = s - i * turn, up = at < stalk;
    if (at < 2 || at > 2 * stalk - 2) return null;          // a light under the plate would be lost
    leds.push([STALKS[i][0] + (up ? 0.9 : -0.9), STALKS[i][1], FLOOR + (up ? at : 2 * stalk - at)]);
  }
  return leds;
}
/**
 * The folds for a column of this height: how high the stalks are, where each light sits, and how much string it takes.
 * A few mm more or less in a fold moves all lights along, so it looks for the fold that spreads them best from foot to top.
 */
export function foldFor(height) {
  const low = FOOT + 6, high = FOOT + height, most = high - FREE - FLOOR;
  let best = null;
  for (let stalk = most; stalk > most - 14; stalk -= 1) for (let first = 5; first < SPACING; first += 5) {
    const leds = along(stalk, first);
    if (!leds) continue;
    const z = [low, ...leds.map((p) => p[2]).sort((a, b) => a - b), high], gap = Math.max(...z.slice(1).map((v, i) => v - z[i]));
    let near = Infinity;
    leds.forEach((a, i) => { for (let j = 0; j < i; j++) near = Math.min(near, Math.hypot(a[0] - leds[j][0], a[1] - leds[j][1], a[2] - leds[j][2])); });
    const hidden = leds.filter((p) => p[2] < FOOT + 2).length;   // down in the ring, where nobody sees it
    const score = gap - 0.35 * Math.min(near, 16) + 3 * hidden;
    if (!best || score < best.score) best = { score, stalk, leds, string: STALKS.length * (2 * stalk + PITCH) };
  }
  return best;
}
