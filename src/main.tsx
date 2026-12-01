import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { toast } from "sonner";
import { getRouter } from "./router";
import { registerServiceWorker } from "./lib/pwa";
import "./styles.css";

const router = getRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

// Atualização do PWA: avisa quando há versão nova, em vez de trocar em silêncio
// no meio do trabalho de campo.
registerServiceWorker((update) => {
  toast.info("Nova versão do Almanaque disponível.", {
    duration: Number.POSITIVE_INFINITY,
    action: {
      label: "Atualizar",
      onClick: () => update.reload(),
    },
  });
});
