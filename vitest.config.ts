import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "dist"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/utils/**/*.ts", "src/services/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/**/__tests__/**"],
      thresholds: {
        // Piso calibrado na cobertura real medida em 2026-11-30, não num alvo
        // aspiracional: travar regressão agora e subir conforme as fases avançam.
        lines: 17,
        functions: 18,
        branches: 13,
        statements: 17,
      },
    },
  },
});
