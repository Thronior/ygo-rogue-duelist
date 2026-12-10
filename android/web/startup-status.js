// Classic script loaded from index.html (not a module) before the game scripts. It shows a Retry button on the
// ".loading" screen if a game file fails to load or boot hangs, so a player is never stuck on a blank loading screen.
// Exposes window.startupFailed(message), which later boot code can call too.
(() => {
  let failed = false;
  window.startupFailed = message => {
    if (failed || !document.querySelector('.loading')) return;
    failed = true;
    const status = document.querySelector('#loading-status');
    if (status) status.textContent = 'Could not finish loading: ' + message;
    const section = document.querySelector('.loading');
    if (section && !section.querySelector('button')) {
      const button = document.createElement('button');
      button.textContent = 'Retry loading';
      button.onclick = () => location.reload();
      section.append(button);
    }
  };
  addEventListener('error', e => {
    if (document.querySelector('.loading')) window.startupFailed(e.message || 'A required game file could not load.');
  });
  addEventListener('unhandledrejection', e => {
    if (document.querySelector('.loading')) window.startupFailed(e.reason?.message || 'Connection interrupted.');
  });
  // After 45 seconds on the loading screen, offer a Retry button even if no error was reported (slow or stalled connection).
  setTimeout(() => {
    const section = document.querySelector('.loading');
    if (section && !section.querySelector('button')) {
      const button = document.createElement('button');
      button.textContent = 'Loading taking too long? Retry';
      button.onclick = () => location.reload();
      section.append(button);
    }
  }, 45000);
})();
