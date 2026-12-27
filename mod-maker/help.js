// What each feature does, in words (user, Dec 11: "look for ways to better explain what each feature does in the
// modmaker ... build them all but make it sure it doesn't overcrowd the UI"). Everything here stays out of the way:
// page intros are one or two short sentences, field help sits behind a small "?" next to the label, a trigger's note is
// one muted line under its dropdown, list items get a one-line summary in their header, and the guide opens in a side
// panel only when asked.

// ---- Page intros: what it does, and where players see it -------------------------------------------------------------
export const INTROS = {
  mod: "The mod's name, icon and ID. Players see the name, version, author and description in the Mod Manager when they install it.",
  cards:
    "New cards and changes to the game's cards. Pick a card on the left; the preview on the right follows your changes. New cards reach players through packs, decks or rewards.",
  packs:
    'New boosters and changes to the game\'s packs. A pack usually gives 9 cards: 1 from its rare list, up to 3 Level 1-4 monsters, the rest commons. "Shop and contents" changes the size, or sets exact slots.',
  shop: "What the run's shop sells and how it looks: items of your own, price changes, the shopkeeper and the screen. The preview shows where each part sits.",
  starters:
    "Starter decks the shop can offer: taking one replaces every card the player owns. They are also in the Collection.",
  deckrules:
    "How big the Deck must be, how many copies of a card it may hold, and which banlist is in force. Rules can change as the run goes on (after each duel, each boss, by duelist...).",
  duelists:
    "New playable duelists with their portrait, loadouts and unlock rule, loadouts 3 and 4 for the game's duelists, and the character screen's roster.",
  opponents:
    "New opponents with their portrait and a deck per tier, and decks of your own (.ydk files). They come up on the route map like the game's.",
  decks:
    "Build the mod's opponent decks or change the game's, with the deck rules checked as you go. Test a deck against any other in quick CPU duels, and tell the CPU how to play cards.",
  relics:
    "New relics with their picture and effect (blocks, an effect kind or Lua), changes to relics, and relics taken out of the shop. Players buy relics in the shop and keep them for the run.",
  curses:
    "Curses bosses bring into their duel, like the game's own. New curses join the pool bosses draw from; each lasts the one duel.",
  weights:
    "How likely the shop is to offer each relic and card, by the player's Deck and duelist. Only needed to fine-tune offers.",
  run: "Rules that fire at moments of a run (a duel starts, a boss is beaten...) and give or take things, and who the opponents are in each duel.",
  modes:
    "Retune Easy and Endless Mode, or add modes players pick beside Normal and Easy when a run starts.",
  bosses:
    "Rules for one opponent: their LP, hands and bonuses in your duels with them, what beating them gives, their boss reveal and the curses they always bring.",
  levels:
    "Change the Challenge Levels of the game or add new ones after Level 6: their text, effects for you and the opponent, curses and rules. Players pick a level when a run starts.",
  achievements:
    "New achievements with their picture. They show in the Achievements screen; packs, relics, duelists and sleeves can be locked until one is earned.",
  feats:
    "Duel feats: small coin rewards for something done in a duel (win with 100 LP left, play a card...), listed in the shop's coin scorecard.",
  "random-often":
    "The card randomizer makes new cards from the game's: these pages change how. This one sets how often a card is randomized.",
  "random-shapes":
    "Which kinds of cards the randomizer makes (monster types, spell and trap kinds) and how often each one comes up.",
  "random-effects":
    "Which effects randomized cards can get, and how often, by card kind.",
  "random-blocks": "Effect blocks of your own for randomized cards.",
  "random-names": "How randomized cards are named and which art they use.",
  "random-dealer":
    "The real-card dealer: randomized cards that copy a real card's effect.",
  events:
    "Things that happen at moments of play: a banner, a message, a speech bubble, a sound, a picture, a menu or a reward. Also emotes for the duel emote picker.",
  menus:
    "Windows of text, pictures and buttons, opened by events, shop items or cards on the main menu. Buttons can cost coins or cards and give rewards.",
  layout:
    "Hide, retext or restyle parts of any screen, and add styles for every screen.",
  sleeves:
    "New card sleeves with their picture and how they unlock (each one is also an achievement). Players pick them in the Cosmetics screen.",
  music:
    "New music tracks, and which track plays on each screen, against each opponent and in each boss duel.",
  lines:
    "What opponents say when a duel starts and when they win or lose, with voice clips, and the picture shown when they lose.",
  looks:
    "New Duel Looks players pick in Settings › Look: start from one of the game's Looks and change its colours and shapes.",
  assets:
    'Every picture and sound of the mod, and what uses each one. Upload here, then press "Use for…" to give a file to a card, relic, duelist, pack, emote or event. A file at the same path as a game file replaces it.',
  texts:
    "Translations of your texts and cards, per language. Card translations can also be written on each card.",
  code: "Every code and style file of the mod in one place. Each file is also shown where it is used (a card, a relic, a rule).",
  check:
    "Fix every error, try the mod in the game, then export the ZIP. Players install it from the Mods icon under the Discord icon on the main menu.",
};

// ---- The guide section for each page (docs/modding/MODDING.md, copied to data/guide.md) ------------------------------
export const GUIDE = {
  home: "Making mods for YGO Rogue Duelist",
  mod: "mod.json",
  cards: "Cards: cards/cards.json",
  packs: "Packs: packs.json",
  shop: "The shop: shop.json",
  starters: "Starter decks: starter-decks.json",
  deckrules: "Deck rules: deck-rules.json",
  duelists: "Duelists and loadouts: characters.json",
  opponents: "Duelists and loadouts: characters.json",
  decks: "CPU hints: cpu.json",
  relics: "Relics: relics.json",
  curses: "Curses: curses.json",
  weights: "Relic weights: weights.json",
  run: "Run rules and progression: run.json",
  modes: "Modes: modes.json",
  timeline: "Run timelines: timeline.json",
  bosses: "Boss rules: bosses.json",
  levels: "Challenge Levels: challenges.json",
  achievements: "Achievements: achievements.json",
  feats: "Duel feats: feats.json",
  "random-often": "The card randomizer: randomizer.json",
  "random-shapes": "The card randomizer: randomizer.json",
  "random-effects": "The card randomizer: randomizer.json",
  "random-blocks": "The card randomizer: randomizer.json",
  "random-names": "The card randomizer: randomizer.json",
  "random-dealer": "The card randomizer: randomizer.json",
  events: "Events, emotes and speech bubbles: events.json",
  menus: "Menus: menus.json",
  layout: "Screen edits: ui/layout.json and ui/*.css",
  sleeves: "Card sleeves: sleeves.json",
  music: "Music: music.json",
  summons: "Summon animations: summons.json",
  lines: "Opponent lines: lines.json",
  looks: "Duel Looks: looks.json",
  assets: "Pictures, sounds, styles and texts",
  texts: "Pictures, sounds, styles and texts",
  code: "Code (players are asked to trust the mod)",
  check: "Testing a mod from the Mod Maker",
};

// ---- Words the game uses, explained once ------------------------------------------------------------------------------
export const GLOSSARY = {
  archetype:
    'A family of cards that share a name, like "Red-Eyes" or "Harpie". A card is in every archetype its name says; effects that name one count all its cards.',
  run: "One attempt: a series of up to 9 duels with shops between them, ending in a win or a loss.",
  loadout:
    "One of a duelist's starting setups: its starting relic, packs and signature cards. Duelists have up to 4.",
  tier: "How strong an opponent's deck is. Opponents have a deck for each tier; later duels use higher tiers.",
  "card pool":
    "Every card the player owns in this run. The Deck is built from it.",
  Deck: "The cards the player duels with this run, taken from the card pool.",
  "Challenge Level":
    "The difficulty picked when a run starts (Level 0 to 6, and more with mods). Each level adds to the ones below it.",
  "Endless loop":
    "After a won run, Endless Mode starts again from duel 1 with stronger opponents. Each round is a loop.",
  boss: "A stronger opponent at set points of a run. Bosses bring curses and give bigger rewards.",
  curse: "A drawback a boss brings into its duel. It lasts that duel only.",
  "shadow relic": "A strong relic with a drawback, offered after a boss.",
  relic:
    "A lasting bonus bought in the shop or given by rewards, kept for the whole run.",
  weight:
    "How likely the shop is to pick something. A weight of 2 is twice as likely as 1.",
  counter:
    "A number your mod keeps (mod:<name>). Rules add to it; achievements and conditions read it.",
};

// ---- Field help: shown behind a "?" next to the label --------------------------------------------------------------
// A label that means different things on different pages has {page id: text} ("*": every other page; none: no help).
export const helpFor = (label, page) => {
  const help = FIELD_HELP[label];
  return help && typeof help === "object"
    ? (help[page] ?? help["*"] ?? "")
    : help || "";
};
export const FIELD_HELP = {
  "More starting relics":
    "Relics the run starts with besides the starting relic. Each one is a different relic, also when random. Challenge LVL -1 starts with none.",
  Archetypes:
    'The name already counts: "Red-Eyes Inferno Dragon" is a "Red-Eyes" card. Pick an archetype only when the name does not say it. "New archetype…" makes one of this mod\'s own (Shadow Knight): every card whose name holds it joins it. Its set code is made from its name; give your own in its "Set code" box (0xa00 to 0xfff) when your Lua uses it, or when the Mod Manager says two archetypes share one. The same dialog with an archetype you already made changes its code. A game card you change can join archetypes too: it keeps its own and is also in the added ones. The Archetypes list on the Cards page ("All archetypes and set codes…" here) shows every custom archetype, this mod\'s and those of the mods it requires: set code, given or made from the name, number of cards, and any clash.',
  "Not in the archetypes its name says":
    "For a card whose name only happens to hold an archetype's name: it is then only in the archetypes picked above.",
  "Slots (instead: what each part of the pack draws)":
    'Exact parts of every pack. "6 commons, 2 rares and 1 Super Rare" is three slots: 6 cards from the common cards; 2 from the rare cards with Rare odds 1; 1 from the rare cards with Super Rare odds 1.',
  "Rarity odds (weights; empty: any rarity)":
    "How likely each rarity is in this slot, against the others you fill in. Only one filled in: always that rarity.",
  "Draws from":
    "Where this slot's cards come from: the pack's common cards, its rare cards, any of them, or cards you pick.",
  // Mod info
  "Suggest a separate save (players choose when they turn the mod on)":
    "Players are asked whether this mod plays on its own save, so their normal progress stays as it is. Good for mods that change a lot.",
  "Needs these mods on (IDs)":
    "The Mod Manager warns players when one of these mods is missing or off. Use for mods built on another mod.",
  "Loads after these mods (IDs)":
    "This mod is applied after these, so where two mods change the same thing, this one wins.",
  // Shop
  "Featured stock": "The first row of the shop: its first five single cards.",
  "General stock": "The other single cards, below the featured row.",
  Hidden: {
    shop: "Parts of the shop screen to take away (the reroll button, Buy all, the scorecard...).",
  },
  "Specials (your items)": "Your own shop items show here, beside the relics.",
  "Heading colour": "The colour of the shop's row titles.",
  // Deck rules
  "Main Deck minimum":
    "Cards the Deck must hold at least. Empty: the game's 20, then 30 and 40 after bosses.",
  "Main Deck maximum": "Cards the Deck may hold at most (up to 60).",
  "Extra Deck at most":
    "Fusion and other Extra Deck monsters the player may take into a duel (up to 15).",
  "Copies of a card (0: no limit)":
    "How many copies of one card the Deck may hold. Forbidden, Limited and Semi-Limited cards of the banlist stay lower.",
  Banlist:
    "The list of Forbidden (0), Limited (1) and Semi-Limited (2) cards in force. Make lists in Banlists below.",
  "How often": {
    deckrules:
      'Once when "Only when" holds, or added again for every duel played, boss beaten, Challenge Level or Endless loop.',
    events:
      "Every time the moment comes, once per run, or once ever (per save).",
  },
  // Duelists
  "Key (how mods name it)":
    "A short name (letters, digits, _) other parts of the mod use for this duelist: rules, decks, conditions.",
  Theme: "A few words about the duelist's style.",
  "Starting relic":
    "The relic the duelist starts every run with when this loadout is picked.",
  "Show first":
    "These duelists come first on the character screen, in this order.",
  "Every duelist has only its main loadout":
    "Takes loadouts 2 to 4 away from every duelist.",
  // Relics and curses
  Group: {
    relics:
      "What kind of relic it is (offense, healing, draw, economy or other). The shop uses it to balance what it offers.",
  },
  "How often it is offered":
    "How often the shop offers this relic compared with normal relics.",
  "Never offered": "Game relics the shop never offers while the mod is on.",
  "Never given": "Game curses bosses never bring while the mod is on.",
  "Also levels up":
    "Besides being bought again, the relic can level up by itself after won duels, beaten bosses or lost duels.",
  // Modes
  "Heal LP after every duel": "LP healed after every won duel in this mode.",
  "More coins (%)": "Percent more coins from duels.",
  "The shadow relic after a boss can be skipped":
    "Players may turn down the shadow relic offered after a boss.",
  "Easy runs count for achievements and unlocks":
    "Off: no achievements, unlocks or personal bests from these runs, like the game's Easy mode.",
  "Hide Easy mode (only Normal and the new modes can be picked)":
    "Takes Easy off the run start window.",
  "Last loop":
    "The Endless loop after which the run is won for good (game: 13).",
  "Opponent ATK per loop":
    "What opponents' monsters gain in ATK each Endless loop (game: 100).",
  "Opponent DEF per loop":
    "What opponents' monsters gain in DEF each Endless loop (game: 100).",
  "Opponent LP per loop": "LP opponents gain each Endless loop (game: 2,000).",
  "More boss curses per loop":
    "Curses each Endless loop adds to every boss (game: 3).",
  // Boss rules and levels
  "Only when they are the boss":
    "The rules below apply only when this opponent is the boss, not in normal duels with them.",
  "Master Rule":
    "The duel rule set for these duels. Master Rule 1 is the game's own.",
  "Leave the pool at this level":
    "Curses bosses no longer draw from this level up.",
  "Every boss brings these":
    "Curses every boss brings from this level up, on top of the ones drawn.",
  // Achievements, feats, sleeves
  Target: {
    achievements: "The number the counter must reach.",
    "*": "The number the player must reach.",
  },
  Unlocks: {
    achievements:
      "What this achievement unlocks: set on a pack's, relic's, duelist's, loadout's or sleeve's \"Locked until\".",
  },
  "or exactly":
    "A counter of the game's, like card_played:<card ID>, instead of the list.",
  "Hidden until the player earns it once":
    "The coin scorecard lists this feat only after the player has earned it once.",
  Shine: { sleeves: "The sleeve's rarity shine in the Cosmetics screen." },
  "How it unlocks":
    "What the player must do to get the sleeve. It also shows as an achievement.",
  "Starts from": {
    looks:
      "The game's Look this one copies. Fields you leave empty keep its values.",
  },
  // CPU hints (Cards › CPU and Deck builder)
  "Priority (1-10, 10 first)":
    "When the CPU can play several cards, it plays higher numbers first.",
  "What its effect picks":
    "What the CPU aims this card's effect at first: the strongest or weakest monster, face-down or face-up cards, Spells and Traps, or monsters.",
  "As a Tribute or discard":
    "When the CPU must Tribute or discard: use this card first, or never (keep it).",
  "Priority (1-10, 10 first)":
    "How early the CPU plays this card among its other planned plays. 10 goes before almost all of them, 1 after most; empty is 5.",
  Combos:
    'Cards the CPU plays in a set order once the "with" cards are face-up on its field.',
  "Keep it in hand until the conditions hold (no conditions: always)":
    "The CPU holds the card back until every condition below holds.",
  // Screen edits
  "Elements (CSS selector)":
    "Which parts of the screen to change. In the web game, right-click a part › Inspect to see its class (like title-version), then write it here with a dot in front: .title-version",
  "Add class": "A CSS class added to those parts, for your styles in ui/*.css.",
  Style: { layout: 'CSS properties as JSON, e.g. {"color": "#bcdff6"}.' },
  // Events, rules, menus
  "Only on this screen": "The event happens only while this screen is open.",
  "Banner text":
    'A wide banner across the middle of the screen for a few seconds. Press "Preview" to compare it with the other two.',
  "Small message": 'A small note in the corner that fades out (a "toast").',
  "Speech bubble":
    'Words from a duelist\'s portrait in a duel. "Bubble side" picks whose portrait.',
  Seconds: "How long the banner or picture stays (1-15).",
  "Wait first (ms)":
    "Waits this many milliseconds before this action (1000 = 1 second).",
  "The button keeps the window open":
    "Off: pressing the button closes the menu.",
  "Chance (0-1)":
    "How likely the rule is to fire each time: 1 always, 0.5 half the time.",
  "A counter reached (mod:<name>, this run and earlier ones)":
    "Holds once the mod's counter has reached this number.",
};

// ---- Trigger notes: one line under a "When" dropdown -----------------------------------------------------------------
export const WHEN_HELP = {
  title: "Once the main menu is up, every time the game starts.",
  screen: 'Each time a screen opens. Pick the screen in "Only on this screen".',
  run_start: "Right after the player picks a duelist and a run begins.",
  duel_start: "As a duel is set up, before the opening hands are drawn.",
  duel_won: "After a duel the player won.",
  duel_lost: "After a duel the player lost.",
  boss_won: "After the player beats a boss.",
  shop: "Each time the run's shop opens.",
  run_won: "When the player wins the whole run.",
  run_lost: "When the run ends in a loss.",
  shop_rerolled: "Each time the player rerolls the shop stock.",
  item_bought: "After anything is bought in the shop.",
  relic_bought: "After a relic is bought.",
  pack_bought: "After a pack is bought.",
  single_bought: "After a single card is bought.",
  pack_opened: "Each time a pack is opened.",
  shop_left: "When the player leaves the shop.",
  opponent_chosen: "When the next opponent is picked on the route map.",
  turn_start: "In a duel, at the start of each turn.",
  lp_below: "In a duel, when a player's LP fall below the number.",
  card_played: "In a duel, each time a card is played.",
  monster_destroyed: "In a duel, each time a monster is destroyed.",
};

// ---- Search: features found by what they do -------------------------------------------------------------------------
// [words, page, label to jump to]. Fields of the page forms are found by their labels too (app.js indexes them).
export const SEARCH_EXTRA = [
  [
    "search by name emergency call add from deck to hand named card",
    "cards",
    "Archetypes",
  ],
  [
    "archetype archetypes set code new archetype family name real game card in my archetype list of codes clash",
    "cards",
    "Archetypes",
  ],
  [
    "translate relic translation language name text french german spanish",
    "relics",
    "Translations",
  ],
  [
    "cpu ai hints priority targets combos how the cpu plays",
    "decks",
    "Deck builder",
  ],
  [
    "pack slots rarity commons rares super rare ultra how many cards in a pack",
    "packs",
    "Slots (instead: what each part of the pack draws)",
  ],
  ["cpu ai hints card", "cards", "Cards"],
  ["heal lp life points", "run", "Heal LP"],
  ["heal lp life points easy", "modes", "Heal LP after every duel"],
  ["starting lp life points coins mode", "modes", "Starting LP"],
  [
    "banner message toast bubble speech popup text on screen",
    "events",
    "Banner text",
  ],
  ["unlock locked achievement", "achievements", "Unlocks"],
  ["unlock locked", "packs", "Locked until"],
  ["banlist forbidden limited semi", "deckrules", "Banlist"],
  ["deck size minimum maximum copies", "deckrules", "Main Deck minimum"],
  ["trade sell cards coins trader", "menus", "Button actions"],
  ["shopkeeper shop item price", "shop", "Specials (your items)"],
  ["curse boss", "curses", "Curses"],
  ["music track song", "music", "Music"],
  ["summon animation legendary cut-in", "summons", "Summon animations"],
  ["voice line taunt", "lines", "Opponent lines"],
  ["colour color theme look skin", "looks", "Duel Looks"],
  ["translate language", "texts", "Translations"],
  ["randomizer random cards", "random-often", "How often"],
  ["sleeve card back", "sleeves", "Card sleeves"],
  ["main menu card button", "menus", "Main menu cards"],
  ["difficulty level", "levels", "Challenge Levels"],
  ["endless loop", "modes", "Last loop"],
  ["easy mode", "modes", "Modes"],
  ["lua code script python javascript", "code", "All code files"],
  ["export zip install test", "check", "Test & export"],
  ["picture image sound upload", "assets", "Pictures & sounds"],
];

// ---- One-line summaries for list items ------------------------------------------------------------------------------
// Action key in an event's or rule's "do" -> the word its summary uses.
const DOES = {
  text: "banner",
  toast: "message",
  bubble: "speech bubble",
  sound: "sound",
  image: "picture",
  menu: "opens a menu",
  go: "goes to a screen",
  coins: "coins",
  heal: "heals",
  relic: "gives relics",
  relic_choice: "a relic choice",
  cards: "adds cards",
  pack: "opens a pack",
  curse: "a curse",
  remove_relic: "takes relics",
  remove_card: "takes cards",
  random_cards: "random cards",
  pay: "costs coins",
  pay_lp: "costs LP",
  trade_cards: "a card trade",
  var: "changes a variable",
  lp: "LP",
  atk: "ATK",
  def: "DEF",
  draw: "draws",
  blocks: "relic blocks",
  lua: "Lua",
  python: "Python",
  count: "counter +1",
  player_lp: "your LP",
  enemy_lp: "opponent LP",
  hand: "your hand",
  enemy_hand: "opponent hand",
  relics: "gives relics",
  enemy_atk: "opponent ATK",
  enemy_def: "opponent DEF",
  master_rule: "Master Rule",
};
// The words for what one "do" object (or a list of them) does, each word once.
const doesOf = (list) => {
  const words = [];
  for (const action of [].concat(list || []))
    for (const key of Object.keys(action || {}))
      if (DOES[key] && !words.includes(DOES[key])) words.push(DOES[key]);
  return words;
};
// "if 2 conditions hold" for an "if" object with two filled-in conditions; '' when none.
const ifOf = (conditions) => {
  const count = Object.keys(conditions || {}).filter(
    (key) =>
      conditions[key] !== undefined &&
      conditions[key] !== "" &&
      !(Array.isArray(conditions[key]) && !conditions[key].length),
  ).length;
  return count
    ? `if ${count > 1 ? count + " conditions hold" : "1 condition holds"}`
    : "";
};
const join = (parts) => parts.filter(Boolean).join(" · ");
// At most this many action words in a summary; more end in "…".
const MAX_SUMMARY_WORDS = 4;
const listWords = (words) =>
  words.length
    ? words.slice(0, MAX_SUMMARY_WORDS).join(", ") +
      (words.length > MAX_SUMMARY_WORDS ? "…" : "")
    : "does nothing yet";
// List item kind -> its one-line summary.
export const SUMMARIES = {
  events: (event) =>
    join([
      event.once === "ever"
        ? "once ever"
        : event.once === "run"
          ? "once per run"
          : "",
      event.screen ? `on ${event.screen}` : "",
      ifOf(event.if),
      listWords(doesOf(event.do)),
    ]),
  // Rules of runs, modes and levels (with "when"); the weights page's rules are not these.
  rules: (rule) =>
    !rule || !("when" in rule || "do" in rule)
      ? ""
      : join([
          ifOf(rule.if),
          rule.chance != null && rule.chance < 1
            ? `${Math.round(rule.chance * 100)}% chance`
            : "",
          listWords(
            doesOf([
              rule.do,
              rule.lua ? { lua: 1 } : {},
              rule.python ? { python: 1 } : {},
            ]),
          ),
        ]),
};
