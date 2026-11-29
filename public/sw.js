// Service Worker para Almanaque (NOC / Técnico de Campo)
// Garante funcionamento offline no poste em áreas sem cobertura de celular 3G/4G

const CACHE_NAME = "almanaque-v1";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon.svg"
];

// Instalação: Cache dos assets principais
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// Ativação: Limpeza de caches antigos
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Interceptação de requisições: Stale-While-Revalidate para assets locais
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Não interferir em requisições de outros domínios de telemetria ou websockets do Supabase
  if (url.protocol === "chrome-extension:" || event.request.method !== "GET") {
    return;
  }

  // Requisições para o próprio app (assets estáticos e rotas SPA)
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        // Se estiver em cache, retorna de imediato e busca atualização em background
        const fetchPromise = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, responseToCache);
              });
            }
            return networkResponse;
          })
          .catch(() => {
            // Em caso de offline, se não achou no cache e for navegação HTML, retorna a home em cache
            if (event.request.headers.get("accept")?.includes("text/html")) {
              return caches.match("/");
            }
          });

        return cachedResponse || fetchPromise;
      })
    );
  }
});
