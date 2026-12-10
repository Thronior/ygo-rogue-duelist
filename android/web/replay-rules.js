// CPU play rules that are on by default for every CPU duelist. The rule names are the keys that smart_policy.js
// checks through replayRule(key) in smartContext (a duel's e.cpuTrialRules replaces this list while testing rules).
// Validated against 100 replay-deck and 100 existing-enemy-deck paired seeds per rule.
// The accepted rule keys (each one is a small CPU behaviour in smart_policy.js).
export const acceptedReplayRules = new Set([
  'summon_resources',
  'efficient_sacrifice',
  'hold_combat_traps',
  'repeat_flip',
  'restricted_attackers',
  'clown_removal',
  'swap_value',
  'wipe_tribute',
  'persistent_defense'
]);
