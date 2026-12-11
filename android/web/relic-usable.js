// Which of the player's relics can be activated right now, for the duel relic bar's pastel-blue glow (user, 2026-12-08,
// after a Portuguese player on Discord: "O criador podia colocar um bgl nas reliquias que avisasse quando elas podem ser
// usadas", instead of reading every relic to learn whether it is passive or active). Passive relics never glow.
//
// The source of truth is the prompt the core is offering the player now (engine.pending), the same lists the board's
// buttons come from; nothing here re-checks a relic's rules:
// - an idle, Battle Phase or chain prompt that lists one of the Ignition / Quick Effects a relic puts on your cards. The
//   core sends each with the effect's description, and these system strings are used by relic code only (no card
//   script in scripts.json sets them);
// - an idle prompt that lists a Special Summon only a relic's summon procedure explains (the core sends no description
//   for those): a card from the Deck or Extra Deck, or a hand card whose own text has no Special Summon procedure, that
//   the relic's procedure registers on (approved_relic_effects.summon_proc and friends);
// - a relic's own "use it?" question (passives.py --[[relic-ask]] / the name hint before a SelectYesNo; duel.js
//   trackPromptRelic puts the relic on the prompt as m.relic).
// When a relic's Python changes how its effect reaches the player, update these tables; test_relic_usable_glow_dec8.mjs
// checks them against the Python and runs them in the real core.
// Imported by mobile.js (the duel relic bar).

// Effect description -> the relics that register an activated effect with it.
export const RELIC_EFFECT_DESCRIPTIONS = {
  1150: ['maelstrom', 'tainted_goddess_blessing'], // relics_dec9.maelstrom: 3 WATER monsters return an opponent's card; relics_dec9b Tainted Goddess Blessing
  1110: ['mimicry', 'perfect_adaptation'], // variant_relics.gy_copy_ignition: Reptile copies a GY monster
  1117: ['jin_trio', 'ultimate_gate_combination'], // approved_relic_effects.jin_trio: the Quick Effect negate
  1120: ['jin_trio', 'ultimate_gate_combination'], // approved_relic_effects.jin_trio: Special Summon Gate Guardian
  1153: ['living_monolith'] // relic_fusions living_monolith: change a Rock's position
};
// Bits of the core's LOCATION_* values, as duel.js L.
const DECK = 1,
  HAND = 2,
  EXTRA = 64;
// Gate Guardian equip cards
const GUARDIANS = [73544866, 10755153, 74367458, 47150851, 9633505, 46037213]; // approved_relic_effects.GUARDIAN_EQUIPS
const DARK_MAGICIAN_OF_CHAOS = 40737112,
  BLUE_EYES_SHINING_DRAGON = 53347303;
// Whether a card has this Type (content races can list several, "A / B").
const raceIs = (card, race) =>
  String(card?.race || '')
    .split(/\s*\/\s*/)
    .includes(race);
// card level; content cards have level, engine data packs extra bits above the low byte, so mask it
const levelOf = card => Number(card?.level ?? Number(card?.data?.level) & 0xff) || 0;
// Whether a content card is a Fusion monster.
const fusion = card => /\bFusion\b/.test(String(card?.type || ''));
// Relic -> the Special Summons its summon procedure adds: where from, and which cards.
export const RELIC_SUMMONS = {
  guardians_call: { from: HAND, card: (c, code) => GUARDIANS.includes(code) },
  black_chaos_rite: { from: HAND | DECK, card: (c, code) => code === DARK_MAGICIAN_OF_CHAOS },
  blue_eyes_radiance: { from: HAND | DECK, card: (c, code) => code === BLUE_EYES_SHINING_DRAGON },
  dragon_lords_decree: { from: HAND, card: c => raceIs(c, 'Dragon') && levelOf(c) >= 7 },
  herald_of_heaven: { from: HAND | DECK, card: c => raceIs(c, 'Fairy') && levelOf(c) >= 7 },
  fusion_time: { from: EXTRA, card: fusion },
  soul_fusion: { from: EXTRA, card: fusion },
  // Only Fusions that list a "Blue-Eyes" or "Red-Eyes" monster as material can use it.
  dragon_blood_fusion: { from: EXTRA, card: c => fusion(c) && /"(?:Blue|Red)-Eyes/.test(String(c?.desc || '')) }
};
// A card's own summoning procedure (effect-chooser.procedureChoices reads the same words): such a hand or Extra Deck
// summon may be the card's own, so no relic is credited with it.
const OWN_PROCEDURE = /special summon (?:this card|it)\b|can be special summoned|must (?:first )?be special summoned/i;

// m: the pending prompt. owned: relic keys on the bar. mirrorCopy: the relic Magic Mirror copies (run.mirror_copy).
// card(code): content card ({race, level, type, desc}). Returns the owned keys to glow.
// M and L are the message-type and location constants from duel.js.
export function usableRelics(m, { owned = [], mirrorCopy = null, card = () => null, M, L } = {}) {
  const out = new Set();
  if (!m || m.player !== 0 || !owned.length || !M) return out;
  // Copycat Mirror (relics_dec10_b) copies through the same field.
  const have = new Set(owned),
    mirror = have.has('magic_mirror') ? 'magic_mirror' : have.has('copycat_mirror') ? 'copycat_mirror' : null,
    active = key => have.has(key) || (key === mirrorCopy && !!mirror);
  // Glows a relic; a relic Magic Mirror copies glows the mirror too.
  const add = key => {
    if (have.has(key)) out.add(key);
    if (key === mirrorCopy && mirror) out.add(mirror);
  };
  // Glows the relics whose effect descriptions are on the player's own options in this list.
  const described = list => {
    for (const c of list || []) {
      if (c?.controller !== undefined && c.controller !== 0) continue;
      for (const key of RELIC_EFFECT_DESCRIPTIONS[Number(c?.description)] || []) if (active(key)) add(key);
    }
  };
  if (m.type === M.SELECT_IDLECMD) {
    described(m.activates);
    const summons = Object.entries(RELIC_SUMMONS).filter(([key]) => active(key));
    if (summons.length)
      for (const c of m.special_summons || []) {
        if (c?.controller !== undefined && c.controller !== 0) continue;
        const code = Number(c.code),
          info = card(code),
          loc = Number(c.location);
        if (loc & (HAND | EXTRA) && OWN_PROCEDURE.test(String(info?.desc || ''))) continue;
        for (const [key, rule] of summons) if (loc & rule.from && rule.card(info, code)) add(key);
      }
  } else if (m.type === M.SELECT_BATTLECMD) described(m.chains);
  else if (m.type === M.SELECT_CHAIN) described(m.selects);
  else if ((m.type === M.SELECT_YESNO || m.type === M.SELECT_EFFECTYN) && m.relic && active(m.relic)) add(m.relic);
  return out;
}
// The relic bar asks on every duel render; the answer is kept until the prompt changes, so a render costs one compare.
let last = { m: undefined, owned: '', out: new Set() };
export function usableRelicsCached(m, ctx) {
  const owned = (ctx?.owned || []).join(',') + '|' + (ctx?.mirrorCopy || '');
  if (last.m === m && last.owned === owned) return last.out;
  last = { m, owned, out: usableRelics(m, ctx) };
  return last.out;
}
