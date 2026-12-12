// CPU hints from mods (mod-cpu.js puts them on the duel data as data[id].cpu): how the CPU plays a mod's card, or a
// game card a mod changes. smart_policy.js asks here first: activation() for when to activate, and wrap() over the
// decisions duel.js reads (Set or not, Summon position, targets, Tribute and discard fodder, combo lines).
// With no hint in the duel data (every duel without such a mod) cpuHints returns NONE and nothing changes. With hints,
// each decision is one property lookup on the card's data, plus the hint's conditions when it has some.
const NONE = { activation: () => null, wrap: api => api };
const SELECT_TRIBUTE = 20; // OCG message type: Tribute choices (no target hint there)
const FIRST_EXTRA_SZONE_SEQUENCE = 5; // Spell/Trap Zone sequence 5 and up: the Field Zone and Pendulum Zones
const COMBO_ACTIVATION_SCORE = 110; // a combo step's lowest activation score
// Scores added to or taken from the game's own scores. Each one is larger than the ordinary scores it must outrank.
const NEVER_PICK_PENALTY = 100000; // a kept card or fodder 'never': picked after every other card
const OPPONENT_TARGET_BONUS = 100000; // a `targets` hint: the opponent's cards before ours
const FODDER_FIRST_BONUS = 5000; // fodder 'first' (Tributes)
const TARGET_GROUP_BONUS = 20000; // a `targets` hint's group (face-down, Spell/Trap...) before any ATK difference
const WEAKEST_BASE = 10000; // `targets: weakest`: this minus the ATK, so the lowest ATK scores highest
const SET_ALWAYS_BONUS = 1000;
const COMBO_SUMMON_BONUS = 10000;
const DEFAULT_PRIORITY = 5; // a hint's `priority` when it has none
const PRIORITY_STEP = 100; // summon score per `priority` point
const REMOVE_IT_FIRST_BONUS = 50000; // remove_it 'first': our effects pick that card first
const hintsSeen = new WeakMap();
// True when any card in the duel data has a mod CPU hint; cached per data object.
function hintsIn(data) {
  if (!data || typeof data !== 'object') return false;
  let found = hintsSeen.get(data);
  if (found === undefined) {
    found = false;
    for (const code in data)
      if (data[code]?.cpu) {
        found = true;
        break;
      }
    hintsSeen.set(data, found);
  }
  return found;
}
// Whether the duel data holds any mod hint (one cached lookup per duel data).
export const hasCpuHints = hintsIn;
// The hint layer for one CPU decision: { activation, wrap, holds }, or NONE when the duel data has no hints.
// ctx: the smart_policy view {e,p,L,q,name,data,atk,face,own,enemy,hand,back,theirBack,prompt,planDamage}.
export function cpuHints(ctx) {
  const { e, p, L, face, own, enemy, hand, back, theirBack, prompt } = ctx;
  if (!hintsIn(e.data)) return NONE;
  // The mod hint of a card (looked up by its code), or null.
  const hintOf = card => (card && e.data[card.code]?.cpu) || null;
  const zone = (side, loc) => ctx.q(side, loc);
  // Spell/Trap Zone cards only, without the Field Zone and Pendulum Zones.
  const backrow = list => list.filter(card => (card.sequence ?? 0) < FIRST_EXTRA_SZONE_SEQUENCE).length;
  // True when a face-up card with `code` is on the field: side 'you', 'opponent', or anything else for either.
  const onField = (code, side) =>
    (side === 'opponent' ? [] : [...own, ...back])
      .concat(side === 'you' ? [] : [...enemy, ...theirBack])
      .some(card => card.code === code && face(card));
  // The same for the Graveyards.
  const inGrave = (code, side) =>
    (side === 'opponent' ? [] : zone(p, L.GRAVE))
      .concat(side === 'you' ? [] : zone(1 - p, L.GRAVE))
      .some(card => card.code === code);
  // A count against a condition's min/max; with neither given it means "at least 1".
  const between = (count, condition) =>
    count >= (condition.min ?? (condition.max === undefined ? 1 : 0)) &&
    (condition.max === undefined || count <= condition.max);
  let canWin = null;
  // One hint condition ({k: kind, min, max, ...}): true when it holds right now.
  const test = condition => {
    switch (condition.k) {
      case 'opp_monsters':
        return between(enemy.length, condition);
      case 'own_monsters':
        return between(own.length, condition);
      case 'opp_backrow':
        return between(backrow(theirBack), condition);
      case 'own_backrow':
        return between(backrow(back), condition);
      case 'hand':
        return between(hand.length, condition);
      case 'lp_below':
        return e.lp[p] < condition.n;
      case 'lp_above':
        return e.lp[p] > condition.n;
      case 'opp_lp_below':
        return e.lp[1 - p] < condition.n;
      case 'turn_min':
        return e.turn >= condition.n;
      case 'can_win':
        return (canWin ??= (() => {
          try {
            return e.player === p && ctx.planDamage() >= e.lp[1 - p];
          } catch {
            return false;
          }
        })());
      case 'opp_stronger': {
        const best = Math.max(0, ...own.filter(face).map(ctx.atk));
        return enemy.some(card => face(card) && ctx.atk(card) > best);
      }
      case 'my_turn':
        return e.player === p;
      case 'their_turn':
        return e.player !== p;
      case 'being_attacked':
        return !!e.attackCard && e.attackCard.controller === 1 - p;
      case 'on_field':
        return onField(condition.card, condition.side || 'any');
      case 'in_grave':
        return inGrave(condition.card, condition.side || 'any');
      default:
        return false;
    }
  };
  // True when every condition holds (a condition with `not` must fail instead).
  const holds = list => (list || []).every(condition => !!test(condition) !== !!condition.not);
  // keep: in hand until its conditions hold; with no condition it stays there (only a lethal summon still plays it).
  const held = (hint, card) => !!hint.keep && card.location === L.HAND && !(hint.when?.length && holds(hint.when));
  // Combo lines: "with these on our field, play A, then B...". A step is done once that card was activated this turn or
  // is face-up on our field; the next one not done is played first (before the CPU's own plans, never before lethal).
  const done = code =>
    (e.activationCounts?.get(`${e.turn}:${p}:${code}`) || 0) > 0 ||
    [...own, ...back].some(card => card.code === code && face(card));
  // True when the combo's `with` cards are all face-up on our field.
  const ready = combo => combo.with.every(code => [...own, ...back].some(card => card.code === code && face(card)));
  // The combo whose next step is `card`, or null.
  const comboTurn = card => {
    for (const combo of hintOf(card)?.combos || []) {
      if (!ready(combo)) continue;
      const step = combo.play.indexOf(card.code);
      if (step < 0 || done(card.code)) continue;
      if (combo.play.slice(0, step).every(done)) return combo;
    }
    return null;
  };
  // A later step waits while an earlier one not done yet is still in our hand or on our field.
  const comboWaits = card =>
    (hintOf(card)?.combos || []).some(combo => {
      if (!ready(combo)) return false;
      const step = combo.play.indexOf(card.code);
      if (step <= 0 || done(card.code)) return false;
      return combo.play
        .slice(0, step)
        .some(code => !done(code) && [...hand, ...own, ...back].some(other => other.code === code));
    }) && !comboTurn(card);
  const STEPS = [
    ['activates', 'activate'],
    ['summons', 'summon'],
    ['special_summons', 'special']
  ];
  // At our own idle prompt: the next combo step among the cards we can activate or summon, in the shape comboChoice
  // returns (a line smart_policy plays), or null.
  function comboLine() {
    if (!prompt || !Array.isArray(prompt.summons) || e.player !== p) return null;
    for (const [list, kind] of STEPS)
      for (const [index, card] of (prompt[list] || []).entries()) {
        const hint = hintOf(card);
        if (!hint?.combos || hint.activate === 'never') continue;
        const combo = comboTurn(card);
        if (combo)
          return {
            id: 'mod-combo',
            name: combo.name,
            start: { kind, index, code: card.code },
            payoff: [],
            kept: [],
            lost: [],
            strikers: [],
            gain: 0,
            lethal: false,
            justified: true
          };
      }
    return null;
  }

  // The hint's activation score for `card`: -1 to hold it, a score, or null to let the game decide. While answering a
  // chain (`chain`) combo order is not used.
  function activation(card, chain = false) {
    const hint = hintOf(card);
    if (!hint) return null;
    if (held(hint, card)) return -1;
    if (hint.activate === 'never') return -1;
    if (!chain && hint.combos && comboWaits(card)) return -1;
    if (hint.activate === 'always') return hint.score;
    if (hint.activate === 'when') return holds(hint.when) ? hint.score : -1;
    if (!chain && hint.combos && comboTurn(card)) return Math.max(hint.score, COMBO_ACTIVATION_SCORE);
    return null;
  }

  // Target hints: the card whose effect is resolving chooses cards on the field or in a Graveyard (never costs from the
  // hand, never Tributes). The opponent's cards come first when it can choose either side.
  const TARGET_ORDER = {
    strongest: card => ctx.atk(card),
    weakest: card => WEAKEST_BASE - ctx.atk(card),
    face_down: card => (face(card) ? 0 : TARGET_GROUP_BONUS) + ctx.atk(card),
    face_up: card => (face(card) ? TARGET_GROUP_BONUS : 0) + ctx.atk(card),
    spell_trap: card => (card.location === L.SZONE ? TARGET_GROUP_BONUS : 0) + ctx.atk(card),
    monster: card => (card.location === L.MZONE ? TARGET_GROUP_BONUS : 0) + ctx.atk(card)
  };
  // With a `targets` hint, the resolving card's own picks: the opponent's cards first, ordered by the hint's
  // TARGET_ORDER. Otherwise the game's own score, moved by the candidate's keep/fodder hint.
  function targetScore(base, fxN, candidate, info) {
    const hint = e.effect?.player === p ? hintOf(e.effect) : null;
    if (
      !hint?.targets ||
      !candidate ||
      prompt?.type === SELECT_TRIBUTE ||
      ![L.MZONE, L.SZONE, L.GRAVE].includes(candidate.location)
    ) {
      // The game's own score for this pick (Tributes, costs...); our card's fodder hint moves it (higher is picked first).
      const score = base(fxN, candidate, info),
        ownHint = (candidate?.controller ?? p) === p ? hintOf(candidate) : null;
      if (score === null || score === undefined || !ownHint) return score;
      return ownHint.keep || ownHint.fodder === 'never'
        ? score - NEVER_PICK_PENALTY
        : ownHint.fodder === 'first'
          ? score + FODDER_FIRST_BONUS
          : score;
    }
    const field =
      candidate.location === L.MZONE
        ? zone(candidate.controller, L.MZONE).find(card => card.sequence === candidate.sequence) || candidate
        : candidate;
    return ((candidate.controller ?? p) !== p ? OPPONENT_TARGET_BONUS : 0) + TARGET_ORDER[hint.targets](field);
  }
  const FODDER = { first: -5000, never: 100000 };
  // A card's cost to lose (as a cost or a discard), raised by its keep hint or moved by its fodder hint.
  const keepCost = (card, base) => {
    const hint = hintOf(card);
    if (!hint) return base;
    if (hint.keep) return base + NEVER_PICK_PENALTY;
    return base + (FODDER[hint.fodder] || 0);
  };

  // Wraps smart_policy's decision api: each decision checks the card's hint first, else the game's own answer stands.
  function wrap(api) {
    const wrapped = { ...api };
    wrapped.activation = api.activation;
    wrapped.setAllowed = card => {
      const hint = hintOf(card);
      if (hint) {
        if (hint.set === 'never' || held(hint, card)) return false;
        if (hint.set === 'always') return true;
      }
      return api.setAllowed(card);
    };
    wrapped.setScore = card => {
      const hint = hintOf(card),
        base = api.setScore(card);
      return hint?.set === 'always' ? (Number(base) || 0) + SET_ALWAYS_BONUS : base;
    };
    wrapped.preferSet = card => {
      const hint = hintOf(card);
      if (hint?.summon === 'set' || hint?.summon === 'defense') return true;
      if (hint?.summon === 'attack' || (hint && comboTurn(card))) return false;
      return api.preferSet(card);
    };
    wrapped.saferPosition = card => {
      const hint = hintOf(card);
      if (hint?.summon === 'attack') return true;
      if (hint?.summon === 'set' || hint?.summon === 'defense') return false;
      return api.saferPosition(card);
    };
    wrapped.summonScore = card => {
      const hint = hintOf(card),
        base = api.summonScore(card);
      if (!hint) return base;
      if (held(hint, card) || hint.summon === 'set' || hint.summon === 'defense' || (hint.combos && comboWaits(card)))
        return -1;
      if (comboTurn(card)) return Math.max(0, base) + COMBO_SUMMON_BONUS;
      return hint.summon === 'attack' || hint.priority
        ? Math.max(0, base) + (hint.priority || DEFAULT_PRIORITY) * PRIORITY_STEP
        : base;
    };
    wrapped.summonUtility = card => {
      const hint = hintOf(card);
      if (hint && !held(hint, card) && (hint.summon === 'attack' || comboTurn(card))) return true;
      return api.summonUtility(card);
    };
    wrapped.tributeWorth = (card, setting) => {
      const hint = hintOf(card);
      if (hint && held(hint, card)) return false;
      return api.tributeWorth(card, setting);
    };
    wrapped.position = (n, card) => {
      const hint = hintOf(card);
      if (hint?.summon === 'attack') return true;
      if (hint?.summon === 'defense' || hint?.summon === 'set') return false;
      return api.position(n, card);
    };
    // remove_it on a face-up card of the opponent's: our effects pick it last (never) or first (first), whatever picks them.
    wrapped.targetScore = (fxN, candidate, info) => {
      const score = targetScore(api.targetScore, fxN, candidate, info);
      const removeIt =
        candidate &&
        (candidate.controller ?? p) !== p &&
        face(candidate) &&
        [L.MZONE, L.SZONE].includes(candidate.location)
          ? hintOf(candidate)?.remove_it
          : null;
      return !removeIt || score === null || score === undefined
        ? score
        : removeIt === 'never'
          ? score - NEVER_PICK_PENALTY
          : score + REMOVE_IT_FIRST_BONUS;
    };
    wrapped.tributeAdj = card => {
      const hint = hintOf(card),
        base = api.tributeAdj(card);
      if (!hint) return base;
      return hint.keep || hint.fodder === 'never'
        ? base - NEVER_PICK_PENALTY
        : hint.fodder === 'first'
          ? base + FODDER_FIRST_BONUS
          : base;
    };
    wrapped.expendable = card => keepCost(card, api.expendable(card));
    wrapped.handLoss = card => keepCost(card, api.handLoss(card));
    wrapped.comboChoice = useful => {
      const line = api.comboChoice(useful);
      if (line?.lethal) return line;
      return comboLine() || line;
    };
    return wrapped;
  }
  return { activation, wrap, holds };
}
