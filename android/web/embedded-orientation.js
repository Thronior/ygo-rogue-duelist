// Release a hosting player's fullscreen orientation lock where permitted.
// Only acts when the game runs inside an iframe (win.top !== win.self), e.g. on a game-hosting site that locks the
// screen to landscape. Returns a function that removes the listeners. Imported by mobile.js.
export function releaseEmbeddedOrientation(win = window, doc = document) {
  if (win.top === win.self) return () => {};
  const unlock = () => {
    try {
      win.screen?.orientation?.unlock?.();
    } catch {}
  };
  unlock();
  doc.addEventListener('fullscreenchange', unlock);
  win.addEventListener('pageshow', unlock);
  return () => {
    doc.removeEventListener('fullscreenchange', unlock);
    win.removeEventListener('pageshow', unlock);
  };
}
