// Full-screen pages and duels for trusted code mods (user, 2026-12-11: "Build both", after nguyendu's TCG Expansion:
// a game mode needs a screen of its own, and duels with its own decks, LP and opening whose result comes back to it).
// code/main.js gets, beside the usual api:
//   api.page({id, title, render(root, page), music})   registers a page; render draws it into root (the page body) and
//                                                       is called again on every redraw, so draw it from your own state
//   api.openPage(id, data)                               shows the page (page.data is data, kept when left out;
//                                                       page.redraw() draws it again)
//   api.duel({you, opponent, first, lua})                a duel on the Free Duel screen -> Promise of
//                                                       {winner: 'you' | 'opponent' | 'draw' | null, turns, left, error}
// After the duel the player is back on the page that started it (or the main menu). Nothing of the duel is saved.
// Imported by mobile.js.
const pages = new Map();
let current = null;
const ID = /^[a-z0-9][\w-]{0,39}$/i;

// api.page: checks a page definition and stores it under "<mod id>:<page id>". Throws a plain reason when bad.
export function registerPage(mod, def) {
  if (!def || typeof def !== 'object' || !ID.test(String(def.id || '')))
    throw Error('a page needs an id (letters, digits, - or _)');
  if (typeof def.render !== 'function') throw Error(`page "${def.id}" needs a render(root, page) function`);
  pages.set(`${mod}:${def.id}`, {
    mod,
    id: String(def.id),
    title: String(def.title || def.id).slice(0, 80),
    render: def.render,
    music: def.music ? String(def.music) : '',
    data: null
  });
}
// The same page object every time, so a page's data set after a duel (the duel's promise) reaches what is shown.
// openPage(id) with no data keeps the page's data.
export function openPage(mod, id, data) {
  const page = pages.get(`${mod}:${id}`);
  if (!page) throw Error(`this mod has no page "${id}"`);
  if (data !== undefined) page.data = data;
  current = page;
  return page;
}
// The page shown now, or null.
export const currentPage = () => current;
// Leaves the page (the next redraw shows the normal screens).
export const closePage = () => {
  current = null;
};

// Draws the current page with the game's page frame (shell: title, Settings, Menu). False when there is none.
export function drawPage({ app, shell, esc, toast }) {
  const page = current;
  if (!page) return false;
  shell(
    esc(page.title),
    `<div class="scroll mod-page" data-mod-page="${esc(page.mod + ':' + page.id)}"></div>`,
    '',
    'mod-page-screen'
  );
  const root = app.querySelector('.mod-page');
  const ctx = {
    get data() {
      return page.data;
    },
    set data(v) {
      page.data = v;
    },
    redraw: () => {
      if (current === page) drawPage({ app, shell, esc, toast });
    }
  };
  try {
    page.render(root, ctx);
  } catch (error) {
    console.error('Mod page', page.mod, page.id, error);
    root.textContent = '';
    toast(`This mod page failed (${error?.message || error}).`);
  }
  return true;
}

// ---- Duels ----------------------------------------------------------------------------------------------------------
const ids = (list, what, max, has) => {
  if (!Array.isArray(list)) throw Error(`${what} must be a list of card IDs`);
  if (list.length > max) throw Error(`${what} holds at most ${max} cards`);
  const out = list.map(Number),
    unknown = [...new Set(out.filter(id => !Number.isInteger(id) || !has(id)))];
  if (unknown.length)
    throw Error(
      `${what}: the game has no card ${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? ' …' : ''} (add official cards by their ID in cards/cards.json)`
    );
  return out;
};
// One side of api.duel (you or opponent), checked: deck, extra, LP (default 8000), opening hand (default 5),
// duelist and relics.
const side = (s, name, { has, characters }, fallback) => {
  if (!s || typeof s !== 'object') throw Error(`${name} is missing`);
  const main = ids(s.deck, `${name}.deck`, 200, has),
    extra = ids(s.extra || [], `${name}.extra`, 30, has);
  if (!main.length) throw Error(`${name}.deck is empty`);
  const lp = s.lp == null ? 8000 : Math.round(Number(s.lp));
  if (!(lp >= 1 && lp <= 1e6)) throw Error(`${name}.lp must be 1 to 1,000,000`);
  const draw = s.draw == null ? 5 : Math.round(Number(s.draw));
  if (!(draw >= 0 && draw <= 20)) throw Error(`${name}.draw must be 0 to 20`);
  const ch = s.character == null ? fallback : Number(s.character);
  if (!Number.isInteger(ch) || ch < 0 || ch >= characters)
    throw Error(`${name}.character must be a duelist index (0 to ${characters - 1})`);
  const relics = (Array.isArray(s.relics) ? s.relics : []).map(String).slice(0, 40);
  return { deck: { main, extra }, lp, draw, character: ch, relics };
};
// api.duel's options -> the Free Duel setup (mobile.js startSandbox). Throws with a plain reason.
export function duelSetup(opts, { has, characters }) {
  if (!opts || typeof opts !== 'object') throw Error('api.duel needs {you, opponent}');
  const you = side(opts.you, 'you', { has, characters }, 0),
    them = side(opts.opponent, 'opponent', { has, characters }, Math.min(1, characters - 1));
  const first = opts.first === 'you' ? 0 : opts.first === 'opponent' ? 1 : undefined;
  const lua = opts.lua == null ? '' : String(opts.lua);
  if (lua.length > 200000) throw Error('lua is at most 200,000 characters');
  return {
    characters: [you.character, them.character],
    decks: [you.deck, them.deck],
    relics: [you.relics, them.relics],
    allowed: [...new Set([...you.relics, ...them.relics])],
    first,
    lp: [you.lp, them.lp],
    draw: [you.draw, them.draw],
    extraPassives: lua
  };
}
// The result handed back to the mod.
export const duelResult = (winner, turns, extra = {}) => ({
  winner: winner === 0 ? 'you' : winner === 1 ? 'opponent' : winner == null ? null : 'draw',
  turns: Number(turns) || 0,
  left: false,
  ...extra
});
