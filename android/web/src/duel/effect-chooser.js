// One "Activate" for a card with several effects that can be activated now (Thronior on Discord, 2026-11-29: a player
// could not tell which of two Activate buttons was which). The chooser lists each effect with a short name and the
// effect's own text. Pure helpers: mobile.js builds the window on click only and passes the engine lookups in `ctx`.
//
// Where an explanation comes from:
//  - The effect's description id names the card whose strings it uses (code*16+n, or code<<20|n). The string is the
//    entry's name ("Unequip", "Destroy 1 monster"); generic hints ("Activate") fall back to "Effect N".
//  - The text: the card's own text split into its effects (sentences grouped, "X, OR Y" Union clauses split), and the
//    effect picked by the words its name shares with each part; effects left over take the remaining parts in order.
//    Randomized cards use their generated text the same way.
//  - Granted effects: a description from another card that the activating card's script never names is "From <that
//    card>" with that card's matching text. A system-string effect that the card's script never registers, while one of
//    your relics names the card ("Kazejin"), is "From <relic>" with the matching sentence of the relic text.

const STOP = new Set(
  "a an and or the to of this that these those card cards your you can from on in for with its it is be by as at into this one 1 effect effects activate activated use used monster monsters their then also if when".split(
    " ",
  ),
);
const GENERIC =
  /^(activate|activate effect|resolve effect|effect|use effect|chain)$/i;
// A sentence that carries on the effect before it rather than starting a new one.
const CONTINUES =
  /^(\(|then\b|also\b|otherwise\b|after that\b|afterwards\b|if you do\b|if not\b|in that case\b|this effect\b|this is\b|these effects\b|its effect\b|that (monster|card|target)\b|they\b|it (is|gains|loses|cannot|can)\b|each of these\b|neither\b|until the end\b|destroy it\b|return it\b)/i;
// "You can only use each effect of ... once per turn": a note for every effect of the card.
const CARD_LIMIT = /^you can only (use|activate) (each|1|one|this)\b/i;
const RULE =
  /^(cannot be (normal|special) summoned|must (first )?be|equip only to|this card cannot be|this card is (always )?treated)/i;

const clean = (text) =>
  String(text ?? "")
    .replace(/(?:\r?\n)*\* The above text is unofficial[^\n]*/g, "")
    .replace(/\r/g, "")
    .trim();
// Sentences; a bracketed note ("(1 monster can only be equipped ... . If ..., destroy this card instead.)") stays whole.
const unclosed = (s) =>
  (s.match(/\(/g) || []).length > (s.match(/\)/g) || []).length;
function sentences(line) {
  const out = [];
  // Japanese and Chinese: ①② marks start effects (a marked effect keeps its sentences together); unmarked text
  // splits at 。, which needs no space after it.
  const marked = /[①-⑳]/.test(line);
  const parts = line
    .split(marked ? /(?=[①-⑳])/ : /(?<=。)/)
    .flatMap((part) =>
      marked && /[぀-ヿ㐀-鿿가-힯]/.test(part)
        ? [part]
        : part.split(/(?<=[.!?]["')]?)\s+(?=["(●①-⑳A-Z])/),
    );
  for (const s of parts.map((s) => s.trim()).filter(Boolean)) {
    if (out.length && unclosed(out[out.length - 1]))
      out[out.length - 1] += " " + s;
    else out.push(s);
  }
  return out;
}
const lowerFirst = (s) =>
  /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
const end = (s) => (/[.!?)]$/.test(s) ? s : s + ".");

// Union text: "you can either: A, OR: B" (PSCT) or "you can A, OR B" (older text) is two effects.
function splitOr(text) {
  const either = text.match(/^(.*?\byou can\s+)either:?\s*(.+)$/i);
  if (either) {
    const parts = either[2].split(/,?\s+OR:?\s+/);
    if (parts.length > 1)
      return parts.map((p) =>
        end(either[1] + lowerFirst(p.trim().replace(/[.,]$/, ""))),
      );
  }
  const or = text.split(/,\s+OR:?\s+/);
  if (or.length === 2) {
    const prefix = (or[0].match(/^(.*\byou can\s+)/i) || ["", ""])[1];
    return [end(or[0]), end(prefix + lowerFirst(or[1].replace(/\.$/, "")))];
  }
  return [text];
}

// The text split into its effects: [{text,activatable}]. Spells and Traps count every non-rule part as activatable.
export function splitEffects(text, { spellTrap = false } = {}) {
  const units = [],
    notes = [];
  // Text with circled-number marks: a line break without a mark carries on the marked effect.
  let body = clean(text);
  if (/[\u2460-\u2473]/.test(body))
    body = body.replace(/\n+(?![\u2460-\u2473\u25cf])/g, "");
  for (const line of body.split(/\n+|(?=●)/)) {
    let fresh = true;
    for (const s of sentences(line.replace(/^●\s*/, ""))) {
      if (CARD_LIMIT.test(s)) {
        notes.push(s);
        continue;
      }
      if (!fresh && units.length && CONTINUES.test(s))
        units[units.length - 1].text += " " + s;
      else units.push({ text: s });
      fresh = false;
    }
  }
  const out = [];
  for (const u of units)
    for (const text of splitOr(u.text)) {
      const activatable =
        !RULE.test(text) &&
        (spellTrap ||
          /\byou can\b|[:;]|\bactivate\b|\btribute this card\b/i.test(text));
      out.push({
        text: activatable && notes.length ? text + " " + notes.join(" ") : text,
        activatable,
      });
    }
  return out;
}

const stems = (head) => [
  ...new Set(
    String(head || "")
      .toLowerCase()
      .replace(/[^a-z0-9' ]+/g, " ")
      .split(/\s+/)
      .filter((w) => (w.length > 2 || w === "gy") && !STOP.has(w))
      .map((w) => w.replace(/'s$/, ""))
      .map((w) => (w.length > 5 ? w.slice(0, w.length - 2) : w)),
  ),
];
const hasStem = (text, stem) =>
  new RegExp("\\b" + stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(
    text,
  ) ||
  (stem === "gy" && /\bgraveyard\b/i.test(text)) ||
  (stem === "graveya" && /\bgy\b/i.test(text));
export const matchScore = (head, text) =>
  stems(head).reduce((n, s) => n + (hasStem(text, s) ? 1 : 0), 0);

// The part of `units` that best explains each head; parts are used once while unused ones remain.
function assign(heads, units) {
  const pool = units.map((u, i) => ({ ...u, i })).filter((u) => u.activatable),
    picked = new Array(heads.length).fill(null),
    used = new Set();
  const pairs = [];
  heads.forEach((h, e) =>
    pool.forEach((u) => {
      const s = matchScore(h, u.text);
      if (s > 0) pairs.push({ e, u: u.i, s });
    }),
  );
  pairs.sort((a, b) => b.s - a.s || a.u - b.u || a.e - b.e);
  for (const p of pairs)
    if (picked[p.e] === null && !used.has(p.u)) {
      picked[p.e] = p.u;
      used.add(p.u);
    }
  const rest = pool.filter((u) => !used.has(u.i));
  for (let e = 0; e < heads.length; e++)
    if (picked[e] === null) {
      const next = rest.shift();
      if (next) {
        picked[e] = next.i;
        used.add(next.i);
      } else if (pool.length === 1) picked[e] = pool[0].i;
    }
  return picked;
}

// What a description id points at: {system} or {owner,index}. Mirrors engine.description.
export function descriptionOwner(desc, { isSystem, hasCard }) {
  if (desc === undefined || desc === null || desc === "") return { none: true };
  let n;
  try {
    n = BigInt(desc);
  } catch {
    return { none: true };
  }
  if (!n) return { none: true };
  if (isSystem(String(n))) return { system: true };
  const modern = Number(n >> 20n);
  if (modern && hasCard(modern))
    return { owner: modern, index: Number(n & 0xfffffn) };
  return { owner: Number(n >> 4n), index: Number(n & 15n) };
}

// A text in the player's language, part by part: the localized card text when it splits into as many parts as the
// English one, else the English part (official translations often word or order effects differently).
function localParts(units, local, spellTrap) {
  if (!local) return null;
  const parts = splitEffects(local, { spellTrap });
  return parts.length === units.length ? parts : null;
}
const show = (units, local, i) => local?.[i]?.text || units[i]?.text || "";

// A control change "until the End Phase" ending (Change of Heart) is listed in the End Phase chain window under the taken
// card, beside its own End Phase triggers, so the turn player picks which happens first (ocgcore processor.cpp; client_mode
// 2 = EFFECT_CLIENT_MODE_RESET, description 0). Nori, Discord 2026-12-14: under a taken Spirit monster it showed as
// "Effect 1" with the card's text, next to "Send to Hand" with the same text, like the same effect twice.
export const CONTROL_RETURN_HEAD = "Control returns";
export const CONTROL_RETURN_TEXT =
  "The effect that took control of this card ends, and it goes back to its owner. Pick this or the card's End Phase effect to choose which happens first.";
const controlReturn = (entry) => Number(entry?.clientMode) === 2;

// entries: [{description, clientMode}] for the activations of one card. ctx: {code, name(code), text(code), spellTrap(code),
// describe(desc), isSystem(key), hasCard(code), script(code), randomized(code), effectTexts(code), alias(code), union(code),
// localText(code) (null in English), localRelic(text), relics:[{key,name,text}]}
// Returns [{head, source, text, number}] in the order of `entries`.
export function effectChoices(entries, ctx) {
  const code = ctx.code,
    own = [],
    out = entries.map(() => null);
  entries.forEach((entry, i) => {
    if (controlReturn(entry))
      out[i] = {
        head: CONTROL_RETURN_HEAD,
        source: "",
        text: CONTROL_RETURN_TEXT,
      };
  });
  // script(code) is null when the scripts are not loaded (a Tag partner's screen): then nothing is said to come from another card.
  const rawScript = ctx.script?.(code),
    scriptKnown = rawScript != null,
    script = String(rawScript || ""),
    cardName = ctx.name(code),
    randomized = !!ctx.randomized?.(code);
  const ownCode = (c) =>
    c === code ||
    ctx.alias?.(code) === c ||
    ctx.alias?.(c) === code ||
    ctx.name(c) === cardName;
  const seen = new Map();
  entries.forEach((entry, i) => {
    if (out[i]) return;
    const where = descriptionOwner(entry.description, ctx),
      said = String(ctx.describe(entry.description) || "").trim(),
      key = String(entry.description ?? "");
    // A Union's unequip is the Union rule's "Special Summon" string (system string 2): it says Unequip.
    const head =
      ctx.union?.(code) && key === "2"
        ? "Unequip"
        : GENERIC.test(said)
          ? ""
          : said;
    // An effect one of your relics gave this card (passives.py marks each description a relic registers; user, 2026-12-14:
    // Living Monolith's "change to face-down" showed as the monster's own effect, with the monster's text). The card's own
    // effect with the same description comes first: a card registers its effects before any relic gives it one.
    const givers = ctx.granted?.(entry.description) || [],
      nth = seen.get(key) || 0;
    seen.set(key, nth + 1);
    if (givers.length) {
      const first = ownsDescription(script, where, key, ownCode) ? 1 : 0;
      if (nth >= first) {
        const r = givers[Math.min(nth - first, givers.length - 1)];
        out[i] = { head, source: r.name, text: relicPart(r, head, ctx) };
        return;
      }
    }
    // Another card's string, from a card this card's script never names: that card gave the effect.
    if (
      scriptKnown &&
      where.owner &&
      !ownCode(where.owner) &&
      !randomized &&
      ctx.hasCard(where.owner) &&
      !script.includes(String(where.owner))
    ) {
      out[i] = {
        head,
        source: ctx.name(where.owner),
        text: cardPart(where.owner, head, ctx),
      };
      return;
    }
    // A system string the card's own script never sets, while it is unknown which relics gave effects (no grant list): no
    // source and no text, rather than a guess. A relic that only mentions the card by name ("Kazejin") is not proof.
    if (
      where.system &&
      !ctx.granted &&
      !(scriptKnown && script.includes(`SetDescription(${key})`))
    ) {
      out[i] = { head, source: "", text: "" };
      return;
    }
    // A randomized card's effect k uses its string k (randomizer.lua R.BuildReal; the first uses string 0) and shows that
    // effect's own text; its plain activation (a lasting card's, an Equip Spell's) shows its lasting effects (flag Dec 9,
    // 47859d3323: the effects were matched by position among those usable at the time, so the texts did not match).
    const texts = randomized ? ctx.effectTexts?.(code) : null;
    if (texts?.length) {
      const k =
          where.owner && ownCode(where.owner)
            ? where.index === 0
              ? 1
              : where.index >= 2
                ? where.index
                : 0
            : 0,
        x = k ? texts[k - 1] : null;
      if (x?.[0]) {
        out[i] = { head, source: "", text: x[0], part: x[1] || k };
        return;
      }
      if (where.none || where.system) {
        const lasting = texts
          .filter((t) => t[2] !== "activated" && t[0])
          .sort((a, b) => a[1] - b[1]);
        out[i] = {
          head,
          source: "",
          text: lasting.map((t) => t[0]).join(" ") || clean(ctx.text(code)),
          part: lasting[0]?.[1] || 0,
        };
        return;
      }
    }
    own.push({ i, head, key: String(entry.description ?? "") });
  });
  // Effects that share one string (a randomized card's effects all use its first string) cannot be told apart by it:
  // those go by their place on the card instead, and show "Effect N".
  for (const o of own)
    if (own.filter((x) => x.key === o.key).length > 1) o.head = "";
  if (own.length) {
    const spellTrap = ctx.spellTrap?.(code),
      units = splitEffects(ctx.text(code), { spellTrap }),
      local = localParts(units, ctx.localText?.(code), spellTrap);
    const picked = assign(
        own.map((o) => o.head),
        units,
      ),
      active = units.filter((u) => u.activatable);
    own.forEach((o, k) => {
      const at = picked[k];
      out[o.i] = {
        head: o.head,
        source: "",
        text:
          at === null
            ? clean(ctx.localText?.(code) || ctx.text(code))
            : show(units, local, at),
        part: at === null ? 0 : active.indexOf(units[at]) + 1,
      };
    });
  }
  // Unnamed effects are numbered by where their text sits on the card (or by their place in the list).
  return out.map((x, i) => ({
    head: x.head || "",
    source: x.source || "",
    text: x.text || "",
    number: x.part || i + 1,
  }));
}
// Whether the card's own script registers an effect with this description (a system string it sets, or its own string).
function ownsDescription(script, where, key, ownCode) {
  if (where.system)
    return [...script.matchAll(/SetDescription\(\s*(\d+)\s*\)/g)].some(
      (m) => m[1] === key,
    );
  return !!where.owner && ownCode(where.owner);
}
// passives.py marks every description a relic gives a card: "SetDescription(1153) --[[grant:living_monolith]]".
// Returns {description (as the core sends it): [relic keys in script order]}; aux.Stringid(code,n) is code<<20|n.
export function relicGrants(passives) {
  const out = {};
  for (const m of String(passives || "").matchAll(
    /SetDescription\((?:(\d+)|aux\.Stringid\((\d+),(\d+)\))\) --\[\[grant:([\w-]+)\]\]/g,
  )) {
    const d = String(
      m[1] ? BigInt(m[1]) : (BigInt(m[2]) << 20n) | (BigInt(m[3]) & 0xfffffn),
    );
    if (!(out[d] ||= []).includes(m[4])) out[d].push(m[4]);
  }
  return out;
}
// The part of a card's text that best explains `head` (the whole text when none shares a word).
function cardPart(owner, head, ctx) {
  const spellTrap = ctx.spellTrap?.(owner),
    units = splitEffects(ctx.text(owner), { spellTrap }),
    local = localParts(units, ctx.localText?.(owner), spellTrap);
  const best = units
    .map((u, i) => ({ i, s: matchScore(head, u.text) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)[0];
  return best && best.s > 0
    ? show(units, local, best.i)
    : clean(ctx.localText?.(owner) || ctx.text(owner));
}
function relicPart(relic, head, ctx) {
  const units = splitEffects(relic.text, { spellTrap: true }),
    local = localParts(units, ctx.localRelic?.(relic.text), true);
  // An effect a relic gives to activate is one of its "You can" parts: those first (Living Monolith's effect is named
  // "Set", which its lasting "...Summoned or Set." sentence also says).
  const all = units.map((u, i) => ({ u, i })),
    can = all.filter(({ u }) => /\byou can\b/i.test(u.text)),
    pool = can.length ? can : all;
  const best = pool
    .map(({ u, i }) => ({ i, s: matchScore(head, u.text) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)[0];
  if (best && best.s > 0) return show(units, local, best.i);
  return can.length === 1
    ? show(units, local, can[0].i)
    : ctx.localRelic?.(relic.text) || relic.text;
}

// Summoning procedures (Discord, 2026-11-29: a card had two summon conditions, one from Dragon Lord's Decree). The core
// lists the card once per procedure and then asks which with a SELECT_OPTION of the procedures' descriptions: no
// description or the card's own string is its own condition; another card's string is that card's; a system string
// (Decree's 1104) is the relic that can summon this card: the active relic whose text says "Special Summon" and fits the
// card best (its quoted name, its Type, Attribute, Fusion/Ritual frame, "Level N or higher").
// facts(code): {race, attribute, level, type}. Returns [{own, source, text}] in the order of `options`.
export function procedureChoices(options, ctx) {
  const code = ctx.code,
    cardName = ctx.name(code),
    rawScript = ctx.script?.(code),
    scriptKnown = rawScript != null,
    script = String(rawScript || ""),
    facts = ctx.facts?.(code) || {};
  const spellTrap = false,
    units = splitEffects(ctx.text(code), { spellTrap }),
    local = localParts(units, ctx.localText?.(code), spellTrap);
  const rule = units
    .map((u, i) => ({ u, i }))
    .filter(
      ({ u }) =>
        /summon/i.test(u.text) &&
        (RULE.test(u.text) ||
          /special summon (this card|it)\b|can be special summoned|must (first )?be special summoned/i.test(
            u.text,
          )),
    );
  const ownText = rule.map(({ i }) => show(units, local, i)).join(" ");
  const usedRelics = new Set();
  let ownTaken = false;
  return options.map((desc) => {
    // A system-string procedure (Dragon Lord's Decree's 1104) is one of the relics that register it (passives.py grant
    // marks), when those are known: a relic whose text only fits the card did not give it (user, 2026-12-14).
    const where = descriptionOwner(desc, ctx),
      givers =
        where.system && ctx.granted
          ? new Set(ctx.granted(desc).map((r) => r.name))
          : null;
    const fits = () =>
      (ctx.relics || [])
        .filter(
          (r) => !usedRelics.has(r.name) && (!givers || givers.has(r.name)),
        )
        .map((r) => ({ r, s: relicFit(r.text, cardName, facts) }))
        .filter((x) => x.s > 0 || (givers && givers.size === 1))
        .sort((a, b) => b.s - a.s);
    // No description and no summoning rule in the card's text (Black Chaos Rite on Dark Magician of Chaos): a relic's.
    if (
      !ownTaken &&
      ((where.none && (ownText || !fits().length)) ||
        (where.owner &&
          (where.owner === code ||
            ctx.name(where.owner) === cardName ||
            ctx.randomized?.(code))))
    ) {
      ownTaken = true;
      return { own: true, source: "", text: ownText };
    }
    if (
      scriptKnown &&
      where.owner &&
      ctx.hasCard(where.owner) &&
      ctx.name(where.owner) !== cardName &&
      !script.includes(String(where.owner))
    )
      return {
        own: false,
        source: ctx.name(where.owner),
        text: cardPart(where.owner, "Special Summon", ctx),
      };
    const relic = fits()[0];
    if (relic) {
      usedRelics.add(relic.r.name);
      return {
        own: false,
        source: relic.r.name,
        text: relicPart(relic.r, "Special Summon", ctx),
      };
    }
    if (!ownTaken) {
      ownTaken = true;
      return { own: true, source: "", text: ownText };
    }
    return { own: false, source: "", text: "" };
  });
}
export function relicFit(
  text,
  name,
  { race = "", attribute = "", level = 0, type = "" } = {},
) {
  if (!/special summon/i.test(text || "")) return 0;
  let s = 0;
  if (name && text.includes(`"${name}"`)) s += 5;
  for (const word of String(race)
    .split(/\s*\/\s*/)
    .filter(Boolean))
    if (new RegExp(`\\b${word}\\b`, "i").test(text)) s += 2;
  if (attribute && new RegExp(`\\b${attribute}\\b`).test(text)) s += 1;
  for (const frame of ["Fusion", "Ritual"])
    if (
      type.includes(frame) &&
      new RegExp(`\\b${frame} Monster`, "i").test(text)
    )
      s += 2;
  const higher = text.match(/Level (\d+) or higher/i),
    lower = text.match(/Level (\d+) or lower/i);
  if (higher) {
    if (level < Number(higher[1])) return 0;
    s += 1;
  }
  if (lower) {
    if (level > Number(lower[1])) return 0;
    s += 1;
  }
  return s;
}

// The core's option question while a card resolves (user, 2026-12-10: "make sure that effects that activate and let you
// choose between two or more effects actually also show what the effects are you are choosing between"). The prompt
// showed only each option's string ("1: Gain 700 ATK"). Each option now also shows the card text it stands for, word for
// word, in the player's language when the translation lines up (English otherwise):
//  - the card lists its effects as ● bullets and the option strings line up one to one with them (Dark Scorpions, Enemy
//    Controller, Fuh-Rin-Ka-Zan ...): each option shows its own bullet; the lines before the bullets (who chooses, when)
//    are the context above the options, and a bracketed note after them goes with every bullet;
//  - all options point at one bullet (Dark Scorpion - Chick the Yellow's top or bottom): that bullet is the context;
//  - otherwise (7 Completed's ATK or DEF, Mooyan Curry's player, a Monster/Spell/Trap call): the whole text is the context;
//  - another card's string, from a card the resolving card's script never names (Pyro Clock of Destiny lists the turn
//    counts on the field): "From <that card>" with that card's matching text.
// ctx as for effectChoices; ctx.code is the resolving card (0 when unknown: the first option's card stands in).
// Returns {items:[{head,source,text}],context}; head is '' when the option has no name of its own.
const GENERIC_OPTION =
  /^(activate|activate effect|resolve effect|effect|use effect|chain|(select|choose) (an? )?effect)$/i;
// joinTail: lines after the last bullet carry it on (translations often put "It gains 500 ATK." on its own line; the
// English text has no such line then). Otherwise only a bracketed note after the bullets is kept (Mausoleum of the
// Emperor's "(This is their one Normal Summon/Set ...)", which is about every bullet); other lines are effects of their own.
export function bulletParts(text, joinTail = false) {
  const lines = clean(text)
      .split(/\n+|(?=●)/)
      .map((s) => s.trim())
      .filter(Boolean),
    first = lines.findIndex((s) => s.startsWith("●"));
  if (first < 0) return null;
  const last = lines.map((s) => s.startsWith("●")).lastIndexOf(true),
    intro = lines.slice(0, first).join(" "),
    bullets = [];
  let note = "",
    tail = false;
  lines.slice(first).forEach((s, k) => {
    // Necklace of Command's older text ends its first bullet with "OR".
    if (s.startsWith("●")) {
      bullets.push(s.replace(/^●\s*/, "").replace(/,?\s+OR:?$/, ""));
      return;
    }
    if (/^[(（]/.test(s)) {
      note = note ? note + " " + s : s;
      return;
    }
    if (first + k < last) {
      bullets[bullets.length - 1] += " " + s;
      return;
    }
    tail = true;
    if (joinTail && !/^[\u2460-\u2473]/.test(s))
      bullets[bullets.length - 1] += " " + s;
  });
  return bullets.length > 1 ? { intro, bullets, note, tail } : null;
}
export function optionChoices(options, ctx) {
  const owners = options.map((desc) => descriptionOwner(desc, ctx));
  const code =
    ctx.code && ctx.hasCard(ctx.code)
      ? ctx.code
      : owners.find((w) => w.owner && ctx.hasCard(w.owner))?.owner || 0;
  const rawScript = ctx.script?.(code),
    scriptKnown = rawScript != null,
    script = String(rawScript || ""),
    cardName = code ? ctx.name(code) : "",
    randomized = !!(code && ctx.randomized?.(code));
  const ownCode = (c) =>
    c === code ||
    ctx.alias?.(code) === c ||
    ctx.alias?.(c) === code ||
    (!!cardName && ctx.name(c) === cardName);
  const items = options.map(() => null),
    own = [];
  options.forEach((desc, i) => {
    const said = String(ctx.describe(desc) || "")
        .trim()
        .replace(/^●\s*/, ""),
      head = GENERIC_OPTION.test(said) ? "" : said,
      where = owners[i];
    if (
      scriptKnown &&
      where.owner &&
      code &&
      !ownCode(where.owner) &&
      !randomized &&
      ctx.hasCard(where.owner) &&
      !script.includes(String(where.owner))
    ) {
      // Without a string of its own the option is named after that card (Lightforce Sword's turn count has none).
      items[i] = {
        head: head || ctx.name(where.owner),
        source: head ? ctx.name(where.owner) : "",
        text: cardPart(where.owner, head, ctx),
      };
      return;
    }
    own.push({ i, head });
  });
  let context = "";
  if (own.length) {
    const english = code ? clean(ctx.text(code)) : "",
      localWhole = code ? clean(ctx.localText?.(code) || "") : "",
      whole = localWhole || english;
    const parts = bulletParts(english),
      localParts =
        parts && localWhole ? bulletParts(localWhole, !parts.tail) : null;
    const local =
        localParts && localParts.bullets.length === parts.bullets.length
          ? localParts
          : null,
      shown = local || parts;
    const withNote = (k) =>
      shown.bullets[k] + (shown.note ? " " + shown.note : "");
    let done = false;
    if (parts) {
      const n = parts.bullets.length,
        picked = new Map(),
        used = new Set(),
        pairs = [];
      // A tie goes to the bullet the option's words cover best (Half or Nothing's "End the Battle Phase" is its own bullet,
      // not the one that ends "until the end of the Battle Phase"), then to the bullet in the option's own place.
      own.forEach((o, k) => {
        if (o.head)
          parts.bullets.forEach((b, u) => {
            const s = matchScore(o.head, b);
            if (s > 0)
              pairs.push({
                k,
                u,
                s: s + matchScore(b, o.head) / Math.max(1, stems(b).length),
              });
          });
      });
      pairs.sort(
        (a, b) =>
          b.s - a.s ||
          Math.abs(a.u - a.k) - Math.abs(b.u - b.k) ||
          a.u - b.u ||
          a.k - b.k,
      );
      for (const p of pairs)
        if (!picked.has(p.k) && !used.has(p.u)) {
          picked.set(p.k, [p.u]);
          used.add(p.u);
        }
      // Kunai with Chain's "Activate both of these effects" is both bullets.
      own.forEach((o, k) => {
        if (!picked.has(k) && n === 2 && /\bboth\b/i.test(o.head))
          picked.set(k, [0, 1]);
      });
      // Options without a name of their own take the bullets left, in order, when there is one bullet per option.
      if (own.length === n) {
        const rest = parts.bullets.map((_, u) => u).filter((u) => !used.has(u));
        own.forEach((o, k) => {
          if (!picked.has(k) && !o.head && rest.length)
            picked.set(k, [rest.shift()]);
        });
      }
      if (own.every((_, k) => picked.has(k))) {
        own.forEach((o, k) => {
          items[o.i] = {
            head: o.head,
            source: "",
            text: picked.get(k).map(withNote).join("\n"),
          };
        });
        context = shown.intro;
        done = true;
      } else {
        // Every named option's best bullet is the same one: the options are choices inside that effect.
        const best = own
          .filter((o) => o.head)
          .map((o) => {
            const s = parts.bullets.map((b) => matchScore(o.head, b)),
              top = Math.max(...s);
            return top > 0 && s.indexOf(top) === s.lastIndexOf(top)
              ? s.indexOf(top)
              : -1;
          });
        if (best.length && best.every((b) => b >= 0 && b === best[0])) {
          context = withNote(best[0]);
          own.forEach((o) => {
            items[o.i] = { head: o.head, source: "", text: "" };
          });
          done = true;
        }
      }
    }
    // A randomized card with several effects: the effect whose words the options share most, not the whole card.
    const texts =
      !done && randomized
        ? (ctx.effectTexts?.(code) || []).map((t) => t?.[0]).filter(Boolean)
        : [];
    if (texts.length > 1) {
      const score = (t) =>
          own.reduce((n, o) => n + (o.head ? matchScore(o.head, t) : 0), 0),
        best = texts.map((t) => ({ t, s: score(t) })).sort((a, b) => b.s - a.s);
      if (best[0].s > 0 && best[0].s > (best[1]?.s || 0)) {
        context = best[0].t;
        own.forEach((o) => {
          items[o.i] = { head: o.head, source: "", text: "" };
        });
        done = true;
      }
    }
    if (!done) {
      context = whole;
      own.forEach((o) => {
        items[o.i] = { head: o.head, source: "", text: "" };
      });
    }
  }
  return { items, context };
}
