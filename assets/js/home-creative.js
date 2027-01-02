/* ===== Call4All — Creative homepage ===== */
(function () {
  'use strict';

  function initPreloader() {
    const el = document.getElementById('lmPreloader');
    const pctEl = document.getElementById('lmPreloaderPct');
    if (!el || !pctEl) return;

    const finish = () => {
      el.classList.add('done');
      document.body.classList.add('loaded');
      sessionStorage.setItem('c4a_preloader_done', '1');
    };

    const skip = sessionStorage.getItem('c4a_preloader_done') === '1'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (skip) {
      finish();
      return;
    }

    let pct = 0;
    let done = false;
    const safeDone = () => {
      if (done) return;
      done = true;
      pctEl.textContent = '100%';
      setTimeout(finish, 350);
    };

    setTimeout(safeDone, 3200);
    window.addEventListener('load', safeDone, { once: true });

    const tick = () => {
      if (done) return;
      pct += Math.random() * 12 + 4;
      if (pct >= 100) {
        safeDone();
        return;
      }
      pctEl.textContent = Math.floor(pct) + '%';
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function initScrollReveal() {
    const targets = document.querySelectorAll('.lm-split-item, .lm-story-content, .lm-kukas');
    if (!targets.length) return;

    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('visible');
        if (e.target.classList.contains('lm-kukas')) e.target.classList.add('in-view');
        const story = e.target.closest('.lm-story');
        if (story) story.classList.add('in-view');
      });
    }, { threshold: 0.2, rootMargin: '0px 0px -40px 0px' });

    targets.forEach((t) => io.observe(t));
    document.querySelectorAll('.lm-story').forEach((s) => {
      io.observe(s.querySelector('.lm-story-content') || s);
    });
  }

  function initParallax() {
    const stories = document.querySelectorAll('.lm-story-bg');
    if (!stories.length) return;
    window.addEventListener('scroll', () => {
      stories.forEach((bg) => {
        const parent = bg.closest('.lm-story');
        if (!parent) return;
        const rect = parent.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) return;
        const offset = (rect.top / window.innerHeight) * 30;
        bg.style.transform = `scale(1.05) translateY(${offset}px)`;
      });
    }, { passive: true });
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!document.body.classList.contains('home-creative')) return;
    initPreloader();
    initScrollReveal();
    initParallax();
  });
})();

(function initDirectorySearch() {
  const form = document.getElementById('directorySearch');
  if (!form) return;
  const aliases = {
    'car-rental-kukas': 'taxi cab airport sedan suv किराया गाड़ी कार टैक्सी',
    'rooms-flats-kukas': 'pg nims 1bhk 2bhk room rent कमरा किराया फ्लैट',
    'properties': 'house land buy sell lease apartment मकान जमीन',
    'tiffin-center-kukas': 'meal restaurant menu tiffin thali खाना भोजन',
    'home-tutor-kukas': 'tuition teacher पढ़ाई ट्यूशन',
    'construction-labor-kukas': 'labor mistri contractor मजदूर मिस्त्री',
    'second-hand-items': 'used marketplace furniture पुराना सामान',
    'call4plumber-jaipur': 'plumber नल',
    'call4carpenter-jaipur': 'carpenter बढ़ई',
    'call4painter-jaipur': 'painter पेंटर'
  };
  const input = form.querySelector('input');
  const links = [...document.querySelectorAll('.category-links a')];
  const help = document.getElementById('searchHelp');
  function filter() {
    const query = input.value.trim().toLowerCase();
    const words = query.split(/\s+/).filter(word => !['in', 'jaipur', 'kukas'].includes(word));
    let count = 0;
    for (const link of links) {
      const slug = link.getAttribute('href').split('.')[0];
      const keywords = link.textContent.toLowerCase() + ' ' + (aliases[slug] || '');
      link.hidden = !words.every(word => keywords.includes(word));
      if (!link.hidden) count++;
    }
    help.hidden = !query;
    document.getElementById('searchStatus').textContent = !query ? '' :
      count ? count + (count === 1 ? ' category found' : ' categories found') : 'No matching category.';
  }
  input.addEventListener('input', filter);
  form.addEventListener('submit', event => {
    event.preventDefault();
    filter();
    document.getElementById('categoryTitle').focus({preventScroll: true});
    document.getElementById('services').scrollIntoView();
  });
  help.querySelector('button').onclick = () => {
    input.value = '';
    filter();
    input.focus();
  };
  form.hidden = false;
})();
