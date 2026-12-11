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
    show(VIEW[data.state] ?? 'error');
  }

  main.querySelector('[data-retry]')?.addEventListener('click', () => { show('loading'); check(); });
  check();
})();
