// "Looks & sound" pages (game: android/web/src/mods/mod-cosmetics.js, docs/modding/MODDING.md): card sleeves (sleeves.json),
// music (music.json), opponent lines (lines.json) and Duel Looks (looks.json). The game data comes from
// game.cosmetics (tools/mod_cosmetics_data.py in the game); the formats and checks from lib/mod-cosmetics.js, the
// game's own file.
// Files written: sleeves.json {add, change, remove}, music.json {tracks, screens, opponents, bosses, characters},
// lines.json {opponents: {<ref>: {start, boss_start, win, lose, win_picture, lose_picture}}} and looks.json {add}: the
// field names the game's mod-cosmetics.js reads (see the formats in lib/mod-cosmetics.js), so they must not change.
// Pictures and sounds go under assets/ in the mod (sleeves, music, voices, looks). Imported by schemas.js (the page
// list) and registers its export checks when loaded.
import {
  SLEEVE_TIERS,
  MUSIC_SCREENS,
  LINE_MOMENTS,
  LOOK_SETTINGS,
  LOOK_FONTS,
  BASE_LOOKS,
  lookValue,
  TRACK_ID,
} from "../lib/mod-cosmetics.js";
import { project, CHECKS } from "../store.js";
import { el, form } from "../form.js";
import { icon } from "../icons.js";
import { assetURL, addAsset, isAudio } from "../assets.js";
import { pickFiles } from "../edopro.js";
import { toast } from "../ui.js";
import { game } from "../schemas.js";

// The game's own sleeves, soundtrack and Look settings (game.cosmetics), with a fallback before the data has loaded.
const gameCosmetics = () =>
  game.cosmetics || {
    sleeves: { list: [], keys: {} },
    soundtrack: [],
    looks: {
      bases: BASE_LOOKS,
      settings: LOOK_SETTINGS,
      fonts: Object.keys(LOOK_FONTS),
      defaults: {},
    },
  };
// Text -> lowercase id with "-" between words.
const slug = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
// camelCase setting key -> kebab-case (for file names).
const kebab = (key) =>
  key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
// The mod's JSON file at `path`, or {}.
const mine = (path) => project.files[path] || {};

// ---- Shared pieces ------------------------------------------------------------------------------------------------------
// Chips with a remove button each and a dropdown to add more: get() -> values, set(values), options() -> [[value, label, group]].
function chips(
  get,
  set,
  options,
  { label = "Add…", empty = "None" } = {},
  changed,
) {
  const box = el("div", { class: "relic-chips" });
  // The label of a value (the value itself when it is no longer an option).
  const name = (value) =>
    options().find((option) => String(option[0]) === String(value))?.[1] ||
    value;
  const draw = () => {
    const list = get() || [],
      have = new Set(list.map(String)),
      groups = new Map();
    for (const option of options())
      if (!have.has(String(option[0]))) {
        const group = option[2] || "";
        if (!groups.has(group)) groups.set(group, []);
        groups
          .get(group)
          .push(el("option", { value: String(option[0]), text: option[1] }));
      }
    const pick = el(
      "select",
      { class: "add-select", "aria-label": label },
      el("option", { value: "", text: "+ " + label }),
      ...[...groups].flatMap(([group, groupOptions]) =>
        group
          ? [el("optgroup", { label: group }, ...groupOptions)]
          : groupOptions,
      ),
    );
    pick.onchange = () => {
      if (pick.value) {
        set([...list, pick.value]);
        changed();
        draw();
      }
    };
    box.replaceChildren(
      el(
        "div",
        { class: "chips-edit" },
        ...list.map((value) =>
          el(
            "span",
            { class: "chip" },
            el("span", { text: name(value) }),
            el(
              "button",
              {
                type: "button",
                class: "icon-button",
                title: `Take ${name(value)} out`,
                onclick: () => {
                  const next = list.filter(
                    (other) => String(other) !== String(value),
                  );
                  set(next.length ? next : undefined);
                  changed();
                  draw();
                },
              },
              icon("close"),
            ),
          ),
        ),
        list.length ? null : el("span", { class: "muted", text: empty }),
      ),
      pick,
    );
  };
  draw();
  return box;
}
// A sound picker field for form().
const sound = (key, label, suggest, hint) => ({
  key,
  label,
  type: "asset",
  kind: "audio",
  suggest,
  placeholder: "assets/voices/my-line.mp3",
  hint,
});
// A picture picker field for form(). own: the picture belongs to this entry alone, so replacing it deletes the old
// file from the mod (form.js).
const picture = (key, label, suggest, hint, own = false) => ({
  key,
  label,
  type: "asset",
  kind: "image",
  suggest,
  own,
  placeholder: "assets/my-picture.png",
  hint,
});

// ---- Card sleeves ---------------------------------------------------------------------------------------------------------
// [rule kind, label] of the sleeve unlock rules (the kinds sleeveRule in lib/mod-cosmetics.js knows).
// A track id made from a file name keeps 36 characters (ids may have 40, and a -2, -3... may follow); track titles
// made from file names keep 80.
const BULK_TRACK_ID_LENGTH = 36;
const MAX_TRACK_ID = 40;
const MAX_TRACK_TITLE = 80;
const RULE_KINDS = [
  ["default", "Unlocked from the start"],
  ["mod", "A counter of this mod reaches a number"],
  ["achievement", "An achievement is done"],
  ["profile", "A number the game keeps reaches a number"],
  ["lifetime", "A total across runs reaches a number"],
  ["duel", "Something happens in one duel"],
  ["win", "Win a duel with something true"],
  ["win_control", "Win a duel while you control certain cards"],
  ["streak", "Win duels in a row without taking damage"],
  ["duelists", "Win runs with different duelists"],
  ["duelists_level", "Win runs at a Challenge Level with different duelists"],
  ["run", "Win a run in a special way"],
  ["mark", "A special moment (Tutorial, Draft Duel...)"],
  ["level6_all", "Win Challenge Level 6 with every duelist"],
];
// This mod's counters: "count" in run rules and boss rules, and the mod: metrics of its achievements.
function modCounters() {
  const out = new Set(),
    walk = (node) => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === "object") {
        if (typeof node.count === "string") out.add(node.count);
        Object.values(node).forEach(walk);
      }
    };
  walk(mine("run.json"));
  walk(mine("bosses.json"));
  walk(mine("challenges.json"));
  for (const achievement of mine("achievements.json").add || [])
    if (String(achievement.metric || "").startsWith("mod:"))
      out.add(achievement.metric.slice(4));
  return [...out].sort();
}
// [value, label, group] for an achievement-based sleeve rule: this mod's achievements, then the game's (duelist and
// sleeve unlocks).
const achievementOptions = () => [
  ...(mine("achievements.json").add || [])
    .filter((achievement) => achievement.id)
    .map((achievement) => [
      achievement.id,
      `${achievement.name || achievement.id} (this mod)`,
    ]),
  ...game.characters.map((character) => [
    `character:${character.id}`,
    `Unlock ${character.name}`,
    "The game's achievements",
  ]),
  ...gameCosmetics()
    .sleeves.list.filter((sleeve) => sleeve.kind !== "default")
    .map((sleeve) => [
      `sleeve:${sleeve.id}`,
      `Sleeve: ${sleeve.name}`,
      "The game's achievements",
    ]),
];
// Choices of game counters for one rule kind (from game.cosmetics.sleeves.keys).
const keyOptions = (kind) => () =>
  (gameCosmetics().sleeves.keys[kind] || []).map((key) => [key, key]);
// Fields of a sleeve's rule; several fields share the stored key "key" and show for one rule kind each. Changing the
// kind clears the other fields.
const RULE_FIELDS = [
  {
    key: "kind",
    label: "How it unlocks",
    type: "select",
    options: RULE_KINDS,
    rerender: true,
    after: (rule) => {
      for (const key of Object.keys(rule)) if (key !== "kind") delete rule[key];
    },
  },
  {
    key: "key",
    label: "Counter (count in your rules)",
    type: "text",
    list: "dl-mod-counters",
    show: (rule) => rule.kind === "mod",
    hint: 'The same name as "Add 1 to a counter" in Run rules (the game keeps it as mod:<name>).',
  },
  {
    key: "id",
    label: "Achievement",
    type: "select",
    options: achievementOptions,
    show: (rule) => rule.kind === "achievement",
    hint: "This mod's achievements (Achievements page) or one of the game's.",
  },
  {
    key: "key",
    label: "Number",
    type: "select",
    options: () => (game.metrics || []).map((metric) => [metric, metric]),
    show: (rule) => rule.kind === "profile",
  },
  {
    key: "key",
    label: "Total",
    type: "select",
    options: keyOptions("lifetime"),
    show: (rule) => rule.kind === "lifetime",
    hint: "What the game counts across runs (the game's sleeves use these).",
  },
  {
    key: "key",
    label: "In one duel",
    type: "select",
    options: keyOptions("duel"),
    show: (rule) => rule.kind === "duel",
  },
  {
    key: "key",
    label: "At the win",
    type: "select",
    options: keyOptions("win"),
    show: (rule) => rule.kind === "win",
  },
  {
    key: "key",
    label: "The run",
    type: "select",
    options: keyOptions("run"),
    show: (rule) => rule.kind === "run",
  },
  {
    key: "key",
    label: "Moment",
    type: "select",
    options: keyOptions("mark"),
    show: (rule) => rule.kind === "mark",
  },
  {
    key: "cards",
    label: "Cards (names, separated by commas)",
    type: "strings",
    list: "dl-card-names",
    show: (rule) => rule.kind === "win_control",
  },
  {
    key: "level",
    label: "Challenge Level",
    type: "number",
    min: -1,
    max: 20,
    show: (rule) => rule.kind === "duelists_level",
  },
  {
    key: "min",
    label: "At least",
    type: "number",
    min: 0,
    show: (rule) =>
      [
        "mod",
        "profile",
        "lifetime",
        "duel",
        "win",
        "streak",
        "duelists",
        "duelists_level",
      ].includes(rule.kind),
  },
];
// The "Unlock" box of a sleeve: stores {kind, key/id/cards/level, min} in the sleeve's "rule".
function ruleField(obj, rerender, changed) {
  obj.rule ??= { kind: "default" };
  const counters = el(
    "datalist",
    { id: "dl-mod-counters" },
    ...modCounters().map((counter) => el("option", { value: counter })),
  );
  const box = el(
    "fieldset",
    { class: "list group" },
    el(
      "div",
      { class: "list-head" },
      icon("trophy"),
      el("strong", { text: "Unlock (also shown as an achievement)" }),
    ),
    counters,
  );
  box.append(form(RULE_FIELDS, obj.rule, rerender));
  return box;
}
// The sleeve's picture (default path assets/sleeves/cards/<id>.jpg, which the game uses when "image" is missing).
const sleeveThumb = (sleeve) =>
  assetURL(sleeve.image || `assets/sleeves/cards/${sleeve.id}.jpg`);
// Fields of one sleeve; the ID is asked only for new ones.
const sleeveFields = (changed, { added }) => [
  { key: "name", label: "Name", type: "text", placeholder: "Storm Dragon" },
  ...(added
    ? [
        {
          key: "id",
          label: "ID",
          type: "text",
          placeholder: "storm-dragon",
          hint: 'Lowercase letters, digits and "-", with at least one letter. Saved with the player\'s choice.',
        },
      ]
    : []),
  picture(
    "image",
    "Picture (a card back, 2:3)",
    (sleeve, file, ext) =>
      `assets/sleeves/${slug(sleeve.id || sleeve.name || "sleeve")}.${ext}`,
    "Shown on the player's face-down cards and Deck. 400 × 580 is plenty.",
    true,
  ),
  {
    key: "text",
    label: "How to unlock it (the text players read)",
    type: "text",
    wide: true,
    placeholder: "Win 3 duels against Storm Bosses.",
  },
  {
    key: "tier",
    label: "Shine",
    type: "select",
    empty: "None",
    options: SLEEVE_TIERS.map((tier) => [
      tier,
      tier[0].toUpperCase() + tier.slice(1),
    ]),
  },
  {
    key: "_rule",
    type: "custom",
    render: (obj, rerender) => ruleField(obj, rerender, changed),
  },
];
// "Game sleeves taken out": sleeves.json "remove" ids.
function removeSleeves(obj, changed) {
  return el(
    "div",
    { class: "field wide" },
    el("label", { text: "Game sleeves taken out" }),
    chips(
      () => obj.remove,
      (ids) => {
        if (ids) obj.remove = ids;
        else delete obj.remove;
      },
      () =>
        gameCosmetics().sleeves.list.map((sleeve) => [
          sleeve.id,
          sleeve.name + (sleeve.text ? ` · ${sleeve.text}` : ""),
        ]),
      { label: "Take out a game sleeve…", empty: "None" },
      changed,
    ),
    el("small", {
      class: "hint",
      text: "Players who chose one get the normal card back while the mod is on.",
    }),
  );
}

// ---- Music ----------------------------------------------------------------------------------------------------------------
// This mod's music tracks (those with an id).
const myTracks = () =>
  (mine("music.json").tracks || []).filter((track) => track.id);
// [id, label, group] of every track a screen or opponent can use: this mod's and the game's.
const trackOptions = () => [
  ...myTracks().map((track) => [
    track.id,
    `${track.title || track.id} (this mod)`,
    "This mod",
  ]),
  ...gameCosmetics().soundtrack.map((track) => [
    track.id,
    `${track.title}${track.game ? " · " + track.game : ""}`,
    "The game's music",
  ]),
];
// A select field (form.js) over every track a screen or opponent can use.
const trackSelect = () => ({
  label: "Track",
  type: "select",
  empty: "—",
  options: trackOptions,
});
// Many tracks at once (player question, Dec 10: "maybe 20 or so songs I'd like to bundle into the game"): each picked
// file becomes a track named after it; music files already in the mod but not a track yet can be turned into tracks too.
// Every track joins the players' music lists (each duelist, opponent and screen) in the game.
// Adds tracks to obj.tracks from [[file name, id -> path]] pairs; ids are made unique. Returns how many were added.
function addTracks(obj, named) {
  obj.tracks ??= [];
  const ids = new Set(obj.tracks.map((track) => track.id));
  let added = 0;
  for (const [name, path] of named) {
    const base = slug(name).slice(0, BULK_TRACK_ID_LENGTH) || "track";
    let id = base,
      suffix = 2;
    while (ids.has(id)) id = `${base}-${suffix++}`;
    ids.add(id);
    obj.tracks.push({
      title:
        name
          .replace(/[-_]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, MAX_TRACK_TITLE) || id,
      id,
      file: path(id),
    });
    added++;
  }
  return added;
}
// The "Add many tracks" and "Make tracks of unused music files" buttons.
function bulkTracks(obj, rerender, changed) {
  const used = new Set((obj.tracks || []).map((track) => track.file)),
    loose = Object.keys(project.assets).filter(
      (path) =>
        path.startsWith("assets/music/") && isAudio(path) && !used.has(path),
    );
  const many = el(
    "button",
    {
      type: "button",
      class: "add",
      onclick: async () => {
        const files = (await pickFiles(".mp3,.ogg,.m4a,.wav,audio/*")).filter(
          (file) => /\.(mp3|ogg|m4a|wav)$/i.test(file.name),
        );
        if (!files.length) return;
        const named = [];
        for (const file of files) {
          const ext = file.name.split(".").pop().toLowerCase();
          named.push([
            file.name.replace(/\.\w+$/, ""),
            (id) => `assets/music/${id}.${ext}`,
          ]);
        }
        const start = (obj.tracks || []).length,
          added = addTracks(obj, named);
        for (let i = 0; i < files.length; i++)
          await addAsset(obj.tracks[start + i].file, files[i]);
        changed();
        rerender();
        toast(
          `Added ${added} track${added > 1 ? "s" : ""}. Players find them in every music list of the game.`,
        );
      },
    },
    icon("plus"),
    el("span", { text: "Add many tracks…" }),
  );
  const adopt = loose.length
    ? el(
        "button",
        {
          type: "button",
          class: "add",
          onclick: () => {
            const added = addTracks(
              obj,
              loose.map((path) => [
                path
                  .split("/")
                  .pop()
                  .replace(/\.\w+$/, ""),
                () => path,
              ]),
            );
            changed();
            rerender();
            toast(
              `Made ${added} track${added > 1 ? "s" : ""} of the music files.`,
            );
          },
        },
        icon("sound"),
        el("span", {
          text: `Make tracks of ${loose.length} music file${loose.length > 1 ? "s" : ""} not used yet`,
        }),
      )
    : null;
  return el(
    "div",
    { class: "field wide" },
    el("div", { class: "row wrap" }, many, adopt),
    el("small", {
      class: "hint",
      text: "Pick as many sound files as you like: each becomes a track. Players can choose them for each duelist, opponent and screen in the game's Settings.",
    }),
  );
}

// Music per screen: music.json "screens" {screen: [track ids]}; several tracks take turns.
function screensField(obj, changed) {
  obj.screens ??= {};
  const box = el(
    "fieldset",
    { class: "list" },
    el(
      "div",
      { class: "list-head" },
      icon("screen"),
      el("strong", { text: "Music on the screens" }),
    ),
    el("small", {
      class: "hint",
      text: "Several tracks take turns. Empty: the game's music.",
    }),
  );
  for (const [screen, label] of Object.entries(MUSIC_SCREENS))
    box.append(
      el(
        "div",
        { class: "field wide" },
        el("label", { text: label }),
        chips(
          () => obj.screens[screen],
          (ids) => {
            if (ids) obj.screens[screen] = ids;
            else delete obj.screens[screen];
            if (!Object.keys(obj.screens).length) delete obj.screens;
          },
          trackOptions,
          { label: "Add a track…", empty: "The game's music" },
          changed,
        ),
      ),
    );
  return box;
}

// ---- Duel Looks -----------------------------------------------------------------------------------------------------------
// Groups of Look settings, in the order LOOK_SETTINGS lists them.
const LOOK_GROUPS = [...new Set(LOOK_SETTINGS.map((setting) => setting.group))];
// "#rgb", "#rrggbb" or "#rrggbbaa" -> "#rrggbb" for a colour picker, else null.
const hex6 = (value) =>
  /^#[0-9a-f]{6}$/i.test(value || "")
    ? value
    : /^#[0-9a-f]{3}$/i.test(value || "")
      ? "#" + [...value.slice(1)].map((digit) => digit + digit).join("")
      : /^#[0-9a-f]{8}$/i.test(value || "")
        ? value.slice(0, 7)
        : null;
// One Look setting: a picture picker, a font list, or a text box (with a colour swatch) checked by lookValue.
// Invalid text is shown as an error and not stored.
function settingRow(look, spec, base, rerender, changed) {
  const settings = look.settings,
    fallback = base[spec.key];
  if (spec.kind === "picture")
    return form(
      [
        picture(
          spec.key,
          spec.label,
          (obj, file, ext) =>
            `assets/looks/${slug(look.id || "look")}-${kebab(spec.key)}.${ext}`,
          spec.key === "duelPicture"
            ? 'Fills the duel screen. "Duel background" above becomes a tint over it (a colour with transparency, like #06121acc).'
            : spec.key === "cardBack"
              ? "Cards without a sleeve, the opponent's included."
              : "",
          true,
        ),
      ],
      settings,
      () => {
        changed();
        rerender();
      },
    );
  const wrap = el("div", { class: "field" }, el("label", { text: spec.label }));
  if (spec.kind === "font") {
    const sel = el(
      "select",
      {},
      ...gameCosmetics().looks.fonts.map((font) =>
        el("option", {
          value: font,
          text:
            {
              default: "The base Look's",
              serif: "Serif",
              sans: "Sans-serif",
              mono: "Monospace",
              card: "Card names",
              display: "Display (tall capitals)",
              pixel: "Pixel",
            }[font] || font,
        }),
      ),
    );
    sel.value = settings[spec.key] || "default";
    sel.onchange = () => {
      if (sel.value === "default") delete settings[spec.key];
      else settings[spec.key] = sel.value;
      changed();
      refresh(look);
    };
    wrap.append(sel);
    return wrap;
  }
  const text = el("input", {
    type: "text",
    value: settings[spec.key] || "",
    placeholder:
      fallback || (spec.kind === "length" ? "6px" : "the base Look's"),
    spellcheck: "false",
  });
  const bad = el("small", { class: "error" });
  const swatch =
    spec.kind === "length"
      ? null
      : el("input", {
          type: "color",
          title: "Pick a colour",
          "aria-label": spec.label + ": pick a colour",
        });
  // Shows a hint under a value lookValue refuses, and moves the colour swatch to the typed colour.
  const sync = () => {
    const value = text.value.trim(),
      ok = !value || lookValue(spec.kind, value) !== null;
    bad.textContent = ok
      ? ""
      : spec.kind === "length"
        ? "A length such as 6px or 50%."
        : spec.kind === "colour"
          ? "A colour such as #bcdff6, rgba(0,0,0,.5) or white."
          : "A colour or a gradient such as linear-gradient(#1b2a3a,#0b1420).";
    if (swatch) swatch.value = hex6(value || fallback) || "#000000";
  };
  text.oninput = () => {
    const value = text.value.trim();
    if (!value) delete settings[spec.key];
    else if (lookValue(spec.kind, value) !== null) settings[spec.key] = value;
    sync();
    changed();
    refresh(look);
  };
  if (swatch)
    swatch.oninput = () => {
      text.value = swatch.value;
      text.oninput();
    };
  sync();
  wrap.append(el("div", { class: "row" }, swatch, text), bad);
  return wrap;
}
// The preview element of each look, so refresh() can swap it after an edit.
const previews = new WeakMap();
// Redraws a look's preview in place when it is on screen.
function refresh(look) {
  const preview = previews.get(look);
  if (preview?.isConnected) preview.replaceWith(lookPreview(look));
}
// Builds the preview: a small picture of the duel screen with the Look's colours (and the base Look's where it sets
// none). The look's settings are laid over its base Look's defaults, and each value is checked with lookValue before
// it is put in a style.
function lookPreview(look) {
  const settings = {
      ...(gameCosmetics().looks.defaults[look.base || ""] || {}),
      ...look.settings,
    },
    pic = settings.duelPicture ? assetURL(settings.duelPicture) : null;
  // Sets a style property only when lookValue accepts the value as that kind (paint, colour or length); returns node.
  const set = (node, prop, value, kind = "paint") => {
    if (value && lookValue(kind, value) !== null)
      node.style.setProperty(prop, value);
    return node;
  };
  const box = el("div", {
    class: "look-preview",
    "aria-label": "Preview",
    style:
      "border-radius:8px;overflow:hidden;border:1px solid #ffffff22;max-width:420px;font:12px Arial,sans-serif;color:#e8f3f1",
  });
  box.style.background = pic
    ? `${settings.duelBackground && lookValue("paint", settings.duelBackground) ? (/gradient\(/.test(settings.duelBackground) ? settings.duelBackground : `linear-gradient(${settings.duelBackground},${settings.duelBackground})`) + "," : ""}url("${pic}") center/cover`
    : "#06121a";
  if (!pic) set(box, "background", settings.duelBackground);
  set(box, "color", settings.textColour, "colour");
  // The pieces of the miniature (LP meters, card zones, phase buttons, buttons), each painted with the Look's values.
  const meter = (enemy) =>
    set(
      el(
        "div",
        {
          style: `flex:1;padding:3px 6px;font-weight:bold;text-align:${enemy ? "right" : "left"};background:${enemy ? "linear-gradient(#bc4f65,#60112d)" : "linear-gradient(#568ee5,#1b3d7c)"}`,
        },
        set(el("span", { text: "8000" }), "color", settings.lifeText, "colour"),
      ),
      "background",
      enemy ? settings.enemyLifeMeter : settings.lifeMeter,
    );
  const lp = set(
    el(
      "div",
      { style: "display:flex;gap:4px;padding:2px" },
      meter(false),
      set(
        set(
          el("div", { text: "1", style: "padding:3px 8px;background:#16375c" }),
          "background",
          settings.turnBackground,
        ),
        "color",
        settings.turnText,
        "colour",
      ),
      meter(true),
    ),
    "background",
    settings.lpBarBackground,
  );
  const zone = () =>
    set(
      set(
        set(
          el("div", {
            style:
              "width:34px;height:46px;border:1px solid #a3afaa;border-radius:3px;background:#062b36b3",
          }),
          "background",
          settings.zoneBackground,
        ),
        "border-color",
        settings.zoneBorder,
        "colour",
      ),
      "border-radius",
      settings.zoneRadius,
      "length",
    );
  const zones = el(
    "div",
    {
      style:
        "display:grid;grid-template-columns:repeat(5,34px);gap:4px;justify-content:center;padding:8px",
    },
    ...Array.from({ length: 10 }, zone),
  );
  const phase = (active) =>
    set(
      set(
        el("span", {
          text: active ? "MP1" : "BP",
          style: `padding:2px 8px;border-radius:2px;background:${active ? "var(--a,#bcdff6)" : "linear-gradient(#a7b5be,#456474)"};color:#163344`,
        }),
        "background",
        active ? settings.phaseActiveBackground : settings.phaseBackground,
      ),
      "color",
      active ? settings.phaseActiveText : settings.phaseText,
      "colour",
    );
  const accent = lookValue("colour", settings.accent || "")
    ? settings.accent
    : "#bcdff6";
  const button = (primary) =>
    set(
      set(
        set(
          el("span", {
            text: primary ? "Start" : "Button",
            style:
              "padding:3px 10px;border:1px solid #628994;border-radius:4px;background:#122934",
          }),
          "background",
          primary
            ? settings.primaryButtonBackground
            : settings.buttonBackground,
        ),
        "color",
        primary ? settings.primaryButtonText : settings.buttonText,
        "colour",
      ),
      "border-color",
      settings.buttonBorder,
      "colour",
    );
  const back = settings.cardBack ? assetURL(settings.cardBack) : null;
  box.append(
    lp,
    zones,
    el(
      "div",
      {
        style:
          "display:flex;gap:6px;justify-content:center;align-items:center;padding:0 0 8px",
      },
      phase(false),
      phase(true),
      button(false),
      button(true),
      el("span", {
        style: `width:10px;height:10px;border-radius:50%;background:${accent}`,
        title: "Accent",
      }),
      back
        ? el("img", { src: back, alt: "Card back", style: "height:40px" })
        : null,
    ),
  );
  previews.set(look, box);
  return box;
}
// Preview plus the settings grouped in collapsible sections (a group opens when something in it is set).
function looksSettingsField(look, rerender, changed) {
  look.settings ??= {};
  const base = gameCosmetics().looks.defaults[look.base || ""] || {};
  const box = el(
    "div",
    { class: "field wide" },
    el("label", { text: "Preview" }),
    lookPreview(look),
    el("small", {
      class: "hint",
      text: "Empty settings keep the base Look's. Buttons and the duelist select follow these settings only on a base other than Default.",
    }),
  );
  for (const group of LOOK_GROUPS) {
    const specs = LOOK_SETTINGS.filter((setting) => setting.group === group),
      count = specs.filter((setting) => look.settings[setting.key]).length;
    const row = el(
      "details",
      { class: "item" },
      el(
        "summary",
        {},
        el("span", { class: "item-title", text: group }),
        el("span", { class: "muted", text: count ? `${count} set` : "" }),
      ),
    );
    row.open = count > 0;
    row.append(
      el(
        "div",
        { class: "form" },
        ...specs.map((spec) => settingRow(look, spec, base, rerender, changed)),
      ),
    );
    box.append(row);
  }
  return box;
}

// ---- The pages ------------------------------------------------------------------------------------------------------------
// helpers: {changed: () => void, opponents: () => [[ref, label]], characters: () => [[ref, label]]} from schemas.js.
export function cosmeticEditors(helpers) {
  const changed = () => helpers.changed();
  // Opponents and duelists in one list, each ref once.
  const anyone = () => {
    const seen = new Set(),
      out = [];
    for (const entry of [...helpers.opponents(), ...helpers.characters()])
      if (!seen.has(entry[0])) {
        seen.add(entry[0]);
        out.push(entry);
      }
    return out;
  };
  const refName = (ref) =>
    anyone().find((entry) => entry[0] === ref)?.[1] || "";
  return [
    {
      id: "sleeves",
      title: "Card sleeves",
      icon: "card",
      file: "sleeves.json",
      intro:
        "New card sleeves with their picture and how they unlock (each one is also an achievement), changes to the game's sleeves, and sleeves taken out.",
      fields: [
        {
          key: "add",
          label: "New sleeves",
          icon: "card",
          type: "list",
          itemLabel: "Sleeve",
          addLabel: "Add a sleeve",
          make: () => ({ rule: { kind: "default" } }),
          thumb: sleeveThumb,
          title: (s) => s.name || s.id || "Sleeve",
          badge: (s) =>
            s.rule?.kind && s.rule.kind !== "default"
              ? ["achievement", "chip-on"]
              : null,
          fields: sleeveFields(changed, { added: true }),
        },
        {
          key: "change",
          label: "Changed game sleeves",
          icon: "card",
          type: "map",
          keyLabel: "Sleeve",
          keyOptions: () =>
            gameCosmetics().sleeves.list.map((sleeve) => [
              sleeve.id,
              sleeve.name,
            ]),
          addLabel: "Change a game sleeve",
          title: (ref) =>
            gameCosmetics().sleeves.list.find((sleeve) => sleeve.id === ref)
              ?.text || "",
          fields: (ref) =>
            sleeveFields(changed, { added: false }).map((field) =>
              field.key === "_rule"
                ? {
                    ...field,
                    render: (obj, rerender) =>
                      obj.rule
                        ? ruleField(obj, rerender, changed)
                        : el(
                            "button",
                            {
                              type: "button",
                              class: "add",
                              onclick: () => {
                                obj.rule = { kind: "default" };
                                changed();
                                rerender();
                              },
                            },
                            icon("plus"),
                            el("span", { text: "Change how it unlocks" }),
                          ),
                  }
                : field,
            ),
        },
        {
          key: "_remove",
          type: "custom",
          render: (obj) => removeSleeves(obj, changed),
        },
      ],
    },
    {
      id: "music",
      title: "Music",
      icon: "sound",
      file: "music.json",
      intro:
        "New music tracks, and which track plays on each screen, against each opponent, in each boss duel, with each of your duelists and while a monster is on the field. Players can still pick their own tracks in Settings.",
      fields: [
        {
          key: "_bulk",
          type: "custom",
          render: (obj, rerender) => bulkTracks(obj, rerender, changed),
        },
        {
          key: "tracks",
          label: "New tracks",
          icon: "sound",
          type: "list",
          itemLabel: "Track",
          addLabel: "Add a track",
          title: (track) => track.title || track.id || "Track",
          fields: [
            {
              key: "title",
              label: "Title",
              type: "text",
              placeholder: "Storm Theme",
            },
            {
              key: "id",
              label: "ID",
              type: "text",
              placeholder: "storm-theme",
              hint: 'Lowercase letters, digits and "-" (up to 40).',
            },
            {
              key: "file",
              label: "Sound (MP3, OGG, M4A or WAV)",
              type: "asset",
              kind: "audio",
              own: true,
              placeholder: "assets/music/storm-theme.mp3",
              suggest: (track, file, ext) => {
                if (!track.id)
                  track.id =
                    slug(track.title || file.name.replace(/\.\w+$/, "")).slice(
                      0,
                      MAX_TRACK_ID,
                    ) || "track";
                return `assets/music/${track.id}.${ext}`;
              },
              hint: "Loaded only when it plays. Keep tracks small (a 3-minute MP3 at 128 kbps is about 3 MB).",
            },
          ],
        },
        {
          key: "_screens",
          type: "custom",
          render: (obj) => screensField(obj, changed),
        },
        {
          key: "opponents",
          label: "Duel music per opponent",
          icon: "boss",
          type: "map",
          keyLabel: "Opponent",
          keyOptions: anyone,
          addLabel: "Pick an opponent",
          title: refName,
          value: trackSelect(),
        },
        {
          key: "bosses",
          label: "Boss music (when they are the boss)",
          icon: "boss",
          type: "map",
          keyLabel: "Boss",
          keyOptions: anyone,
          addLabel: "Pick a boss",
          title: refName,
          value: trackSelect(),
        },
        {
          key: "characters",
          label: "Duel music per playable duelist",
          icon: "duelist",
          type: "map",
          keyLabel: "Duelist",
          keyOptions: helpers.characters,
          addLabel: "Pick a duelist",
          title: refName,
          value: trackSelect(),
          hint: "Plays in duels with this duelist, unless the opponent or boss has music of its own above.",
        },
        // Dec 23 (Daa Loo Maa, Discord Dec 20): music while a monster is face-up on the field (music.json "monsters").
        {
          key: "monsters",
          label: "Music while a monster is on the field",
          icon: "sound",
          type: "map",
          keyLabel: "Monster (name or passcode)",
          keyList: "dl-cards",
          keyNumeric: true,
          newKey: "card",
          addLabel: "Add a monster",
          title: (k) => {
            const c = game.cards.find((x) => String(x[0]) === String(k));
            return c ? `${c[1]} (${c[0]})` : k;
          },
          value: trackSelect(),
          hint: "Takes over the duel music while that monster is face-up on either side, like a legendary monster's theme. Players who turn off Legendary Monster Music keep the duel music.",
        },
      ],
    },
    // Dec 23 (user): the full-screen summon of the game's legendary monsters, for any monster a mod picks.
    {
      id: "summons",
      title: "Summon animations",
      icon: "play",
      file: "summons.json",
      intro:
        "Give any monster the full-screen summon the game's legendary monsters have (Blue-Eyes White Dragon, Dark Magician...): its picture and name light up the field with the summon music. Players who turn off Summon Cut-ins in Settings › Effects don't see it.",
      fields: [
        {
          key: "monsters",
          label: "Monsters",
          icon: "play",
          type: "map",
          keyLabel: "Monster (name or passcode)",
          keyList: "dl-cards",
          keyNumeric: true,
          newKey: "card",
          addLabel: "Add a monster",
          title: (k) => {
            const c = game.cards.find((x) => String(x[0]) === String(k));
            return c ? `${c[1]} (${c[0]})` : k;
          },
          fields: () => [
            {
              key: "color",
              label: "Colour of the light",
              type: "text",
              placeholder: "#bcdff6",
              hint: "A colour like #ff5252. Empty: pastel blue.",
            },
            {
              key: "hearts",
              label: "Hearts (like Dark Magician Girl)",
              type: "bool",
            },
          ],
        },
      ],
    },
    {
      id: "lines",
      title: "Opponent lines",
      icon: "emote",
      file: "lines.json",
      intro:
        "What opponents say when a duel starts and when they win or lose, with voice clips, and their pictures when they win or lose.",
      fields: [
        {
          key: "opponents",
          label: "Opponents",
          icon: "boss",
          type: "map",
          keyLabel: "Opponent",
          keyOptions: anyone,
          addLabel: "Pick an opponent",
          title: refName,
          thumb: ({ value }) =>
            value?.win_picture ? assetURL(value.win_picture) : null,
          fields: (ref) => [
            ...Object.entries(LINE_MOMENTS).map(([moment, label]) => ({
              key: moment,
              label,
              type: "list",
              itemLabel: "Line",
              addLabel: "Add a line",
              title: (line) =>
                line.text || (line.voice ? "Voice only" : "Line"),
              itemIcon: "emote",
              hint: "One is picked at random each time.",
              fields: [
                {
                  key: "text",
                  label: "Text (up to 80 characters)",
                  type: "text",
                  wide: true,
                },
                sound(
                  "voice",
                  "Voice clip",
                  (line, file, ext) =>
                    `assets/voices/${slug(ref)}-${moment}-${slug(file.name.replace(/\.\w+$/, ""))}.${ext}`,
                ),
              ],
            })),
            picture(
              "win_picture",
              "Picture when they win",
              (obj, file, ext) => `assets/opponents/${slug(ref)}-win.${ext}`,
              "Replaces their portrait on the duel screen when the duel ends.",
              true,
            ),
            picture(
              "lose_picture",
              "Picture when they lose",
              (obj, file, ext) => `assets/opponents/${slug(ref)}-lose.${ext}`,
              "",
              true,
            ),
          ],
        },
      ],
    },
    {
      id: "looks",
      title: "Duel Looks",
      icon: "screen",
      file: "looks.json",
      intro:
        "New Duel Looks players pick in Settings › Look: start from one of the game's Looks and change its colours, backgrounds, fonts and card back. No code: for anything else, use Screen edits & style.",
      fields: [
        {
          key: "add",
          label: "New Duel Looks",
          icon: "screen",
          type: "list",
          itemLabel: "Look",
          addLabel: "Add a Duel Look",
          make: () => ({ base: "", settings: {} }),
          title: (look) => look.name || look.id || "Look",
          thumb: (look) => (look.preview ? assetURL(look.preview) : null),
          fields: [
            {
              key: "name",
              label: "Name (up to 30 characters)",
              type: "text",
              placeholder: "Storm Field",
            },
            {
              key: "id",
              label: "ID",
              type: "text",
              placeholder: "storm-field",
              hint: '2-40 lowercase letters, digits and "-".',
            },
            {
              key: "base",
              label: "Starts from",
              type: "select",
              empty: "Default",
              options: () =>
                gameCosmetics()
                  .looks.bases.filter(([id]) => id)
                  .map(([id, name]) => [id, name]),
              rerender: true,
            },
            picture(
              "preview",
              "Picture in the Look picker",
              (look, file, ext) =>
                `assets/looks/${slug(look.id || look.name || "look")}-preview.${ext}`,
              "A small screenshot of the Look (the game's are 320 × 200). Without one, the base Look's picture is shown.",
              true,
            ),
            {
              key: "_settings",
              type: "custom",
              render: (look, rerender) =>
                looksSettingsField(look, rerender, changed),
            },
          ],
        },
      ],
    },
  ];
}
// Ids of the pages above, for schemas.js.
export const COSMETIC_PAGES = ["sleeves", "music", "summons", "lines", "looks"];
// Checks before export (store.js check): what the game would refuse or report.
export function cosmeticChecks(files, err, warn) {
  const sleeves = project.files["sleeves.json"];
  for (const sleeve of sleeves?.add || []) {
    if (!/^(?=[a-z0-9-]*[a-z])[a-z0-9-]{1,64}$/.test(sleeve.id || ""))
      err(
        `Sleeve "${sleeve.name || sleeve.id || "?"}": its ID must be lowercase letters, digits and "-", with a letter.`,
      );
    else if (
      gameCosmetics().sleeves.list.some(
        (gameSleeve) => gameSleeve.id === sleeve.id,
      )
    )
      err(`Sleeve ${sleeve.id} already exists in the game: change it instead.`);
    if (!files.has(sleeve.image || `assets/sleeves/cards/${sleeve.id}.jpg`))
      err(`Sleeve ${sleeve.id || sleeve.name || "?"} has no picture.`);
    const rule = sleeve.rule || {};
    if (
      rule.kind &&
      rule.kind !== "default" &&
      ((["mod", "profile", "lifetime", "duel", "win", "run", "mark"].includes(
        rule.kind,
      ) &&
        !rule.key) ||
        (rule.kind === "achievement" && !rule.id) ||
        (rule.kind === "win_control" && !rule.cards?.length))
    )
      err(`Sleeve ${sleeve.id || "?"}: its unlock rule is not filled in.`);
  }
  const music = project.files["music.json"];
  {
    const used = new Set((music?.tracks || []).map((track) => track.file));
    const loose = [...files.keys()].filter(
      (path) =>
        path.startsWith("assets/music/") &&
        /\.(mp3|ogg|m4a|wav)$/i.test(path) &&
        !used.has(path),
    );
    if (loose.length)
      warn(
        `${loose.length} music file${loose.length > 1 ? "s are" : " is"} not a track, so players never hear ${loose.length > 1 ? "them" : "it"} (${loose.slice(0, 3).join(", ")}${loose.length > 3 ? "…" : ""}). On Music, use "Make tracks of … music files".`,
      );
  }
  for (const track of music?.tracks || []) {
    if (!TRACK_ID.test(track.id || ""))
      err(
        `Track "${track.title || track.id || "?"}": its ID must be lowercase letters, digits and "-".`,
      );
    else if (!track.file || !files.has(track.file))
      err(`Track ${track.id} has no sound file.`);
  }
  const looks = project.files["looks.json"];
  for (const look of looks?.add || []) {
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(look.id || ""))
      err(
        `Duel Look "${look.name || look.id || "?"}": its ID must be 2-40 lowercase letters, digits and "-".`,
      );
    if (!look.name) warn(`Duel Look ${look.id || "?"} has no name.`);
    for (const [key, value] of Object.entries(look.settings || {})) {
      const spec = LOOK_SETTINGS.find((setting) => setting.key === key);
      if (!spec || lookValue(spec.kind, value) === null)
        err(
          `Duel Look ${look.id || "?"}: "${value}" is not a valid value for ${spec?.label || key}.`,
        );
    }
  }
}
CHECKS.push(cosmeticChecks);
