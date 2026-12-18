# YGO Rogue Duelist 0.2.58

**Hands show the right cards again:** since 0.2.57, hands could show blank cards, a card twice, or the opponent holding just one card. That is fixed, along with every other hand glitch I found while checking 17,000 replays: multi-card draws (Pot of Greed, Card Destruction) show every card, played and discarded cards leave the hand as they fly, Robbin' Goblin and Great Phantom Thief take the right card, relic-added cards appear at once, and Free Duels Tag hands switch with the partner.

**Mod Maker & mods** (mod-maker.ygo-rogue.pages.dev):

- Install a mod from its GitHub link in the Mods window, not only from a .zip file.
- Variables, and folders for your cards and relics.
- Cards join an archetype by their name, like real cards; mods can make new archetypes.
- New blocks: search by card name, destroy all cards except some, summon procedures and costs for relics (build Blue-Eyes Radiance), a relic that redirects an attack.
- Duelists can start with more than one relic; signature cards can have several copies.
- Edit as Lua: turn a block card into a script, or edit an imported card's official script. Lua relics can show their icon and flash.
- EDOPro import: Fusions and Ritual Monsters keep their official scripts and materials; real cards fetch their picture by themselves.
- Shop items can open a menu for free, menu buttons can trade cards, and the shop preview shows 16:9 and portrait.
- CPU hints for cards like Yubel: attack it or remove it.
- Mods can add their own pages and duels, and can be up to 2 GB. Turning mods off always gives the plain game back.
- Every feature explains itself, and the Guide teaches Lua card scripts step by step.

**Community additions:** Traditional Chinese (繁體中文) is a built-in language, translated by 冷到零度 C. Hold to Read Cards, from 冷到零度 C's mod: on touch screens, hold a card in a duel to read it (Settings › Gameplay). A Credits window in Settings › About and Tutorial. Now and then a randomized card takes a bootleg name, from LittleFadeleaf's and Max!'s lists.

**Watch CPU duel tournament settings:** single or double elimination, best of 1, 3 or 5, starting LP, a turn limit and more. Brackets filled by hand can start on phones, and the duelist picker scrolls.

**New relic art** by Nori and Deds for 24 relics, among them Court Audience, Solar Covenant, Sacred Phoenix and Bond of Egypt. Thank you, Nori and Deds!

**Changes:**

- Machine King's Coating adds 1 "Metalmorph" to your starting hand, like Metal Coating.
- Machine Duplication's Machine Clone Token has its own picture.
- Bounty List only offers Fusion and Ritual bounties you can actually make.
- Genetic Override can pick DIVINE.
- Thousand-Hand Rite: the Extra Deck pile explains how to Ritual Summon its monsters and lists your Ritual Spells.
- Cancelling a relic pick that can be left empty asks first.
- The CPU understands the newer relics and plays them better.
- Card moves and draws lose their caption.
- A lost run's card has a Decklist button.
- Endless Buy all also buys structure decks.
- Unfolding a foldable phone no longer reloads the game.
- Windows app: a graphics-driver crash no longer throws you back to the menu; the apps no longer show "Download the app".

**Fixes:**

- The Chain and Log buttons no longer cover your hand after rotating or resizing.
- Chain sometimes offers Appropriate after draws outside the Draw Phase.
- Randomizer: the Spell Counter cost can be paid; Trap of Board Eraser stops the damage again.
- Tag: rerolling the first shop of a new loop works for both players.
- The Firefox notice has "Don't show this again".
- CPU: Shadow Spell before your attack, Harpie Lady before Harpies' Hunting Ground, no Spells into Non-Spellcasting Area or Aegis of the Ocean Dragon Lord, no Book of Moon on a monster it is destroying, smarter D.D. Warrior Lady, Ritual materials and Horn of Heaven, no Field Spell over its own, no freeze on Kaiser Sea Horse.
