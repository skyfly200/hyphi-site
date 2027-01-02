// Which customizers the site lists: products/lineup.json, with each product's switch from the shop's admin page.
// The live site gets only the shown ones. Anywhere else (a preview, your own computer) all are listed, and the hidden ones are marked.
import { availability } from "./availability.js";
let answer = null;
/** [{ slug, name, customizer, shown }], in order. Without an answer from the shop, every product counts as hidden. */
export function lineup() {
  answer ??= (async () => {
    const base = globalThis.HyphiBase ?? "", get = async (url) => (await fetch(url)).json();
    const [{ products }, shown] = await Promise.all([get(`${base}/products/lineup.json`), availability().then((a) => a.shown)]);
    // an unlisted address for friends (products/place.js): all that are ready to look at, whatever the switches say
    if (base) return products.filter((p) => p.friends !== false).map((p) => ({ ...p, customizer: base + p.customizer, picture: base + p.picture, shown: true }));
    const live = /(^|\.)hyphi\.art$/.test(location.hostname);
    return products.map((p) => ({ ...p, shown: shown.includes(p.slug) })).filter((p) => p.shown || !live);
  })().catch(() => []);
  return answer;
}
