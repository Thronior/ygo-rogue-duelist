"""The regular relics and the shadow relics (code name: cursed) approved since September, plus the rules that read them.

REGULAR and CURSED are the relic tables; install() puts them into content.py's ARTIFACTS. The functions below answer
questions about a run's relics for the rest of the campaign: has()/copies() for ownership, minimum()/copy_limit() for
deck-building rules, price()/rewards() for the shop and coin payouts, opening()/first() for the duel start, and eligible()
for which shadow relics may be offered. Callers are campaign_expansion.py, tag_campaign.py, boss_selection.py,
archetype_relics.py, passives.py and draft_relics.py. Cursed IDs are never stocked as regular artifacts.
"""

# id, name, price, rules text, illustration (the name of the card whose picture the relic uses)
REGULAR = [
    (
        'solemn_relic',
        'Solemn Relic',
        150,
        "Once per duel, negate your opponent's first Spell, Trap, or monster effect activation that can be negated.",
        'Solemn Judgment',
    ),
    (
        'dice_jar',
        'Dice Jar',
        100,
        'Gain 1 free reroll in each shop and 1 additional reroll for each shadow relic choice.',
        'Dice Jar',
    ),
    (
        'morphing_jar_2',
        'Morphing Jar #2',
        100,
        'Shop rerolls restock your character booster pack, allowing you to buy it again.',
        'Morphing Jar #2',
    ),
    (
        'cyber_jar',
        'Cyber Jar',
        100,
        'Gain 1 free opponent reveal per encounter and 1 free boss reroll per boss encounter.',
        'Cyber Jar',
    ),
    (
        'duelist_catalogue',
        "Duelist's Catalogue",
        120,
        'Character draft packs can appear in the random booster slots on shop visits and rerolls.',
        'Exchange',
    ),
    (
        'booster_shelf',
        'Booster Box',
        90,
        'Shops offer a fourth booster pack. Adds the extra pack immediately when purchased and on every shop visit and reroll.',
        'Jar of Greed',
    ),
    (
        'second_wind',
        'Second Wind',
        110,
        'Once per Duel, at the start of your End Phase, if your hand is empty, draw 2 cards.',
        'Pot of Greed',
    ),
    (
        'grave_lantern',
        'Grave Lantern',
        80,
        'Monsters you control gain 100 DEF for each monster in your GY (max. 800).',
        'Spirit of the Pharaoh',
    ),
    (
        'ritual_vestment',
        'Ritual Vestment',
        85,
        'Ritual Monsters you control gain 300 ATK/DEF.',
        'Black Illusion Ritual',
    ),
    ('fusion_insignia', 'Fusion Weapon', 85, 'Fusion Monsters you control gain 300 ATK/DEF.', 'Polymerization'),
    (
        'tribute_dividend',
        'Tribute Dividend',
        75,
        'Earn 15 additional coins for each successful Tribute Summon if you win the Duel.',
        'Soul Exchange',
    ),
    (
        'patient_guardian',
        'Patient Guardian',
        90,
        'Once per turn, at the start of your Standby Phase, if you control no Attack Position monsters, gain 300 LP.',
        'Waboku',
    ),
    (
        'healing_echo',
        'Healing Echo',
        100,
        'Each time you gain LP by an effect other than Healing Echo, gain 200 additional LP.',
        'Dian Keto the Cure Master',
    ),
    ('trap_weaver', 'Trap Weaver', 80, 'Trap Monsters you control gain 400 ATK/DEF.', 'Embodiment of Apophis'),
    (
        'twin_banner',
        'Twin Banner',
        85,
        'While you control exactly 2 face-up monsters with different Types and no other monsters, they gain 200 ATK/DEF.',
        'United We Stand',
    ),
    (
        'quiet_library',
        'Quiet Library',
        80,
        'Once per turn, at the start of your End Phase, if you did not declare an attack this turn, gain 250 LP.',
        'Solemn Wishes',
    ),
    (
        'prospector_lens',
        "Prospector's Lens",
        60,
        'Each shop visit and reroll offers 1 additional ultra rare card in the general stock.',
        'The Eye of Truth',
    ),
    # Muniqui's relic suggestions, reviewed with Thronior on 2026-10-28.
    (
        'battle_proficiency',
        'Battle Proficiency',
        110,
        'Increase battle damage your opponent takes by 50% (rounded down).',
        'Lightning Blade',
    ),
    (
        'burn_proficiency',
        'Burn Proficiency',
        100,
        'Increase effect damage you inflict to your opponent by 50% (rounded down).',
        'Hinotama',
    ),
    (
        'straw_doll',
        'Straw Doll',
        250,
        "Once per turn, during your opponent's turn, the first time you would take battle damage, you take no damage instead.",
        'Scapegoat',
    ),
    ('almighty', 'Almighty', 300, 'The ATK/DEF of monsters you control cannot be reduced.', 'Gate Guardian'),
    ('deck_thinning', 'Deck Thinning', 100, 'Your Main Deck minimum is 10 cards lower (min. 20).', 'Magical Mallet'),
    (
        'relic_picker',
        'Relic Picker',
        100,
        'When acquired, choose 1 of 3 random regular relics you do not own and gain it (1 reroll). This relic is then consumed.',
        'Magical Merchant',
    ),
    (
        'card_picker',
        'Card Picker',
        200,
        'When acquired, choose any card in the game and add it to your card pool. This relic is then consumed.',
        'Witch of the Black Forest',
    ),
    (
        'name_changer',
        'Name Changer',
        150,
        'When acquired, choose an archetype. Monsters in your hand, Deck, GY and on the field are also treated as that archetype. Choosing Toon also makes them Toon monsters.',
        'Shapesnatch',
    ),
    (
        'anime_rule',
        'Anime Rule #1',
        55,
        'You can Normal Summon monsters in face-up Defense Position.',
        'Light of Intervention',
    ),
    (
        'mind_reader',
        'Mind Reader',
        80,
        'Once per turn, at the start of your Standby Phase, look at 1 Set card your opponent controls. It stays Set.',
        'Mind Haxorz',
    ),
    # Discord relic suggestions (Dragunfire, M) with Thronior's edits, added on the user's request on 2026-11-11.
    # Names and art for Overkill Bounty, Parting Gift and Tactical Espionage are mine; their authors gave none.
    (
        'illusionary_tribute',
        'Illusionary Tribute',
        150,
        'Once per Duel, you can Tribute Spells and Traps you control for a Tribute Summon in place of monsters.',
        'Thousand-Eyes Idol',
    ),
    (
        'overkill_bounty',
        'Overkill Bounty',
        90,
        "If you win the Duel, earn 20 additional coins for each 1000 damage the final blow dealt beyond your opponent's remaining LP.",
        'Meteor of Destruction',
    ),
    (
        'parting_gift',
        'Parting Gift',
        80,
        "Once per turn, when a monster you own is sent to your GY by an opponent's card effect: draw 1 card.",
        'Precious Cards from Beyond',
    ),  # was Last Will, the same scroll as Last Word (Ricape, 2026-11-26)
    (
        'tactical_espionage',
        'Tactical Espionage',
        100,
        'When you Normal Summon a monster, no Trap Cards can be activated.',
        'Tactical Espionage Expert',
    ),
    (
        'stars_aligned',
        'Stars Aligned',
        100,
        'Once per turn, during your End Phase, if you have at least 1 monster in your GY and all monsters in your GY and on your field have the same Level: Special Summon 1 monster of that Level from your hand.',
        'Hoshiningen',
    ),
    # Requested by the user on 2026-11-04.
    ('deep_pockets', 'Deep Pockets', 70, 'Your hand size limit is increased by 3.', 'Infinite Cards'),
    # Requested by the user on 2026-11-06.
    (
        'corpse_ritual',
        'Corpse Ritual',
        80,
        'When you Ritual Summon, you can banish monsters from your GY as material instead of Tributing them from your hand or field.',
        'Revival of Dokurorider',
    ),
    # Discord relic suggestions (Dragunfire), with the user's edits of 2026-11-12. Double Cyclone is not in the card pool,
    # so Typhoon shows Mystical Space Typhoon. Dimensional Rift's name and Spell Provider's art are mine; none was given.
    (
        'typhoon',
        'Typhoon',
        135,
        "Once per turn, during your opponent's End Phase, you can destroy 1 Spell or Trap Card on your side of the field. If you do, destroy 1 Spell or Trap Card your opponent controls.",
        'Mystical Space Typhoon',
    ),
    (
        'machine_duplication',
        'Machine Duplication',
        110,
        "Once per turn, during your End Phase, you can target 1 Machine monster you control: Special Summon 1 Clone Token in Attack Position with half that monster's ATK and DEF (rounded down).",
        'Machine Duplication',
    ),
    (
        'ghost_destruction',
        'Ghost Destruction',
        80,
        "If a monster you control inflicts battle damage to your opponent: You can target 1 monster in your or your opponent's GY; banish it.",
        'Kycoo the Ghost Destroyer',
    ),
    (
        'omni_banishment',
        'Omni Banishment',
        80,
        'Once per turn, during your Standby Phase, you can banish 1 card from your Deck.',
        'Return from the Different Dimension',
    ),
    (
        'dimensional_rift',
        'Dimensional Rift',
        300,
        'All cards that would be sent to the GY are banished instead. This relic appears less often than other relics.',
        'Banisher of the Light',
    ),
    (
        'spell_provider',
        'Spell Provider',
        60,
        'Once per turn, during your Standby Phase, you can place 1 Spell Counter on a card you control that can hold a Spell Counter.',
        'Magical Plant Mandragola',
    ),
    # Deds's "Disturbed Sleep" as the user reworded it, and the user's three Gadget relics in place of Prunk44's Gadget Pack
    # (Discord review, 2026-11-13). Gadget Call's art is mine; none was given. Gadget Gadget is their fusion (relic_fusions).
    (
        'disturbed_sleep',
        'Disturbed Sleep',
        80,
        "During each player's End Phase, flip all face-down Defense Position monsters to face-up Attack Position.",
        'Shifting Shadows',
    ),
    # Once per turn since 2026-11-27 (Discord: the Gadgets chained into 5 summons in one go).
    (
        'gadget_call',
        'Gadget Call',
        90,
        "Once per turn, when a \"Gadget\" monster's effect would add another \"Gadget\" monster to your hand, Special Summon it instead, if you can.",
        'Yellow Gadget',
    ),
    (
        'gadget_stronghold',
        'Gadget Stronghold',
        70,
        'Add 1 "Stronghold the Moving Fortress" to your starting hand.',
        'Stronghold the Moving Fortress',
    ),
    # TRUANT's suggestions (Discord, 2026-11-13) with the user's prices; Spiritual Retribution became once per Duel.
    # Cardian's art picks are not in the card pool: their crops are custom art (data/relic-custom-art.json).
    (
        'armory_aid',
        'Armory Aid',
        70,
        'At the start of each Duel, add 1 random Equip Spell from your Deck to your hand.',
        'Hidden Armory',
    ),
    (
        'spiritual_retribution',
        'Spiritual Retribution',
        70,
        'Once per Duel, you can Tribute Summon a Spirit monster by banishing monsters from your GY as the Tributes.',
        'Stars Align Above the Shrine',
    ),
    # Discord relic suggestions of 2026-11-14 with the user's changes: Guardian's Call (Dragunfire), Soul Fusion (was TRUANT's
    # Union Cannon Activation), Gate Calling (Dragunfire), Dark Lotus (Kzulu) and Ring of Defense (TRUANT's "Roused from
    # Self Destruction"). Soul Fusion, Dark Lotus and Ring of Defense use custom art (data/relic-custom-art.json).
    (
        'guardians_call',
        "Guardian's Call",
        70,
        'Once per turn, you can Special Summon a "Guardian" monster from your hand while you control a face-up Equip Spell that lists its name.',
        'Guardian Ceal',
    ),
    (
        'soul_fusion',
        'Soul Fusion',
        120,
        'Once per Duel, you can Fusion Summon a monster from your Extra Deck by banishing its materials from your GY. It cannot attack the turn it is Summoned.',
        'Miracle Fusion',
    ),
    (
        'gate_calling',
        'Gate Calling',
        80,
        'Once per turn, when you Tribute Summon or Special Summon "Sanga of the Thunder", "Kazejin" or "Suijin", you can Special Summon one of the other two from your hand.',
        'Suijin',
    ),
    # The user's design, 2026-11-18. Its effects are tiered by how many of the three you control (approved_relic_effects.jin_trio).
    (
        'jin_trio',
        'Jin Trio',
        60,
        'Your "Sanga of the Thunder", "Kazejin" and "Suijin" gain effects for each of them you control. 1 or more: When one of them attacks an opponent\'s monster, that monster\'s ATK becomes 0 in the Damage Step, until the End Phase. 2 or more: Once per turn each, during your opponent\'s turn, when your opponent activates a monster effect or a Spell, you can negate that effect, then return that card to the hand. 3: Once per turn, you can Special Summon "Gate Guardian" from your Deck, ignoring its Summoning conditions.',
        'Kazejin',
    ),
    (
        'dark_lotus',
        'Dark Lotus',
        500,
        'Once per Duel, at the start of your first Standby Phase, you can Special Summon 1 monster from your Deck or Extra Deck, ignoring its Summoning conditions.',
        'Samsara Lotus',
    ),
    (
        'ring_of_defense',
        'Ring of Defense',
        110,
        'After each Duel, recover the LP you lost to your own card effects and costs during it (up to your LP limit).',
        'Ring of Defense',
    ),
    # The user's own relic, 2026-11-14.
    (
        'ultimate_armory',
        'Ultimate Armory',
        130,
        'While a monster you control is equipped with 3 or more Equip Spells, it cannot be destroyed by card effects.',
        'Gearfried the Swordmaster',
    ),
    # Discord relic suggestions of 2026-11-15, with the user's texts and prices. Titan's Charge was "Dragon Rider's Pact" (renamed
    # by the user). Art picks other than Sage's Stone, Blue-Eyes Shining Dragon and Poison of the Old Man are mine.
    (
        'magicians_bond',
        "Magician's Bond",
        90,
        'Once per turn, if you Normal or Special Summon a "Dark Magician" monster: You can add 1 "Dark Magician" monster or card that mentions it in its card text from your Deck to your hand.',
        "Sage's Stone",
    ),
    (
        'blue_eyes_radiance',
        'Blue-Eyes Radiance',
        85,
        'Once per turn: You can send 3 "Blue-Eyes White Dragon" from your hand and/or field to the GY; Special Summon 1 "Blue-Eyes Shining Dragon" from your hand or Deck, ignoring its Summoning conditions. It is unaffected by other card effects until the end of your opponent\'s next turn.',
        'Blue-Eyes Shining Dragon',
    ),
    (
        'master_and_apprentice',
        'Master and Apprentice',
        70,
        'Once per turn, if a "Dark Magician" monster you control is destroyed: You can Special Summon 1 "Dark Magician" monster from your hand, ignoring its Summoning conditions.',
        'Dark Magician Girl',
    ),
    (
        'black_chaos_rite',
        'Black Chaos Rite',
        110,
        'Once per Duel: You can Tribute 1 "Dark Magician" you control; Special Summon 1 "Dark Magician of Chaos" from your hand or Deck, ignoring its Summoning conditions.',
        'Dark Magician of Chaos',
    ),
    (
        'dragon_lords_decree',
        "Dragon Lord's Decree",
        90,
        'Once per Duel: You can discard 2 Dragon monsters; Special Summon 1 Level 7 or higher Dragon monster from your hand.',
        'Lord of D.',
    ),
    (
        'twin_eyes',
        'Twin Eyes',
        150,
        'Once per Duel, during your first Standby Phase: Special Summon 1 "Blue-Eyes" or "Red-Eyes" monster from your hand or Deck in Attack Position.',
        'Red-Eyes Black Dragon',
    ),
    (
        'dragon_blood_fusion',
        'Dragon Blood Fusion',
        100,
        'Once per turn: You can banish 1 "Blue-Eyes" or "Red-Eyes" monster you control; Special Summon 1 Fusion Monster from your Extra Deck that lists the banished monster as Fusion Material, ignoring its Summoning conditions.',
        'Blue-Eyes Ultimate Dragon',
    ),
    (
        'titans_charge',
        "Titan's Charge",
        100,
        "Once per turn, when a Level 7 or higher monster you control destroys an opponent's monster by battle: It can make a second attack in a row.",
        'Tyrant Dragon',
    ),
    # The user's relic (Discord, 2026-12-01: "Harpie's call (90)"), 90 coins like every "(price)" in their relic posts. Cards
    # whose name is always treated as "Harpie Lady" (Harpie Lady 1/2/3, Cyber Harpie Lady) count; Harpie Lady Sisters does not.
    (
        'harpies_call',
        "Harpie's Call",
        90,
        'Add up to 3 random "Harpie Lady" from your Deck to your starting hand.',
        'Harpie Lady',
    ),
]
# number, id (the relic's key is 'cursed_' + id), name, rules text, illustration (a card name); install() ignores the
# number
CURSED = [
    (
        1,
        'blood_crown',
        'Blood Crown',
        'Monsters you control gain 500 ATK. Once per turn, at the start of your End Phase, take 300 damage.',
        'Axe of Despair',
    ),
    (
        2,
        'hollow_chalice',
        'Hollow Chalice',
        'Once per turn, at the start of your Standby Phase, gain 600 LP. Increase all damage you receive by 50% (rounded down).',
        'Dian Keto the Cure Master',
    ),
    (
        3,
        'loaded_purse',
        'Loaded Purse',
        'Earn 60 additional coins after each victory. Your opponent starts each Duel with 4000 additional LP.',
        'Jar of Greed',
    ),
    (
        4,
        'brittle_armor',
        'Brittle Armor',
        'Monsters you control gain 900 DEF, but lose 300 ATK.',
        'Silver Bow and Arrow',
    ),
    (
        5,
        'cracked_sword',
        'Cracked Sword',
        'Monsters you control gain 300 ATK, but lose 1000 DEF.',
        'Sword of Deep-Seated',
    ),
    (
        7,
        'starving_library',
        'Starving Library',
        'Draw 1 additional card for your normal draw during your Draw Phase. Your hand size limit is 3.',
        'Pot of Greed',
    ),
    (
        8,
        'ashen_nursery',
        'Ashen Nursery',
        'Level 3 or lower monsters you control gain 700 ATK. Level 5 or higher monsters you control lose 700 ATK.',
        'Baby Dragon',
    ),
    (
        9,
        'giants_oath',
        "Giant's Oath",
        'Level 5 or higher monsters you control gain 800 ATK. Level 4 or lower monsters you control lose 300 ATK.',
        'Summoned Skull',
    ),
    (
        10,
        'commoners_chain',
        "Commoner's Chain",
        'Normal Monsters you control gain 300 ATK/DEF. Effect Monsters you control lose 200 ATK/DEF.',
        'Kunai with Chain',
    ),
    (
        14,
        'zombies_bargain',
        "Zombie's Bargain",
        'Monsters you control gain 800 ATK. You cannot gain LP.',
        'Vampire Lord',
    ),
    (
        16,
        'warriors_vow',
        "Warrior's Vow",
        'Monsters you control gain 200 ATK. You cannot manually change your monsters from Attack Position to Defense Position.',
        'Axe Raider',
    ),
    (
        17,
        'ritual_scar',
        'Ritual Scar',
        'Monsters you control lose 300 ATK. They gain 100 ATK for each time you Ritual Summon a monster after getting this relic, across all Duels.',
        'Relinquished',
    ),
    (
        18,
        'fusion_fever',
        'Fusion Fever',
        'Fusion Monsters you control gain 1000 ATK and inflict piercing battle damage. You cannot Tribute Summon or Tribute Set monsters.',
        'Polymerization',
    ),
    (
        19,
        'empty_hand_pact',
        'Empty-Hand Pact',
        'While your hand is empty, monsters you control gain 1000 ATK. Your hand size limit is reduced by 2 (min. 0).',
        'Card Destruction',
    ),
    (
        20,
        'solitary_tyrant',
        'Solitary Tyrant',
        'While you control exactly 1 monster, it gains 600 ATK. While you control 2 or more monsters, they lose 400 ATK.',
        'Dark Ruler Ha Des',
    ),
    (
        21,
        'crowded_crypt',
        'Crowded Crypt',
        'Monsters you control gain 75 ATK for each monster in your GY (max. 750). Your hand size limit is reduced by 4 (min. 0).',
        'Call of the Haunted',
    ),
    (
        23,
        'glass_treasury',
        'Glass Treasury',
        'Earn 25% more victory coins (rounded down). You cannot recover LP between Duels.',
        'Gamble',
    ),
    (
        24,
        'wounded_merchant',
        'Wounded Merchant',
        'Shop prices are reduced by 50%. You start each Duel with 1000 fewer LP (min. 1).',
        'Goblin of Greed',
    ),
    (
        25,
        'rusted_compass',
        'Rusted Compass',
        'Each shop offers 2 additional regular relics. All shop prices are increased by 15%.',
        'Different Dimension Capsule',
    ),
    (
        26,
        'cursed_refund',
        'Cursed Refund',
        'After buying a booster pack, receive a refund of 20 coins (up to its price minus 1). Single-card prices are increased by 50%.',
        'Jar of Greed',
    ),
    (
        28,
        'collectors_burden',
        "Collector's Burden",
        'After each victory, add 2 additional random cards from the defeated opponent\'s Deck to your card pool. Your Main Deck minimum is 10 cards higher.',
        'Card Destruction',
    ),
    (
        29,
        'golden_grave',
        'Golden Grave',
        'After each victory, earn 6 additional coins for each monster in your GY. Monsters you control lose 400 DEF.',
        'Foolish Burial',
    ),
    (
        33,
        'scorched_clock',
        'Scorched Clock',
        'Once per turn, at the start of your Standby Phase, inflict 400 damage to your opponent. Once per turn, at the start of your End Phase, take 300 damage.',
        'Ookazi',
    ),
    (
        35,
        'duelists_wager',
        "Duelist's Wager",
        'Increase battle damage either player takes by 50% (rounded down).',
        'Gamble',
    ),
    (
        37,
        'reckless_spear',
        'Reckless Spear',
        'Monsters you control can attack directly. They lose 700 ATK.',
        'Fairy Meteor Crush',
    ),
    (
        38,
        'nocturnal_guard',
        'Nocturnal Guard',
        'During your opponent\'s turn, monsters you control gain 600 DEF. During your turn, monsters you control lose 300 ATK.',
        'Castle Walls',
    ),
    (
        40,
        'narrow_gate',
        'Narrow Gate',
        'Neither player can use the leftmost or rightmost Main Monster Zone or Spell & Trap Zone. Field Zones are unaffected.',
        'Ground Collapse',
    ),
    (
        42,
        'trapbound_idol',
        'Trapbound Idol',
        'Your Trap Monsters cannot be destroyed by battle. You pay 300 LP to activate each Spell Card.',
        'Embodiment of Apophis',
    ),
    (
        44,
        'iron_silence',
        'Iron Silence',
        "Monsters you control gain 600 ATK/DEF, but their effects are negated. Negate all your monsters' activated effects everywhere.",
        'Skill Drain',
    ),
    (
        47,
        'blind_fortune',
        'Blind Fortune',
        'Earn 20 additional coins after each victory. You always go second.',
        'Time Wizard',
    ),
    (
        48,
        'premature_triumph',
        'Premature Triumph',
        'You always go first. Your opening hand contains 1 fewer card (min. 0).',
        'Time Wizard',
    ),
    (
        49,
        'black_market_seal',
        'Black Market Seal',
        'Single-card prices are reduced by 40%. Booster-pack prices are increased by 40%.',
        'Goblin of Greed',
    ),
    (
        52,
        'defense_proficiency',
        'Defense Proficiency',
        'Halve all damage you take (rounded down). Halve all battle damage your opponent takes (rounded down).',
        'Spirit Barrier',
    ),
    (
        53,
        'singleton_pact',
        'Singleton Pact',
        'Your Main Deck minimum is always 20 cards. Your Deck can contain only 1 copy of each card.',
        'Prohibition',
    ),
    (
        51,
        'jesters_coin',
        "Jester's Coin",
        'At the start of your Standby Phase, toss a coin. Heads: monsters you control gain 300 ATK/DEF until your next Standby Phase. Tails: they lose 300 ATK/DEF until then.',
        'Fairy Box',
    ),
    (
        54,
        'blood_toll',
        'Blood Toll',
        'You pay with LP instead of coins: 10 LP for every coin a purchase or reroll costs, after discounts and refunds. You cannot pay if it would leave you below 1 LP.',
        'Toll',
    ),
    # Thronior's picks from the 2026-10-29 shadow relic ideas.
    # The must-attack and Battle Phase clauses are the user's (2026-12-08).
    (
        55,
        'berserkers_pact',
        "Berserker's Pact",
        'Monsters you control can make 1 more attack during each Battle Phase than they otherwise could. You cannot Set monsters or Special Summon them in Defense Position. Monsters you control must attack, if able. You must conduct your Battle Phase, if able.',
        'Berserk Gorilla',
    ),
    (
        56,
        'shield_bash',
        'Shield Bash',
        'Defense Position monsters you control can attack, using their DEF for damage calculation. Attack Position monsters you control cannot attack.',
        'Total Defense Shogun',
    ),
    (
        59,
        'reversed_remedy',
        'Reversed Remedy',
        'Each time either player would take effect damage or pay LP, they gain that much LP instead. Each time either player would gain LP during a Duel, they take that much damage instead.',
        'Bad Reaction to Simochi',
    ),
    (
        61,
        'conscription_drum',
        'Conscription Drum',
        'You can Normal Summon or Set 1 additional monster each turn. Monsters you control cannot attack the turn they are Normal Summoned.',
        'Ultimate Offering',
    ),
    # Eriko's suggestion (Discord, 2026-11-11), name and art as posted.
    (
        63,
        'anime_rule_2',
        'Anime Rule #2',
        "Each time you destroy an opponent's monster by card effect, inflict damage to your opponent equal to half its ATK. Monsters you control cannot attack directly.",
        'Mirror Force',
    ),
    (
        62,
        'ominous_clock',
        'Ominous Clock',
        "At the start of your opponent's Standby Phase, inflict 600 damage to them. Every 10 turns, across all your duels, this drops by 100. Below 0, it heals them instead.",
        'Ominous Fortunetelling',
    ),
    # Iceman's "Duelist Kingdom Format" with the user's downside, and Kzulu's cursed reroll relic as the user reworded it
    # (Discord, 2026-11-12). Anime Rule #3's art is mine; none was given.
    (
        64,
        'anime_rule_3',
        'Anime Rule #3',
        'You can Normal Summon or Set Level 5 or higher monsters without Tributing. Monsters you control lose 1000 ATK and DEF unless you control a face-up Field Spell.',
        'Mountain',
    ),
    (
        65,
        'cursed_restock',
        'Cursed Restock',
        'You get 2 free rerolls per shop. You can only buy 1 item from each shop stock: the first stock, and each new stock after a reroll.',
        'Card Shuffle',
    ),
    # TRUANT's shadow relic (Discord, 2026-11-13), added as posted.
    (
        66,
        'vampiric_contact',
        'Vampiric Contact',
        'Each time you destroy a monster by battle, gain 500 LP. Each time a monster you control is destroyed by battle, you lose LP equal to its ATK.',
        "Vampire's Domain",
    ),
    # The user's shadow relic (Discord review, 2026-11-15), text as the user wrote it.
    (
        67,
        'poison_of_the_old_man',
        'Poison of the Old Man',
        'Once per turn, during your End Phase: Toss a coin. Heads: Gain 500 LP. Tails: Lose 500 LP.',
        'Poison of the Old Man',
    ),
    # Discord suggestions the user approved (2026-11-17): Eriko's Mulligan's Offer with the user's drawback (art: Reload,
    # as Card Trader is not in the game), and M's dice curse as the user reworded it.
    (
        68,
        'mulligans_offer',
        "Mulligan's Offer",
        "Once per Duel, at the start of your first Standby Phase: you can return any number of cards from your hand to the Deck, shuffle it, then draw that many cards. You cannot add cards from your Deck to your hand except by drawing them.",
        'Reload',
    ),
    (
        69,
        'graceful_skull_dice',
        'Graceful & Skull Dice',
        "The first time you roll a die each turn: gain LP equal to the result x100. Your face-up monsters lose ATK equal to the result x100 until the end of this turn.",
        'Graceful Dice',
    ),
    # The user's shadow relic (2026-11-19), text as the user wrote it in card templating. Art: The Sanctuary in the Sky.
    (
        70,
        'spell_sanctuary',
        'Spell Sanctuary',
        "You can activate Spell Cards during your opponent's turn. You cannot activate Spell Cards unless they are Set first. You cannot activate a Set Spell Card the turn it was Set.",
        'The Sanctuary in the Sky',
    ),
    # 10K survey (row 209, "a relic that makes battle damage effect damage") as the user changed it (2026-11-25): a shadow
    # relic that halves the damage. Name and art are mine.
    (
        71,
        'scorching_strikes',
        'Scorching Strikes',
        'Battle damage your opponent would take is inflicted as effect damage instead. Halve that damage (rounded down). Effects that change damage into LP gain do not apply to that damage.',
        'Tremendous Fire',
    ),
]
# The user's second batch of 2026-12-09 picks: Sands of Time, Barbarian's Rage, Heartstrings, Set It Up, Speed Duelist.
from relics_dec9b import CURSED as _DEC9B_CURSED, CURSED_PARTS as _DEC9B_PARTS

CURSED += _DEC9B_CURSED
# Keys of all shadow relics.
CURSED_IDS = tuple('cursed_' + r[1] for r in CURSED)
# How the shadow relic screen splits a relic into its upside and drawback, where the rules text alone does not
# split cleanly. Other relics split at ", but" or after their first sentence (experience-ui.js cursedParts).
CURSED_PARTS = {
    'cursed_trapbound_idol': (
        'Your Trap Monsters cannot be destroyed by battle.',
        'You pay 300 LP to activate each Spell Card.',
    ),
    'cursed_jesters_coin': (
        'At the start of your Standby Phase, toss a coin. Heads: monsters you control gain 300 ATK/DEF until your next Standby Phase.',
        'Tails: they lose 300 ATK/DEF until then.',
    ),
    'glass_shard': ('Coin rewards are tripled.', 'You start every duel with 2000 LP.'),
    'cursed_duelists_wager': (
        'Battle damage you inflict is increased by 50%.',
        'Battle damage you take is increased by 50%.',
    ),
    'cursed_ominous_clock': (
        "At the start of your opponent's Standby Phase, inflict 600 damage to them.",
        'Every 10 turns, across all your duels, this drops by 100. Below 0, it heals them instead.',
    ),
    'cursed_narrow_gate': (
        'Your opponent has only 3 Main Monster Zones and 3 Spell & Trap Zones.',
        'You also have only 3 of each. Field Zones are unaffected.',
    ),
    # The automatic split would leave "lose 300 ATK." or "They ..." on its own, or put Ritual Scar's drawback first.
    'cursed_brittle_armor': ('Monsters you control gain 900 DEF.', 'Monsters you control lose 300 ATK.'),
    'cursed_cracked_sword': ('Monsters you control gain 300 ATK.', 'Monsters you control lose 1000 DEF.'),
    'cursed_iron_silence': (
        'Monsters you control gain 600 ATK/DEF.',
        "Their effects are negated. Negate all your monsters' activated effects everywhere.",
    ),
    'cursed_reckless_spear': ('Monsters you control can attack directly.', 'Monsters you control lose 700 ATK.'),
    'cursed_ritual_scar': (
        'Monsters you control gain 100 ATK for each time you Ritual Summon a monster after getting this relic, across all Duels.',
        'Monsters you control lose 300 ATK.',
    ),
    'cursed_poison_of_the_old_man': (
        'Once per turn, during your End Phase: Toss a coin. Heads: Gain 500 LP.',
        'Tails: Lose 500 LP.',
    ),
    'cursed_mulligans_offer': (
        "Once per Duel, at the start of your first Standby Phase: you can return any number of cards from your hand to the Deck, shuffle it, then draw that many cards.",
        "You cannot add cards from your Deck to your hand except by drawing them.",
    ),
    'cursed_graceful_skull_dice': (
        "The first time you roll a die each turn: gain LP equal to the result x100.",
        "Your face-up monsters lose ATK equal to the result x100 until the end of this turn.",
    ),
    'cursed_spell_sanctuary': (
        "You can activate Spell Cards during your opponent's turn.",
        "You cannot activate Spell Cards unless they are Set first. You cannot activate a Set Spell Card the turn it was Set.",
    ),
    # "One item per reroll" read as "only after you reroll" (crimsonvarkid on itch, 2026-12-07): the first stock counts too.
    **_DEC9B_PARTS,
    'cursed_cursed_restock': (
        'You get 2 free rerolls per shop.',
        'You can only buy 1 item from each shop stock: the first stock, and each new stock after a reroll.',
    ),
}


def install(artifact):
    """Adds every relic of REGULAR and CURSED to content.ARTIFACTS; their effect kind is 'approved_<id>'."""
    for key, name, price, text, art in REGULAR:
        artifact(key, name, price, text, art, 'approved_' + key, 0, 'economy')
    for number, key, name, text, art in CURSED:
        artifact('cursed_' + key, name, 0, text, art, 'approved_' + key, 0, 'offense')


# Relics no longer in the game. Saved runs and Tag rooms can still hold them, so drop them on load.
REMOVED = frozenset({'purse', 'cursed_shared_hex', 'cursed_champions_burden', 'ominous_clock'})


def drop_removed(run):
    """Takes REMOVED relics out of a loaded run: owned, in the shop, the Magic Mirror copy and the starting relic."""
    run['artifacts'] = [key for key in run.get('artifacts', []) if key not in REMOVED]
    run['cursed_artifacts'] = [key for key in run.get('cursed_artifacts', []) if key not in REMOVED]
    run['shop'] = [
        item for item in run.get('shop', []) if not (item.get('kind') == 'artifact' and item.get('id') in REMOVED)
    ]
    if run.get('mirror_copy') in REMOVED:
        run.pop('mirror_copy', None)
    if run.get('starting_relic') in REMOVED:
        run['starting_relic'] = 'none'


# Game relics whose effect a mod replaced (mod_hooks.REPLACED_RELICS): the game's own code no longer sees them.
REPLACED = set()


def has(run, key):
    """Whether the run's duels count this relic: owned, copied by Magic Mirror or carried by another owned relic.

    False in Challenge Level -1 runs (no relics) and for relics a mod replaced.
    """
    if run.get('challenge_level') == -1 or key in REPLACED:
        return False
    if key in run.get('artifacts', []) or run.get('mirror_copy') == key:
        return True
    from relic_fusions import includes

    return includes(run, key)


def encounter_key(run):
    """'<loop>:<round>': one shop visit or encounter, used to count once-per-encounter free uses."""
    return str(run.get('loop', 0)) + ':' + str(run.get('round', 0))


def free_use(run, relic, kind):
    """Whether `relic` (Dice Jar, Cyber Jar) still has its free `kind` use (shop, reveal, boss) this encounter."""
    return has(run, relic) and run.get('jar_' + kind + '_used') != encounter_key(run)


def use_free(run, kind):
    """Spends the free `kind` use for this encounter."""
    run['jar_' + kind + '_used'] = encounter_key(run)


# Cursed Restock (2026-11-12): 2 free rerolls in each shop, counted per encounter like Dice Jar's, and one purchase per
# stock. Greed's free relic is not a purchase.
RESTOCK_FREE_REROLLS = 2  # free rerolls per Cursed Restock copy per shop


def restock_free_left(run):
    """Free rerolls Cursed Restock still gives in this shop (2 per copy per encounter)."""
    if not has(run, 'cursed_cursed_restock'):
        return 0
    used = run.get('restock_rerolls') or {}
    return max(
        0,
        RESTOCK_FREE_REROLLS * copies(run, 'cursed_cursed_restock')
        - (int(used.get('n', 0)) if used.get('at') == encounter_key(run) else 0),
    )


def use_restock_free(run):
    """Counts one more Cursed Restock free reroll for this encounter."""
    used = run.get('restock_rerolls') or {}
    run['restock_rerolls'] = {
        'at': encounter_key(run),
        'n': (int(used.get('n', 0)) if used.get('at') == encounter_key(run) else 0) + 1,
    }


def restock_locked(run, item):
    """True when Cursed Restock's one-purchase limit has been used up and this shop item can no longer be bought."""
    return (
        bool(run.get('restock_bought'))
        and has(run, 'cursed_cursed_restock')
        and not item.get('greed')
        and not item.get('sold')
    )


def self_lp_lost(run, events):
    """Ring of Defense: LP lost to the player's own card effects and costs this Duel, from duel.js 'self_lp_loss' events."""
    if not copies(run, 'ring_of_defense'):
        return 0
    return sum(max(0, int(event.get('amount', 0) or 0)) for event in events if event.get('kind') == 'self_lp_loss')


def copies(run, key):
    """How many copies of a relic count: owned copies plus 1 for Magic Mirror's copy; 0 at Challenge Level -1."""
    return (
        0
        if run.get('challenge_level') == -1 or key in REPLACED
        else run.get('artifacts', []).count(key) + int(run.get('mirror_copy') == key)
    )


# Main Deck minimum steps: 20 at the start, +10 after each boss, at most 40.
DECK_MINIMUM_START = 20
DECK_MINIMUM_STEP = 10
DECK_MINIMUM_MAX = 40
# Deck size change per copy of Collector's Burden (+) and Deck Thinning (-).
DECK_RELIC_STEP = 10


def minimum(run):
    """The smallest Main Deck the run may play: 20, +10 for every 3 duels (each boss) up to 40, then 40 in every later loop, changed by relics."""
    from content import BOSS_EVERY, fixed_deck

    if fixed_deck(run):
        return DECK_MINIMUM_START
    # Derive from completed rounds so existing saves and repeat loops agree.
    progress = (
        run.get('secret_deck_minimum', DECK_MINIMUM_MAX)
        if run.get('secret_challenge')
        else DECK_MINIMUM_MAX
        if run.get('loop', 0) > 0
        else min(DECK_MINIMUM_MAX, DECK_MINIMUM_START + DECK_MINIMUM_STEP * (max(0, run.get('round', 0)) // BOSS_EVERY))
    )
    # A mod's deck rules (mod_deck_rules.py, deck-rules.json) replace the 20/30/40 steps; the relics below still apply.
    import mod_deck_rules

    modded = None if run.get('secret_challenge') else mod_deck_rules.current(run).get('min')
    floor = DECK_MINIMUM_START if modded is None else min(DECK_MINIMUM_START, modded)
    if modded is not None:
        progress = modded
    if has(run, 'cursed_singleton_pact'):
        return floor
    # A secret challenge keeps its own minimum, so Deck Thinning does not lower it.
    thinning = 0 if run.get('secret_challenge') else copies(run, 'deck_thinning')
    return max(floor, progress + DECK_RELIC_STEP * copies(run, 'cursed_collectors_burden') - DECK_RELIC_STEP * thinning)


def trim_to_copy_limit(run):
    """Drop deck copies over copy_limit, keeping the first of each card (Discord 2026-11-24: copies already in the Deck stayed
    there after Singleton Pact). Owned cards stay in the pool. Returns how many copies left the Deck."""
    import campaign
    from collections import Counter

    limit = copy_limit(run)
    import mod_deck_rules

    listed = bool(mod_deck_rules.current(run).get('limits'))
    if limit is None and not listed:
        return 0
    counts = Counter()
    kept = []
    for pool_index in sorted(set(run.get('selected', []))):
        if pool_index >= len(run.get('pool', [])):
            continue
        key = campaign.limit_identity(run['pool'][pool_index])
        # A mod's banlist lowers some cards' limits (card_limit); None is no limit.
        allowed = card_limit(run, run['pool'][pool_index]) if listed else limit
        if allowed is None or counts[key] < allowed:
            kept.append(pool_index)
            counts[key] += 1
    removed = len(run.get('selected', [])) - len(kept)
    run['selected'] = kept
    # Below the minimum after that: top up with auto-fill's picks (one copy each), so the next duel can still start.
    if removed:
        run['selected'] = sorted(run['selected'] + campaign.fill_picks(run))
    return removed


def copy_limit(run):
    """Copies of one card a deck may hold; None means no limit (Broken Limiter)."""
    if 'broken_limiter' in run.get('artifacts', []):
        return None
    if has(run, 'cursed_singleton_pact'):
        return 1
    # A mod's deck rules (mod_deck_rules.py) may set another number, or none (None).
    import mod_deck_rules

    rules = mod_deck_rules.current(run)
    return rules['copies'] if 'copies' in rules else 3


def card_limit(run, cid):
    """Copies of this card a deck may hold: copy_limit, lowered by a mod's Forbidden/Limited/Semi-Limited list."""
    import mod_deck_rules

    return mod_deck_rules.card_limit(run, cid, copy_limit(run))


# Relics that ask for a choice when acquired; Tag Duels and Magic Mirror never use them.
CHOICE_RELICS = ('relic_picker', 'card_picker', 'name_changer', 'weighted_coins', 'weighted_dice')
CONSUMED_RELICS = ('relic_picker', 'card_picker')


# The opening hand can go down to 0 cards (user, 2026-11-11), like the hand size limit.
# Set It Up (2026-12-09): 3 cards smaller; its chosen card comes from the Deck at the start of the Duel (relics_dec9b).
SET_IT_UP_HAND_PENALTY = 3  # opening hand cards fewer per Set It Up copy


def opening(run, normal):
    """The opening hand size: `normal` minus relic penalties, never below 0."""
    return max(
        0, normal - copies(run, 'cursed_premature_triumph') - SET_IT_UP_HAND_PENALTY * copies(run, 'cursed_set_it_up')
    )


def first(run, random_first):
    """Who goes first (0 = the player, 1 = the opponent): Blind Fortune forces 1, Premature Triumph forces 0, else the coin toss."""
    reconcile_turn_order(run)
    if has(run, 'cursed_blind_fortune'):
        return 1
    if has(run, 'cursed_premature_triumph'):
        return 0
    return random_first


def heal_scale(run):
    """Multiplier on after-duel healing: Undying Legion halves it for each copy."""
    return 0.5 ** copies(run, 'undying_legion')


def can_heal(run, between=False):
    """Whether healing is allowed; `between` is healing between duels, which Glass Treasury also stops."""
    return not has(run, 'cursed_zombies_bargain') and not (between and has(run, 'cursed_glass_treasury'))


# Shop price factors per relic copy (below 1 is a discount, above 1 a markup).
WOUNDED_MERCHANT_PRICE = 0.5
RUSTED_COMPASS_PRICE = 1.15
GRAND_BAZAAR_PRICE = 0.85
CURSED_REFUND_SINGLE_PRICE = 1.5
BLACK_MARKET_SEAL_SINGLE_PRICE = 0.6
BLACK_MARKET_SEAL_PACK_PRICE = 1.4


def price_mult(run):
    """The shop-wide price multiplier from relics (discounts below 1, markups above 1)."""
    return (
        (WOUNDED_MERCHANT_PRICE ** copies(run, 'cursed_wounded_merchant'))
        * (RUSTED_COMPASS_PRICE ** copies(run, 'cursed_rusted_compass'))
        * (GRAND_BAZAAR_PRICE ** copies(run, 'grand_bazaar'))
    )


def price(run, kind, value):
    """A shop price after relics; `kind` is 'single' or 'pack' (some relics only change one of them). At least 1 coin."""
    mult = price_mult(run)
    if kind == 'single':
        mult *= (CURSED_REFUND_SINGLE_PRICE ** copies(run, 'cursed_cursed_refund')) * (
            BLACK_MARKET_SEAL_SINGLE_PRICE ** copies(run, 'cursed_black_market_seal')
        )
    if kind == 'pack':
        mult *= BLACK_MARKET_SEAL_PACK_PRICE ** copies(run, 'cursed_black_market_seal')
    return max(1, round(value * mult))


COLLECTORS_BURDEN_FIRST_ROUND = 6  # Collector's Burden is not offered before this round
NORMAL_COPY_LIMIT = 3  # copies of one card a deck normally holds


def eligible(run, key):
    """Whether a shadow relic may be offered to this run now (removed, locked by a mod, or unusable in this run: False)."""
    if key in REMOVED or key in run.get('blocked_cursed', []):
        return False
    # Shadow relics a mod locks behind an achievement (mod_unlocks.py) and its "never_for" duelists (mod_shop.py).
    import mod_unlocks, mod_shop

    if mod_unlocks.LOCKS and not mod_unlocks.available('relic', key):
        return False
    if not mod_shop.relic_for(run, key):
        return False
    from content import CHARACTERS, fixed_deck, copies_deck

    character = CHARACTERS[run.get('character', 0)]
    if (copies_deck(run) or character.get('engine_deck')) and key in {
        'cursed_cursed_refund',
        'cursed_black_market_seal',
    }:
        return False
    if key == 'cursed_collectors_burden':
        if run.get('round', 0) < COLLECTORS_BURDEN_FIRST_ROUND or has(run, 'cursed_singleton_pact'):
            return False
        # Never impose an impossible minimum on the two characters with fixed decks.
        if fixed_deck(run):
            return False
        import campaign
        from collections import Counter

        if (
            sum(
                min(NORMAL_COPY_LIMIT, count)
                for count in Counter(
                    campaign.card_identity(card) for card in run.get('pool', []) if not campaign.is_extra(card)
                ).values()
            )
            < minimum(run) + DECK_RELIC_STEP
        ):
            return False
    if key == 'cursed_singleton_pact':
        # Its fixed 20-card minimum would cancel these, and highlander needs 20 different cards.
        if fixed_deck(run) or run.get('history_mode') == 'tag' or run.get('secret_challenge'):
            return False
        if 'broken_limiter' in run.get('artifacts', []) or has(run, 'cursed_collectors_burden'):
            return False
        import campaign

        if (
            len({campaign.card_identity(card) for card in run.get('pool', []) if not campaign.is_extra(card)})
            < DECK_MINIMUM_START
        ):
            return False
    if key == 'cursed_blind_fortune' and has(run, 'cursed_premature_triumph'):
        return False
    # Tag shops are shared and locked in together, so a one-purchase limit has no clear owner there.
    if key == 'cursed_cursed_restock' and run.get('history_mode') == 'tag':
        return False
    # Tag pays from the team's shared coins, so Blood Toll's LP payment is off there (payment.in_lp); it did nothing in Tag
    # (Discord, 2026-11-16), so Tag no longer offers it.
    if key == 'cursed_blood_toll' and run.get('history_mode') == 'tag':
        return False
    # Zombie's Bargain's own reversal would cancel Reversed Remedy's in the core.
    if key == 'cursed_reversed_remedy' and has(run, 'cursed_zombies_bargain'):
        return False
    if key == 'cursed_zombies_bargain' and has(run, 'cursed_reversed_remedy'):
        return False
    if key == 'cursed_premature_triumph' and has(run, 'cursed_blind_fortune'):
        return False
    # Set It Up's card is chosen from one Deck; Tag players each have their own, and the relics are shared (2026-12-09).
    if key == 'cursed_set_it_up' and run.get('history_mode') == 'tag':
        return False
    return True


# Relic coin payouts after a duel, per relic copy.
LOADED_PURSE_COINS = 60
BLIND_FORTUNE_COINS = 20
TRIBUTE_DIVIDEND_COINS = 15  # per Tribute Summon
OVERKILL_STEP = 1000  # overkill relics pay for each full 1,000 damage past 0 LP
OVERKILL_BOUNTY_COINS = 20  # per OVERKILL_STEP
OVERKILL_STREAK_MIN_COINS = 20  # random coins per OVERKILL_STEP, from MIN to MAX
OVERKILL_STREAK_MAX_COINS = 100
GOLDEN_GRAVE_COINS = 6  # per monster in the GY at the end of the duel


def rewards(run, events, boss):
    """Extra coins won by relics after a duel: {line name: coins}. `events` are the duel's client events."""
    out = {}
    for key, name in [('loaded_purse', 'Loaded Purse'), ('blind_fortune', 'Blind Fortune')]:
        if has(run, 'cursed_' + key):
            out[name] = (LOADED_PURSE_COINS if key == 'loaded_purse' else BLIND_FORTUNE_COINS) * copies(
                run, 'cursed_' + key
            )
    if has(run, 'tribute_dividend'):
        summons = sum(event.get('kind') == 'summon' and event.get('method') == 'tribute' for event in events)
        hints = sum(event.get('kind') == 'tribute_dividend' for event in events)
        count = summons or hints // max(
            1, copies(run, 'tribute_dividend')
        )  # Each relic copy emits its own fallback hint.
        if count:
            out['Tribute Dividend'] = TRIBUTE_DIVIDEND_COINS * count * copies(run, 'tribute_dividend')
    if has(run, 'overkill_bounty'):
        # The client reports how far the final blow went past the opponent's remaining LP (duel.js 'overkill').
        excess = next((int(event.get('amount', 0)) for event in reversed(events) if event.get('kind') == 'overkill'), 0)
        if excess >= OVERKILL_STEP:
            out['Overkill Bounty'] = OVERKILL_BOUNTY_COINS * (excess // OVERKILL_STEP) * copies(run, 'overkill_bounty')
    if has(run, 'overkill_streak'):
        # XxOverkillstreak420xX (fused, user 2026-11-29): a random 20-100 coins for each full 1,000 of overkill.
        import random

        excess = next((int(event.get('amount', 0)) for event in reversed(events) if event.get('kind') == 'overkill'), 0)
        if excess >= OVERKILL_STEP:
            out['XxOverkillstreak420xX'] = sum(
                random.randint(OVERKILL_STREAK_MIN_COINS, OVERKILL_STREAK_MAX_COINS)
                for _ in range((excess // OVERKILL_STEP) * copies(run, 'overkill_streak'))
            )
    if has(run, 'cursed_golden_grave'):
        grave_monsters = next(
            (event.get('grave_monsters', 0) for event in reversed(events) if event.get('kind') == 'duel_metrics'), 0
        )
        out['Golden Grave'] = (
            GOLDEN_GRAVE_COINS * grave_monsters * copies(run, 'cursed_golden_grave')
        )  # no 90 limit since 2026-12-10 (user)
    return out


def reconcile_turn_order(run):
    """Blind Fortune and Premature Triumph cancel each other: only the newest of the two stays."""
    pair = {'cursed_blind_fortune', 'cursed_premature_triumph'}
    found = [key for key in run.get('artifacts', []) if key in pair]
    if not found:
        return
    newest = found[-1]
    for field in ('artifacts', 'cursed_artifacts'):
        if field in run:
            run[field] = [key for key in run[field] if key not in pair or key == newest]
    if run.get('mirror_copy') in pair and run['mirror_copy'] != newest:
        run.pop('mirror_copy', None)


def mirror_view(run):
    """Relic Mirror's copied relics, shaped like a run so the usual relic rules can read them."""
    keys = run.get('mirrored_relics', []) if 'relic_mirror' in run.get('curses', []) else []
    return dict(
        run,
        artifacts=list(keys),
        curses=[],
        boss_curse=None,
        mirrored_relics=[],
        first_player=0,
        mirror_copy=run.get('mirror_copy') if {'magic_mirror', 'copycat_mirror'} & set(keys) else None,
        mirror_only=True,
    )


FNV_OFFSET_BASIS = 0x811C9DC5  # 32-bit FNV-1a start value
FNV_PRIME = 0x01000193  # 32-bit FNV-1a multiplier
UINT32_MASK = 0xFFFFFFFF  # keeps the hash to 32 bits, as in JavaScript


def _seal_hash(text):
    """32-bit FNV-1a hash; feedback-ui.js sealPick must compute the same value."""
    hash_value = FNV_OFFSET_BASIS
    for byte in text.encode('utf8'):
        hash_value = ((hash_value ^ byte) * FNV_PRIME) & UINT32_MASK
    return hash_value


RELIC_SEAL_ALL_LEVEL = 2  # from this Challenge Level, Relic Seal seals every relic


def seal_pick(run):
    """Relic Seal (user, Discord 2026-11-26): below Challenge Level 2 it seals half of the relics, rounded up; from Level 2 on,
    all of them. The half is the same all Duel long and the client works it out the same way (feedback-ui.js sealPick):
    relic indices ordered by an FNV-1a hash of the run start, loop, round and index. Returns indices into artifacts."""
    relic_count = len(run.get('artifacts', []))
    if run.get('challenge_level', 0) >= RELIC_SEAL_ALL_LEVEL:
        return list(range(relic_count))
    start = int(run.get('started_at') or 0)
    order = sorted(
        range(relic_count),
        key=lambda i: (_seal_hash(f"seal:{start}:{run.get('loop', 0)}:{run.get('round', 0)}:{i}"), i),
    )
    return sorted(order[: (relic_count + 1) // 2])


def sealed_relics(run):
    """Indices of the relics Relic Seal negates in this Duel (none without the curse)."""
    return seal_pick(run) if 'relic_seal' in run.get('curses', []) else []


def duel_run(run):
    """A duel-only view; never remove owned relics from the saved campaign."""
    if run.get('challenge_level') == -1:
        return dict(
            run,
            artifacts=[],
            curses=[],
            boss_curse=None,
            mirror_copy=None,
            duel_modifications=[],
            relics_suppressed=True,
        )
    if 'relic_seal' not in run.get('curses', []):
        return run
    relics = run.get('artifacts', [])
    sealed = set(sealed_relics(run))
    if len(sealed) < len(relics):
        kept = [key for i, key in enumerate(relics) if i not in sealed]
        # Copycat Mirror (relics_dec10_b) keeps its copy like Magic Mirror.
        return dict(
            run,
            artifacts=kept,
            mirror_copy=run.get('mirror_copy') if {'magic_mirror', 'copycat_mirror'} & set(kept) else None,
        )
    return dict(run, artifacts=[], mirror_copy=None, duel_modifications=[], relics_suppressed=True)
