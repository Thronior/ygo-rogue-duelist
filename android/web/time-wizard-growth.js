// SECRET (user, 2026-11-30): never explain this anywhere a player can read it. No card or relic text, tooltip, log line,
// patch note or translation; it stays out of the effect chooser and the relic ledger. Code comments only.
//
// When a human's own Time Wizard calls its coin WRONG, its normal effect still destroys that player's monsters and deals
// the damage. Then each destroyed "little" monster below whose "big" form is in that player's Deck (Main or Extra) grows
// up: one copy of the big form is Special Summoned from there in face-up Attack Position, ignoring its summoning
// conditions, as long as zones are free. The shopkeeper secret's baby giggle plays on that player's device (mobile.js
// playDuelCue, cue kind 'giggle', from the GROWTH_HINT message below).
//
// Only human seats get it (solo runs, Free Duels: seat 0; Tag: team 0; Draft, Ultimate Collector and 2v2: both teams),
// never the CPU. MobileDuel.start appends the Lua only when a human seat's decks hold Time Wizard (or an alternate print
// of it), so other duels carry nothing. Callers opt in with engine.humanSeats (mobile.js solo and Free Duels,
// TagDuel.startTag); CPU-only engines (Shadow Betting, deck sims, the CPU viewer) leave it unset.
export const TIME_WIZARD = 71625222;
// Duel.Hint(HINT_MESSAGE,p,GROWTH_HINT): group 19 of the telemetry hints (duel.js); 1900000050/51 are taken.
export const GROWTH_HINT = 1900000071;
export const GROWTH_MARK = '-- SHADOW_TW_GROWTH';
// [little, big] base ids from content.json; Card.IsCode also matches their alternate prints (alias ids).
export const GROWTH_PAIRS = [
  [88819587, 41462083], // Baby Dragon -> Thousand Dragon (Fusion, Extra Deck)
  [36262024, 74677422], // Black Dragon's Chick ("Red-Eyes Black Chick") -> Red-Eyes Black Dragon
  [75830094, 48229808], // Horus the Black Flame Dragon LV4 -> LV8
  [980973, 73879377], // Armed Dragon LV3 -> LV7
  [73665146, 72443568], // Silent Magician LV4 -> LV8
  [1995985, 37267041], // Silent Swordsman LV3 -> LV7 (the user wrote LV4/LV8)
  [47507260, 60482781], // Mystic Swordsman LV2 -> LV6
  [46986414, 92377303], // Dark Magician -> Dark Sage
  [73752131, 46986414], // Skilled Dark Magician -> Dark Magician
  [46363422, 78193831], // Skilled White Magician -> Buster Blader
  [80304126, 38033121], // Magician's Valkyria -> Dark Magician Girl
  [64154377, 70781052], // Embryonic Beast -> Summoned Skull
  [52367652, 70781052], // That Which Feeds on Life -> Summoned Skull
  [1784619, 38670435], // Uraby -> Black Tyranno
  [53839837, 22056710], // Vampire Lord -> Vampire Genesis
  [56387350, 53839837], // Vampire Baby -> Vampire Lord
  [34193084, 71200730], // Fear from the Dark -> Despair from the Dark
  [22910685, 45425051], // Green Phantom King -> Fairy King Truesdale
  [23087070, 11819616] // Rose Witch -> Tytannial, Princess of Camellias
];

const isTimeWizard = (code, data) => {
  const id = Number(code);
  return id === TIME_WIZARD || Number(data?.[id]?.alias) === TIME_WIZARD;
};

// The human seats (engine players 0/1) whose decks hold a Time Wizard. args are DuelEngine.start's arguments.
export function growthSeats(args, humanSeats, data) {
  const [deck, enemy, , , , , extra, enemyExtra, , , teams] = args;
  return [...new Set(humanSeats || [])]
    .filter(seat => seat === 0 || seat === 1)
    .filter(seat => {
      const lists = Array.isArray(teams)
        ? (teams[seat] || []).flatMap(member => [member?.main, member?.extra])
        : seat === 0
          ? [deck, extra]
          : [enemy, enemyExtra];
      return lists.some(list => (list || []).some(code => isTimeWizard(code, data)));
    });
}

// The Lua for these seats. Destroyed little monsters are noted as Time Wizard's effect destroys them; the big forms come
// out once its chain link has resolved (EVENT_CHAIN_SOLVED). Summoning during the destruction itself would replace the
// operated group that Time Wizard's script reads right after for its damage.
export function growthScript(seats) {
  if (!seats.length) return '';
  const humans = seats.map(seat => `[${seat}]=true`).join(',');
  const pairs = GROWTH_PAIRS.map(([first, second]) => `{${first},${second}}`).join(',');
  return `${GROWTH_MARK}
do
 local humans={${humans}}
 local grow={${pairs}}
 local owed={[0]={},[1]={}}
 local function bigOf(c) for _,g in ipairs(grow) do if c:IsCode(g[1]) then return g[2] end end return nil end
 local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_DESTROYED)
 d:SetCondition(function(e,tp,eg,ep,ev,re,r,rp) return re~=nil and humans[rp]==true and (r&REASON_EFFECT)~=0 and re:GetHandler():IsCode(${TIME_WIZARD}) end)
 d:SetOperation(function(e,tp,eg,ep,ev,re,r,rp)
  local c=eg:GetFirst()
  while c do
   if c:IsPreviousControler(rp) and c:IsPreviousLocation(LOCATION_MZONE) then local big=bigOf(c) if big then table.insert(owed[rp],big) end end
   c=eg:GetNext()
  end
 end)
 Duel.RegisterEffect(d,0)
 local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_CHAIN_SOLVED)
 s:SetCondition(function() return #owed[0]>0 or #owed[1]>0 end)
 s:SetOperation(function(e)
  local any=false
  for p=0,1 do
   local list,hinted=owed[p],false owed[p]={}
   for _,big in ipairs(list) do
    local tc=Duel.GetMatchingGroup(function(x) return x:IsCode(big) and x:IsCanBeSpecialSummoned(e,0,p,true,false,POS_FACEUP_ATTACK)
     and (x:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCountFromEx(p,p,nil,x)>0 or not x:IsLocation(LOCATION_EXTRA) and Duel.GetLocationCount(p,LOCATION_MZONE)>0) end,p,LOCATION_DECK|LOCATION_EXTRA,0,nil):GetFirst()
    if tc then
     if not hinted then hinted=true any=true Duel.Hint(HINT_MESSAGE,p,${GROWTH_HINT}) end
     Duel.SpecialSummonStep(tc,0,p,p,true,false,POS_FACEUP_ATTACK)
    end
   end
  end
  if any then Duel.SpecialSummonComplete() end
 end)
 Duel.RegisterEffect(s,0)
end`;
}

// passives with the secret appended when a human seat has a Time Wizard. A replay's recorded passives already hold it.
export function withGrowth(passives, args, humanSeats, data) {
  const text = String(passives || '');
  if (!humanSeats?.length || text.includes(GROWTH_MARK)) return text;
  const lua = growthScript(growthSeats(args, humanSeats, data));
  return lua ? (text ? text + '\n' : '') + lua : text;
}
