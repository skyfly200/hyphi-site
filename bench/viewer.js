// Small WebGL viewer: flat shading, drag to turn, wheel or pinch to zoom, optional cut through y = 0. License: MIT
export function viewer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec3 p,n;uniform mat3 R;uniform vec3 c;uniform vec2 s;uniform float d;varying vec3 vn,vp;void main(){vec3 q=R*(p-c);vn=R*n;vp=p;gl_Position=vec4(q.x*s.x,q.y*s.y,-q.z*d,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float;uniform vec3 col;uniform float cut,film;varying vec3 vn,vp;void main(){if(cut>.5&&vp.y<0.)discard;vec3 n=normalize(vn);if(!gl_FrontFacing)n=-n;float l=.42+.5*max(0.,dot(n,normalize(vec3(-.4,.5,.75))))+.14*max(0.,dot(n,normalize(vec3(.7,-.2,.4))));vec3 k=col*l;if(!gl_FrontFacing&&cut>.5)k=col*.55;if(film>0.&&vp.z<film+.001)k*=.62;gl_FragColor=vec4(k,1.);}'));
  gl.linkProgram(pr); gl.useProgram(pr);
  const U = Object.fromEntries(['R', 'c', 's', 'd', 'col', 'cut', 'film'].map(k => [k, gl.getUniformLocation(pr, k)]));
  const loc = ['p', 'n'].map(k => gl.getAttribLocation(pr, k));
  let items = [], centre = [0, 0, 0], radius = 20, yaw = 0, pitch = 1, zoom = 1, cut = false, film = 0;
  function set(meshes, opts = {}) {
    items.forEach(i => gl.deleteBuffer(i.buf));
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    items = meshes.map(({ mesh: { v, t }, colour }) => {
      const a = new Float32Array(t.length * 6);
      for (let i = 0; i < t.length; i += 3) {
        const P = [0, 1, 2].map(k => [v[t[i + k] * 3], v[t[i + k] * 3 + 1], v[t[i + k] * 3 + 2]]);
        const e = P[1].map((x, k) => x - P[0][k]), f = P[2].map((x, k) => x - P[0][k]);
        const nr = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], L = Math.hypot(...nr) || 1;
        P.forEach((p, k) => { a.set([...p, ...nr.map(x => x / L)], (i + k) * 6); p.forEach((x, d) => { lo[d] = Math.min(lo[d], x); hi[d] = Math.max(hi[d], x); }); });
      }
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
      return { buf, n: t.length, colour };
    });
    centre = lo.map((x, k) => (x + hi[k]) / 2); radius = Math.max(1, Math.hypot(...hi.map((x, k) => x - lo[k])) / 2);
    cut = !!opts.cut; film = opts.film || 0;
    draw();
  }
  function look(y, p) { yaw = y; pitch = p; zoom = 1; draw(); }
  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    // pitch 0 looks straight down; pitch pi/2 looks from the front
    gl.uniformMatrix3fv(U.R, false, [cy, sy * cp, -sy * sp, -sy, cy * cp, -cy * sp, 0, sp, cp]);
    const k = zoom / radius * 0.95, m = Math.min(w, h);
    gl.uniform3fv(U.c, centre); gl.uniform2f(U.s, k * m / w, k * m / h); gl.uniform1f(U.d, 0.5 / radius);
    gl.uniform1f(U.cut, cut ? 1 : 0); gl.uniform1f(U.film, film);
    for (const it of items) {
      gl.bindBuffer(gl.ARRAY_BUFFER, it.buf);
      loc.forEach((l, i) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 24, i * 12); });
      gl.uniform3fv(U.col, it.colour); gl.drawArrays(gl.TRIANGLES, 0, it.n);
    }
  }
  const pts = new Map(); let pinch = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  canvas.addEventListener('pointermove', e => {
    const was = pts.get(e.pointerId); if (!was) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { yaw += (e.clientX - was[0]) * 0.01; pitch = Math.min(Math.PI, Math.max(0, pitch - (e.clientY - was[1]) * 0.01)); }
    else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom = Math.min(12, Math.max(0.4, zoom * d / pinch)); pinch = d; }
    draw();
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { pts.delete(e.pointerId); pinch = 0; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.min(12, Math.max(0.4, zoom * Math.exp(-e.deltaY * 0.0015))); draw(); }, { passive: false });
  new ResizeObserver(draw).observe(canvas);
  return { set, look, draw };
}
