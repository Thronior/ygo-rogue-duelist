// A card picker like the game's deck editor (Watch CPU duel, cpu-deck-editor.js), for pack contents and shop categories
// (user 2026-12-07): the chosen cards on the left (tap one to take it out), every card on the right with search, type,
// sort and pages; each card there has one button per group ("+ Common", "+ Rare"...). Pictures come from the game the
// Maker tests in (its assets/cards), the mod's own cards from the mod's pictures. Used by schemas.js, pickers.js,
// deck-builder.js, deck-shop-editor.js, test-duel.js, weights-editor.js, pages/shop.js and pages/starter-decks.js. It only
// edits lists handed to it through `groups` (the callers decide which mod file field they fill).
import { project } from './store.js';
import { el } from './form.js';
import { icon, cardIcon } from './icons.js';
import { assetURL } from './assets.js';
import { game } from './schemas.js';
import { gameURL } from './test-in-game.js';

// Cards shown per page in the "All cards" list, and add buttons per line in a row of the compact layout.
const CARDS_PER_PAGE = 48;
const BUTTONS_PER_LINE = 3;
// EDOPro's card type bits.
const TYPE_MONSTER = 1;
const TYPE_SPELL = 2;
const TYPE_TRAP = 4;
// Card-type filter: the value is EDOPro's TYPE_MONSTER (1), TYPE_SPELL (2) and TYPE_TRAP (4) bit, 0 = all.
const TYPES = [
  [0, 'All types'],
  [TYPE_MONSTER, 'Monsters'],
  [TYPE_SPELL, 'Spells'],
  [TYPE_TRAP, 'Traps']
];
// Sort choices: [card field, label].
const SORTS = [
  ['name', 'Name'],
  ['type', 'Card type'],
  ['level', 'Level'],
  ['atk', 'ATK'],
  ['def', 'DEF']
];
// Which of the three bits above a card type name belongs to (anything that is not a Spell or Trap card is a monster).
const typeBit = type => (type === 'Spell Card' ? TYPE_SPELL : type === 'Trap Card' ? TYPE_TRAP : TYPE_MONSTER);
// Sort position for the type sort: Normal monsters, other monsters, Fusion, Ritual, Spells, Traps.
const typeOrder = type =>
  type === 'Normal Monster'
    ? 0
    : /Fusion/.test(type)
      ? 3
      : /Ritual/.test(type)
        ? 4
        : type === 'Spell Card'
          ? 5
          : type === 'Trap Card'
            ? 6
            : 1;

// Every card a mod can put somewhere: the game's and the mod's new ones, as {id, name, type, race, level, atk, def, desc}.
export function allCards() {
  const out = new Map(
    game.cards.map(([id, name, type, race, attribute, level, atk, def, desc]) => [
      id,
      { id, name, type, race, attribute, level, atk, def, desc }
    ])
  );
  for (const card of project.files['cards/cards.json']?.add || [])
    if (card.id)
      out.set(Number(card.id), {
        id: Number(card.id),
        name: card.name || 'New card',
        type: card.type || '',
        race: card.race || '',
        level: card.level || 0,
        atk: card.atk || 0,
        def: card.defense || 0,
        desc: card.desc || '',
        mod: true
      });
  return out;
}
// The mod's own card picture (cards/art/<id>.jpg), else the game's assets/cards/<id>.jpg on the game page being tested.
const pictureOf = id => assetURL(`cards/art/${id}.jpg`) || new URL(`assets/cards/${id}.jpg`, gameURL()).href;

// True lazy loading (user 2026-12-07): a tile's picture is only asked for once it comes within a screen of view, so
// closed lists, the hidden pane and other pages never load theirs. Each picker has its own observer, dropped on redraw.
function lazyPictures() {
  if (typeof IntersectionObserver !== 'function')
    return {
      watch: img => {
        img.src = img.dataset.src;
      },
      reset() {}
    };
  let observer = null;
  const make = () =>
    new IntersectionObserver(
      entries => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            observer.unobserve(entry.target);
            entry.target.src = entry.target.dataset.src;
          }
      },
      { rootMargin: '400px 0px' }
    );
  return {
    watch: img => (observer ??= make()).observe(img),
    reset() {
      observer?.disconnect();
      observer = null;
    }
  };
}
// One card tile: a button with the picture (loaded lazily) and a text fallback shown when the picture is missing (class 'no-pic').
function tile(card, { onclick, title, badge, extra, lazy }) {
  const picture = el('img', { alt: '', draggable: 'false', decoding: 'async' });
  picture.dataset.src = pictureOf(card.id);
  lazy.watch(picture);
  const face = el(
    'button',
    { type: 'button', class: 'cp-face', title, onclick },
    picture,
    el('span', { class: 'cp-fallback' }, cardIcon(card), el('span', { text: card.name }))
  );
  picture.onerror = () => face.classList.add('no-pic');
  return el(
    'article',
    { class: 'cp-card' + (card.mod ? ' cp-mod' : '') },
    face,
    badge ? el('b', { class: 'cp-badge', text: badge }) : null,
    extra || null
  );
}

// groups: [{key, label, ids: () => [card ids], add(id), remove(id), max}]; onChange: after every change.
// A group with "max" holds copies (the test duel: 3 of a card in hand, a field of 5): "+" adds one more copy up to max cards
// in all, chosen tiles show ×N, and tapping one takes one copy out. A group with "copies" holds up to that many of each
// card the same way, with no limit in all (signature cards: Kaiba's two Blue-Eyes; X0dia on Discord, Dec 11). Other
// groups hold each card once (a toggle).
export function cardPicker({ groups, onChange = () => {}, empty = 'No cards yet: add some from All cards.' }) {
  const cards = allCards(),
    state = { q: '', kind: 0, sort: 'name', dir: 1, page: 0, pane: 'chosen' };
  const root = el('div', { class: 'card-picker' }),
    lazy = lazyPictures();
  // Group helpers: has = card is in the group; count = copies in it; full = a max-sized group has no room left;
  // multi = the group holds copies; capped = the group holds its most copies of this card.
  const has = (group, id) => group.ids().map(Number).includes(Number(id));
  const count = (group, id) => group.ids().filter(cardId => Number(cardId) === Number(id)).length,
    full = group => group.max != null && group.ids().length >= group.max;
  const multi = group => group.max != null || group.copies != null,
    capped = (group, id) => group.copies != null && count(group, id) >= group.copies;
  // Adds a card (one more copy in a multi group), or takes it out of a one-copy group.
  const toggle = (group, id) => {
    if (multi(group)) {
      if (full(group) || capped(group, id)) return;
      group.add(Number(id));
    } else if (has(group, id)) group.remove(Number(id));
    else group.add(Number(id));
    onChange();
    draw();
  };
  const takeOne = (group, id) => {
    group.remove(Number(id));
    onChange();
    draw();
  };
  // The left/first pane: the cards already in each group.
  function chosen() {
    // hideEmpty: a group listed only once it holds a card (the test duel's many zones).
    return el(
      'section',
      { class: 'cp-chosen' },
      ...groups
        .filter(group => !group.hideEmpty || group.ids().length)
        .map(group => {
          const ids = [...new Set(group.ids().map(Number))].sort((a, b) => {
            const cardA = cards.get(a),
              cardB = cards.get(b);
            return cardA && cardB
              ? typeOrder(cardA.type) - typeOrder(cardB.type) || cardA.name.localeCompare(cardB.name)
              : a - b;
          });
          const grid = el(
            'div',
            { class: 'cp-grid' },
            ...ids.map(id => {
              const card = cards.get(id) || { id, name: `Unknown card ${id}`, type: '' };
              const copies = count(group, id);
              return tile(card, {
                title: multi(group) ? `Take one ${card.name} out` : `Take ${card.name} out`,
                onclick: () => (multi(group) ? takeOne(group, id) : toggle(group, id)),
                badge: copies > 1 ? '×' + copies : '',
                lazy
              });
            })
          );
          return el(
            'div',
            { class: 'cp-group' },
            el(
              'h4',
              {},
              el('span', { text: group.label }),
              el('small', {
                class: 'muted',
                text:
                  group.max != null
                    ? `${group.ids().length} of ${group.max} · tap one to take a copy out`
                    : group.copies != null
                      ? `${group.ids().length} card${group.ids().length === 1 ? '' : 's'} · up to ${group.copies} of each · tap one to take a copy out`
                      : `${ids.length} card${ids.length === 1 ? '' : 's'} · tap one to take it out`
              })
            ),
            ids.length ? grid : el('p', { class: 'muted', text: empty })
          );
        })
    );
  }
  // The right/second pane: every card, filtered, sorted and paged, each with one add button per group.
  function pool() {
    const query = state.q.trim().toLowerCase();
    const list = [...cards.values()]
      .filter(
        card =>
          (!state.kind || typeBit(card.type) === state.kind) &&
          (!query ||
            card.name.toLowerCase().includes(query) ||
            String(card.id) === query ||
            card.desc.toLowerCase().includes(query))
      )
      .sort((a, b) => {
        const sortKey = state.sort,
          direction = state.dir;
        const order =
          sortKey === 'name'
            ? a.name.localeCompare(b.name)
            : sortKey === 'type'
              ? typeOrder(a.type) - typeOrder(b.type) || a.name.localeCompare(b.name)
              : (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0) || a.name.localeCompare(b.name);
        return order * direction;
      });
    // One button per group under each card; groups with a row (the test duel's You / Opp.) get compact rows of short labels.
    // `sign` false drops the +/- prefix (compact rows).
    const addButton = (group, card, text, sign = true) => {
      const on = has(group, card.id);
      if (multi(group)) {
        const copies = count(group, card.id);
        return el(
          'button',
          {
            type: 'button',
            class: copies ? 'on' : '',
            disabled: full(group) || capped(group, card.id),
            title: full(group)
              ? `${group.label} is full (${group.max})`
              : capped(group, card.id)
                ? `${group.copies} copies at most`
                : `Add a copy to ${group.label}`,
            onclick: () => toggle(group, card.id)
          },
          el('span', { text: (sign ? '+' : '') + text + (copies ? ' ×' + copies : '') })
        );
      }
      return el(
        'button',
        {
          type: 'button',
          class: on ? 'on' : '',
          title: on ? `Take it out of ${group.label}` : `Add it to ${group.label}`,
          onclick: () => toggle(group, card.id)
        },
        el('span', { text: (sign ? (on ? '− ' : '+ ') : '') + text })
      );
    };
    const rows = [...new Set(groups.map(group => group.row).filter(Boolean))];
    // Three buttons a line; a row's further lines start with an empty label cell.
    const addButtons = card =>
      rows.length
        ? el(
            'div',
            { class: 'cp-adds cp-rows' },
            ...rows.flatMap(row =>
              groups
                .filter(group => group.row === row)
                .flatMap((group, i) => [
                  ...(i % BUTTONS_PER_LINE ? [] : [el('span', { class: 'cp-row', text: i ? '' : row })]),
                  addButton(group, card, group.short || group.label, false)
                ])
            )
          )
        : el(
            'div',
            { class: 'cp-adds' },
            ...groups.map(group => addButton(group, card, groups.length > 1 ? group.label : ''))
          );
    const pages = Math.max(1, Math.ceil(list.length / CARDS_PER_PAGE));
    state.page = Math.min(state.page, pages - 1);
    const search = el('input', {
      type: 'search',
      placeholder: 'Name, ID or card text',
      'aria-label': 'Search cards',
      value: state.q
    });
    search.oninput = () => {
      state.q = search.value;
      state.page = 0;
      // The redraw makes a new box: give it the focus and the caret back.
      const caret = search.selectionStart;
      draw();
      const input = root.querySelector('.cp-search input');
      input.focus();
      input.setSelectionRange(caret, caret);
    };
    const kind = el(
      'select',
      { 'aria-label': 'Card type' },
      ...TYPES.map(([value, label]) => el('option', { value: String(value), text: label }))
    );
    kind.value = String(state.kind);
    kind.onchange = () => {
      state.kind = Number(kind.value);
      state.page = 0;
      draw();
    };
    const sort = el(
      'select',
      { 'aria-label': 'Sort cards' },
      ...SORTS.map(([value, label]) => el('option', { value, text: label }))
    );
    sort.value = state.sort;
    sort.onchange = () => {
      state.sort = sort.value;
      state.page = 0;
      draw();
    };
    const dir = el(
      'button',
      {
        type: 'button',
        title: 'Reverse the order',
        onclick: () => {
          state.dir *= -1;
          draw();
        }
      },
      icon(state.dir === 1 ? 'up' : 'down')
    );
    const grid = el(
      'div',
      { class: 'cp-grid cp-pool-grid' },
      ...list.slice(state.page * CARDS_PER_PAGE, (state.page + 1) * CARDS_PER_PAGE).map(card =>
        tile(card, {
          title: `${card.name} (${card.id})`,
          onclick: () => groups.length === 1 && toggle(groups[0], card.id),
          badge: groups
            .filter(group => has(group, card.id))
            .map(group => {
              const copies = count(group, card.id);
              return (group.badge || group.short || group.label[0]) + (copies > 1 ? '×' + copies : '');
            })
            .join(' '),
          extra: addButtons(card),
          lazy
        })
      )
    );
    return el(
      'section',
      { class: 'cp-pool' },
      el('div', { class: 'cp-search' }, search, kind, sort, dir),
      grid,
      el(
        'div',
        { class: 'cp-pages' },
        el(
          'button',
          {
            type: 'button',
            disabled: !state.page,
            onclick: () => {
              state.page--;
              draw();
            }
          },
          el('span', { text: '‹' })
        ),
        el('span', { text: `${state.page + 1}/${pages} · ${list.length} cards` }),
        el(
          'button',
          {
            type: 'button',
            disabled: state.page >= pages - 1,
            onclick: () => {
              state.page++;
              draw();
            }
          },
          el('span', { text: '›' })
        )
      )
    );
  }
  // Redraws the whole picker; keeps the scroll position of both lists.
  function draw() {
    const scroll = [...root.querySelectorAll('.cp-chosen,.cp-pool-grid')].map(list => list.scrollTop);
    const total = groups.some(group => group.max != null)
      ? groups.reduce((sum, group) => sum + group.ids().length, 0)
      : new Set(groups.flatMap(group => group.ids().map(Number))).size;
    const tabs = el(
      'div',
      { class: 'cp-tabs', role: 'tablist' },
      el(
        'button',
        {
          type: 'button',
          class: state.pane === 'chosen' ? 'on' : '',
          onclick: () => {
            state.pane = 'chosen';
            draw();
          }
        },
        el('span', { text: `Chosen (${total})` })
      ),
      el(
        'button',
        {
          type: 'button',
          class: state.pane === 'pool' ? 'on' : '',
          onclick: () => {
            state.pane = 'pool';
            draw();
          }
        },
        el('span', { text: 'All cards' })
      )
    );
    lazy.reset();
    root.replaceChildren(tabs, el('div', { class: 'cp-panes', 'data-pane': state.pane }, chosen(), pool()));
    [...root.querySelectorAll('.cp-chosen,.cp-pool-grid')].forEach((list, i) => {
      list.scrollTop = scroll[i] || 0;
    });
  }
  draw();
  return root;
}
