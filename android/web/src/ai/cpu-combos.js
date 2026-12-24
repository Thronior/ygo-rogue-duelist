// Multi-card CPU lines. A line is judged by the board it ends on, as if that payoff could be
// summoned directly, so Kaibaman with Blue-Eyes in hand counts as a 3000 ATK play and not a 1200 one.
// Nothing is remembered between prompts: each prompt finds the next step again, so a line that gets
// interrupted simply stops being offered. Only the CPU's own hand, Deck and Extra Deck are read.
// Used by smart_policy.js (smartContext builds `combos` for each decision) and read by
// tools/deck-sim/cpu-review/coverage.mjs.
//
// A "line" is {id, start, payoff, kept, lost, normal, strikers, ...}:
//  - start: the first step to take now, {kind: summon|set|flip|activate|special, index (into the prompt's list), code (card name)};
//  - payoff: cards that end up on the field (judged as if summoned directly); kept: cards in hand that stay in the line (they
//    still count); lost: our field cards the line gives up;
//  - normal: the line spends this turn's Normal Summon; strikers: the ATK of each monster that can attack afterwards (computed
//    from payoff and kept when missing); burn: direct damage the line deals; bonus: extra worth;
//  - onlyLethal: offered only when it wins the duel; justified/sameAsSummon: offered even when a plain summon hits as hard.
// Card names are matched as text on purpose: the lines are written for particular decks, see the comments on each.
import { ritualLevelsReady } from "./cpu-card-plans.js";
// Every card treated as "Harpie Lady" (Harpie Lady 2 and 3 were missing, 2026-11-29).
// EDOPro card type bit TYPE_TOKEN (constant.lua).
const TYPE_TOKEN = 0x4000;
const HARPIES = new Set([
  "Harpie Lady",
  "Harpie Lady 1",
  "Harpie Lady 2",
  "Harpie Lady 3",
  "Cyber Harpie Lady",
]);
// Cards that gain Life Points; Fire Princess burns 500 for each one it can see.
const HEALS = new Set([
  "Dian Keto the Cure Master",
  "Poison of the Old Man",
  "Gift of The Mystical Elf",
  "Numinous Healer",
  "Soul of the Pure",
  "Mooyan Curry",
  "Goblin's Secret Remedy",
  "Red Medicine",
  "Blue Medicine",
]);
// Cards that lock battle or the Battle Phase. Not used by any line at present.
const LOCKS = new Set([
  "Gravity Bind",
  "Level Limit - Area B",
  "Messenger of Peace",
  "Swords of Revealing Light",
  "Nightmare's Steelcage",
]);
// EDOPro ATTRIBUTE bits: LIGHT 0x10, WATER 0x2, DARK 0x20.
const LIGHT = 0x10,
  WATER = 0x2,
  DARK = 0x20;
// Damage Ameba deals the player who takes control of it (amebaSwapLine).
const AMEBA_BURN = 2000;
// Builds the planner for one decision. `x` is the policy's view: e (engine state), p (our seat), L (LOCATION_* constants),
// q(seat, location) card query, name/data/atk/lvl/race/face helpers, own/enemy/hand/back/theirBack (our field, theirs, our hand,
// our Spell/Trap zone, theirs), prompt (the lists of options the engine offers now: summons, activates, special_summons,
// monster_sets, pos_changes...) and many policy helpers. Returns {lines, choose, strikersFor, ...} used by smart_policy.js.
// Nothing is remembered between prompts, except that lines() caches its answer for the current one.
export function comboPlanner(x) {
  const {
    threat = 0,
    lethalCost = () => false,
    e,
    p,
    L,
    q,
    name,
    data,
    atk,
    face,
    own,
    enemy,
    hand,
    back,
    theirBack,
    lvl,
    race,
    same,
    prompt,
    targetValue,
    effectsEnabled,
    spellsOk,
    exodiaPieces,
    specialOk,
    projectedAttack,
    planDamage,
    contactMaterials,
    contactUseful,
    fusionPlan,
    matchesRitual,
    ritualMaterialReady,
    removalAffects = () => true,
  } = x;
  // Small helpers: has() a card named n in list a; list(key) one of the prompt's option lists; free = empty monster zones.
  const has = (a, n) => a.some((c) => name(c) === n),
    monster = (c) => !!(data(c).type & 1);
  const list = (key) => prompt?.[key] || [],
    free = 5 - own.length;
  // Index in the prompt's list `key` of the card named n, or -1.
  const fromPrompt = (key, n) => list(key).findIndex((c) => name(c) === n);
  // Our face-up, not negated card named n (up), or our face-down one (set).
  const up = (n) => own.find((c) => face(c) && name(c) === n && !c.is_disabled),
    set = (n) => own.find((c) => !face(c) && name(c) === n);
  // Index of c in the prompt's position changes (a flip is offered that way), or -1.
  const flip = (c) =>
    list("pos_changes").findIndex((y) => y.sequence === c.sequence);
  // A copy of the card as if it were in hand, so projectedAttack can value it as if it were just summoned.
  const asSummoned = (c) => ({ ...c, controller: p, location: L.HAND });
  // The ATK a card would have once on our field.
  const power = (c) => Math.max(0, projectedAttack(asSummoned(c)));
  const bestOf = (a) => [...a].sort((b, c) => power(c) - power(b));
  const deck = () => q(p, L.DECK),
    extra = () => q(p, L.EXTRA);
  // Step builders: each returns {kind, index, code} when the prompt offers that action for the card named
  // cardName, else null.
  const summonStep = (cardName) => {
    const index = fromPrompt("summons", cardName);
    return index < 0
      ? null
      : { kind: "summon", index, code: name(list("summons")[index]) };
  };
  const useStep = (cardName) => {
    const index = fromPrompt("activates", cardName);
    return index < 0 || lethalCost(list("activates")[index])
      ? null
      : { kind: "activate", index, code: cardName };
  };
  const specialStep = (cardName) => {
    const index = fromPrompt("special_summons", cardName);
    return index < 0 ? null : { kind: "special", index, code: cardName };
  };
  const flipStep = (card) => {
    const index = flip(card);
    return index < 0 ? null : { kind: "flip", index, code: name(card) };
  };
  // The step that gets `n` face-up on the field, or null. A set copy is flipped; otherwise it needs the Normal Summon.
  const reveal = (cardName) => {
    const down = set(cardName);
    return down ? flipStep(down) : summonStep(cardName);
  };
  const setStep = (cardName) => {
    const index = fromPrompt("monster_sets", cardName);
    return index < 0 ? null : { kind: "set", index, code: cardName };
  };
  // True when this turn's Normal Summon (or Set) is still available.
  const normalLeft = () =>
    list("summons").length > 0 ||
    list("monster_sets").length > 0 ||
    e.normalSummonTurn?.[p] !== e.turn;
  // flag Dec 15 (42ea83ed): a face-up Necrovalley negates every effect that moves a card out of the Graveyard, so a line that
  // opens with Premature Burial, Monster Reborn or Call of the Haunted (or splits Valkyrion back from the GY) only pays for nothing.
  const graveLocked = () =>
    [...back, ...theirBack].some(
      (c) => face(c) && !c.is_disabled && name(c) === "Necrovalley",
    );
  // A monster that can be Normal Summoned (not Fusion/Ritual-type bits 0xc0, and the text does not forbid it).
  const normalSummonable = (c) =>
    monster(c) &&
    !(data(c).type & 0xc0) &&
    !/cannot be Normal Summoned/i.test(e.cards.get(c.code)?.desc || "");
  // Tributes a Normal Summon needs: Level 5-6 one, 7+ two, the three Egyptian Gods three.
  const tributes = (card) => {
    const level = lvl(card);
    return /^(?:Slifer the Sky Dragon|Obelisk the Tormentor|The Winged Dragon of Ra)$/.test(
      name(card),
    )
      ? 3
      : level > 6
        ? 2
        : level > 4
          ? 1
          : 0;
  };
  // Our monsters from the weakest to the strongest, the first to be paid as Tributes.
  const cheapest = () =>
    [...own].sort((a, b) => Math.max(0, atk(a)) - Math.max(0, atk(b)));

  // Kaibaman Tributes itself for Blue-Eyes White Dragon from the hand: a 3000 ATK line for the Normal Summon.
  function kaibamanLine() {
    const dragon = hand.find((c) => name(c) === "Blue-Eyes White Dragon");
    if (!dragon) return [];
    const start = up("Kaibaman") ? useStep("Kaibaman") : reveal("Kaibaman");
    return start
      ? [
          {
            id: "kaibaman",
            start,
            payoff: [dragon],
            normal: start.kind === "summon",
            lost: up("Kaibaman") ? [up("Kaibaman")] : [],
          },
        ]
      : [];
  }
  // The Creator Incarnate Tributes itself for The Creator from the hand, the same play as Kaibaman (Creator of Chaos deck
  // review, 2026-12-08): a 2300 ATK line for the Normal Summon, not a 1600 one.
  function creatorIncarnateLine() {
    const creator = hand.find((c) => name(c) === "The Creator");
    if (!creator) return [];
    const start = up("The Creator Incarnate")
      ? useStep("The Creator Incarnate")
      : reveal("The Creator Incarnate");
    return start
      ? [
          {
            id: "creator-incarnate",
            start,
            payoff: [creator],
            normal: start.kind === "summon",
            lost: up("The Creator Incarnate")
              ? [up("The Creator Incarnate")]
              : [],
          },
        ]
      : [];
  }
  // A face-up Ancient Lamp Special Summons La Jinn from the hand, as often as the zones allow (no once per turn), and
  // keeps the Normal Summon free. Only a Lamp already face-up (its redirect flips it): Normal Summoning or flipping it for
  // this gave up its Set redirect and left a 900 ATK Lamp in Attack Position, 25 vs 28 wins of 100 (Lamp deck A/B, 2026-11-22).
  function ancientLampLine() {
    if (e.cpuReviewRules?.lamp === false) return [];
    const lamp = up("Ancient Lamp"),
      jinns = hand.filter(
        (c) =>
          name(c) === "La Jinn the Mystical Genie of the Lamp" && specialOk(c),
      );
    if (!lamp || !jinns.length || free < 1) return [];
    const start = useStep("Ancient Lamp");
    if (!start) return [];
    return [
      {
        id: "ancient-lamp",
        start,
        payoff: jinns.slice(0, free),
        normal: false,
        lost: [],
      },
    ];
  }
  // Gradius lines (Nazz's Vagabond deck, Discord 2026-11-29; user: "teach it combos with gradius so it summons it sometimes").
  // Gradius' Option comes from the hand for free beside a face-up Gradius and copies its ATK/DEF: with Gradius face-up, bring
  // the Options. Otherwise flip a Set Gradius or Normal Summon one (face-up Attack Position) when the hand and back row make it
  // count, judged by the board it ends on:
  // - attack: Gradius's projected ATK (7 Completed and Cyclon Laser in hand are already in it), +500 from a face-up Heavy Mech
  //   Support Platform on the field that equips to it, +500 from a Set Rare Metalmorph;
  // - it wins: that ATK beats their strongest face-up monster; it holds: no visible Attack Position monster of theirs beats it
  //   once a Set Covering Fire lends the ATK of another of ours (an Option counts); Limiter Removal (hand or Set) doubles it for
  //   lethal. A Set Riryoku Field only answers targeting Spells, so it changes nothing here.
  // Gradius is still Set when no line works, or when a tribute-free summon in hand hits as hard as the whole line.
  function gradiusLine() {
    const options = hand.filter(
      (c) => name(c) === "Gradius' Option" && specialOk(c),
    );
    const gradius = up("Gradius");
    if (gradius) {
      if (!options.length) return [];
      const start = specialStep("Gradius' Option");
      return start && free > 0
        ? [
            {
              id: "gradius-option",
              start,
              payoff: options.slice(0, free),
              normal: false,
              lost: [],
              strikers: options
                .slice(0, free)
                .map(() => Math.max(0, atk(gradius))),
            },
          ]
        : [];
    }
    const down = set("Gradius"),
      body = down || hand.find((c) => name(c) === "Gradius");
    if (!body || (!down && free < 1)) return [];
    const optionCount = Math.min(down ? free : free - 1, options.length),
      setTrap = (t) =>
        back.some((b) => !face(b) && b.sequence < 5 && name(b) === t);
    const strength =
      power(body) +
      (own.some((x) => face(x) && name(x) === "Heavy Mech Support Platform")
        ? 500
        : 0) +
      (setTrap("Rare Metalmorph") ? 500 : 0);
    if (strength <= 0) return [];
    const lend = setTrap("Covering Fire")
      ? Math.max(
          0,
          ...own
            .filter((x) => face(x) && !same(x, body))
            .map((x) => Math.max(0, atk(x))),
          ...(optionCount ? [strength] : []),
        )
      : 0;
    const shown = enemy.filter(face),
      top = Math.max(
        0,
        ...shown.map((x) => (x.position & 1 ? atk(x) : (x.defense ?? 0))),
      );
    const wins = shown.length > 0 && strength > top,
      holds = !shown.some((x) => x.position & 1 && atk(x) > strength + lend);
    const strikers = Array(1 + optionCount).fill(strength),
      doubled =
        ((spellsOk && has(hand, "Limiter Removal")) ||
          setTrap("Limiter Removal")) &&
        planDamage(strikers.map((v) => v * 2)) >= e.lp[1 - p];
    if (!wins && !holds && !doubled) return [];
    if (
      !doubled &&
      list("summons").some(
        (c) =>
          tributes(c) === 0 &&
          name(c) !== "Gradius" &&
          power(c) >= strikers.reduce((a, b) => a + b, 0),
      )
    )
      return [];
    const start = reveal("Gradius");
    if (!start) return [];
    return [
      {
        id: optionCount ? "gradius-option" : "gradius",
        start,
        payoff: options.slice(0, optionCount),
        kept: down ? [] : [body],
        normal: start.kind === "summon",
        lost: [],
        strikers: doubled ? strikers.map((v) => v * 2) : strikers,
      },
    ];
  }
  // The Flute of Summoning Dragon: with Lord of D. out (or summoned first), Special Summon up to two Dragons (1200+ ATK).
  function fluteLine() {
    if (!spellsOk || !has(hand, "The Flute of Summoning Dragon")) return [];
    const lord = up("Lord of D."),
      room = lord ? free : free - 1,
      dragons = bestOf(
        hand.filter(
          (c) =>
            monster(c) &&
            race(c) === "Dragon" &&
            name(c) !== "Lord of D." &&
            specialOk(c) &&
            atk(c) >= 1200,
        ),
      ).slice(0, Math.min(2, room));
    if (!dragons.length) return [];
    const start = lord
      ? useStep("The Flute of Summoning Dragon")
      : reveal("Lord of D.");
    if (!start) return [];
    const body = lord
      ? []
      : hand.filter((c) => name(c) === "Lord of D.").slice(0, 1);
    return [
      {
        id: "flute",
        start,
        payoff: dragons,
        kept: body,
        normal: start.kind === "summon",
        lost: [],
      },
    ];
  }
  // Climb as far as the Level Up! copies in hand reach, using the names in each monster's own text.
  function levelUpLine() {
    const copies = hand.filter((c) => name(c) === "Level Up!").length;
    if (!spellsOk || !copies) return [];
    const lines = [],
      pool = [...hand, ...deck()];
    const next = (c) => {
      const text = e.cards.get(c.code)?.desc || "";
      return bestOf(
        pool.filter(
          (t) =>
            monster(t) &&
            / LV\d+$/.test(name(t)) &&
            lvl(t) > lvl(c) &&
            text.includes(`"${name(t)}"`),
        ),
      )[0];
    };
    for (const monster of [
      ...own.filter((y) => / LV\d+$/.test(name(y))),
      ...hand.filter((y) => / LV\d+$/.test(name(y))),
    ]) {
      let top = monster,
        steps = 0;
      for (; steps < copies; steps++) {
        const nextLevel = next(top);
        if (!nextLevel) break;
        top = nextLevel;
      }
      if (!steps || power(top) <= power(monster) + 300) continue;
      const onField = monster.location === L.MZONE,
        start = onField
          ? face(monster)
            ? useStep("Level Up!")
            : flipStep(monster)
          : summonStep(name(monster));
      if (start)
        lines.push({
          id: "level-up",
          start,
          payoff: [top],
          normal: start.kind === "summon",
          lost: onField ? [monster] : cheapest().slice(0, tributes(monster)),
        });
    }
    return lines;
  }
  // Elegant Egotist: needs a Harpie Lady on the field (either side); otherwise summon a Harpie first. Brings Harpie Lady Sisters
  // or another Harpie from the hand or Deck.
  function egotistLine() {
    if (!spellsOk || !has(hand, "Elegant Egotist") || free < 1) return [];
    const target = bestOf(
      hand
        .concat(deck())
        .filter(
          (c) => name(c) === "Harpie Lady Sisters" || HARPIES.has(name(c)),
        ),
    )[0];
    if (!target) return [];
    // The opponent's face-up Harpie Lady also opens it ("If 'Harpie Lady' is on the field").
    const harpie = [...own, ...enemy].some(
      (c) => face(c) && HARPIES.has(name(c)),
    );
    if (harpie) {
      const start = useStep("Elegant Egotist");
      return start
        ? [{ id: "egotist", start, payoff: [target], normal: false, lost: [] }]
        : [];
    }
    for (const harpieName of HARPIES) {
      const start = reveal(harpieName);
      if (start)
        return [
          {
            id: "egotist",
            start,
            payoff: [target],
            kept: hand.filter((c) => name(c) === harpieName).slice(0, 1),
            normal: start.kind === "summon",
            lost: [],
          },
        ];
    }
    return [];
  }
  const KNIGHTS = ["Queen's Knight", "King's Knight", "Jack's Knight"];
  // Queen's, King's and Jack's Knight: with a Queen up and King in hand, summoning the King lets Jack come from the Deck
  // (or Arcana Knight Joker with Polymerization). Sets up the Queen first when needed.
  function arcanaLine() {
    const queen = up(KNIGHTS[0]),
      king = hand.find((c) => name(c) === KNIGHTS[1]),
      jack = deck().find((c) => name(c) === KNIGHTS[2]);
    const joker = extra().find((c) => name(c) === "Arcana Knight Joker"),
      poly = has(hand, "Polymerization") && spellsOk;
    if (!king || !jack || (free < 2 && !queen)) return [];
    const inHand = hand.find((c) => name(c) === KNIGHTS[0]);
    // Both in hand: Queen goes first. A Set Queen is flipped next turn, just before King's Normal Summon.
    if (inHand && !set(KNIGHTS[0])) {
      const start = enemy.some(
        (t) => face(t) && t.position & 1 && atk(t) > atk(inHand),
      )
        ? setStep(KNIGHTS[0])
        : summonStep(KNIGHTS[0]);
      return start
        ? [{ id: "arcana-setup", start, payoff: [], normal: true, lost: [] }]
        : [];
    }
    const finish = joker && poly ? [joker] : [jack];
    if (queen) {
      const start = summonStep(KNIGHTS[1]);
      return start
        ? [
            {
              id: "arcana",
              start,
              payoff: finish,
              kept: joker && poly ? [] : [king, queen],
              normal: true,
              lost: joker && poly ? [queen] : [],
            },
          ]
        : [];
    }
    const down = set(KNIGHTS[0]);
    if (down && normalLeft()) {
      const start = flipStep(down);
      return start
        ? [
            {
              id: "arcana",
              start,
              payoff: finish,
              kept: joker && poly ? [] : [king, down],
              normal: false,
              lost: [],
            },
          ]
        : [];
    }
    return [];
  }
  // Contact fusions: one missing piece may come from the hand with this turn's Normal Summon.
  function contactLine() {
    const lines = [];
    for (const fusion of extra()) {
      const names = contactMaterials(fusion);
      if (!names.length) continue;
      const onField = names.map((n) =>
          own.find((c) => face(c) && name(c) === n),
        ),
        missing = names.filter((n, i) => !onField[i]);
      if (missing.length > 1 || !contactUseful(fusion, missing)) continue;
      const start = missing.length
        ? summonStep(missing[0])
        : specialStep(name(fusion));
      if (start)
        lines.push({
          id: "contact",
          start,
          payoff: [fusion],
          normal: start.kind === "summon",
          lost: onField.filter(Boolean),
        });
    }
    return lines;
  }
  // Gatling Hex deck review, 2026-11-30 (Araw's deck): The Dark - Hex-Sealed Fusion fuses with its own effect, face-up only,
  // from the field (deck_policy hexScore judges the Fusion). It was Set 33 times in 50 duels, where it cannot fuse: beside
  // its partner, Normal Summon it face-up or flip a Set one. Not while a partner Blowback Dragon still has its coins to fire.
  // cpu-decks forum review 2026-12-14 (misc group, Big Koala): each Hex-Sealed Fusion for its own Attribute (The Earth beside
  // Big Koala or Des Kangaroo makes Master of Oz).
  function hexLine() {
    return [
      ["The Dark - Hex-Sealed Fusion", "DARK"],
      ["The Earth - Hex-Sealed Fusion", "EARTH"],
      ["The Light - Hex-Sealed Fusion", "LIGHT"],
    ].flatMap(([n, a]) => hexLineFor(n, a));
  }
  function hexLineFor(HEX, attr) {
    if (!x.hexPlans || !x.hexScore) return [];
    // Soul deck review, 2026-12-08 (Xaddgx: "Normal Summon fusion material face-up instead of setting"): beside a
    // face-up Hex, the missing material from the hand is Normal Summoned face-up (Invader from Another Dimension was Set 37
    // times), and Hex fuses next.
    const hexUp = up(HEX);
    if (hexUp) {
      if (free < 1) return [];
      const pool = [
        ...own,
        ...hand.filter((c) => normalSummonable(c) && !tributes(c)),
      ].filter((c) => monster(c) && name(c) !== HEX);
      const plan = x
        .hexPlans(pool, attr)
        .filter(
          (pl) => pl.used.filter((c) => c.location === L.HAND).length === 1,
        )
        .map((pl) => ({ ...pl, score: x.hexScore(pl, hexUp) }))
        .filter((pl) => pl.score > 0)
        .sort((a, b) => b.score - a.score)[0];
      const start =
        plan && summonStep(name(plan.used.find((c) => c.location === L.HAND)));
      return start
        ? [
            {
              id: "hex",
              start,
              payoff: [plan.fusion],
              normal: true,
              lost: [hexUp, ...plan.used.filter((c) => c.location === L.MZONE)],
              bonus: Math.round(plan.score),
            },
          ]
        : [];
    }
    const down = set(HEX),
      body = down || hand.find((c) => name(c) === HEX);
    if (!body || (!down && free < 1)) return [];
    const fake = { ...body, controller: p, location: L.MZONE, position: 1 };
    const plan = x
      .hexPlans(undefined, attr)
      .map((pl) => ({ ...pl, score: x.hexScore(pl, fake) }))
      .filter((pl) => pl.score > 0)
      .sort((a, b) => b.score - a.score)[0];
    const start = plan && reveal(HEX);
    return start
      ? [
          {
            id: "hex",
            start,
            payoff: [plan.fusion],
            normal: start.kind === "summon",
            lost: plan.used,
            bonus: Math.round(plan.score),
          },
        ]
      : [];
  }
  // Free bodies pay for a Tribute Summon: Gilasaurus from hand, and a face-up Rescue Cat's two Beasts.
  function fodderLine() {
    const lines = [];
    if (!normalLeft()) return lines;
    const gilasaurus = specialStep("Gilasaurus"),
      cat = up("Rescue Cat"),
      catStep = cat && useStep("Rescue Cat");
    const catBodies =
      catStep &&
      deck().filter((c) => monster(c) && race(c) === "Beast" && lvl(c) <= 3)
        .length >= 2
        ? 1
        : 0;
    const gilaBody = gilasaurus
      ? Math.min(free, hand.filter((c) => name(c) === "Gilasaurus").length)
      : 0;
    // Gilasaurus lets them revive anything: only spend it into a Graveyard with nothing worth reviving.
    const revive = Math.max(
      0,
      ...q(1 - p, L.GRAVE)
        .filter(monster)
        .map(atk),
    );
    for (const card of hand) {
      const need = tributes(card);
      if (!need || !normalSummonable(card)) continue;
      if (need <= own.length) {
        // The bodies are out: Tribute them now, unless better ones would be paid.
        const paid = cheapest().slice(0, need),
          start = summonStep(name(card));
        if (
          start &&
          paid.every(
            (y) =>
              name(y) === "Gilasaurus" || (race(y) === "Beast" && lvl(y) <= 3),
          )
        )
          lines.push({
            id: "fodder",
            start,
            payoff: [card],
            normal: true,
            tribute: true,
            lost: paid,
          });
        continue;
      }
      if (
        need > own.length + gilaBody + catBodies ||
        (gilaBody && !catBodies && revive >= power(card) - 500)
      )
        continue;
      const paid = cheapest()
        .filter((y) => !same(y, cat))
        .slice(0, Math.max(0, need - gilaBody - catBodies * 2));
      lines.push({
        id: "fodder",
        start: catBodies ? catStep : gilasaurus,
        payoff: [card],
        normal: true,
        tribute: true,
        lost: paid,
      });
    }
    return lines;
  }
  // Monsters that already fought for their ATK are spent when a Fusion is the only way past their wall.
  function fusionLine() {
    const start = spellsOk && useStep("Polymerization");
    if (!start) return [];
    const wall = Math.max(
        0,
        ...enemy.filter((t) => face(t) && t.position & 1).map(atk),
      ),
      strongest = Math.max(
        0,
        ...own.filter((c) => face(c) && c.position & 1).map(atk),
      );
    if (!wall || strongest > wall) return [];
    const lines = [];
    for (const fusion of extra()) {
      const plan = fusionPlan(fusion);
      if (plan && plan.score < 0 && power(fusion) > wall)
        lines.push({
          id: "fusion",
          start,
          payoff: [fusion],
          normal: false,
          lost: plan.used.filter((c) => c.location === L.MZONE),
        });
    }
    return lines;
  }
  // Magical Dimension needs a Spellcaster out first; the small one is paid for the big one in hand.
  function dimensionLine() {
    if (
      !spellsOk ||
      ![...hand, ...back].some((c) => name(c) === "Magical Dimension")
    )
      return [];
    if (own.some((c) => face(c) && race(c) === "Spellcaster")) return [];
    const casters = bestOf(
      hand.filter(
        (c) => monster(c) && race(c) === "Spellcaster" && specialOk(c),
      ),
    );
    if (casters.length < 2) return [];
    // flag Dec 20 (0abc407f, 73ea5452): only for a payoff we could not Normal Summon anyway, or a monster of theirs to destroy.
    // Silent Magician LV4 was Tributed for Skilled Dark Magician (Level 4) with nothing to destroy.
    if (!tributes(casters[0]) && !enemy.length) return [];
    const small = [...casters]
      .reverse()
      .find((c) => tributes(c) === 0 && power(casters[0]) >= power(c) + 500);
    if (!small) return [];
    const start = summonStep(name(small));
    return start
      ? [
          {
            id: "dimension",
            start,
            payoff: [casters[0]],
            normal: true,
            lost: [],
            bonus: Math.max(0, ...enemy.map(targetValue)),
          },
        ]
      : [];
  }
  // Burst Stream stops Blue-Eyes attacking, so it is for boards the attacks could not clear anyway.
  function burstLine() {
    const start =
      spellsOk &&
      up("Blue-Eyes White Dragon") &&
      useStep("Burst Stream of Destruction");
    if (!start) return [];
    const attackers = own.filter(
      (c) => face(c) && c.position & 1 && !(c.attack_count > 0),
    ).length;
    return enemy.length > Math.max(1, attackers)
      ? [
          {
            id: "burst",
            start,
            payoff: [],
            normal: false,
            lost: [],
            bonus: enemy.reduce((sum, c) => sum + targetValue(c), 0),
          },
        ]
      : [];
  }
  // Boar Soldier destroys itself when Normal Summoned, which turns on Last Will: Special Summon Second Goblin from the Deck
  // and equip it to a face-up Giant Orc, so the Orc goes back to Attack after each attack (Kyky's Sergei Ivanoff deck,
  // Discord 2026-11-28: the CPU only ever Set Boar Soldier). Only when nothing has gone to our GY this turn yet.
  // Not an Orc held by Spellbinding Circle and the like: Second Goblin was equipped to one and lost with it (2026-11-29).
  // Under a face-up Skill Drain there is none: Second Goblin's equip (an effect from the field) is negated, and the Orc no
  // longer goes to Defense anyway (Sergei T3 deck review, 2026-11-30).
  const bareOrc = () =>
    ![...back, ...theirBack].some(
      (c) =>
        face(c) &&
        !c.is_disabled &&
        !((c.status || 0) & 1) &&
        name(c) === "Skill Drain",
    ) &&
    own.find(
      (c) =>
        face(c) &&
        name(c) === "Giant Orc" &&
        !e.attackLocks?.has(`${c.controller ?? p}:${c.sequence}`) &&
        !back.some(
          (t) =>
            name(t) === "Second Goblin" && same(t.equipCard || t.equip_card, c),
        ),
    );
  function boarWillLine() {
    if (
      !spellsOk ||
      !has(hand, "Last Will") ||
      free < 1 ||
      e.fieldToGraveTurn?.[p] === e.turn
    )
      return [];
    const start = summonStep("Boar Soldier");
    if (!start) return [];
    return bareOrc() && deck().some((c) => name(c) === "Second Goblin")
      ? [
          {
            id: "boar-will",
            start,
            payoff: [],
            normal: true,
            lost: [],
            bonus: 1500,
          },
        ]
      : [];
  }
  // Second Goblin itself goes face-up (summoned, or a Set one flipped) to equip a bare Giant Orc: the deck's win condition.
  // It was Set beside the Orc, or Jirai Gumo / Tiger Axe were summoned instead (same deck, sim review 2026-11-28).
  function goblinEquipLine() {
    if (!bareOrc()) return [];
    const start = reveal("Second Goblin");
    return start
      ? [
          {
            id: "goblin-equip",
            start,
            payoff: [],
            normal: start.kind === "summon",
            lost: [],
            bonus: 1200,
          },
        ]
      : [];
  }
  // Summoner Monk (Xaddgx's Sergei Ivanoff list, Discord 2026-12-07; deck review 2026-12-08). Normal Summoned or flipped, it
  // turns itself to Defense Position, then discards a Spell to Special Summon a Level 4 monster from the Deck (that monster
  // cannot attack this turn). It was Set in 28 of 36 plays and its effect never used. Two bodies for a dead Spell: summon
  // (or flip) it while a Spell in hand is a cheap discard (smart_policy monkSpellLoss) and no other Normal Summon attacks
  // profitably this turn. Never under a face-up Skill Drain: both effects are negated and an 800 ATK Monk stays in Attack
  // Position (Xaddgx: teach the AI not to attempt Summoner Monk while Skill Drain is active).
  function monkLine() {
    if (
      !x.monkSpellLoss ||
      free < 2 ||
      up("Summoner Monk") ||
      e.cpuReviewRules?.sergeiMonk?.[p] === false
    )
      return [];
    if (
      [...back, ...theirBack].some(
        (c) =>
          face(c) &&
          name(c) === "Skill Drain" &&
          !c.is_disabled &&
          !((c.status || 0) & 1),
      )
    )
      return [];
    const spells = hand.filter((c) => data(c).type & 2);
    if (
      !spells.length ||
      Math.min(...spells.map((c) => x.monkSpellLoss(c))) > 1600
    )
      return [];
    const payoff = bestOf(
      deck().filter(
        (c) => monster(c) && lvl(c) === 4 && specialOk(c) !== false,
      ),
    )[0];
    if (!payoff) return [];
    const start = reveal("Summoner Monk");
    if (!start) return [];
    if (start.kind === "summon") {
      const battle =
        e.phase === 4 &&
        prompt?.to_bp !== false &&
        !(e.turn <= 1 || (e.aiModifiers?.firstPlayer === 1 && e.turn === 2));
      if (
        battle &&
        list("summons").some(
          (c) =>
            name(c) !== "Summoner Monk" &&
            tributes(c) === 0 &&
            power(c) > 0 &&
            (!enemy.length ||
              enemy.some((t) => face(t) && power(c) > guard(t))),
        )
      )
        return [];
    }
    return [
      {
        id: "summoner-monk",
        start,
        payoff: [payoff],
        strikers: [],
        normal: start.kind === "summon",
        lost: [],
        bonus: Math.round(power(payoff) / 2),
      },
    ];
  }
  // Rescue Cat OTK (Araw's "Rescue Rabbits OTK" deck, Discord 2026-11-30; Rescue Cat OTK deck review, 2026-11-30). Rescue Cat
  // sends itself to the GY to Special Summon 2 Level 3 or lower Beasts from the Deck (destroyed in the End Phase). That turns
  // on Last Will, which Special Summons a second Rescue Cat from the Deck for two more: 3 Milus Radiant (+500 ATK to every
  // EARTH monster) and a Gyaku-Gire Panda hit for 7700. The CPU used one Cat at a time and Last Will took Giant Rat (30 of 30).
  // Cats in the order they are used: one on the field (a Set one is flipped), Last Will once a monster of ours went to the GY
  // this turn, then one Normal Summoned from the hand. Two activations at most: each needs a zone besides its own (Lua ft+1>1).
  // Judged by the board it ends on (the Milus auras on each other and on our EARTH attackers already out, Panda's 500 per
  // monster of theirs), Main Phase 1 only. Played when lethal (a Set Ceasefire's 500 per Effect Monster counts), with Giant
  // Trunade or Heavy Storm first when their Set cards could stop it and it stays lethal without our own; or with both Cats
  // ready on an empty field of theirs when it is near lethal (rescueCatBoard). Otherwise the Cat's own rules decide.
  const EARTH = 0x1,
    WIND = 0x8;
  const catName = (c) => name(c) === "Rescue Cat",
    catPool = () =>
      deck().filter(
        (c) => monster(c) && race(c) === "Beast" && lvl(c) <= 3 && specialOk(c),
      );
  // The board `acts` Cat activations leave (2 Beasts each), `field` being the Cat already out: the damage it deals, a Set
  // Ceasefire's burn, and whether that is lethal, or near it on an empty field of theirs: 1000 LP or less left, or 6000 damage
  // (2 Milus Radiant and 2 Pandas, 6200, were held on an empty field at 8000 and both Last Wills went on other picks).
  function rescueCatBoard(acts, field) {
    const pool = catPool(),
      milus = pool.filter((c) => name(c) === "Milus Radiant"),
      rest = bestOf(pool.filter((c) => name(c) !== "Milus Radiant")),
      picks = 2 * acts;
    const lift = (c, k) =>
      k *
      ((data(c).attribute & EARTH ? 500 : 0) -
        (data(c).attribute & WIND ? 400 : 0));
    // Without the Equip Spells in hand: each forecast counted United We Stand on every Beast (a 6200 board read as lethal).
    const bare = (c) =>
      Math.max(0, projectedAttack(asSummoned(c), { equips: false }));
    // Our attackers already out (the first Cat's Beasts) are lifted too, so they count in the choice: 2 Pandas tied 2 Milus
    // Radiant on the picks alone and the line missed the 2000 the Milus gave the Milus and Panda already out (sim game 06).
    // Theirs are lifted as well, so their face-up EARTH monsters in Attack Position cut ours (only ATK rises: a Giant Soldier
    // of Stone in Defense Position keeps its 2000).
    const out = own.filter(
      (c) =>
        !catName(c) &&
        face(c) &&
        c.position & 1 &&
        !c.attack_disabled &&
        !(c.attack_count > 0),
    );
    let best = null;
    for (
      let milusCount = 0;
      milusCount <= Math.min(picks, milus.length);
      milusCount++
    ) {
      if (rest.length < picks - milusCount) continue;
      const board = [
          ...milus.slice(0, milusCount),
          ...rest.slice(0, picks - milusCount),
        ],
        values = board.map((c) =>
          Math.max(
            0,
            bare(c) +
              lift(c, milusCount - (name(c) === "Milus Radiant" ? 1 : 0)),
          ),
        );
      const total =
        values.reduce((a, b) => a + b, 0) +
        out.reduce((a, c) => a + lift(c, milusCount), 0);
      if (!best || total > best.total)
        best = { board, values, total, k: milusCount };
    }
    if (!best) return null;
    const ready = out.filter((c) => lift(c, best.k) !== 0);
    const cut =
      best.k &&
      enemy.some((t) => face(t) && t.position & 1 && data(t).attribute & EARTH)
        ? 500 * best.k
        : 0;
    // One Equip Spell from the hand goes on one Beast: its forecast bonus is added once, to the strongest.
    const equip = Math.max(0, ...best.board.map((c) => power(c) - bare(c)));
    const spent = [...(field ? [field] : []), ...ready],
      strikers = [
        ...best.values,
        ...ready.map((c) => Math.max(0, atk(c) + lift(c, best.k))),
      ]
        .map((v) => Math.max(0, v - cut))
        .sort((a, b) => b - a)
        .map((v, i) => (i ? v : v + equip));
    const dmg = planDamage(strikers, [], spent);
    const effect = (c) => !!(data(c).type & 0x20),
      ceasefire = back.some(
        (c) =>
          !face(c) &&
          c.sequence < 5 &&
          name(c) === "Ceasefire" &&
          !(c.status & 0x10),
      );
    const raw = ceasefire
      ? 500 *
        [
          ...own.filter((c) => !(field && same(c, field)) && effect(c)),
          ...best.board.filter(effect),
          ...enemy.filter((c) => face(c) && effect(c)),
        ].length
      : 0;
    const burn = x.burnDamage ? x.burnDamage(raw) : raw,
      lp = e.lp[1 - p];
    return {
      board: best.board,
      strikers,
      spent,
      dmg,
      burn,
      lethal: dmg >= lp || dmg + burn >= lp,
      near: !enemy.length && dmg + burn >= Math.min(lp - 1000, 6000),
    };
  }
  function rescueCatLine() {
    // flag Dec 7 (6a8207910d): the duel's opening turn has no Battle Phase even when it is turn 2 (the CPU starts, as smart_policy
    // openingTurn reads it): the two Beasts were summoned for an attack that could not happen and destroyed at the End Phase.
    if (
      e.phase !== 4 ||
      e.turn <= 1 ||
      (e.aiModifiers?.firstPlayer === 1 && e.turn === 2) ||
      prompt?.to_bp === false
    )
      return [];
    const pool = catPool();
    if (pool.length < 2) return [];
    const field = own.find(
      (c) =>
        catName(c) &&
        !c.is_disabled &&
        (face(c) ? useStep("Rescue Cat") : flip(c) >= 0),
    );
    const will =
      spellsOk &&
      has(hand, "Last Will") &&
      back.filter((c) => c.sequence < 5).length <
        (e.aiModifiers?.spellTrapZones ?? 5) &&
      deck().some(catName)
        ? useStep("Last Will")
        : null;
    const fromHand = summonStep("Rescue Cat"),
      sent = e.fieldToGraveTurn?.[p] === e.turn;
    let fieldCount = own.length,
      acts = 0;
    const used = [];
    for (const source of [
      field && "field",
      will && sent && "will",
      fromHand && "hand",
      will && !sent && "will",
    ].filter(Boolean)) {
      if (acts >= 2 || pool.length < 2 * (acts + 1)) break;
      if (source === "will" && !sent && !acts) continue;
      if (source !== "field") {
        if (fieldCount >= 5) break;
        fieldCount++;
      }
      if (fieldCount > 4) break;
      acts++;
      fieldCount++;
      used.push(source);
    }
    const plan = acts && rescueCatBoard(acts, field);
    if (!plan) return [];
    const lp = e.lp[1 - p],
      hidden = theirBack.filter((c) => !face(c) && c.sequence < 5).length;
    // Not with our face-up Snatch Steal, Premature Burial or Call of the Haunted out: their monster would leave with them.
    const lent = back.some(
      (c) =>
        face(c) &&
        ["Snatch Steal", "Premature Burial", "Call of the Haunted"].includes(
          name(c),
        ),
    );
    const clear =
      plan.dmg >= lp &&
      hidden &&
      spellsOk &&
      !lent &&
      (useStep("Giant Trunade") || useStep("Heavy Storm"));
    if (!plan.lethal && !(acts === 2 && plan.near)) return [];
    // Two or more Set cards of theirs and nothing to clear them now: wait while Giant Trunade or Heavy Storm is still in the
    // Deck (Waboku and Sakuretsu Armor stopped an 8000 board, sim 2026-11-30).
    if (
      !clear &&
      hidden >= 2 &&
      deck().some((c) => ["Giant Trunade", "Heavy Storm"].includes(name(c)))
    )
      return [];
    const first = used[0],
      start =
        clear ||
        (first === "field"
          ? face(field)
            ? useStep("Rescue Cat")
            : flipStep(field)
          : first === "will"
            ? will
            : fromHand);
    return start
      ? [
          {
            id: "rescue-cat",
            start,
            payoff: plan.board,
            normal: start.kind === "summon",
            lost: plan.spent,
            strikers: plan.strikers,
            lethal: plan.lethal,
            burn: plan.lethal ? 0 : plan.burn,
          },
        ]
      : [];
  }
  // Last Will's pick: a Rescue Cat from the Deck when that Cat's two Beasts finish them, or nearly on an empty field of theirs
  // (Main Phase 1, a zone for it and one besides). Otherwise its other picks (it took Rescue Cat for a 2200
  // trade into two monsters and lost the board, sim 2026-11-30).
  function rescueCatFinish() {
    if (
      e.player !== p ||
      e.phase !== 4 ||
      e.turn <= 1 ||
      (e.aiModifiers?.firstPlayer === 1 && e.turn === 2) ||
      own.length > 3 ||
      catPool().length < 2
    )
      return false;
    const plan = rescueCatBoard(1, null);
    return !!plan && (plan.lethal || plan.near);
  }
  // Rescue Cat and Last Will both in hand with Milus Radiant in the Deck, and the line not lethal yet: keep the pair for the OTK
  // instead of one Cat's 2600 (it spent the Milus Radiant it needs on turn 2 or 3 in 9 of 50 duels, sim 2026-11-30).
  function rescueCatHold() {
    if (
      e.cpuReviewRules?.rescueHold?.[p] === false ||
      !effectsEnabled(p) ||
      !has(hand, "Rescue Cat") ||
      !has(hand, "Last Will")
    )
      return false;
    if (
      deck().filter((c) => name(c) === "Milus Radiant").length < 2 ||
      !deck().some(catName)
    )
      return false;
    return !rescueCatLine().length;
  }
  // Cats Chasing a Bird (Xaddgx, Discord 2026-12-08; Cats deck review, 2026-12-08): Rescue Cat sends itself to the GY for 2
  // Beasts, which turns on Last Will for Hand of Nephthys from the Deck (smart_policy targetScore); Hand Tributes itself and a
  // Beast (they die in the End Phase anyway) for Sacred Phoenix of Nephthys from the hand or Deck. Rescue Cat was Set 66 times
  // and used once in 50 duels. Main Phase only, with room for the Cat's 2 Beasts and Hand beside what we have; only the first
  // step is planned here, the next ones are the cards' own rules.
  const phoenixName = "Sacred Phoenix of Nephthys";
  function phoenixCatPlan() {
    if (
      e.cpuReviewRules?.phoenixCat?.[p] === false ||
      !effectsEnabled(p) ||
      !spellsOk ||
      e.player !== p ||
      !(e.phase === 4 || e.phase === 256) ||
      e.fieldToGraveTurn?.[p] === e.turn
    )
      return null;
    if (
      !has(hand, "Last Will") ||
      !deck().some((c) => name(c) === "Hand of Nephthys") ||
      catPool().length < 2
    )
      return null;
    const bird = [...hand, ...deck()].find(
      (c) => name(c) === phoenixName && specialOk(c),
    );
    if (!bird) return null;
    if (
      back.filter((c) => c.sequence < 5).length >=
      (e.aiModifiers?.spellTrapZones ?? 5)
    )
      return null;
    const field = own.find(
      (c) =>
        catName(c) &&
        !c.is_disabled &&
        (face(c) ? useStep("Rescue Cat") : flip(c) >= 0),
    );
    const start = field
      ? face(field)
        ? useStep("Rescue Cat")
        : flipStep(field)
      : summonStep("Rescue Cat");
    // Cat out, 2 Beasts in, then Hand of Nephthys: own + 2 zones (the Cat from the hand takes one first).
    if (!start || own.length + (field ? 0 : 1) + 2 > 5) return null;
    return { start, field, bird };
  }
  function phoenixCatLine() {
    const plan = phoenixCatPlan();
    return plan
      ? [
          {
            id: "phoenix-cat",
            start: plan.start,
            payoff: [plan.bird],
            normal: plan.start.kind === "summon",
            lost: plan.field ? [plan.field] : [],
          },
        ]
      : [];
  }
  const phoenixCatReady = () => !!phoenixCatPlan();
  // Legion the Fiend Jester allows an extra Tribute Summon of a Spellcaster and searches a Spellcaster Normal
  // Monster when it leaves the field: summon it face-up, then Tribute it. It was Set or skipped (deck trace, 2026-11-06).
  function legionLine() {
    const start = summonStep("Legion the Fiend Jester");
    if (!start) return [];
    const search = [...deck(), ...q(p, L.GRAVE)].some(
      (c) => monster(c) && data(c).type & 0x10 && race(c) === "Spellcaster",
    )
      ? 800
      : 0;
    return hand
      .filter(
        (c) =>
          normalSummonable(c) &&
          race(c) === "Spellcaster" &&
          tributes(c) >= 1 &&
          tributes(c) <= own.length + 1,
      )
      .map((c) => ({
        id: "legion",
        start,
        payoff: [c],
        normal: true,
        tribute: true,
        lost: cheapest().slice(0, tributes(c) - 1),
        bonus: search,
      }));
  }
  // A Spirit keeps its place on the field with Mirror of Yata.
  function mirrorLine() {
    if (!spellsOk || !has(hand, "Mirror of Yata")) return [];
    const spirit = bestOf(
        hand.filter(
          (c) =>
            monster(c) &&
            data(c).type & 0x200 &&
            tributes(c) === 0 &&
            power(c) >= 1400,
        ),
      )[0],
      start = spirit && summonStep(name(spirit));
    return start
      ? [
          {
            id: "mirror",
            start,
            payoff: [spirit],
            normal: true,
            sameAsSummon: true,
            lost: [],
          },
        ]
      : [];
  }
  // Each Gadget searches the next one, a free card that a Set throws away.
  function gadgetLine() {
    const nextOf = {
      "Green Gadget": "Red Gadget",
      "Red Gadget": "Yellow Gadget",
      "Yellow Gadget": "Green Gadget",
    };
    for (const card of hand) {
      const wanted = nextOf[name(card)],
        start = wanted && summonStep(name(card));
      if (
        start &&
        deck().some((y) => name(y) === wanted) &&
        !list("summons").some(
          (y) => tributes(y) === 0 && power(y) > power(card) + 300,
        )
      )
        return [
          {
            id: "gadget",
            start,
            payoff: [],
            kept: [card],
            normal: true,
            lost: [],
          },
        ];
    }
    return [];
  }
  // Valkyrion splits back into its three Magnets when that is the attack that wins.
  function valkyrionLine() {
    const body = up("Valkyrion the Magna Warrior"),
      start = body && useStep("Valkyrion the Magna Warrior");
    if (!start || free < 2 || graveLocked()) return [];
    const parts = [
      "Alpha The Magnet Warrior",
      "Beta The Magnet Warrior",
      "Gamma the Magnet Warrior",
    ].map((n) => q(p, L.GRAVE).find((c) => name(c) === n));
    return parts.every(Boolean)
      ? [
          {
            id: "valkyrion",
            start,
            payoff: parts,
            normal: false,
            lost: [body],
            onlyLethal: true,
          },
        ]
      : [];
  }
  // The Agent of Judgment - Saturn with The Sanctuary in the Sky face-up: counts the LP difference as burn (only if lethal).
  function saturnLine() {
    const start =
      [...back].some(
        (c) => face(c) && name(c) === "The Sanctuary in the Sky",
      ) && useStep("The Agent of Judgment - Saturn");
    return start
      ? [
          {
            id: "saturn",
            start,
            payoff: [],
            normal: false,
            lost: [],
            burn: Math.max(0, e.lp[p] - e.lp[1 - p]),
            onlyLethal: true,
          },
        ]
      : [];
  }
  // Wave-Motion Cannon: 1000 per Standby Phase of ours since it was activated (the core's turn counter), sent the first
  // time that is lethal. Its 180 activation score lost to any non-lethal line, which duel.js plays before activations
  // (replay e680709eeb72@108: 2000 charged against 1000 LP, the CPU Special Summoned Lava Golem instead; survey 2026-11-25).
  function waveMotionLine() {
    if (!spellsOk) return [];
    const lines = [];
    list("activates").forEach((card, index) => {
      if (
        name(card) !== "Wave-Motion Cannon" ||
        card.location !== L.SZONE ||
        lethalCost(card)
      )
        return;
      const live = back.find((y) => same(y, card));
      if (!live || !face(live) || live.is_disabled) return;
      const raw =
        1000 *
        (e.cardTurnCounts?.get(
          `${live.controller ?? p}:${live.location}:${live.sequence}`,
        ) || 0);
      const burn = x.burnDamage ? x.burnDamage(raw) : raw;
      if (raw > 0 && burn >= e.lp[1 - p])
        lines.push({
          id: "wave-motion",
          start: { kind: "activate", index, code: name(card) },
          payoff: [],
          normal: false,
          lost: [],
          burn,
          onlyLethal: true,
        });
    });
    return lines.slice(0, 1);
  }
  // Every monster can be fed to Cannon Soldier or Catapult Turtle. Null unless that finishes the duel.
  function burnPlan() {
    const cannon = up("Cannon Soldier"),
      turtle = up("Catapult Turtle"),
      body = turtle || cannon;
    // A Cannon Soldier still in hand is summoned to feed the field to it (replay f522ef880cec, 2026-11-10: four bodies
    // for 2000 against 1850 LP; the CPU summoned The Wicked Dreadroot instead).
    if (!body) {
      const step = free > 0 && summonStep("Cannon Soldier");
      return step && (own.length + 1) * 500 >= e.lp[1 - p]
        ? {
            body: hand.find((c) => name(c) === "Cannon Soldier"),
            total: (own.length + 1) * 500,
            step,
          }
        : null;
    }
    const total = turtle
      ? own.reduce((sum, c) => sum + Math.floor(Math.max(0, atk(c)) / 2), 0)
      : own.length * 500;
    return total >= e.lp[1 - p] ? { body, total } : null;
  }
  // A lethal burn plan (burnPlan) as a line: only offered when it wins the duel.
  function burnLine() {
    const plan = burnPlan(),
      start = plan && (plan.step || useStep(name(plan.body)));
    return start
      ? [
          {
            id: "burn",
            start,
            payoff: [],
            normal: false,
            lost: [],
            burn: plan.total,
            onlyLethal: true,
          },
        ]
      : [];
  }
  // With an empty field Call of the Mummy puts a Zombie out for free, leaving the Normal Summon for a second body.
  function mummyLine() {
    const start = spellsOk && !own.length && useStep("Call of the Mummy");
    if (!start) return [];
    const zombies = bestOf(
        hand.filter((c) => monster(c) && race(c) === "Zombie" && specialOk(c)),
      ),
      rest = bestOf(
        hand.filter(
          (c) => monster(c) && c.code !== zombies[0]?.code && tributes(c) <= 1,
        ),
      );
    return zombies.length && rest.length
      ? [
          {
            id: "mummy",
            start,
            payoff: [zombies[0]],
            kept: rest.slice(0, 1),
            normal: false,
            lost: [],
          },
        ]
      : [];
  }
  // A Legendary Ocean drops WATER monsters one Level, which can cancel a Tribute.
  function oceanLine() {
    const start =
      spellsOk &&
      !back.some((c) => c.sequence === 5) &&
      useStep("A Legendary Ocean");
    if (!start) return [];
    const lower = (c) => {
      const level = lvl(c) - 1;
      return level > 6 ? 2 : level > 4 ? 1 : 0;
    };
    const target = bestOf(
      hand.filter(
        (c) =>
          normalSummonable(c) &&
          data(c).attribute & WATER &&
          lower(c) < tributes(c) &&
          lower(c) <= own.length,
      ),
    )[0];
    return target && normalLeft()
      ? [{ id: "ocean", start, payoff: [target], normal: true, lost: [] }]
      : [];
  }
  // Soul Exchange pays a Tribute with their monster. It costs the Battle Phase, so nothing that can win a fight may be waiting.
  function soulExchangeLine() {
    // The prompt's summon entry has no live Level: judge the hand copy's (Daedalus deck review, 2026-11-30). A Level 7
    // WATER monster that A Legendary Ocean lowers to 6 looked like a two-Tribute summon paid by Soul Exchange, and its one
    // real Tribute was our only monster: Levia-Dragon - Daedalus Tributed for Daedalus, Dark Magician of Chaos for Daedalus.
    const live = (c) => hand.find((x) => same(x, c)) || c;
    // Soul deck review, 2026-12-08 (Xaddgx): Thunder Dragon's discard (2 more copies) goes before Soul Exchange.
    if (
      useStep("Thunder Dragon") &&
      deck().some((c) => name(c) === "Thunder Dragon")
    )
      return [];
    // Once Soul Exchange has resolved this turn, its Tribute is paid for: the summon it was for is justified by itself
    // (the useful-attacker check still saw their 1700 Neo beside a 1600 Thunder Dragon about to Tribute it away).
    // cpu-decks forum review 2026-12-14 (misc group, Big Koala, game 46 turn 5): Behemoth the King of All Animals offered with
    // one monster out is its own 1-Tribute summon (a 2000 ATK body), not a Soul Exchange Tribute: this line Tributed the Des
    // Kangaroo that Polymerization was about to fuse into Master of Oz. Monsters whose text lowers their own Tribute are left out.
    const selfLowered = (c) =>
      /Normal Summon(?:\/Set)? this card (?:with 1 Tribute|without Tributing)/i.test(
        e.cards.get(c.code)?.desc || "",
      );
    const paid = list("summons")
      .map((c, index) => ({ c, index }))
      .filter(
        ({ c }) =>
          tributes(live(c)) > own.length &&
          tributes(live(c)) <= own.length + 1 &&
          !(selfLowered(c) && !exchanged()) &&
          !(name(c) === "Zaborg the Thunder Monarch" && enemy.length <= 1),
      );
    // flag Dec 20 (5045c51b): not Zaborg when their only monster is the Soul Exchange Tribute: it destroyed itself.
    if (paid.length) {
      const { c, index } = bestOf(paid.map((x) => x.c)).map((y) =>
        paid.find((x) => x.c === y),
      )[0];
      return [
        {
          id: "soul-exchange",
          start: { kind: "summon", index, code: name(c) },
          payoff: [c],
          normal: true,
          tribute: true,
          lost: [],
          justified: !!exchanged(),
        },
      ];
    }
    // Only their monsters it can affect (Silent Magician LV8 is unaffected by Spells: both copies were wasted on it, 2026-11-21).
    const start = spellsOk && useStep("Soul Exchange"),
      takers = start
        ? enemy.filter((t) =>
            removalAffects(list("activates")[start.index], t, "Soul Exchange", {
              destroy: false,
              targeting: true,
            }),
          )
        : [];
    if (!start || !takers.length) return [];
    // The Battle Phase it costs is already gone after Soul Charge (to_bp false): nothing to weigh then (Xaddgx).
    const fights =
      prompt?.to_bp !== false &&
      own.some(
        (c) =>
          face(c) &&
          c.position & 1 &&
          (!enemy.length ||
            enemy.some(
              (t) =>
                !face(t) ||
                atk(c) >
                  (t.position & 1
                    ? atk(t)
                    : (t.defense ?? data(t).defense ?? 0)),
            )),
      );
    const lines = [];
    // Soul Exchange then Metamorphosis Tributes their face-up monster for our Fusion of its Level (Soul deck review,
    // 2026-12-08: "it'll only ever do Soul Exchange for Thunder Dragon"; 2 Metamorphosis in 647 offers). Removal plus a summon.
    const meta = soulMetaPick(takers);
    if (meta && (!fights || meta.gain > planDamage() + 1000))
      lines.push({
        id: "soul-meta",
        start,
        payoff: [meta.fusion],
        normal: false,
        lost: [],
        removed: [meta.taker],
        bonus: meta.bonus,
      });
    if (!normalLeft() || fights) return lines;
    const target = bestOf(
      hand.filter(
        (c) =>
          normalSummonable(c) &&
          tributes(c) > own.length &&
          tributes(c) <= own.length + 1,
      ),
    )[0];
    if (!target) return lines;
    // Their monster it Tributes leaves: the summon only has to beat what stays (game 00: Thunder Dragon was kept in hand
    // in front of a lone 1700 Neo the Magic Swordsman that Soul Exchange would have Tributed for it).
    const taker = soulExchangeTarget(takers),
      rest = enemy.filter((t) => !same(t, taker));
    const beats = !rest.some((t) =>
      face(t)
        ? (t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0)) >=
          power(target)
        : true,
    );
    lines.push({
      id: "soul-exchange",
      start,
      payoff: [target],
      normal: true,
      tribute: true,
      lost: [],
      removed: [taker],
      bonus: Math.max(...takers.map(targetValue)),
      justified: beats,
    });
    return lines;
  }
  // The monster Soul Exchange takes (smart targetScore asks the same): the most valuable, plus what Metamorphosis makes of it.
  function soulExchangeTarget(cands) {
    return (
      [...cands].sort(
        (a, b) =>
          targetValue(b) + soulMetaWorth(b) - targetValue(a) - soulMetaWorth(a),
      )[0] || null
    );
  }
  // What Metamorphosis in hand makes of their face-up monster under Soul Exchange: the best Fusion of its Level, or 0.
  function soulMetaWorth(theirMonster) {
    if (
      !spellsOk ||
      !has(hand, "Metamorphosis") ||
      !face(theirMonster) ||
      !(data(theirMonster).type & 1) ||
      data(theirMonster).type & TYPE_TOKEN
    )
      return 0;
    return Math.max(
      0,
      ...extra()
        .filter(
          (f) =>
            lvl(f) === lvl(theirMonster) &&
            specialOk(f) &&
            !(name(f) === "Thousand-Eyes Restrict" && terUp(null)),
        )
        .map(metaWorth),
    );
  }
  function soulMetaPick(takers) {
    let best = null;
    for (const taker of takers) {
      const worth = soulMetaWorth(taker);
      if (!worth) continue;
      const fusion = extra()
        .filter((f) => lvl(f) === lvl(taker) && specialOk(f))
        .sort((a, b) => metaWorth(b) - metaWorth(a))[0];
      const gain = worth + targetValue(taker);
      if (!best || gain > best.gain)
        best = {
          taker: taker,
          fusion,
          gain,
          bonus:
            targetValue(taker) +
            weaponUp(fusion) +
            (name(fusion) === "Thousand-Eyes Restrict"
              ? Math.max(0, ...enemy.filter(face).map(atk))
              : 0),
        };
    }
    return best;
  }
  // cpu-decks forum review 2026-12-14 (elements group, Zombie Apocalypse): Decayed Commander Normal Summoned (face-up)
  // Special Summons Zombie Tiger from the hand, two bodies for the Normal Summon. It was only ever Set (18 times in 50
  // duels), so the Tiger never came out that way.
  function decayedCommanderLine() {
    const tiger = hand.find((c) => name(c) === "Zombie Tiger" && specialOk(c)),
      start = summonStep("Decayed Commander");
    if (!tiger || !start || free < 2) return [];
    return [
      {
        id: "decayed-commander",
        start,
        payoff: [list("summons")[start.index], tiger],
        normal: true,
        lost: [],
      },
    ];
  }
  // cpu-decks forum review 2026-12-14 (elements group, Heishin T3): with nothing of ours on the field, Monster Gate has no
  // Tribute, so Hand of Nephthys (kept in hand for its own effect) and Monster Gate both sat there while their 1900
  // attacker hit an empty field (sim game 14). Normal Summon the cheapest monster and Monster Gate Tributes it for the
  // Deck's average Normal-Summonable monster (smart_policy's Monster Gate rule takes that second step).
  function monsterGateLine() {
    if (
      !spellsOk ||
      own.length ||
      !has(hand, "Monster Gate") ||
      deck().length < 10
    )
      return [];
    // Not while Mausoleum of the Emperor (ours in hand or either face-up one) can Normal Summon a Level 5+ of ours instead:
    // the line took the Normal Summon right after the Mausoleum was laid (sim game 02).
    if (
      [...hand, ...back, ...theirBack].some(
        (c) =>
          name(c) === "Mausoleum of the Emperor" &&
          (c.location === L.HAND || face(c)),
      ) &&
      hand.some((c) => normalSummonable(c) && lvl(c) >= 5)
    )
      return [];
    // Nor while a Spell in hand can put a monster on our field first (Hand of Nephthys was summoned before Reasoning,
    // sim game 16): Monster Gate then has its Tribute without spending the Normal Summon.
    if (
      hand.some((c) =>
        [
          "Reasoning",
          "Monster Reborn",
          "Premature Burial",
          "Enchanting Fitting Room",
        ].includes(name(c)),
      )
    )
      return [];
    const pool = deck().filter(
      (c) => normalSummonable(c) && !(data(c).type & 0x4000),
    );
    if (!pool.length) return [];
    const avg = pool.reduce((s, c) => s + Math.max(0, atk(c)), 0) / pool.length;
    const fodder = list("summons")
      .map((c, index) => ({ c, index }))
      .filter(({ c }) => tributes(c) === 0)
      .sort((a, b) => power(a.c) - power(b.c))[0];
    if (
      !fodder ||
      Math.max(600, power(fodder.c)) + 800 > avg ||
      Math.max(
        0,
        ...list("summons")
          .filter((c) => tributes(c) === 0)
          .map(power),
      ) >= avg
    )
      return [];
    return [
      {
        id: "monster-gate",
        start: { kind: "summon", index: fodder.index, code: name(fodder.c) },
        payoff: [],
        strikers: [Math.round(avg)],
        normal: true,
        lost: [fodder.c],
        justified: true,
      },
    ];
  }
  // Kaiser Sea Horse pays both Tributes of a LIGHT monster alone.
  function kaiserLine() {
    const kaiser = up("Kaiser Sea Horse");
    if (!kaiser) return [];
    return list("summons")
      .map((c, index) => ({ c, index }))
      .filter(({ c }) => tributes(c) === 2 && data(c).attribute & LIGHT)
      .map(({ c, index }) => ({
        id: "kaiser",
        start: { kind: "summon", index, code: name(c) },
        payoff: [c],
        normal: true,
        lost: [kaiser],
      }));
  }
  // Sonic Bird, Senju and Manju fetch the missing half of a Ritual: summon the searcher, then the Ritual Spell
  // brings out the monster beside it. Players win with this (Senju into Black Illusion Ritual, Relinquished taking
  // their monster) where the CPU Normal Summoned a bigger plain body (replay review 2026-11-10).
  const SEARCHERS = {
    "Sonic Bird": "spell",
    "Senju of the Thousand Hands": "monster",
    "Manju of the Ten Thousand Hands": "both",
  };
  function ritualSearchLine() {
    if (
      !spellsOk ||
      !matchesRitual ||
      back.filter((c) => c.sequence < 5).length >=
        (e.aiModifiers?.spellTrapZones ?? 5)
    )
      return [];
    const ritual = (c) => !!(data(c).type & 0x80),
      spell = (c) => ritual(c) && !!(data(c).type & 2),
      beast = (c) => ritual(c) && monster(c);
    const direct = Math.max(
      0,
      ...list("summons")
        .filter((c) => tributes(c) === 0 && !SEARCHERS[name(c)])
        .map(power),
    );
    const lines = [];
    for (const [searcherName, finds] of Object.entries(SEARCHERS)) {
      const searcher = hand.find((c) => name(c) === searcherName),
        start = searcher && summonStep(searcherName);
      if (!start) continue;
      const pairs = [];
      if (finds !== "monster")
        for (const s of deck().filter(spell))
          for (const m of hand.filter(beast))
            if (matchesRitual(s, m)) pairs.push([s, m]);
      if (finds !== "spell")
        for (const m of deck().filter(beast))
          for (const s of hand.filter(spell))
            if (matchesRitual(s, m)) pairs.push([s, m]);
      for (const [spell, ritualMonster] of pairs) {
        // The searched half must be missing from the hand, or the Ritual is already playable without the searcher.
        if (
          hand.some(
            (c) =>
              c.code ===
              (spell.location === L.DECK ? spell : ritualMonster).code,
          ) ||
          !specialOk(ritualMonster) ||
          !ritualMaterialReady(spell, ritualMonster)
        )
          continue;
        // Pay the Levels with the cheapest cards; the searcher stays beside the Ritual Monster only when the others
        // are enough. Three or more Tributes for one monster is not worth it (deck-sim A/B, 2026-11-10).
        const cost = (c) =>
            c.location === L.MZONE ? Math.max(400, atk(c)) : 600,
          mats = [];
        if (name(spell) !== "Advanced Ritual Art") {
          const pool = [...hand, ...own]
            .filter(
              (c) =>
                monster(c) &&
                !same(c, ritualMonster) &&
                !same(c, searcher) &&
                !(c.location === L.MZONE && name(c) === "Relinquished"),
            )
            .sort((a, b) => cost(a) - cost(b));
          let sum = 0;
          for (const material of pool) {
            if (sum >= lvl(ritualMonster)) break;
            mats.push(material);
            sum += lvl(material);
          }
          if (sum < lvl(ritualMonster)) mats.push(searcher);
        }
        const kept = mats.includes(searcher) ? [] : [searcher],
          paid = mats.filter((c) => c !== searcher);
        if (paid.length > 2) continue;
        const spent = mats.reduce(
            (v, c) => v + (c === searcher ? 0 : cost(c)),
            0,
          ),
          lost = paid.filter((c) => c.location === L.MZONE);
        if (name(ritualMonster) === "Relinquished") {
          // Relinquished takes their best monster (a Set one too) and attacks with its ATK.
          // Only a monster it can take (King Dragun shields Dragons) (Relinquished deck review, 2026-11-30).
          const prey = enemy
            .filter(
              (t) =>
                !t.is_immune &&
                removalAffects(ritualMonster, t, "Relinquished", {
                  destroy: false,
                  targeting: true,
                }),
            )
            .sort((a, b) => targetValue(b) - targetValue(a))[0];
          if (
            !prey ||
            !effectsEnabled(p) ||
            targetValue(prey) +
              kept.reduce((v, c) => v + power(c), 0) -
              spent <=
              direct
          )
            continue;
          lines.push({
            id: "ritual-search",
            start,
            payoff: [ritualMonster],
            kept,
            normal: true,
            lost,
            strikers: [
              face(prey) ? Math.max(0, atk(prey)) : 0,
              ...kept.map(power),
            ].filter((v) => v > 0),
            removed: [prey],
            bonus: targetValue(prey),
          });
        } else if (
          power(ritualMonster) >= 1800 &&
          power(ritualMonster) +
            kept.reduce((v, c) => v + power(c), 0) -
            spent >
            direct
        )
          lines.push({
            id: "ritual-search",
            start,
            payoff: [ritualMonster],
            kept,
            normal: true,
            lost,
          });
      }
    }
    // flag Dec 15 (5dd324ea, sandbox suggestion): the Ritual is playable from the hand already, but the searcher still goes first when
    // the Deck holds another Ritual card it fetches: Black Luster Ritual paid Manju of the Ten Thousand Hands as a material and lost
    // the search. Summoned first, Manju stays on the field and pays the same Levels from there.
    for (const [n, finds] of Object.entries(SEARCHERS)) {
      const searcher = hand.find((c) => name(c) === n),
        start = searcher && summonStep(n);
      if (!start || lines.some((l) => l.start.code === n)) continue;
      if (
        !(finds !== "monster" && deck().some(spell)) &&
        !(finds !== "spell" && deck().some(beast))
      )
        continue;
      const m = hand
        .filter(beast)
        .filter(
          (b) =>
            !same(b, searcher) &&
            specialOk(b) &&
            hand.some(
              (s) =>
                spell(s) && matchesRitual(s, b) && ritualMaterialReady(s, b),
            ),
        )[0];
      if (m)
        lines.push({
          id: "ritual-search",
          start,
          payoff: [m],
          kept: [searcher],
          normal: true,
          lost: [],
        });
    }
    return lines;
  }
  // Zorc deck review, 2026-11-30 (Araw): with Dark Master - Zorc and Contract with the Dark Master both in hand but the
  // 8 Levels short, Senju or Manju fetches The Masked Beast (else another Zorc) as the material: the CPU Set Senju instead
  // and sat on the Ritual for turns (sim game 08). The search pick is smart targetScore, the material pick duel.js SELECT_SUM.
  function zorcFodderLine() {
    if (
      !spellsOk ||
      back.filter((c) => c.sequence < 5).length >=
        (e.aiModifiers?.spellTrapZones ?? 5)
    )
      return [];
    const zorc = hand.find((c) => name(c) === "Dark Master - Zorc"),
      contract = hand.find((c) => name(c) === "Contract with the Dark Master");
    if (
      !zorc ||
      !contract ||
      !specialOk(zorc) ||
      ritualMaterialReady(contract, zorc)
    )
      return [];
    if (
      !deck().some(
        (c) =>
          name(c) === "The Masked Beast" || name(c) === "Dark Master - Zorc",
      )
    )
      return [];
    for (const searcherName of [
      "Senju of the Thousand Hands",
      "Manju of the Ten Thousand Hands",
    ]) {
      const searcher = hand.find((c) => name(c) === searcherName),
        start = searcher && summonStep(searcherName);
      if (start)
        return [
          {
            id: "zorc-fodder",
            start,
            payoff: [zorc],
            kept: [searcher],
            normal: true,
            lost: [],
          },
        ];
    }
    return [];
  }
  // Marauding Captain: Normal Summon it and Special Summon a Level 4 or lower monster from the hand (needs two free zones).
  function captainLine() {
    const start = summonStep("Marauding Captain");
    if (!start || free < 2) return [];
    const captain = hand.find((c) => name(c) === "Marauding Captain");
    const partner = bestOf(
      hand.filter(
        (c) =>
          c.code !== captain.code &&
          monster(c) &&
          lvl(c) <= 4 &&
          !exodiaPieces.has(c.code) &&
          !(data(c).type & 0x200000) &&
          specialOk(c),
      ),
    )[0];
    return partner && power(partner) > 0
      ? [
          {
            id: "captain",
            start,
            payoff: [partner],
            kept: [captain],
            normal: true,
            lost: [],
          },
        ]
      : [];
  }
  // Metamorphosis: a level-matched body becomes the best Fusion it can pay for; a Sheep Token buys Thousand-Eyes Restrict.
  function metamorphosisLine() {
    const start = spellsOk && useStep("Metamorphosis");
    if (!start) return [];
    const line = metamorphosisPick();
    return line
      ? [
          {
            id: "metamorphosis",
            start,
            payoff: [line.fusion],
            normal: false,
            lost: line.body.controller === p ? [line.body] : [],
            removed: line.body.controller === p ? [] : [line.body],
            bonus: line.bonus,
          },
        ]
      : [];
  }
  // Thousand-Eyes Restrict also takes one of their monsters: that removal counts, so Metamorphosis on our own TER (a new
  // TER takes a second monster) is a fair trade. The baseline only made it by paying the first card listed (game 43,
  // Relinquished deck review, 2026-11-30).
  const enemyBest = () => Math.max(0, ...enemy.filter(face).map(atk));
  const terPrey = (f) =>
    Math.max(
      0,
      ...enemy
        .filter(
          (t) =>
            !t.is_immune &&
            removalAffects(f, t, "Thousand-Eyes Restrict", {
              destroy: false,
              targeting: true,
            }),
        )
        .map(targetValue),
    );
  // Soul deck review, 2026-12-08 (Xaddgx): a Fusion Weapon in hand makes a Level 6 or lower Fusion 1500 stronger, so
  // Thunder Dragon (1600) into Dark Balter (2000 -> 3500) is worth a Metamorphosis (deck_policy weaponBoost judges Fusions alike).
  const weaponUp = (f) =>
    spellsOk && data(f).type & 0x40 && lvl(f) <= 6 && has(hand, "Fusion Weapon")
      ? 1500
      : 0;
  const metaWorth = (f) =>
    (name(f) === "Thousand-Eyes Restrict"
      ? enemyBest() + terPrey(f)
      : power(f)) + weaponUp(f);
  // Two Thousand-Eyes Restricts stop each other attacking, and everything else: a second one beside ours left a 3000 Black
  // Luster Soldier and both TERs idle for 25 turns against an empty field, and the duel was lost on deck-out at 7400 LP
  // (Relinquished deck review, 2026-11-30). Only the TER itself may become a new one.
  const terUp = (body) =>
    own.some(
      (x) =>
        !(body && same(x, body)) &&
        face(x) &&
        name(x) === "Thousand-Eyes Restrict" &&
        !x.is_disabled,
    );
  // Thousand-Eyes Restrict stops every other monster attacking, ours too. While our best other face-up monster beats
  // their best face-up one, the lock helps them: it costs the ATK of our other face-up monsters. Against Simon's walls a
  // TER made beside a 2800 Dark Magician of Chaos (or two Creator Incarnates and a Dekoichi) kept them idle for 20-30
  // turns until we decked out (Creator of Chaos deck review, 2026-12-08, games 04 and 35).
  const terLock = (f, body) => {
    if (name(f) !== "Thousand-Eyes Restrict") return 0;
    // Our own face-up TER as the Tribute: its lock is already there, the new TER adds none (Dandylion deck review,
    // 2026-12-08, T3 game 19: a 700 ATK TER under Dark Jeroid stayed instead of becoming a 1200 one that took it).
    if (
      body &&
      face(body) &&
      name(body) === "Thousand-Eyes Restrict" &&
      !body.is_disabled
    )
      return 0;
    const ours = own
      .filter((x) => !(body && same(x, body)) && face(x))
      .map((x) => Math.max(0, atk(x)));
    return Math.max(0, ...ours) > Math.max(0, ...enemy.filter(face).map(atk))
      ? ours.reduce((s, v) => s + v, 0)
      : 0;
  };
  // A body Normal Summoned from the hand for Metamorphosis (Creator of Chaos deck review, 2026-12-08): Fusilier Dragon
  // summoned without Tributes is a 1400 ATK Level 7, so it becomes a 2800 Twin-Headed Thunder Dragon; a Level 1 becomes
  // Thousand-Eyes Restrict. Metamorphosis is not offered before a body is on the field, so the CPU Set Fusilier in front
  // of a 1900 Vorse Raider with two Metamorphosis in hand (game 57). Once it is summoned, metamorphosisLine takes over.
  function metamorphosisSummonLine() {
    if (
      !spellsOk ||
      !has(hand, "Metamorphosis") ||
      free < 1 ||
      useStep("Metamorphosis")
    )
      return [];
    let best = null;
    for (const card of hand) {
      const start = monster(card) && summonStep(name(card));
      if (!start) continue;
      const body =
        name(card) === "Fusilier Dragon, the Dual-Mode Beast" && own.length < 2
          ? 1400
          : tributes(card) === 0
            ? power(card)
            : null;
      if (body === null) continue;
      for (const fusion of extra())
        if (
          lvl(fusion) === lvl(card) &&
          specialOk(fusion) &&
          name(fusion) !== "The Last Warrior from Another Planet" &&
          !(name(fusion) === "Thousand-Eyes Restrict" && terUp(null))
        ) {
          const gain = metaWorth(fusion) - body - terLock(fusion, null);
          if (gain >= 1000 && (!best || gain > best.gain))
            best = { start, c: card, f: fusion, gain };
        }
    }
    return best
      ? [
          {
            id: "metamorphosis-summon",
            start: best.start,
            payoff: [best.f],
            normal: true,
            lost: [best.c],
            bonus:
              (name(best.f) === "Thousand-Eyes Restrict" ? enemyBest() : 0) +
              weaponUp(best.f),
          },
        ]
      : [];
  }
  // Their monster under our Soul Exchange this turn (smart_policy soulExchanged): every Tribute we pay must be that one.
  const exchanged = () => x.soulExchanged?.() || null;
  // The best Metamorphosis choice {body, fusion, gain, ...}: which of our monsters to Tribute for which Fusion in the Extra
  // Deck of the same Level. Null when the gain is under 1000.
  function metamorphosisPick() {
    let best = null;
    // A monster borrowed with Change of Heart or Snatch Steal costs nothing to Tribute: Metamorphosis keeps its Fusion for good.
    // PaniK's Zombie decks never cast it in 150 duels (deck trace, 2026-11-17).
    const lent = (c) => c.owner !== undefined && c.owner !== p;
    // Under Soul Exchange their monster is the only Tribute, and it is removal too (Soul deck review, 2026-12-08).
    const taken = exchanged(),
      bodies = taken ? [taken] : own;
    // The Last Warrior from Another Planet destroys every other monster we control when it arrives: only as our last
    // monster (Creator of Chaos deck review, 2026-12-08).
    const lonely = (f, body) =>
      name(f) !== "The Last Warrior from Another Planet" ||
      !own.some((x) => !same(x, body));
    // flag Dec 10 (7c3c3431): our Thousand-Eyes Restrict that can still take a monster itself (its effect is offered now, or
    // outside the idle prompt it holds none) uses that first; Metamorphosis on it made a new TER that took the same one.
    const terReady = (c) =>
      c.controller === p &&
      name(c) === "Thousand-Eyes Restrict" &&
      face(c) &&
      !c.is_disabled &&
      (prompt?.activates
        ? list("activates").some((y) => same(y, c))
        : !(
            c.equip_cards?.length ||
            [...back, ...theirBack].some((y) =>
              same(y.equipCard || y.equip_card, c),
            )
          ));
    for (const body of bodies)
      if (!terReady(body))
        for (const fusion of extra())
          if (
            lvl(fusion) === lvl(body) &&
            specialOk(fusion) &&
            lonely(fusion, body) &&
            !(name(fusion) === "Thousand-Eyes Restrict" && terUp(body))
          ) {
            const removal = taken ? targetValue(body) : 0,
              gain =
                metaWorth(fusion) +
                removal -
                (taken || lent(body) ? 0 : Math.max(0, atk(body))) -
                terLock(fusion, body);
            // On a tie a Token goes first: a 0/0 Relinquished was paid beside Sheep Tokens (Relinquished deck review, 2026-11-30).
            if (
              !best ||
              gain > best.gain ||
              (gain === best.gain &&
                data(body).type & TYPE_TOKEN &&
                !(data(best.body).type & TYPE_TOKEN))
            )
              best = {
                body,
                fusion: fusion,
                gain,
                bonus:
                  (name(fusion) === "Thousand-Eyes Restrict"
                    ? enemyBest()
                    : 0) +
                  weaponUp(fusion) +
                  removal,
              };
          }
    return best && best.gain >= 1000 ? best : null;
  }
  // Fire Princess deals 500 for each LP we gain: with healing cards in hand or Set, put her face-up (only when safe or when
  // the burn pays for it).
  function firePrincessLine() {
    const heals = [
      ...hand.filter((c) => data(c).type & 2),
      ...back.filter((c) => !face(c)),
    ].filter((c) => HEALS.has(name(c))).length;
    if (!heals || !spellsOk || up("Fire Princess")) return [];
    const princess = [...hand, ...own].find((c) => name(c) === "Fire Princess");
    if (!princess) return [];
    const start = reveal("Fire Princess");
    if (!start) return [];
    const burn = heals * 500,
      safe = !enemy.some(
        (t) => face(t) && t.position & 1 && atk(t) > atk(princess),
      );
    // Face-up in front of a bigger attacker is only right when the burn pays for it now.
    return safe || burn >= e.lp[1 - p] || heals >= 2
      ? [
          {
            id: "fire-princess",
            start,
            payoff: [],
            kept: [],
            normal: start.kind === "summon",
            lost: [],
            burn,
          },
        ]
      : [];
  }
  // Royal Guard (fused relic) or Loyalty on their side: their monsters cannot change control, so no Creature Swap line (CPU sees the new relics, Dec 12).
  function guarded() {
    const relics = e.aiModifiers?.activeRelics?.[1 - p] || [];
    return relics.includes("royal_guard") || relics.includes("loyalty");
  }
  // A Spirit handed over with Creature Swap goes home at the End Phase, so the swap costs nothing.
  function spiritSwapLine() {
    if (
      !spellsOk ||
      !has(hand, "Creature Swap") ||
      enemy.length !== 1 ||
      guarded()
    )
      return [];
    const prize = enemy[0],
      wanted = face(prize) ? Math.max(0, atk(prize)) : 0;
    if (!wanted) return [];
    const spirits = hand
      .filter(
        (c) =>
          monster(c) &&
          data(c).type & 0x200 &&
          lvl(c) <= 4 &&
          wanted >= power(c) + 500 &&
          own.every((y) => atk(y) >= power(c)),
      )
      .sort((a, b) => power(a) - power(b));
    const start = spirits.length ? summonStep(name(spirits[0])) : null;
    return start
      ? [{ id: "spirit-swap", start, payoff: [prize], normal: true, lost: [] }]
      : [];
  }
  // cpu-decks forum review Dec 24 (g3, Villager 3): Ameba face-up, then Creature Swap hands it over. Its forced trigger burns
  // its new controller 2000 (smart_policy's Creature Swap rule and target pick give it first). Set, it burned nobody.
  function amebaSwapLine() {
    if (
      !spellsOk ||
      !has(hand, "Creature Swap") ||
      !enemy.length ||
      guarded() ||
      up("Ameba")
    )
      return [];
    const burn = x.burnDamage ? x.burnDamage(AMEBA_BURN) : AMEBA_BURN;
    const start = burn > 0 ? reveal("Ameba") : null;
    return start
      ? [
          {
            id: "ameba-swap",
            start,
            payoff: [],
            normal: start.kind === "summon",
            lost: [],
            burn,
            justified: true,
          },
        ]
      : [];
  }
  // Magical Scientist into Creature Swap: the Fusion handed over goes back to our Extra Deck at the End Phase, so their
  // monster stays ours for 1000 LP and the Swap. They choose what they give, so their weakest monster is the prize
  // (World Championship deck, 2026-11-22). smart_policy's scientistFusionScore then calls the weakest Fusion.
  function scientistSwapLine() {
    if (
      !spellsOk ||
      !has(hand, "Creature Swap") ||
      guarded() ||
      !enemy.length ||
      e.lp[p] <= 2500 ||
      own.some((c) => e.returnsAtEnd?.(c))
    )
      return [];
    const prize = [...enemy].sort(
      (a, b) => (face(a) ? atk(a) : 0) - (face(b) ? atk(b) : 0),
    )[0];
    if (!face(prize) || prize.is_immune || atk(prize) < 1200) return [];
    const start = up("Magical Scientist")
      ? useStep("Magical Scientist")
      : free >= 2 && reveal("Magical Scientist");
    return start
      ? [
          {
            id: "scientist-swap",
            start,
            payoff: [prize],
            normal: start.kind === "summon",
            lost: [],
          },
        ]
      : [];
  }
  // Revive a body to Tribute for the monster in hand that beats their board: Jinzo over a 1900 Skilled Dark Magician
  // with Tribe-Infecting Virus in the Graveyard. Monster Reborn was refused and the field stayed empty (World Championship
  // deck trace, 2026-11-22). Only when nothing in the Graveyards could do it alone.
  const REVIVALS = [
    "Monster Reborn",
    "Premature Burial",
    "Call of the Haunted",
  ];
  function reviveTributeLine() {
    if (!spellsOk || free < 1 || !normalLeft() || graveLocked()) return [];
    const wall = Math.max(
      0,
      ...enemy.filter((t) => face(t) && t.position & 1).map(atk),
    );
    const lines = [];
    for (const revivalName of REVIVALS) {
      const start = useStep(revivalName);
      if (!start || (revivalName === "Premature Burial" && e.lp[p] <= 800))
        continue;
      const pool = [
        ...q(p, L.GRAVE),
        ...(revivalName === "Monster Reborn" ? q(1 - p, L.GRAVE) : []),
      ].filter(
        (c) => monster(c) && !(data(c).type & TYPE_TOKEN) && specialOk(c),
      );
      if (!pool.length) continue;
      const best = Math.max(...pool.map(power));
      if (best > wall) continue;
      const target = bestOf(
        hand.filter(
          (c) =>
            normalSummonable(c) &&
            tributes(c) === own.length + 1 &&
            power(c) > wall &&
            power(c) >= best + 500,
        ),
      )[0];
      if (target)
        lines.push({
          id: "revive-tribute",
          start,
          payoff: [target],
          normal: true,
          tribute: true,
          lost: [],
        });
    }
    return lines.slice(0, 1);
  }
  // flag Dec 7 (b24f411497, developer: "yes"): Call of the Haunted stayed Set while Flame Manipulator, a Fusion Material, lay
  // in our GY beside Masaki on the field and Polymerization in hand. Revive the material (Call of the Haunted, Premature
  // Burial, Monster Reborn), then Polymerization. Judged by the board it ends on: a Fusion stronger than the revived monster
  // alone that beats their strongest monster (which Polymerization's own rule needs to play it). Self-justified like the plain
  // fusion line: the materials it spends can add up to more ATK (Masaki 1100 + Flame Manipulator 900) while neither beats
  // the 1400 Toon Mermaid that the 1800 Flame Swordsman does.
  function reviveFusionLine() {
    if (!spellsOk || free < 1 || !has(hand, "Polymerization") || graveLocked())
      return [];
    for (const revivalName of REVIVALS) {
      const start = useStep(revivalName);
      if (!start || (revivalName === "Premature Burial" && e.lp[p] <= 800))
        continue;
      const pool = [
        ...q(p, L.GRAVE),
        ...(revivalName === "Monster Reborn" ? q(1 - p, L.GRAVE) : []),
      ].filter((c) => monster(c) && !exodiaPieces.has(c.code) && specialOk(c));
      let best = null;
      for (const graveMonster of pool) {
        const body = {
          ...graveMonster,
          controller: p,
          location: L.MZONE,
          position: 1,
          sequence: 9,
        };
        for (const fusion of extra()) {
          const plan = fusionPlan(fusion, false, [body]);
          if (
            !plan ||
            !plan.used.includes(body) ||
            power(fusion) <= power(graveMonster) ||
            power(fusion) <= threat
          )
            continue;
          if (!best || power(fusion) > power(best.f))
            best = {
              f: fusion,
              lost: [
                graveMonster,
                ...plan.used.filter(
                  (u) => u !== body && u.location === L.MZONE,
                ),
              ],
            };
        }
      }
      // cpu-decks forum review 2026-12-14 (misc group, Big Koala, game 46): not when that Fusion itself is in the pool to
      // revive (Master of Oz lay in the GY; Monster Reborn took Des Kangaroo for it).
      if (best && pool.some((g) => name(g) === name(best.f))) continue;
      if (best)
        return [
          {
            id: "revive-fusion",
            start,
            payoff: [best.f],
            normal: false,
            lost: best.lost,
          },
        ];
    }
    return [];
  }
  // cpu-decks forum review 2026-12-14 (misc group, Champion of 2003 Vagabond, game 10 turns 13-25): Gemini Elf and Mystic
  // Tomato stood six turns before a Set Spirit Reaper with the opponent at 1350 LP, Dark Hole and Gemini Elf in hand, until
  // burn won it for them. A wipe (Dark Hole, or Raigeki that spares ours), then a Normal Summon whose attack with what is
  // left wins the Duel. Only taken when lethal.
  function wipeLethalLine() {
    if (
      !spellsOk ||
      !enemy.length ||
      !normalLeft() ||
      e.phase !== 4 ||
      prompt?.to_bp === false
    )
      return [];
    // A full Monster Zone (Ojama Tokens in game 10) offers no Normal Summon until Dark Hole empties it, so the hand counts.
    const ready = (a) =>
      bestOf(
        a.filter(
          (c) =>
            normalSummonable(c) &&
            !tributes(c) &&
            !/cannot attack the turn/i.test(e.cards.get(c.code)?.desc || ""),
        ),
      )[0];
    const lines = [];
    for (const n of ["Raigeki", "Dark Hole"]) {
      const start = useStep(n),
        pick = ready(
          n === "Dark Hole" && own.length >= 5 ? hand : list("summons"),
        );
      if (start && pick)
        lines.push({
          id: "wipe-lethal",
          start,
          payoff: [pick],
          normal: true,
          lost: n === "Dark Hole" ? [...own] : [],
          removed: [...enemy],
          onlyLethal: true,
        });
    }
    return lines;
  }
  // Lava Golem takes two of their monsters and burns its new owner, with a lock to stop it swinging back.
  function lavaGolemLine() {
    const start = specialStep("Lava Golem");
    if (!start || enemy.length < 2) return [];
    // Lava Golem deck review, 2026-11-30: the same trade as its summon check (smart lavaGolemTrade), not only under a lock
    // or with them at 1000 LP.
    if (x.lavaGolemTrade) {
      const trade = x.lavaGolemTrade();
      return trade
        ? [
            {
              id: "lava-golem",
              start,
              payoff: [],
              normal: false,
              lost: [],
              bonus: trade.gain,
            },
          ]
        : [];
    }
    const locked = [...back, ...theirBack].some(
      (c) => face(c) && LOCKS.has(name(c)),
    );
    if (!locked && e.lp[1 - p] > 1000) return [];
    const taken = [...enemy]
      .sort((a, b) => targetValue(b) - targetValue(a))
      .slice(0, 2)
      .reduce((sum, c) => sum + targetValue(c), 0);
    return taken >= 1500
      ? [
          {
            id: "lava-golem",
            start,
            payoff: [],
            normal: false,
            lost: [],
            bonus: taken,
          },
        ]
      : [];
  }
  // Snipe Hunter destroys their only monster (2 in 3 rolls) so the rest attack directly (replay review 2026-11-18:
  // a0d7481415c5@3, players summoned it to snipe a Set Giant Soldier of Stone and hit for 3400; the CPU summoned
  // Gemini Elf into the wall). Judged by expected damage against the best plain summon, and only when Snipe Hunter's
  // own activation check (smart_policy snipeNet: gain against the cheapest discard) will then fire.
  function snipeLine() {
    if (enemy.length !== 1 || free < 1 || !effectsEnabled(p) || !x.snipeNet)
      return [];
    const start = summonStep("Snipe Hunter"),
      hunter = hand.find((c) => name(c) === "Snipe Hunter");
    if (!start || !hunter) return [];
    const target = enemy[0],
      strikers = [power(hunter)];
    const net = x.snipeNet({ ...hunter, controller: p }, strikers);
    if (!net || net.juragedo || net.gain < net.cost + 200) return [];
    const expected =
      (planDamage(strikers, [target]) * 2) / 3 + planDamage(strikers) / 3;
    const plain = Math.max(
      planDamage(),
      ...list("summons")
        .filter((c) => tributes(c) === 0 && name(c) !== "Snipe Hunter")
        .map((c) => planDamage([power(c)])),
    );
    return expected >= plain + 600
      ? [
          {
            id: "snipe",
            start,
            payoff: [],
            kept: [hunter],
            normal: true,
            lost: [],
            removed: [target],
            strikers,
          },
        ]
      : [];
  }
  // Attacks that are worth making because of what they do, not the damage. A monster that could win a fight fights normally.
  // Monsters whose own effect removes the monster they battle, so a fight they cannot win can still pay. when 'start':
  // gone at the start of the Damage Step, nothing hits back; 'after': after damage calculation, so its ATK or DEF hits
  // back first (and an attacker in Attack Position may die). self: the attacker leaves with it. hits: which targets.
  const faceDef = (t) => face(t) && !(t.position & 1),
    setDef = (t) => !face(t) && !(t.position & 1);
  const BATTLE_REMOVAL = {
    "Hyper Hammerhead": { when: "after", kind: "bounce" },
    "D.D. Warrior": { when: "after", kind: "banish", self: true },
    "D.D. Warrior Lady": { when: "after", kind: "banish", self: true },
    "Ryu Kokki": {
      when: "after",
      kind: "destroy",
      hits: (t) => face(t) && ["Warrior", "Spellcaster"].includes(race(t)),
    },
    "Getsu Fuhma": {
      when: "after",
      kind: "destroy",
      hits: (t) => face(t) && ["Fiend", "Zombie"].includes(race(t)),
    },
    "Karakuri Spider": {
      when: "after",
      kind: "destroy",
      hits: (t) => face(t) && !!(data(t).attribute & DARK),
    },
    "Ninja Grandmaster Sasuke": {
      when: "start",
      kind: "destroy",
      hits: faceDef,
    },
    "Disc Fighter": {
      when: "start",
      kind: "destroy",
      hits: (t) => faceDef(t) && (t.defense ?? data(t).defense ?? 0) >= 2000,
    },
    "Mystic Swordsman LV2": { when: "start", kind: "destroy", hits: setDef },
    "Mystic Swordsman LV4": { when: "start", kind: "destroy", hits: setDef },
    "Mystic Swordsman LV6": { when: "start", kind: "destroy", hits: setDef },
    "Sasuke Samurai": { when: "start", kind: "destroy", hits: setDef },
    "Paladin of White Dragon": { when: "start", kind: "destroy", hits: setDef },
  };
  // A bounced monster that its owner can just Normal Summon again is worth less than one that cost a Tribute, a Fusion
  // (back to the Extra Deck) or a Ritual; a Token is gone for good.
  const bounceWorth = (t) => {
    const type = data(t).type;
    if (!face(t) || type & 0x40c0 || type & TYPE_TOKEN || !normalSummonable(t))
      return 1;
    return lvl(t) <= 4 ? 0.4 : lvl(t) <= 6 ? 0.7 : 1;
  };
  // One trade attack, judged as a whole (Discord 2026-11-25: Hyper Hammerhead kept running into higher-DEF monsters at low
  // LP and the reflected damage lost the duel; the earlier rule only capped the damage at a third of our LP). It is taken
  // when it wins the duel this turn, or when what it removes is worth more than the LP it costs (dearer the lower our LP
  // gets) plus the attacker's ATK if it dies, the LP cost stays under a third of our LP, and their visible board does not then
  // kill us next turn when it would not have before. Returns the gain, or null.
  let threatNow = null;
  function tradeGain(attacker, target, how) {
    if (how.hits ? !how.hits(target) : !face(target)) return null;
    if (
      x.attackLocked?.(target) ||
      x.attackBackfires(attacker, target) ||
      !removalAffects(attacker, target, name(attacker), {
        destroy: how.kind === "destroy",
        targeting: false,
      })
    )
      return null;
    const mirror = theirBack.some(
      (y) => face(y) && !y.is_disabled && name(y) === "Mirror Wall",
    );
    const strike = Math.floor(
        (x.combatPower?.(attacker, target) ?? atk(attacker)) / (mirror ? 2 : 1),
      ),
      wall = guard(target);
    const bounder =
      how.when === "after" &&
      name(target) === "Reflect Bounder" &&
      !!(target.position & 1) &&
      !target.is_disabled
        ? strike
        : 0;
    const hit =
      how.when === "start"
        ? 0
        : (x.battleDamage?.(Math.max(0, wall - strike), 1 - p) ??
            Math.max(0, wall - strike)) + bounder;
    if (hit >= e.lp[p]) return null;
    const dies =
      !!how.self ||
      (how.when === "after" &&
        !!(target.position & 1) &&
        wall >= strike &&
        !x.battleProof?.(attacker, target, p));
    // Lethal through the cleared board, with this attacker spent.
    if (planDamage([], [target], [attacker]) >= e.lp[1 - p])
      return 1000000 + targetValue(target);
    if (hit * 3 >= e.lp[p]) return null;
    const worth = bounceWorth(target),
      after = e.lp[p] - hit;
    const gain =
      targetValue(target) * (how.kind === "bounce" ? worth : 1) -
      hit * Math.max(0.5, 4000 / after) -
      (dies ? Math.max(0, atk(attacker)) : 0);
    if (gain < 200) return null;
    if (hit > 0 && x.incomingDamage) {
      threatNow ??= x.incomingDamage(null, false);
      const gone = [
          ...(how.kind !== "bounce" || worth === 1 ? [target] : []),
          ...(dies ? [attacker] : []),
        ],
        next = x.incomingDamage(null, false, gone);
      if (next >= after && after - next <= e.lp[p] - threatNow) return null;
    }
    return gain;
  }
  const guard = (t) =>
    t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0);
  function battleLine(ready) {
    // Shrink (Paul McGregor deck review, 2026-11-28): a ready attacker hits their face-up Attack Position monster that beats
    // or ties it when Shrink (in hand, or Set since an earlier turn) halving that monster's original ATK makes ours win, and
    // no ready attacker beats it as it is. The most valuable such target; smart_policy activates Shrink on that attack.
    if (
      !e.battleProtected?.[1 - p] &&
      spellsOk &&
      [...hand, ...back.filter((c) => !face(c) && !(c.status & 0x10))].some(
        (c) => name(c) === "Shrink",
      )
    ) {
      let best = null;
      for (const target of enemy) {
        if (
          !face(target) ||
          !(target.position & 1) ||
          x.attackLocked?.(target) ||
          ready.some(
            (c) => (x.combatPower?.(c, target) ?? atk(c)) > atk(target),
          )
        )
          continue;
        const cut = Math.ceil(Math.max(0, data(target).attack ?? 0) / 2);
        for (const attacker of ready) {
          const mine = x.combatPower?.(attacker, target) ?? atk(attacker);
          if (
            atk(target) - cut < mine &&
            !x.resilient?.(target, attacker) &&
            !x.attackBackfires(attacker, target) &&
            (!best || targetValue(target) > targetValue(best.target))
          )
            best = { card: attacker, target: target };
        }
      }
      if (best) return best;
    }
    if (e.battleProtected?.[1 - p] || !effectsEnabled(p)) return null;
    const shown = (t) => face(t) && t.position & 1;
    const rocket = ready.find((c) => name(c) === "Rocket Warrior");
    if (rocket) {
      const best = Math.max(
        0,
        ...ready.filter((c) => !same(c, rocket)).map(atk),
      );
      const weakened = enemy
        .filter((t) => shown(t) && atk(t) >= best && atk(t) - 500 < best)
        .sort((a, b) => targetValue(b) - targetValue(a))[0];
      if (weakened) return { card: rocket, target: weakened };
    }
    let pick = null;
    for (const attacker of ready) {
      const how = BATTLE_REMOVAL[name(attacker)];
      if (
        !how ||
        attacker.is_disabled ||
        enemy.some((t) => face(t) && atk(attacker) > guard(t))
      )
        continue;
      for (const target of enemy) {
        const gain = tradeGain(attacker, target, how);
        if (gain !== null && (!pick || gain > pick.gain))
          pick = { card: attacker, target: target, gain };
      }
    }
    return pick && { card: pick.card, target: pick.target };
  }
  let cached = null;
  // All lines offered at this prompt, built once: only in our Main Phase 1 or 2 (phase 4 = Main Phase 1, 256 = Main Phase 2)
  // with the summon list in the prompt. Without monster effects (negated), only Contact Fusion and Gradius lines exist.
  // Each line then gets kept/lost/strikers filled in and a gain = total striker ATK minus the ATK given up, plus bonus and burn.
  function lines() {
    if (cached) return cached;
    cached = [];
    if (
      !prompt ||
      !Array.isArray(prompt.summons) ||
      e.player !== p ||
      !(e.phase === 4 || e.phase === 256)
    )
      return cached;
    const main = e.phase === 4,
      spells = [
        waveMotionLine,
        metamorphosisLine,
        metamorphosisSummonLine,
        fluteLine,
        levelUpLine,
        egotistLine,
        arcanaLine,
        fusionLine,
        dimensionLine,
        burstLine,
        mirrorLine,
        mummyLine,
        oceanLine,
        soulExchangeLine,
        reviveTributeLine,
        reviveFusionLine,
        wipeLethalLine,
      ];
    const monsters = effectsEnabled(p)
      ? [
          kaibamanLine,
          creatorIncarnateLine,
          ancientLampLine,
          gradiusLine,
          contactLine,
          hexLine,
          fodderLine,
          captainLine,
          kaiserLine,
          decayedCommanderLine,
          monsterGateLine,
          firePrincessLine,
          lavaGolemLine,
          gadgetLine,
          valkyrionLine,
          saturnLine,
          burnLine,
          legionLine,
          boarWillLine,
          goblinEquipLine,
          monkLine,
          rescueCatLine,
          phoenixCatLine,
          ritualSearchLine,
          zorcFodderLine,
          ...(main ? [snipeLine, scientistSwapLine] : []),
        ]
      : [contactLine, gradiusLine];
    for (const build of [
      ...spells,
      ...monsters,
      ...(main ? [spiritSwapLine, amebaSwapLine] : []),
    ])
      cached.push(...build());
    for (const line of cached) {
      line.kept ??= [];
      line.lost ??= [];
      line.strikers ??= [
        ...line.payoff.map(power),
        ...line.kept.map(power),
      ].filter((v) => v > 0);
      line.gain =
        line.strikers.reduce((a, b) => a + b, 0) -
        line.lost.reduce((a, c) => a + Math.max(0, atk(c)), 0) +
        (line.bonus || 0) +
        (line.burn || 0);
    }
    return cached;
  }
  // Lethal first, then the line ending on the biggest board. These lines are justified by what they do,
  // not by the size of the monster they leave behind.
  const selfJustified = new Set([
    "revive-fusion",
    "hex",
    "gradius",
    "gradius-option",
    "fire-princess",
    "lava-golem",
    "metamorphosis",
    "metamorphosis-summon",
    "spirit-swap",
    "contact",
    "fusion",
    "arcana-setup",
    "burst",
    "gadget",
    "ritual-search",
    "zorc-fodder",
    "snipe",
    "scientist-swap",
    "boar-will",
    "goblin-equip",
    "summoner-monk",
    "phoenix-cat",
    "soul-meta",
  ]);
  // Soul Exchange lines give up the Battle Phase: never lethal by attacks (Soul deck review, 2026-12-08).
  const noBattle = (line) =>
    line.id === "soul-exchange" ||
    line.id === "soul-meta" ||
    (prompt?.to_bp === false && e.phase === 4);
  // The line to start now, or null: lethal ones first, then the biggest gain. `useful(card)` says whether a card is worth
  // bringing out. A plain Normal Summon that hits as hard keeps the hand intact, so such a line is dropped.
  function choose(useful) {
    const direct = Math.max(
      0,
      ...list("summons")
        .filter((c) => tributes(c) === 0)
        .map(power),
    );
    const candidates = lines()
      .map((line) => ({
        ...line,
        lethal:
          line.lethal === true ||
          (line.burn || 0) >= e.lp[1 - p] ||
          (!noBattle(line) &&
            line.strikers.length > 0 &&
            planDamage(line.strikers, line.removed || [], line.lost) >=
              e.lp[1 - p]),
      }))
      .filter((line) => {
        if (line.lethal) return true;
        if (line.onlyLethal) return false;
        if (selfJustified.has(line.id) || line.justified) return true;
        if (
          line.gain <= 0 ||
          !line.payoff.concat(line.kept).some((c) => useful(asSummoned(c)))
        )
          return false;
        // A plain summon that hits as hard keeps every other card in hand.
        return (
          !line.normal ||
          line.sameAsSummon ||
          line.strikers.reduce((a, b) => a + b, 0) > direct
        );
      });
    return (
      candidates.sort((a, b) => b.lethal - a.lethal || b.gain - a.gain)[0] ||
      null
    );
  }
  // The attackers a Normal Summon of `c` really adds, follow-ups included; null when it starts nothing.
  const strikersFor = (c) =>
    lines().find((l) => l.start.kind === "summon" && l.start.code === name(c))
      ?.strikers || null;
  return {
    lines,
    choose,
    strikersFor,
    metamorphosisPick,
    soulMetaWorth,
    burnPlan,
    battleLine,
    rescueCatFinish,
    rescueCatHold,
    phoenixCatReady,
  };
}
