// Extra condition checks for mod events, used by mod-events.js.
// More conditions for mod events (user 2026-12-09, Mod Maker batch 2 item 14), the same as mod_events.holds in Python:
//   relic, card (in the card pool), deck_card (in the deck), coins, lp, deck_size, easy, loop, counter, achievement,
//   option. Numbers take a value, a list or {"min", "max"}. Cheap: only the keys an event names are read.
import { modOptionValues, modVariables, modIdOf } from './mod-loader.js';
import { variableValue } from './mod-options.js';

// Matches a number against a condition: an exact value, a list of allowed values, or {min, max} (either optional).
export const num = (spec, value) =>
  spec && typeof spec === 'object' && !Array.isArray(spec)
    ? (spec.min ?? value) <= value && value <= (spec.max ?? value)
    : Array.isArray(spec)
      ? spec.includes(value)
      : spec === value;
// Card ids from a condition value (one id or a list) as numbers.
const ids = value => (Array.isArray(value) ? value : [value]).map(Number);

// True when every extra condition key in `condition` holds for the saved game `state` (run, profile, achievements).
// `mod` is the id of the mod that owns the event, the default for "option" conditions.
export function moreHolds(condition, state, mod) {
  const run = state?.run || {},
    profile = state?.profile || {};
  if ('relic' in condition && !(run.artifacts || []).includes(condition.relic)) return false;
  if ('card' in condition) {
    const pool = run.pool || [];
    if (!ids(condition.card).every(id => pool.includes(id))) return false;
  }
  if ('deck_card' in condition) {
    const deck = (run.selected || []).map(index => run.pool?.[index]);
    if (!ids(condition.deck_card).every(id => deck.includes(id))) return false;
  }
  if ('coins' in condition && !num(condition.coins, run.gold || 0)) return false;
  if ('lp' in condition && !num(condition.lp, run.lp || 0)) return false;
  if ('deck_size' in condition && !num(condition.deck_size, (run.selected || []).length)) return false;
  if ('easy' in condition && !!condition.easy !== !!run.easy) return false;
  if ('loop' in condition && !num(condition.loop, run.loop || 0)) return false;
  // Counters are mod-defined numbers: the profile total ("mod:<name>") plus this run's count.
  if ('counter' in condition) {
    const spec =
        condition.counter && typeof condition.counter === 'object'
          ? condition.counter
          : { name: condition.counter, min: 1 },
      name = String(spec.name || '');
    const value = Number(profile['mod:' + name] || 0) + Number(run.mod_counts?.[name] || 0);
    if (!num(spec.min !== undefined || spec.max !== undefined ? { min: spec.min, max: spec.max } : { min: 1 }, value))
      return false;
  }
  // An achievement matches its full id or the short id after the mod prefix ("<mod>:<id>").
  if ('achievement' in condition) {
    const ref = String(condition.achievement);
    if (
      !(state?.achievements || []).some(
        achievement => (achievement.id === ref || String(achievement.id).endsWith(':' + ref)) && achievement.done
      )
    )
      return false;
  }
  // var: {"name", "min", "max", "is"} or a list of them (mod-options.js variables, Dec 11).
  if ('var' in condition) {
    for (const spec of Array.isArray(condition.var) ? condition.var : [condition.var]) {
      if (!spec || typeof spec !== 'object') return false;
      const value = variableValue(
        modVariables(spec.mod || mod),
        run,
        profile,
        modIdOf(spec.mod || mod),
        String(spec.name || '')
      );
      if ('is' in spec && value !== Number(spec.is)) return false;
      if (('min' in spec || 'max' in spec) && !num({ min: spec.min, max: spec.max }, value)) return false;
    }
  }
  if ('option' in condition) {
    for (const spec of Array.isArray(condition.option) ? condition.option : [condition.option]) {
      if (!spec || typeof spec !== 'object') return false;
      const value = modOptionValues(spec.mod || mod)[spec.id];
      if ('is' in spec && value !== spec.is) return false;
      if (
        ('min' in spec || 'max' in spec) &&
        !(typeof value === 'number' && num({ min: spec.min, max: spec.max }, value))
      )
        return false;
    }
  }
  return true;
}
