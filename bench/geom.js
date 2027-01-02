// Hyphi print generators, ported from the Python scripts to manifold-3d (same geometry kernel). mm.
// Calyx: hyphi/calyx/round6/src (calyx2.py to calyx6.py). Lily sheet: lily_sheets_v9 to v11b. License: MIT
const TAU = 2 * Math.PI, DEG = Math.PI / 180;
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
const clip = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// Every WASM object made during a run is freed at the end of the run.
export function makeTracker(wasm) {
  const live = [];
  const wrap = (obj, name) => {
    const f = obj[name];
    if (typeof f !== 'function') return;
    obj[name] = function (...a) { const r = f.apply(this, a); for (const x of [].concat(r)) if (x && typeof x.delete === 'function' && x !== this) live.push(x); return r; };
  };
  for (const C of [wasm.Manifold, wasm.CrossSection]) {
    for (const n of Object.getOwnPropertyNames(C.prototype)) if (!['constructor', 'delete'].includes(n)) wrap(C.prototype, n);
    for (const n of Object.getOwnPropertyNames(C)) if (!['prototype', 'length', 'name'].includes(n)) wrap(C, n);
  }
  return { keep: x => (live.push(x), x), free: () => { while (live.length) { try { live.pop().delete(); } catch {} } } };
}

const meshOf = m => { const g = m.getMesh(); const n = g.numProp, v = new Float64Array(g.vertProperties.length / n * 3);
  for (let i = 0, j = 0; i < g.vertProperties.length; i += n, j += 3) { v[j] = g.vertProperties[i]; v[j + 1] = g.vertProperties[i + 1]; v[j + 2] = g.vertProperties[i + 2]; }
  return { v, t: Uint32Array.from(g.triVerts) }; };
const statsOf = m => ({ volume: m.volume(), pieces: m.decompose().length, box: m.boundingBox() });
const box = (M, x0, x1, y0, y1, z0, z1) => M.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);

/* ---------------- Calyx ---------------- */
export const CALYX_V5 = {
  cups: 2, beads: 2, baseHole: 5.4, ribGap: 4.6, fit: 0.7, wireHole: 4.2,
  ribCount: 6, grip: 5.5, beadSize: 0.5, beadWire: 3.9, flapRib: 0.35, slotGap: 0.3, wireGrooves: 2,
  sweep: 'none', sweepStep: 0.2,
};
const CLEAR = 0.12, WALL = 0.8, Z0 = 13.5, ZR = 18.5, Z1 = 20.3;
const PX = [-12, 0, 12, 22, 27, 33, 39, 45, 51, 57, 63].map(d => d * DEG);
const PY = [1.035, 1, 1.035, 1.11, 1.145, 1.135, 1.10, 1.075, 1.10, 1.135, 1.145];
function pchip(x, y) {             // same rule as scipy.interpolate.PchipInterpolator
  const n = x.length, h = [], d = [];
  for (let i = 0; i < n - 1; i++) { h.push(x[i + 1] - x[i]); d.push((y[i + 1] - y[i]) / h[i]); }
  const m = new Array(n);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  }
  const end = (h0, h1, d0, d1) => { let s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (Math.sign(s) !== Math.sign(d0)) s = 0; else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(s) > 3 * Math.abs(d0)) s = 3 * d0; return s; };
  m[0] = end(h[0], h[1], d[0], d[1]); m[n - 1] = end(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  return q => { let i = 0; while (i < n - 2 && q > x[i + 1]) i++; const t = (q - x[i]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h[i] * m[i + 1]; };
}
const _f = pchip(PX, PY);
const mod = (a, n) => ((a % n) + n) % n;
const lil = (d, a) => d * _f(Math.abs(mod(a + Math.PI / 4, Math.PI / 2) - Math.PI / 4));
const sq = (d, a, n = 6) => d / Math.pow(Math.abs(Math.cos(a)) ** n + Math.abs(Math.sin(a)) ** n, 1 / n);
const N = 192, A = Array.from({ length: N }, (_, i) => i * TAU / N);
const ring = f => A.map(f);
const at = (v, i) => typeof v === 'number' ? v : v[i];

function lathe(wasm, rows) {
  const K = rows.length, v = new Float32Array(K * N * 3), f = new Uint32Array(K * N * 6);
  rows.forEach(([r, z], k) => { for (let i = 0; i < N; i++) { const o = (k * N + i) * 3; v[o] = at(r, i) * Math.cos(A[i]); v[o + 1] = at(r, i) * Math.sin(A[i]); v[o + 2] = at(z, i); } });
  let o = 0;
  for (let k = 0; k < K; k++) { const p = k * N, q = ((k + 1) % K) * N;
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; f.set([p + i, p + j, q + j, p + i, q + j, q + i], o); o += 6; } }
  const m = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
  if (!(m.volume() > 0)) throw new Error('These sizes make a shape that folds through itself.');
  return m;
}

function cupShell(wasm, T, { fit, stemR, hole, grip }) {
  const { Manifold: M, CrossSection: C } = wasm, fl = 4.3, shelf = 3.5, z0 = shelf - grip, rim = 9, tip = 12, sr = stemR + 1.1;
  const flat = z => 0.357 * z + 0.19 + CLEAR + fit;
  const top = ring(a => rim + (tip - rim) * Math.pow((1 - Math.cos(4 * a)) / 2, 1.5));
  const zj = 8, r1 = flat(zj) + WALL, h = zj - z0;
  const axis = z => { const u = clip((z - z0) / h), u2 = u * u, u3 = u2 * u;
    return z >= zj ? flat(z) + WALL : (2 * u3 - 3 * u2 + 1) * sr + (u3 - 2 * u2 + u) * h * 0.06 + (3 * u2 - 2 * u3) * r1 + (u3 - u2) * h * 0.357; };
  const out = [];
  for (const t of lin(0, 1, 60)) {
    const z = top.map(tp => z0 + (tp - z0) * t);
    const r = A.map((a, i) => { let m = clip((z[i] - z0) / h); m = m * m * (3 - 2 * m);
      const v = axis(z[i]) + (lil(flat(z[i]), a) - flat(z[i])) * m;
      const need = (z[i] >= fl ? lil(flat(z[i]), a) : stemR) + WALL - 0.05;
      if (!(v > need)) throw new Error('The cup wall gets too thin with these sizes. Change the base hole, flower fit or base depth.');
      return v - (t === 1 ? 0.25 : 0) - (t === 0 ? 0.15 : 0); });
    out.push([r, z]);
  }
  out.splice(1, 0, [out[0][0].map(r => r + 0.15), z0 + 0.15]);
  for (const t of lin(1, 0, 22)) { const z = top.map(tp => fl + (tp - fl) * t); out.push([A.map((a, i) => Math.max(lil(flat(z[i]), a), hole)), z]); }
  out.push([hole, fl - 0.01], [hole, shelf], [stemR, shelf - 0.01 - (stemR - hole)], [stemR, z0 + 0.45], [stemR + 0.12, z0 + 0.2], [stemR + 0.27, z0]);
  let m = lathe(wasm, out);
  const a = 5.8, b = rim + 0.6, ri = z => 0.13 * z + 1.75 + fit, ro = z => lil(flat(z), Math.PI / 4) + 0.4;
  const za = a + ro(a) - 0.4 - ri(a);
  const fin = C.nonZero([[[ri(za), za], [ro(a) - 0.4, a], [ro(a), a], [ro(b), b], [ri(b) + 0.9, b], [ri(b - 1.6), b - 1.6]]]).extrude(0.7).translate([0, 0, -0.35]).rotate([90, 0, 0]);
  for (let q = 0; q < 4; q++) m = m.add(fin.rotate([0, 0, 45 + 90 * q]));
  return { m, z0, sr, ridgeR: axis(z0 + 1.5) };
}

function cup(wasm, T, p, marks = 0) {
  const { Manifold: M } = wasm, R = p.baseHole / 2, r = p.ribGap / 2, hole = p.wireHole / 2;
  const s = cupShell(wasm, T, { fit: p.fit, stemR: R, hole, grip: p.grip });
  let m = s.m; const z0 = m.boundingBox().min[2], top = 3.5 - (R - hole);
  if (p.ribCount > 0) {
    const sec = (z, x) => [[R + .35, -.45, z], [R + .35, .45, z], [x, .25, z], [x, -.25, z]];
    const rib = M.hull([...sec(z0 + .5, R + .05), ...sec(z0 + 1.5, r), ...sec(top + .3, r), [R + .35, 0, top + .6]]);
    for (let q = 0; q < p.ribCount; q++) m = m.add(rib.rotate([0, 0, 360 / p.ribCount * q + 180 / p.ribCount]));
  }
  const step = 1.35 / s.sr / DEG;
  for (let q = 0; q < marks; q++) m = m.add(box(M, s.ridgeR - 0.4, s.ridgeR + 0.45, -0.3, 0.3, s.z0 + 0.5, s.z0 + 2.4).rotate([0, 0, step * (q - (marks - 1) / 2)]));
  return m;
}

function bead(wasm, T, p) {
  const { Manifold: M } = wasm, more = p.beadSize, clr = p.slotGap, wires = p.beadWire / 2;
  const R = z => ring(a => sq(0.265 * z - 0.27 + more, a, 8)), zs = lin(Z0, Z1 - 0.3, 20);
  let b = lathe(wasm, [[R(Z0).map(r => r - 0.3), Z0], ...zs.slice(1).map(z => [R(z), z]), [R(Z1 - .3).map(r => r - 0.25), Z1], [wires, Z1], [wires, Z0]]);
  const w = s => z => 0.1 + 0.2 * (s - 0.112 * z) + clr + 0.17, far = 9.5;
  const slot = (z, r0) => [[r0, -w(r0)(z), z], [far, -w(far)(z), z], [far, w(far)(z), z], [r0, w(r0)(z), z]];
  const lo = M.hull([...slot(Z0 - .5, 1.6), ...slot(ZR, 1.6)]), up = M.hull([...slot(ZR - .01, 2.75), ...slot(Z1 + .5, 2.75)]);
  for (let q = 0; q < 4; q++) b = b.subtract(lo.add(up).rotate([0, 0, 45 + 90 * q]));
  for (let q = 0; q < p.wireGrooves; q++) b = b.subtract(box(M, 0, 9, -1.05, 1.05, Z1 - 0.9, Z1 + 1).rotate([0, 0, 180 * q]));
  if (p.flapRib > 0) {
    const s0 = 3.5, sec = (z, out) => { const y = w(s0)(z); return [[s0 - .55, y + .35, z], [s0 + .55, y + .35, z], [s0 + .16, y - out, z], [s0 - .16, y - out, z]]; };
    let h = M.hull([...sec(Z0 + 1, -.15), ...sec(Z0 + 3, p.flapRib), ...sec(Z1 - .35, p.flapRib)]);
    h = h.add(h.mirror([0, 1, 0])); const env = b.hull();
    for (let q = 0; q < 4; q++) b = b.add(h.rotate([0, 0, 45 + 90 * q]).intersect(env));
  }
  return b;
}

export const SWEEPS = { baseHole: 'Stem base hole', ribGap: 'Rib gap', fit: 'Flower fit', wireHole: 'Wire hole' };

export function calyx(wasm, T, p) {
  if (p.baseHole <= p.wireHole) throw new Error('The base hole must be wider than the wire hole.');
  if (p.ribCount > 0 && p.ribGap >= p.baseHole) throw new Error('The rib gap must be smaller than the base hole.');
  const down = m => m.translate([0, 0, -m.boundingBox().min[2]]);
  const parts = [], notes = [];
  const sweep = p.sweep !== 'none';
  const nc = sweep ? 3 : p.cups;
  for (let i = 0; i < nc; i++) {
    const q = { ...p }; if (sweep) q[p.sweep] = +(p[p.sweep] + p.sweepStep * i).toFixed(3);
    if (q.baseHole <= q.wireHole || (q.ribCount > 0 && q.ribGap >= q.baseHole)) throw new Error('A cup in the test set has sizes that cross. Use a smaller step.');
    const name = sweep ? `cup ${i + 1}, ${SWEEPS[p.sweep].toLowerCase()} ${q[p.sweep]}` : `cup ${i + 1}`;
    if (sweep) notes.push(`${i + 1} ridge${i ? 's' : ''}: ${q[p.sweep]} mm`);
    parts.push({ name, kind: 'cup', m: down(cup(wasm, T, q, sweep ? i + 1 : 0)).translate([17 * (i - (nc - 1) / 2), 0, 0]) });
  }
  if (p.beads > 0) { const b = down(bead(wasm, T, p).rotate([180, 0, 0]));
    for (let i = 0; i < p.beads; i++) parts.push({ name: `lock bead ${i + 1}`, kind: 'bead', m: b.translate([17 * (i - (p.beads - 1) / 2), -17, 0]) }); }
  const out = parts.map(x => { const m = x.m.simplify(0.008); return { name: x.name, kind: x.kind, mesh: meshOf(m), stats: statsOf(m) }; });
  const assembled = [{ kind: 'cup', mesh: meshOf(cup(wasm, T, p, 0).simplify(0.008)) }];
  if (p.beads > 0) assembled.push({ kind: 'bead', mesh: meshOf(bead(wasm, T, p).simplify(0.008)) });
  return { parts: out, assembled, notes };
}

/* ---------------- Lily sheet ---------------- */
export const LILY_V11 = {
  size: 100, hole: 10, cut: 2, mode: 'wide', stressed: 2.8, flow: 1.019,
  tipFold: 0.8, layer: 0.12, fold: 0.8, doubleFold: 1.2, minLine: 0.42, slotInset: 0.8,
};
const DOUBLE = new Set([2, 3, 0, 10, 1, 25, 18]);
const circle = (r, cx, cy, n) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i * TAU / n), cy + r * Math.sin(i * TAU / n)]);
function stadium(a, b, w, q) {            // a line with round ends, same vertices as shapely's buffer
  const th = Math.atan2(b[1] - a[1], b[0] - a[0]), r = w / 2, out = [];
  for (let i = 0; i <= 2 * q; i++) { const t = th + Math.PI / 2 - i * Math.PI / (2 * q); out.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); }
  for (let i = 0; i <= 2 * q; i++) { const t = th - Math.PI / 2 - i * Math.PI / (2 * q); out.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); }
  return out.reverse();
}
function band(a, b, w) {                  // flat ends
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = -dy / L * w / 2, ny = dx / L * w / 2;
  return [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]];
}

export function lily(wasm, T, p, fold) {
  const { CrossSection: C } = wasm;
  const raw = fold.vertices_coords.map(v => [v[0], v[1]]);
  const lo = [0, 1].map(k => Math.min(...raw.map(v => v[k]))), hi = [0, 1].map(k => Math.max(...raw.map(v => v[k])));
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  const V = raw.map(v => [(v[0] - (lo[0] + hi[0]) / 2) * p.size / span, (v[1] - (lo[1] + hi[1]) / 2) * p.size / span]);
  const E = fold.edges_vertices, As = fold.edges_assignment, G = fold['lily:crease_group'];
  const R = V.map(v => Math.hypot(v[0], v[1])), inner = Math.min(...R) + 1e-3, half = p.size / 2;
  const union = list => C.union(list);
  const poly = pts => C.nonZero([pts]);
  // outline: square with a straight cut across each corner
  let sheet = poly([[-half, -half], [half, -half], [half, half], [-half, half]]);
  const w = p.cut * Math.SQRT2;
  if (w > 0) for (const [sx, sy] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
    const K = [sx * half, sy * half];
    sheet = sheet.subtract(poly([[K[0] + .5 * sx, K[1] + .5 * sy], [K[0] - sx * w, K[1] + .5 * sy], [K[0] - sx * w, K[1]], [K[0], K[1] - sy * w], [K[0] + .5 * sx, K[1] - sy * w]]));
  }
  const holeA = V.filter((v, i) => R[i] < Math.min(...R) + 1e-3).map(v => Math.atan2(v[1], v[0])).sort((a, b) => a - b);
  const film = sheet.subtract(poly(holeA.map(t => [p.hole / 2 * Math.cos(t), p.hole / 2 * Math.sin(t)])));
  const lines = [], g18 = [], g17 = [];
  E.forEach(([a, b], i) => {
    if (As[i] === 'B') return;
    const g = G[i];
    let [pa, pb] = R[a] < R[b] ? [V[a], V[b]] : [V[b], V[a]];
    const wd = DOUBLE.has(g) ? p.doubleFold : p.fold;
    if (Math.hypot(...pa) < inner) pa = [0, 0];
    lines.push(poly(stadium(pa, pb, wd, 6)));
    if (g === 18) g18.push([V[a], V[b]]);
    if (g === 17) g17.push([V[a], V[b]]);
  });
  for (const [a, b] of g18) lines.push(poly(band(a, b, p.stressed)));
  if (p.tipFold > p.fold) for (const [a, b] of g17) lines.push(poly(band(a, b, p.tipFold)));
  const grooves = union(lines);
  const m = p.minLine / 2;
  const opened = film.subtract(grooves).offset(-m, 'Miter', 5).offset(m, 'Miter', 5).intersect(film.subtract(grooves));
  const keep = opened.decompose().filter(q => q.area() > 0.3);
  if (!keep.length) throw new Error('The folds are so wide that no panels are left.');
  const panels = union(keep);
  const FILM = p.layer, SHEET = 3 * p.layer;
  let s = film.extrude(FILM).add(panels.extrude(SHEET));
  const slots = [];
  if (p.mode !== 'wide') {
    for (const [a, b] of g18) {
      if (p.mode === 'right' && (a[0] + b[0]) / 2 < 0.3 * p.size) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = p.slotInset + p.stressed / 2;
      if (2 * k >= L) throw new Error('The cut slots are too wide for the fold line.');
      slots.push(poly(stadium([a[0] + u[0] * k, a[1] + u[1] * k], [b[0] - u[0] * k, b[1] - u[1] * k], p.stressed, 12)));
    }
    if (slots.length) s = s.subtract(union(slots).extrude(2 + SHEET).translate([0, 0, -1]));
  }
  const filmPieces = (slots.length ? film.subtract(union(slots)) : film).decompose().length;
  return {
    parts: [{ name: 'lily sheet', kind: 'sheet', mesh: meshOf(s), stats: statsOf(s) }],
    panels: keep.length, panelArea: panels.area(), filmPieces,
    outlines: { film: film.toPolygons(), panels: panels.toPolygons(), slots: slots.length ? union(slots).toPolygons() : [] },
  };
}
