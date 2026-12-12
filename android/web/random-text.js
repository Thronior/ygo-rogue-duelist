// Randomized cards in the player's language (2026-11-29). randomizer.py writes every randomized card's text in English
// from real-card wording, so its sentences vary without end, but they are made of a few thousand clauses ("Once per
// turn:", "You can discard 1 card;", "destroy it."). A text is cut into those clauses, each clause loses its values
// (numbers, quoted names, Types, Attributes) and is looked up in a table translated per language
// (data/i18n/random/<lang>.json, built from many generated cards by tools/i18n/random_units.mjs), and the values go
// back in, in that language. A clause keeps its separator (":", ";", ".", ", then", ", and if you do,") because the
// separator decides its wording: Japanese "…時、" for a timing, "…発動できる。" before a semicolon.
// A sentence with a clause the table lacks stays English as a whole: never a sentence half in one language.
// No DOM here: i18n.js uses it for the screen, the tools and tests use it in Node.
export const RACES = [
  'Beast-Warrior',
  'Winged Beast',
  'Sea Serpent',
  'Spellcaster',
  'Warrior',
  'Fairy',
  'Fiend',
  'Zombie',
  'Machine',
  'Aqua',
  'Pyro',
  'Rock',
  'Plant',
  'Insect',
  'Thunder',
  'Dragon',
  'Beast',
  'Dinosaur',
  'Fish',
  'Reptile'
];
export const ATTRIBUTES = ['EARTH', 'WATER', 'FIRE', 'WIND', 'LIGHT', 'DARK'];
const RACE_RX = new RegExp(`\\b(${RACES.join('|')})\\b`, 'g'),
  ATTR_RX = new RegExp(`\\b(${ATTRIBUTES.join('|')})\\b`, 'g');
// Stands in for a quoted name while a line is cut (a character no card text holds).
const NAME = '';
// A clause ends at ":", ";" or "." followed by a space (or the line's end), or at ", then " / ", and if you do, ".
// A timing's lead-in is a list ("Once per turn, when …, if …:"): each item is a clause of its own, cut before the word
// that opens the next one, so the items mix freely in every language.
const CUT = /(?:[:;](?=\s|$)|(?<!\b(?:max|min))\.(?=\s|$)|, then(?= )|, and if you do,(?= ))\s*/g; // "(max. 3)" is no sentence end
const FULLWIDTH_ZERO = 0xff10; // "０", the first full-width digit
const LEAD_CUT = /, (?=(?:when|if|during|while|after|at the|before|once|each time)\b)/;

// The clauses of one line: [{key, values:{n,q,r,a}, text, end}] (end: the clause closes a sentence).
export function clauses(line) {
  const names = [];
  const masked = String(line)
    .replace(/[’‘]/g, "'")
    .replace(/"([^"\n]+)"/g, (_, name) => {
      names.push(name);
      return NAME;
    });
  const out = [];
  let start = 0,
    cut;
  CUT.lastIndex = 0;
  // Adds one clause: numbers, quoted names, Types and Attributes become {n1}, "{q1}", {r1}, {a1} in its key, and
  // their text goes to `values` in order. end: the clause closes a sentence.
  const push = (raw, sep) => {
    const text = raw.trim();
    if (!text) return;
    const values = { n: [], q: [], r: [], a: [] };
    let key = text.replace(/\d+/g, digits => {
      values.n.push(digits);
      return `{n${values.n.length}}`;
    });
    key = key.replace(//g, () => {
      values.q.push(names.shift() ?? '');
      return `"{q${values.q.length}}"`;
    });
    key = key.replace(RACE_RX, race => {
      values.r.push(race);
      return `{r${values.r.length}}`;
    });
    key = key.replace(ATTR_RX, attribute => {
      values.a.push(attribute);
      return `{a${values.a.length}}`;
    });
    out.push({ key: key.replace(/\s+/g, ' '), values, end: sep === '.' || sep === '' });
  };
  while ((cut = CUT.exec(masked))) {
    const raw = masked.slice(start, cut.index + cut[0].length),
      sep = cut[0].trim();
    start = cut.index + cut[0].length;
    if (sep !== ':') {
      push(raw, sep);
      continue;
    }
    const items = raw.split(LEAD_CUT);
    items.forEach((item, i) => push(i < items.length - 1 ? item + ',' : item, i < items.length - 1 ? ',' : ':'));
  }
  push(masked.slice(start), '');
  // The original text of each clause (names back in), for a sentence that stays English.
  for (const clause of out) {
    let nameIndex = 0;
    clause.text = clause.key.replace(/"\{q\d+\}"|\{([nra])(\d+)\}/g, (_, kind, number) =>
      kind ? clause.values[kind][number - 1] : `"${clause.values.q[nameIndex++]}"`
    );
  }
  return out;
}

// table: {units:{key:translation}, types:{Warrior:…}, attributes:{LIGHT:…}, join:' ' or '', digits:'fullwidth' or absent}.
// name(english) translates a quoted card or archetype name (undefined: keep it). miss(key) hears about a missing clause.
export function translateLine(line, table, name = () => undefined, miss = () => {}) {
  const units = table?.units;
  if (!units) return undefined;
  const join = table.join ?? ' ',
    parts = [];
  let sentence = [],
    ok = true,
    any = false;
  // Ends a sentence: translated when every clause of it was, else its English text.
  const flush = () => {
    if (!sentence.length) return;
    parts.push(ok ? sentence.map(part => part.local).join(join) : sentence.map(part => part.text).join(' '));
    any ||= ok;
    sentence = [];
    ok = true;
  };
  for (const clause of clauses(line)) {
    let local = units[clause.key];
    // A lead-in ending "," ("if you control 3 face-up "X", during your next Draw Phase: …") reads like the same clause ending
    // ":", which the table has more often: its translation with the closing ":" made a "," (Discord 2026-12-05, Teq: a
    // German randomized Batteryman Micro-Cell stayed English).
    if (local === undefined && clause.key.endsWith(',')) {
      const colon = units[clause.key.slice(0, -1) + ':'];
      if (colon !== undefined) local = colon.replace(/:$/, ',').replace(/：$/, '，');
    }
    if (local === undefined) {
      ok = false;
      miss(clause.key);
    }
    sentence.push({ text: clause.text, local: local === undefined ? '' : fill(local, clause.values, table, name) });
    if (clause.end) flush();
  }
  flush();
  if (!any) return undefined;
  // English left between translated sentences keeps a space; Japanese and Chinese join without one.
  return parts.reduce(
    (joined, part) =>
      !joined ? part : joined + (join || /[A-Za-z0-9"]$/.test(joined) || /^[A-Za-z"]/.test(part) ? ' ' : '') + part,
    ''
  );
}
// Puts a clause's values back into its translation: numbers (full-width in Japanese), names, Types, Attributes.
function fill(local, values, table, name) {
  return local.replace(/\{([nqra])(\d+)\}/g, (_, kind, number) => {
    const value = values[kind][number - 1];
    if (value === undefined) return '';
    if (kind === 'n')
      return table.digits === 'fullwidth'
        ? value.replace(/\d/g, digit => String.fromCharCode(FULLWIDTH_ZERO + +digit))
        : value; // Japanese prints "１０００"
    if (kind === 'q') return name(value) ?? value;
    return (kind === 'r' ? table.types : table.attributes)?.[value] ?? value;
  });
}
// A whole text (several lines). Undefined when not one sentence could be translated.
export function translateText(text, table, name, miss) {
  const lines = String(text ?? '').split('\n');
  let any = false;
  const out = lines.map(lineText => {
    if (!/[A-Za-z]/.test(lineText)) return lineText;
    const translated = translateLine(lineText, table, name, miss);
    if (translated !== undefined) {
      any = true;
      return translated;
    }
    return lineText;
  });
  return any ? out.join('\n') : undefined;
}
// The placeholders a key carries, sorted ("{n1} {q1}"), to check a translation keeps every one of them.
export const placeholders = text => (String(text).match(/\{[nqra]\d+\}/g) || []).sort().join(' ');
