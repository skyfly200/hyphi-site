// The two panels of the bar: Explore (see through it, cut it open, take it apart) and Control (the lights, and the parts that open). They open from the
// modes on top of the bar (modes.js), or from a round button. An open panel takes the place of the choices, one at a time. Neither changes the design: closing Explore makes the product whole again.
//
// The page needs a button and a place in the bar for each: #explore with #explore-panel, #lights with #lights-panel. A select that is already in
// #lights-panel becomes a row of choices, as in a tab.
import { $, isOff, reduceMotion, setOff, svg } from "./stage.js";
import { makeChips, makeField } from "./dock.js";
import { createStepper } from "./stepper.js";
import { hasModes, markMode } from "./modes.js";

const node = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
let openNow = null;                                          // closes the open panel

/** onToggle(open). extra: something for the head of the panel, before its close button */
function createPanel(name, title, onToggle, extra) {
  const button = $(name), box = $(`${name}-panel`), dock = $("dock"), modes = hasModes();
  const heading = node("h2", { id: `${name}-title`, textContent: title }), close = node("button", { type: "button", className: "cz-round", innerHTML: svg("close") });
  close.setAttribute("aria-label", `Close ${title}`);
  // in a mode, the mode's own button says the name, and another mode closes it
  if (!modes || extra) box.prepend(node("div", { className: "cz-panel-head" }, heading, ...(extra ? [extra] : []), ...(modes ? [] : [close])));
  box.setAttribute("role", "group"); box.setAttribute("aria-labelledby", modes && !extra ? name : heading.id);
  button.setAttribute("aria-expanded", "false"); button.setAttribute("aria-controls", box.id);
  let open = false;
  function toggle(to) {
    if (to === open) return;
    if (to) {
      openNow?.();
      const details = $("details");                          // its tags use the same place in the bar
      if (details?.getAttribute("aria-expanded") === "true") details.click();
      openNow = () => toggle(false);
    } else openNow = null;
    open = to;
    box.hidden = !open;
    dock.classList.toggle("is-panel", open);
    button.setAttribute("aria-expanded", String(open));
    onToggle?.(open);
    markMode();
  }
  button.onclick = () => toggle(modes || !open);
  if (modes) $("customize").addEventListener("click", () => { toggle(false); if ($("details").getAttribute("aria-expanded") === "true") $("details").click(); });
  close.onclick = () => { toggle(false); button.focus(); };
  $("details")?.addEventListener("click", () => toggle(false));
  addEventListener("keydown", (e) => { if (open && e.key === "Escape" && $("product-menu").hidden) { toggle(false); (modes ? $("customize") : button).focus(); } });
  return { box, toggle, get open() { return open; } };
}

const GHOST = 0.16, FADE = 450;                              // how much of a see-through part is left, and ms for the change

/**
 * @param {object} o.stage
 * @param {object} o.state          page state; explode belongs to the take-apart
 * @param {string[][]} o.steps      what each step of the take-apart takes off; steps[0] is empty
 * @param {string[]} o.names        the same steps in words, such as "the charm"; names[0] is not used
 * @param {() => Promise | null} [o.first]    what has to be there before the first part comes off
 * @param {() => (THREE.Material | [THREE.Material, number])[]} o.shell    what turns see-through: the case and the charm. A number: how much of it is left
 * @param {(v: number) => void} [o.faded]     how far they are see-through now, 0 to 1
 * @param {() => Promise} [o.inside]          gets what is inside, before it shows
 * @param {() => {float: (on: boolean) => void}} [o.tags]   the tags of details.js: they float over the parts that you see through or take off
 * @param {{fits: () => boolean, open: (on: boolean) => Promise | void}} [o.cut]   the page can cut the product open
 */
export function createExplore({ stage, state, steps, names, first, shell, faded, inside, tags, cut }) {
  stage.warm(() => shell().flat().filter((m) => m.isMaterial));      // so that the first see-through view comes at once
  const was = new Map();                                     // material -> how it was before it turned see-through
  let fade = 0, run = 0, mode = "solid";
  function setFade(v) {
    fade = v;
    for (const one of shell()) {
      const [m, left] = Array.isArray(one) ? one : [one, GHOST];
      if (v > 0 && !was.has(m)) {
        const { opacity, transparent, depthWrite } = m.userData.whole ?? m;      // whole: how it is when the page is not fading it itself
        was.set(m, { left, opacity, transparent, depthWrite });
        Object.assign(m, { transparent: true, depthWrite: false, needsUpdate: true });
        m.userData.ghost = true;                             // a tap still works it
      }
    }
    for (const [m, { left, opacity, transparent, depthWrite }] of was) {
      m.userData.left = 1 - (1 - left) * v;
      m.opacity = opacity * m.userData.left;
      if (v > 0) continue;
      Object.assign(m, { transparent, depthWrite, needsUpdate: true });
      delete m.userData.ghost;
      delete m.userData.left;
      was.delete(m);
    }
    faded?.(v);
    stage.markDirty();
  }
  function slide(to) {
    const me = ++run, from = fade, t0 = performance.now();
    if (from === to) return;
    const step = () => {
      if (me !== run) return;
      const u = reduceMotion.matches ? 1 : Math.min(1, (performance.now() - t0) / FADE);
      setFade(u < 1 ? from + (to - from) * (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2) : to);
      if (u < 1) requestAnimationFrame(step);
    };
    step();
  }

  // ---- the row: Solid, See-through, Cut open
  const pick = node("select", { hidden: true }), modes = [["solid", "Solid"], ["through", "See-through"], ...(cut ? [["cut", "Cut open"]] : [])];
  pick.setAttribute("aria-label", "How you see it");
  // ---- the take-apart: one part for each press
  const less = node("button", { type: "button", id: "apart-less", className: "cz-round", innerHTML: svg("minus") }), more = node("button", { type: "button", id: "apart-more", className: "cz-round", innerHTML: svg("plus") });
  const said = node("p", { id: "apart-text" }), row = node("div", { className: "cz-apart" }, less, node("div", {}, node("strong", { textContent: "Take apart" }), said), more);
  said.setAttribute("role", "status");
  const start = (t) => t[0].toUpperCase() + t.slice(1);
  function sync(k = stepper.goal) {
    const next = stepper.next(1), back = stepper.next(-1);
    setOff(less, back == null); setOff(more, next == null);
    less.setAttribute("aria-label", back == null ? "Put a part back" : `Put back ${names[k]}`);
    more.setAttribute("aria-label", next == null ? "Take a part off" : `Take off ${names[next]}`);
    said.textContent = k === 0 ? `Whole. Press + to take off ${names[next]}.` : next == null ? "That is every part." : `${start(names[k])}. Next: ${names[next]}.`;
  }
  const stepper = createStepper({ stage, state, steps, onGoal: (k) => { sync(k); showTags(); } });
  const showTags = () => tags?.().float(panel.open && mode !== "cut" && (mode === "through" || stepper.goal > 0));
  more.onclick = async () => {
    if (isOff(more)) return;
    const wait = first?.();
    if (wait) { try { await wait; } catch { return; } }
    if (panel.open) stepper.step(1);
  };
  less.onclick = () => { if (!isOff(less)) stepper.step(-1); };

  /** what comes with a way to see it is loaded first; a second pick, or closing the panel, meanwhile wins */
  let asked = 0;
  async function set(to) {
    const me = ++asked, from = mode;
    pick.value = mode = to;
    chips?.sync();
    showTags();
    if (from === "cut" && to !== "cut") cut.open(false);
    row.hidden = to === "cut";                               // cut open, the bar tells what is inside
    if (to === "cut") stepper.home();
    if (to !== "through") slide(0);
    try {
      if (to === "through") { await inside?.(); if (me === asked) slide(1); }
      if (to === "cut") await cut.open(true, () => me === asked);
    } catch { if (me === asked) set("solid"); }              // the page has said what went wrong
  }
  pick.onchange = () => set(pick.value);
  const panel = createPanel("explore", "Explore", (open) => { if (!open) { set("solid"); stepper.home(); showTags(); } });
  panel.box.append(pick, row);
  const chips = makeChips(pick, "How you see it", (sel) => sel.replaceChildren(...modes.map(([v, label]) => { const o = new Option(label, v, false, v === "solid"); return o; })));
  if (hasModes()) {                                          // Info stands beside the ways to see it
    const line = node("div", { className: "cz-ways" });
    pick.before(line);
    line.append(...panel.box.querySelectorAll(".cz-chips"), $("details"));
  }
  sync();
  return {
    set, stepper, panel, get mode() { return mode; },
    /** after new parts, or another shape: they turn see-through too, and "Cut open" is only there when it can be */
    refresh() {
      if (was.size || fade) setFade(fade);
      if (!cut) return;
      const fits = cut.fits();
      for (const o of pick.options) if (o.value === "cut") o.disabled = !fits;
      if (!fits && mode === "cut") set("solid");
      chips.draw();
    },
    /** the page closed the cut itself */
    left() { if (mode === "cut") { mode = "solid"; set("solid"); } },
  };
}

/**
 * @param {object} o.stage
 * @param {() => boolean} o.on          true while the lights are on
 * @param {() => void} o.flip           switches them
 * @param {{label: string, get: () => number, set: (v: number) => void, shown?: () => boolean}[]} [o.sliders]   0 to 1
 * @param {() => string} [o.note]       one line, for a light with nothing else to set
 * @param {{label: () => string, run: () => void, off?: () => boolean}[]} [o.opens]   the parts that open, a button for each. run also turns the product, so that you see it
 * @param {() => void} [o.shut]         shuts them: when you leave Control after you worked one there
 */
export function createLights({ stage, on, flip, sliders = [], note, opens = [], shut }) {
  const knob = node("button", { type: "button", id: "power", className: "cz-switch-knob" }, node("span", { textContent: "On" }), node("i"));
  knob.setAttribute("role", "switch"); knob.setAttribute("aria-label", "Lights");
  knob.onclick = () => { flip(); stage.refreshInfo(); };
  let worked = false;                                        // a part was opened from here, and the view turned to it
  const { box, toggle } = createPanel("lights", "Lights", (open) => { if (!open && worked) { worked = false; shut?.(); stage.look(null); } }, knob);
  const fields = [...box.querySelectorAll("select")].map(makeField);
  const rows = sliders.map(({ label, get, set, shown }) => {
    const id = `lights-${label.toLowerCase()}`, input = node("input", { type: "range", id, min: 0, max: 100, step: 5, value: Math.round(get() * 100) }), out = node("output");
    const text = () => { out.textContent = `${input.value}%`; input.setAttribute("aria-valuetext", out.textContent); };
    out.htmlFor = id;
    input.setAttribute("aria-label", label);
    input.oninput = () => { set(input.value / 100); text(); };
    const name = node("span", { textContent: label }), row = node("div", { className: "cz-row cz-slide" }, name, input, out);
    name.setAttribute("aria-hidden", "true");
    text();
    box.append(row);
    return { row, shown };
  });
  const line = note && node("p", { className: "cz-panel-note" });
  if (line) box.append(line);
  const moves = opens.map((o) => {
    const b = node("button", { type: "button", className: "cz-chip" });
    b.onclick = async () => { worked = true; await o.run(); stage.refreshInfo(); };
    return { ...o, b };
  });
  if (moves.length && hasModes()) box.append(node("div", { className: "cz-opens" }, ...moves.map(({ b }) => b)));
  stage.onInfo(() => {
    const is = on();
    knob.setAttribute("aria-checked", String(is));
    knob.firstChild.textContent = is ? "On" : "Off";
    fields.forEach((f) => f.sync());
    for (const { row, shown } of rows) row.hidden = !!shown && !shown();
    if (line) line.textContent = note();
    for (const { b, label, off } of moves) { b.textContent = label(); b.hidden = !!off?.(); }
  });
  return { toggle };
}
