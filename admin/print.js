/* The Print tab of the shop admin: what to print, on which plate, in what order.
 * Rules live in print/plan.mjs. admin.js passes in its helpers and the shared table (list.js). */
import { filamentOf } from '../print/plan.mjs';
import making, { grams, sum, time } from './making.js';

export default function printTab({ h, api, action, show, when, ref, plural, empty, list, SAMPLE }) {
  const { filament, fact } = making({ h });
  let view = 'queue';
  const VIEWS = [['queue', 'To print'], ['done', 'Done'], ['files', 'Print files'], ['filament', 'Filament'], ['helper', 'PC helper']];
  const STATE = { held: 'Waiting', queued: 'To slice', slicing: 'Slicing', ready: 'Ready', printing: 'Printing', done: 'Printed', failed: 'Failed', cancelled: 'Cancelled' };

  function why(j, q) {
    const color = [j.color, j.accent].map(c => q.labels.colors[c]?.name).filter(Boolean).join(' or ');
    return {
      manual: 'On hold. You put it there.', test: 'This file is not approved for orders yet. Print a test, then approve it under Print files.',
      filament: `Not enough ${color} ${j.material} on the list. Add a roll under Filament.`,
      'no-file': 'There is no print file for this product or choice yet.', printer: `The ${q.labels.printers[j.printer]?.name} is out of service.`,
    }[j.hold] ?? null;
  }
  const act = (j, name, said, body = {}) => async () => { try { await api(`print/jobs/${j.id}/${name}`, body); } finally { await show(); } return said; };

  /** Prints that share a plate are one row. */
  function rows(jobs) {
    const seen = new Map();
    for (const j of jobs) { const id = j.run ?? j.id; seen.set(id, [...(seen.get(id) ?? []), j]); }
    return [...seen].map(([id, all]) => ({ id, all, j: all[0], n: all.length, seconds: all[0].sliced?.plate?.seconds ?? sum(all, 'seconds'), grams: all[0].sliced?.plate?.grams ?? sum(all, 'grams') }));
  }
  const piece = (j) => `${j.order_id ? ref(j.order_id) : 'Test print'}${j.quantity > 1 ? `, piece ${j.piece} of ${j.quantity}` : ''}`;
  const name = (r) => (r.n > 1 ? `${r.n} × ${r.j.title}` : r.j.title);
  const from = (r) => [...new Set(r.all.map(j => (j.order_id ? ref(j.order_id) : 'Test print')))].join(', ');

  function detail(r, q) {
    const { j } = r, many = r.n > 1;
    const button = {
      ready: () => action('Started', act(j, 'start', `${name(r)}: printing`), { primary: true }),
      printing: () => action(many ? `${r.n === 2 ? 'Both' : `All ${r.n}`} printed fine` : 'Printed fine', act(j, 'done', `${name(r)}: done`), { primary: true }),
      failed: () => action('Try again', act(j, 'again', 'Back in the queue'), { primary: true }),
      held: () => (j.hold === 'manual' ? action('Take off hold', act(j, 'release', 'Back in the queue'), { primary: true }) : null),
      done: () => action('Print one more', act(j, 'again', 'Back in the queue'), { confirm: 'Print it again?' }),
      cancelled: () => action('Put it back', act(j, 'again', 'Back in the queue')),
    }[j.state]?.();
    const reason = h('input', { placeholder: 'What went wrong (optional)', 'aria-label': `What went wrong with ${name(r)}`, maxLength: 300 });
    const ticks = many ? r.all.map(x => h('input', { type: 'checkbox', value: x.id })) : [];
    const more = [
      ['held', 'queued', 'ready'].includes(j.state) ? action('Print first', act(j, 'first', 'Moved to the front')) : null,
      many && ['queued', 'ready'].includes(j.state) ? action('Take the plate apart', async () => { try { await api('print/plate', { run: r.id }); } finally { await show(); } return 'Single prints again'; }) : null,
      !many && ['queued', 'ready', 'failed'].includes(j.state) ? action('Hold', act(j, 'hold', 'On hold')) : null,
      ['ready', 'failed'].includes(j.state) ? action('Slice again', act(j, 'reslice', 'It will be sliced again')) : null,
      !many && ['held', 'queued', 'slicing', 'ready', 'failed'].includes(j.state) ? action('Cancel', act(j, 'cancel', 'Cancelled'), { confirm: 'Do not print it?' }) : null,
    ].filter(Boolean);
    return [
      h('p', { className: 'sub' }, [`No. ${r.id}`, j.product, many ? null : piece(j), j.finished_at ? when(j.finished_at) : null].filter(Boolean).join(' · ')),
      j.part === 'none' ? null : h('dl', { className: 'picks' }, fact('Plate', q.labels.plates[j.plate]), fact('Filament', filament(j, q.labels)),
        fact('Time', `${j.sliced ? '' : 'About '}${time(r.seconds)}`), fact('Filament used', r.grams ? grams(r.grams) : ''), fact('Printer', q.labels.printers[j.printer]?.name)),
      many ? h('ul', { className: 'steps plain' }, r.all.map(x => h('li', {}, piece(x)))) : null,
      j.state === 'held' ? h('p', { className: 'note' }, why(j, q)) : null,
      j.error ? h('p', { className: 'note' }, j.error) : null,
      j.sliced?.warnings?.length ? h('p', { className: 'note' }, `Bambu Studio warns: ${j.sliced.warnings.join(', ').replaceAll('_', ' ')}`) : null,
      j.print_tries ? h('p', { className: 'sub' }, `${plural(j.print_tries, 'failed print')} so far`) : null,
      button ? h('div', { className: 'row' }, button) : null,
      j.state === 'printing' ? h('details', { className: 'more' }, h('summary', {}, 'It went wrong'), h('div', {},
        many ? h('p', { className: 'sub' }, 'Tick the pieces that failed. The others count as done. With none ticked, the whole plate failed.') : null,
        ticks.map((t, i) => h('label', { className: 'tick' }, t, piece(r.all[i]))),
        h('div', { className: 'row' }, reason, action('Mark as failed', () => act(j, 'fail', 'Marked as failed. Its filament counts as used.', { reason: reason.value, pieces: ticks.filter(t => t.checked).map(t => Number(t.value)) })())))) : null,
      more.length ? h('details', { className: 'more' }, h('summary', {}, 'More'), h('div', { className: 'row' }, more)) : null,
    ];
  }
  const table = (label, jobs, q) => list({
    label, rows: rows(jobs), title: name, detail: (r) => detail(r, q),
    columns: [
      { label: 'What', cell: name },
      { label: 'Filament and plate', fill: true, cell: ({ j }) => (j.part === 'none' ? h('div', { className: 'cut sub' }, 'No print file yet') : [h('div', { className: 'cut' }, filament(j, q.labels)), h('div', { className: 'cut sub' }, q.labels.plates[j.plate])]) },
      { label: 'State', cell: ({ j }) => h('span', { className: `tag s-${j.state}` }, STATE[j.state]) },
      { label: 'Time', num: true, wide: true, cell: (r) => time(r.seconds || null) },
      { label: 'Order', wide: true, cell: (r) => h('span', { className: 'when' }, from(r)) },
    ],
  });

  /** Is the PC there, in one line. */
  function helperLine(q) {
    const seen = q.helper?.last_seen_at;
    const waiting = q.jobs.filter(j => j.state === 'queued').length;
    if (!q.helper) return waiting ? 'The PC helper is not set up, so nothing gets sliced. See PC helper.' : null;
    const minutes = seen ? (Date.now() - new Date(String(seen).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'))) / 60000 : Infinity;
    if (minutes < 20) return waiting ? `The PC helper is on. ${plural(waiting, 'file')} to slice.` : 'The PC helper is on.';
    return waiting ? `${plural(waiting, 'file')} to slice. Start the helper on your PC.` : null;
  }

  const TABS = {
    queue(q) {
      const open = q.jobs.filter(j => !['done', 'cancelled'].includes(j.state)), go = open.filter(j => j.state !== 'held');
      const turn = ['printing', 'failed', 'ready', 'slicing', 'queued', 'held'], sorted = [...open].sort((a, b) => turn.indexOf(a.state) - turn.indexOf(b.state));
      const line = helperLine(q);
      return [
        line ? h('p', { className: 'sub' }, line) : null,
        go.length ? h('div', { className: 'facts three' }, [[String(rows(go).length), rows(go).length === 1 ? 'Plate' : 'Plates'], [time(sum(rows(go), 'seconds')), 'Printer time'], [grams(sum(rows(go), 'grams')), 'Filament']]
          .map(([b, s]) => h('div', {}, h('b', {}, b), h('span', {}, s)))) : null,
        go.length > 1 ? h('p', { className: 'sub' }, h('a', { className: 'link', href: '#work' }, 'See what can print together')) : null,
        open.length ? table('Prints to do', sorted, q) : empty('Nothing to print', 'Paid orders turn into prints here.'),
        open.some(j => j.state === 'ready') ? h('p', { className: 'sub' }, 'For a ready print: open its file on your PC, check the plate, press Print in Bambu Studio, then press Started here. The shop cannot see the printer.') : null,
      ];
    },
    done(q) {
      const over = q.jobs.filter(j => ['done', 'cancelled'].includes(j.state)).sort((a, b) => String(b.finished_at).localeCompare(String(a.finished_at)));
      return [over.length ? table('Finished prints', over, q) : empty('Nothing printed yet', 'Finished prints land here.')];
    },
    files(q) {
      const row = (p, f) => h('div', { className: 'item top' }, h('span', { className: 'file' }, f.name),
        f.approved ? action('Approved', async () => { await api('print/files', { sha256: f.sha256, approved: false }); await show(); return 'Orders wait again for this file'; }, { confirm: 'Take it back?' })
          : action('Approve for orders', async () => { await api('print/files', { sha256: f.sha256, approved: true }); await show(); return 'Orders can print this file now'; }, { confirm: 'Good enough to sell?' }));
      const test = (p, whole, label) => action(label, async () => { await api('print/test', { slug: p.slug, part: p.part, whole }); view = 'queue'; await show(); return 'The test print is first in the queue'; });
      const usual = (p) => p.files.find(f => f.usual);
      return [
        h('p', { className: 'sub' }, 'An order prints only files you approved. A changed file has to be approved again.'),
        list({
          label: 'Print files', rows: q.parts, id: (p) => `${p.slug}-${p.part}`, title: (p) => p.name,
          columns: [
            { label: 'Part', cell: (p) => p.name },
            { label: 'File', fill: true, cell: (p) => h('div', { className: 'cut sub' }, usual(p).name) },
            { label: 'State', cell: (p) => (usual(p).approved ? h('span', { className: 'tag s-done' }, 'Approved') : h('span', { className: 'tag s-held' }, 'Needs a test')) },
            { label: 'Time', num: true, wide: true, cell: (p) => time(p.seconds) },
            { label: 'Uses', num: true, wide: true, cell: (p) => grams(p.grams) },
          ],
          detail: (p) => [
            h('p', { className: 'sub' }, [p.about, time(p.seconds), grams(p.grams)].filter(Boolean).join(' · ')),
            p.ask && !p.files.some(f => f.approved) ? h('p', { className: 'note' }, p.ask) : null,
            h('div', { className: 'row' }, p.test ? test(p, false, `Print the ${p.test.toLowerCase()}`) : null, test(p, true, 'Print a test of this part')),
            p.files.filter(f => f.usual).map(f => row(p, f)),
            p.files.length > 1 ? h('details', { className: 'more' }, h('summary', {}, `${plural(p.files.length - 1, 'other version')}, not an option in the shop yet`), h('div', {}, p.files.filter(f => !f.usual).map(f => row(p, f)))) : null,
          ],
        }),
      ];
    },
    filament(q) {
      const need = {};
      for (const j of q.jobs) if (!['done', 'cancelled'].includes(j.state)) for (const f of filamentOf(j)) need[`${f.color} ${j.material}`] = (need[`${f.color} ${j.material}`] ?? 0) + f.grams;
      const needs = (r) => need[`${r.color} ${r.material}`];
      const form = (r) => {
        const opt = (list, value) => list.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value ?? '') }, l));
        const color = h('select', {}, opt(Object.entries(q.labels.colors).map(([k, c]) => [k, c.name]), r?.color));
        const material = h('select', {}, opt(q.labels.materials.map(m => [m, m]), r?.material));
        const name = h('input', { value: r?.name ?? '', placeholder: 'Inland PLA Basics', maxLength: 80, autocomplete: 'off' });
        const left = h('input', { type: 'number', min: 0, max: 10000, step: 1, inputMode: 'numeric', value: r ? Math.round(r.grams_left) : '', placeholder: '1000' });
        const slot = h('select', {}, opt([['', 'Not loaded'], [1, 'Slot 1'], [2, 'Slot 2'], [3, 'Slot 3'], [4, 'Slot 4']], r?.slot));
        const send = (more, said) => async () => { await api('print/filaments', { id: r?.id, color: color.value, material: material.value, name: name.value, grams: left.value, slot: slot.value, ...more }); await show(); return said; };
        return h('div', { className: 'stack' }, h('label', { className: 'field' }, 'Roll', name), h('div', { className: 'pair' }, h('label', { className: 'field' }, 'Color', color), h('label', { className: 'field' }, 'Material', material)),
          h('div', { className: 'pair' }, h('label', { className: 'field' }, 'Grams left', left), h('label', { className: 'field' }, 'AMS Lite', slot)),
          h('div', { className: 'row' }, action(r ? 'Save' : 'Add the roll', send({}, r ? 'Saved' : 'Added'), { primary: true }), r ? action('Remove', send({ remove: true }, 'Removed'), { confirm: 'Remove this roll?' }) : null));
      };
      return [
        h('p', { className: 'sub' }, q.filaments.length ? 'Grams go down as you mark prints done or failed.' : 'With no rolls on this list, the queue does not check filament.'),
        q.filaments.length ? list({
          label: 'Rolls', rows: q.filaments, title: (r) => r.name, detail: (r) => [form(r)],
          columns: [
            { label: 'Roll', cell: (r) => h('span', {}, h('i', { className: `dot c-${r.color}` }), r.name) },
            { label: 'Left', num: true, cell: (r) => h('span', { className: needs(r) > r.grams_left ? 'note' : '' }, grams(r.grams_left), needs(r) > r.grams_left ? ' (not enough)' : '') },
            { label: 'Queue needs', num: true, wide: true, cell: (r) => (needs(r) ? grams(needs(r)) : '') },
            { label: 'AMS Lite', cell: (r) => (r.slot ? `Slot ${r.slot}` : h('span', { className: 'when' }, 'Not loaded')) },
          ],
        }) : null,
        h('section', { className: 'card' }, h('h3', {}, 'Add a roll'), form(null)),
      ];
    },
    helper(q) {
      const out = h('div', {});
      return [
        h('section', { className: 'card' }, h('h3', {}, 'The helper on your PC'),
          h('p', { className: 'sub' }, 'It slices waiting files with your own Bambu Studio and puts them in one folder. It never starts the printer. It asks for work every 15 minutes while it is open.'),
          h('p', {}, q.helper?.last_seen_at ? `Last here ${when(q.helper.last_seen_at)}.` : q.helper ? 'A key is made. The helper has not called yet.' : 'Not set up yet.'),
          h('ol', { className: 'steps' }, h('li', {}, 'On the PC, get the site repo and open the folder print, then helper.'), h('li', {}, 'Start "Hyphi print helper".'), h('li', {}, 'Paste the shop address and a key from here.')),
          h('div', { className: 'row' }, action(q.helper ? 'Make a new key' : 'Make a key', async () => {
            const { key } = await api('print/key', {});
            const box = h('input', { value: key, readOnly: true, 'aria-label': 'Key for the helper', onfocus: (e) => e.target.select() });
            out.replaceChildren(h('p', { className: 'note' }, 'Copy it now. It is shown once.'), box,
              h('div', { className: 'row' }, action('Copy', async () => { await navigator.clipboard.writeText(key); return 'Copied'; })));
            return SAMPLE ? 'A made-up key, for looks' : 'The key is made';
          }, { primary: !q.helper, confirm: q.helper ? 'The old key stops. Go on?' : null })), out),
      ];
    },
  };

  return async (fresh) => {
    const [q] = await Promise.all([api('print'), fresh]);
    return [
      h('div', { className: 'seg', role: 'group', 'aria-label': 'Print pages' }, VIEWS.map(([id, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(id === view), onclick: () => { view = id; show(); } }, label))),
      ...TABS[view](q),
    ];
  };
}
