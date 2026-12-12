"""Shop and encounter-screen "categories" (what the game calls a reward theme, for example "Dragon cards" or "Burn").

Which category each opponent's shop features, which cards belong to a category (matches), how likely a card is to be
featured (focus_weight), and the guaranteed pack. campaign_expansion calls into this when a run's encounter screen and
shop are built; mods add or change categories through weights.json (apply_mod_categories at the end).
A category is a short key string ('harpie', 'DIVINE', 'Dragon', 'monster_removal'...) that saved runs keep, so keys
never change; only their labels (LABELS) can. Most categories are lists of card NAMES below, reviewed by hand.
"""

import card_rarity, functools, random, re

# An older note, kept as a plain string after the imports (it is not the module docstring):
"""Opponent rewards specify card properties, not just monster races.

Every opponent draws its shop theme from one shared list (see reward_keys);
there is no longer a per-opponent theme table.
"""
from content import CHARACTERS, PACK_BY_ID, ART_INFO

# EDOPro card type bits (TYPE_*) of card['data']['type'], read by matches, random_matches and the shelf weights.
TYPE_MONSTER = 0x1
TYPE_SPELL = 0x2
TYPE_TRAP = 0x4
TYPE_NORMAL = 0x10
TYPE_EFFECT = 0x20
TYPE_FUSION = 0x40
TYPE_RITUAL = 0x80
TYPE_SPIRIT = 0x200
TYPE_UNION = 0x400
TYPE_QUICKPLAY = 0x10000
TYPE_CONTINUOUS = 0x20000
TYPE_EQUIP = 0x40000
TYPE_FIELD = 0x80000
TYPE_COUNTER = 0x100000
TYPE_FLIP = 0x200000
TYPE_TOON = 0x400000
SPELL_OR_TRAP = 0x6  # TYPE_SPELL | TYPE_TRAP
MONSTER_OR_SPELL = 0x3  # TYPE_MONSTER | TYPE_SPELL: with TYPE_RITUAL, a Ritual Monster or a Ritual Spell
# The archetype id in the low 12 bits of a set code; the bits above it mark a sub-archetype.
ARCHETYPE_ID_BITS = 0xFFF
# Ancient Treasure (data/custom-cards.json): a custom card that no category may feature.
ANCIENT_TREASURE_ID = 190000050
# reward_from_deck: a category needs at least DECK_CATEGORY_CARDS of the Deck's cards, the best TOP_DECK_CATEGORIES of
# them are drawn from, and the broad Effect and Normal categories count GENERIC_CATEGORY_SHARE of their cards.
DECK_CATEGORY_CARDS = 2
TOP_DECK_CATEGORIES = 4
GENERIC_CATEGORY_SHARE = 0.45
# Rolls fill_route_relics tries for an opponent before it leaves the opponent without a guaranteed relic.
ROUTE_RELIC_TRIES = 4
# Longest name a mod may give a shop category.
MOD_CATEGORY_NAME_LENGTH = 60

# Reviewed against the card text in era-cards.json: these can remove opposing
# back row already on the field, including conditional and general-card removal.
# Do not infer this from keywords alone: protection, self-removal, graveyard
# retrieval and activation-only negation also mention spells/traps and destruction.
BACKROW_REMOVAL = frozenset(
    {
        'A Wingbeat of Giant Dragon',
        'Armed Ninja',
        'Bait Doll',
        'Blast with Chain',
        'Blowback Dragon',
        'Breaker the Magical Warrior',
        'Bubble Crash',
        'Burning Beast',
        'Burning Land',
        'Byser Shock',
        'Crimson Ninja',
        'Dark Magic Attack',
        'Dark Magician Knight',
        'Dark Scorpion - Chick the Yellow',
        'Dark Scorpion - Cliff the Trap Remover',
        'De-Spell',
        'Disarmament',
        'Double Snare',
        'Driving Snow',
        'Dust Tornado',
        'Final Destiny',
        'Fish and Kicks',
        'Fish Depth Charge',
        'Freezing Beast',
        'Giant Trunade',
        'Gigantes',
        'Greenkappa',
        'Gryphon Wing',
        'Gust',
        'Hannibal Necromancer',
        "Harpie's Feather Duster",
        'Heavy Storm',
        'Huge Revolution',
        'Lady Ninja Yae',
        'Last Turn',
        'Levia-Dragon - Daedalus',
        'Light of Judgment',
        'Malevolent Catastrophe',
        'Mega Ton Magical Cannon',
        'Moisture Creature',
        'Mystical Space Typhoon',
        'Nobleman of Extermination',
        'Ojama Delta Hurricane!!',
        'Orca Mega-Fortress of Darkness',
        'Order to Smash',
        'Proton Blast',
        'Raigeki Break',
        'Reaper of the Cards',
        'Remove Trap',
        'Spell Shattering Arrow',
        'Spiritualism',
        'Stamping Destruction',
        'Swarm of Locusts',
        'The Law of the Normal',
        'The Wicked Eraser',
        'Tornado Bird',
        'Trap Master',
        'XY-Dragon Cannon',
        'XYZ-Dragon Cannon',
        'XZ-Tank Cannon',
    }
)

# Expansion cards reviewed for actual removal of opposing back row.
BACKROW_REMOVAL |= {
    'Fuh-Rin-Ka-Zan',
    'Infernal Flame Emperor',
    'Ocean Dragon Lord - Neo-Daedalus',
    "Van'Dalgyon the Dark Dragon Lord",
}


def removes_backrow(card):
    """Whether a card can remove the opponent's Spells/Traps (a reviewed name list; generated cards are read by text)."""
    return random_removal(card.get('desc'))[1] if is_randomized(card) else card['name'] in BACKROW_REMOVAL


# Name lists for the effect categories (draw, burn, heal, stall, ...): each is the set of real card names that count.
# Some are trimmed or extended again further down (the `-=` and `|=` lines) after the pools were curated from card text.
NEGATION = {'Magic Jammer', 'Seven Tools of the Bandit', 'Solemn Judgment'}
DRAW = {
    'Pot of Greed',
    'Graceful Charity',
    'Upstart Goblin',
    'Jar of Greed',
    'Reckless Greed',
    'Card Destruction',
    'Morphing Jar',
    'Cyber Jar',
    'Fiber Jar',
    'Heart of the Underdog',
    'Reload',
    'Monster Recovery',
    'Dragged Down into the Grave',
    'White Magical Hat',
    'Don Zaloog',
    'Airknight Parshath',
    'Sasuke Samurai',
    "Robbin' Goblin",
    "Robbin' Zombie",
    "Gravekeeper's Vassal",
}
BURN = {
    'Ookazi',
    'Hinotama',
    'Just Desserts',
    'Meteorain',
    'Tremendous Fire',
    'Final Flame',
    'Goblin Fan',
    'Sparks',
    'Fairy Meteor Crush',
    'Cannon Soldier',
    'Catapult Turtle',
    'Dark Room of Nightmare',
    'Princess of Tsurugi',
    'Fire Princess',
    'Bowganian',
    'Des Koala',
    'Solar Flare Dragon',
    'Wave-Motion Cannon',
    'Ceasefire',
    'Secret Barrel',
}
HEAL = {
    'Red Medicine',
    'Dian Keto the Cure Master',
    'Soul of the Pure',
    'Mooyan Curry',
    'Numinous Healer',
    'Gift of The Mystical Elf',
    'Enchanted Javelin',
    'Cure Mermaid',
    'White Magician Pikeru',
    'Dancing Fairy',
    'Cure Master',
    'Darklord Marie',
    'Fire Princess',
    'Des Dendle',
    'Solemn Wishes',
    'Life Absorbing Machine',
    'Emergency Provisions',
    'Rain of Mercy',
    'Blue Medicine',
    'Nutrient Z',
    'Mushroom Man #2',
}
# 'stall' category: cards that stop attacks or buy turns.
STALL = {
    'Waboku',
    'Negate Attack',
    'Swords of Revealing Light',
    'Gravity Bind',
    'Messenger of Peace',
    'Level Limit - Area B',
    'Nightmare Steelcage',
    'Mirror Wall',
    'Wall of Revealing Light',
    'Light of Intervention',
    'Stumbling',
    'The Dark Door',
    'Tornado Wall',
    'Ordeal of a Traveler',
    'Curse of Royal',
    'Cursed Seal of the Forbidden Spell',
    'Earthshaker',
    'Ojama Trio',
    'Scapegoat',
    'Stray Lambs',
    'Castle Walls',
    'Labyrinth Wall',
    'Millennium Shield',
}
# Replaced by the second PIERCE list further down, the one matches() reads for 'direct'.
PIERCE = {
    'Fairy Meteor Crush',
    'Spear Dragon',
    'Airknight Parshath',
    'Mad Sword Beast',
    'Dark Driceratops',
    'Axe of Despair',
    'Malevolent Nuzzler',
    'United We Stand',
    'Mage Power',
    'Megamorph',
    'Black Pendant',
    'Horn of the Unicorn',
    'Sword of Deep-Seated',
    'Final Attack Orders',
}
# No category reads this list (trimmed and extended below like the others): 'search' matches card text with _SEARCH.
SEARCH = {
    'Sangan',
    'Witch of the Black Forest',
    'Giant Rat',
    'Mystic Tomato',
    'Shining Angel',
    'UFO Turtle',
    'Pyramid Turtle',
    'Nimble Momonga',
    'Magical Merchant',
    'Slate Warrior',
    'Frontline Base',
    'Reinforcement of the Army',
    'Fusion Sage',
    'Terraforming',
    'Toon Table of Contents',
    'Different Dimension Capsule',
    'Painful Choice',
    'Flying Kamakiri #1',
    'Mother Grizzly',
    'Vampire Lady',
}
DESTRUCTION = {
    'Raigeki',
    'Dark Hole',
    'Fissure',
    'Smashing Ground',
    'Tribute to the Doomed',
    'Raigeki Break',
    'Trap Hole',
    'Bottomless Trap Hole',
    'Mirror Force',
    'Torrential Tribute',
    'Ring of Destruction',
    'Two-Pronged Attack',
    'Nobleman of Crossout',
    'Exiled Force',
    'Newdoria',
    'Old Vindictive Magician',
    'Blast Sphere',
    'Penguin Soldier',
    'Blind Destruction',
    'Dice Jar',
}
SUMMON = {
    'Monster Reborn',
    'Premature Burial',
    'Call of the Haunted',
    'The Shallow Grave',
    'Scapegoat',
    'Sangan',
    'Witch of the Black Forest',
    'Giant Rat',
    'Mystic Tomato',
    'Shining Angel',
    'Soul Resurrection',
    'Soul Rope',
    'UFO Turtle',
    'Pyramid Turtle',
    'Flying Kamakiri #1',
    'Mother Grizzly',
    'Vampire Lady',
    'Slate Warrior',
    'Magical Merchant',
    'Call of the Mummy',
    'Stray Lambs',
}
WARRIOR_SUPPORT = {
    'Reinforcement of the Army',
    'Command Knight',
    'The A. Forces',
    'Marauding Captain',
    'Freed the Matchless General',
    'Goblin Attack Force',
    'D.D. Assailant',
    'Exiled Force',
    'Buster Blader',
    'Karate Man',
    'Hayabusa Knight',
    'Rocket Warrior',
    'Kojikocy',
}
OJAMA_SUPPORT = {
    'Heart of the Underdog',
    'Human-Wave Tactics',
    'The Law of the Normal',
    'Triangle Power',
    'Stumbling',
    'Final Attack Orders',
    'Non-Spellcasting Area',
    'Cost Down',
    'Giant Rat',
    'Mother Grizzly',
    'Flying Kamakiri #1',
    'Shining Angel',
    'Mystic Tomato',
    'UFO Turtle',
    'Pyramid Turtle',
}
DM_SUPPORT = {
    'Dark Magic Curtain',
    'Dark Magic Attack',
    'Thousand Knives',
    'Diffusion Wave-Motion',
    'Magical Dimension',
    'Apprentice Magician',
    'Old Vindictive Magician',
    'Skilled White Magician',
    "Magician's Valkyria",
    'Chaos Command Magician',
    'Magical Marionette',
    'Mage Power',
    'Axe of Despair',
    'Book of Secret Arts',
}
# Toon Briefcase, Toon Mask and Comic Hand: later Toon support added to Pegasus' pack (user, 2026-11-23).
# Discord Dec 10 (Nori): the generic staples that sat here from the first source (Jinzo, Royal Decree, Trap Jammer, Seven
# Tools of the Bandit, Magic Jammer, Solemn Judgment, Mystical Space Typhoon, Dust Tornado, Heavy Storm, Giant Trunade)
# made the Toon category look like Pegasus' pack; it now holds Toon cards and their own support only.
TOON_SUPPORT = {'Toon Table of Contents', 'Toon Briefcase', 'Toon Mask', 'Comic Hand'}
GRAVE_SUPPORT = {
    'Necrovalley',
    'Royal Tribute',
    'Rite of Spirit',
    'Soul Release',
    'Disappear',
    'Kycoo the Ghost Destroyer',
    'D.D. Warrior Lady',
    'D.D. Assailant',
    'Soul Absorption',
    'A Cat of Ill Omen',
}
DICE = {'Second Coin Toss', 'Dice Re-Roll', 'Dice Jar', 'Skull Dice', 'Graceful Dice'}
MAGICIAN_SUPPORT = {
    "Magician's Circle",
    'Magical Dimension',
    'Pitch-Black Power Stone',
    'Royal Magical Library',
    'Mage Power',
}
# Despite the name, read only by the 'jar' category (Jars and pots), next to DRAW and GREED.
FLIP_SUPPORT = {
    'Book of Moon',
    'Book of Taiyou',
    'Desert Sunlight',
    'The Shallow Grave',
    'Magical Hats',
    'Penguin Soldier',
    'Hane-Hane',
    'Man-Eater Bug',
    'Swords of Revealing Light',
}
# No category reads this list (matches() never uses it).
BATTLETRAP = {
    'Acid Trap Hole',
    'Widespread Ruin',
    'Sakuretsu Armor',
    'Michizure',
    'Blast Held by a Tribute',
    'Two-Pronged Attack',
    'Negate Attack',
    'Magic Cylinder',
    'Draining Shield',
    'Mirror Force',
    'Mirror Wall',
    'Enchanted Javelin',
    'Horn of Heaven',
    'Skull Lair',
}
# Removal categories (user, 2026-11-14): cards whose effect destroys, banishes or returns to the hand or Deck 1 or more
# cards from the opponent's field. Cards that can hit both monsters and Spells/Traps are in both (REMOVAL_BOTH).
MONSTER_REMOVAL = {
    'Raigeki',
    'Dark Hole',
    'Fissure',
    'Smashing Ground',
    'Tribute to the Doomed',
    'Hammer Shot',
    'Lightning Vortex',
    'Offerings to the Doomed',
    'Shield Crush',
    'Mystic Box',
    'Trap Hole',
    'Bottomless Trap Hole',
    'Acid Trap Hole',
    'Mirror Force',
    'Torrential Tribute',
    'Ring of Destruction',
    'Sakuretsu Armor',
    'Widespread Ruin',
    'Michizure',
    'Blast Held by a Tribute',
    'Two-Pronged Attack',
    'Divine Wrath',
    'Compulsory Evacuation Device',
    'Skull Lair',
    'Deck Devastation Virus',
    'Crush Card Virus',
    'Nobleman of Crossout',
    'Exiled Force',
    'Man-Eater Bug',
    'Hane-Hane',
    'Penguin Soldier',
    'Old Vindictive Magician',
    'Cyber Jar',
    'Morphing Jar #2',
    'Guardian Sphinx',
    'Swarm of Scarabs',
    "Gravekeeper's Guard",
    'Mystic Swordsman LV2',
    'Mystic Swordsman LV4',
    'Mystic Swordsman LV6',
    'Ninja Grandmaster Sasuke',
    'Sasuke Samurai',
    'Black Luster Soldier - Envoy of the Beginning',
    'Chaos Sorcerer',
    'D.D. Warrior Lady',
    'D.D. Assailant',
    'Newdoria',
    'Blast Sphere',
    'Zaborg the Thunder Monarch',
    'Armed Dragon LV5',
    'Armed Dragon LV7',
    'Tribe-Infecting Virus',
    'Barrel Dragon',
    'Kaiser Glider',
    'Doomcaliber Knight',
    'Dark Dust Spirit',
    'Dark Core',
    'Soul Taker',
    'Chaos End',
    'Last Day of Witch',
    'Dark Cat with White Tail',
    'Major Riot',
    'Magical Marionette',
    'Blast Magician',
}
SPELLTRAP_REMOVAL = {
    'Mystical Space Typhoon',
    'Heavy Storm',
    "Harpie's Feather Duster",
    'Dust Tornado',
    'Giant Trunade',
    'Malevolent Catastrophe',
    'Remove Trap',
    'Dark Magic Attack',
    'Spiritualism',
    'Breaker the Magical Warrior',
    'Mobius the Frost Monarch',
    'Swarm of Locusts',
    'Spell Shattering Arrow',
    'Spell Purification',
    'A Wingbeat of Giant Dragon',
    'Arcane Archer of the Forest',
    'Byser Shock',
    'Disarmament',
    'Driving Snow',
    'Gryphon Wing',
    'Gust',
    'Hannibal Necromancer',
    'Infernal Flame Emperor',
    'Lady Ninja Yae',
    'Malice Dispersion',
    'Moisture Creature',
    'Order to Smash',
    'Reaper of the Cards',
    'Trap Master',
    'Tornado Bird',
    'Sacred Phoenix of Nephthys',
    'Dicephoon',
}
REMOVAL_BOTH = {
    'Raigeki Break',
    'Phoenix Wing Wind Blast',
    'Final Destiny',
    'Blast with Chain',
    'Snipe Hunter',
    'Granmarg the Rock Monarch',
    'Chaos Emperor Dragon - Envoy of the End',
    'XYZ-Dragon Cannon',
    'Fiber Jar',
    'Blowback Dragon',
    'Elemental Burst',
    'Fish and Kicks',
    'Fuh-Rin-Ka-Zan',
    'Gandora the Dragon of Destruction',
    'Levia-Dragon - Daedalus',
    'Mega Ton Magical Cannon',
    'Ojama Delta Hurricane!!',
    'Orca Mega-Fortress of Darkness',
    'The Wicked Eraser',
}
# More of the 'jar' category's named cards.
GREED = {'Pot of Greed', 'Jar of Greed', 'Reckless Greed', 'Chaos Greed', 'Goblin of Greed'}
# 'book' category: these cards besides every card with "Book" in its name.
BOOKCASTER = {
    'Royal Magical Library',
    'Skilled Dark Magician',
    'Apprentice Magician',
    'Magical Dimension',
    'Mage Power',
    'Diffusion Wave-Motion',
    'Pitch-Black Power Stone',
    "Magician's Circle",
    'Skilled White Magician',
    'Old Vindictive Magician',
    'Magical Marionette',
    'Dark Magic Curtain',
    'Book of Secret Arts',
    "Magician's Valkyria",
}
# 'shield' category: these cards besides every card with "Shield" in its name.
DEFENSE = {
    'Labyrinth Wall',
    'Stone Statue of the Aztecs',
    'Gear Golem the Moving Fortress',
    'The Dark Door',
    'Stumbling',
    'Light of Intervention',
    'Giant Soldier of Stone',
    'Mystical Elf',
    'Nimble Momonga',
}
# 'cyber' category: these cards besides every card with "Cyber" in its name.
MACHINE_SUPPORT = {
    'Limiter Removal',
    'Machine Conversion Factory',
    'Jinzo',
    'Slot Machine',
    'Blowback Dragon',
    'Barrel Dragon',
    'Gradius',
    'X-Head Cannon',
    'XYZ-Dragon Cannon',
    'XY-Dragon Cannon',
}
# 'chaos' category: exactly these cards (is_core picks out its core members).
CHAOS_SUPPORT = {
    'Kycoo the Ghost Destroyer',
    'D.D. Warrior Lady',
    'D.D. Assailant',
    'Soul Release',
    'Disappear',
    'Bazoo the Soul-Eater',
    'Soul Absorption',
    'Soul Resurrection',
    'Shining Angel',
    'Senju of the Thousand Hands',
}
SPIRIT_SUPPORT = {
    'Book of Moon',
    'Book of Taiyou',
    'Desert Sunlight',
    'Swords of Revealing Light',
    'Ceasefire',
    'Sangan',
    'Witch of the Black Forest',
    'Mystic Tomato',
    'Giant Rat',
}
# The XZ and YZ fusions joined XYZ and XY on 2026-11-11 (user): all four XYZ fusions count as Union support.
UNION_SUPPORT = {
    'Frontline Base',
    'Combination Attack',
    'Formation Union',
    'X-Head Cannon',
    'XYZ-Dragon Cannon',
    'XY-Dragon Cannon',
    'XZ-Tank Cannon',
    'YZ-Tank Dragon',
    'Gradius',
    'Slot Machine',
    'Blowback Dragon',
    'Barrel Dragon',
}
ARCHFIEND_SUPPORT = {
    'Axe of Despair',
    'Pandemonium',
    'Falling Down',
    "Archfiend's Oath",
    'A Deal with Dark Ruler',
    'Call of the Haunted',
    'Backup Soldier',
    'Dark Necrofear',
}
RACE_SUPPORT = {
    'Warrior': {
        'Reinforcement of the Army',
        'Command Knight',
        'The A. Forces',
        'Marauding Captain',
        'Freed the Matchless General',
        'Buster Blader',
        'Exiled Force',
        'D.D. Assailant',
        'Goblin Attack Force',
        'Karate Man',
        'Hayabusa Knight',
        'Rocket Warrior',
        'Kojikocy',
        'Rude Kaiser',
        'The Warrior Returning Alive',
    },
    'Fiend': {
        'Pandemonium',
        "Archfiend's Oath",
        'A Deal with Dark Ruler',
        'Dark Necrofear',
        'Contract with the Dark Master',
        'Dark Energy',
    },
    'Dragon': {
        'Stamping Destruction',
        'Burst Breath',
        "Dragon's Rage",
        'Super Rejuvenation',
        'The Flute of Summoning Dragon',
        'Dragon Treasure',
        'Mountain',
        'A Wingbeat of Giant Dragon',
    },
    'Spellcaster': {
        'Magical Dimension',
        'Diffusion Wave-Motion',
        'Dark Magic Curtain',
        'Dark Magic Attack',
        'Thousand Knives',
        "Magician's Circle",
        'Pitch-Black Power Stone',
        'Royal Magical Library',
        'Yami',
        'Book of Secret Arts',
        'Sword of Dark Destruction',
    },
    'Machine': {
        'Limiter Removal',
        'Machine Conversion Factory',
        'Combination Attack',
        'Formation Union',
        'Metalmorph',
        'Amplifier',
    },
    'Zombie': {'Book of Life', 'Call of the Mummy', 'Soul Resurrection'},
    'Aqua': {'Umi', 'A Legendary Ocean', 'Tornado Wall', 'Salvage', 'Aqua Chorus'},
    'Fish': {'Umi', 'A Legendary Ocean', 'Tornado Wall', 'Salvage', 'Aqua Chorus'},
    'Sea Serpent': {
        'Levia-Dragon - Daedalus',
        'A Legendary Ocean',
        'Umi',
        'Salvage',
        'Tornado Wall',
        'Aqua Chorus',
        'Star Boy',
        'Mermaid Knight',
        'Mother Grizzly',
        'Electric Snake',
    },
    'Fairy': {'Cestus of Dagla', 'Shine Palace', 'Soul of Purity and Light'},
    'Insect': {'Insect Armor with Laser Cannon', 'Insect Barrier', 'Multiplication of Ants', 'DNA Surgery'},
    'Dinosaur': {'Molten Destruction', 'Wasteland'},
    'Thunder': {'Luminous Spark'},
    'Plant': {'Forest', 'The World Tree', 'Plant Food Chain'},
    'Pyro': {'Molten Destruction', 'Little Chimera', 'Backfire'},
    'Winged Beast': {'Mountain', 'Rising Air Current', 'Follow Wind'},
}
ATTR_SUPPORT = {
    'DARK': {'Mystic Plasma Zone', 'Yami', 'Dark Energy', 'Dark Necrofear'},
    'LIGHT': {'Luminous Spark', 'Soul of Purity and Light', 'Cestus of Dagla', 'Shine Palace'},
    'EARTH': {'Gaia Power', 'Wasteland'},
    'WIND': {'Rising Air Current', 'Follow Wind'},
    'WATER': {'Umi', 'A Legendary Ocean', 'Salvage', 'Tornado Wall', 'Aqua Chorus'},
    'FIRE': {'Molten Destruction', 'Little Chimera', 'Backfire'},
}
# 'equip' category: cards it holds besides Equip Spells (EDOPro type bit 0x40000), such as the equip Traps.
EQUIPTRAP = {'Metalmorph', 'Blast with Chain', 'Kunai with Chain', 'Nightmare Wheel', 'Mask of the Accursed'}
# 'exodia' category, with DRAW and NORMAL_RECOVERY; also its core cards (CORE_EXTRA).
EXODIA_SET = {
    'Exodia the Forbidden One',
    'Exodia Necross',
    'Contract with Exodia',
    'Right Arm of the Forbidden One',
    'Left Arm of the Forbidden One',
    'Right Leg of the Forbidden One',
    'Left Leg of the Forbidden One',
}
# 'control' category: cards that count although their text lacks the control wording matches() looks for.
CONTROL_EXTRA = {'Autonomous Action Unit', 'Lava Golem', 'Soul Exchange'}
# One shared theme list is rolled for every opponent on the encounter screen.

# Category key -> the name the player sees. Mods can rename entries (apply_mod_categories); saved runs store the key.
LABELS = {
    'lowlevel': 'Level 2 and lower monsters',
    'midlevel': 'Level 3-4 monsters',
    'highlevel': 'Level 5-6 monsters',
    'toplevel': 'Level 7+ monsters',
    'spirit': 'Spirit monsters',
    'union': 'Union monsters',
    'fusion': 'Fusion monsters and Fusion Spells',
    'equip': 'Equip Spells and equip Traps',
    'gambling': 'Gambling cards',
    'field': 'Field Spells',
    'normal_trap': 'Normal Traps',
    'draw': 'Card draw',
    'burn': 'Burn damage',
    'heal': 'Life point recovery',
    'stall': 'Defensive stalls',
    'pierce': 'Piercing damage',
    'harpie': 'Harpie cards',
    'gravekeeper': 'Gravekeeper cards',
    'darkmagician': 'Dark Magician cards',
    'exodia': 'Exodia pieces',
    'darkscorpion': 'Dark Scorpion cards',
    'guardian': 'Guardian monsters and equipment',
    'goblin': 'Goblin cards',
    'magician': 'Magician cards',
    'dragon': 'Dragon monsters',
    'warrior': 'Warrior monsters',
    'zombie': 'Zombie monsters',
    'machine': 'Machine monsters',
    'jar': 'Jars and pots',
    'hole': 'Staple Traps',
    'book': 'Book cards',
    'sword': 'Sword cards',
    'shield': 'Shield cards',
    'cyber': 'Cyber cards',
    'chaos': 'Chaos cards',
    'archfiend': 'Archfiend cards',
    'insect': 'Insect monsters',
    'aqua': 'Aqua monsters',
    'FIRE': 'FIRE monsters',
    'WATER': 'WATER monsters',
    'EARTH': 'EARTH monsters',
    'WIND': 'WIND monsters',
    'LIGHT': 'LIGHT monsters',
    'DARK': 'DARK monsters',
    'toon': 'Toon cards',
    'amazoness': 'Amazoness monsters',
    'negation': 'Negation cards',
    'destruction': 'Destruction cards',
    'graveyard': 'Graveyard cards',
    'bounce': 'Hand return cards',
    'control': 'Monster control cards',
    'banish': 'Banish cards',
    'discard': 'Discard cards',
    'summon': 'Summoning cards',
    'normal_spell': 'Normal Spells',
    'ritual': 'Ritual Monsters and Ritual Spells',
    'normal': 'Normal Monsters',
    'effect': 'Effect Monsters',
    'flip': 'Flip Effect Monsters',
    'continuous': 'Continuous Spells and Traps',
    'quick_counter': 'Quick-Play Spells and Counter Traps',
}


# Every monster Type/Attribute represented in the card database can be rolled,
# except Divine-Beast: it is retired because DIVINE already covers the same Gods.
MONSTER_TYPES = (
    'Aqua',
    'Beast',
    'Beast-Warrior',
    'Dinosaur',
    'Dragon',
    'Fairy',
    'Fiend',
    'Fish',
    'Insect',
    'Machine',
    'Plant',
    'Pyro',
    'Reptile',
    'Rock',
    'Sea Serpent',
    'Spellcaster',
    'Thunder',
    'Warrior',
    'Winged Beast',
    'Zombie',
)
ATTRIBUTES = ('LIGHT', 'DARK', 'EARTH', 'WIND', 'WATER', 'FIRE', 'DIVINE')
# "X cards", not "X monsters" (user, Dec 10, like "Toon cards"): every Type/Attribute shelf also holds the Spells and Traps
# that support it (supports/matches below). Only the labels changed; the keys saved runs keep are the same, and
# normalize_reward gives old saves the new label.
LABELS.update({key: key + ' cards' for key in MONSTER_TYPES + ATTRIBUTES})
# Type/Attribute categories also accept any card whose text names that Type or
# Attribute (longest name wins, so "Winged Beast" never counts as "Beast").
_MENTION_PATTERN = re.compile(
    r'(?<![A-Za-z-])('
    + '|'.join(re.escape(n) for n in sorted(MONSTER_TYPES + ATTRIBUTES, key=len, reverse=True))
    + r')(?![A-Za-z])'
)


@functools.lru_cache(maxsize=4096)
def mentioned(text):
    """The Types and Attributes named anywhere in a card text (as a frozenset of category keys)."""
    return frozenset(match.group(1) for match in _MENTION_PATTERN.finditer(text or ''))


# A card that only names a Type or Attribute to weaken it is not support for it (Discord 2026-11-12: Star Boy, a WATER
# monster that lowers FIRE monsters' ATK, was offered as a FIRE monster). Each clause naming it is checked on its own.
_CLAUSES = re.compile(r'[.;,]|\band\b|\bwhile\b')
_HARM = re.compile(
    r'\b(lose|loses|lost|decrease|decreases|decreased|reduce|reduces|halve|halved|halves)\b|\bdestroy(?!ed)|\bdestroy all\b',
    re.I,
)


@functools.lru_cache(maxsize=4096)
def supported(text):
    """Like mentioned(), but skips Types/Attributes the card only names to hurt them (see _HARM)."""
    good = set()
    for clause in _CLAUSES.split(text or ''):
        if not _HARM.search(clause) or re.search(
            r'cannot be destroyed|is not destroyed|are not destroyed', clause, re.I
        ):
            good |= mentioned(clause)
    return frozenset(good)


# DIVINE is deliberately scarce and carries two iconic supporting Spell Cards.
DIVINE_SUPPORT = {'Solemn Judgment', 'Swords of Revealing Light'}
DIVINE_WEIGHT = 0.12  # chance weight of the DIVINE category against 1.0 for every other one (see reward_weights)
FIELD_SUPPORT = {
    'Terraforming',
    'An Owl of Luck',
    'Magic Reflector',
    'Maiden of the Aqua',
    'Forgotten Temple of the Deep',
    'Amphibious Bugroth MK-3',
    'Cannonball Spear Shellfish',
    'Deepsea Warrior',
    "Gravekeeper's Assailant",
    "Gravekeeper's Chief",
    'Levia-Dragon - Daedalus',
    'Mermaid Knight',
    'Royal Tribute',
    'The Legendary Fisherman',
    'Tornado Wall',
    'Torpedo Fish',
    'Ocean Dragon Lord - Neo-Daedalus',
    'A Cat of Ill Omen',
    'Rite of Spirit',
}
LABELS['field'] = 'Field Spells and Support'
LABELS['monster_removal'] = 'Monster Removal'
LABELS['spelltrap_removal'] = 'Spell & Trap Removal'
LABELS['direct'] = 'Direct Attacks'
DIRECT_ATTACKS = {
    "Alligator's Sword Dragon",
    'Amphibious Bugroth MK-3',
    'Black Tyranno',
    'Blue-Eyes Toon Dragon',
    'Checkmate',
    'Dark Scorpion Combination',
    'Decayed Commander',
    'Delta Attacker',
    'Drillago',
    'Gear Golem the Moving Fortress',
    'Jinzo #7',
    'Jowls of Dark Demise',
    'Kiryu',
    'Leghul',
    'Manga Ryu-Ran',
    'Mucus Yolk',
    'Mystic Lamp',
    'Nightmare Horse',
    'Ooguchi',
    'Opti-Camouflage Armor',
    "Queen's Double",
    'Rainbow Flower',
    'Reaper on the Nightmare',
    'Rocket Jumper',
    "Sebek's Blessing",
    'Secret Pass to the Treasures',
    'Servant of Catabolism',
    'Shooting Star Bow - Ceal',
    'Spirit Reaper',
    'Toon Cannon Soldier',
    'Toon Dark Magician Girl',
    'Toon Gemini Elf',
    'Toon Goblin Attack Force',
    'Toon Masked Sorcerer',
    'Toon Mermaid',
    'Toon Summoned Skull',
    'Overpowering Eye',
    'Silent Swordsman LV5',
    'Ancient Dragon',
    'Shadowslayer',
    'Raging Flame Sprite',
}

# Category rework (user, 2026-11-26): Piercing joins Direct Attacks; "Staple Traps" becomes a general staples list and
# gains Staple Spells and Staple Monsters; Normal Spells/Traps become every Spell (but Ritual Spells) and every Trap;
# Exodia, Special Summons and the new LV, Tribute Summon, Spell Counter, Token, Deck searcher, Blue-Eyes, Ninja, Chaos
# and Ojama categories. Chaos, Ojama and Deck searchers were retired word buckets; they are real categories again.
LABELS.update(
    {
        'direct': 'Piercing and direct attacks',
        'exodia': 'Exodia',
        'summon': 'Special Summons',
        'staple_trap': 'Staple Traps',
        'staple_spell': 'Staple Spells',
        'staple_monster': 'Staple Monsters',
        'spell': 'Spells',
        'trap': 'Traps',
        'lv': 'LV monsters',
        'tribute': 'Tribute Summons',
        'spell_counter': 'Spell Counters',
        'token': 'Tokens',
        'search': 'Deck searchers',
        'blueeyes': 'Blue-Eyes cards',
        'ninja': 'Ninja cards',
        'chaos': 'Chaos cards',
        'ojama': 'Ojama cards',
    }
)
# Retire arbitrary word buckets; old saves keep their pack and gain a useful theme.
# {old category key: the key it becomes}; normalize_reward/normalize_run apply it to saved runs, and matches() and
# focus_weight() map old keys the same way.
RETIRED_THEMES = {
    'sword': 'equip',
    'shield': 'stall',
    'book': 'Spellcaster',
    'magician': 'Spellcaster',
    'goblin': 'gambling',
    'cyber': 'Machine',
    'quickplay': 'quick_counter',
    'counter': 'quick_counter',
    'battle': 'Warrior',
    'Divine-Beast': 'DIVINE',
    'pierce': 'direct',
    'hole': 'staple_trap',
    'normal_spell': 'spell',
    'normal_trap': 'trap',
}
RETIRED_THEMES.update({key.lower(): key for key in MONSTER_TYPES if key.lower() in LABELS and key.lower() != key})
for _key in RETIRED_THEMES:
    LABELS.pop(_key, None)
# Divine-Beast keeps a label for race coverage, but is never offered as a reward.
LABELS['Divine-Beast'] = 'Divine-Beast cards'
NON_REWARD_KEYS = frozenset({'Divine-Beast'})


def normalize_reward(reward):
    """A saved reward {key, label, pack} with a retired key replaced and its label refreshed."""
    result = dict(reward)
    if result.get('key') in RETIRED_THEMES:
        result['key'] = RETIRED_THEMES[result['key']]
    if result.get('key') in LABELS:
        result['label'] = LABELS[result['key']]
    return result


def normalize_run(run):
    """Upgrades the categories stored in a loaded run (bias, shop reward, encounter rewards, Tag shop rewards)."""
    run['bias'] = RETIRED_THEMES.get(run.get('bias', ''), run.get('bias', ''))
    if run.get('shop_reward'):
        run['shop_reward'] = normalize_reward(run['shop_reward'])
    if 'route_rewards' in run:
        run['route_rewards'] = {opponent: normalize_reward(reward) for opponent, reward in run['route_rewards'].items()}
    if run.get('tag_shop_rewards'):
        run['tag_shop_rewards'] = [normalize_reward(reward) for reward in run['tag_shop_rewards']]


def tag_featured(cards, rewards, rng, boost=None):
    """Tag shop: 5 featured cards for the team's two categories. Three A offers, then two B offers; reserve scarce matches before overlaps. `boost` is the Decks' card weighting
    ({card id: multiplier}); broad categories use it on their deck-weighted slots (deck_weighted_slots)."""
    pools = [[card for card in cards if matches(card, reward['key'])] for reward in rewards]
    # Five shelf slots: slots 0-2 draw from the first category's pool, slots 3-4 from the second's.
    slots = [pools[0]] * 3 + [pools[1]] * 2
    keys = [rewards[0]['key']] * 3 + [rewards[1]['key']] * 2
    weighted = [i < deck_weighted_slots(keys[0], 3) for i in range(3)] + [
        i < deck_weighted_slots(keys[1], 2) for i in range(2)
    ]
    boost = boost or {}
    # Fill the slot with the fewest candidates first, so a scarce category is not left with nothing (backtracking below).
    order = sorted(range(5), key=lambda i: len(slots[i]))
    chosen = [None] * 5
    used = set()

    def choose(depth):
        if depth == 5:
            return True
        i = order[depth]
        available = [card for card in slots[i] if card['id'] not in used]
        available.sort(
            key=lambda c: (
                # Weighted random order without replacement: random() ** (1 / weight) sorted high-first.
                rng.random()
                ** (
                    1
                    / (
                        card_rarity.weight(c['id'])
                        * focus_weight(c, keys[i])
                        * (boost.get(c['id'], 1.0) if weighted[i] else 1.0)
                    )
                )
            ),
            reverse=True,
        )
        for card in available:
            chosen[i] = card
            used.add(card['id'])
            if choose(depth + 1):
                return True
            used.remove(card['id'])
        return False

    if choose(0):
        return chosen
    # A locked/narrow collection may have fewer distinct matches than slots.
    # Repeat matching offers before falling back to unrelated unlocked stock.
    chosen = []
    for pool in slots:
        pool = pool or cards
        unused = [card for card in pool if card['id'] not in {picked['id'] for picked in chosen}]
        options = unused or pool
        chosen.append(rng.choices(options, weights=[card_rarity.weight(card['id']) for card in options], k=1)[0])
    return chosen


def reward_keys():
    """Every category that can be rolled as a reward."""
    return [key for key in sorted(LABELS) if key not in NON_REWARD_KEYS]


def reward_weights(keys):
    """How likely each key is to be rolled: DIVINE rarely, the rest equally."""
    return [DIVINE_WEIGHT if key == 'DIVINE' else 1.0 for key in keys]


def reward_pack(index):
    """The opponent's guaranteed pack. Ryou Bakura ('RANDOM'), Copycat ('COPY') and the Dueling Engine ('ENGINE') have no
    pack of their own, and neither do the Ultimate Collectors who played them (NotUrDaddy plays Bakura): v0.2.33 crashed
    on 'RANDOM' after beating NotUrDaddy and then on every load (itch report, 2026-11-14). Like Bakura's own starting
    packs, they get any non-shop booster, fixed per opponent so it never changes between loads."""
    pack = CHARACTERS[index]['pack']
    if pack in PACK_BY_ID:
        return pack
    from content import PACKS

    pool = sorted(
        booster['id'] for booster in PACKS if not booster.get('shop_chance') and not booster.get('draft_only')
    )
    return random.Random(f'reward-pack-{index}').choice(pool)


def reward_for(index, rng=None):
    """The default reward of opponent `index`: a rolled category plus that opponent's guaranteed pack. The seed is the
    index, so it is the same every time unless a caller passes its own rng."""
    # One shared list for every opponent; the opponent only fixes the guaranteed pack.
    rng = rng or random.Random(index)
    keys = reward_keys()
    key = rng.choices(keys, weights=reward_weights(keys), k=1)[0]
    pack = reward_pack(index)
    if PACK_BY_ID[pack].get('draft_only'):
        pack = PACK_BY_ID[pack].get('reward_pack', 'EN-MFC')
    return dict(key=key, label=LABELS.get(key, key + ' monsters'), pack=pack)


# Effect pools are curated from card text, not printed rarity or loose keywords.
# Include the latest expansion while keeping unrelated filler out of each theme.
DRAW -= {
    'White Magical Hat',
    'Don Zaloog',
    'Sasuke Samurai',
    "Robbin' Goblin",
    "Robbin' Zombie",
    "Gravekeeper's Vassal",
}
DRAW |= {
    'Good Goblin Housekeeping',
    'Dark Mimic LV1',
    'Dark Mimic LV3',
    'Lighten the Load',
    'Necklace of Command',
    'Spiral Spear Strike',
    'Fuh-Rin-Ka-Zan',
}
BURN -= {'Meteorain', 'Fairy Meteor Crush'}
BURN |= {
    'Mecha-Dog Marron',
    'Abare Ushioni',
    'Poison Fangs',
    'D.D. Dynamite',
    'Thestalos the Firestorm Monarch',
    'Ultimate Baseball Kid',
    'Inferno Fire Blast',
    'Greed',
    'Cemetary Bomb',
    'Castle Gate',
    'Goblin Thief',
    "Van'Dalgyon the Dark Dragon Lord",
}
HEAL -= {'Cure Master', 'Fire Princess', 'Des Dendle', 'Mushroom Man #2'}
HEAL |= {'Spell Absorption', 'Draining Shield', 'Mystik Wok', 'Goblin Thief'}
SEARCH -= {'Slate Warrior', 'Frontline Base', 'Vampire Lady'}
SEARCH |= {
    'Green Gadget',
    'Red Gadget',
    'Yellow Gadget',
    'Manju of the Ten Thousand Hands',
    'Senju of the Thousand Hands',
    'Sonic Bird',
    'Thunder Dragon',
    'Masked Dragon',
    'Hyena',
    'Rescue Cat',
    'Summoner Monk',
}
SUMMON -= {'Sangan', 'Witch of the Black Forest', 'Slate Warrior', 'Magical Merchant', 'Vampire Lady'}
SUMMON |= {
    'Hyena',
    'Rescue Cat',
    'Masked Dragon',
    'Summoner Monk',
    'The Creator',
    'The Creator Incarnate',
    'Machine Duplication',
    'Beast Soul Swap',
    'Fulfillment of the Contract',
    'Re-Fusion',
    'Centrifugal Field',
    'Fox Fire',
    "Black Dragon's Chick",
    'Level Up!',
    'Two-Man Cell Battle',
    'Kaibaman',
    'Vampire Genesis',
    'The Tricky',
    'Tricky Spell 4',
    "Vampire's Curse",
    'Familiar Knight',
    'Return from the Different Dimension',
    'Watapon',
    'Dark Mimic LV1',
    'Ultimate Insect LV1',
    'Ultimate Insect LV3',
    'Ultimate Insect LV5',
    'Horus the Black Flame Dragon LV4',
    'Horus the Black Flame Dragon LV6',
    'Mystic Swordsman LV4',
    'Armed Dragon LV3',
    'Armed Dragon LV5',
    "Van'Dalgyon the Dark Dragon Lord",
}
# Replaces the first PIERCE list near the top of the file; only this later list is in use (see matches, key 'direct').
PIERCE = {
    'Fairy Meteor Crush',
    'Spear Dragon',
    'Airknight Parshath',
    'Mad Sword Beast',
    'Dark Driceratops',
    'Meteorain',
}
NEGATION |= {
    'A-Team: Trap Disposal Unit',
    'Horus the Black Flame Dragon LV8',
    'Silent Swordsman LV7',
    'Sorcerer of Dark Magic',
    'Rare Metalmorph',
    'Arcana Knight Joker',
    'Element Doom',
    'Element Soldier',
}
FUSION_SUPPORT = {
    'Polymerization',
    'Fusion Sage',
    'Fusion Gate',
    'Metamorphosis',
    'De-Fusion',
    'King of the Swamp',
    'The Light - Hex-Sealed Fusion',
    'The Dark - Hex-Sealed Fusion',
    'The Earth - Hex-Sealed Fusion',
    'Re-Fusion',
    'Centrifugal Field',
}
LABELS['fusion'] = 'Fusion monsters and support'

# Staples (user, 2026-11-26): the cards most Decks of this era would play, replacing the old Trap Hole list.
STAPLE_TRAPS = {
    'Mirror Force',
    'Torrential Tribute',
    'Bottomless Trap Hole',
    'Trap Hole',
    'Acid Trap Hole',
    'Sakuretsu Armor',
    'Magic Cylinder',
    'Call of the Haunted',
    'Ring of Destruction',
    'Solemn Judgment',
    'Magic Jammer',
    'Seven Tools of the Bandit',
    'Dust Tornado',
    'Compulsory Evacuation Device',
    'Royal Decree',
    'Waboku',
    'Negate Attack',
    'Threatening Roar',
    'Draining Shield',
    'Widespread Ruin',
    'Horn of Heaven',
    'Trap Dustshoot',
    'Reckless Greed',
    'Imperial Order',
    'Royal Oppression',
    'Deck Devastation Virus',
    'Crush Card Virus',
    'Ceasefire',
    'Gravity Bind',
    'Ultimate Offering',
    'Spellbinding Circle',
    'Shadow Spell',
    'Michizure',
    'Jar of Greed',
    'Return from the Different Dimension',
    'Mind Crush',
    'Bottomless Shifting Sand',
    'Magic Drain',
    'Skill Drain',
    'Raigeki Break',
    'Phoenix Wing Wind Blast',
    'Mask of Restrict',
    'Time Seal',
    'Trap Jammer',
    'Judgment of Anubis',
    'Spell Shield Type-8',
    'Magical Arm Shield',
    'Metalmorph',
    'Divine Wrath',
    "Robbin' Goblin",
    'Kunai with Chain',
    'Two-Pronged Attack',
    'Enchanted Javelin',
    'Mirror Wall',
    'Blast Held by a Tribute',
}
STAPLE_SPELLS = {
    'Pot of Greed',
    'Graceful Charity',
    'Raigeki',
    'Dark Hole',
    'Heavy Storm',
    "Harpie's Feather Duster",
    'Mystical Space Typhoon',
    'Monster Reborn',
    'Premature Burial',
    'Change of Heart',
    'Snatch Steal',
    'Swords of Revealing Light',
    'Delinquent Duo',
    'Confiscation',
    'The Forceful Sentry',
    'Painful Choice',
    'Card Destruction',
    'Upstart Goblin',
    'Nobleman of Crossout',
    'Smashing Ground',
    'Fissure',
    'Book of Moon',
    'Scapegoat',
    'Giant Trunade',
    'Brain Control',
    'Lightning Vortex',
    'Reinforcement of the Army',
    'Enemy Controller',
    'Mage Power',
    'United We Stand',
    'Megamorph',
    'Axe of Despair',
    'Shrink',
    'Creature Swap',
    'Limiter Removal',
    'Level Limit - Area B',
    'Messenger of Peace',
    'Mirage of Nightmare',
    'Magical Mallet',
    'Hammer Shot',
    'Soul Exchange',
    'Tribute to the Doomed',
    'Emergency Provisions',
    'Mass Driver',
    'Gold Sarcophagus',
    'Card of Safe Return',
    'Shield Crush',
    'Rush Recklessly',
    'Black Pendant',
    'Monster Recovery',
    'Swords of Concealing Light',
    'Heart of the Underdog',
    'Terraforming',
    'Big Bang Shot',
    'Offerings to the Doomed',
    'Polymerization',
    'Reload',
    'Different Dimension Capsule',
    'The Shallow Grave',
    'Malevolent Nuzzler',
}
STAPLE_MONSTERS = {
    'Sangan',
    'Witch of the Black Forest',
    'Breaker the Magical Warrior',
    'Jinzo',
    'Black Luster Soldier - Envoy of the Beginning',
    'Chaos Emperor Dragon - Envoy of the End',
    'Tribe-Infecting Virus',
    'Exiled Force',
    'D.D. Warrior Lady',
    'Spirit Reaper',
    'Magician of Faith',
    'Morphing Jar',
    'Cyber Jar',
    'Sinister Serpent',
    'Mystic Tomato',
    'Giant Rat',
    'Shining Angel',
    'Airknight Parshath',
    'Asura Priest',
    'Kycoo the Ghost Destroyer',
    'Tsukuyomi',
    'Yata-Garasu',
    'Dark Magician of Chaos',
    'Injection Fairy Lily',
    'Thousand-Eyes Restrict',
    'Fiber Jar',
    'Night Assailant',
    'Magical Scientist',
    'Mystic Swordsman LV2',
    'Don Zaloog',
    'Snipe Hunter',
    'Berserk Gorilla',
    'Abyss Soldier',
    'Sasuke Samurai #4',
    'Old Vindictive Magician',
    'Twin-Headed Behemoth',
    'Zaborg the Thunder Monarch',
    'Mobius the Frost Monarch',
    'Granmarg the Rock Monarch',
    'Thestalos the Firestorm Monarch',
    'Raiza the Storm Monarch',
    'Caius the Shadow Monarch',
    'D.D. Assailant',
    "Gravekeeper's Spy",
    'Marshmallon',
    'Spear Dragon',
    'Blade Knight',
    'Mask of Darkness',
    'Penguin Soldier',
    'Man-Eater Bug',
    'Nimble Momonga',
    'Reflect Bounder',
    'Newdoria',
    'Chaos Sorcerer',
    'Mataza the Zapper',
    'Gemini Elf',
    'Vorse Raider',
    'Summoned Skull',
    'Big Shield Gardna',
    'Des Lacooda',
    'Blowback Dragon',
    'Lava Golem',
    'Morphing Jar #2',
    'Sacred Phoenix of Nephthys',
    'Command Knight',
    'Marauding Captain',
    'Kuriboh',
    'Blast Sphere',
    'UFO Turtle',
    'Mother Grizzly',
    'Flying Kamakiri #1',
    "Van'Dalgyon the Dark Dragon Lord",
    'Nobleman-Eater Bug',
    'Banisher of the Light',
    'Manju of the Ten Thousand Hands',
    'Senju of the Thousand Hands',
    'Ninja Grandmaster Sasuke',
    'Freed the Matchless General',
    'Total Defense Shogun',
}
# Exodia (user, 2026-11-26): the pieces, Exodia Necross, Exxod and Contract with Exodia, plus the draw cards and the cards
# that add Normal Monsters (the four limbs) from the GY to the hand.
NORMAL_RECOVERY = {'Dark Factory of Mass Production', 'Backup Soldier', 'Monster Reincarnation'}
# Hand return and Discard are a little narrower (user, 2026-11-26, 10-20% thinner): Spirits that only return themselves
# and Equips that do, and removal/negation cards whose only discard is their cost.
BOUNCE_EXCLUDE = {
    'Asura Priest',
    'Yata-Garasu',
    'Tsukuyomi',
    'Dark Dust Spirit',
    'Inaba White Rabbit',
    'Maharaghi',
    'Susa Soldier',
    'Great Long Nose',
    'Fushi No Tori',
    'Yamata Dragon',
    'Butterfly Dagger - Elma',
    'Regenerating Mummy',
}
# Left out of the 'discard' category: cards that discard only as the cost of another effect (negation, removal).
DISCARD_EXCLUDE = {
    'Arcana Knight Joker',
    'Dark Core',
    'Divine Wrath',
    'Final Destiny',
    'Magic Jammer',
    'Malice Dispersion',
    'Raigeki Break',
    'Snipe Hunter',
    'Spell Purification',
    'Tribe-Infecting Virus',
    'Tribute to the Doomed',
    'Lightning Vortex',
    'Phoenix Wing Wind Blast',
    'Spell Vanishing',
}
# Card text of a Deck searcher ('search' category) and of a card that mentions Tokens ('token' category).
_SEARCH = re.compile(
    r"from your Deck to your hand|add (?:1|one|up to \w+) [^.]*?from your Deck|take 1 [^.]*from your Deck", re.I
)
_TOKEN = re.compile(r'\bTokens?\b')
# Cards that only stop Tributes for a Tribute Summon (Scapegoat, Ojama Trio...) are not Tribute Summon cards.
_NO_TRIBUTE = re.compile(r'cannot be Tributed for a Tribute Summon|cannot be used as a Tribute')

# Guardian shelves keep every card named "Guardian" but favour the archetype: the six Guardians and their Equip Spells
# weigh x6, so on average about 1 of the 5 featured cards is outside it (0-2 on 95% of shelves). User, 2026-11-20,
# after Eriko's Discord report of a shelf of Celtic/Gate/Throne Room Guardians and Shine Palace.
GUARDIAN_ARCHETYPE = {
    'Guardian Baou',
    'Guardian Ceal',
    'Guardian Elma',
    'Guardian Grarl',
    "Guardian Kay'est",
    'Guardian Tryce',
}
# Every archetype shelf works the same way since 2026-11-26 (user, after Discord: "Harpie cards" offered any Winged Beast,
# Dark Scorpion and Amazoness random Warriors, "Jars and pots" loose draw cards). The support extras stay in the pool,
# but the archetype's own cards weigh x6: a card whose name has the archetype, or whose text names it in quotes ("Harpie
# Lady", "Toon World"), plus the hand picks below. Those core cards always join the pool, so Toon World, Dark Paladin
# and Elegant Egotist are now offered too.
FOCUS_WEIGHT = GUARDIAN_FOCUS_WEIGHT = 6
# Shelves whose extras outnumber the core weigh it more, so each averages about 1 off-theme card in 5 like Guardian.
FOCUS_WEIGHTS = {'harpie': 12, 'exodia': 14, 'jar': 9, 'darkscorpion': 8, 'ojama': 12}
# Words that make a card a core member of an archetype category (is_core): in its name, or quoted in its text.
CORE_WORDS = {
    'harpie': ('Harpie',),
    'darkscorpion': ('Dark Scorpion',),
    'amazoness': ('Amazoness',),
    'gravekeeper': ('Gravekeeper', 'Necrovalley'),
    'darkmagician': ('Dark Magician',),
    'archfiend': ('Archfiend',),
    'toon': ('Toon',),
    'jar': ('Jar', 'Pot'),
    'blueeyes': ('Blue-Eyes',),
    'chaos': ('Chaos', 'Black Luster'),
    'ojama': ('Ojama',),
}
# CORE_WORDS as regexes: in a card name, and quoted in a card text.
CORE_PATTERNS = {
    key: re.compile(r'\b(?:' + '|'.join(re.escape(w) for w in words) + r')\b') for key, words in CORE_WORDS.items()
}
CORE_QUOTED = {
    key: re.compile(r'"(?:' + '|'.join(re.escape(w) for w in words) + r')\b') for key, words in CORE_WORDS.items()
}
# Arsenal Summoner searches the Guardians (relic audit, user 2026-12-07); Guardian Arsenal already counted it.
CORE_EXTRA = {
    'darkscorpion': {'Don Zaloog'},
    'exodia': EXODIA_SET | {'Exxod, Master of The Guard'},
    'toon': {'Comic Hand'},
    'guardian': GUARDIAN_ARCHETYPE | {'Arsenal Summoner'},
}
# Official archetype set codes that add members whose English names lack the word (relic audit, user 2026-12-07): the "Chaos"
# archetype (0xcf) also holds Kamionwizard, Morphing Jar #2, Yellow Luster Shield, Black Magic Ritual and Chaosrider Gustaph
# by their OCG names.
CORE_SETS = {'chaos': (0xCF,)}


def _in_core_set(card, key):
    """Whether the card belongs to an official archetype by set code. A set code is a 16-bit archetype id (low 12 bits)
    plus subset bits above it, so both parts are compared."""
    return any(
        (int(setcode) & ARCHETYPE_ID_BITS) == (code & ARCHETYPE_ID_BITS) and (int(setcode) & code) == code
        for code in CORE_SETS.get(key, ())
        for setcode in card.get('data', {}).get('setcodes', [])
    )


# Gryphon Wing names "Harpie's Feather Duster" only to stop it.
CORE_EXCLUDE = {'harpie': {'Gryphon Wing'}}
# Categories that have core members.
CORE_KEYS = frozenset(CORE_WORDS) | frozenset(CORE_EXTRA)
_core_cache = {}


def is_core(card, key):
    """Whether the card is a core member of an archetype category (see FOCUS_WEIGHT); results are cached per card."""
    key = RETIRED_THEMES.get(key, key)
    if key not in CORE_KEYS or is_randomized(card):
        return False
    name = card['name']
    memo = (card.get('id'), name, key)
    if memo in _core_cache:
        return _core_cache[memo]
    if name in CORE_EXCLUDE.get(key, ()):
        out = False
    elif name in CORE_EXTRA.get(key, ()):
        out = True
    elif key == 'guardian':
        from archetype_relics import GUARDIAN_EQUIPS

        out = name in GUARDIAN_EQUIPS
    elif key == 'toon' and card['data']['type'] & TYPE_MONSTER and card['data']['type'] & TYPE_TOON:
        out = True
    elif key in CORE_PATTERNS:
        out = bool(
            CORE_PATTERNS[key].search(name)
            or CORE_QUOTED[key].search(card.get('desc') or '')
            or _in_core_set(card, key)
        )
    else:
        out = False
    _core_cache[memo] = out
    return out


# Type and Attribute shelves (user, 2026-11-26): Spells, Traps and monsters whose effect supports the Type or Attribute
# weigh a little more than plain monsters of it.
SUPPORT_WEIGHT = 1.5


def supports(card, key):
    """Whether a card supports a Type or Attribute category (its text, or a reviewed name list, names it as a helper)."""
    if key not in MONSTER_TYPES and key not in ATTRIBUTES:
        return False
    name = '' if is_randomized(card) else card['name']
    return (
        key in supported(card.get('desc'))
        or name in RACE_SUPPORT.get(key, ())
        or name in ATTR_SUPPORT.get(key, ())
        or (key == 'DIVINE' and name in DIVINE_SUPPORT)
    )


# Weak Normal Monsters (user, 2026-11-26): the Normal Monsters in the Stinkers pack weigh x0.5 on every featured shelf but
# Normal Monsters'.
WEAK_NORMAL_WEIGHT = 0.5
STINKERS_PACK = 'CUSTOM-STINKERS'  # the Stinkers pack's id in data/packs.json
_weak_normals = None


def weak_normal(card):
    """True for a Normal Monster that is in the Stinkers pack (type & 1 = monster, type & 16 = Normal in EDOPro)."""
    global _weak_normals
    if _weak_normals is None:
        pack = PACK_BY_ID.get(STINKERS_PACK) or {}
        _weak_normals = frozenset(pack.get('common', [])) | frozenset(pack.get('rare', []))
    card_type = card['data']['type']
    return bool(card_type & TYPE_MONSTER and card_type & TYPE_NORMAL) and card.get('id') in _weak_normals


def focus_weight(card, key):
    """How much more (or less) likely a card is to be featured on a `key` shelf: archetype cores, supporters and weak
    Normal Monsters change it; 1.0 for an ordinary card. campaign_expansion multiplies it into the shop draw."""
    key = RETIRED_THEMES.get(key, key)
    weight = FOCUS_WEIGHTS.get(key, FOCUS_WEIGHT) if is_core(card, key) else 1.0
    if supports(card, key):
        weight *= SUPPORT_WEIGHT
    if key != 'normal' and weak_normal(card):
        weight *= WEAK_NORMAL_WEIGHT
    return weight


# Broad shelves follow the Deck (user, 2026-11-26): their featured cards use the same Deck weighting as general stock
# (relic_affinity.card_multipliers), so even a "WATER monsters" shelf leans toward cards the Deck can use. Spells and Traps
# stay broad: 3 of their 5 featured cards follow the Deck, 2 are random. Archetype and effect categories are narrow
# enough already and keep their own pool.
DECK_WEIGHTED = (
    frozenset(MONSTER_TYPES)
    | frozenset(ATTRIBUTES)
    | frozenset(
        {
            'lowlevel',
            'midlevel',
            'highlevel',
            'toplevel',
            'normal',
            'effect',
            'flip',
            'fusion',
            'equip',
            'continuous',
            'banish',
            'discard',
            'graveyard',
            'destruction',
            'monster_removal',
        }
    )
)
PARTLY_DECK_WEIGHTED = {'spell': 3, 'trap': 3}


def deck_weighted_slots(key, count=5):
    """How many of a category's `count` featured cards use the Deck weighting."""
    key = RETIRED_THEMES.get(key, key)
    if key in PARTLY_DECK_WEIGHTED:
        return min(count, round(PARTLY_DECK_WEIGHTED[key] * count / 5))
    return count if key in DECK_WEIGHTED else 0


# Randomized cards in shop categories (itch, Xer7; user 2026-12-10: "put cards that are generated into fitting categories so
# that when the player chooses one they can show up there"). A randomized card (random_cards.py) borrows its name and art
# from real cards, so nothing here looks at its name: the name lists above describe what the real card does. It fits a
# category by its generated card type, Type, Attribute, Level and effect text instead. It has no archetype (no set codes),
# so the archetype and staple categories hold no randomized cards; Harpie still takes Winged Beast monsters.
def is_randomized(card):
    """True for a card made by randomizer.py (its card dict has a 'randomized' entry)."""
    return card.get('randomized') is not None


# Regex pieces for random_removal: _R_KINDS names a kind of card, _R_OPP cards on the opponent's side (or the whole
# field), _R_VERB a removal verb. _R_REMOVE matches "destroy ... monsters your opponent controls" and
# "target ...; destroy it".
_R_KINDS = r"(?:Monster Cards?|monsters?|Spell/Trap Cards?|Spell and Trap Cards?|Spell(?: Card)?s? (?:or|and) Trap Cards?|Spells?/Traps?|Spells?|Traps?|cards?)\b"
# "all cards in your GY" or "monsters in your Main Monster Zones" are not the opponent's field.
_R_AWAY = r"(?! (?:in|from) (?:both|your|each|the)[^.;:]{0,30}(?:GY|Deck|hand|Graveyard|Zones?|field))(?! you control)"
_R_OPP = (
    r"(?:"
    + _R_KINDS
    + r"[^.;:]{0,25}?(?:your opponent controls|on the field|in your opponent's (?:Spell & Trap Zone|Monster Zone))"
    r"|(?:your |the |that )?opponent's (?:face-up |face-down |Set )?(?:Attack Position |Defense Position )?"
    + _R_KINDS
    + r"(?! by battle)"
    + _R_AWAY
    + r"|all (?:face-up |face-down |Set |other )?(?:Attack Position |Defense Position )?"
    + _R_KINDS
    + _R_AWAY
    + ")"
)
_R_VERB = r"\b(?:destroy|banish|return|send)\b(?! this card| control| it to| them to)"
_R_REMOVE = (
    re.compile(_R_VERB + r"[^.;:]{0,60}?(" + _R_OPP + ")", re.I),
    re.compile(
        r"\btarget [^.;:]{0,60}?("
        + _R_OPP
        + r")[^.:]{0,40}?; [^.:]{0,60}?"
        + _R_VERB
        + r" (?:it|them|that|those|the target)",
        re.I,
    ),
)


@functools.lru_cache(maxsize=4096)
def random_removal(text):
    """(removes monsters, removes Spells/Traps) for a randomized card's text: it destroys, banishes, returns or sends cards
    on the opponent's side of the field (or anywhere on the field). A plain "card" counts as both."""
    hit = [
        match.group(1).lower()
        for sentence in re.split(r'(?<=\.)\s+', text or '')
        for pattern in _R_REMOVE
        for match in pattern.finditer(sentence)
    ]
    if not hit:
        return (False, False)
    targets = ' '.join(hit)
    plain = 'card' in targets.replace('monster card', '').replace('spell/trap card', '').replace('trap card', '')
    return ('monster' in targets or plain, 'spell' in targets or 'trap' in targets or plain)


# Categories that are a list of real cards' effects read the generated text instead.
# random_matches and matches test card types with the TYPE_* bits at the top of the file.
_R_TEXT = {
    k: re.compile(v, re.I)
    for k, v in {
        'draw': r'\bdraw (?:\d+|one|two|three|a|the same number of) cards?',
        'burn': r'inflict[^.;]{0,40}damage to your opponent|inflict \d+ damage\b(?! to you\b)',
        'heal': r'\bgain\b[^.;]{0,30}\b(?:LP|Life Points)\b|increase your Life Points',
        'stall': r'(?<!this card )(?<!This card )cannot (?:declare an )?attack|negate (?:the |that |an |its |1 )?attack|end the Battle Phase|skip[^.;]{0,20}Battle Phase|neither player can conduct (?:a|their) Battle Phase',
        'summon': r'(?<!cannot be )(?<!Cannot be )(?<!must be )(?<!Must be )\bSpecial Summon\b(?! this card from (?:your )?hand by)',
        'negation': r'\bnegate\b[^.;]{0,40}(?:effect|activation|Summon|Spell|Trap)',
        'direct': r'piercing|attack (?:your opponent )?directly|difference between[^.;]{0,40}DEF',
        'fusion': r'Fusion Summon|Fusion Material',
    }.items()
}
# Archetypes and staples are lists of real cards and names: no randomized card is in them.
_R_NAMED = frozenset(
    {
        'staple_trap',
        'staple_spell',
        'staple_monster',
        'lv',
        'ninja',
        'blueeyes',
        'chaos',
        'ojama',
        'amazoness',
        'archfiend',
        'gravekeeper',
        'guardian',
        'goblin',
        'magician',
        'darkmagician',
        'darkscorpion',
        'sword',
        'book',
        'shield',
        'cyber',
    }
)


def random_matches(card, key):
    """matches() for a randomized card: its generated card type, Type, Attribute, Level and effect text only."""
    key = RETIRED_THEMES.get(key, key)
    card_type = card['data']['type']
    text = card.get('desc') or ''
    lower_text = text.lower()
    monster = bool(card_type & TYPE_MONSTER)
    if key in _R_NAMED:
        return False
    if key in ATTRIBUTES:
        return (monster and card.get('attribute') == key) or key in supported(text)
    if key == 'normal':
        return bool(monster and card_type & TYPE_NORMAL)
    if key == 'effect':
        return bool(monster and card_type & TYPE_EFFECT)
    if key == 'flip':
        return bool(monster and card_type & TYPE_FLIP)
    if key == 'spell':
        return bool(card_type & TYPE_SPELL) and not bool(card_type & TYPE_RITUAL)
    if key == 'trap':
        return bool(card_type & TYPE_TRAP)
    if key == 'quick_counter':
        return bool(
            (card_type & TYPE_SPELL and card_type & TYPE_QUICKPLAY)
            or (card_type & TYPE_TRAP and card_type & TYPE_COUNTER)
        )
    if key == 'continuous':
        return bool(card_type & SPELL_OR_TRAP and card_type & TYPE_CONTINUOUS)
    if key == 'ritual':
        return bool(card_type & TYPE_RITUAL and card_type & MONSTER_OR_SPELL)
    if key == 'toon':
        return bool(monster and card_type & TYPE_TOON)
    if key == 'spirit':
        return bool(monster and card_type & TYPE_SPIRIT)
    if key == 'union':
        return bool(monster and card_type & TYPE_UNION)
    if key == 'equip':
        return bool(card_type & TYPE_EQUIP)
    if key == 'field':
        return bool(card_type & TYPE_SPELL and card_type & TYPE_FIELD)
    if key == 'fusion':
        return bool(card_type & TYPE_FUSION) or bool(_R_TEXT['fusion'].search(text))
    if key == 'lowlevel':
        return monster and (card.get('level') or 0) <= 2
    if key == 'midlevel':
        return monster and 3 <= (card.get('level') or 0) <= 4
    if key == 'highlevel':
        return monster and 5 <= (card.get('level') or 0) <= 6
    if key == 'toplevel':
        return monster and (card.get('level') or 0) >= 7
    if key == 'harpie':
        return monster and card.get('race') == 'Winged Beast'
    if key == 'monster_removal':
        return random_removal(text)[0]
    if key == 'spelltrap_removal':
        return random_removal(text)[1]
    if key == 'negation':
        return bool(card_type & TYPE_TRAP and card_type & TYPE_COUNTER) or bool(_R_TEXT['negation'].search(text))
    # Exodia and Jars stand for drawing here: the pieces and the Pots are names.
    if key in ('draw', 'exodia', 'jar'):
        return bool(_R_TEXT['draw'].search(text))
    if key in _R_TEXT:
        return bool(_R_TEXT[key].search(text))
    if key == 'tribute':
        return 'Tribute Summon' in text and not _NO_TRIBUTE.search(text)
    if key == 'spell_counter':
        return 'Spell Counter' in text
    if key == 'token':
        return bool(_TOKEN.search(text))
    if key == 'search':
        return bool(_SEARCH.search(text))
    if key == 'destruction':
        return 'destroy' in lower_text
    if key == 'graveyard':
        return 'graveyard' in lower_text or 'GY' in text
    if key == 'bounce':
        return 'return' in lower_text and 'hand' in lower_text
    if key == 'banish':
        return 'banish' in lower_text or 'remove from play' in lower_text or 'removed from play' in lower_text
    if key == 'discard':
        return 'discard' in lower_text
    if key == 'control':
        return any(
            phrase in lower_text
            for phrase in (
                'take control',
                'takes control',
                'gain control',
                'switch control',
                'switches control',
                'change control',
            )
        )
    if key == 'gambling':
        return any(
            phrase in lower_text
            for phrase in (
                'six-sided die',
                'toss a coin',
                'coin toss',
                'roll a die',
                'die roll',
                'heads or tails',
                'toss',
                'roll a six',
            )
        )
    return (monster and (card.get('race') or '').casefold() == key.casefold()) or key in supported(text)


def matches(card, key):
    """Whether a card belongs to category `key`: by name list, card type bits or effect text, depending on the category.
    (The mod-aware version defined near the end of the file replaces this one.)"""
    if card.get('id') == ANCIENT_TREASURE_ID:
        return False
    if is_randomized(card):
        return random_matches(card, key)
    key = RETIRED_THEMES.get(key, key)
    card_type = card['data']['type']
    if key in CORE_KEYS and is_core(card, key):
        return True
    if key in ATTRIBUTES:
        if key == 'DIVINE' and card['name'] in DIVINE_SUPPORT:
            return True
        return (bool(card_type & TYPE_MONSTER) and card['attribute'] == key) or key in supported(card.get('desc'))
    if key == 'normal':
        return bool(card_type & TYPE_MONSTER and card_type & TYPE_NORMAL)
    if key == 'effect':
        return bool(card_type & TYPE_MONSTER and card_type & TYPE_EFFECT)
    if key == 'flip':
        return bool(card_type & TYPE_MONSTER and card_type & TYPE_FLIP)
    if key == 'spell':
        return bool(card_type & TYPE_SPELL) and not bool(card_type & TYPE_RITUAL)
    if key == 'trap':
        return bool(card_type & TYPE_TRAP)
    if key in ('staple_trap', 'staple_spell', 'staple_monster'):
        return (
            card['name']
            in {'staple_trap': STAPLE_TRAPS, 'staple_spell': STAPLE_SPELLS, 'staple_monster': STAPLE_MONSTERS}[key]
        )
    if key == 'lv':
        import archetype_relics

        return archetype_relics.matches('evolution_tablet', card)
    if key == 'ninja':
        import archetype_relics

        return archetype_relics.matches('ninja_scroll', card)
    if key == 'tribute':
        text = card.get('desc') or ''
        return 'Monarch' in card['name'] or ('Tribute Summon' in text and not _NO_TRIBUTE.search(text))
    if key == 'spell_counter':
        return 'Spell Counter' in (card.get('desc') or '')
    if key == 'token':
        return bool(_TOKEN.search(card.get('desc') or ''))
    if key == 'search':
        return bool(_SEARCH.search(card.get('desc') or '')) or card['name'] in (
            'Painful Choice',
            'Different Dimension Capsule',
        )
    if key == 'blueeyes':
        return card['name'] in RACE_SUPPORT['Dragon']
    if key == 'chaos':
        return card['name'] in CHAOS_SUPPORT
    if key == 'ojama':
        return card['name'] in OJAMA_SUPPORT
    if key == 'quick_counter':
        return bool(
            (card_type & TYPE_SPELL and card_type & TYPE_QUICKPLAY)
            or (card_type & TYPE_TRAP and card_type & TYPE_COUNTER)
        )
    if key == 'continuous':
        return bool(card_type & SPELL_OR_TRAP and card_type & TYPE_CONTINUOUS)
    if key == 'ritual':
        return bool(card_type & TYPE_RITUAL and card_type & MONSTER_OR_SPELL)
    if key == 'toon':
        return bool(card_type & TYPE_MONSTER and card_type & TYPE_TOON) or card['name'] in TOON_SUPPORT
    if key == 'amazoness':
        return 'amazoness' in card['name'].lower() or card['name'] in WARRIOR_SUPPORT
    if key == 'negation':
        return (
            bool(card_type & TYPE_TRAP and card_type & TYPE_COUNTER)
            or card['name'] in NEGATION
            or card['name'] in ('Dark Balter the Terrible', 'Ryu Senshi')
        )
    if key == 'destruction':
        return card['name'] in DESTRUCTION or 'destroy' in (card.get('desc') or '').lower()
    if key == 'graveyard':
        return 'graveyard' in (card.get('desc') or '').lower() or 'GY' in (card.get('desc') or '')
    if key == 'bounce':
        text = (card.get('desc') or '').lower()
        return 'return' in text and 'hand' in text and card['name'] not in BOUNCE_EXCLUDE
    if key == 'banish':
        text = (card.get('desc') or '').lower()
        return (
            'remove from play' in text
            or 'removed from play' in text
            or 'banish' in text
            or 'remove from the game' in text
            or 'removed from the game' in text
        )
    if key == 'discard':
        return 'discard' in (card.get('desc') or '').lower() and card['name'] not in DISCARD_EXCLUDE
    if key == 'control':
        if card['name'] in CONTROL_EXTRA:
            return True
        text = (card.get('desc') or '').lower()
        return 'control' in text and (
            'take control' in text
            or 'takes control' in text
            or 'gain control' in text
            or 'switch control' in text
            or 'switches control' in text
            or 'change control' in text
            or 'shifts to your opponent' in text
            or 'returns to the owner' in text
            or 'return control' in text
        )
    if key == 'summon':
        return card['name'] in SUMMON
    if key == 'lowlevel':
        return bool(card_type & TYPE_MONSTER) and (card.get('level') or 0) <= 2
    if key == 'midlevel':
        return bool(card_type & TYPE_MONSTER) and 3 <= (card.get('level') or 0) <= 4
    if key == 'highlevel':
        return bool(card_type & TYPE_MONSTER) and 5 <= (card.get('level') or 0) <= 6
    if key == 'toplevel':
        return bool(card_type & TYPE_MONSTER) and (card.get('level') or 0) >= 7
    if key == 'spirit':
        return (bool(card_type & TYPE_MONSTER) and 'spirit' in (card.get('type') or '').lower()) or card[
            'name'
        ] in SPIRIT_SUPPORT
    if key == 'union':
        return (bool(card_type & TYPE_MONSTER) and 'union' in (card.get('type') or '').lower()) or card[
            'name'
        ] in UNION_SUPPORT
    if key == 'fusion':
        return bool(card_type & TYPE_FUSION) or card['name'] in FUSION_SUPPORT
    if key == 'equip':
        return bool(card_type & TYPE_EQUIP) or card['name'] in EQUIPTRAP
    if key == 'direct':
        return (
            card['name'] in DIRECT_ATTACKS or card['name'] in PIERCE or 'piercing' in (card.get('desc') or '').lower()
        )
    if key == 'field':
        return bool(card_type & TYPE_SPELL and card_type & TYPE_FIELD) or card['name'] in FIELD_SUPPORT
    if key == 'draw':
        return card['name'] in DRAW
    if key == 'burn':
        return card['name'] in BURN
    if key == 'heal':
        return card['name'] in HEAL
    if key == 'stall':
        return card['name'] in STALL
    if key == 'sword':
        return key in card['name'].lower()
    if key == 'archfiend':
        return 'archfiend' in card['name'].lower() or card['name'] in ARCHFIEND_SUPPORT
    if key == 'harpie':
        return 'harpie' in card['name'].lower() or (
            bool(card_type & TYPE_MONSTER) and card.get('race') == 'Winged Beast'
        )
    if key == 'exodia':
        return card['name'] in EXODIA_SET or card['name'] in DRAW or card['name'] in NORMAL_RECOVERY
    if key == 'gravekeeper':
        return 'gravekeeper' in card['name'].lower() or card['name'] in GRAVE_SUPPORT
    # Guardian monsters plus their dedicated Equip Spells, whose names don't say "Guardian" (user, 2026-11-08).
    if key == 'guardian':
        from archetype_relics import GUARDIAN_EQUIPS

        return (
            'guardian' in card['name'].lower()
            or card['name'] in ('Shine Palace', 'Backup Soldier')
            or card['name'] in GUARDIAN_EQUIPS
        )
    if key == 'goblin':
        return 'goblin' in card['name'].lower() or card['name'] in DICE
    if key == 'magician':
        return 'magician' in card['name'].lower() or card['name'] in MAGICIAN_SUPPORT
    if key == 'jar':
        return (
            'jar' in card['name'].lower()
            or 'pot' in card['name'].lower()
            or card['name'] in FLIP_SUPPORT
            or card['name'] in DRAW
            or card['name'] in GREED
        )
    if key == 'monster_removal':
        return card['name'] in MONSTER_REMOVAL or card['name'] in REMOVAL_BOTH
    if key == 'spelltrap_removal':
        return card['name'] in SPELLTRAP_REMOVAL or card['name'] in REMOVAL_BOTH
    if key == 'book':
        return 'book' in card['name'].lower() or card['name'] in BOOKCASTER
    if key == 'shield':
        return 'shield' in card['name'].lower() or card['name'] in DEFENSE
    if key == 'cyber':
        return 'cyber' in card['name'].lower() or card['name'] in MACHINE_SUPPORT
    if key == 'darkmagician':
        return 'dark magician' in card['name'].lower() or card['name'] in DM_SUPPORT
    if key == 'darkscorpion':
        return (
            'dark scorpion' in card['name'].lower() or card['name'] == 'Don Zaloog' or card['name'] in WARRIOR_SUPPORT
        )
    if card['name'] in RACE_SUPPORT.get(key, ()):
        return True
    if card['name'] in ATTR_SUPPORT.get(key, ()):
        return True
    if key == 'gambling':
        text = (card.get('desc') or '').lower()
        return (
            'six-sided die' in text
            or 'toss a coin' in text
            or 'coin toss' in text
            or 'roll a die' in text
            or 'die roll' in text
            or 'heads or tails' in text
        )
    return (bool(card_type & TYPE_MONSTER) and card.get('race', '').casefold() == key.casefold()) or key in supported(
        card.get('desc')
    )


# Relics that suit each reward category. After a duel the chosen category makes them more likely in that shop's weighted
# relic slots and its guaranteed encounter-screen relic; rerolls use normal weights. SECRET: never in patch notes or in-game.
CATEGORY_RELIC_BOOST = 5
# Category tiers (user, 2026-12-07: "more categories that affect the same relics in different severities"): a relic can sit in
# many categories, strong where it is about exactly that category, medium where it fits closely from another angle (an
# archetype relic in its Type, an Attribute relic in a Type mostly of it), light where it fits loosely. Strong relics take
# CATEGORY_RELIC_BOOST (x5), medium and light take that share of its gain (x3, x2); see archetype_relics.tier_boost.
CATEGORY_TIERS_SHARE = {'strong': 1.0, 'medium': 0.5, 'light': 0.25}
# Shop relics (archetype_relics.SHOP_RELICS: Dice Jar, Morphing Jar #2...) are in no category: nothing about the Deck may
# change their weight (user, 2026-11-29). Fused relics are never offered, so no category lists them.
# Every relic below is strong in its category; CATEGORY_TIERS (strong, medium, light) covers the Type, Attribute, archetype and
# subtype categories. tools/test_relic_category_tiers.py checks every Type/Attribute/archetype/subtype relic has a category.
# The user's relic picks of 2026-12-09 (relics_dec9.py) sit in their Type/Attribute plus bounce, Spell/Trap removal and Equip.
# The second batch (relics_dec9b.py) follows the sheet's notes: Ninja, the 3 Beast Types, Knights, Fusion, Ritual, Agents.
CATEGORY_RELICS = {
    'effect': ('menagerie', 'kindred_bond'),
    'lowlevel': ('small', 'underdog_clause', 'tenacity_of_the_weak', 'protect_the_weak'),
    'midlevel': ('village_banner', 'echo_glass', 'stars_aligned'),
    'burn': ('flame', 'burn_proficiency', 'static_coil'),
    'heal': ('healing_echo', 'spring', 'quiet_library', 'ring_of_defense'),
    'stall': ('patient_guardian', 'quiet_library', 'buckler', 'straw_doll', 'sword_and_shield', 'territory'),
    'direct': ('pierce', 'battle_proficiency', 'seal', 'feral_instinct'),
    'draw': ('eye', 'second_wind', 'deep_pockets'),
    'discard': ('last_word', 'second_wind', 'inkwell'),
    'gambling': ('lets_go_gambling', 'weighted_coins', 'weighted_dice'),
    'jar': ('cyber_jar', 'jar_of_echoes'),
    'negation': ('solemn_relic', 'boss_monster'),
    'quick_counter': ('solemn_relic', 'this_life_mine'),
    'staple_trap': ('returning_tide', 'patient_guardian', 'trap_weaver'),
    'spell': ('final_hour', 'level_up_relic', 'eye'),
    'staple_spell': ('final_hour', 'eye', 'second_wind'),
    'staple_monster': ('menagerie', 'last_word', 'second_wind'),
    'tribute': ('tribute', 'tribute_dividend', 'tribute_free', 'illusionary_tribute'),
    'spell_counter': ('counterweight', 'spell_provider', 'mage'),
    'search': ('eye', 'deep_pockets', 'second_wind', 'divine_knowledge'),
    'banish': ('third_gate', 'exile_standard'),
    'graveyard': ('grave_lantern', 'the_creator', 'epitaph'),
    'destruction': ('grave_lantern', 'the_creator'),
    'summon': (
        'the_creator',
        'tribute_free',
        'dark_lotus',
        'soul_fusion',
        'guardians_call',
        'twin_eyes',
        'black_chaos_rite',
    ),
    'control': ('loyalty', 'tribute_dividend'),
    'bounce': ('returning_tide', 'jar_of_echoes', 'riptide', 'crump_card'),
    'monster_removal': ('grave_lantern', 'exile_standard', 'returning_tide'),
    'spelltrap_removal': ('typhoon', 'returning_tide', 'tailwind'),
}
CATEGORY_TIERS = {
    'Aqua': (
        ('shell', 'ocean_relic'),
        ('tide', 'attribute_water', 'riptide'),
        ('kindred_bond', 'terraforming_relic', 'field_amplifier'),
    ),
    'Fish': (
        ('shell', 'ocean_relic'),
        ('tide', 'attribute_water', 'riptide'),
        ('kindred_bond', 'terraforming_relic', 'field_amplifier'),
    ),
    'Sea Serpent': (
        ('shell', 'ocean_relic'),
        ('tide', 'attribute_water', 'riptide'),
        ('kindred_bond', 'terraforming_relic', 'field_amplifier'),
    ),
    'Beast': (
        ('fang', 'feral_instinct', 'territory'),
        ('kindred_bond', 'bond_of_egypt', 'shadow_of_anubis', 'pyramid_of_lightning', 'token_defender'),
        ('earth', 'attribute_earth'),
    ),
    'Beast-Warrior': (
        ('blade', 'fang', 'feral_instinct'),
        ('kindred_bond',),
        ('earth', 'attribute_earth', 'territory'),
    ),
    'Dinosaur': (('fossil', 'stampede'), ('kindred_bond', 'earth'), ('attribute_earth', 'tribute', 'titans_charge')),
    'Dragon': (
        ('dragon', 'dragon_triumph', 'dragon_lords_decree'),
        ('twin_eyes', 'blue_eyes_radiance', 'dragon_blood_fusion'),
        ('tribute', 'boss_monster', 'tribute_free', 'titans_charge'),
    ),
    'Fairy': (
        ('halo', 'sanctuary_hymn', 'herald_of_heaven'),
        ('light', 'attribute_light', 'divine_knowledge', 'blessing_of_mars'),
        ('healing_echo', 'spring'),
    ),
    'Fiend': (
        ('horn', 'infernal_tithe', 'infernal_recruiter'),
        ('archfiend_contract', 'demonic_pact', 'all_for_one_terrorking', 'dark', 'attribute_dark'),
        ('this_life_mine',),
    ),
    'Insect': (
        ('hive', 'chitin_carapace', 'moth_brood', 'parasite_infestation'),
        (),
        ('token_regiment', 'token_resonance', 'earth', 'gale'),
    ),
    'Machine': (
        ('gear', 'machine_duplication', 'gadget_call', 'gadget_stronghold'),
        ('union_dock', 'union_hangar', 'unionize', 'metal_coating'),
        ('token_regiment', 'token_resonance'),
    ),
    'Plant': (
        ('hive', 'photosynthesis', 'spring_growth', 'pollinator'),
        ('earth', 'attribute_earth'),
        ('token_regiment', 'token_resonance', 'healing_echo'),
    ),
    'Pyro': (
        ('storm_core',),
        ('ember', 'attribute_fire', 'funeral_pyre'),
        ('burn_proficiency', 'static_coil', 'flame'),
    ),
    'Reptile': (('fossil', 'mimicry', 'cold_blood'), ('kindred_bond',), ('tide', 'earth')),
    'Rock': (
        ('stone', 'restless_stone'),
        (
            'field_of_attraction',
            'bond_of_egypt',
            'shadow_of_anubis',
            'pyramid_of_lightning',
            'earth',
            'attribute_earth',
        ),
        ('buckler', 'sword_and_shield', 'patient_guardian', 'bedrock'),
    ),
    'Spellcaster': (
        ('mage',),
        ('magicians_bond', 'master_and_apprentice', 'black_chaos_rite', 'counterweight', 'spell_provider'),
        ('dark', 'light'),
    ),
    'Thunder': (('storm_core', 'overcharge'), ('gate_calling', 'jin_trio'), ('light', 'attribute_light')),
    'Warrior': (
        ('blade', 'vanguard_call'),
        (
            'armory_crest',
            'amazoness_standard',
            'amazoness_hunters',
            'scorpion_emblem',
            'dark_scorpion_squad',
            'ninja_scroll',
            'inherited_blade',
            'court_audience',
        ),
        ('armory_aid', 'ultimate_armory', 'earth', 'bedrock'),
    ),
    'Winged Beast': (
        ('wing', 'feral_instinct'),
        ('gale', 'attribute_wind', 'harpie_feather', 'harpies_of_a_feather', 'harpies_call'),
        ('gate_calling', 'jin_trio', 'tailwind'),
    ),
    'Zombie': (('bone', 'restless_dead'), ('grave_lantern', 'the_creator', 'dark'), ('attribute_dark', 'epitaph')),
    'DARK': (('dark', 'attribute_dark'), ('eclipse',), ('horn', 'bone', 'infernal_tithe', 'infernal_recruiter')),
    'LIGHT': (('light', 'attribute_light'), ('eclipse',), ('halo', 'court_audience')),
    'EARTH': (('earth', 'attribute_earth', 'bedrock'), (), ('hive', 'stone', 'fossil')),
    'FIRE': (('ember', 'attribute_fire', 'funeral_pyre'), (), ('storm_core', 'flame')),
    'WATER': (('tide', 'attribute_water', 'ocean_relic', 'riptide'), (), ('shell',)),
    'WIND': (('gale', 'attribute_wind', 'tailwind'), (), ('wing',)),
    'DIVINE': (
        ('divine_might', 'desert_sunlight', 'seal_of_the_sun'),
        ('tribute_free', 'boss_monster'),
        ('sun_judgment', 'titans_charge'),
    ),
    'amazoness': (('amazoness_standard', 'amazoness_hunters'), (), ('blade',)),
    'archfiend': (
        ('archfiend_contract', 'demonic_pact', 'all_for_one_terrorking'),
        ('horn', 'infernal_tithe'),
        ('this_life_mine', 'sun_judgment', 'no_pain_no_gain'),
    ),
    'blueeyes': (
        ('blue_eyes_radiance', 'twin_eyes', 'dragon_blood_fusion'),
        ('dragon', 'dragon_lords_decree'),
        ('light', 'attribute_light'),
    ),
    'chaos': (('eclipse', 'exile_standard', 'third_gate'), ('light', 'dark'), ()),
    'darkmagician': (
        ('mage', 'magicians_bond', 'master_and_apprentice', 'black_chaos_rite'),
        ('counterweight',),
        ('dark',),
    ),
    'darkscorpion': (('scorpion_emblem', 'dark_scorpion_squad'), (), ('blade', 'dark')),
    'exodia': (('legendary_shackles',), ('deep_pockets', 'eye'), ('second_wind', 'normal', 'epitaph')),
    'gravekeeper': (('necrovalley_tablet', 'gravekeepers_union'), ('field_amplifier', 'terraforming_relic'), ('dark',)),
    'guardian': (
        ('guardian_arsenal', 'guardians_call'),
        ('armory_crest', 'armory_aid', 'ultimate_armory'),
        ('inherited_blade',),
    ),
    'harpie': (
        ('harpie_feather', 'harpies_of_a_feather', 'harpies_call'),
        ('wing',),
        ('gale', 'attribute_wind', 'tailwind'),
    ),
    'ninja': (('ninja_scroll', 'substitution_jutsu'), ('blade',), ()),
    'ojama': (('ojama_gang',), ('normal', 'tenacity_of_the_weak', 'underdog_clause'), ('small', 'normal_barrier')),
    'lv': (('swordsman_oath', 'evolution_tablet', 'level_one', 'level_up_relic'), (), ()),
    'toon': (('toon_world', 'toon_premiere'), ('this_life_mine',), ()),
    'spirit': (('good_spirits', 'spiritual_retribution'), ('deep_pockets',), ()),
    'union': (('union_dock', 'union_hangar', 'unionize'), ('gear',), ('armory_crest',)),
    'fusion': (
        (
            'fusion_chamber',
            'fusion_insignia',
            'fusion_time',
            'machine_foundry',
            'soul_fusion',
            'tainted_goddess_blessing',
        ),
        ('dragon_blood_fusion', 'dark_lotus'),
        (),
    ),
    'ritual': (
        (
            'ritual_dagger',
            'ritual_vestment',
            'ritual_incense',
            'ten_thousand_hands',
            'corpse_ritual',
            'silent_rite',
            'ritual_archive',
        ),
        (),
        (),
    ),
    'flip': (('jar_of_echoes', 'disturbed_sleep'), ('buckler',), ('substitution_jutsu',)),
    'normal': (('normal', 'epitaph', 'normal_barrier', 'tenacity_of_the_weak'), ('ojama_gang',), ()),
    'token': (
        ('token_regiment', 'token_resonance', 'token_martyrs', 'token_defender'),
        ('moth_brood', 'pollinator', 'machine_duplication'),
        (),
    ),
    'equip': (
        ('armory_crest', 'armory_aid', 'ultimate_armory', 'inherited_blade'),
        ('guardian_arsenal', 'metal_coating', 'unionize', 'guardians_call'),
        (),
    ),
    'field': (
        ('terraforming_relic', 'field_amplifier'),
        ('ocean_relic',),
        ('necrovalley_tablet', 'cold_blood', 'divine_knowledge', 'blessing_of_mars'),
    ),
    'continuous': (('arcane_resonance', 'trap_weaver'), ('destiny_hourglass', 'sealed_fate'), ()),
    'trap': (('returning_tide', 'trap_weaver'), ('destiny_hourglass', 'sealed_fate', 'metal_coating'), ()),
    'highlevel': (('tribute', 'tribute_dividend'), ('gate_calling', 'jin_trio'), ()),
    'toplevel': (
        ('tribute_free', 'boss_monster', 'tribute', 'dark_lotus', 'solo', 'titans_charge'),
        ('gate_calling', 'dragon_lords_decree'),
        (),
    ),
}
# {category: {relic: tier}}; CATEGORY_RELICS keeps every relic of a category (mods, the Mod Maker and tools read it).
CATEGORY_RELIC_TIERS = {key: {r: 'strong' for r in relics} for key, relics in CATEGORY_RELICS.items()}
for _key, _tiers in CATEGORY_TIERS.items():
    CATEGORY_RELICS[_key] = tuple(dict.fromkeys(r for tier in _tiers for r in tier))
    CATEGORY_RELIC_TIERS[_key] = {
        r: name for name, tier in zip(('light', 'medium', 'strong'), _tiers[::-1]) for r in tier
    }


def category_relics(key):
    return frozenset(CATEGORY_RELICS.get(RETIRED_THEMES.get(key, key), ()))


def category_tiers(*keys):
    """{relic: tier} for one or more categories (Tag's two shop categories); a relic in several takes its strongest tier."""
    out = {}
    for key in keys:
        key = RETIRED_THEMES.get(key, key)
        tiers = CATEGORY_RELIC_TIERS.get(key, {})
        for relic in CATEGORY_RELICS.get(key, ()):
            tier = tiers.get(relic, 'strong')
            if relic not in out or CATEGORY_TIERS_SHARE[tier] > CATEGORY_TIERS_SHARE[out[relic]]:
                out[relic] = tier
    return out


def description(index, reward=None):
    """The text under an opponent on the encounter screen: the category and the guaranteed pack."""
    reward = reward or reward_for(index)
    return reward['label'] + ' appear more often\nGuaranteed pack: ' + PACK_BY_ID[reward['pack']]['name']


def _tied_pack(deck, rng=None):
    """The pack that best fits a Deck (card ids): picked by chance, weighted by how many of the Deck's cards it holds.
    Without rng, the single best fit."""
    from collections import Counter
    from content import PACKS

    frequency = Counter(deck)
    total = max(1, sum(frequency.values()))
    eligible = [pack for pack in PACKS if not pack.get('draft_only') and not pack.get('shop_chance')]
    # Reward both deck coverage and concentration. Broad all-card packs remain
    # possible without always winning merely because they contain more cards.
    weights = []
    for pack in eligible:
        ids = set(pack['common'] + pack['rare'])
        hits = sum(frequency[cid] for cid in ids)
        weights.append((hits / total) ** 2 * (100 / (100 + len(ids))) ** 0.75)
    if not any(weights):
        return 'EN-LOB'
    if rng is None:
        return eligible[max(range(len(weights)), key=weights.__getitem__)]['id']
    return rng.choices(eligible, weights=weights, k=1)[0]['id']


def reward_from_deck(deck, byid, rng, options=None):
    """A reward for an opponent built from its own deck: a category the deck holds at least 2 cards of (top 4 ranked),
    or one of `options` (the opponent's own theme list), plus the pack that fits the deck."""
    # Choose a real concentration in the opponent list, including spells and effects.
    from collections import Counter
    from content import PACKS

    cards = [byid[cid] for cid in deck if cid in byid]
    keys = (
        [category for category in LABELS if category not in NON_REWARD_KEYS]
        + ['LIGHT', 'DARK', 'EARTH', 'WIND', 'WATER', 'FIRE']
        + sorted({card['race'] for card in cards if card['data']['type'] & TYPE_MONSTER})
    )
    counts = {key: sum(matches(card, key) for card in cards) for key in keys}
    # Generic effect/normal tags should not crowd out specific attributes or mechanics.
    if options:
        # Intentional: the theme reward stays fully random within the
        # opponent's theme list, even when the picked theme is absent
        # from the actual deck. Do not 'fix' this into a best-match pick.
        key = rng.choice(list(dict.fromkeys(RETIRED_THEMES.get(category, category) for category in options)))
        return dict(key=key, label=LABELS.get(key, key + ' monsters'), pack=_tied_pack(deck, rng))
    ranked = sorted(
        (category for category in keys if counts[category] >= DECK_CATEGORY_CARDS),
        key=lambda k: counts[k] * (GENERIC_CATEGORY_SHARE if k in ('effect', 'normal') else 1),
        reverse=True,
    )[:TOP_DECK_CATEGORIES]
    key = rng.choice(ranked) if ranked else 'normal'
    tied = _tied_pack(deck, rng)
    return dict(key=key, label=LABELS.get(key, key + ' monsters'), pack=tied)


# The five Forbidden One pieces; the shop always stocks one when Exodia is offered.
EXODIA_PIECES = frozenset(
    {
        'Exodia the Forbidden One',
        'Right Arm of the Forbidden One',
        'Left Arm of the Forbidden One',
        'Right Leg of the Forbidden One',
        'Left Leg of the Forbidden One',
    }
)


def pack_offered(pack, rng):
    """Packs with a shop_chance, such as Stinkers, only join some shops' pools."""
    return rng.random() < pack.get('shop_chance', 1)


def random_reward(rng, profile=None):
    """Draw one reward without taking an opponent or deck as input."""
    from content import PACKS
    import unlocks

    keys = reward_keys()
    key = rng.choices(keys, weights=reward_weights(keys), k=1)[0]
    # Character-only mod packs (mod_shop.py) need a run to know the duelist, so they are left out here.
    packs = [
        pack['id']
        for pack in PACKS
        if not pack.get('draft_only')
        and pack_offered(pack, rng)
        and unlocks.available('pack', pack['id'], profile)
        and __import__('mod_shop').pack_for(None, pack)
    ]
    return dict(key=key, label=LABELS.get(key, key + ' monsters'), pack=rng.choice(packs or ['EN-LOB']))


# Opponent-screen categories follow the Deck (user, 2026-11-14), like relics and shop singles: the first
# CATEGORY_WEIGHTED_SLOTS picks use deck weights, the rest are random, and the weighted picks land on random opponents.
# A category's ceiling comes from how specific it is (relic_affinity.category_ceiling); one the Deck lacks counts x0.4;
# the two removal categories always count a flat x2 there. In Tag both Decks add half of their change each.
CATEGORY_WEIGHTED_SLOTS = 3
REMOVAL_KEYS = frozenset({'monster_removal', 'spelltrap_removal'})
REMOVAL_WEIGHT = 2.0


def category_weights(keys, runs):
    """{category key: weight multiplier} from the Deck(s) of `runs` (one run, or both Tag players, who average)."""
    import relic_affinity

    runs = [player_run for player_run in ([runs] if isinstance(runs, dict) else runs or []) if player_run]
    if not runs:
        return {key: 1.0 for key in keys}
    per = [relic_affinity.category_multipliers(keys, player_run) for player_run in runs]
    out = {}
    for key in keys:
        out[key] = (
            REMOVAL_WEIGHT if key in REMOVAL_KEYS else 1 + sum(multipliers[key] - 1 for multipliers in per) / len(per)
        )
    return out


def route_rewards(routes, rng, profile=None, runs=None):
    """Rewards for one encounter screen: no repeated theme and no repeated pack."""
    from content import PACKS
    import unlocks

    order = list(routes)
    count = len(order)
    keys = reward_keys()
    weights = reward_weights(keys)
    chosen_keys = []
    deck = category_weights(keys, runs) if runs else {}
    for slot in range(count):
        if not keys:
            keys = reward_keys()
            weights = reward_weights(keys)
        use = [
            weight * (deck.get(category, 1.0) if slot < CATEGORY_WEIGHTED_SLOTS else 1.0)
            for category, weight in zip(keys, weights)
        ]
        pick = rng.choices(range(len(keys)), weights=use, k=1)[0]
        chosen_keys.append(keys.pop(pick))
        weights.pop(pick)
    relics = route_relics(
        chosen_keys, [bool(deck) and slot < CATEGORY_WEIGHTED_SLOTS for slot in range(count)], runs, rng
    )
    pairs = list(zip(chosen_keys, relics))
    # The deck-weighted picks land on random opponents; each keeps the relic rolled for its category.
    if deck:
        rng.shuffle(pairs)
    # Character-only mod packs (mod_shop.py "characters") go only to their duelists.
    packs = [
        pack['id']
        for pack in PACKS
        if not pack.get('draft_only')
        and pack_offered(pack, rng)
        and unlocks.available('pack', pack['id'], profile)
        and __import__('mod_shop').pack_for(runs, pack)
    ]
    if len(packs) >= count:
        chosen_packs = rng.sample(packs, count)
    else:
        chosen_packs = rng.sample(packs, len(packs))
        chosen_packs += [rng.choice(packs or ['EN-LOB']) for _ in range(count - len(chosen_packs))]
    out = {}
    for route, (key, relic), pack in zip(order, pairs, chosen_packs):
        out[str(route)] = dict(key=key, label=LABELS.get(key, key + ' monsters'), pack=pack)
        if relic:
            out[str(route)]['relic'] = relic
    return out


# Guaranteed shop relic (user, 2026-11-26, survey decisions): every opponent on the encounter screen shows a relic that the
# shop after beating it is sure to stock in one of its normal relic slots (campaign_expansion.restock; rerolls drop it, the
# relic lock keeps it). The opponents whose category used the Deck weighting (the first CATEGORY_WEIGHTED_SLOTS picks) roll
# it like the shop's first relic slot: the Deck's relic themes plus that opponent's category relics x CATEGORY_RELIC_BOOST
# (archetype_relics.shop_sample). The others roll a plain relic by rarity. No two opponents share a relic.
def route_relics(keys, weighted, runs, rng):
    runs = [player_run for player_run in ([runs] if isinstance(runs, dict) else runs or []) if player_run]
    if not runs or 'artifacts' not in runs[0] or 'character' not in runs[0]:
        return [None] * len(keys)
    # Tag: the teammate's run weighs in, as in the shared shop (user, 2026-12-07: these rolled from the host's alone).
    import relic_affinity

    with relic_affinity.partnered(runs[1] if len(runs) > 1 else None):
        return _route_relics(keys, weighted, runs, rng)


def _route_relics(keys, weighted, runs, rng):
    """route_relics' work: one guaranteed relic per opponent, never the same one twice (None when none is left)."""
    import campaign as g, archetype_relics

    if not hasattr(g, 'shop_relic_pool'):
        return [None] * len(keys)
    run = runs[0]
    locked = {relic_key for player_run in runs for relic_key in (player_run.get('relic_locks') or [])}
    # A locked relic already returns in the next shop, so no opponent previews it (Nori, Discord 2026-11-28).
    pool = [relic for relic in g.shop_relic_pool(run) if relic not in locked]
    if not pool:
        return [None] * len(keys)
    base = {relic_key: offer[0] for relic_key, offer in archetype_relics.offer_weights(pool, run, shop=True).items()}
    out = []
    for key, deck_weighted in zip(keys, weighted):
        left = [relic for relic in pool if relic not in out]
        if not left:
            out.append(None)
            continue
        if deck_weighted:
            pick = archetype_relics.shop_sample(left, 1, run, rng, category_tiers(key), CATEGORY_RELIC_BOOST)
            out.append(pick[0] if pick else None)
        else:
            left_weights = [base.get(relic, 1.0) for relic in left]
            out.append(rng.choices(left, weights=left_weights if sum(left_weights) > 0 else None, k=1)[0])
    return out


def fill_route_relics(run, rng):
    """Opponents on the encounter screen without a guaranteed relic (a screen saved before v0.2.47, or one entry rebuilt
    without it) get one, never one another opponent already shows. True when something changed."""
    rewards = run.get('route_rewards') or {}
    gaps = [
        opponent
        for opponent in run.get('routes') or []
        if str(opponent) in rewards and not rewards[str(opponent)].get('relic')
    ]
    if not gaps:
        return False
    taken = {reward['relic'] for reward in rewards.values() if reward.get('relic')} | set(run.get('relic_locks') or [])
    changed = False
    for opponent in gaps:
        for _ in range(ROUTE_RELIC_TRIES):
            relic = (route_relics([rewards[str(opponent)].get('key')], [False], run, rng) or [None])[0]
            if relic and relic not in taken:
                rewards[str(opponent)]['relic'] = relic
                taken.add(relic)
                changed = True
                break
    return changed


def refresh_route_relics(run, rng):
    """Re-roll the guaranteed shop relic of every opponent whose relic the shop can no longer offer as new (bought, banished)
    or that is locked (it returns anyway). Called after a relic is bought, locked or banished in the shop (Nori, Discord
    2026-11-28: the encounter screen previewed Earth Orb right after it was bought). True when something changed."""
    rewards = run.get('route_rewards') or {}
    if not rewards or 'artifacts' not in run:
        return False
    import campaign as g

    if not hasattr(g, 'shop_relic_pool'):
        return False
    pool = set(g.shop_relic_pool(run))
    locked = set(run.get('relic_locks') or [])
    stale = [
        opponent
        for opponent, reward in rewards.items()
        if reward.get('relic') and (reward['relic'] not in pool or reward['relic'] in locked)
    ]
    for opponent in stale:
        rewards[opponent].pop('relic', None)
    if stale:
        fill_route_relics(run, rng)
    return bool(stale)


def guarantee_exodia(offers, pool, rng, slots=None):
    """Force one Forbidden One piece into the featured stock when Exodia is offered."""
    pieces = [card for card in pool if card['name'] in EXODIA_PIECES]
    if not pieces:
        return offers
    slots = list(range(len(offers))) if slots is None else [i for i in slots if i < len(offers)]
    if any(offers[i]['name'] in EXODIA_PIECES for i in slots):
        return offers
    available = [card for card in pieces if card['id'] not in {offer['id'] for offer in offers}] or pieces
    pick = rng.choice(available)
    if slots:
        offers[slots[0]] = pick
    return offers


# Shop categories from mods (weights.json "shop_categories", user 2026-12-07): a mod may rename a category, add or remove
# cards, replace or extend its relics (the ones CATEGORY_RELIC_BOOST favours after a Duel) and make new categories
# ("only_cards": its cards are exactly the ones listed). "shop_category_boost" replaces CATEGORY_RELIC_BOOST.
# Filled by apply_mod_categories: {category key: set of card ids a mod adds / removes}, and the keys whose cards are
# exactly the mod's own list. The matches() below wraps the game's own matches() (kept as _base_matches) with them.
_MOD_ADD, _MOD_REMOVE, _MOD_ONLY = {}, {}, set()
_base_matches = matches


def matches(card, key):
    """matches() with mod categories applied: a mod's removals and additions win, then the game's own rules."""
    if key in _MOD_ADD or key in _MOD_REMOVE or key in _MOD_ONLY:
        cid = card.get('id')
        if cid in _MOD_REMOVE.get(key, ()):
            return False
        if cid in _MOD_ADD.get(key, ()):
            return True
        if key in _MOD_ONLY:
            return False
    return _base_matches(card, key)


def apply_mod_categories(spec, boost=None):
    global CATEGORY_RELIC_BOOST
    for key, category in (spec or {}).items():
        if str(key).startswith('_') or not isinstance(category, dict):
            continue
        key = RETIRED_THEMES.get(key, key)
        if category.get('name'):
            LABELS[key] = str(category['name'])[:MOD_CATEGORY_NAME_LENGTH]
        elif key not in LABELS:
            LABELS[key] = key
        _MOD_ADD.setdefault(key, set()).update(int(card_id) for card_id in category.get('add_cards', []))
        _MOD_REMOVE.setdefault(key, set()).update(int(card_id) for card_id in category.get('remove_cards', []))
        if category.get('only_cards'):
            _MOD_ONLY.add(key)
        relics = list(category['relics']) if 'relics' in category else list(CATEGORY_RELICS.get(key, ()))
        relics += [relic for relic in category.get('add_relics', []) if relic not in relics]
        CATEGORY_RELICS[key] = tuple(relic for relic in relics if relic not in set(category.get('remove_relics', [])))
        # A relic new to the category is strong; one already in it keeps its tier (the Mod Maker writes the whole "relics" list
        # whenever one relic changes). "relic_tiers" ({relic: strong, medium or light}) sets tiers outright.
        tiers = CATEGORY_RELIC_TIERS.setdefault(key, {})
        for relic in CATEGORY_RELICS[key]:
            tiers.setdefault(relic, 'strong')
        for relic, tier in (category.get('relic_tiers') or {}).items():
            if tier in CATEGORY_TIERS_SHARE:
                tiers[relic] = tier
    if boost is not None:
        CATEGORY_RELIC_BOOST = max(0.0, float(boost))


import mod_hooks as _mod_hooks

_mod_hooks.shop_categories(apply_mod_categories)
# Shop weighting numbers from mods (weights.json tuning, mod_weights.py).
import mod_weights as _mod_weights

_mod_weights.install_shop(__import__(__name__))


def category_cards(key, profile=None):
    """The cards a shop category can feature, for the category's card list (dev's #Glossary idea, user 2026-12-09): the
    same pool restock() draws the category's shelf from, one entry per printing. Card ids only: the list never says which
    relics a category favours or how anything is weighted (SECRET, see CATEGORY_RELICS)."""
    import campaign as g, unlocks

    key = str(key or '')
    if not key:
        return []
    seen = set()
    out = []
    for card in g.CARDS:
        if not unlocks.card_allowed(card, profile) or not matches(card, key):
            continue
        identity = card['name'].casefold()
        if identity in seen:
            continue
        seen.add(identity)
        out.append(card['id'])
    return out
