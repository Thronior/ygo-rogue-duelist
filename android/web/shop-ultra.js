// Spots Ultra Rare singles in the shop (imported by mobile.js and tag-ui.js). isShopUltra marks the product tile with the
// `shop-ultra` CSS class; announceShopUltra fires a document 'shop-ultra' event that mobile.js listens to.
import { isUltra } from './ultra-rarity.js';
// Shop layouts already announced, so a redraw of the same shop does not repeat the event (capped at 100 below).
const seen = new Set();
// True for an unsold single card that is Ultra Rare (by the ultra-rarity list or by any printing in its sets).
export function isShopUltra(item, cards) {
  return (
    item.kind === 'single' &&
    !item.sold &&
    (isUltra(item.id) || cards.find(c => c.id === item.id)?.sets?.some(s => s.rarity === 'Ultra Rare'))
  );
}
// Fires the 'shop-ultra' event once per shop (run start, round and item list make the key).
export function announceShopUltra(run, cards) {
  const key = JSON.stringify([run.started_at, run.round, run.shop?.map(x => [x.kind, x.id])]);
  if (seen.has(key) || !run.shop?.some(x => isShopUltra(x, cards))) return;
  seen.add(key);
  if (seen.size > 100) seen.delete(seen.values().next().value);
  document.dispatchEvent(new CustomEvent('shop-ultra'));
}
