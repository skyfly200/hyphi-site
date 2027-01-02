// A slow, quiet picture behind the 3D model of a customizer. One of six, picked at random when the page opens and kept until it closes.
// It has its own small canvas under the model's canvas. The grey studio in stage.css stays under both, and shows whenever this can't run:
// no WebGL2, a shader that fails, a lost context, a slow graphics chip.
//   const backdrop = createBackdrop({ canvas: $("canvas"), calm: $("hero") });
//   backdrop.light(state.power);      // each time the light is switched
// Add ?backdrop=6 (to 11) to the address to see one picture, ?backdrop=0 for the plain studio.
import { PICTURES, VERTEX, fragment } from "./backdrop-pictures.js";

const SPEED = 1;                      // how fast they move: 2 is twice as fast
const FPS = 20;                       // enough for things that move 1 to 3 pixels a second
const MOST_PIXELS = 900_000;          // a large screen gets a coarser picture, not a slower one
const COARSER = [1, 0.7, 0.5];        // steps for a slow graphics chip
const BUDGET = 8;                     // ms for one picture
const DIM = 0.9;                      // seconds that the room takes to follow the light
const LAST = "hyphi-backdrop";

/** The picture for this page: the one in the address, or a random one that is not the last one of this visit. 0 is the plain studio. */
export function pickBackdrop(search = location.search, random = Math.random) {
  const asked = new URLSearchParams(search).get("backdrop"), ids = Object.keys(PICTURES).map(Number);
  if (asked === "0" || ids.includes(Number(asked))) return Number(asked);
  let last = 0;
  try { last = Number(sessionStorage.getItem(LAST)); } catch { /* storage is off: any picture will do */ }
  const left = ids.filter((id) => id !== last), id = left[Math.floor(random() * left.length)];
  try { sessionStorage.setItem(LAST, id); } catch { /* the same */ }
  return id;
}

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas     the model's canvas; the picture goes right under it, at the same size
 * @param {HTMLElement} [o.calm]           what lies over the picture and must stay readable: nothing gets bright behind it
 * @param {() => {x0: number, y0: number, x1: number, y1: number}} [o.free]  the part of the screen the model has, in CSS pixels
 * @param {() => number[]} [o.flower]      where the flower is at the start view, in CSS pixels
 * @param {boolean} [o.on]                 the light at the start
 * @param {number} [o.id]                  a picture, in place of a random one
 */
export function createBackdrop({ canvas, calm, free, flower, on = true, id = pickBackdrop() }) {
  const none = { id: 0, name: "Studio", light() {}, layout() {}, destroy() {} };
  const picture = PICTURES[id];
  if (!picture) return none;
  const still = matchMedia("(prefers-reduced-motion: reduce)"), view = document.createElement("canvas");
  view.className = "cz-backdrop";
  view.setAttribute("aria-hidden", "true");
  Object.assign(view.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", opacity: "0", transition: still.matches ? "none" : "opacity 1.2s" });
  canvas.before(view);

  let gl = null, beside = null, program = null, at = null, coarse = 0, frozen = false, frame = 0, last = 0, t = 0, lit = on ? 1 : 0, gone = false;

  function start() {
    gl = view.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    beside = gl.getExtension("KHR_parallel_shader_compile");
    program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment(id)]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return true;
  }
  /** The program is built: get it ready to draw. */
  function use() {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    at = (name) => (at[name] ??= gl.getUniformLocation(program, name));
    return true;
  }

  /** Sizes and places. Only at the start and when the window changes: the bar grows and shrinks with its tabs, and the picture must not jump with it. */
  function layout() {
    if (!at || gone) return;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    const k = Math.min(picture.scale * COARSER[coarse], Math.sqrt(MOST_PIXELS / (W * H)));
    view.width = Math.max(1, Math.round(W * k));
    view.height = Math.max(1, Math.round(H * k));
    const f = free?.() ?? { x0: 0, y0: H * 0.14, x1: W, y1: H * 0.6 }, mid = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2], unit = Math.min(W, H) / 2;
    const [fx, fy] = flower?.() ?? [mid[0] + 0.11 * (f.y1 - f.y0), mid[1] - 0.26 * (f.y1 - f.y0)];
    const c = calm?.getBoundingClientRect() ?? { left: 0, top: -99, right: 0, bottom: -99 };
    gl.viewport(0, 0, view.width, view.height);
    gl.uniform2f(at("uRes"), view.width, view.height);
    gl.uniform2f(at("uMid"), mid[0] * k, mid[1] * k);
    gl.uniform1f(at("uUnit"), unit * k);
    gl.uniform1f(at("uPx"), k);
    gl.uniform1f(at("uDot"), Math.max(1, 1.1 / k) / unit);
    gl.uniform2f(at("uFlower"), (fx - mid[0]) / unit, (fy - mid[1]) / unit);
    gl.uniform4f(at("uCalm"), c.left * k, c.top * k, c.right * k, c.bottom * k);
    draw();
  }
  function draw() {
    gl.uniform1f(at("uT"), t);
    gl.uniform1f(at("uLit"), lit * lit * (3 - 2 * lit));
    for (const [name, v] of Object.entries(picture.values?.(t) ?? {})) {
      if (typeof v === "number") gl.uniform1f(at(name), v);
      else if (name === "uLoop") gl.uniform4fv(at("uLoop[0]"), v);
      else gl.uniform3fv(at("uLoopN[0]"), v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** How long one picture takes, in ms. Reading one pixel back makes the graphics chip finish first; the best of three leaves out other work. */
  function cost() {
    const one = new Uint8Array(4);
    let best = Infinity;
    draw();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    for (let i = 0; i < 3; i++) {
      const from = performance.now();
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
      best = Math.min(best, performance.now() - from);
    }
    return best;
  }

  const moving = () => !still.matches && !frozen, target = () => (on ? 1 : 0);
  function step(now) {
    frame = 0;
    if (gone || document.hidden) return;
    const dt = Math.min((now - last) / 1000, 0.1);                 // after a pause it goes on from where it was
    if (now - last >= 1000 / FPS - 4) {
      last = now;
      if (moving()) t += dt * SPEED;
      lit += Math.sign(target() - lit) * Math.min(Math.abs(target() - lit), dt / DIM);
      draw();
    }
    run();
  }
  /** Draw on while something changes; else the last picture stays, and nothing runs. */
  function run() {
    if (frame || gone || !at || document.hidden || (!moving() && lit === target())) return;
    frame = requestAnimationFrame(step);
  }
  function stop() {                                                   // back to the plain studio
    if (gone) return;
    gone = true;
    gl?.getExtension("WEBGL_lose_context")?.loseContext?.();            // its memory is free for the product at once
    cancelAnimationFrame(frame);
    removeEventListener("resize", layout);
    document.removeEventListener("visibilitychange", run);
    still.removeEventListener?.("change", run);
    view.remove();
  }

  /** The first picture. */
  function begin() {
    let ok = false;
    try {
      ok = use();
      if (ok) {
        layout();
        while (cost() > BUDGET && !frozen) {
          if (coarse < COARSER.length - 1) { coarse++; layout(); } else frozen = true;     // too slow even then: one still picture
        }
        ok = !gl.getError();
      }
    } catch { ok = false; }
    if (!ok) { stop(); return false; }
    addEventListener("resize", layout);
    document.addEventListener("visibilitychange", run);
    still.addEventListener("change", run);
    requestAnimationFrame(() => { view.style.opacity = "1"; });
    last = performance.now();
    run();
    return true;
  }
  // Building the program can take many seconds the first time, so where the browser can build it beside the page, the page does not wait for it.
  let ok = false;
  try { ok = start(); } catch { ok = false; }
  if (!ok) { stop(); return none; }
  view.addEventListener("webglcontextlost", stop);
  if (!beside) { if (!begin()) return none; } else {
    const look = () => { if (!gone) { if (gl.getProgramParameter(program, beside.COMPLETION_STATUS_KHR)) begin(); else setTimeout(look, 60); } };
    look();
  }

  return {
    id, name: picture.name, layout, destroy: stop,
    /** Follow the light: the room is a little brighter without it. */
    light(now) {
      on = !!now;
      if (still.matches && at && !gone) { lit = target(); draw(); } else run();
    },
    get still() { return !moving(); },
  };
}
