// DNA Surgery uses the original deck composition, never the opponent's hidden cards.
import { OcgRace } from "../../vendor/package/dist/index.js";
// Picks the Monster Type for DNA Surgery for the CPU `player` (used by duel.js). `available` = bit mask the engine
// offers. The deck count comes from the starting deck list (so hidden cards are not peeked at), then Type-based
// Continuous Spells and Traps on the board add or subtract points (the scores are hand-tuned guesses). Returns a bigint race or null.
const TYPE_MONSTER = 0x1; // engine card type bit
const FACE_UP = 5; // position bits 1 (face-up Attack) or 4 (face-up Defense)
const CIPHER_SOLDIER = 79853073; // card id of Cipher Soldier
export function dnaSurgeryRace(duel, player, locations, available) {
  const races = [
    ...new Set(
      Object.values(OcgRace).filter(
        (race) => typeof race === "bigint" && race & BigInt(available),
      ),
    ),
  ];
  if (!races.length) return null;
  const original = duel.replayRecord?.start,
    teams = original?.[10];
  const deck =
    teams?.[player]?.[duel.activeSeats?.[player] || 0]?.main ||
    original?.[player] ||
    duel.query(player, locations.DECK).map((card) => card.code);
  const counts = new Map();
  for (const code of deck) {
    const data = duel.data[code];
    if (data?.type & TYPE_MONSTER) {
      const race = BigInt(data.race);
      counts.set(race, (counts.get(race) || 0) + 1);
    }
  }
  // face-up and not negated
  const face = (card) => card && card.position & FACE_UP && !card.is_disabled;
  const board = [0, 1].map((side) =>
    duel.query(side, locations.MZONE).filter(face),
  );
  const spells = [0, 1].flatMap((side) =>
    duel
      .query(side, locations.SZONE)
      .filter((card) => face(card) && duel.data[card.code]?.type & 0x20000)
      .map((card) => ({ ...card, controller: side })),
  );
  const power = (card) =>
    Math.max(0, card.attack ?? duel.data[card.code]?.attack ?? 0);
  // score for choosing `race`: copies in the deck plus the effect of each Type-based Continuous card for or against us (sign)
  const score = (race) => {
    let value = counts.get(race) || 0;
    for (const spell of spells) {
      const side = spell.controller,
        sign = side === player ? 1 : -1,
        own = board[side],
        enemy = board[1 - side],
        name = duel.name(spell.code);
      if (name === "Insect Barrier" && race === OcgRace.INSECT)
        value +=
          sign *
          (8000 + enemy.reduce((total, monster) => total + power(monster), 0));
      if (name === "The A. Forces" && race === OcgRace.WARRIOR)
        value += sign * Math.max(100, 200 * own.length * own.length);
      if (name === "Dragon's Rage" && race === OcgRace.DRAGON)
        value +=
          sign *
          Math.max(
            80,
            own.reduce(
              (total, monster) =>
                total +
                Math.max(
                  0,
                  power(monster) -
                    Math.min(
                      2000,
                      ...enemy.map((defender) => defender.defense ?? 2000),
                    ),
                ),
              0,
            ),
          );
      if (name === "The Dragon's Bead" && race === OcgRace.DRAGON)
        value += sign * (100 + own.length * 100);
      if (name === "Dragon Capture Jar" && race === OcgRace.DRAGON)
        value +=
          board[1 - player].reduce(
            (total, monster) => total + power(monster),
            0,
          ) -
          board[player].reduce((total, monster) => total + power(monster), 0);
      if (name === "Soul Demolition" && race === OcgRace.FIEND)
        value += sign * 80;
      if (
        name === "Forgotten Temple of the Deep" &&
        [OcgRace.FISH, OcgRace.SEASERPENT, OcgRace.AQUA].includes(race)
      )
        value +=
          sign *
          own.filter(
            (monster) =>
              (monster.level ?? duel.data[monster.code]?.level ?? 0) <= 4,
          ).length *
          100;
      if (
        name === "Weapon Change" &&
        [OcgRace.WARRIOR, OcgRace.MACHINE].includes(race)
      )
        value +=
          sign *
          own.reduce(
            (total, monster) =>
              total + Math.max(0, (monster.defense ?? 0) - power(monster)),
            0,
          );
      if (
        name === "The Regulation of Tribe" &&
        duel.declaredRaces?.get(
          `${side}:${locations.SZONE}:${spell.sequence}`,
        ) === race
      )
        value +=
          board[1 - player].reduce(
            (total, monster) => total + power(monster),
            0,
          ) -
          board[player].reduce((total, monster) => total + power(monster), 0);
    }
    // cpu-decks forum review 2026-12-14 (elements group, Zombie Apocalypse, creator's note): our face-up Soul-Absorbing Bone
    // Tower mills 2 of theirs each time a Zombie is Special Summoned (theirs too) and cannot be attacked beside another
    // Zombie: declare Zombie.
    if (
      race === OcgRace.ZOMBIE &&
      board[player].some(
        (c) => duel.name(c.code) === "Soul-Absorbing Bone Tower",
      )
    )
      value += 5000;
    // cpu-decks forum review 2026-12-14 (dark group, Xaddgx's Wattkid deck: "always declare Machine"): Electric Virus in our
    // hand takes a Machine or Dragon of theirs; Machine makes every face-up monster of theirs a target.
    if (
      race === OcgRace.MACHINE &&
      duel
        .query(player, locations.HAND)
        .some((c) => duel.name(c.code) === "Electric Virus")
    )
      value += 4000;
    // cpu-decks forum review Dec 24 (g8, Ago's Cyber Commander deck: "DNA Surgery: always select Warrior"): Cipher Soldier gains
    // 2000 ATK and DEF against a Warrior, so a deck with it declares Warrior.
    if (
      race === OcgRace.WARRIOR &&
      deck.some((code) => Number(code) === CIPHER_SOLDIER)
    )
      value += 3000;
    return value;
  };
  return races.sort(
    (a, b) =>
      score(b) - score(a) || (counts.get(b) || 0) - (counts.get(a) || 0),
  )[0];
}
