// Take a model apart and put it together again, one part after the other: a part for each press, or all of them in one go (play). It turns round at
// once, also in the middle of a move. Shared by the customizers; the buttons are in the Explore panel (panels.js). The view follows, so the parts stay
// large and in the middle. With reduced motion the parts jump.
import { reduceMotion } from "./stage.js";

/**
 * explodeAt for a page whose parts move out along their partInfo.explode, each at its own step, and stay there.
 * steps: the parts each step takes off; steps[0] is empty, for the model put together.
 */
export function outInOrder(steps, partInfo) {
  const stepOf = stepsOf(steps);
  return (id, t) => {
    const out = stepOf[id] == null ? 0 : partOut(t, stepOf[id]);
    return { offset: partInfo[id].explode.map((v) => v * out), visible: true };
  };
}
/** how far the parts of step k are out at t, 0 to 1. Each part starts and stops softly */
export function partOut(t, k) { const u = Math.min(1, Math.max(0, t * 100 - (k - 1))); return u * u * (3 - 2 * u); }
/** part -> the step that takes it off */
export const stepsOf = (steps) => Object.fromEntries(steps.flatMap((ids, k) => ids.map((id) => [id, k])));

/**
 * @param {object} stage      the stage from createStage
 * @param {object} state      page state; explode holds the place in the steps / 100, with fractions during a move
 * @param {string[][]} steps
 * @param {(k: number) => void} [onGoal]   the step it is on, or on its way to
 * @param {(id: string) => boolean} [has]  false for a part that is not on this product: a step with no part is left out
 */
export function createStepper({ stage, state, steps, onGoal, has = (id) => stage.parts[id].group.visible }) {
  const MOVE = 450, HOME = 900;       // ms: one part, and at most for all of them when Explore closes
  let goal = 0, anim = 0;
  const there = (k) => k === 0 || steps[k].some(has);
  /** the step after this one in that direction, or null */
  function next(dir) {
    let k = goal + dir;
    while (k > 0 && k < steps.length && !there(k)) k += dir;
    return k < 0 || k >= steps.length ? null : k;
  }
  function goTo(k, longest = Infinity) {
    // The way goes only over the steps that are there, so nothing stands still for a part that is not. On it, i is the i-th of them, and explode
    // goes from just before its step to that step.
    const way = steps.map((_, i) => i).filter((i) => there(i) || i === k), now = state.explode * 100;
    const place = (v) => { const i = way.findIndex((w) => w >= v); return i < 0 ? way.length - 1 : way[i] === v ? i : i - 1 + Math.max(0, v - way[i] + 1); };
    const value = (s) => { const i = Math.ceil(s - 1e-9); return i <= 0 ? 0 : way[i] - i + s; };
    const from = place(now), to = way.indexOf(k), t0 = performance.now(), far = Math.abs(to - from), dur = reduceMotion.matches ? 0 : Math.min(longest, MOVE * Math.max(0.4, far));
    if (goal === k && !far) return;
    goal = k;
    onGoal?.(k);
    stage.frameAt(k / 100);
    cancelAnimationFrame(anim);
    const run = (time) => {
      // it starts and stops softly over about one part, and goes evenly in between
      const u = dur ? Math.min(1, Math.max(0, (time - t0) / dur)) : 1, soft = Math.min(0.5, 0.5 / Math.max(1, far)), e = u < soft ? (u * u) / (2 * soft * (1 - soft)) : u > 1 - soft ? 1 - (1 - u) ** 2 / (2 * soft * (1 - soft)) : (u - soft / 2) / (1 - soft);
      state.explode = u < 1 ? value(from + (to - from) * e) / 100 : k / 100;
      stage.applyExplode();
      if (u < 1) anim = requestAnimationFrame(run);
    };
    run(t0);
  }
  return {
    get goal() { return goal; }, next,
    step(dir) { const k = next(dir); if (k != null) goTo(k); },
    /** all of it: every part off, or back on, one after the other */
    play(out) { goTo(out ? steps.findLastIndex((_, k) => there(k)) : 0); },
    /** put it all back together, quickly */
    home() { goTo(0, HOME); },
  };
}
