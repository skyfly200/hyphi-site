/* The admin's one kind of list: a table of key details, and below it the full
 * details of the row you opened, one row at a time. Orders, pre-orders, designs,
 * stock and email use it. admin.js makes it once and passes it to print.js.
 *
 *   list({
 *     label: 'Orders to pack',            // what a screen reader calls the table
 *     rows, id: (r) => r.id,              // ids are unique within one tab
 *     title: (r) => 'H-00012',            // heading of the details
 *     columns: [
 *       { label: 'Order', cell: (r) => 'H-00012' },       // the first column opens the row
 *       { label: 'Items', cell: (r) => node, fill: true },// takes the free width, cut off with "..."
 *       { label: 'Total', cell: (r) => '$37.00', num: true, wide: true }, // wide: not on phones
 *     ],
 *     detail: (r) => node or [nodes],     // built when the row opens
 *   })
 *
 * It returns one node. The open row is in the address (#orders/12), so it stays
 * open when the view is drawn again after an action, and after a reload. With
 * two lists in one tab, opening a row in one closes the other.
 * Keep phones to three columns that are not `wide`. */
export default function makeList({ h }) {
  const inAddress = () => { try { return decodeURIComponent(location.hash.split('/').slice(1).join('/')); } catch { return ''; } };
  const remember = (id) => history.replaceState(null, '', `#${location.hash.slice(1).split('/')[0] || 'orders'}${id == null ? '' : `/${encodeURIComponent(id)}`}`);
  let closeOther = null, made = 0;

  return function list({ label, columns, rows, id = (r) => r.id, title, detail }) {
    const panelId = `detail-${++made}`, keys = rows.map(r => String(id(r)));
    const side = (c) => [c.wide && 'wide', c.num && 'num', c.fill && 'fill'].filter(Boolean).join(' ');
    let at = -1;

    const openers = rows.map((r, i) => h('button', { type: 'button', className: 'opener', 'aria-expanded': 'false', 'aria-controls': panelId, onclick: (e) => { e.stopPropagation(); toggle(i); } }, columns[0].cell(r)));
    const lines = rows.map((r, i) => h('tr', { onclick: () => { if (!String(getSelection())) toggle(i); } },
      columns.map((c, n) => (n ? h('td', { className: side(c) }, c.cell(r)) : h('th', { scope: 'row', className: side(c) }, openers[i])))));
    const scroller = h('div', { className: 'scroll' }, h('table', { 'aria-label': label },
      h('thead', {}, h('tr', {}, columns.map(c => h('th', { scope: 'col', className: side(c) }, c.label)))), h('tbody', {}, lines)));
    const panel = h('section', { className: 'card detail', id: panelId, hidden: true });
    const box = h('div', { className: 'list' }, scroller, panel);

    function draw(i, byHand) {
      if (at >= 0) { lines[at].classList.remove('on'); openers[at].setAttribute('aria-expanded', 'false'); }
      at = i;
      box.classList.toggle('open', i >= 0);
      panel.hidden = i < 0;
      if (i < 0) { panel.replaceChildren(); if (closeOther === close) closeOther = null; return; }
      if (closeOther !== close) { closeOther?.(); closeOther = close; }
      lines[i].classList.add('on'); openers[i].setAttribute('aria-expanded', 'true');
      const step = (by, text, say) => h('button', { type: 'button', disabled: !rows[i + by], 'aria-label': say, onclick: () => {
        go(i + by);
        const same = panel.querySelector(`[aria-label="${say}"]`);
        (same.disabled ? panel.querySelector('.shut') : same).focus({ preventScroll: true });
      } }, text);
      const name = title(rows[i]);
      panel.setAttribute('aria-label', `Details of ${name}`);
      panel.replaceChildren(
        h('div', { className: 'detail-top' }, h('h3', {}, name), rows.length > 1 ? h('span', { className: 'sub' }, `${i + 1} of ${rows.length}`) : null,
          h('span', { className: 'steps-by' }, rows.length > 1 ? [step(-1, '‹', 'Previous'), step(1, '›', 'Next')] : null,
            h('button', { type: 'button', className: 'shut', 'aria-label': 'Close the details', onclick: () => { const from = at; go(-1); openers[from].focus(); } }, '×'))),
        ...[detail(rows[i])].flat(2).filter(Boolean));
      if (byHand) requestAnimationFrame(() => {
        // keep the open row in sight inside the table, and the details in sight on the page
        const head = scroller.querySelector('thead').offsetHeight, top = lines[i].offsetTop - head, bottom = lines[i].offsetTop + lines[i].offsetHeight;
        if (top < scroller.scrollTop) scroller.scrollTop = top;
        else if (bottom > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = bottom - scroller.clientHeight;
        panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
    }
    const go = (i) => { draw(i, true); remember(i < 0 ? null : keys[i]); };
    const toggle = (i) => go(i === at ? -1 : i);
    const close = () => draw(-1);

    const start = keys.indexOf(inAddress());
    if (start >= 0) draw(start);
    return box;
  };
}
