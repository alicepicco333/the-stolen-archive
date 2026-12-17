// Proposal B, first screen: the caption under the ring, the buttons, and the ring itself
// (ring.js, three.js), which is only imported once the page has painted. Needs inventory.js
// (INVENTORY, invNo) and window.archiveStatus from b.js (each object's status).
//
// The caption always names the object in front: inventory number, title, its route in short
// ("Benin City > London") and its status, and links to the object page. The HTML already holds
// 001, so the first paint is complete and nothing moves when the script runs.
// ?hero=scans: the 3D scans of the objects themselves (models/manifest.json, same_object).
// ?hero=photos: the thirty lead photos. Without a parameter: scans, except on phones (800px and
// narrower), which get the photos: thirty flat plates cost less to download and to draw than
// seven detailed scans, and they show the whole collection.
// Screen readers hear nothing while the ring turns by itself; a step the visitor makes (buttons,
// drag, a click on an object) is announced once it has settled.

const ROOT = '../../';
const section = document.querySelector('.hero-b');
const ringBox = document.getElementById('hero-ring');
const link = document.getElementById('hero-link');
const live = document.getElementById('hero-live');
const pauseBtn = section && section.querySelector('.hero-b__pause');
const stepBtns = section ? [...section.querySelectorAll('[data-step]')] : [];

if (section && typeof INVENTORY !== 'undefined') init();

function init() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const param = new URLSearchParams(window.location.search).get('hero');
  const variant = param === 'scans' || param === 'photos' ? param
    : window.matchMedia('(max-width: 800px)').matches ? 'photos' : 'scans';
  section.dataset.variant = variant;

  const clean = (s) => String(s || '').replace(/[\u2013\u2014]/g, '-');
  const shortPlace = (label) => label.replace(/\s*\([^)]*\)/g, '').split(',')[0].trim();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const byNo = Object.fromEntries(INVENTORY.map((o) => [o.no, o]));
  const objHref = (no) => `${ROOT}Object-page.html?no=${no}`;
  const display = (o) => ROOT + 'images/display/' + o.images[0].split('/').pop().replace(/\.[a-z]+$/i, '.jpg');

  // ---------- the objects on the ring ----------

  let items = null;
  const itemsReady = variant === 'photos'
    ? Promise.resolve(INVENTORY.map((o) => ({ no: o.no, src: display(o) })))
    : fetch(ROOT + 'models/manifest.json')
      .then((r) => r.json())
      .then((m) => Object.keys(m)
        .filter((k) => m[k].kind === 'scan' && m[k].same_object === true && byNo[+k])
        .map((k) => ({ no: +k, src: ROOT + m[k].model, entry: m[k] }))
        .sort((a, b) => a.no - b.no));
  itemsReady.then((list) => { items = list; }).catch(() => { items = null; });

  // ---------- the caption ----------

  let status = {};
  let index = 0; // position on the ring of the object in front
  let hovered = null; // the object under the pointer, if any
  const noEl = link.querySelector('.hero-b__no');
  const nameEl = link.querySelector('.hero-b__name');
  const routeEl = link.querySelector('.hero-b__route');
  const statusEl = link.querySelector('.hero-b__status');
  const current = () => byNo[items ? items[index].no : 1];
  const routeOf = (o) => [shortPlace(o.from.label), o.to ? shortPlace(o.to.label) : 'Several museums'];
  const statusOf = (o) => (status[o.no] && status[o.no].status) || null;

  function show() {
    const o = current();
    const [from, to] = routeOf(o);
    const s = statusOf(o);
    link.href = objHref(o.no);
    noEl.textContent = invNo(o.no);
    nameEl.textContent = o.title;
    routeEl.innerHTML = `${esc(from)} <span aria-hidden="true">&gt;</span><span class="visually-hidden">, taken to</span> ${esc(to)}`;
    statusEl.textContent = s ? clean(s.label) : '';
    statusEl.classList.toggle('is-returned', !!s && s.kind === 'returned');
    // the pointer on the object in front lights up its caption
    link.classList.toggle('is-hot', hovered !== null && hovered === index);
  }
  function announce() {
    const o = current();
    const [from, to] = routeOf(o);
    const s = statusOf(o);
    live.textContent = `${invNo(o.no)}, ${o.title}, from ${from}, taken to ${to}${s ? `. ${clean(s.label)}` : ''}`;
  }
  (window.archiveStatus || Promise.resolve({})).then((s) => { status = s || {}; show(); });

  // ---------- turning: Pause / Play, and the visitor taking over ----------

  let paused = false; // the Pause button; kept for later visits under the object page's key
  try { paused = localStorage.getItem('rotationPaused') === 'true'; } catch (e) { /* no storage */ }
  let takenOver = false; // the visitor turned the ring: it stays where they left it
  let ring = null;
  const turning = () => !reduce.matches && !paused && !takenOver;
  function showPause() {
    pauseBtn.hidden = reduce.matches;
    const on = turning();
    pauseBtn.textContent = on ? 'Pause' : 'Play';
    pauseBtn.setAttribute('aria-label', on ? 'Pause the ring' : 'Play the ring');
  }
  showPause();
  function takeOver() {
    if (takenOver) return;
    takenOver = true;
    ring?.setAuto(false);
    showPause();
  }
  pauseBtn.addEventListener('click', () => {
    if (turning()) paused = true;
    else { paused = false; takenOver = false; }
    try { if (paused) localStorage.setItem('rotationPaused', 'true'); else localStorage.removeItem('rotationPaused'); } catch (e) { /* no storage */ }
    ring?.setAuto(turning());
    showPause();
  });
  reduce.addEventListener?.('change', () => { ring?.setAuto(turning()); showPause(); });

  // previous / next: through the ring when it is there, otherwise the caption alone
  stepBtns.forEach((b) => b.addEventListener('click', () => {
    if (!items) return;
    const dir = +b.dataset.step;
    takeOver();
    if (ring) ring.step(dir);
    else {
      index = (index + dir + items.length) % items.length;
      show();
      announce();
    }
  }));

  // ---------- the ring, after the first paint ----------

  function webgl() {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }
  const painted = new Promise((resolve) => {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', resolve, { once: true });
  }).then(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))));

  Promise.all([itemsReady, painted]).then(async ([list]) => {
    if (!list || !list.length || !webgl()) { section.classList.add('is-flat'); return; }
    const { createRing } = await import('./ring.js');
    ring = createRing(ringBox, {
      variant,
      items: list,
      onFront(i) { index = i; show(); },
      onSettle(i) { index = i; show(); announce(); },
      onOpen(item) { window.location.href = objHref(item.no); },
      onTakeOver: takeOver,
      onHover(i) { hovered = i; link.classList.toggle('is-hot', i !== null && i === index); },
    });
    ring.start(index);
    ring.setAuto(turning());
    pauseBtn.dataset.ready = 'true';
    window.HeroRing = ring; // for checks in the browser console
  }).catch((err) => {
    console.warn('The ring could not start', err);
    section.classList.add('is-flat');
  });
}
