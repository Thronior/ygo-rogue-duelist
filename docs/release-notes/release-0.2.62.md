# YGO Rogue Duelist 0.2.62

**New decks from the community:** decks posted in the Discord cpu-decks forum are in the game, each at the tier it plays at, and the CPU learned the cards these decks rely on (Plant Food Chain, Lonefire Blossom, Tytannial, Fusion Gate, Super Rejuvenation, Greed, Dicephoon, Mustering, DNA Surgery, Light of Judgment, Fiend's Sanctuary and more). Thank you all for the decks and the notes on how to play them!

- 26 new opponents:
  - Tier 1: Jafar Shin (Araw), Miho Nosaka (UberTrainer3000), Ryou Bakura (MAGIKYLE, also Tier 3), Yako Tenma (DingoStarr), Card Shop Manager, Shadow Coliseum Manager and Mythic Dragon (UberTrainer3000), Judge Man (Xaddgx), The Bistro Butcher (Grandiloquent Goblin).
  - Tier 2: Para and Dox (Araw), Blast Magician, Ultimate Baseball Kid, Big Koala, Sorcerer of Dark Magic, Bone Tower and Van'Dalgyon (Xaddgx), Shane Jordan (Kyky).
  - Tier 3: Don Zaloog, Wattkid, Black Luster Soldier and Jinzo (Xaddgx), Heishin and Orichalcos Soldier (UberTrainer3000), Tytannial (Eriko, also Endless).
  - Endless: Infernal Flame Emperor (Xaddgx).
- New decks for familiar duelists, only in tiers where they had none yet: Duke Devlin (Tier 1 and Tier 2 dice decks, by Ago), The Vagabond (the Champion 2003 deck, in Endless, by Nazz), Strings (an Endless deck, by MAGIKYLE).

**Free Duels:**

- Tag tournaments: a Tag Duel switch makes every slot a team of two sharing its LP, in Free Duels and Watch CPU duel. Pick your CPU partner from your slot.
- Duels you play in a Free Duels tournament now count toward achievements and card sleeves. Other Free Duels still don't, and the screen says so.
- Play any character deck or one of your decks; opponents are drawn from every tier, and watched CPU duels can be skipped.
- A run's end screen can save its final deck to your saved decks, ready for Free Duels, tournaments and Watch CPU duel.
- Ultimate Collectors wear a UC tag in brackets, so they no longer look like the duelist whose face they borrow.
- Draft Quick Match is always 1v1, best of 5, relics on, no starting relics.

**Relics:**

- New relic **Pure Chaos**: its effect is rolled for your current Deck and changes after every duel. Always a helpful effect, and the shop shows the current one before you buy.
- **Unbound Rite** reworked: Ritual Summon from your hand or Extra Deck without a Ritual Spell, as often as you like, and no longer in place of your Normal Summon. Your Ritual Spells summon any Ritual Monster without Tributes.
- Relics that give your monsters effects (Jin Trio, Ultimate Gate Combination, Mimicry, Perfect Adaptation, Living Monolith, Maelstrom, Tainted Goddess Blessing) now list each effect on its own ● line, like modern cards.
- The last shadow relic a fused relic still needs now shows up far more often in boss rewards.
- Starting Relic Picker, Card Picker, Name Changer and weighted relics ask for their pick at the start, in solo and Tag runs.

**23 more relic cutouts by Nori and Deds:** Corpse Ritual, Thousand-Hand Rite, Final Message, Sealed Fate, Masterwork Blade, Living Monolith, Ultimate Armory, the Union relics, Substitution Jutsu, Typhoon, Tailwind, Cursed Restock, Resupply, Pollinator, Cyclone Crown, Ocean Dominion, Graceful & Skull Dice, Harpie Feather, Speed Duelist, Phoenix Feather and Sudden Death. Thank you, Nori and Deds! Nori is now in the Credits too.

**Mod Maker & mods** (mod-maker.ygo-rogue.pages.dev):

- Mod duelists can have guaranteed starter cores (thanks to gonferzika).
- A mod relic's Lua ATK/DEF changes show in the monster's window under the relic's icon, and in the hand's "On the field" stats.
- A mod can give its archetype its own set code, and the Mod Manager names clashes between mods.
- Updating a mod replaces the old copy instead of leaving a second one switched on.
- If the game stopped while loading mods, the next start skips mods once instead of crashing again.
- A pack naming a card that no longer exists no longer stops runs. Accented file names in mod ZIPs survive.
- Run won/lost rules fire once per run, not after every duel.
- Removing a card also takes it out of every pack, rarity, deck and file; Undo brings it all back. Test & export has fix buttons for leftover cards and files.
- The card picker has finer filters (Attribute, Type, Level, source, hide chosen) and a search in a pack's cards.
- Pack pictures: Make one… draws a character pack like the game's, plus a Card art pack template. Relic pictures: From a card…, and Time Wizard as the placeholder.

**Changes:**

- Phone shop: 6 or more relics stay one full-size row you swipe, instead of two tiny rows with covered art.
- Opponent choices show how many of your ★-marked cards each Guaranteed Pack holds.
- The controller pointer is small again, as before 0.2.58, now pastel yellow with a glow.
- Effect windows name the right source: a relic's name no longer sticks to the next card's question, and effects a relic gave your monster say which relic.
- After Change of Heart, the End Phase window shows Control returns instead of a second copy of the card's effect.
- The first Thousand Dragon sleeve is now Hundred Dragon, the picture it shows.
- The 50K survey results and Higher or Lower now live in the bell's patch notes window, with no popup.

**Fixes:**

- Duels start on older phones and browsers again ("p.checkVisibility is not a function").
- Tag: Relic Picker as a starting relic no longer softlocks the first shop. Illusionary Tribute works for both duelists.
- Draft and UC: a player who drops between duels forfeits, instead of leaving you on "Reconnect 0:00" forever.
- Tainted Goddess Blessing only shows 2-material Fusions. Ra's Tribute Payment marks picked Tributes. Close works on windows over a required choice. Genetic Override counts for sleeve feats.
- Randomizer: summon Spells can't be activated with a full field or nothing to Summon, self-summons from the hand say so, and conditions that can never be met are no longer made.
- CPU: plays Pot of Greed first, respects Solemn Relic and protection relics, no revive into its last Monster Zone, Hand of Nephthys Tributes its weakest monster, better Blast Magician and King Dragun, and many forum-deck cards it used to ignore.
