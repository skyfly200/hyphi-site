// The light in the Hyphi Spire: a slim white core in the middle with two spiral grooves. The same core and the same base
// take either of two lights (Skyler, Dec 29: "Both"):
// - warm: two warm white LED filaments, 300 mm long, one in each groove;
// - color: two 300 mm pieces of thin addressable LED strip, 48 LEDs each, in the same grooves.
// The length of a groove is always 300 mm, so a taller column gets the same light with fewer turns.
// Drawing and print files: project files, hyphi/spire-customizer/light-core. No three.js here, so tests can use it.
//
// ESTIMATE: nothing is printed or measured yet. Units are mm, z up, table at 0.
export const BASE_TOP = 18, SEAT = 11.5, FLOOR = 13.1;      // the base, the seat of the core, and the top of the core's foot
export const FOOT = BASE_TOP + 1;                           // the column stands in its ring, 1 mm above the base
export const CORE = 9, AT = 8.8;                            // radius of the core, and of the middle of the light in its groove
export const LENGTH = 300, STRIP_LEDS = 48;                 // of one filament or one piece of strip
const LOW = 4, FREE = 7;                                    // from the foot, and from the top, of the column to the light

/** Where the two spirals run in a column of this height: from z = low to high, turning "turn" radians for each mm. */
export function spiralFor(height) {
  const low = FOOT + LOW, high = FOOT + height - FREE, rise = high - low;
  return { low, high, top: FOOT + height - 4, turn: Math.sqrt(LENGTH ** 2 - rise ** 2) / AT / rise };
}
/** A point on spiral k (0 or 1), t from 0 at the foot to 1 at the top. */
export function spiralAt({ low, high, turn }, k, t, r = AT) {
  const z = low + t * (high - low), a = k * Math.PI + (z - low) * turn;
  return [r * Math.cos(a), r * Math.sin(a), z];
}

/** The lights to choose from. The strip can show any color, or many at once. */
export const LIGHTS = { warm: "Warm white", color: "One color", rainbow: "Rainbow" };
export const WARM = 0xff9f4d;
/** the color pages before Dec 29, 4:30 PM: they are hues of the strip now */
export const OLD_COLORS = { amber: 25, pink: 340, violet: 255, blue: 215 };
/** hue of a rainbow at this part of the height: red at the foot, violet at the top */
export const rainbow = (t) => 285 * Math.min(1, Math.max(0, t));
const NAMES = [[15, "Red"], [45, "Orange"], [70, "Yellow"], [165, "Green"], [195, "Teal"], [245, "Blue"], [290, "Violet"], [345, "Pink"], [361, "Red"]];
export const nameOf = (hue) => NAMES.find(([to]) => hue < to)[1];
