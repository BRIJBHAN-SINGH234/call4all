/* ===== Call4All - Service Worker =====
 * Strategies:
 *   - HTML pages:        network-first, fallback to cache (so updates show)
 *   - JS / CSS:          network-first — these change frequently with deploys,
 *                        we never want users stuck on stale logic
 *   - Other static:      cache-first (icons, fonts, default logo)
 *   - Data CSVs/JSON:    network-first (raw + /data/)
 *   - GitHub API calls:  network-only (sensitive, never cache)
 */

const CACHE_VERSION = 'v48-2026-12-31-kot-history';
const STATIC_CACHE = 'c4a-static-' + CACHE_VERSION;
const RUNTIME_CACHE = 'c4a-runtime-' + CACHE_VERSION;

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/about.html',
  '/contact.html',
  '/car-rental-kukas.html',
  '/rooms-flats-kukas.html',
  '/construction-labor-kukas.html',
  '/home-tutor-kukas.html',
  '/manpower-supply-kukas.html',
  '/wedding-services-kukas.html',
  '/flower-bouquet-kukas.html',
  '/car-decoration-kukas.html',
  '/properties.html',
  '/second-hand-items.html',
  '/gallery.html',
  '/page.html',
  '/assets/css/style.css',
  '/assets/css/properties.css',
  '/assets/css/marketplace.css',
  '/assets/js/site.js',
  '/assets/js/booking.js',
  '/assets/js/properties.js',
  '/assets/js/second-hand.js',
  '/assets/uploads/call4all-c4-logo.png',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/manifest.json',
  '/admin.html',
  '/staff.html',
  '/admin-manifest.json',
  '/staff-manifest.json'
  ,'/billing-workspace.html'
  ,'/billing-workspace-manifest.json'
  ,'/assets/css/billing-workspace.css?v=20261201-1'
  ,'/assets/js/billing-csv.js?v=20261231-kot-history'
  ,'/assets/js/billing-api.js'
  ,'/assets/js/billing-invoice.js?v=20261231-kot-history'
  ,'/assets/js/billing-workspace.js?v=20261231-kot-history'
  ,'/assets/vendor/jspdf-4.2.1.umd.min.js'
  ,'/assets/vendor/invoice-font.js'
  ,'/data/billing-config.json'
  ,'/food-billing.html'
  ,'/food-billing-manifest.json'
  ,'/assets/css/food-billing.css'
  ,'/assets/js/food-billing.js?v=20261231-kot-history'
  ,'/assets/js/billing-printer.js?v=20261124-2'
  ,'/data/food-menu.csv'
  ,'/data/billing-users.csv'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(PRECACHE_URLS).catch(err => {
        console.warn('[SW] Precache error (some files may be missing):', err);
      }))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);

  // Only handle GET requests
  if (req.method !== 'GET' || req.headers.has('Authorization') || url.pathname.startsWith('/api/')) return;

  // SEO files must always come directly from hosting. In particular, never
  // replace sitemap.xml with the HTML offline fallback on a navigation error.
  if (url.pathname === '/sitemap.xml' || url.pathname === '/robots.txt') return;

  // Never cache the GitHub API or admin/staff pages (sensitive)
  if (url.host === 'api.github.com') return;
  if (url.pathname.endsWith('/admin.html') || url.pathname.endsWith('/staff.html')) {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  // For data CSVs (raw.githubusercontent or local /data/), prefer network
  if (url.pathname.startsWith('/data/') || url.host === 'raw.githubusercontent.com') {
    event.respondWith(networkFirst(req));
    return;
  }

  // For HTML pages — network-first so users see updates
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(networkFirst(req));
    return;
  }

  // JS / CSS — stale-while-revalidate: fast repeat visits + cache lifetime score
  if (/\.(js|css|mjs)(\?|$)/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }

  // Other static assets (icons, png, jpg, fonts) — cache-first for speed
  event.respondWith(cacheFirst(req));
});

async function cacheFirst(req) {
  const cached = await caches.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok) {
      const clone = res.clone();
      caches.open(RUNTIME_CACHE).then(c => c.put(req, clone));
    }
    return res;
  } catch (err) {
    return cached || new Response('Offline', { status: 503 });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(req);
  const networkPromise = fetch(req).then(res => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  return cached || networkPromise || new Response('Offline', { status: 503 });
}

async function networkFirst(req) {
  try {
    const billingPage = new URL(req.url).pathname === '/billing-workspace.html';
    const res = await fetch(req, billingPage ? { cache: 'no-cache' } : undefined);
    if (res.ok) {
      const clone = res.clone();
      caches.open(RUNTIME_CACHE).then(c => c.put(req, clone));
    }
    return res;
  } catch (err) {
    const cached = await caches.match(req);
    if (cached) return cached;
    // Final fallback for navigation
    if (req.mode === 'navigate') {
      const pathname = new URL(req.url).pathname;
      const fallback = await caches.match(pathname === '/billing-workspace.html' ? pathname : '/index.html');
      if (fallback) return fallback;
    }
    return new Response('Offline. Please connect to the internet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
}

// Listen for skip waiting message (so we can update without reload)
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
