// The page's side of the campaign's Python (perf, 2026-12-08; wired into mobile.js 2026-12-09). startPython() runs
// Pyodide in python-worker.js, so its long steps no longer freeze the screen (a duel's finish took 2 s of frozen screen
// at 4x CPU; a shop purchase or reroll about 0.5 s at 6x). When a module worker cannot start, or Python fails to start
// inside one, it starts Python on the page as before (python-core.js either way).
// Every call is async and answered in order: files(campaign files), restoreSaves(saved), saves() -> JSON text,
// run(code, globals) -> the result (the game's calls return JSON text).
import { pythonCore } from './python-core.js';

// localStorage flag "the Python standard library is already unpacked on this device". Workers have no localStorage, so the page
// reads it and passes it in as `remembered`, and the worker sends "remember" messages back to store it.
const UNPACKED_KEY = 'ygo-stdlib-unpacked';
// A worker module that has not loaded by then never will (an old WebView without module workers): Python starts on the page.
const READY_MS = 20000;
// Whether UNPACKED_KEY says the standard library is unpacked on this device.
function remembered() {
  try {
    return localStorage.getItem(UNPACKED_KEY) === '1';
  } catch {
    return false;
  }
}
// Stores a flag the worker asked for (a blocked localStorage is ignored).
function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

// Runs Python in python-worker.js. Messages to the worker: { id, op, args }. From it: { type: "ready" | "stderr" | "remember" },
// or a reply { id, result } / { id, error: { message, name, report } }. Any failure rejects every call still waiting.
function workerPython(stderr) {
  const worker = new Worker(new URL('./python-worker.js', import.meta.url), { type: 'module' });
  const calls = new Map();
  let next = 0,
    broken = null,
    readyDone,
    readyFail;
  const ready = new Promise((resolve, reject) => {
    readyDone = resolve;
    readyFail = reject;
  });
  const timer = setTimeout(() => fail(Error('Python worker: did not load')), READY_MS);
  // The worker failed (or did not load in READY_MS): every waiting and later call rejects with this error.
  const fail = error => {
    if (broken) return;
    broken = error;
    clearTimeout(timer);
    readyFail(error);
    for (const { reject } of calls.values()) reject(error);
    calls.clear();
  };
  worker.onerror = event => {
    event.preventDefault?.();
    fail(Error('Python worker: ' + (event.message || 'could not start')));
  };
  worker.onmessageerror = () => fail(Error('Python worker: unreadable message'));
  worker.onmessage = ({ data }) => {
    if (data.type === 'ready') {
      clearTimeout(timer);
      readyDone();
      return;
    }
    if (data.type === 'stderr') {
      stderr(data.line);
      return;
    }
    if (data.type === 'remember') {
      remember(data.key, data.value);
      return;
    }
    const call = calls.get(data.id);
    if (!call) return;
    calls.delete(data.id);
    if (data.error)
      call.reject(Object.assign(Error(data.error.message), { name: data.error.name, report: data.error.report }));
    else call.resolve(data.result);
  };
  // Sends one { id, op, args } call to the worker; resolves with its reply.
  const call = (op, ...args) =>
    broken
      ? Promise.reject(broken)
      : new Promise((resolve, reject) => {
          const id = ++next;
          calls.set(id, { resolve, reject });
          worker.postMessage({ id, op, args });
        });
  return {
    mode: 'worker',
    ready,
    call,
    close() {
      worker.terminate();
      fail(Error('Python worker closed'));
    }
  };
}

// Same interface with Python running on the page itself (fallback when the worker cannot start).
function pagePython(stderr) {
  const core = pythonCore({ stderr, remember });
  return {
    mode: 'page',
    ready: Promise.resolve(),
    call: async (op, ...args) => core[op](...args),
    pyodide: () => core.pyodide(),
    close() {}
  };
}

// stderr(line) gets Python's output lines. worker:false starts Python on the page (?python=page in mobile.js, for the
// memory soak tools). Resolves to the Python object; rejects (with .report, the stdlib check) when Python cannot start
// anywhere.
export async function startPython({
  indexURL,
  retry = false,
  fromBytes = false,
  stderr = () => {},
  worker = typeof Worker === 'function'
} = {}) {
  const options = { indexURL, retry, remembered: remembered(), fromBytes };
  let host = null,
    started = null;
  if (worker) {
    try {
      host = workerPython(stderr);
      await host.ready;
      started = await host.call('start', options);
    } catch (error) {
      console.warn('Python worker unavailable, starting Python on the page:', error?.message || error);
      host?.close();
      host = null;
      options.remembered = remembered();
    }
  }
  if (!host) {
    host = pagePython(stderr);
    started = await host.call('start', options);
  }
  const { call } = host;
  return {
    mode: host.mode,
    report: started?.report || null,
    files: files => call('files', files),
    restoreSaves: saved => call('restoreSaves', saved),
    saves: () => call('saves'),
    run: (code, globals) => call('run', code, globals),
    // mod-loader.js reads content through Pyodide's own name.
    runPythonAsync: code => call('run', code),
    // The Pyodide object and its files in page mode (the memory soak tools); null in the worker.
    pyodide: host.pyodide ? host.pyodide() : null,
    FS: host.pyodide ? host.pyodide().FS : null
  };
}
