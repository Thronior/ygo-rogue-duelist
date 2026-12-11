// CPU hints from mods (mod-cpu.js puts them on the duel data as data[id].cpu): how the CPU plays a mod's card, or a
// game card a mod changes. smart_policy.js asks here first: activation() for when to activate, and wrap() over the
// decisions duel.js reads (Set or not, Summon position, targets, Tribute and discard fodder, combo lines).
// With no hint in the duel data (every duel without such a mod) cpuHints returns NONE and nothing changes. With hints,
// each decision is one property lookup on the card's data, plus the hint's conditions when it has some.
const NONE = { activation: () => null, wrap: api => api };
const SELECT_TRIBUTE = 20; // OCG message type: Tribute choices (no target hint there)
const present = new WeakMap();
// True when any card in the duel data has a mod CPU hint; cached per data object.
function hintsIn(data) {
  if (!data || typeof data !== 'object') return false;
  let v = present.get(data);
  if (v === undefined) {
    v = false;
    for (const k in data)
      if (data[k]?.cpu) {
        v = true;
        break;
      }
    present.set(data, v);
  }
  return v;
}
// ctx: the smart_policy view {e,p,L,q,name,data,atk,face,own,enemy,hand,back,theirBack,prompt,planDamage}.
// Whether the duel data holds any mod hint (one cached lookup per duel data).
export const hasCpuHints = hintsIn;
// The hint layer for one CPU decision: { activation, wrap, holds }, or NONE when the duel data has no hints.
export function cpuHints(ctx) {
  const { e, p, L, face, own, enemy, hand, back, theirBack, prompt } = ctx;
  if (!hintsIn(e.data)) return NONE;
  // The mod hint of a card (looked up by its code), or null.
  const hintOf = c => (c && e.data[c.code]?.cpu) || null;
  const zone = (side, loc) => ctx.q(side, loc);
  // Spell/Trap Zone cards only: sequence 5 and up are the Field Zone and Pendulum Zones.
  const backrow = list => list.filter(x => (x.sequence ?? 0) < 5).length;
  // True when a face-up card with `code` is on the field: side 'you', 'opponent', or anything else for either.
  const onField = (code, side) =>
    (side === 'opponent' ? [] : [...own, ...back])
      .concat(side === 'you' ? [] : [...enemy, ...theirBack])
      .some(x => x.code === code && face(x));
  // The same for the Graveyards.
  const inGrave = (code, side) =>
    (side === 'opponent' ? [] : zone(p, L.GRAVE))
      .concat(side === 'you' ? [] : zone(1 - p, L.GRAVE))
      .some(x => x.code === code);
  // A count against a condition's min/max; with neither given it means "at least 1".
  const between = (n, c) => n >= (c.min ?? (c.max === undefined ? 1 : 0)) && (c.max === undefined || n <= c.max);
  let canWin = null;
  // One hint condition ({k: kind, min, max, ...}): true when it holds right now.
  const test = c => {
    switch (c.k) {
      case 'opp_monsters':
        return between(enemy.length, c);
      case 'own_monsters':
        return between(own.length, c);
      case 'opp_backrow':
        return between(backrow(theirBack), c);
      case 'own_backrow':
        return between(backrow(back), c);
      case 'hand':
        return between(hand.length, c);
      case 'lp_below':
        return e.lp[p] < c.n;
      case 'lp_above':
        return e.lp[p] > c.n;
      case 'opp_lp_below':
        return e.lp[1 - p] < c.n;
      case 'turn_min':
        return e.turn >= c.n;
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
        return enemy.some(x => face(x) && ctx.atk(x) > best);
      }
      case 'my_turn':
        return e.player === p;
      case 'their_turn':
        return e.player !== p;
      case 'being_attacked':
        return !!e.attackCard && e.attackCard.controller === 1 - p;
      case 'on_field':
        return onField(c.card, c.side || 'any');
      case 'in_grave':
        return inGrave(c.card, c.side || 'any');
      default:
        return false;
    }
  };
  // True when every condition holds (a condition with `not` must fail instead).
  const holds = list => (list || []).every(c => !!test(c) !== !!c.not);
  // keep: in hand until its conditions hold; with no condition it stays there (only a lethal summon still plays it).
  const held = (h, c) => !!h.keep && c.location === L.HAND && !(h.when?.length && holds(h.when));
  // Combo lines: "with these on our field, play A, then B...". A step is done once that card was activated this turn or
  // is face-up on our field; the next one not done is played first (before the CPU's own plans, never before lethal).
  const done = code =>
    (e.activationCounts?.get(`${e.turn}:${p}:${code}`) || 0) > 0 ||
    [...own, ...back].some(x => x.code === code && face(x));
  // True when the combo's `with` cards are all face-up on our field.
  const ready = combo => combo.with.every(code => [...own, ...back].some(x => x.code === code && face(x)));
  // The combo whose next step is card c, or null.
  const comboTurn = c => {
    for (const combo of hintOf(c)?.combos || []) {
      if (!ready(combo)) continue;
      const at = combo.play.indexOf(c.code);
      if (at < 0 || done(c.code)) continue;
      if (combo.play.slice(0, at).every(done)) return combo;
    }
    return null;
  };
  // A later step waits while an earlier one not done yet is still in our hand or on our field.
  const comboWaits = c =>
    (hintOf(c)?.combos || []).some(combo => {
      if (!ready(combo)) return false;
      const at = combo.play.indexOf(c.code);
      if (at <= 0 || done(c.code)) return false;
      return combo.play.slice(0, at).some(code => !done(code) && [...hand, ...own, ...back].some(x => x.code === code));
    }) && !comboTurn(c);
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
      for (const [index, c] of (prompt[list] || []).entries()) {
        const h = hintOf(c);
        if (!h?.combos || h.activate === 'never') continue;
        const combo = comboTurn(c);
        if (combo)
          return {
            id: 'mod-combo',
            name: combo.name,
            start: { kind, index, code: c.code },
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

  // The hint's activation score for card c: -1 to hold it, a score, or null to let the game decide. While answering a
  // chain (`chain`) combo order is not used.
  function activation(c, chain = false) {
    const h = hintOf(c);
    if (!h) return null;
    if (held(h, c)) return -1;
    if (h.activate === 'never') return -1;
    if (!chain && h.combos && comboWaits(c)) return -1;
    if (h.activate === 'always') return h.score;
    if (h.activate === 'when') return holds(h.when) ? h.score : -1;
    if (!chain && h.combos && comboTurn(c)) return Math.max(h.score, 110);
    return null;
  }

  // Target hints: the card whose effect is resolving chooses cards on the field or in a Graveyard (never costs from the
  // hand, never Tributes). The opponent's cards come first when it can choose either side.
  const KEY = {
    strongest: x => ctx.atk(x),
    weakest: x => 10000 - ctx.atk(x),
    face_down: x => (face(x) ? 0 : 20000) + ctx.atk(x),
    face_up: x => (face(x) ? 20000 : 0) + ctx.atk(x),
    spell_trap: x => (x.location === L.SZONE ? 20000 : 0) + ctx.atk(x),
    monster: x => (x.location === L.MZONE ? 20000 : 0) + ctx.atk(x)
  };
  // With a `targets` hint, the resolving card's own picks: the opponent's cards first, ordered by the hint's KEY.
  // Otherwise the game's own score, moved by the candidate's keep/fodder hint.
  function targetScore(base, fxN, cand, info) {
    const h = e.effect?.player === p ? hintOf(e.effect) : null;
    if (
      !h?.targets ||
      !cand ||
      prompt?.type === SELECT_TRIBUTE ||
      ![L.MZONE, L.SZONE, L.GRAVE].includes(cand.location)
    ) {
      // The game's own score for this pick (Tributes, costs...); our card's fodder hint moves it (higher is picked first).
      const v = base(fxN, cand, info),
        f = (cand?.controller ?? p) === p ? hintOf(cand) : null;
      if (v === null || v === undefined || !f) return v;
      return f.keep || f.fodder === 'never' ? v - 100000 : f.fodder === 'first' ? v + 5000 : v;
    }
    const field =
      cand.location === L.MZONE ? zone(cand.controller, L.MZONE).find(x => x.sequence === cand.sequence) || cand : cand;
    return ((cand.controller ?? p) !== p ? 100000 : 0) + KEY[h.targets](field);
  }
  const FODDER = { first: -5000, never: 100000 };
  // A card's cost to lose (as a cost or a discard), raised by its keep hint or moved by its fodder hint.
  const keepCost = (c, base) => {
    const h = hintOf(c);
    if (!h) return base;
    if (h.keep) return base + 100000;
    return base + (FODDER[h.fodder] || 0);
  };

  // Wraps smart_policy's decision api: each decision checks the card's hint first, else the game's own answer stands.
  function wrap(api) {
    const sets = { ...api };
    sets.activation = api.activation;
    sets.setAllowed = c => {
      const h = hintOf(c);
      if (h) {
        if (h.set === 'never' || held(h, c)) return false;
        if (h.set === 'always') return true;
      }
      return api.setAllowed(c);
    };
    sets.setScore = c => {
      const h = hintOf(c),
        base = api.setScore(c);
      return h?.set === 'always' ? (Number(base) || 0) + 1000 : base;
    };
    sets.preferSet = c => {
      const h = hintOf(c);
      if (h?.summon === 'set' || h?.summon === 'defense') return true;
      if (h?.summon === 'attack' || (h && comboTurn(c))) return false;
      return api.preferSet(c);
    };
    sets.saferPosition = c => {
      const h = hintOf(c);
      if (h?.summon === 'attack') return true;
      if (h?.summon === 'set' || h?.summon === 'defense') return false;
      return api.saferPosition(c);
    };
    sets.summonScore = c => {
      const h = hintOf(c),
        base = api.summonScore(c);
      if (!h) return base;
      if (held(h, c) || h.summon === 'set' || h.summon === 'defense' || (h.combos && comboWaits(c))) return -1;
      if (comboTurn(c)) return Math.max(0, base) + 10000;
      return h.summon === 'attack' || h.priority ? Math.max(0, base) + (h.priority || 5) * 100 : base;
    };
    sets.summonUtility = c => {
      const h = hintOf(c);
      if (h && !held(h, c) && (h.summon === 'attack' || comboTurn(c))) return true;
      return api.summonUtility(c);
    };
    sets.tributeWorth = (c, setting) => {
      const h = hintOf(c);
      if (h && held(h, c)) return false;
      return api.tributeWorth(c, setting);
    };
    sets.position = (n, c) => {
      const h = hintOf(c);
      if (h?.summon === 'attack') return true;
      if (h?.summon === 'defense' || h?.summon === 'set') return false;
      return api.position(n, c);
    };
    // remove_it on a face-up card of the opponent's: our effects pick it last (never) or first (first), whatever picks them.
    sets.targetScore = (fxN, cand, info) => {
      const v = targetScore(api.targetScore, fxN, cand, info);
      const h =
        cand && (cand.controller ?? p) !== p && face(cand) && [L.MZONE, L.SZONE].includes(cand.location)
          ? hintOf(cand)?.remove_it
          : null;
      return !h || v === null || v === undefined ? v : h === 'never' ? v - 100000 : v + 50000;
    };
    sets.tributeAdj = c => {
      const h = hintOf(c),
        base = api.tributeAdj(c);
      if (!h) return base;
      return h.keep || h.fodder === 'never' ? base - 100000 : h.fodder === 'first' ? base + 5000 : base;
    };
    sets.expendable = c => keepCost(c, api.expendable(c));
    sets.handLoss = c => keepCost(c, api.handLoss(c));
    sets.comboChoice = useful => {
      const line = api.comboChoice(useful);
      if (line?.lethal) return line;
      return comboLine() || line;
    };
    return sets;
  }
  return { activation, wrap, holds };
}
