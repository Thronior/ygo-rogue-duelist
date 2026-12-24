"""Relic fusions: owning every piece of a set fuses them into one stronger relic (2026-11-03).

Recipes are a secret for players to stumble on, so no relic text, shop or collection screen names its pieces
until the player has fused that relic once (then its inspection lists its Fusion Material, 2026-11-05).
The pieces are used up. A fused relic is never stocked or offered; it only appears by fusing, and sells for
half of what its pieces cost together.
"""

import approved_relics as ar
from game_types import Rng, Run

# key, name, rules text, illustration (card name, or a custom image in data/relic-custom-art.json), pieces
FUSED = [
    # Discord Dec 19 #2 (Staruniva; user: "the ones coming from orbs should"): Chaos Orb and Four Elements boost DEF too, as
    # their Orb pieces (200 ATK and DEF) do.
    (
        "chaos_orb",
        "Chaos Orb",
        "LIGHT and DARK monsters you control gain 400 ATK/DEF.",
        "Black Luster Soldier - Envoy of the Beginning",
        ("light", "dark"),
    ),
    (
        "four_elements",
        "Four Elements",
        "Monsters you control gain 200 ATK/DEF for each different Attribute among monsters you control.",
        "Doriado",
        ("ember", "tide", "gale", "earth"),
    ),
    # Harpie's Call joined the set (user, 2026-12-01): its starting-hand Harpie Ladies plus a Harpie's Pet Dragon from the Deck.
    (
        "harpie_nest",
        "Harpie Lady Sisters' Nest",
        'Once per Duel, during either player\'s Standby Phase, if you have "Harpie Lady" in your Deck: Add up to 3 of them to your hand at random. Once per Duel, during either player\'s Standby Phase, if you have "Harpie\'s Pet Dragon" in your Deck: Special Summon it in Attack Position. Your "Harpie" monsters gain 800 ATK. The first time each turn that one or more of your "Harpie" monsters would be destroyed by battle, they are not destroyed.',
        "Harpie Girl",
        ("harpie_feather", "harpies_of_a_feather", "harpies_call"),
    ),
    (
        "zaloog_hideout",
        "Don Zaloog's Hideout",
        'Your "Dark Scorpion" monsters and "Don Zaloog" gain 800 ATK and can attack your opponent directly.',
        "Don Zaloog",
        ("scorpion_emblem", "dark_scorpion_squad"),
    ),
    (
        "amazoness_village",
        "Amazoness Village",
        'Your "Amazoness" monsters gain 800 ATK and inflict piercing battle damage.',
        "Amazoness Village",
        ("amazoness_standard", "amazoness_hunters"),
    ),
    # Necrovalley Throne adds Necrovalley to the starting hand (user, 2026-12-13), as Machine King's Coating's Metalmorph.
    (
        "necrovalley_throne",
        "Necrovalley Throne",
        'When you acquire this relic: Add 1 "Necrovalley" to your card pool. Once per Duel, during either player\'s Standby Phase, if you have "Necrovalley" in your Deck: Add it to your hand. Your "Gravekeeper\'s" monsters gain 800 ATK/DEF. Your Field Spell cannot be destroyed.',
        "Necrovalley",
        ("necrovalley_tablet", "gravekeepers_union"),
    ),
    # Fusion Gate (user, 2026-12-13): +500 ATK and any monster as any Fusion Material; Fusion Weapon (fusion_insignia) left the
    # game and its recipe the same day. Its pieces (user, 2026-12-19): Fusion Chamber, Tainted Goddess Blessing (in place of
    # Fusion Time) and Machine Foundry. Fusion Time's own effect, kept since Discord Dec 19 #41 while it was a piece, left with it;
    # Tainted Goddess Blessing's needs nothing kept: any monster already is any Fusion Material.
    (
        "fusion_gate",
        "Fusion Gate",
        "Fusion Monsters you control gain 500 ATK. Any monster can be used as any Fusion Material for your Fusion Summons. During your Standby Phase, if you control no monsters: Special Summon 1 monster from your Extra Deck.",
        "Fusion Gate",
        ("fusion_chamber", "tainted_goddess_blessing", "machine_foundry"),
    ),
    (
        "jar_of_greed",
        "Jar of Greed",
        "Gain 1 free reroll in each shop and 1 additional reroll for each shadow relic choice. Gain 1 free opponent reveal per encounter and 1 free boss reroll per boss encounter. Shop rerolls restock your character booster pack. Draw 1 additional card during your first turn. 1 relic in each shop costs 0 coins.",
        "Jar Robber",
        ("dice_jar", "cyber_jar", "morphing_jar_2"),
    ),
    (
        "second_coin_toss",
        "Divine Gambler",
        "You choose the results of all your coin tosses and dice rolls.",
        "Lucky Chance",
        ("lets_go_gambling", "weighted_coins", "weighted_dice", "cursed_jesters_coin"),
    ),
    # Divine Gambler: Jester's Coin added as a 4th piece (Thronior, Discord 2026-11-21: built by Duel 2 too easily).
    (
        "scapegoat_pasture",
        "Scapegoat Pasture",
        'During your opponent\'s Standby Phase: Special Summon 1 "Sheep Token" in Defense Position. Once per turn, during your Standby Phase: Select 1 face-up monster on either side of the field. All Tokens you control receive the same Type, Level, Attribute, name, and original ATK and DEF as that monster until the End Phase.',
        "Sogen",
        ("token_defender", "token_martyrs", "token_regiment", "token_resonance"),
    ),
    (
        "sacred_phoenix",
        "Sacred Phoenix",
        "Once per Duel, if your LP become 0, your LP become 1000 instead and you do not lose the Duel for having 0 LP. If you win a Duel in which this saved you, earn 40 additional coins.",
        "Sacred Phoenix of Nephthys",
        ("phoenix_rebirth", "phoenix_debt", "second_wind"),
    ),
    (
        "gold_sarcophagus",
        "Pharaoh's Hoard",
        "Shop prices are reduced by 50%. Earn 50 additional coins after each victory.",
        "Pharaoh's Treasure",
        ("bargain", "urn", "receipt", "interest"),
    ),
    # User request 2026-11-09: all three Union relics.
    (
        "union_buster",
        "Union Buster",
        "Monsters you control gain 400 ATK for each monster equipped to them. When you Normal Summon a monster whose name is listed on a Union monster in your hand or Deck: Equip 1 of those Union monsters to that monster.",
        "XYZ-Dragon Cannon",
        ("union_dock", "union_hangar", "unionize"),
    ),
    (
        "attribute_mutation",
        "Attribute Mutation",
        "All your monsters are treated as having every Attribute.",
        "DNA Transplant",
        tuple(
            "attribute_" + a
            for a in ("light", "dark", "fire", "water", "wind", "earth")
        ),
    ),
    # Eriko's design (Discord 2026-11-21, built as written at the user's choice): DNA Rewrite + Kindred Bond + any 1 Surgery relic.
    (
        "unstable_dna",
        "Unstable DNA",
        "At the start of each Duel: Select 1 Type and 1 Attribute. All of both players' monsters everywhere become the selected Type and Attribute. Monsters you control gain 100 ATK for every face-up monster on the field with the selected Type and Attribute.",
        "Swamp Mirrorer",
        ("dna_rewrite", "kindred_bond")
        + tuple(
            "attribute_" + a
            for a in ("light", "dark", "fire", "water", "wind", "earth")
        ),
    ),
    # The user's design (2026-11-24): the first fusion of two fused relics. It fuses once both are made (ORDER keeps it after
    # them), and while it is owned they count as owned, so their pieces are not offered again (have()).
    (
        "genetic_override",
        "Genetic Override",
        "All your monsters are treated as having every Type and Attribute. Monsters you control gain 300 ATK for each monster on the field. At the start of each Duel: Select 1 Type and 1 Attribute. All of your opponent's monsters everywhere become the selected Type and Attribute.",
        "DNA Surgery",
        ("attribute_mutation", "unstable_dna"),
    ),
    # Bottomless Purse also keeps Champion Trophy's shadow relic picks, up to 3 per boss (user, 2026-12-21; cursed_relics.choose).
    # Cursed fusions (2026-11-04): one shadow relic and its regular partners. A relic may belong to several sets;
    # the set completed first uses it up, and the shop keeps offering it while another set still needs it.
    (
        "bottomless_purse",
        "Bottomless Purse",
        "Earn 80 additional coins after each victory, and 80 more after each boss victory. You can select up to 3 shadow relics after each boss fight.",
        "Gold Sarcophagus",
        ("cursed_loaded_purse", "champion_trophy", "urn"),
    ),
    (
        "gaia_plate",
        "Gaia Plate",
        "Monsters you control gain 1500 DEF. Once per turn, a Defense Position monster you control cannot be destroyed by battle.",
        "Big Shield Gardna",
        ("cursed_brittle_armor", "buckler"),
    ),
    (
        "masterwork_blade",
        "Masterwork Blade",
        "Monsters you control gain 800 ATK.",
        "Legendary Sword",
        ("cursed_cracked_sword", "blade", "sword"),
    ),
    (
        "endless_archive",
        "Divine Archive",
        "Draw 1 additional card for your normal draw during your Draw Phase. Your hand size limit is 8.",
        "Graceful Charity",
        ("cursed_starving_library", "deep_pockets", "inkwell"),
    ),
    (
        "giant_killers_cradle",
        "Giant-Killer's Cradle",
        "Level 3 or lower monsters you control gain 1000 ATK and cannot be destroyed by battle with Level 5 or higher monsters.",
        "Little-Winguard",
        ("cursed_ashen_nursery", "small", "protect_the_weak"),
    ),
    (
        "titans_covenant",
        "Titan's Covenant",
        "Level 5 or higher monsters you control gain 1200 ATK. Level 7 or higher monsters you Tribute Summon require 1 less Tribute.",
        "Mobius the Frost Monarch",
        ("cursed_giants_oath", "tribute", "tribute_free"),
    ),
    (
        "commoners_crown",
        "Commoner's Crown",
        "Normal Monsters you control gain 1000 ATK/DEF and cannot be destroyed by your opponent's card effects.",
        "La Jinn the Mystical Genie of the Lamp",
        ("cursed_commoners_chain", "normal", "epitaph", "normal_barrier"),
    ),
    # Normal Barrier joined the set (Destiny Hero - DELICIOUS on itch.io, user 2026-11-27): harder to make, and a reason to buy it.
    (
        "undying_legion",
        "Undying Legion",
        "Zombie monsters you control gain 1200 ATK. Once per turn, at the start of your Standby Phase, if you have a free Monster Zone: Special Summon 1 random Zombie monster from your GY in Attack Position. Once per turn, if a Zombie monster you control is destroyed by battle: Special Summon it from your GY at the end of the Battle Phase. All LP you gain are halved.",
        "Book of Life",
        ("cursed_zombies_bargain", "bone", "restless_dead"),
    ),
    (
        "grand_ritual_altar",
        "Grand Ritual Altar",
        "Monsters you control gain 200 ATK for each time you Ritual Summon a monster during this run, across all Duels. Each time you Ritual Summon, draw 1 card.",
        "Shinato's Ark",
        ("cursed_ritual_scar", "ritual_incense", "ritual_vestment"),
    ),
    (
        "tyrants_throne",
        "Tyrant's Throne",
        "While you control exactly 1 monster, it gains 1200 ATK, can make a second attack during each Battle Phase, and is unaffected by your opponent's Spell Cards.",
        "Dark Master - Zorc",
        ("cursed_solitary_tyrant", "solo", "sword"),
    ),
    (
        "mass_grave",
        "Mass Grave",
        "Monsters you control gain 100 ATK/DEF for each monster in your GY (max. 1500). Your hand size limit is reduced by 2.",
        "Skull Lair",
        ("cursed_crowded_crypt", "grave_lantern"),
    ),
    (
        "grand_bazaar",
        "Grand Bazaar",
        "Each shop offers 3 additional regular relics and a fourth booster pack. All shop prices are reduced by 15%.",
        "Upstart Goblin",
        ("cursed_rusted_compass", "map", "booster_shelf"),
    ),
    (
        "invincible",
        "Invincible",
        "Monsters you control cannot be targeted or destroyed by your opponent's Spell and Trap effects.",
        "Royal Decree",
        ("spells_no_more", "traps_no_more"),
    ),
    # The user's design (Discord review, 2026-11-13); the Gadget Soldier art is mine.
    # The starting-hand Stronghold (user, 2026-11-30), as the old Gadget Stronghold relic gave it.
    (
        "gadget_gadget",
        "Gadget Gadget",
        'Once per Duel, during either player\'s Standby Phase, if you have "Stronghold the Moving Fortress" in your Deck: Add it to your hand. "Gadget" monsters you control gain 500 ATK. Each time you Normal Summon a "Gadget" monster, Special Summon 2 "Gadget" monsters with different names from your Deck, then add 1 "Stronghold the Moving Fortress" from your Deck to your hand.',
        "Gadget Soldier",
        ("gadget_call", "gadget_stronghold"),
    ),
    (
        "spell_counter_engine",
        "Spell Counter Engine",
        "During your Standby Phase: Place up to 2 Spell Counters on cards you control that can hold them. Monsters you control gain 200 ATK for each Spell Counter on your field.",
        "Tower of Babel",
        ("spell_provider", "counterweight", "arcane_resonance"),
    ),
    (
        "level_up_chain",
        "Level Up Chain",
        'Once per Duel, during either player\'s Standby Phase, if you have a Level 1–4 "LV" monster in your Deck: Add 1 of them to your hand at random. Once per Duel, during either player\'s Standby Phase, if you have "Level Up!" in your Deck: Add it to your hand. Your "LV" monsters gain 500 ATK and are unaffected by your opponent\'s monster effects.',
        "Horus the Black Flame Dragon LV8",
        ("level_one", "level_up_relic", "swordsman_oath"),
    ),
    (
        "terrorking_magnus",
        "Terrorking Magnus",
        'Each time you pay LP for an "Archfiend" card, recover twice the amount paid. If "Pandemonium" prevents an "Archfiend" monster\'s Standby Phase cost, recover twice the prevented amount. Each "Archfiend" monster you control gains 400 ATK for each "Archfiend" monster you control, including itself.',
        "Archfiend Soldier",
        ("archfiend_contract", "demonic_pact", "all_for_one_terrorking"),
    ),
    (
        "spirit_sanctuary",
        "Spirit Sanctuary",
        "Spirit monsters you control gain 500 ATK and may stay on the field during the End Phase. You can Tribute Summon Spirit monsters by banishing monsters from your GY in place of Tributes. Each time a monster returns from the field to your hand, gain 500 LP.",
        "Spring of Rebirth",
        ("good_spirits", "spiritual_retribution"),
    ),
    (
        "living_traps",
        "Living Traps",
        "Once per Duel, during either player's Standby Phase, if you have a Trap Monster card in your Deck: Add 1 of them to your hand at random. Trap Monsters you control gain 600 ATK/DEF and cannot be destroyed by your opponent's Spell/Trap effects. The first time each Duel you Special Summon a Trap Monster: You can Set a different Trap Monster directly from your Deck.",
        "Zoma the Spirit",
        ("cursed_trapbound_idol", "trap_weaver"),
    ),
    (
        "scorched_hourglass",
        "Scorched Hourglass",
        "At the start of your Standby Phase: Inflict 500 damage to your opponent. Each time you inflict effect damage to your opponent from another source, inflict 500 additional damage. This bonus applies once per originating damage event. Damage caused by this relic cannot trigger the bonus.",
        "Dark Room of Nightmare",
        ("cursed_scorched_clock", "flame", "static_coil"),
    ),
    (
        "guardians_armory",
        "Guardian’s Armory",
        'Once per Duel, during either player\'s Standby Phase: Add 1 random "Guardian" monster and its corresponding Equip Spell to your hand. Equipped monsters you control gain 500 ATK. A "Guardian" monster you control cannot be targeted or destroyed by your opponent\'s card effects while its corresponding Equip Spell is face-up on the field.',
        "Gravity Axe - Grarl",
        ("guardian_arsenal", "armory_aid", "armory_crest"),
    ),
    # The user's design, 2026-11-18: Jin Trio and Gate Calling. The text spells the effects out because no relic text names its pieces.
    (
        "ultimate_gate_combination",
        "Ultimate Gate Combination",
        'Once per Duel, during either player\'s Standby Phase, if you have "Sanga of the Thunder", "Kazejin" or "Suijin" in your Deck: Add 1 of each of them from your Deck to your hand, except any already in your hand. Your "Gate Guardian", "Sanga of the Thunder", "Kazejin", and "Suijin" gain these effects, whatever else you control.\n● When this card attacks an opponent\'s monster, that monster\'s ATK becomes 0 in the Damage Step, until the End Phase.\n● Once per turn, during your opponent\'s turn, when your opponent activates a Trap Card or monster effect: You can negate the activation, and if you do, destroy that card.\n● Once per turn, you can Special Summon "Gate Guardian" from your Deck, ignoring its Summoning conditions.',
        "Sanga of the Thunder",
        ("jin_trio", "gate_calling"),
    ),
    # The user's design, 2026-11-19 (TRUANT's Discord list): the four Dark Magician relics. Dark Magic Attack art is mine.
    (
        "immortal_dark_magic",
        "Immortal Dark Magic",
        'Spellcaster and "Dark Magician" monsters you control gain 600 ATK. When you Normal Summon a Spellcaster monster: You can Special Summon 1 "Dark Magician" monster from your Deck, and add 1 card that mentions "Dark Magician" from your Deck to your hand. When a "Dark Magician" monster you control is destroyed and sent to the GY: Special Summon 1 monster that mentions "Dark Magician" from your Deck or Extra Deck, ignoring its Summoning conditions.',
        "Dark Magic Attack",
        ("mage", "magicians_bond", "master_and_apprentice", "black_chaos_rite"),
    ),
    # The user's design, 2026-11-21: the four Blue-Eyes relics (Dragon Crest, Blue-Eyes Radiance, Twin Eyes, Dragon's Claws).
    # Burst Stream of Destruction art is mine (Blue-Eyes White Dragon, Ultimate and Shining are the pieces' and Dragon Blood Fusion's).
    (
        "my_pride_and_soul",
        "My Pride and Soul",
        'Dragon monsters you control gain 800 ATK/DEF. Your opponent cannot activate Trap Cards during your Battle Phase. Once per Duel, during either player\'s Standby Phase, if you have a "Blue-Eyes" monster in your Deck: Special Summon 1 of them in Attack Position, then add 1 card that mentions "Blue-Eyes White Dragon" from your Deck to your hand. Once per turn, when a "Blue-Eyes" monster you control is destroyed: You can Special Summon 1 LIGHT Dragon monster from your hand, Deck, or Extra Deck, ignoring its Summoning conditions.',
        "Burst Stream of Destruction",
        ("dragon", "blue_eyes_radiance", "twin_eyes", "dragon_triumph"),
    ),
    # The user's pick, 2026-11-23 (Discord suggestion for Pegasus' Toons): Toon World with Toon Premiere. Toon Dark Magician art is mine.
    (
        "toon_kingdom",
        "Toon Kingdom",
        'Once per Duel, during either player\'s Standby Phase, if you have "Toon World" in your Deck: Place it face-up in your Spell & Trap Zone. "Toon World" you control cannot be destroyed by card effects. Toon monsters you control gain 500 ATK and can attack the turn they are Summoned.',
        "Toon Dark Magician",
        ("toon_world", "toon_premiere"),
    ),
    # The user's design (2026-11-23): all three Sphinx relics. Its Summon replaces Bond of Egypt's search.
    (
        "chimera_sphinx",
        "Chimera Sphinx",
        'Once per Duel, during either player\'s Standby Phase, if you have "Pyramid of Light" in your Deck: Place it face-up in your Spell & Trap Zone. "Pyramid of Light" you control cannot be destroyed by card effects. If you Normal or Tribute Summon a "Sphinx" monster: Special Summon 1 "Sphinx" monster, or 1 monster that mentions "Sphinx" in its text, from your Deck, ignoring its Summoning conditions. "Sphinx" monsters in your hand become Level 4.',
        "Theinen the Great Sphinx",
        ("pyramid_of_lightning", "bond_of_egypt", "shadow_of_anubis"),
    ),
    # The user's design (2026-11-24, after CITYDRIVER on Discord): both Destiny Board relics. When made, it adds the
    # missing Destiny Board pieces at once (dev on Discord, Dec 13: "I'll make it give you the full set on fusion
    # instead"), campaign_expansion.fusion_cards.
    (
        "final_message",
        "Final Message",
        'When you acquire this relic: Add each "Destiny Board" and "Spirit Message" card your card pool is missing to your card pool. Once per Duel, during either player\'s Standby Phase, if you have "Destiny Board" in your Deck: Add it to your hand. "Destiny Board" and "Spirit Message" cards you control cannot be targeted by card effects.',
        'Spirit Message "L"',
        ("destiny_hourglass", "sealed_fate"),
    ),
    # The user's design (2026-11-23): the three Insect relics. Perfectly Ultimate Great Moth art is mine.
    (
        "insect_swarm",
        "Insect Swarm",
        'Insect monsters you control gain 800 ATK/DEF. Once per turn, during your Standby Phase, if you control a face-up Insect monster: Special Summon 1 "Moth Token" whose ATK/DEF are equal to the combined ATK/DEF of all face-up Insect monsters you control.',
        "Perfectly Ultimate Great Moth",
        ("hive", "chitin_carapace", "moth_brood"),
    ),
    # The user's design (2026-11-24, Discord thread "Plant support"): the three Plant relics. Tytannial art is mine.
    (
        "eternal_garden",
        "Eternal Garden",
        'Plant monsters you control gain 800 ATK. Each time a face-up non-Token Plant monster you control is destroyed: Gain LP equal to the ATK it had on the field, then Special Summon 1 "Dandelion Token" (Plant/EARTH/Level 3/ATK 1000/DEF 1000).',
        "Tytannial, Princess of Camellias",
        ("photosynthesis", "spring_growth", "pollinator"),
    ),
    # Ra support (user, 2026-11-25): Desert Sunlight + Seal of the Sun + Divine Might. The seal lasts for good and covers every
    # Divine-Beast you control; Divine Might's 1,000 ATK becomes 1,500. Winged Dragon of Ra art.
    (
        "sun_gods_ascension",
        "Sun God's Ascension",
        "Divine-Beast monsters you control gain 1500 ATK and cannot be destroyed by card effects. Once per turn, during your Standby Phase, if you control a face-up Divine-Beast monster: Gain 1000 LP for each face-up Divine-Beast monster you control.",
        "The Winged Dragon of Ra",
        ("desert_sunlight", "seal_of_the_sun", "divine_might"),
    ),
    # The user's pick (2026-11-25): Sun's Judgment + This Life Is Mine, for any deck that pays LP. Half of each payment is dealt
    # to the opponent; the first payment each Duel comes back in full, later ones half (user). Solar Ray art is mine.
    (
        "solar_covenant",
        "Solar Covenant",
        "Each time you pay LP for an effect, inflict damage to your opponent equal to half the LP you paid (rounded down), then gain LP equal to half the LP you paid (rounded down). The first time you pay LP each Duel, gain LP equal to all the LP you paid instead.",
        "Solar Ray",
        ("sun_judgment", "this_life_mine"),
    ),
    # The user's picks from the Nov 29 fused relic ideas (exports/fused-relic-ideas-nov29), with the user's own effects.
    # Grimoire of Greed is DeathzTheAwesome's Discord idea, rewritten by the user; Saryuja Skull Dread art (user's pick).
    (
        "grimoire_of_greed",
        "Grimoire of Greed",
        "At the start of each Duel: Draw 6 cards, then discard 5 cards.",
        "Saryuja Skull Dread",
        ("eye", "cursed_mulligans_offer"),
    ),
    # Metal Coating's starting-hand Metalmorph kept (user, 2026-12-12), as Gadget Gadget keeps Gadget Stronghold's.
    (
        "machine_kings_coating",
        "Machine King's Coating",
        'Once per Duel, during either player\'s Standby Phase, if you have "Metalmorph" in your Deck: Add it to your hand. Machine monsters you control gain 600 ATK. Once per turn, during your End Phase: You can target 1 face-up Machine monster you control; Special Summon 1 "Clone Token" with the same original ATK/DEF as that monster. Each time a Machine monster you control destroys an opponent\'s monster by battle: Special Summon 1 monster that mentions "Metalmorph" from your hand or Deck, ignoring its Summoning conditions.',
        "Perfect Machine King",
        ("gear", "machine_duplication", "metal_coating"),
    ),
    (
        "living_monolith",
        "Living Monolith",
        "Rock monsters you control gain 600 ATK/DEF and can change their battle positions the turn they are Summoned or Set. Monsters you control gain this effect.\n● Twice per turn, during your Main Phase: You can change this card to face-down Defense Position.",
        "Megarock Dragon",
        ("stone", "restless_stone", "jar_of_echoes"),
    ),
    (
        "storm_conduit",
        "Storm Conduit",
        "Thunder monsters you control gain 600 ATK, plus 300 ATK for each other face-up Thunder monster on the field. Once per turn, when a Thunder monster you control leaves the field: Special Summon 1 Thunder monster from your Deck.",
        "Twin-Headed Thunder Dragon",
        ("storm_core", "overcharge"),
    ),
    (
        "eye_of_the_typhoon",
        "Eye of the Typhoon",
        "Once per turn, during your opponent's End Phase: You can target 1 Spell/Trap your opponent controls; destroy it, then look at all face-down monsters your opponent controls. They stay face-down, and their FLIP effects do not activate.",
        "Heavy Storm",
        ("mind_reader", "typhoon"),
    ),
    (
        "rallying_banner",
        "Rallying Banner",
        "Level 4 monsters you control gain 500 ATK/DEF. While your LP are lower than your opponent's, monsters you control gain 700 ATK.",
        "Banner of Courage",
        ("village_banner", "desperate", "twin_banner"),
    ),
    (
        "overkill_streak",
        "XxOverkillstreak420xX",
        "If you win the Duel, earn a random 20–100 additional coins for each 1000 damage the final blow dealt beyond your opponent's remaining LP.",
        "Goblin Thief",
        ("bounty_list", "overkill_bounty"),
    ),
    (
        "duelist_kingdom_rules",
        "Duelist Kingdom Rules",
        "Once per Duel, during either player's Standby Phase, if you have a Field Spell in your Deck: Add 1 of them to your hand at random. While you control a face-up Field Spell, monsters you control gain ATK/DEF equal to 30% of their original ATK/DEF. You can Normal Summon or Set Level 5 or higher monsters without Tributing.",
        "Wasteland",
        ("cursed_anime_rule_3", "terraforming_relic", "field_amplifier"),
    ),
    # Also keeps Ocean Relic's Umi cards weighted in the shop, unannounced (FUSED_STOCK in archetype_relics.py; user's ask).
    (
        "ocean_dominion",
        "Ocean Dominion",
        'Once per Duel, during either player\'s Standby Phase, if you have "Umi" or "A Legendary Ocean" in your Deck: Place 1 of them face-up in your Field Zone. Field Spells you control cannot be destroyed by card effects. Aqua, Fish, and Sea Serpent monsters you control gain 600 ATK.',
        "The Legendary Fisherman",
        ("shell", "ocean_relic"),
    ),
    (
        "labyrinth_bastion",
        "Labyrinth Bastion",
        "Defense Position monsters you control can attack, using their DEF for damage calculation. You can Normal Summon monsters in face-up Defense Position. Monsters you control gain 600 DEF. During your End Phase: Gain LP equal to half the battle damage you inflicted to your opponent this turn.",
        "Labyrinth Wall",
        ("cursed_shield_bash", "patient_guardian", "anime_rule"),
    ),
    (
        "vampires_feast",
        "Vampire's Feast",
        "Each time a monster you control destroys an opponent's monster by battle, gain LP equal to half the destroyed monster's original ATK. Each time you gain LP by an effect other than \"Vampire's Feast\", gain 200 additional LP.",
        "Vampire Genesis",
        ("healing_echo", "cursed_vampiric_contact", "scarab"),
    ),
    # Rex Raptor's rework (user, 2026-12-08): one fused relic for Dinosaurs and one for Reptiles. Recipes are secret.
    (
        "pack_of_tyrants",
        "Pack of Tyrants",
        "Dinosaur monsters you control gain 600 ATK. If a Dinosaur monster you control destroys an opponent's monster by battle: You can Special Summon 1 Level 4 or lower Dinosaur monster from your hand. Once per turn, if a Dinosaur monster you control destroys an opponent's monster by battle: It can make a second attack in a row.",
        "Dark Driceratops",
        ("fossil", "stampede"),
    ),
    (
        "perfect_adaptation",
        "Perfect Adaptation",
        "Reptile monsters you control gain 600 ATK, are also treated as every Type and Attribute, and gain this effect.\n● Once per turn: You can target 1 monster in either GY; the names, Levels, and original ATK/DEF of all Reptile monsters you control become the same as that monster's.",
        "Gogiga Gagagigo",
        ("mimicry", "cold_blood"),
    ),
]
# The user's picks of 2026-12-09 (Fiend, Warrior, Fairy, banish, FIRE, WATER, WIND, EARTH, Pyro): relics_dec9.py.
from relics_dec9 import FUSED as _DEC9_FUSED
from relics_dec9 import FUSED_KEYS as DEC9_KEYS

FUSED += _DEC9_FUSED
# The user's second batch of 2026-12-09 picks (Beasts, Fusion, Ritual, Level 7+, Lucky Loot, Agents): relics_dec9b.py.
from relics_dec9b import FUSED as _DEC9B_FUSED
from relics_dec9b import FUSED_KEYS as DEC9B_KEYS

FUSED += _DEC9B_FUSED
# The user's picks from the Dec 10 fused relic idea sheet (Doomsday Clock): relics_dec10.py.
from relics_dec10 import FUSED as _DEC10_FUSED
from relics_dec10 import FUSED_KEYS as DEC10_KEYS

FUSED += _DEC10_FUSED
# The user's Dec 13 fused relic (Grandmaster's Scroll): relics_dec13.py.
from relics_dec13 import FUSED as _DEC13_FUSED
from relics_dec13 import FUSED_KEYS as DEC13_KEYS

FUSED += _DEC13_FUSED
# The user's Dec 24 fused relic (Clown Party): relics_dec24.py.
from relics_dec24 import FUSED as _DEC24_FUSED
from relics_dec24 import FUSED_KEYS as DEC24_KEYS

FUSED += _DEC24_FUSED
# The second set of Dec 24 fused relics (The Weak United, Super Metamorphosis): relics_dec24b.py.
from relics_dec24b import FUSED as _DEC24B_FUSED
from relics_dec24b import FUSED_KEYS as DEC24B_KEYS

FUSED += _DEC24B_FUSED
RECIPES = {key: pieces for key, _, _, _, pieces in FUSED}
KEYS = frozenset(RECIPES)
# Sets that fuse once this many of their pieces are owned (2026-11-04: any 3 of the 6 Surgery relics), instead of all of them.
NEEDED = {"attribute_mutation": 3, "unstable_dna": 3}
# Pieces a set always needs; the rest of NEEDED comes from its other pieces (Unstable DNA: both of these + 1 Surgery).
# Only those pieces are used up, so spare Surgeries still count towards Attribute Mutation.
REQUIRED = {"unstable_dna": ("dna_rewrite", "kindred_bond")}
# Unstable DNA takes its Surgery before Attribute Mutation would take them all.
ORDER = sorted(RECIPES, key=lambda k: k != "unstable_dna")
# Jar of Greed keeps its jars' shop and encounter effects; every other fused relic replaces its pieces.
INCLUDES = {
    "jar_of_greed": ("dice_jar", "cyber_jar", "morphing_jar_2"),
    "grand_bazaar": ("booster_shelf",),
}
# Fused relics whose rules live with the base effect they share (passives.py or the shop/coin code).
SHARED_EFFECT = {
    "gold_sarcophagus": ("discount", 50),
    "sacred_phoenix": ("phoenix", 1000),
}
SHEEP_TOKEN = 73915052  # Scapegoat's "Sheep Token"
MOTH_TOKEN = 190000057  # data/custom-tokens.json (Insect Swarm)
DANDELION_TOKEN = 190000058  # data/custom-tokens.json (Eternal Garden)

NEW_KEYS = (
    frozenset(
        {
            "spell_counter_engine",
            "level_up_chain",
            "terrorking_magnus",
            "spirit_sanctuary",
            "living_traps",
            "scorched_hourglass",
            "guardians_armory",
            "unstable_dna",
            "genetic_override",
            "chimera_sphinx",
            "insect_swarm",
            "final_message",
            "eternal_garden",
            "sun_gods_ascension",
            "solar_covenant",
            "grimoire_of_greed",
            "machine_kings_coating",
            "living_monolith",
            "storm_conduit",
            "eye_of_the_typhoon",
            "rallying_banner",
            "overkill_streak",
            "duelist_kingdom_rules",
            "ocean_dominion",
            "labyrinth_bastion",
            "vampires_feast",
            "pack_of_tyrants",
            "perfect_adaptation",
        }
    )
    | DEC9_KEYS
    | DEC9B_KEYS
    | DEC10_KEYS
    | DEC13_KEYS
)
from approved_relic_effects import (
    CLONE_TOKEN,
)  # Machine Duplication's Machine Clone Token (data/custom-tokens.json, user Dec 12)

UMI, LEGENDARY_OCEAN = 22702055, 295517  # card ids of "Umi" and "A Legendary Ocean"
NECROVALLEY = 47355498  # Necrovalley Throne's starting card (campaign_expansion adds one to the Deck when it has none)
# Fusion Gate (user, 2026-12-13): "any monster can be used as fusion material for any fusion summon". Every Fusion procedure
# (proc_fusion.lua: Mix and MixRep, which Polymerization, Contact Fusions and the old aux.AddFusionProc* calls all use)
# hands its material tests to these shared helpers at call time, so wrapping them reaches every Fusion Monster already in
# the Duel. A wrapped test passes any monster when the Fusion Monster is the relic owner's; the number of materials, "can
# be used as Fusion Material" rules and Summoning conditions are untouched. Wrappers are cached, so the deep material
# searches do not build new functions.
ANY_FUSION_MATERIAL = """do local wrapped,made=setmetatable({},{__mode='k'}),setmetatable({},{__mode='k'})
local function any(f) if type(f)~='function' or made[f] then return f end local g=wrapped[f]
 if not g then g=function(c,fc,...) if fc and fc:GetOwner()==0 and c:IsMonster() then return true end return f(c,fc,...) end wrapped[f]=g made[g]=true end return g end
for name,first in pairs({ConditionFilterMix=9,CheckMixGoal=9,SelectMix=12,CheckMixRepGoal=10,SelectMixRep=12}) do local old=Fusion[name]
 if old then Fusion[name]=function(...) local a=table.pack(...) for i=first,a.n do a[i]=any(a[i]) end return old(table.unpack(a,1,a.n)) end end end end"""


def have(artifacts, key: str):
    """Owned, or used up in a fused relic the run owns (Genetic Override holds Attribute Mutation and Unstable DNA)."""
    return key in artifacts or any(
        key in pieces and have(artifacts, fused) for fused, pieces in RECIPES.items()
    )


def install(artifact, new: bool = False) -> None:
    """Registers the fused relics with content.py's relic builder `artifact`: price = what the needed pieces cost together,
    tag = the first piece's tag that is not 'economy'. content.py calls it twice: new=False for the older sets once every
    piece exists, new=True for NEW_KEYS after the later relics."""
    from content import ART_INFO, ARTIFACTS

    for key, name, text, art, pieces in FUSED:
        if (key in NEW_KEYS) != new:
            continue
        effect, amount = SHARED_EFFECT.get(key, ("fused_" + key, 0))
        tag = next(
            (
                ART_INFO[piece]["tag"]
                for piece in pieces
                if ART_INFO[piece]["tag"] != "economy"
            ),
            "economy",
        )
        need = REQUIRED.get(key, ())
        price = [ARTIFACTS[piece][1] for piece in need] + sorted(
            ARTIFACTS[piece][1] for piece in pieces if piece not in need
        )[: NEEDED.get(key, len(pieces)) - len(need)]
        artifact(key, name, sum(price), text, art, effect, amount, tag)


def includes(run: Run, key: str):
    """Whether a fused relic the run owns carries this piece's own effect (Jar of Greed's jars)."""
    owned = run.get("artifacts", []) + [run.get("mirror_copy")]
    return any(fused in owned and key in pieces for fused, pieces in INCLUDES.items())


def absorbed(run: Run, key: str):
    """A piece whose every set this run already fused: it is not offered again."""
    owned = run.get("artifacts", [])
    sets = [fused for fused, pieces in RECIPES.items() if key in pieces]
    # A set with fixed pieces (Unstable DNA) only keeps its optional pieces wanted once all its fixed pieces are owned.
    closed = lambda fused: (
        have(owned, fused)
        or (
            fused in REQUIRED
            and key not in REQUIRED[fused]
            and not all(piece in owned for piece in REQUIRED[fused])
        )
    )
    return bool(sets) and all(closed(fused) for fused in sets)


def fuse(run: Run):
    """Fuse every complete set in the run's relics. Returns the fusions made, also queued for the shop animation."""
    made = []
    for key in ORDER:
        pieces = RECIPES[key]
        artifacts = run.get("artifacts", [])
        owned = [piece for piece in pieces if piece in artifacts]
        if key in REQUIRED:
            need = REQUIRED[key]
            if have(artifacts, key) or not all(piece in artifacts for piece in need):
                continue
            owned = (
                list(need)
                + [piece for piece in owned if piece not in need][
                    : NEEDED[key] - len(need)
                ]
            )
        if have(artifacts, key):
            if key not in NEEDED:
                continue
            # A Surgery that arrives after its set fused (Blank Relic) joins the fused relic quietly.
            for piece in owned:
                artifacts.remove(piece)
            continue
        if len(owned) < NEEDED.get(key, len(pieces)):
            continue
        for piece in owned:
            artifacts.remove(piece)
            if piece in run.get("cursed_artifacts", []):
                run["cursed_artifacts"].remove(piece)
        artifacts.append(key)
        for piece in owned:
            if piece in ("weighted_coins", "weighted_dice"):
                import choice_relics

                choice_relics.clear_weight(run, piece)
            if run.get("mirror_copy") == piece:
                run.pop("mirror_copy", None)
        made.append(dict(relic=key, pieces=owned))
    # A Tag seat copies the shared 'fusion_events' back, which is None until a fusion happened, so setdefault returned None
    # and buying the second piece (Harpies of a Feather -> Harpie Lady Sisters' Nest) failed with "'NoneType' object has
    # no attribute 'extend'" (Discord, Pakei, 2026-11-30).
    if made:
        run["fusion_events"] = list(run.get("fusion_events") or []) + made
        run["sleeve_relic_fusions"] = int(
            run.get("sleeve_relic_fusions", 0) or 0
        ) + len(made)
    # The relic window shows a fused relic's pieces only once the profile knows it; that used to wait for the end of the
    # next Duel (update_profile), so a new fusion read "???" until then (Discord, 2026-11-16). Solo runs record it now.
    if (
        made
        and run.get("history_mode") != "tag"
        and not __import__("mod_modes").no_progress(run)
    ):  # Easy runs discover nothing (easy_mode, 2026-11-24), nor mod modes without unlocks
        try:
            import storage

            profile = storage.profile()
            known = set(profile.get("fused_relics", []))
            new = {fusion["relic"] for fusion in made} - known
            if new:
                profile["fused_relics"] = sorted(known | new)  # type: ignore[type-var]
                storage.write(storage.ROOT / "profile.json", profile)
        except Exception:
            pass
    return made


def greed_free_relic(run: Run, rng: Rng) -> None:
    """Jar of Greed: one relic in each shop visit costs 0, until it is bought; rerolls move it to the new stock."""
    if not ar.has(run, "jar_of_greed") or run.get("stage") != "shop":
        return
    if run.get("greed_relic_taken") == ar.encounter_key(run):
        return
    # Not the relic being bought: it is already owned, or fused away, before the shop marks it sold.
    stock = [
        item
        for item in run.get("shop", [])
        if item["kind"] == "artifact"
        and not item["sold"]
        and (
            item["id"] not in run.get("artifacts", []) or item["id"] == "golden_sleeve"
        )
        and not absorbed(run, item["id"])
    ]
    if not stock or any(item.get("greed") for item in stock):
        return
    item = rng.choice(stock)
    item["price"] = 0
    item["greed"] = True


_UNSTABLE_RACES = None


ALL_RACES_MASK = 0xFFFFFFFF  # every Type bit, when no Type could be read
FUSED_KIND_PREFIX_LENGTH = 6  # len('fused_'), the start of a fused relic's effect kind


def unstable_races():
    """Unstable DNA's Type choices as a race mask: every Type a monster in the game has (feedback_update.RACE_VALUES)."""
    global _UNSTABLE_RACES
    if _UNSTABLE_RACES is None:
        import campaign as g
        from feedback_update import RACE_VALUES

        races = {card["race"] for card in g.BY_ID.values() if card["data"]["type"] & 1}
        _UNSTABLE_RACES = (
            sum(
                race_value
                for race_name, race_value in RACE_VALUES.items()
                if race_name in races
            )
            or ALL_RACES_MASK
        )
    return hex(_UNSTABLE_RACES)


def effect(kind: str):
    """Lua for a fused relic's effect kind 'fused_<key>'; None for any other kind."""
    if not kind.startswith("fused_"):
        return None
    from approved_relic_effects import STRONGHOLD, event, phase, player_rule, stat

    key = kind[FUSED_KIND_PREFIX_LENGTH:]
    both = lambda v, t="true": (
        stat("EFFECT_UPDATE_ATTACK", v, t) + "\n" + stat("EFFECT_UPDATE_DEFENSE", v, t)
    )
    if key == "chaos_orb":
        return both(
            400, "c:IsAttribute(ATTRIBUTE_LIGHT|ATTRIBUTE_DARK)"
        )  # Discord Dec 19 #2: ATK/DEF
    if key == "four_elements":
        return both("""function(e,c) local seen,n=0,0
 for m in Duel.GetMatchingGroup(Card.IsFaceup,0,LOCATION_MZONE,0,nil):Iter() do seen=seen|m:GetAttribute() end
 while seen>0 do n=n+(seen&1) seen=seen>>1 end return 200*n end""")
    if key == "harpie_nest":
        return (
            stat("EFFECT_UPDATE_ATTACK", 800, "c:IsSetCard(0x64)")
            + """
do -- Buffed (user, 2026-12-01), then battle only (user, 2026-12-23): once per turn every Harpie about to be destroyed together by battle survives.
local function harpie(c) return c:IsControler(0) and c:IsLocation(LOCATION_MZONE) and c:IsFaceup() and c:IsSetCard(0x64) and c:IsReason(REASON_BATTLE) and not c:IsReason(REASON_REPLACE) end
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EFFECT_DESTROY_REPLACE)
e:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk) if chk==0 then return Duel.GetFlagEffect(0,7101201)==0 and eg:IsExists(harpie,1,nil) end
 Duel.RegisterFlagEffect(0,7101201,RESET_PHASE|PHASE_END,0,1) return true end)
e:SetValue(function(e,c) return harpie(c) end) Duel.RegisterEffect(e,0) end"""
            + _harpie_call_and_dragon()
        )
    if key == "union_buster":
        # Equipped monsters count by printed type. The equip follows the Union's own rules: its listed names
        # (Card.ListsCode), one Union per monster (aux.CheckUnionEquip), then union status so it can unequip later.
        # Equipped face-up: a card from the Deck is face-down, and Duel.Equip(...,false) would keep it so, with no equip effects.
        union = "function(c,tc) return c:IsType(TYPE_UNION) and c:ListsCode(tc:GetCode()) and not c:IsForbidden() and aux.CheckUnionEquip(c,tc) end"
        return (
            stat(
                "EFFECT_UPDATE_ATTACK",
                "function(e,c) return 400*c:GetEquipGroup():FilterCount(function(x) return x:GetOriginalType()&TYPE_MONSTER~=0 end,nil) end",
            )
            + f"""
do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_SUMMON_SUCCESS)
e:SetCondition(function(e,tp,eg) local tc=eg:GetFirst() return tc and tc:IsControler(0) and tc:IsFaceup() and Duel.GetLocationCount(0,LOCATION_SZONE)>0 and Duel.IsExistingMatchingCard({union},0,LOCATION_HAND|LOCATION_DECK,0,1,nil,tc) end)
e:SetOperation(function(e,tp,eg) local tc=eg:GetFirst() if not tc:IsLocation(LOCATION_MZONE) or tc:IsFacedown() or Duel.GetLocationCount(0,LOCATION_SZONE)<=0 then return end
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_EQUIP) local uc=Duel.SelectMatchingCard(0,{union},0,LOCATION_HAND|LOCATION_DECK,0,1,1,nil,tc):GetFirst()
 if not uc then return end local fromDeck=uc:IsLocation(LOCATION_DECK)
 if Duel.Equip(0,uc,tc,true) then aux.SetUnionState(uc) end if fromDeck then Duel.ShuffleDeck(0) end end)
Duel.RegisterEffect(e,0) end"""
        )
    if key == "zaloog_hideout":
        return (
            stat("EFFECT_UPDATE_ATTACK", 800, "c:IsSetCard(0x1a) or c:IsCode(76922029)")
            + "\n"
            + stat("EFFECT_DIRECT_ATTACK", 1, "c:IsSetCard(0x1a) or c:IsCode(76922029)")
        )
    if key == "amazoness_village":
        return (
            stat("EFFECT_UPDATE_ATTACK", 800, "c:IsSetCard(0x4)")
            + "\n"
            + stat("EFFECT_PIERCE", 1, "c:IsSetCard(0x4)")
        )
    # Necrovalley from the Deck once per Duel, during either player's Standby Phase; the fusion adds 1 to the card pool
    # (user, 2026-12-21; campaign_expansion.relic_pool_cards).
    if key == "necrovalley_throne":
        from approved_relic_effects import standby_hand

        return (
            both(800, "c:IsSetCard(0x2e)")
            + """
"""
            + standby_hand(f"c:IsCode({NECROVALLEY})", 1, "necrovalley")
            + """
do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e:SetTargetRange(LOCATION_SZONE,0)
e:SetTarget(function(e,c) return c:IsFaceup() and c:IsType(TYPE_FIELD) end) e:SetValue(1) Duel.RegisterEffect(e,0) end"""
        )
    if key == "fusion_gate":
        # A proper Fusion Summon, so the monster can be revived later. It keeps summoning conditions (Discord 2026-12-06, Syn;
        # the user: "fair point will fix", not "ignoring its summoning conditions"): XYZ-Dragon Cannon and other monsters
        # that can only be Special Summoned from the Fusion Deck by their own procedure are not offered.
        summonable = "function(c,e) return c:IsType(TYPE_FUSION) and c:IsCanBeSpecialSummoned(e,SUMMON_TYPE_FUSION,0,false,false) end"
        gate = phase(
            "STANDBY",
            f"--[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local c=Duel.SelectMatchingCard(0,{summonable},0,LOCATION_EXTRA,0,1,1,nil,e):GetFirst() if c and Duel.SpecialSummon(c,SUMMON_TYPE_FUSION,0,0,false,false,POS_FACEUP)>0 then c:CompleteProcedure() end",
            f"Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({summonable},0,LOCATION_EXTRA,0,1,nil,e)",
        )
        return "\n".join(
            (
                stat("EFFECT_UPDATE_ATTACK", 500, "c:IsType(TYPE_FUSION)"),
                ANY_FUSION_MATERIAL,
                gate,
            )
        )
    if key == "jar_of_greed":
        return (
            "do local used=false "
            + phase("STANDBY", "used=true Duel.Draw(0,1,REASON_EFFECT)", "not used")
            + " end"
        )
    if key == "second_coin_toss":
        # Registered before rogue-rng.lua installs its own choose effects, so the core asks this one first.
        # Every toss and roll of yours is chosen (user, 2026-11-05; it was only the first of each per turn).
        # Dec 23b (user, flag b12ec196): each coin is called on its own only where the number of Heads changes the effect
        # (Gambler of Legend, Gatling Dragon); one call sets every coin elsewhere ("both Heads", "2 or more Heads"). The tossing
        # effect is the reason effect, or the chain link's when Second Coin Toss re-tosses. No dice effect needs it (Fire
        # Darts' best is all 6, Roulette Barrel uses one die).
        return """do
local each={[2196767]=true,[87751584]=true}
local function counts(x) local c=x and x:GetHandler() return c and each[c:GetCode()] end
local coin=Effect.GlobalEffect() coin:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) coin:SetCode(EFFECT_TOSS_COIN_CHOOSE)
coin:SetCondition(function(e,tp,eg,ep,ev) return ep==0 end)
coin:SetOperation(function(e,tp,eg,ep,ev,re) --[[relic-ask]] local n,r=ev&0xffff,{}
 if n>1 and (counts(re) or Duel.GetCurrentChain()>0 and counts(Duel.GetChainInfo(0,CHAININFO_TRIGGERING_EFFECT))) then
  for i=1,n do local face=Duel.AnnounceCoin(0) r[i]=face end
 else local face=Duel.AnnounceCoin(0) for i=1,n do r[i]=face end end
 Duel.SetCoinResult(table.unpack(r)) end)
Duel.RegisterEffect(coin,0)
local dice=Effect.GlobalEffect() dice:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) dice:SetCode(EFFECT_TOSS_DICE_CHOOSE)
dice:SetCondition(function(e,tp,eg,ep,ev) return ep==0 end)
dice:SetOperation(function(e,tp,eg,ep,ev) --[[relic-ask]] local n=Duel.AnnounceNumber(0,1,2,3,4,5,6) local r={}
 for i=1,ev&0xffff do r[i]=n end for i=1,ev>>16 do r[#r+1]=Duel.GetRandomNumber(1,6) end Duel.SetDiceResult(table.unpack(r)) end)
Duel.RegisterEffect(dice,0) end"""
    # The copied stats are the relic's, not the token's own effects: Iron Silence negated them (flag f6bdd8f9, 2026-11-25),
    # so they cannot be disabled (the Moth and Machine Duplication tokens too).
    if key == "scapegoat_pasture":
        mine = "function(c) return c:IsFaceup() and c:IsType(TYPE_TOKEN) end"
        return (
            phase(
                "STANDBY",
                f"Duel.SpecialSummon(Duel.CreateToken(0,{SHEEP_TOKEN}),0,0,0,false,false,POS_FACEUP_DEFENSE)",
                "true",
            ).replace(
                "Duel.GetTurnPlayer()==0 and (true)",
                "Duel.GetTurnPlayer()==1 and Duel.GetLocationCount(0,LOCATION_MZONE)>0",
            )
            + "\n"
            + phase(
                "STANDBY",
                f"""--[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_FACEUP) local tc=Duel.SelectMatchingCard(0,Card.IsFaceup,0,LOCATION_MZONE,LOCATION_MZONE,1,1,nil):GetFirst()
 if not tc then return end
 local race,level,attribute,code,atk,def=tc:GetRace(),tc:GetLevel(),tc:GetAttribute(),tc:GetCode(),tc:GetBaseAttack(),tc:GetBaseDefense()
 for token in Duel.GetMatchingGroup({mine},0,LOCATION_MZONE,0,nil):Iter() do
  for _,row in ipairs({{{{EFFECT_CHANGE_RACE,race}},{{EFFECT_CHANGE_LEVEL,level}},{{EFFECT_CHANGE_ATTRIBUTE,attribute}},{{EFFECT_CHANGE_CODE,code}},{{EFFECT_SET_BASE_ATTACK,atk}},{{EFFECT_SET_BASE_DEFENSE,def}}}}) do
   local x=Effect.CreateEffect(token) x:SetType(EFFECT_TYPE_SINGLE) x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) x:SetCode(row[1]) x:SetValue(row[2]) x:SetReset(RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END) token:RegisterEffect(x)
  end
 end""",
                f"Duel.IsExistingMatchingCard({mine},0,LOCATION_MZONE,0,1,nil)",
            )
        )
    if key == "unstable_dna":
        # Asked at the first Draw Phase of the Duel (whoever goes first), then every monster of both players, in every location,
        # becomes that Type and Attribute. The Types offered are those of the game's monsters, as for DNA Rewrite.
        return f"""do local race,attr=0,0
 local function chosen(c) return race~=0 and c:IsFaceup() and c:IsRace(race) and c:IsAttribute(attr) end
 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW)
 e:SetCondition(function() return race==0 end)
 e:SetOperation(function(e) e:Reset()
  --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_RACE) race=Duel.AnnounceRace(0,1,{unstable_races()})
  --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATTRIBUTE) attr=Duel.AnnounceAttribute(0,1,ATTRIBUTE_ALL&~ATTRIBUTE_DIVINE)
  for _,row in ipairs({{{{EFFECT_CHANGE_RACE,race}},{{EFFECT_CHANGE_ATTRIBUTE,attr}}}}) do
   local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD) x:SetCode(row[1]) x:SetTargetRange(LOCATION_ALL,LOCATION_ALL)
   x:SetTarget(function(e,c) return c:IsMonster() end) x:SetValue(row[2]) Duel.RegisterEffect(x,0) end end)
 Duel.RegisterEffect(e,0)
 local atk=Effect.GlobalEffect() atk:SetType(EFFECT_TYPE_FIELD) atk:SetCode(EFFECT_UPDATE_ATTACK) atk:SetTargetRange(LOCATION_MZONE,0)
 atk:SetTarget(function(e,c) return c:IsFaceup() end)
 atk:SetValue(function(e,c) return 100*Duel.GetMatchingGroupCount(chosen,0,LOCATION_MZONE,LOCATION_MZONE,nil) end) Duel.RegisterEffect(atk,0) end"""
    if key == "genetic_override":
        # Yours gain every Type and Attribute wherever they are; the opponent's become the pick, asked like Unstable DNA's at the
        # first Draw Phase. The ATK counts every monster in both Monster Zones, face-down ones too (the user's text).
        return f"""do local mine=LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE
 for _,row in ipairs({{{{EFFECT_ADD_RACE,RACE_ALL}},{{EFFECT_ADD_ATTRIBUTE,ATTRIBUTE_ALL}}}}) do
  local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD) x:SetCode(row[1]) x:SetTargetRange(mine,0)
  x:SetTarget(function(e,c) return c:IsMonster() end) x:SetValue(row[2]) Duel.RegisterEffect(x,0) end
 local asked=false
 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW)
 e:SetCondition(function() return not asked end)
 e:SetOperation(function(e) asked=true e:Reset()
  --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_RACE) local race=Duel.AnnounceRace(0,1,{unstable_races()})
  -- DIVINE is offered too (Discord Dec 11, Qetali; user: "will add to the list of options"): a pick that makes the
  -- opponent's monsters a target for no Attribute card.
  --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATTRIBUTE) local attr=Duel.AnnounceAttribute(0,1,ATTRIBUTE_ALL)
  for _,row in ipairs({{{{EFFECT_CHANGE_RACE,race}},{{EFFECT_CHANGE_ATTRIBUTE,attr}}}}) do
   local x=Effect.GlobalEffect() x:SetType(EFFECT_TYPE_FIELD) x:SetCode(row[1]) x:SetTargetRange(0,LOCATION_ALL)
   x:SetTarget(function(e,c) return c:IsMonster() end) x:SetValue(row[2]) Duel.RegisterEffect(x,0) end end)
 Duel.RegisterEffect(e,0) end
""" + stat(
            "EFFECT_UPDATE_ATTACK",
            "function() return 300*Duel.GetFieldGroupCount(0,LOCATION_MZONE,LOCATION_MZONE) end",
        )
    if key == "attribute_mutation":
        return """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_ADD_ATTRIBUTE)
e:SetTargetRange(LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsMonster() end) e:SetValue(ATTRIBUTE_ALL) Duel.RegisterEffect(e,0) end"""
    if key in ("bottomless_purse", "grand_bazaar", "overkill_streak"):
        return ""  # shop and coin rules only (campaign_expansion, approved_relics.price/rewards)
    if key in ("pack_of_tyrants", "perfect_adaptation"):
        return dec8(key)
    if key in DEC9_KEYS:
        from relics_dec9 import fused

        return fused(key)
    if key in DEC9B_KEYS:
        from relics_dec9b import fused

        return fused(key)
    if key in DEC13_KEYS:
        from relics_dec13 import fused

        return fused(key)
    if key in DEC24_KEYS:
        from relics_dec24 import fused

        return fused(key)
    if key in DEC24B_KEYS:
        from relics_dec24b import fused

        return fused(key)
    if key in DEC10_KEYS:
        from relics_dec10 import fused

        return fused(key)
    fused = nov29(key)
    if fused is not None:
        return fused
    if key == "gaia_plate":
        return (
            stat("EFFECT_UPDATE_DEFENSE", 1500)
            + """
do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_COUNT) e:SetTargetRange(LOCATION_MZONE,0)
e:SetTarget(function(e,c) return c:IsDefensePos() end) e:SetCountLimit(1) e:SetValue(function(e,re,r) return (r&REASON_BATTLE)~=0 end) Duel.RegisterEffect(e,0) end"""
        )
    if key == "masterwork_blade":
        return stat("EFFECT_UPDATE_ATTACK", 800)
    # Hand limits are rewritten by passives.py from approved_relic_effects.relic_hand_limit (8 and 4 are the markers).
    if key == "endless_archive":
        return (
            player_rule("EFFECT_DRAW_COUNT", 2)
            + "\n"
            + player_rule("EFFECT_HAND_LIMIT", 8)
        )
    if key == "giant_killers_cradle":
        return (
            stat("EFFECT_UPDATE_ATTACK", 1000, "c:IsLevelBelow(3)")
            + "\n"
            + stat(
                "EFFECT_INDESTRUCTABLE_BATTLE",
                "function(e,c) return c:IsLevelAbove(5) end",
                "c:IsLevelBelow(3)",
            )
        )
    if key == "toon_kingdom":
        from artifact_effects import effect as base

        keep = """do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e:SetTargetRange(LOCATION_SZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() and c:IsCode(15259703) end) e:SetValue(1) Duel.RegisterEffect(e,0) end"""
        # Toons lock themselves with an EFFECT_CANNOT_ATTACK of their own when Summoned (until the End Phase): mark ours as
        # they are Summoned, and lift that self-imposed lock at the start of the Battle Phase (user, 2026-11-23).
        fresh = """do local function toon(c) return c:IsFaceup() and c:IsType(TYPE_TOON) and c:IsControler(0) end
 for _,code in ipairs({EVENT_SUMMON_SUCCESS,EVENT_SPSUMMON_SUCCESS,EVENT_FLIP_SUMMON_SUCCESS}) do local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(code)
  s:SetOperation(function(e,tp,eg) for c in eg:Filter(toon,nil):Iter() do c:RegisterFlagEffect(15259704,RESET_EVENT|RESETS_STANDARD|RESET_PHASE|PHASE_END,0,1) end end) Duel.RegisterEffect(s,0) end
 local function free() for c in Duel.GetMatchingGroup(function(c) return toon(c) and c:GetFlagEffect(15259704)>0 end,0,LOCATION_MZONE,0,nil):Iter() do
  for _,ce in ipairs({c:GetCardEffect(EFFECT_CANNOT_ATTACK)}) do if ce:GetOwner()==c then ce:Reset() end end end end
 local b=Effect.GlobalEffect() b:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) b:SetCode(EVENT_PHASE_START|PHASE_BATTLE_START) b:SetCondition(function() return Duel.GetTurnPlayer()==0 end) b:SetOperation(free) Duel.RegisterEffect(b,0)
end"""
        return "\n".join(
            (
                base("starting_toon_world", 0, ""),
                keep,
                stat("EFFECT_UPDATE_ATTACK", 500, "c:IsType(TYPE_TOON)"),
                fresh,
            )
        )
    if key == "final_message":
        # Reworked (dev on Discord, 2026-11-28): Destiny Board goes from the Deck to the hand instead of the field, and the
        # pieces only cannot be targeted, so Heavy Storm and Harpie's Feather Duster destroy them again. No Dark Sanctuary.
        # Once per Duel, during either player's Standby Phase, with one in the Deck (user, 2026-12-21).
        from approved_relic_effects import standby_hand
        from artifact_effects import effect as base

        search = standby_hand("c:IsCode(94212438)")
        return chr(10).join((search, base("destiny_untargetable", 0, "")))
    if key == "chimera_sphinx":
        # Pyramid of Lightning's Pyramid, kept from every card effect (yours too; bouncing or banishing it still works); Shadow of
        # Anubis' Level 4 without its condition; and on a Normal or Tribute Summon of a "Sphinx", 1 Sphinx monster (or Exxod) from
        # the Deck ignoring its Summoning conditions, as the Toon Kingdom keep and Gadget Gadget's Summon do.
        from artifact_effects import (
            PYRAMID_OF_LIGHT,
            SET_SPHINX,
            SPHINX_MONSTER_MENTIONS,
        )
        from artifact_effects import effect as base

        keep = f"""do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e:SetTargetRange(LOCATION_SZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() and c:IsCode({PYRAMID_OF_LIGHT}) end) e:SetValue(1) Duel.RegisterEffect(e,0) end"""
        summonable = f"function(c,e) return c:IsMonster() and (c:IsSetCard({SET_SPHINX}) or c:IsCode({SPHINX_MONSTER_MENTIONS})) and c:IsCanBeSpecialSummoned(e,0,0,true,false) end"
        summon = event(
            "EVENT_SUMMON_SUCCESS",
            f"""--[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local g=Duel.SelectMatchingCard(0,{summonable},0,LOCATION_DECK,0,1,1,nil,e)
if #g>0 then Duel.SpecialSummon(g,0,0,0,true,false,POS_FACEUP) end""",
            f"eg:IsExists(function(c) return c:IsControler(0) and c:IsFaceup() and c:IsSetCard({SET_SPHINX}) end,1,nil) and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({summonable},0,LOCATION_DECK,0,1,nil,e)",
        )
        return "\n".join(
            (
                base("starting_pyramid", 0, ""),
                keep,
                summon,
                base("sphinx_hand_level", 1, ""),
            )
        )
    if key == "titans_covenant":
        from artifact_effects import effect as base

        return (
            stat("EFFECT_UPDATE_ATTACK", 1200, "c:IsLevelAbove(5)")
            + "\n"
            + base("tribute_free", 0, "")
        )
    if key == "commoners_crown":
        return (
            both(1000, "c:IsType(TYPE_NORMAL)")
            + "\n"
            + stat(
                "EFFECT_INDESTRUCTABLE_EFFECT",
                "function(e,re,rp) return rp==1 end",
                "c:IsType(TYPE_NORMAL)",
            )
        )
    if key == "undying_legion":
        # Restless Dead's Standby revive kept, without its empty-field condition and in Attack Position (Uby on Discord: fusing
        # lost the revive; user, 2026-11-20).
        fallen = "function(c) return c:IsPreviousControler(0) and c:IsLocation(LOCATION_GRAVE) and c:IsRace(RACE_ZOMBIE) end"
        # "All LP you gain are halved": one handler for every copy (Copycat Mirror, Magic Mirror), halving once per copy, so 2 copies
        # keep 1/4 like heal_scale between duels. Each copy used to take half of the whole gain, and 2 copies took all of it
        # (real birb, Discord 2026-12-20). passives.script writes the count over UNDYING_LEGION_HALVINGS (0 for later copies).
        # Gains from Duel.Recover (card and relic effects) are halved before they happen: taking the half back afterwards showed
        # +1000 then -500 and that LP loss paid No Pain No Gain (WhiteTetsu, Discord 2026-12-22). Other gains (the core's own)
        # are still taken back by the EVENT_RECOVER handler; `skip` stops it halving a gain twice.
        return (
            stat("EFFECT_UPDATE_ATTACK", 1200, "c:IsRace(RACE_ZOMBIE)")
            + f"""
do local fallen,turn=nil,-1 local halvings=UNDYING_LEGION_HALVINGS or 1
local d=Effect.GlobalEffect() d:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) d:SetCode(EVENT_BATTLE_DESTROYED)
d:SetCondition(function(e,tp,eg) return turn~=Duel.GetTurnCount() and eg:IsExists({fallen},1,nil) end)
d:SetOperation(function(e,tp,eg) turn=Duel.GetTurnCount() fallen=eg:Filter({fallen},nil):GetFirst() end) Duel.RegisterEffect(d,0)
local sb=Effect.GlobalEffect() sb:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) sb:SetCode(EVENT_PHASE_START|PHASE_STANDBY) sb:SetCountLimit(1)
sb:SetCondition(function() return Duel.GetTurnPlayer()==0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 end)
sb:SetOperation(function(e) local g=Duel.GetMatchingGroup(function(c) return c:IsRace(RACE_ZOMBIE) and c:IsCanBeSpecialSummoned(e,0,0,false,false,POS_FACEUP_ATTACK) end,0,LOCATION_GRAVE,0,nil) if #g>0 then Duel.SpecialSummon(g:RandomSelect(0,1),0,0,0,false,false,POS_FACEUP_ATTACK) end end) Duel.RegisterEffect(sb,0)
local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE|PHASE_BATTLE)
s:SetCondition(function() return fallen~=nil end)
s:SetOperation(function(e) local c=fallen fallen=nil if c:IsLocation(LOCATION_GRAVE) and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and c:IsCanBeSpecialSummoned(e,0,0,false,false) then Duel.SpecialSummon(c,0,0,0,false,false,POS_FACEUP) end end) Duel.RegisterEffect(s,0)
local D=(_G and _G.Duel) or Duel local recover,skip=D.Recover,0
if halvings>0 then D.Recover=function(p,val,...) if p~=0 or not val or val<=1 then return recover(p,val,...) end local v=math.floor(val*0.5^halvings) if v<=0 then return 0 end local before=D.GetLP(0) skip=skip+1 local n=recover(p,v,...) if D.GetLP(0)<=before and skip>0 then skip=skip-1 end return n end end
local h=Effect.GlobalEffect() h:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) h:SetCode(EVENT_RECOVER)
h:SetCondition(function(e,tp,eg,ep,ev) if ep==0 and skip>0 then skip=skip-1 return false end return ep==0 and ev>1 and halvings>0 end)
h:SetOperation(function(e,tp,eg,ep,ev) Duel.SetLP(0,Duel.GetLP(0)-math.floor(ev*(1-0.5^halvings))) end) Duel.RegisterEffect(h,0) end"""
        )
    if key == "grand_ritual_altar":
        # Shares Ritual Scar's run-long count (RITUAL_SCAR_COUNT from passives.py, carried over by its 1900000051 hints).
        return (
            "do local n=RITUAL_SCAR_COUNT "
            + stat("EFFECT_UPDATE_ATTACK", "function() return 200*n end")
            + " "
            + event(
                "EVENT_SPSUMMON_SUCCESS",
                "local g=eg:Filter(function(c) return c:IsControler(0) and c:IsSummonType(SUMMON_TYPE_RITUAL) end,nil) n=n+#g for c in g:Iter() do Duel.Hint(HINT_MESSAGE,c:GetControler(),1900000051) end if #g>0 then Duel.Draw(0,1,REASON_EFFECT) end",
            )
            + " end"
        )
    if key == "tyrants_throne":
        alone = "Duel.GetFieldGroupCount(0,LOCATION_MZONE,0)==1"
        return (
            stat("EFFECT_UPDATE_ATTACK", 1200, alone)
            + "\n"
            + stat("EFFECT_EXTRA_ATTACK", 1, alone)
            + "\n"
            + stat(
                "EFFECT_IMMUNE_EFFECT",
                "function(e,te) return te:IsActiveType(TYPE_SPELL) and te:GetOwnerPlayer()==1 end",
                alone,
            )
        )
    if key == "mass_grave":
        return (
            both(
                "function() return math.min(1500,100*Duel.GetMatchingGroupCount(Card.IsMonster,0,LOCATION_GRAVE,0,nil)) end"
            )
            + "\n"
            + player_rule("EFFECT_HAND_LIMIT", 4)
        )
    if key == "invincible":
        return """do local function spelltrap(e,re,rp) return rp==1 and re~=nil and re:IsActiveType(TYPE_SPELL|TYPE_TRAP) end
local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD) t:SetCode(EFFECT_CANNOT_BE_EFFECT_TARGET) t:SetProperty(EFFECT_FLAG_SET_AVAILABLE) t:SetTargetRange(LOCATION_MZONE,0) t:SetValue(spelltrap) Duel.RegisterEffect(t,0)
local d=t:Clone() d:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) Duel.RegisterEffect(d,0) end"""
    if key == "spell_counter_engine":
        # One card that can hold a counter: it gets it without a prompt (itch.io, user 2026-11-22).
        counters = (
            "function(c) return c:IsFaceup() and c:IsCanAddCounter(COUNTER_SPELL,1) end"
        )
        return (
            stat(
                "EFFECT_UPDATE_ATTACK",
                "function() return 200*Duel.GetCounter(0,1,0,COUNTER_SPELL) end",
            )
            + "\n"
            + phase(
                "STANDBY",
                f"""for i=1,2 do
 local g=Duel.GetMatchingGroup({counters},0,LOCATION_ONFIELD,0,nil)
 if #g==0 then break end
 local c=g:GetFirst()
 if #g>1 then --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_FACEUP)
  c=g:Select(0,0,1,nil):GetFirst() end
 if not c or not c:AddCounter(COUNTER_SPELL,1) then break end
end""",
                f"Duel.IsExistingMatchingCard({counters},0,LOCATION_ONFIELD,0,1,nil)",
            )
        )
    if key == "insect_swarm":
        # The token's ATK/DEF are the live totals (the +800 included), read when it resolves. Moth Token: data/custom-tokens.json.
        insect = "function(c) return c:IsFaceup() and c:IsRace(RACE_INSECT) end"
        return (
            both(800, "c:IsRace(RACE_INSECT)")
            + "\n"
            + phase(
                "STANDBY",
                f"""local g=Duel.GetMatchingGroup({insect},0,LOCATION_MZONE,0,nil)
 if #g==0 or Duel.GetLocationCount(0,LOCATION_MZONE)<=0 then return end
 local atk,def=g:GetSum(function(c) return math.max(c:GetAttack(),0) end),g:GetSum(function(c) return math.max(c:GetDefense(),0) end)
 if not Duel.IsPlayerCanSpecialSummonMonster(0,{MOTH_TOKEN},0,TYPES_TOKEN,atk,def,3,RACE_INSECT,ATTRIBUTE_EARTH) then return end
 local token=Duel.CreateToken(0,{MOTH_TOKEN})
 if Duel.SpecialSummonStep(token,0,0,0,false,false,POS_FACEUP) then
  for _,set in ipairs({{{{EFFECT_SET_BASE_ATTACK,atk}},{{EFFECT_SET_BASE_DEFENSE,def}}}}) do
   local e1=Effect.CreateEffect(token) e1:SetType(EFFECT_TYPE_SINGLE) e1:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) e1:SetCode(set[1]) e1:SetValue(set[2])
   e1:SetReset(RESET_EVENT|RESETS_STANDARD&~RESET_TOFIELD) token:RegisterEffect(e1)
  end
 end
 Duel.SpecialSummonComplete()""",
                f"Duel.IsExistingMatchingCard({insect},0,LOCATION_MZONE,0,1,nil)",
            )
        )
    if key == "sun_gods_ascension":
        from artifact_effects import effect as base

        return chr(10).join(
            (
                stat("EFFECT_UPDATE_ATTACK", 1500, "c:IsRace(RACE_DIVINE)"),
                stat("EFFECT_INDESTRUCTABLE_EFFECT", 1, "c:IsRace(RACE_DIVINE)"),
                base("desert_sunlight", 1000, ""),
            )
        )
    if key == "solar_covenant":
        return """do local first=true local e=Effect.GlobalEffect()
e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PAY_LPCOST)
e:SetCondition(function(e,tp,eg,ep,ev) return ep==0 and ev>0 end)
e:SetOperation(function(e,tp,eg,ep,ev) if ev>=2 then Duel.Damage(1,ev//2,REASON_EFFECT) end
 local back=first and ev or ev//2 first=false
 if back>0 then Duel.Recover(0,back,REASON_EFFECT) end end)
Duel.RegisterEffect(e,0) end"""
    if key == "eternal_garden":
        # Per destroyed face-up non-Token Plant: LP equal to its ATK on the field (the +800 included), then a Dandelion Token
        # while a Monster Zone is free. Tokens don't count (user, 2026-12-22): the Dandelion Token is a Plant, and before it
        # healed 1800 and replaced itself each time it was destroyed, so the opponent could never clear it by battle.
        fallen = "function(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and c:IsPreviousPosition(POS_FACEUP) and (c:GetPreviousRaceOnField()&RACE_PLANT)~=0 and (c:GetPreviousTypeOnField()&TYPE_TOKEN)==0 and not c:IsType(TYPE_TOKEN) end"
        return (
            stat("EFFECT_UPDATE_ATTACK", 800, "c:IsRace(RACE_PLANT)")
            + "\n"
            + event(
                "EVENT_DESTROYED",
                f"""for c in eg:Filter({fallen},nil):Iter() do
  local atk=math.max(c:GetPreviousAttackOnField(),0)
  if atk>0 then Duel.Recover(0,atk,REASON_EFFECT) end
  if Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsPlayerCanSpecialSummonMonster(0,{DANDELION_TOKEN},0,TYPES_TOKEN,1000,1000,3,RACE_PLANT,ATTRIBUTE_EARTH) then
   Duel.SpecialSummon(Duel.CreateToken(0,{DANDELION_TOKEN}),0,0,0,false,false,POS_FACEUP)
  end
 end""",
                f"eg:IsExists({fallen},1,nil)",
            )
        )
    if key == "level_up_chain":
        from artifact_effects import effect as base

        lv_filter = "c:IsSetCard(SET_LV)"
        # LEVEL UP's own Standby Phase effect: the Deck's "Level Up!" (2026-12-21; no new one from outside the Duel any more).
        opening = base("starting_level_up", 0)
        return "\n".join(
            [
                base("starting_low_level", 0),
                opening,
                stat("EFFECT_UPDATE_ATTACK", 500, lv_filter),
                # The opponent's monster effects only (user, 2026-11-22). Immune to every monster effect, Silent Magician LV4 never
                # took a Spell Counter from its own effect (Discord, Nameless).
                # The effect's controller against the protected monster's, so it holds in any seat and for tokens whose effects the
                # core credits to the player who created them.
                stat(
                    "EFFECT_IMMUNE_EFFECT",
                    "function(e,te,c) return te:IsActiveType(TYPE_MONSTER) and te:GetHandlerPlayer()~=c:GetControler() end",
                    lv_filter,
                ),
            ]
        )
    if key == "terrorking_magnus":
        archfiend = "function(c) return c:IsFaceup() and c:IsSetCard(SET_ARCHFIEND) end"
        return (
            stat(
                "EFFECT_UPDATE_ATTACK",
                f"function() return 400*Duel.GetMatchingGroupCount({archfiend},0,LOCATION_MZONE,0,nil) end",
                "c:IsSetCard(SET_ARCHFIEND)",
            )
            + "\n"
            + """do
 -- Every LP payment for an Archfiend card is refunded twice. Pandemonium waives an Archfiend monster's Standby Phase LP
 -- and raises EVENT_CUSTOM+94585853 (its ID + 1) with the waived amount, as Demonic Pact reads it (user, 2026-12-07,
 -- after an itch.io report: Magnus gave nothing under Pandemonium). That is refunded twice too, once per monster per
 -- Standby Phase (either player's: Pandemonium waives both), and never for a monster whose LP was already paid and
 -- refunded in that Standby Phase.
 local refunded={}
 local function upkeep(c) return Duel.IsPhase(PHASE_STANDBY) and c:IsMonster() end
 local paid=Effect.GlobalEffect() paid:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) paid:SetCode(EVENT_PAY_LPCOST)
 paid:SetCondition(function(e,tp,eg,ep,ev,re) return ep==0 and ev>0 and re and re:GetHandler() and re:GetHandler():IsSetCard(SET_ARCHFIEND) end)
 paid:SetOperation(function(e,tp,eg,ep,ev,re) local c=re:GetHandler() if upkeep(c) then refunded[c]=true end Duel.Recover(0,ev*2,REASON_EFFECT) end)
 Duel.RegisterEffect(paid,0)
 local waived=Effect.GlobalEffect() waived:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) waived:SetCode(EVENT_CUSTOM+94585853)
 waived:SetCondition(function(e,tp,eg,ep,ev,re) local c=re and re:GetHandler() return ep==0 and (tonumber(ev) or 0)>0 and c and c:IsControler(0) and c:IsSetCard(SET_ARCHFIEND) and upkeep(c) and not refunded[c] end)
 waived:SetOperation(function(e,tp,eg,ep,ev,re) refunded[re:GetHandler()]=true Duel.Recover(0,ev*2,REASON_EFFECT) end)
 Duel.RegisterEffect(waived,0)
 local reset=Effect.GlobalEffect() reset:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) reset:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
 reset:SetOperation(function() refunded={} end) Duel.RegisterEffect(reset,0)
end"""
        )
    if key == "spirit_sanctuary":
        from approved_relic_effects import spirit_tribute
        from artifact_effects import effect as base

        return "\n".join(
            [
                base("spirit_may_return", 0),
                spirit_tribute(False),
                stat("EFFECT_UPDATE_ATTACK", 500, "c:IsType(TYPE_SPIRIT)"),
                event(
                    "EVENT_TO_HAND",
                    "local n=eg:FilterCount(function(c) return c:IsControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and (c:GetPreviousTypeOnField()&TYPE_MONSTER)~=0 end,nil) if n>0 then Duel.Recover(0,500*n,REASON_EFFECT) end",
                ),
            ]
        )
    if key == "living_traps":
        # These Trap cards Special Summon themselves from the Spell & Trap Zone.
        traps = "28649820,26905245,13955608,50277973,3129635,14554127,49514333,79852326"
        trap_monster = (
            "c:IsType(TYPE_TRAPMONSTER) or c:IsOriginalCodeRule(" + traps + ")"
        )
        summoned = f"function(c) return c:IsControler(0) and ({trap_monster}) end"
        eligible = f"function(c,g) return c:IsCode({traps}) and c:IsSSetable() and not g:IsExists(Card.IsCode,1,nil,c:GetCode()) end"
        # Dragunfire's Discord request (user, 2026-11-22): a random Trap Monster card from the Deck at the start of the Duel,
        # and protection from the opponent's Spells/Traps in place of battle protection.
        # Once per Duel, during either player's Standby Phase, with one in the Deck (user, 2026-12-21).
        from approved_relic_effects import standby_hand

        opening = standby_hand(f"c:IsCode({traps})")
        shielded = stat(
            "EFFECT_INDESTRUCTABLE_EFFECT",
            "function(e,re,rp) return rp==1 and re:IsActiveType(TYPE_SPELL|TYPE_TRAP) end",
            trap_monster,
        )
        return "\n".join(
            [
                opening,
                both(600, trap_monster),
                shielded,
                "do local used=false "
                + event(
                    "EVENT_SPSUMMON_SUCCESS",
                    f"""used=true
local g=Duel.GetMatchingGroup({eligible},0,LOCATION_DECK,0,nil,eg)
if #g==0 then return end
--[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SET)
local c=g:Select(0,0,1,nil):GetFirst()
if c then Duel.SSet(c:GetControler(),c) end""",
                    f"not used and eg:IsExists({summoned},1,nil)",
                )
                + " end",
            ]
        )
    if key == "scorched_hourglass":
        # Share Damage Echo's marker, which Dark Room of Nightmare already ignores.
        # Damage yields until the engine processes it, so the guard covers nested damage too.
        damage = "Duel.Damage(1,500,REASON_EFFECT,false,e:GetOwnerPlayer())"
        standby = phase("STANDBY", "busy=true " + damage + " busy=false")
        bonus = event(
            "EVENT_DAMAGE",
            "busy=true " + damage + " busy=false",
            "not busy and ep==1 and rp==0 and ev>0 and (r&REASON_EFFECT)~=0 and (not re or re:GetLabel()~=937202)",
        )
        marker = "e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)"
        return (
            "do local busy=false "
            + (standby + "\n" + bonus).replace(marker, marker + " e:SetLabel(937202)")
            + " end"
        )
    if key == "ultimate_gate_combination":
        # One of each from the Deck only, never one already in the hand (user, 2026-12-07: "cap at 1 copy per piece but from the deck.
        # If the cards are not in the deck it shouldn't be able to add them to the hand"; nayeemhi: the trio clogged the hand).
        # The Duel no longer adds a missing trio card to the Deck (campaign_expansion).
        # Once per Duel, during either player's Standby Phase, with a trio card in the Deck that the hand lacks (user, 2026-12-21).
        from approved_relic_effects import GATE_TRIO, jin_trio, standby_once

        trio = ",".join(map(str, GATE_TRIO))
        return (
            jin_trio(True)
            + """
do local function gate(c) return c:IsCode("""
            + trio
            + """) and c:IsAbleToHand() and not Duel.IsExistingMatchingCard(Card.IsCode,0,LOCATION_HAND,0,1,nil,c:GetCode()) end
"""
            + standby_once(
                "Duel.IsExistingMatchingCard(gate,0,LOCATION_DECK,0,1,nil)",
                """local g=Group.CreateGroup()
 for _,code in ipairs({"""
                + trio
                + """}) do local tc=Duel.GetMatchingGroup(function(c) return gate(c) and c:IsCode(code) end,0,LOCATION_DECK,0,nil):GetFirst() if tc then g:AddCard(tc) end end
 --[[relic-hint]] Duel.SendtoHand(g,0,REASON_RULE) Duel.ShuffleDeck(0)""",
            )
            + " end"
        )
    if key == "immortal_dark_magic":
        from approved_relic_effects import immortal_dark_magic

        return immortal_dark_magic()
    if key == "my_pride_and_soul":
        from approved_relic_effects import my_pride_and_soul

        return my_pride_and_soul()
    if key == "guardians_armory":
        return stat("EFFECT_UPDATE_ATTACK", 500, "#c:GetEquipGroup()>0") + """
do local pairs={{73544866,68427465},{10755153,95638658},{74367458,69243953},
                {47150851,32022366},{9633505,95515060},{46037213,21900719}}
 local function protected(e,c)
  for _,pair in ipairs(pairs) do
   if c:IsFaceup() and c:IsCode(pair[1]) then
    return Duel.IsExistingMatchingCard(function(s) return s:IsFaceup() and s:IsCode(pair[2]) and s:IsSpell() end,
      0,LOCATION_SZONE,LOCATION_SZONE,1,nil)
   end
  end
  return false
 end
 -- Only the opponent's effects (Discord, 2026-11-14): your own Equip Spells must still reach the Guardian.
 local t=Effect.GlobalEffect() t:SetType(EFFECT_TYPE_FIELD) t:SetCode(EFFECT_CANNOT_BE_EFFECT_TARGET)
 t:SetTargetRange(LOCATION_MZONE,0) t:SetTarget(protected) t:SetValue(function(e,re,rp) return rp==1 end) Duel.RegisterEffect(t,0)
 local d=t:Clone() d:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) Duel.RegisterEffect(d,0)
 -- Once per Duel, during either player's Standby Phase (user, 2026-12-21: the "starting hand" relics); a piece missing
 -- from the Deck still comes from outside the Duel, so there is always something to add.
 local done=false local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_PHASE_START|PHASE_STANDBY)
 s:SetCondition(function() return not done end)
 s:SetOperation(function(e)
  done=true
  local pair=pairs[Duel.GetRandomNumber(1,#pairs)] --[[relic-hint]]
  for _,code in ipairs(pair) do
   if not Duel.IsExistingMatchingCard(Card.IsCode,0,LOCATION_HAND,0,1,nil,code) then
    local c=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_DECK,0,nil,code):GetFirst()
    if not c then c=Duel.CreateToken(0,code) end
    Duel.SendtoHand(c,0,REASON_RULE)
   end
  end
  Duel.ShuffleDeck(0)
 end) Duel.RegisterEffect(s,0)
end"""
    if key == "gadget_gadget":
        # Up to 2 Gadgets, as many as there are free zones; the Stronghold is added even when no Gadget can come out.
        gadget = "function(c,e,p) return c:IsMonster() and c:IsSetCard(SET_GADGET) and c:IsCanBeSpecialSummoned(e,0,p,false,false) end"
        # Gadget Stronghold's own startup effect (user, 2026-11-30): the Deck's Stronghold (campaign_expansion adds one when the
        # Deck has none) goes to the starting hand, unless one is already there, so a Mirror copy of the piece never adds a second.
        from approved_relic_effects import effect as approved

        return (
            approved("approved_gadget_stronghold")
            + "\n"
            + stat("EFFECT_UPDATE_ATTACK", 500, "c:IsSetCard(SET_GADGET)")
            + "\n"
            + event(
                "EVENT_SUMMON_SUCCESS",
                f"""local p=eg:GetFirst():GetControler() local g=Duel.GetMatchingGroup({gadget},0,LOCATION_DECK,0,nil,e,p) local sg=Group.CreateGroup()
for i=1,math.min(2,Duel.GetLocationCount(p,LOCATION_MZONE)) do local pool=g:Filter(function(c) return not sg:IsExists(Card.IsCode,1,nil,c:GetCode()) end,nil) if #pool==0 then break end Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) sg:Merge(pool:Select(0,1,1,nil)) end
--[[relic-hint]] if #sg>0 then Duel.SpecialSummon(sg,0,p,p,false,false,POS_FACEUP) end
local s=Duel.GetMatchingGroup(function(c) return c:IsCode({STRONGHOLD}) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil):GetFirst() if s then Duel.SendtoHand(s,nil,REASON_EFFECT) Duel.ConfirmCards(1,s) end""",
                "eg:IsExists(function(c) return c:IsControler(0) and c:IsFaceup() and c:IsSetCard(SET_GADGET) end,1,nil)",
            )
        )
    return None


def _harpie_call_and_dragon():
    """Harpie Lady Sisters' Nest's start (user, 2026-12-01): Harpie's Call's own startup effect (up to 3 random "Harpie Lady" from
    the Deck to the starting hand), then 1 "Harpie's Pet Dragon" from the Deck, as My Pride and Soul summons its "Blue-Eyes": a
    Special Summon by effect in face-up Attack Position that the card's own rules allow (it has no Summoning condition, so it
    counts as properly summoned); with none in the Deck, or no free zone, nothing is summoned. EVENT_STARTUP happens once, and
    the effect is not reset before it summons (My Pride and Soul, Dark Lotus: a reset effect cannot summon).
    """
    # The Pet Dragon: once per Duel, during either player's Standby Phase (user, 2026-12-19; Discord Dec 18, a Tag partner's Deck).
    from approved_relic_effects import (
        HARPIES_PET_DRAGON,
        standby_once,
    )
    from approved_relic_effects import effect as approved

    return (
        "\n"
        + approved("approved_harpies_call")
        + f"""
do local function pet(c,e,tp) return c:IsCode({HARPIES_PET_DRAGON}) and c:IsCanBeSpecialSummoned(e,0,tp,false,false,POS_FACEUP_ATTACK) end
"""
        + standby_once(
            "Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard(pet,0,LOCATION_DECK,0,1,nil,e,tp)",
            "local tc=Duel.GetFirstMatchingCard(pet,0,LOCATION_DECK,0,nil,e,tp) --[[relic-hint]] Duel.SpecialSummon(tc,0,tp,tp,false,false,POS_FACEUP_ATTACK) Duel.ShuffleDeck(0)",
        )
        + " end"
    )


def _metalmorph_monsters():
    """Monsters whose text mentions "Metalmorph" (Machine King's Coating): Zoa, Metalzoa, Red-Eyes Black Metal Dragon."""
    import campaign as g

    return sorted(
        card["id"]
        for card in g.CARDS
        if card["data"]["type"] & 1
        and "Metalmorph" in (card.get("desc") or "")
        and card["name"] != "Metalmorph"
    )


def nov29(key: str):
    """The fused relics the user picked on 2026-11-29 (their own effects); None for every other key."""
    from approved_relic_effects import each_card, event, phase, stat
    from artifact_effects import effect as base

    both = lambda v, t="true": (
        stat("EFFECT_UPDATE_ATTACK", v, t) + "\n" + stat("EFFECT_UPDATE_DEFENSE", v, t)
    )
    if key == "grimoire_of_greed":
        # Asked at the first Draw Phase of the Duel, whoever goes first, like Unstable DNA's choice (prompts need a running Duel).
        # EVENT_PHASE (later in the Draw Phase), not EVENT_PHASE_START: triggers of the discarded cards (Dandylion's Fluff
        # Tokens) were lost at the start of the Draw Phase (flag 428d4d48, 2026-12-20).
        return """do local done=false local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE|PHASE_DRAW)
e:SetCondition(function() return not done end)
e:SetOperation(function(e) done=true e:Reset() --[[relic-hint]] Duel.Draw(0,6,REASON_EFFECT)
 local k=math.min(5,Duel.GetFieldGroupCount(0,LOCATION_HAND,0))
 if k>0 then --[[relic-ask]] Duel.DiscardHand(0,aux.TRUE,k,k,REASON_EFFECT|REASON_DISCARD,nil) end end)
Duel.RegisterEffect(e,0) end"""
    if key == "machine_kings_coating":
        # Machine Duplication's End Phase token at full size: its original ATK/DEF are the target's, so the Machine bonus (and
        # any other relic) lands on both alike and they show the same ATK, without a token copying a copy's bonus again.
        machine = "function(c) return c:IsFaceup() and c:IsRace(RACE_MACHINE) end"
        metal = ",".join(map(str, _metalmorph_monsters()))
        summonable = f"function(c,e) return c:IsMonster() and c:IsCode({metal}) and c:IsCanBeSpecialSummoned(e,0,0,true,false) end"
        clone = phase(
            "END",
            f"""local p=Duel.GetTurnPlayer() local g=Duel.GetMatchingGroup({machine},0,LOCATION_MZONE,0,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_TARGET) local c=g:Select(0,0,1,nil):GetFirst() if not c then return end
local t=Duel.CreateToken(0,{CLONE_TOKEN}) local reset=RESET_EVENT|(RESETS_STANDARD&~RESET_TOFIELD)
local function give(code,value) local x=Effect.CreateEffect(t) x:SetType(EFFECT_TYPE_SINGLE) x:SetProperty(EFFECT_FLAG_CANNOT_DISABLE) x:SetCode(code) x:SetValue(value) x:SetReset(reset) t:RegisterEffect(x,true) end
give(EFFECT_SET_BASE_ATTACK,math.max(0,c:GetBaseAttack())) give(EFFECT_SET_BASE_DEFENSE,math.max(0,c:GetBaseDefense())) give(EFFECT_CHANGE_RACE,RACE_MACHINE) give(EFFECT_CHANGE_ATTRIBUTE,c:GetAttribute()) if c:GetLevel()>0 then give(EFFECT_CHANGE_LEVEL,c:GetLevel()) end
--[[relic-hint]] Duel.SpecialSummonStep(t,0,p,p,false,false,POS_FACEUP_ATTACK) Duel.SpecialSummonComplete()""",
            f"Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({machine},0,LOCATION_MZONE,0,1,nil)",
        )
        summon = event(
            "EVENT_BATTLE_DESTROYING",
            f"--[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local g=Duel.SelectMatchingCard(0,{summonable},0,LOCATION_HAND|LOCATION_DECK,0,1,1,nil,e) if #g>0 then --[[relic-hint]] Duel.SpecialSummon(g,0,0,0,true,false,POS_FACEUP) end",
            f"eg:IsExists(function(c) return c:IsControler(0) and c:IsRace(RACE_MACHINE) and c:IsStatus(STATUS_OPPO_BATTLE) end,1,nil) and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({summonable},0,LOCATION_HAND|LOCATION_DECK,0,1,nil,e)",
        )
        # Metal Coating's own startup effect (user, 2026-12-12): the Deck's Metalmorph (campaign_expansion adds one when the Deck
        # has none) goes to the starting hand, unless one is already there, so a Mirror copy of the piece never adds a second.
        from variant_relics import effect as variant

        return "\n".join(
            (
                variant("variant_metal_coating"),
                stat("EFFECT_UPDATE_ATTACK", 600, "c:IsRace(RACE_MACHINE)"),
                clone,
                summon,
            )
        )
    if key == "living_monolith":
        # Restless Stone's status clearing for every Rock you Summon or Set, with no once-per-turn spend; Jar of Echoes becomes
        # an action on each of your monsters, shared twice per turn (an Ignition Effect, so your Main Phase only).
        free = """do local function free(e,tp,eg) for c in eg:Iter() do if c:IsControler(0) and c:IsRace(RACE_ROCK) then
 c:SetStatus(STATUS_SUMMON_TURN,false) c:SetStatus(STATUS_SPSUMMON_TURN,false) c:SetStatus(STATUS_FLIP_SUMMON_TURN,false) c:SetStatus(STATUS_FORM_CHANGED,false) end end end
 for _,code in ipairs({EVENT_SUMMON_SUCCESS,EVENT_SPSUMMON_SUCCESS,EVENT_MSET,EVENT_FLIP_SUMMON_SUCCESS}) do
  local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(code) e:SetOperation(free) Duel.RegisterEffect(e,0) end end"""
        start, finish = each_card(
            "c",
            "Duel.GetMatchingGroup(Card.IsMonster,0,LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA|LOCATION_GRAVE|LOCATION_REMOVED|LOCATION_MZONE,0,nil)",
        )
        flip = f"""do local turn,n=-1,0
{start}
 local s=Effect.CreateEffect(c) s:SetDescription(1153) s:SetCategory(CATEGORY_POSITION) s:SetType(EFFECT_TYPE_IGNITION) s:SetProperty(EFFECT_FLAG_UNCOPYABLE) s:SetRange(LOCATION_MZONE)
 s:SetCondition(function(e,tp) local h=e:GetHandler() return h:GetOwner()==tp and (turn~=Duel.GetTurnCount() or n<2) end)
 s:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk) local h=e:GetHandler() if chk==0 then return h:IsFaceup() and h:IsCanTurnSet() end
  if turn~=Duel.GetTurnCount() then turn,n=Duel.GetTurnCount(),0 end n=n+1 Duel.SetOperationInfo(0,CATEGORY_POSITION,h,1,0,0) end)
 s:SetOperation(function(e) local h=e:GetHandler() if h:IsRelateToEffect(e) and h:IsFaceup() then --[[relic-hint]] Duel.ChangePosition(h,POS_FACEDOWN_DEFENSE) end end)
 c:RegisterEffect(s){finish} end"""
        return "\n".join((both(600, "c:IsRace(RACE_ROCK)"), free, flip))
    if key == "storm_conduit":
        # Leaving the field can be a Tribute or a cost in the middle of another Summon, so the Summon waits for the next
        # adjustment outside a chain (one per turn, spent when it happens).
        thunder = "function(x) return x:IsFaceup() and x:IsRace(RACE_THUNDER) end"
        summonable = "function(c,e) return c:IsMonster() and c:IsRace(RACE_THUNDER) and c:IsCanBeSpecialSummoned(e,0,0,false,false) end"
        gone = "function(c) return c:IsPreviousControler(0) and c:IsPreviousLocation(LOCATION_MZONE) and (c:GetPreviousRaceOnField()&RACE_THUNDER)~=0 end"
        return (
            stat(
                "EFFECT_UPDATE_ATTACK",
                f"function(e,c) return 600+300*Duel.GetMatchingGroupCount({thunder},0,LOCATION_MZONE,LOCATION_MZONE,c) end",
                "c:IsRace(RACE_THUNDER)",
            )
            + f"""
do local used,pending=-1,false
local l=Effect.GlobalEffect() l:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) l:SetCode(EVENT_LEAVE_FIELD)
l:SetCondition(function(e,tp,eg) return used~=Duel.GetTurnCount() and eg:IsExists({gone},1,nil) end)
l:SetOperation(function() pending=true end) Duel.RegisterEffect(l,0)
local a=Effect.GlobalEffect() a:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) a:SetCode(EVENT_ADJUST)
a:SetCondition(function() return pending and Duel.GetCurrentChain()==0 end)
a:SetOperation(function(e) pending=false if used==Duel.GetTurnCount() or Duel.GetLocationCount(0,LOCATION_MZONE)<1 then return end
 local g=Duel.GetMatchingGroup({summonable},0,LOCATION_DECK,0,nil,e) if #g==0 then return end used=Duel.GetTurnCount()
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,1,1,nil)
 --[[relic-hint]] Duel.SpecialSummon(s,0,0,0,false,false,POS_FACEUP) end) Duel.RegisterEffect(a,0) end"""
        )
    if key == "eye_of_the_typhoon":
        spell_trap = "function(c) return c:IsSpellTrap() end"
        return event(
            "EVENT_PHASE_START|PHASE_END",
            f"""local g=Duel.GetMatchingGroup({spell_trap},0,0,LOCATION_SZONE,nil) --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_DESTROY) local s=g:Select(0,0,1,nil) if #s==0 then return end
--[[relic-hint]] Duel.Destroy(s,REASON_EFFECT) local fd=Duel.GetMatchingGroup(Card.IsFacedown,0,0,LOCATION_MZONE,nil) if #fd>0 then Duel.ConfirmCards(0,fd) end""",
            f"Duel.GetTurnPlayer()==1 and Duel.IsExistingMatchingCard({spell_trap},0,0,LOCATION_SZONE,1,nil)",
            True,
        )
    if key == "rallying_banner":
        return (
            both(500, "c:IsLevel(4)")
            + "\n"
            + stat("EFFECT_UPDATE_ATTACK", 700, "Duel.GetLP(0)<Duel.GetLP(1)")
        )
    if key == "duelist_kingdom_rules":
        field = "Duel.IsExistingMatchingCard(Card.IsFaceup,0,LOCATION_FZONE,0,1,nil)"
        tribute = "".join(
            f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange(LOCATION_HAND,0) e:SetTarget(function(e,c) return c:IsMonster() and c:IsLevelAbove(5) end) e:SetValue(function(e,c) return 3 end) Duel.RegisterEffect(e,0) end\n"
            for code in ("EFFECT_DECREASE_TRIBUTE", "EFFECT_DECREASE_TRIBUTE_SET")
        )
        return "\n".join(
            (
                base("starting_field_spell", 0, ""),
                tribute,
                stat(
                    "EFFECT_UPDATE_ATTACK",
                    "function(e,c) return math.floor(math.max(0,c:GetBaseAttack())*3/10) end",
                    field,
                ),
                stat(
                    "EFFECT_UPDATE_DEFENSE",
                    "function(e,c) return math.floor(math.max(0,c:GetBaseDefense())*3/10) end",
                    field,
                ),
            )
        )
    if key == "ocean_dominion":
        # The Field Zone must be empty and the Deck must hold one of them; with both in the Deck, one at random.
        # Once per Duel, during either player's Standby Phase, when both hold (user, 2026-12-19).
        # Dec 24 (Discord Nocturne): the game's Master Rule 1/2 allow 1 Field Spell on the whole field (DUEL_1_FIELD), so the
        # opponent's is destroyed by the game rule first, as Duel.ActivateFieldSpell does; if it stays, nothing is placed.
        from approved_relic_effects import standby_once

        one_field = "local of=Duel.IsDuelType(DUEL_1_FIELD) and Duel.GetFieldCard(1,LOCATION_FZONE,0) if of and Duel.Destroy(of,REASON_RULE)==0 then return end"
        return (
            standby_once(
                f"not Duel.GetFieldCard(0,LOCATION_FZONE,0) and Duel.IsExistingMatchingCard(Card.IsCode,0,LOCATION_DECK,0,1,nil,{UMI},{LEGENDARY_OCEAN})",
                f"local g=Duel.GetMatchingGroup(Card.IsCode,0,LOCATION_DECK,0,nil,{UMI},{LEGENDARY_OCEAN}) --[[relic-hint]] {one_field} Duel.MoveToField(g:RandomSelect(0,1):GetFirst(),0,0,LOCATION_FZONE,POS_FACEUP,true)",
            )
            + f"""
do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) e:SetTargetRange(LOCATION_SZONE,0)
e:SetTarget(function(e,c) return c:IsFaceup() and c:IsType(TYPE_FIELD) end) e:SetValue(1) Duel.RegisterEffect(e,0) end
"""
            + stat(
                "EFFECT_UPDATE_ATTACK",
                600,
                "c:IsRace(RACE_AQUA|RACE_FISH|RACE_SEASERPENT)",
            )
        )
    if key == "labyrinth_bastion":
        normal_def = "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_NORMAL_SUMMON_FACEUP_DEFENSE) e:SetProperty(EFFECT_FLAG_PLAYER_TARGET) e:SetTargetRange(1,0) Duel.RegisterEffect(e,0) end"
        heal = (
            "do local dealt,turn=0,-1 "
            + event(
                "EVENT_BATTLE_DAMAGE",
                "if turn~=Duel.GetTurnCount() then turn,dealt=Duel.GetTurnCount(),0 end dealt=dealt+ev",
                "ep==1 and ev>0",
            )
            + " "
            + phase(
                "END",
                "local v=math.floor(dealt/2) dealt=0 if v>0 then --[[relic-hint]] Duel.Recover(0,v,REASON_EFFECT) end",
                "turn==Duel.GetTurnCount() and dealt>=2",
            )
            + " end"
        )
        return "\n".join(
            (
                stat("EFFECT_DEFENSE_ATTACK", 1, "c:IsDefensePos()"),
                normal_def,
                stat("EFFECT_UPDATE_DEFENSE", 600),
                heal,
            )
        )
    if key == "vampires_feast":
        # Healing Echo's label (937201) on both parts: the +200 skips this relic's own healing and never feeds itself.
        label = lambda s, code: s.replace(
            f"e:SetCode({code})", f"e:SetCode({code}) e:SetLabel(937201)"
        )
        feast = label(
            event(
                "EVENT_BATTLE_DESTROYED",
                "local v=0 for c in eg:Iter() do if c:IsPreviousControler(1) then v=v+math.floor(math.max(0,c:GetBaseAttack())/2) end end if v>0 then --[[relic-hint]] Duel.Recover(0,v,REASON_EFFECT) end",
                "eg:IsExists(function(c) return c:IsPreviousControler(1) end,1,nil)",
            ),
            "EVENT_BATTLE_DESTROYED",
        )
        echo = label(
            event(
                "EVENT_RECOVER",
                "Duel.Recover(0,200,REASON_EFFECT)",
                "ep==0 and ev>0 and re~=nil and re:GetLabel()~=937201",
            ),
            "EVENT_RECOVER",
        )
        return feast + "\n" + echo
    return None


def dec8(key: str):
    """Rex Raptor's fused relics (user, 2026-12-08). The second attack and the GY copy are Stampede's and Mimicry's own code
    (variant_relics.py); Perfect Adaptation copies onto every Reptile you control and keeps it while they stay face-up.
    """
    from approved_relic_effects import event, stat
    from variant_relics import gy_copy_ignition, second_attack

    if key == "pack_of_tyrants":
        # Optional, once for each Dinosaur that destroys a monster (no once per turn in the user's text). Scales and Claws's +300
        # covered Reptiles too; this one is Dinosaurs only (user).
        dino = "function(c,e) return c:IsMonster() and c:IsRace(RACE_DINOSAUR) and c:IsLevelBelow(4) and c:IsCanBeSpecialSummoned(e,0,0,false,false) end"
        summon = event(
            "EVENT_BATTLE_DESTROYING",
            f"--[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local g=Duel.SelectMatchingCard(0,{dino},0,LOCATION_HAND,0,1,1,nil,e) if #g>0 then --[[relic-hint]] Duel.SpecialSummon(g,0,0,0,false,false,POS_FACEUP) end",
            f"eg:IsExists(function(c) return c:IsControler(0) and c:IsRace(RACE_DINOSAUR) and c:IsStatus(STATUS_OPPO_BATTLE) end,1,nil) and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and Duel.IsExistingMatchingCard({dino},0,LOCATION_HAND,0,1,nil,e)",
        )
        return "\n".join(
            (
                stat("EFFECT_UPDATE_ATTACK", 600, "c:IsRace(RACE_DINOSAUR)"),
                summon,
                second_attack(),
            )
        )
    if key == "perfect_adaptation":
        reptile = "c:IsRace(RACE_REPTILE)"
        every = "".join(
            f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() and {reptile} end) e:SetValue({value}) Duel.RegisterEffect(e,0) end\n"
            for code, value in (
                ("EFFECT_ADD_RACE", "RACE_ALL"),
                ("EFFECT_ADD_ATTRIBUTE", "ATTRIBUTE_ALL"),
            )
        )
        return "\n".join(
            (every + stat("EFFECT_UPDATE_ATTACK", 600, reptile), gy_copy_ignition(True))
        )
    return None
