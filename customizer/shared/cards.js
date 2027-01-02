// The one bar of a customizer, with pictures: every choice is a card that shows what it looks like before you press it.
//
// Three levels, one on the screen at a time, all in the same grid:
//   1  the parts of the product          Charm, Light, Stem, Case       each <fieldset class="cz-group"> of the page, named by its legend
//   2  the choices of one part            Shape, Pattern, Finish, Color    each <select data-title> or <div class="cz-own-layer" data-title> in it
//   3  the options of one choice          Plain, Cells, Leaf veins ...    each <option> of the select
// A part with one choice goes straight to its options. Back is at the left; at the right is the next choice, so you can also walk through all of them.
//
// The selects stay in the page as the values that the scripts read and set, as with dock.js. The page says which picture belongs to a card:
//   picture(id, value) -> address or ""      id: the select, or the data-title of an own layer. value: the option; for a choice or a part, the picked one
//   press(id, value) -> true                      the page did it itself: a second press on the picked card, or a choice of more than one
// Pictures are small files. They load when their level opens, not before.
import { svg } from "./stage.js";

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
/** "Cells (soon)" -> ["Cells", "Coming soon"]; "(out)": its filament is out of stock */
const MARKS = { " (soon)": "Coming soon", " (out)": "Out of stock" };
const nameOf = (text) => { const mark = Object.keys(MARKS).find((m) => text.endsWith(m)); return mark ? [text.slice(0, -mark.length), MARKS[mark]] : [text, ""]; };
/** a name for a narrow card: shorter where the picture says the rest, and with a place where a long word can break */
const short = (text) => text.replace(/ with (\w+) logo$/, ", $1 logo").replace(/hedron\b/, "\u00adhedron");
/** cards in a row on a phone: two rows at most, and no card alone in the last one if it can be helped */
const perRow = (n) => (n <= 5 ? n : n === 6 ? 3 : n <= 8 ? 4 : 5);

/** onView(ids, from): show these parts, or the whole product for null, from this side. A choice can say so itself: data-view (or "all") and data-from. Returns sync(), for after the page changed a value. */
export function setupCards(dock, onView, { picture, press }) {
  const groups = [...dock.querySelectorAll(".cz-group")];
  const parts = groups.map((g) => ({
    g, name: g.querySelector("legend").textContent, view: g.dataset.view?.split(" ") ?? null,
    choices: [...g.querySelectorAll("select, .cz-own-layer")].map((n) => ({ n, id: n.id, title: n.dataset.title, many: n.dataset.many !== undefined, own: n.tagName !== "SELECT", tag: n.dataset.tag })),
  }));
  const options = (c) => [...c.n.options].filter((o) => !o.disabled && (!c.many || !o.value.includes("-")));
  const open = (p) => p.choices.filter((c) => c.own || options(c).length > 1);         // one option is no choice
  const now = (c) => (c.own ? c.n.dataset.now ?? "" : c.many ? c.n.value.split("-").map((v) => nameOf(options(c).find((o) => o.value === v)?.textContent ?? "")[0]).join(", ") : short(nameOf(c.n.selectedOptions[0]?.textContent ?? "")[0]));
  const shown = () => parts.filter((p) => open(p).length);

  // ---- the head: back, the name of this level, and the next choice
  const back = el("button", { type: "button", className: "cz-back", innerHTML: svg("back") }), title = el("h2", { id: "cz-level" }), next = el("button", { type: "button", className: "cz-next" });
  const head = el("div", { className: "cz-head" }, back, title, next), grid = el("div", { className: "cz-cards" });
  grid.setAttribute("aria-labelledby", title.id);
  // Randomize all: a small round button with only its picture, before the first card
  const deck = el("div", { className: "cz-deck" }, ...[dock.querySelector("#random") && el("div", { className: "cz-dices" }, ...dock.querySelectorAll(".cz-dice")), grid].filter(Boolean));
  groups[0].before(head, deck);
  for (const { g } of parts) g.hidden = true;

  let part = null, choice = null;                            // where you are: neither is level 1, a part is level 2, and a choice level 3
  let cards = [], drawn = "";
  /** where Back goes from here, and the next choice after this one, in the order of the parts */
  const above = () => (choice && open(part).length > 1 ? [part, null] : [null, null]);
  function after() {
    if (!choice) return null;
    const all = shown().flatMap((p) => open(p).map((c) => [p, c]));
    return all[all.findIndex(([, c]) => c === choice) + 1] ?? null;
  }
  const titleOf = (p, c) => (open(p).length > 1 ? c.title : p.name);

  function card({ id, value, label, note, soon, role, tag, run }) {
    const img = el("img", { alt: "", width: 216, height: 162, decoding: "async", draggable: false }), b = el("button", { type: "button", className: "cz-card" }, el("span", { className: "cz-pic" }, img), el("span", { className: "cz-label", textContent: label }));
    if (note !== undefined) b.append(el("span", { className: "cz-note" }));
    if (tag) b.append(el("span", { className: "cz-new" }, el("i", { textContent: tag })));      // a tiny paper tag on the corner of the picture. It is only a word
    if (role) b.setAttribute("role", role);
    if (soon) { b.classList.add("is-soon"); b.title = soon; b.setAttribute("aria-label", `${label}, ${soon.toLowerCase()}`); if (soon === MARKS[" (out)"]) b.append(el("span", { className: "cz-note", textContent: soon })); }
    img.onerror = () => { img.hidden = true; };             // the name is still there
    b.onclick = run;
    return { b, img, id, value };
  }
  function build() {
    if (!part) return shown().map((p) => ({ ...card({ label: p.name, run: () => go(p, open(p).length > 1 ? null : open(p)[0]) }), pick: () => { const c = open(p)[0]; return [c.id, c]; } }));
    if (!choice) return open(part).map((c) => ({ ...card({ label: c.title, note: "", tag: c.tag, run: () => go(part, c) }), pick: () => [c.id, c], c }));
    if (choice.own) return [];
    const role = choice.many ? "checkbox" : "radio", { id, n, many } = choice;
    return options(choice).map((o) => {
      const [label, soon] = nameOf(o.textContent);
      return card({ id, value: o.value, label: short(label), soon, role, run: () => {
        if ((many || n.value === o.value) && press?.(id, o.value)) return;
        if (n.value === o.value) return;
        n.value = o.value;
        for (const type of ["input", "change"]) n.dispatchEvent(new Event(type, { bubbles: true }));
        sync();
      } });
    });
  }
  /** Draws this level if its cards changed, then marks the picked ones and gives each card its picture. */
  function sync() {
    if (part && !open(part).length) { part = choice = null; }
    if (choice && !open(part).includes(choice)) choice = null;                              // it went away: a cube has no petals
    const is = JSON.stringify([part?.name, choice?.id || choice?.title, choice && !choice.own ? options(choice).map((o) => o.textContent) : part ? open(part).map((c) => c.title) : shown().map((p) => p.name)]);
    if (is !== drawn) {
      drawn = is;
      cards = build();
      grid.replaceChildren(...cards.map((c) => c.b));
      grid.hidden = !cards.length;
      grid.style.setProperty("--row", perRow(cards.length)); grid.style.setProperty("--all", cards.length);
      grid.setAttribute("role", choice && !choice.many ? "radiogroup" : "group");
      head.hidden = !part;
      dock.classList.toggle("is-in", !!part);               // Share and the order button are on the first level only
      title.textContent = !part ? "Parts" : choice ? titleOf(part, choice) + (choice.many ? ": pick one or more" : "") : part.name;
      const [up] = above();
      back.setAttribute("aria-label", up ? `Back to ${up.name}` : "Back to all parts");
      for (const p of parts) for (const c of p.choices) if (c.own) c.n.hidden = c !== choice;
      for (const { g, choices } of parts) g.hidden = !choices.some((c) => c.own && c === choice);
    }
    // what comes next can change with a pick: a cube has no petals
    const to = after();
    next.hidden = !to;
    if (to) { const [p, c] = to, name = p === part || open(p).length < 2 ? titleOf(p, c) : `${p.name} ${c.title.toLowerCase()}`; next.replaceChildren(name, el("span", { innerHTML: svg("next") })); next.setAttribute("aria-label", `Next: ${name}`); }
    for (const c of cards) {
      const [id, of] = c.pick?.() ?? [c.id], src = picture(id || of?.title, c.value ?? (of.own ? "" : of.many ? of.n.value.split("-")[0] : of.n.value));
      c.b.dataset.of = id || of?.title;
      if (src && c.img.getAttribute("src") !== src) { c.img.hidden = false; c.img.src = src; }
      if (!src) c.img.hidden = true;
      if (c.c) c.b.querySelector(".cz-note").textContent = now(c.c);
      if (c.value === undefined) continue;
      const on = choice.many ? choice.n.value.split("-").includes(c.value) : choice.n.value === c.value;
      c.b.setAttribute("aria-checked", String(on));
      c.b.tabIndex = on || choice.many ? 0 : -1;
    }
    if (choice && !choice.many && cards.length && !cards.some((c) => c.b.tabIndex === 0)) cards[0].b.tabIndex = 0;
  }
  function go(p, c) {
    const from = choice ?? part;
    part = p; choice = c;
    sync();
    const { view, from: side } = c?.n.dataset ?? {};         // a choice can have its own parts to show, and its own side
    onView(view === "all" ? null : view?.split(" ") ?? p?.view ?? null, side?.split(" ").map(Number));
    // the keyboard goes along: to the picked card, or to the card you came from
    const to = c ? cards.find((k) => k.b.getAttribute("aria-checked") === "true") ?? cards[0] : cards.find((k) => k.c === from) ?? cards[Math.max(0, p ? 0 : shown().findIndex((q) => q === from || q.choices.includes(from)))];
    (to?.b ?? c?.n.querySelector("input[type='range'], button") ?? back).focus({ preventScroll: true });
  }
  back.onclick = () => go(...above());
  next.onclick = () => { const to = after(); if (to) go(...to); };
  dock.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && part && !dock.classList.contains("is-panel") && !dock.classList.contains("is-details")) { e.stopPropagation(); go(...above()); return; }
    const i = cards.findIndex((c) => c.b === document.activeElement);
    const j = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: cards.length - 1 }[e.key];
    if (i < 0 || j == null) return;
    e.preventDefault();
    const { b } = cards[(j + cards.length) % cards.length];
    b.focus();
    if (choice && !choice.many) b.click();                 // as with radio buttons: the arrows pick
  });
  sync();
  return sync;
}
