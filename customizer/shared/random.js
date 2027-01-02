// Randomize all: a new pick for every choice in the bar, and a new seed. The lights stay as they are, since they are not part of the design.
//
// Each pick goes through the select of that choice, so the page does the same as for a pick by hand, in the order of the bar: a shape can take away
// the choices after it. Every option that the bar offers can come up (Skyler, Jan 1: "Make sure it randomizes every option"), so also the ones that can only be looked
// at for now ("soon") and the colors that are out of stock: the card says so, as always. A choice of three or more never keeps the option it had, so each press shows.
// The design from before is one step Back in the browser. A second press right after the first one adds no step.
import { $ } from "./stage.js";

export const oneOf = (list) => list[Math.floor(Math.random() * list.length)];
/** the values that a select offers now */
export const openIn = (n) => [...n.options].filter((o) => !o.disabled).map((o) => o.value);
const say = (n, type) => n.dispatchEvent(new Event(type, { bubbles: true }));

/**
 * @param {object} o.stage
 * @param {(id: string) => boolean} [o.skip]   a select to leave alone right now
 * @param {() => void} [o.also]                what has no select of its own, such as the seed, and what the page must pick itself. It goes last
 */
export function setupRandom({ stage, skip = () => false, also }) {
  let made = null;                                           // the address of the last random design
  $("random").onclick = () => {
    if (stage.growing) return;                               // the last one is still on its way
    stage.together(pick);
  };
  function pick() {
    if (location.hash !== made) History.prototype.pushState.call(history, history.state, "", location.href);
    for (const n of $("dock").querySelectorAll(".cz-group select, .cz-group input")) {
      if (skip(n.id) || !(n.tagName === "SELECT" || n.type === "range")) continue;
      if (n.tagName === "SELECT") {
        const all = openIn(n);
        if (all.length < 2) continue;
        n.value = oneOf(all.length > 2 ? all.filter((v) => v !== n.value) : all);
      } else {
        const [min, max, step] = [n.min, n.max, n.step].map(Number);
        n.value = String(min + step * Math.floor(Math.random() * ((max - min) / step + 1)));
        say(n, "input");
      }
      say(n, "change");
    }
    also?.();
    stage.refreshInfo();
    stage.look(null);                                        // some choices show their own part; now the whole product
    made = location.hash;
  }
}
