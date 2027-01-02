// One rule for seeds, used by the customizers, the shop and the server (netlify/functions/lib/designs.mjs), so the
// seed on the screen is the seed that is stored and grown. Plain JavaScript: no page and no three.js.
export const MAX_SEED = 200;

/** Half of an emoji (a lone surrogate) can't be stored or put in a link: it becomes the replacement character. */
export const wellFormed = (s) => String(s).replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (m) => (m.length === 2 ? m : "\ufffd"));
/** Text as it is stored: no control characters, no space at the ends. */
export const cleanText = (s) => wellFormed(String(s).replace(/[\u0000-\u001f\u007f]/g, "")).trim();
/** A typed or linked seed as the page uses it: stored form, cut to the length the shop keeps. */
export const cleanSeed = (s) => cleanText(cleanText(s).slice(0, MAX_SEED));

/** Why nothing can grow from this seed, in words for the visitor, or "" when it is fine. */
export function seedProblem(seed) {
  const s = cleanText(seed);
  return /^0x/i.test(s) && !/^0x[0-9a-f]*$/i.test(s) ? "A word that starts with 0x can only have 0 to 9 and a to f after it." : "";
}
/** The seed to use from a link or a saved design, or "" when it can't grow. */
export const usableSeed = (seed) => (seed == null || seedProblem(seed) ? "" : cleanSeed(seed));
