// Take a model apart and put it together again, one part at a time, forward or back, also in the middle of a move. Shared by the customizers;
// the buttons are in the Explore panel (panels.js). The view follows, so the parts stay large and in the middle. With reduced motion the parts jump.
import { reduceMotion } from "./stage.js";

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
 * @param {(k: number) => void} [onGoal]   the step it is on, or on its way to
 */
export function createStepper({ stage, state, steps, onGoal }) {
  const MOVE = 450, HOME = 900;       // ms: one part, and at most for all of them together
  let goal = 0, anim = 0;
  // a step whose parts are not on this product is left out
  const there = (k) => k === 0 || steps[k].some((id) => stage.parts[id].group.visible);
  /** the step after this one in that direction, or null */
  function next(dir) {
    let k = goal + dir;
    while (k > 0 && k < steps.length && !there(k)) k += dir;
    return k < 0 || k >= steps.length ? null : k;
  }
  function goTo(k, longest = Infinity) {
    const from = state.explode * 100, t0 = performance.now(), far = Math.abs(k - from), dur = reduceMotion.matches ? 0 : Math.min(longest, MOVE * Math.max(0.4, far));
    if (goal === k && !far) return;
    goal = k;
    onGoal?.(k);
    stage.frameAt(k / 100);
    cancelAnimationFrame(anim);
    const run = (now) => {
      const u = dur ? Math.min(1, Math.max(0, (now - t0) / dur)) : 1, e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
      state.explode = u < 1 ? (from + (k - from) * e) / 100 : k / 100;
      stage.applyExplode();
      if (u < 1) anim = requestAnimationFrame(run);
    };
    run(t0);
  }
  return {
    get goal() { return goal; }, next,
    step(dir) { const k = next(dir); if (k != null) goTo(k); },
    /** put it all back together */
    home() { goTo(0, HOME); },
  };
}
