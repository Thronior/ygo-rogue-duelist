// Playwright: browser tests for the web client in tests/e2e (npm run test:e2e). They run against the Vite dev server,
// reusing one that is already running (npm run dev) or starting it. Run `python -B tools/build_android.py --sync-only`
// first: the client needs the synced data in android/web/public.
import { defineConfig, devices } from "@playwright/test";

const PORT = 5173;

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "temp/playwright/results",
  // The client boots Pyodide and the duel engine: the first load takes a while.
  timeout: 120_000,
  expect: { timeout: 60_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: "temp/playwright/report", open: "never" }],
  ],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
