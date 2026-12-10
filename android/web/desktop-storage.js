// Keeps Tag room reconnect data across sessions when the game is opened by the desktop launcher.
// Imported by mobile.js.
// Guest browser sessions cannot sign in or sync. Keep only game reconnect data
// in the desktop save directory so closing that session does not lose a room.
// Called once at startup by mobile.js. Only active when the page URL has ?desktop=<token> (the desktop
// launcher); otherwise it returns at once. Mirrors the allowed localStorage keys to the launcher through its
// /desktop-rpc endpoint (the token goes in the X-Shadow-Token header).
export async function installDesktopStorage() {
  const token = new URLSearchParams(location.search).get('desktop');
  if (!token) return;
  const rpc = async (action, value) => {
    const r = await fetch('/desktop-rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shadow-Token': token },
      body: JSON.stringify({ action, value })
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Could not save reconnect data');
    return data.result;
  };
  // Only Tag room reconnect keys are mirrored: the last room code, the room server, saved drafts, and the
  // keys that start with http(s): and contain ":tag:" or ":tag-outbox:".
  const allowed = k =>
    ['tag-last-code', 'tag-endpoint'].includes(k) ||
    k.startsWith('tag-draft:') ||
    (/^https?:/.test(k) && /:tag:|:tag-outbox:/.test(k));
  const set = Storage.prototype.setItem,
    remove = Storage.prototype.removeItem;
  // Restore the saved reconnect keys into localStorage before the game reads them (uses the original setItem).
  const saved = await rpc('desktop-storage-load');
  for (const [key, value] of Object.entries(saved))
    if (allowed(key) && typeof value === 'string') set.call(localStorage, key, value);
  let queue = Promise.resolve();
  // Writes are chained so they reach the launcher in order; flushDesktopStorage() waits for the last one.
  window.flushDesktopStorage = () => queue;
  const persist = (key, value) => {
    queue = queue.catch(() => {}).then(() => rpc('desktop-storage-write', { key, value }));
    queue.catch(error => console.error('Reconnect data:', error.message));
  };
  // From here every localStorage write/remove of an allowed key is also sent to the launcher (null = removed).
  Storage.prototype.setItem = function (key, value) {
    set.call(this, key, value);
    if (this === localStorage && allowed(String(key))) persist(String(key), String(value));
  };
  Storage.prototype.removeItem = function (key) {
    remove.call(this, key);
    if (this === localStorage && allowed(String(key))) persist(String(key), null);
  };
}
