// Cellular automata pattern for the Hyphi pattern module.
// An elementary (1D, two-state) cellular automaton: the first row is seeded at random, and each
// next row comes from the rule number (Wolfram code, 0..255). Rows grow along +y (up a band).
// Grooves run along the edges between live and dead cells, with the same groove and bevel
// profile as the Truchet and moire patterns, so all Hyphi line patterns read as one family.
// wrap = true joins the pattern across x = x0 / x1 (a band that goes all the way round): the cells get a little smaller, so the last one is whole.
// Units are pattern units (mm / k), as in the upstream engine.
import { roundTo } from "../seed.js";
import { ss } from "../patterns.js";

function setDefault(prm, key, value) {
  if (!(key in prm)) prm[key] = value;
  return prm[key];
}

export function patCellular(rng, G, M, bounds, prm) {
  setDefault(prm, "rule", rng.choice([30, 45, 73, 110]));
  setDefault(prm, "cell", roundTo(rng.uniform(1.3, 1.7), 3));
  setDefault(prm, "density", roundTo(rng.uniform(0.35, 0.5), 3));
  setDefault(prm, "groove_w", roundTo(rng.uniform(0.26, 0.32), 3));
  setDefault(prm, "bevel", roundTo(rng.uniform(0.14, 0.2), 3));
  const [bx0, by0, bx1, by1] = bounds;
  setDefault(prm, "wrap", false);
  const nx = Math.max(3, Math.ceil((bx1 - bx0) / prm.cell)), c = prm.wrap ? (bx1 - bx0) / nx : prm.cell;
  const ny = Math.max(1, Math.ceil((by1 - by0) / c) + 1);
  const S = new Uint8Array(nx * ny);
  for (let i = 0; i < nx; i++) S[i] = rng.random() < prm.density ? 1 : 0;
  for (let j = 1; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const l = S[(j - 1) * nx + ((i - 1 + nx) % nx)];
      const m = S[(j - 1) * nx + i];
      const r = S[(j - 1) * nx + ((i + 1) % nx)];
      S[j * nx + i] = (prm.rule >> ((l << 2) | (m << 1) | r)) & 1;   // wraps round the band
    }
  }
  const at = (i, j) => ((!prm.wrap && (i < 0 || i >= nx)) || j < 0 || j >= ny) ? -1 : S[j * nx + ((i + nx) % nx)];
  const e0 = prm.groove_w / 2;
  const e1 = prm.groove_w / 2 + prm.bevel;
  const h = new Float64Array(G.n);
  for (let k = 0; k < G.n; k++) {
    const fu = (G.X[k] - bx0) / c, fv = (G.Y[k] - by0) / c;
    const i = Math.floor(fu), j = Math.floor(fv);
    const s = at(i, j);
    const u = (fu - i) * c, v = (fv - j) * c;            // position inside the cell, 0..c
    let d = Infinity;
    // edges shared with a cell of the other state are groove lines
    if (at(i - 1, j) !== -1 && at(i - 1, j) !== s) d = Math.min(d, u);
    if (at(i + 1, j) !== -1 && at(i + 1, j) !== s) d = Math.min(d, c - u);
    if (at(i, j - 1) !== -1 && at(i, j - 1) !== s) d = Math.min(d, v);
    if (at(i, j + 1) !== -1 && at(i, j + 1) !== s) d = Math.min(d, c - v);
    // corners: a diagonal neighbour of the other state with both sides the same as this cell
    for (const [di, dj, cu, cv] of [[-1, -1, 0, 0], [1, -1, c, 0], [-1, 1, 0, c], [1, 1, c, c]]) {
      const dg = at(i + di, j + dj);
      if (dg !== -1 && dg !== s) d = Math.min(d, Math.hypot(u - cu, v - cv));
    }
    h[k] = ss(e0, e1, d);
  }
  return h;
}
