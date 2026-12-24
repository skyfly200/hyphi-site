/* Google Analytics for the site, and the shop's own events.
 *
 * window.HyphiTrack(name, params) sends one event. The names are listed in
 * docs/shop-plan.md ("Analytics"). Two rules:
 *   - Never send what a visitor typed (a seed can be a name), an email or an
 *     order's address. Send which option changed, not free text.
 *   - The page address goes out without its #hash and without the Stripe
 *     session id, because the hash holds the seed.
 *
 * Only hyphi.art reports to Google. Deploy previews and localhost keep events
 * in window.dataLayer, so tests don't count as visitors. Add ?ga_debug=1 to a
 * preview address to send them, marked for GA's DebugView.
 */
(() => {
  const ID = 'G-E33048QPGB';
  const query = new URLSearchParams(location.search);
  const live = /^(www\.)?hyphi\.art$/.test(location.hostname);
  const debug = !live && query.has('ga_debug');

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

  // Keep campaign tags in the reported address; drop everything else.
  const kept = new URLSearchParams([...query].filter(([k]) => /^(utm_|gclid$|gbraid$|wbraid$|fbclid$|_gl$)/.test(k))).toString();
  const page = `${location.origin}${location.pathname}${kept ? `?${kept}` : ''}`;
  window.gtag('js', new Date());
  window.gtag('config', ID, { page_location: page, ...(debug && { debug_mode: true }) });

  if (live || debug) {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
    document.head.append(s);
  }

  window.HyphiTrack = (name, params = {}) => {
    try { window.gtag('event', name, { page_location: page, ...params }); } catch { /* never break the page */ }
  };
})();
