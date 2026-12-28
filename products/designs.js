/* A visitor's own designs, kept in their browser.
 *
 * Each product keeps the design being worked on (`current`) and the one before
 * it (`previous`), so opening someone else's link or starting over never loses
 * work. It is a small settings file per product: the seed, patterns, colors
 * and options, by the same keys as the customizer's link.
 *
 *   { "smart-sprout": { current: { settings, at, touched }, previous: {...} } }
 *
 * The site's database only gets a design when the visitor copies its link or
 * puts it in the cart (HyphiDesigns.send), or orders it.
 */
(() => {
  const KEY = 'hyphi-designs-v1';
  const read = () => {
    try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  };
  const write = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode or full: the design still works, it just isn't kept */ } };
  const same = (a, b) => {
    const norm = (s) => JSON.stringify(Object.entries(s ?? {}).map(([k, v]) => [k, String(v)]).sort());
    return norm(a) === norm(b);
  };
  const own = (all, slug) => { const d = all[slug]; return d && typeof d === 'object' ? d : {}; };
  const edit = (slug, fn) => { const all = read(); all[slug] = fn(own(all, slug)); write(all); };

  window.HyphiDesigns = {
    same,
    current: (slug) => read()[slug]?.current ?? null,
    previous: (slug) => read()[slug]?.previous ?? null,

    /** Save the design in progress. keepOld moves the current one to `previous` first, if the visitor made it. */
    save(slug, settings, { touched = true, keepOld = false } = {}) {
      edit(slug, (d) => ({
        previous: keepOld && d.current?.touched && !same(d.current.settings, settings) ? d.current : d.previous,
        current: { settings: { ...settings }, at: new Date().toISOString(), touched: touched || !!d.current?.touched },
      }));
    },
    /** Change some settings (the product page only knows the priced options). */
    merge(slug, options) {
      edit(slug, (d) => ({ ...d, current: { settings: { ...d.current?.settings, ...options }, at: new Date().toISOString(), touched: true } }));
    },
    /** Put the current design aside, so the next visit starts new. */
    startFresh(slug) { edit(slug, (d) => ({ previous: d.current ?? d.previous })); },
    /** Swap back to the design that was put aside. */
    restore(slug) { edit(slug, (d) => ({ current: d.previous ?? d.current, previous: d.current })); },

    /** Tell the shop's database about a design. Never waits, never shows an error. */
    send(slug, settings, source) {
      try {
        fetch('/api/designs', {
          method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ slug, settings, source }),
        }).catch(() => {});
      } catch { /* offline */ }
    },
  };
})();
