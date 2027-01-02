// "Run timeline" page (timeline.json; the game's run_timeline.py, user 2026-12-13: "allow players to edit the structure of
// runs with their mods ... how many duels it takes to finish, and which decks and duelists can be encountered in each duel
// ... a way to edit each point in the timeline and create their own timeline"; then "[Draft opening packs] - [Choose
// opponent] - [Duel] - [Choose Opponent] - [Duel] - [Shop] - [Boss opponent] - etc." and "also allow for using code in any
// of these moments"). A timeline is a list of screens in order: the opening packs, opponent choices, duels (tier, boss, who
// can come, their decks, what happens when it starts, is won or lost), shops, packs to open, events and menus, and each
// can run code. "default" plays for every run; a mode can play its own (Modes page, "Run timeline").
// The pickers and rule editors come from schemas.js, like the Modes page's.
import { project, CHECKS } from "../store.js";
import { depMenus, isDepMenu } from "../deps.js";
import { el, form } from "../form.js";

const TIERS = [
  ["0", "Opening duel (the tutorial opponents)"],
  ["1", "Tier 1"],
  ["2", "Tier 2"],
  ["3", "Tier 3"],
];
// A duel is the empty choice: duel stops need no "type".
const KINDS = [
  ["choose", "Choose opponent"],
  ["shop", "Shop"],
  ["packs", "Open packs"],
  ["event", "Event"],
  ["menu", "Menu"],
];
const NAMES = {
  duel: "Duel",
  choose: "Choose opponent",
  shop: "Shop",
  packs: "Open packs",
  event: "Event",
  menu: "Menu",
};
const SHORT = { choose: "Choose", packs: "Packs" };
const kindOf = (s) => s?.type || "duel";
const defaultTier = (n) => (n === 0 ? 0 : Math.min(3, Math.floor(n / 3) + 1));
// Written screen by screen (shop or choose stops): only then does a duel lack a shop or a choice when none comes before it.
const byScreens = (t) =>
  (t.stops || []).some((s) => ["shop", "choose"].includes(kindOf(s)));
// The game's own run, as a timeline to start from: the opening packs, then 9 duels with a boss every third one, each
// with its opponent choice, and a shop between duels.
const gameRun = () => [
  { type: "packs" },
  ...Array.from({ length: 9 }, (_, i) => [
    ...(i ? [{ type: "shop" }] : []),
    { type: "choose" },
    (i + 1) % 3 === 0 ? { boss: true } : {},
  ]).flat(),
];
const codePath = (ext) => () => {
  let n = 1;
  while (project.text[`timeline/stop-${n}${ext}`] != null) n++;
  return `timeline/stop-${n}${ext}`;
};
const STOP_PY =
  "# Runs once when the run reaches this stop (players are asked to trust the mod).\n# run: the run (run['lp'], run['gold'] = coins, run['artifacts'] = relic keys, run['pool'] = card IDs, run['round']...)\n# info: {'when': 'stop', 'stop': its place in the timeline (0 first), 'type', 'name', 'code', 'timeline', 'duel' (the duel ahead), 'loop'}\ndef apply(run, info):\n    run['gold'] += 10\n";
const DUEL_PY =
  "# Runs as this duel is set up, like the Python of a \"When the duel starts\" rule (players are asked to trust the mod).\n# run: the run; info: what the duel start knows (lp, enemy_lp, hand, enemy_hand are read back from it)\ndef apply(run, info):\n    info['enemy_lp'] = info.get('enemy_lp', 8000) + 500\n";
const DUEL_LUA =
  "-- Runs in this duel only. Player 0 is the player, 1 the opponent.\nDuel.Recover(0,500,REASON_EFFECT)\n";

// A checkbox whose missing value means `def` (only the other value is written).
function flag(key, label, def, hint, changed) {
  return {
    key: "_" + key,
    type: "custom",
    render: (obj) => {
      const box = el("input", { type: "checkbox" });
      box.checked = obj[key] ?? def;
      box.onchange = () => {
        if (box.checked === def) delete obj[key];
        else obj[key] = box.checked;
        changed();
      };
      return el(
        "div",
        { class: "field field-bool field-inline" },
        box,
        el("label", { text: label }),
        hint ? el("small", { class: "hint", text: hint }) : null,
      );
    },
  };
}

// The run at a glance: one chip per screen, bosses marked, a ⚙ on stops that run code.
function strip(t) {
  let n = 0;
  const screens = byScreens(t);
  const chips = (t.stops || []).map((s, i) => {
    const kind = kindOf(s),
      code = s.code || s.python || s.lua ? " ⚙" : "";
    if (kind !== "duel") {
      const opening = kind === "packs" && i === 0 && !s.packs?.length;
      const what =
        kind === "menu"
          ? `Menu: ${s.menu || "?"}`
          : kind === "packs"
            ? s.packs?.length
              ? `Open ${s.packs.join(", ")}`
              : opening
                ? "The opening packs"
                : "Open packs: none picked"
            : NAMES[kind];
      return el("span", {
        class: "chip timeline-chip timeline-" + kind,
        title: what + (s.name ? ` · ${s.name}` : ""),
        text: (opening ? "Opening packs" : SHORT[kind] || NAMES[kind]) + code,
      });
    }
    const d = n++,
      tier = s.tier ?? defaultTier(d),
      noShop = !screens && s.shop === false;
    return el("span", {
      class: "chip timeline-chip timeline-duel" + (s.boss ? " boss" : ""),
      title: `${s.name ? s.name + " · " : ""}Tier ${tier}${noShop ? " · no shop" : ""}`,
      text: `${s.boss ? "Boss " : "Duel "}${d + 1}${noShop ? " ·" : ""}${code}`,
    });
  });
  const bosses = (t.stops || []).filter(
    (s) => kindOf(s) === "duel" && s.boss,
  ).length;
  return el(
    "div",
    { class: "field wide" },
    el("label", {
      text: `${n} duel${n === 1 ? "" : "s"}, ${bosses} boss${bosses === 1 ? "" : "es"}`,
    }),
    chips.length
      ? el("div", { class: "chips timeline-strip" }, ...chips)
      : el("span", { class: "muted", text: "No stops yet." }),
    el("small", {
      class: "hint",
      text: screens
        ? "A duel has a shop only when a Shop comes before it, and a choice of opponents only when Choose opponent comes right before it (else the one opponent it brings). ⚙: runs code."
        : 'No Shop or Choose opponent stops: every duel gets the game\'s shop and opponent choice (a "·": no shop before it). Add them to write the run screen by screen. ⚙: runs code.',
    }),
  );
}

const menuOptions = () => [
  ...Object.keys(project.files["menus.json"]?.menus || {})
    .filter((k) => !k.startsWith("_"))
    .map((k) => [k, project.files["menus.json"].menus[k]?.title || k]),
  ...depMenus(),
];
// Timeline ids, for the default and for modes (Modes page "Run timeline").
export const timelineOptions = () =>
  (project.files["timeline.json"]?.timelines || [])
    .filter((t) => t.id)
    .map((t) => [t.id, t.name || t.id]);

// helpers from schemas.js: {group, doFields, WHEN, opponents, packs, relics, shopCategoryOptions, deckOptions, fillField,
// ACTION, actionTitle, actionIcon, changed}
export function timelineEditor(h) {
  const { changed } = h,
    isDuel = (s) => kindOf(s) === "duel";
  const whenGroup = (key, when, label) => ({
    key: "_" + key,
    type: "custom",
    show: isDuel,
    render: (s, rerender) => {
      const box = h.group(label, () => h.doFields(when))(s, rerender, key);
      // An empty "do" is left out of the file.
      if (s[key] && !Object.keys(s[key]).length) delete s[key];
      return box;
    },
  });
  const stopFields = [
    // "type": "duel" is the same as no type (the menu's empty choice).
    {
      key: "_type",
      type: "custom",
      render: (s) => {
        if (s.type === "duel") delete s.type;
        return el("span", { hidden: true });
      },
    },
    {
      key: "type",
      label: "Stop",
      type: "select",
      options: KINDS,
      rerender: true,
      empty: "Duel",
      hint: "Stops between two duels come in order: the ones up to a Shop when the player gets there, the rest when they leave it for the opponent screen. Choose opponent goes right before its duel.",
    },
    {
      key: "name",
      label: "Name (shown on the opponent screen)",
      type: "text",
      placeholder: "The Bridge of Souls",
      show: isDuel,
    },
    // Duels.
    { type: "section", label: "The duel", icon: "boss", show: isDuel },
    {
      key: "boss",
      label: "Boss duel",
      type: "bool",
      show: isDuel,
      hint: "One opponent, the boss reveal and music, boss curses and boss rewards.",
    },
    {
      key: "tier",
      label: "Opponents and decks of",
      type: "select",
      show: isDuel,
      empty: "The game's tier for this place",
      options: TIERS,
      numeric: true,
      hint: "Which opponents can come and which of their decks they play. Endless loops play Tier 4 as usual.",
    },
    {
      key: "curses",
      label: "Boss curses",
      type: "number",
      min: 0,
      max: 10,
      show: (s) => isDuel(s) && !!s.boss,
      placeholder: "The game's count",
      hint: "0 to 10. Empty: 1 for the first boss, 2 for the second, 3 after that.",
    },
    {
      key: "heal",
      label: "LP healed before this duel",
      type: "number",
      show: isDuel,
      hint: "Below 0 takes LP away (never below 1).",
    },
    { type: "section", label: "Who can come", icon: "duelist", show: isDuel },
    {
      key: "opponents",
      label: "Only these opponents",
      type: "chips",
      options: h.opponents,
      addLabel: "Add an opponent…",
      empty: "Any of the tier",
      show: isDuel,
    },
    {
      key: "add",
      label: "Add",
      type: "chips",
      options: h.opponents,
      addLabel: "Add an opponent…",
      show: isDuel,
    },
    {
      key: "remove",
      label: "Remove",
      type: "chips",
      options: h.opponents,
      addLabel: "Take out an opponent…",
      show: isDuel,
    },
    {
      key: "count",
      label: "Opponents on the screen (1-8)",
      type: "number",
      min: 1,
      max: 8,
      show: isDuel,
      hint: "The game shows 5. A boss duel keeps its one boss.",
    },
    {
      key: "reveal",
      label: "Always revealed",
      type: "bool",
      show: isDuel,
      hint: "Every opponent is shown without paying to reveal them.",
    },
    { ...h.fillField, show: isDuel },
    {
      key: "decks",
      label: "Decks in this duel",
      type: "map",
      keyLabel: "Opponent",
      keyOptions: h.opponents,
      addLabel: "Give an opponent another deck",
      show: isDuel,
      value: { label: "Deck", type: "select", options: () => h.deckOptions() },
    },
    {
      key: "rewards",
      label: "Fixed rewards",
      type: "map",
      keyLabel: "Opponent",
      keyOptions: h.opponents,
      addLabel: "Fix an opponent's rewards",
      show: isDuel,
      fields: [
        {
          key: "category",
          label: "Shop boost (category)",
          type: "select",
          empty: "Random",
          options: h.shopCategoryOptions,
        },
        {
          key: "pack",
          label: "Guaranteed pack",
          type: "select",
          empty: "Random",
          options: h.packs,
        },
        {
          key: "relic",
          label: "Guaranteed relic",
          type: "select",
          empty: "Random",
          options: () => [["none", "No relic"], ...h.relics()],
        },
      ],
    },
    { type: "section", label: "What happens", icon: "rule", show: isDuel },
    whenGroup("start", "duel_start", "When the duel starts"),
    whenGroup("won", "duel_won", "When the duel is won"),
    whenGroup("lost", "duel_lost", "When the duel is lost"),
    // Events and menus.
    {
      key: "do",
      label: "Do",
      type: "custom",
      show: (s) => kindOf(s) === "event",
      render: (s, rerender) =>
        form(
          [
            {
              key: "do",
              label: "Do",
              type: "list",
              itemLabel: "Action",
              addLabel: "Add an action",
              fields: h.ACTION("event"),
              title: h.actionTitle,
              itemIcon: h.actionIcon,
            },
          ],
          s,
          rerender,
        ),
    },
    {
      key: "menu",
      label: "Opens the menu",
      type: "select",
      show: (s) => kindOf(s) === "menu",
      options: menuOptions,
      empty: "—",
      hint: "Make menus on the Menus page (Screens & events): texts, pictures, buttons with rewards, a card trader.",
    },
    {
      key: "packs",
      label: "Packs to open",
      type: "chips",
      options: h.packs,
      addLabel: "Add a pack…",
      show: (s) => kindOf(s) === "packs",
      hint: "Opened one after the other; their cards go to the card pool. As the first stop this is the run's opening packs (every run drafts from them), and packs here are opened on top.",
    },
    {
      key: "name",
      label: "Name",
      type: "text",
      show: (s) => !isDuel(s),
      placeholder: "The Bazaar",
      hint: "For you and your code (a duel's name shows on its opponent screen).",
    },
    // Code at any stop (players are asked to trust the mod).
    { type: "section", label: "Code", icon: "code" },
    {
      key: "code",
      label: "Name for code/main.js",
      type: "text",
      placeholder: "market",
      hint: "code/main.js hears of every stop: api.on('stop', s => { if (s.code === 'market') ... }) (s also has type, index, name, timeline, duel, loop and run). A duel when it starts, the rest when the player reaches them.",
    },
    {
      key: "python",
      label: "Python (code)",
      type: "code",
      pathKey: "python",
      ext: ".py",
      newPath: codePath(".py"),
      template: () => STOP_PY,
      placeholder: "timeline/stop-1.py",
      show: (s) => !isDuel(s),
      hint: "Its apply(run, info) runs once when the run reaches this stop: coins, cards, relics, anything in the run.",
    },
    {
      key: "python",
      label: "Python as the duel is set up (code)",
      type: "code",
      pathKey: "python",
      ext: ".py",
      newPath: codePath(".py"),
      template: () => DUEL_PY,
      placeholder: "timeline/stop-1.py",
      show: isDuel,
      hint: 'Like the Python of a "When the duel starts" rule, for this duel only.',
    },
    {
      key: "lua",
      label: "Lua in this duel (code)",
      type: "code",
      pathKey: "lua",
      newPath: codePath(".lua"),
      template: () => DUEL_LUA,
      placeholder: "timeline/stop-1.lua",
      show: isDuel,
      hint: "EDOPro Lua loaded at the start of this duel only.",
    },
  ];
  const title = (s, v, stops) => {
    const kind = kindOf(s);
    const code = s.code || s.python || s.lua ? " · ⚙ code" : "";
    if (kind === "event")
      return `Event${s.do?.length ? ` · ${s.do.length} action${s.do.length === 1 ? "" : "s"}` : ""}${s.name ? ` · ${s.name}` : ""}${code}`;
    if (kind === "menu") return `Menu · ${s.menu || "none picked"}${code}`;
    if (kind === "packs")
      return `${s.packs?.length ? `Open packs · ${s.packs.join(", ")}` : "Opening packs"}${code}`;
    if (kind !== "duel")
      return `${NAMES[kind]}${s.name ? ` · ${s.name}` : ""}${code}`;
    return `${s.boss ? "Boss duel" : "Duel"}${s.name ? ` · ${s.name}` : ""}${code}`;
  };
  const timelineFields = [
    { key: "name", label: "Name", type: "text", placeholder: "Storm Gauntlet" },
    {
      key: "id",
      label: "Timeline ID",
      type: "text",
      placeholder: "gauntlet",
      hint: '1-40 lowercase letters, digits, - or _. Modes and rules ("Only when: Timeline") use it.',
    },
    { key: "description", label: "Description", type: "textarea" },
    flag(
      "endless",
      "Endless Mode is offered after a won run",
      true,
      "Endless loops play the whole timeline again with Tier 4 opponents.",
      changed,
    ),
    flag(
      "unlocks",
      "Counts for the game's achievements and unlocks",
      true,
      "Off: like Easy mode.",
      changed,
    ),
    { key: "_strip", type: "custom", render: (t) => strip(t) },
    {
      key: "_start",
      type: "custom",
      render: (t, rerender) =>
        t.stops?.length
          ? el("span")
          : el(
              "div",
              { class: "row wrap" },
              el("button", {
                type: "button",
                class: "primary",
                text: "Start from the game's run (9 duels)",
                onclick: () => {
                  t.stops = gameRun();
                  changed();
                  rerender();
                },
              }),
            ),
    },
    {
      key: "stops",
      label: "Screens, in order",
      icon: "route",
      type: "list",
      itemLabel: "Stop",
      addLabel: "Add a stop",
      make: () => ({}),
      fields: stopFields,
      title: (s, v) => `${v + 1}. ${title(s)}`,
      itemIcon: (s) =>
        ({
          duel: s.boss ? "boss" : "duelist",
          menu: "menu",
          shop: "coin",
          packs: "pack",
          choose: "duelist",
        })[kindOf(s)] || "event",
      rowClass: (s) => "timeline-" + kindOf(s) + (s.boss ? " boss" : ""),
    },
  ];
  return {
    id: "timeline",
    title: "Run timeline",
    icon: "route",
    file: "timeline.json",
    fields: [
      {
        key: "_intro",
        type: "custom",
        render: () =>
          el("p", {
            class: "hint wide",
            text: "A timeline is a whole run, screen by screen: the opening packs, each opponent choice and duel (which are bosses, who can come and with which decks), shops, packs to open, events and menus, in the order you put them. Any stop can run code. The default timeline plays in every run; a mode can play its own (Modes page).",
          }),
      },
      {
        key: "default",
        label: "Every run plays",
        type: "select",
        empty: "The game's own run (9 duels)",
        options: timelineOptions,
        hint: "Modes with their own timeline play that one instead.",
      },
      {
        key: "timelines",
        label: "Timelines",
        icon: "route",
        type: "list",
        itemLabel: "Timeline",
        addLabel: "Add a timeline",
        make: () => ({ stops: gameRun() }),
        fields: timelineFields,
        title: (t) => `${t.name || "New timeline"} · ${t.id || "no ID"}`,
        copy: (t) => {
          const c = structuredClone(t);
          c.id = (t.id || "timeline") + "-copy";
          c.name = (t.name || "Timeline") + " (copy)";
          return c;
        },
      },
    ],
  };
}

// Checks before export (store.js CHECKS).
function checkTimelines(files, err, warn) {
  const data = project.files["timeline.json"];
  if (!data) return;
  const seen = new Set(),
    menus = project.files["menus.json"]?.menus || {};
  for (const t of data.timelines || []) {
    const where = `Run timeline "${t.name || t.id || "a timeline"}"`;
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(t.id || ""))
      err(`${where} needs an ID of 1-40 lowercase letters, digits, - or _.`);
    else if (seen.has(t.id))
      err(`${where}: two timelines have the ID "${t.id}".`);
    seen.add(t.id);
    const stops = t.stops || [],
      duels = stops.filter((s) => kindOf(s) === "duel");
    if (!duels.length) err(`${where} needs at least one duel.`);
    if (duels.length > 60) err(`${where} has more than 60 duels.`);
    let seenDuel = false,
      shops = 0;
    stops.forEach((s, i) => {
      const kind = kindOf(s),
        at = `${where}, stop ${i + 1}`;
      if (kind === "menu" && !s.menu) err(`${at}: pick the menu it opens.`);
      else if (kind === "menu" && !menus[s.menu] && !isDepMenu(s.menu))
        warn(`${at}: the menu "${s.menu}" is not on the Menus page.`);
      if (kind === "event" && !(s.do || []).length && !s.code && !s.python)
        err(`${at}: an event needs at least one action (or code).`);
      if (kind === "packs" && !(s.packs || []).length && i > 0)
        err(
          `${at}: pick the packs to open (only the first stop, the opening packs, can have none).`,
        );
      if (kind === "duel") {
        seenDuel = true;
        shops = 0;
      }
      if (kind === "shop") {
        if (!seenDuel)
          err(
            `${at}: a shop comes after a duel (the run starts with the opening packs and their deck).`,
          );
        else if (++shops > 1) err(`${at}: one shop between two duels.`);
        else if (!stops.slice(i + 1).some((x) => kindOf(x) === "duel"))
          err(`${at}: a shop needs a duel after it.`);
      }
      if (kind === "choose" && kindOf(stops[i + 1]) !== "duel")
        err(`${at}: Choose opponent goes right before its duel.`);
      for (const key of ["python", "lua"])
        if (s[key] && project.text[s[key]] == null)
          warn(`${at}: the file ${s[key]} is not in the mod.`);
    });
    if (duels.length && !duels.some((s) => s.boss))
      warn(`${where} has no boss duel.`);
  }
  if (data.default && !seen.has(data.default))
    err(
      `Run timeline: "Every run plays" names "${data.default}", which is not one of the timelines.`,
    );
  for (const m of project.files["modes.json"]?.modes || [])
    if (m.timeline && !seen.has(m.timeline))
      err(
        `Modes: "${m.name || m.id}" plays the timeline "${m.timeline}", which is not on the Run timeline page.`,
      );
}
CHECKS.push(checkTimelines);
