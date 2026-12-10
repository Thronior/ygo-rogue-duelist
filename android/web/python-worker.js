// The campaign's Python off the main thread (python-core.js, python-host.js). One request at a time, in order; between
// requests, while none waits, it fills the finish caches in small slices (python-core.js warm).
import { pythonCore } from './python-core.js';

const core = pythonCore({
  stderr: (line) => postMessage({ type: 'stderr', line: String(line) }),
  remember: (key, value) => postMessage({ type: 'remember', key, value }),
});
let queue = Promise.resolve(),
  waiting = 0,
  warming = false;

function warmLater() {
  if (warming) return;
  warming = true;
  setTimeout(() => {
    warming = false;
    if (waiting) return;
    if (core.warm()) warmLater();
  }, 0);
}

onmessage = ({ data: { id, op, args = [] } }) => {
  waiting++;
  queue = queue.then(async () => {
    try {
      postMessage({ type: 'reply', id, result: await core[op](...args) });
    } catch (error) {
      postMessage({
        type: 'reply',
        id,
        error: {
          message: String(error?.message || error),
          name: error?.name || 'Error',
          report: error?.report || null,
        },
      });
    } finally {
      waiting--;
      if (!waiting && op !== 'start') warmLater();
    }
  });
};
// The module loaded: python-host.js waits for this before it sends 'start' (a WebView that cannot run module workers
// never says it, and the page starts Python itself).
postMessage({ type: 'ready' });
