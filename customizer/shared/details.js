// Details, right on the model: a few small tags on its features, and what the open one is about in the bar, with Back and Next, and
// "More" for a little more. Nothing opens over the product.
//
// The tags float beside the parts they are about. While you turn the model, or take it apart, each one keeps to its part: its line ends
// in a dot on the part itself, at a place that you can see, and it moves to where it covers neither the product nor another tag. When its
// part is behind the rest, it fades and lets go of its line. A thing inside the product (the battery) has a dashed outline in place of a dot.
//
// Two other forms:
//   dots()    on a page with modes: the Info button of Explore switches them on and off. Only a small dot stands on each part, with its name when the
//             mouse is over it. A tap on a dot tells about that part under the buttons; the view stays yours. A part you can't see has no dot
//   float()   in Explore on a page without modes (the Spire): the tags themselves over the see-through or taken-apart model
//
// The page needs a button (#details, or its own) that opens and closes it. The line in the bar is made here.
import { hasModes, markMode } from "./modes.js";
import { $, isOff, reduceMotion, setOff, svg } from "./stage.js";

const SVG = "http://www.w3.org/2000/svg", EDGE = 8, HIGH = 40, PILL = 28;      // px: the room at the edge of the screen, how high a tag is to a finger, and to the eye
const APART = 34;                                            // px: the least room between two dots
const AROUND = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2), OUT = [26, 40, 58, 80, 108, 140, 180], CELL = 12;      // where a tag can go: which way, and how long its line is
let openOne = null;                                          // two of these can share a page and its bar: one is open at a time

/** the line about the open tag, in the bar: one for the page */
function barOf() {
  if ($("details-bar")) return;
  const bar = document.createElement("div"), make = (id, label, icon) => {
    const b = document.createElement("button");
    b.type = "button"; b.id = id; b.setAttribute("aria-label", label); b.innerHTML = svg(icon);
    return b;
  };
  bar.className = "cz-details"; bar.id = "details-bar"; bar.hidden = true;
  bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Details");
  const middle = document.createElement("div"), text = document.createElement("p"), acts = document.createElement("div");
  text.id = "detail-text"; text.setAttribute("role", "status");
  acts.id = "detail-acts";
  middle.append(text, acts);
  if (hasModes()) bar.append(middle, make("detail-close", "Close this", "close"));
  else bar.append(make("detail-back", "Back", "back"), middle, make("detail-next", "Next", "next"));
  const buy = $("dock").querySelector(".cz-buy");
  if (buy) buy.before(bar); else $("dock").append(bar);
}

const words = (v) => (typeof v === "function" ? v() : v);
const overlap = (a, b, room = 0) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + room) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + room);
/** true when the lines a-b and c-d cross */
function cross(a, b, c, d) {
  const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/**
 * @typedef {object} Item
 * @prop {string | (() => string)} name      the tag; a short one
 * @prop {string | (() => string)} text      one line about it
 * @prop {string[] | (() => string[])} [more]   a few short sentences behind "More"
 * @prop {string[] | (() => string[] | Vector3[])} at   the parts it is about, or places on them in the world, the best one first
 * @prop {number[]} from                     the side to look from
 * @prop {string[]} [show]                   the parts to fit in the view, in place of the whole product
 * @prop {() => Vector3[][]} [trace]      outlines in the world of what you can't see, dashed on the picture while the tag is open
 * @prop {boolean} [inside]                  it is inside the product: the tag points at its outline, through the parts in front of it
 * @prop {{label: string | (() => string), run: () => void}} [act]   a button beside "More"
 *
 * @param {object} stage   the stage from createStage
 * @param {Item[]} items   at most six at a time with names. As dots there can be more; one whose at gives no place has none
 * @param {HTMLElement} [button]   what opens and closes it, in place of #details; then the page sets its words in opened
 * @param {(open: boolean) => void} [opened]
 * @param {() => void} [closed]   the tags went away, from Details or from Explore
 */
export function createDetails({ stage, items, button = $("details"), opened, closed }) {
  barOf();
  const small = hasModes();                                 // dots in place of tags
  const bar = $("details-bar"), dock = $("dock"), back = $("detail-back"), next = $("detail-next"), shutOne = $("detail-close"), text = $("detail-text"), acts = $("detail-acts");
  const layer = document.createElement("div"), lines = document.createElementNS(SVG, "svg"), canvas = $("canvas");
  layer.className = small ? "cz-tags is-dots" : "cz-tags"; layer.hidden = true;
  layer.setAttribute("role", "group"); layer.setAttribute("aria-label", "Features");
  lines.setAttribute("aria-hidden", "true");
  const outline = document.createElementNS(SVG, "path");
  outline.setAttribute("class", "cz-inside");
  lines.append(outline);
  layer.append(lines);
  const tags = items.map((item, i) => {
    const b = document.createElement("button"), pill = document.createElement("span");
    const [under, line, dot] = ["line", "line", "circle"].map((kind) => document.createElementNS(SVG, kind));
    b.type = "button"; b.className = "cz-tag"; b.onclick = () => { looked = -1; if (floating && now === i) hush(); else show(i); };       // pressed again, it turns the model to it again
    b.append(pill);
    if (item.inside) b.classList.add("is-inside");
    under.setAttribute("class", "cz-under");
    dot.setAttribute("r", item.inside ? "4" : "3.5");
    if (item.inside) dot.setAttribute("class", "cz-hollow");
    lines.append(under, line, dot);
    layer.append(b);
    // spot: the place on the part. at: where that is on the screen, here: where the dot is, which glides there, off: from the dot to the middle of the tag, aim: where off goes. px
    return { item, b, pill, under, line, dot, wide: 0, spots: [], spot: null, seen: true, here: null, off: null, aim: null };
  });
  canvas.after(layer);

  let up = false, floating = false, now = -1, before = null, wide = false;      // up: the tags show. floating: in Explore. now: the open tag, or -1
  function show(i, more = false) {
    now = i;
    wide = more;
    const item = items[i], title = document.createElement("strong"), line = document.createElement("span"), all = words(item.more) ?? [];
    title.textContent = `${words(item.name)} `;
    line.textContent = more || small ? [words(item.text), ...all].join(" ") : words(item.text);
    text.replaceChildren(title, line);
    tags.forEach((t, k) => t.b.setAttribute("aria-pressed", String(k === i)));
    if (small) { shutOne.style.visibility = ""; label(); return; }
    const own = [];
    const press = (label, run) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.onclick = run; own.push(b); return b; };
    if (all.length) press(more ? "Less" : "More", () => { show(now, !wide); acts.querySelector("button")?.focus(); }).setAttribute("aria-expanded", String(more));
    if (item.act) press(words(item.act.label), () => { item.act.run(); show(now, wide); });
    acts.replaceChildren(...own);
    setOff(back, i === 0);
    setOff(next, i === items.length - 1);
    if (floating) { bar.hidden = false; label(); } else turnTo(i);
  }
  let looked = -1;
  /** turn to a feature once: "More" and the page's own button leave the view as you turned it */
  function turnTo(i) {
    label();
    if (looked === i) return;
    looked = i;
    stage.look(items[i].show ?? null, items[i].from);
  }
  /** the names can follow the picked options */
  function label() {
    for (const t of tags) { const name = words(t.item.name); if (t.pill.textContent !== name) { t.pill.textContent = name; t.wide = 0; if (small) t.b.setAttribute("aria-label", name); } }
    stale = true;
    stage.markDirty();
  }
  /** in Explore: no tag is open */
  function hush() {
    now = -1;
    if (small) { text.replaceChildren("Tap a dot."); shutOne.style.visibility = "hidden"; bar.hidden = !floating; } else bar.hidden = true;
    for (const t of tags) t.b.setAttribute("aria-pressed", "false");
    stage.markDirty();
  }
  const fresh = () => { for (const t of tags) Object.assign(t, { spot: null, side: null, here: null, off: null, aim: null, slip: null, seen: true, away: false, lost: false }); };
  function float(on) {
    if (on === floating || (on && up)) return;
    if (on) { if (openOne) openOne(false); openOne = float; } else openOne = null;
    up = floating = on;
    layer.hidden = !on;
    dock.classList.toggle("is-floating", on);
    fresh();
    hush();
    if (small) name();
    if (on) label(); else closed?.();
  }
  /** the Info button says what it does now, so that the way out is where you came in */
  function name() {
    const says = document.createElement("span");
    says.textContent = floating ? "Close info" : "Info";
    button.innerHTML = svg(floating ? "close" : "info");
    button.append(says);
    button.setAttribute("aria-pressed", String(floating));
  }
  function toggle(open) {
    if (open) { if (openOne) openOne(false); openOne = toggle; before = stage.view(); } else openOne = null;
    up = open;
    layer.hidden = bar.hidden = !open;
    dock.classList.toggle("is-details", open);
    markMode();
    button.setAttribute("aria-expanded", String(open));
    if (opened) opened(open); else if (!button.querySelector("svg")) button.textContent = open ? "Close" : "Details";      // an icon keeps its name
    fresh();
    looked = -1;
    if (open) {
      back.onclick = () => { if (!isOff(back)) show(now - 1); };
      next.onclick = () => { if (!isOff(next)) show(now + 1); };
      show(0);
    } else { now = -1; stage.setView(before); closed?.(); }
  }
  button.setAttribute("aria-controls", "details-bar");
  if (small) { name(); button.onclick = () => float(!floating); shutOne.onclick = () => { const t = tags[now]; hush(); t?.b.focus(); }; } else button.onclick = () => toggle(!up || floating);
  addEventListener("keydown", (e) => {
    if (!up) return;
    if (e.key === "Escape" && floating) return;              // it closes Explore
    if (e.key === "Escape") { toggle(false); button.focus(); return; }
    if (!bar.contains(document.activeElement) && !layer.contains(document.activeElement)) return;
    let [to, by] = { ArrowRight: [now + 1, 1], ArrowLeft: [now - 1, -1], Home: [0, 1], End: [items.length - 1, -1] }[e.key] ?? [];
    while (small && tags[to]?.b.classList.contains("is-away")) to += by;      // no dot there
    if (to == null || !items[to]) return;
    e.preventDefault();
    show(to);
    if (layer.contains(document.activeElement)) tags[to].b.focus();
  });

  // ---------------------------------------------------------------- where each tag is
  // Which place of a part you can see is looked up for one tag in each picture, because it costs a ray through the whole model. Where the tags
  // go is worked out a few times a second. In between, they ride along with their parts, so they never lag behind.
  let stale = true, turn = 0, toCheck = 0, placed = 0, was = "", drew = 0;
  const { camera } = stage;
  /** all that decides where the tags are: the camera and where the parts stand */
  let looks = 0;                                             // goes up when the page shows other things of the same scene
  const scene = () => [looks, ...camera.matrixWorld.elements, camera.projectionMatrix.elements[8], camera.projectionMatrix.elements[9], ...Object.values(stage.parts).flatMap((p) => p.group.position.toArray())].map((v) => v.toFixed(3)).join();

  /** the places a tag can point at: { auto, places }, each a point in the world or one that moves with its mesh */
  const placesOf = ({ at }) => { const is = words(at), auto = typeof is[0] === "string"; return { auto, places: auto ? stage.surface(is) : is }; };
  const spotNow = (p) => { const w = stage.inWorld(p); return { p: w, mesh: p.mesh, ...stage.toScreen(w) }; };
  function pick(t) {
    const { item } = t, free = stage.freeRect(), on = (a) => a.x > free.x0 + 4 && a.x < free.x1 - 4 && a.y > free.y0 && a.y < free.y1;
    // it stays where it is for as long as you can see that place
    if (t.spot?.mesh && stage.stands(t.spot)) { const a = spotNow(t.spot); if (on(a) && stage.sees(a.p)) { t.seen = true; t.away = false; return; } }
    const { places, auto } = placesOf(item);
    t.away = !places.length;
    if (t.away) { t.seen = false; t.spot = null; return; }
    if (item.inside) { t.seen = true; t.spot = 0; return; }
    const keep = (i) => (places[i].mesh ? places[i] : i), at = places.map(spotNow);      // a plain point is known by its number
    if (at[t.spot] && on(at[t.spot]) && stage.sees(at[t.spot].p)) { t.seen = true; return; }
    const mid = { x: at.reduce((n, a) => n + a.x, 0) / at.length, y: at.reduce((n, a) => n + a.y, 0) / at.length };
    const order = at.map((a, i) => ({ a, i, far: auto ? Math.hypot(a.x - mid.x, a.y - mid.y) : i })).filter(({ a }) => on(a)).sort((a, b) => a.far - b.far);
    const step = Math.max(1, Math.floor(order.length / 60));
    for (let k = 0; k < order.length; k += step) if (stage.sees(order[k].a.p)) { t.spot = keep(order[k].i); t.seen = true; return; }
    t.seen = false;
    t.away = order.length < at.length * 0.3;                 // most of it is off the screen: no tag
    t.spot = keep(order[0]?.i ?? 0);                         // or it fades beside the part it belongs to
  }
  /** the place on its outline that is closest to the tag. It is only picked again when the tags are placed, so the dot does not slip away under them */
  function sideOf(t, ring) {
    const mid = { x: ring.reduce((n, p) => n + p.x, 0) / ring.length, y: ring.reduce((n, p) => n + p.y, 0) / ring.length }, to = t.aim ? { x: mid.x + t.aim.x * 3, y: mid.y + t.aim.y * 3 } : { x: mid.x - 500, y: mid.y };
    const far = ring.map((p) => Math.hypot(p.x - to.x, p.y - to.y));
    t.side = far.indexOf(Math.min(...far));
  }
  function dotOf(t) {
    if (t.item.inside) {
      const ring = t.item.trace()[0]?.map(stage.toScreen);
      if (!ring?.length) return null;
      if (small) return { x: ring.reduce((n, p) => n + p.x, 0) / ring.length, y: ring.reduce((n, p) => n + p.y, 0) / ring.length };
      if (t.side == null || !ring[t.side]) sideOf(t, ring);
      return ring[t.side];
    }
    if (t.spot == null) return null;
    if (t.spot.mesh) return stage.stands(t.spot) ? spotNow(t.spot) : (toCheck = tags.length, t.here);      // its mesh was just made again: hold on
    const p = words(t.item.at)[t.spot];
    return p ? spotNow(p) : null;
  }
  const boxAt = (t, x, y) => ({ x0: x - t.wide / 2, x1: x + t.wide / 2, y0: y - PILL / 2, y1: y + PILL / 2 });
  /** where the line leaves the tag: the point of its edge on the way to the dot */
  function edge(t, x, y) {
    const dx = t.here.x - x, dy = t.here.y - y, k = Math.min(1, Math.min(t.wide / 2 / Math.max(1e-3, Math.abs(dx)), PILL / 2 / Math.max(1e-3, Math.abs(dy))));
    return { x: x + dx * k, y: y + dy * k };
  }
  /** where each dot goes: on its place, or a little beside it when two would lie on each other */
  function spread() {
    const on = tags.filter((t) => t.at && !t.away), list = on.filter((t) => t.seen || items[now] === t.item).map((t) => ({ t, x: t.at.x, y: t.at.y }));
    for (const t of on) t.lost = !t.seen;
    for (let round = 0; round < 14; round++) for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      const a = list[i], b = list[j], far = Math.hypot(a.x - b.x, a.y - b.y), more = (APART - far) / 2;
      if (more <= 0) continue;
      const [x, y] = far > 0.5 ? [(a.x - b.x) / far, (a.y - b.y) / far] : [Math.cos(i * 2.4), Math.sin(i * 2.4)];
      a.x += x * more; a.y += y * more; b.x -= x * more; b.y -= y * more;
    }
    for (const { t, x, y } of list) t.aim = { x: x - t.at.x, y: y - t.at.y };
  }
  /** where each tag goes. It counts with where the dots will be, not with a dot that is still on its way (here) */
  function place() {
    if (small) { spread(); return; }
    const free = stage.freeRect(), all = stage.surface(Object.keys(stage.parts), 60).map(spotNow);
    if (!all.length) return;
    // where the product is on the screen, in squares; sum holds the totals from the corner, so a box is counted in four steps
    const cols = Math.ceil(free.W / CELL) + 1, rows = Math.ceil(free.H / CELL) + 1, full = new Uint8Array(cols * rows), sum = new Uint32Array(cols * rows);
    const meshes = new Map();
    for (const a of all) if (meshes.has(a.mesh)) meshes.get(a.mesh).push(a); else meshes.set(a.mesh, [a]);
    for (const list of meshes.values()) {
      // each place stands for the surface round it: the larger the part is on the screen, the more
      const [x0, x1, y0, y1] = list.reduce(([a, b, c, d], { x, y }) => [Math.min(a, x), Math.max(b, x), Math.min(c, y), Math.max(d, y)], [Infinity, -Infinity, Infinity, -Infinity]), r = Math.min(60, 0.7 * Math.sqrt(((x1 - x0) * (y1 - y0)) / list.length));
      for (const { x, y } of list) for (let j = Math.max(0, Math.floor((y - r) / CELL)); j <= Math.min(rows - 1, (y + r) / CELL); j++) for (let i = Math.max(0, Math.floor((x - r) / CELL)); i <= Math.min(cols - 1, (x + r) / CELL); i++) full[j * cols + i] = 1;
    }
    for (let j = 1; j < rows; j++) for (let i = 1; i < cols; i++) sum[j * cols + i] = full[(j - 1) * cols + i - 1] + sum[(j - 1) * cols + i] + sum[j * cols + i - 1] - sum[(j - 1) * cols + i - 1];
    const cell = (v, n) => Math.min(n - 1, Math.max(0, Math.round(v / CELL)));
    const covered = ({ x0, x1, y0, y1 }) => { const [a, b, c, d] = [cell(x0 - 5, cols), cell(x1 + 5, cols), cell(y0 - 5, rows), cell(y1 + 5, rows)]; return sum[d * cols + b] - sum[c * cols + b] - sum[d * cols + a] + sum[c * cols + a]; };
    const mid = { x: all.reduce((n, a) => n + a.x, 0) / all.length, y: all.reduce((n, a) => n + a.y, 0) / all.length };
    const done = [];
    // the open one first, so it has the best place, and the faded ones last
    for (const t of tags.filter((t) => t.at && !t.away).sort((a, b) => (items[now] === b.item) - (items[now] === a.item) || b.seen - a.seen || a.at.y - b.at.y)) {
      let best = null, least = Infinity;
      for (const a of AROUND) for (const r of OUT) {
        const dx = Math.cos(a) * r + Math.cos(a) * (t.wide / 2), dy = Math.sin(a) * r + Math.sin(a) * (PILL / 2), x = t.at.x + dx, y = t.at.y + dy, box = boxAt(t, x, y);
        const off = Math.max(0, free.x0 + EDGE - box.x0) + Math.max(0, box.x1 - free.x1 + EDGE) + Math.max(0, free.y0 + 6 - box.y0) + Math.max(0, box.y1 - free.y1 + 6);
        let cost = off * 60 + r * 0.8 + Math.max(0, r - 80) * 1.4;      // a long line is hard to follow
        const from = { x: t.at.x - mid.x, y: t.at.y - mid.y }, n = Math.hypot(from.x, from.y) || 1;
        cost -= ((from.x * dx + from.y * dy) / n / Math.hypot(dx, dy)) * 14 + Math.abs(Math.cos(a)) * 10;      // away from the middle of the product, and to the side more than up or down
        for (const d of done) {
          if (overlap(box, d.box, 12) > 0) cost += 900;
          if (cross({ x, y }, t.at, d, d.t.at)) cost += 500;
          if (overlap({ x0: Math.min(x, t.at.x), x1: Math.max(x, t.at.x), y0: Math.min(y, t.at.y), y1: Math.max(y, t.at.y) }, d.box) > 0 && through(d.box, { x, y }, t.at)) cost += 260;
          if (d.t.at.x > box.x0 - 4 && d.t.at.x < box.x1 + 4 && d.t.at.y > box.y0 - 4 && d.t.at.y < box.y1 + 4) cost += 200;
        }
        const over = covered(box);
        cost += Math.min(over, 10) * (t.seen ? 14 : 40);
        if (t.aim) cost += Math.min(60, Math.hypot(t.aim.x - dx, t.aim.y - dy)) * 0.5;      // no jumping about for a small gain
        if (cost < least) { least = cost; best = { x: dx, y: dy, box, over }; }
      }
      t.aim = { x: best.x, y: best.y };
      t.lost = !t.seen && best.over > 1;                     // behind the product and no room beside it: it would only be in the way
      if (t.lost) continue;
      done.push({ t, x: t.at.x + best.x, y: t.at.y + best.y, box: best.box });
    }
  }
  /** true when the line a-b runs through a box */
  function through(box, a, b) {
    for (let i = 1; i < 8; i++) { const x = a.x + ((b.x - a.x) * i) / 8, y = a.y + ((b.y - a.y) * i) / 8; if (x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1) return true; }
    return false;
  }

  stage.onDraw(() => {
    if (!up) return;
    const t0 = performance.now(), is = scene();
    camera.updateMatrixWorld();
    stage.device.updateMatrixWorld();
    if (is !== was) { was = is; toCheck = tags.length; stale = true; }
    // the first time, all of them; then one for each picture
    const first = tags.some((t) => t.spot == null && t.seen);
    for (let k = first ? tags.length : Math.min(1, toCheck); k > 0; k--) { pick(tags[turn++ % tags.length]); toCheck = Math.max(0, toCheck - 1); if (!toCheck) stale = true; }
    for (const t of tags) {
      const at = dotOf(t);
      t.wide ||= small ? HIGH : t.b.offsetWidth || 70;
      // the dot glides to its new place on the part when that is close by, and rides along with the part itself
      if (!t.slip || (at && t.here && t.last !== t.spot)) { const by = at && t.here ? { x: t.here.x - at.x, y: t.here.y - at.y } : { x: 0, y: 0 }; t.slip = Math.hypot(by.x, by.y) < 160 ? by : { x: 0, y: 0 }; }
      t.last = t.spot;
      t.at = at;
      t.here = at && { x: at.x + t.slip.x, y: at.y + t.slip.y };
    }
    if (stale && (t0 - placed > 110 || !tags.some((t) => t.off))) {
      place();
      // the dot of a thing inside goes to the side where its tag is, so then they are placed once more
      if (!small && tags.some((t) => t.item.inside)) { for (const t of tags) if (t.item.inside && t.aim) { t.side = null; t.at = t.here = dotOf(t); } place(); }
      placed = t0; stale = false;
    }
    const k = reduceMotion.matches ? 1 : 1 - Math.exp(-Math.min(60, t0 - drew) / 90);
    let moving = stale || toCheck > 0;
    drew = t0;
    for (const t of tags) {
      const open = items[now] === t.item, shown = !!t.here && !!t.aim && !t.away && (!t.lost || open);
      t.b.style.opacity = t.under.style.opacity = t.line.style.opacity = t.dot.style.opacity = shown ? "1" : "0";
      t.b.classList.toggle("is-away", !shown);
      if (!shown) { t.off = null; continue; }
      if (!t.off) t.off = { ...t.aim };
      for (const [v, to] of [[t.off, t.aim], [t.slip, { x: 0, y: 0 }]]) for (const c of ["x", "y"]) { v[c] += (to[c] - v[c]) * k; if (Math.abs(to[c] - v[c]) < 0.2) v[c] = to[c]; else moving = true; }
      const free = stage.freeRect(), keep = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
      const x = keep(t.here.x + t.off.x, free.x0 + EDGE + t.wide / 2, free.x1 - EDGE - t.wide / 2), y = keep(t.here.y + t.off.y, free.y0 + HIGH / 2, free.y1 - HIGH / 2), e = edge(t, x, y);
      t.b.style.transform = `translate(${(x - t.wide / 2).toFixed(1)}px, ${(y - HIGH / 2).toFixed(1)}px)`;
      t.b.classList.toggle("is-behind", !t.seen);
      t.b.style.opacity = t.seen || open ? "1" : "0.45";
      for (const l of [t.under, t.line]) { l.style.opacity = t.seen && !(small && Math.hypot(t.off.x, t.off.y) < 6) ? "1" : "0"; for (const [name, v] of Object.entries({ x1: e.x, y1: e.y, x2: t.here.x, y2: t.here.y })) l.setAttribute(name, v.toFixed(1)); }
      t.dot.style.opacity = t.seen ? "1" : "0";
      t.dot.setAttribute("cx", t.here.x.toFixed(1)); t.dot.setAttribute("cy", t.here.y.toFixed(1));
    }
    outline.setAttribute("d", (items[now]?.trace?.() ?? []).map((ring) => `M${ring.map(stage.toScreen).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}Z`).join(""));
    if (moving) stage.markDirty();
  });
  return {
    /** the dots, on or off. recheck: the page shows other things now. escape: closes what is open; false when nothing is */
    dots: float, recheck() { looks++; if (up) stage.markDirty(); },
    escape() { if (!floating) return false; const t = tags[now]; if (t) { hush(); t.b.focus(); } else { float(false); button.focus(); } return true; },
    toggle: (open) => { if (open !== (up && !floating)) toggle(open); }, float, refresh: () => { if (now >= 0) show(now, wide); else if (up) label(); }, get open() { return up && !floating; },
  };
}
