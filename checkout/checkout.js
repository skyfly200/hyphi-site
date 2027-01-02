/* Embedded Stripe checkout with live shipping rates.
 *
 * 1. Send the cart ({slug, qty, options, design}) to /api/checkout, which prices
 *    it from the catalog and returns the session's client secret.
 * 2. Mount Stripe's embedded form.
 * 3. When the buyer finishes their shipping address, ask /api/shipping-options
 *    to quote EasyPost and update the session; runServerUpdate then refreshes
 *    the form with the new shipping choices.
 * This follows Stripe's "Dynamically customize shipping options" guide
 * (embedded form variant).
 *
 * If no shipping price can be found, the server expires the session (so the
 * $0 placeholder can't be paid) and this page hides the form, says why in
 * plain words, and offers to start over with the same cart.
 *
 * If this script never gets as far as the shipping update, the server still
 * protects the buyer: payment is only a card hold, and the capture step
 * (netlify/functions/lib/settle.mjs) releases it when shipping wasn't priced.
 */
(() => {
  const CART_KEY = 'hyphi-cart-v1';
  const BUYABLE = new Set(['available', 'preorder']);
  const status = document.querySelector('.checkout-status');
  const formEl = document.getElementById('checkout-form');
  const note = document.querySelector('.checkout-note');

  // Messages for problems found in the browser. Server errors bring their own.
  const MSG = {
    noStripe: "The payment form couldn't load. If you use an ad or script blocker, allow js.stripe.com for this site, then try again.",
    offline: "We couldn't reach checkout. Check your internet connection and try again.",
    empty: 'Your cart is empty.',
    shippingNetwork: "We lost the connection while working out shipping, so we stopped checkout before any payment. Please try again.",
    shippingGeneric: "We couldn't get a shipping price, so we stopped checkout before any payment. Please try again.",
    payFailed: "Your payment didn't go through, and you haven't been charged. Please press Pay again.",
  };

  // Never hidden, only emptied: a screen reader skips text that arrives in an element it couldn't see before.
  const say = (text) => { status.textContent = text; status.style.margin = text ? '' : '0'; };

  /** Show a message with up to two actions in place of the form. */
  function stopCheckout(message, { retry = 'Try again', shop = true } = {}) {
    formEl.hidden = true;
    if (note) note.hidden = true;
    say(message);
    status.classList.add('is-error');
    document.querySelector('.checkout-actions')?.remove();
    const actions = document.createElement('div');
    actions.className = 'actions checkout-actions';
    if (retry) {
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'btn-primary';
      again.textContent = retry;
      again.addEventListener('click', () => location.reload());
      actions.append(again);
    }
    if (shop) {
      const back = document.createElement('a');
      back.className = 'btn-ghost';
      back.href = '/#products';
      back.textContent = 'Back to products';
      actions.append(back);
    }
    status.after(actions);
    status.focus?.();
  }

  // Storage can be blocked (then every read throws) or hold something damaged.
  const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  // This tab's own open checkout, so a reload closes it instead of opening a second one.
  const OPEN_KEY = 'hyphi-open-checkout';
  const lastCheckout = () => { try { return sessionStorage.getItem(OPEN_KEY) ?? undefined; } catch { return undefined; } };
  const rememberCheckout = (secret) => { try { sessionStorage.setItem(OPEN_KEY, String(secret).split('_secret_')[0]); } catch { /* blocked: the old one runs out by itself */ } };

  const readCart = () => {
    try {
      const lines = JSON.parse(stored(CART_KEY));
      return Array.isArray(lines) ? lines.filter(l => typeof l?.slug === 'string') : [];
    } catch { return []; }
  };

  /** Errors that already say what happened, ready to show as is. */
  class ShownError extends Error {}
  // Stripe may wrap an error thrown inside runServerUpdate, so keep our own copy.
  let shippingError = '';
  const shippingFail = (message) => { shippingError = message; throw new ShownError(message); };

  async function updateShipping(sessionId, shippingDetails) {
    let res;
    try {
      res = await fetch('/api/shipping-options', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ checkout_session_id: sessionId, shipping_details: shippingDetails }),
      });
    } catch {
      shippingFail(MSG.shippingNetwork);
    }
    const result = await res.json().catch(() => null);
    if (!result) shippingFail(MSG.shippingGeneric);
    if (result.type === 'error') shippingFail(result.message || MSG.shippingGeneric);
    return result;
  }

  async function init() {
    if (typeof Stripe !== 'function') return stopCheckout(MSG.noStripe);

    let catalog;
    try { catalog = await (await fetch('/products/catalog.json', { cache: 'no-cache' })).json(); } catch { /* server checks anyway */ }
    // A cart saved before the catalog changed can hold options that no longer
    // exist (the Clip's old paper colors). Keep only options the catalog still
    // has; the rest fall back to the default choice, as on the product page.
    const tidy = (product, options = {}) => Object.fromEntries((product?.options ?? [])
      .filter(o => o.choices.some(c => c.id === options[o.id] && !c.soon))
      .map(o => [o.id, options[o.id]]));
    const items = readCart()
      .filter(l => !catalog || BUYABLE.has(catalog.products.find(p => p.slug === l.slug)?.status))
      .map(({ slug, qty, options, design }) => ({
        slug, qty, design,
        options: catalog ? tidy(catalog.products.find(p => p.slug === slug), options) : options,
      }));
    if (!items.length) return stopCheckout(MSG.empty, { retry: false });

    let data;
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items, newsletter: stored('hyphi-newsletter-optin') === 'yes', previous: lastCheckout() }),
      });
      data = await res.json().catch(() => ({}));
      if (!res.ok || !data.clientSecret) {
        // A cart problem (an item sold out, a bad option) can't be fixed by retrying.
        // data.detail is Stripe's own reason, sent only while the shop is in test mode.
        const msg = data.error || 'Checkout is not available right now. Please try again later.';
        return stopCheckout(data.detail ? `${msg} (Test mode, Stripe says: ${data.detail})` : msg,
          { retry: ['cart', 'closed', 'sold_out'].includes(data.code) ? false : 'Try again' });
      }
    } catch {
      return stopCheckout(MSG.offline);
    }

    rememberCheckout(data.clientSecret);
    let checkout, form;
    try {
      const stripe = Stripe(data.publishableKey);
      checkout = await stripe.initCheckoutFormSdk({ clientSecret: data.clientSecret });
      form = checkout.createForm();
      form.mount('#checkout-form');
    } catch (err) {
      console.error('[checkout] form failed to load', err);
      return stopCheckout(MSG.noStripe);
    }
    const ready = data.test ? 'Test mode: no real charges. Card 4242 4242 4242 4242.' : '';
    say(ready);

    // Stripe needs a confirm handler, or the Pay button does nothing
    // ("Unhandled checkout form confirm event"). Wait for any shipping quote
    // still running, so the buyer pays for a real rate, then confirm.
    let quoting = Promise.resolve();
    form.on('confirm', async (event) => {
      try {
        await quoting;
        const loaded = await checkout.loadActions();
        if (loaded.type !== 'success') throw new Error('loadActions failed');
        const result = await loaded.actions.confirm({ formConfirmEvent: event });
        // A declined card comes back here; the form shows its own message.
        if (result?.type === 'error') console.warn('[checkout] confirm', result.error?.message);
      } catch (err) {
        console.error('[checkout] confirm failed', err);
        say(MSG.payFailed);
      }
    });

    let addressKey = '';
    form.on('change', async ({ value, status: st }) => {
      if (!st?.shippingAddress?.complete) { addressKey = ''; return; }
      // Re-quote whenever the finished address changes, not only the first time.
      const a = value.shippingAddress?.address ?? {};
      const k = [a.country, a.postal_code, a.city, a.line1].join('|');
      if (k === addressKey) return;
      addressKey = k;
      say('Finding shipping options…');
      shippingError = '';
      let finished;
      quoting = new Promise(r => { finished = r; });
      try {
        const loaded = await checkout.loadActions();
        if (loaded.type !== 'success') throw new ShownError(MSG.shippingGeneric);
        const actions = loaded.actions;
        const done = await actions.runServerUpdate(() => updateShipping(actions.getSession().id, value.shippingAddress));
        if (done?.type === 'error') throw new Error(done.error?.message || 'runServerUpdate error');
        say(ready);
      } catch (err) {
        console.error('[checkout] shipping update failed', err);
        stopCheckout(shippingError || MSG.shippingGeneric, { retry: 'Start over' });
      } finally {
        finished();
      }
    });
  }

  init();
})();
