// Proposal A, "The record": the home page opens on one object's provenance record.
// Needs inventory.js (INVENTORY, invNo) and site.js; GSAP and Flip when they load (without them,
// and with reduced motion, the record changes at once). perspectives.json gives the status and
// the two positions, models/manifest.json the objects with a 3D scan (scan.js, imported only when
// a scan is shown, after the photo has painted), images/credits.json the photo credits.
//
// Changing object: the frame stays (labels, rules, rail); the values leave and the next ones
// arrive from the side of travel, the number rolls like a counter, the next photo is wiped over
// the last one, and the rail's mark moves to the new number. Under 400 ms. Held arrow keys and
// clicks during a change skip the motion.
(function () {
  const ROOT = '../../';
  const MAX = INVENTORY.length;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wide = window.matchMedia('(min-width: 801px)');
  const hasGsap = typeof window.gsap !== 'undefined';
  if (hasGsap && window.Flip) gsap.registerPlugin(Flip);

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  // the page uses hyphens only: en and em dashes in the data (U+2013, U+2014) are shown as hyphens
  const plain = (t) => String(t).replace(/\s?[\u2013\u2014]\s?/g, (m) => (m.length > 1 ? ' - ' : '-'));
  // escaped text with year ranges ("1912-1916") kept on one line
  const textHTML = (t) => esc(plain(t)).replace(/(\d+-\d+)/g, '<span class="rec-nb">$1</span>');
  const entry = (no) => INVENTORY.find((o) => o.no === no);
  const titleOf = (no) => plain(entry(no).title);

  // the first sentence of a position; initials ("Julio C. Tello") do not end a sentence
  function firstSentence(t) {
    const re = /[.!?]["\u201d\u2019)]?(?=\s+["\u201c(]?[A-Z0-9\u00C0-\u024F])/g;
    let m;
    while ((m = re.exec(t))) {
      const last = t.slice(0, m.index).split(/\s+/).pop();
      if (/^[A-Z]$/.test(last) || /^(St|Dr|Mr|Mrs|Ms|c|ca|Jr|Sr|No|Prof)$/.test(last)) continue;
      return t.slice(0, m.index + m[0].length);
    }
    return t;
  }

  // ---------- elements ----------
  const section = $('record');
  const plate = $('rec-plate');
  const layers = [...plate.querySelectorAll('.rec__layer')];
  const scanBox = $('rec-scan');
  const viewBox = $('rec-view');
  const viewButtons = [...viewBox.querySelectorAll('[data-view]')];
  const pauseButton = $('rec-pause');
  const credit = $('rec-credit');
  const rail = $('rec-rail');
  const preview = $('rec-preview');
  const live = $('rec-live');
  const slots = [...section.querySelectorAll('[data-slot]')];
  const numberEl = $('rec-no');

  const params = new URLSearchParams(window.location.search);
  const startNo = Math.min(MAX, Math.max(1, parseInt(params.get('no'), 10) || 1));
  const state = { no: startNo, persp: {}, manifest: {}, credits: {} };
  let top = 0; // the photo layer on top

  // ---------- data ----------
  const getJSON = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const ready = Promise.all([getJSON(`${ROOT}perspectives.json`), getJSON(`${ROOT}models/manifest.json`)])
    .then(([p, m]) => { state.persp = (p && p.objects) || {}; state.manifest = m || {}; });
  getJSON(`${ROOT}images/credits.json`).then((c) => { state.credits = c || {}; writeCredit(); });

  // ---------- the record ----------
  // wording shown on this page only (perspectives.json stays as it is): the horses went back to
  // Venice, not to Constantinople, so "returned" would mislead; the museum's full name has a dash
  const SHOWN = {
    27: { status: { kind: 'kept', label: 'Kept in Venice' }, note: 'Back in Venice from Paris in 1815; never returned to Constantinople.' },
    8: { holderVoice: 'Musée du quai Branly, Paris (until 2021)' },
  };
  const statusOf = (no) => (SHOWN[no] && SHOWN[no].status) || (state.persp[String(no)] || {}).status;

  function statusHTML(o, p) {
    const s = statusOf(o.no);
    const note = (SHOWN[o.no] && SHOWN[o.no].note) || o.returned;
    let html = '';
    if (s) html += `<span class="rec-status rec-status--${esc(s.kind)}">${esc(plain(s.label))}</span>`;
    if (note) html += `<span class="rec-status__note">${textHTML(note)}</span>`;
    return html;
  }

  function voiceHTML(v, name) {
    if (!v || !v.text || !v.text.length) return '';
    const src = v.sources && v.sources[0];
    return `<p class="rec__voice-name">${esc(plain(name || v.voice))}</p>`
      + `<p class="rec__voice-text">${textHTML(firstSentence(v.text[0]))}</p>`
      + (src ? `<p class="rec__source mono"><span>Source</span><a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(plain(src.title))}<span class="visually-hidden"> (opens in a new tab)</span></a></p>` : '');
  }

  function fill(no) {
    const o = entry(no);
    const p = state.persp[String(no)];
    numberEl.textContent = invNo(no);
    $('rec-title-no').textContent = `No. ${invNo(no)}, `;
    $('rec-title-text').textContent = plain(o.title);
    $('rec-from').innerHTML = textHTML(o.from.label);
    $('rec-how').innerHTML = textHTML(o.how.label);
    // "to" is where a returned object was held before its return (inventory.js)
    $('rec-held-label').textContent = o.returned ? 'Held until return' : 'Held today';
    $('rec-held').textContent = o.to ? plain(o.to.label) : 'Various museums';
    const status = statusHTML(o, p);
    $('rec-status').innerHTML = status;
    $('rec-status').parentElement.hidden = !status;
    const origin = voiceHTML(p && p.origin);
    const holder = voiceHTML(p && p.holder, SHOWN[no] && SHOWN[no].holderVoice);
    $('rec-origin').innerHTML = origin;
    $('rec-holder').innerHTML = holder;
    $('rec-origin').parentElement.hidden = !origin;
    $('rec-holder').parentElement.hidden = !holder;
    $('rec-open').href = `${ROOT}Object-page.html?no=${no}`;
  }

  function announce(no) {
    const s = statusOf(no);
    live.textContent = `No. ${invNo(no)}, ${titleOf(no)}.${s ? ` ${plain(s.label)}.` : ''}`;
  }

  // ---------- photo ----------
  const photoSrc = (no) => ROOT + entry(no).images[0];
  const preloaded = new Set();
  function preload(no) {
    if (no < 1 || no > MAX || preloaded.has(no)) return;
    preloaded.add(no);
    const img = new Image();
    img.src = photoSrc(no);
  }

  // Two photo layers, each a .duotone box sized to its photo (whole, never cropped: it is the
  // evidence), so the tint falls on the object and the page shows around it.
  const imgOf = (layer) => layer.querySelector('img');
  const loaded = (img) => (img.complete && img.naturalWidth ? Promise.resolve() : img.decode().catch(() => {}));

  function place(layer) {
    const img = imgOf(layer);
    const W = plate.clientWidth;
    const H = plate.clientHeight;
    if (!img.naturalWidth || !W || !H) return;
    const s = Math.min(W / img.naturalWidth, H / img.naturalHeight);
    const w = Math.round(img.naturalWidth * s);
    const h = Math.round(img.naturalHeight * s);
    // centred across, top edge level with the record's first line
    Object.assign(layer.style, { left: `${Math.round((W - w) / 2)}px`, top: '0px', width: `${w}px`, height: `${h}px` });
  }
  new ResizeObserver(() => layers.forEach(place)).observe(plate);

  function setLayer(layer, no) {
    const img = imgOf(layer);
    img.src = photoSrc(no);
    img.alt = `Photo: ${titleOf(no)}`;
    img.removeAttribute('aria-hidden');
  }
  function retire(layer) {
    const img = imgOf(layer);
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
  }

  let photoToken = 0;
  let wipe = null;

  function photoNow(no) {
    const token = ++photoToken;
    if (wipe) wipe.kill();
    const layer = layers[top];
    layers.forEach((l) => { l.style.clipPath = ''; });
    retire(layers[1 - top]);
    setLayer(layer, no);
    layer.style.zIndex = 2;
    loaded(imgOf(layer)).then(() => {
      if (token !== photoToken) return;
      place(layer);
      layer.hidden = false;
    });
  }

  // the next photo is wiped over the last one from the side of travel: one line crosses the
  // plate, the new photo shows on one side of it and the old one on the other (the two photos
  // have different sizes, so each is clipped where the line crosses it)
  function photoWipe(no, dir) {
    const token = ++photoToken;
    if (wipe) wipe.progress(1);
    const out = layers[top];
    const inc = layers[1 - top];
    top = 1 - top;
    setLayer(inc, no);
    inc.hidden = true; // until its photo has loaded and been placed
    imgOf(out).alt = '';
    imgOf(out).setAttribute('aria-hidden', 'true');
    inc.style.zIndex = 2;
    out.style.zIndex = 1;
    loaded(imgOf(inc)).then(() => {
      if (token !== photoToken) return;
      // shown fully clipped first, so it can be measured without a flash
      inc.style.clipPath = dir > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
      inc.hidden = false;
      place(inc);
      const W = plate.clientWidth;
      const a = { L: inc.offsetLeft, w: inc.offsetWidth };
      const b = { L: out.offsetLeft, w: out.offsetWidth };
      const clamp = (v, w) => Math.max(0, Math.min(w, v));
      const proxy = { p: 0 };
      const draw = () => {
        const X = dir > 0 ? W * (1 - proxy.p) : W * proxy.p;
        if (dir > 0) {
          inc.style.clipPath = `inset(0 0 0 ${clamp(X - a.L, a.w)}px)`;
          out.style.clipPath = `inset(0 ${clamp(b.L + b.w - X, b.w)}px 0 0)`;
        } else {
          inc.style.clipPath = `inset(0 ${clamp(a.L + a.w - X, a.w)}px 0 0)`;
          out.style.clipPath = `inset(0 0 0 ${clamp(X - b.L, b.w)}px)`;
        }
      };
      draw();
      wipe = gsap.to(proxy, {
        p: 1, duration: 0.3, ease: 'power3.inOut', onUpdate: draw,
        onComplete: () => { retire(out); out.style.clipPath = ''; inc.style.clipPath = ''; wipe = null; },
      });
    });
  }

  function writeCredit() {
    const o = entry(state.no);
    const m = state.manifest[String(state.no)];
    const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}<span class="visually-hidden"> (opens in a new tab)</span></a>`;
    if (plate.classList.contains('is-3d') && m) {
      const licence = m.license_url ? link(m.license_url, m.license) : esc(m.license);
      credit.innerHTML = `${m.same_object ? '' : `<em>${esc(plain(m.shows))} Not the object itself.</em>`}3D scan: ${esc(m.author)} · ${licence} · ${link(m.source, 'source')}`;
      return;
    }
    const c = state.credits[o.images[0]];
    if (!c) { credit.innerHTML = ''; return; }
    const licence = c.license_url ? link(c.license_url, c.license) : esc(c.license);
    credit.innerHTML = `Photo: ${esc(plain(c.author))} · ${licence} · ${link(c.source, 'Wikimedia Commons')}`;
  }

  // ---------- 3D scan (only objects listed in models/manifest.json) ----------
  const webgl = (() => {
    try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; }
  })();
  let view = null;
  try { view = localStorage.getItem('recordView'); } catch (e) { /* no storage */ }
  // the photo is the default (it is the object's real surface); the scan is shown when the
  // visitor asks for it, and that choice is kept
  const wantScan = () => view === '3d';
  let viewer = null;
  let viewerLoading = null;
  let scanToken = 0;
  let scanStarted = false;

  function getViewer() {
    if (viewer) return Promise.resolve(viewer);
    if (!viewerLoading) {
      viewerLoading = import('./scan.js').then((mod) => {
        viewer = mod.createViewer(scanBox, { onTurn: showPause });
        return viewer;
      });
    }
    return viewerLoading;
  }

  function showViewButtons(loading) {
    const scan = plate.classList.contains('is-3d');
    viewButtons.forEach((b) => {
      const pressed = b.dataset.view === '3d' ? (scan || loading) : !(scan || loading);
      b.setAttribute('aria-pressed', String(pressed));
    });
    const b3 = viewButtons.find((b) => b.dataset.view === '3d');
    b3.textContent = loading ? 'Loading' : '3D scan';
    b3.classList.toggle('is-loading', !!loading);
  }

  function showPause() {
    const show = plate.classList.contains('is-3d') && viewer && !reduceMotion.matches;
    pauseButton.hidden = !show;
    if (!show) return;
    const turning = viewer.isTurning();
    pauseButton.textContent = turning ? 'Pause' : 'Play';
    pauseButton.setAttribute('aria-label', turning ? 'Pause the turning scan' : 'Turn the scan');
  }

  async function showScan(no) {
    const token = ++scanToken;
    const m = state.manifest[String(no)];
    showViewButtons(true);
    try {
      const v = await getViewer();
      if (token !== scanToken) return;
      const loaded = await v.load(ROOT + m.model, m);
      if (!loaded || token !== scanToken || state.no !== no) return;
      scanBox.hidden = false;
      scanBox.tabIndex = 0;
      v.start();
      // the photo gives way to the scan of the same object
      const photo = layers[top];
      const done = () => {
        plate.classList.add('is-3d');
        if (hasGsap) gsap.set(photo, { clearProps: 'opacity,visibility' });
        showViewButtons(false); showPause(); writeCredit();
      };
      if (hasGsap && !reduceMotion.matches) {
        gsap.timeline({ onComplete: done })
          .fromTo(scanBox, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: 'power1.out' }, 0)
          .to(photo, { autoAlpha: 0, duration: 0.3, ease: 'power1.out' }, 0);
      } else done();
    } catch (err) {
      console.warn('The 3D scan could not be loaded', err);
      if (token === scanToken) { hideScan(); viewBox.hidden = true; }
    }
  }

  // fade: the scan gives way to the photo (the visitor chose "Photo"); otherwise at once
  function hideScan(fade = false) {
    ++scanToken;
    const wasShown = !scanBox.hidden;
    plate.classList.remove('is-3d');
    if (hasGsap) gsap.killTweensOf([scanBox, ...layers]);
    if (hasGsap) gsap.set(layers, { clearProps: 'opacity,visibility' });
    const finish = () => {
      scanBox.hidden = true;
      scanBox.tabIndex = -1;
      if (hasGsap) gsap.set(scanBox, { clearProps: 'opacity,visibility' });
      if (viewer) viewer.stop();
    };
    if (fade && wasShown && hasGsap && !reduceMotion.matches) {
      gsap.to(scanBox, { autoAlpha: 0, duration: 0.2, ease: 'power1.out', onComplete: finish });
    } else finish();
    showViewButtons(false);
    showPause();
    writeCredit();
  }

  // after a change of object: offer the scan when there is one, and show it if it is wanted
  function scanFor(no) {
    const m = state.manifest[String(no)];
    viewBox.hidden = !(m && webgl);
    if (!m || !webgl || !wantScan() || !scanStarted) { hideScan(); return; }
    showScan(no);
  }

  viewButtons.forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.view;
    try { localStorage.setItem('recordView', view); } catch (e) { /* no storage */ }
    scanStarted = true;
    if (view === '3d') showScan(state.no); else hideScan(true);
  }));
  pauseButton.addEventListener('click', () => {
    if (!viewer) return;
    viewer.setPaused(viewer.isTurning());
    showPause();
  });

  // ---------- the rail ----------
  rail.innerHTML = INVENTORY.map((o) =>
    `<li><button type="button" data-no="${o.no}" aria-label="${invNo(o.no)}, ${esc(plain(o.title))}" tabindex="-1">${invNo(o.no)}</button></li>`).join('');
  const railButtons = [...rail.querySelectorAll('button')];
  const mark = document.createElement('span');
  mark.className = 'rec__mark';
  mark.setAttribute('aria-hidden', 'true');

  function markRail(no, motion) {
    railButtons.forEach((b) => {
      const on = Number(b.dataset.no) === no;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.tabIndex = on ? 0 : -1;
    });
    const target = railButtons[no - 1];
    if (motion && window.Flip && mark.parentElement) {
      const flipState = Flip.getState(mark);
      target.appendChild(mark);
      Flip.from(flipState, { duration: 0.3, ease: 'power3.inOut' });
    } else {
      target.appendChild(mark);
    }
    $('rec-count').textContent = `${invNo(no)} / ${invNo(MAX)}`;
    stepButtons.forEach((b) => {
      const edge = Number(b.dataset.step) < 0 ? no === 1 : no === MAX;
      b.setAttribute('aria-disabled', String(edge));
    });
    // phones: keep the current number in view in the scrolling row (no page scroll), second
    // from the left, so the number cut at the right edge still shows the row goes on
    if (!wide.matches) {
      const item = target.parentElement;
      const left = item.offsetLeft - item.offsetWidth - 2;
      rail.scrollTo({ left, behavior: motion ? 'smooth' : 'auto' });
    }
  }

  rail.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-no]');
    if (b) go(Number(b.dataset.no), { reveal: true });
  });
  // previous / next at the ends of the rail (phones)
  const stepButtons = [...document.querySelectorAll('.rec__step')];
  stepButtons.forEach((b) => b.addEventListener('click', () => go(state.no + Number(b.dataset.step), { reveal: true })));

  // the title of the number under the pointer, on the rail's counter line
  const railNav = rail.closest('.rec__rail');
  function showPreview(b) {
    const no = Number(b.dataset.no);
    preload(no);
    preview.textContent = `${invNo(no)} ${titleOf(no)}`;
    preview.classList.add('is-on');
  }
  const hidePreview = () => preview.classList.remove('is-on');
  rail.addEventListener('pointerover', (e) => {
    const b = e.target.closest('button[data-no]');
    if (b && e.pointerType === 'mouse') showPreview(b);
  });
  rail.addEventListener('pointerleave', hidePreview);
  rail.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) showPreview(e.target); });
  rail.addEventListener('focusout', hidePreview);

  // ---------- changing object ----------
  let tl = null;

  function syncURL(no) {
    const url = new URL(window.location.href);
    url.searchParams.set('no', String(no));
    history.replaceState(null, '', url);
  }

  // after a change the visitor asked for, the number and title are brought into view when
  // they are off screen (phones: the rail sits at the bottom, the head may be far above)
  function revealHead() {
    const head = section.querySelector('.rec__head');
    const header = document.querySelector('.site-header');
    const top = header ? header.offsetHeight : 72;
    const r = head.getBoundingClientRect();
    const bottom = railNav.getBoundingClientRect().top;
    if (r.top >= top && r.bottom <= bottom) return;
    window.scrollTo({ top: Math.max(0, window.scrollY + r.top - top - 12), behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }

  function go(no, { animate = true, reveal = false } = {}) {
    no = Math.max(1, Math.min(MAX, no));
    if (no === state.no) return;
    const dir = no > state.no ? 1 : -1;
    // a change still running finishes at once, and this one has no motion
    let motion = animate && hasGsap && !reduceMotion.matches;
    if (tl && tl.isActive()) { tl.progress(1); motion = false; }
    state.no = no;
    markRail(no, motion);
    syncURL(no);
    if (reveal) revealHead();
    hidePreview();
    // leaving a scan: the plate is cleared under it, so the next photo is wiped onto an empty plate
    if (!scanBox.hidden) {
      retire(layers[top]);
      imgOf(layers[top]).removeAttribute('src');
      hideScan();
    } else { ++scanToken; showViewButtons(false); } // a scan still loading for the last object is dropped

    if (!motion) {
      fill(no);
      photoNow(no);
      writeCredit();
      announce(no);
      scanFor(no);
      settle(no);
      return;
    }

    const OUT = 0.1;
    tl = gsap.timeline({
      onComplete: () => {
        gsap.set([...slots, numberEl], { clearProps: 'transform,opacity,visibility' });
        scanFor(no);
        settle(no);
      },
    });
    // the values leave towards where the visitor came from; the number rolls out
    tl.to(slots, { autoAlpha: 0, x: -8 * dir, duration: OUT, ease: 'power1.in' }, 0)
      .to(numberEl, { yPercent: -100 * dir, duration: OUT, ease: 'power2.in' }, 0);
    photoWipe(no, dir);
    // at the turning point the frame takes the new values
    tl.add(() => { fill(no); writeCredit(); announce(no); }, OUT)
      .fromTo(numberEl, { yPercent: 100 * dir }, { yPercent: 0, duration: 0.24, ease: 'power3.out', immediateRender: false }, OUT)
      .fromTo(slots, { autoAlpha: 0, x: 8 * dir }, {
        autoAlpha: 1, x: 0, duration: 0.22, ease: 'power3.out', stagger: { amount: 0.06 }, immediateRender: false,
      }, OUT);
  }

  // once an object is in place, the photos next to it are fetched so stepping is instant
  function settle(no) { preload(no - 1); preload(no + 1); }

  // arrow keys step through the record while it is on screen; in the rail they move along it
  let inView = true;
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { rootMargin: '-25% 0px -25% 0px' }).observe(section);

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    const t = e.target;
    const inRail = rail.contains(t);
    if (!inRail) {
      if (e.key === 'Home' || e.key === 'End' || !inView) return;
      if (t.closest && t.closest('input, textarea, select, [contenteditable="true"], .rec__scan')) return;
    }
    e.preventDefault();
    let n = state.no + (e.key === 'ArrowRight' ? 1 : -1);
    if (e.key === 'Home') n = 1;
    if (e.key === 'End') n = MAX;
    go(n, { animate: !e.repeat, reveal: true });
    if (inRail) railButtons[state.no - 1].focus();
  });

  // a sideways swipe on the photo or the record steps too (touch only; the scan turns instead)
  function swipe(el) {
    let id = null;
    let sx = 0;
    let sy = 0;
    let st = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || id !== null) return;
      if (e.target.closest('.rec__scan')) return;
      id = e.pointerId; sx = e.clientX; sy = e.clientY; st = performance.now();
    });
    el.addEventListener('pointerup', (e) => {
      if (e.pointerId !== id) return;
      id = null;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      const speed = Math.abs(dx) / Math.max(1, performance.now() - st);
      if (Math.abs(dx) > Math.abs(dy) * 1.5 && (Math.abs(dx) > 60 || (Math.abs(dx) > 24 && speed > 0.4))) {
        go(state.no + (dx < 0 ? 1 : -1), { reveal: true });
      }
    });
    el.addEventListener('pointercancel', () => { id = null; });
  }
  swipe(plate);
  swipe(section.querySelector('.rec__record'));

  // ---------- start ----------
  photoNow(state.no);
  markRail(state.no, false);
  ready.then(() => {
    fill(state.no);
    writeCredit();
    viewBox.hidden = !(state.manifest[String(state.no)] && webgl);
    settle(state.no);
    // the scan only after the photo has painted and the page has loaded
    const begin = () => { scanStarted = true; if (state.manifest[String(state.no)]) scanFor(state.no); };
    const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 1200 }) : setTimeout(begin, 200));
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
  });
  reduceMotion.addEventListener?.('change', showPause);

  // site.js sends [data-start-tour] links to "Object-page.html" relative to the page; this
  // proposal sits two folders down, so the same start is done here with the right path
  // (not needed once the layout is the real index.html)
  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('[data-start-tour]');
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('tourData')) || {}; } catch (err) { /* nothing saved */ }
    try {
      localStorage.removeItem('currentIndex');
      localStorage.setItem('tourData', JSON.stringify({
        tourName: link.dataset.startTour || 'Timeline Tour',
        length: saved.length || 'short',
        complexity: saved.complexity || 'fun',
      }));
    } catch (err) { /* no storage */ }
    window.location.href = `${ROOT}Object-page.html`;
  }, true);
})();
