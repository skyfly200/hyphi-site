// Details, right on the model: a few small tags on its features, and one line about the open one in the bar, with Back
// and Next. Nothing opens over the product and the bar keeps its size. The model turns to each feature and stays whole
// in view. Closing goes back to the view from before.
//
// The page needs #details (the button that opens and closes it) and #details-bar with #detail-back, #detail-text and
// #detail-next in the bar.
import { $, isOff, setOff } from "./stage.js";

const SVG = "http://www.w3.org/2000/svg", GAP = 46, EDGE = 8;

/**
 * @param {object} stage   the stage from createStage
 * @param {{name: string, text: string, at: string[], from: number[]}[]} items  at most five.
 *        at: the parts the tag points to, or a function with the points it is about; from: the side to look from;
 *        show: the parts to fit in the view, in place of the whole product
 * @param {HTMLElement} [button]   what opens and closes it, in place of #details; then the page sets its words in opened
 * @param {(open: boolean) => void} [opened]
 */
export function createDetails({ stage, items, button = $("details"), opened }) {
  const bar = $("details-bar"), dock = $("dock"), back = $("detail-back"), next = $("detail-next"), text = $("detail-text");
  const layer = document.createElement("div"), lines = document.createElementNS(SVG, "svg");
  layer.className = "cz-tags"; layer.hidden = true;
  layer.setAttribute("role", "group"); layer.setAttribute("aria-label", "Features");
  lines.setAttribute("aria-hidden", "true");
  layer.append(lines);
  const tags = items.map((item, i) => {
    const b = document.createElement("button"), pill = document.createElement("span");
    const line = document.createElementNS(SVG, "line"), dot = document.createElementNS(SVG, "circle");
    b.type = "button"; b.className = "cz-tag"; b.onclick = () => show(i);
    pill.textContent = item.name;
    b.append(pill);
    dot.setAttribute("r", "3");
    lines.append(line, dot);
    layer.append(b);
    return { b, line, dot, left: i % 2 === 0 };
  });
  $("canvas").after(layer);

  let now = -1, before = null;
  function show(i) {
    now = i;
    const { name, text: about, from, show: parts = null } = items[i], title = document.createElement("strong"), line = document.createElement("span");
    title.textContent = `${name} `; line.textContent = typeof about === "function" ? about() : about;
    text.replaceChildren(title, line);
    tags.forEach(({ b }, k) => b.setAttribute("aria-pressed", String(k === i)));
    setOff(back, i === 0);
    setOff(next, i === items.length - 1);
    stage.look(parts, from);
  }
  function toggle(open) {
    if (open) before = stage.view();
    layer.hidden = bar.hidden = !open;
    dock.classList.toggle("is-details", open);
    button.setAttribute("aria-expanded", String(open));
    if (opened) opened(open); else button.textContent = open ? "Close" : "Details";
    if (open) show(0);
    else { now = -1; stage.setView(before); }
  }
  button.onclick = () => toggle(now < 0);
  back.onclick = () => { if (!isOff(back)) show(now - 1); };
  next.onclick = () => { if (!isOff(next)) show(now + 1); };
  addEventListener("keydown", (e) => {
    if (now < 0) return;
    if (e.key === "Escape") { toggle(false); button.focus(); return; }
    if (!bar.contains(document.activeElement) && !layer.contains(document.activeElement)) return;
    const to = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to == null || !items[to]) return;
    e.preventDefault();
    show(to);
    if (layer.contains(document.activeElement)) tags[to].b.focus();
  });

  /** beside the product, each at the height of its feature, with a thin line to it */
  stage.onDraw(() => {
    if (now < 0) return;
    const all = stage.screenBox(items[now].show ?? null), free = stage.freeRect();
    if (!all) return;
    for (const left of [true, false]) {
      const side = tags.map((t, i) => ({ ...t, on: stage.screenBox(items[i].at) })).filter((t) => t.left === left && t.on);
      for (const t of side) t.y = t.ay = (t.on.y0 + t.on.y1) / 2;
      side.sort((a, b) => a.y - b.y);
      // keep them apart: push down, then back up from the bottom of the free space
      side.forEach((t, i) => { t.y = Math.max(t.y, free.y0 + GAP / 2, i ? side[i - 1].y + GAP : 0); });
      for (let i = side.length - 1; i >= 0; i--) side[i].y = Math.min(side[i].y, i < side.length - 1 ? side[i + 1].y - GAP : free.y1 - GAP / 2);
      for (const t of side) {
        const w = t.b.offsetWidth || 70, ax = (t.on.x0 + t.on.x1) / 2;
        const x = left ? Math.max(free.x0 + EDGE, all.x0 - 12 - w) : Math.min(free.x1 - EDGE - w, all.x1 + 12);
        t.b.style.transform = `translate(${x.toFixed(1)}px, ${(t.y - GAP / 2).toFixed(1)}px)`;
        for (const [k, v] of Object.entries({ x1: left ? x + w : x, y1: t.y, x2: ax, y2: t.ay })) t.line.setAttribute(k, v.toFixed(1));
        t.dot.setAttribute("cx", ax.toFixed(1)); t.dot.setAttribute("cy", t.ay.toFixed(1));
      }
    }
  });
  return { toggle: (open) => { if (open !== now >= 0) toggle(open); } };
}
