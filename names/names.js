/* Name changes. Reads names.json and does two things:
 *
 * 1. On /names/: fills in the date and any new name that was still open.
 * 2. On a product page: adds one line under the title that ties the old and new
 *    names together. While the title still has the old name, the line gives the
 *    new one. Once the title has the new name, it says "Formerly ..." instead.
 */
(async () => {
  const base = new URL('./', document.currentScript.src);

  let names;
  try {
    const res = await fetch(new URL('names.json', base));
    if (!res.ok) return;
    names = await res.json();
  } catch { return; }   // The page reads fine without this script.

  /* ── The names page ── */
  const date = document.querySelector('[data-names-date]');
  if (date && names.changed) {
    const time = document.createElement('time');
    time.dateTime = names.changed;
    time.textContent = new Date(`${names.changed}T12:00:00`)
      .toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    date.replaceWith(time);
  }
  document.querySelectorAll('[data-names-new]').forEach(el => {
    const name = names.products[el.dataset.namesNew]?.new;
    if (!name) return;
    el.textContent = name;
    el.classList.remove('open');
    document.querySelectorAll(`[data-names-open="${el.dataset.namesNew}"]`).forEach(note => note.remove());
  });

  /* ── Product pages ── */
  const title = document.querySelector('main.product .info h1');
  const product = names.products[location.pathname.match(/\/products\/([^/]+)/)?.[1]];
  if (!title || !product) return;

  const renamed = product.new && title.textContent.trim().toLowerCase() === product.new.toLowerCase();
  const line = document.createElement('p');
  line.className = 'renamed';
  line.append(
    renamed ? `Formerly ${product.old}. `
      : product.new ? `Now called ${product.new}. `
      : 'New name to come. ');
  const link = document.createElement('a');
  link.href = base.href;
  link.textContent = 'About our name changes';
  line.append(link);
  title.after(line);
})();
