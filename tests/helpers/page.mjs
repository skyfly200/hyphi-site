// A small stand-in for a browser page, so tests can run the real customizer app.js, shop.js and designs.js in Node.
// It has just enough DOM for those files and no WebGL: the pages then take their own "can't show 3D" path, where the
// options, link, saved design and cart still work. It is not a browser: layout, CSS and real focus rules are absent.
import { registerHooks } from 'node:module';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ROLLS } from '../../products/filaments.js';
import { forget } from '../../products/availability.js';

export const ROOT = new URL('../../', import.meta.url);
const text = (path) => readFileSync(new URL(path, ROOT), 'utf8');
export const readJson = (path) => JSON.parse(text(path));
// A page's own timers (its frame loop never ends) must not keep the test run open; the tests' waits must.
const hold = globalThis.setTimeout;
globalThis.setTimeout = (...a) => { const t = hold(...a); t.unref(); return t; };
export const tick = (ms = 0) => new Promise(r => hold(r, ms));
/** Wait until check() is true, or fail with its description. */
export async function until(check, what = 'the page', ms = 8000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await tick(5)) if (check()) return;
  throw new Error(`Timed out waiting for ${what}`);
}

// the import map of the pages
const three = new URL('customizer/vendor/three/', ROOT).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'three') return next('${three}three.module.js', c);
  if (s.startsWith('three/addons/')) return next('${three}addons/' + s.slice(13), c);
  return next(s, c);
}`)}`);

const kebab = (k) => `data-${k.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`)}`;
const VOID = new Set(['meta', 'link', 'img', 'input', 'br', 'hr', 'path', 'rect', 'circle']);

class Target {
  #on = {};
  addEventListener(type, fn) { (this.#on[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.#on[type] = (this.#on[type] ?? []).filter(f => f !== fn); }
  dispatchEvent(e) {
    e.target ??= this;
    e.preventDefault ??= () => {};
    let stopped = false;
    e.stopImmediatePropagation = () => { stopped = true; };
    for (let n = this; n; n = e.bubbles ? n.parentElement ?? (n instanceof Element ? document : null) : null) {
      e.currentTarget = n;
      n[`on${e.type}`]?.(e);
      for (const f of [...(n.#on[e.type] ?? [])]) { f.call(n, e); if (stopped) return true; }
    }
    return true;
  }
}

class Element extends Target {
  constructor(tag) {
    super();
    Object.assign(this, { tagName: tag.toUpperCase(), children: [], attrs: {}, parentElement: null, own: '', hidden: false, disabled: false, clientWidth: 1300, clientHeight: 850 });
    const vars = {};
    this.style = { setProperty: (k, v) => { vars[k] = v; }, removeProperty: (k) => { delete vars[k]; }, getPropertyValue: (k) => vars[k] ?? '' };
    // a picture is there a moment after it gets its address
    if (tag === 'img') Object.defineProperty(this, 'src', { get: () => this.attrs.src, set: (v) => { this.attrs.src = v; Object.assign(this, { width: 1, height: 1, complete: true }); realTimeout(() => this.dispatchEvent({ type: 'load' }), 1); } });
    this.dataset = new Proxy({}, {
      get: (_, k) => this.attrs[kebab(String(k))],
      set: (_, k, v) => { this.attrs[kebab(k)] = String(v); return true; },
      deleteProperty: (_, k) => { delete this.attrs[kebab(k)]; return true; },
    });
    const set = () => new Set((this.attrs.class ?? '').split(/\s+/).filter(Boolean));
    const keep = (s) => { this.attrs.class = [...s].join(' '); };
    this.classList = {
      contains: (c) => set().has(c),
      add: (...c) => keep(new Set([...set(), ...c])),
      remove: (...c) => keep([...set()].filter(x => !c.includes(x))),
      toggle: (c, on = !set().has(c)) => { if (on) this.classList.add(c); else this.classList.remove(c); return on; },
      replace: (a, b) => { if (set().has(a)) { this.classList.remove(a); this.classList.add(b); } },
    };
  }
  get id() { return this.attrs.id ?? ''; } set id(v) { this.attrs.id = v; }
  get className() { return this.attrs.class ?? ''; } set className(v) { this.attrs.class = v; }
  get type() { return this.attrs.type; } set type(v) { this.attrs.type = v; }
  get options() { return this.children.filter(c => c.tagName === 'OPTION'); }
  get selectedOptions() { return this.options.filter(o => o.value === this.value); }
  get text() { return this.textContent; }
  get value() {
    if (this.tagName === 'SELECT') return this.picked ?? this.options.find(o => !o.disabled)?.value ?? '';
    return this.typed ?? this.attrs.value ?? '';
  }
  set value(v) {
    v = String(v);
    if (this.tagName === 'SELECT') { this.picked = this.options.some(o => o.value === v) ? v : ''; return; }
    if (this.attrs.type === 'range') {
      const [lo, hi] = [Number(this.attrs.min), Number(this.attrs.max)], n = Number(v);
      v = String(Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : (lo + hi) / 2);
    }
    this.typed = v;
  }
  get checked() { return this.ticked ?? 'checked' in this.attrs; } set checked(v) { this.ticked = v; }
  get textContent() { return this.own + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this.own = String(v); this.children = []; }
  set innerHTML(html) { this.children = []; this.own = ''; parse(html, this); }
  get min() { return this.attrs.min ?? ''; } get max() { return this.attrs.max ?? ''; } get step() { return this.attrs.step ?? ''; } set min(v) { this.attrs.min = String(v); } set max(v) { this.attrs.max = String(v); } set step(v) { this.attrs.step = String(v); }
  get firstElementChild() { return this.children[0]; } get firstChild() { return this.children[0]; }
  get lastElementChild() { return this.children.at(-1); }
  get ownerDocument() { return document; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'disabled' || k === 'hidden') this[k] = true; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  #put(at, nodes) {
    for (const n of nodes) {
      const el = typeof n === 'object' ? n : Object.assign(new Element('#text'), { own: String(n) });
      el.remove();
      el.parentElement = this;
      this.children.splice(at++, 0, el);
    }
  }
  append(...n) { this.#put(this.children.length, n); }
  appendChild(n) { this.append(n); return n; }
  prepend(...n) { this.#put(0, n); }
  before(...n) { this.parentElement?.#put(this.parentElement.children.indexOf(this), n); }
  after(...n) { this.parentElement?.#put(this.parentElement.children.indexOf(this) + 1, n); }
  replaceChildren(...n) {
    for (const c of this.children) c.parentElement = null;
    this.children = []; this.own = ''; this.picked = undefined;
    this.append(...n);
    const s = n.find(o => o?.selected);
    if (s) this.picked = s.value;
  }
  replaceWith(n) { this.before(n); this.remove(); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(c => c !== this); this.parentElement = null; }
  contains(n) { for (; n; n = n.parentElement) if (n === this) return true; return false; }
  click() { if (!this.disabled) this.dispatchEvent({ type: 'click', bubbles: true }); }
  focus() { document.activeElement = this; }
  scrollIntoView() {} setPointerCapture() {} releasePointerCapture() {} getRootNode() { return document; }
  showModal() { this.open = true; } close() { this.open = false; }
  getBoundingClientRect() {
    if (this.id === 'hero') return { left: 20, top: 74, right: 1280, bottom: 100, width: 1260, height: 26 };      // under the logo
    return { left: 0, top: this.id === 'dock' ? 650 : 0, right: 1300, bottom: 850, width: 1300, height: 850 };
  }
  getContext(kind) {
    // the picture without 3D (flat.js) takes time, so a test asks for it: globalThis.flatPicture = (image) => {} gets each picture
    if (kind !== '2d' || (this.id === 'canvas' && !globalThis.flatPicture)) return null;
    const blank = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    return { canvas: this, createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, drawImage() {}, getImageData: (x, y, w, h) => blank(w, h), createImageData: blank,
      putImageData: (image) => { if (this.id === 'canvas') globalThis.flatPicture(image); } };
  }
  matches(sel) { return sel.split(',').some(s => matches(this, s.trim())); }
  closest(sel) { for (let n = this; n; n = n.parentElement) if (n.matches(sel)) return n; return null; }
  querySelectorAll(sel) {
    const own = sel.split(',').map(s => s.trim()), out = [];
    const walk = (n) => n.children.forEach((c) => {
      if (own.some(s => (s.startsWith(':scope >') ? n === this && simple(c, s.slice(8).trim()) : matches(c, s)))) out.push(c);
      walk(c);
    });
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
}
/** One simple selector: tag, #id, .class and [attr="value"]. */
function simple(el, sel) {
  return [...sel.matchAll(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]|([#.]?[\w-]+)/g)].every(([, attr, value, name]) => {
    if (attr) return attr in el.attrs && (value == null || el.attrs[attr] === value);
    if (name[0] === '#') return el.id === name.slice(1);
    if (name[0] === '.') return el.classList.contains(name.slice(1));
    return el.tagName === name.toUpperCase();
  });
}
/** Simple selectors with spaces between them. */
function matches(el, sel) {
  const steps = sel.match(/(?:\[[^\]]*\]|[^\s[])+/g);
  if (!simple(el, steps.pop())) return false;
  for (let n = el.parentElement; steps.length; n = n.parentElement) {
    if (!n) return false;
    if (simple(n, steps.at(-1))) steps.pop();
  }
  return true;
}
function parse(html, root) {
  const open = [root];
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/&minus;/g, '−');
  for (const [, end, tag, attrs, words] of html.matchAll(/<(\/?)([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    if (words) { if (words.trim()) open.at(-1).append(words.replace(/\s+/g, ' ')); continue; }
    if (VOID.has(tag) && end) continue;
    if (end) { if (open.length > 1) open.pop(); continue; }
    const el = new Element(tag);
    for (const [, k, v] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(k, v ?? '');
    open.at(-1).append(el);
    if (!VOID.has(tag)) open.push(el);
  }
}

export const newDisk = (entries = {}) => new Map(Object.entries(entries).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
const realTimeout = globalThis.setTimeout;
const realFetch = globalThis.fetch;
globalThis.ProgressEvent ??= class { constructor(type, o) { this.type = type; Object.assign(this, o); } };

/** every roll of filament in stock: what most tests want. Pass filaments to say otherwise */
const ALL_IN = Object.fromEntries(Object.keys(ROLLS).map((id) => [id, true]));
/**
 * Open a page and run its scripts.
 * @param {string} path              folder of the page, for example 'customizer/smart-sprout'
 * @param {object} [o]
 * @param {string} [o.hash]          the address after the page name
 * @param {Map} [o.disk]             localStorage, shared between visits
 * @param {boolean} [o.blocked]      every use of localStorage throws
 * @param {object} [o.catalog]       in place of products/catalog.json
 * @param {string[]} [o.soldOut]     what /api/availability answers
 * @param {(worker, message) => void} [o.worker]  answers the page's workers; without it their jobs wait in page.jobs
 * @param {object} [o.historyState]  what the browser kept with this address
 */
export async function openPage(path, { hash = '', disk = new Map(), blocked = false, catalog = readJson('products/catalog.json'), soldOut = [], filaments = ALL_IN, worker, historyState = null } = {}) {
  const win = new Target(), doc = new Target(), errors = [], sent = [], jobs = [], workers = [];
  const customizer = path.startsWith('customizer/');
  forget();
  let reloads = 0;
  Object.assign(doc, {
    body: new Element('body'), head: new Element('head'), documentElement: new Element('html'), hidden: false, activeElement: null,
    createElement: (t) => new Element(t), createElementNS: (_, t) => new Element(t), createDocumentFragment: () => new Element('fragment'),
    getElementById: (id) => doc.body.querySelector(`#${id}`), querySelector: (s) => doc.body.querySelector(s), querySelectorAll: (s) => doc.body.querySelectorAll(s),
  });
  const refuse = () => { throw new Error('SecurityError: storage is blocked'); };
  Object.assign(globalThis, {
    document: doc, window: globalThis, innerWidth: 1300, innerHeight: 850, devicePixelRatio: 1,
    addEventListener: (t, f) => win.addEventListener(t, f), removeEventListener: (t, f) => win.removeEventListener(t, f),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: (f) => realTimeout(() => { if (globalThis.document === doc) f(performance.now()); }, 4),
    cancelAnimationFrame: clearTimeout,
    // A page that is gone runs no more timers, as in a browser.
    setTimeout: (f, ms, ...a) => realTimeout(() => { if (globalThis.document === doc) f(...a); }, ms),
    ResizeObserver: class { observe() {} },
    Option: function Option(label, value, _, selected) { return Object.assign(new Element('option'), { own: label, typed: value, selected }); },
    Event: class { constructor(type, o = {}) { this.type = type; this.bubbles = !!o.bubbles; } },
    CustomEvent: class { constructor(type, o = {}) { this.type = type; this.detail = o.detail; } },
    location: { hash, pathname: `/${path}/`, search: '?debug', href: `https://hyphi.test/${path}/${hash}`, reload: () => { reloads++; }, assign: (u) => { globalThis.location.went = u; } },
    History: class { replaceState(state, _, url) { this.state = state; location.hash = url.startsWith('#') ? url : ''; } pushState(state) { this.state = state; this.steps = (this.steps ?? 0) + 1; } },
    localStorage: blocked ? { getItem: refuse, setItem: refuse } : { getItem: k => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, String(v)) },
    Worker: class {
      constructor(url) { this.url = String(url); workers.push(this); }
      postMessage(m) { jobs.push([this, m]); worker?.(this, m); }
      terminate() { this.ended = true; }
    },
    fetch: async (url, init) => {
      const at = url?.url ?? String(url);
      if (at.startsWith('file:')) return new Response(readFileSync(new URL(at)));
      if (at.startsWith('data:')) return realFetch.call(globalThis, url, init);
      if (at.startsWith('/api/')) { sent.push([at, init?.body && JSON.parse(init.body)]); return { ok: true, json: async () => ({ soldOut, filaments }) }; }
      return { ok: true, json: async () => (at === '/products/catalog.json' ? structuredClone(catalog) : readJson(at.slice(1))) };
    },
  });
  globalThis.history = Object.assign(new History(), { state: historyState });
  if (customizer) {
    const html = text(`${path}/index.html`);
    parse(html.slice(html.search(/<body/)).replace(/<\/?body[^>]*>/g, ''), doc.body);
  }
  else {
    // a product page, as far as shop.js looks at it
    parse('<nav></nav><main class="product"><div class="info"><div class="actions"><a class="btn-primary" data-signup="">Get updates</a></div></div></main>', doc.body);
    doc.body.querySelector('main').dataset.product = path.split('/').pop();
  }
  const page = {
    doc, win, disk, errors, sent, jobs, workers, $: (id) => doc.getElementById(id),
    get reloads() { return reloads; },
    get stage() { return globalThis.__stage; },
    cart: () => JSON.parse(disk.get('hyphi-cart-v1') ?? '[]'),
    saved: (slug) => JSON.parse(disk.get('hyphi-designs-v1') ?? '{}')[slug],
    /** The visitor changes a control. */
    set(id, value, ...types) {
      const el = doc.getElementById(id);
      if (typeof value === 'boolean') el.checked = value; else el.value = value;
      for (const type of types.length ? types : ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
    },
  };
  vm.runInThisContext(text('products/designs.js'));
  return page;
}
/** Run shop.js on the open page and wait until it is done with the catalog. */
export async function runShop() {
  vm.runInThisContext(text('products/shop.js'));
  await tick(5);
}
let visit = 0;
/** Open a customizer with its shop script, wait for the catalog, and fail on anything it throws. */
export async function openCustomizer(name, o = {}) {
  const page = await openPage(`customizer/${name}`, o);
  const error = console.error;
  console.error = (...a) => { const said = a.map(String).join(' '); if (!/WebGL/.test(said)) page.errors.push(said); };
  try {
    page.doc.body.append(new Element('nav'));
    await runShop();
    if (globalThis.showPrices) (await import(new URL('customizer/shared/stage.js', ROOT))).prices.shown = true;      // for the tests that check a price
    await import(new URL(`customizer/${name}/app.js?visit=${++visit}`, ROOT));
    await until(() => !/^Checking/.test(page.$('cart-reason').textContent), 'the catalog');
    await tick(5);
  } finally { console.error = error; }
  return page;
}
// each run of a worker file is a new worker: a file it builds on is loaded again too, as in a browser
registerHooks({ resolve(specifier, context, next) {
  const found = next(specifier, context), run = /smart-sprout\/worker\.js(\?worker=\d+)$/.exec(context.parentURL ?? '');
  return run && found.url.endsWith('web/worker.js') ? { ...found, url: found.url + run[1] } : found;
} });
/** Run a worker file in this process: returns a function from a message to its answers. */
export async function runWorker(path) {
  const out = [], self = { postMessage: (m) => out.push(structuredClone(m)) }, net = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const at = url?.url ?? String(url);
    return at.startsWith('file:') ? new Response(readFileSync(new URL(at))) : net(url, init);
  };
  globalThis.self = self;
  await import(new URL(`${path}?worker=${++visit}`, ROOT));
  return async (message) => { out.length = 0; globalThis.self = self; await self.onmessage({ data: message }); return out.slice(); };
}
