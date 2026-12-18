// Step 1 of the Vite migration: builds the game as it is today with `vite build`, into
// temp/vite-build. Releases still use tools/build_pwa.py and tools/build_android.py. Run the sync first:
//   python -B tools/build_android.py --sync-only && npm run build:vite && npm run preview:vite
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import { vendoredSourceMaps } from "./vite.config.mjs";

const WEB = path.resolve("android/web");
const OUT = path.resolve("temp/vite-build");

// Pyodide stays a vendored folder until step 3 (pyodide from npm): copied unchanged, as the release builds do.
const copyPyodide = {
  name: "copy-pyodide",
  apply: "build",
  closeBundle() {
    fs.cpSync(path.join(WEB, "pyodide"), path.join(OUT, "pyodide"), {
      recursive: true,
      filter: (src) => !/\.(map|ts)$/.test(src),
    });
  },
};

export default defineConfig({
  root: WEB,
  base: "./",
  // A missing file is a 404, never index.html (the default single-page fallback hid missing files).
  appType: "mpa",
  // android/web/public: the data JSON, assets/, sound/, textures/, i18n/, patch-notes/, the plain scripts, other pages
  // and stylesheets, copied unchanged to the root of the build under the same names (the mod loader overrides them by
  // path).
  publicDir: path.join(WEB, "public"),
  plugins: [vendoredSourceMaps, copyPyodide],
  build: {
    outDir: OUT,
    emptyOutDir: true,
    // mobile.js and mod-loader.js use top-level await.
    target: "es2022",
    // The game has its own assets/ folder: Vite's files go to bundle/ instead.
    assetsDir: "bundle",
    // Pictures stay files (mods replace them by path), never inlined as data: URLs.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: path.join(WEB, "index.html"),
      output: {
        // Stylesheets at the root, where their relative url(assets/...) find public/'s files in every place the game is
        // served from (the APK's root, itch.io's subfolder). Vite leaves those URLs as written: they are not in the
        // source tree, so nothing gets a second, hashed copy and a mod still replaces a picture by its path.
        assetFileNames: (asset) =>
          asset.names.some((name) => name.endsWith(".css"))
            ? "[name]-[hash][extname]"
            : "bundle/[name]-[hash][extname]",
      },
    },
    reportCompressedSize: false,
  },
  worker: { format: "es" },
  preview: { port: 4173 },
});
