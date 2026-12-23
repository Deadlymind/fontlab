import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Whole fonts and photos are computed in some of them, and the machine may be busy.
  test: { testTimeout: 60_000 },
});
