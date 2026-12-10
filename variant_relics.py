"""Distinct starting relics for alternate character playstyles.

ROWS lists the relics; install() registers them with content.artifact() (called from content.py) under the ids
`variant_<key>`, and effect() turns each one into the Lua that the duel's passives script runs
(artifact_effects.py calls it). coins() pays the Fusion Dividend relic's coins after a duel (campaign_expansion).
Relic keys are saved in runs, so they stay even where the shown name was changed later (for example key
`machine_foundry` is shown as "Fusion Dividend").
"""

# One row per relic: (key, shown name, shop price in coins, effect text in card wording, name of the card whose art the
# relic uses, card-type filter the shop/offer logic uses to match it to decks: a monster Type, "LV", or '' for none).
ROWS = [
    (
        'chitin_carapace',
        'Chitin Carapace',
        85,
        'Insect monsters you control gain 800 DEF.',
        'Cocoon of Evolution',
        'Insect',
    ),
    # Moth Brood (user, 2026-11-23): uses the Moth Token of the Moth LV line, copying the strongest Insect automatically.
    (
        'moth_brood',
        'Moth Brood',
        90,
        'Once per turn, during your Standby Phase, if you control a face-up Insect monster: Special Summon 1 "Moth Token" with the same Level and Type as the face-up Insect monster you control with the highest ATK, and half its ATK/DEF.',
        'Larvae Moth',
        'Insect',
    ),
    # Plant relics (user, 2026-11-24, Discord thread "Plant support"): Luka's healing, Eriko's growing Plants and insect tokens.
    (
        'photosynthesis',
        'Photosynthesis',
        85,
        'Once per turn, during your Standby Phase: Gain 300 LP for each face-up Plant monster you control.',
        'The World Tree',
        'Plant',
    ),
    (
        'spring_growth',
        'Spring Growth',
        90,
        'Once per turn, during your Standby Phase: Each face-up Plant monster you control gains 200 ATK.',
        'Gigantic Cephalotus',
        'Plant',
    ),
    (
        'pollinator',
        'Pollinator',
        85,
        'Once per turn, during your End Phase, if you control a face-up Plant monster: Special Summon 1 "Moth Token" (Insect/EARTH/Level 1/ATK 300/DEF 300) in Defense Position.',
        'Anti-Aircraft Flower',
        'Plant',
    ),
    # 10K survey relics the user picked (2026-11-25): a Sanctuary in the Sky burn for Fairy decks (survey row 226) and
    # Weevil's anime Parasite Paracide infestation (survey row 393). Names and art are mine; none were given.
    (
        'sanctuary_hymn',
        'Sanctuary Hymn',
        90,
        'While "The Sanctuary in the Sky" is face-up on the field, each time you gain LP by the effect of a Fairy monster, inflict damage to your opponent equal to the LP you gained.',
        'Dancing Fairy',
        'Fairy',
    ),
    # Serenity's Zera's Sanctuary loadout (user, 2026-11-26, from MonkehestMan's loadout list): the Tribute must be a Fairy.
    (
        'herald_of_heaven',
        'Herald of Heaven',
        100,
        'Once per Duel, while "The Sanctuary in the Sky" is face-up on the field: You can Tribute 1 Fairy monster; Special Summon 1 Level 7 or higher Fairy monster from your hand or Deck, ignoring its Summoning conditions.',
        'Archlord Zerato',
        'Fairy',
    ),
    (
        'parasite_infestation',
        'Parasite Infestation',
        80,
        'At the start of each Duel, shuffle 1 "Parasite Paracide" from outside the Duel into your opponent\'s Deck face-up.',
        'Parasite Paracide',
        'Insect',
    ),
    (
        'machine_foundry',
        'Fusion Dividend',
        90,
        'Earn 30 coins each time you Fusion Summon. Coins are collected after the duel.',
        'Fusion Sage',
        '',
    ),
    ('swordsman_oath', 'Level Bonus', 85, 'Your LV monsters gain 400 ATK.', 'Silent Swordsman LV5', 'LV'),
    (
        'static_coil',
        'Damage Echo',
        90,
        'Each time you deal effect damage to your opponent, inflict 200 additional effect damage. This cannot trigger itself.',
        'Wave-Motion Cannon',
        '',
    ),
    (
        'counterweight',
        'Counterweight',
        90,
        'Monsters you control gain 100 ATK for each Spell Counter on your field.',
        'Pitch-Black Power Stone',
        'Spellcaster',
    ),
    (
        'jar_of_echoes',
        'Jar of Echoes',
        90,
        'Once per turn, during your Standby Phase, change 1 face-up monster you control to face-down Defense Position.',
        'Morphing Jar',
        '',
    ),
    ('ritual_incense', 'Ritual Incense', 90, 'Each time you Ritual Summon, draw 1 card.', 'Black Illusion Ritual', ''),
    ('village_banner', "Veteran's Might", 85, 'Level 4 monsters you control gain 200 ATK/DEF.', 'Gagagigo', ''),
    (
        'dragon_triumph',
        "Dragon's Claws",
        90,
        "Each time a Dragon monster you control destroys an opponent's monster by battle, inflict 500 damage to your opponent.",
        "Dragon's Rage",
        'Dragon',
    ),
    ('armory_crest', 'Armory Crest', 85, 'Equipped monsters you control gain 300 ATK.', 'Maha Vailo', ''),
    # Valkyrion can be searched too (JadeTakesNaps on Discord, user "fair point, will do", 2026-11-30): one dead Magnet
    # Warrior used to leave Valkyrion a brick at the bottom of the Deck. It still doesn't set the relic off (Special Summon).
    (
        'field_of_attraction',
        'Field of Attraction',
        90,
        'Each time you Normal Summon a "Magnet Warrior" monster, add 1 "Magnet Warrior" monster with a different name, or 1 "Valkyrion the Magna Warrior", from your Deck to your hand.',
        'Valkyrion the Magna Warrior',
        '',
    ),
    # Bandit Keith's Metalmorph loadout (2026-11-08): like LEVEL UP, the Duel adds a copy to the Deck when it holds none.
    ('metal_coating', 'Metal Coating', 90, 'Add 1 "Metalmorph" to your starting hand.', 'Metalmorph', ''),
    # Rex Raptor's rework (user, 2026-12-08): a Dinosaur beatdown relic and two Reptile "adaptation" relics. Mimicry starts
    # his Reptile loadout. Scales and Claws + Stampede fuse into Pack of Tyrants, Mimicry + Cold Blood into Perfect Adaptation.
    (
        'stampede',
        'Stampede',
        90,
        "Once per turn, if a Dinosaur monster you control destroys an opponent's monster by battle: It can make a second attack in a row.",
        'Black Tyranno',
        'Dinosaur',
    ),
    (
        'mimicry',
        'Mimicry',
        90,
        "Once per turn: You can target 1 Reptile monster you control and 1 monster in either GY; until the end of this turn, that Reptile monster's name and original ATK/DEF become the same as that monster's.",
        'Mechaleon',
        'Reptile',
    ),
    (
        'cold_blood',
        'Cold Blood',
        90,
        'While a Field Spell is face-up on the field, Reptile monsters you control are also treated as each Type that Field Spell gives ATK/DEF to, and gain 300 ATK/DEF.',
        'Giga Gagagigo',
        'Reptile',
    ),
]
METALMORPH = 68540058  # Metalmorph (added to the Deck by campaign_expansion when Metal Coating is owned)
MOTH_TOKEN = 190000057  # data/custom-tokens.json
SANCTUARY = 56433456  # The Sanctuary in the Sky
PARACIDE = 27911549  # Parasite Paracide (27911550 in data/cards.json is its alternate art)
# Cold Blood: the Types each Field Spell gives ATK/DEF to, by its original code. A Legendary Ocean boosts an Attribute
# (WATER), not a Type, so it adds none even though its name is treated as "Umi" (user, 2026-12-08). Jurassic World is
# kept for when it joins the card pool.
FIELD_TYPES = {
    23424603: 'RACE_DINOSAUR|RACE_ZOMBIE|RACE_ROCK',  # Wasteland
    22702055: 'RACE_FISH|RACE_SEASERPENT|RACE_THUNDER|RACE_AQUA',  # Umi
    50913601: 'RACE_DRAGON|RACE_WINGEDBEAST|RACE_THUNDER',  # Mountain
    87430998: 'RACE_INSECT|RACE_BEAST|RACE_PLANT|RACE_BEASTWARRIOR',  # Forest
    86318356: 'RACE_WARRIOR|RACE_BEASTWARRIOR',  # Sogen
    59197169: 'RACE_FIEND|RACE_SPELLCASTER',  # Yami
    10080320: 'RACE_DINOSAUR',
}  # Jurassic World


# The Lua builders below return script text for the duel; {race}, {MOTH_TOKEN} etc. are filled in with f-strings, so
# literal Lua braces are doubled ({{ }}) inside them.
def second_attack(race='RACE_DINOSAUR'):
    """Stampede (and Pack of Tyrants): once per turn, the attacker that destroyed an opponent's monster by battle attacks again,
    with Duel.ChainAttack as cards that "can make a second attack in a row" do (Titan's Charge's pattern). The turn is spent
    only when it happens."""
    return f'''do local used=-1
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_BATTLE_DESTROYING)
e:SetCondition(function(e,tp,eg) local a,d=Duel.GetAttacker(),Duel.GetAttackTarget()
 return used~=Duel.GetTurnCount() and a~=nil and d~=nil and eg:IsContains(a) and a:IsControler(0) and a:IsRace({race}) and a:IsRelateToBattle() and (d:IsPreviousControler(1) or d:IsControler(1)) and a:CanChainAttack() end)
e:SetOperation(function(e) used=Duel.GetTurnCount() --[[relic-hint]] Duel.ChainAttack() end)
Duel.RegisterEffect(e,0) end'''


def gy_copy_ignition(whole_side):
    """An Ignition Effect on every monster of both players (activated only by you, tp 0, from a face-up Reptile you control),
    once per turn shared, that targets 1 monster in either GY. Mimicry (whole_side False): the Reptile that activates it is the
    other target, and its name and original ATK/DEF become the GY monster's until the End Phase. Perfect Adaptation
    (whole_side True): every face-up Reptile you control takes that monster's name, Level and original ATK/DEF while it stays
    face-up (no duration in the user's text). The copied values cannot be negated, like the other relic copies."""
    from approved_relic_effects import each_card

    start, finish = each_card(
        'c',
        'Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,nil)',
    )
    if whole_side:
        pick = 'Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_TARGET) e:SetLabelObject(Duel.SelectTarget(tp,Card.IsMonster,tp,LOCATION_GRAVE,LOCATION_GRAVE,1,1,nil):GetFirst())'
        able = 'true'
        apply = '''local code,lv,atk,def=tc:GetCode(),tc:GetLevel(),math.max(tc:GetBaseAttack(),0),math.max(tc:GetBaseDefense(),0)
  --[[relic-hint]] for m in Duel.GetMatchingGroup(reptile,0,LOCATION_MZONE,0,nil):Iter() do
   for _,row in ipairs({{EFFECT_CHANGE_CODE,code},{EFFECT_CHANGE_LEVEL,lv},{EFFECT_SET_BASE_ATTACK,atk},{EFFECT_SET_BASE_DEFENSE,def}}) do
    if row[1]~=EFFECT_CHANGE_LEVEL or lv>0 then local x=Effect.CreateEffect(m) x:SetType(EFFECT_TYPE_SINGLE) x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) x:SetCode(row[1]) x:SetValue(row[2]) x:SetReset(RESET_EVENT|RESETS_STANDARD) m:RegisterEffect(x) end end
  end'''
    else:
        pick = 'Duel.SetTargetCard(h) Duel.Hint(HINT_SELECTMSG,tp,HINTMSG_TARGET) e:SetLabelObject(Duel.SelectTarget(tp,Card.IsMonster,tp,LOCATION_GRAVE,LOCATION_GRAVE,1,1,nil):GetFirst())'
        able = 'h:IsCanBeEffectTarget(e)'
        apply = '''if not (h:IsRelateToEffect(e) and reptile(h)) then return end
  local code,atk,def=tc:GetCode(),math.max(tc:GetBaseAttack(),0),math.max(tc:GetBaseDefense(),0)
  --[[relic-hint]] for _,row in ipairs({{EFFECT_CHANGE_CODE,code},{EFFECT_SET_BASE_ATTACK,atk},{EFFECT_SET_BASE_DEFENSE,def}}) do
   local x=Effect.CreateEffect(h) x:SetType(EFFECT_TYPE_SINGLE) x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) x:SetCode(row[1]) x:SetValue(row[2]) x:SetReset(RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END) h:RegisterEffect(x) end'''
    return (
        'do local used=-1 local function reptile(x) return x:IsFaceup() and x:IsControler(0) and x:IsRace(RACE_REPTILE) end\n'
        + start
        + '''
 local s=Effect.CreateEffect(c) s:SetDescription(1110) s:SetType(EFFECT_TYPE_IGNITION) s:SetProperty(EFFECT_FLAG_UNCOPYABLE|EFFECT_FLAG_CARD_TARGET) s:SetRange(LOCATION_MZONE)
 s:SetCondition(function(e,tp) return tp==0 and used~=Duel.GetTurnCount() and reptile(e:GetHandler()) end)
 s:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk,chkc) local h=e:GetHandler() if chkc then return false end
  if chk==0 then return @ABLE@ and Duel.IsExistingTarget(Card.IsMonster,tp,LOCATION_GRAVE,LOCATION_GRAVE,1,nil) end
  used=Duel.GetTurnCount() @PICK@ end)
 s:SetOperation(function(e,tp) local h,tc=e:GetHandler(),e:GetLabelObject() if not (tc and tc:IsRelateToEffect(e)) then return end
  @APPLY@ end)
 c:RegisterEffect(s)'''.replace('@ABLE@', able)
        .replace('@PICK@', pick)
        .replace('@APPLY@', apply)
        + finish
        + ' end'
    )


def cold_blood(atk=300):
    """Cold Blood: Reptiles you control gain the Types of every face-up Field Spell (either side) and ATK/DEF while one is
    face-up. The target's own IsRace check is safe in EFFECT_ADD_RACE: the core answers it with the Type gathered so far."""
    from approved_relic_effects import stat

    table = ','.join(f'[{code}]={races}' for code, races in FIELD_TYPES.items())
    field = 'Duel.IsExistingMatchingCard(Card.IsFaceup,0,LOCATION_FZONE,LOCATION_FZONE,1,nil)'
    types = f'''do local TYPES={{{table}}}
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_ADD_RACE) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsFaceup() and c:IsRace(RACE_REPTILE) end)
e:SetValue(function() local r=0 for f in Duel.GetMatchingGroup(Card.IsFaceup,0,LOCATION_FZONE,LOCATION_FZONE,nil):Iter() do r=r|(TYPES[f:GetOriginalCode()] or 0) end return r end)
Duel.RegisterEffect(e,0) end'''
    return '\n'.join(
        (
            types,
            stat('EFFECT_UPDATE_ATTACK', atk, f'c:IsRace(RACE_REPTILE) and {field}'),
            stat('EFFECT_UPDATE_DEFENSE', atk, f'c:IsRace(RACE_REPTILE) and {field}'),
        )
    )


def install(artifact):
    """Registers every ROWS relic. The extra arguments are: effect kind 'variant_<key>', amount 0, tag 'offense'."""
    for key, name, price, text, art, filter in ROWS:
        artifact(key, name, price, text, art, 'variant_' + key, 0, 'offense', filter)


def effect(kind):
    """The Lua script of relic kind 'variant_<key>', or None when `kind` is not one of these relics."""
    if not kind.startswith('variant_'):
        return None
    from approved_relic_effects import stat, event

    key = kind[8:]
    if key == 'chitin_carapace':
        return stat('EFFECT_UPDATE_DEFENSE', 800, 'c:IsRace(RACE_INSECT)')  # 400 until 2026-11-23 (user)
    if key == 'moth_brood':
        # The face-up Insect with the highest ATK is picked automatically (user): no prompt. Halves round up, as the rules do.
        insect = 'function(c) return c:IsFaceup() and c:IsRace(RACE_INSECT) end'
        from approved_relic_effects import phase

        return phase(
            'STANDBY',
            f'''local tc=Duel.GetMatchingGroup({insect},0,LOCATION_MZONE,0,nil):GetMaxGroup(Card.GetAttack):GetFirst()
 if not tc or Duel.GetLocationCount(0,LOCATION_MZONE)<=0 then return end
 local atk,def,lv,race=math.ceil(math.max(tc:GetAttack(),0)/2),math.ceil(math.max(tc:GetDefense(),0)/2),math.max(tc:GetLevel(),1),tc:GetRace()
 if not Duel.IsPlayerCanSpecialSummonMonster(0,{MOTH_TOKEN},0,TYPES_TOKEN,atk,def,lv,race,ATTRIBUTE_EARTH) then return end
 local token=Duel.CreateToken(0,{MOTH_TOKEN})
 if Duel.SpecialSummonStep(token,0,0,0,false,false,POS_FACEUP) then
  for _,set in ipairs({{{{EFFECT_SET_BASE_ATTACK,atk}},{{EFFECT_SET_BASE_DEFENSE,def}},{{EFFECT_CHANGE_LEVEL,lv}},{{EFFECT_CHANGE_RACE,race}}}}) do
   local e1=Effect.CreateEffect(token) e1:SetType(EFFECT_TYPE_SINGLE) e1:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) e1:SetCode(set[1]) e1:SetValue(set[2])
   e1:SetReset(RESET_EVENT|RESETS_STANDARD&~RESET_TOFIELD) token:RegisterEffect(e1)
  end
 end
 Duel.SpecialSummonComplete()''',
            f'Duel.IsExistingMatchingCard({insect},0,LOCATION_MZONE,0,1,nil)',
        )
    plant = 'function(c) return c:IsFaceup() and c:IsRace(RACE_PLANT) end'
    has_plant = f'Duel.IsExistingMatchingCard({plant},0,LOCATION_MZONE,0,1,nil)'
    if key == 'photosynthesis':
        from approved_relic_effects import phase

        return phase(
            'STANDBY',
            f'Duel.Recover(0,300*Duel.GetMatchingGroupCount({plant},0,LOCATION_MZONE,0,nil),REASON_EFFECT)',
            has_plant,
        )
    if key == 'spring_growth':
        # Each gain stays while that monster stays face-up on the field (RESETS_STANDARD), so a Plant grows every turn.
        from approved_relic_effects import phase

        return phase(
            'STANDBY',
            f'''for c in Duel.GetMatchingGroup({plant},0,LOCATION_MZONE,0,nil):Iter() do
  local e1=Effect.CreateEffect(c) e1:SetType(EFFECT_TYPE_SINGLE) e1:SetCode(EFFECT_UPDATE_ATTACK) e1:SetValue(200)
  e1:SetReset(RESET_EVENT|RESETS_STANDARD) c:RegisterEffect(e1)
 end''',
            has_plant,
        )
    if key == 'pollinator':
        # Reuses the Moth LV line's Moth Token (data/custom-tokens.json) as a Level 1 300/300 Insect.
        from approved_relic_effects import phase

        return phase(
            'END',
            f'''if Duel.GetLocationCount(0,LOCATION_MZONE)<=0 then return end
 if not Duel.IsPlayerCanSpecialSummonMonster(0,{MOTH_TOKEN},0,TYPES_TOKEN,300,300,1,RACE_INSECT,ATTRIBUTE_EARTH,POS_FACEUP_DEFENSE) then return end
 local token=Duel.CreateToken(0,{MOTH_TOKEN})
 if Duel.SpecialSummonStep(token,0,0,0,false,false,POS_FACEUP_DEFENSE) then
  for _,set in ipairs({{{{EFFECT_SET_BASE_ATTACK,300}},{{EFFECT_SET_BASE_DEFENSE,300}},{{EFFECT_CHANGE_LEVEL,1}}}}) do
   local e1=Effect.CreateEffect(token) e1:SetType(EFFECT_TYPE_SINGLE) e1:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) e1:SetCode(set[1]) e1:SetValue(set[2])
   e1:SetReset(RESET_EVENT|RESETS_STANDARD&~RESET_TOFIELD) token:RegisterEffect(e1)
  end
 end
 Duel.SpecialSummonComplete()''',
            has_plant,
        )
    if key == 'sanctuary_hymn':
        # LP gained by a Fairy monster's effect (Dancing Fairy, Spirit of the Breeze, Hysteric Fairy...) while either player's
        # Sanctuary is face-up. Healing Echo's extra 200 comes from a relic, not a Fairy, so it adds no damage.
        fairy = (
            're~=nil and re:GetHandler()~=nil and re:IsActiveType(TYPE_MONSTER) and re:GetHandler():IsRace(RACE_FAIRY)'
        )
        return event(
            'EVENT_RECOVER',
            'Duel.Damage(1,ev,REASON_EFFECT)',
            f'ep==0 and ev>0 and {fairy} and Duel.IsEnvironment({SANCTUARY})',
        )
    if key == 'herald_of_heaven':
        # Black Chaos Rite's summon procedure on every Level 7+ Fairy in the hand or Deck. The procedure is a proper summon,
        # so Archlord Zerato's and Shinato's own conditions (aux.FALSE) don't block it. Either player's Sanctuary counts.
        from approved_relic_effects import summon_proc

        return summon_proc(
            None,
            'LOCATION_HAND|LOCATION_DECK',
            0,
            'used',
            'local function fodder(c,tp) return c:IsRace(RACE_FAIRY) and c:IsReleasable() and D.GetMZoneCount(tp,c)>0 end',
            f'return D.IsEnvironment({SANCTUARY}) and D.IsExistingMatchingCard(fodder,tp,LOCATION_MZONE,0,1,nil,tp)',
            'D.Hint(HINT_SELECTMSG,tp,HINTMSG_RELEASE) local sg=D.GetMatchingGroup(fodder,tp,LOCATION_MZONE,0,nil,tp):Select(tp,1,1,true,nil) if not sg or #sg==0 then return false end',
            'used=true Duel.Release(sg,REASON_COST)',
            'false',
            handlers='function(c) return c:IsMonster() and c:IsRace(RACE_FAIRY) and c:GetOriginalLevel()>=7 end',
        )
    if key == 'parasite_infestation':
        # As Parasite Paracide's own FLIP effect does it (c27911549.lua): the card goes face-up into the opponent's Deck and gets
        # the forced trigger for when they draw it (Special Summon to their field in Defense Position, 1000 damage to them,
        # their monsters become Insect). flag Nov 30: EVENT_STARTUP runs BEFORE the opening hands (the opponent drew it in one and
        # played it as a normal monster), so it is shuffled in at the start of turn 1's Draw Phase, after both opening hands.
        return '''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW)
e:SetOperation(function(e) e:Reset() local tc=Duel.CreateToken(0,PARACIDE) Duel.SendtoDeck(tc,1,SEQ_DECKSHUFFLE,REASON_RULE)
 if not tc:IsLocation(LOCATION_DECK) then return end
 --[[relic-hint]] Duel.ShuffleDeck(1) tc:ReverseInDeck()
 local e1=Effect.CreateEffect(tc) e1:SetDescription(aux.Stringid(PARACIDE,1)) e1:SetCategory(CATEGORY_SPECIAL_SUMMON)
 e1:SetType(EFFECT_TYPE_SINGLE+EFFECT_TYPE_TRIGGER_F) e1:SetCode(EVENT_DRAW)
 e1:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk) if chk==0 then return e:GetHandler():IsRelateToEffect(e) end Duel.SetOperationInfo(0,CATEGORY_SPECIAL_SUMMON,e:GetHandler(),1,0,0) end)
 e1:SetOperation(function(e,tp) local c=e:GetHandler() if not c:IsRelateToEffect(e) then return end
  if Duel.SpecialSummon(c,0,tp,tp,false,false,POS_FACEUP_DEFENSE)>0 then Duel.Damage(tp,1000,REASON_EFFECT)
   local e2=Effect.CreateEffect(c) e2:SetType(EFFECT_TYPE_FIELD) e2:SetCode(EFFECT_CHANGE_RACE) e2:SetRange(LOCATION_MZONE) e2:SetTargetRange(LOCATION_MZONE,0) e2:SetValue(RACE_INSECT) e2:SetReset(RESET_EVENT|RESETS_STANDARD) c:RegisterEffect(e2) end end)
 e1:SetReset(RESET_EVENT|RESETS_STANDARD&~RESET_TOHAND) tc:RegisterEffect(e1) end) Duel.RegisterEffect(e,0) end'''.replace(
            'PARACIDE', str(PARACIDE)
        )
    if key == 'machine_foundry':
        return event(
            'EVENT_SPSUMMON_SUCCESS',
            'local n=eg:FilterCount(function(c) return c:IsControler(0) and c:IsSummonType(SUMMON_TYPE_FUSION) end,nil) if n>0 then --[[relic-hint]] end for i=1,n do Duel.Hint(HINT_MESSAGE,0,900000003) end',
        )
    if key == 'swordsman_oath':
        return stat('EFFECT_UPDATE_ATTACK', 400, 'c:IsSetCard(SET_LV)')
    if key == 'static_coil':
        # Shared label prevents mirrored copies from triggering one another forever (937202 is just a unique number for
        # this relic: the damage this relic deals carries it, and the condition ignores damage that carries it).
        return event(
            'EVENT_DAMAGE',
            'Duel.Damage(1,200,REASON_EFFECT)',
            'ep==1 and ev>0 and (r&REASON_EFFECT)~=0 and rp==0 and re~=nil and re:GetLabel()~=937202',
        ).replace('e:SetCode(EVENT_DAMAGE)', 'e:SetCode(EVENT_DAMAGE) e:SetLabel(937202)')
    if key == 'counterweight':
        return stat('EFFECT_UPDATE_ATTACK', 'function() return 100*Duel.GetCounter(0,1,0,0x1) end')
    if key == 'jar_of_echoes':
        valid = 'function(c) return c:IsFaceup() and c:IsCanTurnSet() end'
        return event(
            'EVENT_PHASE|PHASE_STANDBY',
            f'--[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_POSCHANGE) local g=Duel.SelectMatchingCard(0,{valid},0,LOCATION_MZONE,0,1,1,nil) if #g>0 then Duel.ChangePosition(g,POS_FACEDOWN_DEFENSE) end',
            f'Duel.GetTurnPlayer()==0 and Duel.IsExistingMatchingCard({valid},0,LOCATION_MZONE,0,1,nil)',
            True,
        )
    if key == 'ritual_incense':
        return event(
            'EVENT_SPSUMMON_SUCCESS',
            'Duel.Draw(0,1,REASON_EFFECT)',
            'eg:IsExists(function(c) return c:IsControler(0) and c:IsSummonType(SUMMON_TYPE_RITUAL) end,1,nil)',
        )
    if key == 'village_banner':
        return (
            stat('EFFECT_UPDATE_ATTACK', 200, 'c:IsLevel(4)')
            + '\n'
            + stat('EFFECT_UPDATE_DEFENSE', 200, 'c:IsLevel(4)')
        )
    if key == 'dragon_triumph':
        return event(
            'EVENT_BATTLE_DESTROYING',
            'Duel.Damage(1,500,REASON_EFFECT)',
            'eg:IsExists(function(c) return c:IsControler(0) and c:IsRace(RACE_DRAGON) and c:IsStatus(STATUS_OPPO_BATTLE) end,1,nil)',
        )
    # Magnet Warrior is set code 0x3066 (Alpha, Beta, Gamma); Valkyrion is a Magna Warrior (0x1066), added to the search by id (2026-11-30).
    if key == 'field_of_attraction':
        # Name Changer's "Magnet Warrior" is 0x2066 (data/archetypes.json), which 0x3066 does not match: its monsters never set
        # this off (Discord, 2026-11-20). The added set code counts; an original 0x2066 card (Panther Warrior) still does not.
        member = '(c:IsSetCard(0x3066) or c:IsSetCard(0x2066) and not c:IsOriginalSetCard(0x2066))'
        magnet = f'function(c) return c:IsControler(0) and {member} end'
        return event(
            'EVENT_SUMMON_SUCCESS',
            f'local sc=eg:Filter({magnet},nil):GetFirst() if not sc then return end local g=Duel.GetMatchingGroup(function(c) return c:IsMonster() and ({member} or c:IsCode(75347539)) and not c:IsCode(sc:GetCode()) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil) if #g==0 then return end --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local s=g:Select(0,1,1,nil) --[[relic-hint]] Duel.SendtoHand(s,nil,REASON_EFFECT) Duel.ConfirmCards(1,s)',
            f'eg:IsExists({magnet},1,nil)',
        )
    if key == 'stampede':
        return second_attack()
    if key == 'mimicry':
        return gy_copy_ignition(False)
    if key == 'cold_blood':
        return cold_blood()
    if key == 'armory_crest':
        return stat('EFFECT_UPDATE_ATTACK', 300, 'c:GetEquipCount()>0')
    if key == 'metal_coating':
        return f'''do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_STARTUP)
e:SetOperation(function(e) e:Reset() if Duel.IsExistingMatchingCard(Card.IsCode,0,LOCATION_HAND,0,1,nil,{METALMORPH}) then return end local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_DECK,0,nil,{METALMORPH}) if #g>0 then Duel.SendtoHand(g:GetFirst(),0,REASON_RULE) end end) Duel.RegisterEffect(e,0) end'''
    return None


def coins(run, events):
    """Coins from Fusion Dividend after a duel: 30 per 'fusion_dividend' event (emitted by the relic's script)."""
    # Each owned copy emits a hint for each genuine Fusion Summon, not revival.
    import approved_relics

    if not approved_relics.has(run, 'machine_foundry'):
        return 0
    return 30 * sum(e.get('kind') == 'fusion_dividend' for e in events)
