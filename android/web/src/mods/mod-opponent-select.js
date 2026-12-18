// The "choose your next opponent" screen made editable by code mods (user, Dec 12: "Also allow for code injection to
// completely change what it looks like in general and what it does in general"). A trusted mod's
// code/opponent-select.js gets only `screen`, nothing else of the game:
//   export default function opponentSelect(screen) {
//     screen.addButton({id, label, title, onClick(ctx)})          a button under the opponents
//     screen.addSection({id, title, where: 'top' | 'bottom', render(root, ctx)})
//                                                                a panel above or below the opponents
//     screen.decorate({id, card(el, opponent, ctx)})              change each opponent's card after it is drawn
//     screen.replace({id, render(root, ctx)})                     draw the whole screen yourself (the last mod's wins);
//                                                                ctx.gameScreen(root) puts the game's own cards in root
//     screen.onChoose({id, choose(opponent, ctx)})                runs when the player picks an opponent; false (or a
//                                                                promise of false) keeps them on the screen
//   }
// An opponent: {id, name, picture, revealed, boss, reward: {category, label, pack, packName, relic, relicName}, curses}
// ctx: {mod, opponents(), run: {lp, coins, round, duel, loop, boss, duelist}, choose(id), reveal(id), gameScreen(root),
//       toast(text), redraw(), command(name, value)}
// A mistake in a mod's code shows a toast once and the screen goes on without that part. Nothing here runs when no
// mod adds anything, so the screen costs nothing extra without mods.
const items = {
  button: [],
  section: [],
  decorate: [],
  replace: [],
  choose: [],
};
const ID = /^[a-z0-9][\w-]{0,39}$/i;
let host = null;
const failed = new Set();

// mobile.js: {opponents() -> opponents, info() -> run, start(id), reveal(id), command(name, value), toast(text), redraw()}.
export function setRouteScreenHost(h) {
  host = h;
}
export const hasRouteAddons = () =>
  Object.values(items).some((list) => list.length > 0);
export const hasRouteChooseHooks = () => items.choose.length > 0;

function oops(item, what, error) {
  console.error("Mod opponent screen", item.key, error);
  if (failed.has(item.key + what)) return;
  failed.add(item.key + what);
  host?.toast(
    `${item.mod.name}: its opponent screen ${what} failed (${error?.message || error}).`,
  );
}
function ctxFor(item, game = null) {
  const h = host;
  return {
    mod: { ...item.mod },
    opponents: () => h.opponents(),
    get run() {
      return h.info();
    },
    // Starts the duel against one of the screen's opponents, as the player's own tap (the onChoose hooks do not run).
    choose: (id) => h.start(Number(id)),
    // Reveals a hidden opponent for its usual price; resolves to false when the player cannot pay.
    reveal: (id) => h.reveal(Number(id)),
    // The game's own opponent cards (and the boss banner and reroll on boss duels), moved into root.
    gameScreen: (root) => {
      if (game && root) root.append(...game.childNodes);
    },
    toast: (text) => h.toast(String(text).slice(0, 300)),
    redraw: () => h.redraw(),
    // This mod's own code/python/commands.py (dispatch(name, value, save)).
    command: (name, value) => h.command(`mod:${item.mod.id}:${name}`, value),
  };
}

// What code/opponent-select.js gets.
function api(mod) {
  const add = (kind, def, needs, name = kind) => {
    if (!def || typeof def !== "object" || !ID.test(String(def.id || "")))
      throw Error(`screen.${name} needs an id (letters, digits, - or _)`);
    if (typeof def[needs] !== "function")
      throw Error(`${name} "${def.id}" needs ${needs}()`);
    const key = `mod:${mod.id}:${def.id}`,
      list = items[kind],
      old = list.findIndex((x) => x.key === key);
    const item = {
      ...def,
      key,
      mod,
      label: String(def.label || def.title || def.id).slice(0, 40),
      title: String(def.title || "").slice(0, 80),
      where: def.where === "bottom" ? "bottom" : "top",
    };
    if (old >= 0) list[old] = item;
    else list.push(item);
  };
  return Object.freeze({
    addButton: (def) => add("button", def, "onClick", "addButton"),
    addSection: (def) => add("section", def, "render", "addSection"),
    decorate: (def) => add("decorate", def, "card", "decorate"),
    replace: (def) => add("replace", def, "render", "replace"),
    onChoose: (def) => add("choose", def, "choose", "onChoose"),
  });
}
// The trusted mods' code/opponent-select.js files (mod-loader.js routeScreenCode), in load order. Returns the problems.
export async function startRouteScreenMods(list) {
  const problems = [];
  for (const { mod, url } of list) {
    const info = { id: mod.id, name: mod.manifest?.name || mod.id };
    try {
      const module = await import(url);
      if (typeof module.default !== "function")
        throw Error("code/opponent-select.js must export a default function");
      await module.default(api(info));
    } catch (error) {
      console.error(error);
      problems.push(
        `${info.name}: its opponent screen code failed (${error.message}).`,
      );
    }
  }
  return problems;
}

// ---- The screen (mobile.js renderRoutes, after the game drew it) -------------------------------------------------------
export function drawRouteAddons(page) {
  if (!host || !page || !hasRouteAddons()) return;
  const header = page.querySelector(":scope > header"),
    body = [...page.children].filter((el) => el !== header);
  // A replacement: the game's own parts wait in a holder the mod may take them from (ctx.gameScreen).
  const replace = items.replace.at(-1);
  if (replace) {
    const game = document.createElement("div"),
      root = document.createElement("div");
    game.append(...body);
    root.className = "mod-route-screen";
    page.append(root);
    try {
      replace.render(root, ctxFor(replace, game));
    } catch (error) {
      oops(replace, "screen", error);
      root.remove();
      page.append(...game.childNodes);
    }
  }
  const routes = page.querySelector(".routes");
  if (items.decorate.length && routes) {
    const list = host.opponents();
    for (const el of routes.querySelectorAll("[data-encounter]")) {
      const opponent = list.find((o) => o.id === Number(el.dataset.encounter));
      if (!opponent) continue;
      for (const item of items.decorate) {
        try {
          item.card(el, { ...opponent }, ctxFor(item));
        } catch (error) {
          oops(item, "card change", error);
        }
      }
    }
  }
  const anchor = routes || page.querySelector(".mod-route-screen");
  if (!anchor) return;
  let last = anchor;
  for (const where of ["top", "bottom"])
    for (const item of items.section.filter((s) => s.where === where)) {
      const box = document.createElement("section"),
        inner = document.createElement("div");
      box.className = "mod-route-section";
      box.dataset.modRouteSection = item.key;
      if (item.title) {
        const h = document.createElement("h3");
        h.textContent = item.title;
        box.append(h);
      }
      inner.className = "mod-route-section-body";
      box.append(inner);
      if (where === "top") anchor.before(box);
      else {
        last.after(box);
        last = box;
      }
      try {
        item.render(inner, ctxFor(item));
      } catch (error) {
        box.remove();
        oops(item, "section", error);
      }
    }
  if (items.button.length) {
    const row = document.createElement("div");
    row.className = "mod-route-buttons";
    for (const item of items.button) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mod-route-button";
      b.textContent = item.label;
      if (item.title) b.title = item.title;
      b.onclick = async () => {
        try {
          await item.onClick(ctxFor(item));
        } catch (error) {
          oops(item, "button", error);
        }
      };
      row.append(b);
    }
    last.after(row);
  }
}
// The player picked an opponent: false when a mod keeps them on the screen.
export async function routeChooseAllowed(id) {
  if (!host || !items.choose.length) return true;
  const opponent = host.opponents().find((o) => o.id === id);
  if (!opponent) return true;
  for (const item of items.choose) {
    try {
      if ((await item.choose({ ...opponent }, ctxFor(item))) === false)
        return false;
    } catch (error) {
      oops(item, "choice", error);
    }
  }
  return true;
}
