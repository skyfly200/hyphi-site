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

/** One plate to print, with everything the slicer needs. */
function job(part, choices, test = null) {
  const file = test?.file ?? pick(part.file, choices), plate = pick(part.plate, choices), color = pick(part.color, choices);
  const material = part.material, printer = part.printer ?? PRINTER, machine = PRINTERS[printer];
  if (!file || !own(PLATES, plate) || !own(COLORS, color)) return null;
  const estimate = test?.estimate ?? part.estimate;
  return {
    part: test ? `${part.id}-test` : part.id, title: test?.name ?? part.name, printer, color, material, plate, ...estimate,
    spec: {
      file, machine: machine.machine, modelId: machine.modelId, nozzle: machine.nozzle, bed: machine.bed,
      bedType: PLATES[plate].bedType, process: part.process, settings: part.settings, material,
      filament: MATERIALS[material].filament, hex: COLORS[color].hex, arrange: part.arrange,
    },
  };
}

const unknown = (name) => ({ part: 'none', title: name, printer: PRINTER, color: null, material: null, plate: null, seconds: null, grams: null, spec: {} });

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
    seconds: p.estimate.seconds, grams: p.estimate.grams,
    files: p.file.from
      ? Object.entries(p.file.values).map(([id, f]) => ({ id, ...f, usual: id === p.file.otherwise })).sort((a, b) => b.usual - a.usual)
      : [{ id: 'only', ...p.file, usual: true }],
  })));
}

/** Same JSON whatever the key order, to see if a recipe changed. */
export const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join()}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join()}}` : JSON.stringify(v));

export const byTurn = (a, b) => b.priority - a.priority || a.id - b.id;
const OPEN = ['printing', 'ready', 'slicing', 'queued', 'held'];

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
    const roll = rolls.filter(r => r.color === j.color && r.material === j.material && r.grams_left >= j.grams)
      .sort((a, b) => (b.slot != null) - (a.slot != null) || a.grams_left - b.grams_left)[0];
    if (roll) roll.grams_left -= j.grams;
    return !!roll;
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

/** Names for the page. */
export const labels = () => ({
  printers: Object.fromEntries(Object.entries(PRINTERS).map(([k, p]) => [k, { name: p.name, on: p.on }])),
  plates: Object.fromEntries(Object.entries(PLATES).map(([k, p]) => [k, p.name])),
  colors: Object.fromEntries(Object.entries(COLORS).map(([k, c]) => [k, { name: c.name, hex: c.hex }])),
  materials: Object.keys(MATERIALS),
});
