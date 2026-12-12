// Shop relic locks (user, 2026-11-13): a lock on the top left of a relic's art keeps it through rerolls and into the next
// shop. Shared by the solo shop (data-do="relic-lock") and the Tag shop (data-tag="relic-lock").
// Padlock drawn in SVG; the shackle path is closed when `on` (locked) and open when not.
const icon = on =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10.5" rx="2.2" fill="currentColor"/><path d="${on ? 'M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7' : 'M8.2 10.5V7.8a3.8 3.8 0 0 1 7.3-1.5'}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
// True for an unsold relic offer the run has locked (run.relic_locks holds the relic ids).
export const relicLocked = (run, offer) =>
  offer.kind === 'artifact' && !offer.sold && (run.relic_locks || []).includes(offer.id);
// CSS classes for a relic shop card: has-relic-lock on every unsold relic, plus relic-locked when it is locked.
export const relicLockClass = (run, offer) =>
  offer.kind === 'artifact' && !offer.sold ? ` has-relic-lock${relicLocked(run, offer) ? ' relic-locked' : ''}` : '';
// Lock button markup for shop slot `index`; `trigger` is the data attribute the click handler looks for (solo shop or Tag shop).
export function relicLockButton(run, offer, index, trigger = 'data-do="relic-lock"') {
  if (offer.kind !== 'artifact' || offer.sold) return '';
  const on = relicLocked(run, offer);
  return `<button type="button" class="relic-lock" ${trigger} data-index="${index}" aria-pressed="${on}" aria-label="${on ? 'Unlock relic' : 'Lock relic'}" title="${on ? 'Locked: stays after rerolls and in the next shop' : 'Lock: keep this relic after rerolls and in the next shop'}">${icon(on)}</button>`;
}

// Shop relic banish (Discord suggestion, user 2026-11-24): a cross on the top right of a relic's art. The first tap arms it
// and shows a "Banish" confirm button over the art; that button pays and the shop never offers the relic again this run.
// Solo (data-do) and Tag (data-tag) shops. price = the price markup (coins, or LP with Blood Toll).
// Price (user, 2026-11-25): 20 coins, +10 for each relic banished this run (Tag: the team's shared list), at most 60. Mirrors
// campaign_expansion.banish_price.
const BANISH_BASE_PRICE = 20;
const BANISH_PRICE_STEP = 10; // per relic already banished this run
const BANISH_MAX_PRICE = 60;
// Price of the next banish this run: 20 coins, +10 per earlier banish, at most 60.
export const relicBanishPrice = run =>
  Math.min(BANISH_MAX_PRICE, BANISH_BASE_PRICE + BANISH_PRICE_STEP * (run?.relic_banishes || []).length);
// Cross button for shop slot `index`; when `armed` it is followed by the confirm button that shows the price.
export function relicBanishButton(offer, index, armed, price, affordable, attribute = 'data-do', label = 'Banish') {
  if (offer.kind !== 'artifact' || offer.sold) return '';
  const cross = `<button type="button" class="relic-banish${armed ? ' armed' : ''}" ${attribute}="relic-banish-arm" data-index="${index}" aria-pressed="${armed}" aria-label="${armed ? 'Keep relic' : 'Banish relic'}" title="${armed ? 'Keep this relic' : 'Banish: never offer this relic again this run'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>`;
  return (
    cross +
    (armed
      ? `<button type="button" class="relic-banish-confirm${affordable ? '' : ' fx-cant-afford'}" ${attribute}="relic-banish" data-index="${index}"><b>${label}</b><span class="relic-banish-price">${price}</span></button>`
      : '')
  );
}
// Tag banish requests (Ago on Discord, user 2026-12-10): a banish spends team coins, so one player's confirm only asks
// ("Ask to banish"). While it waits, the relic's art shows the request instead of the cross: the asker can Withdraw, the
// teammate can Banish (agree, paying the price of that moment) or Decline. mine = this screen's player asked.
// Markup shown over the relic art while a Tag banish request is pending: the asker's view, or the teammate's view.
export function relicBanishRequest(index, mine, price, affordable, asker = '') {
  if (mine)
    return `<div class="relic-banish-request mine" role="group"><b>Banish requested</b><button type="button" class="relic-banish-no" data-tag="relic-banish-cancel" data-index="${index}">Withdraw</button></div>`;
  return `<div class="relic-banish-request theirs" role="group"><b>${asker}Banish?</b><button type="button" class="relic-banish-yes${affordable ? '' : ' fx-cant-afford'}" data-tag="relic-banish" data-index="${index}"><b>Banish</b><span class="relic-banish-price">${price}</span></button><button type="button" class="relic-banish-no" data-tag="relic-banish-cancel" data-index="${index}">Decline</button></div>`;
}
// A relic's price in this run's shop (CodeKirin, Discord 2026-11-28: the encounter screen's relic preview shows its cost).
// Mirrors campaign_expansion.restock: the base price less the run's discount relics, then approved_relics.price's multipliers.
// Rounds half to even like Python's round(), so prices match the Python side exactly.
const pyRound = value => {
  const floor = Math.floor(value),
    fraction = value - floor;
  return fraction > 0.5 || (fraction === 0.5 && floor % 2) ? floor + 1 : floor;
};
const WOUNDED_MERCHANT_MULTIPLIER = 0.5;
const RUSTED_COMPASS_MULTIPLIER = 1.15;
const GRAND_BAZAAR_MULTIPLIER = 0.85;
// Price of relic `id` for this run, or 0 if unknown. Multipliers: shadow relics Wounded Merchant x0.5 and Rusted Compass x1.15, relic Grand Bazaar x0.85.
export function shopRelicPrice(content, run, id) {
  const base = Number(content.artifacts?.[id]?.[1]) || 0;
  if (!base) return 0;
  const relics =
    run?.challenge_level === -1 ? [] : [...(run?.artifacts || []), ...(run?.mirror_copy ? [run.mirror_copy] : [])];
  const copies = key => relics.filter(relic => relic === key).length;
  const discount = relics.reduce(
    (total, relic) =>
      total +
      (content.artifactInfo?.[relic]?.effect === 'discount' ? Number(content.artifactInfo[relic].amount) || 0 : 0),
    0
  );
  const multiplier =
    WOUNDED_MERCHANT_MULTIPLIER ** copies('cursed_wounded_merchant') *
    RUSTED_COMPASS_MULTIPLIER ** copies('cursed_rusted_compass') *
    GRAND_BAZAAR_MULTIPLIER ** copies('grand_bazaar');
  return Math.max(1, pyRound(Math.max(1, pyRound(base * Math.max(0, 1 - discount / 100))) * multiplier));
}
