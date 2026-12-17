// Home proposal B, "Routes": where the thirty objects were taken from (left), where they were
// taken to (right), one curve per object between them. Needs inventory.js (INVENTORY, PLACES,
// invNo), GSAP + DrawSVGPlugin, and ../../perspectives.json for each object's status.
//
// When the diagram scrolls into view (ScrollTrigger, once) the curves are drawn in the order the
// objects were taken (the year in how.label; objects with no year last), so the cities fill up;
// then, for each returned object, a short stroke runs back along its route, its tick in the city
// empties and "returned <year>" appears by its place of origin. Every route ends as a plain solid
// hairline. One timeline, with Play / Pause / Replay; prefers-reduced-motion shows the finished
// diagram. At rest the object in front of the ring above (hero.js) is selected, so one route,
// its photo and its story are shown next to the diagram, and it changes with the ring. Phones
// get a list.

(function () {
  const ROOT = '../../';
  const svgNS = 'http://www.w3.org/2000/svg';
  const diagram = document.getElementById('routes-diagram');
  const fromBox = document.getElementById('routes-from');
  const toBox = document.getElementById('routes-to');
  const svg = document.getElementById('routes-svg');
  const pathsBox = document.getElementById('routes-paths');
  const pulseBox = document.getElementById('routes-pulses');
  const listBox = document.getElementById('routes-list');
  const slot = document.querySelector('.routes__slot');
  const section = document.querySelector('.routes');
  const controls = document.querySelector('.routes__controls');
  const playBtn = document.querySelector('.routes__play');
  const yearOut = document.querySelector('.routes__year');
  if (!diagram || typeof INVENTORY === 'undefined') return;

  // ---------- data ----------

  // the site's texts use en dashes in date ranges; this page shows hyphens
  const clean = (s) => String(s || '').replace(/[\u2013\u2014]/g, '-');
  // "Benin City (Kingdom of Benin), Nigeria" -> "Benin City"; "Troy (Hisarlık, Ottoman Empire), Türkiye" -> "Troy"
  const shortPlace = (label) => label.replace(/\s*\([^)]*\)/g, '').split(',')[0].trim();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // the year an object was taken: the first four-digit year in how.label ("1990s" counts as 1990);
  // only used to order the drawing and for the year shown while it draws
  function takenYear(o) {
    const m = o.how.label.match(/\b(\d{4})(s?)\b/);
    if (m) return { year: +m[1], text: `Taken ${m[1]}${m[2]}` };
    const c = o.how.label.match(/\b(\d{1,2}(?:st|nd|rd|th) century)\b/);
    return { year: null, text: c ? `Taken in the ${c[1]}` : 'Taken, no date given' };
  }
  // the first year in INVENTORY.returned ("Returned 1902 (France) and 1921 (Germany)" -> 1902)
  const returnYear = (o) => {
    const m = o.returned && o.returned.match(/\d{4}/);
    return m ? +m[0] : null;
  };


  const SEVERAL = 'several';
  const placeKey = (to) => (to ? Object.keys(PLACES).find((k) => PLACES[k] === to) : SEVERAL);
  const objects = INVENTORY.map((o) => {
    const t = takenYear(o);
    return {
      ...o,
      year: t.year,
      yearText: t.text,
      place: shortPlace(o.from.label),
      key: placeKey(o.to),
      city: o.to ? shortPlace(o.to.label) : 'Several museums',
      backYear: returnYear(o),
    };
  });
  const byNo = Object.fromEntries(objects.map((o) => [o.no, o]));

  // drawing order: year taken, ties by inventory number, no year last
  const byYear = (a, b) => (a.year ?? 1e9) - (b.year ?? 1e9) || a.no - b.no;
  const takeOrder = [...objects].sort(byYear);
  const returnOrder = objects.filter((o) => o.returned).sort((a, b) => a.backYear - b.backYear || a.no - b.no);

  // cities they were taken to: most objects first; among the cities with one object, the ones
  // that still hold it before the ones whose object has gone back; "Several museums" (Nok) last
  const cities = {};
  for (const o of takeOrder) {
    (cities[o.key] ||= { key: o.key, name: o.city, label: o.to ? o.to.label : 'Several museums', items: [] }).items.push(o);
  }
  const cityList = Object.values(cities).sort((a, b) => {
    if (a.key === SEVERAL) return 1;
    if (b.key === SEVERAL) return -1;
    const formerA = a.items.every((o) => o.returned), formerB = b.items.every((o) => o.returned);
    return b.items.length - a.items.length || formerA - formerB || a.name.localeCompare(b.name);
  });
  for (const c of cityList) c.back = c.items.filter((o) => o.returned).length;

  // "3", "3, 2 since returned", "1, since returned"
  const backWords = (n, k) => (k ? `, ${k === n && n === 1 ? 'since returned' : `${k} since returned`}` : '');
  const countWords = (n, k) => `${n} ${n === 1 ? 'object' : 'objects'}${k ? `, ${k} since returned` : ''}`;

  // places of origin by region; inside a region in the order they were taken
  const REGIONS = ['Africa', 'Americas', 'Asia', 'Europe', 'Oceania'];
  const regions = REGIONS.map((r) => ({ name: r, items: takeOrder.filter((o) => o.region === r) }));
  // the ring on the first screen (hero.js) holds the objects in this same order
  window.archiveRegions = regions.map((r) => ({ name: r.name, nos: r.items.map((o) => o.no) }));

  // each object's status, also read by the first screen (hero.js), so it is fetched once
  let status = {};
  window.archiveStatus = fetch(ROOT + 'perspectives.json')
    .then((r) => r.json())
    .then((d) => d.objects || {})
    .catch(() => ({}));
  window.archiveStatus.then((s) => { status = s; render(); });
  function statusOf(o) {
    const s = status[o.no] && status[o.no].status;
    return s ? { label: clean(s.label), kind: s.kind } : null;
  }

  // ---------- the rows (real content: links and buttons) ----------

  const objHref = (o) => `${ROOT}Object-page.html?no=${o.no}`;

  fromBox.innerHTML = regions.map((r) => `
    <div class="group" style="--n: ${r.items.length}">
      <h4 class="group__name">${r.name}</h4>
      <ul>${r.items.map((o) => `
        <li><a class="origin" href="${objHref(o)}" data-no="${o.no}"><span class="origin__place">${esc(o.place)}</span>${o.returned ? ` <span class="origin__back">returned ${o.backYear}</span>` : ''} <span class="origin__no">${invNo(o.no)}</span><span class="visually-hidden">: ${esc(o.title)}, taken to ${esc(o.city)}</span></a></li>`).join('')}
      </ul>
    </div>`).join('');

  toBox.innerHTML = cityList.map((c) => {
    const n = c.items.length;
    return `
    <li class="holder${c.key === SEVERAL ? ' holder--several' : ''}" style="--n: ${n}" data-key="${c.key}">
      <button class="holder__btn" type="button" aria-pressed="false" aria-describedby="held-${c.key}">
        <span class="holder__ticks" aria-hidden="true">${c.items.map((o) => `<i data-no="${o.no}"></i>`).join('')}</span>
        <span class="holder__label"><span class="holder__name">${esc(c.name)}</span>${c.key === SEVERAL ? '' : `<span class="holder__count" aria-hidden="true"><span class="holder__n"></span><span class="holder__back">${backWords(n, c.back)}</span></span>`}</span>${c.key === SEVERAL ? '' : `<span class="visually-hidden">, ${countWords(n, c.back)}</span>`}
      </button>
      <span id="held-${c.key}" hidden>${c.items.map((o) => `${invNo(o.no)} ${esc(o.title)}, from ${esc(o.place)}${o.returned ? `, returned ${o.backYear}` : ''}`).join('; ')}</span>
    </li>`;
  }).join('');

  const originEls = Object.fromEntries([...fromBox.querySelectorAll('.origin')].map((a) => [a.dataset.no, a]));
  const holderEls = Object.fromEntries([...toBox.querySelectorAll('.holder')].map((li) => [li.dataset.key, li]));
  const tickEls = Object.fromEntries([...toBox.querySelectorAll('.holder__ticks i')].map((i) => [i.dataset.no, i]));
  const countEls = Object.fromEntries(cityList.map((c) => [c.key, holderEls[c.key].querySelector('.holder__n')]));
  const backEls = Object.fromEntries(cityList.map((c) => [c.key, holderEls[c.key].querySelector('.holder__back')]));

  // ---------- phones: the same data as a list, by city ----------

  listBox.innerHTML = cityList.map((c) => {
    const n = c.items.length;
    return `
    <section class="hlist__group${n === 1 ? ' hlist__group--single' : ''}${c.key === SEVERAL ? ' hlist__group--several' : ''}" aria-labelledby="hl-${c.key}" style="--n: ${n}">
      <h3 class="hlist__city" id="hl-${c.key}">${esc(c.name)}${c.key === SEVERAL ? '' : ` <span class="mono"><span aria-hidden="true">${n}${backWords(n, c.back)}</span><span class="visually-hidden">${countWords(n, c.back)}</span></span>`}</h3>
      <ul>${c.items.map((o) => `
        <li><a href="${objHref(o)}">
          <span class="hlist__obj"><span class="hlist__title">${esc(o.title)}</span>, from ${esc(o.place)}</span>
          <span class="hlist__meta mono">${invNo(o.no)}${o.returned ? ` <span class="hlist__back">returned ${o.backYear}</span>` : ''}</span>
        </a></li>`).join('')}
      </ul>
    </section>`;
  }).join('');

  // ---------- the curves ----------
  // one solid hairline per object; returned objects also get a short "pulse" stroke that runs
  // back along the route during the drawing and is gone at the end

  const mk = (tag, attrs, parent) => {
    const el = document.createElementNS(svgNS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    parent.appendChild(el);
    return el;
  };
  const curves = {};
  for (const o of objects) {
    curves[o.no] = {
      route: mk('path', { class: `route${o.returned ? ' is-back' : ''}`, 'data-no': o.no }, pathsBox),
      pulse: o.returned ? mk('path', { class: 'route-pulse' }, pulseBox) : null,
    };
  }
  // DrawSVG leaves stroke-dasharray / -dashoffset inline: removed once a drawing is over, so a
  // new size (new path lengths) never cuts a route short
  function clearDraw() {
    for (const o of objects) {
      const c = curves[o.no];
      [c.route, c.pulse].forEach((p) => { if (p) { p.style.removeProperty('stroke-dasharray'); p.style.removeProperty('stroke-dashoffset'); } });
      if (c.pulse) c.pulse.style.visibility = 'hidden';
    }
  }

  // positions come from the rows themselves: the curve leaves the middle of the origin row and
  // lands on the object's tick in the city's block (blocks are as tall as the city's count)
  function layout() {
    const box = svg.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const W = box.width;
    svg.setAttribute('viewBox', `0 0 ${W.toFixed(1)} ${box.height.toFixed(1)}`);
    for (const o of objects) {
      const r = originEls[o.no].getBoundingClientRect();
      const t = tickEls[o.no].getBoundingClientRect();
      const y0 = (r.top + r.height / 2 - box.top).toFixed(1);
      const y1 = (t.top + t.height / 2 - box.top).toFixed(1);
      const h = (W * 0.5).toFixed(1);
      const d = `M0 ${y0}C${h} ${y0} ${h} ${y1} ${W.toFixed(1)} ${y1}`;
      const c = curves[o.no];
      c.route.setAttribute('d', d);
      if (c.pulse) c.pulse.setAttribute('d', d);
    }
    return true;
  }

  // ---------- the drawing (GSAP) ----------

  const STEP = 0.15;   // between two removals
  const DRAW = 0.75;   // one removal
  const PAUSE = 0.5;   // before the returns
  const RSTEP = 0.32;  // between two returns
  const RDRAW = 0.8;   // one return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wide = window.matchMedia('(min-width: 1000px)');
  let tl = null;
  let events = [];
  const shown = {}; // last state written to the DOM, so sync() only touches what changes

  function build() {
    if (tl) tl.kill();
    events = [];
    tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' }, onUpdate: sync, onComplete: finish });
    takeOrder.forEach((o, i) => {
      const t = i * STEP;
      o.tTake = t;
      o.tArrive = t + DRAW * 0.92;
      events.push({ t, text: o.yearText });
      tl.fromTo(curves[o.no].route, { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: DRAW }, t);
    });
    const start = (takeOrder.length - 1) * STEP + DRAW + PAUSE;
    returnOrder.forEach((o, i) => {
      const t = start + i * RSTEP;
      o.tBack = t;
      events.push({ t, text: `Returned ${o.backYear}` });
      // a short stroke travels from the city back to the place of origin, then is gone
      const p = curves[o.no].pulse;
      gsap.set(p, { drawSVG: '0% 0%', visibility: 'visible' });
      tl.fromTo(p, { drawSVG: '86% 100%' }, { drawSVG: '0% 14%', duration: RDRAW, immediateRender: false }, t);
      tl.set(p, { drawSVG: '0% 0%' }, t + RDRAW);
    });
    for (const o of objects) if (!o.returned) o.tBack = Infinity;
    sync();
    return tl;
  }

  function set(key, el, cls, on) {
    if (shown[key] === on) return;
    shown[key] = on;
    el.classList.toggle(cls, on);
  }

  // the rows follow the timeline: a place lights up when its object is taken; a city's block
  // fills one tick per arrival and the count goes up; on a return the tick empties, the city
  // counts it as returned and "returned <year>" appears by the place of origin
  function sync() {
    const t = tl ? tl.time() : Infinity;
    const done = !tl || tl.progress() === 1;
    const now = done ? Infinity : t;
    for (const o of objects) {
      set(`o${o.no}`, originEls[o.no], 'is-drawn', now >= o.tTake);
      set(`i${o.no}`, tickEls[o.no], 'is-in', now >= o.tArrive);
      set(`b${o.no}`, tickEls[o.no], 'is-out', !!o.returned && now >= o.tBack + RDRAW * 0.15);
      set(`r${o.no}`, originEls[o.no], 'is-back', !!o.returned && now >= o.tBack + RDRAW * 0.9);
    }
    for (const c of cityList) {
      const k = c.items.filter((o) => now >= o.tArrive).length;
      if (shown[`c${c.key}`] !== k) {
        shown[`c${c.key}`] = k;
        holderEls[c.key].classList.toggle('is-drawn', k > 0);
        if (countEls[c.key]) countEls[c.key].textContent = k ? String(k) : '';
      }
      const b = c.items.filter((o) => o.returned && now >= o.tBack + RDRAW * 0.15).length;
      if (backEls[c.key] && shown[`k${c.key}`] !== b) {
        shown[`k${c.key}`] = b;
        // the words keep their room from the start (the column never changes width)
        backEls[c.key].textContent = backWords(c.items.length, b || c.back);
        backEls[c.key].classList.toggle('is-shown', b > 0);
      }
    }
    let text = '';
    if (!done) for (const e of events) if (e.t <= t) text = e.text;
    if (yearOut.textContent !== text) yearOut.textContent = text;
  }

  function finish() {
    clearDraw();
    sync();
    layout(); // land the curves again, in case a row moved a pixel
    setButton('replay');
  }

  function setButton(state) {
    playBtn.dataset.state = state;
    playBtn.textContent = { pause: 'Pause', play: 'Play', replay: 'Replay' }[state];
    playBtn.setAttribute('aria-label', { pause: 'Pause the routes', play: 'Play the routes', replay: 'Draw the routes again' }[state]);
  }
  playBtn.addEventListener('click', () => {
    const state = playBtn.dataset.state;
    if (state === 'pause') { tl.pause(); setButton('play'); }
    else if (state === 'play') { tl.play(); setButton('pause'); }
    else { layout(); build(); tl.play(0); setButton('pause'); }
  });

  function showFinished() {
    if (tl) tl.kill();
    tl = null;
    for (const o of objects) { o.tTake = -1; o.tArrive = -1; o.tBack = o.returned ? -1 : Infinity; }
    clearDraw();
    sync();
  }

  // the drawing starts when the diagram scrolls into view (once); until then the routes are
  // not drawn yet and the button offers Play
  const begun = () => tl && (tl.time() > 0 || tl.isActive());
  function begin() {
    if (!tl || begun()) return;
    tl.play(0);
    setButton('pause');
  }
  function start() {
    if (!layout()) return; // phones: no diagram
    if (window.gsap && window.DrawSVGPlugin && window.ScrollTrigger && !reduce.matches) {
      gsap.registerPlugin(DrawSVGPlugin, ScrollTrigger);
      build();
      controls.hidden = false;
      setButton('play');
      ScrollTrigger.create({ trigger: diagram, start: 'top 70%', once: true, onEnter: begin });
    } else {
      controls.hidden = true;
      showFinished();
    }
  }

  // the rows' positions depend on the fonts: start once they are in
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(start));

  // new size: a drawing under way jumps to its end (its lengths would no longer match); one
  // that has not begun is set up again with the new lengths
  let resizeFrame = 0;
  let started = false;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (!wide.matches) return;
      if (!started) { started = true; return; } // the first call is the initial layout
      if (tl && !begun()) { layout(); build(); return; }
      if (tl && tl.progress() < 1) tl.progress(1);
      layout();
    });
  }).observe(diagram);
  reduce.addEventListener?.('change', () => { if (reduce.matches) { controls.hidden = true; showFinished(); } });
  // the diagram can appear later (a phone turned sideways, a window made wider)
  wide.addEventListener?.('change', () => {
    if (wide.matches && !tl) requestAnimationFrame(() => { if (layout()) showFinished(); });
    render();
  });

  // ---------- pointer and keyboard: highlight one object or one city ----------
  // At rest one object is selected: the one in front of the ring above (001 until it turns), so
  // the object named on the first screen is carried down into the routes, one route followed end
  // to end, with its photo. Hover or focus replaces it; leaving brings it back.

  let rest = { type: 'obj', no: 1 };
  let hover = null;   // { type: 'obj', no } or { type: 'city', key }
  let pinned = null;  // a city chosen with a click / Enter stays highlighted
  let leaveTimer = 0;

  // the 960px display copies in images/display/ (same base name, always .jpg); the slot sits
  // below the first screen, so its photo is only fetched once the routes are in view (and only
  // where the slot is shown)
  let near = false;
  new IntersectionObserver(([e], io) => {
    if (!e.isIntersecting) return;
    near = true;
    io.disconnect();
    render();
  }, { rootMargin: '0px 0px -40px 0px' }).observe(section); // the section starts right at the fold: wait until it is really in view
  const imgCache = {};
  function photo(o) {
    const src = ROOT + 'images/display/' + o.images[0].split('/').pop().replace(/\.[a-z]+$/i, '.jpg');
    if (!imgCache[src]) {
      const img = new Image();
      img.decoding = 'async';
      img.alt = '';
      img.src = src;
      imgCache[src] = img;
    }
    return imgCache[src];
  }

  function render() {
    const active = hover || pinned;
    const sel = active || rest;
    // other routes dim only while the visitor points at something
    section.classList.toggle('is-focus', !!active);
    const onNos = new Set();
    let cityKey = null;
    if (sel.type === 'obj') { onNos.add(sel.no); cityKey = byNo[sel.no].key; }
    if (sel.type === 'city') { cityKey = sel.key; cities[sel.key].items.forEach((o) => onNos.add(o.no)); }
    for (const o of objects) {
      const on = onNos.has(o.no);
      curves[o.no].route.classList.toggle('is-on', on);
      originEls[o.no].classList.toggle('is-on', on);
      tickEls[o.no].classList.toggle('is-on', on);
    }
    // the highlighted routes are drawn last, over the others
    onNos.forEach((no) => pathsBox.appendChild(curves[no].route));
    for (const c of cityList) {
      holderEls[c.key].classList.toggle('is-on', c.key === cityKey);
      holderEls[c.key].querySelector('button').setAttribute('aria-pressed', String(!!pinned && pinned.key === c.key));
    }

    // the slot
    if (sel.type === 'obj') {
      const o = byNo[sel.no];
      const s = statusOf(o);
      const img = near && wide.matches ? photo(o) : null;
      slot.innerHTML = `
        <figure class="duotone slot__photo"></figure>
        <p class="slot__meta mono"><span>${invNo(o.no)}</span><span${s && s.kind === 'returned' ? ' class="slot__back"' : ''}>${s ? esc(s.label) : ''}</span></p>
        <p class="slot__title">${esc(o.title)}</p>
        <p class="slot__route">${esc(o.from.label)} <span aria-hidden="true">&gt;</span> ${esc(o.to ? o.to.label : 'several museums')}</p>
        <p class="slot__how">${esc(clean(o.how.label))}</p>${s && s.note ? `
        <p class="slot__how slot__note">${esc(s.note)}</p>` : ''}`;
      const fig = slot.querySelector('.slot__photo');
      if (!img) return;
      fig.appendChild(img);
      fig.classList.toggle('is-loading', !img.complete);
      if (!img.complete) img.addEventListener('load', () => fig.classList.remove('is-loading'), { once: true });
      return;
    }
    const c = cities[sel.key];
    const n = c.items.length;
    slot.innerHTML = `
      <p class="slot__meta mono"><span>${esc(c.label)}</span><span>${c.key === SEVERAL ? '' : countWords(n, c.back)}</span></p>
      <ol class="slot__list${n > 6 ? ' is-long' : ''}">${c.items.map((o) => `
        <li><span class="mono">${invNo(o.no)}</span><span>${esc(o.title)}<span class="slot__from">${esc(o.place)}${o.returned ? `, <span class="mono">returned ${o.backYear}</span>` : ''}</span></span></li>`).join('')}
      </ol>`;
  }

  function same(a, b) { return a && b && a.type === b.type && a.no === b.no && a.key === b.key; }
  function enter(sel) {
    clearTimeout(leaveTimer);
    if (same(hover, sel)) return;
    hover = sel;
    render();
  }
  // moving from one row to the next (or across the gap between two regions) fires leave then
  // enter: wait a moment before going back to the resting object, so the slot does not flicker
  function leave() {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => { hover = null; render(); }, 140);
  }

  for (const o of objects) {
    const a = originEls[o.no];
    const sel = { type: 'obj', no: o.no };
    a.addEventListener('pointerenter', () => enter(sel));
    a.addEventListener('pointerleave', leave);
    a.addEventListener('focus', () => enter(sel));
    a.addEventListener('blur', leave);
  }
  for (const c of cityList) {
    const b = holderEls[c.key].querySelector('button');
    const sel = { type: 'city', key: c.key };
    b.addEventListener('pointerenter', () => enter(sel));
    b.addEventListener('pointerleave', leave);
    b.addEventListener('focus', () => enter(sel));
    b.addEventListener('blur', leave);
    b.addEventListener('click', () => {
      pinned = pinned && pinned.key === c.key ? null : sel;
      render();
    });
  }
  // the ring turned: the panel follows, unless the visitor is pointing at something here
  let restFrame = 0;
  document.addEventListener('archive:front', (e) => {
    const no = e.detail && e.detail.no;
    if (!byNo[no] || rest.no === no) return;
    rest = { type: 'obj', no };
    if (hover || pinned) return;
    cancelAnimationFrame(restFrame);
    restFrame = requestAnimationFrame(render);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !(pinned || hover)) return;
    pinned = null;
    hover = null;
    render();
  });
  document.addEventListener('click', (e) => {
    if (pinned && !e.target.closest('.holder')) { pinned = null; render(); }
  });
  render();

  // ---------- "Start tour" links ----------
  // site.js sends every [data-start-tour] link to "Object-page.html", relative to the page; this
  // page sits two folders down, so it does the same here with the right path (only needed while
  // the proposal lives in proposals/)
  window.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('[data-start-tour]');
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('tourData')) || {}; } catch (err) {}
    localStorage.removeItem('currentIndex');
    localStorage.setItem('tourData', JSON.stringify({
      tourName: link.dataset.startTour || 'Timeline Tour',
      length: saved.length || 'short',
      complexity: saved.complexity || 'fun',
    }));
    window.location.href = ROOT + 'Object-page.html';
  }, true);
})();
