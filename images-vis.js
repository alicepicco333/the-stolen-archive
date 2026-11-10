// Full-screen photo viewer for the object page. Steps through the same photos as the
// gallery under the main image (object-page.js sets window.ObjectGallery), with
// previous/next, arrow keys, wheel zoom and drag. Zoom also has buttons and keys (+ and -,
// 0 resets); the arrow keys move a zoomed photo. While it is open, Tab stays inside it and
// the rest of the page is inert. Closing it leaves the gallery on the photo that was last
// shown and puts focus back on what opened it (Enlarge or the photo).

(function lightbox() {
  const box = document.getElementById('imageModal');
  const img = document.getElementById('expandedImg');
  const count = document.getElementById('lightbox-count');
  const closeButton = document.getElementById('lightbox-close');
  const steps = box.querySelectorAll('[data-lightbox-step]');
  const ZOOM = 1.5; // one zoom step, by button or key
  const PAN = 80; // px moved by one arrow key press on a zoomed photo
  let index = 0;
  let scale = 1;
  let x = 0;
  let y = 0;
  let drag = null;
  let returnFocus = null;
  let inerted = [];

  // the viewer sits at body level, so everything else on the page can be made inert
  document.body.appendChild(box);

  const photos = () => (window.ObjectGallery ? window.ObjectGallery.photos : []);
  const pad = (n) => String(n).padStart(2, '0');

  function applyTransform() {
    img.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`;
  }

  // a zoomed photo can be moved until its edge reaches the middle of the screen, no further
  function keepInView() {
    const mx = (img.offsetWidth * scale) / 2;
    const my = (img.offsetHeight * scale) / 2;
    x = Math.max(-mx, Math.min(mx, x));
    y = Math.max(-my, Math.min(my, y));
  }

  // zoom around the middle of the screen; 1 is the whole photo
  function zoomTo(next) {
    next = Math.min(10, Math.max(1, next));
    if (next === 1) { x = 0; y = 0; } else { x *= next / scale; y *= next / scale; }
    scale = next;
    keepInView();
    applyTransform();
  }

  function pan(dx, dy) {
    x += dx;
    y += dy;
    keepInView();
    applyTransform();
  }

  function show(i) {
    const list = photos();
    if (!list.length) return;
    index = (i + list.length) % list.length;
    img.src = list[index];
    img.alt = window.ObjectGallery.altFor(index);
    scale = 1; x = 0; y = 0;
    applyTransform();
    count.textContent = `Photo ${index + 1} of ${list.length}`;
    steps.forEach((b) => { b.hidden = list.length < 2; });
  }

  // opener: the control that opened the viewer, focused again on close
  function open(i, opener) {
    returnFocus = opener || document.activeElement;
    box.hidden = false;
    document.body.style.overflow = 'hidden';
    inerted = [...document.body.children].filter((el) => el !== box && el.tagName !== 'SCRIPT' && !el.inert);
    inerted.forEach((el) => { el.inert = true; });
    show(i);
    closeButton.focus();
  }

  function close() {
    box.hidden = true;
    document.body.style.overflow = '';
    inerted.forEach((el) => { el.inert = false; });
    inerted = [];
    window.ObjectGallery?.show(index);
    returnFocus?.focus?.();
  }

  // Tab and Shift + Tab go round the viewer's own controls
  function keepFocusInside(e) {
    const controls = [...box.querySelectorAll('button')].filter((b) => !b.hidden && b.offsetParent !== null);
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    const inside = box.contains(document.activeElement);
    if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
  }

  steps.forEach((b) => b.addEventListener('click', () => show(index + Number(b.dataset.lightboxStep))));
  box.querySelectorAll('[data-lightbox-zoom]').forEach((b) => b.addEventListener('click', () => {
    const how = b.dataset.lightboxZoom;
    zoomTo(how === 'in' ? scale * ZOOM : how === 'out' ? scale / ZOOM : 1);
  }));
  closeButton.addEventListener('click', close);
  // a click on the dark background, outside the photo and the controls, also closes
  box.addEventListener('click', (e) => { if (e.target === box || e.target.classList.contains('lightbox__stage')) close(); });

  document.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Tab') { keepFocusInside(e); return; }
    // Ctrl / Cmd with + and - stays the browser's own page zoom
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const zoomed = scale > 1;
    if (e.key === '+' || e.key === '=') zoomTo(scale * ZOOM);
    else if (e.key === '-' || e.key === '_') zoomTo(scale / ZOOM);
    else if (e.key === '0') zoomTo(1);
    // zoomed: the arrows move the view; otherwise left and right step through the photos
    else if (zoomed && e.key === 'ArrowLeft') pan(PAN, 0);
    else if (zoomed && e.key === 'ArrowRight') pan(-PAN, 0);
    else if (zoomed && e.key === 'ArrowUp') pan(0, PAN);
    else if (zoomed && e.key === 'ArrowDown') pan(0, -PAN);
    else if (e.key === 'ArrowLeft') show(index - 1);
    else if (e.key === 'ArrowRight') show(index + 1);
    else return;
    e.preventDefault();
  });

  // zoom with the wheel, drag to move a zoomed photo
  img.addEventListener('wheel', (e) => {
    e.preventDefault();
    scale = Math.min(10, Math.max(1, scale - e.deltaY * 0.001));
    if (scale === 1) { x = 0; y = 0; }
    applyTransform();
  }, { passive: false });
  img.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    drag = { x: e.clientX - x, y: e.clientY - y, startX: e.clientX };
    img.setPointerCapture(e.pointerId);
  });
  img.addEventListener('pointermove', (e) => {
    if (!drag || scale === 1) return;
    x = e.clientX - drag.x;
    y = e.clientY - drag.y;
    applyTransform();
  });
  img.addEventListener('pointerup', (e) => {
    // a horizontal swipe on an unzoomed photo goes to the next or previous one
    if (drag && scale === 1 && Math.abs(e.clientX - drag.startX) > 50) show(index + (e.clientX < drag.startX ? 1 : -1));
    drag = null;
  });
  img.addEventListener('pointercancel', () => { drag = null; });

  window.Lightbox = { open };
})();
