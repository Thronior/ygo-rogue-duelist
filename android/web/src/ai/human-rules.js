// CPU rules learned from the 1,000 most recent player replays (Dec 14): what players do differently from the CPU in the
// same position. Each rule can be switched per seat for the ON/OFF deck sims: e.cpuReviewRules[name]=[seat0,seat1]
// (or true/false for both seats); otherwise its default below applies. Rules the sims could not tell apart from the old
// play stay in the code switched off, for the user to decide. e.ruleFired?.(name,p) lets a sim count how often one acts.
export const HUMAN_RULES = {
  lockTrapHold: false,
  endPhaseRemoval: false,
  stallTrapHold: false,
  equipHold: false,
  rebornHold: false,
};
export function humanRule(e, p, name) {
  const v = e?.cpuReviewRules?.[name],
    on = Array.isArray(v) ? v[p] : v;
  return on === undefined || on === null ? !!HUMAN_RULES[name] : !!on;
}
export const ruleFired = (e, name, p) => {
  e?.ruleFired?.(name, p);
};

const PH_BATTLE_FIRST = 0x08,
  PH_BATTLE_LAST = 0x80,
  PH_MAIN1 = 0x04,
  PH_END = 0x200;
// Monster-locking traps. Players fire them in the opponent's Battle Phase (4 of 7) or Main Phase 1 (3), never on their own
// turn; the CPU fired them at the first open window of either turn (Spellbinding Circle: 550 windows in 12 Duels, 85 of
// them at the start of its own Battle Phase, where locking their monster does nothing).
const LOCK_TRAPS = new Set([
  "Spellbinding Circle",
  "Nightmare Wheel",
  "Shadow Spell",
]);
// Stall and battle traps the CPU flipped in the opponent's Draw, Standby or Main Phase 1; players wait for the Battle Phase
// (Gravity Bind, Phoenix Wing Wind Blast, Interdimensional Matter Transporter, Scapegoat) or later (Secret Barrel counts
// the cards they have then).
const STALL_TRAPS = new Set([
  "Gravity Bind",
  "Phoenix Wing Wind Blast",
  "Interdimensional Matter Transporter",
  "Scapegoat",
  "Secret Barrel",
]);
const END_REMOVAL = new Set(["Mystical Space Typhoon", "Dust Tornado"]);

// True when a timing rule holds this activation for a later window. Only open windows are held: an answer to a link on
// the chain (their removal on our Set card, their Spell) goes through as before.
export function humanTimingHold(e, p, c, n, faceUp, L) {
  if (!e || (e.activeChain || []).some((link) => !link.inactive)) return false;
  const ours = e.player === p,
    battle = e.phase >= PH_BATTLE_FIRST && e.phase <= PH_BATTLE_LAST;
  if (
    LOCK_TRAPS.has(n) &&
    c.location === L.SZONE &&
    !faceUp &&
    humanRule(e, p, "lockTrapHold")
  ) {
    if (ours || !battle) {
      ruleFired(e, "lockTrapHold", p);
      return true;
    }
    return false;
  }
  if (
    STALL_TRAPS.has(n) &&
    c.location === L.SZONE &&
    !faceUp &&
    humanRule(e, p, "stallTrapHold")
  ) {
    if (ours || !(battle || (e.phase === PH_END && n !== "Gravity Bind"))) {
      ruleFired(e, "stallTrapHold", p);
      return true;
    }
    return false;
  }
  // Mystical Space Typhoon / Dust Tornado: players fire them at the opponent's End Phase (28 of 54 Dust Tornados), when a
  // card Set that turn can no longer be activated in answer; the CPU fired at their Draw Phase or Main Phase 1. On our own
  // turn nothing is gained by firing in the Draw or Standby Phase instead of Main Phase 1.
  if (END_REMOVAL.has(n) && humanRule(e, p, "endPhaseRemoval")) {
    if ((!ours && e.phase !== PH_END) || (ours && e.phase < PH_MAIN1)) {
      ruleFired(e, "endPhaseRemoval", p);
      return true;
    }
  }
  return false;
}
