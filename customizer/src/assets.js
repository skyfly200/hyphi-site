// Baked asset loading (browser: fetch; Node: see assets-node.js). Arrays are little-endian.

export async function loadAssets(readBinary, readJson, { meshes = true } = {}) {
  const manifest = await readJson("manifest.json");
  const out = { manifest };
  if (!meshes) return out;
  const f32 = async (name) => new Float32Array(await readBinary(name));
  const u32 = async (name) => new Uint32Array(await readBinary(name));
  const f64 = async (name) => new Float64Array(await readBinary(name));
  for (const key of ["shellBase", "lidBase"]) {
    const m = manifest.meshes[key];
    out[key] = { positions: await f32(m.positions), indices: await u32(m.indices), side: await f64(m.side), matrix: m.matrix };
  }
  out.operands = {};
  for (const entry of manifest.stack) {
    if (typeof entry.operand === "object") {
      out.operands[entry.name] = { positions: await f32(entry.operand.positions), indices: await u32(entry.operand.indices) };
    }
  }
  return out;
}

export function loadAssetsBrowser(baseUrl, options) {
  const url = (name) => new URL(name, baseUrl);
  return loadAssets(
    async (name) => (await fetch(url(name))).arrayBuffer(),
    async (name) => (await fetch(url(name))).json(),
    options,
  );
}

// ---------------------------------------------------------------- ornament assets (assets/<v>/ornament/)
export async function loadOrnamentAssets(readBinary, readJson, shapes = null) {
  const manifest = await readJson("manifest.json");
  const out = { manifest, shapes: {} };
  const f32 = async (name) => new Float32Array(await readBinary(name));
  const u32 = async (name) => new Uint32Array(await readBinary(name));
  const mesh = async (m) => ({ positions: await f32(m.positions), indices: await u32(m.indices) });
  for (const [shape, V] of Object.entries(manifest.variants)) {
    if (shapes && !shapes.includes(shape)) continue;
    out.shapes[shape] = {
      panels: await Promise.all(V.faces.map((F) => mesh(F.panel))),
      windows: await Promise.all(V.faces.map((F) => mesh(F.window))),
      films: await Promise.all(V.films.map((m) => mesh(m))),
      frame: V.frame ? await mesh(V.frame) : null,
    };
  }
  return out;
}

export function loadOrnamentAssetsBrowser(baseUrl, shapes) {
  const url = (name) => new URL(name, baseUrl);
  return loadOrnamentAssets(
    async (name) => (await fetch(url(name))).arrayBuffer(),
    async (name) => (await fetch(url(name))).json(),
    shapes,
  );
}
