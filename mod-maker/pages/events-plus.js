// Mod Maker fields for the game's Mod Maker batch 2, group B (2026-12-09): rewards in events, menu buttons and run
// rules; more moments and in-duel events; more conditions; mod options; duel feats; boss intros; boss and Challenge
// Level curses. schemas.js builds its pages with these (game: mod_events.py, mod_feats.py, android/web/src/mods/mod-events.js).
// deps: {el, range, amount, picture, sound, changed, project, game, relics, packs}
// `deps` is the helper bag schemas.js passes in (see above); returns the field lists and tables schemas.js builds its Events, Run rules, menu button, boss, Challenge Level, Mod info and Duel feats pages from.
// Upper limits of the number boxes: cards a menu button takes in a trade, random cards it gives, cards an in-duel
// event draws.
const MAX_TRADED_CARDS = 20;
const MAX_RANDOM_CARDS = 30;
const MAX_EVENT_DRAW = 5;

export function eventsPlus(deps) {
  const { el } = deps;
  // [key, name] of every curse a mod can name: the game's (game.curses) and this mod's curses.json "add" entries.
  const curseOptions = () => [
    ...(deps.game().curses || []).map((curse) => [curse.key, curse.name]),
    ...(deps.project.files["curses.json"]?.add || [])
      .filter((curse) => curse.key)
      .map((curse) => [curse.key, `${curse.name || curse.key} (this mod)`]),
  ];
  // The options the mod declares in mod.json "options" (see lib/mod-options.js for the format).
  const modOptions = () =>
    (deps.project.files["mod.json"]?.options || []).filter(
      (option) => option?.id,
    );
  // Variables (mod.json "variables"; 电狗 on Discord, Dec 11: "variables for the modmaker"): game android/web/mod-options.js.
  const modVars = () =>
    (deps.project.files["mod.json"]?.variables || []).filter(
      (variable) => variable?.id,
    );
  const varPick = (value, empty) => {
    const list = modVars(),
      pick = el(
        "select",
        { "aria-label": "Variable" },
        el("option", {
          value: "",
          text: list.length ? empty : "No variables yet (Mod info page)",
        }),
        ...list.map((variable) =>
          el("option", {
            value: variable.id,
            text: `${variable.label || variable.id}${variable.keep ? " (kept)" : ""}`,
          }),
        ),
      );
    pick.value = value || "";
    return pick;
  };
  // "Only when": {"var": {"name", "min", "max"}}.
  const varCondition = {
    key: "var",
    label: "A variable is",
    type: "custom",
    render: (obj) => {
      const current =
        obj.var && !Array.isArray(obj.var) && typeof obj.var === "object"
          ? obj.var
          : {};
      const pick = varPick(current.name, "—"),
        min = el("input", {
          type: "number",
          placeholder: "at least",
          value: current.min ?? "",
        }),
        max = el("input", {
          type: "number",
          placeholder: "at most",
          value: current.max ?? "",
        });
      const update = () => {
        if (!pick.value) {
          delete obj.var;
          deps.changed();
          return;
        }
        const condition = { name: pick.value };
        if (min.value !== "") condition.min = Number(min.value);
        if (max.value !== "") condition.max = Number(max.value);
        obj.var = condition;
        deps.changed();
      };
      pick.onchange = min.oninput = max.oninput = update;
      return el(
        "div",
        { class: "field" },
        el("label", { text: "A variable is" }),
        el("div", { class: "row" }, pick, min, max),
        el("small", {
          class: "hint",
          text: 'Both numbers can stay empty for "any value"; the same number twice means exactly that.',
        }),
      );
    },
  };
  // Actions: {"var": {"name", "add": n}} or {"var": {"name", "set": n}}.
  const varAction = {
    key: "var",
    label: "Change a variable",
    type: "custom",
    render: (obj) => {
      const current =
        obj.var && !Array.isArray(obj.var) && typeof obj.var === "object"
          ? obj.var
          : {};
      const pick = varPick(current.name, "—"),
        how = el(
          "select",
          { "aria-label": "How" },
          el("option", { value: "add", text: "add (less than 0: take away)" }),
          el("option", { value: "set", text: "set to" }),
        );
      how.value = "set" in current ? "set" : "add";
      const amount = el("input", {
        type: "number",
        placeholder: "1",
        value: current.set ?? current.add ?? "",
      });
      const update = () => {
        if (!pick.value) {
          delete obj.var;
          deps.changed();
          return;
        }
        obj.var = {
          name: pick.value,
          [how.value]:
            amount.value === ""
              ? how.value === "add"
                ? 1
                : 0
              : Number(amount.value),
        };
        deps.changed();
      };
      pick.onchange = how.onchange = amount.oninput = update;
      return el(
        "div",
        { class: "field wide" },
        el("label", { text: "Change a variable" }),
        el("div", { class: "row" }, pick, how, amount),
        el("small", {
          class: "hint",
          text: 'Texts show a variable with {var:its_id}, e.g. "You have {var:stars} stars". A text in the same action shows the new value.',
        }),
      );
    },
  };
  // A custom field editing o[key], an array of curse keys (the key is removed when the list is emptied).
  const curseChips = (key, label, hint) => ({
    key,
    label,
    type: "custom",
    render: (obj) => {
      const box = el("div", { class: "field wide" });
      const draw = () => {
        const name = (curseKey) =>
            curseOptions().find((curse) => curse[0] === curseKey)?.[1] ||
            curseKey,
          list = obj[key] || [];
        const pick = el(
          "select",
          { class: "add-select", "aria-label": label },
          el("option", { value: "", text: "+ Add a curse…" }),
          ...curseOptions()
            .filter((curse) => !list.includes(curse[0]))
            .map(([value, label]) =>
              el("option", { value: value, text: label }),
            ),
        );
        pick.onchange = () => {
          if (!pick.value) return;
          obj[key] = [...list, pick.value];
          deps.changed();
          draw();
        };
        box.replaceChildren(
          el("label", { text: label }),
          el(
            "div",
            { class: "chips-edit" },
            ...list.map((curseKey) =>
              el(
                "span",
                { class: "chip kind-curse" },
                el("span", { text: name(curseKey) }),
                el("button", {
                  type: "button",
                  class: "icon-button",
                  title: "Take it out",
                  text: "×",
                  onclick: () => {
                    obj[key] = list.filter((other) => other !== curseKey);
                    if (!obj[key].length) delete obj[key];
                    deps.changed();
                    draw();
                  },
                }),
              ),
            ),
            list.length ? null : el("span", { class: "muted", text: "None" }),
          ),
          pick,
          hint ? el("small", { class: "hint", text: hint }) : null,
        );
      };
      draw();
      return box;
    },
  });

  // ---- Conditions ("Only when") ---------------------------------------------------------------------------------------
  // A custom field for a true/false condition: empty = not set, otherwise the boolean is written on the condition object.
  const yesNo = (key, label, yes, no) => ({
    key,
    label,
    type: "custom",
    narrow: true,
    render: (obj) => {
      const pick = el(
        "select",
        {},
        el("option", { value: "", text: "—" }),
        el("option", { value: "true", text: yes }),
        el("option", { value: "false", text: no }),
      );
      pick.value = obj[key] === undefined ? "" : String(obj[key]);
      pick.onchange = () => {
        if (pick.value === "") delete obj[key];
        else obj[key] = pick.value === "true";
        deps.changed();
      };
      return el("div", { class: "field" }, el("label", { text: label }), pick);
    },
  });
  // Condition {counter: {name, min?, max?}}: a mod counter ("mod:<name>" in rules) reached a range. A plain string counter from older mods is read as {name, min: 1}.
  const counter = {
    key: "counter",
    label: "A counter reached",
    type: "custom",
    render: (obj) => {
      const current =
        obj.counter && typeof obj.counter === "object"
          ? obj.counter
          : obj.counter
            ? { name: obj.counter, min: 1 }
            : {};
      const name = el("input", {
          type: "text",
          placeholder: "bosses_beaten",
          value: current.name || "",
        }),
        min = el("input", {
          type: "number",
          placeholder: "at least",
          value: current.min ?? "",
        }),
        max = el("input", {
          type: "number",
          placeholder: "at most",
          value: current.max ?? "",
        });
      const update = () => {
        if (!name.value.trim()) {
          delete obj.counter;
          deps.changed();
          return;
        }
        const condition = { name: name.value.trim() };
        if (min.value !== "") condition.min = Number(min.value);
        if (max.value !== "") condition.max = Number(max.value);
        obj.counter = condition;
        deps.changed();
      };
      name.oninput = min.oninput = max.oninput = update;
      return el(
        "div",
        { class: "field" },
        el("label", {
          text: "A counter reached (mod:<name>, this run and earlier ones)",
        }),
        el("div", { class: "row" }, name, min, max),
      );
    },
  };
  // Condition {option: {id, is}}: the player's value of one of the mod's options (mod.json "options"). is = boolean, number or choice value, matching the option's type; the game checks it in mod-conditions.js.
  const option = {
    key: "option",
    label: "A mod option is set",
    type: "custom",
    render: (obj) => {
      const list = modOptions(),
        current = obj.option && !Array.isArray(obj.option) ? obj.option : {};
      const pick = el(
        "select",
        { "aria-label": "Option" },
        el("option", {
          value: "",
          text: list.length ? "—" : "No options yet (Mod info page)",
        }),
        ...list.map((modOption) =>
          el("option", {
            value: modOption.id,
            text: modOption.label || modOption.id,
          }),
        ),
      );
      pick.value = current.id || "";
      const value = el("span");
      const draw = () => {
        const modOption = list.find((entry) => entry.id === pick.value);
        let input = null;
        if (modOption?.type === "bool") {
          input = el(
            "select",
            {},
            el("option", { value: "true", text: "is on" }),
            el("option", { value: "false", text: "is off" }),
          );
          input.value = String(current.is ?? true);
        } else if (modOption?.type === "choice") {
          input = el(
            "select",
            {},
            ...(modOption.choices || []).map((choice) => {
              const choiceValue =
                typeof choice === "object" ? choice.value : choice;
              return el("option", {
                value: String(choiceValue),
                text:
                  typeof choice === "object"
                    ? choice.label || choiceValue
                    : choice,
              });
            }),
          );
          if (current.is !== undefined) input.value = String(current.is);
        } else if (modOption) {
          input = el("input", {
            type: "number",
            placeholder: "equals",
            value: current.is ?? "",
          });
        }
        value.replaceChildren(...(input ? [input] : []));
        const save = () => {
          if (!modOption) {
            delete obj.option;
            deps.changed();
            return;
          }
          const raw = input.value;
          obj.option = {
            id: modOption.id,
            is:
              modOption.type === "bool"
                ? raw === "true"
                : modOption.type === "number"
                  ? Number(raw)
                  : raw,
          };
          deps.changed();
        };
        if (input) {
          input.onchange = save;
          input.oninput = save;
        }
        return save;
      };
      let save = draw();
      pick.onchange = () => {
        save = draw();
        save();
      };
      return el(
        "div",
        { class: "field" },
        el("label", { text: "A mod option is set" }),
        el("div", { class: "row" }, pick, value),
        el("small", {
          class: "hint",
          text: "Players set options in the game's Mod Manager.",
        }),
      );
    },
  };
  // Fields of the "Only when" condition object (the "if" of rules and events).
  const conditions = [
    {
      key: "card",
      label: "Owns these cards (card pool)",
      type: "ids",
      list: "dl-cards",
    },
    {
      key: "deck_card",
      label: "Has these cards in the deck",
      type: "ids",
      list: "dl-cards",
    },
    deps.range("coins", "Coins"),
    deps.range("lp", "Life points (the run's)"),
    deps.range("deck_size", "Deck size"),
    deps.range("loop", "Endless loop (0: first)"),
    yesNo("easy", "Easy mode", "Only in Easy mode", "Never in Easy mode"),
    counter,
    {
      key: "achievement",
      label: "Achievement done (ID)",
      type: "text",
      placeholder: "my_achievement",
      hint: "An achievement of this mod (its ID), or a game one like character:3.",
    },
    option,
    varCondition,
  ];

  // ---- Moments ---------------------------------------------------------------------------------------------------------
  // Moments in the shop/run that rules and events can react to: [id, label]. The ids are the game's event names (mod_events.py).
  const moments = [
    ["shop_opened", "The shop opens"],
    ["shop_rerolled", "The shop is rerolled"],
    ["item_bought", "Something is bought"],
    ["relic_bought", "A relic is bought"],
    ["pack_bought", "A pack is bought"],
    ["single_bought", "A single card is bought"],
    ["pack_opened", "A pack is opened"],
    ["shop_left", "The shop is left"],
    ["opponent_chosen", "An opponent is chosen"],
  ];
  // Moments inside a duel an event can react to: [id, label].
  const duelOns = [
    ["turn_start", "A turn starts (in a duel)"],
    ["lp_below", "LP fall below a number (in a duel)"],
    ["card_played", "A card is played (in a duel)"],
    ["monster_destroyed", "A monster is destroyed (in a duel)"],
  ];
  const DUEL = new Set(duelOns.map((moment) => moment[0]));

  // ---- Rewards ---------------------------------------------------------------------------------------------------------
  // Reward fields shared by events, menu buttons and run rules; keys are the ones the game's mod_events.py applies (coins, heal, relic, relic_choice, cards, pack, curse, remove_relic, remove_card).
  const rewards = (withCoins = false) => [
    { type: "section", label: "Rewards", icon: "relic" },
    ...(withCoins
      ? [
          deps.amount("coins", "Coins"),
          { key: "heal", label: "Heal LP (less than 0: lose)", type: "number" },
        ]
      : []),
    {
      key: "relic",
      label: "Give relics",
      type: "chips",
      options: deps.relics,
      addLabel: "Add a relic…",
    },
    {
      key: "relic_choice",
      label: "Let the player pick one of these relics",
      type: "chips",
      options: deps.relics,
      addLabel: "Add a relic…",
    },
    {
      key: "title",
      label: "Title of that relic choice",
      type: "text",
      placeholder: "Choose a relic",
    },
    {
      key: "cards",
      label: "Add cards to the card pool",
      type: "ids",
      list: "dl-cards",
    },
    { key: "pack", label: "Open a pack", type: "select", options: deps.packs },
    curseChips(
      "curse",
      "Curses for the next boss",
      "Added to the next boss duel's curses.",
    ),
    {
      key: "remove_relic",
      label: "Take away relics",
      type: "chips",
      options: deps.relics,
      addLabel: "Add a relic…",
    },
    {
      key: "remove_card",
      label: "Take cards out of the card pool",
      type: "ids",
      list: "dl-cards",
      hint: "One copy each; a copy outside the deck first.",
    },
    varAction,
  ];
  // Which reward fields a run rule (run.json "do") offers for each `when` moment: none for duel_start/run_won/run_lost, fewer at run_start (no relics or cards yet).
  const ruleRewards = (when) =>
    when === "duel_start" || when === "run_won" || when === "run_lost"
      ? []
      : when === "run_start"
        ? rewards().filter((field) => !["relic", "cards"].includes(field.key))
        : moments.some((moment) => moment[0] === when)
          ? [
              deps.amount("coins", "Coins"),
              { key: "heal", label: "Heal LP", type: "number" },
              deps.amount("lp", "Life points"),
              ...rewards(),
            ]
          : rewards();

  // ---- Costs and trades (menu buttons, events; mod_events._pay) --------------------------------------------------------
  // User, Dec 11: "a button to the shop that lets them trade cards for money or random other cards". A part that is a
  // group is only saved once ticked: an empty "trade_cards" would ask for a card on every press.
  const toggleGroup = (key, label, fresh, make, hint) => ({
    key,
    type: "custom",
    render: (obj, rerender) => {
      const on = !!obj[key] && typeof obj[key] === "object",
        box = el("input", { type: "checkbox" });
      box.checked = on;
      box.onchange = () => {
        if (box.checked) obj[key] = fresh();
        else delete obj[key];
        deps.changed();
        rerender();
      };
      return el(
        "div",
        { class: "wide" },
        el(
          "label",
          { class: "field field-inline" },
          box,
          el("span", { text: label }),
        ),
        hint && !on ? el("small", { class: "hint", text: hint }) : null,
        on ? deps.group(label, make)(obj, rerender, key) : null,
      );
    },
  });
  const costs = [
    { type: "section", label: "Costs (menu buttons)", icon: "coin" },
    {
      key: "pay",
      label: "Costs coins",
      type: "number",
      min: 0,
      hint: "Refused when the player has fewer.",
    },
    {
      key: "pay_lp",
      label: "Costs LP",
      type: "number",
      min: 0,
      hint: "Refused when it would leave 0 LP.",
    },
    toggleGroup(
      "trade_cards",
      "The player hands over cards",
      () => ({ n: 1 }),
      () => [
        {
          key: "n",
          label: "How many cards",
          type: "number",
          min: 1,
          max: MAX_TRADED_CARDS,
        },
        { key: "up_to", label: "Up to that many (at least 1)", type: "bool" },
        {
          key: "kind",
          label: "Only",
          type: "select",
          empty: "Any card",
          options: [
            ["monster", "Monsters"],
            ["spell", "Spells"],
            ["trap", "Traps"],
          ],
        },
        {
          key: "from",
          label: "Only these cards",
          type: "ids",
          list: "dl-cards",
        },
        {
          key: "from_deck",
          label: "Cards in the deck can be handed over too",
          type: "bool",
        },
      ],
      "The player picks them from their cards; the rewards below are their price.",
    ),
    {
      key: "coins_per_card",
      label: "Coins for each card handed over",
      type: "number",
      min: 0,
      show: (action) => !!action.trade_cards,
    },
    toggleGroup(
      "random_cards",
      "Gives random cards",
      () => ({ n: 1 }),
      () => [
        {
          key: "n",
          label: "How many",
          type: "number",
          min: 1,
          max: MAX_RANDOM_CARDS,
        },
        {
          key: "from",
          label: "From these cards (empty: any card)",
          type: "ids",
          list: "dl-cards",
        },
        {
          key: "per_card",
          label: "That many for each card handed over",
          type: "bool",
        },
      ],
    ),
  ];

  // ---- Actions of events and menu buttons ------------------------------------------------------------------------------
  // where: 'menu' (a menu button), 'event' (an event outside duels), 'duel' (an in-duel event), or left out (all).
  // Costs work on menu buttons only and duel effects in in-duel events only, so elsewhere they are hidden, unless the
  // action already has them (an older mod), so nothing set is lost from view (user, Dec 11: no fields that do nothing).
  const has = (action, keys) => keys.some((key) => action?.[key] !== undefined);
  const only = (fields, on, keys) =>
    on
      ? fields
      : fields.map((field) =>
          field.type === "section"
            ? { ...field, show: (action) => has(action, keys) }
            : {
                ...field,
                show: (action) =>
                  has(action, [field.key]) &&
                  (!field.show || field.show(action)),
              },
        );
  // Random cards are something the action gives, so they open the rewards, not the costs.
  const randomCards = costs.find((field) => field.key === "random_cards");
  const COST_KEYS = ["pay", "pay_lp", "trade_cards", "coins_per_card"],
    DUEL_KEYS = ["lp", "atk", "def", "draw", "blocks"];
  // Fields of an event/menu-button action: the rewards plus duel effects (lp, atk, def, draw, blocks) that only work for in-duel events.
  const actionFields = (where) => [
    ...only(
      costs.filter((field) => field !== randomCards),
      !where || where === "menu",
      COST_KEYS,
    ),
    ...rewards(true).flatMap((field, i) =>
      i === 0 ? [field, randomCards] : [field],
    ),
    ...only(
      [
        {
          type: "section",
          label: "In-duel events only: duel effects",
          icon: "event",
        },
        { key: "lp", label: "Gain LP (less than 0: lose)", type: "number" },
        {
          key: "atk",
          label: "Monsters gain ATK (rest of the duel)",
          type: "number",
        },
        {
          key: "def",
          label: "Monsters gain DEF (rest of the duel)",
          type: "number",
        },
        {
          key: "draw",
          label: "Draw cards",
          type: "number",
          min: 0,
          max: MAX_EVENT_DRAW,
        },
        {
          key: "blocks",
          label: 'Relic "do" blocks (JSON)',
          type: "json",
          placeholder: '[{"k": "damage", "n": 300}]',
          hint: "The side above picks who gets them: your side or the opponent's.",
        },
      ],
      !where || where === "duel",
      DUEL_KEYS,
    ),
  ];
  const isDuelOn = (on) => DUEL.has(on);
  // One-line summary of an action for the list heading: the first reward it has.
  const actionTitle = (action) =>
    action.var?.name &&
    Object.keys(action).filter((key) => key !== "var").length === 0
      ? `${"set" in action.var ? "Set" : "Change"} ${action.var.name}${"set" in action.var ? ` to ${action.var.set}` : ` by ${action.var.add}`}`
      : action.trade_cards
        ? `Trade ${action.trade_cards.up_to ? "up to " : ""}${action.trade_cards.n || 1} card${(action.trade_cards.n || 1) == 1 ? "" : "s"}`
        : action.pay
          ? `Costs ${action.pay} coins`
          : action.pay_lp
            ? `Costs ${action.pay_lp} LP`
            : action.random_cards
              ? "Random cards"
              : action.relic_choice
                ? "Pick a relic"
                : action.relic
                  ? `Relic ${[].concat(action.relic).join(", ")}`
                  : action.pack
                    ? `Open pack ${action.pack}`
                    : action.cards
                      ? "Add cards"
                      : action.coins != null
                        ? `Coins ${typeof action.coins === "object" ? JSON.stringify(action.coins) : action.coins}`
                        : action.heal != null
                          ? `Heal ${action.heal}`
                          : action.curse
                            ? "Curse the next boss"
                            : action.remove_relic
                              ? "Take a relic"
                              : action.remove_card
                                ? "Take a card"
                                : action.lp != null
                                  ? `LP ${action.lp}`
                                  : action.atk != null
                                    ? `ATK ${action.atk}`
                                    : action.def != null
                                      ? `DEF ${action.def}`
                                      : action.draw
                                        ? `Draw ${action.draw}`
                                        : action.blocks
                                          ? "Blocks"
                                          : null;

  // ---- Event fields ----------------------------------------------------------------------------------------------------
  // Extra fields of an event for in-duel moments only (whose, LP below, card id, repeat, turn range). The turn is saved as e.if.turn: a number, or {min, max}.
  const eventFields = [
    {
      key: "whose",
      label: "Whose",
      type: "select",
      empty: "Anyone's",
      options: [
        ["you", "The player's"],
        ["opponent", "The opponent's"],
      ],
      show: (event) => DUEL.has(event.on),
    },
    {
      key: "below",
      label: "LP below",
      type: "number",
      min: 1,
      show: (event) => event.on === "lp_below",
    },
    {
      key: "card",
      label: "Only this card (ID)",
      type: "text",
      list: "dl-cards",
      numeric: true,
      show: (event) =>
        event.on === "card_played" || event.on === "monster_destroyed",
    },
    {
      key: "repeat",
      label: "Can happen again in the same duel",
      type: "bool",
      show: (event) => DUEL.has(event.on),
    },
    {
      key: "_turn",
      type: "custom",
      show: (event) => DUEL.has(event.on),
      render: (event) => {
        const turn = event.if?.turn,
          min = el("input", {
            type: "number",
            placeholder: "from",
            value:
              turn && typeof turn === "object"
                ? (turn.min ?? "")
                : (turn ?? ""),
          }),
          max = el("input", {
            type: "number",
            placeholder: "to",
            value:
              turn && typeof turn === "object"
                ? (turn.max ?? "")
                : (turn ?? ""),
          });
        const update = () => {
          event.if ??= {};
          const from = min.value === "" ? undefined : Number(min.value),
            to = max.value === "" ? undefined : Number(max.value);
          if (from === undefined && to === undefined) delete event.if.turn;
          else if (from === to) event.if.turn = from;
          else
            event.if.turn = {
              ...(from !== undefined ? { min: from } : {}),
              ...(to !== undefined ? { max: to } : {}),
            };
          deps.changed();
        };
        min.oninput = max.oninput = update;
        return el(
          "div",
          { class: "field field-range" },
          el("label", { text: "Turn number (1: the first turn)" }),
          el("div", { class: "row" }, min, max),
        );
      },
    },
  ];

  // ---- Mod options (Mod info) ------------------------------------------------------------------------------------------
  // Mod info page: mod.json "options" list ({id, label, type: bool|choice|number, default, choices, min, max, hint}).
  const optionFields = [
    { type: "section", label: "Variables", icon: "odds" },
    {
      key: "variables",
      label: "Variables",
      type: "list",
      itemLabel: "Variable",
      addLabel: "Add a variable",
      make: () => ({ id: "stars", label: "Stars", start: 0 }),
      title: (variable) =>
        `${variable.label || variable.id || "Variable"} · ${variable.keep ? "kept across runs" : "this run"}${variable.start ? ` · starts at ${variable.start}` : ""}`,
      empty:
        'Numbers your mod keeps: change them with an action ("Change a variable"), check them in "Only when" ("A variable is") and show them in texts with {var:id}.',
      fields: [
        {
          key: "id",
          label: "ID",
          type: "text",
          hint: "Lowercase letters, digits and _, starting with a letter. Texts show it with {var:id}.",
        },
        { key: "label", label: "Name", type: "text" },
        {
          key: "keep",
          label: "Kept across runs (on this device)",
          type: "bool",
          hint: "Off: every run starts it again.",
        },
        { key: "start", label: "Starts at", type: "number" },
        { key: "min", label: "Lowest", type: "number" },
        { key: "max", label: "Highest", type: "number" },
      ],
    },
    { type: "section", label: "Options players can set", icon: "rule" },
    {
      key: "options",
      label: "Options",
      type: "list",
      itemLabel: "Option",
      addLabel: "Add an option",
      make: () => ({
        id: "option",
        label: "My option",
        type: "bool",
        default: false,
      }),
      title: (option) =>
        `${option.label || option.id || "Option"} · ${option.type || "bool"}`,
      fields: [
        {
          key: "id",
          label: "ID",
          type: "text",
          hint: "Lowercase letters, digits and _. Rules and events read it: Only when → A mod option is set.",
        },
        { key: "label", label: "Label", type: "text" },
        {
          key: "type",
          label: "Kind",
          type: "select",
          options: [
            ["bool", "On / off"],
            ["choice", "A choice"],
            ["number", "A number"],
          ],
          rerender: true,
        },
        {
          key: "default",
          label: "On at first",
          type: "bool",
          show: (option) => option.type === "bool",
        },
        {
          key: "default",
          label: "First value",
          type: "text",
          show: (option) => option.type === "choice",
          hint: "One of the choices.",
        },
        {
          key: "default",
          label: "First value",
          type: "number",
          show: (option) => option.type === "number",
        },
        {
          key: "choices",
          label: "Choices",
          type: "strings",
          show: (option) => option.type === "choice",
        },
        {
          key: "min",
          label: "Lowest",
          type: "number",
          show: (option) => option.type === "number",
        },
        {
          key: "max",
          label: "Highest",
          type: "number",
          show: (option) => option.type === "number",
        },
        { key: "hint", label: "Help text", type: "text" },
      ],
    },
  ];

  // ---- Bosses and Challenge Levels -------------------------------------------------------------------------------------
  // Boss page: "intro" (picture, line, sound shown at the boss reveal) and "curses" (curse keys every duel of this boss gets).
  const bossFields = [
    { type: "section", label: "Boss intro", icon: "boss" },
    {
      key: "intro",
      label: "Intro",
      type: "custom",
      render: (obj, rerender) =>
        deps.group("Shown when the boss reveal lands", () => [
          deps.picture("image", "Picture", "assets/bosses/"),
          { key: "line", label: "Line", type: "text", wide: true },
          deps.sound("sound", "Sound"),
        ])(obj, rerender, "intro"),
    },
    curseChips(
      "curses",
      "Curses this boss always brings",
      "Added to the boss duel's drawn curses.",
    ),
  ];
  // Challenge Level curses: {add, remove, forced} lists of curse keys applied from that level up.
  const levelCurses = {
    key: "curses",
    label: "Curses",
    type: "custom",
    render: (obj, rerender) =>
      deps.group("Curses from this level up", () => [
        curseChips(
          "add",
          "Join the pool at this level",
          "A curse named here is not drawn below this level.",
        ),
        curseChips("remove", "Leave the pool at this level"),
        curseChips("forced", "Every boss brings these"),
      ])(obj, rerender, "curses"),
  };

  // ---- Duel feats (feats.json) -----------------------------------------------------------------------------------------
  // What a duel feat counts: the game's metrics (game.featMetrics), or card_played:/card_summoned:/card_activated: followed by a card id.
  const metricOptions = () => [
    ...Object.entries(deps.game().featMetrics || {}).map(([key, label]) => [
      key,
      label,
    ]),
    ["card_played:", "A card was played (add its ID)"],
    ["card_summoned:", "A card was summoned (add its ID)"],
    ["card_activated:", "A card was activated (add its ID)"],
  ];
  // Page definition for feats.json: { feats: [{label, metric, threshold, coins, hidden}] }; the coins are listed after the duel (mod_feats.py).
  const featsEditor = {
    id: "feats",
    title: "Duel feats",
    icon: "trophy",
    file: "feats.json",
    fields: [
      {
        key: "_about",
        type: "custom",
        render: () =>
          el("p", {
            class: "hint wide",
            text: "Coins for things done in a duel, listed after the duel beside the game's own coin rewards.",
          }),
      },
      {
        key: "feats",
        label: "Duel feats",
        icon: "trophy",
        type: "list",
        itemLabel: "Feat",
        addLabel: "Add a duel feat",
        itemIcon: "trophy",
        make: () => ({
          label: "My feat",
          metric: "attacks",
          threshold: 5,
          coins: 10,
        }),
        title: (feat) => `${feat.label || "Feat"} · ${feat.coins ?? 0} coins`,
        fields: [
          {
            key: "label",
            label: "Text in the coin list",
            type: "text",
            wide: true,
          },
          {
            key: "metric",
            label: "Counts",
            type: "select",
            options: metricOptions,
            hint: "For a card, pick a card kind, then write the card ID after the colon (card_played:89631139).",
          },
          {
            key: "metric",
            label: "or exactly",
            type: "text",
            placeholder: "card_played:89631139",
          },
          { key: "threshold", label: "At least", type: "number", min: 1 },
          { key: "coins", label: "Coins", type: "number" },
          {
            key: "hidden",
            label: "Hidden until the player earns it once",
            type: "bool",
          },
        ],
      },
    ],
  };

  return {
    isDuelOn,
    conditions,
    moments,
    duelOns,
    eventNames: Object.fromEntries([
      ...moments.filter((moment) => moment[0] !== "shop_opened"),
      ...duelOns,
    ]),
    ruleRewards,
    actionFields,
    actionTitle,
    eventFields,
    optionFields,
    bossFields,
    levelCurses,
    featsEditor,
  };
}
