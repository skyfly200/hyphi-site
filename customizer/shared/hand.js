// A part that you open and close on the model, as a hand would: a cover, a back, a battery door. It is not part of the design, so no link holds it.
import { reduceMotion } from "./stage.js";

/** set(v) puts the part at v: 0 shut, 1 open. Returns { at, open, to(v) }: to moves it there and resolves when it is there. A new move takes over from the last one. */
export function hand(set, ms) {
  let at = 0, goal = 0, run = 0, done = null;
  function to(v) {
    cancelAnimationFrame(run); done?.();
    if (v === at) { goal = v; return Promise.resolve(); }
    const from = at, t0 = performance.now(), long = reduceMotion.matches ? 0 : ms * Math.abs(v - from);
    goal = v;
    return new Promise((r) => {
      done = r;
      const step = () => {
        const u = long ? Math.min(1, (performance.now() - t0) / long) : 1;
        set((at = from + (v - from) * u));
        if (u < 1) run = requestAnimationFrame(step); else { done = null; r(); }
      };
      step();
    });
  }
  return { to, get at() { return at; }, get open() { return goal > 0.5; } };
}
