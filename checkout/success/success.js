/* Order result page. Stripe sends the buyer here with ?session_id=cs_...
 * We ask /api/order-status, which also captures or releases the card hold
 * (see netlify/functions/lib/settle.mjs), and show the matching message.
 * The cart is cleared only when the order went through or is confirming.
 */
(() => {
  const CART_KEY = 'hyphi-cart-v1';
  const main = document.querySelector('.order-result');
  const show = (name) => {
    main.dataset.state = name;
    for (const s of main.querySelectorAll('[data-show]')) s.hidden = s.dataset.show !== name;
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
  function renderOrder(section, order) {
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
      if (item.image && item.image.startsWith('/')) {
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
    if (data.order) renderOrder(main.querySelector(`[data-show="${view}"]`), data.order);
    show(view);
  }

  main.querySelector('[data-retry]')?.addEventListener('click', () => { show('loading'); check(); });
  check();
})();
