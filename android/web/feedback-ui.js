// Card stats and sorting as the deck screens show them, with permanent relic and curse bonuses (imported by deck-counts.js, deck-editor-view.js,
// mobile.js, tag-ui.js and type-attribute-icons.js). Duel-time effects are left to the duel engine, so these numbers are previews.
// `run` is the run/profile object: artifacts (relic keys), curses, card_mods (misprints), challenge_level, mirror_copy and so on.
// Ritual Scar / Grand Ritual Altar count Ritual Summons across Duels. The run's count only grows when a Duel ends, so the
// current Duel's own summons are added while it runs (DrogarMythos, 2026-11-26: the card said -300 while it had -200).
let liveRitualSummons = 0;
// FNV-1a 32-bit hash: the offset basis and the prime (16777619).
const FNV_OFFSET = 0x811c9dc5,
  FNV_PRIME = 0x01000193;
// EDOPro type bits: TYPE_MONSTER, TYPE_SPELL | TYPE_TRAP, TYPE_NORMAL, TYPE_EFFECT, TYPE_FUSION, TYPE_RITUAL.
const TYPE_MONSTER = 0x1,
  TYPE_SPELL_OR_TRAP = 0x6,
  TYPE_NORMAL = 0x10,
  TYPE_EFFECT = 0x20,
  TYPE_FUSION = 0x40,
  TYPE_RITUAL = 0x80;
// The low 12 bits of a setcode name the archetype itself.
const ARCHETYPE_BITS = 0xfff;
// A route is 9 duels with a boss every third one.
const ROUTE_DUELS = 9,
  DUELS_PER_BOSS = 3;
// Copycat Mirror (relics_dec10_b): its copy counts as one more relic, read through Magic Mirror's copy field (with Magic
// Mirror also owned, that relic already counts it).
const withCopycat = (run, keys) =>
  keys.includes('copycat_mirror') && !keys.includes('magic_mirror') && run.mirror_copy
    ? [...keys, 'magic_mirror']
    : keys;
// Set by the duel screen while a duel runs.
export const setLiveRitualSummons = count => {
  liveRitualSummons = Number(count) || 0;
};
// Ritual Summons counted so far, including the current duel
export const ritualScarCount = run => (run?.ritual_scar_count || 0) + liveRitualSummons;
// Name Changer's archetypes (one per copy): monsters count as them for archetype relics, as in the duel (Nistua,
// 2026-11-26: Harpie Lady Sisters' Nest showed no boost on Name Changer "Harpie" monsters).
// Relic Seal (user, Discord 2026-11-26): below Challenge Level 2 it negates half of your relics, rounded up; from Level 2 on,
// all of them. The same pick as approved_relics.seal_pick: relic indices ordered by an FNV-1a hash of the run start, loop,
// round and index, so the screen marks exactly the relics the Duel negates.
// FNV-1a hash of a text, as used by seal_pick in Python; the two must stay the same
function sealHash(text) {
  let hash = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME) >>> 0;
  return hash;
}
// Indices of the relics Relic Seal negates this duel.
export function sealPick(run) {
  const count = (run?.artifacts || []).length,
    all = [...Array(count).keys()];
  if ((run?.challenge_level || 0) >= 2) return all;
  const start = Math.trunc(Number(run?.started_at) || 0);
  return all
    .map(i => [sealHash(`seal:${start}:${run.loop || 0}:${run.round || 0}:${i}`), i])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, Math.ceil(count / 2))
    .map(pair => pair[1])
    .sort((a, b) => a - b);
}
// The run's relics that are not negated by Relic Seal.
export function unsealedArtifacts(run) {
  const sealed = new Set(sealPick(run));
  return (run?.artifacts || []).filter((_, i) => !sealed.has(i));
}
// Archetype ids chosen with Name Changer, one per copy owned
export const nameChanges = run =>
  new Set(
    (run?.name_changes || []).slice(0, (run?.artifacts || []).filter(key => key === 'name_changer').length).map(Number)
  );
// Monster Type names, in the order of the engine's race bits (bit n = index n)
export const monsterTypes = [
  'Warrior',
  'Spellcaster',
  'Fairy',
  'Fiend',
  'Zombie',
  'Machine',
  'Aqua',
  'Pyro',
  'Rock',
  'Winged Beast',
  'Plant',
  'Insect',
  'Thunder',
  'Dragon',
  'Beast',
  'Beast-Warrior',
  'Dinosaur',
  'Fish',
  'Sea Serpent',
  'Reptile',
  'Psychic',
  'Divine-Beast',
  'Creator God',
  'Wyrm',
  'Cyberse',
  'Illusion'
];

// Attribute bit -> name (the engine's ATTRIBUTE_* values)
export const attributes = { 1: 'EARTH', 2: 'WATER', 4: 'FIRE', 8: 'WIND', 16: 'LIGHT', 32: 'DARK', 64: 'DIVINE' };

// The Attribute(s) of a monster after misprints and relics: an array (empty for Spells/Traps). `index` = card position in run.pool.
export function effectiveAttributes(card, run, index) {
  if (!(card.data.type & TYPE_MONSTER)) return [];
  // Surgery relics: the first replaces the attribute, each further relic adds one.
  const surgery = new Set();
  // Attribute Mutation and Genetic Override (fused relics): every Attribute.
  if ((run.artifacts || []).some(key => key === 'attribute_mutation' || key === 'genetic_override'))
    return Object.values(attributes);
  for (const raw of withCopycat(run, run.artifacts || [])) {
    const id = raw === 'magic_mirror' ? run.mirror_copy : raw;
    if (/^attribute_(light|dark|fire|water|wind|earth)$/.test(id || '')) surgery.add(id.slice(10).toUpperCase());
  }
  if (surgery.size) return [...surgery];
  const base = attributes[run.card_mods?.[index]?.[3]] || card.attribute;
  return base ? [base] : [];
}

// Sort order: by card frame (Normal, Effect, Ritual, Fusion, then Spell, Trap), then Level high to low, then name, then id.
export function frameLevelName(a, b) {
  // Frame rank, as cpu-deck-model.js cardFrame: Normal, Effect, Ritual, Fusion, Spell, Trap.
  const frame = card => {
    const typeBits = card.data.type;
    return typeBits & TYPE_MONSTER
      ? typeBits & TYPE_FUSION
        ? 3
        : typeBits & TYPE_RITUAL
          ? 2
          : typeBits & TYPE_NORMAL
            ? 0
            : 1
      : typeBits & 2
        ? 4
        : 5;
  };
  return frame(a) - frame(b) || (b.level || 0) - (a.level || 0) || a.name.localeCompare(b.name) || a.id - b.id;
}

// The attributes as one text, "FIRE / WATER"
export function effectiveAttribute(card, run, index) {
  return effectiveAttributes(card, run, index).join(' / ');
}
// ATK and DEF sorts, the same in solo (mobile.js draftSortedFresh), Tag, Draft Duels and the Collector editor
// (deck-editor-view.js deckOrder): monsters first, by the relic-adjusted value their tile shows (deckStats), highest
// first; then Spells before Traps, then name. stat: 0 ATK, 1 DEF. Each card's stats are worked out once per sort.
// Sorts `indices` in place (see above) and returns them.
export function statOrder(indices, pool, lookup, run, info, stat) {
  const value = new Map(),
    monster = new Map(),
    kind = new Map(),
    name = new Map();
  for (const i of indices) {
    const card = lookup(pool[i]),
      typeBits = card?.data?.type | 0,
      isMonster = typeBits & TYPE_MONSTER;
    monster.set(i, isMonster);
    kind.set(i, typeBits & TYPE_SPELL_OR_TRAP);
    name.set(i, String(card?.name || '').toLowerCase());
    value.set(i, isMonster ? deckStats(card, run, i, info)[stat] : stat ? Number(card?.defense) || 0 : 0);
  }
  return indices.sort(
    (a, b) =>
      monster.get(b) - monster.get(a) ||
      value.get(b) - value.get(a) ||
      kind.get(a) - kind.get(b) ||
      name.get(a).localeCompare(name.get(b)) ||
      a - b
  );
}
// Everything deckStats reads from the run besides the card, for the deck editors' cached orders (Onre64, Discord
// 2026-11-27: sorted by ATK, the Collection showed 4000 … 1400 and then 3700, 3400 …). The caches keyed only the number
// of relics and misprints, so swapping a relic, Magic Mirror's copy, DNA Rewrite's Type, Name Changer's archetype, the
// Relic Seal pick (it changes every Duel), Ritual Scar's count or a misprint's values left the order on the old stats
// while the tiles showed the new ones. A short string; the misprints' fingerprint is worked out once per card_mods object.
const modPrints = new WeakMap();
// Short fingerprint (count and hash) of the misprint data, for cache keys
function modsPrint(mods) {
  if (!mods || typeof mods !== 'object') return '';
  let print = modPrints.get(mods);
  if (print !== undefined) return print;
  let hash = 0,
    count = 0;
  for (const key in mods) {
    count++;
    hash = Math.imul(hash ^ (Number(key) | 0), FNV_PRIME);
    const values = mods[key];
    if (Array.isArray(values)) for (const value of values) hash = Math.imul(hash ^ (Number(value) | 0), FNV_PRIME);
  }
  print = count + ':' + (hash >>> 0);
  modPrints.set(mods, print);
  return print;
}
// A string that changes whenever anything deckStats reads from the run changes; deck editors use it to know when to re-sort.
export function deckStatsKey(run) {
  if (!run) return '';
  const list = value => (Array.isArray(value) ? value.join(',') : '');
  return [
    run.challenge_level ?? '',
    list(run.artifacts),
    list(run.curses),
    list(run.persistent_curses),
    bossStatCurses(run).join(','),
    run.mirror_copy || '',
    run.monster_type || '',
    list(run.name_changes),
    ritualScarCount(run),
    run.started_at || 0,
    run.loop || 0,
    run.round || 0,
    modsPrint(run.card_mods)
  ].join('|');
}
// Sorts monsters by Attribute (Spells and Traps last), then frame / level / name; in place.
export function attributeOrder(indices, pool, lookup, run) {
  const values = new Map(
    indices.map(i => [i, lookup(pool[i]).data.type & TYPE_MONSTER ? effectiveAttribute(lookup(pool[i]), run, i) : '~'])
  );
  return indices.sort(
    (a, b) =>
      Number(!(lookup(pool[a]).data.type & TYPE_MONSTER)) - Number(!(lookup(pool[b]).data.type & TYPE_MONSTER)) ||
      values.get(a).localeCompare(values.get(b)) ||
      frameLevelName(lookup(pool[a]), lookup(pool[b])) ||
      a - b
  );
}

// The card with its misprint changes applied (card_mods[index] = [ATK change, DEF change, Type bit, ...]).
export function modifiedCard(card, run, index) {
  const misprint = run.card_mods?.[index];
  let race = misprint?.[2] ? monsterTypes[Math.log2(misprint[2])] : card.race;
  return {
    ...card,
    atk: Math.max(0, card.atk + (misprint?.[0] || 0)),
    defense: Math.max(0, card.defense + (misprint?.[1] || 0)),
    race: (run.artifacts?.includes('dna_rewrite') && run.monster_type) || race,
    attribute: effectiveAttribute(card, run, index)
  };
}

const escapeHtml = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Attribute icon picture path
export const attributeIconSrc = attribute => `assets/icons/pixel/attribute-${String(attribute).toLowerCase()}.png`;
// Monster Type icon picture path
export const typeIconSrc = race =>
  `assets/icons/yugipedia/types-${String(race)
    .toLowerCase()
    .replace(/[^a-z]/g, '')}.png`;
// An icon <img> with the label as its alt text and tooltip.
const iconImage = (src, label, className = '') =>
  `<img${className ? ` class="${className}"` : ''} src="${src}" alt="${escapeHtml(label)}" title="${escapeHtml(label)}">`;

// One line of the Faulty Printer purchase notice. Type and Attribute appear only when the misprint changed them.
export function misprintNoticeLine(misprint) {
  const parts = [
    `ATK ${misprint.atk}&#8594;${misprint.atk + misprint.datk}`,
    `DEF ${misprint.defense}&#8594;${misprint.defense + misprint.ddef}`
  ];
  if (misprint.new_race && misprint.new_race !== misprint.race)
    parts.push(
      `Type ${escapeHtml(misprint.race)}&#8594;${iconImage(typeIconSrc(misprint.new_race), misprint.new_race, 'misprint-notice-icon')}${escapeHtml(misprint.new_race)}`
    );
  if (misprint.new_attribute && misprint.new_attribute !== misprint.attribute)
    parts.push(
      `Attribute ${escapeHtml(misprint.attribute)}&#8594;${iconImage(attributeIconSrc(misprint.new_attribute), misprint.new_attribute, 'misprint-notice-icon')}${escapeHtml(misprint.new_attribute)}`
    );
  return `<p>${escapeHtml(misprint.name)}: ${parts.join(', ')} (misprint)</p>`;
}

// Deck editor corner badges for a misprinted monster: its attribute(s) top-left, its Type top-right.
export function misprintBadges(card, run, index) {
  if (!(card.data.type & TYPE_MONSTER) || run.card_mods?.[index] === undefined) return '';
  const attributes = effectiveAttributes(card, run, index),
    race = modifiedCard(card, run, index).race;
  const label = `Misprint: ${[...attributes, race].filter(Boolean).join(', ')}`;
  return `<span class="misprint-badge misprint-attribute" aria-label="${escapeHtml(label)}">${attributes.map(attribute => iconImage(attributeIconSrc(attribute), attribute)).join('')}</span>${race ? `<span class="misprint-badge misprint-type">${iconImage(typeIconSrc(race), race)}</span>` : ''}`;
}

// Preview permanent modifiers. Field/turn-dependent effects are evaluated by the duel core.

// Boss curses in the deck editor (Nori, Discord 2026-11-20): when the next duel is a boss whose curses are already known
// (boss_preview.py keeps them in run.next_boss, the ones the boss screen shows), the curses that change your monsters'
// ATK/DEF or seal your relics count in the shown stats, so a deck can be built against that boss. Solo only: Tag offers
// several bosses. Not during the duel itself, where LVL 6 already lists the boss's curse with the permanent ones.
export const STAT_CURSES = ['frailty', 'hunger', 'brittle', 'mirror_stats', 'relic_seal'];
// The next boss's known curses that change shown stats, or [] when they do not apply (see above).
export function bossStatCurses(run) {
  const plan = run?.next_boss,
    round = run?.round || 0;
  if (
    !plan ||
    run.history_mode === 'tag' ||
    run.encore_active ||
    run.stage === 'duel' ||
    run.challenge_level === -1 ||
    round >= ROUTE_DUELS ||
    (round + 1) % DUELS_PER_BOSS
  )
    return [];
  if (plan.loop !== (run.loop || 0) || plan.round !== round || !Array.isArray(plan.curses)) return [];
  return plan.curses.filter(key => STAT_CURSES.includes(key));
}
// The note under the deck count while bossStatCurses() changes the shown stats; `icon` maps a curse to its icon file.
export function bossCurseNote(run, icon) {
  const keys = [...new Set(bossStatCurses(run))];
  if (!keys.length) return '';
  return `<p class="deck-boss-curses"><span class="deck-boss-curse-icons" aria-hidden="true">${keys.map(key => `<img src="${icon(key)}" alt="">`).join('')}</span>Card stats include the next boss's curses.</p>`;
}

// Returns [ATK, DEF] for a card in the deck as the editor shows it. `info` maps relic key -> its definition ({effect, amount, filter, parameters}).
// Order matters: Sword and Shield and Mirror Stats swap ATK and DEF first, then relic bonuses, then curses.
export function deckStats(card, run, index, info) {
  let shown = modifiedCard(card, run, index),
    atk = shown.atk,
    def = shown.defense;
  if (run.challenge_level === -1) {
    atk = card.atk;
    def = card.defense;
    if (run.artifacts?.includes('sword_and_shield')) [atk, def] = [def, atk];
    return [atk, def];
  } // From Level 6 curses stay for the whole run, so the deck editor shows them too (doubled, as in passives.py).
  const sticky = [
      ...(run.challenge_level >= 6 ? run.persistent_curses || run.curses || [] : []),
      ...bossStatCurses(run)
    ],
    curses = key => sticky.filter(curse => curse === key).length;
  const usable = curses('relic_seal') ? unsealedArtifacts(run) : run.artifacts || [],
    swords = withCopycat(run, usable).filter(
      key => key === 'sword_and_shield' || (key === 'magic_mirror' && run.mirror_copy === 'sword_and_shield')
    ).length;
  if ((swords + curses('mirror_stats')) % 2) [atk, def] = [def, atk];
  const typeBits = shown.data.type,
    level = shown.level,
    cardAttributes = effectiveAttributes(card, run, index),
    inSet = setcode =>
      !!shown.data.setcodes?.some(code => (Number(code) & ARCHETYPE_BITS) === setcode) ||
      (!!(typeBits & TYPE_MONSTER) && nameChanges(run).has(setcode));

  for (const raw of withCopycat(run, usable)) {
    const id = raw === 'magic_mirror' ? run.mirror_copy : raw,
      relic = info[id];
    if (!relic) continue;
    const effect = relic.effect,
      amount = Number(relic.amount) || 0,
      filter = relic.filter || '';
    const matches =
      !filter ||
      filter.split('/').includes(shown.race) ||
      cardAttributes.includes(filter) ||
      (shown.race === 'Beast-Warrior' && ['Warrior', 'Beast'].includes(filter));

    if (
      effect === 'atk' &&
      relic.parameters?.dark_magician &&
      typeBits & TYPE_MONSTER &&
      (shown.name.includes('Dark Magician') || nameChanges(run).has(0x10a2))
    )
      atk += Number(relic.parameters.dark_magician) || 0; // Magician Staff (2026-11-16)
    if (effect === 'atk' && matches) atk += amount;
    else if (effect === 'def') def += amount;
    else if (effect === 'both' && matches) {
      atk += amount;
      def += amount;
    } else if (
      (effect === 'normal' && typeBits & TYPE_NORMAL) ||
      (effect === 'tribute' && level >= 5) ||
      (effect === 'small' && level <= 3)
    )
      atk += amount;
    else if (effect === 'variant_chitin_carapace' && shown.race === 'Insect') def += 800;
    else if (effect === 'variant_village_banner' && level === 4) {
      atk += 200;
      def += 200;
    } else if (
      (effect === 'approved_ritual_vestment' && typeBits & TYPE_RITUAL) ||
      (effect === 'approved_fusion_insignia' && typeBits & TYPE_FUSION)
    ) {
      atk += 300;
      def += 300;
    } else if (effect === 'approved_blood_crown') atk += 500;
    else if (effect === 'approved_brittle_armor') {
      atk -= 300;
      def += 900;
    } else if (effect === 'approved_cracked_sword') {
      atk += 300;
      def -= 1000;
    } else if (effect === 'approved_ashen_nursery') atk += level <= 3 ? 700 : level >= 5 ? -700 : 0;
    // Reckless Spear's -700 ATK on every monster you control (Discord Dec 1: the deck editor left it out).
    else if (effect === 'approved_reckless_spear') atk -= 700;
    else if (effect === 'approved_giants_oath') atk += level >= 5 ? 800 : level <= 4 ? -300 : 0;
    else if (effect === 'approved_commoners_chain') {
      const change = typeBits & TYPE_NORMAL ? 300 : typeBits & TYPE_EFFECT ? -200 : 0;
      atk += change;
      def += change;
    } else if (effect === 'approved_zombies_bargain') atk += 800;
    else if (effect === 'approved_warriors_vow') atk += 200;
    else if (effect === 'approved_ritual_scar') atk += 100 * ritualScarCount(run) - 300;
    else if (effect === 'approved_fusion_fever' && typeBits & TYPE_FUSION) atk += 1000;
    else if (
      effect === 'variant_swordsman_oath' &&
      shown.data.setcodes?.some(code => (Number(code) & ARCHETYPE_BITS) === 0x41)
    )
      atk += 400;
    else if (effect === 'approved_golden_grave') def -= 400;
    else if (effect === 'approved_iron_silence') {
      atk += 600;
      def += 600;
    }
    // Fused relics (relic_fusions.py) with permanent bonuses.
    else if (effect === 'fused_gaia_plate') def += 1500;
    else if (effect === 'fused_masterwork_blade') atk += 800;
    else if (effect === 'fused_giant_killers_cradle' && level <= 3) atk += 1000;
    else if (effect === 'fused_titans_covenant' && level >= 5) atk += 1200;
    else if (effect === 'fused_commoners_crown' && typeBits & TYPE_NORMAL) {
      atk += 1000;
      def += 1000;
    } else if (effect === 'fused_undying_legion' && shown.race === 'Zombie') atk += 1200;
    else if (effect === 'fused_immortal_dark_magic' && shown.race === 'Spellcaster') atk += 600;
    else if (effect === 'fused_my_pride_and_soul' && shown.race === 'Dragon') {
      atk += 800;
      def += 800;
    } else if (effect === 'fused_grand_ritual_altar') atk += 200 * ritualScarCount(run);
    // Archetype and card-type bonuses (Discord, 2026-11-14: Spirit Sanctuary's +500 was missing from the editor).
    else if (effect === 'fused_spirit_sanctuary' && typeBits & 0x200) atk += 500;
    else if (
      effect === 'fused_chaos_orb' &&
      cardAttributes.some(attribute => attribute === 'LIGHT' || attribute === 'DARK')
    )
      atk += 400;
    // relics_dec9.py (2026-12-09).
    else if (effect === 'fused_dark_rulers_court' && shown.race === 'Fiend') atk += 600;
    else if (effect === 'fused_banner_of_the_vanguard' && (shown.race === 'Warrior' || shown.race === 'Beast-Warrior'))
      atk += 500;
    else if (effect === 'fused_inferno_crown' && cardAttributes.includes('FIRE')) {
      atk += 400;
      def += 400;
    } else if (effect === 'fused_maelstrom' && cardAttributes.includes('WATER')) {
      atk += 400;
      def += 400;
    } else if (effect === 'fused_cyclone_crown' && cardAttributes.includes('WIND')) atk += 400;
    else if (effect === 'fused_gaias_bulwark' && cardAttributes.includes('EARTH')) {
      atk += 400;
      def += 400;
    } else if (effect === 'fused_wildfire' && (shown.race === 'Pyro' || cardAttributes.includes('FIRE'))) {
      if (shown.race === 'Pyro') atk += 600;
      if (cardAttributes.includes('FIRE')) {
        atk += 200;
        def += 200;
      }
    }
    // relics_dec9b.py (2026-12-09).
    else if (effect === 'fused_apex_predator' && (shown.race === 'Beast' || shown.race === 'Beast-Warrior')) atk += 500;
    else if (
      (effect === 'fused_harpie_nest' && inSet(0x64)) ||
      (effect === 'fused_amazoness_village' && inSet(0x4)) ||
      (effect === 'fused_zaloog_hideout' && (inSet(0x1a) || card.id === 76922029))
    )
      atk += 800;
    else if (effect === 'fused_necrovalley_throne' && inSet(0x2e)) {
      atk += 800;
      def += 800;
    } else if ((effect === 'fused_level_up_chain' && inSet(0x41)) || (effect === 'fused_gadget_gadget' && inSet(0x51)))
      atk += 500;
    // Toon Kingdom: Toon monsters +500 ATK (Discord, Prunk44, 2026-11-23: the preview left it out).
    else if (effect === 'fused_toon_kingdom' && typeBits & 0x400000) atk += 500;
    // Insect Swarm +800 ATK/DEF to Insects, Eternal Garden +800 ATK to Plants (Discord, Kingstersam and CITYDRIVER,
    // 2026-11-25: neither showed outside the field, so a fused Insect Swarm looked weaker than Chitin Carapace's +800 DEF).
    else if (effect === 'fused_insect_swarm' && shown.race === 'Insect') {
      atk += 800;
      def += 800;
    } else if (effect === 'fused_eternal_garden' && shown.race === 'Plant') atk += 800;
    // Rex Raptor's fused relics (2026-12-08); Cold Blood's +300 needs a Field Spell, so it waits for the Duel.
    else if (
      (effect === 'fused_pack_of_tyrants' && shown.race === 'Dinosaur') ||
      (effect === 'fused_perfect_adaptation' && shown.race === 'Reptile')
    )
      atk += 600;
    // Nov 29 fused relics: their lasting bonuses (Storm Conduit's base +600 only; field-count and LP bonuses wait for the Duel).
    else if (
      (effect === 'fused_machine_kings_coating' && shown.race === 'Machine') ||
      (effect === 'fused_storm_conduit' && shown.race === 'Thunder') ||
      (effect === 'fused_ocean_dominion' && ['Aqua', 'Fish', 'Sea Serpent'].includes(shown.race))
    )
      atk += 600;
    else if (effect === 'fused_living_monolith' && shown.race === 'Rock') {
      atk += 600;
      def += 600;
    } else if (effect === 'fused_rallying_banner' && level === 4) {
      atk += 500;
      def += 500;
    } else if (effect === 'fused_labyrinth_bastion') def += 600;
  }

  // Doubled from LVL 2, as in passives.py (LVL 6's permanent curses always are).
  const scale = run.challenge_level >= 2 ? 2 : 1;
  atk -= scale * (200 * curses('frailty') + 100 * curses('brittle'));
  def -= scale * (300 * curses('hunger') + 200 * curses('brittle'));
  return [Math.max(0, atk), Math.max(0, def)];
}

// Adds the NEW marker, misprint badges and the ATK / DEF line to a card tile's HTML (`html` is the tile's button markup).
export function deckCardMarkup(html, card, run, index, info) {
  const fresh = index >= (run.new_cards_from ?? run.pool.length),
    stats =
      card.data.type & TYPE_MONSTER
        ? deckStats(card, run, index, info).map((value, stat) => ((stat ? card.defense : card.atk) < 0 ? '?' : value))
        : null;
  return html.replace(
    '</button>',
    `${misprintBadges(card, run, index)}${fresh ? '<b class="new-card-marker">NEW</b>' : ''}${stats ? `<span class="deck-card-stats" aria-label="ATK ${stats[0]}, DEF ${stats[1]}">${stats[0]}&nbsp;/ ${stats[1]}</span>` : ''}</button>`
  );
}
