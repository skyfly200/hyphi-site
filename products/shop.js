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
  const BASE = window.HyphiBase ?? '';   // products/place.js
  const CATALOG_URL = `${BASE}/products/catalog.json`;
  const SCHEMA_URL = `${BASE}/products/design-schema.json`;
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
  let schema = null;   // what a design holds; only used to show it, so the shop works without it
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

  /** The parts of a design that go on the receipt, like the stem length. Same rule as attachDesigns() on the server. */
  function receiptParts(slug, design = {}) {
    const fields = schema?.products?.[slug]?.fields?.filter(f => f.receipt && f.kind === 'number') ?? [];
    return fields.map((f) => {
      const ok = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && v >= f.min && v <= f.max;
      const v = ok(design?.[f.key]) ? design[f.key] : f.default;
      return ok(v) ? `${f.label}: ${Number((v * (f.scale ?? 1)).toFixed(2))}${f.unit ?? ''}` : null;
    }).filter(Boolean);
  }
  const seedPart = (design) => (design?.seed ? `Seed: ${design.seed}${design.look > 1 ? ` · Look: ${design.look}` : ''}` : null);

  /* ── Cart store ── */
  // Browser storage can be blocked, full or damaged. What can't be stored is kept in memory for this page.
  const memory = new Map();
  let stored = true;
  const store = {
    get(k) { try { return memory.has(k) ? memory.get(k) : localStorage.getItem(k); } catch { stored = false; return memory.get(k) ?? null; } },
    set(k, v) { try { localStorage.setItem(k, v); memory.delete(k); stored = true; } catch { stored = false; memory.set(k, v); } },
  };
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  /** A cart line with every field in a shape the rest of this file can use, or null. */
  function lineOf(l) {
    if (!isObject(l) || typeof l.slug !== 'string') return null;
    const qty = Math.floor(Number(l.qty));
    return { slug: l.slug, options: isObject(l.options) ? l.options : {}, qty: qty >= 1 ? qty : 1, ...(isObject(l.design) && { design: l.design }) };
  }
  const maxOf = (slug) => productBySlug(slug)?.maxQty ?? 10;
  const others = (lines, slug, not) => lines.reduce((n, l) => (l.slug === slug && l !== not ? n + l.qty : n), 0);
  const limitText = (slug) => `${maxOf(slug)} is the most ${productBySlug(slug)?.name ?? 'of these'} you can order at once.`;
  const cart = {
    read() {
      try {
        const lines = JSON.parse(store.get(CART_KEY));
        return Array.isArray(lines) ? lines.map(lineOf).filter(Boolean) : [];
      } catch { return []; }
    },
    write(lines) {
      store.set(CART_KEY, JSON.stringify(lines));
      document.dispatchEvent(new CustomEvent('hyphi:cart', { detail: lines }));
    },
    // Two seeds are two pieces, so the design is part of what makes a line.
    key: (slug, options, design = {}) => `${slug}|${JSON.stringify(Object.entries({ ...design, ...options }).map(([a, b]) => [a, String(b)]).sort())}`,
    /** Returns how many were added (fewer than asked at the limit) and how many of this piece the cart holds now. */
    add(slug, options, qty = 1, design = null) {
      const lines = cart.read();
      const k = cart.key(slug, options, design);
      const hit = lines.find(l => cart.key(l.slug, l.options, l.design) === k);
      const before = hit?.qty ?? 0;
      const max = maxOf(slug), room = max - others(lines, slug, hit);   // the limit counts every design of a product together
      const now = Math.max(before, Math.min(room, before + qty));
      if (hit) hit.qty = now;
      else if (now > 0) lines.push({ slug, options, qty: now, ...(design && { design }) });
      cart.write(lines);
      designs?.send(slug, { ...design, ...options }, 'cart');
      const p = productBySlug(slug);
      if (p && now > before) track('add_to_cart', gaCart([{ slug, options, qty: now - before }]));
      return { added: now - before, inCart: now, max };
    },
    set(i, qty) {
      const lines = cart.read();
      if (!lines[i]) return;
      if (qty <= 0) lines.splice(i, 1);
      else {
        const room = maxOf(lines[i].slug) - others(lines, lines[i].slug, lines[i]);
        lines[i].qty = Math.max(1, Math.min(room, qty));
      }
      cart.write(lines);
      return qty <= 0 || lines[i].qty >= qty;   // false at the limit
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
    // an icon, with how many things are in it on its corner, as on a phone. An empty cart has no number
    const count = el('span', { class: 'cart-count', hidden: true }), icon = el('span', { class: 'cart-icon', 'aria-hidden': 'true' });
    icon.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M2.8 4h2.4l2.3 10.6h10.2l2.1-7.6H6"/><circle cx="8.8" cy="18.8" r="1.5"/><circle cx="16.6" cy="18.8" r="1.5"/></svg>';
    const btn = el('button', { type: 'button', class: 'cart-btn', title: 'Cart' }, icon, el('span', { class: 'sr-only' }, 'Cart '), count);
    nav.append(btn);

    const list = el('ul', { class: 'cart-lines' });
    const subtotal = el('span');
    const status = el('p', { class: 'cart-status', role: 'status' });
    const checkout = el('button', { type: 'button', class: 'btn-primary cart-checkout' }, 'Checkout');
    const optin = el('input', { type: 'checkbox', id: 'cart-optin' });
    optin.checked = store.get(OPTIN_KEY) === 'yes';
    optin.addEventListener('change', () => store.set(OPTIN_KEY, optin.checked ? 'yes' : 'no'));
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
            el('span', {}, 'Email me when there\'s something really cool to share. It won\'t be often, and you can unsubscribe any time. We\'ll send a link to confirm first.')),
          checkout,
          status)));
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    document.body.append(dialog);

    function render() {
      const lines = cart.valid();
      const n = lines.reduce((s, l) => s + l.qty, 0);
      count.textContent = n > 99 ? '99+' : n || '';
      count.hidden = !n;
      btn.hidden = !n && !document.querySelector('[data-add-to-cart]');
      // The list is drawn again, so the button that was just pressed is a new one: give it the focus back.
      const at = list.contains(document.activeElement) ? document.activeElement.dataset.at : null;
      list.replaceChildren();
      let total = 0;
      const all = cart.read();
      lines.forEach(l => {
        const p = productBySlug(l.slug);
        const r = resolve(p, l.options);
        const i = all.findIndex(x => cart.key(x.slug, x.options, x.design) === cart.key(l.slug, l.options, l.design));
        total += r.unit * l.qty;
        const details = [r.description, ...receiptParts(p.slug, l.design)].filter(Boolean).join(' · ');
        const which = [p.name, details].filter(Boolean).join(', ');
        list.append(el('li', {},
          el('div', { class: 'cart-line-main' },
            el('a', { href: `/products/${p.slug}/` }, p.name, p.status === 'preorder' ? ' (pre-order)' : ''),
            details ? el('small', {}, details) : null,
            seedPart(l.design) ? el('small', {}, seedPart(l.design)) : null,
            l.design && p.customizer
              ? el('a', { class: 'cart-edit', href: `${p.customizer}#${new URLSearchParams({ ...l.design, ...l.options })}` }, 'See it in 3D') : null),
          el('div', { class: 'qty' },
            el('button', { type: 'button', 'data-at': `${i}-`, 'aria-label': `One fewer ${which}`, onclick: () => cart.set(i, l.qty - 1) }, '−'),
            el('span', {}, el('span', { class: 'sr-only' }, 'Quantity '), String(l.qty)),
            el('button', { type: 'button', 'data-at': `${i}+`, 'aria-label': `One more ${which}`, onclick: () => { if (!cart.set(i, l.qty + 1)) status.textContent = limitText(l.slug); } }, '+')),
          el('span', { class: 'cart-line-price' }, fmt(r.unit * l.qty))));
      });
      if (!lines.length) list.append(el('li', { class: 'cart-empty' }, 'Your cart is empty.'));
      subtotal.textContent = fmt(total);
      checkout.disabled = !lines.length || !catalog.enabled;
      if (at) {
        (list.querySelector(`[data-at="${at}"]`) ?? dialog.querySelector('.signup-close')).focus();
        status.textContent = n ? `${n} in cart, subtotal ${fmt(total)}` : 'Your cart is empty.';
      }
    }

    // The embedded Stripe form on /checkout/ reads the same cart and posts it to /api/checkout.
    checkout.addEventListener('click', () => {
      if (!cart.valid().length) return;
      if (!stored) {
        status.textContent = "Your browser isn't keeping data for this site, so the cart can't reach checkout. Allow site storage here, then add your light again.";
        return;
      }
      checkout.disabled = true;
      status.textContent = 'Opening secure checkout…';
      track('begin_checkout', gaCart(cart.valid()));
      window.location.assign(CHECKOUT_PAGE);
    });

    btn.addEventListener('click', () => { render(); status.textContent = ''; if (!dialog.open) dialog.showModal(); });
    document.addEventListener('hyphi:cart', render);
    window.addEventListener('storage', e => { if (e.key === CART_KEY) render(); });
    render();
    return { open: (text = '') => { btn.click(); status.textContent = text; } };
  }

  /* ── Customizer + buy box ── */
  function readHash(product) {
    const params = new URLSearchParams(location.hash.slice(1));
    const out = {};
    for (const o of product.options ?? []) if (params.has(o.id)) out[o.id] = params.get(o.id);
    return out;
  }

  const randomSeed = () => `0x${Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')}`;

  function mountBuyBox(product, drawer) {
    const info = document.querySelector('.product .info');
    const actions = info?.querySelector('.actions');
    if (!info || !actions) return;

    const buyable = catalog.enabled && BUYABLE.has(product.status);
    // The link wins, then the design this visitor was working on.
    let state = resolve(product, { ...designs?.current(product.slug)?.settings, ...readHash(product) }).options;

    const seeded = schema?.products?.[product.slug]?.fields?.some(f => f.kind === 'seed');
    const box = el('section', { class: 'buy', 'aria-label': buyable ? 'Configure and buy' : 'Configure' });
    const price = el('p', { class: 'buy-price' });
    const summary = el('p', { class: 'buy-summary' });
    let preview;

    // a hidden choice is not announced yet, and an option with one choice left has nothing to pick
    const optionRows = (product.options ?? []).filter(o => !o.customizerOnly).map(o => ({ ...o, choices: o.choices.filter(c => !c.hidden && !c.customizerOnly) })).filter(o => o.choices.length > 1).map(o => {
      const legend = el('legend', {}, o.label, ' ', el('span', { class: 'buy-chosen' }));
      const row = el('div', { class: `choices choices-${o.type || 'choice'}` });
      o.choices.forEach(c => {
        const id = `opt-${o.id}-${c.id}`;
        const input = el('input', { type: 'radio', name: o.id, id, value: c.id, disabled: c.soon });
        input.addEventListener('change', () => { state = { ...state, [o.id]: c.id }; update(true);
          track('customizer_change', { product: product.slug, option: o.id, choice: c.id, surface: 'product_page' }); });
        row.append(el('label', { for: id, class: 'choice', title: c.meta || c.label },
          input,
          o.type === 'swatch' ? el('span', { class: 'swatch', style: `--swatch:${c.sample ?? c.swatch}` }) : null,
          el('span', { class: 'choice-label' }, c.label),
          c.delta ? el('span', { class: 'choice-delta' }, `${c.delta < 0 ? '\u2212' : '+'}${fmt(Math.abs(c.delta))}`) : null,
          c.soon ? el('span', { class: 'choice-soon' }, c.out ? 'Out of stock' : 'Coming soon') : null));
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

    const qty = el('input', { type: 'number', min: 1, max: product.maxQty ?? 10, value: 1, inputmode: 'numeric' });
    const add = el('button', { type: 'button', class: 'btn-primary', 'data-add-to-cart': '' },
      product.status === 'preorder' ? 'Pre-order' : 'Add to cart');
    add.addEventListener('click', () => {
      const n = Math.max(1, Math.min(product.maxQty ?? 10, parseInt(qty.value, 10) || 1));
      const design = { ...designs?.current(product.slug)?.settings, ...state };
      // A piece that grows from a seed needs one. The cart shows it, and "See it in 3D" opens it.
      if (seeded && !String(design.seed ?? '').trim()) {
        design.seed = randomSeed();
        designs?.merge(product.slug, design);
      }
      const { added } = cart.add(product.slug, state, n, design);
      drawer?.open(added < n ? limitText(product.slug) : '');
    });

    if (buyable) {
      box.prepend(price);
      box.append(summary, el('div', { class: 'buy-row' }, el('label', { class: 'qty-field' }, 'Qty', qty), add));
      // Batch caps (Skyler, Dec 18): sizes are private, so the page only learns "sold out".
      fetch('/api/availability').then(r => r.json()).then(({ soldOut }) => {
        if (!soldOut?.includes(product.slug)) return;
        add.disabled = true; qty.disabled = true;
        add.textContent = 'Sold out';
        box.append(el('p', { class: 'buy-note' }, 'This batch is sold out. Leave your email and we\'ll tell you when the next one is ready.'));
        actions.querySelector('.btn-ghost[data-signup]')?.classList.replace('btn-ghost', 'btn-primary');
      }).catch(() => {});
      // The primary "Get updates" button becomes secondary once you can buy.
      actions.querySelector('.btn-primary[data-signup]')?.classList.replace('btn-primary', 'btn-ghost');
    } else {
      box.append(el('p', { class: 'buy-note' },
        `${product.name} isn't for sale yet. Pick the one you'd like and leave your email, and we'll tell you when it is.`));
    }
    actions.before(box);

    function update(fromUser) {
      const r = resolve(product, state);
      state = r.options;
      price.textContent = fmt(r.unit);
      summary.textContent = [r.description, ...receiptParts(product.slug, designs?.current(product.slug)?.settings)].filter(Boolean).join(' · ');
      for (const o of product.options ?? []) {
        const c = o.choices.find(x => x.id === state[o.id]);
        const input = box.querySelector(`#opt-${o.id}-${c.id}`);
        if (!input) continue;                              // an option that is not shown
        input.checked = true;
        input.closest('fieldset').querySelector('.buy-chosen')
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

  /** "Customize in 3D" shows once the product is switched on (products/lineup.js). */
  function showCustomizer() {
    const button = document.querySelector('[data-customize]');
    if (!button) return;
    import('/products/lineup.js').then(m => m.lineup())
      .then((list) => { button.hidden = !list.some(p => p.slug === button.dataset.customize); }).catch(() => {});
  }

  async function init() {
    showCustomizer();
    const schemaReady = fetch(SCHEMA_URL, { cache: 'no-cache' }).then(r => r.json()).catch(() => null);
    try {
      const res = await fetch(CATALOG_URL, { cache: 'no-cache' });
      catalog = await res.json();
      // each color as its roll of filament looks, and which ones are out
      try {
        const [{ withStock }, { availability }] = await Promise.all([import('/products/filaments.js'), import('/products/availability.js')]);
        catalog = withStock(catalog, (await availability()).filaments);
      } catch { /* the plain catalog still works; checkout checks */ }
      schema = await schemaReady;
    } catch {
      return; // No catalog, no shop UI; the static page still works.
    }
    // Carts saved before a catalog change: drop gone products and options, and keep to today's limit.
    // A damaged cart is repaired the same way.
    const tidied = cart.read().filter(l => productBySlug(l.slug))
      .map(l => ({ ...l, options: resolve(productBySlug(l.slug), l.options).options }));
    const left = new Map();
    for (const l of tidied) {
      l.qty = Math.min(l.qty, left.get(l.slug) ?? maxOf(l.slug));
      left.set(l.slug, (left.get(l.slug) ?? maxOf(l.slug)) - l.qty);
    }
    const saved = store.get(CART_KEY);
    const kept = tidied.filter(l => l.qty > 0);
    if (saved != null && JSON.stringify(kept) !== saved) cart.write(kept);
    const slug = document.querySelector('main.product')?.dataset.product;
    const product = slug && productBySlug(slug);
    let cartUi = null;
    // Mount buy box first so the cart button knows if this page sells something.
    if (product) mountBuyBox(product, { open: (text) => cartUi?.open(text) });
    if (catalog.enabled) cartUi = mountCart();
    mountTestBanner();
    if (document.body.dataset.clearCart != null) cart.clear();
  }

  if (!BASE) init();   // under an unlisted address there is no cart and nothing to order
})();
