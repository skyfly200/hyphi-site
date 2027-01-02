// Build the printable textured shell: displaced side meshes + top cutter, then replay the baked boolean stack.
import { displacePair, sideDepthMap, stitchShellLid, topCutterMesh, topDepthMap } from "./texture.js";

let wasmPromise = null;

// moduleFactory: the default export of vendor/manifold-3d/manifold.js
export function initManifold(moduleFactory) {
  if (!wasmPromise) {
    wasmPromise = moduleFactory().then((wasm) => {
      wasm.setup();
      return wasm;
    });
  }
  return wasmPromise;
}

function transform(pos, m, out = new Float32Array(pos.length)) {
  for (let k = 0; k < pos.length; k += 3) {
    const x = pos[k], y = pos[k + 1], z = pos[k + 2];
    out[k] = m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3];
    out[k + 1] = m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3];
    out[k + 2] = m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3];
  }
  return out;
}

function toManifold(wasm, positions, indices, label) {
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices });
  mesh.merge();
  const m = new wasm.Manifold(mesh);
  const status = m.status();
  if (status !== "NoError" && status !== 0) throw new Error(`${label}: not a valid manifold (${status})`);
  return m;
}

/**
 * Generate the depth maps only (fast; for previews).
 */
export function textureMaps(assets, seed, pattern = "auto", overrides = {}) {
  const top = topDepthMap(assets.manifest, seed, pattern, overrides);
  const side = sideDepthMap(assets.manifest, seed, top.pattern);
  return { top, side };
}

/**
 * Full shell build. Returns { manifold, info }; caller owns manifold (call .delete()).
 */
export function buildShell(wasm, assets, seed, pattern = "auto", overrides = {}, onProgress = () => {}) {
  const { manifest } = assets;
  const t0 = performance.now();
  const times = {};
  onProgress("texture", 0);
  const { top, side } = textureMaps(assets, seed, pattern, overrides);
  times.texture = performance.now() - t0;

  const depth = manifest.side.SIDE.DEPTH;
  const pair = displacePair(assets.shellBase, assets.lidBase, side, depth);
  const shellWorld = transform(pair.shell, assets.shellBase.matrix);
  const lidWorld = transform(pair.lid, assets.lidBase.matrix);
  const cutter = topCutterMesh(top);
  const cutterWorld = transform(cutter.positions, manifest.top.lidMatrix);
  times.meshes = performance.now() - t0 - times.texture;

  // shell + lid as one stitched outer mesh (replaces the coplanar "Union V5 Lid Outer" boolean)
  const outer = stitchShellLid(assets.shellBase, assets.lidBase, shellWorld, lidWorld);
  let result = toManifold(wasm, outer.positions, outer.indices, "outer skin");
  const special = {
    TOP: () => toManifold(wasm, cutterWorld, cutter.indices, "top cutter"),
  };
  const stack = manifest.stack.filter((e) => !e.unsupported && e.operand !== "LID");
  stack.forEach((entry, i) => {
    onProgress(entry.name, (i + 1) / stack.length);
    const operand = typeof entry.operand === "string"
      ? special[entry.operand]()
      : toManifold(wasm, assets.operands[entry.name].positions, assets.operands[entry.name].indices, entry.name);
    let next;
    if (entry.op === "UNION") next = result.add(operand);
    else if (entry.op === "DIFFERENCE") next = result.subtract(operand);
    else if (entry.op === "INTERSECT") next = result.intersect(operand);
    else throw new Error(`unsupported boolean ${entry.op}`);
    result.delete();
    operand.delete();
    result = next;
  });
  const status = result.status();
  times.booleans = performance.now() - t0 - times.texture - times.meshes;
  const info = {
    seed: String(seed),
    pattern: top.pattern,
    topDigest: top.digest,
    sideDigest: side.digest,
    topParams: top.params,
    sideParams: side.params,
    triangles: result.numTri(),
    volume_mm3: result.volume(),
    genus: result.genus(),
    status,
    sideFoldsLeft: pair.flipsLeft,
    ms: Object.fromEntries(Object.entries(times).map(([k, v]) => [k, Math.round(v)])),
  };
  return { manifold: result, info, maps: { top, side } };
}

/** Mesh in print orientation (lid face down on the plate), as plain typed arrays. */
export function printMesh(manifold, manifest) {
  const mesh = manifold.getMesh();
  const np = mesh.numProp;
  const n = mesh.vertProperties.length / np;
  const pos = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    pos[v * 3] = mesh.vertProperties[v * np];
    pos[v * 3 + 1] = mesh.vertProperties[v * np + 1];
    pos[v * 3 + 2] = mesh.vertProperties[v * np + 2];
  }
  return { positions: transform(pos, manifest.printMatrix), indices: Uint32Array.from(mesh.triVerts) };
}
