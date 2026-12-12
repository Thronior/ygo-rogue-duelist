// Text and markup helpers shared by the solo and Tag screens: curse descriptions and icons, victory reward rows, the
// shop reroll price, material pickers' status line and collection filters. Imported by mobile.js, tag-ui.js and several
// window modules (cheat-mode, choice-relics-ui, coin-scorecard, collector-ui, duel-replay-viewer, relic-inspect, run-card).
import { freeJarUse, restockFreeLeft } from './jar-relics.js';
import { packSummaryParts } from './pack-summary.js';
import { modCurseIcon } from './mod-loader.js';
import { assetURL } from './startup-assets.js';

const TYPE_MONSTER = 1; // EDOPro card type bits
const TYPE_SPELL = 2;
const TYPE_TRAP = 4;
const LOW_AMOUNT = 0xffff; // a sum selection's amount: one value in the low 16 bits, an optional second above them
// Escapes text for the HTML strings built in this module.
export const safe = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// Short local date and time from a save's Unix-seconds timestamp, or "Not recorded".
export function lastPlayed(value) {
  const date = new Date(Number(value) * 1000);
  return value && Number.isFinite(+date)
    ? date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'Not recorded';
}
// The pieces come from pack-summary.js, which also decides the cards each linked term in the pack window stands for.
// One-line description of a pack for its window.
export function packSummary(content, pid) {
  const parts = packSummaryParts(content, pid);
  if (!parts) return '';
  const { types, attributes, series, themes, count } = parts;
  const composition = attributes.length
    ? `Attributes: ${attributes.join(', ')}. `
    : `${types.length ? 'Main monster types: ' + types.join(', ') + '. ' : ''}`;
  return `${composition}${series.length ? 'Archetypes: ' + series.join(', ') + '. ' : ''}Support: ${themes.join(', ') || 'mixed monsters, Spells and Traps'}. ${count} different cards. Click to inspect.`;
}
// The split comes from the relic data (approved_relics.CURSED_PARTS, shipped as artifactInfo.parts) when the text
// alone does not split cleanly.
// Splits a shadow relic's text into [benefit, drawback].
export function cursedParts(key, text, parts) {
  if (parts?.length === 2) return parts;
  let at = text.indexOf(', but ');
  if (at >= 0) return [text.slice(0, at) + '.', text.slice(at + 6)];
  at = text.search(/\.\s+(?=[A-Z])/);
  if (at >= 0) return [text.slice(0, at + 1), text.slice(at + 2)];
  return [text, 'This effect also changes your own side of the duel.'];
}
// HTML with the benefit and drawback boxes of a shadow relic.
export function cursedMarkup(key, text, parts) {
  const [good, bad] = cursedParts(key, text, parts);
  return `<div class="relic-benefit" aria-label="Benefit"><p>${safe(good)}</p></div><div class="relic-drawback" aria-label="Drawback"><p>${safe(bad)}</p></div>`;
}
// Collection "effect" filter name -> regex over the card text (null = no filter).
export const EFFECT_FILTERS = {
  'Any effect': null,
  'Removal': /destroy|banish|return.*(?:hand|deck)/i,
  'Draw / search': /draw|add.*(?:deck|gy|graveyard).*hand/i,
  'Recovery': /gain.*LP|increase.*Life Points|recover/i,
  'Negation': /negate/i,
  'Summoning': /Special Summon|Ritual Summon|Fusion Summon/i,
  'ATK / DEF': /ATK|DEF/i
};
// True when `card` passes the Type (Monster/Spell/Trap by the card's type bits), Attribute and effect filters.
export function matchesFilters(card, type, attribute, effect) {
  return (
    (!type ||
      type === 'All types' ||
      (type === 'Monster'
        ? card.data.type & TYPE_MONSTER
        : type === 'Spell'
          ? card.data.type & TYPE_SPELL
          : card.data.type & TYPE_TRAP)) &&
    (!attribute || attribute === 'All attributes' || card.attribute === attribute) &&
    (!EFFECT_FILTERS[effect] || EFFECT_FILTERS[effect].test(card.desc || ''))
  );
}
// Status line for a material/tribute picker: whether the current selection is valid and what is still missing.
// `message` is the engine's select message, `selected` the chosen indices, `M` the message-type table.
export function materialStatus(message, selected, engine, M) {
  const indices = [...selected];
  // Fixed-count pickers (Five-Headed Dragon's 5 materials, flag dd908c58, 2026-11-27) say how many are chosen and how many
  // are still needed: with no Cancel once a material is picked, players kept toggling the same cards.
  if (message.type === M.SELECT_UNSELECT_CARD) {
    if (message.can_finish) return { valid: true, text: 'Selection is valid.' };
    const chosen = (message.unselect_cards || []).length,
      need = Number(message.min) || 0,
      left = need - chosen;
    return {
      valid: false,
      text:
        need > 0 && left > 0
          ? left === 1
            ? `${chosen} of ${need} chosen. Choose 1 more.`
            : `${chosen} of ${need} chosen. Choose ${left} more.`
          : 'Choose or remove materials to complete the selection.'
    };
  }
  if (message.type === M.SELECT_SUM) {
    const chosen = [...(message.selects_must || []), ...indices.map(i => message.selects[i])];
    const low = chosen.reduce(
        (total, select) =>
          total + Math.min(select.amount & LOW_AMOUNT, select.amount >>> 16 || select.amount & LOW_AMOUNT),
        0
      ),
      high = chosen.reduce((total, select) => total + Math.max(select.amount & LOW_AMOUNT, select.amount >>> 16), 0);
    const valid = engine.sumValid(message, indices);
    return {
      valid,
      text: `Selected Levels: ${low === high ? low : low + '–' + high} / ${message.amount}${message.select_max ? ' or more' : ''}. ${valid ? 'Valid materials.' : 'Choose a valid combination; extra unnecessary materials cannot be used.'}`
    };
  }
  const units = indices.reduce(
    (total, i) => total + (message.type === M.SELECT_TRIBUTE ? message.selects[i].release_param || 1 : 1),
    0
  );
  const valid = units >= message.min && indices.length <= message.max;
  return {
    valid,
    text: valid
      ? 'Selection is valid.'
      : `Selected ${units}; choose ${message.min}–${message.max}${message.type === M.SELECT_TRIBUTE ? ' tribute value' : ' cards'}.`
  };
}

// Compact boss-curse buttons share the same descriptions in solo and tag.
// Discord Dec 9 (Nori): amplified Time Limit said "20 turns (counting that turn as the 6th turn)"; it now says 15 turns,
// counting that turn as the 1st, the same count (challenge_levels.py has the same text).
export function curseDescription(content, key, level = 0) {
  return level >= 2
    ? {
        relic_seal:
          'Negate all effects of your relics during this Duel, including their benefits and drawbacks. Shop and post-duel effects are unaffected.',
        frailty: 'Your monsters lose 400 ATK.',
        enemy_power: 'Enemy monsters gain 400 ATK.',
        hunger: 'Your monsters lose 600 DEF.',
        tax: 'Take 500 damage at the end of each of your turns.',
        mercy: 'Your outgoing battle damage is reduced to one third.',
        drain: 'Start this duel with 2000 fewer LP, minimum 1000.',
        brittle: 'Your monsters lose 200 ATK and 400 DEF.',
        short_handed: 'Start this duel with 3 fewer cards in your hand, minimum 1.',
        exposed: 'You take twice as much battle damage during this duel.',
        fireproof_vest: 'Your opponent takes no effect damage during this duel.',
        spell_jammer: 'Activating a Spell Card costs 600 LP.',
        trap_jammer: 'Activating a Trap Card costs 600 LP.',
        monster_jammer: 'Activating a monster effect costs 600 LP.',
        shield_breaker:
          'You cannot Summon or Set monsters in Defense Position. Effects that would Summon a monster in Defense Position cannot be activated.',
        relic_mirror: 'Your opponent gets 4 random relics you have during this duel.',
        hand_limiter: 'Your hand size limit is reduced by 3 (min. 0).',
        no_specials: 'You cannot Special Summon monsters.',
        miller: 'Once per Duel, during your Standby Phase, send the top 50% of your Deck to the GY (rounded down).',
        effect_reverser:
          'Effect damage you inflict to your opponent becomes healing, and healing you give your opponent becomes damage.',
        no_recovery: 'You cannot recover LP during this duel.',
        rain_of_mercy: "At the start of your opponent's Standby Phase, they gain 800 LP.",
        mirror_stats: 'Swap the original ATK and DEF of only your monsters.',
        time_limit:
          'At the start of your opponent\'s first turn, they apply the effect of "Final Countdown" without paying its cost: after 15 turns have passed (counting that turn as the 1st turn), they win the Duel.',
        junk: 'At the start of the Duel, shuffle 10 random cards from the Stinkers pack into your Deck. They are only in your Deck for this Duel.',
        tribute_payment: 'You cannot Tribute Summon or Tribute Set monsters.',
        ashen_droll:
          'You cannot add cards to your hand, except by drawing them, and you cannot draw cards, except for your normal draw (1 card) in your Draw Phase.',
        ojamagic:
          'At the start of the Duel: Special Summon 3 "Ojama Tokens" (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. They cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 1000 damage.'
      }[key] ||
        content.curses[key]?.[1] ||
        ''
    : content.curses[key]?.[1] || '';
}
// Boss curse key -> icon name under assets/icons/yugipedia/genres-<name>.png.
const CURSE_ICONS = {
  frailty: 'increase-decrease-atk-def',
  hunger: 'increase-decrease-atk-def',
  enemy_power: 'increase-decrease-atk-def',
  brittle: 'increase-decrease-atk-def',
  mirror_stats: 'increase-decrease-atk-def',
  tax: 'reduce-life-points',
  drain: 'reduce-life-points',
  exposed: 'reduce-life-points',
  no_recovery: 'recover-life-points',
  fireproof_vest: 'recover-life-points',
  effect_reverser: 'recover-life-points',
  rain_of_mercy: 'recover-life-points-swapped',
  shield_breaker: 'change-card-position',
  relic_mirror: 'get-control',
  hand_limiter: 'hand-destruction',
  no_specials: 'special-summon',
  miller: 'deck-destruction',
  spell_jammer: 'cancel-out-effect',
  trap_jammer: 'cancel-out-effect',
  monster_jammer: 'cancel-out-effect',
  short_handed: 'hand-destruction',
  mercy: 'restrict-attack',
  relic_seal: 'cancel-out-effect',
  time_limit: 'spell-counter',
  junk: 'return-card',
  tribute_payment: 'cannot-perform-normal-summon',
  ashen_droll: 'search-deck',
  ojamagic: 'token'
};
// A mod's curse can bring its own icon (mod-loader.modCurseIcon): a picture of the mod, or one of these icons by name.
export const curseIconFile = key => {
  const own = modCurseIcon(key);
  if (own)
    return /\.(png|jpe?g|webp|svg)$/i.test(own)
      ? assetURL(`assets/curses/${own}`)
      : `assets/icons/yugipedia/genres-${own}.png`;
  return `assets/icons/yugipedia/genres-${CURSE_ICONS[key] || 'cancel-out-effect'}.png`;
};
// Repeated curses (three Trap Jammers) show once with a ×N badge, in first-seen order.
export function curseStacks(keys) {
  const counts = new Map();
  for (const key of keys || []) counts.set(key, (counts.get(key) || 0) + 1);
  return [...counts].map(([key, count]) => ({ key, count }));
}
// "×N" on a curse taken more than once.
export const curseCountBadge = count => (count > 1 ? `<span class="relic-count curse-count">×${count}</span>` : '');
// Body of the curse-info dialog; the ×N line only appears for stacked curses.
export const curseInfoMarkup = (content, key, level, count = 1) =>
  `${count > 1 ? `<p class="curse-stack-count"><span class="relic-count curse-count">×${count}</span></p>` : ''}<p>${safe(curseDescription(content, key, level))}</p>`;
// The row of boss curse icon buttons (data-tag for Tag screens, data-do for solo) that open the curse-info window.
export function curseIcons(content, keys, tag = false) {
  return `<div class="opponent-curses" aria-label="Boss curses">${curseStacks(keys)
    .map(({ key, count }) => {
      const name = content.curses[key]?.[0] || key;
      return `<button class="curse-icon curse-${safe(key)}" ${tag ? 'data-tag' : 'data-do'}="curse-info" data-curse="${safe(key)}"${count > 1 ? ` data-count="${count}"` : ''} aria-label="${safe(name)}"><img src="${curseIconFile(key)}" alt="">${curseCountBadge(count)}</button>`;
    })
    .join('')}</div>`;
}

// secretLabels: hidden coin feats (content.secretCoinRules), shown first with their own mark when earned.
// notes: run.last_reward_notes, {label: [multiplier, relic]} for the multiplying lines (Glass Shard ×9 with Magic Mirror,
// Challenge level penalty −25%), so the total can be followed (Discord, 2026-11-23).
// HTML rows for the reward tally after a duel; battle bonuses go into one collapsible group with their sum.
export function victoryRewardsMarkup(rewards, bonusLabels, secretLabels, notes = {}) {
  const labels = new Set(bonusLabels || []),
    secret = new Set(secretLabels || []),
    earned = Object.entries(rewards || {}).filter(([, value]) => value),
    bonuses = earned.filter(([label]) => labels.has(label));
  const note = label => {
    const [factor, relic] = notes?.[label] || [];
    return factor
      ? ` <small class="reward-note"><span>${safe(factor)}</span>${relic ? ` <span>${safe(relic)}</span>` : ''}</small>`
      : '';
  };
  const row = ([label, value]) =>
    `<p class="row"><span><span>${safe(label)}</span>${note(label)}</span><b>${value > 0 ? '+' : ''}${value}</b></p>`;
  const hidden = earned
    .filter(([label]) => secret.has(label))
    .map(
      ([label, value]) =>
        `<p class="row secret-feat"><span><small>Hidden feat!</small>${safe(label)}</span><b>+${value}</b></p>`
    )
    .join('');
  const ordinary = earned
    .filter(([label]) => !labels.has(label) && !secret.has(label))
    .map(row)
    .join('');
  return (
    hidden +
    ordinary +
    (bonuses.length
      ? `<details class="battle-bonuses" open><summary><span>Battle bonuses</span><b>+${bonuses.reduce((sum, [, value]) => sum + value, 0)}</b></summary><div class="battle-bonus-list" tabindex="0" role="region" aria-label="Earned battle bonuses">${bonuses.map(row).join('')}</div></details>`
      : '')
  );
}

// Coins for the next shop reroll: 10, 20, 40, 60, 100, 150, then 200 + 50 per further reroll; free while a Dice Jar
// use or a restock is available; a mod can scale it with run.mod_reroll_factor (rounded to nearest).
export function shopRerollPrice(run) {
  if (freeJarUse(run, 'dice_jar', 'shop') || restockFreeLeft(run) > 0) return 0;
  const rerolls = Math.max(0, Math.trunc(run.shop_rerolls || 0)),
    price = rerolls < 6 ? [10, 20, 40, 60, 100, 150][rerolls] : 200 + 50 * (rerolls - 6);
  /* a mod's reroll price (mod_shop_items.py) */ const factor = Number(run.mod_reroll_factor);
  return factor >= 0 && run.mod_reroll_factor != null ? Math.max(0, Math.floor(price * factor + 0.5)) : price;
}
