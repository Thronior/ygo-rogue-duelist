// The campaign's Python (Pyodide) and its in-memory files, behind a few async calls (perf, 2026-12-08). python-host.js
// runs this in python-worker.js, off the main thread, so a long Python step (a duel's finish, the shop restock, start-up)
// no longer freezes the screen; when a worker cannot start it runs the same code on the page, as before.
import { loadPyodide } from './pyodide/pyodide.mjs';
import { asciiTimeZoneNames, prepareStdlib } from './boot-diagnostics.js';
import { installMemfsRenameCleanup } from './memfs-cleanup.js';

// Save files live in the in-memory file system here; the page copies them to localStorage / the cloud.
const SAVES = '/game/saves';
// The Linux app's ygo:// responses have no Content-Type, which WebAssembly.instantiateStreaming refuses (see mobile.js).
// Makes WebAssembly.instantiate/compileStreaming read the bytes first, once.
function wasmFromBytes() {
  const W = globalThis.WebAssembly;
  if (!W || W.__fromBytes) return;
  W.__fromBytes = true;
  const bytes = async source => (await source).arrayBuffer();
  W.instantiateStreaming = async (source, imports) => W.instantiate(await bytes(source), imports);
  W.compileStreaming = async source => W.compile(await bytes(source));
}

// stderr(line): Python's own output lines (the boot error screen shows the last ones). remember(key,value): what
// prepareStdlib stores in localStorage, which a worker does not have.
// Builds the Python runner. Used by python-worker.js (normal) and python-host.js (fallback on the page).
export function pythonCore({ stderr = line => console.warn(line), remember = () => {} } = {}) {
  // warmStep: next warm-up slice; -1 once warm-up is finished or not available.
  let py = null,
    warmStep = 0;
  // Writes a file into Pyodide's file system, creating the folders.
  const write = (path, text) => {
    if (path.includes('/')) py.FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
    py.FS.writeFile(path, text);
  };
  return {
    // Starts Pyodide. Rejects with .report (the stdlib check, for the error screen) when Python cannot start.
    async start({ indexURL, retry = false, remembered = false, fromBytes = false }) {
      if (fromBytes) wasmFromBytes();
      asciiTimeZoneNames();
      const storage = {
        getItem: key => (remembered && key === 'ygo-stdlib-unpacked' ? '1' : null),
        setItem: (key, value) => remember(key, value)
      };
      const stdlib = await prepareStdlib(indexURL, { retry, storage });
      try {
        py = await loadPyodide({ indexURL, ...stdlib.options, stderr });
        stdlib.started();
      } catch (error) {
        stdlib.failed();
        throw Object.assign(error instanceof Error ? error : Error(String(error)), { report: stdlib.report });
      } finally {
        stdlib.release();
      }
      installMemfsRenameCleanup(py.FS);
      for (const dir of ['/game/data', '/game/data/decks', SAVES, '/game/runtime']) py.FS.mkdirTree(dir);
      return { report: stdlib.report };
    },
    // Campaign files ({path: text} under /game) and the stored save files (names only, under /game/saves).
    files(files) {
      for (const [name, text] of Object.entries(files)) write('/game/' + name, text);
    },
    // Puts stored save files back (only safe file names ending in .json or .bak).
    restoreSaves(saved) {
      for (const [name, text] of Object.entries(saved))
        if (/^[\w-]+\.(json|bak)$/.test(name)) py.FS.writeFile(SAVES + '/' + name, text);
    },
    // Every save file as the JSON text the page stores (persist, cloud save).
    saves() {
      const files = {};
      for (const name of py.FS.readdir(SAVES))
        if (name.endsWith('.json') || name.endsWith('.bak'))
          files[name] = py.FS.readFile(SAVES + '/' + name, { encoding: 'utf8' });
      return JSON.stringify(files);
    },
    // Runs code with the given globals set first. Results are plain values (the game's calls return JSON text).
    async run(code, globals = {}) {
      for (const [name, value] of Object.entries(globals)) py.globals.set(name, value);
      const result = await py.runPythonAsync(code);
      if (result && typeof result === 'object' && typeof result.toJs === 'function') {
        try {
          return result.toJs({ dict_converter: Object.fromEntries });
        } finally {
          result.destroy?.();
        }
      }
      return result;
    },
    // Page mode only (python-host.js): the Pyodide object itself, for the memory soak tools.
    pyodide() {
      return py;
    },
    // One small slice of the caches a duel's finish fills on its first run (mobile_backend.warm, once it exists); false when
    // all are done or there is nothing to warm.
    warm() {
      if (!py || warmStep < 0 || !py.globals.has('mobile_backend')) return false;
      if (!warmStep && !py.runPython("hasattr(mobile_backend,'warm')")) {
        warmStep = -1;
        return false;
      }
      try {
        const more = py.runPython(`mobile_backend.warm(${warmStep})`);
        warmStep = more ? warmStep + 1 : -1;
        return !!more;
      } catch (error) {
        warmStep = -1;
        console.warn('Python warm-up:', error?.message || error);
        return false;
      }
    }
  };
}
