// Favourite booster packs (Discord 2026-11-10, Eriko): a star on shop offers (solo and Tag), on Collection › Packs tiles and in
// the pack details. Favourites go first on the shop's pack shelf and in Collection, and the shelf heading counts those in stock.
// Imported by encounter-reveal.js, mobile.js and tag-ui.js.
// Saved per device in settings.favoritePacks (storage.py). The star sits outside [data-shop-item], so it never selects a pack.
// Pack ids the player starred; filled from settings by loadFavouritePacks.
const favourites = new Set();
// Escapes text for use inside an HTML attribute.
const escapeAttribute = text =>
  String(text ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
// Replaces the favourites with the saved list (ignores anything that is not a string id).
export function loadFavouritePacks(list) {
  favourites.clear();
  for (const id of Array.isArray(list) ? list : []) if (typeof id === 'string') favourites.add(id);
}
// True when the pack id is starred.
export const isFavouritePack = id => favourites.has(id);
// Stars or unstars a pack and returns the new list to save in settings.favoritePacks.
export function toggleFavouritePack(id) {
  if (favourites.has(id)) favourites.delete(id);
  else favourites.add(id);
  return [...favourites];
}
// Stable: favourites first, everything else keeps its order.
export const favouritesFirst = (list, idOf = x => x) =>
  list
    .map((x, i) => ({ x, i, f: favourites.has(idOf(x)) ? 1 : 0 }))
    .sort((a, b) => b.f - a.f || a.i - b.i)
    .map(entry => entry.x);
// Small star button for shop offers and Collection tiles; data-do="pack-favourite" is handled by the screens' click handlers.
export function packStar(id, name, cls = '') {
  const on = favourites.has(id);
  return `<button type="button" class="pack-fav ${cls}" data-do="pack-favourite" data-pack="${escapeAttribute(id)}" aria-pressed="${on}" aria-label="${on ? 'Remove from favourites' : 'Add to favourites'}: ${escapeAttribute(name)}" title="${on ? 'Favourite pack' : 'Add to favourites'}"><span aria-hidden="true">${on ? '★' : '☆'}</span></button>`;
}
// Wider star + text toggle used in the pack details window.
export function packFavouriteToggle(id) {
  const on = favourites.has(id);
  return `<button type="button" class="pack-fav-toggle" data-do="pack-favourite" data-pack="${escapeAttribute(id)}" aria-pressed="${on}"><span aria-hidden="true">${on ? '★' : '☆'}</span> <span>${on ? 'Favourite pack' : 'Add to favourites'}</span></button>`;
}
// Shelf heading badge, empty when no favourite pack is in stock.
export const favouritesInStock = count =>
  count
    ? `<span class="fav-instock"><span aria-hidden="true">★</span> <span>Favourites in stock: ${count}</span></span>`
    : '';
