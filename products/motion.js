/* "Pause motion" for pages where something moves on its own.
 *
 * Load it on a page with a footer. It adds the button there, and puts the class
 * motion-off on <html> while paused. CSS animations stop with it (product.css);
 * a script that draws its own frames asks HyphiMotion.off() and listens for the
 * event `hyphi:motion` on document. A picture that moves by itself gets
 * data-still="<file>": the picture to show while paused.
 *
 * The choice is kept in this browser. Someone whose device asks for less motion
 * gets none, so there is no button.
 */
(() => {
  const KEY = 'hyphi-motion', root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false;
  try { paused = localStorage.getItem(KEY) === 'off'; } catch { /* no storage: it starts moving */ }

  const off = () => paused || calm.matches;
  window.HyphiMotion = { off };

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'motion-toggle';
  button.addEventListener('click', () => {
    paused = !paused;
    try { localStorage.setItem(KEY, paused ? 'off' : 'on'); } catch { /* this page only */ }
    apply();
  });

  function apply() {
    root.classList.toggle('motion-off', off());
    button.textContent = paused ? 'Play motion' : 'Pause motion';
    button.hidden = calm.matches;
    for (const img of document.querySelectorAll('img[data-still]')) {
      img.dataset.moving ??= img.getAttribute('src');
      img.src = paused ? img.dataset.still : img.dataset.moving;   // the files stand still on their own for reduced motion
    }
    document.dispatchEvent(new CustomEvent('hyphi:motion', { detail: { off: off() } }));
  }
  calm.addEventListener('change', apply);
  document.querySelector('footer')?.append(button);
  apply();
})();
