// What is changing a monster right now, for the inspection window: relic icons and card images with their amounts.
// Cards don't report which effects touch a monster, so a face-up card only counts when the monster's stats differ from
// what relics, curses and equips explain, and its own text says it changes this monster's stats.
import { statText } from "../engine/stat-cap.js";
const signed = (n) => `${n > 0 ? "+" : "−"}${statText(Math.abs(n))}`;
// setAtk/setDef: an effect that sets the stat to a value (a mod relic's Lua), shown as "ATK → 2000".
export const amountLabel = (atk = 0, def = 0, setAtk = null, setDef = null) =>
  [
    atk && atk === def
      ? `${signed(atk)} ATK/DEF`
      : [atk ? `${signed(atk)} ATK` : "", def ? `${signed(def)} DEF` : ""]
          .filter(Boolean)
          .join(" "),
    setAtk != null ? `ATK → ${statText(setAtk)}` : "",
    setDef != null ? `DEF → ${statText(setDef)}` : "",
  ]
    .filter(Boolean)
    .join(" ");

export function changesStats(desc, { race = "", attribute = "" } = {}) {
  const text = String(desc || "");
  if (
    !/\b(gain|gains|lose|loses|increase|increases|decrease|decreases)\b[^.]*\b(ATK|DEF)\b/i.test(
      text,
    )
  )
    return false;
  const words = [race, attribute]
    .filter(Boolean)
    .map((x) => x.replace(/[-/]/g, "."));
  return new RegExp(
    `\\b(all|each|every|your|their|opponent's)\\b[^.]*monsters?\\b|monsters? (you|your opponent) controls?${words.length ? "|" + words.join("|") : ""}`,
    "i",
  ).test(text);
}

// Adds the stat sources the core reports for mod relics' and curses' Lua (engine.js relicStats) to the ones worked out
// from relic data (smart_policy.statSources): one row per key, amounts summed, rows that add nothing dropped.
// A row may also set a stat to a value (setAtk/setDef, engine.js relicStats); such a row stays even with no amount.
export function mergeStatSources(rows, extra = []) {
  const out = rows.map((r) => ({ ...r }));
  for (const x of extra) {
    const row = out.find((r) => r.key === x.key);
    if (row) {
      row.atk = (row.atk || 0) + (x.atk || 0);
      row.def = (row.def || 0) + (x.def || 0);
      for (const k of ["setAtk", "setDef"]) if (x[k] != null) row[k] = x[k];
    } else out.push({ ...x });
  }
  return out.filter(
    (r) => r.atk || r.def || r.setAtk != null || r.setDef != null,
  );
}

// sources: [{kind:'relic'|'curse'|'card',src,name,atk,def}]; amounts are left out where a card doesn't state one.
export function activeEffectsMarkup(sources, esc) {
  if (!sources.length) return "";
  return `<div class="active-effects" role="list" aria-label="Active effects">${sources
    .map((s) => {
      const amount = amountLabel(s.atk, s.def, s.setAtk, s.setDef);
      return `<span class="active-effect ${s.kind}" role="listitem" title="${esc(s.name)}"><img src="${esc(s.src)}" alt="${esc(s.name)}" loading="lazy">${amount ? `<b>${amount}</b>` : ""}</span>`;
    })
    .join("")}</div>`;
}
