/* Product video slot.
 *
 * <div class="video-slot" data-src="/media/hyphi-product.mp4" data-poster="/media/hyphi-product.jpg"
 *      data-label="Hyphi product film"></div>
 *
 * Drop the rendered file at data-src and it plays here. Until then the slot
 * shows a placeholder naming the file it expects. A WebM can sit next to the
 * MP4 with the same name; it is offered first when present. A film with speech needs
 * captions: put a WebVTT file next to it and name it in data-captions.
 */
(() => {
  document.querySelectorAll('.video-slot[data-src]').forEach(slot => {
    const src = slot.dataset.src;
    const label = slot.dataset.label || 'Product video';

    const placeholder = () => {
      slot.classList.add('is-empty');
      slot.replaceChildren();
      const s = document.createElement('span');
      s.textContent = `Video slot: ${label}`;
      const c = document.createElement('code');
      c.textContent = src;
      slot.append(s, c);
    };

    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-label', label);
    if (slot.dataset.poster) video.poster = slot.dataset.poster;
    const webm = document.createElement('source');
    webm.src = src.replace(/\.mp4$/i, '.webm');
    webm.type = 'video/webm';
    const mp4 = document.createElement('source');
    mp4.src = src;
    mp4.type = 'video/mp4';
    if (/\.mp4$/i.test(src)) video.append(webm);
    video.append(mp4);
    if (slot.dataset.captions) {
      const track = document.createElement('track');
      Object.assign(track, { kind: 'captions', src: slot.dataset.captions, srclang: 'en', label: 'English', default: true });
      video.append(track);
    }
    // The last <source> failing means nothing could play.
    mp4.addEventListener('error', placeholder, { once: true });
    slot.replaceChildren(video);
  });
})();
