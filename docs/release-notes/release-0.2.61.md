# YGO Rogue Duelist 0.2.61

**Free Duels tournaments:** the Tournament button in Free Duels puts you in a bracket against CPU duelists, and you play your own matches.

- 4, 8 or 16 duelists. You play any character deck or one of My decks; pick the others or fill the bracket at random.
- Single or double elimination, best of 1, 3 or 5, starting LP, turn limit and opening hand. No relics on either side.
- CPU matches: watch them on the duel screen, skip them, or Skip to my duel. Knocked out? Finish the tournament plays the rest.
- The bracket is saved after every match and reopens where you stopped, even after closing the app.

**Character updates:**

- Bandit Keith: new second loadout Fiendish Engine, starting with Perfect Machine King, Fiendish Engine Ω, Waboku and Machine Duplication. His pack gets The Wicked Eraser and Avatar, Call of the Haunted, Ring of Destruction, Scapegoat, the Robo and token cards; weak off-theme cards are out. His first loadout is unchanged.
- Mokuba Kaiba: a Thunder package joins his pack (Electric Virus, Batteryman D, Electric Lizard, Thunder Kid, Mega Thunderball), and Thunder Thief also starts with Twin-Headed Thunder Dragon.
- Rebecca Hawkins: her pack works together better. The Blue-Eyes cards are out; Chaos Necromancer, Pyramid Turtle, Book of Life, Dragged Down into the Grave, Magical Stone Excavation and Dragon Treasure are in. Golden Grave starts with Pharaonic Guardian packs.
- Seto Kaiba: Blue-Eyes Ultimate Dragon comes about 4 times as often from his pack (0.9% → 3.5% per pack). Different Dimension Dragon and Gyakutenno Megami are now Commons.
- Yami Yugi: Yugi Muto's LV cards leave his pack (Silent Magician, Silent Swordsman, Mystic Swordsman, Level Up!, The Graveyard in the Fourth Dimension).
- Maximillion Pegasus: less Dark Magician in his pack. Skilled Dark Magician, Dark Magician Girl and Sage's Stone are out, and Dark Magician is now marked Rare.
- Yami Marik: The Thing in the Crater joins his pack as a Common.
- Tea Gardner: the Kindred Spirits loadout starts with Mokey Mokey instead of Rescue Cat.
- Espa Roba: his first loadout starts with Mind Reader instead of Jade Pendant.

**Relics:**

- New fused relic **Grandmaster's Scroll**: Add 1 "Ninjitsu Art of Transformation" to your starting hand. "Ninja" monsters you control gain 500 ATK/DEF. If a "Ninja" monster you control is destroyed by a card effect: Special Summon 1 "Ninja" monster with a different name from your hand or GY in face-down Defense Position.
- Fusion Gate: your Fusion Monsters gain 500 ATK, and any monster can be used as any Fusion Material for your Fusion Summons.
- Necrovalley Throne also adds Necrovalley to your starting hand.
- Final Message: when you make it, you get every Destiny Board and Spirit Message card you are missing right away.
- Silver Chalice: with Glass Shard or Sudden Death, healing past their fixed 2,000 starting LP now turns into coins.
- Defense Proficiency's picture no longer pops up on every halved hit. The effect is the same.
- The Fusion Weapon relic has left the game. Saves that already own it keep it.

**11 more relic cutouts by Nori:** Living Traps, Poison of the Old Man, Blood Toll, Heavenly Court, Genetic Override, Apex Predator, Agents of Heaven, Banner of the Vanguard, Chimera Sphinx, Speed Duelist and Barbarian's Rage. Thank you, Nori!

**Mod Maker & mods** (mod-maker.ygo-rogue.pages.dev):

- Run timelines: a mod can lay out a whole run screen by screen (opening packs, choose an opponent, duel, shop, events, menus) and run its own code (JavaScript, Python or Lua) at any stop. The Maker has a Run timeline page for it.
- Big mods install in one pass, so huge mods no longer take hours on Android.
- A mod you remove stays removed, and a mod whose files the device lost is named so you can reinstall it.
- Won duels in modded runs always reach their result screen.
- In other languages, cards whose picture a mod replaces keep the mod's picture.
- Imported cards get sharp full-size pictures instead of small blurry ones, and bring the Tokens their effects make, with their official pictures and stats.
- Add cards can put cards in several packs at once, each with its own rarity.
- New folder on the Cards page: drag cards into folders.
- Right-click any card to read its picture, stats and full text, also in deck rows and card-name boxes.
- A changed game card's text starts as the game's text, ready to edit. The Cards search hides non-matching cards again.

**Changes:**

- Randomizer: randomized effects now do what their text says: costs, targets, timings and once-per-turn limits match, and combinations that could never work are no longer made. Far fewer effects name one specific card (12% → 3%).
- 118 cards in the character Draft packs now shine as Rare when you pull them. Pull odds are the same.
- Open foldables get a bigger hand, and windows keep their header and ✕ at any UI Scale.
- Omni Banishment asks Yes or No first, so you can always skip it.
- Spell Sanctuary also offers your Set Spells at your opponent's End Phase.
- Berserker's Pact names the monsters that can still attack.
- Try turning down the CPU's Yu-Jo Friendship handshake.

**Fixes:**

- A damaged save (for example after a power cut) no longer stops the game from starting. It is repaired, and you are told.
- Two Retribution Wards no longer bounce damage back and forth forever.
- Diffusion Wave-Motion no longer pays 1,000 LP when your opponent has no monster.
- Replays with randomized cards no longer stop partway.
- CPU: no more Attack/Defense back-and-forth that stalled long duels; better attack order and targets; Thousand-Eyes Restrict, Goblin Attack Force, Morphing Jar, Fairy Box, Soul Absorption, Chaos Sorcerer and Tsukuyomi are played better.
- CPU: Sets Spells under Anti-Spell Fragrance, and pays for Ra's LP boost when that wins the duel.
- Randomizer: 6 kinds of targeting effects that did nothing now work.
