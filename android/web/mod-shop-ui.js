// Mod shop looks and items. Imported by mobile.js, which calls decorateShop after drawing the shop.
// The shop screen in mods (shop.json "ui", user 2026-12-10: "allow for modding the shop itself, adding new options to it,
// etc. this will be mostly with code but add some code free functions especially for UI changes"). Items a mod sells
// (kind "mod", mod_shop_items.py) and code-free looks; code mods get api.on('shop', ({root, run, addButton}) => ...)
// after every draw of the shop.
//   "ui": {"lines": {"welcome": ["Welcome to my shop!"], "pack": [...], "poke": [...]}, "keeper": "assets/shop/keeper.png",
//          "keeper_name": "Pegasus",
//          "background": "assets/shop/bg.jpg", "accent": "#7fd3ff",
//          "labels": {"featured", "general", "packs", "relics", "specials", "buy", "reroll"},
//          "hide": ["reroll", "buy_all", "singles", "packs", "relics", "balance", "scorecard", "relic_ledger", "tour", "keeper"]}
// Several mods: later mods' values win, "hide" lists add up (mod-merge.js mergeShopLooks).
import { modAssetURL, modEvents } from './mod-loader.js';
import { setLines } from './shopkeeper-talk.js';

const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// PAGE: the shop page element every look rule is scoped to. HIDE: shop.json "hide" name -> CSS selectors of the parts to hide.
// LABELS: shop.json "labels" name -> selector of the heading or label whose text a mod replaces. Both depend on the shop markup in mobile.js.
const PAGE = '.page.shop-compact';
const HIDE = {
  reroll: '.shop-reroll-counter,.shop-reroll-landscape',
  buy_all: '.shop-buy-all',
  singles: '.shop-stock>h3:first-child,.singles-featured,.general-stock-heading,.singles-general',
  packs: '.booster-heading,.packs',
  relics: 'aside>h3:not(.mod-shop-heading),.relics:not(.mod-shop-items)',
  balance: '.shop-balance',
  scorecard: '[data-do=scorecard]',
  relic_ledger: '[data-do=relic-ledger]',
  tour: '[data-do=shop-tour]',
  keeper: '.shop-counter .keeper'
};
const LABELS = {
  featured: '.shop-stock>h3:first-child',
  general: '.general-stock-heading',
  packs: '.booster-heading',
  relics: 'aside>h3:not(.mod-shop-heading)',
  specials: '.mod-shop-heading',
  buy: '.shop-buy>b',
  reroll: '.shop-reroll-counter>b,.shop-reroll-landscape>b'
};
// Mod file path -> URL (mod files come from the loaded mod; anything else is used as given).
const asset = path => (path ? modAssetURL(path) || path : '');
// Only plain colour values (hex, rgb/rgba, a colour name) pass, so a mod cannot inject other CSS through "accent".
const cssColor = v => (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(String(v || '')) ? String(v) : '');

// One mod item for the shop's product tiles: {name, img, description}.
export function modShopItem(x) {
  return { name: x.name || 'Item', description: x.text || '', img: asset(x.icon) || 'assets/ui/coins.png' };
}
export const modShopInfo = x => `<h3>${esc(x.name || 'Item')}</h3>${x.text ? `<p>${esc(x.text)}</p>` : ''}`;

// styled: the CSS currently in the <style id="mod-shop-looks"> element. linesFrom: the looks object whose speech lines were
// last sent to shopkeeper-talk.js.
let styled = '',
  linesFrom = null;
// CSS text for the code-free looks: hidden parts, background picture and accent colour, all scoped under PAGE.
function looksStyle(looks) {
  const rules = [];
  if (looks.hide.length)
    rules.push(
      `${looks.hide
        .map(h =>
          HIDE[h]
            .split(',')
            .map(s => `${PAGE} ${s}`)
            .join(',')
        )
        .join(',')}{display:none!important}`
    );
  const bg = asset(looks.background);
  if (bg)
    rules.push(
      `${PAGE}{background-image:url("${bg.replace(/"/g, '%22')}");background-size:cover;background-position:center}`
    );
  const accent = cssColor(looks.accent);
  if (accent) rules.push(`${PAGE} h3{color:${accent}}${PAGE} .price-badge{border-color:${accent}}`);
  return rules.join('\n');
}

// After each draw of the shop (renderShop): looks, then the code mods' "shop" event.
export function decorateShop(root, run, content) {
  const looks = content?.modShop;
  if (looks) {
    const css = looksStyle(looks);
    if (looks !== linesFrom) {
      linesFrom = looks;
      setLines(looks.lines);
    }
    if (css !== styled) {
      styled = css;
      let el = document.getElementById('mod-shop-looks');
      if (!el) {
        el = document.createElement('style');
        el.id = 'mod-shop-looks';
        document.head.append(el);
      }
      el.textContent = css;
    }
    const page = root.querySelector(PAGE) || root;
    for (const [key, text] of Object.entries(looks.labels || {}))
      if (LABELS[key])
        for (const el of page.querySelectorAll(LABELS[key])) {
          const first = [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
          if (first) first.textContent = String(text);
          else el.prepend(String(text));
        }
    if (looks.keeper) {
      const img = page.querySelector('.shop-counter .keeper img');
      if (img) img.src = asset(looks.keeper);
    }
    if (looks.keeper_name) {
      const k = page.querySelector('.shop-counter .keeper');
      k?.setAttribute('aria-label', looks.keeper_name);
      k?.querySelector('img')?.setAttribute('alt', looks.keeper_name);
    }
  }
  const buttons = root.querySelector('.shop-reference-buttons');
  modEvents.emit('shop', {
    root,
    run,
    content,
    // addButton('Label', () => ...): a button beside the shop's Relics / Coin scorecard buttons, for this draw.
    addButton(label, onclick) {
      if (!buttons) return null;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mod-shop-button';
      b.textContent = String(label);
      b.onclick = onclick;
      buttons.append(b);
      return b;
    }
  });
}
