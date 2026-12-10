// Challenge level texts and badge markup. Imported by difficulty-preference.js, mobile.js, mod-loader.js and
// relic-inspect.js.
// Challenge level texts and the LVL badge, in one place for the level select (mobile.js levelMenu) and the run's
// level shown in the Relics window (relic-inspect.js, 2026-11-16). i18n.js translates the texts on screen.
// Index = challenge level 0..6; each text is the rule that level adds to the run.
export const levelText = [
  'No modifiers',
  'All enemies start with 8000 LP',
  'Amplified Boss Curses',
  'Coin rewards reduced by 25%',
  'Start with 4000 LP; between-duel healing cap 4000 LP',
  'Opponents receive a thematic combat relic',
  'Start with a chosen curse; curses persist and each boss adds one'
];
// Shown for level -1, the run without relics or curses.
export const relicFreeText = 'Disable all relics or curses';
// Rule text for a level, or "" when the level is unknown.
export const levelDescription = level => (level === -1 ? relicFreeText : levelText[level] || '');
// colored: the level's own colour (mobile.css .level-badge[data-challenge-level]), as on completed levels.
export const levelBadge = (level, { colored = false } = {}) =>
  `<span class="level-badge challenge-level-badge"${colored ? ` data-challenge-level="${Math.min(level, 6)}"` : ''} aria-label="Level ${level}"><span>LVL</span><strong>${level}</strong></span>`;
