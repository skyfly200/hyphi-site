// The two panels of the bar: Explore (how it is made) and Control (the lights, and the parts that open). They open from the modes on top of the bar
// (modes.js), or from a round button. An open panel takes the place of the choices, one at a time. Neither changes the design: closing Explore makes
// the product whole again.
//
// Explore has three buttons, and each does one thing (Skyler, Dec 31):
//   how you see it   each press is the next one: Solid, See-through, Cut open (where the page can cut it), Wireframe
//   Info             dots on the parts; a tap on one tells about it under the buttons (details.js). It works in every view, also in pieces
//   Take apart       every part comes off, one after the other, and Put together brings them back
// A page without modes (the Spire) still has the older form: a row of choices, and a part for each press.
//
// The page needs a button and a place in the bar for each: #explore with #explore-panel, #lights with #lights-panel. A select that is already in
// #lights-panel becomes a row of choices, as in a tab.
import { $, isOff, reduceMotion, setOff, svg } from "./stage.js";
import { makeChips, makeField } from "./dock.js";
import { createStepper } from "./stepper.js";
import { hasModes, markMode } from "./modes.js";
import { createWire } from "./wire.js";

const node = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
let openNow = null;                                          // closes the open panel

/** onToggle(open). extra: something for the head of the panel, before its close button. escape: true when Escape closed something in the panel */
function createPanel(name, title, onToggle, extra, escape) {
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
      if (!modes && details?.getAttribute("aria-expanded") === "true") details.click();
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
  if (modes) $("customize").addEventListener("click", () => toggle(false));
  else $("details")?.addEventListener("click", () => toggle(false));
  close.onclick = () => { toggle(false); button.focus(); };
  addEventListener("keydown", (e) => {
    if (!open || e.key !== "Escape" || !$("product-menu").hidden || escape?.()) return;
    toggle(false);
    (modes ? $("customize") : button).focus();
  });
  return { box, toggle, get open() { return open; } };
}

const WAYS = { solid: "Solid", through: "See-through", cut: "Cut open", wire: "Wireframe" };      // their icons have the same names (stage.js)
const GHOST = 0.16, FADE = 450;                              // how much of a see-through part is left, and ms for the change

/**
 * @param {object} o.stage
 * @param {object} o.state          page state; explode belongs to the take-apart
 * @param {string[][]} o.steps      what each step of the take-apart takes off; steps[0] is empty
 * @param {string[]} [o.names]      only without modes: the same steps in words, such as "the charm"; names[0] is not used
 * @param {() => Promise | null} [o.first]    what has to be there before the first part comes off
 * @param {() => (THREE.Material | [THREE.Material, number])[]} o.shell    what turns see-through: the case and the charm. A number: how much of it is left
 * @param {(v: number) => void} [o.faded]     how far they are see-through now, 0 to 1
 * @param {() => Promise} [o.inside]          gets what is inside, before it shows
 * @param {(id: string) => boolean} [o.has]   false for a part that this product does not have (stepper.js)
 * @param {() => object} [o.tags]   what details.js gives back
 * @param {{fits: () => boolean, open: (on: boolean) => Promise | void}} [o.cut]   the page can cut the product open
 */
export function createExplore({ stage, state, steps, names, first, shell, faded, inside, tags, cut, has }) {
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

  const lines = hasModes() && createWire(stage);
  function wire(on) {
    lines(on);
    faded?.(on ? 1 : 0);                                     // what is inside shows too
    stage.markDirty();
  }
  /** what comes with a way to see it is loaded first; a second pick, or closing the panel, meanwhile wins */
  let asked = 0;
  async function set(to) {
    const me = ++asked, from = mode;
    mode = to;
    bar.sync();
    if (from === "cut" && to !== "cut") cut.open(false);
    if (from === "wire" && to !== "wire") wire(false);
    if (to !== "through") slide(0);
    try {
      if (to === "through" || to === "wire") { await inside?.(); if (me === asked) { if (to === "wire") wire(true); else slide(1); } }
      if (to === "cut") await cut.open(true, () => me === asked);
    } catch { if (me === asked) set("solid"); }              // the page has said what went wrong
    bar.after?.();
  }
  /** what has to be there before the first part comes off. False: it did not load */
  async function ready() {
    const wait = first?.();
    if (wait) try { await wait; } catch { return false; }
    return panel.open;
  }
  const bar = hasModes() ? tools() : rows();
  const panel = createPanel("explore", "Explore", (open) => { if (!open) { set("solid"); stepper.home(); bar.closed?.(); } }, null, () => bar.escape?.());
  const stepper = createStepper({ stage, state, steps, has, onGoal: () => bar.sync() });
  bar.fill();

  /** the three buttons */
  function tools() {
    const tool = (id) => { const b = $(id) ?? node("button", { id }); b.type = "button"; return b; };
    const say = (b, icon, text) => { b.innerHTML = svg(icon); b.append(node("span", { textContent: text })); };
    const look = tool("view-as"), apart = tool("apart"), line = node("div", { className: "cz-tools" }, look, $("details"), apart);
    const list = () => Object.keys(WAYS).filter((w) => w !== "cut" || cut?.fits());
    let out = false;
    look.onclick = () => { const all = list(); set(all[(all.indexOf(mode) + 1) % all.length]); };
    apart.onclick = async () => { out = !out; if (!out) stepper.play(false); else if (!(await ready())) out = false; else if (out) stepper.play(true); };
    return {
      fill() { $("explore-panel").append(line); this.sync(); },
      sync() {
        say(look, mode, WAYS[mode]);
        look.setAttribute("aria-label", `View: ${WAYS[mode]}. Change it`);
        const away = stepper?.goal > 0;
        say(apart, away ? "together" : "apart", away ? "Put together" : "Take apart");
      },
      after() { tags?.().recheck(); setTimeout(() => tags?.().recheck(), FADE + 80); },
      closed() { out = false; tags?.().dots(false); },
      escape: () => tags?.().escape(),
    };
  }
  /** without modes: Solid and See-through as a row of choices, and a part for each press */
  function rows() {
    const pick = node("select", { hidden: true }), ways = ["solid", "through", ...(cut ? ["cut"] : [])];
    pick.setAttribute("aria-label", "How you see it");
    const less = node("button", { type: "button", id: "apart-less", className: "cz-round", innerHTML: svg("minus") }), more = node("button", { type: "button", id: "apart-more", className: "cz-round", innerHTML: svg("plus") });
    const said = node("p", { id: "apart-text" }), row = node("div", { className: "cz-apart" }, less, node("div", {}, node("strong", { textContent: "Take apart" }), said), more);
    said.setAttribute("role", "status");
    const start = (t) => t[0].toUpperCase() + t.slice(1);
    let chips = null, shown = false;
    more.onclick = async () => { if (!isOff(more) && await ready()) stepper.step(1); };
    less.onclick = () => { if (!isOff(less)) stepper.step(-1); };
    pick.onchange = () => set(pick.value);
    return {
      fill() {
        $("explore-panel").append(pick, row);
        chips = makeChips(pick, "How you see it", (sel) => sel.replaceChildren(...ways.map((v) => new Option(WAYS[v], v, false, v === "solid"))));
        this.sync();
      },
      sync() {
        pick.value = mode;
        chips?.sync();
        const k = stepper.goal, next = stepper.next(1), back = stepper.next(-1);
        setOff(less, back == null); setOff(more, next == null);
        less.setAttribute("aria-label", back == null ? "Put a part back" : `Put back ${names[k]}`);
        more.setAttribute("aria-label", next == null ? "Take a part off" : `Take off ${names[next]}`);
        said.textContent = k === 0 ? `Whole. Press + to take off ${names[next]}.` : next == null ? "That is every part." : `${start(names[k])}. Next: ${names[next]}.`;
        if (panel.open || k > 0) tags?.().float(panel.open && (mode === "through" || k > 0)); else if (shown) tags().float(false);
        shown = panel.open;
      },
    };
  }
  return {
    set, stepper, panel, get mode() { return mode; },
    /** after new parts, or another shape: they turn see-through too, and it is only cut open when it can be */
    refresh() {
      if (was.size || fade) setFade(fade);
      if (mode === "wire") wire(true);
      if (mode === "cut" && !cut.fits()) set("solid");
    },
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
