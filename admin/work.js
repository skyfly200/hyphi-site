/* The Work tab: the same work across orders, in one go. What to print together,
 * what to do by hand together, what to pack and label together, and a good order
 * to do it in. The rules are in print/batch.mjs. admin.js passes in its helpers. */
import { colorName, planWork } from '../print/batch.mjs';
import making, { grams, time } from './making.js';

export default function workTab({ h, api, action, show, ref, plural, empty, list, choiceOf, swatch, orderDetail }) {
  const { filament, fact } = making({ h });
  const HOLD = { manual: 'on hold by you', test: 'the print file is not approved yet', filament: 'not enough filament on the list', 'no-file': 'no print file yet', printer: 'the printer is out of service' };
  const about = (s, exact) => `${exact ? '' : 'About '}${time(s)}`;
  const kinds = (b) => b.by.map(([key, value]) => choiceOf(b.slug, key, value));
  const kindOf = (b) => kinds(b).map(c => c.text).join(', ');

  return async (fresh) => {
    const [facts] = await Promise.all([api('work'), fresh]);
    const { labels } = facts, plan = planWork(facts, kindOf), byId = new Map(facts.orders.map(o => [o.id, o]));
    const send = (path, body, said) => async () => { try { await api(path, body); } finally { await show(); } return said; };

    /** The orders a batch covers. Press one to read it here, one at a time. */
    function orders(ids, open = false) {
      const spot = h('div', { className: 'order-here' });
      let at = null;
      const chips = ids.map(id => h('button', { type: 'button', className: 'chip', 'aria-pressed': 'false', disabled: !byId.has(id), onclick: () => pick(id) }, ref(id)));
      function pick(id) {
        at = at === id ? null : id;
        chips.forEach((c, i) => c.setAttribute('aria-pressed', String(ids[i] === at)));
        spot.replaceChildren(...(at == null ? [] : [h('h4', {}, ref(at)), ...[orderDetail(byId.get(at))].flat(3).filter(Boolean)]));
      }
      if (open && ids.length === 1 && byId.has(ids[0])) pick(ids[0]);
      return ids.length ? h('div', { className: 'item' }, h('div', { className: 'row' }, h('span', { className: 'sub' }, ids.length === 1 ? 'Order' : 'Orders'), chips), spot) : null;
    }

    /* ── Print ── */
    function plateBlock(g, p, n) {
      const count = p.jobs.length, ids = p.jobs.map(j => j.id), state = p.jobs[0].state, lead = p.run ?? ids[0];
      const name = g.plates.length > 1 ? `Plate ${n + 1}: ` : '';
      return h('div', { className: 'item top' },
        h('p', { className: 'grow' }, `${name}${count > 1 ? `${count} pieces` : '1 piece'}, ${p.exact ? '' : 'about '}${time(p.seconds)}, ${grams(p.grams)}`,
          h('span', { className: 'sub' }, p.together ? { queued: ' · one plate, waits for the PC', slicing: ' · one plate, slicing', ready: ' · one plate, ready' }[state] : state === 'ready' && count === 1 ? ' · ready' : '')),
        g.blocked ? null : h('span', { className: 'row' },
          !p.together && count > 1 ? action(`Put ${count} on one plate`, send('print/plate', { ids }, 'One plate now. The PC helper slices it.'), { primary: true }) : null,
          p.together && ['queued', 'ready'].includes(state) ? action('Take apart', send('print/plate', { run: p.run }, 'Single prints again')) : null,
          state === 'ready' && (p.together || count === 1) ? action('Started', send(`print/jobs/${lead}/start`, {}, 'Printing. Mark it under Print when it is done.'), { primary: true }) : null));
    }
    const printDetail = (g) => [
      h('dl', { className: 'picks' }, fact('Filament', filament(g, labels)), fact('Plate', labels.plates[g.plate]), fact('Printer time', about(g.seconds, g.exact)), fact('Filament used', grams(g.grams))),
      g.load.length && !g.blocked ? h('p', { className: 'note' }, `Load ${g.load.map(c => labels.colors[c].name.toLowerCase()).join(' and ')} first.`) : null,
      g.saves.plates ? h('p', { className: 'good' }, `Together it saves about ${time(g.saves.seconds)} and ${plural(g.saves.plates, 'plate change')}.`) : null,
      g.accent ? h('p', { className: 'sub' }, 'The logo is the second color. A plate swaps filament 4 times, for one case or for a full plate.') : null,
      g.max === 1 && g.now.length > 1 ? h('p', { className: 'sub' }, 'One piece fills the plate, so these print one after the other. No roll or plate change between them.') : null,
      ...g.plates.map((p, n) => plateBlock(g, p, n)),
      g.later.length ? h('p', { className: 'note' }, `${g.blocked ? 'Waits' : `${g.later.length} more wait`}: ${g.holds.map(x => HOLD[x]).join(', ')}.`) : null,
      orders(g.orders),
    ];

    /* ── By hand ── */
    function handDetail(b) {
      const minutes = h('input', { type: 'number', min: 0.1, max: 600, step: 0.5, inputMode: 'decimal', value: b.minutes ?? '', placeholder: 'Not timed yet' });
      const mark = (pieces, said) => send('work/steps', { step: b.step, pieces: pieces.map(({ item, piece }) => ({ item, piece })) }, said);
      const line = (p) => h('div', { className: 'item top' },
        h('p', { className: 'grow' }, `${ref(p.order_id)}${p.of > 1 ? `, piece ${p.piece} of ${p.of}` : ''}`,
          h('span', { className: 'sub' }, [...b.also.map(k => { const c = choiceOf(b.slug, k, p.choices[k]); return `${c.label} ${c.text}`; }),
            p.waits.length ? `waits for ${p.waits.map(w => WAITS[w] ?? w).join(' and ')}` : null].filter(Boolean).map(t => ` · ${t}`).join(''))),
        action('Done', mark([p], 'Marked as done')));
      return [
        b.by.length ? h('dl', { className: 'picks' }, kinds(b).map(c => fact(c.label, h('span', {}, swatch(c.choice), c.text)))) : null,
        h('p', {}, b.now.length ? `${plural(b.now.length, 'piece')} ready${b.seconds ? `, about ${time(b.seconds)}` : ''}` : 'Nothing is ready for this step yet.', b.later.length ? h('span', { className: 'sub' }, ` · ${b.later.length} not ready`) : null),
        b.now.length > 1 ? h('div', { className: 'row' }, action(`All ${b.now.length} done`, mark(b.now, `${b.now.length} marked as done`), { primary: true, confirm: `Mark ${b.now.length} as done?` })) : null,
        ...b.now.map(line),
        b.later.length ? h('details', { className: 'more' }, h('summary', {}, `${plural(b.later.length, 'piece')} not ready`), h('div', {}, b.later.map(line))) : null,
        h('details', { className: 'more', open: b.minutes == null && b.now.length > 0 }, h('summary', {}, 'How long it takes'), h('div', { className: 'row' }, h('label', { className: 'field grow' }, 'Minutes for one piece', minutes),
          action('Save', () => send('work/times', { step: b.step, minutes: minutes.value }, minutes.value ? 'Saved. The list shows the time now.' : 'Not timed')()))),
        orders(b.orders),
      ];
    }
    const WAITS = { flower: 'the flower print', case: 'the case print', ...Object.fromEntries(plan.steps.map(s => [s.id, s.short.toLowerCase()])) };

    /* ── Pack and ship ── */
    const shipDetail = (s) => [
      s.kind === 'check' ? h('p', { className: 'note' }, 'The shop does not track the work on this product yet. Look before you pack.') : null,
      s.kind === 'pack' && s.list.length > 1 ? h('div', { className: 'row' }, action(`Mark all ${s.list.length} as packed`, async () => {
        try { for (const o of s.list) await api(`orders/${o.id}/fulfil`, {}); } finally { await show(); }
        return `${plural(s.list.length, 'order')} packed`;
      }, { primary: true, confirm: 'All in their boxes?' })) : null,
      orders(s.orders, true),
    ];

    async function openRow(id) {
      history.replaceState(null, '', `#work/${encodeURIComponent(id)}`);
      await show();
      const open = document.querySelector('#view .detail:not([hidden])');
      open?.scrollIntoView({ block: 'start' });
      open?.querySelector('.shut')?.focus({ preventScroll: true });
    }
    const { print, hand, ship, next } = plan;
    if (!print.length && !hand.length && !ship.length) return [empty('No work waiting', 'Paid orders turn into prints, hand work and packing here.')];
    const undo = facts.done.map(d => ({ ...d, item_: facts.items.find(i => i.id === d.item) })).filter(d => d.item_);
    return [
      next.length ? h('section', { className: 'card' }, h('h3', {}, 'A good order to work in'), h('ol', { className: 'next' }, next.map(n => h('li', {}, h('button', { type: 'button', className: 'go', onclick: () => openRow(n.row) },
        h('span', {}, n.text), h('span', { className: 'sub' }, [n.why, n.hand ? (n.seconds == null ? 'not timed yet' : `about ${time(n.seconds)}`) : n.seconds == null ? null : `${n.exact ? '' : 'about '}${time(n.seconds)}`].filter(Boolean).join(' · '))))))) : null,
      print.length ? h('h2', {}, 'Print') : null,
      print.length ? list({
        label: 'Prints to batch', rows: print, title: (g) => `${g.now.length || g.later.length} × ${g.title}, ${colorName(g).toLowerCase()}`, detail: printDetail,
        columns: [
          { label: 'What', cell: (g) => `${g.now.length || g.later.length} × ${g.title}` },
          { label: 'Filament and plate', fill: true, cell: (g) => [h('div', { className: 'cut' }, filament(g, labels)), h('div', { className: 'cut sub' }, labels.plates[g.plate])] },
          { label: 'Time', num: true, cell: (g) => (g.blocked ? h('span', { className: 'tag s-held' }, 'Waiting') : time(g.seconds)) },
          { label: 'Plates', num: true, wide: true, cell: (g) => String(g.plates.length) },
          { label: 'Filament', num: true, wide: true, cell: (g) => grams(g.grams) },
          { label: 'Orders', num: true, wide: true, cell: (g) => String(g.orders.length) },
        ],
      }) : null,
      hand.length ? h('h2', {}, 'By hand') : null,
      hand.length ? list({
        label: 'Hand work to batch', rows: hand, title: (b) => b.title, detail: handDetail,
        columns: [
          { label: 'Step', cell: (b) => b.short },
          { label: 'Kind', fill: true, cell: (b) => h('div', { className: 'cut' }, kinds(b).map(c => [swatch(c.choice), `${c.text} `]).flat(), b.by.length ? null : 'Every kind') },
          { label: 'Ready', num: true, cell: (b) => String(b.now.length) },
          { label: 'Not ready', num: true, wide: true, cell: (b) => String(b.later.length) },
          { label: 'Time', num: true, wide: true, cell: (b) => (b.minutes == null ? 'Not timed' : b.now.length ? time(b.seconds) : '') },
          { label: 'Orders', num: true, wide: true, cell: (b) => String(b.orders.length) },
        ],
      }) : null,
      ship.length ? h('h2', {}, 'Pack and ship') : null,
      ship.length ? list({
        label: 'Orders to pack and ship', rows: ship, title: (s) => s.title, detail: shipDetail,
        columns: [
          { label: 'Do', cell: (s) => ({ pack: 'Pack', check: 'Check, then pack', label: 'Print labels', ship: 'Hand over' }[s.kind]) },
          { label: 'Shipping', fill: true, cell: (s) => h('div', { className: 'cut' }, s.service ?? 'Not picked') },
          { label: 'Orders', num: true, cell: (s) => String(s.list.length) },
        ],
      }) : null,
      undo.length ? h('details', { className: 'more' }, h('summary', {}, 'Finished steps'), h('div', {}, undo.map(d => h('div', { className: 'item top' },
        h('p', { className: 'grow' }, `${ref(d.item_.order_id)}${d.item_.quantity > 1 ? `, piece ${d.piece} of ${d.item_.quantity}` : ''}`, h('span', { className: 'sub' }, ` · ${plan.steps.find(s => s.id === d.step)?.name ?? d.step}`)),
        action('Not done', send('work/steps', { step: d.step, pieces: [{ item: d.item, piece: d.piece }], done: false }, 'Back on the list')))))) : null,
    ];
  };
}
