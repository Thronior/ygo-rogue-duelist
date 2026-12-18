// Temp folders for test scripts that are removed when the run ends: on success, on failure, on an uncaught
// error and on Ctrl+C. A process only ever removes folders it made itself, so tests running in parallel
// (several sessions at once) never touch each other's. Headless Edge gets its own profile folder this way:
// each one is 300-770 MB and they used to pile up in %TEMP%.
//   const edge=startEdge('my-test-',[`--remote-debugging-port=${PORT}`,'--window-size=915,412','about:blank']);
//   try{...}finally{stopEdge(edge)}            // closes Edge and deletes its profile
//   const dir=ownTempDir('my-fixtures-');      // any other temp folder, deleted at exit
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

export const EDGE =
  [
    process.env["ProgramFiles(x86)"],
    process.env.ProgramFiles,
    process.env.LOCALAPPDATA,
  ]
    .filter(Boolean)
    .map((base) =>
      path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
    )
    .find((file) => fs.existsSync(file)) ||
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

const owned = new Set(),
  edges = new Set();
const pause = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// A new empty folder in %TEMP% named <prefix>XXXXXX, deleted when this process exits.
export function ownTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  owned.add(dir);
  hookExit();
  return dir;
}

// Deletes one of this process's own temp folders now. Edge's last processes keep files locked for a moment
// after it closes, so this retries for up to 10 seconds. Never throws; returns whether the folder is gone.
export function removeDir(dir) {
  if (!owned.has(dir)) return false;
  for (let attempt = 0; ; attempt++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      owned.delete(dir);
      return true;
    } catch {
      if (attempt >= 40) return false;
      pause(250);
    }
  }
}

// Headless Edge with a fresh profile folder of its own (or `profile`, a folder the caller keeps).
// `edge.profile` is the folder.
export function startEdge(prefix, args, { profile } = {}) {
  const dir = profile || ownTempDir(prefix);
  const edge = spawn(
    EDGE,
    ["--headless=new", `--user-data-dir=${dir}`, "--no-first-run", ...args],
    { stdio: "ignore" },
  );
  edge.profile = dir;
  edges.add(edge);
  hookExit();
  return edge;
}

// Closes Edge with all its helper processes, then deletes its profile if this process made it.
export function stopEdge(edge) {
  if (!edges.delete(edge)) return;
  if (edge.exitCode === null && edge.signalCode === null) {
    // edge.kill() alone ends only the main process: its renderer, GPU and crash-report processes hold the profile.
    if (process.platform === "win32") {
      try {
        execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } catch {}
    } else edge.kill("SIGKILL");
  }
  removeDir(edge.profile);
}

let hooked = false;
function hookExit() {
  if (hooked) return;
  hooked = true;
  process.on("exit", () => {
    for (const edge of [...edges]) stopEdge(edge);
    for (const dir of [...owned]) removeDir(dir);
  });
  // A signal ends Node without the 'exit' event: turn it into a normal exit (unless the script handles it).
  const signals = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
  if (process.platform === "win32") signals.SIGBREAK = 149;
  for (const [signal, code] of Object.entries(signals))
    process.on(signal, () => {
      if (process.listenerCount(signal) === 1) process.exit(code);
    });
}
