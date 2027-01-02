// The rules of the print queue, with no database in them: which prints an order
// needs, why a job waits, and what each button may do. The shop (lib/print.mjs)
// and the sample page (admin/print-sample.js) both run on this file.
import { PRINTERS, PRINTER, PLATES, MATERIALS, COLORS, PRODUCTS } from './recipes.mjs';

const own = (o, k) => (k != null && Object.hasOwn(o, k) ? o[k] : undefined);

/** A recipe rule and the customer's choices -> a value. Undefined when the choice is one we don't make. */
function pick(rule, choices) {
  if (!rule?.from) return rule;
  const choice = choices[rule.from] ?? rule.otherwise;
  return rule.values ? own(rule.values, choice) : choice;
}

const share = (seconds, grams, accentGrams) => ({ seconds, grams, accent_grams: accentGrams ?? null });
const one = (part, accent) => { const e = part.estimate[accent ? 1 : 0]; return share(e.seconds, e.grams, e.accentGrams); };

/** One plate to print, with everything the slicer needs. */
function job(part, choices, test = null) {
  const file = test?.file ?? pick(part.file, choices), plate = pick(part.plate, choices), color = pick(part.color, choices);
  const material = part.material, printer = part.printer ?? PRINTER, machine = PRINTERS[printer];
  const accent = test ? null : pick(part.accent ?? null, choices);
  if (!file || !own(PLATES, plate) || !own(COLORS, color) || (accent !== null && !own(COLORS, accent))) return null;
  return {
    part: test ? `${part.id}-test` : part.id, title: test?.name ?? part.name, printer, color, accent, material, plate, ...one(test ?? part, accent),
    spec: {
      file, machine: machine.machine, modelId: machine.modelId, nozzle: machine.nozzle, bed: machine.bed,
      bedType: PLATES[plate].bedType, process: part.process, settings: part.settings, material,
      filament: MATERIALS[material].filament, hex: COLORS[color].hex, arrange: part.arrange,
      ...(accent && { accent: { hex: COLORS[accent].hex, parts: part.accentParts } }),
    },
  };
}

const unknown = (name) => ({ part: 'none', title: name, printer: PRINTER, color: null, accent: null, material: null, plate: null, seconds: null, grams: null, accent_grams: null, spec: {} });

/** Every print for one piece of an order line. A product or choice with no print file gives one job that waits. */
export function jobsFor({ slug, name, choices = {} }) {
  const jobs = own(PRODUCTS, slug)?.parts.map(p => job(p, choices)) ?? [null];
  return jobs.includes(null) ? [unknown(name)] : jobs;
}

/** A print to try a part before it is sold: its fit test if it has one, else the part. */
export function testJob(slug, partId, whole = false) {
  const part = own(PRODUCTS, slug)?.parts.find(p => p.id === partId);
  if (!part) return null;
  const first = part.color.from ? { [part.color.from]: 'white' } : {};
  return job(part, first, whole ? null : part.test ?? null);
}

/** Every design file orders can use, the usual one of each part first. */
export function printFiles() {
  return Object.entries(PRODUCTS).flatMap(([slug, { parts }]) => parts.map(p => ({
    slug, part: p.id, name: p.name, about: p.about ?? null, ask: p.ask ?? null, test: p.test?.name ?? null,
    seconds: p.estimate[0].seconds, grams: p.estimate[0].grams,
    files: p.file.from
      ? Object.entries(p.file.values).map(([id, f]) => ({ id, ...f, usual: id === p.file.otherwise })).sort((a, b) => b.usual - a.usual)
      : [{ id: 'only', ...p.file, usual: true }],
  })));
}

/** Same JSON whatever the key order, to see if a recipe changed. */
export const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join()}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join()}}` : JSON.stringify(v));

/** The filament a job uses, per color. */
export const filamentOf = (j) => (!j.grams ? [] : j.accent
  ? [{ color: j.color, grams: j.grams - (j.accent_grams ?? 0) }, { color: j.accent, grams: j.accent_grams ?? 0 }] : [{ color: j.color, grams: j.grams }]);

export const byTurn = (a, b) => b.priority - a.priority || a.id - b.id;
const OPEN = ['printing', 'ready', 'slicing', 'queued', 'held'];

/* ── Several pieces on one plate ──
 * Jobs that share a plate have the same `run`: the id of the first of them. They
 * are sliced as one file, printed at once, and each carries its share of the time. */
const partOf = (j) => own(PRODUCTS, j.product_slug)?.parts.find(p => p.id === j.part);
/** Jobs with the same key can share a plate. Null: this one prints alone. */
export const plateKey = (j) => (partOf(j)?.together ? [j.product_slug, j.part, j.printer, j.plate, j.material, j.color, j.accent ?? ''].join('|') : null);
export const maxOnPlate = (j) => partOf(j)?.together?.[j.accent ? 1 : 0].max ?? 1;

/** What one job takes when `n` of them share a plate. */
export function shareOf(j, n) {
  const part = partOf(j), t = part?.together?.[j.accent ? 1 : 0];
  if (n < 2 || !t) return part ? one(part, j.accent) : share(j.seconds, j.grams, j.accent_grams);
  const per = (k) => (t.each[k] == null ? null : Math.round((t.start[k] / n + t.each[k]) * 100) / 100);
  return share(Math.round(per('seconds')), per('grams'), per('accentGrams'));
}

const alone = (j, more) => ({ id: j.id, run: null, sliced: null, ...shareOf(j, 1), ...more });
const onPlate = (list) => { const run = Math.min(...list.map(j => j.id)); return list.map(j => ({ id: j.id, run, sliced: null, state: 'queued', ...shareOf(j, list.length) })); };

/** Put these jobs on one plate. Returns the new values per job. Throws when they don't fit together. */
export function combine(jobs, ids) {
  const list = jobs.filter(j => ids.includes(j.id));
  if (list.length < 2 || list.length !== new Set(ids).size) throw new Error('Pick at least two prints that are still on the list.');
  if (list.some(j => !['queued', 'ready'].includes(j.state))) throw new Error('Some of these prints have moved on. The list is up to date now.');
  const key = plateKey(list[0]);
  if (!key || list.some(j => plateKey(j) !== key)) throw new Error('Only the same part in the same colors can share a plate.');
  if (list.length > maxOnPlate(list[0])) throw new Error(`${maxOnPlate(list[0])} fit on one plate.`);
  const left = jobs.filter(j => j.run != null && !ids.includes(j.id) && list.some(x => x.run === j.run));
  return [...onPlate(list), ...left.map(j => ({ ...alone(j), state: 'queued' }))];
}
export const split = (jobs, run) => jobs.filter(j => j.run === run && ['queued', 'ready'].includes(j.state)).map(j => ({ ...alone(j), state: 'queued' }));

/** A plate loses a piece (refund, hold, short roll): that one is on its own again, the rest is sliced again. */
export function tidyRuns(jobs) {
  const runs = new Map(), changes = [];
  for (const j of jobs) if (j.run != null) runs.set(j.run, [...(runs.get(j.run) ?? []), j]);
  for (const [run, list] of runs) {
    const same = list.every(j => j.state === list[0].state && ['queued', 'slicing', 'ready', 'printing'].includes(j.state));
    if (same && list.length > 1 && list.some(j => j.id === run) && list.every(j => plateKey(j) === plateKey(list[0]))) continue;
    if (list.some(j => j.state === 'printing')) continue;   // it is on the printer: leave it
    const open = list.filter(j => ['queued', 'slicing', 'ready'].includes(j.state)), stay = open.filter(j => plateKey(j) === plateKey(open[0]));
    changes.push(...list.filter(j => !stay.includes(j)).map(j => alone(j, open.includes(j) ? { state: 'queued' } : {})));
    changes.push(...(stay.length > 1 ? onPlate(stay) : stay.map(j => ({ ...alone(j), state: 'queued' }))));
  }
  return changes;
}

/**
 * Why each job must wait, or null. Returns [{ id, state, hold }] for the jobs
 * that have to change. `approved` is a Set of sha256. Filament is handed out in
 * queue order, so a roll that is too short stops the last jobs, not the first.
 * With no rolls written down, filament is not checked.
 */
export function settleHolds(jobs, { approved, filaments }) {
  const rolls = filaments.map(f => ({ ...f })), changes = [];
  const take = (j) => {
    if (!filaments.length || !j.grams) return true;
    const found = filamentOf(j).map(({ color, grams }) => ({ grams, roll: rolls.filter(r => r.color === color && r.material === j.material && r.grams_left >= grams)
      .sort((a, b) => (b.slot != null) - (a.slot != null) || a.grams_left - b.grams_left)[0] }));
    if (found.some(f => !f.roll)) return false;
    for (const f of found) f.roll.grams_left -= f.grams;
    return true;
  };
  const turn = jobs.filter(j => OPEN.includes(j.state)).sort((a, b) => OPEN.indexOf(a.state) - OPEN.indexOf(b.state) || byTurn(a, b));
  // Work in hand has its filament first; then waiting and held jobs together, by turn.
  const inHand = turn.filter(j => ['printing', 'ready', 'slicing'].includes(j.state));
  for (const j of inHand) take(j);
  for (const j of turn.filter(x => !inHand.includes(x)).sort(byTurn)) {
    if (j.hold === 'manual') continue;
    const hold = j.part === 'none' ? 'no-file' : !PRINTERS[j.printer]?.on ? 'printer'
      : j.order_item_id != null && !approved.has(j.spec.file.sha256) ? 'test' : !take(j) ? 'filament' : null;
    const state = hold ? 'held' : j.sliced ? 'ready' : 'queued';
    if (hold !== j.hold || state !== j.state) changes.push({ id: j.id, state, hold });
  }
  return changes;
}

/**
 * What a person can do to a job. `to` may depend on whether the file is sliced.
 * `uses` marks the moments that use up filament: a print that went wrong did too.
 */
const sliced = (j) => (j.sliced ? 'ready' : 'queued');
export const ACTIONS = {
  hold: { from: ['queued', 'ready', 'failed'], to: () => 'held' },
  release: { from: ['held'], when: (j) => j.hold === 'manual', to: sliced },
  start: { from: ['ready'], to: () => 'printing' },
  done: { from: ['ready', 'printing'], to: () => 'done', uses: true },
  fail: { from: ['printing'], to: () => 'failed', uses: true },
  again: { from: ['failed', 'done', 'cancelled'], when: (j) => j.part !== 'none', to: sliced },
  reslice: { from: ['ready', 'failed'], to: () => 'queued', drop: true },
  cancel: { from: ['held', 'queued', 'slicing', 'ready', 'failed'], to: () => 'cancelled' },
  first: { from: ['held', 'queued', 'ready'], to: (j) => j.state },
};
export const allowed = (j, action) => {
  const a = own(ACTIONS, action);
  return !!a && a.from.includes(j.state) && (a.when?.(j) ?? true);
};

/**
 * A button on a job, for every job it moves: one, or all that share its plate.
 * Returns [{ id, from, to, hold, uses, drop, leave, failed }]. `pieces` are the ids
 * that went wrong on a shared plate; the others came out fine.
 */
export function moves(jobs, id, action, { pieces } = {}) {
  const j = jobs.find(x => x.id === id);
  if (!j || !allowed(j, action)) return null;
  const a = ACTIONS[action];
  const step = (x, act = a, name = action) => {
    const to = act.to(x);
    return { id: x.id, from: x.state, to, hold: to !== 'held' ? null : name === 'hold' ? 'manual' : x.hold, uses: !!act.uses, drop: !!act.drop, leave: false, failed: name === 'fail', job: x };
  };
  if (j.run == null) return [step(j)];
  if (['hold', 'cancel'].includes(action)) return [{ ...step(j), drop: true, leave: true }];
  const plate = jobs.filter(x => x.run === j.run), bad = Array.isArray(pieces) && pieces.length ? plate.filter(x => pieces.includes(x.id)) : plate;
  // A finished plate comes apart. Its file held all the pieces, so a second try is sliced again.
  const apart = ['done', 'failed'].includes(a.to(j));
  return plate.map(x => ({ ...(action === 'fail' && !bad.includes(x) ? step(x, ACTIONS.done, 'done') : step(x)), ...(apart && { drop: true, leave: true }) }));
}

/** Names for the page. */
export const labels = () => ({
  printers: Object.fromEntries(Object.entries(PRINTERS).map(([k, p]) => [k, { name: p.name, on: p.on }])),
  plates: Object.fromEntries(Object.entries(PLATES).map(([k, p]) => [k, p.name])),
  colors: Object.fromEntries(Object.entries(COLORS).map(([k, c]) => [k, { name: c.name, hex: c.hex }])),
  materials: Object.keys(MATERIALS),
});
