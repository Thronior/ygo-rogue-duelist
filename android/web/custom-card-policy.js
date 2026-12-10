// CPU rule for the custom card Ancient Treasure (190000050, "Receive 50 Coins", a Spell). Used by smart_policy.js
// (activationValue). Tested by tools/test_ancient_treasure.mjs. COIN_HINT is not used by any module at present.
export const CARD = 190000050,
  COIN_HINT = 1900000050;
// How much the CPU wants to play Ancient Treasure: -1 = do not, 60 = play it. `e` is the policy's engine view, `p` the
// CPU's seat, `L` the LOCATION_* constants. It plays only when one of its face-up cards pays off for a Spell activation
// (Spell Counter users, burn on Spell, Spell Absorption) and nothing negates Spells or kills it.
export function coinSpellValue(e, p, L) {
  const zone = (side, loc) => e.query(side, loc).filter(Boolean);
  const own = [...zone(p, L.MZONE), ...zone(p, L.SZONE)];
  // Face-up (position bits 1|4 = face-up ATK or DEF) and not negated.
  const enabled = c => c.position & 5 && !c.is_disabled;
  // Number of Spell Counters (counter type 0x1) on the card, whether the engine reports a list or a map.
  const counters = c => {
    const raw = c.counters || {};
    return Array.isArray(raw)
      ? raw.filter(x => (x.type & 0xfff) === 1).reduce((n, x) => n + x.count, 0)
      : Number(raw[1] || 0);
  };
  const relics = e.aiModifiers?.activeRelics?.[p] || [];
  const benefits = own.some(c => {
    if (!enabled(c)) return false;
    const n = e.name(c.code);
    if (c.location === L.MZONE && relics.includes('cursed_iron_silence')) return false;
    if (n === 'Royal Magical Library') return counters(c) < 3 && zone(p, L.DECK).length > 0;
    if (n === 'Skilled Dark Magician' || n === 'Skilled White Magician')
      return (
        counters(c) < 3 &&
        [L.HAND, L.DECK, L.GRAVE].some(loc =>
          zone(p, loc).some(t => e.name(t.code) === (n === 'Skilled Dark Magician' ? 'Dark Magician' : 'Buster Blader'))
        )
      );
    if (
      [
        'Magical Marionette',
        'Blast Magician',
        'Legendary Flame Lord',
        'Mythical Beast Cerberus',
        'Des Volstgalph',
        'Rapid-Fire Magician'
      ].includes(n)
    )
      return true;
    return n === 'Spell Absorption' && !relics.includes('cursed_zombies_bargain');
  });
  if (!benefits) return -1;
  const field = [...own, ...zone(1 - p, L.MZONE), ...zone(1 - p, L.SZONE)].filter(enabled);
  // Do not spend a card into blanket negation or obvious self-lethal burn.
  if (
    field.some(c => ['Imperial Order', 'Spell Canceller', 'Horus the Black Flame Dragon LV8'].includes(e.name(c.code)))
  )
    return -1;
  const burn = field.reduce(
    (n, c) =>
      n +
      (e.name(c.code) === 'Curse of Darkness'
        ? 1000
        : e.name(c.code) === 'Tower of Babel' && counters(c) >= 3
          ? 3000
          : 0),
    0
  );
  return burn >= e.lp[p] ? -1 : 60;
}
