// The lamp in the heart of the lily. It lights only the petals of its own flower, and only where it can see them: the petals in between
// stop its light and its reflection. What comes through the petals is in light-cast.js.
//
// The lily does not change its shape, so what the lamp sees is drawn once for each place of the lamp, and all flowers use the same drawing.
// That is less work for a phone than a shadow drawn again for every picture.
import * as THREE from "three";
import { extend } from "./lily-look.js";

const SIZE = 1024, FAR = 128;                                // the drawing, in pixels; the distance it can hold, in mm
const FLOWERS = 5;                                           // the most flowers of one product
const LUMA = [0.2126, 0.7152, 0.0722];                       // how bright red, green and blue look

/**
 * The strength that makes every color of light look about as bright as the warm filaments. Blue and red look dark next to them at the same power.
 * most: no color gets more than this.
 */
const WARM = new THREE.Color(0xffb35c);
const luma = (c) => c.r * LUMA[0] + c.g * LUMA[1] + c.b * LUMA[2];
export function evenly(c, most = 3) {
  const top = Math.max(c.r, c.g, c.b);
  return top > 0 ? Math.min(most, Math.max(0.8, ((luma(WARM) * top) / luma(c)) ** 0.7)) : 1;
}

const lampVertex = `
uniform vec3 uAt;
uniform float uWide;
varying vec3 vFrom;
void main() {
  vFrom = position - uAt;
  float near = 0.5, far = ${FAR.toFixed(1)};
  gl_Position = vec4( vFrom.xy, ( vFrom.z * ( far + near ) - 2.0 * far * near ) / ( far - near ) * uWide, vFrom.z * uWide );
}`;
const lampFragment = `
varying vec3 vFrom;
void main() {
  float d = clamp( length( vFrom ) / ${FAR.toFixed(1)}, 0.0, 0.9999 ) * 255.0;
  gl_FragColor = vec4( floor( d ) / 255.0, fract( d ), 0.0, 1.0 );
}`;

/**
 * @param {THREE.Material} m   the material of the petals, after patterned() (petals.js), which numbers the flowers
 * @param {object} stage       createStage()
 * @param {THREE.BufferGeometry} geometry   the lily
 * place(z, angle, full): the lamp at height z on the axis of the lily (mm on the 100 mm sheet), facing up, and how wide it shines:
 * full strength up to a share `full` of the way out to the angle. light(colors, power): the color for each flower. through(v): 1 = the petals stop the light, 0 = not.
 */
export function petalLamp(m, stage, geometry) {
  const { renderer } = stage;
  const u = {
    uLampAt: { value: new THREE.Vector3(0, 0, 30) }, uLampCone: { value: new THREE.Vector3(0, 1, 5) },        // cos at the edge, cos of full strength, tan of the edge
    uLampColor: { value: Array.from({ length: FLOWERS }, () => new THREE.Color(0)) }, uLampShade: { value: null }, uLampStop: { value: 1 },
  };
  extend(m, "petal lamp", (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLampAt;\nvarying vec3 vLampFrom;\nvarying vec3 vLampSide;\nvarying vec3 vLampTo;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvLampFrom = position - uLampAt;\nvLampSide = normal;\nvLampTo = ( modelViewMatrix * vec4( uLampAt, 1.0 ) ).xyz - mvPosition.xyz;");
    // a lamp inside the case or the pot never reaches the petals: the walls are in between
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", "#if 0").replace("#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )", "#if 0"))
      .replace("#include <common>", `#include <common>
      uniform vec3 uLampCone;
      uniform vec3 uLampColor[ ${FLOWERS} ];
      uniform sampler2D uLampShade;
      uniform float uLampStop;
      varying vec3 vLampFrom;
      varying vec3 vLampSide;
      varying vec3 vLampTo;
      /** 1 where the lamp sees this place, 0 where a petal is in between */
      float lampSees( vec3 p ) {
        if ( p.z < 0.6 ) return 0.0;
        vec2 seen = texture2D( uLampShade, 0.5 + 0.5 * p.xy / ( p.z * uLampCone.z ) ).rg;
        return 1.0 - smoothstep( 0.35, 1.0, length( p ) - ( seen.r * 255.0 + seen.g ) * ${(FAR / 255).toFixed(6)} );
      }`)
      .replace("vec3 totalDiffuse = reflectedLight.directDiffuse", `{
        vec3 lampSide = normalize( vLampSide );
        float lampFar = length( vLampFrom ), lampCos = vLampFrom.z / lampFar, lampFace = - dot( lampSide, vLampFrom ) / lampFar;
        // only the side of the petal that looks at the lamp takes its light and its reflection
        float lampGets = smoothstep( uLampCone.x, uLampCone.y, lampCos ) * smoothstep( 0.0, 0.12, lampFace );
        if ( lampGets > 0.0 ) {
          // five places close together on the petal: the lamp is not a point, so its shade has a soft edge
          vec3 lampP = vLampFrom + 0.2 * lampSide, lampU = normalize( cross( lampSide, abs( lampSide.z ) < 0.9 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 ) ) ) * ( 0.035 * lampFar ), lampV = cross( lampSide, lampU );
          float lampClear = ( 2.0 * lampSees( lampP ) + lampSees( lampP + lampU ) + lampSees( lampP - lampU ) + lampSees( lampP + lampV ) + lampSees( lampP - lampV ) ) / 6.0;
          IncidentLight lampLight;
          lampLight.direction = normalize( vLampTo );
          lampLight.color = uLampColor[ int( vFlower + 0.5 ) ] * ( lampGets * mix( 1.0, lampClear, uLampStop ) * 30.0 / ( lampFar + lampFar * lampFar / 30.0 ) );
          lampLight.visible = true;
          RE_Direct( lampLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        }
      }
      vec3 totalDiffuse = reflectedLight.directDiffuse`);
  });

  let stale = true, target = null;
  const drawing = new THREE.Scene(), eye = new THREE.Camera();
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader: lampVertex, fragmentShader: lampFragment, side: THREE.DoubleSide, uniforms: { uAt: u.uLampAt, uWide: { value: 5 } }, blending: THREE.NoBlending }));
  mesh.frustumCulled = false;
  drawing.add(mesh);
  stage.onBeforeDraw(() => {
    if (!stale || renderer.missing) return;
    stale = false;
    target ??= new THREE.WebGLRenderTarget(SIZE, SIZE, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    u.uLampShade.value = target.texture;
    mesh.material.uniforms.uWide.value = u.uLampCone.value.z;
    const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear();
    renderer.render(drawing, eye);
    renderer.setRenderTarget(null);
    renderer.setClearColor(color, alpha);
  }, drawing, eye);
  document.getElementById("canvas").addEventListener("webglcontextrestored", () => { stale = true; });

  return m.userData.lamp = {
    uniforms: u,
    place(z, angle, full = 0.6) {
      u.uLampAt.value.z = z;
      u.uLampCone.value.set(Math.cos(angle), Math.cos(angle * (1 - full)), Math.tan(Math.min(angle, 1.45)));
      stale = true;
    },
    light(colors, power) { u.uLampColor.value.forEach((c, i) => c.copy(colors[i] ?? colors[0]).multiplyScalar(power)); },
    stop(v) { u.uLampStop.value = v; },
  };
}
