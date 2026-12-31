// Grows a pattern for the folded lily from a seed, in the browser: the same seed always gives the same flower. From the makers in
// hyphi/origami-generative (framed.py and new.py). Rules of every pattern: a plain border round each panel, one drawing for both sides of
// the sheet, four equal petals. So only one quarter of the flat sheet is made, 10 dots for each millimetre: 0 = border or line, 1 = window.
import { Rng, seedDigest } from "../src/seed.js";

const DOT = 0.1, LINE = 0.56;                              // mm; a line is wide enough for a 0.4 mm nozzle
const SIDE = Math.tan(Math.PI / 8), PLEAT = Math.PI / 16;
const near = (q) => Math.abs(q - Math.round(q));

/** Places on the sheet, as the makers need them. x, y: across a petal from its middle line, and along it from its tip.
 *  R, f: from the center of the sheet, and across one pleat (0 to 1, turned round at each fold, so that lines meet there). */
let places = null;
function placesOf(n) {
  if (places?.n === n) return places;
  const p = { n, a: new Float32Array(n * n), b: new Float32Array(n * n), x: new Float32Array(n * n), y: new Float32Array(n * n), R: new Float32Array(n * n), f: new Float32Array(n * n) };
  for (let j = 0; j < n; j++) for (let i = 0; i <= j; i++) {
    const k = j * n + i, a = 50 - (i + 0.5) * DOT, b = 50 - (j + 0.5) * DOT, s = 50 - b, t = 50 - a, far = Math.hypot(s, t), at = Math.atan2(t, s), w = Math.min(at, Math.PI / 4 - at);
    const g = Math.atan2(b, a) / PLEAT, m = Math.floor(g);
    p.a[k] = a; p.b[k] = b; p.x[k] = far * Math.sin(Math.abs(w)); p.y[k] = far * Math.cos(w);
    p.R[k] = Math.hypot(a, b); p.f[k] = m % 2 ? 1 - (g - m) : g - m;
  }
  return (places = p);
}
/** Draws at(k) on every open dot. The sheet is the same on both sides of its diagonal. */
function drawn(n, part, at) {
  const out = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i <= j; i++) { const k = j * n + i; if (part[k] && at(k, part[k])) out[k] = out[i * n + j] = 1; }
  return out;
}

const PETAL = 1, BODY = 2;                                 // the values in petals/panels.bin; 3 is the rest, 0 the borders
const MAKERS = {
  /** Even cells: every center moves to the middle of its cell, again and again. */
  cells(rng, n, part) {
    const gap = rng.uniform(3.2, 5.2), count = Math.round(1250 / (gap * gap * 0.866)), X = new Float64Array(count), Y = new Float64Array(count);
    for (let i = 0; i < count; i++) { const u = rng.uniform(0, 50), v = rng.uniform(0, 50); X[i] = Math.max(u, v); Y[i] = Math.min(u, v); }
    // the mirror images of the centers, in squares of 5 mm
    const B = 5, W = 15, PX = new Float64Array(count * 4), PY = new Float64Array(count * 4), next = new Int32Array(count * 4), head = new Int32Array(W * W), D = [9e9, 9e9, 9e9], J = [0, 0, 0];
    const cell = (v) => Math.max(0, Math.min(W - 1, Math.floor(v / B) + 2));
    const sort = () => {
      head.fill(-1);
      for (let i = 0; i < count * 4; i++) {
        const k = i % count, m = (i / count) | 0;
        PX[i] = m === 1 ? Y[k] : m === 3 ? 100 - X[k] : X[k]; PY[i] = m === 1 ? X[k] : m === 2 ? -Y[k] : Y[k];
        const c = cell(PY[i]) * W + cell(PX[i]); next[i] = head[c]; head[c] = i;
      }
    };
    const nearest = (x, y, want) => {
      D[0] = D[1] = D[2] = 9e9;
      const cx = cell(x), cy = cell(y);
      for (let r = 1; r < 4; r++) {
        for (let v = Math.max(0, cy - r); v <= Math.min(W - 1, cy + r); v++) for (let u = Math.max(0, cx - r); u <= Math.min(W - 1, cx + r); u++) {
          if (r > 1 && Math.max(Math.abs(u - cx), Math.abs(v - cy)) < r) continue;
          for (let i = head[v * W + u]; i >= 0; i = next[i]) {
            const d = (PX[i] - x) ** 2 + (PY[i] - y) ** 2;
            if (d < D[0]) { D[2] = D[1]; J[2] = J[1]; D[1] = D[0]; J[1] = J[0]; D[0] = d; J[0] = i; }
            else if (d < D[1]) { D[2] = D[1]; J[2] = J[1]; D[1] = d; J[1] = i; }
            else if (d < D[2]) { D[2] = d; J[2] = i; }
          }
        }
        if (D[want] < (r * B) ** 2) return;
      }
    };
    const sx = new Float64Array(count), sy = new Float64Array(count), c = new Float64Array(count);
    for (let turn = 0; turn < 26; turn++) {
      sort(); sx.fill(0); sy.fill(0); c.fill(0);
      for (let x = 0.3; x < 50; x += 0.6) for (let y = 0.3; y <= x; y += 0.6) { nearest(x, y, 0); if (J[0] < count) { sx[J[0]] += x; sy[J[0]] += y; c[J[0]]++; } }
      for (let i = 0; i < count; i++) if (c[i]) { X[i] = sx[i] / c[i]; Y[i] = sy[i] / c[i]; }
    }
    sort();
    const { a, b } = placesOf(n);
    return drawn(n, part, (k) => {
      nearest(a[k], b[k], 2);
      for (const m of [1, 2]) if ((D[m] - D[0]) / (2 * Math.hypot(PX[J[m]] - PX[J[0]], PY[J[m]] - PY[J[0]])) <= LINE / 2) return false;
      return true;
    });
  },
  /** Slanted veins that meet at the middle of each petal. The seed sets how steep, how far apart and how bent they are. */
  veins(rng, n, part) {
    const { a, b, x, y, R, f } = placesOf(n), pitch = rng.uniform(2, 3.7), turn = rng.uniform(0.4, 1.2), bend = rng.uniform(-0.055, 0.055), from = rng.random(), lean = rng.uniform(0.15, 1) * (rng.random() < 0.5 ? -1 : 1), up = rng.random();
    const [co, si] = [Math.cos(turn), Math.sin(turn)];
    return drawn(n, part, (k, p) => {
      if (p === PETAL) return (near((y[k] * co + x[k] * si + bend * x[k] * x[k]) / pitch + from) * pitch) / Math.hypot(co, si + 2 * bend * x[k]) > LINE / 2;
      if (p === BODY) return (near((R[k] + lean * f[k] * PLEAT * R[k]) / pitch + up) * pitch) / Math.hypot(1, lean) > LINE / 2;
      return near((100 - a[k] - b[k]) / Math.SQRT2 / pitch + from) * pitch > LINE / 2;
    });
  },
  /** Long lines that run from the throat to the tip and sway together. */
  streams(rng, n, part) {
    const { x, y, R, f } = placesOf(n), pitch = rng.uniform(1.6, 2.25), wide = rng.uniform(0.5, 1.45), long = rng.uniform(3.6, 6.4), a = rng.uniform(0, 6.283), c = rng.uniform(0, 6.283), off = rng.uniform(0, 1), side = rng.uniform(0.4, 0.6), bodyWide = rng.uniform(0.3, 0.75), bodyLong = rng.uniform(2.8, 4.6);
    return drawn(n, part, (k, p) => {
      if (p === PETAL) {
        const q = (x[k] + wide * Math.sin(y[k] / long + a) * Math.min(1, x[k] / 2)) / pitch;
        return (near(q + off) * pitch) / Math.hypot(1, (wide / long) * Math.cos(y[k] / long + a)) > LINE / 2;
      }
      return Math.abs((f[k] - side) * PLEAT * R[k] + bodyWide * Math.sin(R[k] / bodyLong + c)) > LINE / 2;
    });
  },
  /** Drops that grow from the tip of a petal to the throat. The seed sets how many, how long, and where they start. */
  drops(rng, n, part) {
    const { x, y, R, f } = placesOf(n), across = rng.choice([1.5, 2, 2]), step = Math.PI / 8 / across, long = rng.uniform(1.15, 1.75), fat = rng.uniform(0.94, 1.03), from = rng.random(), flip = rng.random() < 0.3 ? -1 : 1;
    const apart = step * 0.92 * (0.5 + long / 2.7), seats = [];
    for (let i = -2; i < 40; i++) {
      const at = 6.2 * Math.exp(apart * (i - from));
      if (at > 46) break;
      for (let w = i % 2 ? step / 2 : 0; w < Math.PI / 8 + 0.01; w += step) seats.push([w, at, Math.min((step * at) / 2 - 0.34, 2.7) * fat * rng.uniform(0.92, 1)]);
    }
    const bodies = [];
    for (let i = 0; i < 24; i++) { const at = 12 * Math.exp(0.2 * (0.5 + long / 2.7) * (i - from)), a = (PLEAT * at) / 2 - 0.95; if (a > 0.8) bodies.push([at, a * fat * rng.uniform(0.92, 1)]); }
    // round at the bottom, a point at the top
    const inside = (u, v, a) => { const h = a * long, q = (v * flip + h) / (2 * h); return q > 0 && q < 1 && Math.abs(u) < a * 1.617 * Math.sqrt(q) * (1 - q) ** 0.75; };
    return drawn(n, part, (k, p) => {
      if (p === PETAL) {
        const far = Math.hypot(x[k], y[k]), w = Math.atan2(x[k], y[k]);
        for (const [seat, at, a] of seats) if (Math.abs(at - far) < a * long && inside((w - seat) * far, at - far, a)) return true;
        return false;
      }
      for (const [at, a] of bodies) if (Math.abs(R[k] - at) < a * long && inside((f[k] - 0.5) * PLEAT * R[k], R[k] - at, a)) return true;
      return false;
    });
  },
  /** One grid of triangles. The seed turns it and sets its size, and opens some lines, so that two triangles become one window. */
  triangles(rng, n, part) {
    const { a, b } = placesOf(n), side = rng.uniform(3.7, 5.3), h = (side * Math.sqrt(3)) / 2, turn = rng.uniform(0, Math.PI / 3), [co, si] = [Math.cos(turn), Math.sin(turn)], du = rng.random(), dv = rng.random(), open = rng.uniform(0, 0.42), W = 64;
    // each triangle that points up can open one of its three lines
    const gone = Array.from({ length: W * W }, () => (rng.random() < open ? rng.randrange(3) : -1)), at = (i, j) => gone[(j & (W - 1)) * W + (i & (W - 1))];
    return drawn(n, part, (k) => {
      const u = 50 - b[k], v = 50 - a[k], s = (u * co + v * si) / side + du, r = (v * co - u * si) / h + dv, j = Math.floor(r), q = s - r / 2, i = Math.floor(q), y = r - j, x = q - i, up = x + y < 1;
      // the lines: 0 the base, 1 the left one, 2 the slanted one
      const d = up ? [y, x, 1 - x - y] : [1 - y, 1 - x, x + y - 1], whose = up ? null : [[i, j + 1], [i + 1, j], [i, j]];
      for (let m = 0; m < 3; m++) if (d[m] * h <= LINE / 2 && (whose ? at(whose[m][0], whose[m][1]) : at(i, j)) !== m) return false;
      return true;
    });
  },
};
/** the narrowest and the smallest window that prints well: mm and mm2 */
const LEAST = { cells: [0.55, 1.6], veins: [0.55, 1.6], triangles: [0.55, 1.6], streams: [0.9, 3], drops: [0.9, 3] };
export const GROWN = Object.keys(MAKERS);

/** how far each dot is from the nearest one that has this value, squared, in dots */
function away(cells, n, value) {
  const FAR = 1e6, d = new Float32Array(n * n), line = new Float32Array(n), at = new Int32Array(n), edge = new Float32Array(n + 1);
  for (let x = 0; x < n; x++) {
    let run = FAR;
    for (let y = 0; y < n; y++) { run = cells[y * n + x] === value ? 0 : run + 1; d[y * n + x] = run; }
    run = FAR;
    for (let y = n - 1; y >= 0; y--) { run = cells[y * n + x] === value ? 0 : run + 1; const k = y * n + x; if (run < d[k]) d[k] = run; d[k] = Math.min(FAR, d[k] * d[k]); }
  }
  for (let y = 0; y < n; y++) {
    const row = y * n;
    let k = 0; at[0] = 0; edge[0] = -Infinity; edge[1] = Infinity;
    for (let x = 0; x < n; x++) line[x] = d[row + x];
    for (let x = 1; x < n; x++) {
      let s;
      while ((s = (line[x] + x * x - line[at[k]] - at[k] * at[k]) / (2 * (x - at[k]))) <= edge[k]) k--;
      at[++k] = x; edge[k] = s; edge[k + 1] = Infinity;
    }
    k = 0;
    for (let x = 0; x < n; x++) { while (edge[k + 1] < x) k++; d[row + x] = (x - at[k]) ** 2 + line[at[k]]; }
  }
  return d;
}
/** Rounds the corners of the windows, and closes those that are too narrow or too small to print. */
function tidy(cells, n, [width, area]) {
  const r = (width / 2 / DOT) ** 2, core = away(cells, n, 0).map((d) => (d >= r ? 1 : 0)), d = away(core, n, 1);
  for (let k = 0; k < cells.length; k++) if (d[k] >= r) cells[k] = 0;
  const seen = new Uint8Array(n * n), todo = new Int32Array(n * n), least = area / DOT / DOT;
  for (let k = 0; k < cells.length; k++) {
    if (!cells[k] || seen[k]) continue;
    let end = 1; todo[0] = k; seen[k] = 1;
    for (let i = 0; i < end; i++) {
      const c = todo[i], x = c % n;
      for (const m of [x ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c - n, c + n]) if (m >= 0 && m < cells.length && cells[m] && !seen[m]) { seen[m] = 1; todo[end++] = m; }
    }
    if (end < least) for (let i = 0; i < end; i++) cells[todo[i]] = 0;
  }
  return cells;
}
/** One quarter of the sheet, for a pattern and a seed. panels is the picture of the panels, petals/panels.bin. */
export function growPetals(pattern, seed, panels) {
  const { n, cells } = panels, rng = new Rng(seedDigest(seed, `hyphi.petals.v1|${pattern}|`));
  return { sides: 1, quarter: 1, n, cells: tidy(MAKERS[pattern](rng, n, cells), n, LEAST[pattern]) };
}
