import { createFileRoute } from "@tanstack/react-router";
import { TecnicoView } from "./index";

export const Route = createFileRoute("/tecnico")({
  component: TecnicoView,
});
