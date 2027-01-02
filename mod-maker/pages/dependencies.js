// The Dependencies page (deps.js; Discord #51/58): other mods this one builds on, each in a tab of its own, read-only.
// Their cards are in the Maker's card lists; nothing here changes their files.
import { el } from "../form.js";
import { icon, cardIcon } from "../icons.js";
import { toast } from "../ui.js";
import { project } from "../store.js";
import { peekable } from "../card-peek.js";
import { deps, addDependency, removeDependency, depAssetURL } from "../deps.js";

let shown = null,
  openFile = null;
const SHOW_CARDS = 240;
const size = (n) =>
  n >= 1048576
    ? `${(n / 1048576).toFixed(1)} MB`
    : n >= 1024
      ? `${Math.round(n / 1024)} KB`
      : `${n} B`;
const dec = new TextDecoder();

function pickZip(then) {
  const input = el("input", { type: "file", accept: ".zip,application/zip" });
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try {
      await then(f);
    } catch (error) {
      toast(error.message, { level: "error", seconds: 8 });
    }
  };
  input.click();
}

export function renderDependencies(main, rerender) {
  const add = () =>
    pickZip(async (f) => {
      const d = await addDependency(f);
      shown = d.id;
      openFile = null;
      toast(
        `${d.name} is a dependency: its cards, relics, packs, duelists, curses, shop categories and menus are in your lists, and the game loads it before your mod.`,
        { level: "ok", seconds: 6 },
      );
      rerender();
    });
  main.append(
    el(
      "div",
      { class: "row wrap" },
      el(
        "button",
        { type: "button", class: "primary", onclick: add },
        icon("plus"),
        el("span", { text: "Add a mod (ZIP)…" }),
      ),
    ),
  );
  if (!deps.length) {
    main.append(
      el("p", {
        class: "muted",
        text: "No dependencies yet. Add the ZIP of a mod you build on: its cards, archetypes, relics, packs, duelists, curses, shop categories and menus show up in your lists, without mixing into your own files.",
      }),
    );
    return;
  }
  const d = deps.find((x) => x.id === shown) || deps[0];
  shown = d.id;
  const required = (project.files["mod.json"]?.requires || []).includes(d.id);
  main.append(
    el(
      "div",
      { class: "dep-tabs", role: "tablist" },
      ...deps.map((x) =>
        el(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": String(x === d),
            class: x === d ? "on" : "",
            onclick: () => {
              shown = x.id;
              openFile = null;
              rerender();
            },
          },
          icon("folder"),
          el("span", { text: x.name }),
        ),
      ),
    ),
  );
  const remove = async () => {
    const undo = await removeDependency(d.id);
    shown = null;
    rerender();
    toast(`${d.name} is no longer a dependency.`, {
      action: {
        label: "Undo",
        icon: "undo",
        run: async () => {
          await undo();
          shown = d.id;
          rerender();
        },
      },
    });
  };
  const replace = () =>
    pickZip(async (f) => {
      const n = await addDependency(f);
      if (n.id !== d.id)
        toast(
          `That ZIP is ${n.name}, another mod: it was added as one more dependency.`,
          { seconds: 6 },
        );
      else
        toast(`${n.name} v${n.version} replaces the old copy.`, {
          level: "ok",
        });
      shown = n.id;
      rerender();
    });
  main.append(
    el(
      "div",
      { class: "dep-panel" },
      el(
        "h3",
        {},
        el("span", { text: `${d.name} ` }),
        el("small", {
          class: "muted",
          text: `v${d.version}${d.author ? " by " + d.author : ""} · ID ${d.id}`,
        }),
      ),
      el("p", {
        class: required ? "hint" : "hint danger",
        text: required
          ? "Your mod requires it (Mod info › Required mods): players who turn your mod on get it turned on too, and it loads first. Players need it installed; your ZIP does not include it."
          : "Your mod does not require it any more (Mod info › Required mods): the game will not load it with your mod.",
      }),
      el(
        "div",
        { class: "row wrap" },
        el(
          "button",
          { type: "button", onclick: replace },
          icon("upload"),
          el("span", { text: "Replace with a newer ZIP…" }),
        ),
        el(
          "button",
          { type: "button", class: "danger", onclick: remove },
          icon("trash"),
          el("span", { text: "Remove" }),
        ),
      ),
    ),
  );
  // Its cards, read-only: right-click one to read it.
  const cards = d.cards;
  main.append(
    el(
      "h3",
      {},
      icon("card"),
      el("span", { text: ` Its cards (${cards.length})` }),
    ),
  );
  if (cards.length) {
    main.append(
      el(
        "div",
        { class: "cp-grid dep-cards" },
        ...cards.slice(0, SHOW_CARDS).map((c) => {
          const img = el("img", {
              alt: "",
              loading: "lazy",
              decoding: "async",
            }),
            face = el(
              "div",
              { class: "cp-face", title: `${c.name} (${c.id})` },
              img,
              el(
                "span",
                { class: "cp-fallback" },
                cardIcon(c),
                el("span", { text: c.name }),
              ),
            );
          const url =
            depAssetURL(`cards/art/${c.id}.jpg`) ||
            depAssetURL(`cards/art/${c.id}.png`);
          if (url) img.src = url;
          else face.classList.add("no-pic");
          img.onerror = () => face.classList.add("no-pic");
          return peekable(
            el(
              "article",
              { class: "cp-card" },
              face,
              el("small", { class: "dep-card-name", text: c.name }),
            ),
            c.id,
          );
        }),
      ),
    );
    if (cards.length > SHOW_CARDS)
      main.append(
        el("p", {
          class: "muted",
          text: `…and ${cards.length - SHOW_CARDS} more. All of them are in your card lists.`,
        }),
      );
  } else main.append(el("p", { class: "muted", text: "It adds no cards." }));
  // Its files, read-only.
  const paths = [...d.files.keys()].sort();
  main.append(
    el(
      "h3",
      {},
      icon("file"),
      el("span", { text: ` Its files (${paths.length})` }),
    ),
    el("p", {
      class: "hint",
      text: "Read-only: they stay that mod's. To change one of its cards for your mod, use Cards › Changed game cards, which now lists its cards too; its relics, packs, duelists and curses are changed the same way on their own pages.",
    }),
    el(
      "ul",
      { class: "dep-files" },
      ...paths.map((p) => {
        const b = d.files.get(p),
          n = b?.byteLength ?? b?.length ?? b?.size ?? 0,
          readable =
            /\.(json|lua|py|js|mjs|css|txt|md|ydk)$/i.test(p) && n < 400000;
        return el(
          "li",
          {},
          readable
            ? el(
                "button",
                {
                  type: "button",
                  class: "chip-link",
                  onclick: () => {
                    openFile = openFile === p ? null : p;
                    rerender();
                  },
                },
                el("span", { text: p }),
              )
            : el("span", { text: p }),
          el("small", { class: "muted", text: " " + size(n) }),
          openFile === p && readable
            ? el("pre", { class: "dep-file", text: dec.decode(b) })
            : null,
        );
      }),
    ),
  );
}
