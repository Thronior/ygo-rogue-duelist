// Shadow Betting: Destiny Duels the player plays themself (user, 2026-11-29: itch.io feedback "the computer has more fun
// than the player"; "Play Destiny Duels yourself", in both versions, always played). One screen for the standalone app/site and
// the full game: the duel runs in the page on the game's own engine (duel.js MobileDuel), started exactly like a recorded duel
// (idle-bets-sim.js startDuel: same shuffle, seed and character upgrades). The player is always player 0; the CPU answers its
// own prompts with the same AI as in watched duels. Nothing here touches the DOM: the screen is idle-bets.js PlayScreen.
import { M, R, I, B, L } from './engine.js';
import { startDuel } from './idle-bets-sim.js';
import { chainWindowAllowed } from './duel-presentation.js';
export { M, R, I, B, L };
export { boardRow, frameEvents } from './idle-bets-sim.js';

// Starting Life Points of each side when the caller gives none.
const START_LP = 8000;
// Skip stops after this many CPU answers if the duel has not ended.
const MAX_AUTO_STEPS = 20000;
// POS_FACEUP_ATTACK: a monster that can attack.
const POS_FACEUP_ATTACK = 1;
// result(): the winner when nobody won (a tie, or unfinished), and the reason while unfinished.
const NO_WINNER = 2;
const UNFINISHED_REASON = 3;
// Prompts the player never needs to answer by hand (the engine's own default choice): which free zone, card order,
// counters, a type or attribute to declare.
const AUTO_PROMPTS = new Set([
  M.SELECT_PLACE,
  M.SELECT_DISFIELD,
  M.SORT_CARD,
  M.SORT_CHAIN,
  M.SELECT_COUNTER,
  M.ANNOUNCE_RACE,
  M.ANNOUNCE_ATTRIB
]);
// Main Phase lists in the engine message: [message field, response action, button label]. Used by actionsFor and usable.
const IDLE_LISTS = [
  ['summons', I.SELECT_SUMMON, 'Normal Summon'],
  ['special_summons', I.SELECT_SPECIAL_SUMMON, 'Special Summon'],
  ['monster_sets', I.SELECT_MONSTER_SET, 'Set'],
  ['spell_sets', I.SELECT_SPELL_SET, 'Set'],
  ['activates', I.SELECT_ACTIVATE, 'Activate'],
  ['pos_changes', I.SELECT_POS_CHANGE, 'Change position']
];
// Same for the Battle Phase.
const BATTLE_LISTS = [
  ['attacks', B.SELECT_BATTLE, 'Attack'],
  ['chains', B.SELECT_CHAIN, 'Activate']
];
// Two engine card references are the same card when controller, location and sequence match
export const sameCard = (a, b) =>
  !!a && !!b && a.controller === b.controller && a.location === b.location && a.sequence === b.sequence;

// One duel the player plays; wraps the engine and exposes the current prompt.
export class PlayDuel {
  // decks: [{main,extra}] mine first · lp: [mine, theirs] · passives: the character upgrades (idle-bets-model duelMods).
  constructor(engine, { decks, seed, lp = [START_LP, START_LP], passives = '' }) {
    this.engine = engine;
    this.state = startDuel(engine, decks, seed, { lp, passives });
  }
  // The engine prompt waiting for an answer, or null when the duel is over.
  get pending() {
    return this.state.finished ? null : this.state.pending;
  }
  // true when the prompt is for the player (player 0)
  get mine() {
    const prompt = this.pending;
    return !!prompt && prompt.player === 0;
  }
  get done() {
    return !!this.state.finished;
  }
  // Sends an answer to the engine and keeps the new state.
  respond(response) {
    this.state = this.engine.respond(response);
    return this.state;
  }
  // One CPU answer; false when it is the player's turn to answer or the duel is over.
  cpuStep() {
    const prompt = this.pending;
    if (!prompt || prompt.player === 0) return false;
    this.respond(this.engine.auto());
    return true;
  }
  // The player's prompts that answer themselves (AUTO_PROMPTS); true when one was answered.
  // Chain windows use the main game's "Chain sometimes" filter (duel-presentation.js): a window that only matters in rare
  // cases (a phase change with nothing going on) passes by itself instead of asking every time.
  autoMine() {
    const prompt = this.pending;
    if (!prompt || prompt.player !== 0) return false;
    if (prompt.type === M.SELECT_CHAIN && !this.chainAsk(prompt)) {
      this.respond({ type: R.SELECT_CHAIN, index: null });
      return true;
    }
    if (!AUTO_PROMPTS.has(prompt.type)) return false;
    this.respond(this.engine.auto());
    return true;
  }
  // Whether a chain window is worth asking about (true if the check fails).
  chainAsk(prompt) {
    const engine = this.engine;
    try {
      return chainWindowAllowed(prompt, 'sometimes', engine.activeChain || [], {
        turnPlayer: engine.player,
        phase: engine.phase,
        attackers: engine
          .query?.(1 - prompt.player, L.MZONE)
          ?.filter(monster => monster && monster.position & POS_FACEUP_ATTACK).length,
        card: code => engine.cards.get(Number(code)),
        script: code => engine.scripts?.[`c${code}.lua`]
      });
    } catch {
      return true;
    }
  }
  // Skip: the CPU plays both sides to the end.
  finishAuto(limit = MAX_AUTO_STEPS) {
    let count = 0;
    while (!this.state.finished && count++ < limit) this.respond(this.engine.auto());
    return this.result();
  }
  // {winner: 0 | 1 | 2 (tie or unfinished), reason: engine win reason (3 while unfinished), turns}
  result() {
    const finished = this.state.finished;
    return {
      winner: finished && (finished.player === 0 || finished.player === 1) ? finished.player : NO_WINNER,
      reason: finished ? Number(finished.reason) || 0 : UNFINISHED_REASON,
      turns: this.state.turn
    };
  }
  name(code) {
    return this.engine.name(Number(code));
  }
  // What the player can do with one card right now (main phase or battle phase), as buttons.
  actionsFor(card) {
    const prompt = this.pending;
    if (!this.mine || !card) return [];
    const out = [];
    const lists =
      prompt.type === M.SELECT_IDLECMD ? IDLE_LISTS : prompt.type === M.SELECT_BATTLECMD ? BATTLE_LISTS : [];
    const type = prompt.type === M.SELECT_IDLECMD ? R.SELECT_IDLECMD : R.SELECT_BATTLECMD;
    for (const [key, action, label] of lists)
      (prompt[key] || []).forEach((choice, index) => {
        if (!sameCard(choice, card)) return;
        const detail = label === 'Activate' ? this.engine.description(choice.description) : '';
        out.push({ label, detail: detail && detail !== '0' ? detail : '', response: { type, action, index } });
      });
    return out;
  }
  // Every card that has something to do, to light up on the board and in the hand.
  usable() {
    const prompt = this.pending;
    if (!this.mine) return [];
    const lists =
      prompt.type === M.SELECT_IDLECMD ? IDLE_LISTS : prompt.type === M.SELECT_BATTLECMD ? BATTLE_LISTS : [];
    return lists.flatMap(([key]) => prompt[key] || []);
  }
  // Checks a card selection against the prompt's min / max (Tribute counts release_param, Sum uses the engine's check).
  selectValid(indices) {
    const prompt = this.pending;
    if (!prompt) return false;
    if (prompt.type === M.SELECT_SUM) return this.engine.sumValid(prompt, indices);
    const count = indices.reduce(
      (sum, i) => sum + (prompt.type === M.SELECT_TRIBUTE ? prompt.selects[i]?.release_param || 1 : 1),
      0
    );
    return count >= prompt.min && indices.length <= prompt.max && new Set(indices).size === indices.length;
  }
  // Builds the answer for a card selection ("indicies" is the engine's own spelling of the field).
  selectResponse(indices) {
    const prompt = this.pending;
    return {
      type:
        prompt.type === M.SELECT_SUM
          ? R.SELECT_SUM
          : prompt.type === M.SELECT_TRIBUTE
            ? R.SELECT_TRIBUTE
            : R.SELECT_CARD,
      indicies: indices
    };
  }
  // Builds the answer that cancels a selection.
  cancelResponse() {
    const prompt = this.pending;
    return prompt.type === M.SELECT_UNSELECT_CARD
      ? { type: R.SELECT_UNSELECT_CARD, index: null }
      : { ...this.selectResponse([]), indicies: null };
  }
}

// Turns the engine prompt into what the prompt bar shows for the player: {kind,title,text,buttons:[{label,detail,response}],select?}.
// kind: idle · battle (tap cards, plus phase buttons) · choose (buttons only) · select (pick cards) · announce (name a card) · wait.
export function promptModel(play) {
  const prompt = play.pending,
    engine = play.engine;
  if (!prompt || prompt.player !== 0) return { kind: 'wait', title: '', text: '', buttons: [] };
  const name = card => play.name(card.code),
    desc = option => {
      const detail = engine.description(option);
      return detail && detail !== '0' ? detail : '';
    },
    yesNo = type => [
      { label: 'Yes', response: { type, yes: true } },
      { label: 'No', response: { type, yes: false } }
    ];
  switch (prompt.type) {
    case M.SELECT_IDLECMD:
      return {
        kind: 'idle',
        title: 'Your move',
        text: 'Tap a card to use it.',
        buttons: [
          ...(prompt.to_bp
            ? [{ label: 'Battle Phase', response: { type: R.SELECT_IDLECMD, action: I.TO_BP, index: null } }]
            : []),
          ...(prompt.to_ep
            ? [{ label: 'End Turn', response: { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null } }]
            : [])
        ]
      };
    case M.SELECT_BATTLECMD:
      return {
        kind: 'battle',
        title: 'Battle',
        text: 'Tap a monster to attack with it.',
        buttons: [
          ...(prompt.to_m2
            ? [{ label: 'Main Phase 2', response: { type: R.SELECT_BATTLECMD, action: B.TO_M2, index: null } }]
            : []),
          ...(prompt.to_ep
            ? [{ label: 'End Turn', response: { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null } }]
            : [])
        ]
      };
    case M.SELECT_CHAIN:
      return {
        kind: 'choose',
        title: engine.chainDepth ? 'Chain a response?' : 'Activate a card?',
        text: '',
        buttons: [
          ...prompt.selects.map((card, index) => ({
            label: `Activate ${name(card)}`,
            detail: desc(card.description),
            code: card.code,
            response: { type: R.SELECT_CHAIN, index }
          })),
          ...(prompt.forced ? [] : [{ label: 'Don’t activate', response: { type: R.SELECT_CHAIN, index: null } }])
        ]
      };
    case M.SELECT_EFFECTYN:
      return {
        kind: 'choose',
        title: 'Activate an effect?',
        text: `${name(prompt)}${desc(prompt.description) ? ': ' + desc(prompt.description) : ''}`,
        code: prompt.code,
        buttons: yesNo(R.SELECT_EFFECTYN)
      };
    case M.SELECT_YESNO:
      return {
        kind: 'choose',
        title: 'Confirm',
        text: desc(prompt.description) || 'Yes or no?',
        buttons: yesNo(R.SELECT_YESNO)
      };
    case M.SELECT_OPTION:
      return {
        kind: 'choose',
        title: 'Choose an effect',
        text: '',
        buttons: prompt.options.map((option, index) => ({
          label: desc(option) || `Effect ${index + 1}`,
          response: { type: R.SELECT_OPTION, index }
        }))
      };
    case M.SELECT_POSITION:
      return {
        kind: 'choose',
        title: 'Choose a position',
        text: prompt.code ? name(prompt) : '',
        code: prompt.code,
        buttons: [
          [1, 'Attack'],
          [4, 'Defense'],
          [8, 'Face-down Defense'],
          [2, 'Face-down Attack']
        ]
          .filter(([bit]) => prompt.positions & bit)
          .map(([position, label]) => ({ label, response: { type: R.SELECT_POSITION, position } }))
      };
    case M.SELECT_CARD:
    case M.SELECT_TRIBUTE:
    case M.SELECT_SUM: {
      const sum = prompt.type === M.SELECT_SUM;
      return {
        kind: 'select',
        title: prompt.type === M.SELECT_TRIBUTE ? 'Choose tributes' : sum ? 'Choose materials' : 'Choose cards',
        text: sum
          ? `Total needed: ${prompt.amount}${prompt.select_max ? ' or more' : ''}`
          : prompt.min === prompt.max
            ? `Choose ${prompt.min}.`
            : `Choose ${prompt.min} to ${prompt.max}.`,
        buttons: [],
        select: { cards: prompt.selects, sum, cancel: !!prompt.can_cancel }
      };
    }
    case M.SELECT_UNSELECT_CARD:
      return {
        kind: 'choose',
        title: 'Choose cards',
        text: '',
        buttons: [
          ...prompt.select_cards.map((card, index) => ({
            label: name(card),
            code: card.code,
            response: { type: R.SELECT_UNSELECT_CARD, index }
          })),
          ...prompt.unselect_cards.map((card, i) => ({
            label: `Remove ${name(card)}`,
            code: card.code,
            response: { type: R.SELECT_UNSELECT_CARD, index: prompt.select_cards.length + i }
          })),
          ...(prompt.can_finish || prompt.can_cancel
            ? [
                {
                  label: prompt.can_finish ? 'Done' : 'Cancel',
                  response: { type: R.SELECT_UNSELECT_CARD, index: null }
                }
              ]
            : [])
        ]
      };
    case M.ANNOUNCE_CARD:
      return {
        kind: 'announce',
        title: 'Declare a card',
        text: 'Type a card name.',
        buttons: engine
          .choices(prompt)
          .map(choice => ({ label: choice.label, code: choice.code, response: choice.response }))
      };
    case M.ANNOUNCE_NUMBER:
      return {
        kind: 'choose',
        title: 'Declare a number',
        text: '',
        buttons: prompt.options.map((option, index) => ({
          label: String(option),
          response: { type: R.ANNOUNCE_NUMBER, value: index }
        }))
      };
    case M.ROCK_PAPER_SCISSORS:
      return {
        kind: 'choose',
        title: 'Rock, paper, scissors',
        text: '',
        buttons: ['Rock', 'Paper', 'Scissors'].map((label, i) => ({
          label,
          response: { type: R.ROCK_PAPER_SCISSORS, value: i + 1 }
        }))
      };
  }
  // Anything else: the engine's own list of legal answers.
  return {
    kind: 'choose',
    title: 'Choose',
    text: '',
    buttons: engine
      .choices(prompt)
      .map(choice => ({ label: choice.label, code: choice.code, response: choice.response }))
  };
}
