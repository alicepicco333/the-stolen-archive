// Proposal B, first screen: the thirty objects turning in a ring between the two lines of the
// title. three.js r170 through the page's import map, as on the object page (viewer3d.js);
// hero.js imports this module only after the page has painted.
//
// Each object is its lead photo (images/ring, 512px copies) on a flat plate, tinted in the shader
// the way the site's .duotone tints a photo (grey, then the ink colour's hue), in its own colours
// under the pointer. The plates stand on one hairline ellipse, the floor, each with a short tick
// and its inventory number under it. They are grouped by the regions of the routes diagram below,
// in the same order, with a gap between two regions. No background, glow, fog or reflection:
// depth comes from the perspective, from the plates hiding the floor line and the numbers behind
// them, and from one light direction.
//
// The ring fills the content width; the camera is raised as far as the height of the band allows
// (8 to 22 degrees; about 20 on phones, where the band takes the ring's own proportions).
//
// The ring turns once every TURN seconds while hero.js lets it (not paused, no reduced motion,
// the visitor has not taken over). Dragging turns it, with a little inertia, then it settles on
// the nearest object; a click on the object in front opens it, a click on another object brings
// that one to the front. Nothing renders while the ring is off screen or the tab is hidden, or
// while nothing moves.
import * as THREE from 'three';

const TURN = 80;      // seconds for one full turn
const FOV = 20;       // narrow: the plates at the back stay legible next to the ones in front
const R = 7.2;        // ring radius (world units)
// every plate as tall as the tallest, or as wide as the widest: the widest that thirty plates
// and the gaps between regions allow around the ring without touching
const WMAX = 1.25;
const HMAX = 1.6;
const GAP = 0.9;      // between two regions, in plate spacings
const ELEV = [8, 22]; // how far the camera may be raised (degrees)
const NUM = { font: 10, tick: 6, gap: 3 }; // the numbers under the plates (CSS px)

const TAU = Math.PI * 2;

export function createRing(box, { groups, onFront, onSettle, onOpen, onTakeOver, onHover }) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const items = groups.flatMap((g) => g.items);
  const N = items.length;
  // each object's place on the ring: in order, with a gap after each region
  const UNIT = TAU / (N + groups.length * GAP);
  const angle = [];
  let pos = 0;
  for (const g of groups) {
    for (let k = 0; k < g.items.length; k++) angle.push(pos++ * UNIT);
    pos += GAP;
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = 'hero-b__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  // a vertical swipe still scrolls the page on phones; a sideways one turns the ring
  canvas.style.touchAction = 'pan-y';
  box.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 1000);
  const ring = new THREE.Group();
  scene.add(ring);
  // one slot per object on the floor (y = 0), facing outwards; object i is in front when the
  // ring has turned -angle[i]
  const slots = items.map((item, i) => {
    const g = new THREE.Group();
    g.position.set(R * Math.sin(angle[i]), 0, R * Math.cos(angle[i]));
    g.rotation.y = angle[i];
    g.visible = false;
    ring.add(g);
    return g;
  });
  const pickables = []; // the plates

  // ---------- colours from the site's tokens ----------

  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // "#8E8CB8" or "rgba(183, 181, 228, 0.28)" -> [r, g, b, a] (0-1)
  function parse(value, fallback) {
    const hex = /^#([0-9a-f]{6})$/i.exec(value);
    if (hex) { const n = parseInt(hex[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1]; }
    const m = value.match(/[\d.]+/g);
    if (/^rgba?\(/.test(value) && m && m.length >= 3) return [m[0] / 255, m[1] / 255, m[2] / 255, m[3] !== undefined ? +m[3] : 1];
    return fallback;
  }
  const tint = { value: new THREE.Vector3() };
  const lightDir = { value: new THREE.Vector3(-0.35, 0.3, 1).normalize() };
  const ink = new THREE.Color();   // --fg: the number of the object in front
  const muted = new THREE.Color(); // --fg-muted: the other numbers
  const floorMat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
  let dirty = true;
  function themeColours() {
    const fg = parse(css('--fg'), [0.718, 0.71, 0.894, 1]);
    tint.value.set(fg[0], fg[1], fg[2]); // the shader works on sRGB values, as CSS does
    ink.setRGB(fg[0], fg[1], fg[2], THREE.SRGBColorSpace);
    const m = parse(css('--fg-muted'), [0.557, 0.549, 0.722, 1]);
    muted.setRGB(m[0], m[1], m[2], THREE.SRGBColorSpace);
    const rule = parse(css('--rule'), [0.718, 0.71, 0.894, 0.28]);
    floorMat.color.setRGB(rule[0], rule[1], rule[2], THREE.SRGBColorSpace);
    // a GL line is one device pixel wide: on a 2x screen it gets the weight of a CSS hairline back
    floorMat.opacity = Math.min(1, rule[3] * renderer.getPixelRatio());
    numbers.forEach((s, i) => s.material.color.copy(i === front ? ink : muted));
    dirty = true;
  }

  // ---------- the floor: one hairline ellipse, hidden where a plate stands in front of it ----------

  {
    const pts = [];
    for (let k = 0; k < 256; k++) { const t = (k / 256) * TAU; pts.push(new THREE.Vector3(R * Math.sin(t), 0, R * Math.cos(t))); }
    scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), floorMat));
  }

  // ---------- the numbers: a tick and the inventory number under each plate ----------
  // Drawn into small textures in the page's mono font, shown at the same size on screen whatever
  // their distance (sizeAttenuation off), and hidden by any plate in front of them. Where the ring
  // bends away at its sides (and all round the back on a phone) two numbers would overlap: the
  // one nearer the front is shown and the other fades out until there is room for it again.

  const numbers = [];
  const shown = []; // each number's opacity: 1 shown, 0 hidden
  const target = [];
  let numW = 24, numH = NUM.tick + NUM.gap + NUM.font * 1.25; // CSS px, measured below
  function makeNumbers() {
    const scale = Math.max(2, Math.ceil(window.devicePixelRatio || 1)); // texture pixels per CSS px
    const font = `400 ${NUM.font * scale}px ${css('--font-mono') || 'monospace'}`;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = font;
    numW = Math.ceil(probe.measureText('000').width / scale) + 2;
    numH = Math.ceil(NUM.tick + NUM.gap + NUM.font * 1.25);
    items.forEach((item, i) => {
      const c = document.createElement('canvas');
      c.width = numW * scale;
      c.height = numH * scale;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.globalAlpha = 0.5; // the tick about as light as the floor line; the number in full
      g.fillRect(Math.round(c.width / 2 - scale / 2), 0, scale, NUM.tick * scale);
      g.globalAlpha = 1;
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'top';
      g.fillText(item.label, c.width / 2, (NUM.tick + NUM.gap) * scale);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: i === front ? ink : muted, sizeAttenuation: false, depthWrite: false }));
      s.center.set(0.5, 1); // hangs from the floor, right under the plate
      slots[i].add(s);
      numbers[i] = s;
    });
  }

  // ---------- the plates: photos tinted like .duotone ----------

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

  async function loadPhoto(i) {
    const img = new Image();
    img.decoding = 'async';
    img.src = items[i].src;
    await img.decode();
    const map = new THREE.Texture(img);
    map.colorSpace = THREE.NoColorSpace; // the tint is worked out on the sRGB values, as CSS does
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    map.needsUpdate = true;
    const aspect = img.naturalWidth / img.naturalHeight;
    const w = Math.min(WMAX, HMAX * aspect), h = w / aspect;
    const mesh = new THREE.Mesh(plate, new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, tint, lightDir, reveal: { value: 0 } },
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
    }));
    mesh.scale.set(w, h, 1);
    mesh.position.y = h / 2;
    mesh.userData.index = i;
    slots[i].add(mesh);
    pickables.push(mesh);
    appear(i);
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

  // a photo that arrives grows from 92% to full size (it has visibly arrived); at once with
  // reduced motion
  const growing = new Map();
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  function appear(i) {
    slots[i].visible = true;
    place(false); // a new plate can hide a number behind it
    if (reduce.matches) { dirty = true; return; }
    slots[i].scale.setScalar(0.92);
    growing.set(i, performance.now());
    dirty = true;
  }

  // ---------- framing: the ring as wide as the box, the camera as high as the box allows ----------

  const P = new THREE.Vector3();
  const T = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const REACH = Math.hypot(R, WMAX / 2); // the farthest a plate reaches from the centre
  const ANGLES = 48;
  function aim(E, D) {
    camera.position.set(0, HMAX / 2 + D * Math.sin(E), D * Math.cos(E));
    camera.lookAt(0, HMAX / 2, 0);
    camera.updateMatrixWorld();
  }
  // the ring on screen, in px from the middle of the box (y down): half its width, its top
  // (the tallest plate at the back) and its bottom (the number under the plate in front)
  function extent(E, D, w, h) {
    aim(E, D);
    let x = 0, top = Infinity, bottom = -Infinity;
    for (let k = 0; k < ANGLES; k++) {
      const s = Math.sin((k / ANGLES) * TAU), c = Math.cos((k / ANGLES) * TAU);
      for (const y of [0, HMAX]) {
        P.set(REACH * s, y, REACH * c).project(camera);
        x = Math.max(x, Math.abs(P.x) * w / 2);
        top = Math.min(top, -P.y * h / 2);
        bottom = Math.max(bottom, -P.y * h / 2);
      }
      P.set(R * s, 0, R * c).project(camera);
      x = Math.max(x, Math.abs(P.x) * w / 2 + numW / 2);
      bottom = Math.max(bottom, -P.y * h / 2 + numH);
    }
    return { x, top, bottom, span: bottom - top };
  }
  // the nearest camera distance at which the ring is no wider than the box
  function fitWidth(E, w, h) {
    let lo = R + 1, hi = 400;
    for (let k = 0; k < 26; k++) {
      const mid = (lo + hi) / 2;
      if (extent(E, mid, w, h).x * 2 <= w - 2) hi = mid; else lo = mid;
    }
    return hi;
  }
  let pxPerUnit = 100; // on screen, at the object in front (for dragging)
  function frame() {
    const { width: w, height: h } = box.getBoundingClientRect();
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const rad = THREE.MathUtils.degToRad;
    const room = h - 4;
    // as high as the band allows, between the two limits
    let lo = rad(ELEV[0]), hi = rad(ELEV[1]);
    let E = lo, D = fitWidth(lo, w, h);
    if (extent(hi, fitWidth(hi, w, h), w, h).span <= room) { E = hi; D = fitWidth(hi, w, h); }
    else if (extent(lo, D, w, h).span <= room) {
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        if (extent(mid, fitWidth(mid, w, h), w, h).span <= room) lo = mid; else hi = mid;
      }
      E = lo;
      D = fitWidth(E, w, h);
    } else {
      // even the lowest camera is too tall for the band: step back until it fits
      let near = D, far = 400;
      for (let k = 0; k < 26; k++) {
        const mid = (near + far) / 2;
        if (extent(E, mid, w, h).span <= room) far = mid; else near = mid;
      }
      D = far;
    }
    const { top, bottom } = extent(E, D, w, h); // also leaves the camera at E, D
    P.set(0, 0, R).project(camera);
    const x0 = P.x;
    P.set(1, 0, R).project(camera);
    pxPerUnit = (P.x - x0) * w / 2;
    // centre the ring in the band (a shift of the view, the perspective stays the same)
    camera.setViewOffset(w, h, 0, (top + bottom) / 2, w, h);
    camera.updateProjectionMatrix();
    // the numbers keep their size on screen
    const k = (2 * T) / h;
    numbers.forEach((s) => s.scale.set(numW * k, numH * k, 1));
    view = { w, h };
    place(true);
    canvas.dataset.frame = JSON.stringify({ E: +THREE.MathUtils.radToDeg(E).toFixed(1), D: +D.toFixed(1), w, h, top: Math.round(top), bottom: Math.round(bottom), ppu: +pxPerUnit.toFixed(1) }); // TEMP
    dirty = true;
  }

  // which numbers have room: nearest the front first (a number already shown keeps its place
  // against a newer one, so the back row does not flicker as the ring turns), then each one that
  // does not overlap a number already placed, in px on screen (the text only: ticks may come
  // close). A number partly behind a plate is not shown at all, rather than cut.
  let view = { w: 1, h: 1 };
  const byFacing = [];
  const boxes = [];
  const Q = new THREE.Vector3();
  const C = new THREE.Vector2();
  function hidden(x, y, depth) { // is the point (NDC) behind a plate nearer than depth?
    C.set(x, y);
    raycaster.setFromCamera(C, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    return !!hit && hit.distance < depth;
  }
  function place(now) {
    if (!numbers.length) return;
    camera.updateMatrixWorld();
    ring.updateMatrixWorld();
    const rank = (i) => Math.cos(angle[i] + phi) + (target[i] ? 0.25 : 0); // 1 in front, -1 at the back
    byFacing.length = 0;
    for (let i = 0; i < N; i++) byFacing.push(i);
    byFacing.sort((a, b) => rank(b) - rank(a));
    boxes.length = 0;
    const toNdc = (px, size) => (px * 2) / size;
    for (const i of byFacing) {
      const a = angle[i] + phi;
      Q.set(R * Math.sin(a), 0, R * Math.cos(a));
      const depth = Q.distanceTo(camera.position);
      P.copy(Q).project(camera);
      const x = P.x * view.w / 2, y = -P.y * view.h / 2 + NUM.tick + NUM.gap;
      const l = x - numW / 2 - 2, r = x + numW / 2 + 2, t = y - 1, b = y + NUM.font * 1.25 + 1;
      let free = boxes.every((q) => r <= q[0] || l >= q[2] || b <= q[1] || t >= q[3]);
      if (free && slots[i].visible) {
        const ym = -toNdc(y + NUM.font * 0.6, view.h);
        free = ![l + 3, x, r - 3].some((px) => hidden(toNdc(px, view.w), ym, depth));
      }
      target[i] = free ? 1 : 0;
      if (free) boxes.push([l, t, r, b]);
      if (now || reduce.matches) shown[i] = target[i];
    }
    numbers.forEach((s, i) => { s.material.opacity = shown[i]; s.visible = shown[i] > 0.01; });
    dirty = true;
  }
  // fading in and out (150ms or so); at once with reduced motion
  function fadeNumbers(dt) {
    let busy = false;
    numbers.forEach((s, i) => {
      if (shown[i] === target[i]) return;
      const v = shown[i] + (target[i] - shown[i]) * (1 - Math.exp(-dt * 18));
      shown[i] = Math.abs(v - target[i]) < 0.02 ? target[i] : v;
      s.material.opacity = shown[i];
      s.visible = shown[i] > 0.01;
      busy = true;
    });
    if (busy) dirty = true;
  }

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
  const wrap = (a) => ((a % TAU) + TAU) % TAU;
  // the object nearest the front for a turn p
  function frontOf(p) {
    const at = wrap(-p);
    let best = 0, gap = Infinity;
    for (let i = 0; i < N; i++) {
      const d = Math.abs(wrap(angle[i] - at + Math.PI) - Math.PI);
      if (d < gap) { gap = d; best = i; }
    }
    return best;
  }
  // the turn that brings object i to the front, nearest to the current one
  const turnFor = (i, from) => { const base = -angle[i]; return base + Math.round((from - base) / TAU) * TAU; };
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

  function takeOver() {
    if (!auto) return;
    auto = false;
    onTakeOver?.();
  }

  let moved = false;
  let settleCall = null;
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
    tween = null;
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
    if (reduce.matches || Math.abs(vel) < 0.6 * UNIT) settle();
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
      if (Math.abs(vel) < 0.6 * UNIT) { coasting = false; settle(); }
    } else if (auto) {
      phi -= SPEED * dt; // the next object (in the routes' order) comes in from the right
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
    // the photo under the pointer shows its own colours, as .duotone does on hover
    for (const m of pickables) {
      const target = m.userData.index === hovered ? 1 : 0;
      const u = m.material.uniforms.reveal;
      if (Math.abs(u.value - target) > 0.002) { u.value += (target - u.value) * (1 - Math.exp(-dt * 9)); dirty = true; }
      else if (u.value !== target) { u.value = target; dirty = true; }
    }
    if (moved) {
      moved = false;
      ring.rotation.y = phi;
      place(false);
      if (pointer && !drag) { ring.updateMatrixWorld(); setHover(hitAt(pointer)); }
      const f = frontOf(phi);
      if (f !== front) {
        // the number under the object in front is in the ink colour, like the caption
        numbers[front]?.material.color.copy(muted);
        numbers[f]?.material.color.copy(ink);
        front = f;
        onFront?.(f);
      }
      dirty = true;
    }
    if (settleCall !== null) { const i = settleCall; settleCall = null; onSettle?.(i); }
    fadeNumbers(dt);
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

  // ---------- start ----------

  function start(from) {
    phi = turnFor(from, 0);
    front = mod(from);
    moved = true;
    const fonts = document.fonts ? document.fonts.load(`${NUM.font}px ${css('--font-mono') || 'monospace'}`).catch(() => {}) : Promise.resolve();
    fonts.then(() => {
      makeNumbers();
      themeColours();
      document.addEventListener('themechange', themeColours); // site.js dispatches it on document
      new ResizeObserver(frame).observe(box);
      frame();
      new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; loop(); }).observe(box);
      document.addEventListener('visibilitychange', () => { pageShown = !document.hidden; loop(); });
      // four photos at a time, so the ones in front arrive first
      const order = loadOrder(front);
      let next = 0;
      const pump = () => {
        if (next >= order.length) return;
        const i = order[next++];
        loadPhoto(i).catch((err) => console.warn('A photo could not be loaded', items[i].src, err)).finally(pump);
      };
      for (let k = 0; k < 4; k++) pump();
    });
  }

  return {
    start,
    step(dir) { goTo((tween ? tween.aim : front) + dir, { user: true }); },
    setAuto(on) {
      auto = !!on && !reduce.matches;
      if (auto) coasting = false;
      last = performance.now();
    },
  };
}
