// The Cards tab: the mod's cards on the left, the card being edited in the middle, and what it looks like on the right.
// A card's effect is made either of blocks (the Blockly editor) or of one Lua script (cards/scripts/c<id>.lua), never both.
import { project, file, LANGUAGES, allLanguages } from "./store.js";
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

let selected = null; // {kind: 'add', index} or {kind: 'change', id}
const luaChosen = new WeakSet(); // cards switched to "Lua script" before a script was written
const query = { text: "" };
let changed = () => {};
export function setCardChanged(fn) {
  changed = fn;
}
export function selectCard(sel) {
  selected = sel;
}

const cards = () => file("cards/cards.json");
const scriptPath = (id) => `cards/scripts/c${id}.lua`;
const artPath = (id) =>
  ["jpg", "png"]
    .map((x) => `cards/art/${id}.${x}`)
    .find((p) => project.assets[p]);
export const cardArtURL = (id) => {
  const p = artSourcePath(id) || artPath(id);
  return p ? assetURL(p) : null;
};
// The card picture the game shows (cards/art/<id>.jpg), made from the card and its art like a randomized card. A
// whole picture uploaded before this existed (no art source, not made here) is kept as it is.
const madeHere = (id) => project.assets[`cards/art/${id}.jpg`]?.made;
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
export async function storeAllCardImages() {
  for (const c of cards().add || []) await storeCardImage(c);
}
// A card drawn on a canvas, for the preview and the Overview.
export function cardCanvas(
  c,
  { art = null, text = "", whole = null, fromCard = false } = {},
) {
  const canvas = el("canvas", {
    class: "card-canvas",
    role: "img",
    "aria-label": `${c.name || "New card"}, card picture`,
  });
  if (whole) {
    const img = el("img", {
      class: "card-canvas",
      src: whole,
      alt: `${c.name || "Card"}, card picture`,
    });
    return img;
  }
  renderCard(c, { art, text, canvas, fromCard }).catch((e) =>
    canvas.replaceWith(el("p", { class: "error", text: e.message })),
  );
  return canvas;
}
const gameCard = (id) => game.cards.find((c) => c[0] === Number(id));
// Help for a card's Lua box (sandmars on Discord, Dec 11: "hard to look for good information on how to make my own card
// using Lua ... the example code that pop up by default isn't terribly useful"): where real scripts are, and a real card's
// script copied in to start from. Scripts start with GetID(), so a copied one works under the new card's ID as it is.
const CARD_SCRIPTS = "https://github.com/ProjectIgnis/CardScripts";
function luaHelp(script, id, name, rerender, lead) {
  const input = el("input", {
    type: "text",
    list: "dl-card-names",
    placeholder: "A card with a similar effect (name or ID)",
    "aria-label": "Card to copy the script of",
  });
  const copy = async () => {
    const t = input.value.trim();
    if (!t) return;
    const hit = /^\d+$/.test(t)
      ? gameCard(t) || [Number(t), t]
      : game.cards.find((c) => String(c[1]).toLowerCase() === t.toLowerCase());
    if (!hit) {
      toast(`No card is named "${t}". Use its exact name or its ID.`, {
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
};
const FROM_PILE = (p) =>
  p.to === "hand" && ["gy", "deck", "banished"].includes(p.zone); // a card from the GY is added, not returned
const orList = (a) =>
  a.length > 1
    ? a.slice(0, -1).join(", ") + " or " + a[a.length - 1]
    : a[0] || "";
const ordinal = (n) =>
  n +
  (n % 100 >= 11 && n % 100 <= 13
    ? "th"
    : ["th", "st", "nd", "rd"][n % 10] || "th");
// A chosen (not targeted) move, as randomizer._move_select_text writes it ("destroy 1 monster your opponent controls").
function moveSelectText(p) {
  const n = p.n || 1;
  let f = String(p.filter || "monster")
    .trim()
    .replace(
      /\s+(?:to (?:your|the|its owner's) hand|to the GY|into (?:your|the) Deck(?: and shuffle)?|to the top of (?:your|the) Deck|on top of (?:your|the) Deck)$/,
      "",
    )
    .replace(/\bGraveyard\b/gi, "GY");
  if (!/^(up to |any number of |all |\d|"[^"]+"$)/i.test(f))
    f = (p.up_to ? `up to ${n} ` : `${n} `) + f;
  else if (/^"[^"]+"$/.test(f)) f = `${n} ${f}`;
  const oppHand = p.zone === "hand" && p.side === "opp";
  if (oppHand) f = f.replace(/ in your opponent's hand$/, " from it");
  const body =
    {
      hand: ["gy", "deck", "banished"].includes(p.zone)
        ? `add ${f} to your hand`
        : `return ${f} to the hand`,
      grave: `send ${f} to the GY`,
      banish: `banish ${f}`,
      deck: `shuffle ${f} into the Deck`,
      decktop: `place ${f} on top of the Deck`,
      destroy: `destroy ${f}`,
      facedown: `change ${f} to face-down Defense Position`,
      defense: `change ${f} to Defense Position`,
      attack: `change ${f} to Attack Position`,
      toggle: `change the battle position of ${f}`,
    }[p.to || "destroy"] || `destroy ${f}`;
  return oppHand ? "look at your opponent's hand and " + body : body;
}
function fillBlock(text, p) {
  if (p.k === "move_select") return moveSelectText(p);
  text = String(text || "").replace(
    "{position}",
    { attack: " in face-up Attack Position", defense: " in Defense Position" }[
      p.position
    ] || "",
  );
  const n = p.n ?? 1,
    v = {
      n,
      s: n === 1 ? "" : "s",
      def_n: p.def_n ?? n,
      race: p.race || "",
      attr: p.attr || "",
      level: p.level ?? 2,
      six: n * 12,
      nth: ordinal(n),
      name: p.name || "",
      names: orList((p.names || []).map((x) => `"${x}"`)),
      names_or: orList((p.names || []).map((x) => `"${x}"`)),
      races_or: orList(p.races || []),
      side:
        {
          opp: "monsters your opponent controls",
          you: "monsters you control",
          all: "monsters on the field",
          both: "monsters on the field",
        }[p.side] || "monsters your opponent controls",
      deck_owner: p.side === "you" ? "your" : "your opponent's",
      summon_side:
        {
          opp: "your opponent",
          any: "either player",
          both: "either player",
          you: "you",
        }[p.side] || "your opponent",
      methods: orList(
        (p.methods || []).map(
          (m) =>
            ({ normal: "Normal", flip: "Flip", special: "Special" })[m] || m,
        ),
      ),
      stats: (p.stats || []).join(" and "),
      filter:
        p.filter ||
        [p.attr, p.race].filter(Boolean).join(" ") +
          (p.kind === "st"
            ? "Spell/Trap Cards"
            : " monster" + (n > 1 ? "s" : "")),
      verb: FROM_PILE(p) ? "add" : TO_VERB[p.to] || "destroy",
      stat: p.stat || "ATK",
      extreme:
        { high: "highest", low: "lowest" }[p.extreme] || p.extreme || "highest",
      deck_dest: p.to === "decktop" ? "on top of your Deck" : "into your Deck",
      card_type_name: p.card_type || p.kind || "Spell/Trap",
      // The card named by "Must be Special Summoned by" (blocks-editor.js saves its code and name).
      board: p.board_name || (typeof p.board === "string" ? p.board : ""),
      // randomizer._fmt's zone names and "increase"/"gain" words ("from your GY", "Increase the ATK of ...").
      zone:
        {
          deck: "Deck",
          hand: "hand",
          gy: "GY",
          banished: "banished cards",
          deck_gy: "Deck or GY",
          deck_hand: "hand or Deck",
          deck_hand_gy: "hand, Deck, or GY",
        }[p.zone] || "Deck",
      change_verb: { minus: "decrease", plus: "increase" }[p.sign] || "change",
      attr_change_verb: { minus: "lose", plus: "gain" }[p.sign] || "change",
      // how long an ATK/DEF change lasts (randomizer.STAT_DURATIONS): the End Phase unless the block's duration says otherwise
      duration_text:
        game.statDurations?.[p.duration] ??
        game.statDurations?.end_phase ??
        " until the End Phase",
    };
  return String(text || "").replace(/\{(\w+)\}/g, (all, k) =>
    k === "duration_text"
      ? v[k]
      : v[k] !== undefined && (v[k] !== "" || k === "s")
        ? String(v[k]).trim()
        : p[k] !== undefined && typeof p[k] !== "object"
          ? String(p[k])
          : "…",
  );
}
// An always-on block among an activated effect's actions becomes its own always-on effect, first, as the game does
// (mod_hooks.split_always_on): "This card's effects cannot be negated. When this card is Summoned: draw ...".
const isAlways = (b) => game.blocks.acts?.find((x) => x.key === b?.k)?.always;
export function splitAlwaysOn(effects) {
  return (effects || []).flatMap((e) => {
    const acts = e.acts || [],
      always = acts.filter(isAlways);
    if (
      (e.kind || "activated") !== "activated" ||
      !always.length ||
      always.length === acts.length
    )
      return [e];
    return [
      { ...e, acts: acts.filter((b) => !isAlways(b)) },
      { kind: "continuous", acts: always },
    ];
  });
}
// Coin tosses and die rolls (randomizer._wrap_text and _dice_text): Heads or a right call runs the effect's actions,
// Tails or a wrong call runs "tails_acts", and each range of a die ("bands") runs its own actions.
const WRAPS = ["coin", "call", "dice_mult", "dice_branch"];
// A die result's own costs and limits (randomizer._band_text): "1 (once per turn): Pay 500 LP, and if you do, draw 2 cards,
// and you cannot conduct your Battle Phase this turn".
const joinAnd = (l) =>
  l.length < 2
    ? l.join("")
    : l.slice(0, -1).join(", ") + " and " + l[l.length - 1];
function bandText(b, what, costsText) {
  const dr = game.dieResults || { once: {}, locks: {} },
    lim = (b.limits || []).map((p) => p.k);
  const locks = Object.entries(dr.locks)
    .filter(([k]) => lim.includes(k))
    .map(([, t]) => t);
  if (locks.length) what += ", and " + joinAnd(locks);
  if (b.costs?.length)
    what = joinAnd(costsText(b.costs)) + ", and if you do, " + what;
  const once = Object.entries(dr.once).find(([k]) => lim.includes(k))?.[1];
  return [what, once ? ` (${once})` : ""];
}
function wrapText(w, acts, effects, actsText, costsText = () => []) {
  const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t),
    lose = w.tails_acts?.length ? actsText(w.tails_acts) : "";
  const tails = lose || "nothing happens";
  if (w.k === "coin" && (w.coins || 1) > 1) {
    const c = w.coins,
      need = w.heads || c,
      when =
        c === 2 && need === 2
          ? "both are Heads"
          : need === c
            ? `all ${c} are Heads`
            : `at least ${need} are Heads`;
    return `toss ${c} coins. If ${when}: ${cap(effects)}. Otherwise: ${cap(tails)}`;
  }
  if (w.k === "coin")
    return `toss a coin. Heads: ${cap(effects)}. Tails: ${cap(tails)}`;
  if (w.k === "call")
    return `toss a coin and call it. If you call it right, ${effects}${lose ? `. If you call it wrong, ${lose}` : ""}`;
  if (w.k === "dice_mult") {
    let t = effects;
    for (const a of acts)
      if (a.n != null) t = t.replace(String(a.n), `${a.n} × the result`);
    return `roll a six-sided die and ${t}`;
  }
  if (w.k === "dice_branch") {
    const bands = w.bands?.length
      ? w.bands
      : [
          { lo: 1, hi: 3, acts: acts.slice(0, 1) },
          { lo: 4, hi: 6, acts: acts.slice(1, 2) },
        ];
    return (
      "roll a six-sided die. " +
      bands
        .map((b) => {
          const [what, once] = bandText(
            b,
            actsText(b.acts) || "nothing happens",
            costsText,
          );
          return `${b.lo}${b.lo === b.hi ? "" : "-" + b.hi}${once}: ${cap(what)}`;
        })
        .join(". ")
    );
  }
  return effects;
}
// The first letter of an effect after "You can": lower case unless it starts a name the game keeps capitalised
// (randomizer._deal_text's low: FLIP, Spell, Trap, Special, Tribute, Normal, Ritual, Fusion, the Types, all-caps words).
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
const lowFirst = (t) => {
  const w = t.split(" ")[0];
  return KEEP_CAPITAL.has(w) || (w === w.toUpperCase() && /[A-Z]/.test(w))
    ? t
    : t.charAt(0).toLowerCase() + t.slice(1);
};
// Normal and Quick-Play Spells, Ritual Spells, Normal and Counter Traps: used once ("You can only activate 1 ... per turn").
const oneShot = (card) =>
  (/Spell/.test(card?.type || "") &&
    /^(Normal|Quick-Play|Ritual)$/.test(card?.race || "Normal")) ||
  (/Trap/.test(card?.type || "") &&
    /^(Normal|Counter)$/.test(card?.race || "Normal"));
// A card's whole text when the mod leaves it empty: its Fusion Materials or Ritual line, then its effects.
export const cardText = (card) =>
  [summonText(card), effectText(card.effects, card)].filter(Boolean).join("\n");
export function effectText(effects, card) {
  const blk = (cat, k) => game.blocks[cat]?.find((x) => x.key === k);
  const fill = (cat, b, field = "text") => {
    const meta = blk(cat, b.k);
    let t = fillBlock(
      meta?.[field] || (field === "text" ? b.k : ""),
      b,
    ).replace(/\b(\d+) \1\b/g, "$1");
    // Movement blocks name only the verb ("return it"): where the card goes comes from the block's own setting.
    // No "except" filter: the game destroys all other cards on the field (randomizer.lua; Puddin' on Discord, Dec 11: Demise).
    if (
      cat === "acts" &&
      field === "text" &&
      b.k === "destroy_all_except_sel" &&
      !String(b.filter || "").trim()
    )
      t = "destroy all other cards on the field";
    if (
      cat === "acts" &&
      field === "text" &&
      meta?.example &&
      b.to &&
      !/ to (the|your|its owner's) (hand|GY)| into (the|your|its owner's) Deck| on top of/.test(
        t,
      )
    )
      t += FROM_PILE(b) ? " to your hand" : TO_DEST[b.to] || "";
    return tokenText(t, b);
  };
  const part = (cat, list) =>
    (list || []).map((b) => fill(cat, b)).filter(Boolean);
  // As the game writes it (randomizer._deal_text): costs and the first action's target before the semicolon ("Target 1
  // monster on the field; return it to the hand"); a later targeting action keeps its own target ("..., then target 1
  // card; destroy it"). The Maker wrote "return to the hand it" without the target (example mod, 2026-12-08).
  const actText = (list) => {
    const first = (list || []).find((b) => blk("acts", b.k)?.tclause);
    return {
      target: first ? fill("acts", first, "tclause") : "",
      acts: (list || [])
        .map((b) =>
          b !== first && blk("acts", b.k)?.tclause
            ? fill("acts", b, "tclause") + "; " + fill("acts", b)
            : fill("acts", b),
        )
        .filter(Boolean),
    };
  };
  const order = { rule: 0, continuous: 1, activated: 2 };
  return splitAlwaysOn(effects)
    .map((e, i) => [e, i])
    .sort(
      ([a, i], [b, j]) =>
        (order[a.kind || "activated"] ?? 3) -
          (order[b.kind || "activated"] ?? 3) || i - j,
    )
    .map(([e]) => e)
    .map((e) => {
      // A coin toss or die roll (mod_hooks.WRAPS) wraps the actions; upkeep and curse damage are sentences of their own.
      const wrap = (e.others || []).find((b) => WRAPS.includes(b.k)),
        standby = (e.others || []).filter((b) =>
          ["upkeep", "curse_damage"].includes(b.k),
        );
      const rest = (e.others || []).filter(
        (b) => b !== wrap && !standby.includes(b),
      );
      // A die with ranges and no actions of its own takes its target from the ranges' actions (mod_hooks.band_acts).
      const ownActs =
        wrap?.k === "dice_branch" && wrap.bands?.length && !e.acts?.length
          ? wrap.bands.flatMap((b) => b.acts || [])
          : e.acts;
      // Limits as the game writes them (randomizer._deal_text): "Once per turn: ..." before the effect, the by-name limits
      // as a sentence with the card's name, and "the turn you activate this card/effect". They read "Opt." (Dec 8).
      const lim = (e.limits || []).map((b) => b.k),
        what = oneShot(card) ? "card" : "effect",
        name = card?.name || "this card";
      const per = (w) =>
        oneShot(card)
          ? `You can only activate 1 "${name}" per ${w}`
          : `You can only use this effect of "${name}" once per ${w}`;
      const limits = (e.limits || [])
        .filter((b) => b.k !== "opt")
        .map((b) =>
          b.k === "hopt"
            ? per("turn")
            : b.k === "once_duel"
              ? per("Duel")
              : tokenText(
                  fillBlock(
                    String(blk("limits", b.k)?.text || "").replace(
                      "{what}",
                      what,
                    ),
                    b,
                  ),
                  b,
                ).replace(/\.$/, ""),
        )
        .filter(Boolean);
      const conds = part("conds", e.conds),
        costs = part("costs", e.costs),
        { target, acts } = actText(ownActs),
        others = part("others", rest);
      const pre =
        costs.join(", ") + (costs.length && target ? ", then " : "") + target;
      let effects = [...acts, ...others].join(", then ");
      if (wrap)
        effects = wrapText(
          wrap,
          e.acts || [],
          effects,
          (list) =>
            (list || [])
              .map((b) => fill("acts", b))
              .filter(Boolean)
              .join(", then "),
          (list) => part("costs", list),
        );
      // After "When ...:" the effect starts with a capital, as on real cards ("FLIP: Target 1 monster ...").
      // "You can ..." as the game writes it (randomizer._deal_text): every activated effect but a Normal/Quick-Play/Ritual
      // Spell's or Normal/Counter Trap's and a forced trigger's; "You can" needs a verb, so an effect starting "this card
      // gains ..." reads "You can activate this effect; this card gains ..."; "during the End Phase, ..." goes in front.
      const leads = [
        ...(lim.includes("opt") ? ["Once per turn"] : []),
        ...(conds.length ? [conds.join(", ")] : []),
      ];
      let body = (pre ? pre + "; " : "") + effects,
        lead = leads.length
          ? leads.map((x, i) => (i ? lowFirst(x) : x)).join(", ") + ": "
          : "";
      if ((e.kind || "activated") === "activated" && body.trim()) {
        const once = oneShot(card),
          ev = (e.conds || []).find((b) => blk("conds", b.k)?.event),
          forced = !!ev && !!(blk("conds", ev.k)?.forced || ev.mandatory);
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
          ].includes(first) ||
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
        if (!once && !forced) body = "You can " + lowFirst(body);
      }
      let t = lead + body.charAt(0).toUpperCase() + body.slice(1);
      t = t.charAt(0).toUpperCase() + t.slice(1);
      if (t && !/[.!]$/.test(t)) t += ".";
      if (!body.trim()) t = "";
      return [
        t +
          (limits.length
            ? " " +
              limits.join(". ").replace(/^./, (c) => c.toUpperCase()) +
              "."
            : ""),
        ...standby.map((b) => fill("others", b)),
      ]
        .filter(Boolean)
        .join(" ");
    })
    .filter(Boolean)
    .join("\n");
}

// ---- What the card looks like ----------------------------------------------------------------------------------------
const FRAME = (c) =>
  c.type === "Spell Card"
    ? "spell"
    : c.type === "Trap Card"
      ? "trap"
      : /Fusion/.test(c.type)
        ? "fusion"
        : /Ritual/.test(c.type)
          ? "ritual"
          : /Normal Monster|Token/.test(c.type)
            ? "normal"
            : "effect";
export function cardFace(c, { art = null, text = "" } = {}) {
  const monster = MONSTER_TYPES.includes(c.type),
    frame = FRAME(c);
  const kind = monster
    ? `[${[c.race || "?", ...(c.type === "Normal Monster" ? [] : [c.type.replace(/ Monster$/, "").replace(/^Effect$/, "Effect")])].join(" / ")}]`
    : `[${c.type === "Spell Card" ? "Spell" : "Trap"} Card${c.race && c.race !== "Normal" ? " · " + c.race : ""}]`;
  const attr = monster
    ? c.attribute || "?"
    : c.type === "Spell Card"
      ? "SPELL"
      : "TRAP";
  return el(
    "div",
    {
      class: "card-face frame-" + frame,
      role: "img",
      "aria-label": `${c.name || "New card"} card preview`,
    },
    el(
      "div",
      { class: "cf-name" },
      el("span", { text: c.name || "New card" }),
      el("span", {
        class: "cf-attr attr-" + attr.toLowerCase(),
        text: attr.slice(0, 1),
      }),
    ),
    monster
      ? el("div", {
          class: "cf-stars",
          text: "★".repeat(Math.max(0, Math.min(12, Number(c.level) || 0))),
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
      el("div", { class: "cf-desc", text: text || c.desc || "" }),
      monster
        ? el("div", {
            class: "cf-stats",
            text: `ATK/${c.atk ?? "?"}  DEF/${c.defense ?? "?"}`,
          })
        : null,
    ),
    el("div", { class: "cf-id", text: String(c.id || "") }),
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
  const row = (title, sub, art, sel, isOn, card) => {
    const b = el(
      "button",
      {
        type: "button",
        class: "card-row" + (isOn ? " active" : ""),
        onclick: () => {
          selected = sel;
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
    b.dataset.find = (title + " " + sub).toLowerCase();
    items.push(b);
    return peekable(b, sel.kind === "add" ? card?.id : sel.id);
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
      adds.map((c, i) => [
        c,
        row(
          c.name || "New card",
          `${c.id || "no ID"} · ${c.type || ""}`,
          cardArtURL(c.id),
          { kind: "add", index: i },
          selected?.kind === "add" && selected.index === i,
          c,
        ),
      ]),
      {
        scope: "cards",
        addLabel: "New card here",
        extra: emptyFolders,
        onMove: moveTo,
        onRename: (old, name) => {
          for (const c of adds) if (folderOf(c) === old) c.folder = name;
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
    ...changes.map(([id, c]) =>
      row(
        c.name || gameCard(id)?.[1] || "Card " + id,
        `${id} · changed`,
        cardArtURL(id),
        { kind: "change", id },
        selected?.kind === "change" && selected.id === id,
        {
          type: c.type || gameCard(id)?.[2],
          race: c.race || gameCard(id)?.[3],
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
  );
  search.oninput = () => {
    query.text = search.value;
    const t = search.value.trim().toLowerCase();
    for (const r of items) r.hidden = !!t && !r.dataset.find.includes(t);
    syncFolders(list, !!t);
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
const isFusion = (c) => /Fusion/.test(c?.type || "");
const isRitualMonster = (c) =>
  /Ritual/.test(c?.type || "") && c?.type !== "Spell Card";
const isRitualSpell = (c) => c?.type === "Spell Card" && c?.race === "Ritual";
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
  for (const c of cards().add || [])
    if (c.id)
      out.set(Number(c.id), {
        id: Number(c.id),
        name: c.name || "New card",
        type: c.type || "",
        race: c.race || "",
        attribute: c.attribute || "",
        level: Number(c.level) || 0,
        mod: c,
      });
  return out;
}
// "Blue-Eyes White Dragon" + 1 Dragon monster, as the game writes it (randomizer._materials_text).
export function materialsText(materials, index = cardIndex()) {
  const one = (m) =>
    m.k === "code"
      ? `"${index.get(Number(m.v))?.name || m.v}"`
      : m.k === "race"
        ? `1 ${m.v} monster`
        : m.k === "attr"
          ? `1 ${m.v} monster`
          : m.k === "mentions"
            ? `"${index.get(Number(m.v))?.name || m.v}" (or 1 Fusion Monster that mentions it)`
            : m.k === "arch"
              ? m.v
                ? `1 "${m.v}" monster`
                : ""
              : m.k === "effect"
                ? "1 Effect Monster"
                : m.k === "normal"
                  ? "1 Normal Monster"
                  : m.k === "low"
                    ? "1 Level 4 or lower monster"
                    : m.k === "high"
                      ? "1 Level 5 or higher monster"
                      : "";
  const texts = (materials || []).map(one).filter(Boolean),
    counts = new Map();
  for (const t of texts) counts.set(t, (counts.get(t) || 0) + 1);
  const out = [];
  for (const t of texts) {
    if (
      out.includes(t) ||
      (t.startsWith("1 ") && out.some((o) => o.endsWith(t.slice(2) + "s")))
    )
      continue;
    const k = counts.get(t);
    if (k > 1 && t.startsWith("1 ") && / monster$/i.test(t))
      out.push(`${k} ${t.slice(2)}s`);
    else if (k > 1 && t.startsWith("1 ")) out.push(`${k} ${t.slice(2)}`);
    else for (let i = 0; i < k; i++) out.push(t);
  }
  return out.join(" + ");
}
// The line the game puts first on the card (mod_hooks.summon_text).
export function summonText(card, index = cardIndex()) {
  if (isRealCard(card.id) && !card.effects?.length) return ""; // its official script and text (officialSummonBox)
  if (isFusion(card) && card.materials?.length)
    return materialsText(card.materials, index);
  if (isRitualSpell(card) && card.ritual_for) {
    const m = index.get(Number(card.ritual_for));
    return `This card is used to Ritual Summon "${m?.name || card.ritual_for}". You must also Tribute monsters from your hand or field whose total Levels equal ${m?.level || "its Level"} or more.`;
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
  const byName = new Map(choices.map((c) => [c.name.toLowerCase(), c]));
  const check = () => {
    const c = byName.get(input.value.trim().toLowerCase());
    input.classList.toggle("bad", !!input.value.trim() && !c);
    return c;
  };
  input.addEventListener("change", () => {
    const c = check();
    if (c || !input.value.trim()) pick(c ? c.id : null);
  });
  input.addEventListener("input", check);
  return el(
    "span",
    { class: "card-name-input" },
    input,
    el(
      "datalist",
      { id: listId },
      ...choices.map((c) => el("option", { value: c.name })),
    ),
  );
}
// A card's new ID or name follows it everywhere the mod uses it (user, Dec 10: "settings and selections inside the
// modmaker should be synched with each other"): packs, decks and starter decks, Fusion Materials and Ritual Spells,
// block settings, CPU hints, duelists' signature cards, test duels, .ydk decks and Lua scripts. Card IDs are 9-digit
// numbers, so a value equal to the old ID is that card. Returns how many places changed.
export function followCardId(oldId, newId) {
  const from = Number(oldId),
    to = Number(newId);
  let n = 0;
  if (!from || !to || from === to) return 0;
  const walk = (v) => {
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        if (v[i] === from) {
          v[i] = to;
          n++;
        } else if (v[i] === String(from)) {
          v[i] = String(to);
          n++;
        } else if (v[i] && typeof v[i] === "object") walk(v[i]);
      }
      return;
    }
    if (!v || typeof v !== "object") return;
    for (const k of Object.keys(v)) {
      const x = v[k];
      if (k === String(from) && !(String(to) in v)) {
        v[String(to)] = x;
        delete v[k];
        n++;
      }
      const key = k === String(from) ? String(to) : k;
      if (x === from) {
        v[key] = to;
        n++;
      } else if (x === String(from) && key !== "id") {
        v[key] = String(to);
        n++;
      } else if (x && typeof x === "object") walk(x);
    }
  };
  for (const [path, data] of Object.entries(project.files))
    if (path !== "mod.json") walk(data);
  const word = new RegExp(`\\b${from}\\b`, "g");
  for (const [path, text] of Object.entries(project.text))
    if (/\.(ydk|lua)$/i.test(path) && word.test(text)) {
      project.text[path] = text.replace(word, String(to));
      n++;
      word.lastIndex = 0;
    }
  return n;
}
// A card's new name: block settings that store the name beside the ID, and duelists' signature cards (by name).
// How many places of the mod still name a card ID (JSON values and .ydk/.lua text).
export function cardUses(id) {
  const word = new RegExp(`(^|[^0-9])${Number(id)}(?![0-9])`, "g");
  let n = 0;
  for (const [path, data] of Object.entries(project.files))
    if (path !== "mod.json" && !path.startsWith("i18n/"))
      n += (JSON.stringify(data).match(word) || []).length;
  for (const [path, text] of Object.entries(project.text))
    if (/\.(ydk|lua)$/i.test(path) && path !== scriptPath(id))
      n += (text.match(word) || []).length;
  return n;
}
export function followCardName(id, oldName, newName) {
  const code = Number(id);
  let n = 0;
  if (!oldName || !newName || oldName === newName) return 0;
  const walk = (v) => {
    if (Array.isArray(v)) {
      v.forEach(walk);
      return;
    }
    if (!v || typeof v !== "object") return;
    if (Number(v.code) === code && v.name === oldName) {
      v.name = newName;
      n++;
    }
    for (const [codes, names] of [
      ["codes", "names"],
      ["codes", "names_or"],
    ])
      if (Array.isArray(v[codes]) && Array.isArray(v[names]))
        v[codes].forEach((c, i) => {
          if (Number(c) === code && v[names][i] === oldName) {
            v[names][i] = newName;
            n++;
          }
        });
    for (const x of Object.values(v)) if (x && typeof x === "object") walk(x);
  };
  for (const [path, data] of Object.entries(project.files))
    if (path !== "mod.json") walk(data);
  // Signature cards are names: only when no other card still has the old name.
  if (!cardIndexHasName(oldName, code)) {
    const sig = (v) => {
      if (Array.isArray(v)) {
        for (let i = 0; i < v.length; i++) {
          if (v[i] === oldName) {
            v[i] = newName;
            n++;
          } else sig(v[i]);
        }
      } else if (v && typeof v === "object") Object.values(v).forEach(sig);
    };
    sig(project.files["characters.json"]);
  }
  return n;
}
const cardIndexHasName = (name, except) =>
  [...cardIndex().values()].some((c) => c.id !== except && c.name === name);

// An imported real card (EDOPro's ID) with no effect blocks runs its official script, which already summons it the
// official way (mod-merge.js builtFromBlocks): the box says so instead of asking for materials (itch.io, Dec 11: imported
// Elemental HERO Fusions "need manual fixing").
function officialSummonBox(card, rerender, title, says) {
  const stale =
    (isFusion(card) && card.materials?.length) ||
    (isRitualSpell(card) && card.ritual_for);
  const first = String(card.desc || "")
      .split("\n")[0]
      .trim(),
    own = !!project.text[scriptPath(card.id)];
  return el(
    "section",
    { class: "panel summon-box" },
    el("h4", { class: "section" }, icon("card"), el("span", { text: title })),
    el("p", { class: "hint", text: says }),
    isFusion(card) && first
      ? el("p", { class: "hint", text: "On the card: " + first })
      : null,
    stale
      ? el("p", {
          class: "warn-text",
          text: "The choices made here before are not used: its official script has its own.",
        })
      : null,
    own
      ? el("p", {
          class: "hint",
          text: "It runs the Lua script in the Effect box below: change them there.",
        })
      : null,
    el(
      "div",
      { class: "row wrap" },
      own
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
function summonBox(card, rerender) {
  const index = cardIndex(),
    all = [...index.values()];
  const monsters = all.filter(
    (c) => c.type && !/Spell|Trap|Token/.test(c.type),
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
    const mats = card.materials || [];
    const set = (list) => {
      if (list.length) card.materials = list;
      else delete card.materials;
      changed();
      rerender();
    };
    const rows = mats.map((m, i) => {
      const update = (next) => {
        const list = [...mats];
        list[i] = next;
        set(list);
      };
      const kind = el(
        "select",
        { "aria-label": "Material" },
        ...MATERIAL_KINDS.map(([k, label]) =>
          el("option", { value: k, text: label, selected: m.k === k }),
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
      if (m.k === "code" || m.k === "mentions")
        value = cardNameInput(
          index.get(Number(m.v))?.name,
          monsters,
          (id) => update(id ? { k: m.k, v: id } : { k: m.k }),
          "Card name",
        );
      else if (m.k === "arch") {
        const listId = "arch-" + Math.random().toString(36).slice(2);
        const input = el("input", {
          type: "text",
          list: listId,
          placeholder: "Archetype, like Elemental HERO",
          "aria-label": "Archetype",
          value: m.v || "",
        });
        input.onchange = () => update({ k: "arch", v: input.value.trim() });
        value = el(
          "span",
          { class: "card-name-input" },
          input,
          el(
            "datalist",
            { id: listId },
            ...[...new Set(allArchetypes().map(([, name]) => name))].map((n) =>
              el("option", { value: n }),
            ),
          ),
        );
      } else if (m.k === "race" || m.k === "attr") {
        const options =
          m.k === "race" ? RACES : ATTRIBUTES.filter((a) => a !== "DIVINE");
        value = el(
          "select",
          { "aria-label": m.k === "race" ? "Type" : "Attribute" },
          ...options.map((o) =>
            el("option", { value: o, text: o, selected: m.v === o }),
          ),
        );
        value.onchange = () => update({ k: m.k, v: value.value });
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
            onclick: () => set(mats.filter((_, j) => j !== i)),
          },
          icon("trash"),
        ),
      );
    });
    const missing = mats.filter(
      (m) =>
        ((m.k === "code" || m.k === "mentions") && !index.has(Number(m.v))) ||
        (m.k === "arch" && !String(m.v || "").trim()),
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
          { type: "button", onclick: () => set([...mats, { k: "code" }]) },
          icon("plus"),
          el("span", { text: "Add a material" }),
        ),
      ),
      mats.length === 1
        ? el("p", {
            class: "warn-text",
            text: "A Fusion Monster needs at least 2 materials.",
          })
        : null,
      !mats.length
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
      mats.length >= 2 && !missing
        ? el("p", {
            class: "hint",
            text: "On the card: " + materialsText(mats, index),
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
    const mine = spells.filter((s) => Number(s.ritual_for) === Number(card.id));
    const open = (s) => {
      selected = { kind: "add", index: cards().add.indexOf(s) };
      rerender();
    };
    const use = el(
      "select",
      { "aria-label": "Use one of your Ritual Spells" },
      el("option", { value: "", text: "Use one of your Ritual Spells…" }),
      ...spells
        .filter((s) => !mine.includes(s))
        .map((s, i) =>
          el("option", {
            value: String(spells.indexOf(s)),
            text:
              (s.name || "New card") +
              (s.ritual_for
                ? ` (now for ${index.get(Number(s.ritual_for))?.name || s.ritual_for})`
                : ""),
          }),
        ),
    );
    use.onchange = () => {
      const s = spells[Number(use.value)];
      if (!s) return;
      s.ritual_for = Number(card.id);
      changed();
      rerender();
      toast(
        `${s.name || "The Spell"} now Ritual Summons ${card.name || "this card"}.`,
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
            ...mine.map((s) =>
              el(
                "button",
                {
                  type: "button",
                  class: "chip",
                  title: "Open this Spell",
                  onclick: () => open(s),
                },
                icon("open"),
                el("span", { text: s.name || "New card" }),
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
      if (card.effects?.length) {
        const ok = await ask({
          title: "Edit the effect as Lua?",
          icon: "code",
          text: "The blocks become a Lua script that does exactly the same, which you can then change or add to. The card keeps its text (you can undo).",
          buttons: [
            { label: "Turn the blocks into Lua", value: true, kind: "primary" },
            { label: "Keep the blocks", value: false },
          ],
        });
        if (!ok) return;
        const old = {
          effects: card.effects,
          desc: card.desc,
          script: project.text[script],
        };
        if (!card.desc?.trim()) card.desc = cardText(card);
        project.text[script] = editableBlockScript(card);
        delete card.effects;
        toast("The blocks are now a Lua script.", {
          level: "ok",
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
  const seg = el(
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
    seg,
  );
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
function startFrom(card, rerender) {
  const input = el("input", {
    type: "text",
    list: "dl-cards",
    placeholder: "Start from a game card: name or ID",
    "aria-label": "Start from a game card",
  });
  const go = () => {
    const id = cardId(input.value),
      rec = id && game.recreations[String(id)];
    if (!rec) {
      toast("That card has no block version.", { level: "error" });
      return;
    }
    const old = card.effects;
    card.effects = structuredClone(rec.effects);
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

function translations(id, rerender) {
  const box = el(
    "details",
    { class: "code-field" },
    el(
      "summary",
      {},
      icon("globe"),
      el("span", { text: "Translations" }),
      el("span", { class: "muted", text: "optional" }),
    ),
  );
  if (!id) {
    box.append(el("p", { class: "hint", text: "Give the card an ID first." }));
    return box;
  }
  const grid = el(
    "div",
    { class: "tr-grid" },
    el("span"),
    el("small", { class: "muted", text: "Name" }),
    el("small", { class: "muted", text: "Text (empty: from the blocks)" }),
  );
  let any = false;
  for (const lang of allLanguages()) {
    const data = project.files[`i18n/${lang}.json`],
      cur = data?.cards?.[id] || [];
    any ||= !!(cur[0] || cur[1]);
    const set = (i, v) => {
      const d = (project.files[`i18n/${lang}.json`] ??= {}),
        c = (d.cards ??= {}),
        row = [...(c[id] || ["", ""])];
      row[i] = v;
      if (row.every((x) => !x)) delete c[id];
      else c[id] = row;
      changed();
    };
    const name = el("input", {
        type: "text",
        value: cur[0] || "",
        "aria-label": `Name in ${lang}`,
      }),
      text = el("textarea", { rows: 2, "aria-label": `Text in ${lang}` });
    text.value = cur[1] || "";
    name.oninput = () => set(0, name.value);
    text.oninput = () => set(1, text.value);
    grid.append(
      el("strong", { class: "lang", text: lang.toUpperCase() }),
      name,
      text,
    );
  }
  box.open = any;
  box.append(grid);
  return box;
}

function preview(c, art, text, whole = null, fromCard = false, extra = null) {
  const hint =
    whole && project.assets[`cards/art/${c.id}.jpg`]?.artOnly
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
      cardCanvas(c, { art, text, whole, fromCard }),
      el("small", { class: "hint", text: hint }),
      extra,
    ),
  );
}
// Redraws the preview a moment after the last change, and keeps the card picture of the mod up to date.
let liveTimer = null,
  storeTimer = null;
function liveRedraw(c, art, text, store, fromCard = false) {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    const canvas = document.querySelector(".studio-preview canvas.card-canvas");
    if (canvas)
      renderCard(c(), { art: art(), text: text(), canvas, fromCard }).catch(
        () => {},
      );
  }, 120);
  if (store) {
    clearTimeout(storeTimer);
    storeTimer = setTimeout(
      () =>
        store()
          .then(() => changed())
          .catch(() => {}),
      900,
    );
  }
}
function editNew(card, rerender) {
  if (card.packs?.some((p) => typeof p === "string"))
    card.packs = card.packs.map((p) =>
      typeof p === "string" ? { pack: p } : p,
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
      for (const x of ["jpg", "png"]) {
        moveAsset(`cards/art/${old}.${x}`, `cards/art/${card.id}.${x}`);
        moveAsset(
          `cards/art-source/${old}.${x}`,
          `cards/art-source/${card.id}.${x}`,
        );
      }
      if (project.text[scriptPath(old)] != null) {
        project.text[scriptPath(card.id)] = project.text[scriptPath(old)];
        delete project.text[scriptPath(old)];
      }
      for (const l of LANGUAGES) {
        const c = project.files[`i18n/${l}.json`]?.cards;
        if (c?.[old]) {
          c[card.id] = c[old];
          delete c[old];
        }
      }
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
      const n = followCardName(card.id, old, card.name);
      if (n) {
        toast(`Renamed it in ${n} other place${n > 1 ? "s" : ""} too.`);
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
    cpuSection(card.id, rerender),
    translations(card.id, rerender),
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
  const src = artSourcePath(id);
  if (!src) return;
  let blob = null;
  for (const url of [
    ...pictureURLs(id),
    new URL(`assets/cards/${id}.jpg`, gameURL()).href,
  ])
    if (!blob) blob = await swapCardArt(url, assetURL(src)).catch(() => null);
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
function editChange(id, c, rerender) {
  const g = gameCard(id),
    base = {
      id: Number(id),
      name: g?.[1],
      type: g?.[2],
      race: g?.[3],
      attribute: g?.[4],
      level: g?.[5],
      atk: g?.[6],
      defense: g?.[7],
      desc: g?.[8],
    };
  const merged = () => ({
    ...base,
    ...Object.fromEntries(Object.entries(c).filter(([k]) => k !== "data")),
  });
  const whole = () => (artPath(id) ? assetURL(artPath(id)) : null);
  // The preview of a changed card is drawn on the card's own art (EDOPro's picture of it), not an empty art box.
  const own = edoproPictureURL(id);
  const live = () => {
    if (whole()) return;
    liveRedraw(
      merged,
      () => own,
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
      el("h3", { text: `${c.name || base.name || "Card"} ` }),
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
                  (data.change ??= {})[id] = c;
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
            (e) => toast(e.message, { level: "error" }),
          ),
      }),
      c,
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
    ),
    cpuSection(id, rerender),
  );
  body.addEventListener("input", live);
  body.addEventListener("change", live);
  return [body, preview(merged(), own, merged().desc, whole(), true)];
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
const triedPictures = new Set();
let picturesRunning = null;
export function fetchRealPictures() {
  if (picturesRunning) return picturesRunning;
  const queue = (cards().add || [])
    .filter((c) => needsRealPicture(c) && !triedPictures.has(Number(c.id)))
    .map((c) => Number(c.id));
  if (!queue.length) return Promise.resolve(0);
  for (const id of queue) triedPictures.add(id);
  let got = 0;
  picturesRunning = Promise.all(
    Array.from({ length: 6 }, async () => {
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
