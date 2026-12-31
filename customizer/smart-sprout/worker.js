// The worker of this page: the shared engine (../web/worker.js, unchanged) and one more job, "case": the outside with its pattern (skin.js), and of that the part
// that is inside models/case-cut.bin (scripts/make-sprout-case.mjs), so the case has its USB opening, its holes, its walls and all that stands inside it.
import "../web/worker.js";
import Module from "../vendor/manifold-3d/manifold.js";
import { initManifold } from "../src/shell.js";
import { caseMaps, fineSkin, readSkin, sideSkin, topCut } from "./skin.js";

const engine = self.onmessage;
async function file(path, as) {
  const url = new URL(path, import.meta.url), res = await fetch(url);
  if (!res.ok) throw new Error(`${url.pathname.split("/").pop()}: ${res.status}`);
  return res[as]();
}
let ready = null;
const load = () => (ready ??= Promise.all([initManifold(Module), file("../assets/v4.2/manifest.json", "json"), file("./models/case-skin.bin", "arrayBuffer"), file("./models/case-cut.bin", "arrayBuffer")]).then(([wasm, manifest, plain, data]) => {
  const [points, triangles] = new Uint32Array(data, 0, 2), skin = readSkin(plain);
  // the manifest still has the wide foot of the first stem. The collar of this one is 6.3 mm wide, and gets the same thin plain rim as the button
  manifest.top.keepouts[1] = [-1.1, 0, 3.25];
  return { wasm, manifest, skin, fine: fineSkin(skin), cut: solid(wasm, 3, new Float32Array(data, 8, points * 3), Uint32Array.from(new Uint16Array(data, 8 + points * 12, triangles * 3))) };
}).catch((err) => { ready = null; throw err; }));
function solid(wasm, numProp, vertProperties, triVerts) {
  const mesh = new wasm.Mesh({ numProp, vertProperties, triVerts });
  mesh.merge();
  const body = new wasm.Manifold(mesh);
  if (body.status() !== "NoError") throw new Error(`The case did not close: ${body.status()}`);
  return body;
}

self.onmessage = async (event) => {
  const { id, type, seed, pattern } = event.data;
  if (type !== "case") return engine.call(self, event);
  const step = (name, fraction) => self.postMessage({ id, type: "progress", step: name, fraction });
  try {
    const { wasm, manifest, skin, fine, cut } = await load();
    step("texture maps", 0.2);
    const { top, side } = caseMaps(manifest, skin, seed, pattern ?? "auto");
    step("cutting the top", 0.7);
    const six = ({ vertProperties, triVerts }) => solid(wasm, 6, vertProperties, triVerts);
    const whole = six(sideSkin(fine, side, skin.around, manifest.side.SIDE.DEPTH)), grooves = six(topCut(top)), open = whole.subtract(grooves), done = open.intersect(cut), out = done.getMesh();
    // three points for each triangle. The flat top is flat, and so is a point with no normal: it is on a cut or inside the case
    const { numProp, vertProperties: p, triVerts: t } = out, positions = new Float32Array(t.length * 3), normals = new Float32Array(t.length * 3);
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i] * numProp, t[i + 1] * numProp, t[i + 2] * numProp], u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const flat = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const level = Math.abs(p[a + 2] - p[b + 2]) + Math.abs(p[a + 2] - p[c + 2]) < 1e-5;
      [a, b, c].forEach((k, j) => {
        const own = [p[k + 3], p[k + 4], p[k + 5]], n = !level && (own[0] || own[1] || own[2]) ? own : flat, l = Math.hypot(...n) || 1;
        for (let q = 0; q < 3; q++) { positions[(i + j) * 3 + q] = p[k + q]; normals[(i + j) * 3 + q] = n[q] / l; }
      });
    }
    for (const m of [whole, grooves, open, done]) m.delete();
    self.postMessage({ id, type: "case", info: { seed: String(seed), pattern: top.pattern, topDigest: top.digest, sideDigest: side.digest }, parts: [{ name: "shell", positions, normals }] }, [positions.buffer, normals.buffer]);
  } catch (err) {
    self.postMessage({ id, type: "error", message: String(err?.stack ?? err) });
  }
};
