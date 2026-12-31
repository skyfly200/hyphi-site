// The one bar of a customizer: tabs, the choices of the open tab, and the price with "Add to cart".
// It is always open. Each group in the page's HTML is a tab:
//   <fieldset class="cz-group" data-view="flower calyx"><legend>Charm</legend><select id="topper" data-title="Shape"></select></fieldset>
// data-view names the parts the camera shows for that tab; without it the whole product shows. Each select gets its title beside it, so it is clear what
// it changes. With data-dots, for colors, the choices are a row of dots, with the name of the picked one under the title: you see the colors themselves.
// The select stays in the page as the value the scripts read and set.
const fieldOf = new WeakMap();

/** entries: [value, label, soon, swatch]. A choice with soon is left out. */
export function fillSelect(sel, entries, value) {
  sel.replaceChildren(...entries.map(([v, label, soon, swatch]) => {
    const o = new Option(label, v, false, v === value);
    o.disabled = o.hidden = !!soon;
    if (swatch) o.dataset.swatch = swatch;
    return o;
  }));
  fieldOf.get(sel)?.draw();
}

/** A row that can be wider than the bar: the wheel of a mouse moves it, and its edge fades where there is more. */
function slides(row) {
  const mark = () => {
    const rest = row.scrollWidth - row.clientWidth - row.scrollLeft;
    row.classList.toggle("more-before", row.scrollLeft > 2);
    row.classList.toggle("more-after", rest > 2);
  };
  row.addEventListener("wheel", (e) => {
    if (row.scrollWidth <= row.clientWidth + 1 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    row.scrollLeft += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
  }, { passive: false });
  row.addEventListener("scroll", mark, { passive: true });
  if (globalThis.ResizeObserver) new ResizeObserver(mark).observe(row);
  return mark;
}

/** Draws a select as a row of buttons, or of dots with only their color. fill(sel) can give it its options first. */
export function makeChips(sel, name, fill, dots = false) {
  fill?.(sel);
  const row = document.createElement("div");
  row.className = dots ? "cz-chips cz-dots" : "cz-chips"; row.setAttribute("role", "radiogroup"); row.setAttribute("aria-label", sel.getAttribute("aria-label") || name);
  sel.hidden = true;
  sel.after(row);
  const mark = slides(row);
  let buttons = [];
  const sync = () => {
    for (const b of buttons) {
      const on = b.dataset.value === sel.value;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    if (buttons.length && !buttons.some((b) => b.tabIndex === 0)) buttons[0].tabIndex = 0;
  };
  const pick = (b) => {
    if (sel.value !== b.dataset.value) {
      sel.value = b.dataset.value;
      for (const type of ["input", "change"]) sel.dispatchEvent(new Event(type, { bubbles: true }));
    }
    sync();
    b.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const draw = () => {
    buttons = [...sel.options].filter((o) => !o.disabled).map((o) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "cz-chip"; b.dataset.value = o.value; b.setAttribute("role", "radio");
      if (o.dataset.swatch) {
        const dot = document.createElement("span");
        dot.className = "cz-dot"; dot.style.background = o.dataset.swatch;
        b.append(dot);
      }
      // "(soon)" on every second choice is a lot to read: a dashed edge says it, and the line under the price when it is picked
      const text = o.textContent, soon = text.endsWith(" (soon)");
      if (dots) { b.setAttribute("aria-label", text); b.title = text; }
      else b.append(soon ? text.slice(0, -7) : text);
      if (soon) { b.classList.add("is-soon"); b.setAttribute("aria-label", text); b.title = dots ? text : "Coming soon"; }
      b.onclick = () => pick(b);
      return b;
    });
    row.replaceChildren(...buttons);
    row.hidden = buttons.length < 2;                       // one choice is no choice
    sync();
    mark();
  };
  row.addEventListener("keydown", (e) => {
    const i = buttons.indexOf(document.activeElement), by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (i < 0 || !by) return;
    e.preventDefault();
    const b = buttons[(i + by + buttons.length) % buttons.length];
    b.focus();
    pick(b);
  });
  const chips = { draw, sync, get count() { return buttons.length; } };
  fieldOf.set(sel, chips);
  draw();
  return chips;
}

/** Puts a title beside a select, and shows it as a dropdown, or as dots with data-dots. */
export function makeField(sel) {
  const dots = sel.dataset.dots !== undefined, field = document.createElement("div"), title = document.createElement(dots ? "span" : "label");
  field.className = "cz-field"; title.className = "cz-name"; if (!dots) title.htmlFor = sel.id;
  title.textContent = sel.dataset.title || sel.getAttribute("aria-label");
  sel.before(field);
  field.append(title);
  if (sel.dataset.tag) {                                     // a tiny paper tag, tied to the title. It is only a word: nothing to press
    const tag = document.createElement("span"), paper = document.createElement("i");
    tag.className = "cz-new"; paper.textContent = sel.dataset.tag;
    tag.append(paper);
    field.append(tag);
  }
  field.append(sel);
  const count = () => [...sel.options].filter((o) => !o.disabled).length;
  if (!dots) {
    const own = { draw() { field.hidden = count() < 2; }, sync() {}, get count() { return count(); } };      // one choice is no choice
    fieldOf.set(sel, own);
    own.draw();
    return own;
  }
  const now = document.createElement("span"), chips = makeChips(sel, title.textContent, null, true);
  field.classList.add("cz-colors");
  now.className = "cz-now"; now.setAttribute("aria-hidden", "true");
  title.after(now);
  const sync = () => { chips.sync(); now.textContent = sel.selectedOptions[0]?.textContent ?? ""; };
  const own = { draw() { chips.draw(); field.hidden = count() < 2; sync(); }, sync, get count() { return count(); } };
  sel.addEventListener("change", sync);
  fieldOf.set(sel, own);
  own.draw();
  return own;
}

/** onView(ids): show these parts, or the whole product for null. Returns sync(), for after the page changed a value. */
export function setupDock(dock, onView) {
  let opened = false;
  const groups = [...dock.querySelectorAll(".cz-group")], bar = document.createElement("div");
  bar.className = "cz-tabs"; bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", "Options");
  const tabs = groups.map((g, i) => {
    const name = g.querySelector("legend").textContent;
    const selects = [...g.querySelectorAll("select")], fields = selects.map(makeField);
    const t = document.createElement("button");
    g.id ||= `cz-group-${i}`;
    t.type = "button"; t.textContent = name;
    t.setAttribute("role", "tab"); t.setAttribute("aria-controls", g.id);
    t.onclick = () => { opened = true; open(i); onView(g.dataset.view ? g.dataset.view.split(" ") : null); };
    bar.append(t);
    return { t, g, fields, only: selects.length === g.querySelectorAll("select, input, button.cz-own-control").length };
  });
  function open(i) {
    tabs.forEach(({ t, g }, k) => { t.setAttribute("aria-selected", String(k === i)); t.tabIndex = k === i ? 0 : -1; g.hidden = k !== i; });
  }
  const shown = () => tabs.filter(({ t }) => !t.hidden);
  bar.addEventListener("keydown", (e) => {
    const list = shown().map(({ t }) => t), i = list.indexOf(document.activeElement);
    const j = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: list.length - 1 }[e.key];
    if (i < 0 || j == null) return;
    e.preventDefault();
    const t = list[(j + list.length) % list.length];
    t.focus();
    t.click();
  });
  groups[0].before(bar);
  slides(bar);
  /** Marks the picked choices, and hides a tab with nothing to choose. */
  function sync() {
    for (const { t, fields, only } of tabs) {
      fields.forEach((f) => f.sync());
      t.hidden = only && fields.every((f) => f.count < 2);
    }
    const now = tabs.findIndex(({ t }) => t.getAttribute("aria-selected") === "true");
    // the first tab with a choice, until the person opens one themselves
    if (!opened || tabs[now].t.hidden) open(tabs.findIndex(({ t }) => !t.hidden));
  }
  sync();
  return sync;
}
