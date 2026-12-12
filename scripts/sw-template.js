/* SHELTER offline shell. Generated at build time by vite.config.ts (offlineShell): the list
   of files below is the whole public build, so the game starts and plays with no network. */
const CACHE = 'shelter-__VERSION__';
const PRECACHE = __PRECACHE__;
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('shelter-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** The network if it answers in time, else the cached app shell. */
async function navigate(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), NAVIGATION_TIMEOUT_MS),
      ),
    ]);
    if (response.ok) return response;
    throw new Error(String(response.status));
  } catch {
    return (await cache.match('/index.html', { ignoreVary: true })) ?? Response.error();
  }
}

/** Cached first (hashed and static files), else the network, keeping a copy. */
async function asset(request) {
  const cache = await caches.open(CACHE);
  // Precached entries were stored without the Origin header module scripts send: ignore Vary.
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') void cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only this site's own files: the cloud (Supabase), ads and APIs always go to the network.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/studio')) return;
  // Videos stream from the network (range requests), and are not kept offline.
  if (/\.(mp4|webm)$/.test(url.pathname)) return;
  event.respondWith(request.mode === 'navigate' ? navigate(request) : asset(request));
});
