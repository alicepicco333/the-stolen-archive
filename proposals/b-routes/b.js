// Home proposal B, "Routes": where the thirty objects were taken from (left), where they are
// held (right), one curve per object between them. Needs inventory.js (INVENTORY, PLACES, invNo),
// GSAP + DrawSVGPlugin, and ../../perspectives.json for each object's status.
//
// On load the curves are drawn in the order the objects were taken (the year in how.label;
// objects with no year last), so the holding cities fill up; then the returned objects run back
// along their routes and their lines turn dotted. One timeline, with Pause / Play / Replay.
// prefers-reduced-motion shows the finished diagram. Phones get the same data as a list.

(function () {
  const ROOT = '../../';
  const svgNS = 'http://www.w3.org/2000/svg';
  const diagram = document.getElementById('routes-diagram');
  const fromBox = document.getElementById('routes-from');
  const toBox = document.getElementById('routes-to');
  const svg = document.getElementById('routes-svg');
  const masks = document.getElementById('routes-masks');
  const pathsBox = document.getElementById('routes-paths');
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
  // the label is only used to order the drawing and for the year shown while it draws
  function takenYear(o) {
    const m = o.how.label.match(/\b(\d{4})(s?)\b/);
    if (m) return { year: +m[1], text: `Taken ${m[1]}${m[2]}` };
    const c = o.how.label.match(/\b(\d{1,2}(?:st|nd|rd|th) century)\b/);
    return { year: null, text: c ? `Taken in the ${c[1]}` : 'Taken, no date given' };
  }
  const returnYear = (o) => {
    const m = o.returned && o.returned.match(/\d{4}/);
    return m ? +m[0] : null;
  };

  const placeKey = (to) => (to ? Object.keys(PLACES).find((k) => PLACES[k] === to) : 'various');
  const objects = INVENTORY.map((o) => {
    const t = takenYear(o);
    return {
      ...o,
      year: t.year,
      yearText: t.text,
      place: shortPlace(o.from.label),
      key: placeKey(o.to),
      city: o.to ? shortPlace(o.to.label) : 'Various museums',
      backYear: returnYear(o),
    };
  });
  const byNo = Object.fromEntries(objects.map((o) => [o.no, o]));

  // drawing order: year taken, ties by inventory number, no year last
  const byYear = (a, b) => (a.year ?? 1e9) - (b.year ?? 1e9) || a.no - b.no;
  const takeOrder = [...objects].sort(byYear);
  const returnOrder = objects.filter((o) => o.returned).sort((a, b) => a.backYear - b.backYear || a.no - b.no);

  // holding cities: most objects first; among the cities with one object, the ones that still
  // hold it before the ones whose object has gone back; "Various museums" (Nok) last
  const cities = {};
  for (const o of takeOrder) {
    (cities[o.key] ||= { key: o.key, name: o.city, label: o.to ? o.to.label : 'Various museums', items: [] }).items.push(o);
  }
  const cityList = Object.values(cities).sort((a, b) => {
    if (a.key === 'various') return 1;
    if (b.key === 'various') return -1;
    const formerA = a.items.every((o) => o.returned), formerB = b.items.every((o) => o.returned);
    return b.items.length - a.items.length || formerA - formerB || a.name.localeCompare(b.name);
  });
  // each object's slot in its city, in the order they arrived (top to bottom)
  for (const c of cityList) c.items.forEach((o, i) => { o.slot = i; });

  // places of origin by region; inside a region in the order they were taken
  const REGIONS = ['Africa', 'Americas', 'Asia', 'Europe', 'Oceania'];
  const regions = REGIONS.map((r) => ({ name: r, items: takeOrder.filter((o) => o.region === r) }));

  let status = {};
  fetch(ROOT + 'perspectives.json')
    .then((r) => r.json())
    .then((d) => { status = d.objects || {}; render(); })
    .catch(() => {});

  // ---------- the rows (real content: links and buttons) ----------

  const objHref = (o) => `${ROOT}Object-page.html?no=${o.no}`;

  fromBox.innerHTML = regions.map((r) => `
    <div class="group" style="--n: ${r.items.length}">
      <h3 class="group__name">${r.name}</h3>
      <ul>${r.items.map((o) => `
        <li><a class="origin" href="${objHref(o)}" data-no="${o.no}"><span class="origin__place">${esc(o.place)}</span> <span class="origin__no">${invNo(o.no)}</span><span class="visually-hidden">: ${esc(o.title)}, to ${esc(o.city)}${o.returned ? ', since returned' : ''}</span></a></li>`).join('')}
      </ul>
    </div>`).join('');

  toBox.innerHTML = cityList.map((c) => `
    <li class="holder" style="--n: ${c.items.length}" data-key="${c.key}">
      <button class="holder__btn" type="button" aria-pressed="false" aria-describedby="held-${c.key}">
        <span class="holder__ticks" aria-hidden="true">${c.items.map((o) => `<i data-no="${o.no}"></i>`).join('')}</span>
        <span class="holder__label"><span class="holder__name">${esc(c.name)}</span>${c.key === 'various' ? '' : `<span class="holder__count" aria-hidden="true"></span>`}</span>
        ${c.key === 'various' ? '' : `<span class="visually-hidden">, ${c.items.length} ${c.items.length === 1 ? 'object' : 'objects'}</span>`}
      </button>
      <span id="held-${c.key}" hidden>${c.items.map((o) => `${invNo(o.no)} ${esc(o.title)}, from ${esc(o.place)}${o.returned ? ', since returned' : ''}`).join('; ')}</span>
    </li>`).join('');

  const originEls = Object.fromEntries([...fromBox.querySelectorAll('.origin')].map((a) => [a.dataset.no, a]));
  const holderEls = Object.fromEntries([...toBox.querySelectorAll('.holder')].map((li) => [li.dataset.key, li]));
  const tickEls = Object.fromEntries([...toBox.querySelectorAll('.holder__ticks i')].map((i) => [i.dataset.no, i]));
  const countEls = Object.fromEntries(cityList.map((c) => [c.key, holderEls[c.key].querySelector('.holder__count')]));

  // ---------- phones: the same data as a list, by holding city ----------

  listBox.innerHTML = cityList.map((c) => `
    <section class="hlist__group${c.items.length === 1 ? ' hlist__group--single' : ''}" aria-labelledby="hl-${c.key}" style="--n: ${c.items.length}">
      <h2 class="hlist__city" id="hl-${c.key}">${esc(c.name)}${c.key === 'various' ? '' : ` <span class="mono">${c.items.length}<span class="visually-hidden"> ${c.items.length === 1 ? 'object' : 'objects'}</span></span>`}</h2>
      <ul>${c.items.map((o) => `
        <li><a href="${objHref(o)}">
          <span class="key${o.returned ? ' key--back' : ''}" aria-hidden="true"></span>
          <span class="hlist__route">${esc(o.place)} <span aria-hidden="true">&gt;</span><span class="visually-hidden"> to</span> ${esc(c.name)}</span>
          <span class="hlist__obj"><span class="mono">${invNo(o.no)}</span> ${esc(o.title)}${o.returned ? `<span class="hlist__back">${esc(clean(o.returned))}</span>` : ''}</span>
        </a></li>`).join('')}
      </ul>
    </section>`).join('');

  // ---------- the curves ----------
  // one dashed path per object; returned objects also get a dotted path. Each path is revealed
  // through a mask whose solid stroke DrawSVG draws, so the dashes and dots keep their pattern.

  const mk = (tag, attrs, parent) => {
    const el = document.createElementNS(svgNS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    parent.appendChild(el);
    return el;
  };
  const curves = {};
  for (const o of objects) {
    const c = { take: null, back: null, penTake: null, penBack: null };
    const m1 = mk('mask', { id: `mt-${o.no}`, maskUnits: 'userSpaceOnUse', x: '-10', y: '-10', width: '10000', height: '10000' }, masks);
    c.penTake = mk('path', { class: 'pen' }, m1);
    c.take = mk('path', { class: 'route route--take', 'data-no': o.no }, pathsBox);
    if (o.returned) {
      const m2 = mk('mask', { id: `mb-${o.no}`, maskUnits: 'userSpaceOnUse', x: '-10', y: '-10', width: '10000', height: '10000' }, masks);
      c.penBack = mk('path', { class: 'pen' }, m2);
      c.back = mk('path', { class: 'route route--back', 'data-no': o.no }, pathsBox);
    }
    curves[o.no] = c;
  }
  function useMasks(on) {
    for (const o of objects) {
      const c = curves[o.no];
      if (on) {
        c.take.setAttribute('mask', `url(#mt-${o.no})`);
        if (c.back) c.back.setAttribute('mask', `url(#mb-${o.no})`);
      } else {
        c.take.removeAttribute('mask');
        if (c.back) c.back.removeAttribute('mask');
      }
      // once the diagram is finished, a returned object shows only its dotted route
      c.take.classList.toggle('is-gone', !on && !!o.returned);
    }
  }

  // positions come from the rows themselves: the curve leaves the middle of the origin row and
  // lands on the object's slot in the city's block (blocks are as tall as the city's count)
  function layout() {
    const box = svg.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const W = box.width;
    svg.setAttribute('viewBox', `0 0 ${W.toFixed(1)} ${box.height.toFixed(1)}`);
    for (const o of objects) {
      const r = originEls[o.no].getBoundingClientRect();
      const t = tickEls[o.no].getBoundingClientRect();
      const y0 = r.top + r.height / 2 - box.top;
      const y1 = t.top + t.height / 2 - box.top;
      const d = `M0 ${y0.toFixed(1)}C${(W * 0.5).toFixed(1)} ${y0.toFixed(1)} ${(W * 0.5).toFixed(1)} ${y1.toFixed(1)} ${W.toFixed(1)} ${y1.toFixed(1)}`;
      const c = curves[o.no];
      [c.take, c.penTake, c.back, c.penBack].forEach((p) => p && p.setAttribute('d', d));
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
  const wide = window.matchMedia('(min-width: 960px)');
  let tl = null;
  let events = [];
  const shown = {}; // last state written to the DOM, so sync() only touches what changes

  function build() {
    if (tl) tl.kill();
    useMasks(true);
    events = [];
    tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' }, onUpdate: sync, onComplete: finish });
    takeOrder.forEach((o, i) => {
      const t = i * STEP;
      o.tTake = t;
      o.tArrive = t + DRAW * 0.92;
      events.push({ t, text: o.yearText });
      tl.fromTo(curves[o.no].penTake, { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: DRAW }, t);
    });
    const start = (takeOrder.length - 1) * STEP + DRAW + PAUSE;
    returnOrder.forEach((o, i) => {
      const t = start + i * RSTEP;
      o.tBack = t;
      events.push({ t, text: `Returned ${o.backYear}` });
      // the dashed removal shrinks back toward the place of origin while the dotted line follows it
      tl.to(curves[o.no].penTake, { drawSVG: '0% 0%', duration: RDRAW }, t);
      tl.fromTo(curves[o.no].penBack, { drawSVG: '100% 100%' }, { drawSVG: '0% 100%', duration: RDRAW }, t);
    });
    for (const o of objects) if (!o.returned) o.tBack = Infinity;
    // the objects in the timeline also hold the start state, so the first frame is right
    sync();
    return tl;
  }

  function set(key, el, cls, on) {
    if (shown[key] === on) return;
    shown[key] = on;
    el.classList.toggle(cls, on);
  }

  // the rows follow the timeline: a place lights up when its object is taken, a city's block
  // fills one tick per arrival (dotted once the object has gone back), the count goes up
  function sync() {
    const t = tl ? tl.time() : Infinity;
    const done = !tl || tl.progress() === 1;
    const now = done ? Infinity : t;
    for (const o of objects) {
      set(`o${o.no}`, originEls[o.no], 'is-drawn', now >= o.tTake);
      set(`i${o.no}`, tickEls[o.no], 'is-in', now >= o.tArrive);
      set(`b${o.no}`, tickEls[o.no], 'is-out', !!o.returned && now >= o.tBack + RDRAW * 0.4);
    }
    for (const c of cityList) {
      const k = c.items.filter((o) => now >= o.tArrive).length;
      if (shown[`c${c.key}`] !== k) {
        shown[`c${c.key}`] = k;
        holderEls[c.key].classList.toggle('is-drawn', k > 0);
        if (countEls[c.key]) countEls[c.key].textContent = k ? String(k) : '';
      }
    }
    let text = '';
    if (!done) for (const e of events) if (e.t <= t) text = e.text;
    if (yearOut.textContent !== text) yearOut.textContent = text;
  }

  function finish() {
    useMasks(false);
    sync();
    layout(); // the rows may have moved a pixel while the counts changed: land the curves again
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
    useMasks(false);
    sync();
  }

  function start() {
    if (!layout()) return; // phones: no diagram
    if (window.gsap && window.DrawSVGPlugin && !reduce.matches) {
      gsap.registerPlugin(DrawSVGPlugin);
      build();
      controls.hidden = false;
      setButton('pause');
      tl.play(0);
    } else {
      controls.hidden = true;
      showFinished();
    }
  }

  // the rows' positions depend on the fonts: start once they are in
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(start));

  // new size: a drawing under way jumps to its end (its lengths would no longer match)
  let resizeFrame = 0;
  let started = false;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (!wide.matches) return;
      if (!started) { started = true; return; } // the first call is the initial layout
      if (tl && tl.progress() < 1) tl.progress(1);
      layout();
    });
  }).observe(diagram);
  reduce.addEventListener?.('change', () => { if (reduce.matches) { controls.hidden = true; showFinished(); } });
  // the diagram can appear later (a phone turned sideways, a window made wider)
  wide.addEventListener?.('change', () => { if (wide.matches && !tl) requestAnimationFrame(() => { if (layout()) showFinished(); }); });

  // ---------- pointer and keyboard: highlight one object or one city ----------

  let hover = null;   // { type: 'obj', no } or { type: 'city', key }
  let pinned = null;  // a city chosen with a click / Enter stays highlighted
  let leaveFrame = 0;

  const imgCache = {};
  function photo(o) {
    const src = ROOT + o.images[0];
    if (!imgCache[src]) {
      const img = new Image();
      img.decoding = 'async';
      img.alt = '';
      img.src = src;
      imgCache[src] = img;
    }
    return imgCache[src];
  }

  function statusLine(o) {
    if (o.returned) return `<span class="slot__back">${esc(clean(o.returned))}</span>`;
    const s = status[o.no] && status[o.no].status;
    return s ? esc(clean(s.label)) : '';
  }

  function render() {
    const sel = hover || pinned;
    section.classList.toggle('is-focus', !!sel);
    const onNos = new Set();
    let cityKey = null;
    if (sel && sel.type === 'obj') { onNos.add(sel.no); cityKey = byNo[sel.no].key; }
    if (sel && sel.type === 'city') { cityKey = sel.key; cities[sel.key].items.forEach((o) => onNos.add(o.no)); }
    for (const o of objects) {
      const on = onNos.has(o.no);
      curves[o.no].take.classList.toggle('is-on', on);
      if (curves[o.no].back) curves[o.no].back.classList.toggle('is-on', on);
      originEls[o.no].classList.toggle('is-on', on);
      tickEls[o.no].classList.toggle('is-on', on);
    }
    // the highlighted routes are drawn last, over the others
    onNos.forEach((no) => {
      pathsBox.appendChild(curves[no].take);
      if (curves[no].back) pathsBox.appendChild(curves[no].back);
    });
    for (const c of cityList) {
      holderEls[c.key].classList.toggle('is-on', c.key === cityKey);
      holderEls[c.key].querySelector('button').setAttribute('aria-pressed', String(!!pinned && pinned.key === c.key));
    }

    // the slot
    if (!sel) {
      slot.innerHTML = '<p class="slot__hint">Point at a place or a city, or move to it with Tab, to see its objects.</p>';
      return;
    }
    if (sel.type === 'obj') {
      const o = byNo[sel.no];
      const img = photo(o);
      slot.innerHTML = `
        <figure class="duotone slot__photo"></figure>
        <p class="slot__meta mono"><span>${invNo(o.no)}</span><span>${statusLine(o)}</span></p>
        <p class="slot__title">${esc(o.title)}</p>
        <p class="slot__route">${esc(o.from.label)} <span aria-hidden="true">&gt;</span> ${esc(o.to ? o.to.label : 'various museums')}</p>
        <p class="slot__how">${esc(clean(o.how.label))}</p>`;
      const fig = slot.querySelector('.slot__photo');
      fig.appendChild(img);
      fig.classList.toggle('is-loading', !img.complete);
      if (!img.complete) img.addEventListener('load', () => fig.classList.remove('is-loading'), { once: true });
      return;
    }
    const c = cities[sel.key];
    const n = c.items.length;
    slot.innerHTML = `
      <p class="slot__meta mono"><span>${esc(c.label)}</span><span>${c.key === 'various' ? '' : `${n} ${n === 1 ? 'object' : 'objects'}`}</span></p>
      <ol class="slot__list">${c.items.map((o) => `
        <li><span class="mono">${invNo(o.no)}</span><span>${esc(o.title)}<span class="slot__from">${esc(o.place)}${o.returned ? `, <span class="slot__back">since returned</span>` : ''}</span></span></li>`).join('')}
      </ol>`;
  }

  function enter(sel) {
    clearTimeout(leaveFrame);
    if (hover && sel && hover.type === sel.type && hover.no === sel.no && hover.key === sel.key) return;
    hover = sel;
    render();
  }
  // moving from one row to the next (or across the gap between two regions) fires leave then
  // enter: wait a moment before going idle, so the slot does not flash empty
  function leave() {
    clearTimeout(leaveFrame);
    leaveFrame = setTimeout(() => { hover = null; render(); }, 140);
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
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !(pinned || hover)) return;
    pinned = null;
    hover = null;
    render();
  });
  document.addEventListener('click', (e) => {
    if (pinned && !e.target.closest('.holder')) { pinned = null; render(); }
  });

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
