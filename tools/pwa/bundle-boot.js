// Entry point of the itch.io build (tools/web_artwork_bundles.py puts it in index.html in place of mobile.js +
// pwa.js). The card pictures live in artwork bundles that only the service worker (bundle-sw.js) can serve, so it
// first registers the worker, waits until the worker controls the page and runs this exact build, then imports the
// game. On failure the loading screen shows why, with Retry and a link to the game's own site.
// EXPECTED is filled in by tools/build_pwa.py with the build's version hash.
const EXPECTED = '__BUNDLE_VERSION__';
// Asks the controlling worker for its version and offline state (BUNDLE_STATUS); gives up after 8 s.
const status = () =>
  new Promise((resolve, reject) => {
    const channel = new MessageChannel(),
      timer = setTimeout(
        () => reject(Error('An update is ready. Close all game windows and reopen to finish updating.')),
        8000
      );
    channel.port1.onmessage = e => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(e.data);
    };
    navigator.serviceWorker.controller.postMessage({ type: 'BUNDLE_STATUS' }, [channel.port2]);
  });
// Discord Dec 1 (Galadorn): no top-level await. The itch.io desktop app's older Chromium rejects it ("Unexpected reserved
// word") before any line runs, so the message below never showed and the loading screen stayed on "Checking game files".
(async () => {
  try {
    // The itch.io desktop app serves games from itch-cave://, where no service worker can run (Discord, 2026-11-16).
    // The Windows app is the one desktop version (user, 2026-11-16), so this points there.
    if (!/^https?:$/.test(location.protocol))
      throw Error(
        'The itch.io desktop app cannot run this game. Play it in your web browser on itch.io, or get the Windows app, which runs fully offline: github.com/Thronior/ygo-rogue-duelist/releases/latest/download/YGO-Rogue-Windows-Setup.exe'
      );
    if (!navigator.serviceWorker)
      throw Error('This browser cannot load artwork inside the embedded player. Please open the game directly.');
    const registration = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(Error('The embedded player could not finish loading. Please retry or open the game directly.')),
          25000
        )
      )
    ]);
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Close other game windows and reopen to finish updating.')), 15000);
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
    const worker = await status();
    if (worker.version !== EXPECTED)
      throw Error('An update is ready. Close all game windows and reopen to finish updating.');
    document.documentElement.dataset.bundledArtwork = 'true';
    document.documentElement.dataset.offlineReady = String(worker.offlineReady);
    await Promise.all([import('./mobile.js'), import('./pwa.js')]);
  } catch (error) {
    document.querySelector('#loading-status').textContent = 'Unable to start here';
    document.querySelector('#loading-count').textContent = error.message;
    const actions = document.createElement('p');
    const retry = document.createElement('button');
    retry.textContent = 'Retry';
    retry.onclick = () => location.reload();
    actions.append(retry, ' ');
    const link = document.createElement('a');
    link.href = 'https://ygo-rogue.pages.dev/';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Open game directly';
    link.style.color = '#bcdff6';
    actions.append(link);
    document.querySelector('.loading').append(actions);
  }
})();
