// The holographic finish: the bottom of the print copies the fine grooves of a holographic plate, and the grooves split white light into a
// rainbow. Which color you see depends on where the light is, where you look from and how the surface is turned. So the finish only shows
// when one of these moves: one of the lights here goes slowly round the product, and turning the model does the same.
import * as THREE from "three";
import { reduceMotion } from "./stage.js";

// Two sets of grooves, square to each other, along the sides of the flat sheet. SPLIT: groove spacing in nanometers.
const SPLIT = 1500, SWIRL = 14, REST = 2500;                 // SWIRL: seconds for one turn. REST: ms still after a touch
// where the lights are, in the room: two stand still and one goes round
const LIGHTS = [new THREE.Vector3(0.5, -0.65, 0.6), new THREE.Vector3(-0.75, -0.25, 0.6), new THREE.Vector3(0, 0, 1)].map((v) => v.normalize());
export const swirl = (turn, out = LIGHTS[2]) => out.set(Math.cos(turn) * 0.75, Math.sin(turn) * 0.75, 0.66).normalize();
swirl(-1.1);

const GLSL = `
uniform float uHolo;
uniform vec3 uHoloLights[3];
vec3 holoColor(float nm) {
  vec3 d = (vec3(nm) - vec3(612.0, 545.0, 455.0)) / vec3(42.0, 36.0, 30.0);
  return exp(-d * d);
}
vec3 holoOrders(float u) { return holoColor(u) + 0.7 * holoColor(u * 0.5) + 0.5 * holoColor(u / 3.0); }
vec3 holoSheen(vec3 n, vec3 toEye, vec3 along, vec3 across) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 l = normalize((viewMatrix * vec4(uHoloLights[i], 0.0)).xyz), h = l + toEye;
    float facing = smoothstep(0.0, 0.35, dot(n, l)), a = dot(h, along), b = dot(h, across);
    // each set of grooves spreads the light one way: first, second and third order
    vec2 u = abs(vec2(a, b)) * ${SPLIT.toFixed(1)}, w = exp(-vec2(b * b, a * a) * 2.5);
    sum += facing * (w.x * holoOrders(u.x) + w.y * holoOrders(u.y));
  }
  return sum;
}`;

/** Gives a material the finish. Its uv must be the place on the flat sheet (vMapUv). Keeps what the material already adds to its shader. */
export function holographic(m) {
  const u = m.userData.holo = { uHolo: { value: 0 }, uHoloLights: { value: LIGHTS } }, before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>${GLSL}`)
      .replace("#include <opaque_fragment>", `if (uHolo > 0.0) {
        // the directions of the sheet's two sides on the surface, from how its uv runs over the screen
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
        vec2 sx = dFdx(vMapUv), sy = dFdy(vMapUv);
        vec3 along = px * sy.y - py * sx.y;
        along -= nonPerturbedNormal * dot(nonPerturbedNormal, along);
        along /= max(length(along), 1e-9);
        vec3 sheen = min(vec3(1.0), holoSheen(nonPerturbedNormal, normalize(vViewPosition), along, cross(nonPerturbedNormal, along)));
        // the light that goes into the rainbow is missing from the plain color under it, so the colors stay clear on a white petal
        outgoingLight = outgoingLight * (1.0 - 0.8 * uHolo * max(sheen.r, max(sheen.g, sheen.b))) + uHolo * sheen * (0.3 + 0.7 * diffuseColor.rgb);
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${key()}|holo`;
  return m;
}

/** Moves the light round while `shows()` is true. It waits while the product is touched or turned, and stays still with reduced motion. */
export function holoLight({ canvas, controls }, shows) {
  let turn = -1.1, last = 0, wait = 0, held = false;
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
