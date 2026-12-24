// Duel-screen decisions that do not draw anything themselves: whether a chain window should ask the player (the
// "Chain" setting), which chain answers are automatic, the live card stats shown for a card, the coin/dice start
// button and the "waiting for partner" overlay. Used by mobile.js and idle-bets-play.js; several tests import it.
import {
  OcgHintTiming as Timing,
  OcgMessageType as Message,
  OcgResponseType as Response,
} from "../../vendor/package/dist/index.js";
import { toss3DMarkup } from "./toss-3d.js";
import { wheelMarkup } from "./time-wizard-wheel.js";
// The moments a mod card can ask in on Chain sometimes (cards/cards.json "chain_ask": ["summon", "attack", ...];
// "chain_ask_turn": "mine" or "theirs" limits them to one player's turns). Timing bits are the core's hint timings
// for the window; phases are OcgPhase values.
// Timing and phase numbers are the engine's: OcgHintTiming bit flags, and OcgPhase values (1 Draw, 2 Standby, 4 Main 1,
// 8 Battle Start, 512 End Phase).
const ANY_SUMMON = Timing.SUMMON | Timing.SPSUMMON | Timing.FLIPSUMMON;
// Moment name (as written in a mod card's chain_ask list) -> test (timing bits, current chain, phase, is it my turn).
const PHASE_DRAW = 1;
const PHASE_STANDBY = 2;
const PHASE_MAIN1 = 4;
const PHASE_BATTLE_START = 8;
const PHASE_END = 512;
// Phase bits 0x08-0x80: the Battle Phase's steps, from its start to its end.
const BATTLE_PHASE_STEPS = 0xf8;
// Card type bits (TYPE_MONSTER, TYPE_SPELL, TYPE_TRAP, TYPE_QUICKPLAY, TYPE_CONTINUOUS).
const TYPE_MONSTER = 1;
const TYPE_SPELL = 2;
const TYPE_TRAP = 4;
const TYPE_QUICKPLAY = 0x10000;
const TYPE_CONTINUOUS = 0x20000;
// spe_count of a window where the core offers optional trigger effects.
const OPTIONAL_TRIGGERS = 0x7f;
// position & POS_FACEUP is 0 for a face-down card: POS_FACEUP_ATTACK (1) | POS_FACEUP_DEFENSE (4).
const POS_FACEUP = 5;
export const CHAIN_MOMENTS = {
  any: () => true,
  summon: (timing) => !!(timing & ANY_SUMMON),
  attack: (timing) => !!(timing & Timing.ATTACK),
  damage_step: (timing) =>
    !!(timing & (Timing.DAMAGE_STEP | Timing.DAMAGE_CAL)),
  chain: (timing, chain) => chain.length > 0,
  battle_start: (timing, chain, phase) =>
    !!(timing & Timing.BATTLE_START) || phase === PHASE_BATTLE_START,
  before_battle: (timing, chain, phase, mine) =>
    !mine && phase === PHASE_MAIN1 && !!(timing & Timing.MAIN_END),
  draw_phase: (timing, chain, phase) =>
    !!(timing & Timing.DRAW_PHASE) || phase === PHASE_DRAW,
  standby: (timing, chain, phase) =>
    !!(timing & Timing.STANDBY_PHASE) || phase === PHASE_STANDBY,
  end_phase: (timing, chain, phase) =>
    !!(timing & Timing.END_PHASE) || phase === PHASE_END,
  set: (timing) => !!(timing & (Timing.MSET | Timing.SSET)),
  destroyed: (timing) => !!(timing & Timing.DESTROY),
  to_grave: (timing) => !!(timing & Timing.TOGRAVE),
  damage: (timing) => !!(timing & Timing.DAMAGE),
  recover: (timing) => !!(timing & Timing.RECOVER),
  draw: (timing) => !!(timing & Timing.DRAW),
  position: (timing) => !!(timing & Timing.POS_CHANGE),
};
// A card a mod adds with no moments of its own (content.json "mod_card", mod-merge.js) asks whenever it can be activated
// when a monster is Summoned, when an attack is declared and when an effect is activated (user, Dec 11: "a trap with no
// chain settings (or any card for that matter) should ask whenever it is able to when: 1. a monster i summoned 2. an
// attack is declared 3. an effect is activated"). The game's own cards keep the rules in chainWindowAllowed.
export const MOD_CARD_MOMENTS = ["summon", "attack", "chain"];
// The window while a monster is being Summoned comes with no timing bits; a card that negates Summons is legal only there.
const NEGATES_SUMMON = /negate the (?:normal |special |flip |tribute )?summon/i;
const CHANGED_POSITION =
  /(?:when|if)\b[^.;:]{0,180}?\b(?:is|are) changed (?:from [^.;:]{0,40} )?to [^.;:]{0,30}position/i;
// The card's own chain_ask moments, the default moments of a mod card, or null (the game's rules decide).
const ownMoments = (card) =>
  Array.isArray(card?.chain_ask) && card.chain_ask.length
    ? card.chain_ask
    : card?.mod_card
      ? MOD_CARD_MOMENTS
      : null;
// A mod card without moments that answers one event (Hero Signal, "When a monster you control is destroyed by battle"):
// the core lists it only right after that event, so it asks whenever it is listed (Discord, QueenHazel 2026-12-11: Hero
// Signal from a mod never asked on Chain sometimes). Read from its script (an activation on an EVENT_ other than
// EVENT_FREE_CHAIN) or from its text. Block cards' scripts hold no SetCode, so their text decides.
const EVENT_TEXT =
  /(?:when|if)\b[^.;:]{0,180}?(?:destroyed|sent to the (?:gy|graveyard)|leaves the field|banished|takes? (?:battle |effect )?damage|inflicts? (?:battle )?damage|draws?\b|gains? (?:life points|lp)|returned to the hand)/i;
const answersEvent = (card, script) =>
  /SetCode\(\s*EVENT_(?!FREE_CHAIN)/.test(script || "") ||
  EVENT_TEXT.test(card?.desc || "");
// true or false when every choice has its own moments (or one of them matches), null to use the game's rules; with
// cards of both kinds, the game's rules decide for the others.
// `prompt` is the SELECT_CHAIN message. For choices that name chain_ask moments: true if one fits now; false if all such
// cards were checked and none fit; null if no choice names moments. Other choices fall back to the normal rules.
function ownChainMoments(prompt, activeChain, context) {
  let own = 0;
  const rest = [];
  const timing =
      Number(prompt.hint_timing || 0) | Number(prompt.hint_timing_other || 0),
    phase = Number(context.phase || 0);
  const mine =
    context.turnPlayer === undefined
      ? null
      : context.turnPlayer === prompt.player;
  for (const choice of prompt.selects) {
    const card = context.card?.(choice.code),
      moments = ownMoments(card);
    if (!moments) {
      rest.push(choice);
      continue;
    }
    own++;
    if (moments === MOD_CARD_MOMENTS && NEGATES_SUMMON.test(card.desc || ""))
      return true;
    const turn = card.chain_ask_turn;
    if (
      mine !== null &&
      ((turn === "mine" && !mine) || (turn === "theirs" && mine))
    )
      continue;
    if (
      moments.some((moment) =>
        CHAIN_MOMENTS[moment]?.(timing, activeChain, phase, mine),
      )
    )
      return true;
    if (
      moments === MOD_CARD_MOMENTS &&
      answersEvent(card, context.script?.(choice.code))
    )
      return true;
  }
  if (!own) return null;
  return rest.length
    ? chainWindowAllowed(
        { ...prompt, selects: rest },
        "sometimes",
        activeChain,
        context,
      )
    : false;
}
// Dec 24: true if a SetHintTiming in the script names TIMING_END_PHASE for the opponent's turn (its second argument, or
// its only one, which covers both turns).
export function endPhaseHint(script) {
  for (const hint of String(script || "").matchAll(
    /SetHintTiming\(([^)]*)\)/g,
  )) {
    const args = hint[1].split(",");
    if (/\bTIMING_END_PHASE\b/.test(args[args.length - 1])) return true;
  }
  return false;
}
// Should this chain window be shown to the player? mode is the Chain setting: 'always', 'never' or 'sometimes'.
// Forced windows always show. `context` supplies card(code), script(code), phase, turnPlayer and attackers.
export function chainWindowAllowed(
  prompt,
  mode,
  activeChain = [],
  context = {},
) {
  if (prompt?.forced || mode === "always") return true;
  if (mode === "never") return false;
  // The core uses 0x7f for optional trigger-effect selection, including effects
  // after a Special Summon resolves. These are decisions, not empty timing windows: a trigger not taken now is gone.
  // So they ask before any card's own Sometimes rule below (Discord 2026-11-25, Butterfly Dagger - Elma on Chain
  // sometimes: Blast with Chain's "if destroyed while equipped" trigger fell under its battle-only rule and was passed).
  if (prompt?.spe_count === OPTIONAL_TRIGGERS && prompt.selects?.length)
    return true;
  // A mod card's own moments (Mod Maker, user 2026-12-10: "modify when the game asks to chain on chain sometimes to your
  // custom cards ... Allow players to choose multiple"). Cards without "chain_ask" keep the rules below.
  if (mode === "sometimes" && prompt?.selects?.length) {
    const own = ownChainMoments(prompt, activeChain, context);
    if (own !== null) return own;
  }
  // These effects have important optional timing windows which the core's
  // Sometimes mask does not expose consistently across platforms. The core
  // still supplies only currently legal choices, so honoring these cards here
  // does not create an illegal activation window. Numinous Healer is only legal right after its owner takes
  // damage, so the player is offered it every time (user request 2026-11-03). Drop Off is only legal right after the
  // opponent's normal draw (Discord, 2026-11-23: it never asked on Chain sometimes). Attack and Receive is only legal
  // right after you take damage, battle or effect (Discord, 2026-11-24: not offered after Hinotama). Appropriate (a
  // Continuous Trap) is only legal right after the opponent draws outside the Draw Phase; as a Continuous Trap it fell
  // through every rule below, so Chain sometimes passed it (flag Dec 11, 5e2ca312: Card of Safe Return's draws).
  const sometimesExceptions = new Set([
    "Pinch Hopper",
    "Hannibal Necromancer",
    "Dark Scorpion - Cliff",
    "Hydrogeddon",
    "Spell Shield Type-8",
    "Michizure",
    "Numinous Healer",
    "Drop Off",
    "Attack and Receive",
    "Appropriate",
  ]);
  if (
    mode === "sometimes" &&
    (prompt?.selects || []).some((choice) =>
      sometimesExceptions.has(context.card?.(choice.code)?.name),
    )
  )
    return true;
  // Kunai with Chain answers an attack, a summon or an activation; its text matches the timing words below in
  // every window, so it waits for those events (Discord 2026-10-29: "Chain sometimes" asked too often).
  // De-Fusion's "if all the Fusion Materials ... Fusion Summon are in your GY" matched the timing words too, so it asked
  // in every window while a Fusion Monster was on the field (Discord, Sigma, 2026-11-29). It answers a summon, an attack
  // or a chain (saving your Fusion Monster from removal), like Kunai with Chain.
  const eventOnly = new Set(["Kunai with Chain", "De-Fusion"]),
    selects = prompt?.selects || [];
  if (
    mode === "sometimes" &&
    selects.length &&
    selects.every((choice) => eventOnly.has(context.card?.(choice.code)?.name))
  ) {
    const timing =
      Number(prompt?.hint_timing || 0) | Number(prompt?.hint_timing_other || 0);
    return (
      !!(
        timing &
        (Timing.SUMMON | Timing.SPSUMMON | Timing.FLIPSUMMON | Timing.ATTACK)
      ) || activeChain.length > 0
    );
  }
  // Fairy Box and Half or Nothing are legal through the whole Battle Phase, but only matter once an attack is declared
  // (Discord 2026-11-03: they asked too often).
  const attackOnly = new Set(["Fairy Box", "Half or Nothing"]);
  if (
    mode === "sometimes" &&
    selects.length &&
    selects.every((choice) => attackOnly.has(context.card?.(choice.code)?.name))
  )
    return !!(
      (Number(prompt?.hint_timing || 0) |
        Number(prompt?.hint_timing_other || 0)) &
      Timing.ATTACK
    );
  // Limiter Removal's text ends with "During the End Phase of this turn, destroy those monsters", which the timing words
  // below read as a reason to ask in every window (Discord 2026-11-11: Chain Sometimes asked for it all the time). It
  // matters around a battle: it asks when an attack is declared, in the Damage Step, and in answer to a chain.
  // Juragedo's field effect (Tribute it: another monster gains 1000 ATK) is legal in almost every window too (Discord
  // 2026-11-15: it asked at every step); it matters in the same battle windows.
  // Blast with Chain (+500 ATK equip; its "if destroyed" text matched every window, Discord 2026-11-16) belongs here too.
  // Plant Food Chain (+500 ATK equip Trap) has the same "if destroyed" text: it asked in every window except the attack
  // declaration, which the Damage Step stat-Trap rule below suppressed (Discord, Prunk44, 2026-11-29: "Chain sometimes fix plz").
  const battleBoost = new Set([
    "Limiter Removal",
    "Juragedo",
    "Blast with Chain",
    "Plant Food Chain",
  ]);
  if (
    mode === "sometimes" &&
    selects.length &&
    selects.every((choice) =>
      battleBoost.has(context.card?.(choice.code)?.name),
    )
  )
    return (
      !!(
        (Number(prompt?.hint_timing || 0) |
          Number(prompt?.hint_timing_other || 0)) &
        (Timing.ATTACK | Timing.DAMAGE_STEP)
      ) || activeChain.length > 0
    );
  // A Feint Plan only asks during the opponent's Battle Phase (user request 2026-11-04).
  if (
    mode === "sometimes" &&
    selects.length &&
    selects.every(
      (choice) => context.card?.(choice.code)?.name === "A Feint Plan",
    )
  )
    return (
      context.turnPlayer !== undefined &&
      context.turnPlayer !== prompt?.player &&
      !!(Number(context.phase || 0) & BATTLE_PHASE_STEPS)
    );
  // Traps that change ATK/DEF and can be activated in the Damage Step ask there rather than at the attack declaration, so a
  // face-down monster that is flipped by the attack can be chosen (Discord 2026-11-05: Castle Walls). Continuous Traps such
  // as Mirror Wall only act on later attacks, so they keep the attack declaration.
  if (mode === "sometimes" && selects.length && !activeChain.length) {
    // A non-Continuous Trap whose script can be activated in the Damage Step and changes ATK or DEF.
    const statTrap = (choice) => {
      const type = Number(context.card?.(choice.code)?.data?.type || 0),
        script = context.script?.(choice.code) || "";
      return (
        !!(type & TYPE_TRAP) &&
        !(type & TYPE_CONTINUOUS) &&
        script.includes("EFFECT_FLAG_DAMAGE_STEP") &&
        script.includes("EVENT_FREE_CHAIN") &&
        (/CATEGORY_(?:ATK|DEF)CHANGE/.test(script) ||
          (script.includes("StatChangeDamageStepCondition") &&
            !script.includes("EVENT_ATTACK_ANNOUNCE")))
      );
    };
    // Metalmorph is an equip (no ATK/DEF category) but uses the core's Damage Step stat-change condition: it asks in the
    // Damage Step too, so its 300 DEF can save a flipped monster (Discord 2026-11-17). Kunai with Chain also answers the
    // attack declaration (EVENT_ATTACK_ANNOUNCE), so it keeps that window.
    const timing =
      Number(prompt?.hint_timing || 0) | Number(prompt?.hint_timing_other || 0);
    if (timing & Timing.DAMAGE_STEP && selects.some(statTrap)) return true;
    // Quick-Play Spells with the same Damage Step stat change (Rush Recklessly) ask there too, after a face-down monster is
    // flipped by the attack; they keep the attack declaration as well (review Dec 22, Discord TricMagic: never offered there).
    const statQuick = (choice) => {
      const type = Number(context.card?.(choice.code)?.data?.type || 0),
        s = context.script?.(choice.code) || "";
      return (
        !!(type & 2) &&
        !!(type & 0x10000) &&
        s.includes("EFFECT_FLAG_DAMAGE_STEP") &&
        s.includes("EVENT_FREE_CHAIN") &&
        (/CATEGORY_(?:ATK|DEF)CHANGE/.test(s) ||
          s.includes("StatChangeDamageStepCondition"))
      );
    };
    if (timing & Timing.DAMAGE_STEP && selects.some(statQuick)) return true;
    if (
      timing & Timing.ATTACK &&
      !(timing & Timing.DAMAGE_STEP) &&
      selects.every(statTrap)
    )
      return false;
  }
  // Threatening Roar stops attacks, so it needs a window before the Battle Phase: the end of the opponent's Main Phase 1,
  // while they have a monster that could attack. Shadow Spell ("cannot attack") too: at the attack declaration it is too
  // late, the declared attack still happens (user, 2026-11-25, after a Tag flag where it was).
  const preAttack = new Set(["Threatening Roar", "Shadow Spell"]);
  if (
    mode === "sometimes" &&
    context.turnPlayer !== undefined &&
    context.turnPlayer !== prompt?.player &&
    context.phase === PHASE_MAIN1 &&
    context.attackers !== 0 &&
    (Number(prompt?.hint_timing || 0) |
      Number(prompt?.hint_timing_other || 0)) &
      Timing.MAIN_END &&
    selects.some((choice) => preAttack.has(context.card?.(choice.code)?.name))
  )
    return true;
  // Summon negation (The Selection, Horn of Heaven: "negate the Summon", no "when" in the text) is legal only in the
  // window while a monster is being summoned, which the core sends with no timing bits, so nothing below caught it and
  // Chain sometimes passed it silently (Discord, Lexi, 2026-11-22: The Selection never asked against Summoned Skull).
  if (
    mode === "sometimes" &&
    selects.some((choice) =>
      NEGATES_SUMMON.test(context.card?.(choice.code)?.desc || ""),
    )
  )
    return true;
  // A card that answers a battle position change (Tragedy: "When a face-up Attack Position monster(s) your opponent controls
  // is changed to face-up Defense Position") is listed only right after one, which the core marks with the POS_CHANGE
  // timing; no text rule below matched it, so Chain sometimes passed it (flag c707fc59, Dec 16: Pyramid Turtle went to
  // Defense Position next to 3 Set monsters and Tragedy never asked).
  if (
    mode === "sometimes" &&
    (Number(prompt?.hint_timing || 0) |
      Number(prompt?.hint_timing_other || 0)) &
      Timing.POS_CHANGE &&
    selects.some((choice) =>
      CHANGED_POSITION.test(context.card?.(choice.code)?.desc || ""),
    )
  )
    return true;
  // A face-up Continuous Trap whose effect starts in a phase ("During your Standby Phase: You can ...") is listed in that
  // phase's window as an optional trigger: not taken there, it is gone for the turn. The Continuous Trap rule below passed
  // it, so it only ever asked on Always chain (Discord #bugs, smloader, Dec 17: a randomized "Frozen Soul").
  if (mode === "sometimes" && selects.length) {
    const timing =
        Number(prompt?.hint_timing || 0) |
        Number(prompt?.hint_timing_other || 0),
      phase = Number(context.phase || 0);
    const now = {
      draw: !!(timing & Timing.DRAW_PHASE) || phase === 1,
      standby: !!(timing & Timing.STANDBY_PHASE) || phase === 2,
      end: !!(timing & Timing.END_PHASE) || phase === 0x200,
    };
    // A Set one ("During your opponent's Standby Phase, toss a coin": Tour of Doom) asks in that phase of the turn its text
    // names, so it is face-up before the effect applies; the Continuous Trap rule below only asked at their End Phase, a
    // turn late (flag Dec 20, 1c4dd77f).
    const mine =
      context.turnPlayer === undefined
        ? null
        : context.turnPlayer === prompt.player;
    if (
      selects.some((choice) => {
        const c = context.card?.(choice.code),
          type = Number(c?.data?.type || 0);
        if (!(type & 4) || !(type & 0x20000)) return false;
        const at =
          /\bduring (the |your |your opponent[’']s |either player[’']s |each )?(draw|standby|end) phase\b/i.exec(
            c?.desc || "",
          );
        if (!at || !now[at[2].toLowerCase()]) return false;
        if (Number(choice.position) & 5) return true;
        const whose = (at[1] || "").toLowerCase();
        return (
          mine === null ||
          (whose.startsWith("your opponent")
            ? !mine
            : whose === "your "
              ? mine
              : true)
        );
      })
    )
      return true;
    // Any card whose script has an optional trigger for this phase (EVENT_PHASE|PHASE_STANDBY with TRIGGER_O) is listed
    // here as that trigger, whatever its text says (flag Dec 20, 6bd84fa5: Silent Swordsman LV5's "During your next
    // Standby Phase after ..." matched no text rule, so beside Set cards Chain sometimes passed it and LV7 never came).
    const phases = ["DRAW", "STANDBY", "END"].filter(
      (p) => now[p.toLowerCase()],
    );
    if (
      phases.length &&
      selects.some((choice) => {
        const s = context.script?.(choice.code) || "";
        return (
          s.includes("TRIGGER_O") &&
          phases.some((p) =>
            new RegExp(`EVENT_PHASE\\s*[|+]\\s*PHASE_${p}\\b`).test(s),
          )
        );
      })
    )
      return true;
  }
  // The core supplies only legal activations, including the final response window
  // before a phase closes. Continuous Traps retain the existing Sometimes policy:
  // their text often describes a later effect, not a restriction on setting up the Trap.
  if (
    (prompt?.selects || []).some((choice) => {
      const card = context.card?.(choice.code),
        type = Number(card?.data?.type || 0);
      // "When a monster(s) is Set" (Shadow of Eyes) is offered only right after a Set (Discord 2026-11-09: it never asked).
      // Metalmorph follows general response windows rather than text-specific timing.
      if (card?.name === "Metalmorph") return false;
      if (type & TYPE_TRAP && type & TYPE_CONTINUOUS) return false;
      return /(?:during (?:the |your |your opponent[’']s |either player's |each )?(?:damage step|damage calculation|draw phase|standby phase|end phase|battle phase|main phase(?: [12])?)|(?:when|if) [^.;:]{0,180}(?:summon|declares? an attack|destroyed|sent to the|inflicts?|takes? (?:battle|effect) damage|(?:is|are) set\b))/i.test(
        card?.desc || "",
      );
    })
  )
    return true;
  // The core reports separate timing masks for the responding player and opponent.
  const timing =
    Number(prompt?.hint_timing || 0) | Number(prompt?.hint_timing_other || 0);
  const opponentEnd =
    context.turnPlayer !== undefined &&
    context.turnPlayer !== prompt?.player &&
    (context.phase === PHASE_END || !!(timing & Timing.END_PHASE));
  if (
    opponentEnd &&
    (prompt.selects || []).some((choice) => {
      const card = context.card?.(choice.code),
        type = Number(card?.data?.type || 0),
        text = card?.desc || "";
      const continuousTrap = !!(type & TYPE_TRAP) && !!(type & TYPE_CONTINUOUS);
      // A face-down Spell that is not a Quick-Play is only listed here under Spell Sanctuary (shadow relic, 2026-11-19), which
      // gives Set Spells Quick-Play timing: Harpie's Feather Duster or Heavy Storm then ask like Mystical Space Typhoon.
      const setSpell =
        !!(type & TYPE_SPELL) &&
        choice.location === 0x08 &&
        !(Number(choice.position) & POS_FACEUP);
      const removal =
        (type & TYPE_TRAP ||
          (type & TYPE_SPELL && type & TYPE_QUICKPLAY) ||
          setSpell) &&
        /(destroy|banish|return)/i.test(text) &&
        /(spell|trap|cards? on the field)/i.test(text);
      // flag Dec 7 (167750dc18, Tag): Jar of Greed ("Draw 1 card.") was never offered on the opponent's turn, so it could only
      // be used on your own. A Set card that just draws (Jar of Greed, Reckless Greed, Legacy of Yata-Garasu) asks in their End Phase.
      const draw =
        (type & TYPE_TRAP ||
          (type & TYPE_SPELL && type & TYPE_QUICKPLAY) ||
          setSpell) &&
        /(?:^|●\s*)draw \d+ cards?\b/i.test(text);
      // Spell Sanctuary (Discord, 2026-12-13: "Normal Spells don't work on the opponent's turn"): on Chain sometimes a Set
      // Normal, Continuous, Equip or Field Spell was only offered after a summon, an attack or a chain, so Monster Reborn or
      // Swords of Revealing Light never came up in a quiet turn. Every one now asks once more, at their End Phase.
      const sanctuarySpell = setSpell && !(type & 0x10000);
      // Dec 24 (flag 1b7bbb56): a Set Scapegoat never asked in the opponent's End Phase, its classic moment. A card whose
      // script hints the End Phase for the opponent's turn (SetHintTiming(0,TIMING_END_PHASE)) asks there.
      const endHint = endPhaseHint(context.script?.(choice.code));
      return continuousTrap || removal || draw || sanctuarySpell || endHint;
    })
  )
    return true;
  return (
    !!(
      timing &
      (Timing.SUMMON | Timing.SPSUMMON | Timing.FLIPSUMMON | Timing.ATTACK)
    ) || activeChain.length > 0
  );
}

// A face-down Spell/Trap listed without an effect description is a plain card activation, which is always
// optional. A forced window lists those beside the mandatory trigger (Cure Mermaid's Standby next to a set
// Mirror Wall), so the player saw the Trap as forced. With exactly one other entry, that one is mandatory.
const SZONE = 0x08;
// A face-down Spell/Trap listed without an effect description is a plain card activation, which is always
// optional. A forced window lists those beside the mandatory trigger (Cure Mermaid's Standby next to a set
// Mirror Wall), so the player saw the Trap as forced. With exactly one other entry, that one is mandatory.
// A face-down card (position & POS_FACEUP is 0) in the Spell & Trap Zone with description '0' is a plain card activation.
const optionalActivation = (choice) =>
  choice?.location === SZONE &&
  !(Number(choice.position) & POS_FACEUP) &&
  String(choice.description ?? "") === "0";
// Flag Dec 15 (Discord, real birb: two Steel Scorpions asked "Activate · Steel Scorpion" twice every End Phase): several
// forced triggers of the same card with the same effect text, all in the Graveyard or banished, have no place on the board
// and nothing to tell apart, so there is no order for the player to pick; the first one goes.
const OFF_BOARD = 0x10 | 0x20;
const interchangeable = (m) => {
  const s = m.selects || [];
  return (
    s.length > 1 &&
    s.every(
      (c) =>
        c &&
        Number(c.code) &&
        c.code === s[0].code &&
        String(c.description ?? "") === String(s[0].description ?? "") &&
        Number(c.controller) === Number(s[0].controller) &&
        Number(c.location) & OFF_BOARD &&
        !(Number(c.location) & ~OFF_BOARD),
    )
  );
};
// Discord Dec 19 #20 (real birb, Dec 16): Infernalqueen Archfiend asked "Gain ATK" or "Effect 2" (its 500 LP Standby payment,
// a continuous effect with no text of its own) every Standby Phase. One card in one zone with one described mandatory trigger
// and the rest text-less continuous effects of the same phase: the trigger goes first. That is never worse for its
// controller (paying first could destroy the card before its trigger), and the payment follows on its own.
const ownPhaseOrder = (m) => {
  const s = m.selects || [],
    first = s[0];
  if (
    s.length < 2 ||
    Number(m.spe_count) ||
    !s.every(
      (c) =>
        c &&
        Number(c.code) &&
        c.code === first.code &&
        Number(c.controller) === Number(first.controller) &&
        Number(c.location) === Number(first.location) &&
        Number(c.sequence) === Number(first.sequence) &&
        Number(c.location) & 0x0c,
    )
  )
    return null;
  const described = s
    .map((c, i) => (String(c.description ?? "0") !== "0" ? i : -1))
    .filter((i) => i >= 0);
  return described.length === 1 ? described[0] : null;
};
// Index of the one mandatory entry in a forced window, or null when it is not exactly one of several.
function soleMandatory(prompt) {
  if (prompt.forced && interchangeable(prompt)) return 0;
  if (prompt.forced) {
    const own = ownPhaseOrder(prompt);
    if (own !== null) return own;
  }
  const left = (prompt.selects || [])
    .map((c, i) => ({ c, i }))
    .filter((entry) => !optionalActivation(entry.c));
  return left.length === 1 && prompt.selects.length > 1 ? left[0].i : null;
}

// Relic triggers (user, 2026-11-17) are run effects registered with the duel, with no card behind them (code 0,
// location 0). They have no place on the board to tap, so they always activate first; the player's own cards
// come back in the next chain window. Before this a forced Standby relic trigger next to Unity in hand showed only
// Unity, so the player had to activate it.
// Index of the first relic trigger entry (no card code, no location), or -1.
export const relicTriggerIndex = (prompt) =>
  (prompt?.selects || []).findIndex(
    (choice) => !Number(choice?.code) && !Number(choice?.location),
  );
// The answer to give at once when nothing is left to decide, or null when the player must choose.
export function mandatoryChainResponse(prompt) {
  if (prompt?.type !== Message.SELECT_CHAIN) return null;
  const relic = relicTriggerIndex(prompt);
  if (relic >= 0) return { type: Response.SELECT_CHAIN, index: relic };
  if (!prompt.forced) return null;
  const total = prompt.selects?.length || 0,
    optional = Number(prompt.spe_count) || 0;
  if (total > 1 && optional === total - 1)
    return { type: Response.SELECT_CHAIN, index: 0 };
  const index = soleMandatory(prompt);
  return index === null ? null : { type: Response.SELECT_CHAIN, index };
}
// Cancel on a forced chain window (user, 2026-11-19) is never greyed out: it activates the effect that has to activate,
// as if the player had picked it. That is the sole mandatory trigger when one is known, otherwise the first listed entry
// that is not a plain card activation. The core lists a forced window by effect id, mandatory effects first (ocgcore
// processor.cpp phase and SEGOC windows), so that entry is a mandatory one. With several mandatory triggers the core asks
// again for the rest, so Cancel keeps resolving them one at a time.
// What pressing Cancel does in a forced window (see the note above).
export function forcedCancelResponse(prompt) {
  const known = mandatoryChainResponse(prompt);
  if (known) return known;
  if (
    prompt?.type !== Message.SELECT_CHAIN ||
    !prompt.forced ||
    !prompt.selects?.length
  )
    return null;
  return {
    type: Response.SELECT_CHAIN,
    index: Math.max(
      0,
      prompt.selects.findIndex((choice) => !optionalActivation(choice)),
    ),
  };
}

// Only collapse prompts with no timing/order decision left to make. The optional activations of a forced
// window come back in the next chain window, after the mandatory trigger starts the chain.
// M and R are the message and response enums; skipOptional answers "no chain" for optional windows. Player 0 only.
export function automaticChainResponse(prompt, skipOptional, M, R) {
  if (prompt?.player !== 0 || prompt.type !== M.SELECT_CHAIN) return null;
  const relic = relicTriggerIndex(prompt);
  if (relic >= 0) return { type: R.SELECT_CHAIN, index: relic };
  if (prompt.forced && prompt.selects?.length === 1)
    return { type: R.SELECT_CHAIN, index: 0 };
  if (prompt.forced) {
    const index = soleMandatory(prompt);
    if (index !== null) return { type: R.SELECT_CHAIN, index };
  }
  if (!prompt.forced && skipOptional)
    return { type: R.SELECT_CHAIN, index: null };
  return null;
}

// The core's Type bits in order (RACE_WARRIOR = 1 ... RACE_ILLUSION), as feedback-ui.js monsterTypes.
const LIVE_TYPES = [
  "Warrior",
  "Spellcaster",
  "Fairy",
  "Fiend",
  "Zombie",
  "Machine",
  "Aqua",
  "Pyro",
  "Rock",
  "Winged Beast",
  "Plant",
  "Insect",
  "Thunder",
  "Dragon",
  "Beast",
  "Beast-Warrior",
  "Dinosaur",
  "Fish",
  "Sea Serpent",
  "Reptile",
  "Psychic",
  "Divine-Beast",
  "Creator God",
  "Wyrm",
  "Cyberse",
  "Illusion",
];
// Merges the engine's live values (attack, level, Type, Attribute bit masks) over the card's printed data.
export function liveCardFacts(base, live, cards) {
  const attributes = {
    1: "EARTH",
    2: "WATER",
    4: "FIRE",
    8: "WIND",
    16: "LIGHT",
    32: "DARK",
    64: "DIVINE",
  };
  const attribute =
    typeof live.attribute === "number"
      ? Object.entries(attributes)
          .filter(([bit]) => live.attribute & Number(bit))
          .map(([, name]) => name)
          .join(" / ") || base.attribute
      : live.attribute || base.attribute;
  // Only monsters have a live Type. Spells and Traps keep their own subtype (race 0 would match the first such card).
  let race =
    base.data?.type & TYPE_MONSTER
      ? cards.find(
          (card) =>
            card.data?.type & TYPE_MONSTER &&
            card.race &&
            String(card.data?.race) === String(live.race),
        )?.race || base.race
      : base.race;
  // Discord Dec 19 #49 (Deds): a monster with several Types (Genetic Override gives every one) showed only its printed Type.
  // They are listed like several Attributes ("Warrior / Spellcaster / ...").
  if (base.data?.type & 1) {
    let bits = 0n;
    try {
      bits = BigInt(live.race ?? 0);
    } catch {}
    if (bits & (bits - 1n))
      race =
        LIVE_TYPES.filter((_, i) => bits & (1n << BigInt(i))).join(" / ") ||
        race;
  }
  return {
    ...base,
    attribute,
    race,
    atk: live.attack ?? base.atk,
    defense: live.defense ?? base.defense,
    level: live.level ?? base.level,
    data: {
      ...base.data,
      race: live.race ?? base.data.race,
      attribute: live.attribute ?? base.data.attribute,
    },
  };
}

// The engine already rolled; this only controls presentation, never the result. kind 'wheel' is Time Wizard's coin.
// Resolves true when the player taps Start, false if the duel moved on (isCurrent() went false) first.
export function waitForTossStart(field, kind, isCurrent) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "toss-start";
  button.setAttribute(
    "aria-label",
    `Start ${kind === "wheel" ? "wheel spin" : kind === "coin" ? "coin toss" : "dice roll"}`,
  );
  button.innerHTML =
    (kind === "wheel"
      ? wheelMarkup()
      : toss3DMarkup(kind, [kind === "coin" ? 1 : 5])) +
    "<strong>Press to start</strong>";
  field.append(button);
  return new Promise((resolve) => {
    const finish = (value) => {
      observer.disconnect();
      button.removeEventListener("click", start);
      button.remove();
      resolve(value);
    };
    const start = (event) => {
      event.stopPropagation();
      finish(isCurrent());
    };
    const observer = new MutationObserver(() => {
      if (!button.isConnected || !isCurrent()) finish(false);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    button.addEventListener("click", start, { once: true });
    button.focus({ preventScroll: true });
  });
}

// Markup for the "waiting for teammate/opponent" notice in Tag and Ultimate Collector duels, or ''.
export function collectorResponseOverlay(snapshot, isCollector) {
  if (snapshot?.finished || !snapshot?.tag) return "";
  const tag = snapshot.tag,
    teammate = tag.waitingForPartner,
    opponent =
      tag.waitingForOpponent && (isCollector ? snapshot.player === 0 : true);
  if (!teammate && !opponent) return "";
  const who = teammate ? "teammate" : "opponent";
  return `<div class="collector-response-wait" role="status" aria-live="polite"><span aria-hidden="true">⌛</span><span><strong>Waiting for ${who}…</strong><small>Your ${who} is choosing a response.</small></span></div>`;
}

// True when a hand pick lists every card a reveal showed, so the separate reveal window can be skipped.
// Amazoness Chain Master reveals the whole hand but picks only monsters, so its reveal is shown.
// Cards are matched by "controller:location:sequence".
export function revealInPick(cards, selects = []) {
  const key = (card) => `${card.controller}:${card.location}:${card.sequence}`,
    listed = new Set(selects.map(key));
  return (cards || []).every((card) => listed.has(key(card)));
}
// "Question": "When activating this card, your opponent cannot check cards in the Graveyard" (user Nov 28, CITYDRIVER; Discord
// Dec 21: still open in Draft). While its name is asked, the asked player cannot open the other player's Graveyard (showPile).
export function questionHidesGrave(duel, player) {
  const m = duel?.pending;
  return (
    !!m &&
    m.type === Message.ANNOUNCE_CARD &&
    m.player !== player &&
    duel.name?.(duel.effect?.code) === "Question"
  );
}
