/* Product page gallery + 3D explorer hook.
 *
 * Photos: each <li data-src="images/02.jpg" data-label="Lit at night"> in .thumbs
 * is one photo slot. Drop a file at that path and it shows up; until then the
 * slot renders as a dashed placeholder naming the file it expects. data-alt says
 * what the photo shows, for people who cannot see it.
 *
 * 3D: set data-model="models/<name>.glb" on .media and a "3D" toggle appears.
 * <model-viewer> is only loaded from the CDN the first time someone opens it.
 */
(() => {
  const MODEL_VIEWER_SRC = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js';

  const media = document.querySelector('.media');
  if (!media) return;
  const stage = media.querySelector('.stage');
  const items = [...media.querySelectorAll('.thumbs li')];
  const title = document.querySelector('.info h1')?.textContent.trim() || 'Product';

  function slot(label, src) {
    const el = document.createElement('div');
    el.className = 'slot';
    el.innerHTML = `<span></span><code></code>`;
    el.firstChild.textContent = label ? `Photo slot: ${label}` : 'Photo slot';
    el.lastChild.textContent = src;
    return el;
  }

  // Render an image, or a placeholder slot if the file is missing.
  function picture(src, label, eager, alt) {
    const img = new Image();
    img.alt = alt ?? (label ? `${title}: ${label}` : title);
    img.decoding = 'async';
    if (!eager) img.loading = 'lazy';
    const wrap = document.createDocumentFragment();
    wrap.append(img);
    img.addEventListener('error', () => img.replaceWith(slot(label, src)), { once: true });
    img.src = src;
    return wrap;
  }

  let current = 0;

  function show(i) {
    current = i;
    const { src, label, alt } = items[i].dataset;
    stage.querySelectorAll('img, .slot, model-viewer').forEach(el => el.remove());
    stage.prepend(picture(src, label, true, alt));
    items.forEach((li, j) => li.querySelector('button').setAttribute('aria-current', String(j === i)));
    setMode('photo');
  }

  items.forEach((li, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', li.dataset.label || `Photo ${i + 1}`);
    btn.append(picture(li.dataset.src, li.dataset.label, false, ''));   // the button has the name
    btn.addEventListener('click', () => show(i));
    li.append(btn);
  });

  /* ── 3D explorer ── */
  const model = media.dataset.model;
  let toggle, viewerLoaded;

  function loadViewer() {
    viewerLoaded ??= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.type = 'module';
      s.src = MODEL_VIEWER_SRC;
      s.onload = resolve;
      s.onerror = reject;
      document.head.append(s);
    });
    return viewerLoaded;
  }

  function setMode(mode) {
    if (!toggle) return;
    toggle.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  }

  async function show3d() {
    setMode('3d');
    await loadViewer();
    stage.querySelectorAll('img, .slot').forEach(el => el.remove());
    if (stage.querySelector('model-viewer')) return;
    const mv = document.createElement('model-viewer');
    mv.setAttribute('src', model);
    mv.setAttribute('alt', `3D model of ${title}`);
    mv.setAttribute('camera-controls', '');
    mv.setAttribute('auto-rotate', '');
    mv.setAttribute('shadow-intensity', '1');
    if (media.dataset.poster) mv.setAttribute('poster', media.dataset.poster);
    stage.prepend(mv);
  }

  if (model) {
    toggle = document.createElement('div');
    toggle.className = 'stage-mode';
    toggle.innerHTML = '<button type="button" data-mode="photo">Photos</button><button type="button" data-mode="3d">3D</button>';
    toggle.addEventListener('click', e => {
      const mode = e.target.dataset?.mode;
      if (mode === '3d') show3d();
      else if (mode === 'photo') show(current);
    });
    stage.append(toggle);
  }

  if (items.length) show(0);
})();

/* Sign-up modal.
 *
 * Any [data-signup="<product>"] link opens a sign-up dialog that posts to
 * /api/subscribe (Neon list, Brevo email, double opt-in). The product slug is
 * stored as an interest, so launch emails can go to the people waiting on it.
 * Without JS the link falls back to the homepage sign-up form.
 */
(() => {
  const triggers = document.querySelectorAll('[data-signup]');
  if (!triggers.length) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'signup-modal';
  dialog.setAttribute('aria-labelledby', 'signup-modal-title');
  dialog.innerHTML = `<div class="signup-inner">
    <button type="button" class="signup-close" aria-label="Close">×</button>
    <p class="signup-eyebrow">Be early</p>
    <h2 id="signup-modal-title">Get <strong></strong> updates</h2>
    <p class="signup-copy" id="signup-modal-copy" role="status" aria-live="polite">News on this product, plus new releases and deals. No spam.</p>
    <form novalidate>
      <div style="position:absolute;left:-5000px" aria-hidden="true">
        <input type="text" name="website" tabindex="-1" value="" autocomplete="off">
      </div>
      <label class="signup-label" for="signup-modal-email">Email</label>
      <div class="signup-field">
        <input type="email" name="email" id="signup-modal-email" placeholder="your@email.com" autocomplete="email" required aria-describedby="signup-modal-copy">
        <button type="submit">Notify me</button>
      </div>
    </form></div>`;
  document.body.append(dialog);

  const form = dialog.querySelector('form');
  const email = form.elements.email;
  const button = form.querySelector('button');
  const copy = dialog.querySelector('.signup-copy');
  const defaultCopy = copy.textContent;
  let interest = '';
  const say = (text, bad = false) => {
    copy.textContent = text;
    copy.classList.toggle('is-error', bad);
    if (bad) email.setAttribute('aria-invalid', 'true'); else email.removeAttribute('aria-invalid');
  };

  triggers.forEach(el => el.addEventListener('click', e => {
    e.preventDefault();
    interest = el.dataset.signup;
    say(defaultCopy);
    dialog.querySelector('h2 strong').textContent =
      el.dataset.signupName || document.querySelector('.info h1')?.textContent.trim() || 'Hyphi';
    dialog.showModal();
    email.focus();
  }));

  dialog.querySelector('.signup-close').addEventListener('click', () => dialog.close());
  // Click on the backdrop closes it.
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!email.checkValidity()) { say('Please enter a valid email address.', true); email.focus(); return; }
    button.disabled = true;
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.value, source: 'product', interest, website: form.elements.website.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      form.reset();
      say('Almost there: check your inbox for a link to confirm.');
    } catch (err) {
      say((!(err instanceof TypeError) && err.message) || 'Something went wrong. Please try again in a minute.', true);
    } finally {
      button.disabled = false;
    }
  });
})();
