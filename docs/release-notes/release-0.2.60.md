# YGO Rogue Duelist 0.2.60

**The 50K survey results are in!** Thank you to everyone who answered. The survey is now closed, and a window on the main menu takes you to the results:

- **Higher or Lower:** guess which answer got more votes, through 8 rounds (characters, opponents, relics, shadow relics, fused relics and countries), and share your score as an image.
- **Most asked-for:** the 6 things you asked for most, with a chart. GX and later eras lead by far.
- **My replies** to each of those 6 wishes, right on the results page.
- **Every result:** relic votes as a grid of pictures, and Draft Duels split into 1v1 and 2v2.

**Mod Maker & mods** (mod-maker.ygo-rogue.pages.dev):

- Cloud save works with mods from the Mods window, in its own copy marked with the mods' names. Your normal cloud save is never touched.
- Big mods: on Android, ZIPs in the mods folder can be up to 2 GB with no more "Java exception" error, and you see the progress while they install. On the Linux app, big mods no longer fill the disk.
- Mod duelists keep their progress when mods change order or are turned off. Required mods turn on together, and every start asks Start modded or Start vanilla.
- Installed mods load reliably, and the Mods window no longer crashes on a removed mod.
- Packs from .ydk files: cards the game doesn't have yet come from EDOPro with their picture and script.
- Code can change the next opponent screen (how many, revealed, who comes, rewards, "next opponent" events like the card that dealt the final blow) and add buttons, sorts and tabs to the deck builder.
- Relic blocks: 100 relic ideas worked out, with new blocks for the 34 that weren't possible yet, plus 32 more moments, conditions and actions. Relics can use card actions, and the Token block sets the Token's card, Type, Attribute, Level, position and ATK/DEF.
- Tribute blocks: "requires N Tributes", "Normal Summon by Tributing N", ATK from the Tributes.
- Equip Spells made from blocks can revive and equip (Premature Burial), and "banish it instead" works (Dark Magician of Chaos).
- Fixed Maker copies of real cards: Heavy Storm, Man-Eater Bug, Sinister Serpent, Black Luster Soldier and more. Imported real cards keep their official script.
- Relic pictures are found anywhere in a mod and show each time the relic acts. Lua cards get effect names, and the card list keeps its place.

**Easy runs get their own look:** a cleared Easy run's card has a bright pink frame with flowers and a bold rainbow "Easy" in its title, and duelists you cleared on Easy get a little flower at the top left of their portrait, across from the star for Challenge Level -1. Both marks scale with the portrait. (Flower icons: Microsoft Fluent Emoji, MIT.)

**New relic art by Nori** for 15 more relics, among them Herald of Heaven, Twin Eyes, Harpie's Call and Stars Aligned. Thank you, Nori!

**New starting relics:** Arkana starts with This Life Is Mine instead of Bottomless Draw, and the Dueling Engine starts its default loadout with Golden Scale.

**Changes:**

- Every relic that acts shows its picture over the board, each time, not only once per Duel.
- The Random button picks a random duelist, one of its unlocked decks and its highest open Challenge Level.
- Tristan Taylor's pack has every Gagagigo form: Gigobyte, Giga Gagagigo and Gogiga Gagagigo.
- Exodia pieces are more common in Solomon Muto's pack.
- The Spirit and Union shop shelves always show at least one monster of their kind.
- With Berserker's Pact, Scapegoat Pasture's Sheep Token comes in Attack Position.
- The amplified Ojamagic curse summons 2 Ojama Tokens instead of 3.
- Name Changer can name The Agent.
- Randomized cards say "You can" on every effect you may choose not to use.
- Windows app: Check for Updates in Settings › Devices & App.
- 繁體中文: the phase buttons are translated.

**Fixes:**

- The CPU no longer gets stuck in its Battle Phase re-declaring an attack it can't make.
- CPU: plays around your Straw Doll (weakest attacker first), trades with D.D. monsters, Thousand-Eyes Restrict from Magical Scientist absorbs a monster, and Cyber Jar stays Set when the CPU is winning.
- Normal or Tribute Summon choices answer on the first tap again.
- Relic Picker never offers a relic you bought in the same cart.
- Controller: card lists from effects and relics (Monster Reborn, Painful Choice...) get the selection.
- Watch CPU duel: Reveal hands / sets also shows Set cards.
- "Why can't I activate?" is right about Main Phase 2 and the End Phase.
- The relic that offers a Special Summon option is named again, and Silver Chalice coins are no longer counted twice in your stats.
- Cloud backups no longer get refused when many players back up at once.
- Randomizer: fewer cards with leftover text that does nothing.
