// Service worker minimal (PWA, §10) : seules les pages publiques restent consultables hors ligne.
// Stratégie « réseau d'abord » pour la navigation publique, « cache d'abord » pour les ressources statiques.
// Les écrans connectés (app, admin, studio, textile) ne sont jamais mis en cache : sur un appareil
// partagé, ils resteraient lisibles hors ligne après déconnexion. Le passage à marka-v2 purge
// l'ancien cache, qui pouvait contenir de telles pages.
const CACHE = "marka-v2";
const PRIVATE_SEGMENTS = new Set(["app", "admin", "studio", "textile"]);

function isPrivatePath(pathname) {
  const segments = pathname.split("/").filter(Boolean);
  // La première partie peut être la locale (fr ou en, cf. src/i18n/routing.ts).
  const first = segments[0] === "fr" || segments[0] === "en" ? segments[1] : segments[0];
  return PRIVATE_SEGMENTS.has(first);
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function cachePut(request, response) {
  const copy = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, copy));
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (isPrivatePath(url.pathname)) return; // réseau seul, rien n'est conservé
    event.respondWith(
      fetch(request)
        .then((response) => cachePut(request, response))
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/"))),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || /\.(svg|png|woff2?)$/.test(url.pathname)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => cachePut(request, response))));
  }
});
