// Vite: the dev server for the web client in android/web (npm run dev). Release builds still use tools/build_pwa.py
// and tools/build_android.py; run `python -B tools/build_android.py --sync-only` after changing game/ or data/.
import fs from "node:fs";
import { defineConfig } from "vite";

// The vendored engine and Pyodide (android/web/vendor, android/web/pyodide) name source maps that were not vendored;
// drop those references so Vite does not log a missing-file error for each one.
export const vendoredSourceMaps = {
  name: "vendored-source-maps",
  enforce: "pre",
  load(id) {
    const file = id.split("?")[0];
    if (!/[\\/]android[\\/]web[\\/](vendor|pyodide)[\\/].*\.m?js$/.test(file))
      return null;
    return fs
      .readFileSync(file, "utf8")
      .replace(/\/\/# sourceMappingURL=\S+\s*$/m, "");
  },
};

export default defineConfig({
  root: "android/web",
  plugins: [vendoredSourceMaps],
  // The client is served as-is: no npm dependencies to pre-bundle, and its vendored files load at runtime.
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { port: 5173, open: false },
});
