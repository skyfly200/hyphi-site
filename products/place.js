/* Where this copy of the site is.
 *
 * The customizers also open under an unlisted address of the live site, such as /some-word/customizer/, which shows this branch
 * (a rule in _redirects of the live branch). There they are for looking only: no cart, no order, no link into the rest of the site.
 *   window.HyphiBase   "" on the site itself, "/some-word" under such an address. Put it before each address that starts with "/"
 *   html.is-shared     set under such an address; stage.css and product.css hide what it must not show
 */
(() => {
  const at = location.pathname.indexOf('/customizer/');
  window.HyphiBase = at > 0 ? location.pathname.slice(0, at) : '';
  if (!window.HyphiBase) return;
  document.documentElement.classList.add('is-shared');
  addEventListener('DOMContentLoaded', () => {
    for (const a of document.querySelectorAll('.nav-logo')) a.href = `${window.HyphiBase}/customizer/`;
    for (const a of document.querySelectorAll('.cz-menu a')) a.href = window.HyphiBase + a.getAttribute('href');
  });
})();
