// Proposal B, first screen: the objects turning in a ring between the two lines of the title.
// three.js r170 through the page's import map, as on the object page (viewer3d.js); hero.js
// imports this module only after the page has painted.
//
// "scans": the 3D scans of the objects themselves, in one matte material in the theme's ink
//   colour, lit from one direction (as viewer3d.js and proposal A's scan.js), sized alike.
// "photos": the thirty lead photos as flat plates, tinted in the shader the way the site's
//   .duotone tints a photo (grey, then the ink colour's hue); full colour under the pointer.
// No background, glow, fog or reflection: depth comes only from the ring's perspective and the
// one light. Objects appear one by one as they arrive, the one in front first.
//
// The ring turns once every TURN seconds while hero.js lets it (not paused, no reduced motion,
// the visitor has not taken over). Dragging turns it, with a little inertia, then it settles on
// the nearest object; a click on the object in front opens it, a click on another object brings
// that one to the front. Nothing renders while the ring is off screen or the tab is hidden, or
// while nothing moves.
import * as THREE from 'three';

const TURN = 80;   // seconds for one full turn
const FOV = 30;
const DRACO = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';

export function createRing(box, { variant, items, onFront, onSettle, onOpen, onTakeOver, onHover }) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scans = variant === 'scans';
  const N = items.length;
  const STEP = (Math.PI * 2) / N;
  const TAU = Math.PI * 2;
  // ring radius and object size (world units): photos are plates of about the same area, the
  // widest 1.3 wide, so thirty of them fit around the ring with a gap
  const R = scans ? 3.2 : 6.7;
  const FLOOR = scans ? -0.65 : -0.7;  // every object stands on the same level
  const TALL = scans ? 1.3 : 1.4;      // the tallest object, for framing
  // the camera looks down on the ring a little: enough to see it as a ring, little enough to
  // keep the object in front large (the wide photo ring needs less)
  const ELEV = THREE.MathUtils.degToRad(scans ? 14 : 10);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, scans ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = 'hero-b__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  // a vertical swipe still scrolls the page on phones; a sideways one turns the ring
  canvas.style.touchAction = 'pan-y';
  box.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  const ring = new THREE.Group();
  scene.add(ring);
  // one slot per object, facing outwards; object i is in front when the ring has turned -i * STEP
  const slots = items.map((item, i) => {
    const g = new THREE.Group();
    const a = i * STEP;
    g.position.set(R * Math.sin(a), 0, R * Math.cos(a));
    g.rotation.y = a;
    g.visible = false;
    ring.add(g);
    return g;
  });
  const pickables = []; // what the pointer can hit (plates, or an invisible box per scan)

  // ---------- colours from the site's tokens ----------

  const rgb = (hex, fallback) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim()) || /^#?([0-9a-f]{6})$/i.exec(fallback);
    const n = parseInt(m[1], 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  };
  const shared = {
    tint: { value: new THREE.Vector3() },
    lightDir: { value: new THREE.Vector3(-0.35, 0.3, 1).normalize() },
  };
  let material = null, fill = null, key = null;
  if (scans) {
    fill = new THREE.HemisphereLight(0xffffff, 0x222230, 0.9);
    key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(-1.6, 2.2, 2.4);
    scene.add(fill, key);
    material = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  }
  let dirty = true;
  function themeColours() {
    const css = getComputedStyle(document.documentElement);
    const light = document.documentElement.dataset.theme === 'light';
    const fg = css.getPropertyValue('--fg').trim() || '#b7b5e4';
    if (scans) {
      material.color.set(fg);
      fill.intensity = light ? 1.4 : 0.9;
      key.intensity = light ? 1.7 : 2.3;
    } else {
      shared.tint.value.fromArray(rgb(fg, 'b7b5e4'));
    }
    dirty = true;
  }
  themeColours();
  document.addEventListener('themechange', themeColours); // site.js dispatches it on document

  // ---------- photos: plates tinted like .duotone ----------

  const plate = new THREE.PlaneGeometry(1, 1);
  const vertexShader = /* glsl */`
    varying vec2 vUv;
    varying vec3 vNormal;
    void main() {
      vUv = uv;
      vNormal = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  // .duotone: grayscale(1) contrast(1.05), then the ink colour with mix-blend-mode: color (the
  // ink's hue and saturation at the photo's luminosity, the W3C SetLum formula). Both sides of a
  // plate show the photo the right way round; the light shades a plate as it turns away.
  const fragmentShader = /* glsl */`
    uniform sampler2D map;
    uniform vec3 tint;
    uniform vec3 lightDir;
    uniform float reveal;
    varying vec2 vUv;
    varying vec3 vNormal;
    float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
    vec3 clipColor(vec3 c) {
      float l = lum(c);
      float n = min(min(c.r, c.g), c.b);
      float x = max(max(c.r, c.g), c.b);
      if (n < 0.0) c = l + (c - l) * l / (l - n);
      if (x > 1.0) c = l + (c - l) * (1.0 - l) / (x - l);
      return c;
    }
    vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lum(c))); }
    void main() {
      vec2 uv = gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y);
      vec3 n = gl_FrontFacing ? vNormal : -vNormal;
      float shade = 0.5 + 0.5 * max(dot(n, lightDir), 0.0);
      vec3 src = texture2D(map, uv).rgb;
      float g = dot(src, vec3(0.2126, 0.7152, 0.0722));
      g = clamp((g - 0.5) * 1.05 + 0.5, 0.0, 1.0);
      vec3 col = mix(setLum(tint, g), src, reveal);
      gl_FragColor = vec4(col * shade, 1.0);
    }`;

  const AREA = 0.95, WMAX = 1.3, HMAX = TALL;
  const MAXPX = 512; // the plates are drawn small: a 512px copy is enough and keeps GPU memory low
  async function loadPhoto(i) {
    const img = new Image();
    img.decoding = 'async';
    img.src = items[i].src;
    await img.decode();
    const k = Math.min(1, MAXPX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.NoColorSpace; // the tint is worked out on the sRGB values, as CSS does
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const aspect = img.naturalWidth / img.naturalHeight;
    let w = Math.sqrt(AREA * aspect), h = Math.sqrt(AREA / aspect);
    if (h > HMAX) { h = HMAX; w = h * aspect; }
    if (w > WMAX) { w = WMAX; h = w / aspect; }
    const mesh = new THREE.Mesh(plate, new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, tint: shared.tint, lightDir: shared.lightDir, reveal: { value: 0 } },
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
    }));
    mesh.scale.set(w, h, 1);
    mesh.position.y = FLOOR + h / 2;
    mesh.userData.index = i;
    slots[i].add(mesh);
    pickables.push(mesh);
    appear(i);
  }

  // ---------- scans: as viewer3d.js, without colour, rim light or zoom ----------

  // stand flat scans up and face them outwards, then size them alike (as viewer3d.js)
  function fit(object, entry = {}) {
    object.updateMatrixWorld(true);
    const sum = new THREE.Vector3();
    let area = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    object.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index;
      const count = idx ? idx.count : pos.count;
      const step = Math.max(3, Math.floor(count / 60000) * 3);
      for (let i = 0; i + 2 < count; i += step) {
        const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
        n.subVectors(c, b).cross(e.copy(a).sub(b));
        area += n.length();
        sum.add(n);
      }
    });
    if (area > 0 && sum.length() > 0.25 * area) {
      object.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(sum.normalize(), new THREE.Vector3(0, 0, 1)));
    } else {
      const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
      if (size.y < 0.45 * Math.min(size.x, size.z)) object.rotation.x -= Math.PI / 2;
      else if (size.x < 0.45 * Math.min(size.y, size.z)) object.rotation.y += Math.PI / 2;
    }
    if (entry.yaw) object.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(entry.yaw)));
    if (entry.roll) object.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(entry.roll)));
    object.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
    object.scale.setScalar(TALL / Math.max(size.x, size.y, size.z * 1.4));
    object.updateMatrixWorld(true);
    const box3 = new THREE.Box3().setFromObject(object);
    const centre = box3.getCenter(new THREE.Vector3());
    object.position.sub(centre);
    object.position.y += FLOOR + (box3.max.y - box3.min.y) / 2; // stand on the common level
    object.updateMatrixWorld(true);
  }

  async function loadScans(order) {
    const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/loaders/DRACOLoader.js'),
    ]);
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO));
    order.forEach((i) => {
      loader.loadAsync(items[i].src).then((gltf) => {
        const object = gltf.scene;
        object.traverse((o) => {
          if (!o.isMesh) return;
          [o.material].flat().forEach((m) => m?.dispose?.()); // the scan's own material is not shown
          o.material = material;
          if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        });
        fit(object, items[i].entry);
        // an invisible box for the pointer, so picking never tests the scan's triangles
        const bounds = new THREE.Box3().setFromObject(object);
        const hit = new THREE.Mesh(new THREE.BoxGeometry(...bounds.getSize(new THREE.Vector3()).toArray()), new THREE.MeshBasicMaterial());
        hit.position.copy(bounds.getCenter(new THREE.Vector3()));
        hit.visible = false;
        hit.userData.index = i;
        slots[i].add(object, hit);
        pickables.push(hit);
        appear(i);
      }).catch((err) => console.warn('A 3D scan could not be loaded', items[i].src, err));
    });
  }

  // the one in front first, then outwards on both sides
  function loadOrder(from) {
    const order = [from];
    for (let k = 1; order.length < N; k++) {
      order.push((from + k) % N);
      if (order.length < N) order.push((from - k + N) % N);
    }
    return order;
  }

  // an object that arrives grows from 92% to full size (it has visibly arrived); at once with
  // reduced motion
  const growing = new Map();
  function appear(i) {
    slots[i].visible = true;
    if (reduce.matches) { dirty = true; return; }
    slots[i].scale.setScalar(0.92);
    growing.set(i, performance.now());
    dirty = true;
  }

  // ---------- framing: the object in front about half as tall as the band ----------

  const v = new THREE.Vector3();
  let pxPerUnit = 100; // on screen, at the object in front (for dragging)
  function frame() {
    const { width: w, height: h } = box.getBoundingClientRect();
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.clearViewOffset();
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const share = w / h < 1.2 ? 0.46 : 0.56;
    let d = TALL / (2 * share * t); // camera to the object in front
    let lo = 0, hi = 0;
    for (let k = 0; k < 4; k++) {
      const z = R + d;
      camera.position.set(0, z * Math.tan(ELEV), z);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      lo = v.set(0, FLOOR, R).project(camera).y;        // foot of the object in front
      hi = v.set(0, FLOOR + TALL, -R).project(camera).y; // top of the object at the back
      const span = (hi - lo) / 2;                        // share of the band height used
      if (span <= 0.92) break;
      d *= 1 + (span - 0.92) * 1.6;                      // too tall: step back and try again
    }
    // centre the ring in the band (a shift of the view, the perspective stays the same)
    const mid = (hi + lo) / 2;
    camera.setViewOffset(w, h, 0, -mid * h / 2, w, h);
    camera.updateProjectionMatrix();
    pxPerUnit = h / (2 * d * t);
    dirty = true;
  }
  new ResizeObserver(frame).observe(box);
  frame();

  // ---------- turning ----------

  const SPEED = TAU / TURN;
  let phi = 0;         // how far the ring has turned
  let auto = false;
  let tween = null;    // { from, to, t0, dur, ease, user, aim }
  let drag = null;
  let vel = 0;
  let coasting = false;
  let front = 0;
  const mod = (i) => ((i % N) + N) % N;
  const frontOf = (p) => mod(Math.round(-p / STEP));
  // the turn that brings object i to the front, nearest to the current one
  const turnFor = (i, from) => { const base = -i * STEP; return base + Math.round((from - base) / TAU) * TAU; };
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);

  function takeOver() {
    if (!auto) return;
    auto = false;
    onTakeOver?.();
  }

  function goTo(i, { user = false, animate = true, dur = 700, ease = easeInOut } = {}) {
    i = mod(i);
    const to = turnFor(i, tween ? tween.to : phi);
    coasting = false;
    if (!animate || reduce.matches) {
      tween = null;
      phi = to;
      moved = true;
      if (user) settleCall = i;
      return;
    }
    tween = { from: phi, to, t0: performance.now(), dur, ease, user, aim: i };
  }

  function settle(user = true) {
    goTo(frontOf(phi), { user, dur: 450, ease: easeOut });
  }

  // ---------- pointer: drag to turn, click to open or bring to the front ----------

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitAt(e) {
    if (!pickables.length) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    return hit ? hit.object.userData.index : null;
  }

  let moved = false;
  let settleCall = null;
  let hovered = null;
  let pointer = null; // the mouse over the canvas, so the object under it is found again as the ring turns
  function setHover(i) {
    if (i === hovered) return;
    hovered = i;
    canvas.style.cursor = i === null ? '' : 'pointer';
    onHover?.(i);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return; // one pointer at a time
    if (tween) { tween = null; }
    coasting = false;
    drag = { id: e.pointerId, x0: e.clientX, phi0: phi, moved: false, samples: [[e.timeStamp, e.clientX]] };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) > 6) {
        drag.moved = true;
        try { canvas.setPointerCapture(e.pointerId); } catch { /* already released */ }
        canvas.classList.add('is-dragging');
        setHover(null);
        takeOver();
      }
      if (drag.moved) {
        phi = drag.phi0 + dx / (R * pxPerUnit);
        moved = true;
        drag.samples.push([e.timeStamp, e.clientX]);
        while (drag.samples.length > 2 && e.timeStamp - drag.samples[0][0] > 90) drag.samples.shift();
      }
      return;
    }
    if (!drag && e.pointerType === 'mouse') { pointer = { clientX: e.clientX, clientY: e.clientY }; setHover(hitAt(pointer)); }
  });
  function release(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    canvas.classList.remove('is-dragging');
    if (!d.moved) {
      if (cancelled) return;
      const i = hitAt(e);
      if (i === null) return;
      if (i === front && !tween) onOpen?.(items[i]);
      else { takeOver(); goTo(i, { user: true }); }
      return;
    }
    const [t0, x0] = d.samples[0];
    const dt = (e.timeStamp - t0) / 1000;
    vel = !cancelled && dt > 0.01 ? ((e.clientX - x0) / dt) / (R * pxPerUnit) : 0;
    vel = THREE.MathUtils.clamp(vel, -2.5, 2.5); // rad/s
    if (reduce.matches || Math.abs(vel) < 0.6 * STEP) settle();
    else coasting = true;
  }
  canvas.addEventListener('pointerup', (e) => release(e, false));
  canvas.addEventListener('pointercancel', (e) => release(e, true));
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !drag) { pointer = null; setHover(null); } });

  // ---------- the loop: only while on screen and the tab is visible ----------

  let last = performance.now();
  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (drag) {
      // phi follows the pointer (pointermove)
    } else if (tween) {
      const p = Math.min((now - tween.t0) / tween.dur, 1);
      phi = tween.from + (tween.to - tween.from) * tween.ease(p);
      moved = true;
      if (p === 1) {
        if (tween.user) settleCall = tween.aim;
        tween = null;
      }
    } else if (coasting) {
      phi += vel * dt;
      vel *= Math.exp(-4.5 * dt);
      moved = true;
      if (Math.abs(vel) < 0.6 * STEP) { coasting = false; settle(); }
    } else if (auto) {
      phi -= SPEED * dt; // the next object (in inventory order) comes in from the right
      moved = true;
    }
    if (growing.size) {
      for (const [i, t0] of growing) {
        const p = Math.min((now - t0) / 350, 1);
        slots[i].scale.setScalar(0.92 + 0.08 * easeOut(p));
        if (p === 1) growing.delete(i);
      }
      dirty = true;
    }
    if (!scans) {
      // the photo under the pointer shows its own colours, as .duotone does on hover
      for (const m of pickables) {
        const target = m.userData.index === hovered ? 1 : 0;
        const u = m.material.uniforms.reveal;
        if (Math.abs(u.value - target) > 0.002) { u.value += (target - u.value) * (1 - Math.exp(-dt * 9)); dirty = true; }
        else if (u.value !== target) { u.value = target; dirty = true; }
      }
    }
    if (moved) {
      moved = false;
      ring.rotation.y = phi;
      if (pointer && !drag) { ring.updateMatrixWorld(); setHover(hitAt(pointer)); }
      const f = frontOf(phi);
      if (f !== front) { front = f; onFront?.(f); }
      dirty = true;
    }
    if (settleCall !== null) { const i = settleCall; settleCall = null; onSettle?.(i); }
    if (dirty) {
      dirty = false;
      renderer.render(scene, camera);
    }
  }

  let onScreen = false;
  let pageShown = !document.hidden;
  let running = false;
  function loop() {
    const on = onScreen && pageShown;
    if (on === running) return;
    running = on;
    if (on) { last = performance.now(); dirty = true; renderer.setAnimationLoop(tick); }
    else renderer.setAnimationLoop(null);
  }
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; loop(); }).observe(box);
  document.addEventListener('visibilitychange', () => { pageShown = !document.hidden; loop(); });

  // ---------- load ----------

  function start(from) {
    phi = turnFor(from, 0);
    front = mod(from);
    moved = true;
    const order = loadOrder(front);
    if (scans) loadScans(order);
    else {
      // four photos at a time, so the ones in front arrive first
      let next = 0;
      const pump = () => {
        if (next >= order.length) return;
        const i = order[next++];
        loadPhoto(i).catch((err) => console.warn('A photo could not be loaded', items[i].src, err)).finally(pump);
      };
      for (let k = 0; k < 4; k++) pump();
    }
  }

  return {
    start,
    step(dir) { goTo((tween ? tween.aim : front) + dir, { user: true }); },
    goTo(i, opts) { goTo(i, { user: true, ...opts }); },
    setAuto(on) {
      auto = !!on && !reduce.matches;
      if (auto) coasting = false;
      last = performance.now();
    },
    get front() { return front; },
    // for checks: where object i is on the page (the middle of what the pointer can hit)
    where(i) {
      const m = pickables.find((p) => p.userData.index === i);
      if (!m) return null;
      const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).project(camera);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + (c.x + 1) / 2 * r.width, y: r.top + (1 - c.y) / 2 * r.height };
    },
    debug: () => ({ phi, front, auto, running, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, loaded: slots.filter((s) => s.visible).length }),
  };
}
