/* Hyphi shop: customizer, cart and Stripe Checkout hand-off.
 *
 * Product pages mark themselves with <main class="product" data-product="<slug>">.
 * Prices and options come from /products/catalog.json. The cart lives in
 * localStorage and only ever sends {slug, qty, options, design} to /api/checkout;
 * the Netlify Function re-prices everything from the same catalog. `design` is
 * the customizer's settings (seed, patterns, ...); it never changes the price.
 *
 * Customizer: each option in the catalog renders as a row of choices. The
 * current configuration is kept in the URL hash (#color=pink) so it can be
 * shared, it is remembered in this browser (products/designs.js), and every change fires a `hyphi:configure` event on document:
 *   document.addEventListener('hyphi:configure', e => e.detail)  // { slug, options, product }
 * That event is the hook for the 3D viewer (swapModel/swapTexture) later.
 */
(() => {
  const CATALOG_URL = '/products/catalog.json';
  const CHECKOUT_PAGE = '/checkout/';
  const CART_KEY = 'hyphi-cart-v1';
  // The "email me updates" box in the cart. Unticked by default; /checkout/ reads it.
  const OPTIN_KEY = 'hyphi-newsletter-optin';
  const BUYABLE = new Set(['available', 'preorder']);

  const track = (name, params) => window.HyphiTrack?.(name, params);
  const designs = window.HyphiDesigns;

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.flat().filter(k => k != null));
    return n;
  };

  let catalog;
  const fmt = (cents) => new Intl.NumberFormat(undefined, {
    style: 'currency', currency: catalog.currency.toUpperCase(),
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);

  const productBySlug = (slug) => catalog.products.find(p => p.slug === slug);
  const defaultChoice = (o) => o.choices.find(c => c.default) ?? o.choices.find(c => !c.soon);

  function resolve(product, options = {}) {
    let unit = product.price;
    const parts = [];
    const clean = {};
    for (const o of product.options ?? []) {
      const c = o.choices.find(x => x.id === options[o.id] && !x.soon) ?? defaultChoice(o);
      clean[o.id] = c.id;
      unit += c.delta ?? 0;
      parts.push(`${o.label}: ${c.label}`);
    }
    return { unit, options: clean, description: parts.join(' · ') };
  }

  /* ── Cart store ── */
  const cart = {
    read() {
      try { return JSON.parse(localStorage.getItem(CART_KEY)) ?? []; } catch { return []; }
    },
    write(lines) {
      localStorage.setItem(CART_KEY, JSON.stringify(lines));
      document.dispatchEvent(new CustomEvent('hyphi:cart', { detail: lines }));
    },
    // Two seeds are two pieces, so the design is part of what makes a line.
    key: (slug, options, design = {}) => `${slug}|${JSON.stringify(Object.entries({ ...design, ...options }).map(([a, b]) => [a, String(b)]).sort())}`,
    add(slug, options, qty = 1, design = null) {
      const lines = cart.read();
      const k = cart.key(slug, options, design);
      const max = productBySlug(slug)?.maxQty ?? 10;
      const hit = lines.find(l => cart.key(l.slug, l.options, l.design) === k);
      if (hit) hit.qty = Math.min(max, hit.qty + qty);
      else lines.push({ slug, options, qty: Math.min(max, qty), ...(design && { design }) });
      cart.write(lines);
      designs?.send(slug, { ...design, ...options }, 'cart');
      const p = productBySlug(slug);
      if (p) track('add_to_cart', gaCart([{ slug, options, qty }]));
    },
    set(i, qty) {
      const lines = cart.read();
      if (!lines[i]) return;
      if (qty <= 0) lines.splice(i, 1);
      else lines[i].qty = Math.min(productBySlug(lines[i].slug)?.maxQty ?? 10, qty);
      cart.write(lines);
    },
    // Drop lines for products that vanished or stopped selling.
    valid() {
      return cart.read().filter(l => BUYABLE.has(productBySlug(l.slug)?.status));
    },
    clear() { cart.write([]); },
  };
  window.HyphiCart = cart;

  /** Cart lines in Google Analytics' own shape. Options only, never the seed. */
  function gaCart(lines) {
    const items = lines.map((l) => {
      const p = productBySlug(l.slug), r = resolve(p, l.options);
      return { item_id: p.slug, item_name: p.name, item_variant: r.description, price: r.unit / 100, quantity: l.qty };
    });
    return { currency: catalog.currency.toUpperCase(), value: items.reduce((s, i) => s + i.price * i.quantity, 0), items };
  }

  /* ── Nav cart button + drawer ── */
  function mountCart() {
    const nav = document.querySelector('nav');
    if (!nav) return;
    const count = el('span', { class: 'cart-count' });
    const btn = el('button', { type: 'button', class: 'cart-btn', 'aria-label': 'Open cart' }, 'Cart ', count);
    nav.append(btn);

    const list = el('ul', { class: 'cart-lines' });
    const subtotal = el('span');
    const status = el('p', { class: 'cart-status', role: 'status' });
    const checkout = el('button', { type: 'button', class: 'btn-primary cart-checkout' }, 'Checkout');
    const optin = el('input', { type: 'checkbox', id: 'cart-optin' });
    optin.checked = localStorage.getItem(OPTIN_KEY) === 'yes';
    optin.addEventListener('change', () => localStorage.setItem(OPTIN_KEY, optin.checked ? 'yes' : 'no'));
    const note = catalog.testMode
      ? el('p', { class: 'test-note' }, 'Test mode: no real charges. Pay with card 4242 4242 4242 4242, any future date, any CVC.')
      : null;

    const dialog = el('dialog', { class: 'cart-drawer', 'aria-labelledby': 'cart-title' },
      el('div', { class: 'cart-inner' },
        el('button', { type: 'button', class: 'signup-close', 'aria-label': 'Close cart', onclick: () => dialog.close() }, '×'),
        el('h2', { id: 'cart-title' }, 'Your ', el('strong', {}, 'cart')),
        note,
        list,
        el('div', { class: 'cart-foot' },
          el('p', { class: 'cart-subtotal' }, 'Subtotal ', subtotal),
          el('p', { class: 'cart-fine' }, 'Shipping and any tax are added at checkout.'),
          el('label', { class: 'cart-optin', for: 'cart-optin' }, optin,
            el('span', {}, 'Email me when there is something really cool to share. It is rare, and you can leave in one step. We will send a link to confirm first.')),
          checkout,
          status)));
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    document.body.append(dialog);

    function render() {
      const lines = cart.valid();
      const n = lines.reduce((s, l) => s + l.qty, 0);
      count.textContent = n ? `(${n})` : '';
      btn.hidden = !n && !document.querySelector('[data-add-to-cart]');
      list.replaceChildren();
      let total = 0;
      const all = cart.read();
      lines.forEach(l => {
        const p = productBySlug(l.slug);
        const r = resolve(p, l.options);
        const i = all.findIndex(x => cart.key(x.slug, x.options, x.design) === cart.key(l.slug, l.options, l.design));
        total += r.unit * l.qty;
        list.append(el('li', {},
          el('div', { class: 'cart-line-main' },
            el('a', { href: `/products/${p.slug}/` }, p.name, p.status === 'preorder' ? ' (pre-order)' : ''),
            r.description ? el('small', {}, r.description) : null,
            l.design?.seed ? el('small', {}, `Seed: ${l.design.seed}`) : null,
            l.design && p.customizer
              ? el('a', { class: 'cart-edit', href: `${p.customizer}#${new URLSearchParams({ ...l.design, ...l.options })}` }, 'See it in 3D') : null),
          el('div', { class: 'qty' },
            el('button', { type: 'button', 'aria-label': `One fewer ${p.name}`, onclick: () => cart.set(i, l.qty - 1) }, '−'),
            el('span', { 'aria-label': 'Quantity' }, String(l.qty)),
            el('button', { type: 'button', 'aria-label': `One more ${p.name}`, onclick: () => cart.set(i, l.qty + 1) }, '+')),
          el('span', { class: 'cart-line-price' }, fmt(r.unit * l.qty))));
      });
      if (!lines.length) list.append(el('li', { class: 'cart-empty' }, 'Your cart is empty.'));
      subtotal.textContent = fmt(total);
      checkout.disabled = !lines.length || !catalog.enabled;
    }

    // The embedded Stripe form on /checkout/ reads the same cart and posts it to /api/checkout.
    checkout.addEventListener('click', () => {
      if (!cart.valid().length) return;
      checkout.disabled = true;
      status.textContent = 'Opening secure checkout…';
      track('begin_checkout', gaCart(cart.valid()));
      window.location.assign(CHECKOUT_PAGE);
    });

    btn.addEventListener('click', () => { render(); status.textContent = ''; dialog.showModal(); });
    document.addEventListener('hyphi:cart', render);
    window.addEventListener('storage', e => { if (e.key === CART_KEY) render(); });
    render();
    return { open: () => btn.click() };
  }

  /* ── Customizer + buy box ── */
  function readHash(product) {
    const params = new URLSearchParams(location.hash.slice(1));
    const out = {};
    for (const o of product.options ?? []) if (params.has(o.id)) out[o.id] = params.get(o.id);
    return out;
  }

  function mountBuyBox(product, drawer) {
    const info = document.querySelector('.product .info');
    const actions = info?.querySelector('.actions');
    if (!info || !actions) return;

    const buyable = catalog.enabled && BUYABLE.has(product.status);
    // The link wins, then the design this visitor was working on.
    let state = resolve(product, { ...designs?.current(product.slug)?.settings, ...readHash(product) }).options;

    const box = el('section', { class: 'buy', 'aria-label': buyable ? 'Configure and buy' : 'Configure' });
    const price = el('p', { class: 'buy-price' });
    const summary = el('p', { class: 'buy-summary' });
    let preview;

    const optionRows = (product.options ?? []).map(o => {
      const legend = el('legend', {}, o.label, ' ', el('span', { class: 'buy-chosen' }));
      const row = el('div', { class: `choices choices-${o.type || 'choice'}` });
      o.choices.forEach(c => {
        const id = `opt-${o.id}-${c.id}`;
        const input = el('input', { type: 'radio', name: o.id, id, value: c.id, disabled: c.soon });
        input.addEventListener('change', () => { state = { ...state, [o.id]: c.id }; update(true);
          track('customizer_change', { product: product.slug, option: o.id, choice: c.id, surface: 'product_page' }); });
        row.append(el('label', { for: id, class: 'choice', title: c.meta || c.label },
          input,
          o.type === 'swatch' ? el('span', { class: 'swatch', style: `--swatch:${c.accent && c.accent !== c.swatch ? `linear-gradient(90deg, ${c.swatch} 60%, ${c.accent} 60%)` : c.swatch}` }) : null,
          el('span', { class: 'choice-label' }, c.label),
          c.delta ? el('span', { class: 'choice-delta' }, `+${fmt(c.delta)}`) : null,
          c.soon ? el('span', { class: 'choice-soon' }, 'Coming soon') : null));
      });
      if (o.preview === 'solid' && window.HyphiSolids) {
        const canvas = el('canvas', { class: 'solid-preview', role: 'img', 'aria-label': `${product.name} preview` });
        box.append(canvas);
        preview = { option: o, view: window.HyphiSolids.mount(canvas), canvas };
      }
      return el('fieldset', { class: 'buy-option' }, legend, row,
        o.note ? el('p', { class: 'buy-note' }, o.note) : null);
    });
    box.append(...optionRows);

    const qty = el('input', { type: 'number', min: 1, max: product.maxQty ?? 10, value: 1, inputmode: 'numeric', 'aria-label': 'Quantity' });
    const add = el('button', { type: 'button', class: 'btn-primary', 'data-add-to-cart': '' },
      product.status === 'preorder' ? 'Pre-order' : 'Add to cart');
    add.addEventListener('click', () => {
      const n = Math.max(1, Math.min(product.maxQty ?? 10, parseInt(qty.value, 10) || 1));
      cart.add(product.slug, state, n, { ...designs?.current(product.slug)?.settings, ...state });
      drawer?.open();
    });

    if (buyable) {
      box.prepend(price);
      box.append(summary, el('div', { class: 'buy-row' }, el('label', { class: 'qty-field' }, 'Qty', qty), add));
      // Batch caps (Skyler, Dec 18): sizes are private, so the page only learns "sold out".
      fetch('/api/availability').then(r => r.json()).then(({ soldOut }) => {
        if (!soldOut?.includes(product.slug)) return;
        add.disabled = true; qty.disabled = true;
        add.textContent = 'Sold out';
        box.append(el('p', { class: 'buy-note' }, 'This batch is sold out. Get updates to hear when the next one opens.'));
        actions.querySelector('.btn-ghost[data-signup]')?.classList.replace('btn-ghost', 'btn-primary');
      }).catch(() => {});
      // The primary "Get updates" button becomes secondary once you can buy.
      actions.querySelector('.btn-primary[data-signup]')?.classList.replace('btn-primary', 'btn-ghost');
    } else {
      box.append(el('p', { class: 'buy-note' },
        `${product.name} isn't for sale yet. Pick a configuration and get updates; we'll tell you when it opens.`));
    }
    actions.before(box);

    function update(fromUser) {
      const r = resolve(product, state);
      state = r.options;
      price.textContent = fmt(r.unit);
      summary.textContent = r.description;
      for (const o of product.options ?? []) {
        const c = o.choices.find(x => x.id === state[o.id]);
        box.querySelector(`#opt-${o.id}-${c.id}`).checked = true;
        box.querySelector(`input[name="${o.id}"]`).closest('fieldset').querySelector('.buy-chosen')
          .textContent = c.meta ? `${c.label} · ${c.meta}` : c.label;
      }
      if (preview) {
        preview.view.set(state[preview.option.id]);
        const c = preview.option.choices.find(x => x.id === state[preview.option.id]);
        preview.canvas.setAttribute('aria-label', `${product.name} as a ${c.label.toLowerCase()} with ${c.meta || ''}`);
      }
      if (fromUser && product.options?.length) {
        // Straight from the prototype: Google's tag wraps history.replaceState
        // and would count every change as a page view.
        History.prototype.replaceState.call(history, null, '', `#${new URLSearchParams(state)}`);
        designs?.merge(product.slug, state);
      }
      document.dispatchEvent(new CustomEvent('hyphi:configure', { detail: { slug: product.slug, options: { ...state }, product } }));
    }
    update(false);
    track('view_item', gaCart([{ slug: product.slug, options: state, qty: 1 }]));
  }

  function mountTestBanner() {
    if (!catalog.testMode || !document.querySelector('[data-add-to-cart]')) return;
    document.body.append(el('div', { class: 'test-banner', role: 'note' }, 'Shop test mode · no real charges'));
  }

  async function init() {
    try {
      const res = await fetch(CATALOG_URL, { cache: 'no-cache' });
      catalog = await res.json();
    } catch {
      return; // No catalog, no shop UI; the static page still works.
    }
    // Carts saved before a catalog change: drop gone products and options.
    const saved = cart.read();
    const tidied = saved.filter(l => productBySlug(l.slug))
      .map(l => ({ ...l, options: resolve(productBySlug(l.slug), l.options).options }));
    if (JSON.stringify(tidied) !== JSON.stringify(saved)) cart.write(tidied);
    const slug = document.querySelector('main.product')?.dataset.product;
    const product = slug && productBySlug(slug);
    let cartUi = null;
    // Mount buy box first so the cart button knows if this page sells something.
    if (product) mountBuyBox(product, { open: () => cartUi?.open() });
    if (catalog.enabled) cartUi = mountCart();
    mountTestBanner();
    if (document.body.dataset.clearCart != null) cart.clear();
  }

  init();
})();
