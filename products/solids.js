/* Platonic solid preview for the Hyphi Sprout customizer.
 *
 * window.HyphiSolids.mount(canvas) returns { set(name) } where name is one of
 * tetra | cube | octa | dodeca | icosa (the V2 LED flex layouts). Each face
 * gets one glowing LED, matching the flex: one LED per face.
 *
 * Geometry is built from vertex lists; each solid's faces are found from its
 * dual's vertices (face normals), so there are no hand-typed face tables.
 * When the real 3D model exists, swap this for the product viewer.
 */
(() => {
  const PHI = (1 + Math.sqrt(5)) / 2;
  const IPHI = 1 / PHI;

  const signs = (arr) => arr.reduce((out, v) => out.flatMap(p =>
    v === 0 ? [[...p, 0]] : [[...p, v], [...p, -v]]), [[]]);
  const cyc = (a, b, c) => [...signs([a, b, c]), ...signs([b, c, a]), ...signs([c, a, b])];
  const uniq = (pts) => pts.filter((p, i) => pts.findIndex(q => q.every((x, k) => Math.abs(x - p[k]) < 1e-9)) === i);

  const V = {
    tetra: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
    cube: signs([1, 1, 1]),
    octa: uniq(cyc(1, 0, 0)),
    icosa: cyc(0, 1, PHI),
    dodeca: [...signs([1, 1, 1]), ...cyc(0, PHI, IPHI)],
  };
  const DUAL = { tetra: V.tetra.map(p => p.map(x => -x)), cube: V.octa, octa: V.cube, icosa: V.dodeca, dodeca: V.icosa };

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(...a); return a.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  function build(name) {
    const verts = V[name].map(norm);
    const faces = DUAL[name].map(n0 => {
      const n = norm(n0);
      const best = Math.max(...verts.map(v => dot(v, n)));
      const idx = verts.map((v, i) => [v, i]).filter(([v]) => best - dot(v, n) < 1e-6).map(([, i]) => i);
      const c = idx.reduce((s, i) => s.map((x, k) => x + verts[i][k] / idx.length), [0, 0, 0]);
      const u = norm(verts[idx[0]].map((x, k) => x - c[k]));
      const w = cross(n, u);
      idx.sort((a, b) => {
        const pa = verts[a].map((x, k) => x - c[k]), pb = verts[b].map((x, k) => x - c[k]);
        return Math.atan2(dot(pa, w), dot(pa, u)) - Math.atan2(dot(pb, w), dot(pb, u));
      });
      return { idx, c, n };
    });
    return { verts, faces };
  }

  const cache = {};
  const solid = (name) => (cache[name] ??= build(name));

  function rotate(p, ay, ax) {
    const [x, y, z] = p;
    const x1 = x * Math.cos(ay) + z * Math.sin(ay);
    const z1 = -x * Math.sin(ay) + z * Math.cos(ay);
    return [x1, y * Math.cos(ax) - z1 * Math.sin(ax), y * Math.sin(ax) + z1 * Math.cos(ax)];
  }

  function mount(canvas) {
    const ctx = canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue('--accent').trim() || '#ff6b35';
    const accent2 = css.getPropertyValue('--accent2').trim() || '#7b5cfa';
    // Still for people who ask for less motion, and while "Pause motion" is on (motion.js).
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const still = () => window.HyphiMotion?.off() ?? calm.matches;
    let current = solid('dodeca');
    let turned = 0.6, last = null;
    let raf;

    function frame(now) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const moving = !still();
      if (moving && last != null) turned += (now - last) / 2600;
      last = moving ? now : null;
      const ay = turned;
      const ax = -0.45;
      const s = Math.min(w, h) * 0.34;
      const proj = (p) => { const r = rotate(p, ay, ax); const k = 3.2 / (3.2 - r[2]); return [w / 2 + r[0] * s * k, h / 2 - r[1] * s * k, r[2]]; };

      const pts = current.verts.map(proj);
      const faces = current.faces.map(f => ({ ...f, z: rotate(f.c, ay, ax)[2], facing: rotate(f.n, ay, ax)[2] }))
        .sort((a, b) => a.z - b.z);

      for (const f of faces) {
        const front = f.facing > 0;
        ctx.beginPath();
        f.idx.forEach((i, k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, pts[i][0], pts[i][1]));
        ctx.closePath();
        const light = Math.max(0, f.facing);
        ctx.fillStyle = front ? `rgba(232,232,240,${0.04 + light * 0.1})` : 'rgba(123,92,250,0.03)';
        ctx.fill();
        ctx.strokeStyle = front ? accent : accent2;
        ctx.globalAlpha = front ? 0.9 : 0.25;
        ctx.lineWidth = front ? 1.4 : 1;
        ctx.stroke();
        ctx.globalAlpha = 1;

        // One LED per face.
        const [cx, cy] = proj(f.c);
        const r = front ? 5 + light * 9 : 3;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.4);
        g.addColorStop(0, front ? 'rgba(255,230,200,0.95)' : 'rgba(255,107,53,0.25)');
        g.addColorStop(0.35, front ? 'rgba(255,107,53,0.55)' : 'rgba(255,107,53,0.08)');
        g.addColorStop(1, 'rgba(255,107,53,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2); ctx.fill();
      }
      if (moving) raf = requestAnimationFrame(frame);
    }

    const start = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };
    start();
    document.addEventListener('hyphi:motion', start);
    addEventListener('resize', start);
    return {
      set(name) { if (V[name]) { current = solid(name); start(); } },
      faces: (name) => (V[name] ? solid(name).faces.length : 0),
    };
  }

  window.HyphiSolids = { mount, names: Object.keys(V) };
})();
