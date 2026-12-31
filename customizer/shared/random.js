// Randomize all: a new pick for every choice in the bar, and a new seed. The lights stay as they are, since they are not part of the design.
//
// Each pick goes through the select of that choice, so the page does the same as for a pick by hand, in the order of the bar: a shape can take away
// the choices after it. Choices that can only be looked at for now ("soon") are in it too; the button at the top says so, as always. A color that is out of stock is not.
// The design from before is one step Back in the browser. A second press right after the first one adds no step.
import { $ } from "./stage.js";

const oneOf = (list) => list[Math.floor(Math.random() * list.length)];
const say = (n, type) => n.dispatchEvent(new Event(type, { bubbles: true }));

/**
 * @param {object} o.stage
 * @param {(id: string) => boolean} [o.skip]   a select to leave alone right now
 * @param {() => void} [o.also]                what has no select of its own, such as the seed. It goes last
 */
export function setupRandom({ stage, skip = () => false, also }) {
  let made = null;                                           // the address of the last random design
  $("random").onclick = () => {
    if (location.hash !== made) History.prototype.pushState.call(history, history.state, "", location.href);
    for (const n of $("dock").querySelectorAll(".cz-group select, .cz-group input[type='range']")) {
      if (skip(n.id)) continue;
      if (n.tagName === "SELECT") {
        const open = [...n.options].filter((o) => !o.disabled && !o.textContent.endsWith(" (out)") && !(n.dataset.many !== undefined && o.value.includes("-")));
        if (!open.length || (open.length === 1 && open[0].value === n.value)) continue;
        n.value = oneOf(open).value;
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
  };
}
