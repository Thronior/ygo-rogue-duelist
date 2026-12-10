// "Test in a duel" from the Mod Maker (user 2026-12-07): a Free Duel (mobile.js startSandbox) set up from the Maker's
// scenario (mod-test.js keeps it with the test). The duel opens on turn 3 in your Main Phase 1: turns 1 and 2 happen, so
// "At the start of the duel" effects still run, but every phase after their Draw Phase is skipped (and nobody draws). Both Decks are 40
// random Level 4 Normal Monsters plus the cards the scenario places; those go to the hand or the field at start-up.
//   scenario: {you: {hand, monsters, spells, relics, lp}, opponent: {...}, fill: bool, characters: [you, opponent]}
//   hand/monsters/spells: card IDs (monsters face-up in Attack Position, Spells/Traps Set, Field Spells face-up);
//   deck: card IDs that stay in the Deck (Extra Deck monsters in the Extra Deck), for search effects (Dragunfire on
//   Discord, Dec 10: "an option to put a card you want in the deck to check search effects"); the random monsters
//   make up the rest of 40;
//   fill: hands get random Level 4 monsters up to 5 cards ("Skip setup" in the Maker).
// Board states and Decks (user, 2026-12-10: "allow players to create a board state for testing custom cards and relics";
// "also allow players to decide what the deck should be"):
//   monsters_def / monsters_set: monsters in face-up Defense Position / Set; spells_up: Spells and Traps face-up;
//   gy / banished: cards in the GY / banished face-up (Extra Deck monsters too);
//   deck_mode "only": the Deck is only the placed cards and "deck", no random monsters (drawing from an empty Deck
//   still loses); deck_full {main, extra}: a whole Deck (a deck of the mod or of the game, chosen in the Maker), the
//   placed cards on top of it.
// Type bits of Extra Deck cards: Fusion 0x40, Synchro 0x2000, Xyz 0x800000, Link 0x4000000
const EXTRA = 0x40 | 0x2000 | 0x800000 | 0x4000000; // Fusion, Synchro, Xyz, Link
// Most cards the Maker may place per area. TOKEN = type bit 0x4000.
const LIMITS = {
    hand: 10,
    monsters: 5,
    monsters_def: 5,
    monsters_set: 5,
    spells: 5,
    spells_up: 5,
    deck: 60,
    gy: 30,
    banished: 30
  },
  TOKEN = 0x4000;

// Small seeded random number generator (mulberry32), so the same seed gives the same filler monsters
function random(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Turns the Maker's scenario into {you, opponent, lua}: per side, the cards for each area, the two decks and the starting LP, plus the Lua that places them.
// Filler monsters are Normal Monsters (type 0x11) of Level 4.
export function testDuelSetup(scenario, cards, seed = 1) {
  const byId = new Map(cards.map(c => [Number(c.id), c])),
    type = id => Number(byId.get(id)?.data?.type) || 0,
    rnd = random(seed);
  const fillers = cards
    .filter(c => Number(c.data?.type) === 0x11 && (Number(c.data?.level) & 0xff) === 4)
    .map(c => Number(c.id));
  const filler = () => fillers[Math.floor(rnd() * fillers.length)];
  const side = (s, fill) => {
    s = s && typeof s === 'object' ? s : {};
    const ids = key =>
      (Array.isArray(s[key]) ? s[key] : [])
        .map(Number)
        .filter(id => byId.has(id))
        .slice(0, LIMITS[key]);
    // Tokens (type 0x4000) are made on the field (Duel.CreateToken), never drawn: no hand, no Deck.
    // Fusion (Extra Deck) monsters put in the hand start in the Extra Deck instead (user, 2026-12-10: "make sure that
    // fusion monsters are added to the extra deck and not your hand"); before, they were dropped.
    const hand = ids('hand').filter(id => !(type(id) & (EXTRA | TOKEN))),
      monsters = ids('monsters').filter(id => type(id) & 1),
      spells = ids('spells').filter(id => type(id) & 6);
    const defense = ids('monsters_def').filter(id => type(id) & 1),
      set = ids('monsters_set').filter(id => type(id) & 1 && !(type(id) & TOKEN)),
      spellsUp = ids('spells_up').filter(id => type(id) & 6);
    const gy = ids('gy').filter(id => !(type(id) & TOKEN)),
      banished = ids('banished').filter(id => !(type(id) & TOKEN));
    if (fill && fillers.length) while (hand.length < 5) hand.push(filler());
    const inDeck = [...ids('deck'), ...ids('hand').filter(id => type(id) & EXTRA)].filter(id => !(type(id) & TOKEN));
    const onField = [...monsters, ...defense].filter(id => !(type(id) & TOKEN));
    const placed = [...hand, ...onField, ...set, ...spells, ...spellsUp, ...gy, ...banished, ...inDeck],
      main = placed.filter(id => !(type(id) & EXTRA)),
      extra = placed.filter(id => type(id) & EXTRA);
    const full = s.deck_full && typeof s.deck_full === 'object' ? s.deck_full : null,
      listed = k =>
        (Array.isArray(full?.[k]) ? full[k] : []).map(Number).filter(id => byId.has(id) && !(type(id) & TOKEN));
    if (full) {
      const all = [...listed('main'), ...listed('extra')];
      main.push(...all.filter(id => !(type(id) & EXTRA)).slice(0, 60));
      extra.push(...all.filter(id => type(id) & EXTRA));
    } else if (s.deck_mode !== 'only') {
      const deckMain = inDeck.filter(id => !(type(id) & EXTRA)).length;
      for (let i = 0; i < Math.max(10, 40 - deckMain) && fillers.length; i++) main.push(filler());
    }
    extra.splice(15 + gy.length + banished.length);
    const relics = (Array.isArray(s.relics) ? s.relics : [])
      .filter(k => typeof k === 'string' && /^[a-z0-9_]{2,40}$/.test(k))
      .slice(0, 30);
    const lp = Math.max(1, Math.min(1000000, Math.round(Number(s.lp) || 8000)));
    const tokens = [...monsters, ...defense].filter(id => type(id) & TOKEN);
    return {
      hand,
      monsters,
      defense,
      set,
      spells,
      spellsUp,
      gy,
      banished,
      deck: { main, extra },
      relics,
      lp,
      tokens: new Set(tokens)
    };
  };
  const you = side(scenario?.you, !!scenario?.fill),
    opponent = side(scenario?.opponent, !!scenario?.fill);
  return { you, opponent, lua: setupLua([you, opponent]) };
}

// The Lua: places the cards at start-up, then skips every phase of turns 1 and 2 after their Draw Phase.
// Builds the Lua script run at duel start.
function setupLua(sides) {
  const lines = [];
  sides.forEach((s, p) => {
    for (const id of s.hand) lines.push(`hand(${p},${id})`);
    for (const [list, pos] of [
      [s.monsters, 'POS_FACEUP_ATTACK'],
      [s.defense || [], 'POS_FACEUP_DEFENSE'],
      [s.set || [], 'POS_FACEDOWN_DEFENSE']
    ])
      for (const id of list) lines.push(s.tokens?.has(id) ? `token(${p},${id},${pos})` : `monster(${p},${id},${pos})`);
    for (const id of s.spells) lines.push(`backrow(${p},${id},POS_FACEDOWN)`);
    for (const id of s.spellsUp || []) lines.push(`backrow(${p},${id},POS_FACEUP)`);
    for (const id of s.gy || []) lines.push(`grave(${p},${id})`);
    for (const id of s.banished || []) lines.push(`banish(${p},${id})`);
  });
  return `-- Mod Maker test duel
do
 local function take(p,code,loc) return Duel.GetFirstMatchingCard(function(c) return c:IsCode(code) end,p,loc,0,nil) end
 local function hand(p,code) local c=take(p,code,LOCATION_DECK) if c then Duel.SendtoHand(c,nil,REASON_RULE) end end
 local function monster(p,code,pos) local c=take(p,code,LOCATION_DECK+LOCATION_EXTRA) if c and Duel.GetLocationCount(p,LOCATION_MZONE)>0 then Duel.MoveToField(c,p,p,LOCATION_MZONE,pos,true) end end
 local function token(p,code,pos) if Duel.GetLocationCount(p,LOCATION_MZONE)>0 then Duel.MoveToField(Duel.CreateToken(p,code),p,p,LOCATION_MZONE,pos,true) end end
 local function backrow(p,code,pos) local c=take(p,code,LOCATION_DECK) if not c then return end
  if c:IsType(TYPE_FIELD) then Duel.MoveToField(c,p,p,LOCATION_FZONE,POS_FACEUP,true)
  elseif Duel.GetLocationCount(p,LOCATION_SZONE)>0 then Duel.MoveToField(c,p,p,LOCATION_SZONE,pos,true) end end
 local function grave(p,code) local c=take(p,code,LOCATION_DECK+LOCATION_EXTRA) if c then Duel.SendtoGrave(c,REASON_RULE) end end
 local function banish(p,code) local c=take(p,code,LOCATION_DECK+LOCATION_EXTRA) if c then Duel.Remove(c,POS_FACEUP,REASON_RULE) end end
 local placed=false
 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
 e:SetOperation(function() if placed then return end placed=true
  ${lines.join(' ')}
  Duel.ShuffleDeck(0) Duel.ShuffleDeck(1) end)
 Duel.RegisterEffect(e,0)
 local function pass(p) for _,ph in ipairs({PHASE_STANDBY,PHASE_MAIN1,PHASE_BATTLE,PHASE_MAIN2,PHASE_END}) do Duel.SkipPhase(p,ph,RESET_PHASE+PHASE_END,1) end end
 pass(0)
 local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) t:SetCode(EVENT_PHASE_START+PHASE_DRAW)
 t:SetCondition(function() return Duel.GetTurnCount()==2 end) t:SetOperation(function() pass(1) end)
 Duel.RegisterEffect(t,0)
 -- No normal draw in turns 1 and 2, so the hands are exactly the set-up ones until turn 3's draw.
 local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD) d:SetProperty(EFFECT_FLAG_PLAYER_TARGET) d:SetCode(EFFECT_DRAW_COUNT) d:SetTargetRange(1,1) d:SetValue(0)
 d:SetCondition(function() return Duel.GetTurnCount()<=2 end)
 Duel.RegisterEffect(d,0)
end`;
}
