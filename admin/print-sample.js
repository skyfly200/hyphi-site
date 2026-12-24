// Made-up print queue for /admin/?sample. It runs the shop's own rules
// (print/plan.mjs) on the sample orders, in this tab only. No PC helper is
// connected, so nothing gets sliced; two plates are shown as sliced already.
// The Work tab (print/batch.mjs) gets its facts from here too.
import { combine, filamentOf, jobsFor, labels, moves, printFiles, settleHolds, split, testJob, tidyRuns } from '../print/plan.mjs';

const iso = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60000).toISOString();

export default function samplePrint(orders) {
  const jobs = [], approved = new Map();
  let ids = 0, rolls = 0;
  const parts = printFiles();
  for (const p of parts) approved.set(p.files[0].sha256, iso(3000));   // as if both had passed their test print
  const filaments = [
    { color: 'gray', name: 'Sample gray', material: 'PLA', grams_left: 650, slot: 1 },
    { color: 'white', name: 'Sample white', material: 'PLA', grams_left: 830, slot: 2 },
    { color: 'red', name: 'Sample red', material: 'PLA', grams_left: 2, slot: 3 },
    { color: 'black', name: 'Sample black', material: 'PLA', grams_left: 900, slot: null },
    { color: 'purple', name: 'Sample light purple', material: 'PLA', grams_left: 400, slot: null },
  ].map(f => ({ id: ++rolls, ...f }));
  const add = (j, more = {}) => {
    const row = { id: ++ids, order_item_id: null, order_id: null, piece: 1, quantity: 1, product: null, state: 'queued', hold: null, priority: 0, run: null, product_slug: null,
      print_tries: 0, slice_tries: 0, sliced: null, error: null, started_at: null, finished_at: null, created_at: iso(), ...j, file: j.spec.file?.name ?? null, ...more };
    jobs.push(row);
    return row;
  };
  const top = () => Math.max(0, ...jobs.map(j => j.priority)) + 1;

  function sync() {
    for (const o of [...orders].reverse()) {
      if (o.status !== 'paid') { for (const j of jobs) if (j.order_id === o.id && ['held', 'queued', 'ready', 'failed'].includes(j.state)) Object.assign(j, { state: 'cancelled', hold: null, finished_at: iso() }); continue; }
      if (o.waiting) continue;
      o.items.forEach((i, n) => {
        const line = o.id * 100 + n;
        if (jobs.some(j => j.order_item_id === line)) return;
        for (let piece = 1; piece <= i.qty; piece++) for (const j of jobsFor({ slug: i.slug, name: i.name, choices: i.settings })) add(j, { order_item_id: line, order_id: o.id, piece, quantity: i.qty, product: i.name, product_slug: i.slug });
      });
    }
    save(settleHolds(jobs, { approved, filaments }));
    save(tidyRuns(jobs));
  }
  function save(changes) { for (const c of changes) Object.assign(jobs.find(j => j.id === c.id), c); }
  sync();
  // Two older orders are further along: one is printed, one only needs its box.
  const done = [], times = {}, steps = ['stem-fold', 'stem-solder', 'stem-shrink', 'stem-case'];
  for (const j of jobs) if ([5, 6].includes(j.order_id)) Object.assign(j, { state: 'done', hold: null, finished_at: iso(600) });
  for (const step of steps) done.push({ item: 500, piece: 1, step });
  const white = jobs.find(j => j.part === 'flower' && j.color === 'white' && j.state === 'queued');
  if (white) Object.assign(white, { state: 'ready', hold: null, sliced: { layers: 2, slicer: 'BambuStudio 02.09.02.62', warnings: [] } });
  // And one plate with two cases is sliced.
  const pair = jobs.filter(j => j.part === 'case' && j.color === 'white' && !j.accent && j.state === 'queued').slice(0, 2);
  if (pair.length === 2) {
    save(combine(jobs, pair.map(j => j.id)));
    for (const j of pair) Object.assign(j, { state: 'ready', hold: null, sliced: { layers: 41, slicer: 'BambuStudio 02.09.02.62', warnings: [], plate: { seconds: 1804, grams: 10.5 } } });
  }

  function run(name, body) {
    const [, id, action] = name.match(/^print\/jobs\/(\d+)\/(\w+)$/) ?? [];
    if (id) {
      const list = moves(jobs, Number(id), action, body);
      if (!list) throw new Error('This print has moved on. The list is up to date now.');
      const first = action === 'first' ? top() : null;
      for (const m of list) {
        const j = m.job;
        if (m.uses) for (const f of filamentOf(j)) { const r = filaments.filter(x => x.color === f.color).sort((x, y) => (y.slot != null) - (x.slot != null))[0]; if (r) r.grams_left = Math.max(0, r.grams_left - f.grams); }
        Object.assign(j, { state: m.to, hold: m.hold, error: m.failed ? body.reason || null : ['hold', 'first'].includes(action) ? j.error : null });
        if (m.failed) j.print_tries++;
        if (first) j.priority = first;
        if (m.drop) j.sliced = null;
        if (m.leave) j.run = null;
        if (['done', 'failed', 'cancelled'].includes(m.to)) j.finished_at = iso();
      }
      return {};
    }
    if (name === 'print/plate') { save(body.run != null ? split(jobs, body.run) : combine(jobs, body.ids)); return {}; }
    if (name === 'print/test') return add(testJob(body.slug, body.part, body.whole), { priority: top(), product_slug: body.slug });
    if (name === 'print/files') { if (body.approved) approved.set(body.sha256, iso()); else approved.delete(body.sha256); return {}; }
    if (name === 'print/key') return { key: 'hph_sample-only-this-opens-nothing' };
    if (name === 'print/filaments') {
      const at = filaments.findIndex(f => f.id === body.id);
      if (body.remove) { filaments.splice(at, 1); return {}; }
      const grams = Number(body.grams), slot = body.slot ? Number(body.slot) : null;
      if (body.grams === '' || !(grams >= 0 && grams <= 10000)) throw new Error('Grams left must be from 0 to 10000');
      for (const f of filaments) if (slot && f.slot === slot) f.slot = null;
      const roll = { id: body.id ?? ++rolls, color: body.color, name: body.name || labels().colors[body.color].name, material: body.material, grams_left: grams, slot };
      if (at < 0) filaments.push(roll); else filaments[at] = roll;
      return {};
    }
    throw new Error('The sample does not have that.');
  }

  /** The Work tab: the same facts as lib/work.mjs, from the sample orders. */
  function work(name, body) {
    if (name === 'work/times') { if (body.minutes === '' || body.minutes == null) delete times[body.step]; else times[body.step] = Number(body.minutes); return {}; }
    if (name === 'work/steps') {
      for (const p of body.pieces) {
        const at = done.findIndex(d => d.item === p.item && d.piece === p.piece && d.step === body.step);
        if (body.done === false) { if (at >= 0) done.splice(at, 1); } else if (at < 0) done.push({ ...p, step: body.step });
      }
      return {};
    }
    const { jobs: queue, filaments: rolls, labels: names } = answer('print'), open = orders.filter(o => o.status === 'paid' && !o.waiting);
    return {
      jobs: queue, filaments: rolls, labels: names, done: done.map(d => ({ ...d })), times: { ...times },
      items: [...open].reverse().flatMap(o => o.items.map((i, n) => ({ id: o.id * 100 + n, order_id: o.id, slug: i.slug, name: i.name, quantity: i.qty, choices: i.settings }))),
      printed: jobs.filter(j => j.state === 'done' && j.order_item_id != null).map(j => ({ item: j.order_item_id, piece: j.piece, part: j.part })),
      orders: [...[...open].reverse(), ...orders.filter(o => o.status === 'fulfilled')],
    };
  }

  const answer = (name, body) => {
    if (name.startsWith('work')) return work(name, body);
    if (name !== 'print') return run(name, body);
    sync();
    return {
      jobs: [...jobs].sort((a, b) => b.priority - a.priority || a.id - b.id).map(({ spec, ...j }) => j),
      parts: parts.map(p => ({ ...p, files: p.files.map(f => ({ ...f, approved: approved.get(f.sha256) ?? null })) })),
      filaments: filaments.map(f => ({ ...f })), helper: null, labels: labels(),
    };
  };
  answer.count = () => new Set(jobs.filter(j => ['ready', 'failed'].includes(j.state)).map(j => j.run ?? j.id)).size;
  return answer;
}
