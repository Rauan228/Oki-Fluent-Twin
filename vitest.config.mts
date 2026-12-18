import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Модульные тесты чистой логики (npm test). server-only подменён: тесты не идут через React Server Components.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/server-only-stub.ts", import.meta.url)),
    },
  },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
