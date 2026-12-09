/*
 * 3DMV home page background scene (Three.js).
 * A point cloud "object" observed by a ring of camera frustums, with rays linking
 * each view to the surface it sees. The cloud morphs between shapes as the visitor
 * scrolls through sections, can be dragged to orbit, and clicking it in the hero
 * cycles to the next shape.
 */
import * as THREE from 'three';

const canvas = document.getElementById('scene');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSmall = () => window.innerWidth < 820;

function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    canvas.style.display = 'none';
    return;
  }
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x070912, 0.045);
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0.8, 10);

  const world = new THREE.Group();
  scene.add(world);

  const C1 = new THREE.Color('#4ff0e6');
  const C2 = new THREE.Color('#8b7bff');
  const C3 = new THREE.Color('#ffb35c');

  /* ---------------- Shapes ---------------- */
  const N = isSmall() ? 3800 : 7200;
  const rand = (a, b) => a + Math.random() * (b - a);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

  function shapeSphere() {
    const out = new Float32Array(N * 3);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      const R = 1.75 + gauss() * 0.03;
      out[i * 3] = Math.cos(th) * r * R;
      out[i * 3 + 1] = y * R;
      out[i * 3 + 2] = Math.sin(th) * r * R;
    }
    return out;
  }

  function knotPoint(t, p, q, out) {
    const r = Math.cos(q * t) + 2;
    out.set(r * Math.cos(p * t), r * Math.sin(p * t), -Math.sin(q * t));
    return out;
  }
  function shapeKnot() {
    const out = new Float32Array(N * 3);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const T = new THREE.Vector3(), Nn = new THREE.Vector3(), B = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      knotPoint(t, 2, 3, a);
      knotPoint(t + 0.001, 2, 3, b);
      T.subVectors(b, a).normalize();
      Nn.addVectors(b, a).normalize();
      B.crossVectors(T, Nn).normalize();
      Nn.crossVectors(B, T).normalize();
      const ang = rand(0, Math.PI * 2);
      const tube = 0.42;
      const s = 0.62;
      out[i * 3] = (a.x + tube * (Math.cos(ang) * Nn.x + Math.sin(ang) * B.x)) * s;
      out[i * 3 + 1] = (a.y + tube * (Math.cos(ang) * Nn.y + Math.sin(ang) * B.y)) * s;
      out[i * 3 + 2] = (a.z + tube * (Math.cos(ang) * Nn.z + Math.sin(ang) * B.z)) * s;
    }
    return out;
  }

  // Three nested, interlocking rings: one per edition.
  function shapeRings() {
    const out = new Float32Array(N * 3);
    const v = new THREE.Vector3();
    const tilts = [
      new THREE.Euler(0, 0, 0),
      new THREE.Euler(Math.PI / 2, 0, 0),
      new THREE.Euler(0, Math.PI / 2, Math.PI / 4),
    ];
    for (let i = 0; i < N; i++) {
      const k = i % 3;
      const R = 1.9 - k * 0.12;
      const th = rand(0, Math.PI * 2);
      const ph = rand(0, Math.PI * 2);
      const tube = 0.12 + Math.random() * 0.04;
      v.set((R + tube * Math.cos(ph)) * Math.cos(th), tube * Math.sin(ph), (R + tube * Math.cos(ph)) * Math.sin(th));
      v.applyEuler(tilts[k]);
      out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
    }
    return out;
  }

  // A rising double helix: the topics evolving over time.
  function shapeHelix() {
    const out = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const strand = i % 3;
      const t = Math.random();
      const y = (t - 0.5) * 4.6;
      const th = t * Math.PI * 5 + (strand === 1 ? Math.PI : 0);
      if (strand === 2) {
        // rungs between the two strands
        const u = rand(-1, 1);
        const th2 = Math.floor(t * 28) / 28 * Math.PI * 5;
        const yy = (Math.floor(t * 28) / 28 - 0.5) * 4.6;
        out[i * 3] = Math.cos(th2) * 1.2 * u;
        out[i * 3 + 1] = yy + gauss() * 0.02;
        out[i * 3 + 2] = Math.sin(th2) * 1.2 * u;
      } else {
        const r = 1.2 + gauss() * 0.06;
        out[i * 3] = Math.cos(th) * r;
        out[i * 3 + 1] = y;
        out[i * 3 + 2] = Math.sin(th) * r;
      }
    }
    return out;
  }

  // A cylinder band, echoing the photo ring.
  function shapeBand() {
    const out = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const th = rand(0, Math.PI * 2);
      const panel = Math.floor((th / (Math.PI * 2)) * 12);
      const local = (th / (Math.PI * 2)) * 12 - panel;
      const gap = local < 0.08 || local > 0.92;
      const y = rand(-0.75, 0.75);
      const r = 2.1 + (gap ? 0.4 : 0) + gauss() * 0.02;
      out[i * 3] = Math.cos(th) * r;
      out[i * 3 + 1] = gap ? y * 0.2 : y;
      out[i * 3 + 2] = Math.sin(th) * r;
    }
    return out;
  }

  // Clusters on a sphere, linked like a network of people.
  function shapeNetwork() {
    const out = new Float32Array(N * 3);
    const K = 11;
    const centers = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let k = 0; k < K; k++) {
      const y = 1 - (k / (K - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      centers.push(new THREE.Vector3(Math.cos(golden * k) * r, y, Math.sin(golden * k) * r).multiplyScalar(1.9));
    }
    for (let i = 0; i < N; i++) {
      const k = i % K;
      const c = centers[k];
      if (Math.random() < 0.72) {
        const rr = 0.26 * Math.cbrt(Math.random());
        const v = new THREE.Vector3(gauss(), gauss(), gauss()).normalize().multiplyScalar(rr);
        out[i * 3] = c.x + v.x; out[i * 3 + 1] = c.y + v.y; out[i * 3 + 2] = c.z + v.z;
      } else {
        const d = centers[(k + 1 + (i % 4)) % K];
        const t = Math.random();
        out[i * 3] = c.x + (d.x - c.x) * t + gauss() * 0.015;
        out[i * 3 + 1] = c.y + (d.y - c.y) * t + gauss() * 0.015;
        out[i * 3 + 2] = c.z + (d.z - c.z) * t + gauss() * 0.015;
      }
    }
    return out;
  }

  const shapes = [shapeSphere(), shapeKnot(), shapeRings(), shapeHelix(), shapeBand(), shapeNetwork()];

  /* ---------------- Point cloud ---------------- */
  const positions = new Float32Array(N * 3);
  // Start scattered, then assemble into the first shape.
  for (let i = 0; i < N; i++) {
    const v = new THREE.Vector3(gauss(), gauss(), gauss()).normalize().multiplyScalar(rand(6, 14));
    positions[i * 3] = v.x; positions[i * 3 + 1] = v.y; positions[i * 3 + 2] = v.z;
  }
  const colors = new Float32Array(N * 3);
  const sizes = new Float32Array(N);
  const speeds = new Float32Array(N);
  const tmpC = new THREE.Color();
  const base = shapes[0];
  for (let i = 0; i < N; i++) {
    const y = (base[i * 3 + 1] / 1.75 + 1) / 2; // 0..1
    const ang = (Math.atan2(base[i * 3 + 2], base[i * 3]) / Math.PI + 1) / 2;
    const t = THREE.MathUtils.clamp(y * 0.75 + ang * 0.25, 0, 1);
    if (t < 0.5) tmpC.copy(C1).lerp(C2, t * 2); else tmpC.copy(C2).lerp(C3, (t - 0.5) * 2);
    colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
    sizes[i] = rand(0.6, 1.6) * (Math.random() < 0.03 ? 2.2 : 1);
    speeds[i] = rand(0.025, 0.075);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const pointsMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uTint: { value: new THREE.Color('#ffffff') },
      uTintAmt: { value: 0 },
      uFade: { value: 1 },
    },
    vertexShader: /* glsl */`
      attribute float aSize;
      attribute vec3 color;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uTint;
      uniform float uTintAmt;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p += 0.035 * vec3(
          sin(uTime * 1.3 + position.y * 3.7),
          cos(uTime * 1.1 + position.x * 3.3),
          sin(uTime * 0.9 + position.z * 3.9));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio * (26.0 / -mv.z);
        vColor = mix(color, uTint, uTintAmt);
        vAlpha = smoothstep(22.0, 4.0, -mv.z);
      }`,
    fragmentShader: /* glsl */`
      uniform float uFade;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        a *= a;
        gl_FragColor = vec4(vColor * 1.15, a * vAlpha * uFade);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cloud = new THREE.Points(geo, pointsMat);
  world.add(cloud);

  /* ---------------- Camera frustums ---------------- */
  const rig = new THREE.Group();
  world.add(rig);
  const K = isSmall() ? 7 : 9;
  const frustums = [];
  const frustumGeo = (() => {
    const w = 0.34, h = 0.23, d = 0.6;
    const c = [[-w, -h, d], [w, -h, d], [w, h, d], [-w, h, d]];
    const v = [];
    c.forEach((p) => v.push(0, 0, 0, ...p));
    for (let i = 0; i < 4; i++) v.push(...c[i], ...c[(i + 1) % 4]);
    // "up" marker triangle
    v.push(-w * 0.4, h * 1.15, d, 0, h * 1.6, d, 0, h * 1.6, d, w * 0.4, h * 1.15, d, w * 0.4, h * 1.15, d, -w * 0.4, h * 1.15, d);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    return g;
  })();
  const planeGeo = new THREE.PlaneGeometry(0.68, 0.46);

  for (let k = 0; k < K; k++) {
    const t = k / K;
    const col = new THREE.Color();
    if (t < 0.5) col.copy(C1).lerp(C2, t * 2); else col.copy(C2).lerp(C3, (t - 0.5) * 2);
    const g = new THREE.Group();
    const lineMat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const lines = new THREE.LineSegments(frustumGeo, lineMat);
    const planeMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const plane = new THREE.Mesh(planeGeo, planeMat);
    plane.position.z = 0.6;
    g.add(lines, plane);
    const ang = t * Math.PI * 2;
    const R = 4.3;
    g.position.set(Math.cos(ang) * R, Math.sin(ang * 2 + 0.6) * 1.1, Math.sin(ang) * R);
    g.lookAt(0, 0, 0);
    g.userData = { ang, baseY: g.position.y, col, planeMat, lineMat, phase: Math.random() * 6.28 };
    rig.add(g);
    frustums.push(g);
  }

  /* ---------------- Rays ---------------- */
  const RAYS_PER = 4;
  const R_TOTAL = K * RAYS_PER;
  const rayPos = new Float32Array(R_TOTAL * 6);
  const rayCol = new Float32Array(R_TOTAL * 6);
  const rayTargets = new Int32Array(R_TOTAL);
  const rayLife = new Float32Array(R_TOTAL);
  for (let r = 0; r < R_TOTAL; r++) {
    rayTargets[r] = Math.floor(Math.random() * N);
    rayLife[r] = Math.random();
  }
  const rayGeo = new THREE.BufferGeometry();
  rayGeo.setAttribute('position', new THREE.BufferAttribute(rayPos, 3).setUsage(THREE.DynamicDrawUsage));
  rayGeo.setAttribute('color', new THREE.BufferAttribute(rayCol, 3).setUsage(THREE.DynamicDrawUsage));
  const rayMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const rays = new THREE.LineSegments(rayGeo, rayMat);
  rays.frustumCulled = false;
  world.add(rays);

  /* ---------------- Floor grid and dust ---------------- */
  const grid = new THREE.GridHelper(40, 60, 0x3a3f66, 0x1b1f38);
  grid.position.y = -3.2;
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  grid.material.depthWrite = false;
  scene.add(grid);

  const DUST = 700;
  const dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    const v = new THREE.Vector3(gauss(), gauss(), gauss()).normalize().multiplyScalar(rand(8, 30));
    dustPos[i * 3] = v.x; dustPos[i * 3 + 1] = v.y; dustPos[i * 3 + 2] = v.z;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x9aa3ff, size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  /* ---------------- Interaction state ---------------- */
  let shapeIndex = 0;
  let target = shapes[0];
  function setShape(i) {
    i = ((i % shapes.length) + shapes.length) % shapes.length;
    if (i === shapeIndex) return;
    shapeIndex = i;
    target = shapes[i];
  }

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let yaw = 0, yawVel = reduceMotion ? 0.0004 : 0.0016, pitch = 0;
  const autoYaw = yawVel;
  let dragging = false, dragMoved = 0, lastX = 0, lastY = 0;

  window.addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      yawVel = dx * 0.005;
      yaw += yawVel;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, -0.7, 0.7);
    }
  }, { passive: true });

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragMoved = 0;
    lastX = e.clientX; lastY = e.clientY;
    canvas.style.cursor = 'grabbing';
  });
  window.addEventListener('pointerup', () => {
    if (dragging && dragMoved < 6 && window.scrollY < window.innerHeight * 0.6) {
      setShape(shapeIndex + 1); // click in the hero: next shape
    }
    dragging = false;
    canvas.style.cursor = 'grab';
  });
  canvas.style.cursor = 'grab';

  // Edition hover tints the cloud with that edition's colour.
  const tintFor = { '2023': C1, '2024': C2, '2026': C3 };
  let tintTarget = 0;
  window.addEventListener('3dmv:edition', (e) => {
    if (e.detail && tintFor[e.detail]) {
      pointsMat.uniforms.uTint.value.copy(tintFor[e.detail]);
      tintTarget = 0.55;
    } else {
      tintTarget = 0;
    }
  });

  /* ---------------- Scroll ---------------- */
  const sections = Array.from(document.querySelectorAll('[data-shape]'));
  let scrollP = 0, heroP = 0;
  function onScroll() {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollP = window.scrollY / max;
    heroP = Math.min(1, window.scrollY / window.innerHeight);
    const mid = window.innerHeight * 0.5;
    for (const s of sections) {
      const r = s.getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) { setShape(+s.dataset.shape); break; }
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------------- Layout ---------------- */
  const layout = { x: 0, y: 0 };
  function heroAnchor() {
    if (isSmall()) return { x: 0, y: 1.7, s: 0.62 };
    const aspect = window.innerWidth / window.innerHeight;
    return { x: Math.min(3.9, 1.65 * aspect), y: 0.15, s: 0.82 };
  }
  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  window.addEventListener('resize', onResize);

  /* ---------------- Animate ---------------- */
  const clock = new THREE.Clock();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), center = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  let running = true;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); requestAnimationFrame(frame); }
  });

  function frame() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const step = dt * 60;

    // Morph the cloud toward its target shape.
    const pos = geo.attributes.position.array;
    for (let i = 0; i < N; i++) {
      const k = Math.min(1, speeds[i] * step);
      const j = i * 3;
      pos[j] += (target[j] - pos[j]) * k;
      pos[j + 1] += (target[j + 1] - pos[j + 1]) * k;
      pos[j + 2] += (target[j + 2] - pos[j + 2]) * k;
    }
    geo.attributes.position.needsUpdate = true;

    // Rotation: auto spin, drag inertia, mouse parallax.
    if (!dragging) {
      yawVel += (autoYaw - yawVel) * 0.03 * step;
      yaw += yawVel * step;
      pitch *= 1 - 0.02 * step;
    }
    mouse.x += (mouse.tx - mouse.x) * 0.05 * step;
    mouse.y += (mouse.ty - mouse.y) * 0.05 * step;
    cloud.rotation.y = yaw * 0.6 + t * 0.05;
    world.rotation.y = yaw + mouse.x * 0.25;
    world.rotation.x = pitch + mouse.y * 0.12 + 0.12;
    rig.rotation.y = -t * 0.06;

    // Position: hero anchor on the side, centred behind content further down.
    const a = heroAnchor();
    const ease = heroP * heroP * (3 - 2 * heroP);
    const tx = THREE.MathUtils.lerp(a.x, 0, ease);
    const ty = THREE.MathUtils.lerp(a.y, 0, ease);
    layout.x += (tx - layout.x) * 0.08 * step;
    layout.y += (ty - layout.y) * 0.08 * step;
    world.position.set(layout.x, layout.y, 0);
    const sc = THREE.MathUtils.lerp(a.s, 1.12, ease);
    world.scale.setScalar(sc);

    // Camera drifts around as you scroll the page.
    const orbit = scrollP * Math.PI * 0.9;
    camera.position.x = Math.sin(orbit) * 10;
    camera.position.z = Math.cos(orbit) * 10;
    camera.position.y = 0.8 + Math.sin(scrollP * Math.PI) * 2.4;
    camera.lookAt(0, 0, 0);

    // Fade the scene a bit once the content takes over.
    const fade = THREE.MathUtils.lerp(1, 0.6, ease);
    const fadeLines = THREE.MathUtils.lerp(1, 0.32, ease);
    pointsMat.uniforms.uFade.value = fade;
    pointsMat.uniforms.uTime.value = reduceMotion ? 0 : t;
    pointsMat.uniforms.uTintAmt.value += (tintTarget - pointsMat.uniforms.uTintAmt.value) * 0.08 * step;

    // Frustums bob and their view planes flicker as if capturing.
    world.updateMatrixWorld(true);
    cloud.getWorldPosition(center);
    frustums.forEach((f) => {
      const u = f.userData;
      f.position.y = u.baseY + Math.sin(t * 0.8 + u.phase) * 0.12;
      f.lookAt(center);
      u.planeMat.opacity = (0.08 + 0.08 * (0.5 + 0.5 * Math.sin(t * 2.2 + u.phase))) * fadeLines;
      u.lineMat.opacity = 0.85 * fadeLines;
    });

    // Rays from each camera centre to points on the surface.
    world.updateMatrixWorld(true);
    inv.copy(world.matrixWorld).invert();
    for (let r = 0; r < R_TOTAL; r++) {
      rayLife[r] += dt * 0.6;
      if (rayLife[r] > 1) { rayLife[r] = 0; rayTargets[r] = Math.floor(Math.random() * N); }
      const f = frustums[Math.floor(r / RAYS_PER)];
      f.getWorldPosition(vA).applyMatrix4(inv);
      const idx = rayTargets[r] * 3;
      vB.set(pos[idx], pos[idx + 1], pos[idx + 2]);
      cloud.localToWorld(vB).applyMatrix4(inv);
      const j = r * 6;
      rayPos[j] = vA.x; rayPos[j + 1] = vA.y; rayPos[j + 2] = vA.z;
      rayPos[j + 3] = vB.x; rayPos[j + 4] = vB.y; rayPos[j + 5] = vB.z;
      const life = Math.sin(rayLife[r] * Math.PI); // fade in and out
      const c = f.userData.col;
      const ia = 0.45 * life * fadeLines, ib = 0.08 * life * fadeLines;
      rayCol[j] = c.r * ia; rayCol[j + 1] = c.g * ia; rayCol[j + 2] = c.b * ia;
      rayCol[j + 3] = c.r * ib + ib; rayCol[j + 4] = c.g * ib + ib; rayCol[j + 5] = c.b * ib + ib;
    }
    rayGeo.attributes.position.needsUpdate = true;
    rayGeo.attributes.color.needsUpdate = true;

    dust.rotation.y = t * 0.01;
    grid.material.opacity = 0.35 * fade;

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

init();
