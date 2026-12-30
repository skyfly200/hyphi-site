// Depth for the folded lily: a small curve in each fold panel, fold shadows in direct light, and room light through the sheet. The light from
// inside it is in light-cast.js. The strengths are set by eye (Skyler, Dec 29: the curve is "strong enough").
//
// The material's aoMap must be LILY.folds (lily.js): red = how much of the room's light gets to a place,
// green = how much of the light in the flower comes through, blue and alpha = which way the normal turns there (128 = none).
import * as THREE from "three";

const worn = new Set();
let off = false;
/**
 * Adds to the shader of a material, after what it has already. patch(sh) changes the shader; plain is the line for the light of its own that
 * takes its place when a device could not build it.
 */
export function extend(m, name, patch, plain) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    if (!off) patch(sh);
    else if (plain) sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${plain}`);
  };
  m.customProgramCacheKey = () => `${key()}|${off ? "no " : ""}${name}`;
  worn.add(m);
  m.addEventListener("dispose", () => worn.delete(m));
  return m;
}
/** If a device can't build this shader, the petals go back to their plain look instead of vanishing. Call it once for each page. */
export function plainIfItFails({ renderer, markDirty }) {
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    console.error("A shader did not build.", gl.getProgramInfoLog(program), gl.getShaderInfoLog(fragment));
    if (off || !/uPanelCurve|uLilyCast|uCastAt/.test(gl.getShaderSource(fragment))) return;
    off = true;
    for (const m of worn) m.needsUpdate = true;
    markDirty();
  };
}

/**
 * curve: how much each fold panel bulges in the shading (0 = flat, as before). shade: how much the folds shade direct light too (three.js
 * shades only the soft light with an aoMap). room: how much of the room light on the other side of the sheet comes through.
 */
export function foldLook(m, { curve = 0.45, shade = 0.8, room = 0.35 } = {}) {
  const u = m.userData.foldLook = { uPanelCurve: { value: curve }, uFoldShade: { value: shade }, uRoomThrough: { value: room } };
  return extend(m, "fold look", (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uPanelCurve;\nuniform float uFoldShade;\nuniform float uRoomThrough;")
      // the curve of a panel: the normal turns toward the nearest fold on faces that look away from the flower's axis, and away from it on faces
      // that look at the axis. The directions of the sheet's x and y on the face come from the derivatives, as three.js does for a normal map.
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      float lilyFace = 1.0;    // 0 on the thin rim of the sheet: it is a line on the map, so it keeps its own normal and light
      #if defined( USE_AOMAP ) && defined( USE_MAP )
      {
        vec2 lilyTurn = texture2D( aoMap, vAoMapUv ).ba * 2.0 - 1.0;
        vec3 lilyQ0 = dFdx( - vViewPosition ), lilyQ1 = dFdy( - vViewPosition );
        vec2 lilySt0 = dFdx( vMapUv ), lilySt1 = dFdy( vMapUv );
        vec3 lilyQ1p = cross( lilyQ1, normal ), lilyQ0p = cross( normal, lilyQ0 );
        vec3 lilyT = lilyQ1p * lilySt0.x + lilyQ0p * lilySt1.x, lilyB = lilyQ1p * lilySt0.y + lilyQ0p * lilySt1.y;
        float lilyDet = max( dot( lilyT, lilyT ), dot( lilyB, lilyB ) );
        lilyFace = lilyDet > 0.0 ? smoothstep( 0.3, 0.7, length( cross( lilyT, lilyB ) ) / lilyDet ) : 0.0;
        if ( lilyFace > 0.0 ) normal = normalize( normal - lilyFace * uPanelCurve * inversesqrt( lilyDet ) * ( lilyTurn.x * lilyT + lilyTurn.y * lilyB ) );
      }
      #endif`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
      #ifdef USE_AOMAP
      {
        float lilyShade = mix( 1.0, ambientOcclusion, uFoldShade * lilyFace );
        reflectedLight.directDiffuse *= lilyShade;
        reflectedLight.directSpecular *= lilyShade;
        // the same place on the other side of the sheet is in the other half of the map
        vec2 lilyOther = vec2( vAoMapUv.x < 0.5 ? vAoMapUv.x + 0.5 : vAoMapUv.x - 0.5, vAoMapUv.y );
        reflectedLight.indirectDiffuse += uRoomThrough * texture2D( aoMap, lilyOther ).r * irradiance * BRDF_Lambert( material.diffuseColor );
      }
      #endif`);
  });
}
