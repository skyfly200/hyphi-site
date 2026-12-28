/*
 * Product badges: small marks on a product page for what it is made of and
 * how it is built. Each product lists its badges in /products/catalog.json:
 *
 *   "badges": ["right-to-repair", { "id": "recycled-petg", "note": "Case printed in recycled PETG." }]
 *
 * A plain id uses the default text below. An object adds a note that says
 * exactly which part the claim covers (needed when it is not the whole product).
 *
 * Wording rules: say what the product is made of, no more. No "eco-friendly",
 * "biodegradable" or "compostable" claims, and no recycling-triangle or resin
 * code symbols: those read as certifications Hyphi does not have.
 *
 * Two badges use outside marks (credits in media/badges/README.md and the home
 * page footer):
 * - right-to-repair: the open repair symbol by Yves (CC BY 4.0).
 * - open-hardware: the open source hardware gear logo by Macklin Chaffee. Only
 *   for products whose design files are published under an open license (the
 *   Open Source Hardware Definition). It is not the OSHWA certification mark.
 *
 * The home page fills any element with data-badge-legend with the badges that
 * at least one catalog product uses, so a held-back badge (recycled PETG until
 * a topper ships) does not show. There, a badge with an href links to the
 * matching page on the Hyphi wiki.
 */
(() => {
  const icon = (paths) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  // An outside mark drawn as a CSS mask, so it takes the badge's colour.
  const mark = (file) => `<span class="badge-mark" style="--mark:url('/media/badges/${file}')" aria-hidden="true"></span>`;

  const BADGES = {
    'right-to-repair': {
      label: 'Right to repair',
      text: 'Designed to be opened, fixed and kept running, not thrown away.',
      icon: mark('repair-symbol.svg'),
      href: 'https://wiki.hyphi.art/diy/',
      linkLabel: 'Build and fix guides on the Hyphi wiki',
    },
    'open-hardware': {
      label: 'Open hardware',
      text: 'Design files are published under an open license, so anyone can study, make and change it.',
      icon: mark('oshw-gear.svg'),
      href: 'https://wiki.hyphi.art/open-source',
      linkLabel: 'What Hyphi publishes and under which licenses',
    },
    'recycled-petg': {
      label: 'Recycled PETG',
      text: 'Printed in recycled PETG filament.',
      icon: icon('<path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3"/><path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3"/><path d="M17.3 3.5v3.2h-3.2"/><path d="M6.7 20.5v-3.2h3.2"/>'),
    },
    'plant-based-pla': {
      label: 'Plant-based PLA',
      text: 'Printed in PLA, a plastic made from plants.',
      icon: icon('<path d="M5 19c0-8 5.5-14 15-14 0 9.5-6 14.5-14 14.5"/><path d="M5 19.5l8.5-8.5"/>'),
    },
    'reused-batteries': {
      label: 'Reused batteries',
      text: 'Runs on battery cells reused from other devices.',
      icon: icon('<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M13.3 10a3 3 0 1 0 .7 2.5"/><path d="M13.6 8v2.2h-2.2"/>'),
    },
  };
  window.HyphiBadges = BADGES;

  // Credits the outside marks' licenses ask for. Shown under the footer of any
  // page that shows the mark.
  const CREDITS = {
    'right-to-repair': 'Repair symbol by Yves, <a href="https://github.com/Solidifyconceptdevelopment/Repair-symbol" target="_blank" rel="noopener">Solidify concept development</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.',
    'open-hardware': 'Open source hardware gear logo by Macklin Chaffee, Creative Commons share-alike, via <a href="https://oshwa.org/resources/open-source-hardware-logo/" target="_blank" rel="noopener">OSHWA</a>.',
  };
  window.HyphiBadges.credits = CREDITS;

  function mountCredits(ids) {
    const lines = [...new Set(ids)].map(id => CREDITS[id]).filter(Boolean);
    if (!lines.length || document.querySelector('.badge-credits')) return;
    const p = document.createElement('p');
    p.className = 'badge-credits';
    p.innerHTML = lines.join(' ');
    const footer = document.querySelector('footer');
    if (footer) footer.after(p); else document.body.append(p);
  }

  /** Normalize a catalog entry: "id" or { id, note }. Unknown ids are dropped. */
  const entries = (list) => (Array.isArray(list) ? list : [])
    .map(b => (typeof b === 'string' ? { id: b } : b))
    .filter(b => b && BADGES[b.id]);
  window.HyphiBadges.entries = entries;

  /** Badge ids that at least one catalog product uses, in BADGES order. */
  const inUse = (catalog) => {
    const used = new Set();
    for (const p of (catalog && catalog.products) || []) for (const b of entries(p.badges)) used.add(b.id);
    return Object.keys(BADGES).filter(id => used.has(id));
  };
  window.HyphiBadges.inUse = inUse;

  function renderList(list, ul, { links = false } = {}) {
    for (const b of list) {
      const def = BADGES[b.id];
      const li = document.createElement('li');
      const desc = b.note || def.text;
      li.title = desc;
      li.dataset.badge = b.id;
      // With links on, the badge itself opens its wiki page in a new tab.
      let box = li;
      if (links && def.href) {
        box = document.createElement('a');
        box.href = def.href;
        box.target = '_blank';
        box.rel = 'noopener';
        box.title = `${desc} ${def.linkLabel}.`;
        li.append(box);
        li.classList.add('has-link');
      }
      box.insertAdjacentHTML('beforeend', def.icon);
      const label = document.createElement('span');
      label.textContent = def.label;
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = `: ${desc}`;
      box.append(label, sr);
      ul.append(li);
    }
    return ul;
  }

  async function mountLegend() {
    const lists = [...document.querySelectorAll('[data-badge-legend]')].filter(ul => !ul.children.length);
    if (!lists.length || typeof fetch !== 'function') return;
    let catalog;
    try { catalog = await (await fetch('/products/catalog.json')).json(); } catch { return; }
    const ids = inUse(catalog);
    for (const ul of lists) {
      ul.classList.add('product-badges');
      renderList(ids.map(id => ({ id })), ul, { links: true });
    }
    mountCredits(ids);
  }

  async function mountProduct() {
    const main = document.querySelector('main.product[data-product]');
    if (!main || typeof fetch !== 'function') return;
    let catalog;
    try { catalog = await (await fetch('/products/catalog.json')).json(); } catch { return; }
    const product = (catalog.products || []).find(p => p.slug === main.dataset.product);
    const list = entries(product && product.badges);
    if (!list.length) return;

    const ul = document.createElement('ul');
    ul.setAttribute('aria-label', 'How it is made');
    ul.className = 'product-badges';
    renderList(list, ul);
    const anchor = main.querySelector('.info .tagline') || main.querySelector('.info h1');
    if (!anchor) return;
    // The hover notes, in words anyone can open: touch and keyboard have no hover.
    const notes = document.createElement('details');
    notes.className = 'badge-notes';
    const dl = document.createElement('dl');
    for (const b of list) {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = BADGES[b.id].label;
      dd.textContent = b.note || BADGES[b.id].text;
      dl.append(dt, dd);
    }
    const summary = document.createElement('summary');
    summary.textContent = 'What these marks mean';
    notes.append(summary, dl);
    anchor.after(ul, notes);
    mountCredits(list.map(b => b.id));
  }

  function mount() { mountLegend(); mountProduct(); }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
  }
})();
