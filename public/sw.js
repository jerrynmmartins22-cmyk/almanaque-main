// Service Worker para Almanaque (NOC / Técnico de Campo)
//
// Objetivo: offline no poste, e troca de versão previsível.
//
// O problema do modelo anterior era o HTML ficar em cache: o shell servido era o
// antigo mesmo depois de um deploy, porque "/" e "/index.html" eram cacheados com
// stale-while-revalidate. Aqui:
//   - assets com hash (/assets/...) são cache-first e imutáveis;
//   - navegação HTML é network-first, caindo para o cache só offline;
//   - o SW novo NÃO assume sozinho: espera a página pedir o skipWaiting, para o
//     usuário ver o aviso de atualização e não perder estado no meio do trabalho.
//
// Ao mudar este arquivo, troque APP_VERSION — é o que dispara a atualização.

const APP_VERSION = "2026-11-30.1";
const CACHE_NAME = `almanaque-${APP_VERSION}`;
const CORE_ASSETS = ["/", "/manifest.webmanifest", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      // Não chama skipWaiting: o SW novo fica em "waiting" até a página pedir.
      .catch((err) => {
        console.warn("[sw] falha ao pré-cachear", err);
      }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key.startsWith("almanaque-"))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
  // Avisa as abas abertas que a nova versão assumiu.
  self.clients.matchAll({ type: "window" }).then((clients) => {
    for (const client of clients)
      client.postMessage({ type: "SW_ACTIVATED", version: APP_VERSION });
  });
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isAsset(url) {
  return url.pathname.startsWith("/assets/");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase, tiles, APIs
  if (url.pathname === "/sw.js") return;

  // Assets com hash: cache-first. O nome muda a cada build.
  if (isAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Navegação: network-first. Assim o shell publicado chega imediatamente.
  const isNavigation =
    request.mode === "navigate" || request.headers.get("accept")?.includes("text/html");

  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached ?? caches.match("/");
        }),
    );
  }
});

// Permite a página disparar a atualização e informar o estado.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
});
