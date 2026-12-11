// The card randomizer pages (randomizer.json, the game's mod_randomizer.py; user 2026-12-09: "a whole randomizer section
// that allows players to modify every aspect of the existing randomizer"). Every setting, its label, help, bounds and the
// game's value come from game.randomizer (tools/export_mod_maker_data.py catalogue()), so the pages follow the game.
// An empty box keeps the game's value, shown greyed in it. The Maker cannot run the randomizer (it is the game's Python):
// "Test in game" restarts the game with the mod, where a Random Pack shows the cards.
// File written: the mod's randomizer.json, {"<section>": {"<setting key>": value}} with sections appearance, shapes,
// effects, blocks, names and dealer. The section and key names come from the game's catalogue and are read back by
// mod_randomizer.py, so they must stay as the game defines them; this file never invents one. A setting left empty is
// removed (and an emptied section too), so the game's value applies. Imported by schemas.js (RANDOMIZER_PAGES).
import { el } from './form.js';
import { icon } from './icons.js';
import { game } from './schemas.js';

// Marks the project changed (schemas.js hands in its function).
let changed = () => {};
// Called once by schemas.js.
export function setRandomizerChange(fn) {
  changed = fn;
}
// The game's exported data (cards, blocks, randomizer catalogue...) as loaded by schemas.js; {} before it is ready.
const gameData = () => game || {};
// The randomizer catalogue: sections, knobs (every setting: section, key, kind, default, bounds, label, help), blocks
// ({key: [category, how many real cards use it, rolled?]}), slots, pieces and durations (display names).
const R = () => gameData().randomizer || { sections: [], knobs: [], blocks: {}, slots: {}, pieces: {}, durations: {} };
// One setting of the catalogue by section and key.
const knob = (section, key) => R().knobs.find(k => k.section === section && k.key === key);

// Drops o[key] when it is an empty object (so the exported file carries no empty sections).
const prune = (o, key) => {
  if (o[key] && typeof o[key] === 'object' && !Array.isArray(o[key]) && !Object.keys(o[key]).length) delete o[key];
};
// Writes (or, with undefined, removes) o[section][key] and marks the project changed.
function put(o, section, key, value) {
  if (value === undefined) {
    if (o[section]) {
      delete o[section][key];
      prune(o, section);
    }
  } else (o[section] ??= {})[key] = value;
  changed();
}
// Reads o[section][key].
const get = (o, section, key) => o[section]?.[key];
// A number box: empty = the game's value (placeholder).
function numberBox(value, placeholder, { min, max, step, label }, set) {
  const i = el('input', {
    type: 'number',
    step: step ?? 'any',
    min,
    max,
    placeholder: placeholder === undefined || placeholder === null ? '' : String(placeholder),
    value: value ?? '',
    'aria-label': label
  });
  i.onchange = () => set(i.value === '' ? undefined : Number(i.value));
  return i;
}
// Display names for the keys the catalogue uses (block kinds, card kinds, rarities, lost-toss penalties...).
const NICE = {
  conds: 'Conditions',
  costs: 'Costs',
  acts: 'Actions',
  limits: 'Restrictions',
  others: 'Coin / dice / upkeep',
  monster: 'Monsters',
  spell: 'Spells',
  trap: 'Traps',
  normal: 'Normal',
  effect: 'Effect',
  fusion: 'Fusion',
  ritual: 'Ritual',
  spirit: 'Spirit',
  toon: 'Toon',
  union: 'Union',
  always_on: 'Always-on',
  timing: 'Has a timing',
  state: 'Has a condition',
  aura_state: 'Always-on with a condition',
  cost: 'Has a cost',
  m_fusion: 'Fusion Monsters',
  m_ritual: 'Ritual Monsters',
  s_ritual: 'Ritual Spells',
  none: 'Nothing',
  damage: 'Damage to you',
  skip_turn: 'Skip your next turn',
  mill_opp_gy: 'Send cards from your Deck',
  coin_tails: 'Lost coin toss',
  call_tails: 'Wrong call',
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  'very rare': 'Very rare'
};
// Display name of a key: NICE, then the game's slot/duration names, then the key itself.
const nice = k => NICE[k] || R().slots?.[k] || R().durations?.[k] || k;

// {key: number} with one box per known key; a box left empty falls back to the game's number (defaults).
function keyedBoxes(o, k, keys, defaults, opts = {}) {
  const now = get(o, k.section, k.key) || {};
  return el(
    'div',
    { class: 'form' },
    ...keys.map(key =>
      el(
        'div',
        { class: 'field' },
        el('label', { text: nice(key) }),
        numberBox(now[key], defaults?.[key], { ...opts, label: `${k.label}: ${nice(key)}` }, v => {
          const next = { ...(get(o, k.section, k.key) || {}) };
          if (v === undefined) delete next[key];
          else next[key] = v;
          put(o, k.section, k.key, Object.keys(next).length ? next : undefined);
        })
      )
    )
  );
}
// {group: {key: number}} (Levels per frame, layout per card frame).
function nestedBoxes(o, k, groups, keys, defaults, opts = {}) {
  return el(
    'div',
    {},
    ...groups.map(g =>
      el(
        'div',
        { class: 'tuning-group' },
        el('h4', { class: 'section', text: nice(g) }),
        el(
          'div',
          { class: 'form' },
          ...keys(g).map(key =>
            el(
              'div',
              { class: 'field' },
              el('label', { text: opts.keyLabel ? opts.keyLabel(key) : nice(key) }),
              numberBox(
                get(o, k.section, k.key)?.[g]?.[key],
                defaults?.[g]?.[key],
                { ...opts, label: `${k.label}: ${nice(g)} ${key}` },
                v => {
                  const all = { ...(get(o, k.section, k.key) || {}) },
                    row = { ...(all[g] || {}) };
                  if (v === undefined) delete row[key];
                  else row[key] = v;
                  if (Object.keys(row).length) all[g] = row;
                  else delete all[g];
                  put(o, k.section, k.key, Object.keys(all).length ? all : undefined);
                }
              )
            )
          )
        )
      )
    )
  );
}
// A fixed-length list of numbers (one box per label); stays unset while equal to the game's list.
function listBoxes(o, k, labels, defaults, opts, value, set) {
  return el(
    'div',
    { class: 'form' },
    ...labels.map((l, i) =>
      el(
        'div',
        { class: 'field' },
        el('label', { text: l }),
        numberBox(value?.[i], defaults?.[i], { ...opts, label: `${k.label}: ${l}` }, v => {
          const next = [...(value || defaults)];
          next[i] = v === undefined ? defaults[i] : v;
          set(next.every((x, j) => x === defaults[j]) ? undefined : next);
        })
      )
    )
  );
}
// The three effect strengths, in the order the game stores them (index 0, 1, 2).
const STRENGTH = ['Ordinary effect', 'Strong effect', 'Very strong effect'];

// The input(s) for one catalogue setting, chosen by its kind. Several kinds share the keyed-number layout; their
// bounds are the game's (shares 0-1, decay up to 0.95, caps whole numbers up to 5).
function control(o, k) {
  const d = k.default,
    set = v => put(o, k.section, k.key, v);
  switch (k.kind) {
    case 'number':
    case 'int':
      return numberBox(
        get(o, k.section, k.key),
        d,
        { min: k.min, max: k.max, step: k.kind === 'int' ? 1 : 'any', label: k.label },
        set
      );
    case 'bool': {
      const s = el(
        'select',
        { 'aria-label': k.label },
        el('option', { value: '', text: `The game's (${d ? 'on' : 'off'})` }),
        el('option', { value: 'true', text: 'On' }),
        el('option', { value: 'false', text: 'Off' })
      );
      const v = get(o, k.section, k.key);
      s.value = v === undefined ? '' : String(v);
      s.onchange = () => set(s.value === '' ? undefined : s.value === 'true');
      return s;
    }
    case 'weights':
    case 'shares':
    case 'decay':
    case 'caps':
    case 'tiers':
    case 'factors':
    case 'types':
    case 'attributes':
    case 'durations':
      return keyedBoxes(o, k, k.keys, d, {
        min: 0,
        max: k.kind === 'shares' ? 1 : k.kind === 'decay' ? 0.95 : k.kind === 'caps' ? 5 : undefined,
        step: k.kind === 'caps' ? 1 : 'any'
      });
    case 'levels':
      return nestedBoxes(o, k, Object.keys(d), () => Array.from({ length: 12 }, (_, i) => i + 1), d, {
        min: 0,
        keyLabel: l => `Level ${l}`
      });
    case 'structure':
      return nestedBoxes(o, k, Object.keys(d), () => k.keys, d, { min: 0, max: 1 });
    case 'triples':
      return nestedBoxes(o, k, k.keys, () => [0, 1, 2], d, { min: 0, max: 0.95, keyLabel: i => STRENGTH[i] });
    case 'triple':
      return listBoxes(o, k, STRENGTH, d, { min: k.min, max: k.max }, get(o, k.section, k.key), set);
    // Penalty weights for a lost coin toss and a wrong call, plus the list of damage amounts one of which is picked.
    case 'coin': {
      const now = get(o, k.section, k.key) || {};
      const tails = key =>
        el(
          'div',
          { class: 'tuning-group' },
          el('h4', { class: 'section', text: nice(key) }),
          el(
            'div',
            { class: 'form' },
            ...Object.keys(d[key]).map(t =>
              el(
                'div',
                { class: 'field' },
                el('label', { text: nice(t) }),
                numberBox(now[key]?.[t], d[key][t], { min: 0, label: `${nice(key)}: ${nice(t)}` }, v => {
                  const all = { ...(get(o, k.section, k.key) || {}) },
                    row = { ...(all[key] || {}) };
                  if (v === undefined) delete row[t];
                  else row[t] = v;
                  if (Object.keys(row).length) all[key] = row;
                  else delete all[key];
                  set(Object.keys(all).length ? all : undefined);
                })
              )
            )
          )
        );
      const amounts = el('input', {
        type: 'text',
        placeholder: d.amounts.join(', '),
        value: (now.amounts || []).join(', '),
        'aria-label': 'Damage a lost toss deals'
      });
      amounts.onchange = () => {
        const all = { ...(get(o, k.section, k.key) || {}) },
          list = amounts.value
            .split(',')
            .map(s => Number(s.trim()))
            .filter(n => n > 0);
        if (list.length) all.amounts = list;
        else delete all.amounts;
        set(Object.keys(all).length ? all : undefined);
      };
      return el(
        'div',
        {},
        tails('coin_tails'),
        tails('call_tails'),
        el('div', { class: 'field' }, el('label', { text: 'Damage a lost toss deals (one is picked)' }), amounts)
      );
    }
    // Card names or ids, stored as a list: "Name (id)" (from the datalist) and plain ids become numbers, other text stays.
    case 'cards': {
      const i = el('input', {
        type: 'text',
        list: 'dl-cards',
        placeholder: 'Card names or IDs, separated by commas',
        value: (get(o, k.section, k.key) || []).join(', '),
        'aria-label': k.label
      });
      i.onchange = () => {
        const parts = i.value
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
          .map(p => {
            const m = /\((\d+)\)\s*$/.exec(p);
            return m ? Number(m[1]) : /^\d+$/.test(p) ? Number(p) : p;
          });
        set(parts.length ? parts : undefined);
      };
      return i;
    }
    case 'blocks':
      return blocksField(o, k);
    case 'texts':
      return textsField(o, k);
  }
  return el('span', { class: 'muted', text: '(this setting needs a newer Mod Maker)' });
}

// A labelled field for one setting; wide for the multi-box kinds.
function knobField(o, k) {
  const wide = !['number', 'int', 'bool'].includes(k.kind);
  const f = el(
    'div',
    { class: 'field' + (wide ? ' wide' : '') },
    el('label', { text: k.label }),
    control(o, k),
    k.help ? el('small', { class: 'hint', text: k.help }) : null
  );
  return f;
}

// The blocks: on/off and how often, searchable (1,000+ blocks).
// Search, kind filter, "only changed" and page of the block list; kept across redraws.
const blockState = { q: '', cat: '', changed: false, page: 0 };
// Every randomizer block with its kind, how many real cards use it (dealt), whether rolled cards use it, and its label
// and text from the game's block list.
function blockRows() {
  const g = gameData(),
    text = new Map();
  for (const [cat, rows] of Object.entries(g.blocks || {}))
    for (const b of rows) text.set(b.key, { cat, label: b.label || '', text: b.text || '' });
  return Object.entries(R().blocks).map(([key, [cat, dealt, rolled]]) => ({
    key,
    cat,
    dealt,
    rolled,
    ...(text.get(key) || { label: '', text: '' })
  }));
}
// The block table: a tick (on/off) and a multiplier per block, 40 per page. The saved value is {block key: factor}: 0 =
// off, other numbers multiply how often it is used; 1 (the game's value) and missing are not stored.
function blocksField(o, k) {
  const box = el('div', { class: 'randomizer-blocks' }),
    all = blockRows();
  // The saved factors, and a setter that drops 1 (the game's value) and removes the setting once none is left.
  const factors = () => get(o, k.section, k.key) || {};
  const setFactor = (key, v) => {
    const next = { ...factors() };
    if (v === undefined || v === 1) delete next[key];
    else next[key] = v;
    put(o, k.section, k.key, Object.keys(next).length ? next : undefined);
  };
  const search = el('input', {
    type: 'search',
    placeholder: 'Find a block (name or text)…',
    value: blockState.q,
    'aria-label': 'Find a block'
  });
  const cat = el(
    'select',
    { 'aria-label': 'Kind of block' },
    el('option', { value: '', text: 'Every kind' }),
    ...Object.entries(R().pieces).map(([c, l]) => el('option', { value: c, text: l }))
  );
  cat.value = blockState.cat;
  const only = el('input', { type: 'checkbox' });
  only.checked = blockState.changed;
  const list = el('div', { class: 'list' });
  const draw = () => {
    const q = blockState.q.toLowerCase(),
      f = factors();
    const rows = all
      .filter(
        b =>
          (!blockState.cat || b.cat === blockState.cat) &&
          (!blockState.changed || b.key in f) &&
          (!q || (b.key + ' ' + b.label + ' ' + b.text).toLowerCase().includes(q))
      )
      .sort((a, b) => (b.key in f) - (a.key in f) || b.dealt - a.dealt || a.key.localeCompare(b.key));
    const per = 40,
      pages = Math.max(1, Math.ceil(rows.length / per));
    blockState.page = Math.min(blockState.page, pages - 1);
    list.replaceChildren(
      ...rows.slice(blockState.page * per, (blockState.page + 1) * per).map(b => {
        const v = f[b.key],
          on = el('input', { type: 'checkbox', 'aria-label': `${b.key} on` });
        on.checked = v !== 0;
        const mult = numberBox(v === 0 ? undefined : v, 1, { min: 0, max: 100, label: `${b.key}: how often` }, x => {
          setFactor(b.key, x);
          draw();
        });
        mult.disabled = v === 0;
        on.onchange = () => {
          setFactor(b.key, on.checked ? undefined : 0);
          draw();
        };
        const where = [b.dealt ? `${b.dealt} in real cards` : '', b.rolled ? 'rolled' : ''].filter(Boolean).join(' · ');
        return el(
          'div',
          { class: 'row block-row' + (b.key in f ? ' changed' : '') },
          on,
          el(
            'div',
            { class: 'block-name' },
            el('strong', { text: b.label || b.key }),
            el('small', {
              class: 'hint',
              text: `${b.label ? b.key + ' · ' : ''}${R().pieces[b.cat] || b.cat}${where ? ' · ' + where : ''}`
            }),
            b.text ? el('div', { class: 'muted', text: b.text }) : null
          ),
          el('label', { class: 'block-mult' }, el('span', { text: '× ' }), mult)
        );
      })
    );
    pager.replaceChildren(
      el(
        'button',
        {
          type: 'button',
          disabled: blockState.page === 0,
          onclick: () => {
            blockState.page--;
            draw();
          }
        },
        icon('up')
      ),
      el('span', { text: `${rows.length} blocks · page ${blockState.page + 1} of ${pages}` }),
      el(
        'button',
        {
          type: 'button',
          disabled: blockState.page >= pages - 1,
          onclick: () => {
            blockState.page++;
            draw();
          }
        },
        icon('down')
      )
    );
  };
  const pager = el('div', { class: 'row' });
  search.oninput = () => {
    blockState.q = search.value;
    blockState.page = 0;
    draw();
  };
  cat.onchange = () => {
    blockState.cat = cat.value;
    blockState.page = 0;
    draw();
  };
  only.onchange = () => {
    blockState.changed = only.checked;
    blockState.page = 0;
    draw();
  };
  box.append(
    el(
      'div',
      { class: 'row wrap' },
      search,
      cat,
      el('label', { class: 'field-inline' }, only, el('span', { text: 'Only changed ones' }))
    ),
    list,
    pager
  );
  draw();
  return box;
}

// New wording for blocks: {block key: text}, replacing the text shown on the card for that block (the key's own
// default is shown as a placeholder).
function textsField(o, k) {
  const box = el('div', {}),
    rows = blockRows().filter(b => b.text),
    byKey = new Map(rows.map(b => [b.key, b]));
  const draw = () => {
    const now = get(o, k.section, k.key) || {};
    const items = Object.entries(now).map(([key, text]) => {
      const t = el('textarea', { rows: 2, placeholder: byKey.get(key)?.text || '' });
      t.value = text;
      t.onchange = () => {
        const next = { ...(get(o, k.section, k.key) || {}) };
        if (t.value.trim()) next[key] = t.value;
        else delete next[key];
        put(o, k.section, k.key, Object.keys(next).length ? next : undefined);
        draw();
      };
      return el(
        'div',
        { class: 'field wide' },
        el('label', { text: `${byKey.get(key)?.label || key} (${key})` }),
        t,
        el('small', { class: 'hint', text: `The game: ${byKey.get(key)?.text || '?'}` })
      );
    });
    const pick = el('input', {
      type: 'text',
      list: 'dl-random-blocks',
      placeholder: '+ Reword a block (its key)…',
      'aria-label': 'Reword a block'
    });
    pick.onchange = () => {
      const key = pick.value.trim();
      if (!byKey.has(key)) return;
      const next = { ...(get(o, k.section, k.key) || {}) };
      next[key] ??= byKey.get(key).text;
      put(o, k.section, k.key, next);
      draw();
    };
    box.replaceChildren(
      ...items,
      pick,
      el(
        'datalist',
        { id: 'dl-random-blocks' },
        ...rows.map(b => el('option', { value: b.key, label: b.text.slice(0, 80) }))
      )
    );
  };
  draw();
  return box;
}

// One page per randomizer section. "groups" splits a long section into titled parts by setting key.
const PAGES = [
  {
    section: 'appearance',
    id: 'random-often',
    title: 'How often',
    icon: 'odds',
    intro:
      'Randomized cards come in Random Packs (in shops, from Absolute Random, in Tag and Draft rooms) and fill Copycat\'s Randomizer runs. The Maker cannot make random cards itself: use "Test in game" (Test & export) and open a Random Pack to see what your settings make.'
  },
  {
    section: 'shapes',
    id: 'random-shapes',
    title: 'Card shapes',
    icon: 'card',
    intro:
      'What kinds of cards come out. Weights only count against each other: doubling one makes it twice as likely as before against the rest.'
  },
  {
    section: 'effects',
    id: 'random-effects',
    title: 'Effects',
    icon: 'event',
    intro:
      "How many pieces effects get and how strong they are. Most settings shape rolled cards: with the real-card dealer on (Real-card dealer page), most cards copy real cards' layouts instead.",
    groups: [
      ['How many pieces', ['count_decay', 'max_pieces', 'effect_chance', 'structure']],
      [
        'How strong',
        [
          'power_decay',
          'power_mult',
          'crazy',
          'stat_jitter',
          'tilt',
          'tilt_per_condition',
          'unique_tier',
          'tiers',
          'families',
          'genre_cap',
          'win_min_conditions',
          'equip_only'
        ]
      ],
      ['Durations, coins and dice', ['durations', 'coin']]
    ]
  },
  {
    section: 'blocks',
    id: 'random-blocks',
    title: 'Effect blocks',
    icon: 'blocks',
    intro: 'Every block the randomizer builds effects from. Dice are the blocks dice_mult and dice_branch.'
  },
  {
    section: 'names',
    id: 'random-names',
    title: 'Names & art',
    icon: 'image',
    intro: 'Each randomized card takes its name from one card and its picture from another.'
  },
  {
    section: 'dealer',
    id: 'random-dealer',
    title: 'Real-card dealer',
    icon: 'pack',
    intro:
      'The game deals most randomized cards from the real cards: their layouts, Levels, ATK/DEF and effect pieces, shuffled. These settings mix in rolled cards and twists.'
  }
];
// Builds the schema page (see schemas.js) for a section; its settings come from the catalogue, not from this file.
function page(p) {
  return {
    id: p.id,
    title: p.title,
    icon: p.icon,
    file: 'randomizer.json',
    fields: [
      {
        key: '_' + p.section,
        type: 'custom',
        render: o => {
          const knobs = R().knobs.filter(k => k.section === p.section);
          if (!knobs.length)
            return el('p', {
              class: 'muted wide',
              text: "This Maker's game data has no randomizer settings yet (re-export it from the game)."
            });
          const head = el('p', { class: 'hint wide', text: p.intro });
          if (!p.groups) return el('div', { class: 'form wide' }, head, ...knobs.map(k => knobField(o, k)));
          return el(
            'div',
            { class: 'wide' },
            head,
            ...p.groups.map(([title, keys]) =>
              el(
                'div',
                { class: 'tuning-group' },
                el('h4', { class: 'section', text: title }),
                el(
                  'div',
                  { class: 'form' },
                  ...keys
                    .map(key => knobs.find(k => k.key === key))
                    .filter(Boolean)
                    .map(k => knobField(o, k))
                )
              )
            )
          );
        }
      }
    ]
  };
}
export const RANDOMIZER_PAGES = PAGES.map(page);
