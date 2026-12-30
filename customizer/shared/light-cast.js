// How each light option lights the lily and the polytopes from inside. Each light is a few points that give off light, with a direction.
// For the lily, the light of each option is worked out beforehand, with the folded layers in the way: `cast` in lily-fold.js, from
// bake_cast.py of the lily model. For a polytope, the shader works it out from the same points.
//
// Both only say WHERE the light falls. The color and the strength are the material's emissive, and the mean glow is what it was before.
import * as THREE from "three";
import { extend } from "./lily-look.js";

const UP = [0, 0, 1];
/** how far apart the two sides of the double-ended filament are, at height z: the loop that buildLight() of the Stem draws */
const LOOP = [[0.65, 3.6], [0.66, 6], [0.9, 9], [1.75, 12.7], [2.7, 16.5], [2.8, 19.5], [1.8, 21.8]];
const side = (z) => { const i = Math.max(1, LOOP.findIndex(([, h]) => z <= h)), [a, b] = [LOOP[i - 1], LOOP[i]]; return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]); };
const STAMENS = [[19.5, 2.2, -0.1, 0.9], [23, 2.4, 1.65, 2.6], [17, 1.8, 3.25, -0.5]];      // top, out, angle, turned: as in buildLight()
/**
 * Where each light gives off its light (mm, z up from where the light starts). at: the points. axis: the way each one faces.
 * lobe [floor, forward, power, back]: the light toward a place is floor + forward * cos^power, times back for a place behind the point.
 * spot: the height and the half angle of the Stem's lamp, which lights the open petals and throws their shadows.
 * The places are those of the drawn lights. The lobes are estimates, by eye from Skyler's videos of the lights.
 */
export const CAST = {
  // a filament glows all round, along its whole length: a loop of 40 mm
  double: { at: [...[6.5, 12.5, 18.5].flatMap((z) => [[-side(z), 0, z], [side(z), 0, z]]), [0, 0, 22.7]], axis: Array(7).fill(UP), lobe: [1, 0, 1, 1], spot: [13, 1.4] },
  // 25 mm, almost straight
  single: { at: [0.1, 0.3, 0.5, 0.7, 0.9].map((s) => [1.1 * s * s, 0, 3.6 + 25 * s]), axis: Array(5).fill(UP), lobe: [1, 0, 1, 1], spot: [16, 1.4] },
  // 5 mm clear LED: a beam up its axis, a weaker spill to the sides, and little light back past its flange
  rgb: { at: [[0, 0, 22.6]], axis: [UP], lobe: [0.35, 0.65, 5, 0.35], spot: [22.6, 0.75] },
  // three small LEDs in drops of glue, each facing its own way
  stamens: { at: STAMENS.map(([top, out, a]) => [out * Math.cos(a), out * Math.sin(a), top]), axis: STAMENS.map(([, , a, turned]) => [Math.cos(a + turned), Math.sin(a + turned), 0]), lobe: [0.35, 0.65, 1, 1], spot: [20, 1.4] },
  // one LED low in the charm, facing up: the Planter's charms and the lily of the Sprout (its place is an estimate)
  cone: { at: [[0, 0, 6]], axis: [UP], lobe: [0.3, 0.7, 1, 1] },
};
const SOFT2 = 9;                                             // (3 mm)^2: a light is not a point, and the plastic spreads it
const FILL = 1;                                              // the light that goes round inside a closed polytope, as a share of the mean direct light (estimate)
const N = 7;                                                 // the most points of one light

/** the light maps of the lily for up to four options: { map, pick(id), level(id) } */
export function castOf({ size, lights, top, level, data }, ids) {
  const all = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), places = size * size * 2, rgba = new Uint8Array(places * 4), nth = (id) => lights.indexOf(id);
  ids.forEach((id, k) => { const from = nth(id) * places; for (let i = 0; i < places; i++) rgba[i * 4 + k] = all[from + i]; });
  const map = new THREE.DataTexture(rgba, size * 2, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, pick: (id) => new THREE.Vector4(...[0, 1, 2, 3].map((k) => +(ids[k] === id))), level: (id) => top[nth(id)] * level[nth(id)] };
}

/**
 * The lily lit from inside: m.emissive is the color of the light times its strength, and light(id) picks the option.
 * The material needs LILY.folds as its aoMap, for the place on the map.
 */
export function castLily(m, cast) {
  const u = { uLilyCast: { value: cast.map }, uLilyPick: { value: new THREE.Vector4(1) }, uLilyLevel: { value: 0 } };
  m.userData.cast = { uniforms: u, light(id) { u.uLilyPick.value = cast.pick(id); u.uLilyLevel.value = cast.level(id); } };
  return extend(m, "cast lily", (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uLilyCast;\nuniform vec4 uLilyPick;\nuniform float uLilyLevel;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      #ifdef USE_AOMAP
        float lilyCast = dot( texture2D( uLilyCast, vAoMapUv ), uLilyPick );      // kept as a square root, for the dark places
        totalEmissiveRadiance *= diffuseColor.rgb * ( uLilyLevel * lilyCast * lilyCast );
      #endif`);
  }, "totalEmissiveRadiance *= 0.15 * diffuseColor.rgb;");
}

/** The white windows of a polytope lit from inside. m.emissive is the color of the light times the mean glow. aimCast() puts the light in. */
export function castWindows(m) {
  const list = () => ({ value: Array.from({ length: N }, () => new THREE.Vector3(0, 0, 1)) });
  const u = m.userData.cast = { uCastAt: list(), uCastAxis: list(), uCastLobe: { value: new THREE.Vector4(1, 0, 1, 1) }, uCastCount: { value: 0 }, uCastNorm: { value: 0 }, uCastFill: { value: 1 } };
  return extend(m, "cast windows", (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCastAt;\nvarying vec3 vCastN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCastAt = position;\nvCastN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uCastAt[ ${N} ];\nuniform vec3 uCastAxis[ ${N} ];\nuniform vec4 uCastLobe;\nuniform int uCastCount;\nuniform float uCastNorm;\nuniform float uCastFill;\nvarying vec3 vCastAt;\nvarying vec3 vCastN;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      {
        float castSum = 0.0;
        vec3 castN = normalize( vCastN );
        for ( int i = 0; i < ${N}; i ++ ) {
          if ( i >= uCastCount ) break;
          vec3 castTo = uCastAt[ i ] - vCastAt;
          float castFar2 = dot( castTo, castTo );
          castTo *= inversesqrt( max( castFar2, 1e-6 ) );
          float castCos = dot( - castTo, uCastAxis[ i ] );
          float castLobe = ( uCastLobe.x + uCastLobe.y * pow( max( castCos, 1e-4 ), uCastLobe.z ) ) * ( castCos < - 0.3 ? uCastLobe.w : 1.0 );
          castSum += castLobe * ( 0.25 + 0.75 * abs( dot( castN, castTo ) ) ) / ( castFar2 + ${SOFT2.toFixed(1)} );
        }
        totalEmissiveRadiance *= uCastNorm * castSum + uCastFill;
      }`);
  });
}

/**
 * Put a light behind the windows. light: an entry of CAST, or one of your own. windows: their shape, in mm, in the same frame as the light;
 * up: how much further up the light starts. The mean glow over the windows stays 1.
 */
export function aimCast(m, light, windows, up = 0) {
  const u = m.userData.cast, n = Math.min(N, light.at.length), [floor, forward, power, back] = light.lobe;
  for (let i = 0; i < n; i++) { u.uCastAt.value[i].fromArray(light.at[i]).z += up; u.uCastAxis.value[i].fromArray(light.axis[i]).normalize(); }
  u.uCastCount.value = n;
  u.uCastLobe.value.fromArray(light.lobe);
  // the mean direct light, from the middle of each triangle
  const p = windows.attributes.position, index = windows.index, [a, b, c, face, to] = Array.from({ length: 5 }, () => new THREE.Vector3());
  let sum = 0, area = 0;
  for (let i = 0; i + 2 < (index ?? p).count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, index ? index.getX(i + k) : i + k));
    face.subVectors(b, a).cross(to.subVectors(c, a));
    const size = face.length() / 2;
    if (size < 1e-9) continue;
    face.normalize(); a.add(b).add(c).multiplyScalar(1 / 3);
    let here = 0;
    for (let k = 0; k < n; k++) {
      to.subVectors(u.uCastAt.value[k], a);
      const far2 = to.lengthSq(), cos = -to.normalize().dot(u.uCastAxis.value[k]);
      here += ((floor + forward * Math.max(cos, 0) ** power) * (cos < -0.3 ? back : 1) * (0.25 + 0.75 * Math.abs(face.dot(to)))) / (far2 + SOFT2);
    }
    sum += here * size; area += size;
  }
  u.uCastNorm.value = area && sum ? area / (sum * (1 + FILL)) : 0;
  u.uCastFill.value = FILL / (1 + FILL);
}

/** One LED behind the middle of a window, gap mm inside it and facing out: a panel of the Sprout. windows: the shape of that one window. */
export function panelOf(windows, gap) {
  windows.computeBoundingBox();
  const out = windows.boundingBox.getCenter(new THREE.Vector3()), n = out.clone().normalize();      // the bloom is drawn round its middle
  return { at: [out.addScaledVector(n, -gap).toArray()], axis: [n.toArray()], lobe: [0.15, 0.85, 1, 0.5] };
}
