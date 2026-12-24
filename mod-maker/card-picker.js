// A card picker like the game's deck editor (Watch CPU duel, cpu-deck-editor.js), for pack contents and shop categories
// (user 2026-12-07): the chosen cards on the left (tap one to take it out), every card on the right with search, type,
// sort and pages; each card there has one button per group ("+ Common", "+ Rare"...). Pictures come from the game the
// Maker tests in (its assets/cards), the mod's own cards from the mod's pictures.
import { pointerDrag } from "./drag.js";
import { project } from "./store.js";
import { el } from "./form.js";
import { icon, cardIcon } from "./icons.js";
import { assetURL } from "./assets.js";
import { game } from "./schemas.js";
import { gameURL } from "./test-in-game.js";
import { peekable } from "./card-peek.js";
import { depAssetURL } from "./deps.js";

const PAGE = 48;
// Card-type filter: the value is EDOPro's TYPE_MONSTER (1), TYPE_SPELL (2) and TYPE_TRAP (4) bit, 0 = all.
const TYPES = [
  [0, "All types"],
  [1, "Monsters"],
  [2, "Spells"],
  [4, "Traps"],
];
// Sort choices: [card field, label].
const SORTS = [
  ["name", "Name"],
  ["type", "Card type"],
  ["level", "Level"],
  ["atk", "ATK"],
  ["def", "DEF"],
];
// Which of the three bits above a card type name belongs to (anything that is not a Spell or Trap card is a monster).
const typeBit = (t) => (t === "Spell Card" ? 2 : t === "Trap Card" ? 4 : 1);
// Sort position for the type sort: Normal monsters, other monsters, Fusion, Ritual, Spells, Traps.
const typeOrder = (t) =>
  t === "Normal Monster"
    ? 0
    : /Fusion/.test(t)
      ? 3
      : /Ritual/.test(t)
        ? 4
        : t === "Spell Card"
          ? 5
          : t === "Trap Card"
            ? 6
            : 1;

// Every card a mod can put somewhere: the game's and the mod's new ones, as {id, name, type, race, level, atk, def, desc}.
export function allCards() {
  const out = new Map(
    game.cards.map(
      ([id, name, type, race, attribute, level, atk, def, desc]) => [
        id,
        { id, name, type, race, attribute, level, atk, def, desc },
      ],
    ),
  );
  for (const c of project.files["cards/cards.json"]?.add || [])
    if (c.id)
      out.set(Number(c.id), {
        id: Number(c.id),
        name: c.name || "New card",
        type: c.type || "",
        race: c.race || "",
        attribute: c.attribute || "",
        level: c.level || 0,
        atk: c.atk || 0,
        def: c.defense || 0,
        desc: c.desc || "",
        mod: true,
      });
  return out;
}
// The mod's own card picture (cards/art/<id>.jpg), else the game's assets/cards/<id>.jpg on the game page being tested.
const pictureOf = (id) =>
  assetURL(`cards/art/${id}.jpg`) ||
  depAssetURL(`cards/art/${id}.jpg`) ||
  new URL(`assets/cards/${id}.jpg`, gameURL()).href;

// True lazy loading (user 2026-12-07): a tile's picture is only asked for once it comes within a screen of view, so
// closed lists, the hidden pane and other pages never load theirs. Each picker has its own observer, dropped on redraw.
function lazyPictures() {
  if (typeof IntersectionObserver !== "function")
    return {
      watch: (img) => {
        img.src = img.dataset.src;
      },
      reset() {},
    };
  let io = null;
  const make = () =>
    new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting) {
            io.unobserve(e.target);
            e.target.src = e.target.dataset.src;
          }
      },
      { rootMargin: "400px 0px" },
    );
  return {
    watch: (img) => (io ??= make()).observe(img),
    reset() {
      io?.disconnect();
      io = null;
    },
  };
}
// One card tile: a button with the picture (loaded lazily) and a text fallback shown when the picture is missing (class 'no-pic').
function tile(card, { onclick, title, badge, extra, lazy }) {
  const pic = el("img", { alt: "", draggable: "false", decoding: "async" });
  pic.dataset.src = pictureOf(card.id);
  lazy.watch(pic);
  const face = el(
    "button",
    { type: "button", class: "cp-face", title, onclick },
    pic,
    el(
      "span",
      { class: "cp-fallback" },
      cardIcon(card),
      el("span", { text: card.name }),
    ),
  );
  pic.onerror = () => face.classList.add("no-pic");
  // Right-click reads the card (card-peek.js).
  return peekable(
    el(
      "article",
      { class: "cp-card" + (card.mod ? " cp-mod" : "") },
      face,
      badge ? el("b", { class: "cp-badge", text: badge }) : null,
      extra || null,
    ),
    card.id,
  );
}

// A list with one more copy of a card: next to its other copies, so the card keeps its place in the deck file and its
// .ydk text (it went to the end of the list before; code review, Dec 12). New cards still go to the end.
export function addCopy(list, id) {
  const l = [...(list || [])],
    i = l.map(String).lastIndexOf(String(id));
  l.splice(i < 0 ? l.length : i + 1, 0, id);
  return l;
}

// groups: [{key, label, ids: () => [card ids], add(id), remove(id), max}]; onChange: after every change.
// A group with "max" holds copies (the test duel: 3 of a card in hand, a field of 5): "+" adds one more copy up to max cards
// in all, chosen tiles show ×N, and tapping one takes one copy out. A group with "copies" holds up to that many of each
// card the same way, with no limit in all (signature cards: Kaiba's two Blue-Eyes; X0dia on Discord, Dec 11). Other
// groups hold each card once (a toggle).
// move(id, from, to): dragging a chosen card onto another group moves it there (user, Dec 14: "drag cards in the mod
// maker packs from common to the rare section and vice versa"); without it, a move adds it to one and takes it out of
// the other. Only between groups that hold each card once.
export function cardPicker({
  groups,
  onChange = () => {},
  empty = "No cards yet: add some from All cards.",
  move = null,
}) {
  const cards = allCards(),
    state = {
      q: "",
      kind: 0,
      sort: "name",
      dir: 1,
      page: 0,
      pane: "chosen",
      attr: "",
      race: "",
      level: "",
      from: "",
      unchosen: false,
      more: false,
      find: "",
    };
  // The finer filters' choices, from the cards themselves (Dec 14, user: filtering and searching in pack editing).
  const monsters = [...cards.values()].filter((c) => typeBit(c.type) === 1);
  const RACES = [
      ...new Set(monsters.map((c) => c.race).filter(Boolean)),
    ].sort(),
    ATTRS = [
      ...new Set(monsters.map((c) => c.attribute).filter(Boolean)),
    ].sort();
  const matches = (c, q) =>
    !q ||
    c.name.toLowerCase().includes(q) ||
    String(c.id) === q ||
    c.desc.toLowerCase().includes(q);
  const root = el("div", { class: "card-picker" }),
    lazy = lazyPictures();
  // Group helpers: has = card is in the group; count = copies in it; full = a max-sized group has no room left;
  // multi = the group holds copies; capped = the group holds its most copies of this card.
  const has = (g, id) => g.ids().map(Number).includes(Number(id));
  const count = (g, id) =>
      g.ids().filter((x) => Number(x) === Number(id)).length,
    full = (g) => g.max != null && g.ids().length >= g.max;
  const multi = (g) => g.max != null || g.copies != null,
    capped = (g, id) => g.copies != null && count(g, id) >= g.copies;
  // Adds a card (one more copy in a multi group), or takes it out of a one-copy group.
  const toggle = (g, id) => {
    if (multi(g)) {
      if (full(g) || capped(g, id)) return;
      g.add(Number(id));
    } else if (has(g, id)) g.remove(Number(id));
    else g.add(Number(id));
    onChange();
    draw();
  };
  const takeOne = (g, id) => {
    g.remove(Number(id));
    onChange();
    draw();
  };
  const movable = groups.length > 1 && !groups.some(multi);
  let dragged = null; // {g, id}
  const moveTo = (to) => {
    const d = dragged;
    dragged = null;
    if (!d || d.g === to || has(to, d.id)) return;
    if (move) move(d.id, d.g, to);
    else {
      to.add(d.id);
      d.g.remove(d.id);
    }
    onChange();
    draw();
  };
  // Pointer dragging (drag.js), not the browser's drag and drop: it works on buttons in every browser, with a finger (hold
  // the card a moment, then drag) and with the wheel or a list edge scrolling. The list under the card lights up.
  const groupAt = (x, y) => {
    const box = document.elementFromPoint(x, y)?.closest(".cp-group");
    return box && root.contains(box) ? box : null;
  };
  const dragTile = (t, g, id) => {
    if (!movable) return t;
    t.classList.add("cp-drag");
    return pointerDrag(t, {
      className: "cp-ghost",
      ghost: (x) => {
        const c = x.cloneNode(true);
        c.className = "cp-card";
        return c;
      },
      targetAt: (x, y) => {
        const box = groupAt(x, y);
        return box && box !== t.closest(".cp-group") ? box : null;
      },
      onDrop: (box) => {
        const to = groups[Number(box.dataset.group)];
        if (!to) return;
        dragged = { g, id };
        moveTo(to);
      },
    });
  };
  const dropZone = (box, g) => {
    box.dataset.group = String(groups.indexOf(g));
    return box;
  };
  // The left/first pane: the cards already in each group.
  function chosen() {
    // hideEmpty: a group listed only once it holds a card (the test duel's many zones).
    // Search the chosen cards (a big pack is hard to scan): shown once there are more than a few.
    const total = new Set(groups.flatMap((g) => g.ids().map(Number))).size;
    const find =
      total > 8
        ? el("input", {
            type: "search",
            class: "cp-find",
            placeholder: "Find in the chosen cards",
            "aria-label": "Find in the chosen cards",
            value: state.find,
          })
        : null;
    if (find)
      find.oninput = () => {
        state.find = find.value;
        const at = find.selectionStart;
        draw();
        const f = root.querySelector(".cp-find");
        f?.focus();
        f?.setSelectionRange(at, at);
      };
    return el(
      "section",
      { class: "cp-chosen" },
      find,
      ...groups
        .filter((g) => !g.hideEmpty || g.ids().length)
        .map((g) => {
          const fq = state.find.trim().toLowerCase();
          const all = [...new Set(g.ids().map(Number))],
            ids = all
              .filter((id) => {
                const c = cards.get(id);
                return !fq || (c ? matches(c, fq) : String(id) === fq);
              })
              .sort((a, b) => {
                const x = cards.get(a),
                  y = cards.get(b);
                return x && y
                  ? typeOrder(x.type) - typeOrder(y.type) ||
                      x.name.localeCompare(y.name)
                  : a - b;
              });
          const grid = el(
            "div",
            { class: "cp-grid" },
            ...ids.map((id) => {
              const c = cards.get(id) || {
                id,
                name: `Unknown card ${id}`,
                type: "",
              };
              const n = count(g, id);
              return dragTile(
                tile(c, {
                  title: multi(g)
                    ? `Take one ${c.name} out`
                    : movable
                      ? `Take ${c.name} out (or drag it to another list)`
                      : `Take ${c.name} out`,
                  onclick: () => (multi(g) ? takeOne(g, id) : toggle(g, id)),
                  badge: n > 1 ? "×" + n : "",
                  lazy,
                }),
                g,
                id,
              );
            }),
          );
          return dropZone(
            el(
              "div",
              { class: "cp-group" },
              el(
                "h4",
                {},
                el("span", { text: g.label }),
                el("small", {
                  class: "muted",
                  text:
                    g.max != null
                      ? `${g.ids().length} of ${g.max} · tap one to take a copy out`
                      : g.copies != null
                        ? `${g.ids().length} card${g.ids().length === 1 ? "" : "s"} · up to ${g.copies} of each · tap one to take a copy out`
                        : `${all.length} card${all.length === 1 ? "" : "s"}${fq ? ` · ${ids.length} found` : ""} · tap one to take it out${movable ? ", drag it to move it" : ""}`,
                }),
              ),
              ids.length
                ? grid
                : el("p", {
                    class: "muted",
                    text: all.length
                      ? "No card here matches the search."
                      : empty,
                  }),
            ),
            g,
          );
        }),
    );
  }
  // The right/second pane: every card, filtered, sorted and paged, each with one add button per group.
  function pool() {
    const q = state.q.trim().toLowerCase();
    const lvl = state.level === "" ? null : Number(state.level);
    const list = [...cards.values()]
      .filter(
        (c) =>
          (!state.kind || typeBit(c.type) === state.kind) &&
          matches(c, q) &&
          (!state.attr || c.attribute === state.attr) &&
          (!state.race || c.race === state.race) &&
          (lvl == null || (typeBit(c.type) === 1 && Number(c.level) === lvl)) &&
          (!state.from || (state.from === "mod") === !!c.mod) &&
          (!state.unchosen || !groups.some((g) => has(g, c.id))),
      )
      .sort((a, b) => {
        const k = state.sort,
          d = state.dir;
        const v =
          k === "name"
            ? a.name.localeCompare(b.name)
            : k === "type"
              ? typeOrder(a.type) - typeOrder(b.type) ||
                a.name.localeCompare(b.name)
              : (Number(a[k]) || 0) - (Number(b[k]) || 0) ||
                a.name.localeCompare(b.name);
        return v * d;
      });
    // One button per group under each card; groups with a row (the test duel's You / Opp.) get compact rows of short labels.
    // `sign` false drops the +/- prefix (compact rows).
    const addButton = (g, c, text, sign = true) => {
      const on = has(g, c.id);
      if (multi(g)) {
        const n = count(g, c.id);
        return el(
          "button",
          {
            type: "button",
            class: n ? "on" : "",
            disabled: full(g) || capped(g, c.id),
            title: full(g)
              ? `${g.label} is full (${g.max})`
              : capped(g, c.id)
                ? `${g.copies} copies at most`
                : `Add a copy to ${g.label}`,
            onclick: () => toggle(g, c.id),
          },
          el("span", { text: (sign ? "+" : "") + text + (n ? " ×" + n : "") }),
        );
      }
      return el(
        "button",
        {
          type: "button",
          class: on ? "on" : "",
          title: on ? `Take it out of ${g.label}` : `Add it to ${g.label}`,
          onclick: () => toggle(g, c.id),
        },
        el("span", { text: (sign ? (on ? "− " : "+ ") : "") + text }),
      );
    };
    const rows = [...new Set(groups.map((g) => g.row).filter(Boolean))];
    // Three buttons a line; a row's further lines start with an empty label cell.
    const addButtons = (c) =>
      rows.length
        ? el(
            "div",
            { class: "cp-adds cp-rows" },
            ...rows.flatMap((row) =>
              groups
                .filter((g) => g.row === row)
                .flatMap((g, i) => [
                  ...(i % 3
                    ? []
                    : [el("span", { class: "cp-row", text: i ? "" : row })]),
                  addButton(g, c, g.short || g.label, false),
                ]),
            ),
          )
        : el(
            "div",
            { class: "cp-adds" },
            ...groups.map((g) =>
              addButton(g, c, groups.length > 1 ? g.label : ""),
            ),
          );
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    state.page = Math.min(state.page, pages - 1);
    const search = el("input", {
      type: "search",
      placeholder: "Name, ID or card text",
      "aria-label": "Search cards",
      value: state.q,
    });
    search.oninput = () => {
      state.q = search.value;
      state.page = 0;
      // The redraw makes a new box: give it the focus and the caret back.
      const at = search.selectionStart;
      draw();
      const s = root.querySelector(".cp-search input");
      s.focus();
      s.setSelectionRange(at, at);
    };
    const kind = el(
      "select",
      { "aria-label": "Card type" },
      ...TYPES.map(([v, t]) => el("option", { value: String(v), text: t })),
    );
    kind.value = String(state.kind);
    kind.onchange = () => {
      state.kind = Number(kind.value);
      state.page = 0;
      draw();
    };
    const sort = el(
      "select",
      { "aria-label": "Sort cards" },
      ...SORTS.map(([v, t]) => el("option", { value: v, text: t })),
    );
    sort.value = state.sort;
    sort.onchange = () => {
      state.sort = sort.value;
      state.page = 0;
      draw();
    };
    const dir = el(
      "button",
      {
        type: "button",
        title: "Reverse the order",
        onclick: () => {
          state.dir *= -1;
          draw();
        },
      },
      icon(state.dir === 1 ? "up" : "down"),
    );
    // Finer filters, under a Filters button (lit while any is on).
    const pick = (label, key, opts) => {
      const s = el(
        "select",
        { "aria-label": label },
        ...opts.map(([v, t]) => el("option", { value: String(v), text: t })),
      );
      s.value = String(state[key]);
      s.onchange = () => {
        state[key] = s.value;
        state.page = 0;
        draw();
      };
      return s;
    };
    const fine =
      ["attr", "race", "level", "from"].filter((k) => state[k] !== "").length +
      (state.unchosen ? 1 : 0);
    const moreBtn = el(
      "button",
      {
        type: "button",
        class: fine ? "on" : "",
        title: "More filters: Attribute, Type, Level, the mod's own cards",
        onclick: () => {
          state.more = !state.more;
          draw();
        },
      },
      el("span", { text: fine ? `Filters (${fine})` : "Filters" }),
    );
    const unchosen = el("input", { type: "checkbox" });
    unchosen.checked = state.unchosen;
    unchosen.onchange = () => {
      state.unchosen = unchosen.checked;
      state.page = 0;
      draw();
    };
    const filters = state.more
      ? el(
          "div",
          { class: "cp-filters" },
          pick("Attribute", "attr", [
            ["", "Any Attribute"],
            ...ATTRS.map((a) => [a, a]),
          ]),
          pick("Monster Type", "race", [
            ["", "Any Type"],
            ...RACES.map((r) => [r, r]),
          ]),
          pick("Level", "level", [
            ["", "Any Level"],
            ...Array.from({ length: 12 }, (_, i) => [i + 1, `Level ${i + 1}`]),
          ]),
          pick("Cards from", "from", [
            ["", "Game and mod cards"],
            ["game", "Game cards"],
            ["mod", "This mod's cards"],
          ]),
          el(
            "label",
            { class: "cp-check" },
            unchosen,
            el("span", { text: "Not chosen yet" }),
          ),
          fine
            ? el(
                "button",
                {
                  type: "button",
                  onclick: () => {
                    Object.assign(state, {
                      attr: "",
                      race: "",
                      level: "",
                      from: "",
                      unchosen: false,
                      page: 0,
                    });
                    draw();
                  },
                },
                el("span", { text: "Clear" }),
              )
            : null,
        )
      : null;
    const grid = el(
      "div",
      { class: "cp-grid cp-pool-grid" },
      ...list.slice(state.page * PAGE, (state.page + 1) * PAGE).map((c) =>
        tile(c, {
          title: `${c.name} (${c.id})`,
          onclick: () => groups.length === 1 && toggle(groups[0], c.id),
          badge: groups
            .filter((g) => has(g, c.id))
            .map((g) => {
              const n = count(g, c.id);
              return (
                (g.badge || g.short || g.label[0]) + (n > 1 ? "×" + n : "")
              );
            })
            .join(" "),
          extra: addButtons(c),
          lazy,
        }),
      ),
    );
    return el(
      "section",
      { class: "cp-pool" },
      el("div", { class: "cp-search" }, search, kind, sort, dir, moreBtn),
      filters,
      grid,
      el(
        "div",
        { class: "cp-pages" },
        el(
          "button",
          {
            type: "button",
            disabled: !state.page,
            onclick: () => {
              state.page--;
              draw();
            },
          },
          el("span", { text: "‹" }),
        ),
        el("span", {
          text: `${state.page + 1}/${pages} · ${list.length} cards`,
        }),
        el(
          "button",
          {
            type: "button",
            disabled: state.page >= pages - 1,
            onclick: () => {
              state.page++;
              draw();
            },
          },
          el("span", { text: "›" }),
        ),
      ),
    );
  }
  // Redraws the whole picker; keeps the scroll position of both lists.
  function draw() {
    const scroll = [...root.querySelectorAll(".cp-chosen,.cp-pool-grid")].map(
      (e) => e.scrollTop,
    );
    const total = groups.some((g) => g.max != null)
      ? groups.reduce((n, g) => n + g.ids().length, 0)
      : new Set(groups.flatMap((g) => g.ids().map(Number))).size;
    const tabs = el(
      "div",
      { class: "cp-tabs", role: "tablist" },
      el(
        "button",
        {
          type: "button",
          class: state.pane === "chosen" ? "on" : "",
          onclick: () => {
            state.pane = "chosen";
            draw();
          },
        },
        el("span", { text: `Chosen (${total})` }),
      ),
      el(
        "button",
        {
          type: "button",
          class: state.pane === "pool" ? "on" : "",
          onclick: () => {
            state.pane = "pool";
            draw();
          },
        },
        el("span", { text: "All cards" }),
      ),
    );
    lazy.reset();
    root.replaceChildren(
      tabs,
      el(
        "div",
        { class: "cp-panes", "data-pane": state.pane },
        chosen(),
        pool(),
      ),
    );
    [...root.querySelectorAll(".cp-chosen,.cp-pool-grid")].forEach((e, i) => {
      e.scrollTop = scroll[i] || 0;
    });
  }
  draw();
  return root;
}
