// Made-up print queue for /admin/?sample. It runs the shop's own rules
// (print/plan.mjs) on the sample orders, in this tab only. No PC helper is
// connected, so nothing gets sliced; one file is shown as sliced already.
import { ACTIONS, allowed, jobsFor, labels, printFiles, settleHolds, testJob } from '../print/plan.mjs';

const iso = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60000).toISOString();

export default function samplePrint(orders) {
  const jobs = [], approved = new Map();
  let ids = 0, rolls = 0;
  const parts = printFiles();
  approved.set(parts[0].files[0].sha256, iso(3000));   // the flower sheet; the case still waits for its fit test
  const filaments = [
    { color: 'white', name: 'Inland White', material: 'PLA', grams_left: 830, slot: 2 },
    { color: 'red', name: 'Inland True Red', material: 'PLA', grams_left: 2, slot: 3 },
  ].map(f => ({ id: ++rolls, ...f }));
  const add = (j, more = {}) => {
    const row = { id: ++ids, order_item_id: null, order_id: null, piece: 1, quantity: 1, product: null, state: 'queued', hold: null, priority: 0,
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
        for (let piece = 1; piece <= i.qty; piece++) for (const j of jobsFor({ slug: i.slug, name: i.name, choices: i.settings })) add(j, { order_item_id: line, order_id: o.id, piece, quantity: i.qty, product: i.name });
      });
    }
    for (const c of settleHolds(jobs, { approved, filaments })) Object.assign(jobs.find(j => j.id === c.id), { state: c.state, hold: c.hold });
  }
  sync();
  const white = jobs.find(j => j.part === 'flower' && j.color === 'white');
  if (white) Object.assign(white, { state: 'ready', hold: null, sliced: { layers: 2, slicer: 'BambuStudio 02.09.02.62', warnings: [] } });

  function run(name, body) {
    const [, id, action] = name.match(/^print\/jobs\/(\d+)\/(\w+)$/) ?? [];
    if (id) {
      const j = jobs.find(x => x.id === Number(id));
      if (!j || !allowed(j, action)) throw new Error('This print has moved on. The list is up to date now.');
      const a = ACTIONS[action], to = a.to(j);
      if (a.uses) { const r = filaments.filter(f => f.color === j.color).sort((x, y) => (y.slot != null) - (x.slot != null))[0]; if (r) r.grams_left = Math.max(0, r.grams_left - j.grams); }
      Object.assign(j, { state: to, hold: to !== 'held' ? null : action === 'hold' ? 'manual' : j.hold, error: action === 'fail' ? body.reason || null : ['hold', 'first'].includes(action) ? j.error : null });
      if (action === 'fail') j.print_tries++;
      if (action === 'first') j.priority = top();
      if (a.drop) j.sliced = null;
      if (['done', 'failed', 'cancelled'].includes(to)) j.finished_at = iso();
      return {};
    }
    if (name === 'print/test') return add(testJob(body.slug, body.part, body.whole), { priority: top() });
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

  const answer = (name, body) => {
    if (name !== 'print') return run(name, body);
    sync();
    return {
      jobs: [...jobs].sort((a, b) => b.priority - a.priority || a.id - b.id).map(({ spec, ...j }) => j),
      parts: parts.map(p => ({ ...p, files: p.files.map(f => ({ ...f, approved: approved.get(f.sha256) ?? null })) })),
      filaments: filaments.map(f => ({ ...f })), helper: null, labels: labels(),
    };
  };
  answer.count = () => jobs.filter(j => ['ready', 'failed'].includes(j.state)).length;
  return answer;
}
