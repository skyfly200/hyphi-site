/* Shop admin page. Talks to /api/admin/* (netlify/functions/admin.mjs).
 * Built with textContent only, so nothing from an order is ever read as HTML.
 * Sections live in the address (#orders, #preorders, ...), so Back works. */
(() => {
  const $ = (id) => document.getElementById(id);
  const h = (tag, props = {}, ...kids) => {
    const { dataset, ...rest } = props ?? {};
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(rest)) {
      if (v == null || v === false) continue;
      if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v === true ? '' : v);
    }
    Object.assign(n.dataset, dataset);
    n.append(...kids.flat(2).filter(k => k != null && k !== false));
    return n;
  };
  const money = (c, cur = 'usd') => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur.toUpperCase() }).format((c || 0) / 100);
  const ref = (id) => `H-${String(id).padStart(5, '0')}`;
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  // Postgres sends "2026-12-22 10:00:00+00"; Safari only reads the ISO form.
  const toDate = (s) => new Date(String(s).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
  const day = (s) => (s ? toDate(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
  const when = (s) => (s ? toDate(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

  let toastTimer;
  function toast(text, bad = false) {
    const t = $('toast');
    // The box stays in the page while empty (admin.css hides it), or a screen reader misses the text.
    t.textContent = text; t.className = bad ? 'bad' : '';
    clearTimeout(toastTimer);
    if (!bad) toastTimer = setTimeout(clearToast, 5000);   // a problem stays until the next message, a press or another tab
  }
  function clearToast() { clearTimeout(toastTimer); $('toast').textContent = ''; }
  $('toast').addEventListener('click', clearToast);

  // Sample mode (/admin/?sample): made-up orders held in this tab, to try the page
  // before the database is connected. Never on the real shop.
  const canSample = !/(^|\.)hyphi\.art$/.test(location.hostname);
  const SAMPLE = canSample && new URLSearchParams(location.search).has('sample');
  let sample = null;

  class SignedOut extends Error {}
  async function api(path, body, method = body === undefined ? 'GET' : 'POST') {
    if (SAMPLE) return (sample ??= (await import('./sample.js')).default)(path, body);
    let res;
    try {
      res = await fetch(`/api/admin/${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch { throw new Error('No connection. Check the internet and try again.'); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== 'session') { showGate(); throw new SignedOut('Please sign in again.'); }
    if (!res.ok) throw Object.assign(new Error(data.error || `The shop answered with an error (${res.status}).`), { status: res.status, data });
    return data;
  }

  /** A button that shows it is busy, says what happened, and can ask for a second press. */
  function action(label, run, { primary = false, confirm = null } = {}) {
    const b = h('button', { type: 'button', className: primary ? 'primary' : '' }, label);
    let armed = 0, busy = false;
    const disarm = () => { armed = 0; b.textContent = label; b.classList.remove('armed'); };
    // It waits for the second press as long as it has the focus. No time limit.
    b.addEventListener('blur', () => { if (armed) disarm(); });
    b.addEventListener('click', async () => {
      if (busy) return;
      if (confirm && !armed) {
        b.textContent = confirm; b.classList.add('armed'); armed = Date.now();
        b.focus();   // Safari does not do this on a press
        toast(`${confirm} Press again to confirm.`);
        return;
      }
      if (armed && Date.now() - armed < 400) return;   // a double click is not a second thought
      if (armed) { disarm(); clearToast(); }
      // aria-disabled keeps the focus here; disabled would drop it.
      busy = true; b.setAttribute('aria-disabled', 'true');
      try { const said = await run(b); if (said) toast(said); }
      catch (e) { if (!(e instanceof SignedOut)) toast(e.message, true); }
      finally { busy = false; b.removeAttribute('aria-disabled'); }
    });
    return b;
  }

  /* ── Sign in ── */
  const GOOGLE_SAYS = {
    refused: 'That Google account is not allowed in this shop.', cancelled: 'Google sign-in was cancelled.',
    expired: 'That sign-in took too long or started in another window. Try again.', off: 'Google sign-in is not set up yet.',
    failed: 'Google sign-in did not work. Try again, or use your email and password.',
  };
  let google = false;   // the server says if it is set up
  const setupToken = () => new URLSearchParams(location.hash.slice(1)).get('setup');
  function showGate() {
    const setup = !!setupToken();
    $('app').hidden = true; $('gate').hidden = false;
    $('gate-title').textContent = setup ? 'Set up your sign-in' : 'Hyphi shop';
    $('gate-copy').textContent = setup ? 'Pick the email and password you will use here. This link works once.' : 'Sign in to manage orders.';
    $('gate-go').textContent = setup ? 'Save and sign in' : 'Sign in';
    $('password-hint').hidden = !setup;
    $('password').setAttribute('aria-describedby', setup ? 'password-hint gate-msg' : 'gate-msg');
    document.title = setup ? 'Set up your sign-in - Hyphi shop' : 'Sign in - Hyphi shop';
    $('gate-google').hidden = setup || !google;
    $('gate-sample').hidden = setup || !canSample;
    $('password').autocomplete = setup ? 'new-password' : 'current-password';
  }
  $('gate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const go = $('gate-go'), token = setupToken();
    go.disabled = true; $('gate-msg').textContent = '';
    try {
      const body = { email: $('email').value, password: $('password').value };
      const { email } = await api(token ? 'setup' : 'session', token ? { ...body, token } : body);
      $('password').value = '';
      if (token) history.replaceState(null, '', location.pathname);
      start(email);
    } catch (err) { $('gate-msg').textContent = err.message; } finally { go.disabled = false; }
  });
  $('sign-out').addEventListener('click', async () => {
    if (SAMPLE) return location.replace(location.pathname);
    try { await api('session', {}, 'DELETE'); } catch (e) { return toast(e.message, true); }
    document.querySelector('.account').open = false;
    $('view').replaceChildren(); showGate();
  });
  document.addEventListener('click', (e) => { const a = document.querySelector('.account'); if (!a.contains(e.target)) a.open = false; });

  $('skip').addEventListener('click', () => $('view').focus());   // not a link: the address picks the tab

  /* ── Frame ── */
  let summary = null, catalog = null, schema = null, list = null;   // list: admin/list.js
  const TABS = [
    ['orders', 'Orders', () => summary?.orders.pack], ['preorders', 'Pre-orders', () => summary?.orders.preorder],
    ['work', 'Work'], ['print', 'Print', () => summary?.print],
    ['designs', 'Designs'], ['products', 'Products'], ['email', 'Email', () => summary?.review],
  ];
  const tab = () => TABS.find(([id]) => id === location.hash.slice(1).split('/')[0])?.[0] ?? 'orders';
  function drawTabs() {
    const here = $('tabs').contains(document.activeElement);
    $('tabs').replaceChildren(...TABS.map(([id, label, n]) => {
      const count = n?.();
      return h('a', { href: `#${id}`, 'aria-current': id === tab() ? 'page' : null }, label,
        count ? [' ', h('span', { className: 'n hot' }, String(count), h('span', { className: 'sr-only' }, ' waiting'))] : null);
    }));
    const now = $('tabs').querySelector('[aria-current]');
    now?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (here) now?.focus({ preventScroll: true });
    document.title = `${TABS.find(([id]) => id === tab())[1]} - Hyphi shop`;
    $('mode').hidden = !summary?.test;
  }
  async function refresh() { summary = await api('summary'); drawTabs(); }

  const empty = (title, copy) => h('div', { className: 'empty' }, h('b', {}, title), copy);
  /* A view is drawn again after each action, so the pressed button is gone. Put the
   * focus back on the same control, or on the open details, or on the view. */
  const nameOf = (n) => `${n.tagName} ${(n.getAttribute('aria-label') ?? n.closest('label')?.textContent ?? n.textContent).replace(/\d+$/, '')}`;
  const controls = (view) => [...view.querySelectorAll('button, a[href], input, select, textarea, summary')];
  function keepFocus(view, draw) {
    const was = document.activeElement;
    const inside = view.contains(was) && was !== view, name = inside && nameOf(was);
    const nth = inside ? controls(view).filter(n => nameOf(n) === name).indexOf(was) : -1;
    draw();
    if (!inside) return;
    const same = controls(view).filter(n => nameOf(n) === name)[nth];
    (same ?? view.querySelector('.detail:not([hidden]) .shut') ?? view).focus({ preventScroll: true });
  }
  let drawing = 0;
  async function show() {
    const mine = ++drawing, id = tab();
    drawTabs();
    const view = $('view');
    view.setAttribute('aria-busy', 'true');
    if (view.dataset.tab !== id) {
      if (view.contains(document.activeElement)) view.focus({ preventScroll: true });   // came by a link in the old tab
      view.replaceChildren(h('p', { className: 'sub' }, 'Loading…'));
    }
    view.dataset.tab = id;
    try {
      const fresh = refresh();   // the views show counts from it
      const [nodes] = await Promise.all([VIEWS[id](fresh), fresh]);
      if (mine === drawing) {
        keepFocus(view, () => view.replaceChildren(...nodes.flat().filter(Boolean)));
        view.querySelector('.seg [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    } catch (e) {
      if (e instanceof SignedOut || mine !== drawing) return;
      view.replaceChildren(h('div', { className: 'empty error' }, h('b', {}, 'This did not load'), h('p', {}, e.message), h('p', {}, action('Try again', show))));
    } finally { if (mine === drawing) view.removeAttribute('aria-busy'); }
  }
  async function start(email) {
    $('gate').hidden = true; $('app').hidden = false; $('who').textContent = email;
    $('sample-note').hidden = !SAMPLE;
    [catalog, schema, list] = await Promise.all([
      catalog ?? fetch('/products/catalog.json').then(r => r.json()).catch(() => ({ products: [] })),
      schema ?? fetch('/products/design-schema.json').then(r => r.json()).catch(() => ({ products: {} })),
      list ?? import('./list.js').then(m => m.default({ h })),
    ]);
    show();
  }
  window.addEventListener('hashchange', () => { if (!$('app').hidden) { clearToast(); show(); scrollTo(0, 0); } });

  /* ── Designs, shared by orders and the Designs tab ── */
  const product = (slug) => catalog.products.find(p => p.slug === slug);
  const openUrl = (slug, settings) => (product(slug)?.customizer && settings ? `${product(slug).customizer}#${new URLSearchParams(settings)}` : null);
  /** What to make and pack. An option that came after the order was placed shows its standard choice. */
  function picked(slug, details) {
    const made = (details ?? []).filter(d => d.role !== 'preview'), options = product(slug)?.options ?? [];
    const later = options.filter(o => !(details ?? []).some(d => d.key === o.id)).map((o) => {
      const c = o.choices.find(x => x.default) ?? o.choices.find(x => !x.soon);
      return c && { key: o.id, label: o.label, text: `${c.label} (standard)`, choice: c, later: true };
    }).filter(Boolean);
    for (const f of schema.products[slug]?.fields ?? []) {
      if (f.default == null || f.kind !== 'number' || (details ?? []).some(d => d.key === f.key)) continue;
      later.push({ key: f.key, label: f.label, text: `${f.default * (f.scale ?? 1)}${f.unit ?? ''} (standard)`, later: true });
    }
    const known = (d) => options.find(o => o.id === d.key)?.choices.find(c => c.label === d.text);
    return [...made.map(d => ({ ...d, choice: known(d) })), ...later];
  }
  /** One choice in words: { label, text, choice }. No value: the standard one. */
  function choiceOf(slug, key, value) {
    const o = product(slug)?.options.find(x => x.id === key), f = schema.products[slug]?.fields.find(x => x.key === key);
    if (o) { const c = o.choices.find(x => x.id === value) ?? o.choices.find(x => x.default) ?? o.choices.find(x => !x.soon); return { label: o.label, text: c?.label ?? '', choice: c }; }
    return f ? { label: f.label, text: value == null && f.default == null ? '' : `${(value ?? f.default) * (f.scale ?? 1)}${f.unit ?? ''}` } : { label: key, text: String(value ?? '') };
  }
  const swatch = (c) => (c?.swatch ? h('i', { className: 'dot', style: `background:${c.accent && c.accent !== c.swatch ? `linear-gradient(90deg, ${c.swatch} 60%, ${c.accent} 60%)` : c.swatch}` }) : null);
  const picksLine = (slug, details) => picked(slug, details).filter(d => !d.later && !(d.key === 'look' && d.text === '1')).map(d => (d.key === 'look' ? `Look ${d.text}` : d.label === 'Case color' ? `Case ${d.text.toLowerCase()}` : d.text)).join(' · ');
  function specs(slug, details) {
    const made = picked(slug, details), seen = (details ?? []).filter(d => d.role === 'preview');
    const li = (d) => h('li', {}, h('b', {}, `${d.label} `), d.text);
    return [
      made.length ? h('dl', { className: 'picks' }, made.map(d => h('div', {}, h('dt', {}, d.label), h('dd', { className: d.key === 'seed' ? 'seed' : '' }, swatch(d.choice), d.text)))) : null,
      seen.length ? h('details', { className: 'more' }, h('summary', {}, 'Preview picks, not part of the order'), h('div', {}, h('ul', { className: 'specs' }, seen.map(li)))) : null,
    ];
  }
  const designLinks = (id, slug, settings) => (id ? h('div', { className: 'row' },
    openUrl(slug, settings) ? h('a', { className: 'link', href: openUrl(slug, settings), target: '_blank', rel: 'noopener' }, 'Open in 3D') : null,
    SAMPLE ? null : h('a', { className: 'link', href: `/api/admin/designs/${id}/file`, download: '' }, 'Design file')) : null);

  /* ── Shipping label: see the price, buy it, print it ── */
  function labelBox(o, reload) {
    const box = h('div', { className: 'label-box' });
    const refunded = o.status === 'refunded';   // nothing to send, so the label can only be cancelled
    const bought = (l) => [
      h('p', {}, `Label: ${l.service}, ${money(l.cents)}`, h('span', { className: 'sub' }, ` · ${l.number}`)),
      refunded ? h('p', { className: 'note' }, 'This order was refunded. If the label was not used, cancel it to get the postage back.') : null,
      h('div', { className: 'row' },
        l.url && !refunded ? h('a', { className: 'btn primary', href: l.url, target: '_blank', rel: 'noopener noreferrer' }, 'Print label') : null,
        l.qr && !refunded ? h('a', { className: 'btn', href: l.qr, target: '_blank', rel: 'noopener noreferrer' }, 'Post office code') : null,
        action('Cancel label', async () => {
          await api(`orders/${o.id}/label/cancel`, {}); await reload();
          return 'Label cancelled. The refund can take a few weeks.';
        }, { confirm: 'Cancel and ask for a refund?' })),
      l.qr && !refunded ? h('p', { className: 'sub' }, 'No printer? Show the post office code at the counter, and they print the label.') : null,
    ];
    if (o.label_url) {
      box.append(...bought({ service: o.label_service, cents: o.label_cents, number: o.tracking_number, url: o.label_url, qr: o.label_qr_url }).filter(Boolean));
      return box;
    }
    const oz = h('input', { type: 'number', min: 0.1, step: 0.1, inputMode: 'decimal', placeholder: 'Estimate', 'aria-label': 'Packed weight in ounces' });
    const out = h('div', { role: 'status' });
    const price = action('Get label price', async () => {
      const q = await api(`orders/${o.id}/label`, oz.value ? { weightOz: Number(oz.value) } : {});
      if (q.bought) { await reload(); return 'This order already has its label.'; }
      out.replaceChildren(
        h('p', {}, `${q.service}, ${money(q.cents)} at ${q.weightOz} oz`),
        h('p', { className: 'sub' }, [q.asPicked ? null : `The buyer picked ${o.shipping_service}, which is not on offer now.`,
          q.test ? 'Test mode: this label is free and only a sample.' : `The buyer paid ${money(o.shipping_cents, o.currency)} for shipping.`].filter(Boolean).join(' ')),
        action(`Buy label, ${money(q.cents)}`, async () => {
          await api(`orders/${o.id}/label/buy`, { shipment: q.shipment, rate: q.rate, cents: q.cents }); await reload();
          return `${ref(o.id)} has its label. Print it, then ship.`;
        }, { primary: true, confirm: q.test ? 'Get the sample label?' : `Spend ${money(q.cents)}?` }));
    });
    box.append(h('div', { className: 'row' }, h('label', { className: 'oz' }, oz, ' oz packed'), price), out);
    return box;
  }

  /* ── Orders ── */
  const ORDER_VIEWS = [['pack', 'To pack'], ['packed', 'Packed'], ['shipped', 'Shipped'], ['refunded', 'Refunded'], ['unpaid', 'Not paid'], ['all', 'All']];
  const STATUS = { pending: 'Checkout started', paid: 'Paid', fulfilled: 'Packed', shipped: 'Shipped', cancelled: 'Cancelled', refunded: 'Refunded' };
  let orderView = 'pack';
  const EMPTY = {
    pack: ['Nothing to pack', 'Paid orders land here, oldest first.'], packed: ['Nothing packed', 'Mark an order as packed and it waits here for its label.'],
    shipped: ['Nothing shipped yet', 'Orders move here when you add a tracking number.'], refunded: ['No refunds', 'Full refunds made in Stripe show here.'],
    unpaid: ['No open checkouts', 'Started and cancelled checkouts show here.'], all: ['No orders yet', 'The first checkout shows up here.'],
  };

  function orderDetail(o) {
    const a = o.shipping_address;
    const post = (path, body, said) => async () => { const r = await api(`orders/${o.id}/${path}`, body); await show(); return typeof said === 'function' ? said(r) : said; };
    const kids = [
      h('div', { className: 'top' }, stateTags(o),
        h('span', {}, money(o.total_cents, o.currency), h('span', { className: 'sub' }, ` · ${when(o.created_at)}`))),
      o.items.map(i => h('div', { className: 'item' },
        h('h3', {}, `${i.qty} × ${i.name}`, i.preorder ? h('span', { className: 'sub' }, ' · pre-order') : null),
        i.details ? specs(i.slug, i.details) : i.description ? h('p', { className: 'sub' }, i.description) : null,
        designLinks(i.design, i.slug, i.settings))),
    ];
    if (a || o.email) {
      kids.push(h('address', { className: 'item' }, [o.shipping_name, a?.line1, a?.line2, [a?.city, a?.state, a?.postal_code].filter(Boolean).join(' '), a?.country].filter(Boolean).join(', '),
        o.email ? h('div', {}, h('a', { href: `mailto:${o.email}` }, o.email)) : null,
        o.shipping_service ? h('div', { className: 'sub' }, `Buyer picked ${o.shipping_service}`) : null));
    }
    if (o.tracking_number) kids.push(h('p', { className: 'sub' }, `${o.tracking_carrier ?? ''} ${o.tracking_number}`.trim()));
    if (o.refunded_cents) kids.push(h('p', { className: 'sub' }, `Refunded ${money(o.refunded_cents, o.currency)}`));
    if (o.cancel_reason) kids.push(h('p', { className: 'sub' }, `Reason: ${o.cancel_reason}`));

    if (o.waiting) kids.push(h('div', { className: 'row' }, action('Ready to pack', post('release', {}, `${ref(o.id)} moved to the orders to pack`), { primary: true })));
    else if (['paid', 'fulfilled', 'shipped'].includes(o.status)) {
      const label = o.status !== 'shipped' && a ? labelBox(o, show) : null;
      const carrier = h('select', { 'aria-label': 'Carrier' }, ['USPS', 'UPS', 'FedEx', 'DHL', 'Canada Post'].map(c => h('option', { value: c, selected: c === o.tracking_carrier }, c)));
      const num = h('input', { placeholder: 'Tracking number', 'aria-label': 'Tracking number', value: o.tracking_number ?? '', autocomplete: 'off' });
      const send = (resend) => async () => {
        if (!num.value.trim()) { num.focus(); throw new Error('Type the tracking number first.'); }
        const r = await api(`orders/${o.id}/ship`, { carrier: carrier.value, number: num.value.trim(), resend });
        await show();
        return r.emailed ? `${ref(o.id)} shipped, and the buyer has an email` : `${ref(o.id)} saved. No email was sent.`;
      };
      const form = h('div', { className: 'row' }, carrier, num,
        o.status === 'shipped' ? [action('Save', send(false)), action('Save and email again', send(true), { confirm: 'Email the buyer?' })]
          : action('Ship and email buyer', send(false), { primary: true, confirm: summary?.email === false ? null : 'Email the buyer?' }));
      if (o.status === 'paid') kids.push(h('div', { className: 'row' }, action('Mark as packed', post('fulfil', {}, `${ref(o.id)} is packed`), { primary: true })));
      kids.push(o.status === 'fulfilled' ? [label, form].filter(Boolean) : h('details', { className: 'more' }, h('summary', {}, o.status === 'shipped' ? 'Change tracking' : 'Ship it now'), h('div', {}, label, form)));
    }
    else if (o.status === 'refunded' && o.label_url) kids.push(labelBox(o, show));
    const notes = h('textarea', { value: o.notes ?? '', maxLength: 2000, 'aria-label': `Private note on ${ref(o.id)}`, placeholder: 'Only you see this' });
    kids.push(h('details', { className: 'more', open: !!o.notes }, h('summary', {}, o.notes ? 'Note' : 'Add a note'), h('div', {}, notes,
      h('div', { className: 'row' }, action('Save note', async () => { await api(`orders/${o.id}/notes`, { notes: notes.value }); return 'Note saved'; }),
        o.stripe_payment_intent_id?.startsWith('pi_') ? h('a', { className: 'link', target: '_blank', rel: 'noopener noreferrer', href: `https://dashboard.stripe.com/${o.livemode ? '' : 'test/'}payments/${encodeURIComponent(o.stripe_payment_intent_id)}` }, 'Payment and refunds in Stripe') : null))));
    return kids;
  }
  const stateTags = (o) => h('span', { className: 'row' },
    h('span', { className: `tag${o.waiting ? ' wait' : ''}` }, o.waiting ? 'Pre-order' : STATUS[o.status] ?? o.status),
    o.livemode ? null : h('span', { className: 'tag test' }, 'Test'));
  const orderTable = (label, orders, mixed = false) => list({
    label, rows: orders, title: (o) => ref(o.id), detail: orderDetail,
    columns: [
      { label: 'Order', cell: (o) => h('span', { className: 'ref' }, ref(o.id)) },
      { label: 'What', fill: true, cell: (o) => o.items.map(i => h('div', { className: 'what' }, h('div', { className: 'cut' }, `${i.qty} × ${i.name}`),
        i.details ? h('div', { className: 'cut sub' }, picksLine(i.slug, i.details)) : null)) },
      mixed && { label: 'State', cell: stateTags },
      { label: 'Buyer', wide: true, cell: (o) => o.shipping_name ?? o.email ?? '' },
      { label: 'Total', wide: true, num: true, cell: (o) => money(o.total_cents, o.currency) },
      { label: 'Placed', wide: mixed, cell: (o) => h('span', { className: 'when' }, day(o.created_at)) },
    ].filter(Boolean),
  });

  let printTab = null, workTab = null;
  const VIEWS = {
    async orders(fresh) {
      const [{ orders }] = await Promise.all([api(`orders?view=${orderView}`), fresh]);
      return [
        h('div', { className: 'seg', role: 'group', 'aria-label': 'Which orders' }, ORDER_VIEWS.map(([id, label]) =>
          h('button', { type: 'button', 'aria-pressed': String(id === orderView), onclick: () => { orderView = id; show(); } }, label,
            summary?.orders[id] ? h('span', { className: 'n' }, String(summary.orders[id])) : null))),
        orders.length ? orderTable(ORDER_VIEWS.find(([id]) => id === orderView)[1], orders, ['all', 'unpaid'].includes(orderView)) : empty(...EMPTY[orderView]),
      ];
    },

    async preorders(fresh) {
      const [{ waiting, interest }, { orders }] = await Promise.all([api('preorders'), api('orders?view=preorder'), fresh]);
      const open = catalog.products.filter(p => p.status === 'preorder').map(p => p.name);
      return [
        h('p', { className: 'sub' }, open.length ? `Open for pre-order now: ${open.join(', ')}.` : 'No product is open for pre-order now. Paid pre-orders wait here until you release them.'),
        waiting.length ? h('div', { className: 'grid' }, waiting.map(w => h('section', { className: 'card' },
          h('h3', {}, w.name), h('p', { className: 'sub' }, `${plural(w.units, 'piece')} in ${plural(w.orders, 'order')}, oldest from ${day(w.oldest)}`),
          action(`Release ${w.orders === 1 ? 'it' : `all ${w.orders}`}`, async () => { const r = await api('preorders/release', { slug: w.slug }); await show(); return `${plural(r.released, 'order')} moved to the orders to pack${r.released < w.orders ? `. ${w.orders - r.released} also wait for another product: release them one by one` : ''}`; }, { confirm: 'Move them to pack?' })))) : null,
        orders.length ? orderTable('Waiting pre-orders', orders) : null,
        waiting.length ? null : empty('No waiting pre-orders', 'When a product is on pre-order, its paid orders wait here.'),
        interest.length ? h('section', { className: 'card' }, h('h3', {}, 'People waiting to hear'), h('p', { className: 'sub' }, 'Confirmed on the email list, by the product they asked about.'),
          h('ul', { className: 'specs' }, interest.map(i => h('li', {}, h('b', {}, `${product(i.slug)?.name ?? i.slug} `), String(i.people))))) : null,
      ];
    },

    // Work to batch across orders (work.js, with the rules in print/batch.mjs).
    async work(fresh) {
      workTab ??= (await import('./work.js')).default({ h, api, action, show, ref, plural, empty, list, choiceOf, swatch, orderDetail });
      return workTab(fresh);
    },

    // The print queue has its own file (print.js), loaded the first time it is opened.
    async print(fresh) {
      printTab ??= (await import('./print.js')).default({ h, api, action, show, toast, when, ref, plural, empty, list, SAMPLE });
      return printTab(fresh);
    },

    async designs() {
      const { designs, totals } = await api('designs');
      if (!designs.length) return [empty('No saved designs yet', 'A design lands here when someone copies its link, puts it in the cart or orders it.')];
      return [
        h('div', { className: 'grid' }, totals.map(t => h('section', { className: 'card' }, h('h3', {}, t.product_name), h('div', { className: 'facts' },
          [['designs', 'Designs'], ['shares', 'Shared'], ['carts', 'In carts'], ['ordered', 'Ordered']].map(([k, label]) => h('div', {}, h('b', {}, String(t[k])), h('span', {}, label))))))),
        h('h2', {}, 'Latest'),
        list({
          label: 'Latest designs', rows: designs, title: (d) => d.product_name,
          columns: [
            { label: 'Product', cell: (d) => d.product_name },
            { label: 'Design', fill: true, cell: (d) => h('div', { className: 'cut sub' }, picksLine(d.product_slug, d.details)) },
            { label: 'Ordered', num: true, cell: (d) => String(d.ordered) },
            { label: 'In carts', num: true, wide: true, cell: (d) => String(d.cart_count) },
            { label: 'Shared', num: true, wide: true, cell: (d) => String(d.share_count) },
            { label: 'Last seen', wide: true, cell: (d) => h('span', { className: 'when' }, day(d.last_seen_at)) },
          ],
          detail: (d) => [specs(d.product_slug, d.details),
            h('p', { className: 'sub' }, [`Last seen ${when(d.last_seen_at)}`, d.ordered && `ordered ${d.ordered}×`, d.cart_count && `in a cart ${d.cart_count}×`, d.share_count && `shared ${d.share_count}×`].filter(Boolean).join(' · ')),
            designLinks(d.id, d.product_slug, d.settings)],
        }),
      ];
    },

    async products() {
      const [{ batches }, { shown }, { filaments }, lineup, library] = await Promise.all([api('batches'), api('products'), api('filaments'), fetch('/products/lineup.json').then(r => r.json()), import('/products/filaments.js')]);
      const used = (id) => Object.entries(library.PRINTED).filter(([, options]) => JSON.stringify(options).includes(`"${id}"`)).map(([slug]) => lineup.products.find((p) => p.slug === slug)?.name.replace('Hyphi ', '')).join(', ');
      const isOn = (p) => shown.includes(p.slug), sold = (p) => catalog.products.find(c => c.slug === p.slug);
      const onSale = (p) => ({ available: 'On sale', preorder: 'Pre-order', 'coming-soon': 'Coming soon' }[sold(p)?.status] ?? 'Not in the shop');
      const view = (p) => h('a', { href: p.customizer, target: '_blank', rel: 'noopener' }, 'Open the customizer');
      return [
        h('p', { className: 'sub' }, 'Show or hide each customizer on the site. A hidden one still opens by its link.'),
        list({
          label: 'Products', rows: lineup.products, id: (p) => p.slug, title: (p) => p.name,
          columns: [
            { label: 'Product', cell: (p) => p.name },
            { label: 'On the site', cell: (p) => (isOn(p) ? 'Shown' : 'Hidden') },
            { label: 'Shop', wide: true, cell: onSale },
            { label: 'Left', num: true, cell: (p) => (batches[p.slug] ? String(batches[p.slug].left) : sold(p) ? 'No limit' : '') },
          ],
          detail: (p) => {
            const b = batches[p.slug], on = isOn(p);
            const flip = action(on ? 'Hide it' : 'Show it on the site', async () => {
              await api('products', { slug: p.slug, shown: !on }); await show();
              return `${p.name} is ${on ? 'hidden' : 'on the site'}`;
            }, { primary: !on, confirm: on ? null : 'Show it to everyone?' });
            const head = [h('p', { className: 'sub' }, [on ? 'Shown on the site' : 'Hidden', onSale(p), b && `${b.taken} taken`, b && (b.left > 0 ? `${b.left} left` : 'sold out')].filter(Boolean).join(' · ')),
              h('div', { className: 'row' }, flip, view(p))];
            if (!sold(p)) return head;
            const size = h('input', { type: 'number', min: 0, step: 1, inputMode: 'numeric', value: b ? b.cap : '', placeholder: 'No limit' });
            const save = (restart) => async () => {
              const cap = size.value === '' ? null : Number(size.value);
              await api('batches', { slug: p.slug, cap, restart }); await show();
              return cap === null ? `${p.name} has no limit` : `${p.name}: ${restart ? 'new batch of' : 'batch of'} ${cap}`;
            };
            return [...head, h('label', { className: 'field' }, 'Batch size', size),
              h('p', { className: 'sub' }, 'Shoppers never see this number. At zero left, the product shows Sold out.'),
              h('div', { className: 'row' }, action('Save', save(false)), b ? action('Start a new batch', save(true), { confirm: 'Count from zero?' }) : null)];
          },
        }),
        h('h2', {}, 'Filament'),
        h('p', { className: 'sub' }, 'Switch a roll off when it runs out. Its colors then show as out of stock on the site.'),
        list({
          label: 'Filament', rows: Object.entries(library.ROLLS).map(([id, r]) => ({ id, ...r, here: library.hasRoll(id, filaments) })), id: (r) => r.id, title: (r) => `${r.maker} ${r.name}`,
          columns: [
            { label: 'Color', cell: (r) => h('span', { className: 'roll' }, swatch({ swatch: r.hex }), r.name) },
            { label: 'Type', cell: (r) => r.material },
            { label: 'Stock', cell: (r) => library.placeOf(r.id, filaments) },
            { label: 'Maker', wide: true, cell: (r) => r.maker },
            { label: 'Used on', wide: true, cell: (r) => used(r.id) },
          ],
          detail: (r) => [
            h('p', { className: 'sub' }, [r.maker, r.line, r.material, r.sheet.length ? `roll ${r.sheet.join(' and ')} on your sheet` : null].filter(Boolean).join(' · ')),
            r.note ? h('p', { className: 'sub' }, r.note) : null,
            h('p', { className: 'sub' }, r.from === 'photo' ? 'Color read from a photo of your print.' : 'Color is an estimate.'),
            h('div', { className: 'row' }, action(r.here ? 'It ran out' : library.placeOf(r.id, filaments) === 'On the way' ? 'It arrived' : 'It is in stock', async () => { await api('filaments', { id: r.id, inStock: !r.here }); await show(); return `${r.name} is ${r.here ? 'out' : 'in stock'}`; }, { primary: !r.here })),
          ],
        }),
      ];
    },

    async email() {
      const s = await api('summary');
      const { people } = s.review ? await api('review') : { people: [] };
      const c = s.campaign, n = s.subscribers;
      const erase = h('input', { type: 'email', placeholder: 'their@email.com', 'aria-label': 'Email to erase', autocomplete: 'off' });
      const which = h('select', { 'aria-label': 'Which people' }, [['', 'Everyone'], ['confirmed', 'Confirmed'], ['pending', 'Not confirmed yet'], ['unsubscribed', 'Unsubscribed'], ['bounced', 'Bounced']].map(([v, l]) => h('option', { value: v }, l)));
      const review = (p, act, said) => async () => { await api('subscribers/review', { email: p.email, action: act }); await show(); return said; };
      return [
        h('div', { className: 'facts' }, [['confirmed', 'Confirmed'], ['pending', 'Pending'], ['unsubscribed', 'Left'], ['bounced', 'Bounced']].map(([k, l]) => h('div', {}, h('b', {}, String(n[k] ?? 0)), h('span', {}, l)))),
        h('p', { className: 'sub' }, !s.email ? 'Brevo is not connected yet, so no email goes out from the shop.'
          : c.ready ? `Newsletters are ready to send. ${plural(c.recipients, 'person', 'people')} would take ${plural(c.days, 'day')} on Brevo's free plan.` : `Newsletters are blocked: ${c.reason}`),
        people.length ? h('h2', {}, 'Needs your decision') : null,
        people.length ? h('p', { className: 'sub' }, 'They joined through Mailchimp and have no welcome email on record. Nothing goes out unless you press Send welcome.') : null,
        people.length ? list({
          label: 'People who need your decision', rows: people, id: (p) => String(people.indexOf(p)), title: (p) => p.email,
          columns: [{ label: 'Email', fill: true, cell: (p) => h('span', { className: 'cut' }, p.email) }, { label: 'Joined', cell: (p) => h('span', { className: 'when' }, day(p.signup_at)) }],
          detail: (p) => [h('p', { className: 'sub' }, `Joined ${day(p.signup_at)}. ${p.review_note ?? ''}`),
            h('div', { className: 'row' }, action('Send welcome', review(p, 'welcome', `Welcome sent to ${p.email}`), { confirm: 'Send the email?' }), action('Skip', review(p, 'dismiss', 'Skipped')))],
        }) : null,
        h('section', { className: 'card' }, h('h3', {}, 'Download the list'), h('div', { className: 'row' }, which,
          action('Download CSV', async () => {
            if (SAMPLE) return 'There is no real list in the sample';
            const res = await fetch(`/api/admin/subscribers.csv?status=${which.value}`);
            if (!res.ok) throw new Error('The download did not work. Try again.');
            const a = h('a', { href: URL.createObjectURL(await res.blob()), download: `hyphi-subscribers-${new Date().toISOString().slice(0, 10)}.csv` });
            a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }))),
        h('section', { className: 'card' }, h('h3', {}, 'Sync with Brevo'), h('p', { className: 'sub' }, 'Sends Brevo the people and unsubscribes it does not have yet. It happens on its own when someone joins or leaves; press this after a Brevo outage.'),
          h('div', { className: 'row' }, action('Sync now', async () => { const r = await api('subscribers/resync', {}); return `Synced ${r.synced} of ${r.candidates}`; }))),
        h('section', { className: 'card' }, h('h3', {}, 'Erase a person'), h('p', { className: 'sub' }, 'Removes them from the list and from Brevo for good. Their orders stay.'),
          h('div', { className: 'row' }, erase, action('Erase', async () => {
            const r = await api('subscribers/erase', { email: erase.value.trim() }); erase.value = ''; await show();
            return r.erased ? 'Erased' : 'That address is not on the list';
          }, { confirm: 'Erase for good?' }))),
      ];
    },
  };

  api('session').then(({ email }) => (setupToken() ? showGate() : start(email)), (e) => {
    google = !!e.data?.google;
    showGate();
    const why = new URLSearchParams(location.search).get('google');
    if (why) {
      history.replaceState(null, '', location.pathname);
      $('gate-msg').textContent = Object.hasOwn(GOOGLE_SAYS, why) ? GOOGLE_SAYS[why] : GOOGLE_SAYS.failed;
    }
    if (e.status !== 401) $('gate-msg').textContent = e.message;
  });
})();
