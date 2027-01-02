// Work across orders: what to print together, what to do by hand together, what
// to pack and label together, and in which order. No database in here: the shop
// (lib/work.mjs) and the sample page give the same facts, and admin/work.js draws it.
import { PLATES, COLORS, PRODUCTS } from './recipes.mjs';
import { maxOnPlate, plateKey, shareOf } from './plan.mjs';

const own = (o, k) => (k != null && Object.hasOwn(o, k) ? o[k] : undefined);
const sum = (list, f) => list.reduce((n, x) => n + (f(x) ?? 0), 0);
const uniq = (list) => [...new Set(list)];
const groupBy = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.set(k, [...(m.get(k) ?? []), x]); } return m; };
const ordersOf = (list) => uniq(list.map(x => x.order_id).filter(x => x != null)).sort((a, b) => a - b);
const oldest = (g) => g.orders[0] ?? 0;   // a test print has no order: it goes first

/** The choice a recipe assumes when an order has none: the option came later. */
const standard = (slug, key) => own(PRODUCTS, slug)?.parts.flatMap(p => [p.file, p.color, p.plate]).find(r => r?.from === key && r.otherwise)?.otherwise;

export const allSteps = () => Object.values(PRODUCTS).flatMap(p => p.steps ?? []);
export const colorName = (j) => [j.color, j.accent].map(c => own(COLORS, c)?.name).filter(Boolean).map((n, i) => (i ? n.toLowerCase() : n)).join(' and ');

/* ── Print ── */
/** One plate: jobs that share it already, or could. */
function plate(jobs, together) {
  const first = jobs[0], real = jobs.every(j => j.sliced) && (jobs.length === 1 || together);
  const seconds = real ? first.sliced.plate?.seconds ?? sum(jobs, j => j.seconds) : sum(jobs, j => shareOf(j, jobs.length).seconds);
  const grams = real ? first.sliced.plate?.grams ?? sum(jobs, j => j.grams) : sum(jobs, j => shareOf(j, jobs.length).grams);
  return { jobs, together, run: first.run ?? null, exact: real, seconds, grams };
}
function platesOf(jobs) {
  const runs = [...groupBy(jobs.filter(j => j.run != null), j => j.run).values()].map(l => plate(l, true));
  const loose = jobs.filter(j => j.run == null), max = loose.length ? maxOnPlate(loose[0]) : 1;
  for (let i = 0; i < loose.length; i += max) runs.push(plate(loose.slice(i, i + max), false));
  return runs;
}

/**
 * Prints that need the same plate and the same filament, in the order with the
 * fewest changes: stay on one plate surface, use the rolls that are loaded
 * first, and start with the surface the oldest order needs.
 */
export function printBatches(jobs, filaments) {
  const loaded = new Set(filaments.filter(f => f.slot != null && f.grams_left > 0).map(f => f.color));
  const open = jobs.filter(j => j.part !== 'none' && ['queued', 'slicing', 'ready', 'held'].includes(j.state));
  const groups = [...groupBy(open, j => plateKey(j) ?? [j.product_slug, j.part, j.plate, j.color, j.accent ?? ''].join('|'))].map(([key, list]) => {
    const now = list.filter(j => j.state !== 'held'), later = list.filter(j => j.state === 'held');
    const plates = platesOf(now.length ? now : later), counted = now.length ? now : later;
    const load = uniq([list[0].color, list[0].accent].filter(Boolean)).filter(c => filaments.length && !loaded.has(c));
    return {
      id: `print-${key}`, title: list[0].title, product: list[0].product, color: list[0].color, accent: list[0].accent, plate: list[0].plate, max: maxOnPlate(list[0]),
      now, later, blocked: !now.length, holds: uniq(later.map(j => j.hold)), plates, orders: ordersOf(list), load,
      seconds: sum(plates, p => p.seconds), grams: sum(plates, p => p.grams), exact: plates.every(p => p.exact),
      // What sharing plates saves against one piece at a time.
      saves: { seconds: Math.max(0, sum(counted, j => shareOf(j, 1).seconds) - sum(plates, p => p.seconds)), plates: counted.length - plates.length },
    };
  });
  const surface = new Map();
  for (const g of groups) if (!g.blocked) surface.set(g.plate, Math.min(surface.get(g.plate) ?? Infinity, oldest(g)));
  groups.sort((a, b) => a.blocked - b.blocked || (surface.get(a.plate) ?? 0) - (surface.get(b.plate) ?? 0) || a.plate.localeCompare(b.plate)
    || a.load.length - b.load.length || b.now.length - a.now.length || oldest(a) - oldest(b));
  let on = null;
  for (const g of groups) { g.change = g.blocked || g.plate === on ? null : g.plate; if (!g.blocked) on = g.plate; }
  return groups;
}

/* ── By hand ── */
/**
 * items: paid order lines [{ id, order_id, slug, name, quantity, choices }]
 * printed: finished prints [{ item, piece, part }], done: finished steps [{ item, piece, step }], times: { step: minutes }
 */
export function handBatches({ items, printed, done, times }) {
  const has = new Set([...printed.map(p => `${p.item}/${p.piece}/${p.part}`), ...done.map(d => `${d.item}/${d.piece}/${d.step}`)]);
  const out = [];
  for (const [slug, lines] of groupBy(items, i => i.slug)) {
    for (const step of own(PRODUCTS, slug)?.steps ?? []) {
      const pieces = lines.flatMap(i => Array.from({ length: i.quantity }, (_, n) => ({ item: i.id, order_id: i.order_id, piece: n + 1, of: i.quantity, choices: i.choices })))
        .filter(p => !has.has(`${p.item}/${p.piece}/${step.id}`))
        .map(p => ({ ...p, waits: step.needs.filter(n => !has.has(`${p.item}/${p.piece}/${n}`)) }));
      const value = (p, k) => p.choices[k] ?? standard(slug, k) ?? null;
      for (const [kind, list] of groupBy(pieces, p => step.by.map(k => value(p, k) ?? '').join('|'))) {
        const now = list.filter(p => !p.waits.length), minutes = times[step.id] ?? null;
        out.push({ id: `${step.id}-${kind}`, step: step.id, title: step.name, short: step.short, slug, product: lines[0].name, by: step.by.map(k => [k, value(list[0], k)]), also: step.also ?? [],
          now, later: list.filter(p => p.waits.length), minutes, orders: ordersOf(list), seconds: minutes == null ? null : minutes * 60 * now.length });
      }
    }
  }
  return out.sort((a, b) => !!b.now.length - !!a.now.length);   // what can be done now comes first; the steps stay in order
}

/* ── Pack and ship ── */
export function shipBatches({ items, done, orders }) {
  const has = new Set(done.map(d => `${d.item}/${d.piece}/${d.step}`));
  const finished = (i) => { const steps = own(PRODUCTS, i.slug)?.steps; return steps ? Array.from({ length: i.quantity }, (_, n) => steps.every(s => has.has(`${i.id}/${n + 1}/${s.id}`))).every(Boolean) : null; };
  const lines = groupBy(items, i => i.order_id), sorted = { pack: [], check: [], label: [], ship: [] };
  for (const o of orders) {
    if (o.status === 'fulfilled') sorted[o.label_url || o.tracking_number ? 'ship' : 'label'].push(o);
    else if (o.status === 'paid' && !o.waiting) {
      const states = (lines.get(o.id) ?? []).map(finished);
      if (states.length && !states.includes(false)) sorted[states.includes(null) ? 'check' : 'pack'].push(o);
    }
  }
  const TITLES = { pack: 'Pack', check: 'Check by hand, then pack', label: 'Buy and print the label', ship: 'Hand over and mark as shipped' };
  return ['ship', 'label', 'pack', 'check'].flatMap(k => [...groupBy(sorted[k], o => o.shipping_service ?? '')].map(([service, list]) => ({
    id: `${k}-${service}`, kind: k, title: TITLES[k], service: service || null, list, orders: list.map(o => o.id).sort((a, b) => a - b) })));
}

/* ── What to do next ── */
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/**
 * The order to work in: keep the printer busy, because it works without you.
 * Send what is finished. Then the hand work, first steps first, so that each step is done once for all.
 * Returns [{ row, text, why }]. `row` is the id of the batch it comes from.
 */
export function nextUp({ print, hand, ship, jobs, kindOf = () => '' }) {
  const out = [], busy = jobs.filter(j => j.state === 'printing'), first = print.find(g => !g.blocked);
  const onIt = groupBy(busy, j => j.run ?? j.id).size;
  if (first && !onIt) {
    const p = first.plates[0], n = p.jobs.length;
    const prep = [`${PLATES[first.plate].name}`, first.load.length ? `load ${first.load.map(c => COLORS[c].name.toLowerCase()).join(' and ')}` : null].filter(Boolean).join(', ');
    out.push({ row: first.id, text: `Print ${n > 1 ? `${n} × ${first.title.toLowerCase()} on one plate` : first.title.toLowerCase()}, ${colorName(first).toLowerCase()}`, why: `${prep}. The printer works while you do the rest.`, seconds: p.seconds, exact: p.exact });
  }
  for (const s of ship.filter(x => x.kind !== 'check')) out.push({ row: s.id, text: `${s.title}: ${plural(s.list.length, 'order')}`, why: s.kind === 'pack' ? 'These are finished.' : 'These are packed.' });
  for (const h of hand.filter(x => x.now.length)) out.push({ row: h.id, text: `${h.title}: ${plural(h.now.length, 'piece')}`, why: [kindOf(h), ordersOf(h.now).length > 1 ? `from ${ordersOf(h.now).length} orders` : null].filter(Boolean).join(', ') || null, seconds: h.seconds, hand: true });
  if (onIt && first) out.push({ row: first.id, text: `When the printer is free: ${first.title.toLowerCase()}, ${colorName(first).toLowerCase()}`, why: first.change ? `Needs the ${PLATES[first.plate].name.toLowerCase()}.` : null, seconds: first.plates[0].seconds, exact: first.plates[0].exact });
  return out;
}

/** Everything the Work tab shows, from the facts of GET /api/admin/work. kindOf(batch): what sets a batch of hand work apart, in words. */
export function planWork({ jobs, filaments, items, printed, done, times, orders }, kindOf) {
  const print = printBatches(jobs, filaments), hand = handBatches({ items, printed, done, times }), ship = shipBatches({ items, done, orders });
  return { print, hand, ship, steps: allSteps(), next: nextUp({ print, hand, ship, jobs, kindOf }) };
}
