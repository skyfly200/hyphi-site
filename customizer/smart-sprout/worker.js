// The worker of this page: the shared engine (../web/worker.js, unchanged) and one more job, "case".
// The engine's own preview is the patterned skin with no openings. This job keeps the part of that skin that is inside models/case-cut.bin
// (scripts/make-sprout-case.mjs), so the case has its USB opening, its holes, its walls and all that stands inside it.
import "../web/worker.js";
import Module from "../vendor/manifold-3d/manifold.js";
import { initManifold } from "../src/shell.js";

const engine = self.onmessage;
let cut = null;
async function caseCut(wasm) {
  const res = await fetch(new URL("./models/case-cut.bin", import.meta.url));
  if (!res.ok) throw new Error(`case-cut.bin: ${res.status}`);
  const data = await res.arrayBuffer(), [points, triangles] = new Uint32Array(data, 0, 2);
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(data, 8, points * 3), triVerts: Uint32Array.from(new Uint16Array(data, 8 + points * 12, triangles * 3)) });
  mesh.merge();
  return new wasm.Manifold(mesh);
}

self.onmessage = async (event) => {
  const message = event.data;
  if (message.type !== "case") return engine.call(self, event);
  // the engine answers with self.postMessage: take its answer, finish it here, and pass on all the rest
  const send = self.postMessage, sent = [];
  self.postMessage = (m, transfer) => (m.id === message.id && m.type === "preview" ? sent.push(m) : send.call(self, m, transfer));
  try { await engine.call(self, { data: { ...message, type: "preview" } }); } finally { self.postMessage = send; }
  if (!sent.length) return;                                    // it went wrong there, and the engine has said so
  try {
    const wasm = await initManifold(Module), [skin] = sent[0].parts;
    cut ??= await caseCut(wasm);
    const mesh = new wasm.Mesh({ numProp: 3, vertProperties: skin.positions, triVerts: skin.indices });
    mesh.merge();
    const whole = new wasm.Manifold(mesh), done = whole.intersect(cut), out = done.getMesh();
    const n = out.vertProperties.length / out.numProp, positions = new Float32Array(n * 3), indices = Uint32Array.from(out.triVerts);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = out.vertProperties[i * out.numProp + k];
    whole.delete(); done.delete();
    self.postMessage({ ...sent[0], type: "case", parts: [{ name: "shell", positions, indices }] }, [positions.buffer, indices.buffer]);
  } catch (err) {
    self.postMessage({ id: message.id, type: "error", message: String(err?.stack ?? err) });
  }
};
