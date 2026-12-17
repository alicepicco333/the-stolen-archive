// Proposal C, "Time away": the first screen is a chart with one line per object, from the year
// it was taken to the year it went back, or to today. The chart is a real table (number, object,
// taken, back, status) with the drawn lines aria-hidden; on phones the same table is a list.
// Needs inventory.js (INVENTORY), timeline.js (eras) and ../../perspectives.json; GSAP draws the
// lines in once per visit (skipped with reduced motion, on phones and without GSAP).

(function () {
  'use strict';
  if (typeof INVENTORY === 'undefined') return;

  const ROOT = '../../';
  // the object in the panel when nothing is pointed at or focused (desktop)
  const DEFAULT_NO = '1';

  // ---------- scale ----------
  // 1200 to 1750 is drawn ten times shorter than 1750 to today: only three objects left before
  // 1750 (1204, 1519-1596, 1648), the other removals fall between 1770 and 1945.
  const NOW = Math.max(2026, new Date().getFullYear());
  const Y0 = 1200;
  const BREAK = 1750;
  const SHRINK = 10;
  const SHORT = (BREAK - Y0) / SHRINK;
  const UNITS = SHORT + (NOW - BREAK);
  const pct = (y) => ((y <= BREAK ? (y - Y0) / SHRINK : SHORT + (y - BREAK)) / UNITS) * 100;
  const yearAt = (p) => {
    const u = (p / 100) * UNITS;
    return Math.round(u <= SHORT ? Y0 + u * SHRINK : BREAK + (u - SHORT));
  };
  const at = (n) => `${n.toFixed(3)}%`;

  // ---------- text ----------
  // the data files write year ranges with an en dash; this page uses hyphens only
  const clean = (s) => String(s == null ? '' : s).replace(/\s+[\u2013\u2014]\s+/g, ' - ').replace(/[\u2013\u2014]/g, '-');
  const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const no3 = (n) => String(n).padStart(3, '0');

  // ---------- years ----------
  // "1897" -> [1897, 1897]; "1801-1812" (en dash in the data) -> [1801, 1812]; a decade ("1930s") is not a year
  const YEARS = /\b(\d{4})(?:\s*[\u2013-]\s*(\d{4}))?\b/g;
  const spans = (text) => [...String(text || '').matchAll(YEARS)].map((m) => [+m[1], +(m[2] || m[1])]);
  const span = ([a, b]) => (a === b ? String(a) : `${a}-${b}`);
  const joinAnd = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');

  // Where how.label cannot be read as years, or the site's other texts say more.
  // segs: { from: [year, year], to: [year, year] | null (still away), vague: year not known
  // exactly, track: 1 = a second line under the first, for an object taken again by a new holder }
  const OVERRIDES = {
    // how.label: "Dug up illegally and sold abroad, above all from the 1990s"
    10: { unknown: true, taken: 'above all from the 1990s', back: 'some pieces' },
    // how.label: "Taken by European diplomats and travellers in the 19th century; others later looted and sold"
    11: { unknown: true, taken: '19th century, and later', back: 'one fragment' },
    // inventory.js: "Returned to Hawaiʻi in 2016, permanently in 2020": back in Hawaiʻi from 2016
    // (a long-term loan, made permanent in 2020), so the line ends in 2016
    24: { segs: [{ from: [1779, 1779], to: [2016, 2016] }], back: '2016, permanently 2020' },
    // perspectives.json: "It reached Europe after the Spanish conquest of 1519-1521" and
    // "was recorded in 1596 in the collection of Archduke Ferdinand II at Ambras Castle"
    25: {
      segs: [{ from: [1519, 1596], vague: true, to: null }],
      taken: 'between 1519 and 1596',
      howNote: 'Recorded at Ambras Castle in 1596.',
    },
    // perspectives.json: taken from Constantinople by Venice in 1204, "never been reversed";
    // taken from Venice by Napoleon in 1797 and returned to Venice in 1815
    27: {
      segs: [{ from: [1204, 1204], to: null }, { from: [1797, 1797], to: [1815, 1815], track: 1 }],
      taken: '1204 and 1797',
      back: '1815, to Venice',
      backLong: 'Back in Venice from Paris in 1815; never returned to Constantinople.',
      status: 'Kept in Venice',
      held: true,
    },
    // perspectives.json: central panels taken in 1794, wings bought by Prussia in 1821, the whole
    // altarpiece seized in 1942; "Its return in 1815, 1920 and 1945"
    28: {
      segs: [{ from: [1794, 1794], to: [1815, 1815] }, { from: [1821, 1821], to: [1920, 1920] }, { from: [1942, 1942], to: [1945, 1945] }],
      taken: '1794, 1821 and 1942',
      back: '1815, 1920 and 1945',
      backLong: 'Returned to Ghent in 1815, 1920 and 1945',
    },
  };

  function segmentsOf(o) {
    const ov = OVERRIDES[o.no] || {};
    if (ov.unknown) return null;
    if (ov.segs) return ov.segs;
    const back = o.returned ? spans(o.returned) : [];
    // returned in stages ("1902 and 1921", "2014-2021"): a short mark at the first year, the
    // closing mark at the last, the line runs on between them
    const to = back.length ? [back[0][0], back[back.length - 1][1]] : null;
    let taken = spans(o.how.label);
    let decade = false;
    if (!taken.length) {
      const m = o.how.label.match(/\b(\d{3}0)s\b/); // "1930s": drawn dashed over the decade
      if (m) { taken = [[+m[1], +m[1] + 9]]; decade = true; }
    }
    if (!taken.length) return null;
    // two removals with no return (Priam's Treasure): both lines run to today
    return taken.map((from, i) => ({ from, vague: decade, decade, to: i === taken.length - 1 ? to : null, track: i ? 1 : 0 }));
  }

  // status in the narrow column: perspectives.json's label up to " · " ("Contested · in talks" ->
  // "Contested"); the full label is in the panel
  const shortStatus = (st, ov) => {
    if (ov.status) return ov.status;
    const s = clean(st.label || st.kind || '').split(' \u00b7 ')[0];
    return s === 'No formal claim found' ? 'No formal claim' : s;
  };

  // ---------- markup ----------
  function segHTML(s, yearLabel) {
    const a = pct(s.from[0]);
    const a2 = pct(s.from[1]);
    const b = s.to ? pct(s.to[1]) : 100;
    const b0 = s.to ? pct(s.to[0]) : b;
    const start = s.vague ? a2 : a;
    let h = `<span class="seg seg--t${s.track || 0}">`;
    if (s.vague) h += `<i class="seg__vague" style="left:${at(a)};width:${at(a2 - a)}"></i>`;
    h += `<i class="seg__line" style="left:${at(start)};width:${at(b - start)}"></i>`;
    if (!s.vague && a2 > a) h += `<i class="seg__span" style="left:${at(a)};width:${at(a2 - a)}"></i>`;
    if (!s.vague) h += `<i class="seg__dot" style="left:${at(a)}"></i>`;
    if (s.to && b > b0) h += `<i class="seg__end seg__end--part" style="left:${at(b0)}"></i>`;
    if (s.to) h += `<i class="seg__end" style="left:${at(b)}"></i>`;
    if (yearLabel) h += `<b class="seg__year" style="left:${at(b)}">${yearLabel}</b>`;
    return `${h}</span>`;
  }

  function barHTML(segs) {
    // a row whose lines all end gets the year of its last return printed after the line
    const closed = segs.every((s) => s.to);
    const last = closed ? Math.max(...segs.map((s) => s.to[1])) : null;
    return segs.map((s) => segHTML(s, closed && s.to[1] === last ? last : null)).join('');
  }

  function rowHTML(it) {
    const { o, segs } = it;
    const away = it.back === 'still away';
    return `<tr class="tc__row${segs && segs.some((s) => s.track) ? ' has-tracks' : ''}" role="row" data-no="${o.no}">
      <td class="tc__no" role="cell">${no3(o.no)}</td>
      <th class="tc__title" role="rowheader" scope="row"><a href="${ROOT}Object-page.html?no=${o.no}">${esc(o.title)}</a></th>
      <td class="tc__taken" role="cell"><span class="tc__pre" aria-hidden="true">taken </span>${esc(it.taken)}</td>
      <td class="tc__back" role="cell">${away ? 'still away' : `<span class="tc__pre" aria-hidden="true">back </span>${esc(it.back)}`}</td>
      <td class="tc__status" role="cell"><span class="st ${it.returned ? 'st--returned' : 'st--held'}">${esc(it.status)}</span></td>
      ${segs ? `<td class="tc__bar" aria-hidden="true"><span class="tc__track">${barHTML(segs)}</span></td>` : ''}
    </tr>`;
  }

  // ---------- page ----------
  const $ = (id) => document.getElementById(id);
  const section = document.querySelector('.tc');
  const chart = $('tc-chart');
  const table = $('tc-table');
  const rowsEl = $('tc-rows');
  const unknownEl = $('tc-unknown');
  const erasEl = $('tc-eras');
  const slot = $('tc-slot');
  const slotObject = $('slot-object');
  const slotEra = $('slot-era');
  const grid = $('tc-grid');
  const band = $('tc-band');
  const guides = $('tc-guides');
  const axis = $('tc-axis');
  const cursorYear = $('tc-cursor-year');
  const playBtn = $('tc-play');
  const miniAxis = $('tc-miniaxis');
  const plot = $('tc-plot');
  const desktop = window.matchMedia('(min-width: 801px)');

  const items = new Map();

  fetch(`${ROOT}perspectives.json`)
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((data) => build((data && data.objects) || {}));

  function build(P) {
    const all = INVENTORY.map((o) => {
      const ov = OVERRIDES[o.no] || {};
      const segs = segmentsOf(o);
      const st = (P[o.no] && P[o.no].status) || { kind: o.returned ? 'returned' : '', label: o.returned ? 'Returned' : '', text: '' };
      const backYears = o.returned ? spans(o.returned).map(span) : [];
      const it = {
        o, segs, st, ov,
        status: shortStatus(st, ov),
        returned: st.kind === 'returned' && !ov.held,
        taken: ov.taken || (segs ? joinAnd(segs.map((s) => (s.decade ? `${s.from[0]}s` : span(s.from)))) : ''),
        back: ov.back || (backYears.length ? joinAnd(backYears) : 'still away'),
      };
      items.set(String(o.no), it);
      return it;
    });

    const dated = all.filter((it) => it.segs).sort((a, b) => a.segs[0].from[0] - b.segs[0].from[0] || a.o.no - b.o.no);
    const undated = all.filter((it) => !it.segs);

    section.style.setProperty('--rows', dated.length);
    rowsEl.innerHTML = dated.map(rowHTML).join('');
    unknownEl.innerHTML = undated.length
      ? `<tr class="tc__unknown-head" role="row"><th role="rowheader" scope="rowgroup" colspan="5">Date not known</th></tr>${undated.map(rowHTML).join('')}`
      : '';

    buildAxis();
    buildEras();
    wireRows();
    render();
    setupMotion();
  }

  // ---------- axis, gridlines, phone axis ----------
  function buildAxis() {
    // 2000 keeps its gridline but no label: it would touch "today"; no label between 1200 and
    // the break at 1750, where the shortened scale leaves no room
    const ticks = [1200, 1750, 1800, 1850, 1900, 1950];
    grid.innerHTML = [1750, 1800, 1850, 1900, 1950, 2000]
      .map((y) => `<i class="${y === BREAK ? 'is-break' : ''}" style="left:${at(pct(y))}"></i>`).join('');
    axis.innerHTML = ticks.map((y, i) => `<span class="tick${i === 0 ? ' tick--first' : ''}" style="left:${at(pct(y))}">${y}</span>`).join('')
      + `<span class="tick tick--last" style="left:100%">today</span>`
      + `<span class="tc__break" style="left:${at(pct(BREAK))}"></span>`
      + `<span class="tc__axis-note">Before 1750 the scale is ten times shorter</span>`;
    miniAxis.innerHTML = [1200, 1750, 1900].map((y, i) => `<span class="tick${i === 0 ? ' tick--first' : ''}" style="left:${at(pct(y))}">${y}</span>`).join('')
      + '<span class="tick tick--last" style="left:100%">today</span>';
  }

  // ---------- eras (timeline.js) ----------
  // three rows of brackets, stepping down to the right: every name starts at its own bracket and
  // no two names share a row where they could meet (1204-1815 and 1519-1801 overlap, and
  // 1519-1801 and 1801-1880 meet at 1801)
  const TIER = [0, 1, 2, 0, 1];
  const ERAS = (typeof eras !== 'undefined' ? eras : []).map((e, i) => {
    const m = e.title.match(/^(.*?)\s*\((\d{4})\s*-\s*(\d{4}|today)\)\s*$/);
    if (!m) return null;
    const from = +m[2];
    const to = m[3] === 'today' ? NOW : +m[3];
    return { name: clean(m[1]), from, to, range: `${m[2]}-${m[3]}`, text: clean(e.description), tier: TIER[i] || 0 };
  }).filter(Boolean);

  let hoverEra = -1;
  let pinnedEra = -1;
  let activeRow = null;

  function buildEras() {
    // the word "Eras" shows on phones only, where the names are not on the chart's axis
    erasEl.innerHTML = '<span class="tc__eras-label" aria-hidden="true">Eras</span>' + ERAS.map((e, i) => {
      const a = pct(e.from);
      return `<div class="era era--t${e.tier}" style="left:${at(a)};width:${at(pct(e.to) - a)}">
        <button class="era__btn" type="button" data-era="${i}" aria-pressed="false" aria-controls="tc-slot" aria-label="${esc(e.name)}, ${e.range}">${esc(e.name)}</button>
      </div>`;
    }).join('');
    erasEl.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-era]');
      if (!b) return;
      const i = +b.dataset.era;
      pinnedEra = pinnedEra === i ? -1 : i;
      erasEl.querySelectorAll('[data-era]').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.era === pinnedEra)));
      render();
    });
    const preview = (ev, on) => {
      const b = ev.target.closest('[data-era]');
      if (!b) return;
      hoverEra = on ? +b.dataset.era : -1;
      render();
    };
    erasEl.addEventListener('mouseover', (ev) => preview(ev, true));
    erasEl.addEventListener('mouseout', (ev) => preview(ev, false));
    erasEl.addEventListener('focusin', (ev) => preview(ev, true));
    erasEl.addEventListener('focusout', (ev) => preview(ev, false));
  }

  // ---------- rows: pointer and focus ----------
  function wireRows() {
    const rowOf = (el) => (el && el.closest ? el.closest('tr[data-no]') : null);
    [rowsEl, unknownEl].forEach((body) => {
      body.addEventListener('mouseover', (ev) => {
        const tr = rowOf(ev.target);
        if (tr && tr !== activeRow) setRow(tr);
      });
      body.addEventListener('mouseleave', () => setRow(rowOf(table.contains(document.activeElement) ? document.activeElement : null)));
    });
    table.addEventListener('focusin', (ev) => setRow(rowOf(ev.target)));
    table.addEventListener('focusout', (ev) => { if (!table.contains(ev.relatedTarget)) setRow(null); });
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || pinnedEra < 0) return;
      pinnedEra = -1;
      erasEl.querySelectorAll('[data-era]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      render();
    });
    // the guides follow the row on resize; the resting object is shown from 801px up
    window.addEventListener('resize', () => { if (activeRow) drawGuides(activeRow); });
    desktop.addEventListener('change', render);
  }

  function setRow(tr) {
    if (activeRow) activeRow.classList.remove('is-active');
    activeRow = tr;
    if (tr) tr.classList.add('is-active');
    chart.classList.toggle('has-active', !!tr);
    drawGuides(tr);
    render();
  }

  // vertical lines from the row down to the axis, with the first and last year on the axis
  function drawGuides(tr) {
    guides.innerHTML = '';
    axis.querySelectorAll('.is-covered').forEach((t) => t.classList.remove('is-covered'));
    const it = tr && items.get(tr.dataset.no);
    if (!it || !it.segs || !plot.offsetWidth) return;
    const box = plot.getBoundingClientRect();
    const r = tr.getBoundingClientRect();
    const top = r.top + r.height / 2 - box.top;
    const years = [];
    it.segs.forEach((s) => {
      years.push(s.vague ? s.from[1] : s.from[0]);
      if (s.from[1] !== s.from[0] && !s.vague) years.push(s.from[1]);
      if (s.to) years.push(s.to[0], s.to[1]);
    });
    const marks = [...new Set(years)];
    const s0 = it.segs[0];
    const open = it.segs.some((s) => !s.to);
    const last = open ? null : Math.max(...it.segs.map((s) => s.to[1]));
    const firstLabel = s0.decade ? `${s0.from[0]}s` : span(s0.from);
    guides.innerHTML = marks.map((y) => `<i class="tc__guide" style="left:${at(pct(y))};top:${top.toFixed(1)}px"></i>`).join('')
      + `<span class="tc__guide-year" style="left:${at(pct(s0.from[0]))}">${firstLabel}</span>`
      + (last ? `<span class="tc__guide-year" style="left:${at(pct(last))}">${last}</span>` : '');
    // axis years under the row's own years step aside
    const labels = [...guides.querySelectorAll('.tc__guide-year')].map((l) => l.getBoundingClientRect());
    axis.querySelectorAll('.tick').forEach((t) => {
      const b = t.getBoundingClientRect();
      if (labels.some((l) => b.left < l.right + 2 && b.right > l.left - 2)) t.classList.add('is-covered');
    });
  }

  // ---------- the panel: object or era ----------
  // order: the row under the pointer or focus, then the era under the pointer or focus, then the
  // pressed era, then (desktop) the resting object, 001 Benin Bronzes
  function render() {
    const era = hoverEra >= 0 ? hoverEra : pinnedEra;
    if (era >= 0) {
      const e = ERAS[era];
      band.style.left = at(pct(e.from));
      band.style.width = at(pct(e.to) - pct(e.from));
      band.classList.add('is-on');
    } else {
      band.classList.remove('is-on');
    }
    let it = activeRow && items.get(activeRow.dataset.no);
    const resting = !it && era < 0 && desktop.matches ? items.get(DEFAULT_NO) : null;
    if (resting) it = resting;
    rowsEl.querySelectorAll('.is-current').forEach((r) => r.classList.remove('is-current'));
    if (resting) { const r = rowsEl.querySelector(`tr[data-no="${DEFAULT_NO}"]`); if (r) r.classList.add('is-current'); }

    slotObject.hidden = !it;
    slotEra.hidden = !!it || era < 0;
    slot.hidden = slotObject.hidden && slotEra.hidden;
    if (it) showObject(it, !!resting);
    else if (era >= 0) showEra(ERAS[era]);
  }

  // marks of the chart that need a word, shown only for the object they apply to
  function markNotes(it) {
    const segs = it.segs || [];
    const notes = [];
    if (segs.some((s) => s.vague)) notes.push(['<i class="k-dash"></i><i class="k-line"></i>', `year not known exactly: ${it.taken}`]);
    const several = segs.filter((s) => !s.vague && s.from[1] > s.from[0]);
    if (several.length) notes.push(['<i class="k-dot"></i><i class="k-span"></i><i class="k-line"></i>', `taken over several years: ${several.map((s) => span(s.from)).join(', ')}`]);
    if (segs.some((s) => s.to && s.to[1] > s.to[0])) notes.push(['<i class="k-line"></i><i class="k-part"></i><i class="k-end"></i>', `went back in stages: ${it.back}`]);
    return notes.length
      ? `<ul class="slot__marks">${notes.map(([m, t]) => `<li><span class="kmark" aria-hidden="true">${m}</span>${esc(t)}</li>`).join('')}</ul>`
      : '';
  }

  let shown = null;
  function showObject(it, resting) {
    const key = `${it.o.no}${resting ? 'r' : ''}`;
    if (shown === key) return;
    shown = key;
    const { o, st, ov } = it;
    const back = ov.backLong || o.returned;
    slotObject.innerHTML = `
      <figure class="duotone slot__photo"><img src="${ROOT}${o.images[0]}" alt="" decoding="async"></figure>
      <p class="slot__title"><span class="slot__no">${no3(o.no)}</span>${esc(o.title)}</p>
      ${markNotes(it)}
      <dl class="slot__facts">
        <div><dt>Taken</dt><dd>${esc(o.how.label)}${ov.howNote ? `. ${esc(ov.howNote)}` : ''}</dd></div>
        ${back ? `<div><dt>Back</dt><dd>${esc(back)}</dd></div>` : ''}
        ${st.label ? `<div><dt>Status</dt><dd><span class="slot__status">${esc(st.label)}</span>${st.text ? `<span class="slot__status-text">${esc(st.text)}</span>` : ''}</dd></div>` : ''}
      </dl>
      ${resting ? '<p class="slot__hint">Point at a row to see another object.</p>' : ''}`;
  }

  function showEra(e) {
    shown = null;
    slotEra.innerHTML = `
      <p class="slot__range">${esc(e.range)}</p>
      <p class="slot__title">${esc(e.name)}</p>
      <p class="slot__text">${esc(e.text)}</p>`;
  }

  // ---------- the lines grow in, year by year ----------
  // One tween moves a year cursor from 1200 to today at an even pace (along the drawn scale);
  // each line is revealed as the cursor passes it, so the absences add up on screen. Once per
  // visit; afterwards the finished chart, with Replay.
  function setupMotion() {
    if (!window.gsap) return;
    const mm = gsap.matchMedia();
    mm.add('(min-width: 801px) and (prefers-reduced-motion: no-preference)', () => {
      const state = { r: 0 };
      let shownYear = null;
      const apply = () => {
        chart.style.setProperty('--r', state.r.toFixed(4));
        const y = yearAt(state.r * 100);
        if (y !== shownYear) { shownYear = y; cursorYear.textContent = y >= NOW ? 'today' : String(y); }
      };
      const label = (text, aria) => { playBtn.textContent = text; playBtn.setAttribute('aria-label', aria); };
      const finish = () => {
        chart.classList.add('is-done');
        label('Replay', 'Replay the lines growing year by year');
        try { sessionStorage.setItem('tc-drawn', '1'); } catch (e) {}
      };
      const tl = gsap.timeline({ paused: true, delay: 0.5, onUpdate: apply, onComplete: finish });
      tl.to(state, { r: 1, duration: 7, ease: 'none' });

      chart.classList.add('is-drawing');
      playBtn.hidden = false;
      let seen = false;
      try { seen = sessionStorage.getItem('tc-drawn') === '1'; } catch (e) {}
      if (seen) {
        tl.progress(1).pause();
        apply();
        finish();
      } else {
        apply();
        label('Pause', 'Pause the lines growing year by year');
        tl.play();
      }

      const onClick = () => {
        if (tl.progress() === 1) {
          chart.classList.remove('is-done');
          tl.restart();
          label('Pause', 'Pause the lines growing year by year');
        } else if (tl.paused()) {
          tl.play();
          label('Pause', 'Pause the lines growing year by year');
        } else {
          tl.pause();
          label('Play', 'Play the lines growing year by year');
        }
      };
      playBtn.addEventListener('click', onClick);

      return () => {
        tl.kill();
        playBtn.removeEventListener('click', onClick);
        playBtn.hidden = true;
        chart.classList.remove('is-drawing', 'is-done');
        chart.style.removeProperty('--r');
      };
    });
  }
})();
