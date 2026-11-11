// Shared behaviour for pages using site.css: theme toggle, mobile menu,
// pause for the moving map routes, header that hides while scrolling down,
// "start tour" links, scroll reveals.

(function () {
  const root = document.documentElement;

  // Theme toggle
  const themeButton = document.querySelector('.theme-toggle');
  function setTheme(theme) {
    if (theme === 'light') root.dataset.theme = 'light';
    else delete root.dataset.theme;
    try { localStorage.setItem('theme', theme); } catch (e) {}
    if (themeButton) themeButton.setAttribute('aria-pressed', String(theme === 'light'));
    document.dispatchEvent(new Event('themechange'));
  }
  if (themeButton) {
    themeButton.setAttribute('aria-pressed', String(root.dataset.theme === 'light'));
    themeButton.addEventListener('click', () => setTheme(root.dataset.theme === 'light' ? 'dark' : 'light'));
  }

  // Mobile menu
  const nav = document.querySelector('.site-nav');
  const navToggle = document.querySelector('.nav-toggle');
  if (nav && navToggle) {
    navToggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    // Escape closes the open menu and puts focus back on the Menu button
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !nav.classList.contains('is-open')) return;
      nav.classList.remove('is-open');
      navToggle.setAttribute('aria-expanded', 'false');
      navToggle.focus();
    });
  }

  // Pause / Play for the moving routes on the world maps (home, atlas, object pages); the
  // choice is kept for every page (theme.js applies it before the page paints)
  const routeButtons = document.querySelectorAll('[data-route-motion]');
  function showRouteMotion() {
    const paused = root.classList.contains('routes-paused');
    routeButtons.forEach((b) => {
      b.textContent = paused ? 'Play' : 'Pause';
      b.setAttribute('aria-label', paused ? 'Play the moving routes' : 'Pause the moving routes');
    });
  }
  routeButtons.forEach((b) => b.addEventListener('click', () => {
    const paused = root.classList.toggle('routes-paused');
    try { if (paused) localStorage.setItem('routesPaused', 'true'); else localStorage.removeItem('routesPaused'); } catch (e) {}
    showRouteMotion();
  }));
  showRouteMotion();

  // Hide the header while scrolling down, show it again when scrolling up
  const header = document.querySelector('.site-header');
  let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    const menuOpen = nav && nav.classList.contains('is-open');
    header.classList.toggle('is-hidden', y > lastY && y > 200 && !menuOpen);
    lastY = y;
  }, { passive: true });
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));

  // Any link with data-start-tour starts that tour from its first object, with the length and
  // complexity the visitor chose before (short and fun when nothing is saved yet)
  document.querySelectorAll('[data-start-tour]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem('tourData')) || {}; } catch (err) {}
      localStorage.removeItem('currentIndex');
      localStorage.setItem('tourData', JSON.stringify({
        tourName: link.dataset.startTour || 'Timeline Tour',
        length: saved.length || 'short',
        complexity: saved.complexity || 'fun',
      }));
      window.location.href = 'Object-page.html';
    });
  });

  // Reveal [data-reveal] elements as they scroll into view
  const revealed = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: '0px 0px -10% 0px' });
    revealed.forEach((el) => observer.observe(el));
  } else {
    revealed.forEach((el) => el.classList.add('is-visible'));
  }
})();
