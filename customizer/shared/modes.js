// The three modes of a customizer, as three buttons on top of the bar. One mode shows at a time, so that each view has only what you need there:
//   Customize   what your product looks like: the cards (the first one has Randomize all), Share and the order button. The page starts here
//   Control     what you do with the real thing: its lights, and the parts that open (#lights-panel, createLights)
//   Explore     how it is made: how you see it, Info with a dot on each part, and Take apart (#explore-panel, createExplore, createDetails)
// The buttons are #customize, #lights and #explore; the panels and the dots are in panels.js and details.js. A page without .cz-modes has round buttons.
import { $ } from "./stage.js";

const box = () => $("dock").querySelector(".cz-modes");
export const hasModes = () => !!box();
/** Which mode the bar is in: after a panel or the tags opened or closed. */
export function markMode() {
  const dock = $("dock").classList, at = dock.contains("is-panel") && !$("explore-panel").hidden ? "explore" : dock.contains("is-panel") ? "lights" : "customize";
  for (const b of box()?.querySelectorAll("button") ?? []) b.setAttribute("aria-pressed", String(b.id === at));
}
