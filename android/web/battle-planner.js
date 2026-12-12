// Bounded public-board search for the optional World Champion.
// Unknown set cards are never inspected; their tactical effects remain uncertain.
const POS_FACEUP_ATTACK = 1; // engine position bit: face-up Attack Position
const FACE_UP = 5; // POS_FACEUP_ATTACK | POS_FACEUP_DEFENSE
const GUESSED_DEFENSE = 1000; // a face-up Defense Position monster whose DEF is unknown
const LETHAL_SCORE = 1000000; // every lethal line scores above every other line
const ATTACK_LEFT_SCORE = 10000; // per attack a lethal line keeps in hand
const OVERKILL_BONUS = 500;
const MAX_MARGIN = 4999; // stays under ATTACK_LEFT_SCORE
const DAMAGE_TIEBREAK = 100000; // damage / this: the smallest tie-breaker
const REFUSED_ATTACK = -99999; // attackScore's "never make this attack"
const KILL_SCORE = 5000; // removing a monster in a line that is not lethal
const KILL_ATTACK_SHARE = 0.3; // plus this share of the destroyed face-up monster's ATK
// Searches attack orders for the CPU. engine = engine state, seat = CPU player, L = location constants, prompt = the attack
// prompt ({attacks:[...]}), smart = the CPU policy helpers (damage, protection and hidden-DEF guesses). Returns the first attack
// of the best line ({index, target (sequence or null for direct), attacker, lethal}) or null when there is no line
// worth changing the plain choice for (needs at least two attackers). Called from duel.js.
export function planBattle(engine, seat, L, prompt, smart) {
  if (engine.battleProtected?.[1 - seat]) return null;
  const own = engine.query(seat, L.MZONE).filter(Boolean),
    enemy = engine.query(1 - seat, L.MZONE).filter(Boolean);
  // A monster that attacks twice (Hayabusa Knight) takes two places in the search. Asura Priest is searched both ways:
  // one place per opposing monster and never direct (it sweeps the field), or one ordinary attack (replay review
  // 2026-11-22: b01f5cc711c6@11, Asura Priest cleared three blockers and Zaborg hit directly where the CPU sent Zaborg).
  const base = (prompt.attacks || [])
    .map((attack, index) => ({
      c: own.find(monster => monster.sequence === attack.sequence) || attack,
      index,
      direct: attack.can_direct
    }))
    .filter(swing => smart.attackAllowed(swing.c, !enemy.length));
  const expand = sweep =>
    base.flatMap(swing =>
      smart.attacksAll?.(swing.c) && (sweep || swing.c.attack_count > 0)
        ? enemy.map(() => ({ ...swing, direct: false, monsterOnly: true }))
        : (smart.swings?.(swing.c) ?? 1) - (swing.c.attack_count || 0) > 1
          ? [swing, { ...swing }]
          : [swing]
    );
  // The search stops after maxNodes positions so a wide board cannot freeze the CPU's turn; memo caches positions.
  let visited = 0,
    memo = new Map();
  const maxNodes = 14000;
  // The number an attacker must beat: ATK for an Attack Position monster, a guess for a face-down one, otherwise DEF.
  const defense = target => {
    if (target.position & POS_FACEUP_ATTACK) return target.attack;
    if (!(target.position & FACE_UP)) return smart.hiddenDefense(target);
    return target.defense ?? GUESSED_DEFENSE;
  };
  // A lethal line's score: fewest attacks first (each is a chance for a trap), then the most ATK to spare over the
  // guessed DEF of any face-down monster it attacks, then damage. Players send their biggest monster into an unknown
  // Set card and let the small one finish; the CPU sent the small one, the Set card was a wall and lethal was gone
  // (replay review 2026-11-18: bdb29027094e@13 Alpha into The Dragon Dwelling in the Cave, Suijin left to hit it).
  // Overkill counts too, plus 500: a Set floater (Giant Rat, Mystic Tomato) brings a fresh attacker that only the big
  // monster kept back gets through. On the 83 replay turns where the order mattered this won 54, the old order 42.
  const lethalScore = (left, margin, damage) =>
    LETHAL_SCORE +
    left * ATTACK_LEFT_SCORE +
    Math.min(margin, damage - engine.lp[1 - seat] + OVERKILL_BONUS, MAX_MARGIN) +
    damage / DAMAGE_TIEBREAK;
  // Depth-first over attack orders: `left` = attackers still to swing, `targets` = opposing monsters still standing,
  // `damage` = battle damage so far. Returns the best {score, line, lethal, margin}; a score of 1,000,000+ means lethal.
  function walk(left, targets, damage) {
    if (damage >= engine.lp[1 - seat])
      return {
        score: lethalScore(left.length, Infinity, damage),
        line: [],
        lethal: { left: left.length, damage },
        margin: Infinity
      };
    if (!left.length || ++visited > maxNodes) return { score: damage, line: [], margin: Infinity };
    const key =
      left.map(swing => swing.index).join(',') + '|' + targets.map(target => target.sequence).join(',') + '|' + damage;
    if (memo.has(key)) return memo.get(key);
    let best = { score: damage, line: [], margin: Infinity };
    for (const swing of left) {
      const rest = left.filter(other => other !== swing),
        power = Math.max(0, swing.c.attack || 0);
      for (const target of targets.length
        ? swing.direct
          ? [null, ...targets]
          : targets
        : swing.monsterOnly
          ? []
          : [null]) {
        // Equal ATK against a face-up Attack Position monster destroys both: a trade that still clears it (flag 2026-11-22).
        if (
          target &&
          power <= defense(target) &&
          !(power > 0 && power === defense(target) && target.position & POS_FACEUP_ATTACK)
        )
          continue;
        // Susa Soldier deals half the battle damage, so it is the one to send into a blocker (replay 154fab82cece@7).
        const dealt = Math.floor(
          smart.battleDamage(
            target
              ? target.position & POS_FACEUP_ATTACK
                ? power - defense(target)
                : smart.pierce(swing.c)
                  ? Math.max(0, power - defense(target))
                  : 0
              : power
          ) * (smart.halfDamage?.(swing.c) ? 0.5 : 1)
        );
        if (smart.attackScore(swing.c, target, { dmg: dealt }) <= REFUSED_ATTACK) continue;
        // Avoid assuming battle immunity or floating monsters vanish for a future direct attack.
        const text = target && target.position & FACE_UP ? engine.cards.get(target.code)?.desc || '' : '';
        const immune = target && !target.is_disabled && !!text && smart.battleProof(target, swing.c);
        // A negated floater still floats: "destroyed by battle" effects trigger once it has left the field (2026-11-30).
        const floats = target && /destroyed by battle.*(?:special summon|destroy|return)/is.test(text);
        const remaining = target && !immune && !floats ? targets.filter(other => other !== target) : targets;
        const next = walk(rest, remaining, damage + dealt),
          gain =
            target && !immune && !floats
              ? KILL_SCORE + (target.position & FACE_UP ? Math.max(0, target.attack || 0) : 0) * KILL_ATTACK_SHARE
              : 0;
        const margin = Math.min(
          next.margin,
          target && !(target.position & FACE_UP) ? power - defense(target) : Infinity
        );
        const score = next.lethal ? lethalScore(next.lethal.left, margin, next.lethal.damage) : next.score + gain;
        if (score > best.score)
          best = {
            score,
            line: [{ index: swing.index, target: target?.sequence ?? null, attacker: swing.c.sequence }, ...next.line],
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
  for (const sweep of base.some(swing => smart.attacksAll?.(swing.c) && !(swing.c.attack_count > 0)) && enemy.length > 1
    ? [false, true]
    : [false]) {
    const attackers = expand(sweep);
    if (attackers.length < 2) continue;
    visited = 0;
    memo = new Map();
    const found = walk(attackers, enemy, 0);
    if (found.line[0] && (!result || found.score > result.score)) result = found;
  }
  return result ? { ...result.line[0], lethal: result.score >= LETHAL_SCORE } : null;
}
