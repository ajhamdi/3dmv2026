/*
 * 3DMV home page background scene, in plain WebGL (no libraries).
 * A point cloud "object" observed by a ring of camera frustums, with rays linking
 * each view to the surface it sees. The cloud morphs between shapes on the GPU as
 * the visitor scrolls, can be dragged to orbit, and a click in the hero cycles shapes.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('scene');
  if (!canvas) return;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var small = window.innerWidth < 820;
  var dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75);

  var gl = canvas.getContext('webgl', {
    antialias: dpr < 1.5, alpha: true, depth: false, stencil: false,
    powerPreference: 'high-performance'
  });
  if (!gl) { canvas.style.display = 'none'; return; }

  /* ---------------- Small math helpers ---------------- */
  var PI = Math.PI;
  function rand(a, b) { return a + Math.random() * (b - a); }
  function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function randDir() { return norm([gauss(), gauss(), gauss()]); }

  function mat() { var m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
  var tmpM = new Float32Array(16);
  function mul(o, a, b) { // o = a * b (column major); o may alias a or b
    for (var c = 0; c < 4; c++) {
      var b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      for (var r = 0; r < 4; r++) tmpM[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
    }
    o.set(tmpM);
    return o;
  }
  function perspective(o, fovy, asp, n, f) {
    var t = 1 / Math.tan(fovy / 2);
    o.fill(0);
    o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
    return o;
  }
  function viewLookAt(o, eye) { // camera at eye looking at the origin
    var z = norm(eye), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
    o[0] = x[0]; o[1] = y[0]; o[2] = z[0]; o[3] = 0;
    o[4] = x[1]; o[5] = y[1]; o[6] = z[1]; o[7] = 0;
    o[8] = x[2]; o[9] = y[2]; o[10] = z[2]; o[11] = 0;
    o[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
    o[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
    o[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
    o[15] = 1;
    return o;
  }
  function rotY(o, a) {
    var c = Math.cos(a), s = Math.sin(a);
    o.fill(0); o[0] = c; o[2] = -s; o[5] = 1; o[8] = s; o[10] = c; o[15] = 1;
    return o;
  }
  function rotX(o, a) {
    var c = Math.cos(a), s = Math.sin(a);
    o.fill(0); o[0] = 1; o[5] = c; o[6] = s; o[9] = -s; o[10] = c; o[15] = 1;
    return o;
  }
  function objLookAtOrigin(o, p) { // object at p whose +z faces the origin
    var z = norm([-p[0], -p[1], -p[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
    o[0] = x[0]; o[1] = x[1]; o[2] = x[2]; o[3] = 0;
    o[4] = y[0]; o[5] = y[1]; o[6] = y[2]; o[7] = 0;
    o[8] = z[0]; o[9] = z[1]; o[10] = z[2]; o[11] = 0;
    o[12] = p[0]; o[13] = p[1]; o[14] = p[2]; o[15] = 1;
    return o;
  }
  function hex(h) { return [parseInt(h.substr(1, 2), 16) / 255, parseInt(h.substr(3, 2), 16) / 255, parseInt(h.substr(5, 2), 16) / 255]; }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  var C1 = hex('#4ff0e6'), C2 = hex('#8b7bff'), C3 = hex('#ffb35c');
  function ramp(t) { return t < 0.5 ? mix3(C1, C2, t * 2) : mix3(C2, C3, (t - 0.5) * 2); }

  /* ---------------- Shapes (generated on demand) ---------------- */
  var N = small ? 2600 : 5000;

  function shapeSphere() {
    var out = new Float32Array(N * 3), golden = PI * (3 - Math.sqrt(5));
    for (var i = 0; i < N; i++) {
      var y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i, R = 1.75 + gauss() * 0.03;
      out[i * 3] = Math.cos(th) * r * R; out[i * 3 + 1] = y * R; out[i * 3 + 2] = Math.sin(th) * r * R;
    }
    return out;
  }
  function knot(t) { var r = Math.cos(3 * t) + 2; return [r * Math.cos(2 * t), r * Math.sin(2 * t), -Math.sin(3 * t)]; }
  function shapeKnot() {
    var out = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      var t = (i / N) * PI * 2, a = knot(t), b = knot(t + 0.001);
      var T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      var Nn = norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
      var B = norm(cross(T, Nn)); Nn = norm(cross(B, T));
      var ang = rand(0, PI * 2), c = Math.cos(ang) * 0.42, s = Math.sin(ang) * 0.42;
      for (var k = 0; k < 3; k++) out[i * 3 + k] = (a[k] + c * Nn[k] + s * B[k]) * 0.62;
    }
    return out;
  }
  function shapeRings() { // three interlocking rings, one per edition
    var out = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      var k = i % 3, R = 1.9 - k * 0.12, th = rand(0, PI * 2), ph = rand(0, PI * 2), tube = 0.12 + Math.random() * 0.04;
      var x = (R + tube * Math.cos(ph)) * Math.cos(th), y = tube * Math.sin(ph), z = (R + tube * Math.cos(ph)) * Math.sin(th), t;
      if (k === 1) { t = y; y = -z; z = t; }
      if (k === 2) { t = x; x = -y; y = t; var c = Math.SQRT1_2; t = x; x = c * x + c * z; z = -c * t + c * z; }
      out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z;
    }
    return out;
  }
  function shapeHelix() { // a rising double helix: topics evolving over time
    var out = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      var strand = i % 3, t = Math.random();
      if (strand === 2) {
        var q = Math.floor(t * 28) / 28, th2 = q * PI * 5, u = rand(-1, 1);
        out[i * 3] = Math.cos(th2) * 1.2 * u; out[i * 3 + 1] = (q - 0.5) * 4.6 + gauss() * 0.02; out[i * 3 + 2] = Math.sin(th2) * 1.2 * u;
      } else {
        var th = t * PI * 5 + (strand ? PI : 0), r = 1.2 + gauss() * 0.06;
        out[i * 3] = Math.cos(th) * r; out[i * 3 + 1] = (t - 0.5) * 4.6; out[i * 3 + 2] = Math.sin(th) * r;
      }
    }
    return out;
  }
  function shapeBand() { // a ring of panels, echoing the photo ring
    var out = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      var th = rand(0, PI * 2), local = (th / (PI * 2)) * 12 % 1, gap = local < 0.08 || local > 0.92;
      var y = rand(-0.75, 0.75), r = 2.1 + (gap ? 0.4 : 0) + gauss() * 0.02;
      out[i * 3] = Math.cos(th) * r; out[i * 3 + 1] = gap ? y * 0.2 : y; out[i * 3 + 2] = Math.sin(th) * r;
    }
    return out;
  }
  function shapeNetwork() { // clusters linked like a network of people
    var out = new Float32Array(N * 3), K = 11, centers = [], golden = PI * (3 - Math.sqrt(5));
    for (var k = 0; k < K; k++) {
      var y = 1 - (k / (K - 1)) * 2, r = Math.sqrt(1 - y * y);
      centers.push([Math.cos(golden * k) * r * 1.9, y * 1.9, Math.sin(golden * k) * r * 1.9]);
    }
    for (var i = 0; i < N; i++) {
      var c = centers[i % K], j;
      if (Math.random() < 0.72) {
        var d = randDir(), rr = 0.26 * Math.cbrt(Math.random());
        for (j = 0; j < 3; j++) out[i * 3 + j] = c[j] + d[j] * rr;
      } else {
        var e = centers[(i % K + 1 + (i % 4)) % K], t = Math.random();
        for (j = 0; j < 3; j++) out[i * 3 + j] = c[j] + (e[j] - c[j]) * t + gauss() * 0.015;
      }
    }
    return out;
  }
  var makers = [shapeSphere, shapeKnot, shapeRings, shapeHelix, shapeBand, shapeNetwork];
  var shapes = [];
  function getShape(i) { return shapes[i] || (shapes[i] = makers[i]()); }

  /* ---------------- GL programs ---------------- */
  function compile(vs, fs) {
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    var info = { p: p, a: {}, u: {} }, n, i;
    n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (i = 0; i < n; i++) { var a = gl.getActiveAttrib(p, i).name; info.a[a] = gl.getAttribLocation(p, a); }
    n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (i = 0; i < n; i++) { var u = gl.getActiveUniform(p, i).name; info.u[u] = gl.getUniformLocation(p, u); }
    return info;
  }

  var pointProg = compile(
    'attribute vec3 aFrom; attribute vec3 aTo; attribute vec3 aColor; attribute vec2 aSeed;' +
    'uniform mat4 uProj, uView, uModel; uniform float uMorph, uTime, uPR, uWobble, uTintAmt; uniform vec3 uTint;' +
    'varying vec3 vColor; varying float vAlpha;' +
    'void main() {' +
    '  float l = clamp((uMorph - aSeed.y) / 0.55, 0.0, 1.0); l = l * l * (3.0 - 2.0 * l);' +
    '  vec3 p = mix(aFrom, aTo, l);' +
    '  p += uWobble * vec3(sin(uTime * 1.3 + p.y * 3.7), cos(uTime * 1.1 + p.x * 3.3), sin(uTime * 0.9 + p.z * 3.9));' +
    '  vec4 mv = uView * uModel * vec4(p, 1.0);' +
    '  gl_Position = uProj * mv;' +
    '  gl_PointSize = aSeed.x * uPR * (26.0 / -mv.z);' +
    '  vColor = mix(aColor, uTint, uTintAmt);' +
    '  vAlpha = smoothstep(22.0, 4.0, -mv.z);' +
    '}',
    'precision mediump float; uniform float uFade; varying vec3 vColor; varying float vAlpha;' +
    'void main() {' +
    '  float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a;' +
    '  gl_FragColor = vec4(vColor * 1.15, a * vAlpha * uFade);' +
    '}');

  var lineProg = compile(
    'attribute vec3 aPos; attribute vec3 aColor;' +
    'uniform mat4 uProj, uView, uModel; varying vec3 vC; varying float vF;' +
    'void main() { vec4 mv = uView * uModel * vec4(aPos, 1.0); gl_Position = uProj * mv; vC = aColor; vF = smoothstep(34.0, 6.0, -mv.z); }',
    'precision mediump float; uniform float uAlpha; varying vec3 vC; varying float vF;' +
    'void main() { gl_FragColor = vec4(vC, uAlpha * vF); }');

  function buffer(data, usage) {
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
    return b;
  }
  function attr(prog, name, buf, size) {
    var loc = prog.a[name]; if (loc === undefined) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }
  function release(prog) { for (var n in prog.a) gl.disableVertexAttribArray(prog.a[n]); }
  function constAttr(prog, name, v) {
    var loc = prog.a[name]; if (loc === undefined) return;
    gl.disableVertexAttribArray(loc);
    gl.vertexAttrib3f(loc, v[0], v[1], v[2]);
  }

  /* ---------------- Point cloud ---------------- */
  var from = new Float32Array(N * 3), to = getShape(0);
  for (var i = 0; i < N; i++) { // start scattered, then assemble
    var d = randDir(), r = rand(6, 14);
    from[i * 3] = d[0] * r; from[i * 3 + 1] = d[1] * r; from[i * 3 + 2] = d[2] * r;
  }
  var colors = new Float32Array(N * 3), seeds = new Float32Array(N * 2);
  for (i = 0; i < N; i++) {
    var y = (to[i * 3 + 1] / 1.75 + 1) / 2, ang = (Math.atan2(to[i * 3 + 2], to[i * 3]) / PI + 1) / 2;
    var c = ramp(clamp(y * 0.75 + ang * 0.25, 0, 1));
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
    seeds[i * 2] = rand(0.6, 1.6) * (Math.random() < 0.03 ? 2.2 : 1);
    seeds[i * 2 + 1] = Math.random() * 0.45;
  }
  var bFrom = buffer(from, gl.DYNAMIC_DRAW), bTo = buffer(to, gl.DYNAMIC_DRAW);
  var bColor = buffer(colors), bSeed = buffer(seeds);

  // Dust: a sparse field of faint points far away.
  var DUST = small ? 300 : 600;
  var dustPos = new Float32Array(DUST * 3), dustCol = new Float32Array(DUST * 3), dustSeed = new Float32Array(DUST * 2);
  for (i = 0; i < DUST; i++) {
    d = randDir(); r = rand(8, 30);
    dustPos[i * 3] = d[0] * r; dustPos[i * 3 + 1] = d[1] * r; dustPos[i * 3 + 2] = d[2] * r;
    dustCol[i * 3] = 0.42; dustCol[i * 3 + 1] = 0.45; dustCol[i * 3 + 2] = 0.75;
    dustSeed[i * 2] = 0.9; dustSeed[i * 2 + 1] = 0;
  }
  var bDust = buffer(dustPos), bDustCol = buffer(dustCol), bDustSeed = buffer(dustSeed);

  var morphStart = 0, MORPH_DUR = 2.4, shapeIndex = 0, now = 0;
  function morphAt(t) { return clamp((t - morphStart) / MORPH_DUR, 0, 1); }
  function pointPos(idx, m, out) {
    var l = clamp((m - seeds[idx * 2 + 1]) / 0.55, 0, 1); l = l * l * (3 - 2 * l);
    var j = idx * 3;
    out[0] = from[j] + (to[j] - from[j]) * l;
    out[1] = from[j + 1] + (to[j + 1] - from[j + 1]) * l;
    out[2] = from[j + 2] + (to[j + 2] - from[j + 2]) * l;
    return out;
  }
  function setShape(n) {
    n = ((n % makers.length) + makers.length) % makers.length;
    if (n === shapeIndex) return;
    var m = morphAt(now), cur = new Float32Array(N * 3), p = [0, 0, 0];
    for (var k = 0; k < N; k++) { pointPos(k, m, p); cur[k * 3] = p[0]; cur[k * 3 + 1] = p[1]; cur[k * 3 + 2] = p[2]; }
    from = cur; to = getShape(n); shapeIndex = n; morphStart = now;
    gl.bindBuffer(gl.ARRAY_BUFFER, bFrom); gl.bufferSubData(gl.ARRAY_BUFFER, 0, from);
    gl.bindBuffer(gl.ARRAY_BUFFER, bTo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, to);
  }

  /* ---------------- Frustums, rays, grid ---------------- */
  var K = small ? 7 : 9;
  var fw = 0.34, fh = 0.23, fd = 0.6;
  var corners = [[-fw, -fh, fd], [fw, -fh, fd], [fw, fh, fd], [-fw, fh, fd]];
  var fl = [];
  corners.forEach(function (p) { fl.push(0, 0, 0, p[0], p[1], p[2]); });
  for (i = 0; i < 4; i++) fl.push.apply(fl, corners[i].concat(corners[(i + 1) % 4]));
  fl.push(-fw * 0.4, fh * 1.15, fd, 0, fh * 1.6, fd, 0, fh * 1.6, fd, fw * 0.4, fh * 1.15, fd, fw * 0.4, fh * 1.15, fd, -fw * 0.4, fh * 1.15, fd);
  var bFrustum = buffer(new Float32Array(fl)), frustumVerts = fl.length / 3;
  var bPlane = buffer(new Float32Array([-fw, -fh, fd, fw, -fh, fd, fw, fh, fd, -fw, -fh, fd, fw, fh, fd, -fw, fh, fd]));

  var frustums = [];
  for (var k = 0; k < K; k++) {
    var t = k / K, a = t * PI * 2;
    frustums.push({ ang: a, baseY: Math.sin(a * 2 + 0.6) * 1.1, col: ramp(t), phase: Math.random() * 6.28, local: mat(), pos: [0, 0, 0] });
  }

  var RAYS_PER = 4, R_TOTAL = K * RAYS_PER;
  var rayPos = new Float32Array(R_TOTAL * 6), rayCol = new Float32Array(R_TOTAL * 6);
  var rayTarget = new Int32Array(R_TOTAL), rayLife = new Float32Array(R_TOTAL);
  for (i = 0; i < R_TOTAL; i++) { rayTarget[i] = Math.floor(Math.random() * N); rayLife[i] = Math.random(); }
  var bRayPos = buffer(rayPos, gl.DYNAMIC_DRAW), bRayCol = buffer(rayCol, gl.DYNAMIC_DRAW);

  var grid = [];
  for (i = -30; i <= 30; i++) {
    var g = i * (40 / 60);
    grid.push(-20, -3.2, g, 20, -3.2, g, g, -3.2, -20, g, -3.2, 20);
  }
  var bGrid = buffer(new Float32Array(grid)), gridVerts = grid.length / 3;

  /* ---------------- Interaction ---------------- */
  var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  var autoYaw = reduceMotion ? 0.0004 : 0.0016, yaw = 0, yawVel = autoYaw, pitch = 0;
  var dragging = false, dragMoved = 0, lastX = 0, lastY = 0;

  window.addEventListener('pointermove', function (e) {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    if (!dragging) return;
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    dragMoved += Math.abs(dx) + Math.abs(dy);
    yawVel = dx * 0.005; yaw += yawVel;
    pitch = clamp(pitch + dy * 0.004, -0.7, 0.7);
    wake();
  }, { passive: true });
  canvas.addEventListener('pointerdown', function (e) {
    dragging = true; dragMoved = 0; lastX = e.clientX; lastY = e.clientY;
    canvas.style.cursor = 'grabbing';
  });
  window.addEventListener('pointerup', function () {
    if (dragging && dragMoved < 6 && window.scrollY < window.innerHeight * 0.6) setShape(shapeIndex + 1);
    dragging = false;
    canvas.style.cursor = 'grab';
  });
  canvas.style.cursor = 'grab';

  var tint = [1, 1, 1], tintAmt = 0, tintTarget = 0;
  var tintFor = { '2023': C1, '2024': C2, '2026': C3 };
  window.addEventListener('3dmv:edition', function (e) {
    if (e.detail && tintFor[e.detail]) { tint = tintFor[e.detail]; tintTarget = 0.55; } else { tintTarget = 0; }
  });

  /* ---------------- Scroll ---------------- */
  var sections = Array.prototype.slice.call(document.querySelectorAll('[data-shape]'));
  var scrollP = 0, heroP = 0;
  function onScroll() {
    var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollP = window.scrollY / max;
    heroP = Math.min(1, window.scrollY / window.innerHeight);
    var mid = window.innerHeight * 0.5;
    for (var s = 0; s < sections.length; s++) {
      var rc = sections[s].getBoundingClientRect();
      if (rc.top <= mid && rc.bottom > mid) { setShape(+sections[s].dataset.shape); break; }
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ---------------- Resize ---------------- */
  var W = 0, H = 0;
  var IDENT = mat(), proj = mat(), view = mat(), world = mat(), cloudM = mat(), rigM = mat(), m1 = mat(), m2 = mat();
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    perspective(proj, 42 * PI / 180, W / H, 0.1, 100);
  }
  window.addEventListener('resize', function () { small = window.innerWidth < 820; resize(); });
  resize();

  function heroAnchor() {
    if (small) return [0, 1.7, 0.62];
    return [Math.min(3.9, 1.65 * W / H), 0.15, 0.82];
  }

  /* ---------------- Render loop ---------------- */
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
  gl.clearColor(0, 0, 0, 0);

  var layout = [0, 0], last = performance.now(), running = true, rafId = 0;
  var slowFrames = 0, frames = 0, vA = [0, 0, 0], vB = [0, 0, 0];

  function wake() { if (!rafId && running) { last = performance.now(); rafId = requestAnimationFrame(frame); } }
  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    if (running) wake();
  });
  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('pointermove', wake, { passive: true });

  function frame(ms) {
    rafId = 0;
    if (!running) return;
    var dt = Math.min((ms - last) / 1000, 0.05); last = ms;
    now += dt;
    var step = dt * 60;

    // Drop resolution on slow devices.
    frames++;
    if (dt > 0.024) slowFrames++;
    if (frames === 90) {
      if (slowFrames > 45 && dpr > 1) { dpr = 1; resize(); }
      frames = 0; slowFrames = 0;
    }

    if (!dragging) {
      yawVel += (autoYaw - yawVel) * 0.03 * step;
      yaw += yawVel * step;
      pitch *= 1 - 0.02 * step;
    }
    mouse.x += (mouse.tx - mouse.x) * 0.05 * step;
    mouse.y += (mouse.ty - mouse.y) * 0.05 * step;
    var cloudYaw = yaw * 0.6 + now * 0.05, rigYaw = -now * 0.06;

    var an = heroAnchor(), e = heroP * heroP * (3 - 2 * heroP);
    layout[0] += (an[0] * (1 - e) - layout[0]) * 0.08 * step;
    layout[1] += (an[1] * (1 - e) - layout[1]) * 0.08 * step;
    var sc = an[2] + (1.12 - an[2]) * e;

    // world = T * Rx * Ry * S
    rotX(world, pitch + mouse.y * 0.12 + 0.12);
    mul(world, world, rotY(m1, yaw + mouse.x * 0.25));
    world[0] *= sc; world[1] *= sc; world[2] *= sc;
    world[4] *= sc; world[5] *= sc; world[6] *= sc;
    world[8] *= sc; world[9] *= sc; world[10] *= sc;
    world[12] = layout[0]; world[13] = layout[1]; world[14] = 0;
    mul(cloudM, world, rotY(m1, cloudYaw));
    mul(rigM, world, rotY(m2, rigYaw));

    var orbit = scrollP * PI * 0.9;
    viewLookAt(view, [Math.sin(orbit) * 10, 0.8 + Math.sin(scrollP * PI) * 2.4, Math.cos(orbit) * 10]);

    var fade = 1 - 0.4 * e, fadeLines = 1 - 0.68 * e;
    tintAmt += (tintTarget - tintAmt) * 0.08 * step;
    var morph = morphAt(now);

    gl.clear(gl.COLOR_BUFFER_BIT);

    /* lines: grid, frustums, rays */
    gl.useProgram(lineProg.p);
    gl.uniformMatrix4fv(lineProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(lineProg.u.uView, false, view);

    gl.uniformMatrix4fv(lineProg.u.uModel, false, IDENT);
    gl.uniform1f(lineProg.u.uAlpha, 0.35 * fade);
    attr(lineProg, 'aPos', bGrid, 3);
    constAttr(lineProg, 'aColor', [0.11, 0.12, 0.22]);
    gl.drawArrays(gl.LINES, 0, gridVerts);

    var cr = Math.cos(rigYaw), sr = Math.sin(rigYaw);
    for (k = 0; k < K; k++) {
      var f = frustums[k];
      f.pos[0] = Math.cos(f.ang) * 4.3;
      f.pos[1] = f.baseY + Math.sin(now * 0.8 + f.phase) * 0.12;
      f.pos[2] = Math.sin(f.ang) * 4.3;
      objLookAtOrigin(f.local, f.pos);
      gl.uniformMatrix4fv(lineProg.u.uModel, false, mul(m1, rigM, f.local));
      constAttr(lineProg, 'aColor', f.col);
      gl.uniform1f(lineProg.u.uAlpha, 0.85 * fadeLines);
      attr(lineProg, 'aPos', bFrustum, 3);
      gl.drawArrays(gl.LINES, 0, frustumVerts);
      gl.uniform1f(lineProg.u.uAlpha, (0.08 + 0.08 * (0.5 + 0.5 * Math.sin(now * 2.2 + f.phase))) * fadeLines);
      attr(lineProg, 'aPos', bPlane, 3);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Rays from each camera centre to points on the morphing surface (in world space).
    var cc = Math.cos(cloudYaw), scy = Math.sin(cloudYaw);
    for (i = 0; i < R_TOTAL; i++) {
      rayLife[i] += dt * 0.6;
      if (rayLife[i] > 1) { rayLife[i] = 0; rayTarget[i] = Math.floor(Math.random() * N); }
      f = frustums[Math.floor(i / RAYS_PER)];
      vA[0] = cr * f.pos[0] + sr * f.pos[2]; vA[1] = f.pos[1]; vA[2] = -sr * f.pos[0] + cr * f.pos[2];
      pointPos(rayTarget[i], morph, vB);
      var bx = cc * vB[0] + scy * vB[2], bz = -scy * vB[0] + cc * vB[2];
      var j = i * 6;
      rayPos[j] = vA[0]; rayPos[j + 1] = vA[1]; rayPos[j + 2] = vA[2];
      rayPos[j + 3] = bx; rayPos[j + 4] = vB[1]; rayPos[j + 5] = bz;
      var life = Math.sin(rayLife[i] * PI), ia = 0.45 * life * fadeLines, ib = 0.08 * life * fadeLines;
      rayCol[j] = f.col[0] * ia; rayCol[j + 1] = f.col[1] * ia; rayCol[j + 2] = f.col[2] * ia;
      rayCol[j + 3] = f.col[0] * ib + ib; rayCol[j + 4] = f.col[1] * ib + ib; rayCol[j + 5] = f.col[2] * ib + ib;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, bRayPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rayPos);
    gl.bindBuffer(gl.ARRAY_BUFFER, bRayCol); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rayCol);
    gl.uniformMatrix4fv(lineProg.u.uModel, false, world);
    gl.uniform1f(lineProg.u.uAlpha, 1);
    attr(lineProg, 'aPos', bRayPos, 3);
    attr(lineProg, 'aColor', bRayCol, 3);
    gl.drawArrays(gl.LINES, 0, R_TOTAL * 2);
    release(lineProg);

    /* points: dust, then the cloud */
    gl.useProgram(pointProg.p);
    gl.uniformMatrix4fv(pointProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(pointProg.u.uView, false, view);
    gl.uniform1f(pointProg.u.uPR, dpr);
    gl.uniform1f(pointProg.u.uTime, reduceMotion ? 0 : now);
    gl.uniform3fv(pointProg.u.uTint, tint);

    gl.uniformMatrix4fv(pointProg.u.uModel, false, rotY(m1, now * 0.01));
    gl.uniform1f(pointProg.u.uMorph, 1);
    gl.uniform1f(pointProg.u.uWobble, 0);
    gl.uniform1f(pointProg.u.uTintAmt, 0);
    gl.uniform1f(pointProg.u.uFade, 0.8);
    attr(pointProg, 'aFrom', bDust, 3); attr(pointProg, 'aTo', bDust, 3);
    attr(pointProg, 'aColor', bDustCol, 3); attr(pointProg, 'aSeed', bDustSeed, 2);
    gl.drawArrays(gl.POINTS, 0, DUST);

    gl.uniformMatrix4fv(pointProg.u.uModel, false, cloudM);
    gl.uniform1f(pointProg.u.uMorph, morph);
    gl.uniform1f(pointProg.u.uWobble, 0.035);
    gl.uniform1f(pointProg.u.uTintAmt, tintAmt);
    gl.uniform1f(pointProg.u.uFade, fade);
    attr(pointProg, 'aFrom', bFrom, 3); attr(pointProg, 'aTo', bTo, 3);
    attr(pointProg, 'aColor', bColor, 3); attr(pointProg, 'aSeed', bSeed, 2);
    gl.drawArrays(gl.POINTS, 0, N);
    release(pointProg);

    rafId = requestAnimationFrame(frame);
  }

  canvas.addEventListener('webglcontextlost', function (ev) { ev.preventDefault(); running = false; canvas.style.display = 'none'; });

  onScroll();
  wake();
})();
