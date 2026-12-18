// Vitest: the JavaScript tests in tests/js (npm test). Old standalone scripts are archived in _legacy/ and never run.
import { defineConfig } from "vitest/config";
import { vendoredSourceMaps } from "./vite.config.mjs";

export default defineConfig({
  plugins: [vendoredSourceMaps],
  test: {
    include: ["tests/js/**/*.test.{js,mjs}"],
    environment: "node",
    // Duel tests start the WebAssembly engine, which takes longer than the default 5 seconds the first time.
    testTimeout: 30_000,
  },
});
