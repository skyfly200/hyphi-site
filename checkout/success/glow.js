/* Lit previews of ordered items for the thank you page.
 *
 * window.HyphiGlow.render(item, catalog, { small }) returns an element that
 * shows the product the buyer configured, switched on:
 *   - Glow Flora Clip: origami lily in the chosen filament color and finish
 *   - Glow Flora Home: 3 to 5 blooms on stems in the chosen pot color
 *   - Smart Sprout: the chosen bloom shape, using products/solids.js
 * These are drawings, not photos. Colors come from products/catalog.json,
 * never from the server, and all SVG is built with DOM calls.
 */
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  let uid = 0;

  const svgEl = (tag, attrs = {}, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
    n.append(...kids);
    return n;
  };

  // Hex color helpers. Catalog swatches are #rrggbb.
  const rgb = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex ?? '');
    const n = parseInt(m ? m[1] : 'ff6b35', 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  };
  const hex = (c) => '#' + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t));

  const choice = (product, optionId, chosenId) => {
    const o = product?.options?.find(x => x.id === optionId);
    if (!o) return null;
    return o.choices.find(c => c.id === chosenId) ?? o.choices.find(c => c.default) ?? o.choices[0];
  };

  /** Shared defs: a soft blur for bloom light and a radial light. */
  function baseDefs(id, glow) {
    return svgEl('defs', {},
      svgEl('filter', { id: `${id}-blur`, x: '-60%', y: '-60%', width: '220%', height: '220%' },
        svgEl('feGaussianBlur', { stdDeviation: '9' })),
      svgEl('radialGradient', { id: `${id}-light` },
        svgEl('stop', { offset: '0%', 'stop-color': '#fffaf2', 'stop-opacity': '1' }),
        svgEl('stop', { offset: '35%', 'stop-color': glow, 'stop-opacity': '.85' }),
        svgEl('stop', { offset: '100%', 'stop-color': glow, 'stop-opacity': '0' })),
    );
  }

  /* ── Glow Flora Clip: origami lily seen from the front ── */
  function clip(product, options) {
    const id = `g${++uid}`;
    const color = choice(product, 'color', options?.color);
    const finish = choice(product, 'finish', options?.finish)?.id ?? 'textured';
    const base = color?.swatch ?? '#f4efe6';
    const glow = mix(base, '#fff3e0', 0.15);

    const defs = baseDefs(id, glow);
    // 3D printed layer lines for the textured finish.
    defs.append(svgEl('pattern', { id: `${id}-lines`, width: '4', height: '4', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(18)' },
      svgEl('rect', { width: '4', height: '1.3', fill: '#000', opacity: '.22' })));
    defs.append(svgEl('linearGradient', { id: `${id}-gloss`, x1: '0', y1: '0', x2: '1', y2: '1' },
      svgEl('stop', { offset: '0%', 'stop-color': '#fff', 'stop-opacity': '0' }),
      svgEl('stop', { offset: '45%', 'stop-color': '#fff', 'stop-opacity': '.55' }),
      svgEl('stop', { offset: '55%', 'stop-color': '#fff', 'stop-opacity': '0' })));
    defs.append(svgEl('linearGradient', { id: `${id}-holo`, x1: '0', y1: '0', x2: '1', y2: '1' },
      ...['#ff4fd8', '#4fd1ff', '#7dff8a', '#fff36b', '#ff7a4f', '#b44fff'].map((c, i, a) =>
        svgEl('stop', { offset: `${(i / (a.length - 1)) * 100}%`, 'stop-color': c }))));

    // One petal pointing up, split along its fold into a light and a dark half.
    const halves = (len, w) => [
      `M0 -6 L${-w} ${-len * 0.42} L0 ${-len} Z`,
      `M0 -6 L0 ${-len} L${w} ${-len * 0.42} Z`,
    ];
    const outer = [-40, 50, 140, 230].map(a => ({ a, len: 90, w: 27 }));
    const inner = [5, 95, 185, 275].map(a => ({ a, len: 56, w: 14 }));
    const petals = [...outer, ...inner];

    const shape = svgEl('g', {});
    const clipPath = svgEl('clipPath', { id: `${id}-clip` });
    petals.forEach((p, i) => {
      const [l, r] = halves(p.len, p.w);
      const isInner = i >= outer.length;
      const light = mix(base, '#ffffff', isInner ? 0.5 : 0.18);
      const dark = mix(base, '#000000', isInner ? 0.1 : 0.32);
      const g = svgEl('g', { transform: `rotate(${p.a})` },
        svgEl('path', { d: l, fill: light }),
        svgEl('path', { d: r, fill: dark }),
        svgEl('path', { d: `M0 -6 L0 ${-p.len}`, stroke: mix(base, '#ffffff', 0.6), 'stroke-width': '.8', opacity: '.6' }));
      shape.append(g);
      clipPath.append(svgEl('path', { d: `${l} ${r}`, transform: `rotate(${p.a})` }));
    });
    defs.append(clipPath);

    const surface = svgEl('g', { 'clip-path': `url(#${id}-clip)` });
    if (finish === 'textured') surface.append(svgEl('rect', { x: -100, y: -100, width: 200, height: 200, fill: `url(#${id}-lines)` }));
    if (finish === 'holographic') {
      // A rainbow sheen only along the shine band, so the filament color stays true elsewhere.
      defs.append(svgEl('linearGradient', { id: `${id}-band`, x1: '0', y1: '0', x2: '1', y2: '1' },
        svgEl('stop', { offset: '25%', 'stop-color': '#fff', 'stop-opacity': '0' }),
        svgEl('stop', { offset: '48%', 'stop-color': '#fff', 'stop-opacity': '1' }),
        svgEl('stop', { offset: '72%', 'stop-color': '#fff', 'stop-opacity': '0' })));
      defs.append(svgEl('mask', { id: `${id}-bandmask` },
        svgEl('rect', { x: -100, y: -100, width: 200, height: 200, fill: `url(#${id}-band)` })));
      surface.append(svgEl('g', { mask: `url(#${id}-bandmask)`, opacity: '.55' },
        svgEl('rect', { class: 'holo', x: -100, y: -100, width: 200, height: 200, fill: `url(#${id}-holo)` })));
    }
    if (finish === 'glossy' || finish === 'holographic') {
      surface.append(svgEl('rect', { class: 'gloss', x: -100, y: -100, width: 200, height: 200, fill: `url(#${id}-gloss)` }));
    }

    const svg = svgEl('svg', { viewBox: '-100 -100 200 200' },
      defs,
      // Light spilling around the flower. The .lit groups switch on; their
      // children keep their own opacity.
      svgEl('g', { class: 'lit' },
        svgEl('circle', { r: 96, fill: `url(#${id}-light)`, opacity: '.55' }),
        svgEl('g', { filter: `url(#${id}-blur)`, opacity: '.6' }, shape.cloneNode(true))),
      shape,
      surface,
      // Light shining through the petals from the LED in the middle.
      svgEl('g', { class: 'lit' },
        svgEl('circle', { r: 58, fill: `url(#${id}-light)`, 'clip-path': `url(#${id}-clip)`, opacity: '.45', style: 'mix-blend-mode:screen' }),
        svgEl('circle', { r: 7, fill: '#fffaf2' })),
    );
    return { svg, label: [color?.label, choice(product, 'finish', options?.finish)?.label].filter(Boolean).join(' · ') };
  }

  /* ── Glow Flora Home: blooms on stems in a pot ── */
  const HOME_LAYOUT = {
    3: [[-42, -42, -24], [8, -78, 4], [46, -30, 30]],
    4: [[-52, -30, -32], [-14, -78, -8], [26, -66, 14], [54, -18, 36]],
    5: [[-58, -20, -38], [-30, -66, -18], [6, -88, 2], [38, -58, 22], [60, -10, 40]],
  };
  function home(product, options) {
    const id = `g${++uid}`;
    const blooms = HOME_LAYOUT[choice(product, 'blooms', options?.blooms)?.id] ?? HOME_LAYOUT[3];
    const pot = choice(product, 'pot', options?.pot);
    const potColor = pot?.swatch ?? '#1b1b22';
    const glow = '#ffb38f';

    const defs = baseDefs(id, glow);
    defs.append(svgEl('linearGradient', { id: `${id}-petal`, x1: '0', y1: '1', x2: '0', y2: '0' },
      svgEl('stop', { offset: '0%', 'stop-color': '#ff6b35' }),
      svgEl('stop', { offset: '60%', 'stop-color': '#e080ff' }),
      svgEl('stop', { offset: '100%', 'stop-color': '#7b5cfa' })));

    const stems = svgEl('g', { fill: 'none', stroke: '#24242f', 'stroke-width': '3', 'stroke-linecap': 'round' });
    const heads = svgEl('g', {});
    const lights = svgEl('g', { class: 'lit' });
    for (const [x, y, tilt] of blooms) {
      stems.append(svgEl('path', { d: `M0 52 C ${x * 0.15} 10, ${x * 0.8} ${y + 40}, ${x} ${y}` }));
      const head = svgEl('g', { transform: `translate(${x} ${y}) rotate(${tilt})` });
      for (const [a, len, w] of [[-30, 26, 8], [30, 26, 8], [0, 32, 9]]) {
        head.append(svgEl('g', { transform: `rotate(${a})` },
          svgEl('path', { d: `M0 2 L${-w} ${-len * 0.45} L0 ${-len} Z`, fill: `url(#${id}-petal)` }),
          svgEl('path', { d: `M0 2 L0 ${-len} L${w} ${-len * 0.45} Z`, fill: `url(#${id}-petal)`, opacity: '.7' })));
      }
      heads.append(head);
      lights.append(svgEl('circle', { cx: x, cy: y - 10, r: 26, fill: `url(#${id}-light)`, style: 'mix-blend-mode:screen' }));
    }

    const potShape = svgEl('g', {},
      svgEl('path', { d: 'M-32 52 L32 52 L25 96 L-25 96 Z', fill: potColor }),
      svgEl('path', { d: 'M-32 52 L-25 96 L-14 96 L-20 52 Z', fill: '#fff', opacity: '.08' }),
      svgEl('ellipse', { cx: 0, cy: 52, rx: 32, ry: 5, fill: mix(potColor, '#ffffff', 0.25) }),
      svgEl('ellipse', { cx: 0, cy: 52, rx: 28, ry: 3.6, fill: '#b9bcc6' }));

    const svg = svgEl('svg', { viewBox: '-100 -100 200 200' },
      defs,
      svgEl('g', { class: 'lit' },
        svgEl('circle', { cy: -40, r: 90, fill: `url(#${id}-light)`, opacity: '.35' }),
        svgEl('g', { filter: `url(#${id}-blur)`, opacity: '.7' }, heads.cloneNode(true))),
      stems, heads, lights, potShape);
    return { svg, label: [choice(product, 'blooms', options?.blooms)?.label, pot && `${pot.label} pot`].filter(Boolean).join(' · ') };
  }

  /* ── Smart Sprout: the chosen bloom shape, lit ── */
  function sprout(product, options) {
    const c = choice(product, 'solid', options?.solid);
    if (!window.HyphiSolids || !c) return null;
    const canvas = document.createElement('canvas');
    canvas.className = 'glow-canvas';
    // Mount after the canvas is in the page so it can measure itself.
    requestAnimationFrame(() => window.HyphiSolids.mount(canvas).set(c.id));
    return { svg: canvas, label: c.label };
  }

  const RENDER = { 'glow-flora-clip': clip, 'glow-flora-home': home, 'smart-sprout': sprout };

  function render(item, catalog, { small = false } = {}) {
    const product = catalog?.products?.find(p => p.slug === item.slug);
    const made = product && RENDER[item.slug]?.(product, item.options ?? {});
    if (!made) return null;
    const wrap = document.createElement('div');
    wrap.className = `glow-preview glow-${item.slug}${small ? ' is-small' : ''}`;
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', `${item.name}${made.label ? `, ${made.label}` : ''}, lit up`);
    made.svg.setAttribute?.('aria-hidden', 'true');
    wrap.append(made.svg);
    return wrap;
  }

  window.HyphiGlow = { render };
})();
