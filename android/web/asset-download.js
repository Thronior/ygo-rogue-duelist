// Downloads one game file as a Blob with retries (imported by startup-assets.js and background-assets.js).
// Fetches `path`, up to `attempts` times. The first try may use the HTTP cache ('force-cache'), later tries bypass it
// ('reload'). Each try aborts after `timeout` ms; retries wait 500, 1000, ... ms. `request` and `delay` are injectable
// so tests can run without network or real waiting. Throws an Error naming the path after the last failure.
export async function downloadBlob(
  path,
  { request = fetch, attempts = 3, timeout = 90000, delay = ms => new Promise(r => setTimeout(r, ms)) } = {}
) {
  let last;
  for (let i = 0; i < attempts; i++) {
    const controller = new AbortController();
    let timer;
    try {
      return await Promise.race([
        (async () => {
          const r = await request(path, { cache: i === 0 ? 'force-cache' : 'reload', signal: controller.signal });
          if (!r.ok) throw Error('HTTP ' + r.status);
          const blob = await r.blob();
          if (!blob.size) throw Error('Empty asset');
          return blob;
        })(),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(Error('Download timed out'));
          }, timeout);
        })
      ]);
    } catch (error) {
      last = error;
      if (i + 1 < attempts) await delay(500 * 2 ** i);
    } finally {
      clearTimeout(timer);
    }
  }
  throw Error(path + ': ' + last.message);
}
