// The six pictures behind the model, each a fragment shader for one full-screen triangle: no image files. backdrop.js runs them.
// Each one has picture(uv, p): uv is 0 to 1 over the screen, p is in units of half its short side, from the middle of its free part.
// All motion comes from uT, and none of it ever jumps: every picture either turns, slides along a pattern that repeats, or breathes.
export const VERTEX = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0., 1.); }`;

const COMMON = `#version 300 es
precision highp float;
uniform vec2 uRes, uMid;      // the picture in its own pixels; the middle of the free part of the screen, from the top left
uniform float uUnit, uPx;     // its pixels in one unit (half the short side of the screen), and in one CSS pixel
uniform float uDot;           // the smallest thing that is drawn, in units: a CSS pixel, or a bit more in a coarse picture
uniform float uT, uLit;       // seconds; 1 with the light on, 0 with it off
uniform vec2 uFlower;         // where the flower is at the start view, in units from the middle
uniform vec4 uCalm;           // the buttons over the picture (left, top, right, bottom)
out vec4 outColor;

float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h2(vec2 p) { float n = h1(p); return vec2(n, h1(p + n + 17.1)); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return s; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

vec3 studio(vec2 uv, vec3 a, vec3 b) { float t = clamp(length((uv - vec2(.5, .45)) / .67), 0., 1.); return mix(a, b, t); }
const float PI = 3.14159265;
// the warm studio: today's sweep, warmed, with a soft glow round the flower
vec3 warmBase(vec2 uv, vec2 p, float k) {
  vec3 c = studio(uv, vec3(58, 53, 54) / 255., vec3(20, 18, 21) / 255.);
  float d = length((p - uFlower - vec2(0., .3)) * vec2(1., .9));
  return c + k * vec3(.08, .048, .022) * exp(-d * d * 1.5);
}
vec3 tint(float t) { return mix(vec3(1., .74, .5), vec3(.86, .84, .92), t); }   // amber to a soft white

// round stars in a space where one unit is "size" CSS pixels per cell; fat is the radius in cells
float dots(vec2 g, float share, float fat, out float hue) {
  vec2 id = floor(g), r = h2(id); hue = h1(id + 4.4);
  if (r.x > share) return 0.;
  float d = length(fract(g) - .25 - .5 * h2(id + 3.7)) / fat;
  return (pow(h1(id + 9.1), 2.5) * .85 + .15) * exp(-d * d);
}
vec3 dust(vec2 q) {                                                     // a warm cloud
  float w = fbm(q * 1.3 + 3.) - .5, a = fbm(q * 1.9 + w * 2.2 + 11.), b = fbm(q * 2.7 - w * 1.4 + 31.);
  return smoothstep(.38, .82, a) * mix(vec3(.2, .125, .075), vec3(.15, .115, .13), smoothstep(.3, .7, b)) * (1. - .55 * smoothstep(.5, .72, b));
}

`;
const MAIN = `
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec3 c = max(picture(px / uRes, (px - uMid) / uUnit), 0.);
  c *= mix(1.12, 1., uLit);                                        // as the room: a little brighter with the light off
  // behind the small grey names of the buttons nothing gets bright: they keep 4.5:1, also when a star passes
  vec2 out_ = max(uCalm.xy - px, px - uCalm.zw) / (14. * uPx);
  float calm = 1. - smoothstep(0., 1., max(out_.x, out_.y)), light = dot(c, vec3(.3, .59, .11));
  c *= mix(1., min(1., .225 / max(light, 1e-3)), calm);
  c += (h1(gl_FragCoord.xy + .5) - .5) / 255. * 1.5;              // breaks up the steps between greys
  outColor = vec4(c, 1.);
}
`;

// Fourteen of the Hopf fibers, on one ring. Three points of each give its circle in space; a turn of the ring keeps every circle the same size.
function loops(t) {
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), mul = (a, k) => a.map((v) => v * k), add = (a, b) => a.map((v, i) => v + b[i]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const tilt = ([x, y, z], c = Math.cos(-0.62), s = Math.sin(-0.62)) => [x, y * c - z * s, y * s + z * c], yaw = ([x, y, z], c = Math.cos(0.35), s = Math.sin(0.35)) => [x * c + z * s, y, z * c - x * s];
  const uLoop = [], uLoopN = [], wide = Math.cos(0.6), high = Math.sin(0.6), turn = (t * 0.012) % (2 * Math.PI);
  for (let i = 0; i < 14; i++) {
    const at = (2 * Math.PI * i) / 14 + 0.1 + turn;
    const [A, B, C] = [0, 2.1, 4.2].map((u) => { const k = 1.3 / (1 - high * Math.sin(u)); return add(yaw(tilt([k * wide * Math.cos(u + at), k * wide * Math.sin(u + at), k * high * Math.cos(u)])), [0.05, 0.2, -0.3]); });
    const a = sub(B, A), b = sub(C, A), n = cross(a, b), c = add(A, mul(add(mul(cross(n, a), dot(b, b)), mul(cross(b, n), dot(a, a))), 1 / (2 * dot(n, n))));
    uLoop.push(...c, Math.hypot(...sub(A, c)));
    uLoopN.push(...mul(n, 1 / Math.hypot(...n)));
  }
  return { uLoop, uLoopN };
}
// The way along a mirror line of the {5,4} pattern from one place to the next one that looks the same, in its own lengths.
const LAP = 4 * (Math.acosh(Math.cos(Math.PI / 4) / Math.sin(Math.PI / 5)) + Math.acosh(1 / Math.tan(Math.PI / 5)));
function slide(t) {
  const s = (t * 0.022) % LAP;
  return { uSlide: Math.tanh((s > LAP / 2 ? s - LAP : s) / 2) };
}

/** scale: pixels drawn for one CSS pixel; soft pictures need fewer. values(t): numbers that are easier to work out here than for every pixel. */
export const PICTURES = {
  6: { name: "Lensed stars", scale: 1, picture: `// a star field seen past a heavy thing that sits at the flower: far stars stay dots, near ones are drawn out into arcs
vec3 picture(vec2 uv, vec2 p) {
  const float E = .74;
  vec2 v = p - uFlower; float r = max(length(v), 1e-3);
  vec2 s = v * (1. - E * E / (r * r)) + vec2(.05 * v.x, -.05 * v.y);      // the lens equation, with a little stretch
  s = rot(uT * .011) * s;                                               // the sky behind it turns, so every star slides along its own arc
  float inside = smoothstep(.42, .7, r);
  vec3 c = warmBase(uv, p, .5) * mix(.8, 1., inside);
  c += dust(s * .9 + 1.7) * .62 * inside;
  float h, a, sum = 0.; vec3 col = vec3(0.);
  float px = uDot;
  a = dots(s * 8. + 3., .42, max(.055, 8. * px * .9), h); col += a * tint(h);
  a = dots(s * 17. + 8., .4, max(.075, 17. * px * .7), h); col += a * tint(h) * .62;
  a = dots(s * 29. + 41., .3, max(.09, 29. * px * .6), h); col += a * tint(h) * .4;
  a = dots(s * 4. + 20., .22, .05, h); col += a * tint(h) * .8;
  c += col * .5 * inside;
  float ring = (r - E) / .05; c += vec3(.034, .022, .012) * exp(-ring * ring) + vec3(.034, .021, .011) * exp(-abs(r - E) * 7.);
  return c;
}
` },
  7: { name: "Hyperbolic sky", scale: 1, values: slide, picture: `uniform float uSlide;
// one patch of sky, mirrored through hyperbolic space. Every copy is the same size there; to us they shrink toward the horizon
vec3 picture(vec2 uv, vec2 p) {
  const float R0 = 1.17;
  vec2 z = (p - vec2(.06, -.2)) / R0; float R = length(z);
  vec3 c = warmBase(uv, p, .55);
  float h, px = uDot;
  if (R >= 1.) { float o = R - 1.; return c * (.72 + .28 * smoothstep(0., .5, o)) + vec3(.11, .066, .034) * exp(-o * 26.) + vec3(.035, .02, .01) * exp(-o * 5.); }
  float a = PI / 5., ch = cos(PI / 4.) / sin(a), sh = sqrt(ch * ch - 1.), C0 = ch / sh, r2 = 1. / (sh * sh);      // the {5,4} pattern
  // slide along a mirror line. One full length of it ends on the same pattern, so it never jumps
  z = rot(.5) * z; vec2 up = z + vec2(uSlide, 0.), dn = vec2(1. + uSlide * z.x, uSlide * z.y); z = vec2(dot(up, dn), up.y * dn.x - up.x * dn.y) / dot(dn, dn);
  for (int i = 0; i < 22; i++) {
    float k = floor(atan(z.y, z.x) / (2. * a) + .5); z = rot(-k * 2. * a) * z;
    vec2 v = z - vec2(C0, 0.); float d2 = dot(v, v); if (d2 >= r2) break;
    float m = r2 / d2; z = vec2(C0, 0.) + v * m;
  }
  vec2 q = z; q.y = abs(q.y);
  float far = 1. - R * R, tiny = px / R0 * (1. - dot(z, z)) / far,          // the smallest dot, measured in the patch
    clear = smoothstep(.55, .08, tiny * 14.);
  c *= .86;
  vec3 cloud = 1.05 * dust(q * 1.5 + vec2(3.1, 7.7)) + .35 * dust(q * 3.4 + 1.1);
  c += cloud * .5 * mix(.45, 1., clear);
  a = dots(q * 8. + 12.6, .3, max(.045, 8. * tiny * .8), h); vec3 st = a * tint(h);
  a = dots(q * 19. + 7.1, .26, max(.07, 19. * tiny * .6), h); st += a * tint(h) * .7;
  c += st * .8 * clear;
  c += vec3(.12, .072, .036) * smoothstep(.22, 0., far) * .9;
  return c;
}
` },
  8: { name: "Ruffles", scale: 0.75, picture: `// sheets that grow faster than flat space has room for: each rim is about twice as long as the one inside it, so it ruffles, like coral
float rim(vec2 q, float k) {                                             // below 0 inside sheet k
  float r = length(q), a = atan(q.y, q.x) + k * 1.9, n = 5. + 2. * k, amp = (.06 + .035 * k) * (1. + .13 * sin(uT * .19 + k * 1.3)), w = 0.;
  a += .03 * sin(uT * .11 - k * .9);                                    // the sheets breathe, each a little after the one inside it
  a += .16 / (1. + k * .35) * sin(n * a + r * 5. - k);                    // the folds lean over
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    w += amp * sin(n * a + f * 2.3 + k + .8 * sin(floor(n * .5) * a + f + .35 * sin(uT * .13 + k)));
    n = n * 2. + 1.; amp *= .3 + .055 * k;
  }
  return r - (.38 + .3 * k + w + .012 * sin(uT * .23 - k * .8));
}
vec3 picture(vec2 uv, vec2 p) {
  vec2 q = p - uFlower - vec2(-.02, .1); vec3 base = warmBase(uv, p, .8), c = base * .62;
  float t = .004, px = .9 / uUnit;
  for (int i = 5; i >= 0; i--) {
    float k = float(i), d = rim(q, k); vec2 g = vec2(rim(q + vec2(t, 0.), k) - d, rim(q + vec2(0., t), k) - d) / t;
    float len = max(length(g), .6), e = min(d / len, .5), in_ = smoothstep(px, -px, e);      // far outside a sheet exp() below would get too large for a number, and draw black
    float under = rim(q + vec2(-.03, -.045), k) / len;                    // the sheet throws a soft shadow on the next one
    c *= 1. - .34 * smoothstep(.09, -.05, under) * (1. - in_);
    float lit = dot(g / max(length(g), .001), normalize(vec2(-.5, -.85)));
    vec3 sheet = base * (.9 + .035 * k) * (1. + (.16 + .13 * lit) * exp(e * 9.)) + vec3(.05, .031, .016) * exp(e * 26.) * (.55 + .45 * lit);
    c = mix(c, sheet, in_ * .92);
  }
  return c;
}
` },
  9: { name: "Linked loops", scale: 1.25, values: loops, picture: `uniform vec4 uLoop[14];      // center and radius of each loop
uniform vec3 uLoopN[14];     // and the way it faces
// loops in which every one is linked once with every other one (the Hopf fibers). Each is a true circle, seen in space
vec3 picture(vec2 uv, vec2 p) {
  vec3 c = warmBase(uv, p, .9) * .92, ro = vec3(0., 0., 7.), rd = normalize(vec3(p.x, -p.y, -2.6)), glow = vec3(0.);
  for (int i = 0; i < 14; i++) {
    vec3 N = uLoopN[i]; vec4 C = uLoop[i];
    float t = dot(C.xyz - ro, N) / dot(rd, N); vec3 at = ro + rd * t;
    float f = length(at - C.xyz) - C.w; vec2 g = vec2(dFdx(f), dFdy(f));
    float d = abs(f) / max(length(g), 1e-5) / uPx;                          // CSS pixels to the thread
    if (t < .5 || length(at - C.xyz) > 2.5 * C.w) continue;
    float near = clamp((9.4 - t) / 4.6, 0., 1.), wide = mix(.6, 2.6, near * near);
    float v = smoothstep(wide + 1.2, max(wide - 1.2, 0.), d) * mix(.1, .34, near) + exp(-d / 9.) * .07 * near;
    glow += v * mix(vec3(.26, .19, .2), vec3(.42, .27, .16), near);
  }
  return c + glow * .62 * mix(.35, 1., smoothstep(.25, .8, length(p - uFlower)));
}
` },
  10: { name: "Nested skies", scale: 1, picture: `// circles turned inside out in each other, again and again (a Kleinian group): bubbles of sky that nest without end
vec3 picture(vec2 uv, vec2 p) {
  vec2 z = rot(.42) * (p - vec2(-.32, .42)) * .62 + .11 * vec2(sin(uT * .035), 1. - cos(uT * .035)); float scale = 1., tone = 0., w = 1.;
  vec3 c = warmBase(uv, p, .7) * .84;
  for (int i = 0; i < 6; i++) {
    z = -1. + 2. * fract(.5 * z + .5);
    float r2 = max(dot(z, z), 1e-5), k = (1.13 + .012 * sin(uT * .06)) / r2;
    tone += w * exp(-3.2 * abs(r2 - .55)); w *= .58;
    z *= k; scale *= k;
  }
  float d = .25 * abs(z.y) / scale;
  tone = tone / 2.2;
  c += (tone - .3) * vec3(.12, .078, .048) * .9;
  c += vec3(.07, .046, .028) * exp(-d / .012) * .8;
  float h, q = dots((p + uT * vec2(.0042, -.0024)) * 9. + 5., .3, max(.055, 9. * uDot * .85), h); c += q * tint(h) * .42;
  q = dots((p + uT * vec2(.0028, -.0016)) * 19. + 25., .22, max(.07, 19. * uDot * .62), h); c += q * tint(h) * .28;
  return max(c, vec3(.05, .046, .05));
}
` },
  11: { name: "Twin spiral", scale: 1, picture: `// a galaxy with two ends: the stars wind out of one point behind the flower and into another one, low at the right
vec3 picture(vec2 uv, vec2 p) {
  vec2 a = p - uFlower - vec2(-.25, .32), b = p - vec2(1.12, 1.12);
  vec2 w = vec2(log(max(length(a), 1e-3) / max(length(b), 1e-3)), atan(a.y, a.x) - atan(b.y, b.x));      // here a winding is a straight slant
  w.y += uT * .0085;                                                    // and a turn about both ends is a plain shift
  float warp = fbm(p * 1.8 + 5.) - .5, arm = w.y - w.x * 1.35 + warp * .8;
  float cloud = pow(.5 + .5 * cos(2. * arm), 1.7), lane = pow(.5 + .5 * cos(2. * arm - 1.1), 8.);
  float fine = fbm(vec2(w.x * 3., 0.) + 1.5 * vec2(cos(arm), sin(arm)) + warp * 1.4 + 9.);
  float core = exp(-length(a) * 2.2) + .6 * exp(-length(b) * 2.2);
  vec3 c = warmBase(uv, p, .4) * .88;
  c += cloud * smoothstep(.12, .75, fine) * (1. - .75 * lane) * mix(vec3(.2, .127, .076), vec3(.15, .118, .132), smoothstep(-.4, 1.1, w.x));
  c += core * vec3(.07, .045, .026);
  // round stars on a grid that winds with the arms and closes on itself, so they get smaller toward both ends
  const vec2 T = vec2(9., 24.);
  vec2 g = vec2(w.x * T.y + w.y * T.x, w.y * T.y - w.x * T.x) / (2. * PI);
  float h, s, px = uDot * length(a - b) / (length(a) * length(b)) * length(T) / (2. * PI), clear = smoothstep(.55, .12, px); vec3 st = vec3(0.);
  vec2 g1 = g - T * floor(g.y / T.y); s = dots(g1, .2 + .3 * cloud, max(.05, px * .9), h); st += s * tint(h);
  g1 = g * 3.; g1 -= 3. * T * floor(g1.y / T.y / 3.); s = dots(g1 + 60., .1 + .3 * cloud, max(.07, px * 3. * .62), h); st += s * tint(h) * .6 * smoothstep(.45, .1, px * 3. * .5);
  return c + st * .6 * clear * smoothstep(.12, .6, length(p - uFlower));
}
` },
};
export const fragment = (id) => COMMON + PICTURES[id].picture + MAIN;
