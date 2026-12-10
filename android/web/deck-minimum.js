// Deck size and copy limit rules for the campaign deck editor. Used by mobile.js (deck editor)
// and tag-ui.js. Python makes the same decisions on its side (approved_relics, campaign.limit_identity), so changes here
// must match it.
// Keep the campaign display in step with approved_relics.minimum.
// How many copies of relic `key` the run holds (a Mirror copy counts as one more; none in Challenge LVL -1).
const copies = (run, key) =>
  run.challenge_level === -1
    ? 0
    : (run.artifacts || []).filter(k => k === key).length + (run.mirror_copy === key ? 1 : 0);
// Keep in step with content.fixed_deck: the Deck Assembler variant edits his own deck.
export function fixedDeck(run, character = {}) {
  return !!(character.copycat || (character.engine_deck && !run?.variant));
}
// Mods' deck rules (mod_deck_rules.py, deck-rules.json): Python puts the rules in force into run.deck_rules
// ({min, max, extra, copies (null = no limit), banlist, cards: {id: copies allowed}, listed}); only the keys a mod sets.
const modRules = run => run?.deck_rules || {};
// Smallest legal Main Deck size: 20, plus 10 for every 3 rounds played (up to 40, or 40 after the first loop). A mod's
// min replaces that. Collector's Burden adds 10 per copy, Deck Thinning takes 10 per copy, and Singleton Pact drops
// it to the floor (20, or lower if a mod asks for less).
export function deckMinimum(run, character = {}) {
  if (fixedDeck(run, character)) return 20;
  let progress = run.secret_challenge
    ? (run.secret_deck_minimum ?? 40)
    : run.loop > 0
      ? 40
      : Math.min(40, 20 + 10 * Math.floor(Math.max(0, run.round || 0) / 3));
  const modded = run.secret_challenge ? null : (modRules(run).min ?? null),
    floor = modded == null ? 20 : Math.min(20, modded);
  if (modded != null) progress = modded;
  if (copies(run, 'cursed_singleton_pact')) return floor;
  return Math.max(
    floor,
    progress +
      10 * copies(run, 'cursed_collectors_burden') -
      (run.secret_challenge ? 0 : 10 * copies(run, 'deck_thinning'))
  );
}
// mod_deck_rules.main_max / extra_max.
// Largest Main Deck: the mod's max (default 60), never below the minimum.
export function deckMaximum(run, character = {}) {
  return Math.max(modRules(run).max ?? 60, Math.min(60, deckMinimum(run, character)));
}
// Largest Extra Deck: the mod's value, 15 by default.
export function extraMaximum(run) {
  return modRules(run).extra ?? 15;
}
// approved_relics.copy_limit: null means no limit.
// Copies of one card allowed: 3 normally, 1 with Singleton Pact, none (null) with Broken Limiter, or a mod's value.
export function copyLimit(run) {
  if ((run.artifacts || []).includes('broken_limiter')) return null;
  if (copies(run, 'cursed_singleton_pact')) return 1;
  const rules = modRules(run);
  return 'copies' in rules ? rules.copies : 3;
}
// approved_relics.card_limit: a mod's Forbidden (0) / Limited (1) / Semi-Limited (2) list lowers some cards' limits.
// `card` is the card object (an alias, e.g. Harpie Lady 1, counts as the card it is treated as).
// The limit for one card: the general limit, lowered by a mod's list entry for that card.
export function cardLimit(run, card) {
  const general = copyLimit(run),
    listed = modRules(run).cards;
  if (!listed || !card) return general;
  const n = listed[card.id] ?? listed[card.data?.alias];
  return n == null ? general : general == null ? n : Math.min(general, n);
}
// True when a mod lists per-card limits.
const listedCards = run => !!modRules(run).cards && Object.keys(modRules(run).cards).length > 0;
// The limit deck-stacks.js groupStacks takes: a number, or per card whether that stack is at its limit.
export function stackLimit(run, cardById) {
  if (!listedCards(run)) return copyLimit(run);
  return id => {
    const n = cardLimit(run, cardById(id));
    if (n == null) return false;
    let have = 0;
    for (const i of run.selected || []) if (run.pool[i] === id) have++;
    return have >= n;
  };
}
// The limit deck-stacks.js applyTaps takes: a number, or the limit of each card.
export function tapLimit(run, cardById) {
  return listedCards(run) ? id => cardLimit(run, cardById(id)) : copyLimit(run);
}
// Keep in step with campaign.limit_identity: a card treated as another (alias: Harpie Lady 1/2/3, A Legendary Ocean,
// alternate artworks) counts as that card. [{name, count, limit}] for every card over the limit.
export function overCopyLimit(run, cardById) {
  const counts = new Map(),
    limits = new Map();
  for (const i of run.selected || []) {
    const c = cardById(run.pool[i]);
    if (!c) continue;
    const alias = c.data?.alias,
      base = alias ? cardById(alias) : null,
      name = (base || c).name;
    counts.set(name, (counts.get(name) || 0) + 1);
    const n = cardLimit(run, c);
    if (n != null && !(limits.get(name) <= n)) limits.set(name, n);
  }
  return [...counts]
    .filter(([name, n]) => limits.has(name) && n > limits.get(name))
    .map(([name, count]) => ({ name, count, limit: limits.get(name) }));
}
// One-line description of the deck rules in force, for the deck editor.
export function copyLimitText(run) {
  const limit = copyLimit(run),
    pact = copies(run, 'cursed_singleton_pact') > 0,
    rules = modRules(run);
  let text =
    limit === null
      ? 'No copy limit (Broken Limiter).'
      : limit === 1 && pact
        ? 'One copy of each card (Singleton Pact).'
        : limit === 3
          ? 'Maximum three copies.'
          : `Maximum ${limit} ${limit === 1 ? 'copy' : 'copies'} of each card.`;
  if (rules.listed) {
    const l = rules.listed,
      parts = [
        [l.forbidden, 'Forbidden'],
        [l.limited, 'Limited'],
        [l.semi_limited, 'Semi-Limited']
      ]
        .filter(([n]) => n)
        .map(([n, w]) => `${n} ${w}`);
    if (parts.length) text += ` ${rules.banlist ? `Banlist “${rules.banlist}”: ` : 'Banlist: '}${parts.join(', ')}.`;
  }
  if (rules.max != null && rules.max !== 60) text += ` Main Deck at most ${deckMaximum(run)}.`;
  if (rules.extra != null && rules.extra !== 15) text += ` Extra Deck at most ${rules.extra}.`;
  return text;
}
// The toast when a tap would go over a card's limit.
export function copyLimitToast(run, card) {
  const n = card ? cardLimit(run, card) : copyLimit(run);
  return n === 0
    ? 'This card is Forbidden.'
    : n === 1 && copies(run, 'cursed_singleton_pact')
      ? 'Singleton Pact allows only 1 copy of each card.'
      : n === 3
        ? 'Maximum three copies of a card.'
        : `Maximum ${n} ${n === 1 ? 'copy' : 'copies'} of this card.`;
}
// A Forbidden / Limited / Semi-Limited mark for a deck editor tile (the Ultimate Collector's limit icon), '' for others.
// Only Forbidden (0), Limited (1) and Semi-Limited (2) get a mark; limits of 3 or more return ''.
export function banMark(run, card) {
  const n = modRules(run).cards?.[card?.id] ?? modRules(run).cards?.[card?.data?.alias];
  if (n == null || n > 2) return '';
  const word = n === 0 ? 'Forbidden' : n === 1 ? 'Limited' : 'Semi-Limited';
  return `<i class="collector-limit-icon limit-${n} deck-rules-mark" title="${word}: ${n === 0 ? 'not allowed in the Deck' : `at most ${n} in the Deck`}" aria-label="${word}">${n}</i>`;
}
// Shows the "Minimum Deck Size +N" note after the minimum has just gone up (run.last_deck_minimum_increase).
export function deckMinimumNotice(run) {
  const increase = Number(run.last_deck_minimum_increase) || 0;
  return increase > 0 ? `<p class="deck-minimum-increase" role="status">Minimum Deck Size +${increase}</p>` : '';
}
