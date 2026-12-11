/* Embedded Stripe checkout with live shipping rates.
 *
 * 1. Send the cart ({slug, qty, options} only) to /api/checkout, which prices
 *    it from the catalog and returns the session's client secret.
 * 2. Mount Stripe's embedded form.
 * 3. When the buyer finishes their shipping address, ask /api/shipping-options
 *    to quote EasyPost and update the session; runServerUpdate then refreshes
 *    the form with the new shipping choices.
 * This follows Stripe's "Dynamically customize shipping options" guide
 * (embedded form variant).
 *
 * If no shipping price can be found, the server expires the session (so the
 * $0 placeholder can't be paid) and this page hides the form and offers a
 * Start over button, which makes a fresh session from the same cart.
 */
(() => {
  const CART_KEY = 'hyphi-cart-v1';
  const BUYABLE = new Set(['available', 'preorder']);
  const status = document.querySelector('.checkout-status');
  const say = (text) => { status.textContent = text; status.hidden = !text; };
  const stopCheckout = (message) => {
    document.getElementById('checkout-form').hidden = true;
    say(message);
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn-primary';
    again.textContent = 'Start over';
    again.addEventListener('click', () => location.reload());
    status.after(again);
  };

  const readCart = () => {
    try { return JSON.parse(localStorage.getItem(CART_KEY)) ?? []; } catch { return []; }
  };

  async function updateShipping(sessionId, shippingDetails) {
    const res = await fetch('/api/shipping-options', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ checkout_session_id: sessionId, shipping_details: shippingDetails }),
    });
    const result = await res.json().catch(() => ({ type: 'error', message: 'Could not get shipping options.' }));
    if (result.type === 'error') throw new Error(result.message);
    return result;
  }

  async function init() {
    if (typeof Stripe !== 'function') return say('Checkout could not load. Please refresh the page.');

    let catalog;
    try { catalog = await (await fetch('/products/catalog.json', { cache: 'no-cache' })).json(); } catch { /* server checks anyway */ }
    const items = readCart()
      .filter(l => !catalog || BUYABLE.has(catalog.products.find(p => p.slug === l.slug)?.status))
      .map(({ slug, qty, options }) => ({ slug, qty, options }));
    if (!items.length) return say('Your cart is empty.');

    let data;
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }),
      });
      data = await res.json().catch(() => ({}));
      if (!res.ok || !data.clientSecret) throw new Error(data.error || 'Checkout is not available right now.');
    } catch (err) {
      return say(err.message);
    }

    const stripe = Stripe(data.publishableKey);
    const checkout = await stripe.initCheckoutFormSdk({ clientSecret: data.clientSecret });
    const form = checkout.createForm();
    form.mount('#checkout-form');
    say(data.test ? 'Test mode: no real charges. Card 4242 4242 4242 4242.' : '');

    let addressDone = false;
    form.on('change', async ({ value, status: st }) => {
      if (st.shippingAddress?.complete && !addressDone) {
        addressDone = true;
        say('Finding shipping options…');
        const loaded = await checkout.loadActions();
        if (loaded.type !== 'success') return stopCheckout('Could not get a shipping price, so checkout has stopped and nothing was charged.');
        const actions = loaded.actions;
        try {
          await actions.runServerUpdate(() => updateShipping(actions.getSession().id, value.shippingAddress));
          say(data.test ? 'Test mode: no real charges. Card 4242 4242 4242 4242.' : '');
        } catch (err) {
          stopCheckout(err.message || 'Could not get a shipping price, so checkout has stopped and nothing was charged.');
        }
      } else if (!st.shippingAddress?.complete && addressDone) {
        addressDone = false;
      }
    });
  }

  init();
})();
