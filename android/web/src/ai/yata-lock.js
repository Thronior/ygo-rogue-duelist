// The CPU gives up a Yata-Garasu lock, as the opponents of the official games do (LittleFadeleaf and Xaddgx, Discord
// Dec 15; Thronior: "i'll make it check for 3 turns of lock before surrendering", so a partner or a top-deck still has
// time). A locked turn: the CPU reaches its Main Phase 1 with no card in its hand or on its field while its opponent
// holds or controls Yata-Garasu (it comes back to the hand every End Phase). The third locked turn in a row ends the
// duel as the CPU's surrender, and a hidden coin feat pays for it (duel_rewards.SECRET 'yata_lock').
import { L } from "../engine/engine.js";
import { sleeveMetrics } from "../cosmetics/sleeve-metrics.js";

export const YATA_LOCK_TURNS = 3;
const MAIN1 = 4;
const cards = (duel, p, location) =>
  duel.query(p, location).filter((c) => c && c.code);

export function yataLocked(duel, p = 1) {
  if (
    [L.HAND, L.MZONE, L.SZONE].some(
      (location) => cards(duel, p, location).length,
    )
  )
    return false;
  return [L.HAND, L.MZONE].some((location) =>
    cards(duel, 1 - p, location).some(
      (c) => duel.name(c.code) === "Yata-Garasu",
    ),
  );
}

// Called whenever the CPU (seat p) is about to act. Counts its locked turns once each and returns true when it gives up.
export function yataSurrender(duel, p = 1) {
  if (!duel || duel.finished || duel.player !== p || duel.phase !== MAIN1)
    return false;
  const s = (duel.yataLock ??= { turn: null, count: 0 });
  if (s.turn !== duel.turn) {
    s.count = yataLocked(duel, p)
      ? (s.turn === duel.turn - 2 ? s.count : 0) + 1
      : 0;
    s.turn = duel.turn;
  }
  if (s.count < YATA_LOCK_TURNS) return false;
  sleeveMetrics(duel).yataSurrender = true;
  return true;
}
