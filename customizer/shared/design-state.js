// The design a customizer page shows: link, saved design and analytics.
// Apart from stage.js so tests can run it without a browser or three.js
// (tests/design-state.test.mjs).
export const MODES = ["home", "customize", "how", "control"];
const MODE_CODE = { home: "h", customize: "c", how: "w", control: "l" };
const MODE_OF = Object.fromEntries(Object.entries(MODE_CODE).map(([m, c]) => [c, m]));

/**
 * Short links: "#d=1.<one token per design key, in key order>&m=<mode letter>".
 * spec[key] can give { map: { value: code } } (short codes for fixed choices) and/or { scale: n }
 * (a number stored as a whole number of 1/n steps, so "4.5" with scale 10 is "45"). Any other value goes in as
 * itself, URL-encoded, with "." and "~" encoded too, since "." splits the tokens. Version "1" leads the list.
 * A key added after links were already shared goes last and gets { default }, so the older links still open.
 */
export function encodeCompact(settings, keys, spec = {}) {
  const tok = (k, v) => {
    const f = spec[k] ?? {};
    if (f.map && f.map[v] != null) return f.map[v];
    if (f.scale && v !== "" && Number.isFinite(Number(v))) return String(Math.round(Number(v) * f.scale));
    return encodeURIComponent(v).replace(/\./g, "%2E").replace(/~/g, "%7E");
  };
  return ["1", ...keys.map((k) => tok(k, String(settings[k] ?? "")))].join(".");
}
/** The settings in a short link, or null when it is not one this page can read. */
export function decodeCompact(d, keys, spec = {}) {
  const parts = String(d).split(".");
  if (parts[0] !== "1" || parts.length > keys.length + 1) return null;
  // a key added later has a default, so links from before it still open
  if (keys.slice(parts.length - 1).some((k) => spec[k]?.default == null)) return null;
  const out = {};
  keys.forEach((k, i) => {
    const f = spec[k] ?? {};
    if (i + 1 >= parts.length) { out[k] = f.default; return; }
    const t = parts[i + 1];
    const back = f.map && Object.entries(f.map).find(([, c]) => c === t);
    let v;
    if (back) v = back[0];
    else if (f.scale && /^-?\d+$/.test(t)) v = String(Number(t) / f.scale);
    else { try { v = decodeURIComponent(t); } catch { v = t; } }
    out[k] = v;
  });
  return out;
}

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
  let compact = null;     // short-link spec, set by the page with useCompact()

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
    /** Write links in the short form. Links in the long form (key=value) still open. */
    useCompact(spec = {}) { compact = spec; },
    /** The raw key=value pairs of a long link, for a page that reads keys it no longer saves. */
    legacy() { return new URLSearchParams(location.hash.slice(1)); },
    read() {
      const p = new URLSearchParams(location.hash.slice(1));
      // read d raw: URLSearchParams would decode the %2E that keeps a "." inside a value
      const rawD = /(?:^|&)d=([^&]*)/.exec(location.hash.slice(1))?.[1];
      const short = compact && rawD != null ? decodeCompact(rawD, designKeys.map(([k]) => k), compact) : null;
      const late = (k) => compact?.[k]?.default;   // the value for links made before this key existed
      const whole = !short && designKeys.every(([k]) => p.has(k) || late(k) != null) && designKeys.some(([k]) => p.has(k));
      const has = (k) => (short ? k in short : p.has(k) || (whole && late(k) != null));
      const get = (k) => (short ? short[k] : p.get(k) ?? late(k));
      fullLink = designKeys.every(([k]) => has(k));
      const mine = store?.current(slug)?.settings ?? {};
      for (const [k, s] of designKeys) {
        if (has(k)) state[s] = get(k);
        else if (!fullLink && mine[k] != null) state[s] = mine[k];
      }
      const mode = p.has("m") ? MODE_OF[p.get("m")] : p.get("mode");
      if (mode) state.mode = mode;
      // no mode in the link: open on the overview rows
      if (!MODES.includes(state.mode) || !mode) state.mode = "home";
    },
    write() {
      const p = new URLSearchParams();
      let link;
      if (compact) {
        // the tokens are already URL-safe, so they go in as they are
        link = `d=${encodeCompact(settings(), designKeys.map(([k]) => k), compact)}` + ("mode" in keys ? `&m=${MODE_CODE[state.mode] ?? "h"}` : "");
      } else {
        for (const [k, s] of Object.entries(keys)) p.set(k, state[s]);
        link = String(p);
      }
      // Straight from the prototype: Google's tag wraps history.replaceState and
      // would count every change as a page view.
      History.prototype.replaceState.call(history, null, "", `#${link}`);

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
