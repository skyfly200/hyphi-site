// The one bar of a customizer: tabs, the choices of the open tab in a single row, and the price with "Add to cart".
// It is always open. On a phone each list is one row that slides, so the bar keeps its height. On a wide screen the lists go on in more lines, up to a
// limit, so a mouse reaches every choice. Each group in the page's HTML is a tab:
//   <fieldset class="cz-group" data-view="flower calyx"><legend>Color</legend><select id="color"></select></fieldset>
// data-view names the parts the camera shows for that tab; without it the whole product shows. A select is drawn as a
// row of buttons, and stays in the page as the value the scripts read and set.
const chipsOf = new WeakMap();

/** entries: [value, label, soon, swatch]. A choice that is not sold yet is left out of the row. */
export function fillSelect(sel, entries, value) {
  sel.replaceChildren(...entries.map(([v, label, soon, swatch]) => {
    const o = new Option(label, v, false, v === value);
    o.disabled = !!soon;
    if (swatch) o.dataset.swatch = swatch;
    return o;
  }));
  chipsOf.get(sel)?.draw();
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

/** Draws a select as a row of buttons. fill(sel) can give it its options first. */
export function makeChips(sel, name, fill) {
  fill?.(sel);
  const row = document.createElement("div");
  row.className = "cz-chips"; row.setAttribute("role", "radiogroup"); row.setAttribute("aria-label", sel.getAttribute("aria-label") || name);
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
  const pick = (b, again = false) => {
    if (sel.value !== b.dataset.value) {
      sel.value = b.dataset.value;
      for (const type of ["input", "change"]) sel.dispatchEvent(new Event(type, { bubbles: true }));
    } else if (again) sel.dispatchEvent(new Event("again"));      // the choice that is on: some rows have more of it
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
      b.append(soon ? text.slice(0, -7) : text);
      if (soon) { b.classList.add("is-soon"); b.setAttribute("aria-label", text); b.title = "Coming soon"; }
      b.onclick = () => pick(b, true);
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
  chipsOf.set(sel, chips);
  draw();
  return chips;
}

/** onView(ids): show these parts, or the whole product for null. Returns sync(), for after the page changed a value. */
export function setupDock(dock, onView) {
  let opened = false;
  const groups = [...dock.querySelectorAll(".cz-group")], bar = document.createElement("div");
  bar.className = "cz-tabs"; bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", "Options");
  const tabs = groups.map((g, i) => {
    const name = g.querySelector("legend").textContent;
    const selects = [...g.querySelectorAll("select")], chips = selects.map((sel) => makeChips(sel, name));
    const t = document.createElement("button");
    g.id ||= `cz-group-${i}`;
    t.type = "button"; t.textContent = name;
    t.setAttribute("role", "tab"); t.setAttribute("aria-controls", g.id);
    t.onclick = () => { opened = true; open(i); onView(g.dataset.view ? g.dataset.view.split(" ") : null); };
    bar.append(t);
    return { t, g, chips, only: selects.length === g.querySelectorAll("select, input, button.cz-own-control").length };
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
    for (const { t, chips, only } of tabs) {
      chips.forEach((c) => c.sync());
      t.hidden = only && chips.every((c) => c.count < 2);
    }
    const now = tabs.findIndex(({ t }) => t.getAttribute("aria-selected") === "true");
    // the first tab with a choice, until the person opens one themselves
    if (!opened || tabs[now].t.hidden) open(tabs.findIndex(({ t }) => !t.hidden));
  }
  sync();
  return sync;
}
