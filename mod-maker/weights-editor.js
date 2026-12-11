// The "New weights" page (user, 2026-12-07): everything that weighs the shop by the player's Deck and character, editable
// freely for relics and cards. The game side is mod_weights.py (weights.json); game-data.json "weights" holds the game's
// own values, shown as the starting point.
//   card_categories  card features (Types, Attributes, Levels, effects, archetypes, archetype relic lists, new ones)
//   relic_themes     which categories each relic follows, and how the Deck's count turns into a chance
//   loadout_relics, named_cards, relic_rarity, relic_groups, card_weights, tuning, rules (character / loadout / card)
// The editors here (weightsSections, listed on the weights pages in schemas.js) write only the differences from the
// game's values into the mod's weights.json, under the top-level keys above plus "relics" ({key: {weight, deck}});
// empty parts are pruned so a setting left alone keeps the game's value. Those key names are what mod_weights.py reads,
// so they must not change. The game's own values come from game.weights (exported from the game's data).
import { project } from './store.js';
import { el } from './form.js';
import { icon } from './icons.js';
import { cardPicker, allCards } from './card-picker.js';
import { game, diffGroup } from './schemas.js';
import { relicList, relicName, relicSelect, relicChips, duelists } from './pickers.js';

// Marks the project changed (schemas.js hands in its function).
let changed = () => {};
// Called once by schemas.js.
export function setWeightsChange(fn) {
  changed = fn;
}
// The game's own weighting data (categories, relic themes, ...), or an empty set before the data has loaded.
const W = () =>
  game.weights || {
    categories: {},
    relicThemes: {},
    loadoutRelics: {},
    namedCards: {},
    rarity: {},
    groups: {},
    tuning: []
  };
// Deep equality by JSON text (enough for plain data).
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Deletes o[key] when it is an empty object.
const prune = (o, key) => {
  if (o[key] && typeof o[key] === 'object' && !Object.keys(o[key]).length) delete o[key];
};

// How the Deck's cards count for a category: [stored kind, label]. broad/common = share of the Deck, narrow = card
// count (2 cards half, 5 full), set = archetype list.
export const KINDS = [
  ['broad', 'Share of the Deck (Types, Attributes)'],
  ['common', 'Share of the Deck, weaker (Levels, walls)'],
  ['narrow', 'Card count (2 cards half, 5 full)'],
  ['set', 'Archetype list (majority of monsters)']
];
// Label of a kind.
const kindName = k => KINDS.find(x => x[0] === k)?.[1] || k;
// [group key, tab label] of the category tabs; "new" holds the categories this mod adds.
const GROUPS = [
  ['type', 'Types'],
  ['attribute', 'Attributes'],
  ['feature', 'Levels and effects'],
  ['archetype', 'Archetypes'],
  ['relic', 'Archetype relic lists'],
  ['new', 'New in this mod']
];

// ---- Categories ---------------------------------------------------------------------------------------------------------
// The game's categories plus this mod's new ones (card_categories entries the game does not have), keyed by tag.
function categories(o) {
  const out = { ...W().categories };
  for (const [tag, spec] of Object.entries(o.card_categories || {}))
    if (!out[tag])
      out[tag] = {
        name: spec.name || tag,
        group: 'new',
        kind: spec.kind || 'narrow',
        ceiling: null,
        boostCards: true,
        cards: []
      };
  return out;
}
// [tag, label] pairs for a category picker, sorted by label.
export const categoryOptions = o =>
  Object.entries(categories(o || {}))
    .map(([tag, c]) => [
      tag,
      `${o?.card_categories?.[tag]?.name || c.name} · ${GROUPS.find(g => g[0] === c.group)?.[1] || ''}`
    ])
    .sort((a, b) => a[1].localeCompare(b[1]));
// Display name of a category (the mod's rename first).
const catName = (o, tag) => o.card_categories?.[tag]?.name || categories(o)[tag]?.name || tag;

// ---- Relic themes -------------------------------------------------------------------------------------------------------
// The game's themes of a relic: [{categories: [tags], kind}].
const gameThemes = key => W().relicThemes[key] || [];
// The relic's themes in force: the mod's list (relic_themes.<key>) or the game's.
const themes = (o, key) => o.relic_themes?.[key] ?? gameThemes(key);
// Stores a relic's theme list, or removes the entry when it equals the game's.
function setThemes(o, key, list) {
  if (same(list, gameThemes(key))) {
    if (o.relic_themes) {
      delete o.relic_themes[key];
      prune(o, 'relic_themes');
    }
  } else (o.relic_themes ??= {})[key] = list;
  changed();
}
// The relics that follow category `tag`, with the kind each uses.
const followers = (o, tag) =>
  relicList().flatMap(r => {
    const t = themes(o, r.key).find(t => t.categories.includes(tag));
    return t ? [{ key: r.key, kind: t.kind }] : [];
  });
// A theme list without category `tag` (themes left with no category are dropped).
const without = (list, tag) =>
  list.map(t => ({ ...t, categories: t.categories.filter(c => c !== tag) })).filter(t => t.categories.length);

// "Relics that follow it" for one category.
function followersField(o, tag, defaultKind, redraw) {
  const list = followers(o, tag);
  // A select of how the Deck counts (KINDS).
  const kindSelect = (value, onchange) => {
    const s = el(
      'select',
      { 'aria-label': 'How the Deck counts' },
      ...KINDS.map(([v, t]) => el('option', { value: v, text: t }))
    );
    s.value = value;
    s.onchange = () => onchange(s.value);
    return s;
  };
  const rows = list.map(({ key, kind }) =>
    el(
      'div',
      { class: 'theme-row' },
      el('span', { class: 'chip' }, el('span', { text: relicName(key) })),
      kindSelect(kind, k => {
        setThemes(o, key, [...without(themes(o, key), tag), { categories: [tag], kind: k }]);
        redraw();
      }),
      el(
        'button',
        {
          type: 'button',
          class: 'icon-button',
          title: `${relicName(key)} stops following it`,
          onclick: () => {
            setThemes(o, key, without(themes(o, key), tag));
            redraw();
          }
        },
        icon('close')
      )
    )
  );
  return el(
    'div',
    { class: 'field wide' },
    el('label', { text: 'Relics that follow it' }),
    el('small', {
      class: 'hint',
      text: 'A relic that follows a category is offered more often the more of its cards the Deck holds (and less when the Deck has none).'
    }),
    ...rows,
    list.length ? null : el('p', { class: 'muted', text: 'No relic follows it.' }),
    relicSelect(
      key => {
        setThemes(o, key, [...themes(o, key), { categories: [tag], kind: defaultKind }]);
        redraw();
      },
      { exclude: list.map(x => x.key), label: 'A relic follows it…' }
    )
  );
}

// The opened body of a category: name, how the Deck counts, card list and relics that follow it. Edits go into
// card_categories.<tag> as {name, kind, ceiling, add, remove, cards, filter}; for a game category "add"/"remove"
// are changes to its members, for a new one "cards" is the whole list.
function categoryBody(o, tag, redraw) {
  const base = categories(o)[tag],
    isNew = base.group === 'new',
    ensure = () => ((o.card_categories ??= {})[tag] ??= {}),
    spec = o.card_categories?.[tag] || {};
  // tidy drops an emptied category entry; set writes one field (an empty value removes it).
  const tidy = () => {
    if (o.card_categories?.[tag] && !Object.keys(o.card_categories[tag]).length) {
      delete o.card_categories[tag];
      prune(o, 'card_categories');
    }
    changed();
  };
  const set = (k, v) => {
    if (v === undefined || v === '' || v === null) delete ensure()[k];
    else ensure()[k] = v;
    tidy();
  };
  const name = el('input', { type: 'text', placeholder: base.name, value: spec.name || '' });
  name.onchange = () => {
    set('name', name.value.trim() || undefined);
    redraw(false);
  };
  const parts = [el('div', { class: 'field' }, el('label', { text: 'Name' }), name)];
  if (base.group !== 'relic') {
    const kind = el(
      'select',
      {},
      el('option', { value: '', text: `Game's: ${kindName(base.kind)}` }),
      ...KINDS.slice(0, 3).map(([v, t]) => el('option', { value: v, text: t }))
    );
    kind.value = spec.kind || '';
    kind.onchange = () => set('kind', kind.value || undefined);
    const ceiling = el('input', {
      type: 'number',
      min: '1',
      step: '0.5',
      placeholder: base.ceiling != null ? String(base.ceiling) : 'from how common it is',
      value: spec.ceiling ?? ''
    });
    ceiling.onchange = () => set('ceiling', ceiling.value === '' ? undefined : Number(ceiling.value));
    const boost = el('input', { type: 'checkbox' });
    boost.checked = spec.boost_cards ?? base.boostCards;
    boost.onchange = () => set('boost_cards', boost.checked === base.boostCards ? undefined : boost.checked);
    parts.push(
      el('div', { class: 'field' }, el('label', { text: 'For shop cards, the Deck counts' }), kind),
      el('div', { class: 'field' }, el('label', { text: 'Most a shop card of it gains (×)' }), ceiling),
      el(
        'div',
        { class: 'field field-inline' },
        boost,
        el('label', { text: 'Shop cards of it gain weight from a Deck full of it' })
      )
    );
  }
  // Cards: a diff on the game's members, or an exact list for a new category.
  const group = isNew
    ? {
        label: 'In this category',
        short: '',
        ids: () => o.card_categories?.[tag]?.cards || [],
        add: id => {
          ensure().cards = [...(o.card_categories[tag].cards || []), id];
          tidy();
        },
        remove: id => {
          const l = (o.card_categories[tag].cards || []).filter(x => x !== id);
          if (l.length) o.card_categories[tag].cards = l;
          else delete o.card_categories[tag].cards;
          tidy();
        }
      }
    : diffGroup(
        'In this category',
        '',
        base.cards,
        () => ({ plus: o.card_categories?.[tag]?.add, minus: o.card_categories?.[tag]?.remove }),
        d => {
          const s = ensure();
          if (d.plus.length) s.add = d.plus;
          else delete s.add;
          if (d.minus.length) s.remove = d.minus;
          else delete s.remove;
          tidy();
        }
      );
  const cardsField = el(
    'div',
    { class: 'field wide' },
    el('label', { text: 'Cards' }),
    el('small', {
      class: 'hint',
      text: isNew
        ? 'A new category holds the cards you pick (or every card the filter below finds).'
        : "The game's cards are already in: tap one to take it out, add others from All cards."
    }),
    cardPicker({ groups: [group], onChange: () => {}, empty: 'No cards yet.' })
  );
  parts.push(cardsField);
  if (isNew || spec.filter) parts.push(filterField(o, tag, ensure, tidy));
  parts.push(
    followersField(o, tag, base.kind === 'set' ? 'set' : spec.kind || base.kind || 'narrow', () => redraw(true))
  );
  const reset = el(
    'button',
    {
      type: 'button',
      onclick: () => {
        if (o.card_categories) {
          delete o.card_categories[tag];
          prune(o, 'card_categories');
        }
        for (const r of relicList())
          if (
            o.relic_themes?.[r.key] &&
            themes(o, r.key).some(t => t.categories.includes(tag)) &&
            !gameThemes(r.key).some(t => t.categories.includes(tag))
          )
            setThemes(o, r.key, without(themes(o, r.key), tag));
        changed();
        redraw(true);
      }
    },
    icon(isNew ? 'trash' : 'undo'),
    el('span', { text: isNew ? 'Delete this category' : "Back to the game's" })
  );
  parts.push(el('div', { class: 'row wide' }, reset));
  return el('div', { class: 'form' }, ...parts);
}

// Card kinds the filter of a new category can match (the "kinds" list).
const FILTER_KINDS = [
  'monster',
  'spell',
  'trap',
  'normal',
  'effect',
  'fusion',
  'ritual',
  'spirit',
  'union',
  'flip',
  'toon',
  'equip',
  'field',
  'continuous',
  'quickplay',
  'counter'
];
// Filter box of a category: every card matching any of the lists and all of the number ranges / words is a member.
function filterField(o, tag, ensure, tidy) {
  // f: the filter object (made on first use); done: drops an empty filter. list, num and words make a multi-select,
  // a number box and a comma-separated words box for one filter key.
  const f = () => (ensure().filter ??= {});
  const done = () => {
    const s = o.card_categories?.[tag];
    if (s?.filter && !Object.keys(s.filter).length) delete s.filter;
    tidy();
  };
  const list = (key, label, options) => {
    const s = el(
      'select',
      { multiple: true, size: 4, 'aria-label': label },
      ...options.map(v => el('option', { value: v, text: v }))
    );
    for (const opt of s.options) opt.selected = (o.card_categories?.[tag]?.filter?.[key] || []).includes(opt.value);
    s.onchange = () => {
      const v = [...s.selectedOptions].map(x => x.value);
      if (v.length) f()[key] = v;
      else delete f()[key];
      done();
    };
    return el('div', { class: 'field' }, el('label', { text: label }), s);
  };
  const num = (key, label) => {
    const i = el('input', { type: 'number', value: o.card_categories?.[tag]?.filter?.[key] ?? '' });
    i.onchange = () => {
      if (i.value === '') delete f()[key];
      else f()[key] = Number(i.value);
      done();
    };
    return el('div', { class: 'field' }, el('label', { text: label }), i);
  };
  const words = (key, label) => {
    const i = el('input', {
      type: 'text',
      placeholder: 'Separated by commas',
      value: (o.card_categories?.[tag]?.filter?.[key] || []).join(', ')
    });
    i.onchange = () => {
      const v = i.value
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      if (v.length) f()[key] = v;
      else delete f()[key];
      done();
    };
    return el('div', { class: 'field' }, el('label', { text: label }), i);
  };
  const races = [...new Set(game.cards.map(c => c[3]).filter(Boolean))].sort(),
    attrs = [...new Set(game.cards.map(c => c[4]).filter(Boolean))].sort();
  return el(
    'fieldset',
    { class: 'list group wide' },
    el(
      'div',
      { class: 'list-head' },
      el('strong', { text: 'Filter (optional): every card it finds is in the category' })
    ),
    el(
      'div',
      { class: 'form' },
      list('kinds', 'Card kinds (any)', FILTER_KINDS),
      list('races', 'Types (any)', races),
      list('attributes', 'Attributes (any)', attrs),
      num('level_min', 'Level at least'),
      num('level_max', 'Level at most'),
      num('atk_min', 'ATK at least'),
      num('atk_max', 'ATK at most'),
      num('def_min', 'DEF at least'),
      num('def_max', 'DEF at most'),
      words('name_has', 'Name contains (any)'),
      words('text_has', 'Text contains (any)')
    )
  );
}

// The "Card categories" list: tabs by group, search, and a body built on first open.
function categoriesField(o) {
  const state = { group: 'type', q: '' },
    box = el('fieldset', { class: 'list weight-cats' });
  const open = new Set();
  function draw(keepScroll = true) {
    const cats = categories(o),
      q = state.q.trim().toLowerCase();
    const tabs = el(
      'div',
      { class: 'cp-tabs wc-tabs', role: 'tablist' },
      ...GROUPS.map(([g, t]) => {
        const n = Object.values(cats).filter(c => c.group === g).length;
        return el(
          'button',
          {
            type: 'button',
            class: state.group === g ? 'on' : '',
            onclick: () => {
              state.group = g;
              draw();
            }
          },
          el('span', { text: `${t} (${n})` })
        );
      })
    );
    const search = el('input', {
      type: 'search',
      class: 'list-search',
      placeholder: 'Find a category…',
      value: state.q
    });
    search.oninput = () => {
      state.q = search.value;
      const at = search.selectionStart;
      draw();
      const s = box.querySelector('.list-search');
      s.focus();
      s.setSelectionRange(at, at);
    };
    const rows = Object.entries(cats)
      .filter(
        ([tag, c]) =>
          (q ? true : c.group === state.group) && (!q || (catName(o, tag) + ' ' + tag).toLowerCase().includes(q))
      )
      .sort((a, b) => catName(o, a[0]).localeCompare(catName(o, b[0])))
      .map(([tag, c]) => {
        const edited = !!o.card_categories?.[tag],
          n = followers(o, tag).length;
        const row = el(
          'details',
          { class: 'item' },
          el(
            'summary',
            {},
            icon('odds', 'thumb-icon'),
            el('span', { class: 'item-title', text: catName(o, tag) }),
            el('span', {
              class: 'muted',
              text: ` ${c.cards.length + (o.card_categories?.[tag]?.add?.length || 0) - (o.card_categories?.[tag]?.remove?.length || 0)} cards · ${n} relic${n === 1 ? '' : 's'}${edited ? ' · changed' : ''}`
            })
          )
        );
        row.open = open.has(tag);
        let built = false;
        const build = () => {
          if (built) return;
          built = true;
          row.append(
            categoryBody(o, tag, full => {
              if (full) draw();
            })
          );
        };
        if (row.open) build();
        row.addEventListener('toggle', () => {
          if (row.open) {
            open.add(tag);
            build();
          } else open.delete(tag);
        });
        return row;
      });
    const add = el(
      'div',
      { class: 'row' },
      el('input', { type: 'text', placeholder: 'New category name', 'aria-label': 'New category name' }),
      el(
        'button',
        {
          type: 'button',
          class: 'add',
          onclick: e => {
            const input = e.currentTarget.previousSibling,
              name = input.value.trim();
            if (!name) return;
            let tag =
                name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '_')
                  .replace(/^_|_$/g, '') || 'category',
              n = 1;
            const all = categories(o);
            while (all[`${tag}${n > 1 ? n : ''}`]) n++;
            tag = `${tag}${n > 1 ? n : ''}`;
            (o.card_categories ??= {})[tag] = { name, kind: 'narrow' };
            open.add(tag);
            state.group = 'new';
            state.q = '';
            changed();
            draw();
          }
        },
        icon('plus'),
        el('span', { text: 'Add a category' })
      )
    );
    box.replaceChildren(
      el('div', { class: 'list-head' }, icon('odds'), el('strong', { text: 'Card categories' }), search),
      el('small', {
        class: 'hint',
        text: "The shop weighs relics and cards by the categories the Deck's cards share: a Deck full of Dragons sees more Dragon cards and more relics that follow Dragons. Each category lists its cards and the relics that follow it."
      }),
      tabs,
      ...rows,
      rows.length ? null : el('p', { class: 'muted', text: 'None here.' }),
      add
    );
  }
  draw();
  return box;
}

// ---- Per relic -----------------------------------------------------------------------------------------------------------
// The relic groups the game weights separately (relic_groups.<group>.add/remove edit their members); labels say how.
const GROUP_NAMES = {
  shop_relics: 'Shop relic (always ×2, no Deck weighting)',
  heal_between: 'Heals between duels (more likely at low LP)',
  heal_in_duel: 'Heals in duels (more likely at low LP)',
  last_stand: 'Saves you at 0 LP (more likely at low LP)',
  family: 'Family relic (weight grows with its Deck cards)'
};
// Whether a relic is in a group after the mod's additions and removals.
const inGroup = (o, g, key) => {
  const c = o.relic_groups?.[g];
  return (W().groups[g] || []).includes(key) ? !(c?.remove || []).includes(key) : (c?.add || []).includes(key);
};
// Puts a relic in or out of a group, storing only the difference from the game's list.
function setGroup(o, g, key, on) {
  const c = ((o.relic_groups ??= {})[g] ??= {}),
    base = (W().groups[g] || []).includes(key);
  c.add = (c.add || []).filter(k => k !== key);
  c.remove = (c.remove || []).filter(k => k !== key);
  if (on && !base) c.add.push(key);
  if (!on && base) c.remove.push(key);
  if (!c.add.length) delete c.add;
  if (!c.remove.length) delete c.remove;
  prune(o.relic_groups, g);
  prune(o, 'relic_groups');
  changed();
}
// Keys of the relics that show in the "Per relic" list: anything the mod changes, plus ones just picked.
const editedRelics = o => [
  ...new Set([
    ...Object.keys(o.relics || {}),
    ...Object.keys(o.relic_rarity || {}),
    ...Object.keys(o.named_cards || {}),
    ...Object.keys(o.relic_themes || {}),
    ...Object.values(o.relic_groups || {}).flatMap(c => [...(c.add || []), ...(c.remove || [])]),
    ...picked(o)
  ])
];
// Relics picked to change but not changed yet (kept out of weights.json).
const pickedRelics = new WeakMap();
const picked = o => {
  let s = pickedRelics.get(o);
  if (!s) pickedRelics.set(o, (s = new Set()));
  return s;
};

// The opened body of one relic: weight, rarity, categories followed, needed cards and groups.
function relicBody(o, key, redraw) {
  const parts = [],
    w = o.relics?.[key] || {};
  // Writes one field of relics.<key> (undefined removes it) and prunes emptied parts.
  const setW = (k, v) => {
    const r = ((o.relics ??= {})[key] ??= {});
    if (v === undefined) delete r[k];
    else r[k] = v;
    prune(o.relics, key);
    prune(o, 'relics');
    changed();
  };
  const weight = el('input', { type: 'number', min: '0', step: '0.1', placeholder: '1', value: w.weight ?? '' });
  weight.onchange = () => setW('weight', weight.value === '' ? undefined : Number(weight.value));
  const deck = el('input', { type: 'checkbox' });
  deck.checked = w.deck === false;
  deck.onchange = () => setW('deck', deck.checked ? false : undefined);
  const rarity = el('input', {
    type: 'number',
    min: '0',
    step: '0.05',
    placeholder: String(W().rarity[key] ?? 1),
    value: o.relic_rarity?.[key] ?? ''
  });
  rarity.onchange = () => {
    if (rarity.value === '') delete o.relic_rarity?.[key];
    else (o.relic_rarity ??= {})[key] = Number(rarity.value);
    prune(o, 'relic_rarity');
    changed();
  };
  parts.push(
    el('div', { class: 'field' }, el('label', { text: 'Multiply its weight by (0 = never)' }), weight),
    el('div', { class: 'field' }, el('label', { text: "Rarity (the game's: " + (W().rarity[key] ?? 1) + ')' }), rarity),
    el(
      'div',
      { class: 'field field-inline' },
      deck,
      el('label', { text: "Ignore the game's Deck and shop boosts for it" })
    )
  );
  // Themes: the categories it follows.
  const list = themes(o, key);
  // Selects for a category to follow and for how the Deck counts for it.
  const catSelect = (value, onchange) => {
    const s = el(
      'select',
      {},
      el('option', { value: '', text: '+ Follow a category…' }),
      ...categoryOptions(o).map(([v, t]) => el('option', { value: v, text: t }))
    );
    s.value = value || '';
    s.onchange = () => onchange(s.value);
    return s;
  };
  const kindSel = (value, onchange) => {
    const s = el('select', {}, ...KINDS.map(([v, t]) => el('option', { value: v, text: t })));
    s.value = value;
    s.onchange = () => onchange(s.value);
    return s;
  };
  parts.push(
    el(
      'div',
      { class: 'field wide' },
      el('label', { text: 'Categories it follows' }),
      el('small', {
        class: 'hint',
        text: "The Deck's cards in these categories make it come up more often; a relic following several takes the best one."
      }),
      ...list.map((t, i) =>
        el(
          'div',
          { class: 'theme-row' },
          ...t.categories.map(c => el('span', { class: 'chip' }, el('span', { text: catName(o, c) }))),
          kindSel(t.kind, k => {
            const l = structuredClone(list);
            l[i].kind = k;
            setThemes(o, key, l);
            redraw();
          }),
          el(
            'button',
            {
              type: 'button',
              class: 'icon-button',
              title: 'Stop following',
              onclick: () => {
                setThemes(
                  o,
                  key,
                  list.filter((x, j) => j !== i)
                );
                redraw();
              }
            },
            icon('close')
          )
        )
      ),
      list.length
        ? null
        : el('p', { class: 'muted', text: 'It follows no category: the Deck does not change how often it comes.' }),
      el(
        'div',
        { class: 'row' },
        catSelect('', tag => {
          if (!tag) return;
          const kind = categories(o)[tag]?.group === 'relic' ? 'set' : categories(o)[tag]?.kind || 'narrow';
          setThemes(o, key, [...list, { categories: [tag], kind }]);
          redraw();
        }),
        o.relic_themes?.[key]
          ? el(
              'button',
              {
                type: 'button',
                onclick: () => {
                  setThemes(o, key, gameThemes(key));
                  redraw();
                }
              },
              icon('undo'),
              el('span', { text: "Back to the game's" })
            )
          : null
      )
    )
  );
  // Named cards.
  const named = o.named_cards && key in o.named_cards ? o.named_cards[key] : W().namedCards[key] || null;
  // Stores the named cards only when they differ from the game's.
  const setNamed = v => {
    const base = W().namedCards[key] || null;
    if (same(v, base)) {
      delete o.named_cards?.[key];
      prune(o, 'named_cards');
    } else (o.named_cards ??= {})[key] = v;
    changed();
  };
  const need = el('input', { type: 'number', min: '1', value: named?.need ?? 1 });
  need.onchange = () => {
    if (named?.cards?.length) setNamed({ cards: named.cards, need: Math.max(1, Number(need.value) || 1) });
  };
  parts.push(
    el(
      'div',
      { class: 'field wide' },
      el('label', { text: 'Cards it needs (×' + 0.3 + ' while the card pool has fewer than the number below)' }),
      el('div', { class: 'row' }, el('span', { class: 'muted', text: 'Different ones needed:' }), need),
      cardPicker({
        groups: [
          {
            label: 'Needed cards',
            short: '',
            ids: () => named?.cards || [],
            add: id => {
              setNamed({ cards: [...(named?.cards || []), id], need: named?.need || 1 });
              redraw();
            },
            remove: id => {
              const l = (named?.cards || []).filter(x => Number(x) !== id);
              setNamed(l.length ? { cards: l, need: Math.min(named.need || 1, l.length) } : null);
              redraw();
            }
          }
        ],
        empty: 'None: it never waits for cards.'
      })
    )
  );
  parts.push(
    el(
      'div',
      { class: 'field wide' },
      el('label', { text: 'Groups' }),
      ...Object.entries(GROUP_NAMES).map(([g, t]) => {
        const b = el('input', { type: 'checkbox' });
        b.checked = inGroup(o, g, key);
        b.onchange = () => setGroup(o, g, key, b.checked);
        return el('div', { class: 'field-inline' }, b, el('label', { text: t }));
      })
    )
  );
  return el('div', { class: 'form' }, ...parts);
}
// The "Per relic" list; a relic appears here once changed or picked, and "Back to the game's" removes every change.
function relicsField(o) {
  const box = el('fieldset', { class: 'list' }),
    open = new Set();
  function draw() {
    const keys = editedRelics(o).sort((a, b) => relicName(a).localeCompare(relicName(b)));
    box.replaceChildren(
      el(
        'div',
        { class: 'list-head' },
        icon('relic'),
        el('strong', { text: 'Per relic' }),
        el('span', { class: 'count', text: keys.length ? String(keys.length) : '' })
      ),
      el('small', {
        class: 'hint',
        text: 'Pick a relic to change its weight, rarity, the categories it follows, the cards it needs and its groups.'
      }),
      ...keys.map(key => {
        const row = el(
          'details',
          { class: 'item' },
          el(
            'summary',
            {},
            icon('relic', 'thumb-icon'),
            el('span', { class: 'item-title', text: relicName(key) }),
            el(
              'span',
              { class: 'item-tools' },
              el(
                'button',
                {
                  type: 'button',
                  class: 'icon-button danger',
                  title: "Back to the game's",
                  onclick: e => {
                    e.preventDefault();
                    for (const m of ['relics', 'relic_rarity', 'named_cards', 'relic_themes']) {
                      if (o[m]) delete o[m][key];
                      prune(o, m);
                    }
                    for (const g of Object.keys(GROUP_NAMES))
                      if (inGroup(o, g, key) !== (W().groups[g] || []).includes(key))
                        setGroup(o, g, key, (W().groups[g] || []).includes(key));
                    picked(o).delete(key);
                    changed();
                    draw();
                  }
                },
                icon('trash')
              )
            )
          )
        );
        row.open = open.has(key);
        let built = false;
        const build = () => {
          if (!built) {
            built = true;
            row.append(
              relicBody(o, key, () => {
                open.add(key);
                draw();
              })
            );
          }
        };
        if (row.open) build();
        row.addEventListener('toggle', () => {
          if (row.open) {
            open.add(key);
            build();
          } else open.delete(key);
        });
        return row;
      }),
      relicSelect(
        key => {
          picked(o).add(key);
          open.add(key);
          draw();
        },
        { exclude: keys, label: 'Change a relic…' }
      )
    );
  }
  draw();
  return box;
}

// ---- Loadout relics ------------------------------------------------------------------------------------------------------
function loadoutsField(o) {
  const box = el('fieldset', { class: 'list' });
  const label = key => {
    const [ref, v] = key.split(':'),
      d = duelists().find(d => d.ref === ref);
    return `${d?.name || ref} · ${d?.loadouts[Number(v) || 0] || 'Loadout ' + ((Number(v) || 0) + 1)}`;
  };
  function draw() {
    const keys = [...new Set([...Object.keys(W().loadoutRelics), ...Object.keys(o.loadout_relics || {})])]
      .filter(k => duelists().some(d => d.ref === k.split(':')[0]))
      .sort((a, b) => label(a).localeCompare(label(b)));
    const who = el(
      'select',
      { 'aria-label': 'Duelist' },
      ...duelists().map(d => el('option', { value: d.ref, text: d.name }))
    );
    const which = el('select', { 'aria-label': 'Loadout' });
    const fill = () =>
      which.replaceChildren(
        ...(duelists().find(d => d.ref === who.value)?.loadouts || []).map((n, i) =>
          el('option', { value: String(i), text: n })
        )
      );
    who.onchange = fill;
    fill();
    box.replaceChildren(
      el('div', { class: 'list-head' }, icon('duelist'), el('strong', { text: 'Loadout relics' })),
      el('small', {
        class: 'hint',
        text: "Each loadout's relics gain twice as much from the Deck (at least ×2), so the relics that suit it come up more often."
      }),
      ...keys.filter(k => o.loadout_relics?.[k]).map(k => row(k)),
      el(
        'details',
        { class: 'item' },
        el(
          'summary',
          {},
          el('span', { class: 'item-title', text: "The game's lists" }),
          el('span', { class: 'muted', text: ` ${keys.length} loadouts` })
        ),
        ...keys.filter(k => !o.loadout_relics?.[k]).map(k => row(k))
      ),
      el(
        'div',
        { class: 'row' },
        who,
        which,
        el(
          'button',
          {
            type: 'button',
            class: 'add',
            onclick: () => {
              const k = `${who.value}:${which.value}`;
              (o.loadout_relics ??= {})[k] ??= [...(W().loadoutRelics[k] || [])];
              changed();
              draw();
            }
          },
          icon('plus'),
          el('span', { text: 'Change this loadout' })
        )
      )
    );
  }
  const row = k =>
    el(
      'div',
      { class: 'loadout-relics' },
      el('strong', { text: label(k) }),
      relicChips(
        () => o.loadout_relics?.[k] || W().loadoutRelics[k] || [],
        list => {
          if (same([...list].sort(), [...(W().loadoutRelics[k] || [])].sort())) {
            delete o.loadout_relics?.[k];
            prune(o, 'loadout_relics');
          } else (o.loadout_relics ??= {})[k] = list;
          changed();
        },
        { empty: 'No relics' }
      )
    );
  draw();
  return box;
}

// ---- Card weights --------------------------------------------------------------------------------------------------------
// Per-card shop and pack weights (card_weights.<id> = multiplier; the picker adds a card at ×2).
function cardWeightsField(o) {
  const box = el('fieldset', { class: 'list' }),
    cards = allCards(),
    ultra = new Set(W().ultraCards || []);
  const draw = () => {
    const ids = Object.keys(o.card_weights || {}).map(Number);
    box.replaceChildren(
      el('div', { class: 'list-head' }, icon('card'), el('strong', { text: 'Single cards' })),
      el('small', {
        class: 'hint',
        text:
          'How often a card turns up in the shop and in packs (1 = as now). Ultra Rare and limited cards already count ×' +
          (W().tuning?.find(t => t.name === 'ULTRA_WEIGHT')?.value ?? 0.65) +
          '.'
      }),
      ...ids.map(id => {
        const i = el('input', { type: 'number', min: '0', step: '0.1', value: o.card_weights[id] });
        i.onchange = () => {
          if (i.value === '') {
            delete o.card_weights[id];
            prune(o, 'card_weights');
          } else o.card_weights[id] = Number(i.value);
          changed();
        };
        return el(
          'div',
          { class: 'theme-row' },
          el(
            'span',
            { class: 'chip' },
            el('span', { text: `${cards.get(id)?.name || id}${ultra.has(id) ? ' (Ultra)' : ''}` })
          ),
          i,
          el(
            'button',
            {
              type: 'button',
              class: 'icon-button',
              title: 'Back to normal',
              onclick: () => {
                delete o.card_weights[id];
                prune(o, 'card_weights');
                changed();
                draw();
              }
            },
            icon('close')
          )
        );
      }),
      cardPicker({
        groups: [
          {
            label: 'Cards with their own weight',
            short: '',
            ids: () => Object.keys(o.card_weights || {}).map(Number),
            add: id => {
              (o.card_weights ??= {})[id] = 2;
              changed();
              draw();
            },
            remove: id => {
              delete o.card_weights?.[id];
              prune(o, 'card_weights');
              changed();
              draw();
            }
          }
        ],
        empty: 'None yet: add cards from All cards.'
      })
    );
  };
  draw();
  return box;
}

// ---- Numbers -----------------------------------------------------------------------------------------------------------
// Tuning numbers grouped by the game module that owns them (labels shown to authors); values go in tuning.<NAME>.
const MODULES = {
  relic_affinity: 'Deck weighting and relic themes',
  archetype_relics: 'Relic offers',
  shop_rewards: 'Shop categories',
  card_rarity: 'Card rarity'
};
// Every tuning number of the game's shop weighting, with the game's value as the placeholder.
function tuningField(o) {
  const rows = W().tuning || [];
  return el(
    'fieldset',
    { class: 'list' },
    el('div', { class: 'list-head' }, icon('odds'), el('strong', { text: 'Numbers' })),
    el('small', { class: 'hint', text: "Every number of the shop weighting. Empty: the game's value." }),
    ...Object.entries(MODULES).map(([m, title]) =>
      el(
        'div',
        { class: 'tuning-group' },
        el('h4', { class: 'section', text: title }),
        el(
          'div',
          { class: 'form' },
          ...rows
            .filter(r => r.module === m)
            .map(r => {
              const i = el('input', {
                type: 'number',
                step: r.integer ? '1' : 'any',
                placeholder: String(r.value),
                value: o.tuning?.[r.name] ?? ''
              });
              i.onchange = () => {
                if (i.value === '') {
                  delete o.tuning?.[r.name];
                  prune(o, 'tuning');
                } else (o.tuning ??= {})[r.name] = Number(i.value);
                changed();
              };
              return el(
                'div',
                { class: 'field' },
                el('label', { text: r.help || r.name }),
                i,
                el('small', { class: 'hint', text: `${r.name} · game: ${r.value}` })
              );
            })
        )
      )
    )
  );
}

export const weightsSections = { categoriesField, relicsField, loadoutsField, cardWeightsField, tuningField };
