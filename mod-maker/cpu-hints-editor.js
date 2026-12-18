// "How the CPU plays it" (user 2026-12-09: CPU hints for mod cards, and game cards a mod changes): cpu.json in the mod,
// {"cards": {"<id>": hint}, "combos": [{"name", "with": [ids], "play": [ids]}]}. The game reads it in
// android/web/src/mods/mod-cpu.js (checks) and cpu-hints.js (the CPU's decisions); the format is in MODDING.md "CPU hints".
// Shown on every card in the card studio and on the deck builder page (for any card, the game's too).
import { project, saveSoon, CHECKS } from "./store.js";
import { el } from "./form.js";
import { icon } from "./icons.js";
import { game, cardId } from "./schemas.js";

export const CPU_FILE = "cpu.json";
const ACTIVATE = [
  ["", "The game decides"],
  ["always", "Whenever it can"],
  ["when", "Only when the conditions hold"],
  ["never", "Never"],
];
const SET = [
  ["", "The game decides"],
  ["always", "Set it (Spells and Traps)"],
  ["never", "Never Set it"],
];
const SUMMON = [
  ["", "The game decides"],
  ["attack", "Attack Position"],
  ["set", "Set (face-down Defense)"],
  ["defense", "Defense Position"],
];
const TARGETS = [
  ["", "The game decides"],
  ["strongest", "The strongest monster"],
  ["weakest", "The weakest monster"],
  ["face_down", "Face-down cards first"],
  ["face_up", "Face-up cards first"],
  ["spell_trap", "Spells and Traps first"],
  ["monster", "Monsters first"],
];
const FODDER = [
  ["", "The game decides"],
  ["first", "Use it first"],
  ["never", "Never (keep it)"],
];
// When the other side controls it face-up (Sairox, Discord: the CPU attacked Yubel as a 0/0): attack_it, remove_it.
const ATTACK_IT = [
  ["", "The game decides"],
  ["never", "Never attack it"],
  ["first", "Attack it first"],
];
const REMOVE_IT = [
  ["", "The game decides"],
  ["never", "Leave it alone (pick it last)"],
  ["first", "Remove it first"],
];
// The conditions of cpu-hints.js, with the numbers each one takes.
export const CONDITIONS = [
  ["opp_monsters", "The opponent controls monsters", ["min", "max"]],
  ["own_monsters", "You control monsters", ["min", "max"]],
  ["opp_backrow", "The opponent controls Spells/Traps", ["min", "max"]],
  ["own_backrow", "You control Spells/Traps", ["min", "max"]],
  ["hand", "Cards in your hand", ["min", "max"]],
  ["lp_below", "Your LP are under", ["n"]],
  ["lp_above", "Your LP are over", ["n"]],
  ["opp_lp_below", "The opponent's LP are under", ["n"]],
  ["turn_min", "From turn", ["n"]],
  ["can_win", "Your attacks can win this turn", []],
  ["opp_stronger", "The opponent has a stronger monster than all of yours", []],
  ["my_turn", "It is your turn", []],
  ["their_turn", "It is the opponent's turn", []],
  ["being_attacked", "An opponent's monster is attacking", []],
  ["on_field", "A card is face-up on the field", ["card", "side"]],
  ["in_grave", "A card is in a Graveyard", ["card", "side"]],
];
const NUMBER_LABEL = { min: "at least", max: "at most", n: "" };

const file = () => (project.files[CPU_FILE] ??= {});
export const hintOf = (id) =>
  project.files[CPU_FILE]?.cards?.[String(id)] || null;
export const hintedCards = () =>
  Object.keys(project.files[CPU_FILE]?.cards || {})
    .map(Number)
    .filter(Boolean);
const tidy = (id) => {
  const f = project.files[CPU_FILE];
  if (!f) return;
  const h = f.cards?.[String(id)];
  if (h)
    for (const k of Object.keys(h))
      if (
        h[k] === undefined ||
        h[k] === "" ||
        h[k] === false ||
        (Array.isArray(h[k]) && !h[k].length)
      )
        delete h[k];
  if (h && !Object.keys(h).length) delete f.cards[String(id)];
  if (f.cards && !Object.keys(f.cards).length) delete f.cards;
  if (f.combos && !f.combos.length) delete f.combos;
  saveSoon();
};
const hintFor = (id) => ((file().cards ??= {})[String(id)] ??= {});
const cardName = (id) => {
  const g = game.cards.find((c) => c[0] === Number(id)),
    m = (project.files["cards/cards.json"]?.add || []).find(
      (c) => Number(c.id) === Number(id),
    );
  return m?.name || g?.[1] || `Card ${id}`;
};
// One line for lists: "Never activated · Set · targets the weakest".
// A value a hand-written cpu.json has that the menus don't know is shown as it is (it threw before; the game leaves it
// out with a Mods-window problem, mod-cpu.js normalizeHint).
// "auto" is the game's word for "The game decides" (mod-cpu.js).
const known = (list, value) =>
  list.find((x) => x[0] === (value === "auto" ? "" : value));
const labelOf = (list, value) =>
  known(list, value)?.[1] ?? `"${value}" (unknown)`;
const MENUS = {
  activate: ACTIVATE,
  set: SET,
  summon: SUMMON,
  targets: TARGETS,
  fodder: FODDER,
  attack_it: ATTACK_IT,
  remove_it: REMOVE_IT,
};
export function hintSummary(hint) {
  if (!hint) return "The game decides";
  // "auto" and unknown values leave the choice to the game; unknown ones are named at the end.
  const h = { ...hint },
    odd = [];
  for (const [key, list] of Object.entries(MENUS)) {
    if (h[key] === undefined || h[key] === "") continue;
    if (!known(list, h[key])) odd.push(`${key} "${h[key]}" (unknown)`);
    if (!known(list, h[key])?.[0]) delete h[key];
  }
  const out = [];
  if (h.activate === "always") out.push("activated whenever it can");
  else if (h.activate === "never") out.push("never activated");
  else if (h.activate === "when")
    out.push(
      `activated when ${(h.when || []).length === 1 ? "1 condition holds" : `${(h.when || []).length} conditions hold`}`,
    );
  if (h.keep) out.push("kept in hand");
  if (h.priority) out.push(`priority ${h.priority}`);
  if (h.set) out.push(h.set === "always" ? "Set" : "never Set");
  if (h.summon) out.push(labelOf(SUMMON, h.summon));
  if (h.attack_it)
    out.push(
      h.attack_it === "never" ? "never attacked by the CPU" : "attacked first",
    );
  if (h.remove_it)
    out.push(
      h.remove_it === "never" ? "left alone by CPU effects" : "removed first",
    );
  if (h.targets)
    out.push("targets: " + labelOf(TARGETS, h.targets).toLowerCase());
  if (h.fodder)
    out.push(
      h.fodder === "first"
        ? "Tribute/discard first"
        : "never Tributed/discarded",
    );
  out.push(...odd);
  return out.join(" · ") || "The game decides";
}

const select = (options, value, onchange, label) => {
  const s = el(
    "select",
    { "aria-label": label },
    ...options.map(([v, t]) => el("option", { value: v, text: t })),
  );
  s.value = value || "";
  s.onchange = () => onchange(s.value);
  return s;
};
const field = (label, control, wide = false) =>
  el(
    "div",
    { class: "field" + (wide ? " wide" : "") },
    el("label", { text: label }),
    control,
  );
// Card chips with a box to add one more (name or ID, from the card list).
function cardChips(ids, onchange, placeholder) {
  const input = el("input", {
    type: "text",
    list: "dl-cards",
    placeholder,
    "aria-label": placeholder,
  });
  const add = () => {
    const id = cardId(input.value);
    if (!id) return;
    onchange([...ids, id]);
  };
  input.onchange = add;
  input.onkeydown = (e) => {
    if (e.key === "Enter") add();
  };
  return el(
    "div",
    { class: "chips-edit" },
    ...ids.map((id, i) =>
      el(
        "span",
        { class: "chip" },
        el("span", { text: `${i + 1}. ${cardName(id)}` }),
        el(
          "button",
          {
            type: "button",
            class: "icon-button",
            title: "Take it out",
            onclick: () => onchange(ids.filter((_, j) => j !== i)),
          },
          icon("close"),
        ),
      ),
    ),
    input,
  );
}
function conditionRow(c, list, redraw) {
  const kind = CONDITIONS.find((x) => x[0] === c.k) || CONDITIONS[0];
  const parts = kind[2].map((key) => {
    if (key === "side")
      return select(
        [
          ["any", "either side"],
          ["you", "your side"],
          ["opponent", "the opponent's side"],
        ],
        c.side || "any",
        (v) => {
          if (v === "any") delete c.side;
          else c.side = v;
          redraw(true);
        },
        "Side",
      );
    if (key === "card") {
      const i = el("input", {
        type: "text",
        list: "dl-cards",
        value: c.card ? `${cardName(c.card)} (${c.card})` : "",
        placeholder: "Card name or ID",
        "aria-label": "Card",
      });
      i.onchange = () => {
        const id = cardId(i.value);
        if (id) c.card = id;
        else delete c.card;
        redraw(true);
      };
      return i;
    }
    const i = el("input", {
      type: "number",
      min: 0,
      step: key === "n" && /lp/.test(c.k) ? 100 : 1,
      value: c[key] ?? "",
      placeholder: NUMBER_LABEL[key] || "number",
      "aria-label": key,
    });
    i.onchange = () => {
      if (i.value === "") delete c[key];
      else c[key] = Math.max(0, Number(i.value));
      redraw(true);
    };
    return el(
      "label",
      { class: "inline" },
      el("span", { class: "muted", text: NUMBER_LABEL[key] }),
      i,
    );
  });
  const not = el("input", { type: "checkbox" });
  not.checked = !!c.not;
  not.onchange = () => {
    if (not.checked) c.not = true;
    else delete c.not;
    redraw(true);
  };
  return el(
    "div",
    { class: "row wrap cpu-cond" },
    select(
      CONDITIONS.map(([k, t]) => [k, t]),
      c.k,
      (v) => {
        for (const k of Object.keys(c)) delete c[k];
        c.k = v;
        redraw();
      },
      "Condition",
    ),
    ...parts,
    el(
      "label",
      { class: "field-inline", style: "flex:none" },
      not,
      el("span", { text: "not" }),
    ),
    el(
      "button",
      {
        type: "button",
        class: "icon-button danger",
        title: "Remove the condition",
        onclick: () => {
          list.splice(list.indexOf(c), 1);
          redraw();
        },
      },
      icon("close"),
    ),
  );
}

// The section: card id, and rerender() for the page around it.
export function cpuSection(rawId, rerender = () => {}, { open = false } = {}) {
  const id = Number(rawId);
  const box = el("details", {
    class: "panel cpu-hints",
    open: open || !!hintOf(id),
  });
  const draw = (quiet = false) => {
    tidy(id);
    if (quiet) return; // a typed value: saved, no redraw (keeps the focus)
    const h = hintOf(id) || {},
      set = (k, v) => {
        const x = hintFor(id);
        if (v === "" || v === undefined || v === null) delete x[k];
        else x[k] = v;
        draw();
      };
    const priority = el("input", {
      type: "number",
      min: 1,
      max: 10,
      step: 1,
      value: h.priority ?? "",
      placeholder: "5",
      "aria-label": "Priority",
    });
    priority.onchange = () => {
      const v =
        priority.value === ""
          ? undefined
          : Math.max(1, Math.min(10, Math.round(Number(priority.value) || 5)));
      set("priority", v);
    };
    const keep = el("input", { type: "checkbox" });
    keep.checked = !!h.keep;
    keep.onchange = () => set("keep", keep.checked || undefined);
    const when = h.when || [];
    const conds = el(
      "div",
      { class: "cpu-conds" },
      ...when.map((c) => conditionRow(c, hintFor(id).when, draw)),
      el(
        "button",
        {
          type: "button",
          class: "add",
          onclick: () => {
            (hintFor(id).when ??= []).push({ k: "opp_monsters", min: 1 });
            draw();
          },
        },
        icon("plus"),
        el("span", { text: "Add a condition" }),
      ),
    );
    const combos = (file().combos || []).filter(
      (c) => (c.play || []).includes(id) || (c.with || []).includes(id),
    );
    const comboBox = el(
      "div",
      { class: "cpu-combos" },
      ...combos.map((c) =>
        el(
          "div",
          { class: "item" },
          el(
            "div",
            { class: "row wrap" },
            el("input", {
              type: "text",
              value: c.name || "",
              placeholder: "Combo name (optional)",
              "aria-label": "Combo name",
              onchange: (e) => {
                c.name = e.target.value.trim() || undefined;
                if (!c.name) delete c.name;
                tidy(id);
              },
            }),
            el(
              "button",
              {
                type: "button",
                class: "icon-button danger",
                title: "Delete the combo",
                onclick: () => {
                  file().combos.splice(file().combos.indexOf(c), 1);
                  draw();
                  rerender();
                },
              },
              icon("trash"),
            ),
          ),
          el("small", {
            class: "muted",
            text: "With these face-up on your field:",
          }),
          cardChips(
            c.with || [],
            (l) => {
              c.with = l;
              draw();
            },
            "Add a card (none: no condition)",
          ),
          el("small", {
            class: "muted",
            text: "Play these, in this order (Summon or activate):",
          }),
          cardChips(
            c.play || [],
            (l) => {
              c.play = l;
              draw();
            },
            "Add the next card",
          ),
        ),
      ),
      el(
        "button",
        {
          type: "button",
          class: "add",
          onclick: () => {
            (file().combos ??= []).push({ with: [], play: [id] });
            draw();
          },
        },
        icon("plus"),
        el("span", { text: "Add a combo with this card" }),
      ),
    );
    const summary = el("span", {
      class: "muted",
      text: hintSummary(hintOf(id)),
    });
    const problems = cpuHintChecks().filter((t) => t.includes(cardName(id)));
    box.replaceChildren(
      el(
        "summary",
        {},
        icon("rule"),
        el("span", { text: ` How the CPU plays ${cardName(id)} ` }),
        summary,
      ),
      el("p", {
        class: "hint",
        text: 'For every CPU that plays this card: opponents, Watch CPU Duel and the deck test. "The game decides" keeps the game\'s own play. Winning attacks still come first.',
      }),
      ...problems.map((t) =>
        el("p", { class: "hint" }, icon("warn"), el("span", { text: " " + t })),
      ),
      el(
        "div",
        { class: "form" },
        field(
          "Activate its effects",
          select(ACTIVATE, h.activate, (v) => set("activate", v), "Activate"),
        ),
        field("Priority (1-10, 10 first)", priority),
        field(
          "Summon",
          select(SUMMON, h.summon, (v) => set("summon", v), "Summon"),
        ),
        field(
          "Set it",
          select(SET, h.set, (v) => set("set", v), "Set"),
        ),
        field(
          "What its effect picks",
          select(TARGETS, h.targets, (v) => set("targets", v), "Targets"),
        ),
        field(
          "As a Tribute or discard",
          select(FODDER, h.fodder, (v) => set("fodder", v), "Fodder"),
        ),
        field(
          "When the CPU's opponent has it face-up: attack it",
          select(
            ATTACK_IT,
            h.attack_it,
            (v) => set("attack_it", v),
            "Attack it",
          ),
        ),
        field(
          "When the CPU's opponent has it face-up: its effects",
          select(
            REMOVE_IT,
            h.remove_it,
            (v) => set("remove_it", v),
            "Remove it",
          ),
        ),
        el(
          "div",
          { class: "field field-inline wide" },
          keep,
          el("label", {
            text: "Keep it in hand until the conditions hold (no conditions: always)",
          }),
        ),
        field(
          h.activate === "when" || h.keep
            ? "Conditions (all must hold)"
            : 'Conditions (for "Only when" and "Keep it in hand")',
          conds,
          true,
        ),
        field("Combos", comboBox, true),
      ),
    );
  };
  draw();
  return box;
}
// Problems before export (store.js check): the game reports the same in mod-cpu.js.
export function cpuHintChecks() {
  const out = [],
    f = project.files[CPU_FILE];
  if (!f) return out;
  for (const [id, h] of Object.entries(f.cards || {})) {
    for (const [key, list] of Object.entries(MENUS))
      if (h[key] !== undefined && h[key] !== "" && !known(list, h[key]))
        out.push(
          `CPU hint for ${cardName(id)}: ${key} "${h[key]}" is not a choice the game knows, so it plays as "The game decides".`,
        );
    if (h.activate === "when" && !(h.when || []).length)
      out.push(
        `CPU hint for ${cardName(id)}: "Only when the conditions hold" needs a condition.`,
      );
    for (const c of h.when || [])
      if (["on_field", "in_grave"].includes(c.k) && !c.card)
        out.push(
          `CPU hint for ${cardName(id)}: pick the card of its "${CONDITIONS.find((x) => x[0] === c.k)[1]}" condition.`,
        );
      else if (
        ["lp_below", "lp_above", "opp_lp_below", "turn_min"].includes(c.k) &&
        c.n === undefined
      )
        out.push(
          `CPU hint for ${cardName(id)}: give its "${CONDITIONS.find((x) => x[0] === c.k)[1]}" condition a number.`,
        );
  }
  for (const [i, c] of (f.combos || []).entries())
    if (
      !(c.play || []).length ||
      (c.play || []).length + (c.with || []).length < 2
    )
      out.push(
        `CPU combo ${c.name || i + 1}: it needs at least two cards (a card on the field and one to play, or two to play).`,
      );
  return out;
}
// Shown on the Check page with the mod's other problems (a hint the game would skip stops the export).
CHECKS.push((files, err) => {
  for (const t of cpuHintChecks()) err(t);
});
