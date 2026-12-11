// Copycat Mirror (fused relic, user Dec 11): before each Duel the player chooses 1 other relic it copies for that Duel.
// The same rules as relics_dec10_b.pending: each other owned relic once, never a mirror, Blank Relic, a run-wide deck
// rule or a choice relic; one option needs no question (the server takes it). The pick is sent as 'relic-card'.
import { safe } from './experience-ui.js';

const KEY = 'copycat_mirror';
const NOT_COPIED = new Set([
  KEY,
  'magic_mirror',
  'blank_relic',
  'deck_thinning',
  'cursed_singleton_pact',
  'relic_picker',
  'card_picker',
  'name_changer',
  'weighted_coins',
  'weighted_dice'
]);

// The run's relics Copycat Mirror may copy, each listed once.
export function copycatOptions(r) {
  const out = [];
  for (const key of r?.artifacts || []) if (!NOT_COPIED.has(key) && !out.includes(key)) out.push(key);
  return out;
}

// The choice to ask before the next Duel, or null when there is none to ask (no mirror, fewer than 2 options, or a pick
// that is still one of the options).
export function pendingCopycatChoice(r) {
  if (!r || r.challenge_level === -1 || !(r.artifacts || []).includes(KEY)) return null;
  const relics = copycatOptions(r);
  return relics.length < 2 || relics.includes(r.copycat_choice) ? null : { kind: KEY, relics };
}

// The choice window: one card per relic, each with a "Copy this relic" button.
export function copycatChoiceMarkup(content, choice, { relicImage, relicArtwork, btn }) {
  return `<div class="relic-offer copycat-choice"><p>Choose 1 other relic you own. Copycat Mirror copies its effects during your next Duel.</p><div class="relic-offer-options">${choice.relics
    .map(key => {
      const row = content.artifacts[key];
      if (!row) return '';
      const [name, , text] = row;
      return `<article><h3>${safe(name)}</h3>${relicArtwork(relicImage(content.artifactInfo[key]?.art))}<p>${safe(text)}</p>${btn('Copy this relic', 'copycat-pick', `data-relic="${safe(key)}"`, 'primary')}</article>`;
    })
    .join('')}</div></div>`;
}
