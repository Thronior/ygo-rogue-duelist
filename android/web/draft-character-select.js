// Markup for the character select screen of Draft Duels rooms (imported by draft-ui.js). Click handlers are
// attached by the caller through the data-collector attributes below.
import { alternateUnlocked } from './difficulty-preference.js';
import { randomCharacterButton } from './random-character.js';
import { listingFields } from './room-list.js';
// HTML-escape text before it goes into the markup strings below.
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// Use the campaign roster, hero, loadout and responsive character-select styles.
// noRelics: the host's "No relics" room setting (2026-11-15); only Host uses it, a guest gets the host's setting.
// variant 1 (2026-11-16): the second loadout's packs and signature cards, unlocked as in solo (unlocked).
// Not in Draft Duels (user, 2026-11-17): Copycat's standard loadout (it copies an opponent) and both Dueling Engine
// loadouts (Structure Deck runs). They stay greyed out; Copycat's Randomizer stays playable. The Worker refuses them too.
export const draftBlocked = (c, variant = 0) => !!c && (!!c.engine_deck || (!!c.copycat && variant !== 1));
// True when a Draft room may pick the character: never a Dueling Engine loadout, and Copycat only through its alternate
// loadout once unlocked.
export const draftCharacterOpen = (c, unlocked) => !!c && !c.engine_deck && (!c.copycat || (!!c.alternate && unlocked));
// teamRoom (2026-11-26): the host's "2v2 (4 players)" setting; null leaves the option out.
// starterRelics (2026-12-01): the host's "Starter relics" setting; while it is on, `starter` (the relic icon markup from
// draft-ui.js) shows the relic this loadout brings. No relics turns it off, so the box is disabled then.
// Returns the whole screen as an HTML string. selected = character id, image(id) = card image url,
// variant 0 = standard loadout, 1 = alternate loadout.
export function draftCharacterSelect(
  content,
  selected,
  image,
  profile = {},
  { noRelics = false, teamRoom = null, starterRelics = false, starter = '', variant = 0, unlocked = false } = {}
) {
  const base = content.characters[selected],
    c = variant && base.alternate ? { ...base, ...base.alternate, name: base.name } : base,
    packs = c.starting_packs || Array(4).fill(c.pack),
    random = c.copycat || c.engine_deck || c.random_packs;
  const blocked = draftBlocked(base, variant) ? 'Not available in Draft Duels' : '';
  const packArt = random
    ? '<img src="assets/card-back.jpg" style="--n:1" alt="Random boosters"><span>4 random packs</span>'
    : packs
        .map(
          (id, n) =>
            `<img src="assets/packs/${esc(id)}.jpg${id === 'DRAFT-DARTZ' ? '?v=dartz-cover-20261020' : ''}" style="--n:${n}" alt="${esc(id === 'RANDOM-PACK' ? 'Random Pack' : content.packs.find(p => p.id === id)?.name || id)}">`
        )
        .join('');
  return `<div class="page character-select-page draft-character-select"><header><div class="tools">${randomCharacterButton('data-collector="random-character"')}<button class="navigation-icon-button" data-collector="back" aria-label="Menu" title="Menu"><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></header><div class="char-layout"><div class="roster" style="--roster-rows:${Math.ceil(content.playable.length / 6)}">${content.playable
    .map(i => {
      const x = content.characters[i];
      return `<button class="portrait ${i === selected ? 'selected' : ''} ${draftCharacterOpen(x, alternateUnlocked(profile, i)) ? '' : 'locked'} ${(profile.character_levels?.[i] ?? -1) >= 5 ? 'golden-complete' : ''}" data-collector="select-character" data-character="${i}" aria-label="${esc(x.name)}"><img loading="lazy" src="assets/${esc(x.sprite)}" alt=""><span>${esc(x.name)}</span></button>`;
    })
    .join(
      ''
    )}</div><div class="duelist-selection"><aside class="char-details"><div class="duelist-hero" style="background-image:url('assets/${esc(c.background || `character-backgrounds/${selected}.jpg`)}')"><img src="assets/${esc(c.sprite)}" alt="${esc(c.name)}"><h2>${esc(c.name)}</h2></div>${base.alternate ? `<div class="variant-selector"><button data-collector="choose-variant" data-variant="0" class="${variant ? '' : 'active'}" ${draftBlocked(base, 0) ? 'disabled' : ''}>${esc(base.loadout_name || 'Standard')}</button><button data-collector="choose-variant" data-variant="1" class="${variant ? 'active' : ''}" ${unlocked && !draftBlocked(base, 1) ? '' : 'disabled'}>${esc(base.alternate.name)}</button>${unlocked || draftBlocked(base, 1) ? '' : '<small>Beat Challenge LVL 2 or LVL -1</small>'}</div>` : ''}<div class="duelist-loadout"><div class="draft-pack-fan">${packArt}</div><div class="signature-cards">${c.cards
    .map(name => {
      const id = content.cards.find(x => x.name === name)?.id;
      return `<button data-collector="inspect" data-id="${id}" aria-label="Inspect ${esc(name)}"><img src="${image(id)}" alt="${esc(name)}"></button>`;
    })
    .join(
      ''
    )}</div></div><div class="draft-rules"><strong>Draft Duels · First to 3 wins</strong><p><label title="Hosting only: the Draft Screen offers packs alone and every duel is played without relics."><input type="checkbox" data-collector="no-relics" ${noRelics ? 'checked' : ''}> No relics</label><label title="Hosting only: each player also plays their duelist's starter relic."><input type="checkbox" data-collector="starter-relics" ${starterRelics && !noRelics ? 'checked' : ''} ${noRelics ? 'disabled' : ''}> Starter relics</label>${teamRoom === null ? '' : `<label title="Hosting only: four players, two teams of two, in one tag duel."><input type="checkbox" data-collector="team-room" ${teamRoom ? 'checked' : ''}> 2v2 (4 players)</label>`}${listingFields()}</p>${starterRelics && !noRelics && starter ? `<p class="draft-starter-preview"><span>Starter relic</span><span class="draft-relic-set">${starter}</span></p>` : ''}</div></aside><div class="draft-connect-actions">${blocked ? `<button class="start-run start-run-unlock" disabled>${esc(blocked)}</button>` : '<button class="start-run" data-collector="draft-join">Join</button><button class="start-run" data-collector="draft-host">Host</button><button class="start-run quick-match-button" data-collector="draft-quick">Quick Match</button>'}</div></div></div></div>`;
}
