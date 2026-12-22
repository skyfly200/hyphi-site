// The design a customizer page shows: link, saved design and analytics.
// Apart from stage.js so tests can run it without a browser or three.js
// (tests/design-state.test.mjs).
export const MODES = ["home", "customize", "how", "control"];

/**
 * The design: URL hash <-> state <-> this browser's saved design.
 *
 * The hash is what "Copy link" shares. The saved design (products/designs.js) is
 * what a visitor finds again on their next visit. A full link always wins, and
 * looking at someone else's link never overwrites your own design: yours is kept
 * and offered back, and the link's design is saved only once you change it.
 *
 * @param {object} state           page state
 * @param {Record<string,string>} keys  hash key -> state key ("mode" is a view, not part of the design)
 * @param {string} slug            product in products/catalog.json
 */
export function hashState(state, keys, slug) {
  const store = window.HyphiDesigns;
  const track = (name, params) => window.HyphiTrack?.(name, { product: slug, surface: "customizer", ...params });
  const designKeys = Object.entries(keys).filter(([k]) => k !== "mode");
  const settings = () => Object.fromEntries(designKeys.map(([k, s]) => [k, String(state[s])])
    // an empty seed box grows from "hyphi" (seedValue in the pages), so that is what gets saved
    .map(([k, v]) => [k, k === "seed" && !v.trim() ? "hyphi" : v]));
  let first = true;       // the first write is the page settling, not a change by the visitor
  let last = null;
  let viewing = false;    // showing a link's design that hasn't been changed yet
  let fullLink = false;

  // Changes are counted once the visitor pauses, so one drag of a slider is one event.
  const pending = new Map();
  let timer = 0, started = false;
  function count(key, value) {
    pending.set(key, key === "seed" ? (/^0x[0-9a-f]{16}$/.test(value) ? "random" : "typed") : value);   // never the seed itself
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!started) { started = true; track("customizer_start"); }
      for (const [option, choice] of pending) track("customizer_change", { option, choice });
      pending.clear();
    }, 1200);
  }

  return {
    settings,
    read() {
      const p = new URLSearchParams(location.hash.slice(1));
      fullLink = designKeys.every(([k]) => p.has(k));
      const mine = store?.current(slug)?.settings ?? {};
      for (const [k, s] of designKeys) {
        if (p.has(k)) state[s] = p.get(k);
        else if (!fullLink && mine[k] != null) state[s] = mine[k];
      }
      if (p.has("mode")) state.mode = p.get("mode");
      // no mode in the link: open on the overview rows
      if (!MODES.includes(state.mode) || !p.has("mode")) state.mode = "home";
    },
    write() {
      const p = new URLSearchParams();
      for (const [k, s] of Object.entries(keys)) p.set(k, state[s]);
      // Straight from the prototype: Google's tag wraps history.replaceState and
      // would count every change as a page view.
      History.prototype.replaceState.call(history, null, "", `#${p}`);

      const now = settings();
      if (first) {
        first = false;
        last = now;
        const mine = store?.current(slug);
        viewing = fullLink && !(mine && store.same(mine.settings, now));
        if (!viewing) store?.save(slug, now, { touched: false });
        const how = viewing ? "link" : mine?.touched ? "saved" : "new";
        track("customizer_open", { start: how });
        if (viewing && mine?.touched) {
          designNote("You are looking at a shared design. Yours is still saved.", "Open mine", () => reopen());
        } else if (!viewing && mine?.touched) {
          designNote("Your design is still here.", "Start fresh", () => { store.startFresh(slug); track("design_fresh"); reopen(); });
        } else if (!mine && store?.previous(slug)?.touched) {
          designNote("This is a new design.", "Bring back my last one", () => { store.restore(slug); reopen(); });
        }
        return;
      }
      const changed = designKeys.filter(([k]) => now[k] !== last[k]);
      if (!changed.length) return;
      last = now;
      store?.save(slug, now, { keepOld: viewing });
      viewing = false;
      designNote(null);
      for (const [k] of changed) count(k, now[k]);
    },
    /** "Copy link" was pressed: the shop's database keeps the design too. */
    shared() {
      store?.send(slug, settings(), "share");
      track("design_share");
    },
  };
}
/** Reload the page on this browser's own design. */
function reopen() {
  History.prototype.replaceState.call(history, null, "", location.pathname);
  location.reload();
}
/** One quiet line over the stage with a single action, or null to remove it. */
function designNote(text, action, run) {
  document.getElementById("design-note")?.remove();
  if (!text) return;
  const n = document.createElement("div");
  n.id = "design-note";
  n.className = "cz-note";
  n.setAttribute("role", "status");
  const label = document.createElement("span");
  label.textContent = text;
  const go = document.createElement("button");
  go.type = "button";
  go.textContent = action;
  go.onclick = run;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "cz-note-x";
  close.setAttribute("aria-label", "Hide this message");
  close.textContent = "×";
  close.onclick = () => n.remove();
  n.append(label, go, close);
  document.getElementById("stage").append(n);
}
