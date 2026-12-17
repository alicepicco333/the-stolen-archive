// Proposal A: the 3D scan on the home record, imported by a.js only when a scan is shown.
// Same approach as viewer3d.js (three.js r170 from jsDelivr through the page's import map,
// Draco, OrbitControls), cut down to what the record needs: one matte material in the theme's
// ink colour (no texture, no rim light, nothing that glows), lit from one direction; drag to
// turn, without zoom or pan so the page scrolls as usual; a slow turn that the visitor can
// pause (kept for later visits under the same key as the object page) and that is off with
// reduced motion. Nothing renders while the scan is hidden, off screen, or still.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export function createViewer(box, { onTurn } = {}) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  box.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
  const START = new THREE.Vector3(0.3, 0.12, 2.6);
  camera.position.copy(START);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.minPolarAngle = Math.PI / 2 - 0.6;
  controls.maxPolarAngle = Math.PI / 2 + 0.6;
  controls.autoRotateSpeed = 0.8;
  // OrbitControls blocks all touch gestures on its canvas; on phones a vertical drag should
  // still scroll the page (a sideways drag turns the scan)
  renderer.domElement.style.touchAction = 'pan-y pinch-zoom';

  let paused = false;
  try { paused = localStorage.getItem('rotationPaused') === 'true'; } catch { /* no storage */ }
  const turns = () => !reduceMotion.matches && !paused;
  controls.autoRotate = turns();
  // the visitor takes over: the turn stops
  controls.addEventListener('start', () => {
    if (!controls.autoRotate) return;
    controls.autoRotate = false;
    onTurn?.();
  });
  reduceMotion.addEventListener?.('change', () => { controls.autoRotate = turns() && controls.autoRotate; onTurn?.(); });

  // one light direction (upper left, in front) and a soft fill so the far side is not black
  const fill = new THREE.HemisphereLight(0xffffff, 0x222230, 0.9);
  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(-1.6, 2.2, 2.4);
  scene.add(fill, key);

  const material = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  let dirty = true;
  function themeColours() {
    const css = getComputedStyle(document.documentElement);
    const light = document.documentElement.dataset.theme === 'light';
    material.color.set(css.getPropertyValue('--fg').trim() || '#b7b5e4');
    fill.intensity = light ? 1.4 : 0.9;
    key.intensity = light ? 1.7 : 2.3;
    dirty = true;
  }
  themeColours();
  document.addEventListener('themechange', themeColours); // site.js dispatches it on document

  const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
  const loader = new GLTFLoader().setDRACOLoader(draco);
  let current = null;
  let loadToken = 0;

  // stand flat scans up and face them to the camera, then fit them in view (as viewer3d.js)
  function fit(object, entry = {}) {
    object.updateMatrixWorld(true);
    const sum = new THREE.Vector3();
    let area = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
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
        n.subVectors(c, b).cross(a.clone().sub(b));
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
    object.scale.setScalar(1.3 / Math.max(size.x, size.y, size.z * 1.4));
    const centre = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
    object.position.sub(centre);
  }

  function resize() {
    const { width, height } = box.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(box);

  let onScreen = true;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(box);
  let active = false;
  renderer.setAnimationLoop(() => {
    if (!active || !onScreen || !current) return;
    const moved = controls.update();
    if (moved || dirty) { renderer.render(scene, camera); dirty = false; }
  });

  function reset() {
    camera.position.copy(START);
    controls.target.set(0, 0, 0);
    controls.autoRotate = turns();
    controls.update();
    dirty = true;
  }

  // loads a scan; an older request that finishes late is dropped
  async function load(url, entry) {
    const token = ++loadToken;
    const gltf = await loader.loadAsync(url);
    if (token !== loadToken) return false;
    if (current) {
      scene.remove(current);
      current.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); [o.userData.own].flat().forEach((m) => m?.dispose?.()); } });
    }
    current = gltf.scene;
    current.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.own = o.material; // the scan's own material is not shown here
      o.material = material;
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    });
    fit(current, entry);
    scene.add(current);
    reset();
    resize();
    return true;
  }

  function setPaused(value) {
    paused = value;
    controls.autoRotate = turns();
    // stop at once: one update without damping drops the turn still easing out
    if (paused) { controls.enableDamping = false; controls.update(); controls.enableDamping = true; }
    try { if (paused) localStorage.setItem('rotationPaused', 'true'); else localStorage.removeItem('rotationPaused'); } catch { /* no storage */ }
    dirty = true;
  }

  // keyboard: the arrow keys turn the scan when it has focus
  box.addEventListener('keydown', (e) => {
    const step = 0.15;
    const offset = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    if (e.key === 'ArrowLeft') sph.theta -= step;
    else if (e.key === 'ArrowRight') sph.theta += step;
    else if (e.key === 'ArrowUp') sph.phi = Math.max(controls.minPolarAngle, sph.phi - step);
    else if (e.key === 'ArrowDown') sph.phi = Math.min(controls.maxPolarAngle, sph.phi + step);
    else return;
    e.preventDefault();
    if (controls.autoRotate) { controls.autoRotate = false; onTurn?.(); }
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
    dirty = true;
  });

  return {
    load,
    start() { active = true; dirty = true; resize(); },
    stop() { active = false; ++loadToken; },
    setPaused,
    isTurning: () => controls.autoRotate,
  };
}
