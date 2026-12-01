/**
 * Atualização do PWA.
 *
 * O service worker novo fica em "waiting" até a página pedir o skipWaiting. Isso
 * evita trocar o app no meio de um levantamento em campo — o técnico vê o aviso e
 * decide quando recarregar.
 */

export interface PwaUpdate {
  /** Aplica a nova versão e recarrega a página. */
  reload: () => void;
}

export function registerServiceWorker(onUpdateReady?: (update: PwaUpdate) => void): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (!import.meta.env.PROD) return;

  const applyUpdate = (registration: ServiceWorkerRegistration) => {
    const waiting = registration.waiting;
    if (!waiting) return;
    onUpdateReady?.({
      reload: () => {
        waiting.postMessage({ type: "SKIP_WAITING" });
      },
    });
  };

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        // Já existe uma versão esperando desde antes desta carga.
        applyUpdate(registration);

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              applyUpdate(registration);
            }
          });
        });
      })
      .catch((err) => {
        console.warn("Falha ao registrar Service Worker do Almanaque:", err);
      });

    // Quando o SW novo assume, recarrega uma única vez.
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
  });
}
