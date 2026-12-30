// Take a model apart and put it together again, from one button. Shared by the customizers.
//
// The first press takes the parts off one after another. From then on the button says "Assemble" and turns round: a
// press puts the parts back in the opposite order, from wherever they are, also in the middle of a move. Pressing it
// again while they go back takes them off again. The view follows, so the parts stay large and in the middle.
// With reduced motion the parts jump from step to step.
import { reduceMotion, svg } from "./stage.js";

/**
 * explodeAt for a page whose parts move out along their partInfo.explode, each at its own step, and stay there.
 * steps: the parts each step takes off; steps[0] is empty, for the model put together.
 */
export function outInOrder(steps, partInfo) {
  const stepOf = stepsOf(steps);
  return (id, t) => {
    const out = stepOf[id] == null ? 0 : Math.min(1, Math.max(0, t * 100 - (stepOf[id] - 1)));
    return { offset: partInfo[id].explode.map((v) => v * out), visible: true };
  };
}
/** part -> the step that takes it off */
export const stepsOf = (steps) => Object.fromEntries(steps.flatMap((ids, k) => ids.map((id) => [id, k])));

/**
 * @param {object} stage      the stage from createStage
 * @param {object} state      page state; explode holds the place in the steps / 100, with fractions during a move
 * @param {string[][]} steps
 * @param {() => Promise | null} [first]   what has to be there before a part can come off
 */
export function createStepper({ stage, state, steps, first }) {
  const LAST = steps.length - 1, button = document.getElementById("take-apart"), [icon, word] = button.children;
  const MOVE = 450, REST = 70;      // ms
  let playing = 0, anim = 0, timer = 0;      // playing: 0 still, 1 taking apart, -1 putting together
  const nextDir = () => (playing ? -playing : state.explode > 0 ? -1 : 1);
  function sync() {
    const apart = nextDir() === 1;
    word.textContent = apart ? "Take apart" : "Assemble";
    icon.innerHTML = svg(apart ? "apart" : "together");
  }
  /** move to step k, then go on with the next one */
  function goTo(k) {
    // a step whose parts are not on this product takes no time
    const none = steps[Math.max(k, Math.ceil(state.explode * 100 - 1e-3))].every((id) => !stage.parts[id].group.visible) && k > 0;
    const from = state.explode * 100, t0 = performance.now(), dur = none || reduceMotion.matches ? 0 : MOVE * Math.max(0.4, Math.min(1, Math.abs(k - from)));
    stage.frameAt(k / 100);
    cancelAnimationFrame(anim);
    const run = (now) => {
      const u = dur ? Math.min(1, Math.max(0, (now - t0) / dur)) : 1, e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
      state.explode = (from + (k - from) * e) / 100;
      stage.applyExplode();
      if (u < 1) anim = requestAnimationFrame(run); else timer = setTimeout(next, none ? 0 : dur ? REST : 700);
    };
    run(t0);
  }
  function next() {
    const at = state.explode * 100, k = playing > 0 ? Math.floor(at + 1e-3) + 1 : Math.ceil(at - 1e-3) - 1;
    if (k < 0 || k > LAST) { playing = 0; sync(); return; }
    goTo(k);
  }
  function play(dir) {
    clearTimeout(timer);
    cancelAnimationFrame(anim);
    playing = dir;
    sync();
    next();
  }
  button.onclick = async () => {
    const wait = first?.();
    if (wait) { try { await wait; } catch { return; } }
    play(nextDir());
  };
  sync();
  return { play };
}
