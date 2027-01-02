// The Cards tab: the mod's cards on the left, the card being edited in the middle, and what it looks like on the right.
// A card's effect is made either of blocks (the Blockly editor) or of one Lua script (cards/scripts/c<id>.lua), never both. Imported by app.js and deck-builder.js; its text functions (effectText, cardText) are also used by edopro.js.
import { project, file, allLanguages } from "./store.js";
import { form, el, codeEditor, reveal } from "./form.js";
import { icon, cardIcon } from "./icons.js";
import { ask, toast } from "./ui.js";
import { assetURL, moveAsset, removeAsset } from "./assets.js";
import {
  game,
  CARD_FIELDS,
  CHANGE_FIELDS,
  cardId,
  nextCardId,
  MONSTER_TYPES,
  openBlocks,
  onSchemaChange,
  artSourcePath,
  testDuelFor,
  RACES,
  ATTRIBUTES,
} from "./schemas.js";
import { renderCard, renderCardJPEG, swapCardArt } from "./card-art.js";
import { gameURL } from "./test-in-game.js";
import { tokenText } from "./tokens.js";
import {
  startsWithoutVerb,
  isModBlock,
  joinSteps,
  say,
  setModBlockHelpers,
  specOf,
  withDuration,
} from "./mod-block-text.js";
import { cpuSection } from "./cpu-hints-editor.js";
import { chainAskBox } from "./chain-ask.js";
import {
  groupRows,
  folderOf,
  folderField,
  syncFolders,
  dropOnto,
} from "./folders.js";
import { peekable } from "./card-peek.js";
import { forgetCard } from "./card-cleanup.js";
import { allArchetypes } from "./archetypes.js";
import { archetypeRows } from "./archetype-list.js";
import { moveTranslations, translationFields } from "./translations.js";
import {
  edoproButtons,
  fetchCardPicture,
  isRealCard,
  edoproPictureURL,
  pictureURLs,
  smallPicture,
  officialScript,
  editableBlockScript,
} from "./edopro.js";

// Page state while the Maker is open (not saved): which card is open, which cards were switched to Lua before a script exists, and the list's search text.
let selected = null; // {kind: 'add', index} or {kind: 'change', id}
const luaChosen = new WeakSet(); // cards switched to "Lua script" before a script was written
const query = { text: "" };
// Marks the project edited (replaced by setCardChanged).
let changed = () => {};
// app.js hands in the function that marks the project edited.
export function setCardChanged(fn) {
  changed = fn;
}
// Opens a card in the editor on the next render.
export function selectCard(sel) {
  selected = sel;
}

// cards/cards.json: {add: [new cards], change: {<game card id>: {...changed fields}}}.
const cards = () => file("cards/cards.json");
// A card's Lua script in the mod.
const scriptPath = (id) => `cards/scripts/c${id}.lua`;
// The whole-card picture the maker uploaded for a card id (jpg or png), if any.
const artPath = (id) =>
  ["jpg", "png"]
    .map((extension) => `cards/art/${id}.${extension}`)
    .find((candidate) => project.assets[candidate]);
// Preview URL of the card's art (the art source if there is one, else its card picture).
export const cardArtURL = (id) => {
  const picturePath = artSourcePath(id) || artPath(id);
  return picturePath ? assetURL(picturePath) : null;
};
// The card picture the game shows (cards/art/<id>.jpg), made from the card and its art like a randomized card. A
// whole picture uploaded before this existed (no art source, not made here) is kept as it is.
const madeHere = (id) => project.assets[`cards/art/${id}.jpg`]?.made;
// Draws the finished card picture (frame, art, text) and stores it as cards/art/<id>.jpg, flagged `made` so it may be redrawn later. A picture uploaded as a whole card is left alone.
export async function storeCardImage(card) {
  if (!card.id || !card.name) return;
  if (!artSourcePath(card.id) && artPath(card.id) && !madeHere(card.id)) return;
  const blob = await renderCardJPEG(card, {
    art: artSourcePath(card.id) ? assetURL(artSourcePath(card.id)) : null,
    text: card.desc || cardText(card),
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // A real picture that came while drawing (fetchRealPictures) wins over the drawn one.
  if (!artSourcePath(card.id) && artPath(card.id) && !madeHere(card.id)) return;
  // removeAsset also forgets the preview URL of the picture before (the list and Overview showed the old one).
  removeAsset(`cards/art/${card.id}.jpg`);
  removeAsset(`cards/art/${card.id}.png`);
  project.assets[`cards/art/${card.id}.jpg`] = {
    bytes,
    type: "image/jpeg",
    made: true,
  };
}
// Called before export and before a test in the game, so every new card has its picture.
export async function storeAllCardImages() {
  for (const card of cards().add || []) await storeCardImage(card);
}
// A card drawn on a canvas, for the preview and the Overview.
export function cardCanvas(
  card,
  { art = null, text = "", whole = null, fromCard = false } = {},
) {
  const canvas = el("canvas", {
    class: "card-canvas",
    role: "img",
    "aria-label": `${card.name || "New card"}, card picture`,
  });
  if (whole) {
    const img = el("img", {
      class: "card-canvas",
      src: whole,
      alt: `${card.name || "Card"}, card picture`,
    });
    return img;
  }
  renderCard(card, { art, text, canvas, fromCard }).catch((error) =>
    canvas.replaceWith(el("p", { class: "error", text: error.message })),
  );
  return canvas;
}
// The game's row for a card id: [id, name, type, race, attribute, level, atk, def, desc].
const gameCard = (id) => game.cards.find((row) => row[0] === Number(id));
// Help for a card's Lua box (sandmars on Discord, Dec 11: "hard to look for good information on how to make my own card
// using Lua ... the example code that pop up by default isn't terribly useful"): where real scripts are, and a real card's
// script copied in to start from. Scripts start with GetID(), so a copied one works under the new card's ID as it is.
const CARD_SCRIPTS = "https://github.com/ProjectIgnis/CardScripts";
// The help above a card's Lua box: a link to CARD_SCRIPTS and a box that copies a real card's official script in
// (edopro.js officialScript).
function luaHelp(script, id, name, rerender, lead) {
  const input = el("input", {
    type: "text",
    list: "dl-card-names",
    placeholder: "A card with a similar effect (name or ID)",
    "aria-label": "Card to copy the script of",
  });
  const copy = async () => {
    const typed = input.value.trim();
    if (!typed) return;
    const hit = /^\d+$/.test(typed)
      ? gameCard(typed) || [Number(typed), typed]
      : game.cards.find(
          (row) => String(row[1]).toLowerCase() === typed.toLowerCase(),
        );
    if (!hit) {
      toast(`No card is named "${typed}". Use its exact name or its ID.`, {
        level: "error",
      });
      return;
    }
    const old = project.text[script];
    if (old && old.trim() && old !== LUA_TEMPLATE(id, name)) {
      const ok = await ask({
        title: "Replace the script?",
        icon: "code",
        text: `The script in the box is replaced by ${hit[1]}'s (you can undo).`,
        buttons: [
          { label: "Replace it", value: true, kind: "primary" },
          { label: "Keep mine", value: false },
        ],
      });
      if (!ok) return;
    }
    const text = await officialScript(hit[0]);
    if (!text) {
      toast(
        `${hit[1]}'s script could not be loaded (no internet, or no script for this card).`,
        { level: "error" },
      );
      return;
    }
    project.text[script] =
      `-- ${name || "My card"}: started from ${hit[1]} (${hit[0]}), Project Ignis CardScripts.\n` +
      text;
    changed();
    rerender();
    toast(`Copied ${hit[1]}'s script. Change it to make your effect.`, {
      level: "ok",
      action: {
        label: "Undo",
        icon: "undo",
        run: () => {
          if (old === undefined) delete project.text[script];
          else project.text[script] = old;
          changed();
          rerender();
        },
      },
    });
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      copy();
    }
  };
  return el(
    "div",
    { class: "lua-help" },
    el(
      "p",
      { class: "hint" },
      el("span", {
        text:
          lead +
          " The easiest start is a real card with a similar effect: copy its script, then change it. Every card's script is in ",
      }),
      el("a", {
        href: CARD_SCRIPTS,
        target: "_blank",
        rel: "noopener",
        text: "Project Ignis CardScripts",
      }),
      el("span", { text: ' (folder "official", file c<card ID>.lua).' }),
    ),
    el(
      "div",
      { class: "row wrap" },
      input,
      el(
        "button",
        { type: "button", onclick: copy },
        icon("copy"),
        el("span", { text: "Start from its script" }),
      ),
    ),
  );
}
// The example script offered for a new Lua card (EDOPro Lua; Duel.Draw with REASON_EFFECT).
const LUA_TEMPLATE = (id, name) =>
  `-- ${name || "My card"}\nlocal s,id=GetID()\nfunction s.initial_effect(c)\n  -- Example: when this card is Normal Summoned, draw 1 card.\n  local e1=Effect.CreateEffect(c)\n  -- Its name on the Activate button: Effect names (below the script), the first one.\n  e1:SetDescription(aux.Stringid(id,0))\n  e1:SetCategory(CATEGORY_DRAW)\n  e1:SetType(EFFECT_TYPE_SINGLE+EFFECT_TYPE_TRIGGER_O)\n  e1:SetCode(EVENT_SUMMON_SUCCESS)\n  e1:SetTarget(s.target)\n  e1:SetOperation(s.operation)\n  c:RegisterEffect(e1)\nend\nfunction s.target(e,tp,eg,ep,ev,re,r,chk)\n  if chk==0 then return Duel.IsPlayerCanDraw(tp,1) end\n  Duel.SetOperationInfo(0,CATEGORY_DRAW,nil,0,tp,1)\nend\nfunction s.operation(e,tp,eg,ep,ev,re,r,rp)\n  Duel.Draw(tp,1,REASON_EFFECT)\nend\n`;

// The text the game writes from blocks (a preview: the game's own wording can differ a little).
// Block texts with their values put in, close to randomizer.py's _fmt (the preview only; the game writes the real text).
// The verb, and where the card goes after "it" (randomizer._fmt and _act_text: "return it to the hand").
const TO_VERB = {
  destroy: "destroy",
  banish: "banish",
  hand: "return",
  gy: "send",
  grave: "send",
  deck: "shuffle",
  decktop: "place",
  deckbottom: "place",
  banish_down: "banish",
  give: "give control of",
  facedown: "turn face-down",
  defense: "change to Defense Position",
  attack: "change to Attack Position",
  field: "Special Summon",
  summon: "Special Summon",
  set: "Set",
};
const TO_DEST = {
  hand: " to the hand",
  gy: " to the GY",
  grave: " to the GY",
  deck: " into the Deck",
  decktop: " on top of the Deck",
  deckbottom: " on the bottom of the Deck",
  banish_down: " face-down",
  give: " to the other player",
};
const PILES = ["gy", "deck", "banished", "deck_gy"];
// True when the card moves from the GY, Deck or banished pile to the hand: the text says "add" instead of "return".
const FROM_PILE = (block) => block.to === "hand" && PILES.includes(block.zone); // a card from the GY is added, not returned
// [a, b, c] -> "a, b or c" for card text.
const orList = (items) =>
  items.length > 1
    ? items.slice(0, -1).join(", ") + " or " + items[items.length - 1]
    : items[0] || "";
// 1 -> 1st, 2 -> 2nd, 11 -> 11th (the 11-13 teens take th).
const ordinal = (n) =>
  n +
  (n % 100 >= 11 && n % 100 <= 13
    ? "th"
    : ["th", "st", "nd", "rd"][n % 10] || "th");
// A chosen (not targeted) move, as randomizer._move_select_text writes it ("destroy 1 monster your opponent controls").
// Where chosen cards come from when the block has no filter words (randomizer._select_where; Discord Dec 19 #56/57).
const SELECT_WHERE = {
  mzone: ["you control", "your opponent controls", "on the field"],
  st: ["you control", "your opponent controls", "on the field"],
  field: ["you control", "your opponent controls", "on the field"],
  hand: ["in your hand", "in your opponent's hand", "in either player's hand"],
  gy: ["in your GY", "in your opponent's GY", "in either GY"],
  banished: [
    "among your banished cards",
    "among your opponent's banished cards",
    "among the banished cards",
  ],
  deck: [
    "from your Deck",
    "from your opponent's Deck",
    "from either player's Deck",
  ],
  deck_gy: [
    "from your Deck or GY",
    "from your opponent's Deck or GY",
    "from either player's Deck or GY",
  ],
  hand_gy: [
    "from your hand or GY",
    "from your opponent's hand or GY",
    "from either player's hand or GY",
  ],
};
function selectFilter(p) {
  const n = p.n || 1,
    noun = {
      spell: "Spell Card",
      trap: "Trap Card",
      st: "Spell/Trap Card",
      card: "card",
    }[p.kind];
  const lvl = p.level_max
      ? `Level ${p.level_max} or lower `
      : p.level_min
        ? `Level ${p.level_min} or higher `
        : "",
    words = [p.attr, p.race].filter(Boolean).join(" ");
  const base = noun
    ? noun + (n > 1 ? "s" : "")
    : lvl +
      (words ? words + " " : "") +
      (n > 1 ? "monsters" : "monster") +
      (p.atk_max ? ` with ${p.atk_max} or less ATK` : "");
  const w = SELECT_WHERE[p.zone || "mzone"];
  return w ? `${base} ${w[{ opp: 1, both: 2 }[p.side] || 0]}` : base;
}
function moveSelectText(block) {
  const count = block.n || 1;
  let filter = String(
    String(block.filter || "").trim() ? block.filter : selectFilter(block),
  )
    .trim()
    .replace(
      /\s+(?:to (?:your|the|its owner's) hand|to the GY|into (?:your|the) Deck(?: and shuffle)?|to the top of (?:your|the) Deck|on top of (?:your|the) Deck)$/,
      "",
    )
    .replace(/\bGraveyard\b/gi, "GY");
  if (!/^(up to |any number of |all |\d|"[^"]+"$)/i.test(filter))
    filter = (block.up_to ? `up to ${count} ` : `${count} `) + filter;
  else if (/^"[^"]+"$/.test(filter)) filter = `${count} ${filter}`;
  const oppHand = block.zone === "hand" && block.side === "opp";
  if (oppHand) filter = filter.replace(/ in your opponent's hand$/, " from it");
  const body =
    {
      hand: PILES.includes(block.zone)
        ? `add ${filter} to your hand`
        : `return ${filter} to the hand`,
      grave: `send ${filter} to the GY`,
      banish: `banish ${filter}`,
      deck: `shuffle ${filter} into the Deck`,
      decktop: `place ${filter} on top of the Deck`,
      deckbottom: `place ${filter} on the bottom of the Deck`,
      banish_down: `banish ${filter} face-down`,
      give: `give control of ${filter} to the other player`,
      destroy: `destroy ${filter}`,
      facedown: `change ${filter} to face-down Defense Position`,
      defense: `change ${filter} to Defense Position`,
      attack: `change ${filter} to Attack Position`,
      toggle: `change the battle position of ${filter}`,
    }[block.to || "destroy"] || `destroy ${filter}`;
  return oppHand ? "look at your opponent's hand and " + body : body;
}
// A filter that repeats the block's own count or zone ("1 \"Dark Magician\" from your hand or Deck") loses them, so the
// block's count, "up to" and zone say it (randomizer._bare_filter; Discord Dec 19 #56/57).
const bareFilter = (f) =>
  String(f || "")
    .trim()
    .replace(/^(?:up to \d+|any number of|\d+)\s+(?=\S)/i, "")
    .replace(
      /\s+(?:from|in) (?:your|the) (?:hand|Deck|GY|Graveyard|banished cards)(?:,? (?:or|and\/or|and)? ?(?:your )?(?:hand|Deck|GY|Graveyard|banished cards))*$/,
      "",
    );
// What a targeted ATK/DEF change does (randomizer._stat_effect_text): "it gains 500 ATK", "its DEF becomes 0".
function statEffectText(block) {
  const amount = Number(block.n) || 0,
    stat = block.stat || "ATK",
    mode = block.mode;
  if (mode === "set") return `its ${stat} becomes ${amount}`;
  if (mode === "half") return "its original ATK becomes half its original ATK";
  if (mode === "sub" || amount < 0)
    return `it loses ${Math.abs(amount)} ${stat}`;
  if (mode === "add" || amount > 0) return `it gains ${amount} ${stat}`;
  return "changes its stats";
}
// Fills a block's text template with its parameters, as the game's randomizer._fmt does (the preview only; the game writes the real text).
function fillBlock(text, block) {
  if (block.k === "move_select") return moveSelectText(block);
  if (/\{filter\} from your \{zone\}/.test(text || "") && block.filter) {
    const f = bareFilter(block.filter);
    if (f) block = { ...block, filter: f };
  }
  if (
    block.up_to &&
    /\} from your \{zone\}/.test(text || "") &&
    !/up to \{n\}/.test(text)
  )
    text = String(text).replace(
      /\{n\} (?=\{(?:filter|names_or)\})/,
      "up to {n} ",
    );
  text = String(text || "").replace(
    "{position}",
    { attack: " in face-up Attack Position", defense: " in Defense Position" }[
      block.position
    ] || "",
  );
  const count = block.n ?? 1,
    values = {
      n: count,
      s: count === 1 ? "" : "s",
      def_n: block.def_n ?? count,
      race: block.race || "",
      attr: block.attr || "",
      level: block.level ?? 2,
      six: count * 12,
      nth: ordinal(count),
      name: block.name || "",
      names: orList((block.names || []).map((cardName) => `"${cardName}"`)),
      names_or: orList((block.names || []).map((cardName) => `"${cardName}"`)),
      races_or: orList(block.races || []),
      side:
        {
          opp: "monsters your opponent controls",
          you: "monsters you control",
          all: "monsters on the field",
          both: "monsters on the field",
        }[block.side] || "monsters your opponent controls",
      deck_owner: block.side === "you" ? "your" : "your opponent's",
      summon_side:
        {
          opp: "your opponent",
          any: "either player",
          both: "either player",
          you: "you",
        }[block.side] || "your opponent",
      methods: orList(
        (block.methods || []).map(
          (method) =>
            ({ normal: "Normal", flip: "Flip", special: "Special" })[method] ||
            method,
        ),
      ),
      stats: (block.stats || []).join(" and "),
      filter:
        block.filter ||
        [block.attr, block.race].filter(Boolean).join(" ") +
          (block.kind === "st"
            ? "Spell/Trap Cards"
            : " monster" + (count > 1 ? "s" : "")),
      verb: FROM_PILE(block) ? "add" : TO_VERB[block.to] || "destroy",
      stat: block.stat || "ATK",
      effect: statEffectText(block),
      extreme:
        { high: "highest", low: "lowest" }[block.extreme] ||
        block.extreme ||
        "highest",
      deck_dest:
        block.to === "decktop" ? "on top of your Deck" : "into your Deck",
      card_type_name: block.card_type || block.kind || "Spell/Trap",
      // The card named by "Must be Special Summoned by" (blocks-editor.js saves its code and name).
      board:
        block.board_name ||
        (typeof block.board === "string" ? block.board : ""),
      // randomizer._fmt's zone names and "increase"/"gain" words ("from your GY", "Increase the ATK of ...").
      zone:
        {
          deck: "Deck",
          hand: "hand",
          gy: "GY",
          banished: "banished cards",
          deck_gy: "Deck or GY",
          deck_hand: "hand or Deck",
          hand_gy: "hand or GY",
          deck_hand_gy: "hand, Deck, or GY",
        }[block.zone] || "Deck",
      // Once per turn, not destroyed (Discord Dec 19 #52): by battle, card effects, or both.
      indes_by: ["battle", "card effects"].includes(block.by)
        ? block.by
        : "battle or card effects",
      change_verb:
        { minus: "decrease", plus: "increase" }[block.sign] || "change",
      attr_change_verb: { minus: "lose", plus: "gain" }[block.sign] || "change",
      // how long an ATK/DEF change lasts (randomizer.STAT_DURATIONS): the End Phase unless the block's duration says otherwise
      duration_text:
        game.statDurations?.[block.duration] ??
        game.statDurations?.end_phase ??
        " until the End Phase",
    };
  return String(text || "").replace(/\{(\w+)\}/g, (_match, key) =>
    key === "duration_text"
      ? values[key]
      : values[key] !== undefined && (values[key] !== "" || key === "s")
        ? String(values[key]).trim()
        : block[key] !== undefined && typeof block[key] !== "object"
          ? String(block[key])
          : "…",
  );
}
// An always-on block among an activated effect's actions becomes its own always-on effect, after it, as the game does
// (mod_hooks.split_always_on): "This card's effects cannot be negated. When this card is Summoned: draw ...".
// True for an action block that is always on (static, not an activated effect).
const isAlways = (block) =>
  game.blocks.acts?.find((act) => act.key === block?.k)?.always;
// Returns the effects with an activated effect's always-on actions split off into a 'continuous' effect after it.
// Effects that are not activated, or whose actions are all or none always-on, stay as they are.
export function splitAlwaysOn(effects) {
  return (effects || []).flatMap((effect) => {
    const acts = effect.acts || [],
      always = acts.filter(isAlways);
    if (
      (effect.kind || "activated") !== "activated" ||
      !always.length ||
      always.length === acts.length
    )
      return [effect];
    return [
      { ...effect, acts: acts.filter((block) => !isAlways(block)) },
      { kind: "continuous", acts: always },
    ];
  });
}
// Coin tosses and die rolls (randomizer._wrap_text and _dice_text): Heads or a right call runs the effect's actions,
// Tails or a wrong call runs "tails_acts", and each range of a die ("bands") runs its own actions.
// Blocks that hold other actions: coin, call, dice_mult, dice_branch.
const WRAPS = ["coin", "call", "dice_mult", "dice_branch"];
// [a, b, c] -> "a, b and c".
const joinAnd = (items) =>
  items.length < 2
    ? items.join("")
    : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
// Text of one range of a die roll, with its own costs and limits (randomizer._band_text): "1 (once per turn): Pay 500
// LP, and if you do, draw 2 cards, and you cannot conduct your Battle Phase this turn".
function bandText(band, what, costsText) {
  const dieResults = game.dieResults || { once: {}, locks: {} },
    limitKeys = (band.limits || []).map((limit) => limit.k);
  const locks = Object.entries(dieResults.locks)
    .filter(([key]) => limitKeys.includes(key))
    .map(([, text]) => text);
  if (locks.length) what += ", and " + joinAnd(locks);
  if (band.costs?.length)
    what = joinAnd(costsText(band.costs)) + ", and if you do, " + what;
  const once = Object.entries(dieResults.once).find(([key]) =>
    limitKeys.includes(key),
  )?.[1];
  return [what, once ? ` (${once})` : ""];
}
// Text of a coin or die block wrapped round the effect's actions.
function wrapText(wrapper, acts, effects, actsText, costsText = () => []) {
  const capitalize = (text) =>
      text ? text[0].toUpperCase() + text.slice(1) : text,
    tailsActsText = wrapper.tails_acts?.length
      ? actsText(wrapper.tails_acts)
      : "";
  const tails = tailsActsText || "nothing happens";
  if (wrapper.k === "coin" && (wrapper.coins || 1) > 1) {
    const coinCount = wrapper.coins,
      need = wrapper.heads || coinCount,
      when =
        coinCount === 2 && need === 2
          ? "both are Heads"
          : need === coinCount
            ? `all ${coinCount} are Heads`
            : `at least ${need} are Heads`;
    return `toss ${coinCount} coins. If ${when}: ${capitalize(effects)}. Otherwise: ${capitalize(tails)}`;
  }
  if (wrapper.k === "coin")
    return `toss a coin. Heads: ${capitalize(effects)}. Tails: ${capitalize(tails)}`;
  if (wrapper.k === "call")
    return `toss a coin and call it. If you call it right, ${effects}${tailsActsText ? `. If you call it wrong, ${tailsActsText}` : ""}`;
  if (wrapper.k === "dice_mult") {
    let text = effects;
    for (const act of acts)
      if (act.n != null)
        text = text.replace(String(act.n), `${act.n} × the result`);
    return `roll a six-sided die and ${text}`;
  }
  if (wrapper.k === "dice_branch") {
    const bands = wrapper.bands?.length
      ? wrapper.bands
      : [
          { lo: 1, hi: 3, acts: acts.slice(0, 1) },
          { lo: 4, hi: 6, acts: acts.slice(1, 2) },
        ];
    return (
      "roll a six-sided die. " +
      bands
        .map((band) => {
          const [what, once] = bandText(
            band,
            actsText(band.acts) || "nothing happens",
            costsText,
          );
          return `${band.lo}${band.lo === band.hi ? "" : "-" + band.hi}${once}: ${capitalize(what)}`;
        })
        .join(". ")
    );
  }
  return effects;
}
// The first letter of an effect after "You can": lower case unless it starts a name the game keeps capitalised
// (randomizer._deal_text's low: FLIP, Spell, Trap, Special, Tribute, Normal, Ritual, Fusion, the Types, all-caps words).
// Words that keep their capital letter when the text is lowered after "then" or "also" (game terms like Spell, Tribute, Fusion, the Types).
const KEEP_CAPITAL = new Set([
  "FLIP",
  "Spell",
  "Trap",
  "Special",
  "Tribute",
  "Normal",
  "Ritual",
  "Fusion",
  "Aqua",
  "Beast",
  "Beast-Warrior",
  "Dinosaur",
  "Dragon",
  "Fairy",
  "Fiend",
  "Fish",
  "Insect",
  "Machine",
  "Plant",
  "Pyro",
  "Reptile",
  "Rock",
  "Sea",
  "Spellcaster",
  "Thunder",
  "Warrior",
  "Winged",
  "Zombie",
]);
// Lowercases a sentence's first letter unless it starts with one of KEEP_CAPITAL.
const lowFirst = (text) => {
  const firstWord = text.split(" ")[0];
  return KEEP_CAPITAL.has(firstWord) ||
    (firstWord === firstWord.toUpperCase() && /[A-Z]/.test(firstWord))
    ? text
    : text.charAt(0).toLowerCase() + text.slice(1);
};
// True for card kinds that are used once and go to the GY (Normal and Quick-Play Spells, Ritual Spells, Normal and
// Counter Traps): their limit reads "You can only activate 1 ... per turn".
const oneShot = (card) =>
  (/Spell/.test(card?.type || "") &&
    /^(Normal|Quick-Play|Ritual)$/.test(card?.race || "Normal")) ||
  (/Trap/.test(card?.type || "") &&
    /^(Normal|Counter)$/.test(card?.race || "Normal"));
// Actions that equip this Equip Spell as they resolve (Premature Burial, Fulfillment of the Contract): with no timing
// they are the card's activation, so there is no "You can" (the game's randomizer.EQUIPS_SELF and _equips_self).
const EQUIPS_SELF = new Set([
  "equip_revive",
  "equip_revive_destroy",
  "equip_revive_gy",
  "equip_self_to_target",
  "equip_self_target_sel",
]);
const equipsSelf = (card, effect) =>
  card?.type === "Spell Card" &&
  card?.race === "Equip" &&
  !(effect.conds || []).some((cond) => blockDef("conds", cond.k)?.event) &&
  (effect.acts || []).some((block) => EQUIPS_SELF.has(block.k));
// An Equip Spell that names no monsters to equip says so first, as the game writes it (randomizer._deal_text).
function withEquipLine(card, effects, text) {
  const needsLine =
    card?.type === "Spell Card" &&
    card?.race === "Equip" &&
    text &&
    !text.includes("Equip only to") &&
    !(effects || []).some((effect) => equipsSelf(card, effect));
  return needsLine ? "Equip only to a face-up monster. " + text : text;
}
// A filter that already says where needs no second "on the field" after the stat, as the game writes it
// (randomizer._PLACE_TWICE): "the face-up monster(s) on the field with the highest ATK".
const PLACE_TWICE =
  /\b(on the field|you control|your opponent controls)( with the (?:highest|lowest) (?:ATK|DEF)) on the field\b/g;
// A card's whole text when the mod leaves it empty: its Fusion Materials or Ritual line, then its effects.
export const cardText = (card) =>
  [summonText(card), effectText(card.effects, card)].filter(Boolean).join("\n");
// A block's row in game-data.json.
const blockDef = (category, key) =>
  game.blocks[category]?.find((def) => def.key === key);
// One block in words: its text, or with field "tclause" its target ("target 1 monster on the field").
function blockWords(category, block, field = "text") {
  const meta = blockDef(category, block.k);
  if (specOf(block)) return modBlockWords(meta, block, field);
  let text = fillBlock(
    meta?.[field] || (field === "text" ? block.k : ""),
    block,
  ).replace(/\b(\d+) \1\b/g, "$1");
  // Movement blocks name only the verb ("return it"): where the card goes comes from the block's own setting.
  // No "except" filter: the game destroys all other cards on the field (randomizer.lua; Puddin' on Discord, Dec 11: Demise).
  if (
    category === "acts" &&
    field === "text" &&
    block.k === "destroy_all_except_sel" &&
    !String(block.filter || "").trim()
  )
    text = "destroy all other cards on the field";
  if (
    category === "acts" &&
    field === "text" &&
    meta?.example &&
    block.to &&
    !text.includes(TO_DEST[block.to] || "\n") &&
    !/ to (the|your|its owner's) (hand|GY)| into (the|your|its owner's) Deck| on top of/.test(
      text,
    )
  )
    text += FROM_PILE(block) ? " to your hand" : TO_DEST[block.to] || "";
  return tokenText(withDuration(text, block), block);
}
// The Mod Maker's own blocks, and older ones with a setting they gained, say their settings themselves. An always-on one
// is a sentence.
function modBlockWords(meta, block, field) {
  const text = field === "tclause" && !meta?.tclause ? "" : say(block, field);
  return isAlways(block) ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
setModBlockHelpers({ words: blockWords });
// The text the game would write for a card's effect blocks, as a preview.
export function effectText(effects, card) {
  const fill = blockWords;
  const part = (category, list) =>
    (list || []).map((block) => fill(category, block)).filter(Boolean);
  // As the game writes it (randomizer._deal_text): costs and the first action's target before the semicolon ("Target 1
  // monster on the field; return it to the hand"); a later targeting action keeps its own target ("..., then target 1
  // card; destroy it"). The Maker wrote "return to the hand it" without the target (example mod, 2026-12-08).
  const actText = (list) => {
    const first = (list || []).find(
      (block) => blockDef("acts", block.k)?.tclause,
    );
    return {
      target: first ? fill("acts", first, "tclause") : "",
      acts: (list || [])
        .map((block) =>
          block !== first && blockDef("acts", block.k)?.tclause
            ? fill("acts", block, "tclause") + "; " + fill("acts", block)
            : fill("acts", block),
        )
        .filter(Boolean),
      steps: list || [],
    };
  };
  const order = { rule: 0, continuous: 1, activated: 2 };
  const text = splitAlwaysOn(effects)
    .map((effect, i) => [effect, i])
    .sort(
      ([a, i], [b, j]) =>
        (order[a.kind || "activated"] ?? 3) -
          (order[b.kind || "activated"] ?? 3) || i - j,
    )
    .map(([effect]) => effect)
    .map((effect) => {
      // A coin toss or die roll (mod_hooks.WRAPS) wraps the actions; upkeep and curse damage are sentences of their own.
      const wrap = (effect.others || []).find((block) =>
          WRAPS.includes(block.k),
        ),
        standby = (effect.others || []).filter((block) =>
          ["upkeep", "curse_damage"].includes(block.k),
        );
      const rest = (effect.others || []).filter(
        (block) => block !== wrap && !standby.includes(block),
      );
      // A die with ranges and no actions of its own takes its target from the ranges' actions (mod_hooks.band_acts).
      const ownActs =
        wrap?.k === "dice_branch" && wrap.bands?.length && !effect.acts?.length
          ? wrap.bands.flatMap((band) => band.acts || [])
          : effect.acts;
      // Limits as the game writes them (randomizer._deal_text): "Once per turn: ..." before the effect, the by-name limits
      // as a sentence with the card's name, and "the turn you activate this card/effect". They read "Opt." (Dec 8).
      const limitKeys = (effect.limits || []).map((limit) => limit.k),
        what = oneShot(card) ? "card" : "effect",
        name = card?.name || "this card";
      const per = (period) =>
        oneShot(card)
          ? `You can only activate 1 "${name}" per ${period}`
          : `You can only use this effect of "${name}" once per ${period}`;
      const limits = (effect.limits || [])
        .filter((limit) => limit.k !== "opt")
        .map((limit) =>
          limit.k === "hopt"
            ? per("turn")
            : limit.k === "once_duel"
              ? per("Duel")
              : isModBlock(limit.k)
                ? fill("limits", { ...limit, what }).replace(/\.$/, "")
                : tokenText(
                    fillBlock(
                      String(blockDef("limits", limit.k)?.text || "").replace(
                        "{what}",
                        what,
                      ),
                      limit,
                    ),
                    limit,
                  ).replace(/\.$/, ""),
        )
        .filter(Boolean);
      // A timing opens the sentence ("When ...:"); a condition follows it ("..., if ...:"), or stands alone before the
      // effect of a card used once ("Activate only if ....") and before an always-on one ("While ..., ...").
      const isTiming = (cond) => blockDef("conds", cond.k)?.event;
      const alwaysOn = isAlways((effect.acts || [])[0]);
      const conds = part("conds", (effect.conds || []).filter(isTiming)),
        states = joinAnd(
          part(
            "conds",
            (effect.conds || []).filter((cond) => !isTiming(cond)),
          ),
        ),
        statesFirst =
          states && !alwaysOn && oneShot(card) && !conds.length
            ? `Activate only if ${states}. `
            : "",
        costs = part("costs", effect.costs),
        { target, acts, steps } = actText(ownActs),
        others = part("others", rest);
      const pre =
        costs.join(", ") + (costs.length && target ? ", then " : "") + target;
      let effects = [
        acts.length === steps.length
          ? joinSteps(steps, acts)
          : acts.join(", then "),
        ...others,
      ]
        .filter(Boolean)
        .join(", then ");
      if (wrap)
        effects = wrapText(
          wrap,
          effect.acts || [],
          effects,
          (list) =>
            joinSteps(
              list || [],
              (list || []).map((block) => fill("acts", block)),
            ),
          (list) => part("costs", list),
        );
      // After "When ...:" the effect starts with a capital, as on real cards ("FLIP: Target 1 monster ...").
      // "You can ..." as the game writes it (randomizer._deal_text): every activated effect but a Normal/Quick-Play/Ritual
      // Spell's or Normal/Counter Trap's and a forced trigger's; "You can" needs a verb, so an effect starting "this card
      // gains ..." reads "You can activate this effect; this card gains ..."; "during the End Phase, ..." goes in front.
      const leads = [
        ...(limitKeys.includes("opt") ? ["Once per turn"] : []),
        ...(conds.length ? [conds.join(", ")] : []),
        ...(states && !alwaysOn && !statesFirst ? ["if " + states] : []),
      ];
      let body = (pre ? pre + "; " : "") + effects,
        lead = leads.length
          ? leads
              .map((leadText, i) => (i ? lowFirst(leadText) : leadText))
              .join(", ") + ": "
          : "";
      if ((effect.kind || "activated") === "activated" && body.trim()) {
        const once = oneShot(card) || equipsSelf(card, effect),
          trigger = (effect.conds || []).find(
            (cond) => blockDef("conds", cond.k)?.event,
          ),
          forced =
            !!trigger &&
            !!(blockDef("conds", trigger.k)?.forced || trigger.mandatory);
        const first = effects.split(" ")[0].toLowerCase();
        if (
          !once &&
          !pre &&
          !forced &&
          ([
            "this",
            "your",
            "you",
            "it",
            "monsters",
            "all",
            "both",
            "each",
            "the",
            "at",
            // an effect that starts with its own duration: "for the rest of this turn ..." (item 74, Dec 27)
            "for",
            "after",
            "until",
          ].includes(first) ||
            startsWithoutVerb(steps[0]?.k, first) ||
            /^\d/.test(first))
        )
          body = "activate this effect; " + effects;
        const when =
          !pre && !once ? /^(during [^,;:]+?),\s*(.*)$/i.exec(body) : null;
        if (when && !lead) {
          lead = when[1].charAt(0).toUpperCase() + when[1].slice(1) + ": ";
          body = when[2];
        } else if (when) {
          lead =
            lead.slice(0, -2) +
            ", " +
            when[1].charAt(0).toLowerCase() +
            when[1].slice(1) +
            ": ";
          body = when[2];
        }
        const setsFirst = body.startsWith("Set ") && isModBlock(steps[0]?.k);
        if (!once && !forced)
          body = "You can " + (setsFirst ? body : lowFirst(body));
      }
      if (states && alwaysOn) body = `While ${states}, ${lowFirst(body)}`;
      let text =
        statesFirst + lead + body.charAt(0).toUpperCase() + body.slice(1);
      text = text.charAt(0).toUpperCase() + text.slice(1);
      if (text && !/[.!]$/.test(text)) text += ".";
      text = text.replace(PLACE_TWICE, "$1$2");
      if (!body.trim()) text = "";
      return [
        text +
          (limits.length
            ? " " +
              limits
                .join(". ")
                .replace(/^./, (letter) => letter.toUpperCase()) +
              "."
            : ""),
        ...standby.map((block) => fill("others", block)),
      ]
        .filter(Boolean)
        .join(" ");
    })
    .filter(Boolean)
    .join("\n");
  return withEquipLine(card, effects, saidOnce(text));
}
// A sentence two effects both bring is written once, as the game does (randomizer: "written once").
function saidOnce(text) {
  const said = new Set();
  const isNew = (sentence) => !said.has(sentence) && said.add(sentence);
  return text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=\.) (?=[A-Z"])/)
        .filter(isNew)
        .join(" "),
    )
    .filter(Boolean)
    .join("\n");
}

// ---- What the card looks like ----------------------------------------------------------------------------------------
// The frame name for a card's type, used to draw the preview.
const FRAME = (card) =>
  card.type === "Spell Card"
    ? "spell"
    : card.type === "Trap Card"
      ? "trap"
      : /Fusion/.test(card.type)
        ? "fusion"
        : /Ritual/.test(card.type)
          ? "ritual"
          : /Normal Monster|Token/.test(card.type)
            ? "normal"
            : "effect";
// Draws the card's face (a DOM element) for the list and the preview.
// The most Level stars a card face shows.
const MAX_LEVEL_STARS = 12;
export function cardFace(card, { art = null, text = "" } = {}) {
  const monster = MONSTER_TYPES.includes(card.type),
    frame = FRAME(card);
  const kind = monster
    ? `[${[card.race || "?", ...(card.type === "Normal Monster" ? [] : [card.type.replace(/ Monster$/, "").replace(/^Effect$/, "Effect")])].join(" / ")}]`
    : `[${card.type === "Spell Card" ? "Spell" : "Trap"} Card${card.race && card.race !== "Normal" ? " · " + card.race : ""}]`;
  const attr = monster
    ? card.attribute || "?"
    : card.type === "Spell Card"
      ? "SPELL"
      : "TRAP";
  return el(
    "div",
    {
      class: "card-face frame-" + frame,
      role: "img",
      "aria-label": `${card.name || "New card"} card preview`,
    },
    el(
      "div",
      { class: "cf-name" },
      el("span", { text: card.name || "New card" }),
      el("span", {
        class: "cf-attr attr-" + attr.toLowerCase(),
        text: attr.slice(0, 1),
      }),
    ),
    monster
      ? el("div", {
          class: "cf-stars",
          text: "★".repeat(
            Math.max(0, Math.min(MAX_LEVEL_STARS, Number(card.level) || 0)),
          ),
        })
      : el("div", { class: "cf-stars" }),
    el(
      "div",
      { class: "cf-art" },
      art
        ? el("img", { src: art, alt: "" })
        : el(
            "span",
            { class: "cf-noart" },
            icon("image"),
            el("small", { text: "No picture yet" }),
          ),
    ),
    el(
      "div",
      { class: "cf-text" },
      el("div", { class: "cf-kind", text: kind }),
      el("div", { class: "cf-desc", text: text || card.desc || "" }),
      monster
        ? el("div", {
            class: "cf-stats",
            text: `ATK/${card.atk ?? "?"}  DEF/${card.defense ?? "?"}`,
          })
        : null,
    ),
    el("div", { class: "cf-id", text: String(card.id || "") }),
  );
}

// ---- The page --------------------------------------------------------------------------------------------------------
export function renderCards(main, rerender) {
  const data = cards(),
    adds = data.add || [],
    changes = data.change || {};
  fetchRealPicturesSoon(rerender);
  if (selected?.kind === "add" && !adds[selected.index]) selected = null;
  if (selected?.kind === "change" && !changes[selected.id]) selected = null;
  if (!selected && adds.length) selected = { kind: "add", index: 0 };
  if (!selected && Object.keys(changes).length)
    selected = { kind: "change", id: Object.keys(changes)[0] };
  const studio = el("div", { class: "studio" });
  studio.append(cardList(data, rerender));
  if (!selected) {
    studio.append(
      el(
        "div",
        { class: "studio-empty" },
        icon("card", "big"),
        el("h3", { text: "No cards yet" }),
        el("p", {
          class: "muted",
          text: "Make a new card, or change one of the game's cards (its name, text, stats, picture or script).",
        }),
        el(
          "div",
          { class: "row" },
          el(
            "button",
            {
              type: "button",
              class: "primary",
              onclick: () => addCard(rerender),
            },
            icon("plus"),
            el("span", { text: "New card" }),
          ),
        ),
      ),
    );
    main.append(studio);
    return;
  }
  if (selected.kind === "add")
    studio.append(...editNew(adds[selected.index], rerender));
  else
    studio.append(...editChange(selected.id, changes[selected.id], rerender));
  main.append(studio);
}

// Adds a new empty card (or a copy of `from`) with the next free mod card id.
export function addCard(rerender, from = null, folder = "") {
  const data = cards(),
    card = from
      ? structuredClone(from)
      : {
          type: "Effect Monster",
          race: "Warrior",
          attribute: "DARK",
          level: 4,
          atk: 1500,
          defense: 1000,
        };
  if (folder) card.folder = folder;
  card.id = nextCardId();
  if (from) card.name = (from.name || "Card") + " (copy)";
  (data.add ??= []).push(card);
  selected = { kind: "add", index: data.add.length - 1 };
  changed();
  rerender();
  requestAnimationFrame(() =>
    document.querySelector(".studio-form input")?.focus(),
  );
}

// "New folder" (user, Dec 13: "add a \"New Folder\" button to the top of the card editor"): a named folder, empty until
// cards are dragged onto it or given it in their Folder field.
async function newFolder(data, rerender) {
  const taken = new Set(
    [...(data.add || []).map(folderOf), ...(data._folders || [])]
      .filter(Boolean)
      .map((n) => n.toLowerCase()),
  );
  let n = 1;
  while (taken.has(`new folder${n > 1 ? " " + n : ""}`)) n++;
  const input = el("input", {
    type: "text",
    value: `New folder${n > 1 ? " " + n : ""}`,
    maxlength: 60,
    "aria-label": "Folder name",
  });
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      input
        .closest(".modal")
        ?.querySelector(".modal-buttons .primary")
        ?.click();
    }
  };
  const go = await ask({
    title: "New folder",
    icon: "folder",
    text: el(
      "div",
      { class: "stack" },
      input,
      el("small", {
        class: "hint",
        text: "Drag cards onto the folder in the list, or pick it in a card's Folder field.",
      }),
    ),
    buttons: [
      { label: "Make the folder", value: true, kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  const name = input.value.trim().slice(0, 60);
  if (!go || !name) return;
  if (taken.has(name.toLowerCase())) {
    toast(`There is already a folder named ${name}.`, { level: "error" });
    return;
  }
  data._folders = [...(data._folders || []), name];
  changed();
  rerender();
}

let listScroll = 0;
// The left column: all new and changed cards with a search box.
function cardList(data, rerender) {
  const adds = data.add || [],
    changes = Object.entries(data.change || {});
  const search = el("input", {
    type: "search",
    placeholder: "Find a card…",
    "aria-label": "Find a card",
  });
  search.value = query.text;
  const items = [];
  const row = (title, sub, art, selection, isOn, card) => {
    const button = el(
      "button",
      {
        type: "button",
        class: "card-row" + (isOn ? " active" : ""),
        onclick: () => {
          selected = selection;
          rerender();
        },
      },
      el(
        "span",
        { class: "card-row-icon" + (art ? " has-art" : "") },
        art
          ? el("img", {
              class: "card-row-art",
              src: art,
              alt: "",
              draggable: "false",
            })
          : null,
        cardIcon(card),
      ),
      el(
        "span",
        { class: "card-row-text" },
        el("strong", { text: title }),
        el("small", { text: sub }),
      ),
    );
    button.dataset.find = (title + " " + sub).toLowerCase();
    items.push(button);
    return peekable(button, selection.kind === "add" ? card?.id : selection.id);
  };
  // Folders made with "New folder" that hold no card yet (cards/cards.json "_folders": the Maker's own list; the game
  // ignores it). A card goes in one by its Folder field or by dragging its row onto the folder.
  const emptyFolders = (data._folders || []).filter(
    (n) => typeof n === "string" && n.trim(),
  );
  const moveTo = (card, name) => {
    if (name) card.folder = name;
    else delete card.folder;
    changed();
    rerender();
  };
  const list = el(
    "div",
    { class: "card-list" },
    dropOnto(
      el(
        "div",
        {
          class: "card-list-head",
          title: "Drop a card here to take it out of its folder",
        },
        icon("card"),
        el("strong", { text: "New cards" }),
        el("span", { class: "count", text: String(adds.length || "") }),
        el(
          "button",
          {
            type: "button",
            class: "new-folder",
            title: "Make a folder for new cards",
            onclick: () => newFolder(data, rerender),
          },
          icon("folder"),
          el("span", { text: "New folder" }),
        ),
      ),
      "cards",
      "",
      moveTo,
    ),
    // Folders (folders.js): new cards grouped by their "folder".
    ...groupRows(
      adds.map((card, i) => [
        card,
        row(
          card.name || "New card",
          `${card.id || "no ID"} · ${card.type || ""}`,
          cardArtURL(card.id),
          { kind: "add", index: i },
          selected?.kind === "add" && selected.index === i,
          card,
        ),
      ]),
      {
        scope: "cards",
        addLabel: "New card here",
        extra: emptyFolders,
        onMove: moveTo,
        onRename: (old, name) => {
          for (const card of adds)
            if (folderOf(card) === old) card.folder = name;
          if (data._folders)
            data._folders = [
              ...new Set(data._folders.map((n) => (n === old ? name : n))),
            ];
          changed();
          rerender();
        },
        onDelete: (name) => {
          data._folders = (data._folders || []).filter((n) => n !== name);
          if (!data._folders.length) delete data._folders;
          changed();
          rerender();
        },
        onAdd: (name) => addCard(rerender, null, name),
      },
    ),
    el(
      "button",
      { type: "button", class: "add", onclick: () => addCard(rerender) },
      icon("plus"),
      el("span", { text: "New card" }),
    ),
    edoproButtons(rerender, () => changed()),
    el(
      "div",
      { class: "card-list-head" },
      icon("rule"),
      el("strong", { text: "Changed game cards" }),
      el("span", { class: "count", text: String(changes.length || "") }),
    ),
    ...changes.map(([id, change]) =>
      row(
        change.name || gameCard(id)?.[1] || "Card " + id,
        `${id} · changed`,
        cardArtURL(id),
        { kind: "change", id },
        selected?.kind === "change" && selected.id === id,
        {
          type: change.type || gameCard(id)?.[2],
          race: change.race || gameCard(id)?.[3],
        },
      ),
    ),
  );
  const pick = el("input", {
    type: "text",
    list: "dl-cards",
    placeholder: "A game card's name or ID",
    "aria-label": "Game card to change",
  });
  const change = () => {
    const id = cardId(pick.value);
    if (!id || !gameCard(id)) {
      toast("Pick one of the game's cards from the list.", { level: "error" });
      return;
    }
    (data.change ??= {})[id] ??= {};
    selected = { kind: "change", id: String(id) };
    changed();
    rerender();
  };
  pick.onkeydown = (e) => {
    if (e.key === "Enter") change();
  };
  list.append(
    el(
      "div",
      { class: "row" },
      pick,
      el(
        "button",
        { type: "button", title: "Change this game card", onclick: change },
        icon("plus"),
      ),
    ),
    ...archetypeRows(rerender),
  );
  search.oninput = () => {
    query.text = search.value;
    const needle = search.value.trim().toLowerCase();
    for (const item of items)
      item.hidden = !!needle && !item.dataset.find.includes(needle);
    syncFolders(list, !!needle);
  };
  queueMicrotask(() => search.oninput());
  // The list scrolls on its own and every change draws the page again: keep its place (Discord Dec 12, Dragunfire: "any
  // modifications puts the list back at the top and i need to scroll down everytime").
  const aside = el("aside", { class: "studio-list" }, search, list);
  aside.onscroll = () => {
    listScroll = aside.scrollTop;
  };
  requestAnimationFrame(() => {
    aside.scrollTop = listScroll;
  });
  return aside;
}

// How a Fusion or Ritual Monster is summoned (user, Dec 10: "when fusion or ritual monster is selected (for custom cards)
// allow players to choose which materials or ritual spells have to be used to summon them in a very simple and obvious
// way"). A Fusion Monster lists its Fusion Materials (card.materials, as randomized Fusions: {k:'code', v:id}, {k:'race',
// v:'Dragon'}, {k:'attr', v:'DARK'}, {k:'normal'|'low'|'high'}); a Ritual Spell names the monster it Ritual Summons
// (card.ritual_for). A Ritual Monster's "Ritual Spell" panel shows and edits the same ritual_for of the mod's Ritual
// Spells, so both sides always agree (user: "settings and selections inside the modmaker should be synched with each
// other"). The game builds both (mod_hooks.build_block_cards) and writes the card text.
// itch.io, Dec 11: "Elemental HERO Nova Master" ("1 'Elemental HERO' monster + 1 FIRE monster") and the Neos Fusions
// ("Elemental HERO Neos (or 1 Fusion Monster that mentions it) + 1 Effect Monster") could not be made: archetypes
// ({k:'arch', v:'Elemental HERO'}), any Effect Monster and "a card, or a Fusion Monster that mentions it" ({k:'mentions', v:id}).
// The kinds of Fusion Material / Ritual Tribute a card can name: [stored kind, label]. Stored on the card as materials: [{kind: ..., ...}].
export const MATERIAL_KINDS = [
  ["code", "A specific card"],
  ["mentions", "A card, or a Fusion Monster that mentions it"],
  ["arch", "Any monster of an archetype"],
  ["race", "Any monster of a Type"],
  ["attr", "Any monster of an Attribute"],
  ["effect", "Any Effect Monster"],
  ["normal", "Any Normal Monster"],
  ["low", "Any Level 4 or lower monster"],
  ["high", "Any Level 5 or higher monster"],
];
// Card kinds by the card's type text. A Ritual Spell is a 'Spell Card' whose race column holds its Spell kind 'Ritual'.
const isFusion = (card) => /Fusion/.test(card?.type || "");
const isRitualMonster = (card) =>
  /Ritual/.test(card?.type || "") && card?.type !== "Spell Card";
const isRitualSpell = (card) =>
  card?.type === "Spell Card" && card?.race === "Ritual";
// Every card by ID: the game's and the mod's own (the mod's win).
function cardIndex() {
  const out = new Map(
    game.cards.map(([id, name, type, race, attribute, level]) => [
      Number(id),
      {
        id: Number(id),
        name,
        type,
        race,
        attribute,
        level: Number(level) || 0,
      },
    ]),
  );
  for (const card of cards().add || [])
    if (card.id)
      out.set(Number(card.id), {
        id: Number(card.id),
        name: card.name || "New card",
        type: card.type || "",
        race: card.race || "",
        attribute: card.attribute || "",
        level: Number(card.level) || 0,
        mod: card,
      });
  return out;
}
// "Blue-Eyes White Dragon" + 1 Dragon monster, as the game writes it (randomizer._materials_text).
export function materialsText(materials, index = cardIndex()) {
  const describeMaterial = (material) =>
    material.k === "code"
      ? `"${index.get(Number(material.v))?.name || material.v}"`
      : material.k === "race"
        ? `1 ${material.v} monster`
        : material.k === "attr"
          ? `1 ${material.v} monster`
          : material.k === "mentions"
            ? `"${index.get(Number(material.v))?.name || material.v}" (or 1 Fusion Monster that mentions it)`
            : material.k === "arch"
              ? material.v
                ? `1 "${material.v}" monster`
                : ""
              : material.k === "effect"
                ? "1 Effect Monster"
                : material.k === "normal"
                  ? "1 Normal Monster"
                  : material.k === "low"
                    ? "1 Level 4 or lower monster"
                    : material.k === "high"
                      ? "1 Level 5 or higher monster"
                      : "";
  const texts = (materials || []).map(describeMaterial).filter(Boolean),
    counts = new Map();
  for (const text of texts) counts.set(text, (counts.get(text) || 0) + 1);
  const out = [];
  for (const text of texts) {
    if (
      out.includes(text) ||
      (text.startsWith("1 ") &&
        out.some((entry) => entry.endsWith(text.slice(2) + "s")))
    )
      continue;
    const count = counts.get(text);
    if (count > 1 && text.startsWith("1 ") && / monster$/i.test(text))
      out.push(`${count} ${text.slice(2)}s`);
    else if (count > 1 && text.startsWith("1 "))
      out.push(`${count} ${text.slice(2)}`);
    else for (let i = 0; i < count; i++) out.push(text);
  }
  return out.join(" + ");
}
// The line the game puts first on the card (mod_hooks.summon_text).
export function summonText(card, index = cardIndex()) {
  if (isRealCard(card.id) && !card.effects?.length) return ""; // its official script and text (officialSummonBox)
  if (isFusion(card) && card.materials?.length)
    return materialsText(card.materials, index);
  if (isRitualSpell(card) && card.ritual_for) {
    const ritualMonster = index.get(Number(card.ritual_for));
    return `This card is used to Ritual Summon "${ritualMonster?.name || card.ritual_for}". You must also Tribute monsters from your hand or field whose total Levels equal ${ritualMonster?.level || "its Level"} or more.`;
  }
  return "";
}
// A name box with the matching cards as suggestions; it calls pick(id) with the card whose name was typed (or null).
function cardNameInput(value, choices, pick, placeholder) {
  const listId = "cards-" + Math.random().toString(36).slice(2);
  const input = el("input", {
    type: "text",
    list: listId,
    placeholder,
    value: value || "",
    "aria-label": placeholder,
  });
  const byName = new Map(
    choices.map((card) => [card.name.toLowerCase(), card]),
  );
  const check = () => {
    const card = byName.get(input.value.trim().toLowerCase());
    input.classList.toggle("bad", !!input.value.trim() && !card);
    return card;
  };
  input.addEventListener("change", () => {
    const card = check();
    if (card || !input.value.trim()) pick(card ? card.id : null);
  });
  input.addEventListener("input", check);
  return el(
    "span",
    { class: "card-name-input" },
    input,
    el(
      "datalist",
      { id: listId },
      ...choices.map((card) => el("option", { value: card.name })),
    ),
  );
}
// A card's new ID or name follows it everywhere the mod uses it (user, Dec 10: "settings and selections inside the
// modmaker should be synched with each other"): packs, decks and starter decks, Fusion Materials and Ritual Spells,
// block settings, CPU hints, duelists' signature cards, test duels, .ydk decks and Lua scripts. Card IDs are 9-digit
// numbers, so a value equal to the old ID is that card: JSON values, and the ID as a word in .ydk/.lua text. Returns how
// many places changed.
export function followCardId(oldId, newId) {
  const from = Number(oldId),
    to = Number(newId);
  let changes = 0;
  if (!from || !to || from === to) return 0;
  const walk = (value) => {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        if (value[i] === from) {
          value[i] = to;
          changes++;
        } else if (value[i] === String(from)) {
          value[i] = String(to);
          changes++;
        } else if (value[i] && typeof value[i] === "object") walk(value[i]);
      }
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const oldKey of Object.keys(value)) {
      const child = value[oldKey];
      if (oldKey === String(from) && !(String(to) in value)) {
        value[String(to)] = child;
        delete value[oldKey];
        changes++;
      }
      const newKey = oldKey === String(from) ? String(to) : oldKey;
      if (child === from) {
        value[newKey] = to;
        changes++;
      } else if (child === String(from) && newKey !== "id") {
        value[newKey] = String(to);
        changes++;
      } else if (child && typeof child === "object") walk(child);
    }
  };
  for (const [path, data] of Object.entries(project.files))
    if (path !== "mod.json") walk(data);
  const word = new RegExp(`\\b${from}\\b`, "g");
  for (const [path, text] of Object.entries(project.text))
    if (/\.(ydk|lua)$/i.test(path) && word.test(text)) {
      project.text[path] = text.replace(word, String(to));
      changes++;
      word.lastIndex = 0;
    }
  return changes;
}
// How many places of the mod still name a card ID (JSON values and .ydk/.lua text).
export function cardUses(id) {
  const word = new RegExp(`(^|[^0-9])${Number(id)}(?![0-9])`, "g");
  let count = 0;
  for (const [path, data] of Object.entries(project.files))
    if (path !== "mod.json" && !path.startsWith("i18n/"))
      count += (JSON.stringify(data).match(word) || []).length;
  for (const [path, text] of Object.entries(project.text))
    if (/\.(ydk|lua)$/i.test(path) && path !== scriptPath(id))
      count += (text.match(word) || []).length;
  return count;
}
// When a card is renamed, places that store its name follow: block settings that keep the name beside the ID (block
// card lists, recipes), and duelists' signature cards (by name). Returns how many places changed.
export function followCardName(id, oldName, newName) {
  const code = Number(id);
  let changes = 0;
  if (!oldName || !newName || oldName === newName) return 0;
  const walk = (value) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!value || typeof value !== "object") return;
    if (Number(value.code) === code && value.name === oldName) {
      value.name = newName;
      changes++;
    }
    for (const [codes, names] of [
      ["codes", "names"],
      ["codes", "names_or"],
    ])
      if (Array.isArray(value[codes]) && Array.isArray(value[names]))
        value[codes].forEach((listedCode, i) => {
          if (Number(listedCode) === code && value[names][i] === oldName) {
            value[names][i] = newName;
            changes++;
          }
        });
    for (const child of Object.values(value))
      if (child && typeof child === "object") walk(child);
  };
  for (const [path, data] of Object.entries(project.files))
    if (path !== "mod.json") walk(data);
  // Signature cards are names: only when no other card still has the old name.
  if (!cardIndexHasName(oldName, code)) {
    const renameSignatures = (value) => {
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          if (value[i] === oldName) {
            value[i] = newName;
            changes++;
          } else renameSignatures(value[i]);
        }
      } else if (value && typeof value === "object")
        Object.values(value).forEach(renameSignatures);
    };
    renameSignatures(project.files["characters.json"]);
  }
  return changes;
}
// True if another card already has this name.
const cardIndexHasName = (name, except) =>
  [...cardIndex().values()].some(
    (card) => card.id !== except && card.name === name,
  );

// An imported real card (EDOPro's ID) with no effect blocks runs its official script, which already summons it the
// official way (mod-merge.js builtFromBlocks): the box says so instead of asking for materials (itch.io, Dec 11: imported
// Elemental HERO Fusions "need manual fixing").
function officialSummonBox(card, rerender, title, says) {
  const stale =
    (isFusion(card) && card.materials?.length) ||
    (isRitualSpell(card) && card.ritual_for);
  const firstLine = String(card.desc || "")
      .split("\n")[0]
      .trim(),
    hasOwnScript = !!project.text[scriptPath(card.id)];
  return el(
    "section",
    { class: "panel summon-box" },
    el("h4", { class: "section" }, icon("card"), el("span", { text: title })),
    el("p", { class: "hint", text: says }),
    isFusion(card) && firstLine
      ? el("p", { class: "hint", text: "On the card: " + firstLine })
      : null,
    stale
      ? el("p", {
          class: "warn-text",
          text: "The choices made here before are not used: its official script has its own.",
        })
      : null,
    hasOwnScript
      ? el("p", {
          class: "hint",
          text: "It runs the Lua script in the Effect box below: change them there.",
        })
      : null,
    el(
      "div",
      { class: "row wrap" },
      hasOwnScript
        ? null
        : el(
            "button",
            {
              type: "button",
              title:
                "Load the card's official EDOPro script into the Lua editor",
              onclick: () => editOfficial(card, rerender),
            },
            icon("code"),
            el("span", { text: "Change them in its Lua…" }),
          ),
      stale
        ? el(
            "button",
            {
              type: "button",
              onclick: () => {
                delete card.materials;
                delete card.ritual_for;
                changed();
                rerender();
              },
            },
            icon("trash"),
            el("span", { text: "Clear the old choices" }),
          )
        : null,
    ),
  );
}
// The Fusion Materials / Ritual line editor: card.materials for a Fusion Monster, card.ritual_for (the id of the Ritual
// Monster) for a Ritual Spell; the game builds the card from them (mod_hooks.build_block_cards).
function summonBox(card, rerender) {
  const index = cardIndex(),
    all = [...index.values()];
  const monsters = all.filter(
    (card) => card.type && !/Spell|Trap|Token/.test(card.type),
  );
  const official = isRealCard(card.id) && !card.effects?.length;
  if (official && isFusion(card))
    return officialSummonBox(
      card,
      rerender,
      "Fusion Materials",
      'Its official EDOPro script gives it the Fusion Materials its text names: "Polymerization" and other Fusion Spells use them.',
    );
  if (official && isRitualSpell(card))
    return officialSummonBox(
      card,
      rerender,
      "Ritual Summons",
      "Its official EDOPro script Ritual Summons the monster its text names.",
    );
  if (isFusion(card)) {
    const materials = card.materials || [];
    const setMaterials = (list) => {
      if (list.length) card.materials = list;
      else delete card.materials;
      changed();
      rerender();
    };
    const rows = materials.map((material, i) => {
      const update = (next) => {
        const list = [...materials];
        list[i] = next;
        setMaterials(list);
      };
      const kind = el(
        "select",
        { "aria-label": "Material" },
        ...MATERIAL_KINDS.map(([materialKind, label]) =>
          el("option", {
            value: materialKind,
            text: label,
            selected: material.k === materialKind,
          }),
        ),
      );
      kind.onchange = () =>
        update(
          kind.value === "race"
            ? { k: "race", v: "Dragon" }
            : kind.value === "attr"
              ? { k: "attr", v: "DARK" }
              : kind.value === "arch"
                ? { k: "arch", v: "" }
                : { k: kind.value },
        );
      let value = null;
      if (material.k === "code" || material.k === "mentions")
        value = cardNameInput(
          index.get(Number(material.v))?.name,
          monsters,
          (id) => update(id ? { k: material.k, v: id } : { k: material.k }),
          "Card name",
        );
      else if (material.k === "arch") {
        const listId = "arch-" + Math.random().toString(36).slice(2);
        const input = el("input", {
          type: "text",
          list: listId,
          placeholder: "Archetype, like Elemental HERO",
          "aria-label": "Archetype",
          value: material.v || "",
        });
        input.onchange = () => update({ k: "arch", v: input.value.trim() });
        value = el(
          "span",
          { class: "card-name-input" },
          input,
          el(
            "datalist",
            { id: listId },
            ...[...new Set(allArchetypes().map(([, name]) => name))].map(
              (archetype) => el("option", { value: archetype }),
            ),
          ),
        );
      } else if (material.k === "race" || material.k === "attr") {
        const options = material.k === "race" ? RACES : ATTRIBUTES;
        value = el(
          "select",
          { "aria-label": material.k === "race" ? "Type" : "Attribute" },
          ...options.map((option) =>
            el("option", {
              value: option,
              text: option,
              selected: material.v === option,
            }),
          ),
        );
        value.onchange = () => update({ k: material.k, v: value.value });
      }
      return el(
        "div",
        { class: "summon-row" },
        el("b", { class: "summon-n", text: `${i + 1}` }),
        kind,
        value,
        el(
          "button",
          {
            type: "button",
            class: "icon-button",
            title: "Remove this material",
            "aria-label": "Remove this material",
            onclick: () => setMaterials(materials.filter((_, j) => j !== i)),
          },
          icon("trash"),
        ),
      );
    });
    const missing = materials.filter(
      (material) =>
        ((material.k === "code" || material.k === "mentions") &&
          !index.has(Number(material.v))) ||
        (material.k === "arch" && !String(material.v || "").trim()),
    ).length;
    return el(
      "section",
      { class: "panel summon-box" },
      el(
        "h4",
        { class: "section" },
        icon("card"),
        el("span", { text: "Fusion Materials" }),
      ),
      el("p", {
        class: "hint",
        text: 'The monsters a Fusion Summon of this card uses ("Polymerization" or any other Fusion Spell).',
      }),
      ...rows,
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            type: "button",
            onclick: () => setMaterials([...materials, { k: "code" }]),
          },
          icon("plus"),
          el("span", { text: "Add a material" }),
        ),
      ),
      materials.length === 1
        ? el("p", {
            class: "warn-text",
            text: "A Fusion Monster needs at least 2 materials.",
          })
        : null,
      !materials.length
        ? el("p", {
            class: "warn-text",
            text: "Without materials it cannot be Fusion Summoned.",
          })
        : null,
      missing
        ? el("p", {
            class: "error",
            text: "Type a card name from the list for each card material, and an archetype for each archetype material.",
          })
        : null,
      materials.length >= 2 && !missing
        ? el("p", {
            class: "hint",
            text: "On the card: " + materialsText(materials, index),
          })
        : null,
    );
  }
  if (isRitualSpell(card)) {
    const target = index.get(Number(card.ritual_for));
    return el(
      "section",
      { class: "panel summon-box" },
      el(
        "h4",
        { class: "section" },
        icon("card"),
        el("span", { text: "Ritual Summons" }),
      ),
      el("p", {
        class: "hint",
        text: "The Ritual Monster this Spell Ritual Summons. The player also Tributes monsters whose Levels add up to its Level. Effect blocks below happen right after the Ritual Summon.",
      }),
      el(
        "div",
        { class: "summon-row" },
        cardNameInput(
          target?.name,
          monsters.filter(isRitualMonster),
          (id) => {
            if (id) card.ritual_for = id;
            else delete card.ritual_for;
            changed();
            rerender();
          },
          "Ritual Monster name",
        ),
      ),
      !card.ritual_for
        ? el("p", {
            class: "warn-text",
            text: "Pick the Ritual Monster it summons; until then it does nothing.",
          })
        : el("p", {
            class: "hint",
            text: "On the card: " + summonText(card, index),
          }),
    );
  }
  if (isRitualMonster(card)) {
    const spells = (cards().add || []).filter(isRitualSpell);
    const mine = spells.filter(
      (spell) => Number(spell.ritual_for) === Number(card.id),
    );
    const open = (spell) => {
      selected = { kind: "add", index: cards().add.indexOf(spell) };
      rerender();
    };
    const use = el(
      "select",
      { "aria-label": "Use one of your Ritual Spells" },
      el("option", { value: "", text: "Use one of your Ritual Spells…" }),
      ...spells
        .filter((spell) => !mine.includes(spell))
        .map((spell, i) =>
          el("option", {
            value: String(spells.indexOf(spell)),
            text:
              (spell.name || "New card") +
              (spell.ritual_for
                ? ` (now for ${index.get(Number(spell.ritual_for))?.name || spell.ritual_for})`
                : ""),
          }),
        ),
    );
    use.onchange = () => {
      const spell = spells[Number(use.value)];
      if (!spell) return;
      spell.ritual_for = Number(card.id);
      changed();
      rerender();
      toast(
        `${spell.name || "The Spell"} now Ritual Summons ${card.name || "this card"}.`,
      );
    };
    const make = () => {
      if (!card.id) {
        toast("Give the card an ID first.", { level: "error" });
        return;
      }
      const spell = {
        id: nextCardId(),
        name: `${card.name || "Ritual Monster"} Ritual`,
        type: "Spell Card",
        race: "Ritual",
        desc: "",
        ritual_for: Number(card.id),
      };
      (cards().add ??= []).push(spell);
      changed();
      rerender();
      toast(`Made ${spell.name}.`, {
        action: { label: "Open it", icon: "open", run: () => open(spell) },
      });
    };
    return el(
      "section",
      { class: "panel summon-box" },
      el(
        "h4",
        { class: "section" },
        icon("card"),
        el("span", { text: "Ritual Spell" }),
      ),
      el("p", {
        class: "hint",
        text: "The Ritual Spell that Ritual Summons this card.",
      }),
      official
        ? el("p", {
            class: "hint",
            text: "Its official EDOPro script lets the Ritual Spell its text names summon it. Your own Ritual Spells can summon it too.",
          })
        : null,
      mine.length
        ? el(
            "div",
            { class: "row" },
            ...mine.map((spell) =>
              el(
                "button",
                {
                  type: "button",
                  class: "chip",
                  title: "Open this Spell",
                  onclick: () => open(spell),
                },
                icon("open"),
                el("span", { text: spell.name || "New card" }),
              ),
            ),
          )
        : official
          ? null
          : el("p", {
              class: "warn-text",
              text: "No Ritual Spell summons it yet.",
            }),
      el(
        "div",
        { class: "row" },
        el(
          "button",
          { type: "button", onclick: make },
          icon("plus"),
          el("span", { text: "Make a Ritual Spell for it" }),
        ),
        spells.length > mine.length ? use : null,
      ),
      mine.length
        ? el("p", {
            class: "hint",
            text: "To stop a Spell summoning it, open the Spell and pick another monster.",
          })
        : null,
    );
  }
  return null;
}

// Names of a Lua card's effects (Dennis on Discord, Dec 10: a card with two activations showed "Activate effect" for
// both; user, Dec 12: "Fix the activate effect thing"). They are the card's EDOPro strings (card.strings, 16 at most):
// e:SetDescription(aux.Stringid(id,0)) names an effect with the first, and the game shows that name on its Activate
// button, in the window that asks which effect to use and in effect choices (engine.js description).
export function usedStrings(text) {
  const used = new Set();
  for (const m of String(text || "").matchAll(
    /aux\.Stringid\(\s*id\s*,\s*(\d{1,2})\s*\)/g,
  ))
    if (Number(m[1]) < 16) used.add(Number(m[1]));
  return [...used].sort((a, b) => a - b);
}
export function setEffectName(card, n, value) {
  const names = [...(card.strings || [])];
  while (names.length <= n) names.push("");
  names[n] = String(value).slice(0, 256);
  while (names.length && !names.at(-1).trim()) names.pop();
  if (names.length) card.strings = names;
  else delete card.strings;
}
function effectNames(card, script) {
  const box = el("div", { class: "effect-names" });
  const draw = () => {
    const used = usedStrings(project.text[script]),
      names = card.strings || [];
    const rows = Math.min(
      16,
      Math.max(1, names.length, (used.at(-1) ?? -1) + 1),
    );
    const unnamed = used.filter((n) => !String(names[n] || "").trim());
    box.replaceChildren(
      el("h4", { text: "Effect names" }),
      el("small", {
        class: "hint",
        text: 'Name each effect, then give it its name in the script with e1:SetDescription(aux.Stringid(id,0)) for the first name, aux.Stringid(id,1) for the second... The game shows the name on the effect\'s Activate button and when it asks which effect to use. Without one it can only say "Activate effect".',
      }),
    );
    for (let n = 0; n < rows; n++) {
      const input = el("input", {
        type: "text",
        maxlength: "256",
        placeholder: n === 0 ? "Draw 1 card" : "",
        value: names[n] || "",
        "aria-label": `Effect name ${n + 1}`,
      });
      input.addEventListener("change", () => {
        setEffectName(card, n, input.value);
        changed();
        draw();
      });
      box.append(
        el(
          "label",
          { class: "row" },
          el("code", { text: `aux.Stringid(id,${n})` }),
          input,
        ),
      );
    }
    if (rows < 16)
      box.append(
        el(
          "button",
          {
            type: "button",
            onclick: () => {
              setEffectName(card, rows, "…");
              changed();
              draw();
            },
          },
          icon("plus"),
          el("span", { text: "Add an effect name" }),
        ),
      );
    if (unnamed.length)
      box.append(
        el("small", {
          class: "warn-text",
          text: `The script uses ${unnamed.map((n) => `aux.Stringid(id,${n})`).join(", ")} with no name here: the game shows a generic text for ${unnamed.length > 1 ? "them" : "it"}.`,
        }),
      );
  };
  draw();
  return box;
}

// Switch between a card's effects as blocks (card.effects) and one Lua script (cards/scripts/c<id>.lua). Switching away from blocks asks first.
function effectBox(card, rerender) {
  const id = card.id,
    script = id ? scriptPath(id) : null,
    hasScript = !!(script && project.text[script]);
  const mode = hasScript || luaChosen.has(card) ? "lua" : "blocks";
  const choose = async (next) => {
    if (next === mode) return;
    if (next === "lua") {
      if (!id) {
        toast("Give the card an ID first.", { level: "error" });
        return;
      }
      // Blocks become the Lua script that does the same (user, Dec 12: "allow players to edit the lua of a card's
      // effect even if that effect was built with blocks"). The card keeps the text the blocks wrote, since the game
      // only writes text for cards that still have blocks.
      // No question first (Farn Magi on Discord, Dec 19 #55; user: "auto convert when there are blocks present and you
      // press on lua"): the toast's Undo gives the blocks back.
      if (card.effects?.length) {
        const old = {
          effects: card.effects,
          desc: card.desc,
          script: project.text[script],
        };
        if (!card.desc?.trim()) card.desc = cardText(card);
        project.text[script] = editableBlockScript(card);
        delete card.effects;
        toast("The blocks are now a Lua script that does the same.", {
          level: "ok",
          seconds: 10,
          action: {
            label: "Undo",
            icon: "undo",
            run: () => {
              card.effects = old.effects;
              if (old.desc === undefined) delete card.desc;
              else card.desc = old.desc;
              if (old.script === undefined) delete project.text[script];
              else project.text[script] = old.script;
              luaChosen.delete(card);
              changed();
              rerender();
            },
          },
        });
      }
      // An imported real card starts from its official script, not the example: the example (draw 1 card when Normal
      // Summoned) replaced the card's own effect, so imported Ritual Monsters became "bricks with no effect" (Kageaki on
      // Discord, Dec 12, Mitsurugi). Offline, the box stays empty and the card keeps its official script in the game.
      if (
        project.text[script] === undefined &&
        isRealCard(id) &&
        !card.effects?.length
      ) {
        const text = await officialScript(id);
        if (text) project.text[script] = text;
        else
          toast(
            "Its official script could not be loaded (no internet, or EDOPro has no script for this ID). It keeps its official script in the game until you write one here.",
            { level: "warning", seconds: 10 },
          );
      }
      luaChosen.add(card);
      if (!isRealCard(id)) project.text[script] ??= LUA_TEMPLATE(id, card.name);
    } else {
      if (
        hasScript &&
        project.text[script].trim() &&
        project.text[script] !== LUA_TEMPLATE(id, card.name)
      ) {
        const ok = await ask({
          title: "Use blocks instead?",
          icon: "blocks",
          text: `The Lua script ${script} is deleted (you can undo).`,
          buttons: [
            { label: "Use blocks", value: true, kind: "primary" },
            { label: "Keep the script", value: false },
          ],
        });
        if (!ok) return;
        const old = project.text[script];
        toast("Deleted the script.", {
          action: {
            label: "Undo",
            icon: "undo",
            run: () => {
              project.text[script] = old;
              changed();
              rerender();
            },
          },
        });
      }
      delete project.text[script];
      luaChosen.delete(card);
    }
    changed();
    rerender();
  };
  const modeSwitch = el(
    "div",
    {
      class: "segmented",
      role: "radiogroup",
      "aria-label": "How the effect is made",
    },
    el(
      "button",
      {
        type: "button",
        role: "radio",
        "aria-checked": String(mode === "blocks"),
        class: mode === "blocks" ? "on" : "",
        onclick: () => choose("blocks"),
      },
      icon("blocks"),
      el("span", { text: "Blocks (no code)" }),
    ),
    el(
      "button",
      {
        type: "button",
        role: "radio",
        "aria-checked": String(mode === "lua"),
        class: mode === "lua" ? "on" : "",
        onclick: () => choose("lua"),
      },
      icon("code"),
      el("span", { text: "One Lua script" }),
    ),
  );
  const box = el(
    "section",
    { class: "panel" },
    el(
      "h4",
      { class: "section" },
      icon("event"),
      el("span", { text: "Effect" }),
    ),
    modeSwitch,
  );
  // An existing card whose effect was changed here (blocks, or a Lua script that is not its official one) can go back to
  // its own effect (Discord Dec 19 #55; user: "add a reset button if it's an edited existing card").
  if (isRealCard(id) && (card.effects?.length || hasScript))
    box.append(resetEffect(card, rerender));
  if (card.type === "Normal Monster") {
    box.append(
      el("p", {
        class: "hint",
        text: "A Normal Monster has no effect: its text is flavour text.",
      }),
    );
    return box;
  }
  if (mode === "blocks") {
    const text = effectText(card.effects, card);
    // A real card imported without a script (a YGOPRODeck JSON) runs its official EDOPro script in the game.
    const official = !card.effects?.length && isRealCard(id);
    box.append(
      el("div", {
        class: "effect-preview" + (text ? "" : " empty"),
        text:
          text ||
          (official
            ? "Its official EDOPro script (load it below to see or change it)."
            : "No effect yet."),
      }),
      el(
        "div",
        { class: "row wrap" },
        el(
          "button",
          {
            type: "button",
            class: "primary",
            onclick: () =>
              openBlocks("card", card, (effects) => {
                if (effects.length) card.effects = effects;
                else delete card.effects;
                changed();
                rerender();
              }),
          },
          icon("blocks"),
          el("span", {
            text: card.effects?.length
              ? "Edit the blocks…"
              : "Build the effect from blocks…",
          }),
        ),
        card.effects?.length
          ? el(
              "button",
              {
                type: "button",
                title:
                  "Turn the blocks into the Lua script that does the same, to change it by hand",
                onclick: () => choose("lua"),
              },
              icon("code"),
              el("span", { text: "Edit as Lua…" }),
            )
          : null,
        official
          ? el(
              "button",
              {
                type: "button",
                title:
                  "Load the card's official EDOPro script into the Lua editor",
                onclick: () => editOfficial(card, rerender),
              },
              icon("code"),
              el("span", { text: "Edit its Lua…" }),
            )
          : null,
      ),
      startFrom(card, rerender),
      el("small", {
        class: "hint",
        text: "Leave the card text empty and the game writes it from the blocks, in every language.",
      }),
    );
  } else
    box.append(
      luaHelp(
        script,
        id,
        card.name,
        rerender,
        "An EDOPro card script: the whole effect is this one file; paste it or open a .lua file.",
      ),
      codeEditor(script, { template: LUA_TEMPLATE(id, card.name) }),
      effectNames(card, script),
    );
  return box;
}
// "Reset its effect": the blocks and the mod's script go, so the card runs its official EDOPro script again, as it did when
// it was imported. Undo puts them back.
function resetEffect(card, rerender) {
  const script = scriptPath(card.id);
  const run = () => {
    const old = {
      effects: card.effects,
      script: project.text[script],
      lua: luaChosen.has(card),
    };
    delete card.effects;
    delete project.text[script];
    luaChosen.delete(card);
    changed();
    rerender();
    toast(`${card.name || "The card"} has its official effect again.`, {
      level: "ok",
      seconds: 10,
      action: {
        label: "Undo",
        icon: "undo",
        run: () => {
          if (old.effects) card.effects = old.effects;
          if (old.script !== undefined) project.text[script] = old.script;
          if (old.lua) luaChosen.add(card);
          changed();
          rerender();
        },
      },
    });
  };
  return el(
    "div",
    { class: "row wrap" },
    el(
      "button",
      {
        type: "button",
        title:
          "Remove this mod's blocks and script from the card: it runs its official EDOPro script again",
        onclick: run,
      },
      icon("undo"),
      el("span", { text: "Reset to its official effect" }),
    ),
  );
}
// An imported real card's official script copied into the mod, to edit it in the Lua box (user, Dec 12: "if players
// import cards with lua script allow them to directly edit the lua of the imported cards in the editor").
async function editOfficial(card, rerender) {
  const text = await officialScript(card.id);
  if (!text) {
    toast(
      "Its official script could not be loaded (no internet, or EDOPro has no script for this ID).",
      { level: "error" },
    );
    return;
  }
  const script = scriptPath(card.id);
  project.text[script] = text;
  changed();
  rerender();
  toast(
    "Loaded its official script. Changes you make here replace it in your mod.",
    {
      level: "ok",
      action: {
        label: "Undo",
        icon: "undo",
        run: () => {
          delete project.text[script];
          changed();
          rerender();
        },
      },
    },
  );
}
// Copies a game card's text and stats into the new card as a starting point.
function startFrom(card, rerender) {
  const input = el("input", {
    type: "text",
    list: "dl-cards",
    placeholder: "Start from a game card: name or ID",
    "aria-label": "Start from a game card",
  });
  const go = () => {
    const id = cardId(input.value),
      recreation = id && game.recreations[String(id)];
    if (!recreation) {
      toast("That card has no block version.", { level: "error" });
      return;
    }
    const old = card.effects;
    card.effects = structuredClone(recreation.effects);
    changed();
    rerender();
    toast(`Copied the effect of ${gameCard(id)?.[1] || id}.`, {
      level: "ok",
      action: old
        ? {
            label: "Undo",
            icon: "undo",
            run: () => {
              card.effects = old;
              changed();
              rerender();
            },
          }
        : null,
    });
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") go();
  };
  return el(
    "div",
    { class: "row" },
    input,
    el(
      "button",
      { type: "button", onclick: go },
      icon("copy"),
      el("span", { text: "Copy its effect" }),
    ),
  );
}

// Right column: the card picture and its text.
function preview(
  card,
  art,
  text,
  whole = null,
  fromCard = false,
  extra = null,
) {
  const hint =
    whole && project.assets[`cards/art/${card.id}.jpg`]?.artOnly
      ? "The card’s own picture with your artwork."
      : whole
        ? "Your own whole card picture."
        : fromCard
          ? "A preview of your changes on the card’s own art. The game keeps showing the card’s own picture."
          : "Drawn with the game’s own card frames, like its randomized cards. Saved as the card’s picture.";
  return el(
    "aside",
    { class: "studio-preview" },
    el(
      "div",
      { class: "preview-sticky" },
      el("small", { class: "muted", text: "The card picture" }),
      cardCanvas(card, { art, text, whole, fromCard }),
      el("small", { class: "hint", text: hint }),
      extra,
    ),
  );
}
// Redraws the preview a moment after the last change, and keeps the card picture of the mod up to date.
// How long after the last edit the preview is redrawn, and (slower) the mod's card picture is stored again.
const PREVIEW_REDRAW_DELAY_MS = 120;
const PICTURE_STORE_DELAY_MS = 900;
let liveTimer = null,
  storeTimer = null;
function liveRedraw(getCard, art, text, store, fromCard = false) {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    const canvas = document.querySelector(".studio-preview canvas.card-canvas");
    if (canvas)
      renderCard(getCard(), {
        art: art(),
        text: text(),
        canvas,
        fromCard,
      }).catch(() => {});
  }, PREVIEW_REDRAW_DELAY_MS);
  if (store) {
    clearTimeout(storeTimer);
    storeTimer = setTimeout(
      () =>
        store()
          .then(() => changed())
          .catch(() => {}),
      PICTURE_STORE_DELAY_MS,
    );
  }
}
// The editor for a new card (cards/cards.json add[]).
function editNew(card, rerender) {
  if (card.packs?.some((pack) => typeof pack === "string"))
    card.packs = card.packs.map((pack) =>
      typeof pack === "string" ? { pack: pack } : pack,
    ); // "MOD-SKY" = {"pack": "MOD-SKY"}
  const art = () =>
      artSourcePath(card.id) ? assetURL(artSourcePath(card.id)) : null,
    text = () => card.desc || cardText(card);
  const whole =
    !artSourcePath(card.id) && artPath(card.id) && !madeHere(card.id)
      ? assetURL(artPath(card.id))
      : null;
  const live = () =>
    liveRedraw(
      () => card,
      art,
      text,
      whole ? null : () => storeCardImage(card),
    );
  const fields = CARD_FIELDS({
    renamed: (old) => {
      // Moving the ID moves its picture, script and translations with it.
      for (const extension of ["jpg", "png"]) {
        moveAsset(
          `cards/art/${old}.${extension}`,
          `cards/art/${card.id}.${extension}`,
        );
        moveAsset(
          `cards/art-source/${old}.${extension}`,
          `cards/art-source/${card.id}.${extension}`,
        );
      }
      if (project.text[scriptPath(old)] != null) {
        project.text[scriptPath(card.id)] = project.text[scriptPath(old)];
        delete project.text[scriptPath(old)];
      }
      moveTranslations("cards", old, card.id);
      const moved = followCardId(old, card.id);
      if (moved)
        toast(
          `Also moved ${moved} use${moved > 1 ? "s" : ""} of the old ID (packs, decks, materials, blocks...).`,
        );
      changed();
      rerender();
      // A real card's ID (a card from EDOPro typed in by hand): its real picture, unless art was uploaded (Dragunfire, Dec 10:
      // the art of a card brought over from EDOPro by hand went black, in the Maker and in Test).
      if (needsRealPicture(card)) getRealPicture(card, rerender);
    },
    retitled: (old) => {
      const count = followCardName(card.id, old, card.name);
      if (count) {
        toast(`Renamed it in ${count} other place${count > 1 ? "s" : ""} too.`);
        changed();
      }
    },
  });
  const body = el(
    "div",
    { class: "studio-form" },
    el(
      "div",
      { class: "studio-head" },
      el("h3", { text: card.name || "New card" }),
      el("span", { class: "grow" }),
      el(
        "button",
        {
          type: "button",
          title: "Opens the game in a duel set up for this test",
          onclick: () => testDuelFor({ card: Number(card.id) }),
        },
        icon("play"),
        el("span", { text: "Test in a duel…" }),
      ),
      el(
        "button",
        { type: "button", onclick: () => addCard(rerender, card) },
        icon("copy"),
        el("span", { text: "Duplicate" }),
      ),
      el(
        "button",
        {
          type: "button",
          class: "danger",
          onclick: () => {
            const data = cards(),
              i = data.add.indexOf(card);
            data.add.splice(i, 1);
            selected = null;
            // It leaves every pack, rarity list, deck, CPU hint and loadout, and its script and pictures go (card-cleanup.js);
            // what is left (another card's materials, a relic's text...) the check before export names.
            const out = card.id
              ? forgetCard(card.id, { name: card.name, game })
              : { places: 0, files: 0, undo() {} };
            changed();
            rerender();
            const uses = card.id ? cardUses(card.id) : 0;
            toast(
              `Removed ${card.name || "the card"}` +
                (out.places
                  ? `, and took it out of ${out.places} pack, deck or list entr${out.places > 1 ? "ies" : "y"}`
                  : "") +
                "." +
                (uses
                  ? ` It is still named in ${uses} other place${uses > 1 ? "s" : ""} (materials, effects...); Test & export lists them.`
                  : ""),
              {
                action: {
                  label: "Undo",
                  icon: "undo",
                  run: () => {
                    out.undo();
                    data.add.splice(i, 0, card);
                    selected = { kind: "add", index: i };
                    changed();
                    rerender();
                  },
                },
              },
            );
          },
        },
        icon("trash"),
        el("span", { text: "Remove" }),
      ),
    ),
    form(
      [
        folderField(
          () => [
            ...(cards().add || []),
            ...(cards()._folders || []).map((folder) => ({ folder })),
          ],
          {
            hint: "Groups it in the card list. Type a new name to make a folder.",
          },
        ),
      ],
      card,
      rerender,
    ),
    form(fields.basics, card, rerender),
    summonBox(card, rerender),
    effectBox(card, rerender),
    chainAskBox(card, rerender, () => changed()),
    el(
      "section",
      { class: "panel" },
      el(
        "h4",
        { class: "section" },
        icon("pack"),
        el("span", { text: "Where it appears" }),
      ),
      form(fields.where, card, rerender),
    ),
    // Dec 23b: the finale when this card's effect wins the duel (an alternate win condition).
    card.type === "Token"
      ? null
      : el(
          "section",
          { class: "panel" },
          el(
            "h4",
            { class: "section" },
            icon("play"),
            el("span", { text: "If its effect wins the duel" }),
          ),
          form(fields.win, card, rerender),
        ),
    cpuSection(card.id, rerender),
    translationFields("cards", card.id, {
      need: "Give the card an ID first.",
      textLabel: "Text (empty: from the blocks)",
    }),
  );
  body.addEventListener("input", live);
  body.addEventListener("change", live);
  if (!whole) storeCardImage(card).catch(() => {});
  const real = needsRealPicture(card)
    ? el(
        "button",
        { type: "button", onclick: () => getRealPicture(card, rerender) },
        icon("image"),
        el("span", { text: "Use the card’s real picture" }),
      )
    : null;
  return [body, preview(card, art(), text(), whole, false, real)];
}

// A changed game card's "Only the artwork" (schemas.js cardArtOnly): its picture is the card's own picture (the full-size
// one through the Maker's relay, else EDOPro's, sent with CORS; else the game's) with the art in its art box. Removing
// the art removes that picture too.
async function storeChangedArt(id, removed = false) {
  const drop = () => {
    removeAsset(`cards/art/${id}.jpg`);
    removeAsset(`cards/art/${id}.png`);
  };
  if (removed) {
    if (project.assets[`cards/art/${id}.jpg`]?.artOnly) drop();
    return;
  }
  const artSource = artSourcePath(id);
  if (!artSource) return;
  let blob = null;
  for (const url of [
    ...pictureURLs(id),
    new URL(`assets/cards/${id}.jpg`, gameURL()).href,
  ])
    if (!blob)
      blob = await swapCardArt(url, assetURL(artSource)).catch(() => null);
  if (!blob)
    throw Error(
      "The card's own picture could not be loaded (no connection?). Try again, or upload a whole card picture.",
    );
  drop();
  project.assets[`cards/art/${id}.jpg`] = {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    type: "image/jpeg",
    made: true,
    artOnly: true,
  };
}
// The editor for a changed game card (cards/cards.json change[<game card id>]); it starts from the game's values.
function editChange(id, change, rerender) {
  const gameRow = gameCard(id),
    base = {
      id: Number(id),
      name: gameRow?.[1],
      type: gameRow?.[2],
      race: gameRow?.[3],
      attribute: gameRow?.[4],
      level: gameRow?.[5],
      atk: gameRow?.[6],
      defense: gameRow?.[7],
      desc: gameRow?.[8],
    };
  const merged = () => ({
    ...base,
    ...Object.fromEntries(
      Object.entries(change).filter(([key]) => key !== "data"),
    ),
  });
  const whole = () => (artPath(id) ? assetURL(artPath(id)) : null);
  // The preview of a changed card is drawn on the card's own art (EDOPro's picture of it), not an empty art box.
  const ownPicture = edoproPictureURL(id);
  const live = () => {
    if (whole()) return;
    liveRedraw(
      merged,
      () => ownPicture,
      () => merged().desc,
      null,
      true,
    );
  };
  const script = scriptPath(id);
  const body = el(
    "div",
    { class: "studio-form" },
    el(
      "div",
      { class: "studio-head" },
      el("h3", { text: `${change.name || base.name || "Card"} ` }),
      el("span", { class: "chip", text: "game card " + id }),
      el("span", { class: "grow" }),
      el(
        "button",
        {
          type: "button",
          title: "Opens the game in a duel set up for this test",
          onclick: () => testDuelFor({ card: Number(id) }),
        },
        icon("play"),
        el("span", { text: "Test in a duel…" }),
      ),
      el(
        "button",
        {
          type: "button",
          class: "danger",
          onclick: () => {
            const data = cards();
            delete data.change[id];
            selected = null;
            changed();
            rerender();
            toast(`Stopped changing ${base.name || id}.`, {
              action: {
                label: "Undo",
                icon: "undo",
                run: () => {
                  (data.change ??= {})[id] = change;
                  selected = { kind: "change", id };
                  changed();
                  rerender();
                },
              },
            });
          },
        },
        icon("trash"),
        el("span", { text: "Stop changing it" }),
      ),
    ),
    el("p", {
      class: "hint",
      text: "Only what you fill in changes; empty fields keep the game's value (shown in grey).",
    }),
    form(
      CHANGE_FIELDS(base, id, {
        onArt: (removed) =>
          storeChangedArt(id, removed).then(
            () => {
              changed();
              rerender();
            },
            (error) => toast(error.message, { level: "error" }),
          ),
      }),
      change,
      rerender,
    ),
    el(
      "details",
      { class: "code-field", open: !!project.text[script] },
      el(
        "summary",
        {},
        icon("code"),
        el("span", { text: "Replace its effect with a Lua script" }),
        el("span", { class: "muted", text: "optional" }),
      ),
      luaHelp(
        script,
        id,
        base.name,
        rerender,
        "One EDOPro script replaces the card's whole effect.",
      ),
      codeEditor(script, { template: LUA_TEMPLATE(id, base.name) }),
      // Discord Dec 19 #55: back to the game's own effect.
      project.text[script] !== undefined
        ? el(
            "div",
            { class: "row wrap" },
            el(
              "button",
              {
                type: "button",
                title:
                  "Delete this script: the card has the game's own effect again",
                onclick: () => {
                  const old = project.text[script];
                  delete project.text[script];
                  changed();
                  rerender();
                  toast(
                    `${base.name || "The card"} has the game's own effect again.`,
                    {
                      level: "ok",
                      seconds: 10,
                      action: {
                        label: "Undo",
                        icon: "undo",
                        run: () => {
                          project.text[script] = old;
                          changed();
                          rerender();
                        },
                      },
                    },
                  );
                },
              },
              icon("undo"),
              el("span", { text: "Reset to the game's effect" }),
            ),
          )
        : null,
    ),
    cpuSection(id, rerender),
  );
  body.addEventListener("input", live);
  body.addEventListener("change", live);
  return [body, preview(merged(), ownPicture, merged().desc, whole(), true)];
}
// A card with a real card's ID (below the mods' own IDs) and no art of its own: its real picture can be fetched. So can a
// card that has only EDOPro's small picture (blurry in the game; user, Dec 13): the full-size one replaces it.
const needsRealPicture = (card) =>
  isRealCard(card.id) &&
  !artSourcePath(card.id) &&
  (!artPath(card.id) || madeHere(card.id) || smallPicture(card.id));
// Real cards (EDOPro IDs) the Maker had to draw get their real picture by themselves, not only from "Add
// cards" (user, Dec 12: "make imported cards from the existing database also autoimport their card images as well, that
// way you don't have to use placeholders"): cards from a card list, typed in by hand, in a mod opened from a ZIP, or whose
// fetch failed before. Each card is tried once while the Maker is open; six at a time. Resolves to how many it got.
// Real cards (EDOPro IDs) the Maker had to draw get their real picture from EDOPro by themselves, not only from "Add
// cards" (user, Dec 12: "make imported cards from the existing database also autoimport their card images as well, that
// way you don't have to use placeholders"): cards from a card list, typed in by hand, in a mod opened from a ZIP, or whose
// fetch failed before. Each card is tried once while the Maker is open; six at a time. Resolves to how many it got.
// How many pictures are fetched from EDOPro at the same time.
const PICTURE_FETCHES_AT_ONCE = 6;
const triedPictures = new Set();
let picturesRunning = null;
export function fetchRealPictures() {
  if (picturesRunning) return picturesRunning;
  const queue = (cards().add || [])
    .filter(
      (card) => needsRealPicture(card) && !triedPictures.has(Number(card.id)),
    )
    .map((card) => Number(card.id));
  if (!queue.length) return Promise.resolve(0);
  for (const id of queue) triedPictures.add(id);
  let got = 0;
  picturesRunning = Promise.all(
    Array.from({ length: PICTURE_FETCHES_AT_ONCE }, async () => {
      while (queue.length) {
        try {
          if (await fetchCardPicture(queue.shift())) got++;
        } catch {}
      }
    }),
  ).then(() => {
    picturesRunning = null;
    if (got) changed();
    return got;
  });
  return picturesRunning;
}
// The same in the background, drawing the page again when pictures came.
export function fetchRealPicturesSoon(rerender) {
  fetchRealPictures().then((got) => {
    if (got) {
      toast(
        `Got the real picture${got === 1 ? "" : "s"} of ${got} card${got === 1 ? "" : "s"}.`,
        { level: "ok" },
      );
      rerender?.();
    }
  });
}
// Fetches EDOPro's picture for the card and stores it as the card's picture.
async function getRealPicture(card, rerender) {
  try {
    if (!(await fetchCardPicture(Number(card.id)))) {
      toast(
        `No sharper picture of ${card.name || card.id} could be fetched (no connection?).`,
        { level: "error" },
      );
      return;
    }
    toast(`Got the real picture of ${card.name || card.id}.`);
  } catch {
    toast(
      `No picture of ${card.id} could be found. Upload its art in "Card art".`,
      { level: "error" },
    );
    return;
  }
  changed();
  rerender();
}
export { reveal };
