// The patterned gloss finishes, copied from videos of Skyler's print plates (Dec 28): the plate side of the print takes on the plate's surface.
// From most angles it is plain gloss. Shards and stars are filled with fine grooves: where the light, the grooves and your eye line up, a
// whole shard or star lights up in one pure color. Swirl and waves have no color: they are a soft relief that bends the reflection of the
// light into silver lines. So a design only shows when something moves: the light here goes slowly round, and turning the model does the same.
import * as THREE from "three";
import { reduceMotion } from "./stage.js";

const SWIRL = 14, REST = 2500;                 // SWIRL: seconds for one turn. REST: ms still after a touch
// where the light is, in the room: it goes round the product, high at the back and low in front, so that the petals and the cone under them both get their turn
const LIGHT = new THREE.Vector3(0, 0, 1);
export const swirl = (turn, out = LIGHT) => out.set(Math.cos(turn) * 0.75, Math.sin(turn) * 0.75, 0.2 - 0.5 * Math.cos(turn + 1.1)).normalize();
const START = 0.5, PLATE_SIDE = -1;                        // PLATE_SIDE: which way round the sheet lies on the side that was on the plate
swirl(START);

/** The designs, in the order of the shader below. */
export const HOLO = ["shards", "stars", "swirl", "waves"];

const GLSL = `
uniform float uHolo;
uniform int uHoloDesign;
uniform vec3 uHoloLight;
uniform sampler2D uHoloSheet;
uniform float uHoloMm;
uniform mat3 normalMatrix;
vec4 holoRandom(vec2 cell) {
  vec4 p = fract(vec4(cell.xyx, cell.y) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p += dot(p, p.wzxy + 33.33);
  return fract((p.xxyz + p.yzzw) * p.zywx);
}
vec2 holoTurn(vec2 p, float a) { return vec2(cos(a) * p.x + sin(a) * p.y, cos(a) * p.y - sin(a) * p.x); }
// One layer of shards or stars, one to a cell. Lengths are mm on the flat sheet. xy: the middle of the piece. z: which way its grooves
// spread the light. w: 1 inside it.
vec4 holoPiece(vec2 mm, vec2 cell, float tilt, float salt) {
  vec2 c = holoTurn(mm, tilt) / cell, i = floor(c);
  vec4 r = holoRandom(i + salt), q = holoRandom(i + salt + 57.0);
  vec2 mid = i + 0.5 + (r.xy - 0.5) * 0.3, p = holoTurn(mm, tilt) - mid * cell;
  float in1 = 0.0, edge = 0.05, groove = 0.0;
  if (uHoloDesign == 0) {                                  // a pointed flake: narrow at one end, some bent like a V
    vec2 half2 = cell * vec2(0.3 + 0.12 * r.z, 0.26 + 0.14 * r.w);
    p = holoTurn(p, (q.x - 0.5) * 0.9) * vec2(q.y < 0.5 ? 1.0 : -1.0, 1.0);
    if (q.w > 0.75) p.y += 0.7 * abs(p.x) - half2.y * 0.6;
    float side = mix(half2.y * (0.05 + 0.4 * q.z), half2.y, clamp(p.x / half2.x * 0.5 + 0.5, 0.0, 1.0));
    in1 = smoothstep(edge, -edge, max(abs(p.y) - side, abs(p.x + p.y * (q.w - 0.4)) - half2.x));
    groove = q.x * 23.0;
  } else {                                                 // a star: four long points and four short; the small ones are dots and six-point stars
    float size = min(cell.x, cell.y) * (0.27 + 0.2 * r.z * r.z), a = atan(p.y, p.x) + r.w * 6.283, d = length(p);
    float points = cell.x > 4.0 ? 4.0 : 6.0, k = abs(fract(a * points / 6.28319) - 0.5) * 2.0, m = abs(fract(a * points / 6.28319 + 0.5) - 0.5) * 2.0;
    float long1 = 0.5 / (0.5 + 1.7 * (1.0 - k)), short1 = 0.66 * 0.5 / (0.5 + 1.5 * (1.0 - m));
    float reach = cell.x > 4.0 ? max(long1, short1) : q.y < 0.5 ? 0.62 : 0.5 + 0.5 * k;
    in1 = smoothstep(edge, -edge, d - size * reach);
    groove = floor(q.x * 3.0) * 1.05 + (q.w - 0.5) * 0.5;
  }
  if (uHoloDesign == 1 && q.z > (cell.x > 8.0 ? 0.9 : 0.65)) in1 = 0.0;     // gaps, so that the stars stand in loose groups
  return vec4(holoTurn(mid * cell, -tilt), groove, in1);
}
// the slope of the relief
vec2 holoRelief(vec2 mm) {
  if (uHoloDesign == 2) {                                  // like melted glass, 20 to 30 mm from loop to loop
    vec2 p = mm + 5.0 * sin(mm.yx * 0.13 + vec2(0.4, 2.1)) + 2.2 * sin(mm.yx * 0.37 + vec2(1.9, 0.2));
    return 0.13 * vec2(sin(p.x * 0.27 + 1.4 * sin(p.y * 0.19)) + 0.6 * sin(p.y * 0.43 - p.x * 0.17), cos(p.y * 0.25 + 1.5 * sin(p.x * 0.16 + 2.0)) + 0.6 * sin(p.x * 0.38 + p.y * 0.21));
  }                                                        // long ripples, 3 to 4 mm apart, that fade in and out along the way
  float at = mm.x + 4.0 * sin(mm.y * 0.05 + 0.5) + 0.8 * sin(mm.y * 0.17 + mm.x * 0.09);
  float strong = 0.2 + 0.8 * smoothstep(-0.6, 0.9, sin(mm.y * 0.23 + 2.6 * sin(at * 0.9) + mm.x * 0.11));
  return vec2(0.15 * strong * sin(at * 1.8 + 1.1 * sin(at * 0.47) + 0.5 * sin(mm.y * 0.31)), 0.02 * sin(mm.y * 0.3 + mm.x * 0.2));
}
vec3 holoColor(float nm) {                                 // the pure color of a wavelength
  vec3 d = (vec3(nm) - vec3(625.0, 540.0, 455.0)) / vec3(52.0, 42.0, 38.0);
  return exp(-d * d) + vec3(0.45, 0.0, 0.0) * exp(-pow((nm - 415.0) / 22.0, 2.0));
}
/** the directions of the sheet's two sides on the surface, from how its uv runs over the screen. True on the side that was on the print plate */
bool holoSides(vec3 view, vec2 uv, vec3 n, out vec3 along, out vec3 across) {
  vec3 px = dFdx(view), py = dFdy(view);
  vec2 sx = dFdx(uv), sy = dFdy(uv);
  along = px * sy.y - py * sx.y; across = py * sx.x - px * sy.x;
  bool plate = dot(cross(along, across), n) * ${PLATE_SIDE.toFixed(1)} > 0.0;
  along = normalize(along - n * dot(n, along) + 1e-12);
  across = normalize(across - n * dot(n, across) - along * dot(along, across) + 1e-12);
  return plate;
}
/** rgb: the color of the light that the finish sends to the eye. a: how much of the plain color under it is covered */
vec4 holoSheen(vec3 n, vec3 toEye, vec3 along, vec3 across, vec2 mm) {
  float pixel = max(fwidth(mm.x), fwidth(mm.y));
  vec4 piece = vec4(0.0), sum = vec4(0.0);
  vec2 slope = vec2(0.0);
  if (uHoloDesign > 1) slope = holoRelief(mm);
  else {
    piece = holoPiece(mm, uHoloDesign == 0 ? vec2(9.0, 5.6) : vec2(8.6), 0.12, 3.0);
    if (piece.w < 0.02) piece = holoPiece(mm, uHoloDesign == 0 ? vec2(6.6, 4.4) : vec2(5.2), -0.35, 19.0);
    if (piece.w < 0.02) piece = holoPiece(mm, uHoloDesign == 0 ? vec2(4.4, 3.2) : vec2(3.1), 0.6, 41.0);
    if (piece.w < 0.02) return sum;
    // the whole piece has one color: it goes by the surface at its middle, unless a fold lies between
    vec2 at = clamp(piece.xy / uHoloMm, 0.004, 0.996);
    vec4 mid = texture2D(uHoloSheet, vec2(at.x, at.y * 0.5));
    vec3 nMid = normalize(normalMatrix * mid.xyz + 1e-9);
    if (mid.w > 0.5 && dot(nMid, n) > 0.7) {
      vec3 b = across;
      n = nMid; along = normalize(normalMatrix * texture2D(uHoloSheet, vec2(at.x, at.y * 0.5 + 0.5)).xyz);
      across = cross(n, along); across *= sign(dot(across, b));
    }
  }
  for (int i = 0; i < 2; i++) {                            // two lights, a quarter turn apart
    vec3 l = normalize((viewMatrix * vec4(i == 0 ? uHoloLight : vec3(-uHoloLight.z, uHoloLight.y, uHoloLight.x), 0.0)).xyz), h = l + toEye;
    float facing = smoothstep(0.0, 0.3, dot(n, l));
    if (uHoloDesign > 1) {
      vec2 miss = vec2(dot(h, along), dot(h, across)) / max(dot(h, n), 0.2) - slope;
      float m = length(miss), line = uHoloDesign == 2 ? 0.7 * exp(-pow((m - 0.09) / 0.016, 2.0)) + 0.06 * smoothstep(0.11, 0.04, m)
        : 0.36 * exp(-pow(miss.x / 0.06, 2.0) - pow(miss.y / 0.45, 2.0));
      sum += vec4(0.93, 0.96, 1.0, 0.5) * line * facing;
    } else {
      float a = dot(h, along) * cos(piece.z) + dot(h, across) * sin(piece.z), b = dot(h, across) * cos(piece.z) - dot(h, along) * sin(piece.z), nm = abs(a) * 1500.0;
      vec3 color = (holoColor(nm) + 0.4 * holoColor(nm * 0.5)) * facing * exp(-b * b * 24.0) * piece.w;
      sum += vec4(color, max(color.r, max(color.g, color.b)));
    }
  }
  sum *= 1.0 - 0.6 * smoothstep(0.6, 1.8, pixel);          // from far away the pattern is finer than the screen: let it fade, so that it does not flicker
  return vec4(sum.rgb, min(1.0, sum.a));
}`;

/** The folded flower, spread out on its flat sheet: which way each place faces (lower half) and where its x side points (upper half). */
export function sheetMap(geometry) {
  const N = 128, data = new Float32Array(N * N * 2 * 4), { position, normal, uv } = geometry.attributes, tex = new THREE.DataTexture(data, N, N * 2, THREE.RGBAFormat, THREE.FloatType);
  const p = [0, 1, 2].map(() => new THREE.Vector3()), n = [0, 1, 2].map(() => new THREE.Vector3()), e = new THREE.Vector3(), f = new THREE.Vector3(), along = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    const u = [0, 1, 2].map((k) => { p[k].fromBufferAttribute(position, i + k); n[k].fromBufferAttribute(normal, i + k); return [uv.getX(i + k) * N, uv.getY(i + k) * N]; });
    const ax = u[1][0] - u[0][0], ay = u[1][1] - u[0][1], bx = u[2][0] - u[0][0], by = u[2][1] - u[0][1], area = ax * by - ay * bx;
    if (area * PLATE_SIDE <= 1e-6) continue;               // only the side that was on the plate
    e.subVectors(p[1], p[0]); f.subVectors(p[2], p[0]);
    along.copy(e).multiplyScalar(by).addScaledVector(f, -ay).multiplyScalar(Math.sign(area)).normalize();
    const [x0, x1] = [0, 1].map((k) => (k ? Math.max : Math.min)(...u.map((q) => q[0]))), [y0, y1] = [0, 1].map((k) => (k ? Math.max : Math.min)(...u.map((q) => q[1])));
    for (let y = Math.max(0, Math.floor(y0 - 0.5)); y <= Math.min(N - 1, y1 + 0.5); y++) for (let x = Math.max(0, Math.floor(x0 - 0.5)); x <= Math.min(N - 1, x1 + 0.5); x++) {
      const dx = x + 0.5 - u[0][0], dy = y + 0.5 - u[0][1], s = (dx * by - dy * bx) / area, t = (ax * dy - ay * dx) / area;
      if (s < -0.05 || t < -0.05 || s + t > 1.05) continue;
      v.copy(n[0]).multiplyScalar(1 - s - t).addScaledVector(n[1], s).addScaledVector(n[2], t).normalize();
      data.set([v.x, v.y, v.z, 1], (y * N + x) * 4);
      data.set([along.x, along.y, along.z, 1], ((y + N) * N + x) * 4);
    }
  }
  tex.needsUpdate = true;
  return tex;
}

/** Gives a material the finish. Its uv must be the place on the flat sheet (vMapUv). geometry: the flower that wears it. uHoloMm: the side of its sheet. Keeps what the material already adds to its shader. */
export function holographic(m, geometry) {
  const u = m.userData.holo = { uHolo: { value: 0 }, uHoloDesign: { value: 0 }, uHoloLight: { value: LIGHT }, uHoloSheet: { value: sheetMap(geometry) }, uHoloMm: { value: 100 } }, before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>${GLSL}`)
      // the relief of the swirl and the waves also bends every other reflection
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      if (uHolo > 0.0 && uHoloDesign > 1) {
        vec3 along, across;
        if (holoSides(-vViewPosition, vMapUv, nonPerturbedNormal, along, across)) {
          vec2 tilt = holoRelief(vMapUv * uHoloMm) * 0.45;
          normal = normalize(normal + tilt.x * along + tilt.y * across);
        }
      }`)
      .replace("#include <opaque_fragment>", `if (uHolo > 0.0) {
        vec3 along, across;
        bool plate = holoSides(-vViewPosition, vMapUv, nonPerturbedNormal, along, across);
        vec4 sheen = holoSheen(nonPerturbedNormal, normalize(vViewPosition), along, across, vMapUv * uHoloMm) * (plate ? uHolo : 0.0);
        outgoingLight = outgoingLight * (1.0 - 0.85 * min(1.0, sheen.a)) + sheen.rgb;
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
