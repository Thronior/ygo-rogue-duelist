// Imported first by mobile.js for its side effect (it also runs itself at load); returns { available, storage }.
// Discord Dec 9 (Chris, iPhone 14 Pro, iOS 26, Safari / Chrome / home-screen app): opening Settings showed
// "null is not an object (evaluating 'localStorage.getItem')". WebKit's window.localStorage can return null (storage
// switched off for the page, or the document no longer current for it), and dozens of reads in the game assume an object.
// window.localStorage is replaced by a getter that returns the live object when there is one, else the one this page
// started with, else a stand-in that reads nothing and refuses writes, so saving still reports its usual failure
// (mobile.js SAVE_FAILED) instead of pretending to keep progress. Runs once at load; the getter costs one property read.
export function guardLocalStorage(win = globalThis) {
  let initial = null;
  try {
    initial = win.localStorage;
  } catch {}
  const fallback = {
    get length() {
      return 0;
    },
    key: () => null,
    getItem: () => null,
    setItem() {
      throw Error('Local storage is not available in this browser.');
    },
    removeItem() {},
    clear() {}
  };
  const stored = initial || fallback;
  let descriptor = null;
  for (let o = win; o && !descriptor; o = Object.getPrototypeOf(o))
    descriptor = Object.getOwnPropertyDescriptor(o, 'localStorage');
  const live = descriptor?.get;
  try {
    Object.defineProperty(win, 'localStorage', {
      configurable: true,
      enumerable: true,
      get() {
        let now = null;
        try {
          now = live ? live.call(win) : null;
        } catch {}
        return now || stored;
      }
    });
  } catch {}
  return { available: !!initial, storage: stored };
}
if (typeof window !== 'undefined') guardLocalStorage(window);
