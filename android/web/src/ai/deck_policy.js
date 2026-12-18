// Shared card-specific CPU policy; opposing hidden cards remain opaque.
export function deckPolicy(x) {
  const {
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
    grave,
    back,
    theirBack,
    lvl,
    race,
    attr,
    hasAttribute,
    same,
    threat,
    ownPower,
    enemyPower,
    danger,
    targetValue,
    backValue,
    attackBlocked,
    effectsEnabled,
    removalAffects,
    exodiaPieces,
    projectedAttack,
    battleDamage,
    prompt,
    planLethal = () => false,
    freeSummon = () => [],
    reservedForRemoval = () => false,
    battleProof = (c) =>
      /cannot be destroyed by battle/i.test(e.cards.get(c.code)?.desc || ""),
  } = x;
  const targetDies = (c) =>
    face(c) &&
    !c.is_disabled &&
    effectsEnabled(c.controller ?? p) &&
    ["Spirit Reaper", "Reaper on the Nightmare"].includes(name(c));
  const has = (a, n) => a.some((c) => name(c) === n),
    live = (a) => a.filter(face),
    monster = (c) => !!(data(c).type & 1),
    spirit = (c) => !!(data(c).type & 0x200),
    water = (c) => hasAttribute(c, "WATER"),
    sea = (c) => ["Fish", "Sea Serpent", "Aqua"].includes(race(c));
  const enemyCards = [...enemy, ...theirBack],
    value = (c) => (c.location === L.SZONE ? backValue(c) : targetValue(c)),
    best = (a) => Math.max(0, ...a.map(value)),
    free = 5 - own.length;
  const resilient = (c) =>
    !c.is_disabled &&
    effectsEnabled(c.controller ?? 1 - p) &&
    ([
      "Marshmallon",
      "Spirit Reaper",
      "Relinquished",
      "Thousand-Eyes Restrict",
    ].includes(name(c)) ||
      battleProof(c));
  const handCost = (source, n, filter = () => true) =>
    hand.filter(
      (c) => !same(c, source) && !exodiaPieces.has(c.code) && filter(c),
    ).length >= n;
  const spellValue = (c) =>
    ({
      Raigeki: 4000,
      "Monster Reborn": 3500,
      "Pot of Greed": 3200,
      "Graceful Charity": 3000,
      "Heavy Storm": theirBack.length * 1500,
      Polymerization: 1200,
    })[name(c)] ?? 1000;
  // Orca Mega-Fortress of Darkness: Tribute Torpedo Fish to destroy a monster, or Cannonball Spear Shellfish to destroy a Spell/Trap.
  // The better use, or null when neither destroys more than the Tribute is worth (2026-11-06).
  const orcaPick = () => {
    const fodder = (nm) =>
        own
          .filter((x) => name(x) === nm)
          .sort((a, b) => value(a) - value(b))[0],
      fish = fodder("Torpedo Fish"),
      shell = fodder("Cannonball Spear Shellfish");
    const uses = [
      fish &&
        enemy.length && {
          fodder: "Torpedo Fish",
          gain: best(enemy) - value(fish),
        },
      shell &&
        theirBack.length && {
          fodder: "Cannonball Spear Shellfish",
          gain: best(theirBack) - value(shell) + 400,
        },
    ].filter((x) => x && x.gain >= 0);
    return uses.sort((a, b) => b.gain - a.gain)[0] || null;
  };
  // Abyss Soldier pays a WATER discard while the bounced card goes back to their hand. It bounced a set Apprentice Magician
  // three turns running, Set again each time (deck trace, 2026-11-06). Worth it on a card that cost them more than a Normal
  // Summon (Fusion, Ritual, Token, Tribute Summon, equipped) or a face-up Continuous/Equip card, or to clear their only
  // monster before our attacks: a face-up one none of them beats (a set one is simply attacked).
  const bounceValue = (c) => {
    if (c.controller === p) return 0;
    if (c.location === L.SZONE)
      return face(c) && data(c).type & 0x60000 ? value(c) : 0;
    const t = data(c).type,
      equipped = [...back, ...theirBack].some((x) =>
        same(x.equipCard || x.equip_card, c),
      );
    return t & 0x40c0 || t & 0x4000 || lvl(c) >= 5 || equipped ? value(c) : 0;
  };
  const bounceOpens = (c) =>
    e.player === p &&
    e.phase === 4 &&
    prompt?.to_bp === true &&
    enemy.length === 1 &&
    same(enemy[0], c) &&
    face(c) &&
    attacks.every(
      (a) =>
        atk(a) <=
        (c.position & 1 ? atk(c) : (c.defense ?? data(c).defense ?? 0)),
    ) &&
    attacks.reduce((s, a) => s + Math.max(0, atk(a)), 0) >= 1500;
  // Ultimate Insect LV3/LV5 whose next level is still in the hand or Deck: worth more than its ATK as a Tribute.
  const insectGrows = (c) => {
    const next = {
      "Ultimate Insect LV3": "Ultimate Insect LV5",
      "Ultimate Insect LV5": "Ultimate Insect LV7",
    }[name(c)];
    return !!next && [...hand, ...q(p, L.DECK)].some((x) => name(x) === next);
  };
  const legionSearch = () =>
    [...q(p, L.DECK), ...grave].some(
      (t) => monster(t) && data(t).type & 0x10 && race(t) === "Spellcaster",
    );
  // A Spell back in hand from Dark Magician of Chaos, rated for this board. Dark Hole would banish the Chaos itself (2026-11-06).
  const chaosSpell = (c) => {
    const n = name(c),
      revive = Math.max(
        0,
        ...[...grave, ...q(1 - p, L.GRAVE)]
          .filter((t) => monster(t) && !(data(t).type & 0x40))
          .map((t) => atk(t)),
      ),
      strongest = best(live(enemy));
    if (n === "Monster Reborn") return 1000 + revive;
    // Gearfried the Iron Knight destroys the Burial equipped to it, and dies with it (flag 20a8bb28, 2026-11-21).
    if (n === "Premature Burial")
      return e.lp[p] > 800
        ? 500 +
            Math.max(
              0,
              ...grave
                .filter(
                  (t) =>
                    monster(t) &&
                    !(data(t).type & 0x40) &&
                    name(t) !== "Gearfried the Iron Knight",
                )
                .map((t) => atk(t)),
            )
        : 0;
    if (["Snatch Steal", "Brain Control", "Change of Heart"].includes(n))
      return strongest ? 1000 + strongest : 200;
    if (
      [
        "Smashing Ground",
        "Lightning Vortex",
        "Fissure",
        "Hammer Shot",
        "Raigeki",
      ].includes(n)
    )
      return enemy.length
        ? n === "Raigeki"
          ? enemy.reduce((s, t) => s + value(t), 0)
          : best(enemy)
        : 200;
    if (n === "Harpie's Feather Duster") return theirBack.length * 1200;
    if (n === "Heavy Storm")
      return Math.max(0, theirBack.length - back.length) * 1200;
    if (n === "Dark Magic Attack")
      return has(live(own), "Dark Magician") ? theirBack.length * 1200 : 300;
    if (n === "Mystical Space Typhoon") return theirBack.length ? 1000 : 300;
    if (n === "Swords of Revealing Light") return enemy.length ? 1800 : 600;
    if (n === "Magical Dimension")
      return hand.some((t) => monster(t) && race(t) === "Spellcaster")
        ? 1600
        : 700;
    if (n === "Dark Hole")
      return Math.max(
        0,
        enemy.reduce((s, t) => s + value(t), 0) -
          own.reduce((s, t) => s + value(t), 0) -
          2800,
      );
    // Daedalus deck review, 2026-11-30 (Araw): A Legendary Ocean or Umi back in hand reloads a face-up Levia-Dragon - Daedalus
    // that has no Umi of ours to send (its board wipe): worth more than Pot of Greed once they have two cards out.
    if (
      ["A Legendary Ocean", "Umi"].includes(n) &&
      own.some((t) => face(t) && name(t) === "Levia-Dragon - Daedalus") &&
      !back.some(
        (t) => face(t) && ["A Legendary Ocean", "Umi"].includes(name(t)),
      )
    )
      return 2000 + 800 * (enemy.length + theirBack.length);
    if (
      ["Dark Magic Curtain", "Dedication through Light and Darkness"].includes(
        n,
      )
    )
      return 100;
    return spellValue(c);
  };
  const battleReady = (c) =>
    face(c) && c.position & 1 && !attackBlocked(c, p) && !c.attack_disabled;
  const raBurnCards = new Set([
    "Bowganian",
    "Coffin Seller",
    "Dark Room of Nightmares",
    "Fire Princess",
    "Poison Mummy",
    "Skull Invitation",
    "Solar Flare Dragon",
    "Stealth Bird",
    "Wave-Motion Cannon",
  ]);
  const raBurnRisk = () =>
    [...own, ...enemy, ...back, ...theirBack].some((c) => {
      if (
        !face(c) ||
        c.is_disabled ||
        (data(c).type & 1 && !effectsEnabled(c.controller ?? p))
      )
        return false;
      const text = e.cards.get(c.code)?.desc || "";
      return (
        raBurnCards.has(name(c)) ||
        /\b(?:inflict|deal)\b[\s\S]{0,80}\bdamage\b|\b(?:you|your opponent|opponent)\s+(?:will\s+)?take\s+(?:\d[\d,]*\s+)?damage\b/i.test(
          text,
        )
      );
    });
  const faceMonsters = (a) => a.filter((c) => monster(c) && face(c));
  const diceRollers = new Set([
    "Blind Destruction",
    "Needle Wall",
    "Dangerous Machine Type-6",
    "Dice Re-Roll",
    "Gamble",
    "Graceful Dice",
    "Skull Dice",
    "Roulette Barrel",
    "Blowback Dragon",
    "Time Wizard",
    "Dice Jar",
  ]);
  const hasDiceRollThisTurn = (source) =>
    [...hand, ...own, ...back, ...enemy, ...theirBack].some(
      (c) =>
        !same(c, source) &&
        diceRollers.has(name(c)) &&
        (c.location !== L.SZONE || face(c)),
    ) ||
    [
      ...(e.pending?.activates || []),
      ...(e.pending?.chains || []),
      ...(e.pending?.selects || []),
    ].some((c) => !same(c, source) && diceRollers.has(name(c)));
  const dangerousMachineValue = (source) => {
    const remainingOwn = hand.filter(
      (c) => !same(c, source) && !exodiaPieces.has(c.code),
    );
    const discardRisk = remainingOwn.length
      ? remainingOwn.reduce(
          (sum, c) =>
            sum +
            Math.min(
              1000,
              Math.max(200, monster(c) ? atk(c) * 0.28 : spellValue(c) * 0.2),
            ),
          0,
        ) / remainingOwn.length
      : 0;
    const opponentHand = q(1 - p, L.HAND).length;
    const ownDeck = q(p, L.DECK).length,
      opponentDeck = q(1 - p, L.DECK).length;
    const ownDraw = ownDeck > 8 ? 450 : ownDeck > 0 ? 200 : -900;
    const opponentDraw =
      opponentDeck > 8 ? -450 : opponentDeck > 0 ? -200 : 700;
    const opponentDiscard = opponentHand ? 400 : 0;
    const destruction = best(live(enemy));
    return (
      (-(remainingOwn.length ? discardRisk : 0) +
        opponentDiscard +
        ownDraw +
        opponentDraw +
        destruction -
        250) /
      6
    );
  };
  const blindDestructionValue = () => {
    const mine = faceMonsters(own),
      theirs = faceMonsters(enemy);
    if (!theirs.length) return -1;
    const immune = (c) =>
      c.is_immune ||
      /unaffected by (?:the effects of )?(?:all )?trap effects/i.test(
        e.cards.get(c.code)?.desc || "",
      );
    const rollValue = (roll) => {
      const affected = (c) =>
        !immune(c) && (roll === 6 ? lvl(c) >= 6 : lvl(c) === roll);
      return (
        theirs.filter(affected).reduce((sum, c) => sum + value(c), 0) -
        mine.filter(affected).reduce((sum, c) => sum + value(c), 0)
      );
    };
    const outcomes = [1, 2, 3, 4, 5, 6].map(rollValue),
      expected = outcomes.reduce((sum, n) => sum + n, 0) / 6;
    return expected >= 300 && Math.max(...outcomes) >= 900
      ? Math.round(75 + Math.min(20, expected / 180))
      : -1;
  };
  const needleWallValue = () => {
    // A 6 rerolls, so each of the five opponent zones has a 1/5 chance to be hit.
    // Value only actual, destroyable occupants; an empty or immune zone is a miss.
    const expected = enemy
      .filter(
        (c) =>
          c.sequence >= 0 &&
          c.sequence < 5 &&
          face(c) &&
          !c.is_immune &&
          !/unaffected by (?:the effects of )?(?:all )?trap effects/i.test(
            e.cards.get(c.code)?.desc || "",
          ),
      )
      .reduce((sum, c) => sum + value(c) / 5, 0);
    return expected >= 350 ? Math.round(75 + Math.min(20, expected / 160)) : -1;
  };
  // Canyon doubles the battle damage the attacking player takes when a Defense Position Rock is attacked: the recoil from
  // a wall such as Giant Soldier of Stone. The old rule read it as piercing for our attacks, so it was refused in all
  // 424 chances (all-decks sweep, 2026-11-19). Play it with a Rock wall of ours, never over our own Field Spell.
  const canyonValue = () => {
    if (
      e.player !== p ||
      e.phase !== 4 ||
      back.some((x) => x.sequence === 5 && face(x))
    )
      return -1;
    return own.some(
      (c) =>
        race(c) === "Rock" &&
        !(c.position & 1) &&
        (c.defense ?? data(c).defense ?? 0) >= 1500,
    )
      ? 70
      : -1;
  };
  function setScore(c) {
    const n = name(c);
    if (n === "Blind Destruction") return blindDestructionValue();
    if (n === "Needle Wall") return needleWallValue();
    if (n === "Des Counterblow") {
      const attackers = live(enemy).filter((t) => t.position & 1 && atk(t) > 0);
      if (!attackers.length) return -1;
      return own.length === 0
        ? 100 + Math.min(15, Math.max(...attackers.map(atk)) / 250)
        : -1;
    }
    if (n === "Dangerous Machine Type-6")
      return Math.max(0, Math.min(18, dangerousMachineValue(c) / 90));
    if (n === "Dice Re-Roll") return hasDiceRollThisTurn(c) ? 90 : 0;
    // Pacman deck review, 2026-11-30: a copy of a Set Solemn Judgment, Compulsory Evacuation Device or Book of Moon is Set
    // after the other cards in hand (setAllowed).
    if (
      [
        "Solemn Judgment",
        "Compulsory Evacuation Device",
        "Book of Moon",
      ].includes(n) &&
      back.some((x) => !face(x) && name(x) === n)
    )
      return -1;
    return 0;
  }
  const incoming = e.attackCard?.controller === 1 - p;
  const incomingTarget = own.find((c) => same(c, e.attackTarget));
  const threatened = (c) =>
    (incoming && same(c, incomingTarget)) ||
    (e.activeChain || []).some(
      (a) => a.player !== p && (a.targets || []).some((t) => same(t, c)),
    );
  const attacks = live(own).filter(battleReady);
  const lethal =
    attacks.reduce((s, c) => s + Math.max(0, atk(c)), 0) >= e.lp[1 - p] &&
    !enemy.length;
  const board = back.some((c) => face(c) && name(c) === "Destiny Board");
  const boardPlan =
    board || has(hand, "Destiny Board") || has(back, "Destiny Board");
  // cpu-decks forum review 2026-12-14 (misc group, Big Koala): The Earth and The Light - Hex-Sealed Fusion substitute too.
  const substitutes = new Set([
    "Beastking of the Swamps",
    "King of the Swamp",
    "Goddess with the Third Eye",
    "Mystical Sheep #1",
    "Versago the Destroyer",
    "The Dark - Hex-Sealed Fusion",
    "The Earth - Hex-Sealed Fusion",
    "The Light - Hex-Sealed Fusion",
  ]);
  const lowNormal = (c) =>
    !!(data(c).type & 1) && !!(data(c).type & 16) && lvl(c) <= 3;
  // The First Sarcophagus still has its line: Spirit of the Pharaoh, and each Sarcophagus not yet placed, in the hand or Deck.
  const sarcPiecesLeft = () => {
    const pool = [...hand, ...q(p, L.DECK)],
      row = back.filter(face);
    return (
      has(pool, "Spirit of the Pharaoh") &&
      ["The Second Sarcophagus", "The Third Sarcophagus"].every(
        (k) => has(row, k) || has(pool, k),
      )
    );
  };
  // Thousand Energy (Pharaoh deck, 2026-11-28): +1000 to our face-up Level 2 Normal Monsters, all destroyed in the End Phase.
  // The generic guess refused it ("destroy"). Main Phase 1 only, every monster of theirs face-up and beaten by a boosted
  // attacker: for lethal, or a clearing trade worth clearly more than every Level 2 Normal Monster it costs.
  const thousandEnergyValue = () => {
    // flag Nov 30 (6e313eb0): the CPU's own first turn is turn 2 when it goes first; nothing can attack then.
    if (
      e.player !== p ||
      e.phase !== 4 ||
      e.turn <= 1 ||
      (e.aiModifiers?.firstPlayer === p && e.turn === 2) ||
      prompt?.to_bp === false ||
      enemy.some((t) => !face(t))
    )
      return -1;
    const lv2 = live(own).filter(
        (x) => (data(x).type & 0x4011) === 0x11 && lvl(x) === 2,
      ),
      ready = lv2
        .filter(battleReady)
        .map((x) => atk(x) + 1000)
        .sort((a, b) => a - b);
    if (ready.length < 2) return -1;
    let gain = 0,
      dmg = 0;
    for (const t of [...enemy].sort((a, b) => guard(b) - guard(a))) {
      const i = ready.findIndex((a) => a > guard(t));
      if (i < 0) return -1;
      gain += value(t);
      if (t.position & 1) dmg += ready[i] - guard(t);
      ready.splice(i, 1);
    }
    dmg = battleDamage(dmg + ready.reduce((s, a) => s + a, 0));
    if (dmg >= e.lp[1 - p]) return 130;
    return enemy.length &&
      gain + dmg / 2 >= lv2.reduce((s, x) => s + value(x), 0) + 1500
      ? 90
      : -1;
  };
  const guard = (t) =>
    t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0);
  const rescueCatTargets = () =>
    q(p, L.DECK).filter(
      (x) => monster(x) && race(x) === "Beast" && lvl(x) <= 3,
    );
  const ojamaMissing = () =>
    ["Ojama Green", "Ojama Yellow", "Ojama Black"].filter(
      (part) => !own.some((x) => face(x) && name(x) === part),
    );
  const raEffectName = (c) => e.description?.(c.description) || "";
  // Ra has 0 ATK unless its Normal Summon trigger pays LP down to 100. The CPU always summons a
  // legal God, so take that payment whenever it makes a 3000+ ATK monster that is safe to keep.
  const raBoostSafe = () =>
    e.player === p &&
    e.lp[p] >= 3100 &&
    !raBurnRisk() &&
    !enemy.some((t) => face(t) && monster(t) && atk(t) >= e.lp[p] - 100);
  function raBoostScore(c) {
    // ATK does nothing for a Defense Position monster: it cannot attack, and it battles on DEF.
    if (!face(c) || c.controller !== p || c.is_disabled || !(c.position & 1))
      return -1;
    // A Juragedo already on the chain for this monster counts: a second copy only helps if 2000 ATK is needed.
    const pending = (e.activeChain || []).filter(
      (a) =>
        a.player === p &&
        !a.inactive &&
        e.name(a.code) === "Juragedo" &&
        (a.targets || []).some((t) => same(t, c)),
    ).length;
    const current = atk(c) + 1000 * pending,
      boosted = current + 1000;
    // Not when our own response already stops or destroys that attacker (user, 2026-11-06).
    const stopped = (e.activeChain || []).some(
      (l) =>
        l.player === p &&
        !l.inactive &&
        [
          "Sakuretsu Armor",
          "Mirror Force",
          "Magic Cylinder",
          "Negate Attack",
          "Widespread Ruin",
          "Draining Shield",
          "Waboku",
          "Threatening Roar",
          "Kunai with Chain",
          "Book of Moon",
          "Enemy Controller",
        ].includes(e.name(l.code)),
    );
    if (
      !stopped &&
      e.attackCard?.controller === 1 - p &&
      e.attackTarget &&
      same(c, e.attackTarget) &&
      c.position & 1 &&
      boosted > atk(e.attackCard) &&
      current <= atk(e.attackCard)
    )
      return 2200 + targetValue(e.attackCard);
    if (
      e.player === p &&
      e.phase === 8 &&
      !c.attack_disabled &&
      !c.attack_count &&
      !attackBlocked(c, p)
    ) {
      if (
        enemy.some(
          (t) =>
            face(t) && t.position & 1 && current <= atk(t) && boosted > atk(t),
        )
      )
        return (
          1800 +
          Math.max(
            ...enemy
              .filter(
                (t) =>
                  face(t) &&
                  t.position & 1 &&
                  current <= atk(t) &&
                  boosted > atk(t),
              )
              .map(targetValue),
          )
        );
      if (!enemy.length) {
        const others = attacks
            .filter((a) => !same(a, c) && !a.attack_count)
            .reduce((sum, a) => sum + Math.max(0, atk(a)), 0),
          before = battleDamage(current + others),
          after = battleDamage(boosted + others);
        if (before < e.lp[1 - p] && after >= e.lp[1 - p]) return 2600;
      }
    }
    return -1;
  }
  const ninjas = own.filter(
    (c) =>
      face(c) &&
      (/ninja/i.test(name(c)) ||
        /"Ninja"|Ninja monster/i.test(e.cards.get(c.code)?.desc || "")),
  );
  const lvSources = own.filter((c) => face(c) && /\bLV\d/i.test(name(c)));
  const lvTargetSources = [
    ...lvSources,
    ...grave.filter((c) => /\bLV\d/i.test(name(c))),
  ];
  // Level Up! only climbs: Horus LV8's text names LV6, and the CPU traded a 3000 LV8 for a 2300 LV6 (flag 18d6e598, 2026-11-21).
  const lvRank = (c) => +(/\bLV(\d+)/i.exec(name(c)) || [])[1] || 0;
  const levelUpFrom = (source, c) =>
    lvRank(c) > lvRank(source) &&
    (e.cards.get(source.code)?.desc || "").includes(name(c));
  const levelUpTarget = (c) =>
    lvTargetSources.some((source) => levelUpFrom(source, c));
  const transformations = () =>
    ninjas.some((source) =>
      [...hand, ...q(p, L.DECK)].some(
        (c) =>
          monster(c) &&
          ["Beast", "Winged Beast", "Insect"].includes(race(c)) &&
          lvl(c) <= lvl(source) + 3,
      ),
    );
  const archfiendDeck = () =>
    q(p, L.DECK).some((c) => monster(c) && name(c).includes("Archfiend"));
  const archfiendBody = [...hand, ...own].some(
    (c) => monster(c) && name(c).includes("Archfiend"),
  );
  function fusionPlan(f, includeGrave = false, borrowed = []) {
    const line = (e.cards.get(f.code)?.desc || "").split("\n")[0],
      materials = [];
    for (const m of line.matchAll(/(?:(\d+)\s+)?"([^"]+)"/g))
      for (let i = 0; i < Number(m[1] || 1); i++) materials.push(m[2]);
    // cpu-decks forum review 2026-12-14 (Black Luster Soldier and Mythic Dragon decks): Five-Headed Dragon's "5 Dragon
    // monsters" names no card, so it was never planned. N monsters of one Type: the weakest ones we hold (no substitute).
    const generic = materials.length
      ? null
      : /^(\d+) ([A-Z][\w-]*(?: [A-Z][\w-]*)?) monsters$/.exec(line.trim());
    if (generic) {
      const pool = [...hand, ...own, ...borrowed]
          .filter(
            (c) =>
              monster(c) &&
              !exodiaPieces.has(c.code) &&
              race(c) === generic[2] &&
              (c.location !== L.MZONE || face(c)),
          )
          .sort((a, b) => Math.max(0, atk(a)) - Math.max(0, atk(b))),
        used = pool.slice(0, Number(generic[1]));
      if (
        used.length < Number(generic[1]) ||
        (own.length >= 5 && !used.some((c) => c.location === L.MZONE))
      )
        return null;
      return {
        used,
        score:
          atk(f) -
          used
            .filter((c) => c.location === L.MZONE)
            .reduce((s, c) => s + Math.max(0, atk(c)), 0),
      };
    }
    if (materials.length < 2) return null;
    const available = [
      ...hand,
      ...own,
      ...borrowed,
      ...(includeGrave ? grave : []),
    ].filter((c) => monster(c) && !exodiaPieces.has(c.code));
    const used = [];
    let substitute = false;
    for (const n of materials) {
      let i = available.findIndex((c) => name(c) === n);
      if (i < 0 && !substitute) {
        i = available.findIndex((c) => substitutes.has(name(c)));
        if (i >= 0) substitute = true;
      }
      if (i < 0) return null;
      used.push(available.splice(i, 1)[0]);
    }
    const fieldCost = used
      .filter((c) => c.location === L.MZONE)
      .reduce((s, c) => s + Math.max(0, atk(c)), 0);
    if (own.length >= 5 && !used.some((c) => c.location === L.MZONE))
      return null;
    return {
      used,
      score:
        atk(f) -
        fieldCost +
        (name(f) === "Gatling Dragon" && enemy.length >= 2 ? 1800 : 0),
    };
  }
  // Reaper on the Nightmare earns its place with direct attacks past their monsters and a random discard, not its ATK (2026-11-06).
  // A Fusion Weapon in hand adds 1500 to a Level 6 or lower Fusion (Johnny Steps deck review, 2026-11-23; smart_policy weaponBoost).
  const weaponBoost = (f) =>
    data(f).type & 0x40 &&
    lvl(f) <= 6 &&
    hand.some((h) => name(h) === "Fusion Weapon")
      ? 1500
      : 0;
  // cpu-decks forum review 2026-12-14 (user: Black Luster Soldier's Mystical Sheep #1 is there for the Fusions): King Dragun
  // is made even under a stronger monster, since it Special Summons a Dragon from the hand and shields our Dragons from
  // their targeting (Polymerization with Mystical Sheep #1 and Divine Dragon Ragnarok waited under a 3000 ATK monster).
  const fusionChoices = (graveOK = false) =>
    q(p, L.EXTRA)
      .map((c) => ({
        c,
        plan: fusionPlan(c, graveOK && race(c) === "Machine"),
      }))
      .filter(
        (a) =>
          a.plan &&
          a.plan.score >= 0 &&
          (atk(a.c) + weaponBoost(a.c) > threat ||
            (name(a.c) === "Gatling Dragon" && enemy.length >= 2) ||
            (name(a.c) === "Reaper on the Nightmare" &&
              enemy.length > 0 &&
              effectsEnabled(p)) ||
            (name(a.c) === "King Dragun" && effectsEnabled(p))),
      );
  // Gatling Hex deck review, 2026-11-30 (Araw, Discord: "the AI never uses Hex's effect; it treats the card like a non-effect
  // monster"). The Dark - Hex-Sealed Fusion, face-up, Tributes itself and the other material(s) on our field to Special Summon
  // the DARK Fusion it stands in for. The generic guess refused its "Tribute" text: 0 uses in 19 offers. It is not a Fusion
  // Summon, so a Fusion that "Must be Fusion Summoned" (Dark Paladin) never comes this way (the engine agrees).
  const HEX = "The Dark - Hex-Sealed Fusion";
  // cpu-decks forum review 2026-12-14 (misc group, Big Koala): The Earth - Hex-Sealed Fusion (and The Light) do the same for
  // EARTH (LIGHT) Fusions: Hex beside Big Koala or Des Kangaroo makes Master of Oz (0 uses in 3 offers). HEXES: name -> Attribute.
  const HEXES = {
    "The Dark - Hex-Sealed Fusion": "DARK",
    "The Earth - Hex-Sealed Fusion": "EARTH",
    "The Light - Hex-Sealed Fusion": "LIGHT",
  };
  const hexMaterials = (f) => {
    const names = [];
    for (const m of (e.cards.get(f.code)?.desc || "")
      .split("\n")[0]
      .matchAll(/(?:(\d+)\s+)?"([^"]+)"/g))
      for (let i = 0; i < Number(m[1] || 1); i++) names.push(m[2]);
    return names;
  };
  // Each DARK Fusion in our Extra Deck that Hex makes from `pool` (our monsters, Hex excluded), with the monsters it uses.
  const hexPlans = (
    pool = own.filter((x) => monster(x) && !HEXES[name(x)]),
    attribute = "DARK",
  ) =>
    q(p, L.EXTRA).flatMap((f) => {
      if (
        !(data(f).type & 0x40) ||
        !hasAttribute(f, attribute) ||
        /Must be Fusion Summoned/i.test(e.cards.get(f.code)?.desc || "")
      )
        return [];
      const names = hexMaterials(f);
      if (names.length < 2) return [];
      for (let skip = 0; skip < names.length; skip++) {
        const left = [...pool],
          used = [];
        if (
          names.every((m, i) => {
            if (i === skip) return true;
            const k = left.findIndex((x) => name(x) === m);
            if (k < 0) return false;
            used.push(left.splice(k, 1)[0]);
            return true;
          })
        )
          return [{ fusion: f, used }];
      }
      return [];
    });
  // Gatling Dragon's three coins: each head destroys a monster, ours (cheapest first) once theirs run out. `friends`: values.
  const gatlingSwing = (friends) => {
    const foes = enemy.map(value).sort((a, b) => b - a),
      mine = [...friends].sort((a, b) => a - b);
    let sum = 0;
    for (let heads = 1; heads <= 3; heads++) {
      const hits = Math.min(heads, foes.length),
        loss = Math.min(heads - hits, mine.length);
      sum +=
        ([1, 3, 3, 1][heads] / 8) *
        (foes.slice(0, hits).reduce((a, b) => a + b, 0) -
          mine.slice(0, loss).reduce((a, b) => a + b, 0));
    }
    return sum;
  };
  // What a Hex plan is worth now, or -1. Gatling Dragon: its coins have their monsters to hit (the bar its own rule uses), and
  // a Blowback Dragon material with its effect still to use fires first. Reaper on the Nightmare: Spirit Reaper and Hex are
  // both walled (no monster of theirs Hex beats), they hold cards, and our LP can take its 800 ATK being attacked.
  function hexScore(plan, hex) {
    const f = plan.fusion,
      n = name(f),
      gone = [hex, ...plan.used],
      left = own.filter((x) => !gone.some((g) => same(g, x)));
    if (n === "Gatling Dragon") {
      if (!enemy.length) return -1;
      if (
        plan.used.some(
          (x) =>
            name(x) === "Blowback Dragon" &&
            (prompt?.activates || []).some((a) => same(a, x)),
        ) &&
        enemyCards.length &&
        best(enemyCards) >= 900
      )
        return -1;
      const swing = gatlingSwing([
        ...left.map(value),
        Math.max(0, data(f).attack ?? 2600),
      ]);
      // When our attackers after the Fusion beat every monster of theirs anyway, Gatling's own rule wants 2200: below that the
      // Fusion only swapped Blowback and Hex for one attacker, its coins unused (sim game 43).
      const strikers = [
        ...attacks
          .filter((a) => !a.attack_count && !gone.some((g) => same(g, a)))
          .map(atk),
        ...(e.phase === 4 ? [Math.max(0, data(f).attack ?? 0)] : []),
      ];
      const easy =
        e.player === p &&
        e.phase === 4 &&
        e.turn > 1 &&
        !e.battleProtected?.[1 - p] &&
        !theirBack.length &&
        enemy.every(
          (t) =>
            face(t) &&
            ![
              "Spirit Reaper",
              "Marshmallon",
              "Newdoria",
              "Yomi Ship",
              "Reflect Bounder",
            ].includes(name(t)) &&
            strikers.some((v) => v > guard(t)),
        );
      return swing > (easy ? 2200 : 700) ? swing : -1;
    }
    if (n === "Reaper on the Nightmare") {
      const reaper = plan.used.find((x) => name(x) === "Spirit Reaper");
      if (
        e.phase !== 4 ||
        prompt?.to_bp === false ||
        !enemy.length ||
        !effectsEnabled(p) ||
        !q(1 - p, L.HAND).length ||
        e.lp[p] < 4000 ||
        hex.attack_count > 0
      )
        return -1;
      if (
        (reaper && (reaper.attack_count > 0 || attackBlocked(reaper, p))) ||
        enemy.some((t) => face(t) && guard(t) < atk(hex))
      )
        return -1;
      return 1400;
    }
    // Soul deck review, 2026-12-08 (Xaddgx: "it doesn't seem to know it has a fusion effect"): any other DARK Fusion
    // (Soul Hunter from Lord of the Lamp or Invader from Another Dimension, Dark Balter the Terrible) when it, Fusion Weapon in
    // hand included, beats their strongest monster that no material beats, as Polymerization's own rule asks (fusionChoices).
    const made = atk(f) + weaponBoost(f),
      top = Math.max(atk(hex), ...plan.used.map(atk));
    // cpu-decks forum review 2026-12-14 (misc group, Big Koala: "AI should always activate this card's effect"): also when
    // a 3000+ ATK Fusion is 1000+ stronger than its best material and at least the ATK of everything it spends (Hex 1000 +
    // Big Koala 2700 -> Master of Oz 4200), even if a material already beats their strongest monster.
    if (
      made >= 3000 &&
      made >= top + 1000 &&
      made >= [hex, ...plan.used].reduce((s, x) => s + Math.max(0, atk(x)), 0)
    )
      return made - top;
    return made > threat && top <= threat && made > top ? made - top : -1;
  }
  const hexBest = (hex) =>
    hex
      ? hexPlans(undefined, HEXES[name(hex)] || "DARK")
          .map((plan) => ({ ...plan, score: hexScore(plan, hex) }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)[0] || null
      : null;
  // A Hex would fuse with what is here: a material of a Hex plan face-up on our field or in hand, and no face-up Hex yet.
  // Mystic Tomato and Sangan fetch Hex for it (both cards' own rules otherwise pick by ATK).
  const hexWanted = () =>
    !own.some((x) => face(x) && name(x) === HEX) &&
    !hand.some((x) => name(x) === HEX) &&
    hexPlans(
      [...own, ...hand].filter((x) => monster(x) && name(x) !== HEX),
    ).some((pl) => name(pl.fusion) === "Gatling Dragon");
  // Mushroom Man deck review, 2026-11-30 (Araw's Mushroom Man Control): Mushroom Man #2 burns whoever controls it at
  // their Standby Phase, and its controller may pay 500 at their own End Phase to hand it over. Kaiser Colosseum then caps
  // the opponent's monsters at our count, so with one monster of ours and Mushroom Man on their side they cannot summon.
  // Only these cards (and Ojama Trio / Mask of Restrict beside our own Kaiser Colosseum or Crush Card Virus) are judged
  // here; everything else returns null and falls through to the usual rules.
  function mushroomPlanValue(c, chain, n) {
    const kaiser = back.some(
        (x) => face(x) && name(x) === "Kaiser Colosseum" && !x.is_disabled,
      ),
      theirHand = q(1 - p, L.HAND).length;
    if (n === "Mushroom Man #2") {
      // Only the End Phase hand-over is optional (the Standby burn is forced). Handed over beside no monster of ours, it
      // attacked our empty field for 1250 (baseline game 02: 1800+1800+1250 in one turn), so keep it then, unless our Swords
      // of Revealing Light stops their attacks or their Kaiser Colosseum keeps our zones full with it.
      if (!chain || e.player !== p || e.phase !== 512) return null;
      if (e.lp[p] <= 500) return -1;
      const others = own.filter((x) => !same(x, c)).length,
        swords = back.some(
          (x) => face(x) && name(x) === "Swords of Revealing Light",
        );
      return others ||
        swords ||
        theirBack.some((x) => face(x) && name(x) === "Kaiser Colosseum")
        ? 80
        : -1;
    }
    // Kaiser Colosseum only ever limits the opponent: up in our Main Phase once we have, or can summon, a monster.
    if (n === "Kaiser Colosseum") {
      if (
        chain ||
        e.player !== p ||
        !(e.phase === 4 || e.phase === 256) ||
        back.some((x) => !same(x, c) && face(x) && name(x) === n)
      )
        return -1;
      return own.length || hand.some((x) => monster(x) && lvl(x) <= 4)
        ? 72
        : -1;
    }
    // Crush Card Virus (never activated before: no rule) Tributes a DARK monster with 1000 or less ATK (Sangan first, by
    // expendable) and destroys their face-up 1500+ ATK monsters, their hand's and their draws' for 3 turns.
    if (n === "Crush Card Virus") {
      // Soul deck review, 2026-12-08 (Xaddgx): never a Set Flip monster still to flip (Cyber Jar was Tributed face-down
      // twice in 60 duels, its board wipe lost).
      const fodder = own.filter(
        (x) =>
          hasAttribute(x, "DARK") &&
          (data(x).attack ?? 0) <= 1000 &&
          (data(x).attack ?? 0) >= 0 &&
          !(!face(x) && data(x).type & 0x200000),
      );
      if (
        !fodder.length ||
        [...back, ...theirBack].some(
          (x) => face(x) && name(x) === "Mask of Restrict",
        )
      )
        return -1;
      if (live(enemy).some((x) => atk(x) >= 1500)) return 90;
      // Unseen: at the start of their turn they hold the most cards. Only for Sangan, whose search pays the Tribute back.
      return chain &&
        e.player === 1 - p &&
        e.phase <= 2 &&
        theirHand >= 4 &&
        fodder.some((x) => name(x) === "Sangan")
        ? 75
        : -1;
    }
    // Mask of Restrict stops our own Crush Card Virus Tribute: held while one is unused, unless they hold our Mushroom Man
    // (then it keeps them from Tributing it away).
    if (
      n === "Mask of Restrict" &&
      [...hand, ...back].some(
        (x) => !same(x, c) && name(x) === "Crush Card Virus" && !face(x),
      ) &&
      !enemy.some((x) => face(x) && name(x) === "Mushroom Man #2")
    )
      return -1;
    // Ojama Trio beside our Kaiser Colosseum and a monster of ours: 3 Tokens over our count lock their Monster Zones, so it
    // goes off before their Main Phase (their Draw/Standby Phase, or our Main Phase 2 / End Phase).
    if (
      n === "Ojama Trio" &&
      kaiser &&
      own.length &&
      enemy.length <= 2 &&
      theirHand
    ) {
      if (
        chain
          ? (e.player === 1 - p && e.phase <= 2) ||
            (e.player === p && e.phase >= 256)
          : e.player === p && e.phase === 256
      )
        return 80;
    }
    return null;
  }
  // cpu-decks forum review 2026-12-14 (Xaddgx's Van'Dalgyon deck): A Deal with Dark Ruler Special Summons Berserk Dragon
  // (3500 ATK, attacks every monster) once a Level 8+ monster of ours went from the field to the GY this turn. It is ready
  // in hand on our turn or Set, while a Berserk Dragon is left in the hand or Deck. A Level 8+ monster of ours is then the
  // Tribute paid first (Monster Gate, a Tribute Summon: smart tributeAdj), and Monster Gate is worth it for that alone.
  const dealReady = () =>
    ((e.player === p && has(hand, "A Deal with Dark Ruler")) ||
      back.some((x) => !face(x) && name(x) === "A Deal with Dark Ruler")) &&
    [...hand, ...q(p, L.DECK)].some((x) => name(x) === "Berserk Dragon");
  // cpu-decks forum review 2026-12-14 (Van'Dalgyon deck, Xaddgx): Lighten the Load shuffles a Level 7+ monster from the hand
  // into the Deck to draw 1. With no rule it shuffled back Van'Dalgyon, the deck's only Level 7+ card in hand (base run game
  // 01, turn 2). Never a monster that Special Summons itself from the hand (Van'Dalgyon); first a monster only its own card
  // brings out, when that card takes it from the Deck as well (Berserk Dragon); then one we cannot Tribute Summon this
  // turn. -1 keeps the card.
  const summonedFromDeckBy = (c) => {
    const k = /Must be Special Summoned with "([^"]+)"/i.exec(cardText(c))?.[1];
    if (!k) return false;
    const src = [...hand, ...back, ...q(p, L.DECK), ...grave].find(
      (x) => name(x) === k,
    );
    return !!src && /from your (?:hand or )?Deck/i.test(cardText(src));
  };
  const lightenScore = (c) => {
    if (!monster(c) || lvl(c) < 7 || c.location !== L.HAND) return -1;
    const t = cardText(c);
    if (/Special Summon this card from your hand/i.test(t)) return -1;
    if (summonedFromDeckBy(c)) return 3000 + atk(c) / 10;
    if (/Cannot be Normal Summoned/i.test(t)) return -1;
    const bodies = own.filter(
      (x) => monster(x) && name(x) !== "Sheep Token",
    ).length;
    return bodies >= 2 && e.normalSummonTurn?.[p] !== e.turn
      ? -1
      : 1000 + atk(c) / 10;
  };
  // cpu-decks forum review 2026-12-14 (Van'Dalgyon deck, Xaddgx): Metal Reflect Slime, a Trap Monster that cannot attack,
  // stays Set until it is needed: in a Battle Phase while we control no monster (a 3000 DEF wall), or in our Main Phase 1
  // as the last Tribute a monster in hand still needs (Normal Summon unused; a Level 8+ Tribute also readies A Deal with Dark
  // Ruler). The shared Trap Monster rule flipped it in every Main Phase of ours.
  const slimeValue = (chain) => {
    if (free <= 0) return -1;
    if (chain) return e.phase >= 8 && e.phase < 256 && !own.length ? 80 : -1;
    if (e.player !== p || e.phase !== 4 || e.normalSummonTurn?.[p] === e.turn)
      return -1;
    const bodies = own.filter(
      (x) => monster(x) && name(x) !== "Sheep Token",
    ).length;
    return hand.some(
      (x) =>
        monster(x) &&
        !(data(x).type & 0x40c0) &&
        lvl(x) >= 5 &&
        !/cannot be Normal Summoned/i.test(cardText(x)) &&
        (lvl(x) >= 7 ? 2 : 1) === bodies + 1,
    )
      ? 75
      : -1;
  };
  // cpu-decks forum review 2026-12-14 (Sorcerer of Dark Magic deck, Xaddgx): Magical Dimension's Tribute keeps Magical
  // Scientist while a Level 6 or lower Fusion is left to call and we have more than 1000 LP.
  const dimensionCost = (x) =>
    value(x) +
    (name(x) === "Magical Scientist" &&
    face(x) &&
    e.lp[p] > 1000 &&
    q(p, L.EXTRA).some((f) => data(f).type & 0x40 && lvl(f) <= 6)
      ? 2500
      : 0);
  // cpu-decks forum review 2026-12-14 (Black Luster Soldier deck): Burst Breath's best Tribute, a face-up Dragon of ours:
  // what it destroys of theirs (face-up, DEF up to its ATK) less what it destroys of ours and the Dragon itself.
  const burstBreathPick = () => {
    let best = null;
    for (const d of live(own).filter((x) => race(x) === "Dragon")) {
      const hit = (side) =>
          live(side)
            .filter(
              (x) =>
                !same(x, d) && (x.defense ?? data(x).defense ?? 0) <= atk(d),
            )
            .reduce((s, x) => s + value(x), 0),
        net = hit(enemy) - hit(own) - value(d);
      if (!best || net > best.net) best = { d, net };
    }
    return best;
  };
  function activation(c, chain) {
    const n = name(c),
      d = data(c),
      spent = c.location === L.GRAVE || c.location === L.REMOVED;
    // cpu-decks forum review 2026-12-14 (Xaddgx's Van'Dalgyon deck): A Deal with Dark Ruler is only offered when it resolves;
    // with no rule it passed all 41 chances. Van'Dalgyon's own Special Summon from the hand, after our Counter Trap negated
    // their card, passed 12 of 12 (an optional trigger with no rule passes when offered in a chain).
    if (n === "A Deal with Dark Ruler")
      return free > 0 && !(e.inDamageStep || e.phase === 32 || e.phase === 64)
        ? 95
        : -1;
    if (n === "Van'Dalgyon the Dark Dragon Lord" && c.location === L.HAND)
      return free > 0 ? 100 : -1;
    if (n === "Lighten the Load" && c.location === L.SZONE && face(c))
      return hand.some((x) => lightenScore(x) > 0) ? 70 : -1;
    // Trap Jammer (Counter Trap: their Trap in the Battle Phase) had no rule: it passed all 4 chances. It is only offered then.
    if (n === "Trap Jammer") {
      const link = (e.activeChain || []).at(-1);
      return chain && link && !link.inactive && link.player === 1 - p
        ? 100
        : -1;
    }
    if (n === "Metal Reflect Slime" && c.location === L.SZONE)
      return slimeValue(chain);
    if (
      n === "Monster Gate" &&
      !chain &&
      e.player === p &&
      [4, 256].includes(e.phase) &&
      free > 0 &&
      q(p, L.DECK).length >= 10 &&
      dealReady() &&
      own.some((x) => monster(x) && lvl(x) >= 8 && !(data(x).type & 0x4000))
    )
      return 88;
    // cpu-decks forum review 2026-12-14 (Xaddgx's Sorcerer of Dark Magic deck): Spell Economics (no LP paid for Spells) had
    // no rule and was never activated (0 of 542). The deck pays LP for Dark Magic Curtain, Brain Control, Premature Burial and
    // Diffusion-Wave Motion: activate it first, once. Sorcerer of Dark Magic negates every Trap activated, ours too: it
    // negates each Trap of theirs (free, no limit) and never one of ours; with no rule it passed all 10 chances.
    if (n === "Spell Economics")
      return !chain &&
        e.player === p &&
        [4, 256].includes(e.phase) &&
        !back.some((x) => face(x) && name(x) === n)
        ? 110
        : -1;
    if (n === "Sorcerer of Dark Magic" && c.location === L.MZONE) {
      const link = (e.activeChain || []).at(-1);
      return chain &&
        link &&
        !link.inactive &&
        link.player === 1 - p &&
        data({ code: link.code }).type & 4
        ? 100
        : -1;
    }
    {
      const mush = mushroomPlanValue(c, chain, n);
      if (mush !== null) return mush;
    }
    if (n === "Blind Destruction") return blindDestructionValue();
    if (n === "Needle Wall") return needleWallValue();
    if (n === "Des Counterblow") {
      const attacker = e.attackCard;
      if (
        !chain ||
        !attacker ||
        attacker.controller !== 1 - p ||
        e.attackTarget
      )
        return -1;
      const attackValue = Math.max(0, atk(attacker));
      return attackValue > 0 ? 130 + Math.min(20, attackValue / 150) : -1;
    }
    if (n === "King of the Swamp") {
      const canSearch =
        c.location === L.HAND &&
        !has(hand, "Polymerization") &&
        q(p, L.DECK).some((x) => name(x) === "Polymerization");
      // cpu-decks forum review 2026-12-14 (Wattkid deck, Xaddgx: "always activate this card's effect if Polymerization isn't in
      // the hand or on the field"): also when no Fusion is ready yet (6 uses in 148 chances), below other plays. Not while a
      // Set Polymerization is ours.
      if (canSearch && !fusionChoices(false).length)
        return back.some((x) => name(x) === "Polymerization") ? -1 : 70;
      return canSearch && fusionChoices(false).length ? 104 : -1;
    }
    if (n === "The Dragon's Bead") {
      // Continuous Trap: flip it face-up first (any time we have a face-up Dragon); the negation below is
      // a separate effect, offered only once it is face-up and a Trap targets our Dragon.
      const protectedDragon = (t) =>
        t.controller === p &&
        t.location === L.MZONE &&
        face(t) &&
        race(t) === "Dragon";
      const incomingTrap =
        chain &&
        (e.activeChain || []).some(
          (link) =>
            !link.inactive &&
            link.player !== p &&
            !!(data({ code: link.code }).type & 4) &&
            (link.targets || []).some(protectedDragon),
        );
      if (!(c.location === L.SZONE && face(c)))
        return incomingTrap && handCost(c, 1)
          ? 125
          : live(own).some((t) => race(t) === "Dragon")
            ? 60
            : -1;
      if (!chain || !handCost(c, 1)) return -1;
      return incomingTrap ? 125 : -1;
    }
    if (n === "Dangerous Machine Type-6") {
      const expected = dangerousMachineValue(c);
      return expected >= 100 ? 82 + Math.min(18, expected / 120) : -1;
    }
    if (n === "Dice Re-Roll") return hasDiceRollThisTurn(c) ? 86 : -1;
    if (n === "Sand Moth") return chain && c.location === L.GRAVE ? 120 : null;
    if (n === "Canyon") return canyonValue();
    // Leave room for all four messages. Temporary spells can still resolve normally.
    if (
      board &&
      d.type & (0x20000 | 0x40000) &&
      !n.startsWith("Spirit Message") &&
      n !== "Destiny Board" &&
      c.location !== L.SZONE
    )
      return -1;
    if (n === "The Agent of Creation - Venus")
      return free > 0 &&
        e.lp[p] > 500 &&
        [...hand, ...q(p, L.DECK)].some(
          (x) => name(x) === "Mystical Shine Ball",
        )
        ? 100
        : -1;
    if (n === "Mokey Mokey Smackdown")
      return own.some((x) => face(x) && name(x) === "Mokey Mokey") ||
        (hand.some((x) => name(x) === "Mokey Mokey") && free > 0)
        ? 95
        : -1;
    if (n === "Ojama Delta Hurricane!!")
      return ["Ojama Green", "Ojama Yellow", "Ojama Black"].every((part) =>
        own.some((x) => face(x) && name(x) === part),
      ) && enemyCards.some(Boolean)
        ? 150
        : -1;
    if (n === "Rescue Cat") {
      // Its own zone counts: it goes to the Graveyard as the cost (Lua: ft+1). With 3 Sheep Tokens and the Cat (one free
      // zone) the CPU Summoned it and then never used it (Animal March review, 2026-11-29).
      const targets = rescueCatTargets();
      if (!(
        own.some(
          (x) => face(x) && !x.is_disabled && name(x) === "Rescue Cat",
        ) &&
        free + 1 >= 2 &&
        targets.length >= 2
      ))
        return -1;
      // The two Beasts are destroyed in the End Phase, so only call them for something this turn.
      const main = e.player === p && (e.phase === 4 || e.phase === 256),
        best = [...targets].sort((a, b) => atk(b) - atk(a)).slice(0, 2),
        missing = ojamaMissing();
      const tribute =
        main &&
        e.normalSummonTurn?.[p] !== e.turn &&
        hand.some((x) => monster(x) && lvl(x) >= 5);
      const hurricane =
        main &&
        has(hand, "Ojama Delta Hurricane!!") &&
        missing.length <= 2 &&
        missing.every((part) => has(targets, part));
      const attack =
        e.player === p &&
        e.phase === 4 &&
        e.turn > 1 &&
        !enemy.length &&
        best.reduce((sum, x) => sum + atk(x), 0) >= 1000;
      // A face-up Maji-Gire Panda gains 500 ATK for good as each of the two is destroyed (Animal March review, 2026-11-29).
      const panda =
        main &&
        own.some(
          (x) => face(x) && !x.is_disabled && name(x) === "Maji-Gire Panda",
        );
      // Or one of the two beats a face-up monster of theirs (Rescue Cat is Summoned for this too, smart_policy rescueCatReady).
      const strong = [...targets]
        .sort((a, b) => projectedAttack(b) - projectedAttack(a))
        .slice(0, 2);
      const beat =
        e.player === p &&
        e.phase === 4 &&
        e.turn > 1 &&
        enemy.some(
          (t) =>
            face(t) &&
            strong.some(
              (x) =>
                projectedAttack(x) >
                (t.position & 1 ? atk(t) : (t.defense ?? 0)),
            ),
        );
      return tribute || hurricane || attack || panda || beat ? 110 : -1;
    }
    if (n === "Juragedo") {
      if (e.inDamageStep || e.phase !== 8) return -1;
      if (c.location === L.HAND) return chain && free > 0 ? 105 : -1;
      if (c.location === L.MZONE) {
        if (
          own
            .filter((t) => !same(t, c))
            .map(raBoostScore)
            .reduce((best, value) => Math.max(best, value), -1) >= 0
        )
          return 100;
        // Attacked and about to be destroyed: Tribute it for the 1000 ATK (it lasts through our next turn) rather than lose it (user, 2026-11-06).
        const attacker =
          e.attackCard?.controller === 1 - p && same(c, e.attackTarget)
            ? enemy.find((x) => same(x, e.attackCard))
            : null;
        const doomed =
          attacker &&
          face(c) &&
          atk(attacker) > (c.position & 1 ? atk(c) : (c.defense ?? 0));
        const ownStop = (e.activeChain || []).some(
          (l) => l.player === p && !l.inactive,
        );
        // The boosted monster must then beat the attacker, or the replayed attack just destroys it instead (flag 170d9f3c, 2026-11-26).
        return doomed &&
          !ownStop &&
          own.some(
            (t) =>
              !same(t, c) &&
              face(t) &&
              t.position & 1 &&
              atk(t) + 1000 > atk(attacker),
          )
          ? 90
          : -1;
      }
    }
    if (n === "Human-Wave Tactics")
      return chain &&
        e.phase === 512 &&
        free > 0 &&
        q(p, L.DECK).some(lowNormal)
        ? 95
        : -1;
    // hidden info Dec 12: the Deck order is unknown, so not the real top 4 but the odds that 4 random cards hold a Normal Level 3 or lower (at least 1 in 2).
    if (n === "Enchanting Fitting Room") {
      const deck = q(p, L.DECK),
        size = deck.length,
        hits = deck.filter(lowNormal).length;
      let miss = 1;
      for (let i = 0; i < Math.min(4, size); i++)
        miss *= Math.max(0, size - hits - i) / (size - i);
      return e.lp[p] > 800 && free > 0 && hits && miss <= 0.5 ? 100 : -1;
    }
    // Pharaoh Aknamkanon deck (Badaaron's Discord suggestion, 2026-11-28). The First Sarcophagus has no effect on
    // activation, so the generic guess never flipped it (4222 offers, 0 uses): flip it as soon as it can be, while the
    // Second, Third and Spirit of the Pharaoh can still come from the hand or Deck. One face-up copy is enough.
    if (n === "The First Sarcophagus") {
      if (
        c.location !== L.SZONE ||
        face(c) ||
        back.some((x) => face(x) && name(x) === n)
      )
        return -1;
      return sarcPiecesLeft() ? 120 : -1;
    }
    // Great Dezard after its second battle kill: Tribute it for Fushioh Richie (2600, negates targeting Spells/Traps). The
    // engine only offers it once the condition is met and Richie is in the hand or Deck (Badaaron, 2026-11-28).
    if (n === "Great Dezard")
      return c.location === L.MZONE && !chain ? 130 : -1;
    if (n === "Fushioh Richie" && c.location === L.MZONE) {
      // Its effects by description index: 1 = flipped face-up, Special Summon a Zombie from our GY; 0 = turn itself
      // face-down. The core offers both through the chain prompt: "yes to any chain" set it face-down again right after
      // every Flip Summon, in Main Phase 1, so it never attacked (deck trace, 2026-11-28). A generic prompt is the trigger.
      const option = Number(BigInt(c.description || 0) & 0xfffffn);
      if (option === 1) return 90;
      if (option !== 0) return null;
      // Turning itself face-down only pays in Main Phase 2 with a Zombie to revive on its next Flip Summon, and when no
      // face-up monster of theirs beats its 2900 DEF (face-down it also loses its Spell/Trap negation).
      const zombie = grave.some(
        (x) =>
          monster(x) &&
          race(x) === "Zombie" &&
          name(x) !== "Spirit of the Pharaoh" &&
          !(data(x).type & 0x40),
      );
      return e.player === p &&
        e.phase === 256 &&
        face(c) &&
        zombie &&
        free > 0 &&
        !live(enemy).some((t) => monster(t) && atk(t) >= 2900)
        ? 70
        : -1;
    }
    // Spirit of the Pharaoh's Summon trigger brings back up to 4 Level 2 Zombie Normal Monsters.
    if (n === "Spirit of the Pharaoh") return c.location === L.MZONE ? 100 : -1;
    if (n === "Thousand Energy") return thousandEnergyValue();
    if (n === "Terraforming")
      return (archfiendBody || archfiendDeck()) &&
        q(p, L.DECK).some((x) => name(x) === "Pandemonium")
        ? 95
        : -1;
    if (n === "Pandemonium") return archfiendBody || archfiendDeck() ? 90 : -1;
    if (n === "Frontline Base") {
      // A Union with a partner on the field, or a free body for a Panther Warrior with nothing else to Tribute: Second Goblin
      // was dumped with no Giant Orc and none was left when one came (2026-11-28). Placing the Base itself costs nothing.
      const fodder =
        [...own, ...hand].some((x) => name(x) === "Panther Warrior") &&
        !own.some((x) => name(x) !== "Panther Warrior" && atk(x) <= 2000);
      // Only Unions that name their partner, while it can still come (Heavy Mech Support Platform takes any Machine). A partner
      // held by Spellbinding Circle does not count: Second Goblin was equipped to a Circled Orc and lost with it (2026-11-29).
      const waits = (x) => {
        const names = [...cardText(x).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
        return (
          isUnion(x) &&
          names.length > 0 &&
          !unionPartners(x).some((t) => !attackBlocked(t, p)) &&
          [...hand, ...q(p, L.DECK)].some((y) => names.includes(name(y)))
        );
      };
      const unionInHand = hand.some(
        (x) =>
          x.code !== c.code &&
          data(x).type & 1024 &&
          lvl(x) <= 4 &&
          (c.location === L.HAND || fodder || !waits(x)),
      );
      // The idle list's activate entry carries no position: read the live card, or a face-up Base refused every offer
      // (109 of 109 in the all-decks sweep, 2026-11-19).
      const live = back.find((x) => same(x, c)) || c;
      return free > 0 && unionInHand
        ? c.location === L.HAND
          ? 100
          : c.location === L.SZONE && face(live)
            ? 110
            : -1
        : -1;
    }
    // cpu-decks forum review 2026-12-14 (misc group, Big Koala; Xaddgx: "If it is the End Phase of the opponent's turn, or it
    // is the AI's turn, activate this card", or when the Ninja would be destroyed): in their turn it fired in their Draw Phase,
    // leaving Big Koala open to their whole turn. In their turn only in the End Phase, or to save a Ninja that their attack or
    // chain link is aimed at, or from a wipe (Raigeki, Dark Hole, Torrential Tribute...) on the chain.
    if (n === "Ninjitsu Art of Transformation") {
      if (!transformations() || free < 0) return -1;
      if (e.player === p || e.phase === 512) return 100;
      const wipe = (e.activeChain || []).some(
        (a) =>
          a.player !== p &&
          /destroy all (?:face-up )?monsters|destroy all cards on the field|destroy as many monsters|destroy all monsters your opponent controls/i.test(
            e.cards.get(a.code)?.desc || "",
          ),
      );
      return ninjas.some(threatened) || wipe ? 100 : -1;
    }
    if (n === "Level Up!")
      return lvSources.some((source) =>
        [...hand, ...q(p, L.DECK)].some(
          (x) => monster(x) && levelUpFrom(source, x),
        ),
      )
        ? 100
        : -1;
    // Cocoon of Evolution - S (Moth LV line, 2026-11-23): Tribute a "Moth" monster for an Insect from the hand, ignoring its
    // Summoning conditions. Only when the hand's best Insect is a real step up from the weakest Moth it would replace.
    if (n === "Cocoon of Evolution - S") {
      const moths = own.filter(
          (x) =>
            x.location === L.MZONE && monster(x) && /\bMoth\b/i.test(name(x)),
        ),
        insects = hand.filter((x) => monster(x) && race(x) === "Insect");
      return moths.length &&
        insects.length &&
        Math.max(...insects.map((x) => atk(x))) -
          Math.min(...moths.map((x) => atk(x))) >=
          800
        ? 95
        : -1;
    }
    if (n === "Kaibaman")
      return name(c) === "Kaibaman" &&
        hand.some((x) => name(x) === "Blue-Eyes White Dragon")
        ? 100
        : -1;
    // The Creator Incarnate Tributes itself for The Creator from the hand, like Kaibaman: with no rule it was summoned 55
    // times in 60 duels and never used (Creator of Chaos deck review, 2026-12-08).
    if (n === "The Creator Incarnate")
      return !chain &&
        name(c) === n &&
        c.location === L.MZONE &&
        hand.some((x) => name(x) === "The Creator")
        ? 100
        : -1;
    // Ancient Lamp (Lamp deck review, 2026-11-22). Its battle trigger (their attack on it while Set) is always worth it:
    // their attacker fights one of their own monsters. Its Main Phase effect Special Summons La Jinn from the hand for
    // free and is not once per turn; with no rule the generic guess refused it every time (7 of 7 offers).
    if (n === "Ancient Lamp" && e.cpuReviewRules?.lamp !== false) {
      if (chain) return e.player !== p && enemy.length > 1 ? 100 : -1;
      return free > 0 &&
        hand.some((x) => name(x) === "La Jinn the Mystical Genie of the Lamp")
        ? 100
        : -1;
    }
    if (n === "A Hero Emerges") {
      // The opponent picks a random hand card: only worth it when the likely summon blocks or holds.
      const attacker =
        e.attackCard &&
        (enemy.find((x) => same(x, e.attackCard)) || e.attackCard);
      if (
        !chain ||
        !attacker ||
        attacker.controller !== 1 - p ||
        own.length >= 5
      )
        return -1;
      const bodies = hand.filter(
        (x) =>
          monster(x) &&
          !/cannot be Special Summoned/i.test(e.cards.get(x.code)?.desc || ""),
      );
      if (!bodies.length) return -1;
      const power = atk(attacker),
        holds = bodies.filter(
          (x) => atk(x) > power || (data(x).defense ?? 0) > power,
        ).length,
        weak = bodies.length - holds;
      const multi =
        face(attacker) &&
        !attacker.is_disabled &&
        /attack all monsters|attack twice|second attack|two attacks|attack up to/i.test(
          e.cards.get(attacker.code)?.desc || "",
        );
      const direct = !e.attackTarget;
      if (direct && power >= e.lp[p]) return 90;
      if (holds && holds >= weak && !(multi && weak)) return 90;
      if (direct && power >= 2000 && !multi && bodies.length * 2 >= hand.length)
        return 90;
      return -1;
    }
    if (n === "Riryoku") {
      const friends = own.filter((x) => face(x) && atk(x) > 0),
        foes = enemy.filter((x) => face(x) && atk(x) > 0);
      const battleSoon =
        e.player === p &&
        e.phase === 4 &&
        prompt?.to_bp !== false &&
        !e.battleProtected?.[1 - p];
      if (!battleSoon) return -1;
      const attackers = friends
        .filter((x) => battleReady(x) && !(x.attack_count > 0))
        .sort((a, b) => atk(b) - atk(a));
      const attackTargets = foes
        .filter((x) => x.position & 1)
        .sort((a, b) => atk(b) - atk(a));
      if (attackers.length && attackTargets.length) return 95;
      return -1;
    }
    if (n === "Michizure") {
      if (!chain) return -1;
      const bestTarget = Math.max(
        0,
        ...enemy.filter((t) => removalAffects(c, t, n)).map(targetValue),
      );
      return bestTarget >= 1200 ? 95 + Math.min(18, bestTarget / 300) : -1;
    }
    // cpu-decks forum review 2026-12-14 (Miho Nosaka deck): not while a face-up Fusion Gate does the same Fusion Summon for free
    // (Polymerization was spent beside a Gate activated that turn).
    if (
      n === "Polymerization" &&
      !chain &&
      e.player === p &&
      [...back, ...theirBack].some(
        (x) => face(x) && name(x) === "Fusion Gate" && !x.is_disabled,
      )
    )
      return -1;
    if (n === "Polymerization")
      return fusionChoices(
        !!e.fusionSupport?.[p] && e.fusionSupport[p] === e.turn,
      ).length
        ? 95
        : -1;
    // cpu-decks forum review 2026-12-14 (Mythic Dragon and Miho Nosaka decks): Fusion Gate (the Field Spell, not the relic)
    // lets the turn player Fusion Summon by banishing the materials from hand or field, both players. With no rule it was
    // never activated (0 of 967 offers). From the hand: when a Fusion is ready now (before Polymerization, which is kept), or
    // with no Field Spell of ours up while their Extra Deck is empty (then it helps only us). Face-up (ours or theirs), its
    // Fusion Summon: a Fusion 300+ ATK above its best material that beats their strongest monster or has 1500+ ATK (it costs
    // no card, so Miho's 1300-1400 Normals become Man-Eating Black Shark or Marine Beast; not a 900 Fusionist out of a
    // Petit Angel and Beastking on an empty field, Miho after2 game 26 turn 1).
    if (n === "Fusion Gate") {
      if (chain || e.player !== p) return -1;
      const ready = q(p, L.EXTRA).some((f) => {
        const plan = fusionPlan(f);
        return (
          !!plan &&
          plan.score >= 0 &&
          (atk(f) > threat || atk(f) >= 1500) &&
          atk(f) >= Math.max(0, ...plan.used.map(atk)) + 300
        );
      });
      // A prompt card carries no position: a face-up Gate is read from the field (its Fusion Summon, not a card activation).
      if (
        c.location !== L.HAND &&
        [...back, ...theirBack].some((x) => same(x, c) && face(x))
      )
        return ready ? 95 : -1;
      if ([...back, ...theirBack].some((x) => face(x) && name(x) === n))
        return -1;
      // Not as a spare Field Spell while another Field Spell waits in hand (Miho after3 game 03 turn 2: A Legendary Ocean
      // replaced the Gate in the same turn).
      const otherField = hand.some(
        (x) =>
          !same(x, c) && name(x) !== n && (data(x).type & 0x80002) === 0x80002,
      );
      return ready
        ? 96
        : !otherField &&
            !back.some((x) => face(x) && x.sequence === 5) &&
            !q(1 - p, L.EXTRA).length &&
            q(p, L.EXTRA).length
          ? 55
          : -1;
    }
    // cpu-decks forum review 2026-12-14 (Mythic Dragon deck): Centrifugal Field (Field Spell) brings back a listed material
    // when a Fusion Monster is destroyed by a card effect. 0 of 281 offers with no rule. Worth its zone while we control a
    // face-up Fusion Monster and no Field Spell of ours is up.
    if (n === "Centrifugal Field")
      return !chain &&
        e.player === p &&
        c.location === L.HAND &&
        !back.some((x) => face(x) && x.sequence === 5) &&
        live(own).some((x) => data(x).type & 0x40)
        ? 60
        : -1;
    if (n === "Cybernetic Fusion Support")
      return e.lp[p] > 3000 &&
        has(hand, "Polymerization") &&
        fusionChoices(true).some(
          (a) => race(a.c) === "Machine" && !fusionPlan(a.c),
        )
        ? 110
        : -1;
    if (n === "Fusion Weapon")
      return live(own).some((c) => data(c).type & 64 && lvl(c) <= 6) ? 70 : -1;
    // Ritual Weapon: +1500 ATK/DEF on a Level 6 or lower Ritual Monster; Dokurorider with it is Ethan Shark's win condition
    // (Kyky, Discord 2026-11-28). The generic Equip guess (45) lost to Violet Crystal (65), and a second copy went on an
    // already equipped Dokurorider facing only Set monsters under Gravity Bind. A second copy waits for the next Dokurorider
    // unless its 1500 wins a battle or the duel this turn (Ethan Shark deck review, 2026-11-28).
    if (n === "Ritual Weapon") {
      const armed = (t) =>
        back.some(
          (b) =>
            name(b) === "Ritual Weapon" && same(b.equipCard || b.equip_card, t),
        );
      const rituals = live(own).filter(
        (t) =>
          data(t).type & 0x80 &&
          lvl(t) <= 6 &&
          !targetDies(t) &&
          (t.owner === undefined || t.owner === p),
      );
      if (!rituals.length) return -1;
      if (rituals.some((t) => !armed(t))) return 90;
      if (
        e.player !== p ||
        e.phase !== 4 ||
        prompt?.to_bp === false ||
        e.battleProtected?.[1 - p]
      )
        return -1;
      const guard = (x) =>
        x.position & 1 ? atk(x) : (x.defense ?? data(x).defense ?? 0);
      const swings = (t) =>
        battleReady(t) &&
        !(t.attack_count > 0) &&
        (enemy.length
          ? enemy.some(
              (x) => face(x) && atk(t) <= guard(x) && atk(t) + 1500 > guard(x),
            )
          : atk(t) < e.lp[1 - p] && atk(t) + 1500 >= e.lp[1 - p]);
      return rituals.some(swings) ? 85 : -1;
    }
    if (n === "Gatling Dragon") {
      // All heads must destroy a monster, including our own when targets run out.
      // Compare all four coin outcomes instead of treating any enemy as sufficient.
      if (!enemy.length) return -1;
      const foes = enemy.map((t) => value(t)).sort((a, b) => b - a),
        friends = own.map((t) => value(t)).sort((a, b) => a - b);
      let expected = 0;
      for (let heads = 1; heads <= 3; heads++) {
        const hits = Math.min(heads, foes.length),
          loss = Math.min(heads - hits, friends.length);
        expected +=
          ([1, 3, 3, 1][heads] / 8) *
          (foes.slice(0, hits).reduce((a, b) => a + b, 0) -
            friends.slice(0, loss).reduce((a, b) => a + b, 0));
      }
      const easyBattle =
        e.player === p &&
        e.phase === 4 &&
        e.turn > 1 &&
        !e.battleProtected?.[1 - p] &&
        !theirBack.length &&
        enemy.every(
          (t) =>
            face(t) &&
            ![
              "Spirit Reaper",
              "Marshmallon",
              "Newdoria",
              "Yomi Ship",
              "Reflect Bounder",
            ].includes(name(t)) &&
            attacks.some(
              (a) =>
                !a.attack_count &&
                atk(a) > (t.position & 1 ? atk(t) : (t.defense ?? 0)),
            ),
        );
      return expected > (easyBattle ? 2200 : 700) ? 100 : -1;
    }
    if (n === "Blowback Dragon")
      return enemyCards.length && best(enemyCards) >= 900 ? 95 : -1;
    // The Dark - Hex-Sealed Fusion (Gatling Hex deck review, 2026-11-30): fuse when a Hex plan is worth it (hexScore above).
    // Never in a chain window: offered in response to Blowback Dragon's own activation, it Tributed that Blowback before its coins.
    if (HEXES[n] && c.location === L.MZONE) {
      /* cpu-decks forum review 2026-12-14 (misc group, Big Koala): every Hex-Sealed Fusion */ const hex =
        own.find((x) => same(x, c)) || c;
      return !chain && e.player === p && face(hex) && hexBest(hex) ? 90 : -1;
    }
    if (n === "Roulette Barrel")
      return live(enemy).some((c) => lvl(c) >= 1 && lvl(c) <= 6) ? 85 : -1;
    if (n === "Cybernetic Zone")
      return live(own).some(
        (c) => data(c).type & 64 && race(c) === "Machine" && threatened(c),
      )
        ? 100
        : -1;
    if (n === "Heavy Mech Support Platform")
      return c.location === L.SZONE
        ? free > 0 &&
          !live(own).some((c) => race(c) === "Machine" && name(c) !== n)
          ? 50
          : -1
        : live(own).some(
              (t) =>
                !same(c, t) &&
                race(t) === "Machine" &&
                name(t) !== "Gradius' Option" &&
                atk(t) >= 900,
            )
          ? 75
          : -1; // 900, not 1400: Gradius (1200) is the Vagabond deck's main partner; its Option copies Gradius's ATK, so the equip goes on Gradius, never on an Option (Vagabond deck review, 2026-11-29).
    if (n === "Fiendish Engine Ω")
      return e.phase === 512
        ? 85
        : attacks.some((t) => same(t, c)) &&
            ((atk(c) + 1000 >= e.lp[1 - p] && !enemy.length) ||
              (enemy.some(
                (t) => face(t) && atk(t) >= atk(c) && atk(t) < atk(c) + 1000,
              ) &&
                danger))
          ? 85
          : -1;
    if (n === "The Wicked Eraser")
      return c.location === L.GRAVE
        ? 100
        : enemyCards.length > own.length + back.length
          ? 95
          : -1;
    // cpu-decks forum review 2026-12-14 (dice group, Duke Devlin T2): Strike Ninja had no rule (503 offers, 0 uses). Its Quick
    // Effect (2 DARK monsters from our GY or field banished as cost) banishes it until the End Phase: used to dodge, when an
    // attack it loses comes at it or an opposing chain link targets it or destroys/banishes/returns all monsters.
    // cpu-decks forum review 2026-12-14 (dice group, Duke Devlin T2): Pole Position had no rule (2,163 offers, 0 uses). The
    // face-up monster with the highest ATK is unaffected by Spells, so it is flipped in answer to their Spell that would
    // destroy, take or target our monster with the highest ATK on the field. Not earlier: our own Spells (Limiter Removal,
    // Equips) could no longer reach that monster, and leaving the field it destroys the highest-ATK monster.
    if (n === "Pole Position") {
      const link = (e.activeChain || []).filter((l) => !l.inactive).at(-1);
      if (
        !chain ||
        c.location !== L.SZONE ||
        !link ||
        link.player === p ||
        !(data({ code: link.code }).type & 2)
      )
        return -1;
      const faceUp = [...own, ...enemy].filter(face),
        top = Math.max(-1, ...faceUp.map(atk)),
        mine = own.filter((t) => face(t) && atk(t) === top);
      if (!mine.length || enemy.some((t) => face(t) && atk(t) === top))
        return -1;
      const text = e.cards.get(link.code)?.desc || "";
      const hits =
        (link.targets || []).some((t) => mine.some((m) => same(m, t))) ||
        /destroy all\b[^.]*monsters|all monsters on the field|monsters your opponent controls|take control/i.test(
          text,
        );
      return hits && targetValue(mine[0]) >= 1200 ? 100 : -1;
    }
    // cpu-decks forum review 2026-12-14 (dice group, Xaddgx's Dark Scorpions notes). Mustering of the Dark Scorpions had no
    // rule (437 offers, 0 uses): with a face-up Don Zaloog it Special Summons the Dark Scorpions in our hand, after the Normal
    // Summon (still open in Main Phase 1: wait for it). Chick the Yellow bounces only while they control 2+ monsters or a
    // Spell/Trap (it returned our own Torrential Tribute, and itself, on fields where they had neither). Marauding Captain's
    // Special Summon is declined when the only Level 4 or lower monsters in hand are worth more kept there (Cyber Jar's FLIP,
    // Juragedo's own Special Summon from the hand: it summoned Juragedo twice).
    if (n === "Mustering of the Dark Scorpions") {
      if (
        chain ||
        !own.some((t) => face(t) && name(t) === "Don Zaloog") ||
        own.length >= 5 ||
        !hand.some((t) => monster(t) && /^Dark Scorpion - /.test(name(t)))
      )
        return -1;
      return e.phase === 4 && (prompt?.summons || []).length ? -1 : 75;
    }
    if (n === "Dark Scorpion - Chick the Yellow" && chain)
      return enemy.length >= 2 || theirBack.length ? 80 : -1;
    if (n === "Marauding Captain" && chain)
      return hand.some(
        (t) =>
          monster(t) &&
          lvl(t) <= 4 &&
          !(data(t).type & 0x200000) &&
          !/Special Summon this card from your hand/i.test(
            e.cards.get(t.code)?.desc || "",
          ),
      )
        ? 80
        : -1;
    if (n === "Strike Ninja") {
      const me = own.find((t) => same(t, c) && face(t));
      if (!me || !chain) return -1;
      const attacker =
        incoming && incomingTarget && same(me, incomingTarget)
          ? enemy.find((t) => same(t, e.attackCard))
          : null;
      const loses =
        !!attacker &&
        atk(attacker) >
          (me.position & 1 ? atk(me) : (me.defense ?? data(me).defense ?? 0));
      const aimed = (e.activeChain || []).some(
        (l) =>
          !l.inactive &&
          l.player !== p &&
          ((l.targets || []).some((t) => same(t, me)) ||
            /(?:destroy|banish|return) all\b[^.]*monsters/i.test(
              e.cards.get(l.code)?.desc || "",
            )),
      );
      return loses || aimed ? 95 : -1;
    }
    // cpu-decks forum review 2026-12-14 (dice group, Kyky's Shane Jordan note "use Proton Blast when an important coin effect
    // comes"): the GY banish (all heads) also answers our own Gambler of Legend, Sand Gambler (with a monster of theirs to
    // sweep) and Twin-Barrel Dragon, never the opponent's toss; flipped face-up for any coin-tossing card we hold or control.
    if (n === "Proton Blast") {
      const link = (e.activeChain || []).at(-1),
        src = e.name(e.effect?.code);
      if (spent)
        return chain &&
          (!link || link.player === p) &&
          ([
            "Barrel Dragon",
            "Blowback Dragon",
            "Gatling Dragon",
            "Twin-Barrel Dragon",
          ].includes(src) ||
            (["Gambler of Legend", "Sand Gambler"].includes(src) &&
              enemy.length > 0))
          ? 110
          : -1;
      return [...own, ...hand, ...back].some(
        (t) =>
          !same(t, c) &&
          (face(t) || t.location === L.HAND || t.location === L.MZONE) &&
          name(t) !== "Second Coin Toss" &&
          name(t) !== "Lucky Chance" &&
          /\btoss(?:es)? a coin|coin toss/i.test(
            e.cards.get(t.code)?.desc || "",
          ) &&
          !/^(When|If) (?:a|an) coin toss/i.test(
            e.cards.get(t.code)?.desc || "",
          ),
      )
        ? 60
        : -1;
    }
    // Zorc deck review, 2026-11-30: discarded before a Ritual Spell in hand (95), so the Thunder Dragons it adds can pay the
    // Levels; the Ritual first paid the Thunder Dragon itself and lost the search.
    // Soul deck review, 2026-12-08 (Xaddgx): also before the draw Spells (95), so a draw or Graceful Charity's discard
    // never meets the Thunder Dragon whose search thins the Deck first.
    if (n === "Thunder Dragon")
      return q(p, L.DECK).filter((t) => name(t) === n).length >= 1
        ? hand.some((x) => (data(x).type & 0x82) === 0x82)
          ? 96
          : hand.some((x) =>
                [
                  "Pot of Greed",
                  "Graceful Charity",
                  "Upstart Goblin",
                  "Card Destruction",
                  "Card of Safe Return",
                ].includes(name(x)),
              )
            ? 97
            : 90
        : -1;
    if (n === "Skilled Dark Magician")
      return [...hand, ...grave, ...q(p, L.DECK)].some(
        (t) => name(t) === "Dark Magician",
      )
        ? 90
        : -1;
    // These triggers were passed (null in a chain) whenever another card triggered with them, e.g. Coffin Seller (deck trace, 2026-11-06).
    // Legion the Fiend Jester, sent from the field to the GY, adds a Spellcaster Normal Monster from the Deck or GY.
    if (n === "Legion the Fiend Jester") return legionSearch() ? 90 : -1;
    // Dark Magician of Chaos adds a Spell from the GY when summoned.
    if (n === "Dark Magician of Chaos")
      return grave.some((t) => data(t).type & 2) ? 90 : -1;
    if (
      [
        "Senju of the Thousand Hands",
        "Manju of the Ten Thousand Hands",
        "A Cat of Ill Omen",
        "Big Eye",
        "Patrol Robo",
        "Legendary Fiend",
        "Despair from the Dark",
        "Gernia",
        "Agido",
        "Keldo",
        "Mystic Tomato",
        "Giant Rat",
        "Mother Grizzly",
        "Shining Angel",
        "UFO Turtle",
        "The Forgiving Maiden",
        "Poison Mummy",
        "Sonic Jammer",
        "Winged Sage Falcos",
        "Helpoemer",
      ].includes(n)
    )
      return 85;
    if (n === "Night Assailant") return spent || enemy.length ? 90 : -1;
    // Gravekeeper's deck (deck trace, 2026-11-08). Chief, Tribute Summoned, revives a Gravekeeper's from the GY.
    if (n === "Gravekeeper's Chief")
      return free > 0 &&
        grave.some((t) => monster(t) && name(t).startsWith("Gravekeeper's"))
        ? 90
        : -1;
    // Assailant, attacking under Necrovalley, switches the attack target when that wins the battle or adds damage.
    if (n === "Gravekeeper's Assailant") {
      const t = enemy.find((x) => same(x, e.attackTarget));
      if (!t || !face(t)) return -1;
      const a = atk(c),
        guard = t.defense ?? data(t).defense ?? 0;
      return t.position & 1
        ? atk(t) >= a && guard < a
          ? 85
          : -1
        : atk(t) < a
          ? 85
          : -1;
    }
    // Watcher is only offered against a discard effect, which it negates and destroys.
    if (n === "Gravekeeper's Watcher") return 95;
    if (
      n === "Dark Jeroid" ||
      n === "Otohime" ||
      n === "Electromagnetic Bagworm"
    )
      return live(enemy).length ? 85 : -1;
    if (n === "Puppet Master")
      return e.lp[p] > 3500 &&
        free >= 2 &&
        grave.filter((t) => monster(t) && race(t) === "Fiend").length >= 2
        ? 90
        : -1;
    // cpu-decks forum review 2026-12-14 (Orichalcos Soldier deck): Jowgen also fires when it costs us Special Summoned monsters
    // (The Seal of Orichalcos decks Special Summon Gigantes/Reasoning picks), if theirs are worth 1500 more; before it needed
    // none of ours on the field and was used 0 times in 28 chances.
    if (n === "Jowgen the Spiritualist") {
      const ssValue = (side) =>
          live(side)
            .filter((t) => !same(t, c) && (t.summon_type & 0x40000000) !== 0)
            .reduce((s, t) => s + value(t), 0),
        theirs = ssValue(enemy);
      if (
        theirs > 0 &&
        !hand.some((t) => exodiaPieces.has(t.code)) &&
        handCost(c, 1) &&
        theirs - ssValue(own) >= 1500
      )
        return 100;
    }
    if (n === "Jowgen the Spiritualist")
      return !hand.some((t) => exodiaPieces.has(t.code)) &&
        handCost(c, 1) &&
        enemy.some((t) => (t.summon_type & 0x40000000) !== 0) &&
        !own.some((t) => !same(t, c) && (t.summon_type & 0x40000000) !== 0)
        ? 100
        : -1;
    if (n === "Super Roboyarou")
      return !enemy.length && has(q(p, L.EXTRA), "Super Robolady") ? 80 : -1;
    if (n === "Super Robolady")
      return enemy.length > 0 && has(q(p, L.EXTRA), "Super Roboyarou")
        ? 80
        : -1;
    if (n === "Spirit Ryu") {
      const t = e.attackTarget && enemy.find((x) => same(x, e.attackTarget)),
        power = t
          ? t.position & 1
            ? atk(t)
            : (t.defense ?? data(t).defense ?? 0)
          : 0;
      return handCost(c, 1, (x) => race(x) === "Dragon" && atk(x) <= 1700) &&
        incoming === false &&
        same(c, e.attackCard) &&
        t &&
        face(t) &&
        power >= atk(c) &&
        power < atk(c) + 1000
        ? 80
        : -1;
    }
    if (n === "Bazoo the Soul-Eater")
      return grave.some(monster) &&
        enemy.some((t) => face(t) && atk(t) >= atk(c) && atk(t) < atk(c) + 900)
        ? 70
        : -1;
    if (n === "Hysteric Fairy")
      return has(own, "Fire Princess") &&
        own.filter((t) => atk(t) <= 500).length >= 2
        ? 60
        : -1;
    if (n === "Royal Keeper" || n === "Wandering Mummy") return -1; // Avoid repeat set/flip loops that surrender attacks.
    if (n === "Dragged Down into the Grave")
      return !hand.some((t) => exodiaPieces.has(t.code)) &&
        hand.filter((t) => !same(t, c)).length === 1 &&
        has(hand, "Sinister Serpent") &&
        q(1 - p, L.HAND).length &&
        q(p, L.DECK).length > 1
        ? 70
        : -1;
    if (n === "Return of the Doomed")
      return handCost(c, 1, monster) &&
        grave.some((t) => monster(t) && atk(t) >= 2400) &&
        danger
        ? 50
        : -1;
    if (n === "Chosen One") return -1; // Losing three cards two thirds of the time is worse than normal summoning.
    if (
      n === "Dark Designator" ||
      n === "Spirit Elimination" ||
      n === "Earthshaker"
    )
      return -1; // Do not give away resources or make blind declarations.
    if (n === "Seal of the Ancients")
      return e.lp[p] > 4000 &&
        [...enemy, ...theirBack].filter((t) => !face(t)).length >= 3
        ? 40
        : -1;
    if (n === "Mesmeric Control")
      return live(enemy).some((t) => t.position & 4) &&
        !enemy.some((t) => t.position & 1)
        ? 50
        : -1;
    if (n === "Nobleman of Extermination" || n === "Bait Doll")
      return theirBack.some((t) => !face(t)) ? 75 : -1;
    if (n === "Double Snare")
      return live(enemyCards).some((t) =>
        ["Jinzo", "Royal Decree"].includes(name(t)),
      )
        ? 90
        : -1;
    if (n === "Malevolent Catastrophe")
      return incoming &&
        theirBack.length > back.filter((t) => !same(t, c)).length
        ? 100
        : -1;
    // Ceasefire flips every monster first, so our own set Effect Monsters also count toward lethal.
    if (n === "Ceasefire") {
      const effects = [...own, ...enemy].filter(
          (t) => face(t) && data(t).type & 32,
        ).length,
        ownSet = own.filter((t) => !face(t) && data(t).type & 32).length;
      return effects >= 3 || (effects + ownSet) * 500 >= e.lp[1 - p] ? 90 : -1;
    }
    if (n === "Riryoku Field" || n === "Curse of Royal")
      return chain && e.effect?.player === 1 - p ? 95 : -1;
    if (n === "Imperial Order")
      return e.lp[p] > 1400 &&
        chain &&
        e.effect?.player === 1 - p &&
        !!(data({ code: e.effect.code }).type & 2)
        ? 95
        : -1;
    if (n === "Cold Wave")
      return ownPower > enemyPower + 1500 &&
        theirBack.length > 0 &&
        !hand.some((t) => data(t).type & 6 && !same(t, c))
        ? 65
        : -1;
    if (n === "Last Turn")
      return e.player !== p &&
        e.lp[p] <= 1000 &&
        live(own).some((t) => name(t) === "Jowgen the Spiritualist")
        ? 110
        : -1;
    if (n === "Mask of Restrict")
      return chain &&
        e.player !== p &&
        !hand.some((t) => monster(t) && lvl(t) > 4) &&
        !has(own, "Insect Queen")
        ? 60
        : -1;
    if (n === "Light of Intervention")
      return ![...hand, ...own].some((t) => data(t).type & 0x200000) &&
        (e.player !== p || e.phase < 4)
        ? 45
        : -1;
    if (n === "Prohibition") return -1; // No reliable declaration from hidden opponent deck contents.
    if (n === "Chain Energy")
      return e.lp[p] > e.lp[1 - p] + 2000 && ownPower > enemyPower ? 60 : -1;
    if (n === "Vengeful Bog Spirit")
      return danger && ownPower < enemyPower ? 60 : -1;
    if (n === "Spirit's Invitation")
      return e.lp[p] > 1500 && [...own, ...hand].some(spirit) && enemy.length
        ? 65
        : -1;
    if (n === "Spiritual Energy Settle Machine")
      return handCost(c, 1) &&
        live(own).some((t) => spirit(t) && atk(t) >= 1700)
        ? 55
        : -1;
    if (n === "Spring of Rebirth")
      return [...own, ...hand].some(spirit) ? 80 : -1;
    if (n === "Sebek's Blessing")
      return e.lp[p] < 8000 || has(own, "Fire Princess") ? 70 : -1;
    // cpu-decks forum review 2026-12-14 (dice group, Xaddgx's Dark Scorpions note "always activate it if it controls a Warrior
    // or Spellcaster"): one face-up Warrior is enough (+200 now, more with each one that follows); it waited for two and was
    // held in 438 of 461 offers.
    if (n === "The A. Forces")
      return live(own).some((t) => race(t) === "Warrior") ? 60 : -1;
    if (n === "Steel Shell") return live(own).some(water) ? 50 : -1;
    if (n === "Power of Kaishin")
      return live(own).some((t) => race(t) === "Aqua") ? 50 : -1;
    if (n === "Cyclon Laser")
      return own.some((x) => face(x) && name(x) === "Gradius") ? 60 : -1; // Face-up only: it equips to a face-up Gradius (Vagabond review, 2026-11-29).
    if (n === "Cestus of Dagla")
      return e.player === p &&
        e.turn > 1 &&
        e.phase === 4 &&
        live(own).some(
          (t) =>
            race(t) === "Fairy" &&
            battleReady(t) &&
            (!enemy.length ||
              enemy.some(
                (x) =>
                  face(x) &&
                  atk(t) + 500 > (x.position & 1 ? atk(x) : (x.defense ?? 0)),
              )),
        )
        ? 65
        : -1;
    if (n === "Cyber-Stein")
      return e.lp[p] > 6000 &&
        free > 0 &&
        q(p, L.EXTRA).some((t) => atk(t) >= 3000 && atk(t) > threat)
        ? 95
        : -1;
    if (n === "Garma Sword Oath")
      return has(hand, "Garma Sword") &&
        [...hand, ...own]
          .filter(
            (t) =>
              monster(t) &&
              name(t) !== "Garma Sword" &&
              !exodiaPieces.has(t.code),
          )
          .reduce((v, t) => v + lvl(t), 0) >= 7
        ? 90
        : -1;
    if (n === "Gamble")
      return q(1 - p, L.HAND).length >= 6 &&
        hand.filter((t) => !same(t, c)).length <= 1 &&
        q(p, L.DECK).length >= 5 &&
        !lethal
        ? 55
        : -1;
    if (n === "Mind Control")
      return e.player === p &&
        ((enemy.length === 1 &&
          attacks.reduce((v, t) => v + atk(t), 0) >= e.lp[1 - p]) ||
          (has(hand, "Polymerization") &&
            enemy.some(
              (t) =>
                face(t) &&
                q(p, L.EXTRA).some((f) =>
                  fusionPlan(f, false, [{ ...t, controller: p }]),
                ),
            )))
        ? 95
        : -1;
    if (n === "Brain Control")
      return e.player === p &&
        e.lp[p] > 1800 &&
        live(enemy).some(
          (t) =>
            !attackBlocked(t, p, true) ||
            hand.some((h) => monster(h) && lvl(h) > 4),
        )
        ? 90
        : -1;
    // cpu-decks forum review 2026-12-14 (Xaddgx's Jinzo - Psycho Voltage deck: "always activate this card, unless there is
    // already an Ectoplasmer on the field"): it only went up beside a Malice Doll already on our field (30 of 569 chances).
    // Malice Doll of Demise comes back each Standby Phase after an effect sends it from the field, so one in hand is enough
    // too. Not followed to the letter: up with only a Malice Doll somewhere in the Deck, it made us Tribute our only beater
    // (Giant Orc, Slate Warrior, Jinzo) at our End Phases and the run fell from 28 to 25 wins (jinzo-psycho-voltage-after).
    // Never a second Ectoplasmer on either field.
    if (n === "Ectoplasmer") {
      if (
        [...back, ...theirBack].some(
          (x) => face(x) && name(x) === n && !same(x, c),
        )
      )
        return -1;
      return [...own, ...hand].some(
        (x) => name(x) === "Malice Doll of Demise",
      ) ||
        live(own).some(
          (t) => Math.max(0, data(t).attack || 0) / 2 >= e.lp[1 - p],
        )
        ? 75
        : -1;
    }
    if (n === "Abyssal Designator") return -1; // A blind declaration usually feeds the enemy graveyard for 1000 LP.
    if (n === "Chiron the Mage")
      return handCost(c, 1, (t) => !!(data(t).type & 2)) &&
        best(theirBack) >= 1000
        ? 95
        : -1;
    // Also when clearing the face-up blockers opens lethal; the discard must not be the monster we summon.
    if (n === "Lightning Vortex")
      return handCost(c, 1) &&
        (live(enemy).length >= 2 ||
          (danger && best(live(enemy)) >= 2400) ||
          (live(enemy).length &&
            !theirBack.some((t) => !face(t)) &&
            planLethal(
              hand.filter((t) => !same(t, c)).length >= 2 ? freeSummon() : [],
              live(enemy),
            )))
        ? 100
        : -1;
    if (n === "Magical Stone Excavation" || n === "Spell Reproduction")
      return handCost(
        c,
        2,
        (t) => n !== "Spell Reproduction" || !!(data(t).type & 2),
      ) && grave.some((t) => data(t).type & 2 && spellValue(t) >= 3000)
        ? 85
        : -1;
    if (n === "The Winged Dragon of Ra") {
      const effect = raEffectName(c);
      // The summon trigger is Ra's only trigger; the core often asks with its generic
      // "Activate the Trigger Effect of ...?" text instead of the effect's own label.
      if (effect === "Increase ATK and DEF" || /trigger effect/i.test(effect)) {
        if (e.player !== p || e.lp[p] <= 100) return -1;
        const ra = own.find(
          (t) => face(t) && name(t) === "The Winged Dragon of Ra",
        );
        if (!ra) return -1;
        if (e.phase >= 256) return atk(ra) <= 0 && raBoostSafe() ? 110 : -1;
        const forecast = Math.max(0, e.lp[p] - 100),
          current = Math.max(0, atk(ra)),
          boosted = current + forecast,
          other = attacks
            .filter((t) => !same(t, ra) && !t.attack_count)
            .reduce((sum, t) => sum + Math.max(0, atk(t)), 0);
        if (
          !enemy.length &&
          !theirBack.some((t) => !face(t)) &&
          battleDamage(boosted + other) >= e.lp[1 - p]
        )
          return 130;
        if (
          enemy.length === 1 &&
          face(enemy[0]) &&
          enemy[0].position & 1 &&
          !resilient(enemy[0]) &&
          boosted > atk(enemy[0]) &&
          battleDamage(boosted - atk(enemy[0]) + other) >= e.lp[1 - p]
        )
          return 130;
        // flag Dec 13 (d8139945, watched duel): with two monsters of theirs out the boosted Ra still wins on its own by attacking
        // the weaker Attack Position one (10100 ATK into a 1300 Bowganian with them at 8000); Ra stayed at 0 ATK instead.
        if (
          enemy.length > 1 &&
          enemy.some(
            (t) =>
              face(t) &&
              t.position & 1 &&
              !resilient(t) &&
              boosted > atk(t) &&
              battleDamage(boosted - atk(t)) >= e.lp[1 - p],
          )
        )
          return 130;
        if (current <= 0 && raBoostSafe()) return 110;
        // Ra's printed effect pays down to 100 LP. Outside a lethal line, only
        // take that risk when its boost creates real battle/damage value and the
        // visible field has no active effect-damage source that could finish us.
        const canBattle =
          e.player === p &&
          !ra.attack_disabled &&
          !ra.attack_count &&
          !attackBlocked(ra, p, true);
        if (
          canBattle &&
          !raBurnRisk() &&
          !enemy.some((t) => face(t) && t.position & 1 && atk(t) >= boosted)
        ) {
          if (!enemy.length && !theirBack.some((t) => !face(t))) {
            const before = battleDamage(current + other),
              after = battleDamage(boosted + other);
            if (after > before) return 112;
          }
          const betterBattle = enemy.some(
            (t) =>
              face(t) &&
              !resilient(t) &&
              (t.position & 1
                ? boosted > atk(t) &&
                  battleDamage(boosted - atk(t)) >
                    battleDamage(Math.max(0, current - atk(t)))
                : current <= (t.defense ?? data(t).defense ?? 0) &&
                  boosted > (t.defense ?? data(t).defense ?? 0)),
          );
          if (betterBattle) return 112;
        }
        return -1;
      }
      if (effect === "Destroy") {
        if (e.lp[p] <= 1600) return -1;
        const ra = own.find(
            (t) => face(t) && name(t) === "The Winged Dragon of Ra",
          ),
          canFight =
            ra &&
            e.player === p &&
            (e.phase === 4 || e.phase === 8) &&
            !ra.attack_count &&
            !ra.attack_disabled &&
            !attackBlocked(ra, p);
        const targets = enemy.filter(
          (t) =>
            face(t) &&
            !t.is_immune &&
            !/unaffected by|cannot be targeted by/i.test(
              e.cards.get(t.code)?.desc || "",
            ),
        );
        const useful = targets.filter(
          (t) =>
            targetValue(t) >= 2200 &&
            !(
              canFight &&
              atk(ra) >
                (t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0))
            ),
        );
        if (useful.length)
          return Math.min(120, 95 + Math.max(...useful.map(targetValue)) / 500);
        return -1;
      }
      // Old cores may omit the effect label; retain the conservative fallback.
      if (atk(c) > 0)
        return e.lp[p] > 1000 && enemy.some((t) => face(t) && atk(t) >= atk(c))
          ? 95
          : -1;
      const forecast = projectedAttack(c),
        otherAttacks = attacks
          .filter((t) => !same(t, c))
          .reduce((sum, t) => sum + Math.max(0, atk(t)), 0);
      return e.lp[p] > 100 &&
        e.player === p &&
        e.phase === 4 &&
        enemy.length === 0 &&
        forecast + otherAttacks >= e.lp[1 - p]
        ? 105
        : -1;
    }
    if (n === "Orb of Yasaka")
      return e.lp[p] < 7000 &&
        live(own).some(
          (t) =>
            spirit(t) &&
            battleReady(t) &&
            enemy.some((a) => face(a) && atk(t) > atk(a)),
        )
        ? 65
        : -1;
    if (n === "Mirror of Yata")
      return live(own).some((t) => spirit(t) && atk(t) >= 1400) ? 65 : -1;
    if (n === "Water Hazard")
      return free === 5 &&
        hand.some((t) => monster(t) && water(t) && lvl(t) <= 4)
        ? 95
        : -1;
    if (n === "Big Wave Small Wave") {
      const bodies = own.filter(water),
        targets = hand
          .filter(
            (t) =>
              water(t) &&
              monster(t) &&
              !(data(t).type & (0x80 | 0x200 | 0x2000000)),
          )
          .sort((a, b) => atk(b) - atk(a));
      return bodies.length &&
        targets.length &&
        targets.slice(0, bodies.length).reduce((v, t) => v + atk(t), 0) >
          bodies.reduce((v, t) => v + atk(t), 0) + 700
        ? 95
        : -1;
    }
    if (n === "Hydro Pressure Cannon")
      return q(1 - p, L.HAND).length &&
        live(own).some(
          (t) =>
            water(t) &&
            lvl(t) <= 3 &&
            battleReady(t) &&
            enemy.some((a) => face(a) && atk(t) > atk(a)),
        )
        ? 65
        : -1;
    if (n === "Fish and Kicks")
      return q(p, L.REMOVED).filter(sea).length >= 3 && best(enemyCards) >= 1200
        ? 95
        : -1;
    if (n === "Salvage")
      return grave.filter((t) => water(t) && monster(t) && atk(t) <= 1500)
        .length >= 2
        ? 85
        : -1;
    if (n === "Surface")
      return free > 0 && grave.some((t) => sea(t) && lvl(t) <= 3) ? 85 : -1;
    if (n === "Fish Depth Charge")
      return q(p, L.DECK).length > 0 &&
        live(own).some(
          (t) =>
            race(t) === "Fish" &&
            (threatened(t) || best(enemyCards) > atk(t) + 700),
        )
        ? 100
        : -1;
    if (n === "Forgotten Temple of the Deep")
      return c.location !== L.SZONE
        ? has(own, "The Legendary Fisherman") || has(back, "Tornado Wall")
          ? 60
          : -1
        : live(own).some((t) => sea(t) && lvl(t) <= 4 && threatened(t))
          ? 100
          : -1;
    if (n === "Aegis of the Ocean Dragon Lord")
      return chain &&
        live(own).some((t) => water(t) && lvl(t) <= 3 && threatened(t))
        ? 100
        : -1;
    if (n === "Muko")
      return chain &&
        e.effect?.player === 1 - p &&
        /draw/i.test(e.cards.get(e.effect.code)?.desc || "")
        ? 100
        : -1;
    // Soul deck review, 2026-12-08: Soul Charge costs this turn's Battle Phase, and it went off beside ready attackers
    // that beat their monsters (game 52: two Twin-Headed Thunder Dragons stayed home beside a lone 800 ATK Humanoid Slime; 7 of
    // 16 traced losses). Not while one of ours wins a battle, unless the Battle Phase is gone anyway (Xaddgx: "Soul Charge if
    // Soul Exchange has already been used").
    if (n === "Soul Charge") {
      if (!(
        e.lp[p] > 2500 &&
        free > 0 &&
        !lethal &&
        grave.some((t) => monster(t) && atk(t) >= 1500)
      ))
        return -1;
      const wins = (a) =>
        !(a.attack_count > 0) &&
        (!enemy.length
          ? atk(a) >= 1000
          : enemy.some((t) =>
              face(t)
                ? atk(a) > (t.position & 1 ? atk(t) : (t.defense ?? 0))
                : atk(a) >= 1900,
            ));
      // With Card of Safe Return face-up each revived monster draws a card (Xaddgx's pairing): two or more are worth the battle.
      const drawn =
        back.some(
          (x) => face(x) && !x.is_disabled && name(x) === "Card of Safe Return",
        ) && grave.filter((t) => monster(t) && atk(t) >= 1000).length >= 2;
      return prompt?.to_bp !== false &&
        e.turn > 1 &&
        !drawn &&
        attacks.some(wins)
        ? -1
        : 90;
    }
    // Spirit Reaper and Reaper on the Nightmare are destroyed when targeted: our own Overpowering Eye killed the Fusion (deck trace, 2026-11-06).
    if (n === "Overpowering Eye")
      return e.player === p &&
        enemy.length &&
        attacks.some(
          (t) =>
            race(t) === "Zombie" &&
            atk(t) <= 2000 &&
            atk(t) > 0 &&
            !targetDies(t),
        )
        ? 85
        : -1;
    if (n === "Zoma the Spirit")
      return free > 0 && (incoming || own.length < 2) ? 80 : -1;
    if (n === "Call of the Earthbound")
      return incoming &&
        own.some(
          (t) =>
            !same(t, incomingTarget) &&
            (name(t) === "Spirit Reaper" ||
              name(t) === "Zoma the Spirit" ||
              (t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0)) >=
                atk(e.attackCard)),
        )
        ? 100
        : -1;
    if (n === "Rafflesia Seduction") return live(enemy).length ? 85 : -1;
    if (n === "Threatening Roar")
      return chain &&
        e.player !== p &&
        !e.battleProtected?.[p] &&
        (danger ||
          live(enemy).some((t) => atk(t) > Math.max(0, ...own.map(atk))))
        ? 95
        : -1;
    if (n === "Destiny Board")
      return back.filter(
        (t) =>
          t.sequence < 5 &&
          !same(t, c) &&
          !name(t).startsWith("Spirit Message"),
      ).length === 0 &&
        ["I", "N", "A", "L"].every((letter) =>
          has([...hand, ...q(p, L.DECK)], 'Spirit Message "' + letter + '"'),
        )
        ? 100
        : -1;
    if (n === "Insect Barrier")
      return enemy.some((t) => face(t) && race(t) === "Insect") ||
        has(back, "DNA Surgery")
        ? 80
        : -1;
    if (n === "Book of Life")
      return free > 0 &&
        grave.some((t) => monster(t) && race(t) === "Zombie") &&
        q(1 - p, L.GRAVE).some(monster)
        ? 95
        : -1;
    if (n === "Call of the Mummy")
      return own.length === 0 &&
        hand.some((t) => monster(t) && race(t) === "Zombie" && lvl(t) > 4)
        ? 90
        : -1;
    // Not on an Ultimate Insect that can still level up: it Tributed a fresh LV3 for a Jirai Gumo (deck trace, 2026-11-07).
    if (n === "Insect Imitation")
      return own.some(
        (t) =>
          !insectGrows(t) &&
          q(p, L.DECK).some(
            (a) =>
              race(a) === "Insect" &&
              lvl(a) === lvl(t) + 1 &&
              atk(a) > atk(t) + 500,
          ),
      )
        ? 85
        : -1;
    if (n === "Insect Queen")
      return e.phase === 512 && free > 0
        ? 85
        : incoming
          ? -1
          : own.some((t) => !same(t, c) && atk(t) < 1000)
            ? 65
            : -1;
    if (n === "Jam Defender")
      return has(own, "Revival Jam") &&
        incoming &&
        name(incomingTarget || {}) !== "Revival Jam"
        ? 90
        : -1;
    if (n === "Giant Rex" || n === "Malice Doll of Demise")
      return spent && free > 0 ? 95 : -1;
    // Beneficial recruiter, FLIP and battle triggers; these are only offered when legal.
    if (
      [
        "Pinch Hopper",
        "Pyramid Turtle",
        "Goblin Zombie",
        "Flying Kamakiri #1",
        "Regenerating Mummy",
        "Skull-Mark Ladybug",
        "Kaiser Sea Horse",
        "Creeping Doom Manta",
        "Ninja Grandmaster Sasuke",
        "Fusilier Dragon, the Dual-Mode Beast",
        "Doomcaliber Knight",
        "Rafflesia Seduction",
        "Ryu Kokki",
        "Dark Dust Spirit",
        "Chorus of Sanctuary",
        "Laser Cannon Armor",
        "Insect Armor with Laser Cannon",
      ].includes(n)
    ) {
      if (n === "Dark Dust Spirit")
        return enemyPower > ownPower - atk(c) + 700 ? 90 : -1;
      if (n === "Rafflesia Seduction") return live(enemy).length ? 85 : -1;
      if (n === "Chorus of Sanctuary")
        return own.some((t) => face(t) && t.position & 4) &&
          !enemy.some((t) => face(t) && t.position & 4)
          ? 40
          : -1;
      if (n === "Laser Cannon Armor" || n === "Insect Armor with Laser Cannon")
        return live(own).some((t) => race(t) === "Insect") ? 60 : -1;
      return 85;
    }
    const unused = unusedCardValue(c, chain, n);
    if (unused !== null) return unused;
    return null;
  }
  // Cards the CPU skipped entirely before October 26: they had no rule, so the
  // generic fallback declined them (any text mentioning "destroy" was refused).
  const spellCounterUsers = new Set([
    "Breaker the Magical Warrior",
    "Blast Magician",
    "Magical Marionette",
    "Royal Magical Library",
    "Hannibal Necromancer",
    "Skilled Dark Magician",
    "Skilled White Magician",
    "Apprentice Magician",
    "Silent Magician LV4",
    "Mythical Beast Cerberus",
    "Magical Plant Mandragola",
    "Tower of Babel",
  ]);
  const spellCounters = (card) => {
    const live = [...own, ...back].find((x) => same(x, card)) || card,
      raw = live.counters || {};
    return Array.isArray(raw)
      ? raw
          .filter((x) => (x.type & 0xfff) === 1)
          .reduce((s, x) => s + x.count, 0)
      : Number(raw[1] || 0);
  };
  const spellCounterRoom = (x) =>
      Number(x.counters?.[1] ?? x.counters?.["1"] ?? 0) <
      ({
        "Skilled Dark Magician": 3,
        "Skilled White Magician": 3,
        "Breaker the Magical Warrior": 1,
        "Hannibal Necromancer": 1,
        "Apprentice Magician": 1,
      }[name(x)] ?? Infinity),
    counterUserOnField = (source) =>
      own.some(
        (x) =>
          !same(x, source) &&
          face(x) &&
          spellCounterUsers.has(name(x)) &&
          spellCounterRoom(x),
      );
  const cardText = (card) => e.cards.get(card.code)?.desc || "";
  const isUnion = (card) =>
    monster(card) && /\bunequip\b/i.test(cardText(card));
  // Monsters a Union can equip to: the quoted names in its text, or a Type (Heavy Mech Support Platform: Machine).
  const unionPartners = (union) => {
    const text = cardText(union),
      names = [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]),
      type = /equip(?: it)? to (?:a |an |1 )?(\w[\w-]*)[- ]Type monster/i.exec(
        text,
      )?.[1];
    return live(own).filter(
      (x) =>
        !same(x, union) &&
        monster(x) &&
        (names.includes(name(x)) || (type && race(x) === type)),
    );
  };
  // Contact fusions ("Must first be Special Summoned (from your Extra Deck) by banishing the above cards").
  const contactMaterials = (fusion) => {
    const text = cardText(fusion);
    return /Must first be Special Summoned \(from your Extra Deck\) by banishing/i.test(
      text,
    )
      ? [...text.split("Must first")[0].matchAll(/"([^"]+)"/g)].map((m) => m[1])
      : [];
  };
  const contactEffectTarget = {
    "XY-Dragon Cannon": () => theirBack.some(face),
    "XZ-Tank Cannon": () => theirBack.some((x) => !face(x)),
    "YZ-Tank Dragon": () => enemy.some((x) => !face(x)),
    "XYZ-Dragon Cannon": () => enemyCards.length > 0,
  };
  // Summon a contact fusion when it beats something its materials cannot, or its removal effect has a target.
  // `missing` names a piece still to be summoned from the hand this turn.
  function contactFusionUseful(fusion, missing = []) {
    const names = contactMaterials(fusion);
    if (!names.length) return false;
    const materials = names.map(
      (m) =>
        live(own).find((x) => monster(x) && name(x) === m) ||
        (missing.includes(m) ? hand.find((x) => name(x) === m) : null),
    );
    if (materials.some((x) => !x)) return false;
    const power = (t) =>
        t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0),
      strongest = Math.max(...materials.map(atk)),
      toBeat = Math.max(0, ...live(enemy).filter(monster).map(power));
    const fusionAttack = data(fusion).attack ?? 0,
      effect = contactEffectTarget[name(fusion)];
    return (
      (toBeat >= strongest && fusionAttack > toBeat) ||
      (!!effect && effect() && hand.length > missing.length)
    );
  }
  function unusedCardValue(c, chain, n) {
    const text = e.cards.get(c.code)?.desc || "",
      deck = () => q(p, L.DECK),
      mainPhase = e.player === p && (e.phase === 4 || e.phase === 256);
    // LV monsters: Standby/End Phase level-up triggers are only offered when the next level can be summoned.
    if (
      chain &&
      / LV\d+$/.test(n) &&
      c.location === L.MZONE &&
      (e.phase === 2 || e.phase === 512) &&
      n !== "Horus the Black Flame Dragon LV8"
    )
      return 92;
    // Spell negation; paid negations skip removal that would only hit cards we would not miss.
    if (
      [
        "Horus the Black Flame Dragon LV8",
        "Anti-Spell",
        "Cursed Seal of the Forbidden Spell",
      ].includes(n)
    ) {
      if (!chain || e.effect?.player !== 1 - p) return -1;
      const link = (e.activeChain || []).at(-1),
        incoming = link && !link.inactive ? e.name(link.code) : "";
      if (
        n !== "Horus the Black Flame Dragon LV8" &&
        [
          "Mystical Space Typhoon",
          "Heavy Storm",
          "Harpie's Feather Duster",
          "Giant Trunade",
        ].includes(incoming) &&
        !back.some((x) => !same(x, c) && backValue(x) >= 600)
      )
        return -1;
      return 100;
    }
    if (n === "Divine Wrath") {
      if (!chain || e.effect?.player !== 1 - p) return -1;
      const source = enemy.find((x) => face(x) && x.code === e.effect.code);
      // cpu-decks forum review 2026-12-14 (Xaddgx's Van'Dalgyon deck): with Van'Dalgyon in hand and a free zone, negating any
      // monster effect of theirs also Special Summons it (and revives a monster from our GY): worth a discard other than
      // Van'Dalgyon. It passed on Lady Ninja Yae, Mask of Darkness, Masked Dragon and Newdoria with it in hand.
      const van = "Van'Dalgyon the Dark Dragon Lord";
      if (free > 0 && has(hand, van) && handCost(c, 1, (x) => name(x) !== van))
        return 96;
      return source && value(source) >= 1000 ? 98 : -1;
    }
    // Second Goblin, equipped: turn its Giant Orc back to Attack Position, which the Orc cannot do itself for two turns
    // after attacking. In Main Phase 1 when the Orc can then attack (it goes back to Defense after the Battle Phase), in
    // Main Phase 2 when 2200 ATK is a safer wall than 0 DEF. Never the unequip (Kyky's Sergei Ivanoff deck, Discord 2026-11-28).
    if (n === "Second Goblin" && c.location === L.SZONE) {
      const card = back.find((x) => same(x, c)) || c,
        orc = own.find((x) => same(card.equipCard || card.equip_card, x));
      if (
        Number(c.description) !== 19086954 * 1048576 + 2 ||
        !orc ||
        !face(orc) ||
        orc.position & 1 ||
        !mainPhase
      )
        return -1; // aux.Stringid(id,2): its position effect
      const guard = (t) =>
        t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0);
      if (
        e.phase === 4 &&
        prompt?.to_bp &&
        !attackBlocked(orc, p) &&
        (!enemy.length || enemy.some((t) => !face(t) || atk(orc) > guard(t)))
      )
        return 85;
      return enemy.every((t) => face(t) && atk(t) < atk(orc)) ? 75 : -1;
    }
    // Union monsters: equip onto a partner (the engine offers only legal equips); keep an equipped Union in place,
    // and keep it as a monster when it completes a contact fusion worth summoning instead.
    // flag Dec 9 (5bee6c78ac): with Share the Pain in hand and a monster of theirs to take, a Union beside its only partner stays a
    // monster to be the Tribute. Equipped, Des Dendle left Vampiric Orchis as our lone monster: Share the Pain Tributed it and the
    // Union went with it (two cards for their Dark Magician, and no attacker left).
    if (
      monster(c) &&
      isUnion(c) &&
      c.location === L.MZONE &&
      e.player === p &&
      mainPhase &&
      hand.some((x) => name(x) === "Share the Pain") &&
      live(enemy).some(monster) &&
      live(own).filter(monster).length === 2
    )
      return -1;
    if (monster(c) && isUnion(c))
      return c.location === L.MZONE &&
        mainPhase &&
        !q(p, L.EXTRA).some(
          (f) =>
            contactMaterials(f).includes(n) &&
            contactFusionUseful(
              f,
              contactMaterials(f).filter(
                (m) =>
                  !live(own).some((x) => name(x) === m) &&
                  prompt?.summons?.some((x) => name(x) === m),
              ),
            ),
        )
        ? 82
        : -1;
    // Union support.
    if (n === "Formation Union") {
      // Equip mode only (resourceOption picks it): when a Union's own equip is not offered this turn.
      // Never as a chain response: right after a Union is summoned its own free equip is on the chain,
      // and Formation Union would resolve first and leave that effect with nothing to do.
      if (
        chain ||
        (e.activeChain || []).some(
          (x) => !x.inactive && x.player === p && isUnion(x),
        )
      )
        return -1;
      const ownEquip = (prompt?.activates || []).some(
        (x) => x.location === L.MZONE && isUnion(x),
      );
      // The equip mode needs a free Spell & Trap Zone; without one only the pointless unequip mode is left.
      const zones = e.aiModifiers?.spellTrapZones ?? 5,
        freeZone =
          back.filter((x) => x.sequence < 5).length +
            (c.location === L.SZONE ? 0 : 1) <
          zones;
      return mainPhase &&
        !ownEquip &&
        freeZone &&
        live(own).some((x) => isUnion(x) && unionPartners(x).length)
        ? 78
        : -1;
    }
    if (n === "Union Attack") {
      if (!(e.player === p && e.phase === 4)) return -1;
      const attackers = live(own).filter(battleReady),
        total = attackers.reduce((sum, x) => sum + atk(x), 0),
        strongest = Math.max(0, ...attackers.map(atk));
      const power = (t) =>
        t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0);
      return attackers.length >= 2 &&
        live(enemy).some(
          (t) =>
            monster(t) &&
            power(t) >= strongest &&
            power(t) < total &&
            value(t) >= 1500,
        )
        ? 84
        : -1;
    }
    if (n === "Combination Attack") {
      if (!(e.player === p && e.phase >= 8 && e.phase <= 128)) return -1;
      const power = (t) =>
        t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0);
      // The core does not report attack counts; duel.js counts attacks per zone this turn.
      return live(own).some(
        (x) =>
          (e.attacksThisTurn?.get?.(`${x.controller}:${x.sequence}`) || 0) >
            0 &&
          x.position & 1 &&
          (!enemy.length || live(enemy).some((t) => atk(x) - 600 > power(t))),
      )
        ? 85
        : -1;
    }
    // Spell Counter effects.
    // cpu-decks forum review 2026-12-14 (stall group, Blast Magician; Xaddgx's note: "if a face-up monster on the opponent's
    // side has ATK <= counters x 700, activate"): any face-up monster of theirs it can pay for, not only one worth 900+.
    // Blast Magician recheck 2026-12-14 (user: "check the notes written by the maker once more"): only the face-up copy is
    // asked here. For the copy in the hand this said -1 (no target yet), and duel.js reads -1 as "do not summon it first", so
    // Graceful Charity, Molten Destruction and the rest resolved before it was summoned: 110 times in 60 duels vs T1.
    if (n === "Blast Magician" && c.location === L.MZONE) {
      const cap = Math.max(1, spellCounters(c)) * 700,
        target = live(enemy)
          .filter((x) => monster(x) && face(x) && atk(x) <= cap)
          .sort((a, b) => value(b) - value(a))[0];
      return target ? 90 : -1;
    }
    if (n === "Magical Marionette") return best(enemy) >= 1000 ? 90 : -1;
    if (n === "Hannibal Necromancer")
      return theirBack.some((x) => face(x) && data(x).type & 4) ? 90 : -1;
    if (n === "Mega Ton Magical Cannon")
      return enemyCards.reduce((sum, x) => sum + value(x), 0) >= 2000
        ? 115
        : -1;
    if (n === "Royal Magical Library") return deck().length > 3 ? 85 : -1;
    if (n === "Pitch-Black Power Stone") {
      // Prompt entries carry no position, so read the card on the field: a face-up Stone moves counters, a set one starts.
      if (c.location === L.SZONE && face(back.find((x) => same(x, c)) || c))
        return mainPhase && counterUserOnField(c) ? 80 : -1;
      return counterUserOnField(c) ||
        hand.some((x) => spellCounterUsers.has(name(x)))
        ? 70
        : -1;
    }
    if (n === "Magical Dimension") {
      // A face-down monster can be the Tribute too; the Quick-Play removal is worth it whenever there is a target.
      // cpu-decks forum review 2026-12-14 (Sorcerer of Dark Magic deck): not a Spellcaster it cannot Special Summon (Sorcerer of
      // Dark Magic); the Tribute by dimensionCost (Magical Scientist kept while it has a Fusion to call).
      const caster = hand
          .filter(
            (x) =>
              monster(x) &&
              race(x) === "Spellcaster" &&
              !/cannot be Special Summoned by other ways/i.test(cardText(x)),
          )
          .sort((a, b) => projectedAttack(b) - projectedAttack(a))[0],
        cheapest = own
          .slice()
          .sort((a, b) => dimensionCost(a) - dimensionCost(b))[0];
      if (!caster || !cheapest) return -1;
      // The trade must not lose: a 2800 Dark Magician of Chaos (banished when it leaves) was Tributed for a 2000
      // Dark Magician Girl with nothing worth destroying (deck trace, 2026-11-06). Breaking even is enough, so the
      // card stays a removal spell (user, 2026-11-06).
      // With nothing to destroy the summon itself must be an upgrade: Dark Magician Girl for Dark Magician Girl only spends cards.
      const removal = best(enemy) >= 1000 ? best(enemy) : 0;
      return (
        removal
          ? projectedAttack(caster) + removal >= value(cheapest)
          : projectedAttack(caster) > value(cheapest)
      )
        ? 98
        : -1;
    }
    // Contact fusions: discard 1 card to destroy an opposing card of the matching kind.
    const discardDestroy = contactEffectTarget[n];
    if (discardDestroy) return handCost(c, 1) && discardDestroy() ? 88 : -1;
    if (n === "Armed Dragon LV5" && !chain) {
      const fodder = hand
        .filter((x) => monster(x) && !exodiaPieces.has(x.code))
        .sort((a, b) => atk(b) - atk(a))[0];
      const target =
        fodder &&
        live(enemy)
          .filter((x) => monster(x) && atk(x) <= atk(fodder))
          .sort((a, b) => value(b) - value(a))[0];
      return target && value(target) >= 1000 ? 85 : -1;
    }
    if (n === "Twin-Headed Behemoth")
      return chain && c.location === L.GRAVE && free > 0 ? 90 : -1;
    // Blue-Eyes cannot attack the turn it arrives: swap after the attacks, or at once if Paladin has none worth making.
    if (n === "Paladin of White Dragon") {
      if (
        !mainPhase ||
        ![...hand, ...deck()].some((x) => name(x) === "Blue-Eyes White Dragon")
      )
        return -1;
      return e.phase === 256 ||
        live(enemy).some((t) => t.position & 1 && atk(t) >= atk(c))
        ? 90
        : -1;
    }
    if (n === "Knight's Title")
      return mainPhase &&
        live(own).some((x) => name(x) === "Dark Magician") &&
        [...hand, ...deck(), ...grave].some(
          (x) => name(x) === "Dark Magician Knight",
        ) &&
        enemyCards.length > 0
        ? 95
        : -1;
    if (n === "Sage's Stone")
      return mainPhase &&
        free > 0 &&
        live(own).some((x) => name(x) === "Dark Magician Girl") &&
        [...hand, ...deck()].some((x) => name(x) === "Dark Magician")
        ? 95
        : -1;
    if (n === "Archfiend General")
      return c.location === L.HAND &&
        !has(hand, "Pandemonium") &&
        ![...back, ...theirBack].some(
          (x) => face(x) && name(x) === "Pandemonium",
        ) &&
        deck().some((x) => name(x) === "Pandemonium")
        ? 85
        : -1;
    if (n === "Dark Factory of Mass Production")
      return hand.length <= 5 ? 85 : -1;
    if (n === "Last Will")
      return e.fieldToGraveTurn?.[p] === e.turn &&
        free > 0 &&
        deck().some((x) => monster(x) && atk(x) <= 1500)
        ? 90
        : -1;
    if (n === "Yu-Jo Friendship")
      return e.lp[1 - p] - e.lp[p] >= 2000 ? 85 : -1;
    if (n === "Unity") {
      if (!chain || !incoming || !incomingTarget || incomingTarget.position & 1)
        return -1;
      const total = own
          .filter(face)
          .reduce((sum, x) => sum + Math.max(0, data(x).defense ?? 0), 0),
        attacker = enemy.find((x) => same(x, e.attackCard));
      return attacker &&
        total > atk(attacker) &&
        (incomingTarget.defense ?? 0) <= atk(attacker)
        ? 95
        : -1;
    }
    if (n === "Judgment of the Pharaoh") {
      // Only the Unity mode: clear the way for an attack into backrow on our own Main Phase 1.
      const attackers = live(own).filter(battleReady);
      return has(grave, "Unity") &&
        e.player === p &&
        e.phase === 4 &&
        theirBack.length >= 2 &&
        attackers.length &&
        e.lp[p] >= 3000
        ? 80
        : -1;
    }
    if (n === "Return from the Different Dimension") {
      const banished = q(p, L.REMOVED)
        .filter((x) => monster(x) && face(x))
        .sort((a, b) => atk(b) - atk(a))
        .slice(0, free);
      const damage = banished.reduce((sum, x) => sum + atk(x), 0);
      return e.player === p &&
        e.phase === 4 &&
        !enemy.length &&
        damage >= e.lp[1 - p]
        ? 120
        : -1;
    }
    return existingDeckCardValue(c, chain, n, text, mainPhase);
  }
  // Shadow Spell before their attacks (flag Dec 11, 7211fe57): a chain window on their turn with no attack declared and no
  // chain open, at the end of their Main Phase 1 (TIMING_MAIN_END) or the start of their Battle Phase (TIMING_BATTLE_START).
  function shadowSpellPreAttack() {
    const timing =
      Number(prompt?.hint_timing || 0) | Number(prompt?.hint_timing_other || 0);
    if (
      e.player === p ||
      e.attackCard ||
      (e.activeChain || []).length ||
      !(e.phase === 4 || e.phase === 8) ||
      !(timing & (4 | 8))
    )
      return false;
    const guard = Math.max(
      0,
      ...live(own)
        .filter(monster)
        .map((x) =>
          x.position & 1 ? atk(x) : (x.defense ?? data(x).defense ?? 0),
        ),
    );
    return live(enemy).some(
      (t) =>
        monster(t) &&
        t.position & 1 &&
        !t.attack_disabled &&
        !attackBlocked(t, 1 - p) &&
        atk(t) >= 1400 &&
        atk(t) > guard &&
        !reservedForRemoval(t),
    );
  }
  // Cards from the existing game decks that the CPU also never used in those simulations.
  function existingDeckCardValue(c, chain, n, text, mainPhase) {
    const defense = (x) => x.defense ?? data(x).defense ?? 0,
      attacker = enemy.find((x) => same(x, e.attackCard)),
      ourTurn = e.player === p;
    const trapMonster = ["Tiki Curse", "Tiki Soul", "Tiki Peace"].includes(n);
    // Trap monsters: a blocker when an attack comes in on an empty field, otherwise an extra body in our Main Phase.
    if (trapMonster)
      return chain && incoming && !own.length
        ? 85
        : mainPhase && free > 0
          ? 60
          : -1;
    if (n === "Ultimate Offering") {
      // Idle "activates" entries carry no position, so read it from the card on the field: a face-up copy was taken for
      // a face-down one and paid 500 LP before the free Normal Summon was used (Discord #cpu-improvement, 2026-11-14).
      const placed = c.location === L.SZONE && back.find((x) => same(x, c));
      if (c.location !== L.SZONE || !face(placed || c))
        return mainPhase && e.lp[p] > 2000 && hand.some(monster) ? 60 : -1;
      const summonable = hand.some((x) => monster(x) && lvl(x) <= 4);
      if (chain && incoming && !own.length && summonable && e.lp[p] > 1000)
        return 85;
      // 500 LP buys an additional summon: spend the free Normal Summon first.
      return mainPhase &&
        e.normalSummonTurn?.[p] === e.turn &&
        e.lp[p] > 2000 &&
        free > 0 &&
        summonable
        ? 80
        : -1;
    }
    if (n === "Shadow Spell") {
      // flag Dec 1 (7e553dacf0): never on a monster our own chain link is already removing (our Fissure on their only monster).
      if (
        chain &&
        incoming &&
        attacker &&
        face(attacker) &&
        atk(attacker) >= 1400 &&
        !reservedForRemoval(attacker)
      )
        return 90;
      // flag Dec 11 (7211fe57): "cannot attack" stops an attack only before it is declared (the declared attack still
      // happens, user 2026-11-25), so on their turn it goes at the end of their Main Phase 1 or the start of their Battle
      // Phase, on an attacker that would beat our best monster or attack directly. It waited for the Damage Step and only
      // took 700 off a direct attack.
      if (shadowSpellPreAttack()) return 88;
      return mainPhase &&
        live(enemy).some(
          (x) => monster(x) && atk(x) >= 1900 && !reservedForRemoval(x),
        )
        ? 80
        : -1;
    }
    if (n === "Micro Ray")
      return ourTurn &&
        (e.phase === 4 || e.phase === 8) &&
        live(own)
          .filter(battleReady)
          .some((a) =>
            live(enemy).some(
              (t) => !(t.position & 1) && defense(t) >= atk(a) && atk(a) > 0,
            ),
          )
        ? 80
        : -1;
    if (n === "Curse of Aging") {
      if (!ourTurn || !(e.phase === 4 || e.phase === 8) || !handCost(c, 1))
        return -1;
      const swing = live(own)
        .filter(battleReady)
        .some((a) =>
          live(enemy).some((t) => {
            const power = t.position & 1 ? atk(t) : defense(t);
            return power >= atk(a) && power - 500 < atk(a);
          }),
        );
      return swing ? 82 : -1;
    }
    if (n === "Ojama Trio")
      return enemy.length <= 2 &&
        (chain
          ? e.player === 1 - p && e.phase === 512
          : mainPhase && live(own).some(battleReady))
        ? 72
        : -1;
    if (n === "Time Seal")
      return chain && e.player === 1 - p && e.phase === 512 ? 70 : -1;
    if (n === "Curse of Anubis") {
      if (!ourTurn || e.phase !== 4) return -1;
      const effectMonster = (x) => monster(x) && face(x) && data(x).type & 0x20,
        gain = enemy.filter(effectMonster).reduce((s, x) => s + value(x), 0),
        loss = own.filter(effectMonster).reduce((s, x) => s + value(x), 0);
      return gain - loss >= 1000 &&
        live(own).some((x) => battleReady(x) && !(data(x).type & 0x20))
        ? 85
        : -1;
    }
    if (n === "Ninjitsu Art of Decoy")
      return chain &&
        incoming &&
        incomingTarget &&
        /Ninja/.test(name(incomingTarget)) &&
        attacker &&
        atk(attacker) >=
          (incomingTarget.position & 1
            ? atk(incomingTarget)
            : defense(incomingTarget))
        ? 88
        : -1;
    if (n === "Dragon's Rage")
      return live(own).some((x) => race(x) === "Dragon") ? 70 : -1;
    // Dedication: in our Main Phase, so Dark Magician of Chaos can attack; on their turn only to save a Dark Magician from
    // removal. Used at the start of their turn, it left the Chaos open to Snatch Steal and Dark Hole (deck trace, 2026-11-06).
    if (n === "Dedication through Light and Darkness") {
      const dm = live(own).filter((x) => name(x) === "Dark Magician");
      if (!dm.length) return -1;
      const wipe = (e.activeChain || []).some(
        (l) =>
          l.player !== p &&
          !l.inactive &&
          [
            "Dark Hole",
            "Raigeki",
            "Torrential Tribute",
            "Lightning Vortex",
            "Mirror Force",
            "Bottomless Trap Hole",
          ].includes(e.name(l.code)),
      );
      return dm.some(threatened) ||
        wipe ||
        (e.player === p && (e.phase === 4 || e.phase === 256))
        ? 95
        : -1;
    }
    if (n === "Amazoness Village")
      return [...own, ...hand].some((x) => /Amazoness/.test(name(x))) ? 70 : -1;
    if (n === "Harpies' Hunting Ground") {
      const winged = (a) =>
        live(a).filter((x) => race(x) === "Winged Beast").length;
      // flag Dec 11 (c00c2501): its "destroy 1 Spell/Trap" when a Harpie Lady is summoned is not optional. Activated before the
      // Normal Summon of a Cyber Harpie Lady with no Spell/Trap on their side, it had to destroy itself: summon first then.
      if (
        e.player === p &&
        !theirBack.length &&
        (prompt?.summons || []).some((x) => /Harpie Lady/.test(name(x)))
      )
        return -1;
      return winged(own) > winged(enemy) ||
        hand.some((x) => /Harpie Lady/.test(name(x)))
        ? 70
        : -1;
    }
    // cpu-decks forum review 2026-12-14 (Black Luster Soldier deck, Xaddgx: "tribute the Dragon whose ATK beats the DEF of
    // their strongest monster, not our strongest if it is not needed"): every face-up Dragon of ours is weighed as the
    // Tribute (burstBreathPick; targetScore pays the same one), not only the cheapest, which often reached nothing.
    if (n === "Burst Breath") {
      const pick = burstBreathPick();
      return pick && pick.net >= 1500 ? 85 : -1;
    }
    if (n === "Soul Resurrection")
      return free > 0 &&
        grave.some(
          (x) =>
            monster(x) &&
            data(x).type & 0x10 &&
            Math.max(atk(x), defense(x)) >= 1500,
        )
        ? 75
        : -1;
    if (n === "The Warrior Returning Alive")
      return grave.some((x) => monster(x) && race(x) === "Warrior") ? 85 : -1;
    if (n === "Adhesion Trap Hole")
      return chain &&
        e.player === 1 - p &&
        live(enemy).some((x) => monster(x) && atk(x) >= 1600)
        ? 85
        : -1;
    // It targets a face-up monster: a Set defender is not a legal target, and the core then offers only the
    // attacker, so the boost went to the opponent's monster (flag 8632cc82, 2026-11-10).
    if (n === "The Reliable Guardian")
      return chain &&
        incoming &&
        incomingTarget &&
        face(incomingTarget) &&
        !(incomingTarget.position & 1) &&
        attacker &&
        defense(incomingTarget) <= atk(attacker) &&
        defense(incomingTarget) + 700 > atk(attacker)
        ? 90
        : -1;
    if (n === "Attack and Receive") return chain ? 90 : -1;
    // With no rule Orca's effect was never used: a null score refuses any effect that says "destroy" (deck trace, 2026-11-06).
    if (n === "Orca Mega-Fortress of Darkness")
      return mainPhase && !(e.activeChain || []).length && orcaPick() ? 88 : -1;
    // Daedalus deck review, 2026-11-30 (Araw): its discard puts Levia-Dragon - Daedalus in the GY for a ready Premature Burial
    // (in hand) or Set Call of the Haunted, worth any bounce while Daedalus cannot be Normal Summoned now (smart handLoss
    // then picks Daedalus as the discard).
    const daedalusDiscard =
      n === "Abyss Soldier" &&
      hand.some((x) => name(x) === "Levia-Dragon - Daedalus") &&
      ((hand.some((x) => name(x) === "Premature Burial") && e.lp[p] > 800) ||
        back.some((x) => !face(x) && name(x) === "Call of the Haunted")) &&
      !(prompt?.summons || []).some(
        (x) => name(x) === "Levia-Dragon - Daedalus",
      );
    if (n === "Abyss Soldier")
      return mainPhase &&
        hand.some(
          (x) => !same(x, c) && monster(x) && hasAttribute(x, "WATER"),
        ) &&
        enemyCards.some(
          (t) => daedalusDiscard || bounceValue(t) >= 1500 || bounceOpens(t),
        )
        ? 85
        : -1;
    if (n === "Dark Master - Zorc") {
      const all = (a) =>
        live(a)
          .filter(monster)
          .reduce((s, x) => s + value(x), 0);
      // A roll that clears the way for lethal is worth the 1-in-6 risk: 1-5 wins when one destroyed monster is enough
      // (replays c69105c4c2a2 and 42e5c4246b09, 2026-11-10: players rolled and won, the CPU attacked a Set monster).
      const foes = enemy.filter(monster),
        top = [...foes].sort((a, b) => value(b) - value(a))[0];
      // Never roll when the attacks are lethal already (deck-sim review: Zorc rolled a 6 and lost a won turn).
      const lethalOdds =
        !foes.length || planLethal(freeSummon())
          ? 0
          : planLethal(freeSummon(), [top])
            ? 5 / 6
            : planLethal(freeSummon(), foes)
              ? 2 / 6
              : 0;
      const expected =
        (all(enemy) * 2) / 6 +
        (best(enemy) * 3) / 6 -
        all(own) / 6 +
        lethalOdds * 3000;
      return mainPhase && expected >= 500 && !planLethal(freeSummon())
        ? 85
        : -1;
    }
    return importedCardValue(c, chain, n, mainPhase, attacker, defense);
  }
  // Imported opponent cards (data/opponent-card-exceptions.json) that had no rule: without one the CPU
  // never chained them and skipped most of them in its Main Phase.
  const beneficialTriggers = new Set([
    "Dark Blade the Dragon Knight",
    "Howling Insect",
    "Warrior Lady of the Wasteland",
    "Peten the Dark Clown",
    "Amazoness Sage",
    "Amazoness Trainee",
    "Mystic Swordsman LV2",
    "Silent Magician LV4",
    "Silent Swordsman LV3",
    "Ancient Dragon",
    "Sacred Phoenix of Nephthys",
    "Dekoichi the Battlechanted Locomotive",
    "Gearfried the Swordmaster",
    "Andro Sphinx",
    "Sphinx Teleia",
    "Theinen the Great Sphinx",
  ]);
  const sphinxes = new Set([
    "Andro Sphinx",
    "Sphinx Teleia",
    "Theinen the Great Sphinx",
  ]);
  function importedCardValue(c, chain, n, mainPhase, attacker, defense) {
    const deck = q(p, L.DECK),
      others = (a) => a.filter((x) => !same(x, c));
    // Damage the current attack would deal us.
    const incomingDamage = () => {
      if (!incoming || !attacker || !face(attacker)) return 0;
      const t = incomingTarget;
      return !t
        ? battleDamage(atk(attacker), 1 - p)
        : t.position & 1
          ? battleDamage(Math.max(0, atk(attacker) - atk(t)), 1 - p)
          : 0;
    };
    // Flip-down monsters: Medusa Worm and Guardian Statue reuse their Flip Summon removal next turn; the others would only skip attacks.
    if (
      [
        "Medusa Worm",
        "Guardian Statue",
        "Moai Interceptor Cannons",
        "Great Spirit",
      ].includes(n) &&
      c.location === L.MZONE &&
      !chain
    )
      return ["Medusa Worm", "Guardian Statue"].includes(n) &&
        e.player === p &&
        e.phase === 256 &&
        face(c) &&
        live(enemy).length
        ? 82
        : -1;
    // Theinen the Great Sphinx (Anubis deck review, 2026-11-30): its Special Summon (from hand or Deck, when Pyramid of Light
    // takes both Sphinxes with it) stays a free 3500 body, but its +3000 ATK costs 500 LP and a face-up Skill Drain negates it:
    // as a beneficial trigger it was paid for anyway (real core check).
    if (
      n === "Theinen the Great Sphinx" &&
      c.location === L.MZONE &&
      ([...back, ...theirBack].some(
        (x) => face(x) && !x.is_disabled && name(x) === "Skill Drain",
      ) ||
        e.lp[p] <= 1000)
    )
      return -1;
    if (
      beneficialTriggers.has(n) ||
      n === "Medusa Worm" ||
      n === "Guardian Statue"
    )
      return 85;
    // Ultimate Insect LV3/LV5 level up in our Standby Phase (1400 to 2300 to 2600, each with an ATK-cutting aura): always
    // worth it. With no rule the trigger was passed whenever another card triggered with it (2026-11-07).
    if (n === "Ultimate Insect LV3" || n === "Ultimate Insect LV5") return 95;
    if (n === "King Dragun")
      return mainPhase &&
        free > 0 &&
        hand.some((x) => monster(x) && race(x) === "Dragon")
        ? 88
        : -1;
    if (n === "Blue-Eyes Shining Dragon")
      return chain && e.effect?.player === 1 - p ? 100 : -1;
    if (n === "Amazoness Scouts")
      return chain &&
        (e.activeChain || []).some(
          (link) =>
            !link.inactive &&
            link.player !== p &&
            (link.targets || []).some(
              (t) =>
                t.controller === p && !same(t, c) && /Amazoness/.test(name(t)),
            ),
        )
        ? 95
        : -1;
    // A Set monster of ours is a fine Tribute too, never a Sacred Phoenix (Cats deck review, 2026-12-08).
    if (n === "Hand of Nephthys")
      return mainPhase &&
        [...hand, ...deck].some(
          (x) => name(x) === "Sacred Phoenix of Nephthys",
        ) &&
        own.some(
          (x) =>
            !same(x, c) &&
            name(x) !== "Sacred Phoenix of Nephthys" &&
            (!face(x) || value(x) < 2000),
        )
        ? 85
        : -1;
    if (n === "Gandora the Dragon of Destruction") {
      if (!mainPhase || e.lp[p] < 2000) return -1;
      const loss = [...others(own), ...back].reduce((s, x) => s + value(x), 0),
        gain = enemyCards.reduce((s, x) => s + value(x), 0);
      return enemyCards.length >= 2 && gain >= loss + 2000 ? 90 : -1;
    }
    // cpu-decks forum review 2026-12-14 (Wattkid deck): a face-up monster's live Type (bits 0x20 Machine, 0x2000 Dragon) counts,
    // so a monster DNA Surgery made a Machine is a target.
    if (n === "Electric Virus")
      return mainPhase &&
        free > 0 &&
        live(enemy).some(
          (t) =>
            (["Machine", "Dragon"].includes(race(t)) ||
              Number(t.race || 0) & 0x2020) &&
            value(t) >= 1200,
        )
        ? 95
        : -1;
    if (n === "Deck Devastation Virus") {
      const tribute = own
        .filter((x) => face(x) && hasAttribute(x, "DARK") && atk(x) >= 2000)
        .sort((a, b) => value(a) - value(b))[0];
      if (!tribute) return -1;
      const gain =
        live(enemy)
          .filter((t) => monster(t) && atk(t) <= 1500)
          .reduce((s, t) => s + value(t), 0) +
        q(1 - p, L.HAND).length * 300;
      return gain >= value(tribute) ? 85 : -1; // It also hits their draws for two turns.
    }
    if (n === "Phoenix Wing Wind Blast")
      return handCost(c, 1) && best(enemyCards) >= 1500 ? 90 : -1;
    if (n === "Xing Zhen Hu")
      return (chain || mainPhase) &&
        theirBack.filter((x) => !face(x)).length >= 2
        ? 80
        : -1;
    if (n === "Gorgon's Eye")
      return chain &&
        live(enemy).some(
          (t) => !(t.position & 1) && data(t).type & 32 && value(t) >= 1200,
        )
        ? 75
        : -1;
    // Pyramid of Light is a Trap, so it is only ever activated Set in the Spell & Trap Zone: the old `c.location!==L.SZONE`
    // test refused it every time (Anubis deck review, 2026-11-30: 0 of 3,609 chances in 50 duels). It does nothing by itself,
    // so it is flipped in our Main Phase while an Andro Sphinx or Sphinx Teleia in hand can come out for 500 LP.
    if (n === "Pyramid of Light")
      return mainPhase &&
        free > 0 &&
        e.lp[p] > 500 &&
        !back.some((x) => face(x) && name(x) === n) &&
        hand.some(
          (x) => name(x) === "Andro Sphinx" || name(x) === "Sphinx Teleia",
        )
        ? 80
        : -1;
    if (n === "Dark Renewal") {
      const caster = own
        .filter((x) => face(x) && race(x) === "Spellcaster")
        .sort((a, b) => value(a) - value(b))[0];
      // cpu-decks forum review 2026-12-14 (Xaddgx's Van'Dalgyon and Sorcerer of Dark Magic decks): the DARK Spellcaster comes
      // from the Deck or the GY (only the GY was checked, so it waited: 4 uses in 29 chances), the target is one of the
      // monsters just Summoned, and with a recruit to come back an even trade is worth it. Our Dark Magician or Sorcerer of
      // Dark Magic (2500+ ATK) only goes for a stronger monster.
      if (!chain || !caster) return -1;
      const summoned = (e.lastSummoned || [])
          .map((t) => enemy.find((x) => same(x, t)))
          .filter(Boolean),
        foe = (summoned.length ? summoned : live(enemy)).sort(
          (a, b) => value(b) - value(a),
        )[0];
      if (!foe) return -1;
      const recruit = [...q(p, L.DECK), ...grave].some(
        (x) =>
          monster(x) &&
          race(x) === "Spellcaster" &&
          hasAttribute(x, "DARK") &&
          !/Cannot be Normal Summoned|Must be Special Summoned/i.test(
            cardText(x),
          ),
      );
      const v = value(foe);
      if (atk(caster) >= 2500 && v <= value(caster)) return -1;
      return v >= 1000 && v + (recruit ? 600 : 0) >= value(caster) + 600
        ? 90
        : -1;
    }
    if (n === "Damage Condenser")
      return chain && handCost(c, 1) && free > 0 && deck.some(monster)
        ? 80
        : -1;
    if (n === "Release Restraint")
      return mainPhase &&
        own.some((x) => face(x) && name(x) === "Gearfried the Iron Knight") &&
        [...hand, ...deck].some((x) => name(x) === "Gearfried the Swordmaster")
        ? 90
        : -1;
    // A random die: only worth it against an attack that would otherwise finish us.
    if (n === "Roulette Spider")
      return chain && incomingDamage() >= e.lp[p] ? 90 : -1;
    // Position swaps for Kyky's Sergei Ivanoff deck (Discord 2026-11-28): Zero Gravity, Labyrinth of Nightmare and Earthquake
    // were never used. Giant Orc (2200/0) is stuck in Defense for two turns after attacking; card effects still turn it back.
    if (
      n === "Zero Gravity" ||
      n === "Labyrinth of Nightmare" ||
      n === "Earthquake"
    ) {
      const guard = (t) =>
          t.position & 1 ? atk(t) : (t.defense ?? data(t).defense ?? 0),
        movable = (t) => (prompt?.pos_changes || []).some((x) => same(x, t));
      // What our face-up Defense monsters gain by attacking instead: a locked Giant Orc counts 2200, a Sheep Token nothing.
      // Outside our idle prompt nothing says which can switch back by hand: count only the ones that lock themselves.
      const locked = (t) =>
        !(t.position & 1) &&
        (prompt?.pos_changes
          ? !movable(t)
          : ["Giant Orc", "Goblin Attack Force", "Spear Dragon"].includes(
              name(t),
            ));
      const unlock = live(own)
        .filter(locked)
        .reduce((s, t) => s + Math.max(0, atk(t) - guard(t)), 0);
      if (n === "Zero Gravity") {
        // Against an attack: the attacker goes to Defense and stops. Not when their face-up Defense monsters, which become
        // attackers, hit as hard; not for small hits; not on top of our own answer (it was chained onto our Sakuretsu Armor).
        if (
          chain &&
          incoming &&
          attacker &&
          face(attacker) &&
          attacker.position & 1
        ) {
          if ((e.activeChain || []).some((l) => !l.inactive && l.player === p))
            return -1;
          const fresh = live(enemy)
            .filter((t) => !(t.position & 1) && !(t.attack_count > 0))
            .reduce((s, t) => s + Math.max(0, atk(t)), 0);
          // Monsters that lose nothing by dying count nothing: it saved a Set Sinister Serpent, Sangan or Mystic Tomato, and a
          // Second Goblin with no Giant Orc to equip (sim review 2026-11-28).
          const floater = (t) =>
            [
              "Sinister Serpent",
              "Sangan",
              "Mystic Tomato",
              "Witch of the Black Forest",
            ].includes(name(t)) ||
            !!(data(t).type & 0x4000) ||
            (name(t) === "Second Goblin" &&
              !live(own).some((x) => name(x) === "Giant Orc"));
          const t = incomingTarget,
            lost = t && !floater(t) && guard(t) < atk(attacker) ? value(t) : 0;
          return incomingDamage() + lost >= 1000 && fresh < atk(attacker)
            ? 92
            : -1;
        }
        // At their End Phase: our locked monsters are back in Attack for our turn, and theirs cannot change back before it.
        if (chain && e.player !== p && e.phase === 512)
          return unlock >= 1500 ? 85 : -1;
        // Our Main Phase 1: unlock attackers, without stranding the ones that could not switch back (summoned this turn).
        if (!chain && e.player === p && e.phase === 4 && prompt?.to_bp) {
          const stuck = live(own)
            .filter((t) => t.position & 1 && !movable(t))
            .reduce((s, t) => s + Math.max(0, atk(t)), 0);
          return unlock - stuck >= 1500 ? 80 : -1;
        }
        return -1;
      }
      if (n === "Labyrinth of Nightmare") {
        // Once face-up, each End Phase turns the turn player's face-up monsters: our Giant Orc that attacked is back in Attack
        // by our End Phase, and their attackers spend our turn in Defense. Not with weak face-up defenders it would expose.
        if (c.location === L.SZONE && face(back.find((x) => same(x, c)) || c))
          return -1;
        const orcs = live(own).filter((t) =>
          ["Giant Orc", "Goblin Attack Force", "Spear Dragon"].includes(
            name(t),
          ),
        ).length;
        const weak = live(own).filter(
          (t) => !(t.position & 1) && atk(t) < 1000,
        ).length;
        return orcs && weak <= orcs ? 70 : -1;
      }
      // Earthquake, Main Phase 1: their high-ATK, low-DEF monster becomes a target. Ours can switch back to Attack (checked in
      // the core), except the ones summoned this turn, so it comes before the Normal Summon.
      // Only real attackers: not under a lock card, no Boar Soldier (destroyed when summoned), no Panther Warrior without a
      // Tribute, no summon that would be Set (DEF over ATK). It fired with nothing able to attack after (sim review 2026-11-28).
      if (!mainPhase || e.phase !== 4 || !prompt?.to_bp) return -1;
      if (
        [...back, ...theirBack].some(
          (t) =>
            face(t) &&
            [
              "Gravity Bind",
              "Level Limit - Area B",
              "Messenger of Peace",
              "Swords of Revealing Light",
              "Nightmare's Steelcage",
            ].includes(name(t)),
        )
      )
        return -1;
      const striker = (t) =>
        !/If this card is Normal Summoned, destroy this card/i.test(
          cardText(t),
        ) &&
        (name(t) !== "Panther Warrior" ||
          own.some((x) => !same(x, t) && atk(x) <= atk(t))) &&
        (t.location === L.MZONE ||
          atk(t) >= (t.defense ?? data(t).defense ?? 0));
      const ready = [
        ...live(own).filter(
          (t) => t.position & 1 && movable(t) && !attackBlocked(t, p),
        ),
        ...(prompt?.summons || []).filter(
          (t) => lvl(t) <= 4 && !attackBlocked(t, p, true),
        ),
      ]
        .filter(striker)
        .map((t) => Math.max(0, projectedAttack(t)));
      const hit = Math.max(0, ...ready),
        stuck = live(own)
          .filter((t) => t.position & 1 && !movable(t))
          .reduce((s, t) => s + Math.max(0, atk(t)), 0);
      const gain = Math.max(
        0,
        ...live(enemy)
          .filter(
            (t) =>
              t.position & 1 &&
              atk(t) >= hit &&
              guard({ ...t, position: 4 }) < hit,
          )
          .map(value),
      );
      // Never after a real attacker was summoned this turn: Panther Warrior was summoned, then Earthquake left it in Defense
      // (revised Sergei list, sim game 40, 2026-11-29). Earthquake comes first or not at all.
      return gain >= 1200 && stuck < 1000 ? 80 : -1;
    }
    // Final Attack Orders (Sergei T3 deck review, 2026-11-30): with no rule it was never activated (0 of 3439 chances in
    // 50 duels). Every face-up monster goes to Attack Position and stays there: their face-up Defense walls become targets,
    // and our Giant Orc / Goblin Attack Force no longer lock themselves in Defense. Our Main Phase 1 only, when that gain
    // beats what it exposes: our weak face-up Defense monsters in front of their stronger attackers.
    if (n === "Final Attack Orders") {
      if (
        chain ||
        e.player !== p ||
        e.phase !== 4 ||
        !prompt?.to_bp ||
        [...back, ...theirBack].some((x) => face(x) && name(x) === n)
      )
        return -1;
      const lockers = ["Giant Orc", "Goblin Attack Force", "Spear Dragon"],
        selfLock = (t) =>
          lockers.includes(name(t)) &&
          !t.is_disabled &&
          !((t.status || 0) & 1) &&
          effectsEnabled(p); // status bit 1: negated (Skill Drain)
      const movable = (t) => (prompt.pos_changes || []).some((x) => same(x, t));
      // Our attackers this turn: face-up ones that can still attack (a locked Orc included, it is turned to Attack), plus
      // the best Normal Summon.
      const hitters = live(own)
        .filter(
          (t) =>
            !(t.attack_count > 0) &&
            !attackBlocked(t, p) &&
            (t.position & 1 || (selfLock(t) && !movable(t))),
        )
        .map((t) => Math.max(0, atk(t)));
      const summon = Math.max(
        0,
        ...(prompt.summons || [])
          .filter((t) => lvl(t) <= 4 && !attackBlocked(t, p, true))
          .map((t) => projectedAttack(t)),
      );
      const ready = [...hitters, summon]
        .filter((v) => v > 0)
        .sort((a, b) => b - a);
      let gain =
        live(own).filter((t) => !(t.position & 1) && selfLock(t) && !movable(t))
          .length *
          400 +
        live(own).filter((t) => t.position & 1 && selfLock(t)).length * 300;
      for (const t of live(enemy)
        .filter((t) => monster(t) && !(t.position & 1))
        .sort((a, b) => value(b) - value(a))) {
        const i = ready.findIndex((v) => v > atk(t));
        if (i < 0) continue;
        const wall = (t.defense ?? data(t).defense ?? 0) >= ready[i];
        gain +=
          battleDamage(ready[i] - Math.max(0, atk(t))) + (wall ? value(t) : 0);
        ready.splice(i, 1);
      }
      if (!enemy.length)
        gain += live(own)
          .filter((t) => !(t.position & 1) && selfLock(t) && !movable(t))
          .reduce((s, t) => s + Math.max(0, atk(t)), 0);
      const top = Math.max(
        0,
        ...live(enemy)
          .filter((t) => monster(t))
          .map(atk),
      );
      const loss = live(own)
        .filter((t) => !(t.position & 1) && !selfLock(t) && atk(t) < top)
        .reduce(
          (s, t) => s + Math.min(value(t), 1200) + Math.max(0, top - atk(t)),
          0,
        );
      return gain - loss >= 800 ? 78 : -1;
    }
    // Coach Goblin: a Normal Monster in hand (Tiger Axe here) goes under the Deck for a fresh card (2026-11-28).
    if (n === "Coach Goblin")
      return chain &&
        deck.length > 2 &&
        hand.some(
          (x) => (data(x).type & 0x11) === 0x11 && !exodiaPieces.has(x.code),
        )
        ? 80
        : -1;
    if (n === "Meteor of Destruction") return e.lp[1 - p] > 3000 ? 85 : -1;
    if (n === "Stronghold the Moving Fortress" || n === "Swamp Mirrorer")
      return chain &&
        incoming &&
        free > 0 &&
        (!own.length || incomingDamage() >= 700)
        ? 85
        : mainPhase && free > 0
          ? 60
          : -1;
    if (n === "Attack Guidance Armor")
      return chain &&
        incoming &&
        attacker &&
        face(attacker) &&
        value(attacker) >= 1200
        ? 95
        : -1;
    // Draws to 3 but the opponent takes no damage this turn and the hand is lost at the End Phase.
    if (n === "Card of Demise")
      return mainPhase &&
        !lethal &&
        others(hand).length <= 1 &&
        deck.length >= 4
        ? 85
        : -1;
    if (n === "Card of Sanctity") {
      const rest = [...others(hand), ...own, ...others(back)];
      return rest.length === 1 && value(rest[0]) < 1200 && deck.length >= 2
        ? 85
        : -1;
    }
    if (n === "Gold Sarcophagus") return mainPhase && deck.length > 3 ? 80 : -1;
    if (n === "Battery Charger")
      return e.lp[p] > 1500 &&
        free > 0 &&
        grave.some((x) => /^Batteryman/.test(name(x)))
        ? 85
        : -1;
    // Choosing what to shuffle back needs a hand-quality judgement the CPU does not make yet.
    if (n === "Magical Mallet" || n === "Shifting Shadows") return -1;
    return null;
  }
  function targetScore(n, c, info) {
    const ownCard = c.controller === p;
    // cpu-decks forum review 2026-12-14 (Black Luster Soldier deck): Burst Breath's Tribute is the Dragon its rule weighed.
    if (n === "Burst Breath" && ownCard && c.location === L.MZONE) {
      const pick = burstBreathPick();
      return pick && same(c, pick.d) ? 100000 : -100000 + Math.max(0, atk(c));
    }
    // cpu-decks forum review 2026-12-14 (Van'Dalgyon deck): Lighten the Load's pick (lightenScore).
    if (n === "Lighten the Load" && ownCard && c.location === L.HAND)
      return lightenScore(c);
    // cpu-decks forum review 2026-12-14 (Xaddgx's Jinzo - Psycho Voltage deck): Gold Sarcophagus, and Magician of Faith from
    // the GY, first take the missing half of Ectoplasmer + Malice Doll of Demise, then Card of Safe Return beside both, then
    // Crush Card Virus while a DARK monster with 1000 or less ATK in hand can be its Tribute. Gold Sarcophagus's other picks
    // fall through to the Pharaoh rule and the power order further down; Magician of Faith keeps its own order.
    if (
      ((n === "Gold Sarcophagus" && c.location === L.DECK) ||
        (n === "Magician of Faith" && c.location === L.GRAVE)) &&
      ownCard
    ) {
      const pool = [...hand, ...own, ...back].filter((x) => !same(x, c)),
        held = (k) => pool.some((x) => name(x) === k),
        nm = name(c);
      if (nm === "Malice Doll of Demise" && held("Ectoplasmer") && !held(nm))
        return 200000;
      if (nm === "Ectoplasmer" && held("Malice Doll of Demise") && !held(nm))
        return 199000;
      if (
        nm === "Card of Safe Return" &&
        held("Ectoplasmer") &&
        held("Malice Doll of Demise") &&
        !held(nm)
      )
        return 198000;
      if (
        nm === "Crush Card Virus" &&
        !held(nm) &&
        hand.some(
          (x) =>
            monster(x) &&
            hasAttribute(x, "DARK") &&
            (data(x).attack ?? 0) <= 1000,
        )
      )
        return 197000;
      if (n === "Gold Sarcophagus") {
        // cpu-decks forum review 2026-12-14 (plants group, Xaddgx's Infernal Flame Emperor: "Giant Rex, Pot of Greed, Graceful
        // Charity, Infernal Flame Emperor..."): a monster that comes back by itself when banished (Giant Rex) first, two cards from one.
        if (
          monster(c) &&
          /If this card is banished[^.]*Special Summon/i.test(
            e.cards.get(c.code)?.desc || "",
          ) &&
          !held(nm)
        )
          return 109500;
      }
    }
    // Legion takes Dark Magician from the Deck: GY copies keep Dark Magician Girl's ATK and stay revival targets (2026-11-06).
    // cpu-decks forum review 2026-12-14 (Sorcerer of Dark Magic deck, Xaddgx): with a Dark Magician already face-up on our field,
    // or Dark Magic Curtain (it Special Summons one from the Deck) in hand or Set, Legion takes another Spellcaster (Neo Aqua
    // Madoor, the second Level 6+ Tribute for Sorcerer of Dark Magic) and leaves Dark Magician in the Deck.
    if (
      n === "Legion the Fiend Jester" &&
      ownCard &&
      c.location === L.DECK &&
      name(c) === "Dark Magician" &&
      (own.some((x) => face(x) && name(x) === "Dark Magician") ||
        [...hand, ...back].some(
          (x) => name(x) === "Dark Magic Curtain" && !face(x),
        ))
    )
      return 30000 + atk(c) - 3000;
    if (
      n === "Legion the Fiend Jester" &&
      [L.DECK, L.GRAVE].includes(c.location) &&
      monster(c)
    )
      return ownCard
        ? 30000 + (c.location === L.DECK ? 1000 : 0) + atk(c)
        : -100000;
    // cpu-decks forum review 2026-12-14 (Sorcerer of Dark Magic deck, base game 02 turn 8): Dark Renewal sends our cheapest
    // Spellcaster (it sent Dark Magician beside a Neo Aqua Madoor); their monster: the most valuable one just Summoned.
    if (n === "Dark Renewal" && c.location === L.MZONE)
      return ownCard ? 20000 - value(c) : 30000 + value(c);
    if (n === "Dark Magician of Chaos" && c.location === L.GRAVE)
      return ownCard && data(c).type & 2 ? 30000 + chaosSpell(c) : -100000;
    // Revival: Dark Magician opens Dark Magic Attack and Dedication. An equal 2500 Summoned Skull was revived beside a Dark
    // Magic Attack facing three set cards (deck trace, 2026-11-06). Same scale as duel.js's default revival score (ATK).
    if (
      ["Monster Reborn", "Premature Burial", "Call of the Haunted"].includes(
        n,
      ) &&
      ownCard &&
      c.location === L.GRAVE &&
      name(c) === "Dark Magician"
    ) {
      const attack =
        has(hand, "Dark Magic Attack") && theirBack.length
          ? Math.min(1800, 600 * theirBack.length)
          : 0;
      const dedication =
        [...hand, ...back].some(
          (t) => name(t) === "Dedication through Light and Darkness",
        ) &&
        [...hand, ...q(p, L.DECK), ...grave].some(
          (t) => name(t) === "Dark Magician of Chaos",
        )
          ? 600
          : 0;
      if (attack || dedication) return atk(c) + attack + dedication;
    }
    // Orca: the Tribute is the Fish its best use needs, then the opponent's most valuable card (2026-11-06).
    if (n === "Orca Mega-Fortress of Darkness") {
      if (e.selectionHint === 500)
        return ownCard
          ? (name(c) === orcaPick()?.fodder ? 50000 : 40000) - value(c)
          : -100000;
      return ownCard ? -100000 : 30000 + value(c);
    }
    // Abyss Soldier bounces the card that costs them most, or the lone monster in the way of our attacks (2026-11-06).
    if (n === "Abyss Soldier" && c.location !== L.HAND)
      return ownCard
        ? -100000
        : 30000 + bounceValue(c) + (bounceOpens(c) ? 1000 : 0) + value(c) * 0.1;
    // Jirai Gumo's attacks cost half our LP on a lost coin toss: revived over an equal Empress Mantis, it never attacked (deck trace, 2026-11-06).
    // Capped at 1000: an LP/4 penalty revived a 1000 Sangan over a 2200 Gumo that still blocks (deck trace, 2026-11-07).
    if (
      ["Monster Reborn", "Premature Burial", "Call of the Haunted"].includes(
        n,
      ) &&
      c.location === L.GRAVE &&
      name(c) === "Jirai Gumo"
    )
      return atk(c) - Math.min(1000, Math.floor(e.lp[p] / 4));
    // Mother Grizzly beside a face-up Orca floats the Fish that Orca can Tribute for its removal (2026-11-06).
    if (
      n === "Mother Grizzly" &&
      ownCard &&
      c.location === L.DECK &&
      monster(c) &&
      live(own).some((x) => name(x) === "Orca Mega-Fortress of Darkness")
    ) {
      const fuel =
        (name(c) === "Torpedo Fish" && enemy.length) ||
        (name(c) === "Cannonball Spear Shellfish" && theirBack.length);
      return 30000 + atk(c) + (fuel ? 1000 : 0);
    }
    // Mystic Tomato: a floated Legion still searches when it dies; a face-up Cyber Jar never flips (deck trace, 2026-11-06).
    // A Hex comes face-up to fuse next turn with a Blowback Dragon we have (Gatling Hex deck review, 2026-11-30).
    // Gatling Hex recheck, 2026-11-30 (Araw: Mystic Tomato calls "Spirit Reaper for a Tribute next turn, or a Hex if your
    // opponent has no attacks left"). A Hex called while an attacker of theirs is still to come was a free hit, and Spirit
    // Reaper was never called (another Tomato, the highest ATK, every time): Hex only with no attack of theirs left, and in a
    // Hex deck Spirit Reaper then when a Tribute Summon (or Enemy Controller) in hand wants a body next turn.
    const theirAttackLeft = () =>
      e.player !== p &&
      e.phase >= 8 &&
      e.phase < 0x100 &&
      enemy.some(
        (x) =>
          face(x) &&
          x.position & 1 &&
          atk(x) > 0 &&
          !same(x, e.attackCard) &&
          !attackBlocked(x, 1 - p) &&
          !(
            (e.attacksThisTurn?.get?.(`${x.controller}:${x.sequence}`) || 0) > 0
          ),
      );
    // Fish Force deck review round 2, 2026-11-30b (Nazz): Mother Grizzly floated the first 1200 vanilla (Flying Penguin, Aqua
    // Madoor, Jellyfish: 9 of 11). Star Boy gives our other face-up WATER monsters 500 ATK, Nightmare Penguin 200, and Yomi Ship
    // destroys the next monster that destroys it while an attack of theirs is still to come.
    if (
      n === "Mother Grizzly" &&
      ownCard &&
      c.location === L.DECK &&
      monster(c)
    ) {
      const others = live(own).filter(
          (x) => water(x) && name(x) !== "Mother Grizzly",
        ).length,
        base = data(c).attack || 0;
      const bonus =
        name(c) === "Star Boy"
          ? 500 * (others + 1)
          : name(c) === "Nightmare Penguin"
            ? 200 * (others + 1)
            : name(c) === "Yomi Ship" && theirAttackLeft()
              ? 900
              : 0;
      return 30000 + base + bonus;
    }
    // Salvage (same review): the two WATER monsters worth most back in hand, not the plain 1200s (Nightmare Penguin, never taken,
    // bounces a card when flipped; Mother Grizzly floats; Torpedo Fish and Cannonball Spear Shellfish fuel an Orca we hold), a
    // second copy of what we already hold counts less.
    if (n === "Salvage" && ownCard && c.location === L.GRAVE && monster(c)) {
      const orca = [...hand, ...live(own)].some(
          (x) => name(x) === "Orca Mega-Fortress of Darkness",
        ),
        nm = name(c);
      const bonus =
        nm === "Nightmare Penguin" && (enemy.length || theirBack.length)
          ? 1500
          : nm === "Mother Grizzly"
            ? 600
            : nm === "Yomi Ship"
              ? 400
              : nm === "Star Boy"
                ? 700
                : (nm === "Torpedo Fish" ||
                      nm === "Cannonball Spear Shellfish") &&
                    orca
                  ? 1200
                  : 0;
      return 30000 + (data(c).attack || 0) + bonus - (has(hand, nm) ? 800 : 0);
    }
    if (
      n === "Mystic Tomato" &&
      ownCard &&
      c.location === L.DECK &&
      name(c) === HEX &&
      hexWanted() &&
      !theirAttackLeft()
    )
      return 32500;
    if (
      n === "Mystic Tomato" &&
      ownCard &&
      c.location === L.DECK &&
      name(c) === "Spirit Reaper" &&
      [...hand, ...own, ...q(p, L.DECK)].some((x) => name(x) === HEX) &&
      !theirAttackLeft() &&
      hand.some(
        (x) =>
          name(x) === "Enemy Controller" ||
          (monster(x) &&
            !(data(x).type & 0x2000000) &&
            lvl(x) >= 5 &&
            lvl(x) <= 6),
      )
    )
      return 32400;
    // Lava Golem deck review, 2026-11-30 (Gateway Lava Return: "Mystic Tomato is a genuine toolbox"). In their Battle Phase,
    // while another attacker of theirs still to attack beats 1500 ATK, another Mystic Tomato floats again where Snipe Hunter
    // (the highest ATK) just dies to that attack (deck trace: Snipe Hunter called, attacked at once for 1500 damage).
    if (
      n === "Mystic Tomato" &&
      ownCard &&
      c.location === L.DECK &&
      name(c) === "Mystic Tomato" &&
      e.player !== p &&
      e.phase >= 8 &&
      e.phase < 0x100 &&
      enemy.some(
        (x) =>
          face(x) &&
          x.position & 1 &&
          atk(x) > 1500 &&
          !same(x, e.attackCard) &&
          !attackBlocked(x, 1 - p) &&
          !(
            (e.attacksThisTurn?.get?.(`${x.controller}:${x.sequence}`) || 0) > 0
          ),
      )
    )
      return 32000;
    if (n === "Mystic Tomato" && ownCard && c.location === L.DECK && monster(c))
      return (
        30000 +
        atk(c) +
        (name(c) === "Legion the Fiend Jester" && legionSearch() ? 1000 : 0) -
        (name(c) === "Cyber Jar" ? 2000 : 0)
      );
    // A search takes the card that starts a line with what is already in hand.
    // cpu-decks forum review 2026-12-14 (dice group, Xaddgx's Dark Scorpions notes): searches and picks of the Warrior toolbox.
    // handKept: a monster worth more unsummoned (a FLIP effect such as Cyber Jar, or a Quick Effect that Special Summons it from
    // the hand, Juragedo), never fetched as a Marauding Captain extender. virusBody: a face-up DARK monster with 1000 or less
    // ATK of ours already carries a Crush Card Virus we hold.
    {
      const nm = name(c),
        pool = [...hand, ...own],
        kept = (x) =>
          !!(data(x).type & 0x200000) ||
          /Special Summon this card from your hand/i.test(
            e.cards.get(x.code)?.desc || "",
          );
      const scorpion = (x) => monster(x) && /^Dark Scorpion - /.test(name(x)),
        virus = has([...hand, ...back], "Crush Card Virus"),
        virusBody = own.some(
          (x) => face(x) && hasAttribute(x, "DARK") && atk(x) <= 1000,
        );
      const extender = (x) =>
        monster(x) &&
        lvl(x) <= 4 &&
        !kept(x) &&
        name(x) !== "Marauding Captain";
      // Reinforcement of the Army: Exiled Force with Last Will (a Tribute that pays for the Special Summon), Marauding Captain
      // with a Level 4 or lower extender (or another Captain: two lock attacks), a 1000 ATK DARK Scorpion for Crush Card Virus,
      // Don Zaloog when an Equip in hand would go on it, Cliff for their back row when we hold the strongest monster, Meanae
      // with no Level 4 or lower monster, then Command Knight.
      if (
        n === "Reinforcement of the Army" &&
        ownCard &&
        c.location === L.DECK
      ) {
        if (
          nm === "Exiled Force" &&
          has([...hand, ...back], "Last Will") &&
          enemy.length
        )
          return 70000;
        if (nm === "Marauding Captain")
          return hand.some((x) => !same(x, c) && extender(x)) ||
            has(pool, "Marauding Captain")
            ? 69000
            : 1000;
        if (
          virus &&
          !virusBody &&
          (nm === "Dark Scorpion - Meanae the Thorn" ||
            nm === "Dark Scorpion - Chick the Yellow")
        )
          return nm === "Dark Scorpion - Meanae the Thorn" ? 68100 : 68000;
        if (
          nm === "Don Zaloog" &&
          !has(pool, "Don Zaloog") &&
          hand.some((x) => (data(x).type & 0x40002) === 0x40002)
        )
          return 67000;
        if (
          nm === "Dark Scorpion - Cliff the Trap Remover" &&
          theirBack.length &&
          own.length >= 2 &&
          Math.max(0, ...own.filter(face).map(atk)) >
            Math.max(0, ...enemy.map((x) => (face(x) ? atk(x) : 0)))
        )
          return 66000;
        if (
          nm === "Dark Scorpion - Meanae the Thorn" &&
          !pool.some((x) => monster(x) && lvl(x) <= 4)
        )
          return 65000;
        if (nm === "Command Knight") return 64000;
      }
      // Meanae the Thorn's search (or Graveyard pick): Mustering with Don Zaloog ready and 2+ Dark Scorpions in hand, Chick for
      // Crush Card Virus, Cliff for their back row, Gorg, then Meanae.
      if (
        n === "Dark Scorpion - Meanae the Thorn" &&
        ownCard &&
        (c.location === L.DECK || c.location === L.GRAVE)
      ) {
        if (nm === "Mustering of the Dark Scorpions")
          return has(pool, "Don Zaloog") && hand.filter(scorpion).length >= 2
            ? 70000
            : 1000;
        if (nm === "Dark Scorpion - Chick the Yellow" && virus && !virusBody)
          return 69000;
        if (nm === "Dark Scorpion - Cliff the Trap Remover" && theirBack.length)
          return 68000;
        return (
          {
            "Dark Scorpion - Gorg the Strong": 67000,
            "Dark Scorpion - Meanae the Thorn": 66000,
            "Dark Scorpion - Cliff the Trap Remover": 65000,
            "Dark Scorpion - Chick the Yellow": 64000,
          }[nm] ?? 1000
        );
      }
      // Marauding Captain's Special Summon from the hand: another Captain (two lock attacks), Don Zaloog with Mustering and a
      // Dark Scorpion in hand, a Scorpion for Crush Card Virus, Exiled Force with Last Will and a monster of theirs; never a
      // handKept monster, never Exiled Force with no monster of theirs.
      if (
        n === "Marauding Captain" &&
        ownCard &&
        c.location === L.HAND &&
        monster(c)
      ) {
        if (kept(c) || (nm === "Exiled Force" && !enemy.length)) return -100000;
        if (nm === "Marauding Captain") return 70000;
        if (
          nm === "Don Zaloog" &&
          has(hand, "Mustering of the Dark Scorpions") &&
          hand.some(scorpion)
        )
          return 69000;
        if (scorpion(c) && virus && !virusBody && atk(c) <= 1000) return 68000;
        if (nm === "Exiled Force" && has([...hand, ...back], "Last Will"))
          return 67000;
        return 30000 + (data(c).attack || 0);
      }
      // Chick the Yellow's bounce: their strongest monster while it beats all our other monsters, else (we hold the strongest)
      // their Spells/Traps first; never a card of ours.
      if (
        n === "Dark Scorpion - Chick the Yellow" &&
        (c.location === L.MZONE || c.location === L.SZONE)
      ) {
        if (ownCard) return -100000;
        const ours = Math.max(
            0,
            ...own.filter((x) => face(x) && name(x) !== n).map(atk),
          ),
          theirs = Math.max(0, ...enemy.map((x) => (face(x) ? atk(x) : 0)));
        return c.location === L.MZONE
          ? (theirs >= ours ? 20000 : 5000) + targetValue(c)
          : (theirs >= ours ? 10000 : 15000) + backValue(c);
      }
    }
    if (
      n === "Reinforcement of the Army" &&
      ownCard &&
      c.location === L.DECK &&
      name(c) === "Marauding Captain" &&
      hand.some((x) => monster(x) && lvl(x) <= 4 && !same(x, c))
    )
      return 60000;
    if (n === "Pitch-Black Power Stone")
      return ownCard && spellCounterUsers.has(name(c)) ? 50000 : -100000;
    // Union support: boost or re-arm our strongest monster; Formation Union picks a Union, then its partner.
    if (["Union Attack", "Combination Attack", "Formation Union"].includes(n))
      return ownCard && c.location === L.MZONE ? 30000 + atk(c) : -100000;
    if (n === "Magical Dimension") {
      // Three choices: the Tribute (our monsters on the field): the cheapest; the Spellcaster to Special Summon
      // (from our hand): the strongest; then the optional destroy: their best. Hand cards are ours too, so the
      // location tells the summon apart from the Tribute (user, 2026-11-04).
      const cands = info.cands || [];
      // Hand cards are face-down, so targetValue rates every one 1000: compare ATK instead (flag, 2026-11-05).
      if (
        cands.length &&
        cands.every((x) => x.controller === p && x.location === L.HAND)
      )
        return 30000 + atk(c);
      const tribute = cands.every((x) => x.controller === p);
      return tribute
        ? ownCard
          ? 20000 - dimensionCost(c)
          : -100000
        : ownCard
          ? -100000
          : 30000 + value(c);
    }
    if (n === "The Agent of Creation - Venus")
      return ownCard &&
        name(c) === "Mystical Shine Ball" &&
        [L.HAND, L.DECK].includes(c.location)
        ? 50000 + atk(c)
        : -100000;
    // Milus Radiant counts with the 500 ATK its aura gives itself, the other pick and our face-up EARTH monsters, less
    // their face-up EARTH monsters it also lifts (Animal March review, 2026-11-29: it lost to Nimble Momonga on ATK alone).
    // Gyaku-Gire Panda counts its 500 per monster of theirs (Rescue Cat OTK deck review, 2026-11-30: 800 lost to Milus at 1300).
    if (n === "Rescue Cat") {
      const missing = has(hand, "Ojama Delta Hurricane!!")
          ? ojamaMissing()
          : [],
        earth = (x) => face(x) && hasAttribute(x, "EARTH"),
        aura = (x) =>
          name(x) === "Milus Radiant" && effectsEnabled(p)
            ? 500 *
              Math.max(
                0,
                2 +
                  own.filter((y) => earth(y) && name(y) !== "Rescue Cat")
                    .length -
                  enemy.filter(earth).length,
              )
            : 0,
        key = (x) =>
          (missing.includes(name(x)) ? 100000 : 0) +
          atk(x) +
          aura(x) +
          (name(x) === "Gyaku-Gire Panda" && effectsEnabled(p)
            ? 500 * enemy.length
            : 0);
      const eligible = (info.cands || [])
        .filter(
          (x) =>
            x.controller === p &&
            x.location === L.DECK &&
            monster(x) &&
            race(x) === "Beast" &&
            lvl(x) <= 3,
        )
        .sort((a, b) => key(b) - key(a))
        .filter(
          (x, i, a) =>
            !missing.includes(name(x)) ||
            a.findIndex((y) => name(y) === name(x)) === i,
        );
      return eligible.slice(0, 2).some((x) => same(x, c))
        ? 50000 + atk(c)
        : -100000;
    }
    if (n === "Juragedo")
      return raBoostScore(c) >= 0 ? 30000 + raBoostScore(c) : -100000;
    if (n === "Human-Wave Tactics")
      return ownCard && c.location === L.DECK && lowNormal(c)
        ? 30000 + atk(c)
        : -100000;
    if (n === "Enchanting Fitting Room")
      return ownCard && lowNormal(c) ? 30000 + atk(c) : -100000;
    // Gold Sarcophagus: The First Sarcophagus, else Great Dezard (Badaaron, 2026-11-28); a copy already held counts for less.
    // The Second/Third Sarcophagus, Spirit of the Pharaoh and Fushioh Richie are fetched from the Deck by their lines:
    // banished they stall them two turns (it banished Fushioh Richie, the top ATK, every time).
    if (n === "Gold Sarcophagus" && ownCard && c.location === L.DECK) {
      const k = name(c),
        held = [...hand, ...back, ...own].some((x) => name(x) === k);
      if (k === "The First Sarcophagus") return held ? 20000 : 60000;
      if (k === "Great Dezard") return held ? 15000 : 50000;
      if (
        [
          "The Second Sarcophagus",
          "The Third Sarcophagus",
          "Spirit of the Pharaoh",
          "Fushioh Richie",
        ].includes(k)
      )
        return -50000;
      // cpu-decks forum review 2026-12-14 (Xaddgx's Jinzo - Psycho Voltage deck): otherwise the strongest card: the power
      // Spells and Jinzo, else a monster by the ATK it is summoned with (a Level 7+ at half: it took Fusilier Dragon 32 of 60
      // times). Below the deck lines above (Pharaoh, Giant Rex, the Ectoplasmer combo), which score 50000 and up.
      const power = {
        "Pot of Greed": 9000,
        Jinzo: 8500,
        "Harpie's Feather Duster": 8000,
        Raigeki: 8000,
        "Graceful Charity": 7500,
        "Monster Reborn": 7000,
        "Crush Card Virus": 6500,
        "Change of Heart": 6500,
        "Heavy Storm": 6000,
      }[k];
      return (
        10000 +
        (power ??
          (monster(c)
            ? lvl(c) >= 7
              ? atk(c) / 2
              : atk(c)
            : spellValue(c) / 2))
      );
    }
    // Any Field Spell from the Deck, Pandemonium first (T4 review, 2026-11-24: Terraforming was never used outside Archfiends).
    if (n === "Terraforming")
      return ownCard && c.location === L.DECK && data(c).type & 0x80000
        ? name(c) === "Pandemonium"
          ? 50000
          : 30000
        : -100000;
    if (n === "Pandemonium")
      return ownCard &&
        c.location === L.DECK &&
        monster(c) &&
        name(c).includes("Archfiend")
        ? 30000 + atk(c)
        : -100000;
    if (n === "Frontline Base")
      return ownCard &&
        c.location === L.HAND &&
        data(c).type & 1024 &&
        lvl(c) <= 4
        ? 50000 + projectedAttack(c)
        : -100000;
    // Last Will takes Second Goblin for a face-up Giant Orc that has no Union yet; it took Mystic Tomato (2026-11-28).
    if (
      n === "Last Will" &&
      ownCard &&
      c.location === L.DECK &&
      name(c) === "Second Goblin" &&
      own.some(
        (x) =>
          face(x) &&
          name(x) === "Giant Orc" &&
          !back.some(
            (t) =>
              name(t) === "Second Goblin" &&
              same(t.equipCard || t.equip_card, x),
          ),
      )
    )
      return 50000;
    // Coach Goblin's cost: the weakest Normal Monster goes back (Tiger Axe before Battle Steer; revised Sergei list, 2026-11-29).
    if (n === "Coach Goblin" && ownCard && c.location === L.HAND)
      return 10000 - Math.max(0, atk(c));
    // cpu-decks forum review 2026-12-14 (misc group, Big Koala; Xaddgx: "select Big Koala if possible ... summon Des Kangaroo
    // if the AI has Big Koala"): at equal ATK a Fusion Material of our Extra Deck goes first (Big Koala over Behemoth, both
    // 2700), and the one that completes a Fusion with Polymerization in hand and our hand and field first of all.
    if (n === "Ninjitsu Art of Transformation") {
      if (!(
        ownCard &&
        [L.HAND, L.DECK].includes(c.location) &&
        monster(c) &&
        ["Beast", "Winged Beast", "Insect"].includes(race(c))
      ))
        return -100000;
      const body = {
          ...c,
          controller: p,
          location: L.MZONE,
          position: 1,
          sequence: 9,
        },
        fusions = q(p, L.EXTRA).filter((f) =>
          hexMaterials(f).includes(name(c)),
        );
      const completes =
        has(hand, "Polymerization") &&
        fusions.some((f) => {
          const plan = fusionPlan(f, false, [body]);
          return (
            !!plan && plan.used.includes(body) && atk(f) > projectedAttack(c)
          );
        });
      return (
        30000 +
        projectedAttack(c) +
        (fusions.length ? 300 : 0) +
        (completes ? 1500 : 0)
      );
    }
    // Level Up! sends the LV monster with the most to gain from a higher level, then summons the best higher level its text names.
    if (n === "Level Up!") {
      if (!ownCard || !monster(c)) return -100000;
      if (c.location === L.MZONE) {
        const ups = [...hand, ...q(p, L.DECK)].filter(
          (x) => monster(x) && levelUpFrom(c, x),
        );
        return ups.length
          ? 50000 + Math.max(...ups.map((x) => atk(x))) - atk(c)
          : -100000;
      }
      return [L.HAND, L.DECK].includes(c.location)
        ? 50000 + (levelUpTarget(c) ? 10000 : 0) + projectedAttack(c)
        : -100000;
    }
    // Cocoon of Evolution - S: Tribute the weakest Moth, then Summon the strongest Insect in the hand.
    if (n === "Cocoon of Evolution - S") {
      if (!ownCard || !monster(c)) return -100000;
      if (c.location === L.MZONE)
        return /\bMoth\b/i.test(name(c)) ? 50000 - atk(c) : -100000;
      return c.location === L.HAND && race(c) === "Insect"
        ? 50000 + projectedAttack(c)
        : -100000;
    }
    if (n === "Kaibaman")
      return ownCard &&
        c.location === L.HAND &&
        name(c) === "Blue-Eyes White Dragon"
        ? 50000 + projectedAttack(c)
        : -100000;
    if (n === "The Creator Incarnate")
      return ownCard && c.location === L.HAND && name(c) === "The Creator"
        ? 50000 + projectedAttack(c)
        : -100000;
    if (n === "Riryoku") {
      const cands = (info.cands || []).filter(
          (x) => x.location === L.MZONE && face(x),
        ),
        friends = cands
          .filter((x) => x.controller === p)
          .sort((a, b) => atk(b) - atk(a)),
        foes = cands
          .filter((x) => x.controller !== p)
          .sort((a, b) => atk(b) - atk(a));
      const attacker = friends
        .filter((x) => battleReady(x) && !(x.attack_count > 0))
        .sort((a, b) => atk(b) - atk(a))[0];
      // The first target pair is chosen together; then the card asks which one
      // loses ATK. Prefer halving the opponent, or the weakest of our two bodies.
      if (info.min === 1 && cands.length === 2) {
        const lose =
          foes.find((x) => x.position & 1) ||
          friends
            .filter((x) => x !== attacker)
            .sort((a, b) => atk(a) - atk(b))[0];
        return lose && same(c, lose) ? 100000 + atk(c) : -100000;
      }
      const bestFriend = attacker || friends[0],
        bestFoe = foes
          .filter((x) => x.position & 1)
          .sort((a, b) => atk(b) - atk(a))[0];
      if (bestFriend && bestFoe)
        return same(c, bestFriend)
          ? 100000 + atk(c)
          : same(c, bestFoe)
            ? 50000 + atk(c)
            : -100000;
      if (friends.length >= 2)
        return same(c, bestFriend)
          ? 100000 + atk(c)
          : same(c, friends.at(-1))
            ? 50000 - atk(c)
            : -100000;
      return -100000;
    }
    if (n === "Cestus of Dagla")
      return ownCard &&
        race(c) === "Fairy" &&
        battleReady(own.find((x) => same(x, c)) || c)
        ? 20000 + atk(c)
        : -100000;
    // cpu-decks forum review 2026-12-14: Fusion Gate's Fusion Summon picks like Polymerization's (it banishes the materials).
    if (
      ["Polymerization", "Cybernetic Fusion Support", "Fusion Gate"].includes(n)
    ) {
      if (c.location === L.EXTRA) {
        const plan = fusionPlan(
          c,
          n === "Cybernetic Fusion Support" || e.fusionSupport?.[p] === e.turn,
        );
        return plan ? 20000 + plan.score : -100000;
      }
      // Soul deck review, 2026-12-08: while our Crush Card Virus is unused, its Tribute (a DARK monster with 1000 or less
      // ATK, no Flip monster) goes last (game 45: Invader and Hex were fused, Lord of the Lamp kept, three 1500+ monsters left).
      const virusKept =
        [...hand, ...back].some(
          (x) => name(x) === "Crush Card Virus" && !face(x),
        ) &&
        hasAttribute(c, "DARK") &&
        (data(c).attack ?? 0) <= 1000 &&
        !(data(c).type & 0x200000);
      if (ownCard && [L.MZONE, L.HAND, L.GRAVE].includes(c.location))
        return (
          -Math.max(0, atk(c)) +
          (c.location === L.GRAVE ? 4000 : 0) -
          (virusKept ? 2000 : 0)
        );
    }
    // A Cat of Ill Omen puts a Trap from the Deck on top of it (Anubis deck review, 2026-11-30): every Trap scored 1000, so it
    // never chose Pyramid of Light on purpose. Pyramid while we hold none and an Andro Sphinx or Sphinx Teleia waits in hand
    // or Deck; Skill Drain once Pyramid is in hand or on the field. Other decks keep the old order.
    if (n === "A Cat of Ill Omen" && ownCard && c.location === L.DECK) {
      const held = (t) => [...hand, ...back].some((x) => name(x) === t);
      if (
        name(c) === "Pyramid of Light" &&
        !held(name(c)) &&
        [...hand, ...q(p, L.DECK)].some(
          (x) => name(x) === "Andro Sphinx" || name(x) === "Sphinx Teleia",
        )
      )
        return 200000;
      if (
        name(c) === "Skill Drain" &&
        held("Pyramid of Light") &&
        !held(name(c))
      )
        return 150000;
    }
    if (
      [
        "Magician of Faith",
        "Mask of Darkness",
        "A Cat of Ill Omen",
        "Senju of the Thousand Hands",
        "Manju of the Ten Thousand Hands",
        "Fusion Sage",
      ].includes(n) &&
      ownCard &&
      [L.DECK, L.GRAVE].includes(c.location)
    ) {
      if (n === "Fusion Sage")
        return name(c) === "Polymerization" ? 100000 : -100000;
      if (
        n === "Senju of the Thousand Hands" ||
        n === "Manju of the Ten Thousand Hands"
      ) {
        const counterpart = e.cards.get(c.code)?.desc || "";
        return hand.some(
          (t) =>
            counterpart.includes(name(t)) ||
            (e.cards.get(t.code)?.desc || "").includes(name(c)),
        )
          ? 50000 + atk(c)
          : atk(c);
      }
      return name(c) === "Destiny Board" && boardPlan ? 100000 : spellValue(c);
    }
    // Soul deck review, 2026-12-08 (Xaddgx: "utilize The Dark - Hex-Sealed Fusion as a Polymerization when grabbing Soul
    // Charge targets"): Hex and the rest of a DARK Fusion's materials come back together when that Fusion beats their best.
    if (n === "Soul Charge" && ownCard && c.location === L.GRAVE) {
      const hex = grave.find((x) => name(x) === HEX),
        plan =
          hex && effectsEnabled(p)
            ? hexPlans(grave.filter((x) => monster(x) && name(x) !== HEX))
                .filter(
                  (pl) =>
                    atk(pl.fusion) + weaponBoost(pl.fusion) > threat &&
                    atk(pl.fusion) > Math.max(...pl.used.map(atk)),
                )
                .sort((a, b) => atk(b.fusion) - atk(a.fusion))[0]
            : null;
      const pair =
        !!plan && (same(c, hex) || plan.used.some((u) => same(u, c)));
      return (
        atk(c) +
        (["Jinzo", "Pyramid Turtle"].includes(name(c)) ? 800 : 0) +
        (pair ? 2000 : 0)
      );
    }
    if (n === "Soul Charge") return -100000;
    if (
      ["Magical Stone Excavation", "Spell Reproduction"].includes(n) &&
      c.location === L.GRAVE
    )
      return spellValue(c);
    if (
      [
        "Night Assailant",
        "Electromagnetic Bagworm",
        "Dark Jeroid",
        "Otohime",
        "Bait Doll",
        "Nobleman of Extermination",
        "Double Snare",
      ].includes(n) &&
      [L.MZONE, L.SZONE].includes(c.location)
    )
      return ownCard ? -100000 : 20000 + value(c);
    // Gatling Dragon destroys one monster per head, ours once theirs run out: then the cheapest of ours (a Sheep Token before a
    // Blowback Dragon), Gatling Dragon itself last; all ours tied at -100000 before (Gatling Hex deck review, 2026-11-30).
    if (n === "Gatling Dragon" && ownCard && c.location === L.MZONE)
      return (
        -100000 -
        (name(c) === "Gatling Dragon"
          ? 50000
          : Math.max(0, atk(c), c.defense ?? 0) +
            (c.owner !== undefined && c.owner !== p ? -1000 : 0))
      );
    // Hex (Gatling Hex deck review, 2026-11-30): the Fusion its plan picked; for materials, the one that already attacked.
    if (HEXES[n] && c.location === L.EXTRA) {
      const pick = hexBest(own.find((x) => face(x) && name(x) === n));
      /* cpu-decks forum review 2026-12-14 (misc group): every Hex */ return (pick &&
        same(pick.fusion, c)) ||
        (pick && name(pick.fusion) === name(c))
        ? 50000
        : 20000 + Math.max(0, atk(c));
    }
    if (HEXES[n] && ownCard && c.location === L.MZONE && !HEXES[name(c)])
      return 10000 - Math.max(0, atk(c)) + (c.attack_count > 0 ? 3000 : 0);
    if (
      [
        "Gatling Dragon",
        "Blowback Dragon",
        "Roulette Barrel",
        "Fish and Kicks",
        "Lightning Vortex",
        "Chiron the Mage",
        "The Winged Dragon of Ra",
        "Proton Blast",
        "Phoenix Wing Wind Blast",
        "Xing Zhen Hu",
        "Attack Guidance Armor",
      ].includes(n) &&
      [L.MZONE, L.SZONE].includes(c.location)
    )
      return ownCard ? -100000 : 20000 + value(c);
    if (
      [
        "Mind Control",
        "Brain Control",
        "Rafflesia Seduction",
        "Electric Virus",
      ].includes(n) &&
      c.location === L.MZONE
    )
      return ownCard ? -100000 : 20000 + (face(c) ? atk(c) : 900);
    if (n === "Fish Depth Charge" && ownCard && c.location === L.MZONE)
      return (threatened(c) ? 50000 : 0) - atk(c);
    if (n === "Ectoplasmer" && ownCard && c.location === L.MZONE)
      return name(c) === "Malice Doll of Demise"
        ? 100000
        : (data(c).attack || 0) / 2 >= e.lp[1 - p]
          ? 90000
          : -atk(c);
    if (
      [
        "Pinch Hopper",
        "Pyramid Turtle",
        "Flying Kamakiri #1",
        "Howling Insect",
        "Goblin Zombie",
        "Call of the Mummy",
        "Water Hazard",
        "Surface",
        "Big Wave Small Wave",
        "Book of Life",
      ].includes(n)
    ) {
      if (!ownCard) return c.location === L.GRAVE ? atk(c) : -100000;
      // Ultimate Insect LV3 grows into LV5 and LV7: Howling Insect floated an equal 1400 Flying Kamakiri #1 instead
      // 15 times out of 20 (deck trace, 2026-11-07). Only when it can live to our Standby Phase: floated in their Battle
      // Phase, it died to their next attacker where a Flying Kamakiri #1 would have floated again.
      if (
        name(c) === "Ultimate Insect LV3" &&
        [...hand, ...q(p, L.DECK)].some(
          (x) => name(x) === "Ultimate Insect LV5",
        )
      ) {
        const hunted = enemy.some(
          (t) =>
            face(t) &&
            t.position & 1 &&
            atk(t) > 900 &&
            !(e.player !== p && t.attack_count > 0),
        );
        return hunted ? atk(c) - 200 : atk(c) + 1000;
      }
      if (c.location === L.HAND && n === "Goblin Zombie") return null;
      // Pyramid Turtle: Vampire Lord when Vampire Genesis waits in hand (it banishes Vampire Lord from the field),
      // otherwise Ryu Kokki, the strongest Zombie it can call (user, 2026-11-06).
      if (n === "Pyramid Turtle" && c.location === L.DECK) {
        const genesis = has(hand, "Vampire Genesis");
        if (name(c) === "Vampire Lord" && genesis) return 100000;
        if (name(c) === "Ryu Kokki" && !genesis) return 90000;
      }
      return (
        atk(c) +
        (name(c) === "Vampire Lord" ? 700 : 0) +
        (name(c) === "Pyramid Turtle" && danger ? 1000 : 0)
      );
    }
    if (n === "Call of the Earthbound")
      return !ownCard
        ? -100000
        : ["Spirit Reaper", "Zoma the Spirit"].includes(name(c))
          ? 100000
          : c.position & 1
            ? atk(c)
            : (c.defense ?? data(c).defense ?? 0);
    if (n === "Forgotten Temple of the Deep")
      return ownCard && threatened(c) ? 100000 : -100000;
    if (n === "Overpowering Eye")
      return ownCard &&
        race(c) === "Zombie" &&
        atk(c) <= 2000 &&
        !targetDies(own.find((x) => same(x, c)) || c)
        ? atk(c)
        : -100000;
    // Heavy Mech Support Platform: never on a Gradius' Option (its ATK is set to its Gradius's); a Gradius counts once more for
    // each Option copying it (Vagabond deck review, 2026-11-29).
    if (
      n === "Heavy Mech Support Platform" &&
      ownCard &&
      name(c) === "Gradius' Option"
    )
      return -50000;
    if (
      n === "Heavy Mech Support Platform" &&
      ownCard &&
      name(c) === "Gradius" &&
      face(c)
    )
      return (
        atk(c) +
        (500 *
          own.filter((x) => face(x) && name(x) === "Gradius' Option").length) /
          Math.max(
            1,
            own.filter((x) => face(x) && name(x) === "Gradius").length,
          )
      );
    if (
      [
        "Fusion Weapon",
        "Heavy Mech Support Platform",
        "Orb of Yasaka",
        "Mirror of Yata",
        "Hydro Pressure Cannon",
      ].includes(n)
    )
      return ownCard ? atk(c) : -100000;
    // Ritual Weapon goes on our own Ritual Monster that has none yet (Ethan Shark deck review, 2026-11-28).
    if (n === "Ritual Weapon")
      return ownCard && c.location === L.MZONE
        ? atk(c) -
            (back.some(
              (b) =>
                name(b) === "Ritual Weapon" &&
                same(b.equipCard || b.equip_card, c),
            )
              ? 3000
              : 0)
        : -100000;
    return null;
  }
  function specialOk(c) {
    return ![
      "The Winged Dragon of Ra",
      "The Wicked Eraser",
      "Doomcaliber Knight",
    ].includes(name(c));
  }
  function setAllowed(c) {
    if (board && name(c) !== "Destiny Board") return false;
    // cpu-decks forum review 2026-12-14 (Van'Dalgyon deck, Xaddgx): A Deal with Dark Ruler stays in hand in Main Phase 1 before
    // a Battle Phase: a Level 8+ monster lost in our battle readies it, and a Quick-Play Spell Set this turn cannot be used.
    if (
      name(c) === "A Deal with Dark Ruler" &&
      e.player === p &&
      e.phase === 4 &&
      prompt?.to_bp === true
    )
      return false;
    // Pharaoh deck (Badaaron, 2026-11-28): a second First Sarcophagus or Human-Wave Tactics does nothing but fill a zone.
    // Beside a First Sarcophagus, keep a zone for each Sarcophagus still to be placed, or Spirit of the Pharaoh never comes.
    const n = name(c),
      row = back.filter((x) => x.location === L.SZONE && (x.sequence ?? 0) < 5),
      zones = e.aiModifiers?.spellTrapZones ?? 5;
    if (
      ["The First Sarcophagus", "Human-Wave Tactics"].includes(n) &&
      row.some((x) => name(x) === n)
    )
      return false;
    // Pacman deck review, 2026-11-30 (Araw: never two copies of one back-row card at once), checked card by card. A second
    // Level Limit - Area B, Gravity Bind or Wall of Revealing Light adds nothing while one is on our field (a second copy is
    // never activated beside it, and a Set Continuous Spell cannot answer on their turn). A second Threatening Roar stops the
    // same Battle Phase: Set after the first is used, it is ready for their next turn all the same. Held in hand, these free
    // a zone and survive Heavy Storm. Solemn Judgment, Compulsory Evacuation Device and Book of Moon can each answer a
    // different card in one turn, so their copies are still Set, after the other cards (setScore).
    if (
      [
        "Level Limit - Area B",
        "Gravity Bind",
        "Wall of Revealing Light",
        "Threatening Roar",
      ].includes(n) &&
      row.some((x) => name(x) === n)
    )
      return false;
    // cpu-decks forum review 2026-12-14 (plants group, Ultimate Baseball Kid): "AI should never set more than one DNA
    // Transplant on the field": a second one only repeats the first's Attribute.
    if (n === "DNA Transplant" && row.some((x) => name(x) === n)) return false;
    // Mushroom Man deck review, 2026-11-30: the same for Mask of Restrict and Kaiser Colosseum (game 39: a Set second Mask
    // beside a face-up one kept Swords of Revealing Light out of the last zone while we were attacked to 0).
    if (
      ["Mask of Restrict", "Kaiser Colosseum"].includes(n) &&
      row.some((x) => name(x) === n)
    )
      return false;
    if (
      n !== "The First Sarcophagus" &&
      row.some((x) => name(x) === "The First Sarcophagus")
    ) {
      const missing = [
        "The Second Sarcophagus",
        "The Third Sarcophagus",
      ].filter((k) => !row.some((x) => name(x) === k)).length;
      if (sarcPiecesLeft() && zones - row.length - 1 < missing) return false;
    }
    return true;
  }
  return {
    activation,
    targetScore,
    fusionChoices,
    fusionPlan,
    setAllowed,
    setScore,
    specialOk,
    contactFusionUseful,
    contactMaterials,
    hexPlans,
    hexScore,
    hexWanted,
    shadowSpellPreAttack,
    dealReady,
  };
}
