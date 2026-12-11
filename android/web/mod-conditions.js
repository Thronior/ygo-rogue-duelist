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
const ids = v => (Array.isArray(v) ? v : [v]).map(Number);

// True when every extra condition key in `c` holds for the saved game `state` (run, profile, achievements).
// `mod` is the id of the mod that owns the event, the default for "option" conditions.
export function moreHolds(c, state, mod) {
  const run = state?.run || {},
    profile = state?.profile || {};
  if ('relic' in c && !(run.artifacts || []).includes(c.relic)) return false;
  if ('card' in c) {
    const pool = run.pool || [];
    if (!ids(c.card).every(id => pool.includes(id))) return false;
  }
  if ('deck_card' in c) {
    const deck = (run.selected || []).map(i => run.pool?.[i]);
    if (!ids(c.deck_card).every(id => deck.includes(id))) return false;
  }
  if ('coins' in c && !num(c.coins, run.gold || 0)) return false;
  if ('lp' in c && !num(c.lp, run.lp || 0)) return false;
  if ('deck_size' in c && !num(c.deck_size, (run.selected || []).length)) return false;
  if ('easy' in c && !!c.easy !== !!run.easy) return false;
  if ('loop' in c && !num(c.loop, run.loop || 0)) return false;
  // Counters are mod-defined numbers: the profile total ("mod:<name>") plus this run's count.
  if ('counter' in c) {
    const spec = c.counter && typeof c.counter === 'object' ? c.counter : { name: c.counter, min: 1 },
      name = String(spec.name || '');
    const value = Number(profile['mod:' + name] || 0) + Number(run.mod_counts?.[name] || 0);
    if (!num(spec.min !== undefined || spec.max !== undefined ? { min: spec.min, max: spec.max } : { min: 1 }, value))
      return false;
  }
  // An achievement matches its full id or the short id after the mod prefix ("<mod>:<id>").
  if ('achievement' in c) {
    const ref = String(c.achievement);
    if (!(state?.achievements || []).some(a => (a.id === ref || String(a.id).endsWith(':' + ref)) && a.done))
      return false;
  }
  // var: {"name", "min", "max", "is"} or a list of them (mod-options.js variables, Dec 11).
  if ('var' in c) {
    for (const spec of Array.isArray(c.var) ? c.var : [c.var]) {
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
  if ('option' in c) {
    for (const spec of Array.isArray(c.option) ? c.option : [c.option]) {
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
