// Take a model apart in steps, played from one button. Shared by the customizers that take apart in steps.
//
// The page gives its steps and draws each part's position itself (its explodeAt hook on the stage); this file runs
// the How it works controls: one main button plays every step in order, pausing on each long enough to read its
// labels and text, and at the end the same button plays it back together. Back and Next stay as small controls.
// With reduced motion the parts jump to each step instead of moving, and the steps still play in turn.
import * as THREE from "three";
import { $, isOff, reduceMotion, setOff } from "./stage.js";

/**
 * @param {object} o
 * @param {object} o.stage        the stage from createStage
 * @param {object} o.state        page state (explode holds the step number / 100)
 * @param {Array<{title, text, parts: string[], focus?: string[], elevation?: number}>} o.steps
 * @param {number} [o.pad]        mm of the model kept round the parts a step is about, so you see where they came from
 * @param {number} [o.homeElevation]
 */
export function createStepper({ stage, state, steps, pad = 30, homeElevation = 26 }) {
  const { parts, applyExplode } = stage;
  const LAST = steps.length - 1;
  const STEP_OF = {};
  steps.forEach((st, k) => st.parts.forEach((id) => (STEP_OF[id] = k)));
  const range = $("explode");
  let anim = 0, timer = 0, playing = 0, homeAz = null;
  const azNow = () => { const d = stage.camera.position.clone().sub(stage.controls.target); return THREE.MathUtils.radToDeg(Math.atan2(d.y, d.x)); };          // playing: 0 still, 1 taking apart, -1 putting back together

  function boxAtStep(k, ids) {
    const keep = state.explode;
    state.explode = k / 100;
    applyExplode();
    const b = new THREE.Box3();
    for (const id of ids) if (parts[id]?.ready && parts[id].group.visible) b.expandByObject(parts[id].group);
    state.explode = keep;
    applyExplode();
    return b;
  }
  const step = () => Number(range.value);
  function sync() {
    const k = step(), st = steps[k];
    $("step-title").textContent = st.title;
    $("step-text").textContent = st.text;
    $("explode-out").textContent = `Step ${k} of ${LAST}`;
    setOff($("step-back"), k === 0);      // not disabled: the button keeps the focus at the last step
    setOff($("step-next"), k === LAST);
    const play = $("step-play");
    play.textContent = playing === 1 ? "Pause" : playing === -1 ? "Pause" : k === 0 ? "Take it apart" : k === LAST ? "Put it back together" : "Play the rest";
  }
  function goTo(k) {
    k = Math.max(0, Math.min(LAST, Math.round(k)));
    const from = state.explode * 100, t0 = performance.now();
    const dur = reduceMotion.matches ? 0 : 550 * Math.min(3, Math.max(1, Math.abs(k - from)));
    range.value = k;
    sync();
    // frame the parts this step is about, where they start and where they end up
    if (from < 0.5) homeAz = azNow();            // remember the side it was seen from, to come back to it
    if (k === 0) stage.focus(boxAtStep(0, Object.keys(parts)), homeElevation, homeAz ?? undefined);
    else {
      const st = steps[k], ids = st.focus ?? st.parts;
      const b = boxAtStep(k, ids).union(boxAtStep(k - 1, ids));
      const c = b.getCenter(new THREE.Vector3());
      b.expandByPoint(c.clone().addScalar(pad)).expandByPoint(c.clone().subScalar(pad));
      // a step may turn the view to the side its parts come off; later steps keep that side unless they turn it
      const turned = steps.slice(1, k + 1).filter((x) => x.azimuth != null).at(-1)?.azimuth;
      stage.focus(b, st.elevation, turned ?? homeAz ?? undefined);
    }
    cancelAnimationFrame(anim);
    const run = (now) => {
      const u = dur ? Math.min(1, (now - t0) / dur) : 1, e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
      state.explode = (from + (k - from) * e) / 100;
      applyExplode();
      if (u < 1) anim = requestAnimationFrame(run);
    };
    run(t0);
    stage.refreshInfo();
    return dur;
  }
  // how long to stay on a step: enough to read its title, text and labels
  const dwell = (k, dir) => dir < 0 ? 1100 : Math.min(5200, 1600 + 32 * (steps[k].title.length + steps[k].text.length));
  function stop() { playing = 0; clearTimeout(timer); sync(); }
  function play(dir) {
    clearTimeout(timer);
    playing = dir;
    const next = () => {
      const k = step() + playing;
      if (k < 0 || k > LAST) { stop(); return; }
      const moving = goTo(k);
      if ((playing === 1 && k === LAST) || (playing === -1 && k === 0)) { timer = setTimeout(stop, moving); return; }
      timer = setTimeout(next, moving + dwell(k, playing));
    };
    next();
  }
  $("step-play").onclick = () => {
    if (playing) return stop();
    play(step() === LAST ? -1 : 1);
  };
  $("step-next").onclick = () => { if (isOff($("step-next"))) return; stop(); goTo(step() + 1); };
  $("step-back").onclick = () => { if (isOff($("step-back"))) return; stop(); goTo(step() - 1); };
  range.oninput = () => { stop(); goTo(step()); };
  // the Take apart button under the model plays the steps too
  const quick = document.querySelector('[data-quick-range="explode"]');
  if (quick) quick.onclick = () => $("step-play").click();
  // tapping a part in the list goes to the step that takes it off
  $("parts").addEventListener("click", (e) => {
    const id = e.target.closest("[data-part]")?.dataset.part;
    if (!id) return;
    stop();
    const k = STEP_OF[id] ?? LAST;
    if (step() !== k) goTo(k);
  });
  // A change of section stops the play. Customize and Lights show it put together (the stage does that), so a move that
  // is still running ends there too; on the overview the move finishes and the parts stay apart.
  stage.onMode((mode) => {
    if (mode !== "how" && mode !== "home") cancelAnimationFrame(anim);
    stop();
    queueMicrotask(sync);
  });
  sync();
  return { goTo, stop, play, sync, STEP_OF, LAST };
}
