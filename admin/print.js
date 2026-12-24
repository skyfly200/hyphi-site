/* The Print tab of the shop admin: what to print, on which plate, in what order.
 * Rules live in print/plan.mjs. admin.js passes in its helpers. */
export default function printTab({ h, api, action, show, toast, when, ref, plural, empty, SAMPLE }) {
  let view = 'queue';
  const VIEWS = [['queue', 'To print'], ['done', 'Done'], ['files', 'Print files'], ['filament', 'Filament'], ['helper', 'PC helper']];
  const STATE = { held: 'Waiting', queued: 'To slice', slicing: 'Slicing', ready: 'Ready', printing: 'Printing', done: 'Printed', failed: 'Failed', cancelled: 'Cancelled' };
  const time = (s) => (s == null ? '' : s < 3570 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor((s + 30) / 3600)} h ${Math.floor(((s + 30) % 3600) / 60)} min`);
  const grams = (g) => `${Number(g).toFixed(g < 100 ? 1 : 0)} g`;
  const sum = (list, key) => list.reduce((n, j) => n + (j[key] ?? 0), 0);

  function why(j, q) {
    const color = q.labels.colors[j.color]?.name;
    return {
      manual: 'On hold. You put it there.', test: 'This file is not approved for orders yet. Print a test, then approve it under Print files.',
      filament: `Not enough ${color} ${j.material} on the list. Add a roll under Filament.`,
      'no-file': 'There is no print file for this product or choice yet.', printer: `The ${q.labels.printers[j.printer]?.name} is out of service.`,
    }[j.hold] ?? null;
  }
  const act = (j, name, said, body = {}) => async () => { try { await api(`print/jobs/${j.id}/${name}`, body); } finally { await show(); } return said; };

  function card(j, q) {
    const { colors, plates, printers } = q.labels, title = `${j.title}${j.quantity > 1 ? `, piece ${j.piece} of ${j.quantity}` : ''}`;
    const fact = (label, text, dot) => (text ? h('li', {}, h('b', {}, `${label} `), dot ? h('i', { className: `dot c-${j.color}` }) : null, text) : null);
    const button = {
      ready: () => action('Started', act(j, 'start', `${j.title} is printing`), { primary: true }),
      printing: () => action('Printed fine', act(j, 'done', `${j.title} is done`), { primary: true }),
      failed: () => action('Try again', act(j, 'again', 'Back in the queue'), { primary: true }),
      held: () => (j.hold === 'manual' ? action('Take off hold', act(j, 'release', 'Back in the queue'), { primary: true }) : null),
      done: () => action('Print one more', act(j, 'again', 'Back in the queue'), { confirm: 'Print it again?' }),
      cancelled: () => action('Put it back', act(j, 'again', 'Back in the queue')),
    }[j.state]?.();
    const reason = h('input', { placeholder: 'What went wrong (optional)', 'aria-label': `What went wrong with ${title}`, maxLength: 300 });
    const more = [
      ['held', 'queued', 'ready'].includes(j.state) ? action('Print first', act(j, 'first', 'Moved to the front')) : null,
      ['queued', 'ready', 'failed'].includes(j.state) ? action('Hold', act(j, 'hold', 'On hold')) : null,
      ['ready', 'failed'].includes(j.state) ? action('Slice again', act(j, 'reslice', 'It will be sliced again')) : null,
      ['held', 'queued', 'slicing', 'ready', 'failed'].includes(j.state) ? action('Cancel', act(j, 'cancel', 'Cancelled'), { confirm: 'Do not print it?' }) : null,
    ].filter(Boolean);
    return h('article', { className: 'card', 'aria-label': `Print ${j.id}, ${title}` },
      h('div', { className: 'top' }, h('h3', {}, title), h('span', { className: 'row' },
        h('span', { className: `tag s-${j.state}` }, STATE[j.state]), j.order_id ? null : h('span', { className: 'tag' }, 'Test print'))),
      h('p', { className: 'sub' }, [`No. ${j.id}`, j.order_id ? `${ref(j.order_id)}, ${j.product}` : null, j.finished_at ? when(j.finished_at) : null].filter(Boolean).join(' · ')),
      j.part === 'none' ? null : h('ul', { className: 'specs' }, fact('Plate', plates[j.plate]), fact('Filament', `${colors[j.color]?.name} ${j.material}`, true),
        fact(j.sliced ? 'Time' : 'About', time(j.seconds)), fact('Uses', j.grams == null ? '' : grams(j.grams)), fact('Printer', printers[j.printer]?.name)),
      j.state === 'held' ? h('p', { className: 'note' }, why(j, q)) : null,
      j.error ? h('p', { className: 'note' }, j.error) : null,
      j.sliced?.warnings?.length ? h('p', { className: 'note' }, `Bambu Studio warns: ${j.sliced.warnings.join(', ').replaceAll('_', ' ')}`) : null,
      j.print_tries ? h('p', { className: 'sub' }, `${plural(j.print_tries, 'failed print')} so far`) : null,
      button ? h('div', { className: 'row' }, button) : null,
      j.state === 'printing' ? h('details', { className: 'more' }, h('summary', {}, 'It went wrong'), h('div', { className: 'row' }, reason,
        action('Mark as failed', async () => act(j, 'fail', 'Marked as failed. Its filament counts as used.', { reason: reason.value })()))) : null,
      more.length ? h('details', { className: 'more' }, h('summary', {}, 'More'), h('div', { className: 'row' }, more)) : null);
  }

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
      const groups = [['printing', 'On the printer'], ['failed', 'Went wrong'], ['ready', 'Ready to print'], ['queued', 'To slice'], ['held', 'Waiting']]
        .map(([s, name]) => [s, name, open.filter(j => j.state === s || (s === 'queued' && j.state === 'slicing'))]).filter(([, , l]) => l.length);
      const line = helperLine(q);
      return [
        line ? h('p', { className: 'sub' }, line) : null,
        go.length ? h('div', { className: 'facts three' }, [[String(go.length), 'Prints'], [time(sum(go, 'seconds')), 'Printer time'], [grams(sum(go, 'grams')), 'Filament']]
          .map(([b, s]) => h('div', {}, h('b', {}, b), h('span', {}, s)))) : null,
        ...groups.flatMap(([s, name, list]) => [h('h2', {}, name),
          s === 'ready' ? h('p', { className: 'sub' }, 'Open the file on your PC, check the plate, press Print in Bambu Studio, then press Started here. The shop cannot see the printer.') : null,
          ...list.map(j => card(j, q))]),
        open.length ? null : empty('Nothing to print', 'Paid orders turn into prints here.'),
      ];
    },
    done(q) {
      const list = q.jobs.filter(j => ['done', 'cancelled'].includes(j.state)).sort((a, b) => String(b.finished_at).localeCompare(String(a.finished_at)));
      return list.length ? list.map(j => card(j, q)) : [empty('Nothing printed yet', 'Finished prints land here.')];
    },
    files(q) {
      const row = (p, f) => h('div', { className: 'item top' }, h('span', { className: 'file' }, f.name),
        f.approved ? action('Approved', async () => { await api('print/files', { sha256: f.sha256, approved: false }); await show(); return 'Orders wait again for this file'; }, { confirm: 'Take it back?' })
          : action('Approve for orders', async () => { await api('print/files', { sha256: f.sha256, approved: true }); await show(); return 'Orders can print this file now'; }, { confirm: 'Good enough to sell?' }));
      const test = (p, whole, label) => action(label, async () => { await api('print/test', { slug: p.slug, part: p.part, whole }); view = 'queue'; await show(); return 'The test print is first in the queue'; });
      return [
        h('p', { className: 'sub' }, 'An order prints only files you approved. A changed file has to be approved again.'),
        ...q.parts.map(p => h('section', { className: 'card' }, h('h3', {}, p.name), p.about ? h('p', { className: 'sub' }, p.about) : null,
          h('ul', { className: 'specs' }, h('li', {}, h('b', {}, 'Time '), time(p.seconds)), h('li', {}, h('b', {}, 'Uses '), grams(p.grams))),
          p.ask && !p.files.some(f => f.approved) ? h('p', { className: 'note' }, p.ask) : null,
          h('div', { className: 'row' }, p.test ? test(p, false, `Print the ${p.test.toLowerCase()}`) : null, test(p, true, 'Print a test of this part')),
          p.files.filter(f => f.usual).map(f => row(p, f)),
          p.files.length > 1 ? h('details', { className: 'more' }, h('summary', {}, `${plural(p.files.length - 1, 'other version')}, not an option in the shop yet`), h('div', {}, p.files.filter(f => !f.usual).map(f => row(p, f)))) : null)),
      ];
    },
    filament(q) {
      const need = {};
      for (const j of q.jobs) if (!['done', 'cancelled'].includes(j.state) && j.grams) need[`${j.color} ${j.material}`] = (need[`${j.color} ${j.material}`] ?? 0) + j.grams;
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
        ...q.filaments.map(r => h('section', { className: 'card' }, h('div', { className: 'top' }, h('h3', {}, h('i', { className: `dot c-${r.color}` }), r.name), h('span', { className: 'tag' }, r.slot ? `Slot ${r.slot}` : 'Not loaded')),
          h('p', {}, `${grams(r.grams_left)} left`, need[`${r.color} ${r.material}`] ? h('span', { className: 'sub' }, ` · the queue needs ${grams(need[`${r.color} ${r.material}`])} of this color`) : null),
          h('details', { className: 'more' }, h('summary', {}, 'Change'), form(r)))),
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
