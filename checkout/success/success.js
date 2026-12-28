/* Order result page. Stripe sends the buyer here with ?session_id=cs_...
 * We ask /api/order-status, which also captures or releases the card hold
 * (see netlify/functions/lib/settle.mjs), and show the matching message.
 * The cart is cleared only when the order went through or is confirming.
 */
(() => {
  const CART_KEY = 'hyphi-cart-v1';
  const main = document.querySelector('.order-result');
  const TITLES = { loading: 'Your order', paid: 'Order received', pending: 'Confirming your payment', shipping: 'Not charged', unpaid: 'Checkout not finished', error: 'Order details did not load' };
  const show = (name) => {
    main.dataset.state = name;
    for (const s of main.querySelectorAll('[data-show]')) s.hidden = s.dataset.show !== name;
    document.title = `${TITLES[name]} - Hyphi`;
    // The heading of the result takes the focus, so a screen reader reads it.
    if (name === 'loading') return;
    const heading = main.querySelector(`[data-show="${name}"] h1`);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };
  const clearCart = () => {
    localStorage.removeItem(CART_KEY);
    // shop.js redraws the cart badge on this event.
    document.dispatchEvent(new CustomEvent('hyphi:cart', { detail: [] }));
  };

  // Order summary from /api/order-status (lib/summary.mjs). Built with
  // textContent only, so nothing from the server is read as HTML.
  const money = (amount, currency) => {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.toUpperCase() }).format(amount / 100);
    } catch {
      return `${(amount / 100).toFixed(2)} ${currency.toUpperCase()}`;
    }
  };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  // Catalog for the lit previews (colors, shapes). The page works without it.
  const catalogReady = fetch('/products/catalog.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  const glow = (item, catalog, opts) => (window.HyphiGlow && item.slug ? window.HyphiGlow.render(item, catalog, opts) : null);

  /** Each ordered item, drawn as configured and switched on. */
  function renderStage(section, order, catalog) {
    const slot = section.querySelector('[data-stage-slot]');
    if (!slot || !catalog) return;
    const figures = [];
    for (const item of order.items) {
      const art = glow(item, catalog);
      if (!art) continue;
      const fig = el('figure', 'glow-item');
      fig.style.setProperty('--n', figures.length);
      const cap = el('figcaption');
      cap.append(el('span', 'glow-name', item.name.replace(/ \(pre-order\)$/, '')));
      if (item.qty > 1) cap.append(el('span', 'glow-qty', `×${item.qty}`));
      fig.append(art, cap);
      figures.push(fig);
    }
    if (!figures.length) return;
    slot.replaceChildren(...figures);
    slot.dataset.count = String(Math.min(figures.length, 3));
    main.classList.add('has-stage');
  }

  function renderOrder(section, order, catalog) {
    renderStage(section, order, catalog);
    if (order?.ref) for (const r of section.querySelectorAll('[data-ref]')) r.textContent = ` · #${order.ref}`;
    const slot = section.querySelector('[data-order-slot]');
    const tpl = document.getElementById('order-card');
    if (!slot || !tpl || !order?.items?.length) return;
    const card = tpl.content.firstElementChild.cloneNode(true);
    const count = order.items.reduce((n, i) => n + i.qty, 0);
    card.querySelector('[data-count]').textContent = `${count} ${count === 1 ? 'item' : 'items'}`;
    const list = card.querySelector('.order-items');
    for (const item of order.items) {
      const li = el('li', 'order-item');
      const thumb = el('div', 'order-thumb');
      const mini = glow(item, catalog, { small: true });
      if (mini) thumb.append(mini);
      else if (item.image && item.image.startsWith('/')) {
        const img = el('img');
        img.src = item.image;
        img.alt = '';
        img.loading = 'lazy';
        thumb.append(img);
      }
      if (item.qty > 1) thumb.append(el('span', 'order-qty', `×${item.qty}`));
      const info = el('div', 'order-info');
      info.append(el('span', 'order-name', item.name));
      if (item.details) info.append(el('span', 'order-details', item.details));
      li.append(thumb, info, el('span', 'order-price', money(item.amount, order.currency)));
      list.append(li);
    }
    const totals = card.querySelector('.order-totals');
    const row = (label, value, cls) => {
      const wrap = el('div', cls);
      wrap.append(el('dt', null, label), el('dd', null, value));
      totals.append(wrap);
    };
    row('Subtotal', money(order.subtotal, order.currency));
    if (order.shipping) row(order.shipping.name, money(order.shipping.amount, order.currency));
    if (order.tax > 0) row('Tax', money(order.tax, order.currency));
    row('Total', money(order.total, order.currency), 'order-total');
    slot.replaceChildren(card);
  }

  const VIEW = { paid: 'paid', pending: 'pending', not_charged: 'shipping', open: 'unpaid', expired: 'unpaid' };

  async function check(attempt = 0) {
    const id = new URLSearchParams(location.search).get('session_id');
    if (!id) return show('error');
    let data;
    try {
      const res = await fetch(`/api/order-status?session_id=${encodeURIComponent(id)}`, { cache: 'no-store' });
      data = await res.json();
    } catch {
      data = { state: 'error' };
    }
    // Card payments settle in a second or two; give a pending one a few more tries.
    if (data.state === 'pending' && attempt < 4) return setTimeout(() => check(attempt + 1), 1500 * (attempt + 1));
    if (data.state === 'paid' || data.state === 'pending') clearCart();
    // A hold released for another reason (not shipping) reads as an unfinished checkout.
    if (data.state === 'not_charged' && data.reason !== 'shipping') return show('unpaid');
    const view = VIEW[data.state] ?? 'error';
    if (data.order) renderOrder(main.querySelector(`[data-show="${view}"]`), data.order, await catalogReady);
    show(view);
    if (data.state === 'paid' && data.order) trackPurchase(data.order);
  }

  /** One purchase event per order, even if the page is opened again. No name, email, address or seed. */
  function trackPurchase(order) {
    const key = `hyphi-tracked-${order.ref}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { /* still send it */ }
    window.HyphiTrack?.('purchase', {
      transaction_id: order.ref, currency: order.currency.toUpperCase(), value: order.total / 100,
      tax: order.tax / 100, shipping: (order.shipping?.amount ?? 0) / 100,
      items: order.items.map(i => ({ item_id: i.slug, item_name: i.name, price: i.amount / 100 / i.qty, quantity: i.qty })),
    });
  }

  // Test mode only: /checkout/success/?demo shows a sample paid order with one
  // of each product, to check the lit previews without placing an order.
  async function demo() {
    const catalog = await catalogReady;
    if (!catalog?.testMode) return check();
    // Any option can be set in the address, e.g. ?demo&color=red&finish=textured&blooms=3&solid=cube
    const q = new URLSearchParams(location.search);
    const pick = { 'glow-flora-clip': { color: 'pink', finish: 'holographic' }, 'glow-flora-home': { blooms: '5', pot: 'terracotta' }, 'smart-sprout': { solid: 'icosa' } };
    for (const opts of Object.values(pick)) for (const k of Object.keys(opts)) if (q.get(k)) opts[k] = q.get(k);
    const items = catalog.products.map(p => ({ name: p.name, details: 'Sample order', qty: 1, amount: p.price, slug: p.slug, options: pick[p.slug] ?? {} }));
    const subtotal = items.reduce((n, i) => n + i.amount, 0);
    const order = { ref: 'DEMO0000', currency: catalog.currency, items, subtotal, shipping: { name: 'Sample shipping', amount: 650 }, tax: 0, total: subtotal + 650 };
    renderOrder(main.querySelector('[data-show="paid"]'), order, catalog);
    show('paid');
  }

  main.querySelector('[data-retry]')?.addEventListener('click', () => { show('loading'); check(); });
  if (new URLSearchParams(location.search).has('demo')) demo(); else check();
})();
