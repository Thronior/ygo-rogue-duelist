// Shadow Betting: Destiny Duels the player plays themself (user, 2026-11-29: itch.io feedback "the computer has more fun
// than the player"; "Play Destiny Duels yourself", in both versions, always played). One screen for the standalone app/site and
// the full game: the duel runs in the page on the game's own engine (duel.js MobileDuel), started exactly like a recorded duel
// (idle-bets-sim.js startDuel: same shuffle, seed and character upgrades). The player is always player 0; the CPU answers its
// own prompts with the same AI as in watched duels. Nothing here touches the DOM: the screen is idle-bets.js PlayScreen.
import { M, R, I, B, L } from "../engine/engine.js";
import { startDuel } from "./idle-bets-sim.js";
import { chainWindowAllowed } from "../duel/duel-presentation.js";
export { M, R, I, B, L };
export { boardRow, frameEvents } from "./idle-bets-sim.js";

// Prompts the player never needs to answer by hand: which free zone, card order, counters, a type or attribute to declare.
const AUTO_PROMPTS = new Set([
  M.SELECT_PLACE,
  M.SELECT_DISFIELD,
  M.SORT_CARD,
  M.SORT_CHAIN,
  M.SELECT_COUNTER,
  M.ANNOUNCE_RACE,
  M.ANNOUNCE_ATTRIB,
]);
const IDLE_LISTS = [
  ["summons", I.SELECT_SUMMON, "Normal Summon"],
  ["special_summons", I.SELECT_SPECIAL_SUMMON, "Special Summon"],
  ["monster_sets", I.SELECT_MONSTER_SET, "Set"],
  ["spell_sets", I.SELECT_SPELL_SET, "Set"],
  ["activates", I.SELECT_ACTIVATE, "Activate"],
  ["pos_changes", I.SELECT_POS_CHANGE, "Change position"],
];
const BATTLE_LISTS = [
  ["attacks", B.SELECT_BATTLE, "Attack"],
  ["chains", B.SELECT_CHAIN, "Activate"],
];
export const sameCard = (a, b) =>
  !!a &&
  !!b &&
  a.controller === b.controller &&
  a.location === b.location &&
  a.sequence === b.sequence;

export class PlayDuel {
  // decks: [{main,extra}] mine first · lp: [mine, theirs] · passives: the character upgrades (idle-bets-model duelMods).
  constructor(engine, { decks, seed, lp = [8000, 8000], passives = "" }) {
    this.engine = engine;
    this.state = startDuel(engine, decks, seed, { lp, passives });
  }
  get pending() {
    return this.state.finished ? null : this.state.pending;
  }
  get mine() {
    const m = this.pending;
    return !!m && m.player === 0;
  }
  get done() {
    return !!this.state.finished;
  }
  respond(response) {
    this.state = this.engine.respond(response);
    return this.state;
  }
  // One CPU answer; false when it is the player's turn to answer or the duel is over.
  cpuStep() {
    const m = this.pending;
    if (!m || m.player === 0) return false;
    this.respond(this.engine.auto());
    return true;
  }
  // The player's prompts that answer themselves (AUTO_PROMPTS); true when one was answered.
  // Chain windows use the main game's "Chain sometimes" filter (duel-presentation.js): a window that only matters in rare
  // cases (a phase change with nothing going on) passes by itself instead of asking every time.
  autoMine() {
    const m = this.pending;
    if (!m || m.player !== 0) return false;
    if (m.type === M.SELECT_CHAIN && !this.chainAsk(m)) {
      this.respond({ type: R.SELECT_CHAIN, index: null });
      return true;
    }
    if (!AUTO_PROMPTS.has(m.type)) return false;
    this.respond(this.engine.auto());
    return true;
  }
  chainAsk(m) {
    const e = this.engine;
    try {
      return chainWindowAllowed(m, "sometimes", e.activeChain || [], {
        turnPlayer: e.player,
        phase: e.phase,
        attackers: e
          .query?.(1 - m.player, L.MZONE)
          ?.filter((c) => c && c.position & 1).length,
        card: (code) => e.cards.get(Number(code)),
        script: (code) => e.scripts?.[`c${code}.lua`],
      });
    } catch {
      return true;
    }
  }
  // Skip: the CPU plays both sides to the end.
  finishAuto(limit = 20000) {
    let n = 0;
    while (!this.state.finished && n++ < limit)
      this.respond(this.engine.auto());
    return this.result();
  }
  result() {
    const f = this.state.finished;
    return {
      winner: f && (f.player === 0 || f.player === 1) ? f.player : 2,
      reason: f ? Number(f.reason) || 0 : 3,
      turns: this.state.turn,
    };
  }
  name(code) {
    return this.engine.name(Number(code));
  }
  // What the player can do with one card right now (main phase or battle phase), as buttons.
  actionsFor(card) {
    const m = this.pending;
    if (!this.mine || !card) return [];
    const out = [];
    const lists =
      m.type === M.SELECT_IDLECMD
        ? IDLE_LISTS
        : m.type === M.SELECT_BATTLECMD
          ? BATTLE_LISTS
          : [];
    const type =
      m.type === M.SELECT_IDLECMD ? R.SELECT_IDLECMD : R.SELECT_BATTLECMD;
    for (const [key, action, label] of lists)
      (m[key] || []).forEach((c, index) => {
        if (!sameCard(c, card)) return;
        const d =
          label === "Activate" ? this.engine.description(c.description) : "";
        out.push({
          label,
          detail: d && d !== "0" ? d : "",
          response: { type, action, index },
        });
      });
    return out;
  }
  // Every card that has something to do, to light up on the board and in the hand.
  usable() {
    const m = this.pending;
    if (!this.mine) return [];
    const lists =
      m.type === M.SELECT_IDLECMD
        ? IDLE_LISTS
        : m.type === M.SELECT_BATTLECMD
          ? BATTLE_LISTS
          : [];
    return lists.flatMap(([key]) => m[key] || []);
  }
  selectValid(indices) {
    const m = this.pending;
    if (!m) return false;
    if (m.type === M.SELECT_SUM) return this.engine.sumValid(m, indices);
    const n = indices.reduce(
      (sum, i) =>
        sum +
        (m.type === M.SELECT_TRIBUTE ? m.selects[i]?.release_param || 1 : 1),
      0,
    );
    return (
      n >= m.min &&
      indices.length <= m.max &&
      new Set(indices).size === indices.length
    );
  }
  selectResponse(indices) {
    const m = this.pending;
    return {
      type:
        m.type === M.SELECT_SUM
          ? R.SELECT_SUM
          : m.type === M.SELECT_TRIBUTE
            ? R.SELECT_TRIBUTE
            : R.SELECT_CARD,
      indicies: indices,
    };
  }
  cancelResponse() {
    const m = this.pending;
    return m.type === M.SELECT_UNSELECT_CARD
      ? { type: R.SELECT_UNSELECT_CARD, index: null }
      : { ...this.selectResponse([]), indicies: null };
  }
}

// What the prompt bar shows for the player's current prompt: {kind,title,text,buttons:[{label,detail,response}],select?}.
// kind: idle · battle (tap cards, plus phase buttons) · choose (buttons only) · select (pick cards) · announce (name a card) · wait.
export function promptModel(play) {
  const m = play.pending,
    e = play.engine;
  if (!m || m.player !== 0)
    return { kind: "wait", title: "", text: "", buttons: [] };
  const name = (c) => play.name(c.code),
    desc = (v) => {
      const d = e.description(v);
      return d && d !== "0" ? d : "";
    },
    yesNo = (type) => [
      { label: "Yes", response: { type, yes: true } },
      { label: "No", response: { type, yes: false } },
    ];
  switch (m.type) {
    case M.SELECT_IDLECMD:
      return {
        kind: "idle",
        title: "Your move",
        text: "Tap a card to use it.",
        buttons: [
          ...(m.to_bp
            ? [
                {
                  label: "Battle Phase",
                  response: {
                    type: R.SELECT_IDLECMD,
                    action: I.TO_BP,
                    index: null,
                  },
                },
              ]
            : []),
          ...(m.to_ep
            ? [
                {
                  label: "End Turn",
                  response: {
                    type: R.SELECT_IDLECMD,
                    action: I.TO_EP,
                    index: null,
                  },
                },
              ]
            : []),
        ],
      };
    case M.SELECT_BATTLECMD:
      return {
        kind: "battle",
        title: "Battle",
        text: "Tap a monster to attack with it.",
        buttons: [
          ...(m.to_m2
            ? [
                {
                  label: "Main Phase 2",
                  response: {
                    type: R.SELECT_BATTLECMD,
                    action: B.TO_M2,
                    index: null,
                  },
                },
              ]
            : []),
          ...(m.to_ep
            ? [
                {
                  label: "End Turn",
                  response: {
                    type: R.SELECT_BATTLECMD,
                    action: B.TO_EP,
                    index: null,
                  },
                },
              ]
            : []),
        ],
      };
    case M.SELECT_CHAIN:
      return {
        kind: "choose",
        title: e.chainDepth ? "Chain a response?" : "Activate a card?",
        text: "",
        buttons: [
          ...m.selects.map((c, index) => ({
            label: `Activate ${name(c)}`,
            detail: desc(c.description),
            code: c.code,
            response: { type: R.SELECT_CHAIN, index },
          })),
          ...(m.forced
            ? []
            : [
                {
                  label: "Don’t activate",
                  response: { type: R.SELECT_CHAIN, index: null },
                },
              ]),
        ],
      };
    case M.SELECT_EFFECTYN:
      return {
        kind: "choose",
        title: "Activate an effect?",
        text: `${name(m)}${desc(m.description) ? ": " + desc(m.description) : ""}`,
        code: m.code,
        buttons: yesNo(R.SELECT_EFFECTYN),
      };
    case M.SELECT_YESNO:
      return {
        kind: "choose",
        title: "Confirm",
        text: desc(m.description) || "Yes or no?",
        buttons: yesNo(R.SELECT_YESNO),
      };
    case M.SELECT_OPTION:
      return {
        kind: "choose",
        title: "Choose an effect",
        text: "",
        buttons: m.options.map((v, index) => ({
          label: desc(v) || `Effect ${index + 1}`,
          response: { type: R.SELECT_OPTION, index },
        })),
      };
    case M.SELECT_POSITION:
      return {
        kind: "choose",
        title: "Choose a position",
        text: m.code ? name(m) : "",
        code: m.code,
        buttons: [
          [1, "Attack"],
          [4, "Defense"],
          [8, "Face-down Defense"],
          [2, "Face-down Attack"],
        ]
          .filter(([p]) => m.positions & p)
          .map(([position, label]) => ({
            label,
            response: { type: R.SELECT_POSITION, position },
          })),
      };
    case M.SELECT_CARD:
    case M.SELECT_TRIBUTE:
    case M.SELECT_SUM: {
      const sum = m.type === M.SELECT_SUM;
      return {
        kind: "select",
        title:
          m.type === M.SELECT_TRIBUTE
            ? "Choose tributes"
            : sum
              ? "Choose materials"
              : "Choose cards",
        text: sum
          ? `Total needed: ${m.amount}${m.select_max ? " or more" : ""}`
          : m.min === m.max
            ? `Choose ${m.min}.`
            : `Choose ${m.min} to ${m.max}.`,
        buttons: [],
        select: { cards: m.selects, sum, cancel: !!m.can_cancel },
      };
    }
    case M.SELECT_UNSELECT_CARD:
      return {
        kind: "choose",
        title: "Choose cards",
        text: "",
        buttons: [
          ...m.select_cards.map((c, index) => ({
            label: name(c),
            code: c.code,
            response: { type: R.SELECT_UNSELECT_CARD, index },
          })),
          ...m.unselect_cards.map((c, i) => ({
            label: `Remove ${name(c)}`,
            code: c.code,
            response: {
              type: R.SELECT_UNSELECT_CARD,
              index: m.select_cards.length + i,
            },
          })),
          ...(m.can_finish || m.can_cancel
            ? [
                {
                  label: m.can_finish ? "Done" : "Cancel",
                  response: { type: R.SELECT_UNSELECT_CARD, index: null },
                },
              ]
            : []),
        ],
      };
    case M.ANNOUNCE_CARD:
      return {
        kind: "announce",
        title: "Declare a card",
        text: "Type a card name.",
        buttons: e
          .choices(m)
          .map((c) => ({ label: c.label, code: c.code, response: c.response })),
      };
    case M.ANNOUNCE_NUMBER:
      return {
        kind: "choose",
        title: "Declare a number",
        text: "",
        buttons: m.options.map((v, index) => ({
          label: String(v),
          response: { type: R.ANNOUNCE_NUMBER, value: index },
        })),
      };
    case M.ROCK_PAPER_SCISSORS:
      return {
        kind: "choose",
        title: "Rock, paper, scissors",
        text: "",
        buttons: ["Rock", "Paper", "Scissors"].map((label, i) => ({
          label,
          response: { type: R.ROCK_PAPER_SCISSORS, value: i + 1 },
        })),
      };
  }
  // Anything else: the engine's own list of legal answers.
  return {
    kind: "choose",
    title: "Choose",
    text: "",
    buttons: e
      .choices(m)
      .map((c) => ({ label: c.label, code: c.code, response: c.response })),
  };
}
