// A character's loadouts (2026-12-07): 0 is the main loadout, 1 the alternate, 2 and 3 the extra loadouts mods add
// (c.extra_loadouts, character_variants.py). Shared by the solo and Tag character screens.
import { alternateUnlocked, unlockedLevel } from "./difficulty-preference.js";

const UNLOCK_LEVEL = 2;
export function loadoutList(c) {
  if (!c) return [];
  const list = [{ variant: 0, name: c.loadout_name || "Standard" }];
  if (c.alternate)
    list.push({ variant: 1, name: c.alternate.name, alternate: true });
  (c.extra_loadouts || []).forEach((row, i) =>
    list.push({
      variant: i + 2,
      name: row.name,
      unlockLevel: row.unlock_level ?? UNLOCK_LEVEL,
    }),
  );
  return list;
}
// The character as that loadout plays it (its packs, relic, signature cards), keeping the character's name.
export function loadoutCharacter(base, variant) {
  const row =
    variant === 1
      ? base?.alternate
      : variant >= 2
        ? base?.extra_loadouts?.[variant - 2]
        : null;
  return row ? { ...base, ...row, name: base.name } : base;
}
export function loadoutUnlocked(profile, character, variant, base) {
  if (!variant) return true;
  if (variant === 1)
    return !!base?.alternate && alternateUnlocked(profile, character);
  const row = base?.extra_loadouts?.[variant - 2];
  if (!row) return false;
  // A mod loadout with "unlock" opens with an achievement (mod_unlocks.py fills profile.mod_locks).
  if (row.unlock) {
    const lock = profile?.mod_locks?.[`loadout:${character}:${row.name}`];
    return !!profile?.variants_unlocked || !lock || !!lock.done;
  }
  const need = row.unlock_level ?? UNLOCK_LEVEL;
  return (
    !!profile?.variants_unlocked ||
    need <= 0 ||
    (profile?.character_levels?.[character] ?? -1) >= need
  );
}
export function loadoutLockText(
  base,
  variant,
  profile = null,
  character = null,
) {
  if (variant === 1) return "Beat Challenge LVL 2 or LVL -1";
  const row = base?.extra_loadouts?.[variant - 2];
  if (row?.unlock)
    return (
      profile?.mod_locks?.[`loadout:${character}:${row.name}`]?.text ||
      row.unlock.description ||
      "Locked"
    );
  return `Beat Challenge LVL ${base?.extra_loadouts?.[variant - 2]?.unlock_level ?? UNLOCK_LEVEL}`;
}
// The loadout buttons. attr(variant) gives each button its action attributes (data-do / data-tag ...).
export function loadoutSelector({
  profile,
  character,
  base,
  variant,
  attr,
  esc,
  skip = () => false,
}) {
  const list = loadoutList(base).filter((l) => !skip(l));
  if (list.length < 2) return "";
  const locked = list.filter(
    (l) => !loadoutUnlocked(profile, character, l.variant, base),
  );
  const buttons = list
    .map((l) => {
      const open = !locked.includes(l);
      return `<button ${attr(l.variant)} class="${l.variant === variant ? "active" : ""}" ${open ? "" : `disabled title="${esc(loadoutLockText(base, l.variant, profile, character))}"`}>${esc(l.name)}</button>`;
    })
    .join("");
  return `<div class="variant-selector${list.length > 2 ? " variant-selector-many" : ""}">${buttons}${locked.length ? `<small>${esc(loadoutLockText(base, locked[0].variant, profile, character))}</small>` : ""}</div>`;
}
// The character screen's Random button (itch, thornwhip, Dec 12: "a button that picks a random duelist with a random deck,
// on the highest challenge level unlocked"; user: "the random button exists, just make it work as described"): another
// unlocked duelist, one of its unlocked loadouts, and the highest Challenge Level that duelist can start.
export function randomDuelist(profile, content, current, random = Math.random) {
  const pool = content.playable.filter((i) => profile.unlocked.includes(i)),
    others = pool.filter((i) => i !== current),
    list = others.length ? others : pool;
  if (!list.length) return null;
  const character = list[Math.floor(random() * list.length)],
    base = content.characters[character];
  const decks = loadoutList(base).filter((l) =>
    loadoutUnlocked(profile, character, l.variant, base),
  );
  return {
    character,
    variant: decks.length
      ? decks[Math.floor(random() * decks.length)].variant
      : 0,
    level: unlockedLevel(profile, character),
  };
}
