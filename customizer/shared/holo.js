// The holographic finishes: the plate side of the print copies the fine grooves of a holographic plate. From most angles it is plain gloss.
// Where the light, the grooves and your eye line up, the grooves split the light into a rainbow, and the design of the plate shows. So it
// only shows when one of these moves: the light here goes slowly round the product, and turning the model does the same.
import * as THREE from "three";
import { reduceMotion } from "./stage.js";

// RING and WIDE: how far from the mirror image of the light the design shows, and over how wide a band (0 to 2). By eye, not measured on a plate.
const RING = 0.3, WIDE = 0.16, SWIRL = 14, REST = 2500;                 // SWIRL: seconds for one turn. REST: ms still after a touch
// where the light is, in the room: it goes round the product, high at the back and low in front, so that the petals and the cone under them both get their turn
const LIGHT = new THREE.Vector3(0, 0, 1);
export const swirl = (turn, out = LIGHT) => out.set(Math.cos(turn) * 0.75, Math.sin(turn) * 0.75, 0.2 - 0.5 * Math.cos(turn + 1.1)).normalize();
const START = 0.5;
swirl(START);

/** The designs of the holographic plates, in the order of the shader below. */
export const HOLO = ["carbon", "stars", "swirl", "waves"];

const GLSL = `
uniform float uHolo;
uniform int uHoloDesign;
uniform vec3 uHoloLight;
vec3 holoColor(float turn) { vec3 c = 0.5 + 0.5 * cos(6.28319 * (turn + vec3(0.0, 0.67, 0.33))); return c * c; }
vec2 holoSpot(vec2 cell) { return 0.5 + 0.3 * (fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453) * 2.0 - 1.0); }
// a design at a place on the flat sheet, in mm: x, which way its grooves spread the light; y, how strong it is there
vec2 holoDesign(vec2 mm) {
  if (uHoloDesign == 0) {                                  // carbon fiber: a 2 x 2 twill, each thread rounded
    vec2 c = mm / 1.9, i = floor(c), f = fract(c) - 0.5;
    bool over = mod(i.x + i.y, 4.0) < 2.0;
    float bow = over ? f.y : f.x;
    return vec2((over ? 0.0 : 1.5708) + bow * 0.7, 1.0 - 0.7 * smoothstep(0.32, 0.5, abs(bow)));
  }
  if (uHoloDesign == 1) {                                  // stars: five points, each half of a point is one facet
    vec2 c = mm / 5.5, i = floor(c), r = holoSpot(i + 7.0), d = fract(c) - 0.5 - (r - 0.5) * 0.45;
    float a = atan(d.y, d.x) + r.x * 6.0, s = a / 1.256637, k = abs(fract(s) - 0.5) * 2.0, size = 0.34 + 0.18 * r.y;
    float edge = size * mix(0.42, 1.0, k * k);
    return vec2(floor(s * 2.0) * 0.628318 - r.x * 6.0, 1.0 - smoothstep(edge - 0.03, edge, length(d)));
  }
  if (uHoloDesign == 2) {                                  // swirl: spirals round scattered middles
    vec2 c = mm / 13.0, i = floor(c), best = vec2(9.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 n = i + vec2(x, y), d = c - n - holoSpot(n);
      if (dot(d, d) < dot(best, best)) best = d;
    }
    float r = length(best) * 13.0, a = atan(best.y, best.x);
    return vec2(a + 0.5, smoothstep(0.1, 0.6, 0.5 + 0.5 * sin(r * 1.5 - a * 2.0)));
  }
  float bend = 0.9 * cos(mm.x * 0.42), at = mm.y + 2.15 * sin(mm.x * 0.42);     // waves
  return vec2(1.5708 + atan(bend), smoothstep(0.1, 0.6, 0.5 + 0.5 * sin(at * 2.1)));
}
vec3 holoSheen(vec3 n, vec3 toEye, vec3 along, vec3 across, vec2 mm) {
  vec2 design = holoDesign(mm), t = fwidth(mm);
  vec3 spread = along * cos(design.x) + across * sin(design.x), l = normalize((viewMatrix * vec4(uHoloLight, 0.0)).xyz), h = l + toEye;
  h -= n * dot(n, h);
  // off: how far this place is from the mirror image of the light. The design shows in a ring just outside that, and nowhere else.
  float off = length(h), ring = (off - ${RING.toFixed(2)}) / ${WIDE.toFixed(2)}, lined = dot(h, spread) / max(off, 1e-4);
  vec3 color = smoothstep(0.0, 0.35, dot(n, l)) * exp(-ring * ring) * (0.35 + 1.05 * lined * lined) * holoColor(off * 1.6 + abs(lined) * 0.45);
  // from far away the design is finer than the screen: let it fade, so that it does not flicker
  return color * design.y * (1.0 - 0.7 * smoothstep(0.5, 1.6, max(t.x, t.y)));
}`;

/** Gives a material the finish. Its uv must be the place on the flat sheet (vMapUv). Keeps what the material already adds to its shader. */
export function holographic(m) {
  const u = m.userData.holo = { uHolo: { value: 0 }, uHoloDesign: { value: 0 }, uHoloLight: { value: LIGHT } }, before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>${GLSL}`)
      .replace("#include <opaque_fragment>", `if (uHolo > 0.0) {
        // the directions of the sheet's two sides on the surface, from how its uv runs over the screen
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), n = nonPerturbedNormal;
        vec2 sx = dFdx(vMapUv), sy = dFdy(vMapUv);
        vec3 along = px * sy.y - py * sx.y, across = py * sx.x - px * sy.x;
        along = normalize(along - n * dot(n, along) + 1e-12);
        across = normalize(across - n * dot(n, across) - along * dot(along, across) + 1e-12);
        vec3 sheen = min(vec3(1.0), holoSheen(n, normalize(vViewPosition), along, across, vMapUv * 100.0));
        // the light that goes into the rainbow is missing from the plain color under it, so the colors stay clear on a white petal
        outgoingLight = outgoingLight * (1.0 - 0.7 * uHolo * max(sheen.r, max(sheen.g, sheen.b))) + uHolo * sheen * (0.35 + 0.65 * diffuseColor.rgb);
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${key()}|holo`;
  return m;
}

/** Moves the light round while `shows()` is true. It waits while the product is touched or turned, and stays still with reduced motion. */
export function holoLight({ canvas, controls }, shows) {
  let turn = START, last = 0, wait = 0, held = false;
  const stop = () => { held = true; }, go = () => { if (held) { held = false; wait = performance.now() + REST; } };
  canvas.addEventListener("pointerdown", stop);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, go);
  controls.addEventListener("start", stop);
  controls.addEventListener("end", go);
  canvas.addEventListener("keydown", () => { wait = performance.now() + REST; });
  const free = (now) => shows() && !reduceMotion.matches && !held && now >= wait;
  return {
    /** true when the next step is due: about 30 a second is smooth enough for a slow light, and saves the battery */
    due: (now = performance.now()) => free(now) && now - last >= 30,
    step(now = performance.now()) {
      if (!free(now) || now - last < 30) return;
      swirl(turn += (Math.min(100, now - last) / 1000 / SWIRL) * Math.PI * 2);
      last = now;
    },
  };
}
