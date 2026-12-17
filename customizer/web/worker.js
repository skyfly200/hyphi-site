// Customizer worker: loads assets + Manifold once, then serves preview and printable builds.
import Module from "../vendor/manifold-3d/manifold.js";
import { loadAssetsBrowser, loadOrnamentAssetsBrowser } from "../src/assets.js";
import { to3MFCompressed, to3MFParts, toSTL } from "../src/export.js";
import { buildOrnament, ledPalette, meshOf as ornMeshOf, ornamentPreview as ornamentPreviewFast, ornamentPrintParts } from "../src/ornament.js";
import { buildShell, initManifold, printMesh, textureMaps } from "../src/shell.js";
import { displacePair, stitchShellLid, topCutterMesh } from "../src/texture.js";

const ASSETS = new URL("../assets/v4.2/", import.meta.url);
const ORN_ASSETS = new URL("../assets/v4.2/ornament/", import.meta.url);
const ornCache = { manifest: null, shapes: {} };

async function ornamentAssets(shape) {
  if (!ornCache.shapes[shape]) {
    const loaded = await loadOrnamentAssetsBrowser(ORN_ASSETS, [shape]);
    ornCache.manifest = loaded.manifest;
    Object.assign(ornCache.shapes, loaded.shapes);
  }
  return ornCache;
}

function ornamentPreview(wasm, orn, shape, seed, pattern) {
  const built = ornamentPreviewFast(wasm, orn, shape, seed, { pattern });
  const palette = ledPalette(built.design.digest, built.faces.length);
  const copy = (m) => ({ positions: m.positions.slice(), indices: m.indices.slice() });
  const faces = built.faces.map((F, f) => ({ panel: copy(F.panel), rib: F.rib, glass: copy(F.glass), fold: F.fold, led: F.led, color: palette[f] }));
  return {
    info: { shape, seed: String(seed), pattern: built.design.pattern, digest: built.design.digest, ribCoverage: built.ribCoverage, ms: built.ms,
      flatSize: orn.manifest.variants[shape].flatSize },
    faces,
  };
}
let wasmReady = null;
let caseAssets = null;

// Manifold boots once; the case assets (9.5 MB) load only when the case is used
function boot(needCase) {
  if (!wasmReady) wasmReady = initManifold(Module);
  if (needCase && !caseAssets) caseAssets = loadAssetsBrowser(ASSETS);
  return Promise.all([wasmReady, needCase ? caseAssets : null]).then(([wasm, assets]) => ({ wasm, assets }));
}

function applyMatrix(pos, m) {
  const out = new Float32Array(pos.length);
  for (let k = 0; k < pos.length; k += 3) {
    const x = pos[k], y = pos[k + 1], z = pos[k + 2];
    out[k] = m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3];
    out[k + 1] = m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3];
    out[k + 2] = m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3];
  }
  return out;
}

function meshOf(manifold) {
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

// fast preview: textured side walls + the lid with the real top-texture cut (no other booleans)
function preview(wasm, assets, seed, pattern, post) {
  const t0 = performance.now();
  const { top, side } = textureMaps(assets, seed, pattern);
  post({ type: "progress", step: "texture maps", fraction: 0.4 });
  const depth = assets.manifest.side.SIDE.DEPTH;
  const pair = displacePair(assets.shellBase, assets.lidBase, side, depth);
  const shell = applyMatrix(pair.shell, assets.shellBase.matrix);
  const lidPos = applyMatrix(pair.lid, assets.lidBase.matrix);
  const cutter = topCutterMesh(top);
  const mk = (positions, indices) => {
    const m = new wasm.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices });
    m.merge();
    return new wasm.Manifold(m);
  };
  // preview = stitched outer skin with the real top cut (no inner features)
  const outer = stitchShellLid(assets.shellBase, assets.lidBase, shell, lidPos);
  const skin = mk(outer.positions, outer.indices);
  const cut = mk(applyMatrix(cutter.positions, assets.manifest.top.lidMatrix), cutter.indices);
  post({ type: "progress", step: "cutting the top", fraction: 0.7 });
  const cutSkin = skin.subtract(cut);
  const skinMesh = meshOf(cutSkin);
  skin.delete();
  cut.delete();
  cutSkin.delete();
  return {
    info: { seed: String(seed), pattern: top.pattern, topDigest: top.digest, sideDigest: side.digest, topParams: top.params, ms: Math.round(performance.now() - t0) },
    parts: [{ name: "shell", ...skinMesh }],
  };
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  const post = (m, transfer) => self.postMessage({ id: msg.id, ...m }, transfer ?? []);
  try {
    const t0 = performance.now();
    const { wasm, assets } = await boot(msg.type === "preview" || msg.type === "build" || (msg.type === "init" && msg.mode !== "ornament"));
    const tBoot = performance.now() - t0;
    if (msg.type === "init") {
      post({ type: "ready", manifest: assets ? { version: assets.manifest.version, created: assets.manifest.created } : null });
    } else if (msg.type === "preview") {
      const r = preview(wasm, assets, msg.seed, msg.pattern, post);
      const transfer = r.parts.flatMap((p) => [p.positions.buffer, p.indices.buffer]);
      post({ type: "preview", ...r }, transfer);
    } else if (msg.type === "ornament-preview") {
      const t1 = performance.now();
      const orn = await ornamentAssets(msg.shape);
      const t2 = performance.now();
      const r = ornamentPreview(wasm, orn, msg.shape, msg.seed, msg.pattern);
      r.info.timing = { boot: Math.round(tBoot), assets: Math.round(t2 - t1), build: Math.round(performance.now() - t2) };
      const transfer = [];
      for (const f of r.faces) for (const m of [f.panel, f.rib, f.glass]) if (m) transfer.push(m.positions.buffer, m.indices.buffer);
      post({ type: "ornament-preview", ...r }, transfer);
    } else if (msg.type === "ornament-build") {
      const orn = await ornamentAssets(msg.shape);
      const t0 = performance.now();
      const built = buildOrnament(wasm, orn, msg.shape, msg.seed, { pattern: msg.pattern });
      post({ type: "progress", step: "joining frame and windows", fraction: 0.6 });
      const { frame, windows } = ornamentPrintParts(wasm, orn, msg.shape, built);
      const frameMesh = ornMeshOf(frame), winMesh = ornMeshOf(windows);
      const info = { shape: msg.shape, pattern: built.design.pattern, digest: built.design.digest, ribCoverage: built.ribCoverage,
        frameCm3: frame.volume() / 1000, windowsCm3: windows.volume() / 1000, ms: Math.round(performance.now() - t0) };
      frame.delete();
      windows.delete();
      let bytes;
      if (msg.format === "frame-stl") bytes = toSTL(frameMesh, `Smart Sprout ornament frame ${msg.shape}`);
      else if (msg.format === "windows-stl") bytes = toSTL(winMesh, `Smart Sprout ornament windows ${msg.shape}`);
      else {
        bytes = await to3MFParts([
          { name: "Frame (opaque PLA)", color: "#3A3D3C", mesh: frameMesh },
          { name: "Windows (translucent)", color: "#EDEFF0", mesh: winMesh },
        ], { Title: `Smart Sprout ornament ${msg.shape}`, Seed: String(msg.seed), Shape: msg.shape, Pattern: built.design.pattern,
          Digest: built.design.digest, Print: "flat net, outer face down; two materials; fold on the living hinges, snap the V1 clips",
          Generator: `smartsprout-customizer ${orn.manifest.version} / ornament seed v2` });
      }
      post({ type: "ornament-build", info, format: msg.format, bytes }, [bytes.buffer]);
    } else if (msg.type === "build") {
      const { manifold, info } = buildShell(wasm, assets, msg.seed, msg.pattern, {}, (step, fraction) => post({ type: "progress", step, fraction }));
      const mesh = printMesh(manifold, assets.manifest);
      manifold.delete();
      const meta = { Title: "Smart Sprout shell", Seed: info.seed, Pattern: info.pattern, TopDigest: info.topDigest, Generator: `smartsprout-customizer ${assets.manifest.version} / seed v2` };
      const bytes = msg.format === "stl" ? toSTL(mesh, `Smart Sprout ${info.pattern} ${info.topDigest.slice(0, 16)}`) : await to3MFCompressed(mesh, meta);
      post({ type: "build", info, format: msg.format, bytes }, [bytes.buffer]);
    }
  } catch (err) {
    post({ type: "error", message: String(err && err.stack ? err.stack : err) });
  }
};
