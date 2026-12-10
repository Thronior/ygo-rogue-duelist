// Bounded public-board search for the optional World Champion.
// Unknown set cards are never inspected; their tactical effects remain uncertain.
// Searches attack orders for the CPU. e = engine state, p = CPU player, L = location constants, prompt = the attack
// prompt ({attacks:[...]}), smart = the CPU policy helpers (damage, protection and hidden-DEF guesses). Returns the first attack
// of the best line ({index, target (sequence or null for direct), attacker, lethal}) or null when there is no line
// worth changing the plain choice for (needs at least two attackers). Called from duel.js.
export function planBattle(e, p, L, prompt, smart) {
  if (e.battleProtected?.[1 - p]) return null;
  const own = e.query(p, L.MZONE).filter(Boolean),
    enemy = e.query(1 - p, L.MZONE).filter(Boolean);
  // A monster that attacks twice (Hayabusa Knight) takes two places in the search. Asura Priest is searched both ways:
  // one place per opposing monster and never direct (it sweeps the field), or one ordinary attack (replay review
  // 2026-11-22: b01f5cc711c6@11, Asura Priest cleared three blockers and Zaborg hit directly where the CPU sent Zaborg).
  const base = (prompt.attacks || [])
    .map((c, index) => ({ c: own.find(a => a.sequence === c.sequence) || c, index, direct: c.can_direct }))
    .filter(a => smart.attackAllowed(a.c, !enemy.length));
  const expand = sweep =>
    base.flatMap(a =>
      smart.attacksAll?.(a.c) && (sweep || a.c.attack_count > 0)
        ? enemy.map(() => ({ ...a, direct: false, monsterOnly: true }))
        : (smart.swings?.(a.c) ?? 1) - (a.c.attack_count || 0) > 1
          ? [a, { ...a }]
          : [a]
    );
  // The search stops after maxNodes positions so a wide board cannot freeze the CPU's turn; memo caches positions.
  let visited = 0,
    memo = new Map();
  const maxNodes = 14000;
  // The number an attacker must beat: ATK for an Attack Position monster (position bit 1), a guess for a face-down
  // one, otherwise DEF.
  const defense = t => {
    if (t.position & 1) return t.attack;
    if (!(t.position & 5)) return smart.hiddenDefense(t);
    return t.defense ?? 1000;
  };
  // A lethal line's score: fewest attacks first (each is a chance for a trap), then the most ATK to spare over the
  // guessed DEF of any face-down monster it attacks, then damage. Players send their biggest monster into an unknown
  // Set card and let the small one finish; the CPU sent the small one, the Set card was a wall and lethal was gone
  // (replay review 2026-11-18: bdb29027094e@13 Alpha into The Dragon Dwelling in the Cave, Suijin left to hit it).
  // Overkill counts too, plus 500: a Set floater (Giant Rat, Mystic Tomato) brings a fresh attacker that only the big
  // monster kept back gets through. On the 83 replay turns where the order mattered this won 54, the old order 42.
  const lethalScore = (left, margin, damage) =>
    1000000 + left * 10000 + Math.min(margin, damage - e.lp[1 - p] + 500, 4999) + damage / 100000;
  // Depth-first over attack orders: `left` = attackers still to swing, `targets` = opposing monsters still standing,
  // `damage` = battle damage so far. Returns the best {score, line, lethal, margin}; a score of 1,000,000+ means lethal.
  function walk(left, targets, damage) {
    if (damage >= e.lp[1 - p])
      return {
        score: lethalScore(left.length, Infinity, damage),
        line: [],
        lethal: { left: left.length, damage },
        margin: Infinity
      };
    if (!left.length || ++visited > maxNodes) return { score: damage, line: [], margin: Infinity };
    const key = left.map(a => a.index).join(',') + '|' + targets.map(t => t.sequence).join(',') + '|' + damage;
    if (memo.has(key)) return memo.get(key);
    let best = { score: damage, line: [], margin: Infinity };
    for (const a of left) {
      const rest = left.filter(x => x !== a),
        power = Math.max(0, a.c.attack || 0);
      for (const t of targets.length ? (a.direct ? [null, ...targets] : targets) : a.monsterOnly ? [] : [null]) {
        // Equal ATK against a face-up Attack Position monster destroys both: a trade that still clears it (flag 2026-11-22).
        if (t && power <= defense(t) && !(power > 0 && power === defense(t) && t.position & 1)) continue;
        // Susa Soldier deals half the battle damage, so it is the one to send into a blocker (replay 154fab82cece@7).
        const dealt = Math.floor(
          smart.battleDamage(
            t ? (t.position & 1 ? power - defense(t) : smart.pierce(a.c) ? Math.max(0, power - defense(t)) : 0) : power
          ) * (smart.halfDamage?.(a.c) ? 0.5 : 1)
        );
        if (smart.attackScore(a.c, t, { dmg: dealt }) <= -99999) continue;
        // Avoid assuming battle immunity or floating monsters vanish for a future direct attack.
        const text = t && t.position & 5 ? e.cards.get(t.code)?.desc || '' : '';
        const immune = t && !t.is_disabled && !!text && smart.battleProof(t, a.c);
        // A negated floater still floats: "destroyed by battle" effects trigger once it has left the field (2026-11-30).
        const floats = t && /destroyed by battle.*(?:special summon|destroy|return)/is.test(text);
        const remaining = t && !immune && !floats ? targets.filter(x => x !== t) : targets;
        const next = walk(rest, remaining, damage + dealt),
          gain = t && !immune && !floats ? 5000 + (t.position & 5 ? Math.max(0, t.attack || 0) : 0) * 0.3 : 0;
        const margin = Math.min(next.margin, t && !(t.position & 5) ? power - defense(t) : Infinity);
        const score = next.lethal ? lethalScore(next.lethal.left, margin, next.lethal.damage) : next.score + gain;
        if (score > best.score)
          best = {
            score,
            line: [{ index: a.index, target: t?.sequence ?? null, attacker: a.c.sequence }, ...next.line],
            lethal: next.lethal,
            margin
          };
      }
    }
    memo.set(key, best);
    return best;
  }
  // An attacker that hits every monster (sweep) is searched both ways: sweeping and as one ordinary attack.
  let result = null;
  for (const sweep of base.some(a => smart.attacksAll?.(a.c) && !(a.c.attack_count > 0)) && enemy.length > 1
    ? [false, true]
    : [false]) {
    const attackers = expand(sweep);
    if (attackers.length < 2) continue;
    visited = 0;
    memo = new Map();
    const r = walk(attackers, enemy, 0);
    if (r.line[0] && (!result || r.score > result.score)) result = r;
  }
  return result ? { ...result.line[0], lethal: result.score >= 1000000 } : null;
}
