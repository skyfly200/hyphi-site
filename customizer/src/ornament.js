// Seeded ornament customization: shape + "stained-glass" rib pattern in every translucent window.
// Ribs are moved from the translucent window part into the dark frame part, so the fold-flat net still prints in
// two materials with the outer face down; the baked panels, clips, hinge films and fold transforms are untouched.
import { Rng, sha256, seedDigest, toHex } from "./seed.js";
import { Grid, PATTERN_FUNCS, arange, convexSd } from "./patterns.js";

export const DOMAIN_ORNAMENT = "smartsprout.ornament.v2|";
export const ORNAMENT_SHAPES = ["Tetrahedron", "Cube", "Octahedron", "Dodecahedron", "Icosahedron"];
export const ORNAMENT_PATTERNS = ["voronoi", "pebbles", "hyphae", "contours", "truchet", "moire"];

// printable limits for 0.4 mm nozzle two-material panels (mm)
export const RIB = {
  width: 0.7,        // nominal rib width
  minRib: 0.56,      // thinner rib slivers are removed (2 extrusion lines at 0.28 min)
  minCell: 0.9,      // translucent cells narrower than this are closed (light would not get through)
  res: 0.08,         // field resolution in mm
  cellsAcross: 2.6,  // pattern cells across the window diameter (density 1.0)
  minScale: 2.0,     // pattern-space scale floor: cells never smaller than ~4 mm, so small windows stay mostly glass
};

// ---------------------------------------------------------------- small 2D helpers
export function hull2d(points) {
  const pts = [...new Map(points.map((p) => [`${p[0].toFixed(6)},${p[1].toFixed(6)}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function polygonInradius(hull) {
  const sd = convexSd(hull);
  let cx = 0, cy = 0;
  for (const [x, y] of hull) { cx += x; cy += y; }
  cx /= hull.length;
  cy /= hull.length;
  return { centre: [cx, cy], inradius: sd(cx, cy) };
}

/**
 * Marching squares on a row-major field; returns closed loops around the region value < iso with the region on the
 * LEFT (outer loops CCW, holes CW), ready for CrossSection's Positive fill. Outside the grid counts as >= iso.
 */
export function contourLoops(field, nx, ny, x0, y0, dx, dy, iso) {
  const W = nx + 2, H = ny + 2;
  const v = (i, j) => (i < 1 || j < 1 || i > nx || j > ny ? iso + 1 : field[(j - 1) * nx + (i - 1)]);
  const px = (i) => x0 + (i - 1) * dx;
  const py = (j) => y0 + (j - 1) * dy;
  const next = new Map();
  const point = new Map();
  const edgePoint = (key, xa, ya, va, xb, yb, vb) => {
    if (!point.has(key)) {
      const t = (iso - va) / (vb - va);
      point.set(key, [xa + (xb - xa) * t, ya + (yb - ya) * t]);
    }
    return key;
  };
  for (let j = 0; j < H - 1; j++) {
    for (let i = 0; i < W - 1; i++) {
      // corners CCW: a (i,j) b (i+1,j) c (i+1,j+1) d (i,j+1)
      const va = v(i, j), vb = v(i + 1, j), vc = v(i + 1, j + 1), vd = v(i, j + 1);
      const ia = va < iso, ib = vb < iso, ic = vc < iso, id = vd < iso;
      if (ia === ib && ib === ic && ic === id) continue;
      const corners = [[i, j, va, ia], [i + 1, j, vb, ib], [i + 1, j + 1, vc, ic], [i, j + 1, vd, id]];
      const keys = [`H${i},${j}`, `V${i + 1},${j}`, `H${i},${j + 1}`, `V${i},${j}`];
      const X = [], Y = [];   // X: inside -> outside crossings, Y: outside -> inside (CCW order)
      for (let k = 0; k < 4; k++) {
        const [ci, cj, cv, cin] = corners[k];
        const [ni, nj, nv, nin] = corners[(k + 1) % 4];
        if (cin === nin) continue;
        const key = edgePoint(keys[k], px(ci), py(cj), cv, px(ni), py(nj), nv);
        (cin ? X : Y).push({ k, key });
      }
      if (X.length === 1) {
        next.set(X[0].key, Y[0].key);
      } else {
        const centreInside = (va + vb + vc + vd) / 4 < iso;
        // pair each X with the following Y (centre inside) or the preceding Y (centre outside), CCW
        for (const x of X) {
          const ys = Y.map((y) => ({ ...y, d: (y.k - x.k + 4) % 4 }));
          ys.sort((a, b) => a.d - b.d);
          next.set(x.key, centreInside ? ys[0].key : ys[ys.length - 1].key);
        }
      }
    }
  }
  const loops = [];
  const seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let k = start;
    while (k !== undefined && !seen.has(k)) {
      seen.add(k);
      loop.push(point.get(k));
      k = next.get(k);
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

// Exact squared Euclidean distance transform (Felzenszwalb & Huttenlocher): for every cell, squared distance (in
// cells) to the nearest cell where target[k] is truthy.
export function edt(target, nx, ny) {
  const INF = 1e20;
  const g = new Float64Array(nx * ny);
  const f = new Float64Array(Math.max(nx, ny));
  const d = new Float64Array(Math.max(nx, ny));
  const v = new Int32Array(Math.max(nx, ny));
  const z = new Float64Array(Math.max(nx, ny) + 1);
  const pass = (n) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) f[j] = target[j * nx + i] ? 0 : INF;
    pass(ny);
    for (let j = 0; j < ny; j++) g[j * nx + i] = d[j];
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) f[i] = g[j * nx + i];
    pass(nx);
    for (let i = 0; i < nx; i++) g[j * nx + i] = d[i];
  }
  return g;
}

/** Morphological open (remove features thinner than 2*rOpen) then close (fill gaps narrower than 2*rClose); radii in cells. */
export function openClose(mask, nx, ny, rOpen, rClose) {
  const n = nx * ny;
  const not = (m) => { const o = new Uint8Array(n); for (let k = 0; k < n; k++) o[k] = m[k] ? 0 : 1; return o; };
  const ro2 = rOpen * rOpen, rc2 = rClose * rClose;
  const d1 = edt(not(mask), nx, ny);
  const eroded = new Uint8Array(n);
  for (let k = 0; k < n; k++) eroded[k] = mask[k] && d1[k] > ro2 ? 1 : 0;
  const d2 = edt(eroded, nx, ny);
  const opened = new Uint8Array(n);
  for (let k = 0; k < n; k++) opened[k] = d2[k] <= ro2 ? 1 : 0;
  const d3 = edt(opened, nx, ny);
  const dil = new Uint8Array(n);
  for (let k = 0; k < n; k++) dil[k] = d3[k] <= rc2 ? 1 : 0;
  const d4 = edt(not(dil), nx, ny);
  const closed = new Uint8Array(n);
  for (let k = 0; k < n; k++) closed[k] = dil[k] && d4[k] > rc2 ? 1 : 0;
  return closed;
}

/** Signed field (cells, < 0 inside) whose zero level is the boundary of a binary mask, for smooth contouring. */
export function maskField(mask, nx, ny) {
  const n = nx * ny;
  const inv = new Uint8Array(n);
  for (let k = 0; k < n; k++) inv[k] = mask[k] ? 0 : 1;
  const din = edt(inv, nx, ny);
  const dout = edt(mask, nx, ny);
  const out = new Float64Array(n);
  for (let k = 0; k < n; k++) out[k] = mask[k] ? 0.5 - Math.sqrt(din[k]) : Math.sqrt(dout[k]) - 0.5;
  return out;
}

/** Douglas-Peucker simplification of a closed loop (tolerance in mm). */
export function simplifyLoop(loop, tol) {
  const n = loop.length;
  if (n < 8) return loop;
  // split the closed loop at its two farthest-apart points (by index halves) and simplify each open chain
  const keep = new Uint8Array(n);
  const stack = [[0, Math.floor(n / 2)], [Math.floor(n / 2), n]];
  keep[0] = keep[Math.floor(n / 2)] = 1;
  while (stack.length) {
    const [a, b] = stack.pop();
    const pa = loop[a], pb = loop[b % n];
    const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
    const L = Math.hypot(dx, dy) || 1e-12;
    let worst = -1, wi = -1;
    for (let i = a + 1; i < b; i++) {
      const p = loop[i];
      const d = Math.abs((p[0] - pa[0]) * dy - (p[1] - pa[1]) * dx) / L;
      if (d > worst) { worst = d; wi = i; }
    }
    if (worst > tol) {
      keep[wi] = 1;
      stack.push([a, wi], [wi, b]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(loop[i]);
  return out.length >= 3 ? out : loop;
}

// ---------------------------------------------------------------- per-face rib design
function faceRng(digest, face) {
  const buf = new Uint8Array(digest.length + 2);
  buf.set(digest);
  buf[digest.length] = 0x66;   // 'f'
  buf[digest.length + 1] = face;
  return new Rng(sha256(buf));
}

/**
 * Rib outlines (2D loops, flat print frame) for every window of one shape.
 * options: { pattern: "auto"|"none"|name, density: 0.6..1.6 }
 */
export function ornamentRibs(ornManifest, shape, seed, options = {}) {
  const V = ornManifest.variants[shape];
  if (!V) throw new Error(`unknown ornament shape ${shape}`);
  const digest = seedDigest(seed, DOMAIN_ORNAMENT);
  let pattern = options.pattern ?? "auto";
  if (pattern === "auto") pattern = ORNAMENT_PATTERNS[digest[1] % ORNAMENT_PATTERNS.length];
  const density = options.density ?? 1.0;
  const faces = [];
  if (pattern === "none") return { pattern, digest: toHex(digest), faces: V.faces.map((F) => ({ loops: [], hull: hull2d(F.windowTop), params: {} })) };
  V.faces.forEach((F, f) => {
    const hull = hull2d(F.windowTop);
    const { centre, inradius } = polygonInradius(hull);
    // pattern space = real / k; the generator's ~2 mm cells become ~ (2 * inradius / cellsAcross) mm
    const k = Math.max(RIB.minScale, inradius / (RIB.cellsAcross * density));
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const [x, y] of hull) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    const pad = 0.6;
    const res = RIB.res / k;
    const G = new Grid(arange((minx - pad) / k, (maxx + pad) / k + 1e-9, res), arange((miny - pad) / k, (maxy + pad) / k + 1e-9, res));
    const hullK = hull.map(([x, y]) => [x / k, y / k]);
    const sdK = convexSd(hullK);
    const M = new Uint8Array(G.n);
    for (let q = 0; q < G.n; q++) M[q] = sdK(G.X[q], G.Y[q]) > -pad / k ? 1 : 0;
    const halfW = RIB.width / 2 / k;
    const prm = { groove_w: 2 * halfW, bevel: 0.02, tip_w: halfW, root_w: halfW * 1.7 };
    const ctx = {
      res,
      free: (x, y, margin = 0.3) => sdK(x, y) > margin * 0.5,
      roots(rng_, nMain) {
        // branches grow in from the frame: start just inside the window edge, heading to the centre
        const out = [];
        const n = Math.max(3, Math.round(nMain * 0.6));
        const per = hullK.length;
        for (let r = 0; r < n; r++) {
          const e = (r * per) / n + rng_.uniform(0, per / n);
          const ia = Math.floor(e) % per, t = e - Math.floor(e);
          const [ax, ay] = hullK[ia], [bx, by] = hullK[(ia + 1) % per];
          let x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
          const cx = centre[0] / k, cy = centre[1] / k;
          const L = Math.hypot(cx - x, cy - y) || 1;
          x += ((cx - x) / L) * 0.35;
          y += ((cy - y) / L) * 0.35;
          out.push([x, y, Math.atan2(cy - y, cx - x)]);
        }
        return out;
      },
    };
    const rng = faceRng(digest, f);
    const bounds = [G.gx[0], G.gy[0], G.gx[G.nx - 1], G.gy[G.ny - 1]];
    const h = PATTERN_FUNCS[pattern](rng, G, M, bounds, prm, ctx);
    // printable ribs: open/close on the raster with exact distance transforms (cells are RIB.res mm)
    // the frame around the window is dark too, so narrow glass slivers against the window edge get closed
    const rib = new Uint8Array(G.n);
    for (let q = 0; q < G.n; q++) rib[q] = sdK(G.X[q], G.Y[q]) <= 0 || h[q] < 0.5 ? 1 : 0;
    const clean = openClose(rib, G.nx, G.ny, RIB.minRib / 2 / RIB.res, RIB.minCell / 2 / RIB.res);
    const field = maskField(clean, G.nx, G.ny);
    const loopsK = contourLoops(field, G.nx, G.ny, G.gx[0], G.gy[0], res, res, 0);
    const loops = loopsK.map((loop) => simplifyLoop(loop.map(([x, y]) => [x * k, y * k]), 0.02));
    const params = { ...prm };
    for (const key of ["groove_w", "bevel", "tip_w", "root_w"]) delete params[key];
    faces.push({ loops, hull, scale: k, params });
  });
  return { pattern, digest: toHex(digest), faces };
}

// ---------------------------------------------------------------- solids
function toManifold(wasm, positions, indices) {
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices });
  mesh.merge();
  return new wasm.Manifold(mesh);
}

/** Clean printable rib CrossSection for one face, clipped to its window (+0.05 mm into the frame). */
export function faceRibSection(wasm, face) {
  if (!face.loops.length) return null;
  const raw = new wasm.CrossSection(face.loops);
  const win = new wasm.CrossSection([face.hull]).offset(0.05, "Miter");
  const out = raw.intersect(win);
  raw.delete();
  win.delete();
  return out.isEmpty() ? null : out;
}

/**
 * Build the customized ornament. Returns per-face parts (flat frame) and the printable frame/windows solids.
 * assets: { manifest, panels[f], windows[f], films[] } as loaded by loadOrnamentAssets.
 */
export function buildOrnament(wasm, orn, shape, seed, options = {}) {
  const t0 = performance.now();
  const V = orn.manifest.variants[shape];
  const A = orn.shapes[shape];
  const design = ornamentRibs(orn.manifest, shape, seed, options);
  const T = orn.manifest.params.T;
  const faces = [];
  let ribArea = 0, windowArea = 0;
  design.faces.forEach((d, f) => {
    const win = toManifold(wasm, A.windows[f].positions, A.windows[f].indices);
    const section = faceRibSection(wasm, d);
    let ribPart = null, glass = win;
    if (section) {
      ribArea += section.area();
      const ribSolid = section.extrude(T + 0.4).translate([0, 0, -0.2]);
      ribPart = win.intersect(ribSolid);
      glass = win.subtract(ribSolid);
      ribSolid.delete();
      section.delete();
    }
    windowArea += new wasm.CrossSection([d.hull]).area();
    faces.push({ glass, ribPart, fold: V.faces[f].fold, led: V.faces[f].led });
  });
  const ms = Math.round(performance.now() - t0);
  return { design, faces, ribCoverage: windowArea ? ribArea / windowArea : 0, ms };
}

/**
 * Fast preview: ribs as 2D-clipped extrusions drawn over the baked glass (no 3D booleans). The printable build
 * (buildOrnament + ornamentPrintParts) does the exact split into frame and glass.
 */
export function ornamentPreview(wasm, orn, shape, seed, options = {}) {
  const t0 = performance.now();
  const V = orn.manifest.variants[shape];
  const A = orn.shapes[shape];
  const design = ornamentRibs(orn.manifest, shape, seed, options);
  const T = orn.manifest.params.T;
  let ribArea = 0, windowArea = 0;
  const faces = design.faces.map((d, f) => {
    const section = faceRibSection(wasm, d);
    let rib = null;
    if (section) {
      ribArea += section.area();
      const solid = section.extrude(T + 0.04).translate([0, 0, -0.02]);
      rib = meshOf(solid);
      solid.delete();
      section.delete();
    }
    const win = new wasm.CrossSection([d.hull]);
    windowArea += win.area();
    win.delete();
    return { rib, glass: A.windows[f], panel: A.panels[f], fold: V.faces[f].fold, led: V.faces[f].led };
  });
  return { design, faces, ribCoverage: windowArea ? ribArea / windowArea : 0, ms: Math.round(performance.now() - t0) };
}

/** Concatenate disjoint closed meshes into one Manifold without a boolean (Manifold 4 has no compose()). */
export function concatManifolds(wasm, parts) {
  const meshes = parts.map((p) => meshOf(p));
  const nv = meshes.reduce((s, m) => s + m.positions.length, 0);
  const nt = meshes.reduce((s, m) => s + m.indices.length, 0);
  const pos = new Float32Array(nv);
  const idx = new Uint32Array(nt);
  let vo = 0, to = 0;
  for (const m of meshes) {
    pos.set(m.positions, vo);
    for (let k = 0; k < m.indices.length; k++) idx[to + k] = m.indices[k] + vo / 3;
    vo += m.positions.length;
    to += m.indices.length;
  }
  return toManifold(wasm, pos, idx);
}

/** Printable two-material parts: frame (baked panels + films, plus the ribs) and windows (translucent glass). */
export function ornamentPrintParts(wasm, orn, shape, built) {
  const A = orn.shapes[shape];
  const base = A.frame
    ? [toManifold(wasm, A.frame.positions, A.frame.indices)]
    : [...A.panels.map((p) => toManifold(wasm, p.positions, p.indices)), ...A.films.map((m) => toManifold(wasm, m.positions, m.indices))];
  const ribs = built.faces.filter((F) => F.ribPart).map((F) => F.ribPart);
  const frame = ribs.length ? wasm.Manifold.union([...base, ...ribs]) : base.length === 1 ? base[0] : wasm.Manifold.union(base);
  const windows = concatManifolds(wasm, built.faces.map((F) => F.glass));
  return { frame, windows };
}

export function meshOf(manifold) {
  const mesh = manifold.getMesh();
  const np = mesh.numProp;
  const n = mesh.vertProperties.length / np;
  const pos = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    pos[v * 3] = mesh.vertProperties[v * np];
    pos[v * 3 + 1] = mesh.vertProperties[v * np + 1];
    pos[v * 3 + 2] = mesh.vertProperties[v * np + 2];
  }
  return { positions: pos, indices: Uint32Array.from(mesh.triVerts) };
}

/** Seeded LED palette for the preview (hue walk from the digest). */
export function ledPalette(digestHex, n) {
  const b = (i) => parseInt(digestHex.substr((i % 32) * 2, 2), 16);
  const base = b(4) / 255;
  const spread = 0.15 + (b(5) / 255) * 0.6;
  const out = [];
  for (let f = 0; f < n; f++) {
    const hue = (base + spread * ((f * 0.618034) % 1)) % 1;
    out.push(hsv(hue, 0.85, 1));
  }
  return out;
}

function hsv(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}
