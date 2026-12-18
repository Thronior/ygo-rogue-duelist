// Shop items that open a menu for free, and menu buttons that cost things and trade cards (user, Dec 11: "make it so
// that added items in the shop can also open a menu and be free to access. For example players should be able to add a
// button to the shop that lets them trade cards for money or random other cards"). shop.json "menu"/"button"
// (mod_shop_items.py), menus.json buttons with "pay", "pay_lp", "trade_cards", "coins_per_card", "random_cards"
// (mod_events.reward, _pay). Runs the real campaign on merged files.
//   runtime/ai/node.exe tools/tests/test_mod_shop_trade.mjs      (run tools/build_android.py --sync-only first)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { patchCampaign } from "../../android/web/mod-merge.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const enc = new TextEncoder();
const files = {
  "shop.json": {
    items: [
      {
        id: "trader",
        name: "Card trader",
        text: "Trade cards.",
        price: 50,
        menu: "trader",
      },
      { id: "desk", name: "Trade desk", menu: "trader", button: true },
      { id: "tent", name: "Tent", price: 30, gives: { lp: 100 } },
    ],
  },
  "menus.json": {
    menus: {
      trader: {
        title: "Card trader",
        items: [
          { text: "Trade your spare cards." },
          {
            button: "Sell 1 card for 10 coins",
            do: [{ trade_cards: { n: 1 }, coins_per_card: 10 }],
          },
          {
            button: "Trade 2 monsters for a random card",
            do: [
              {
                trade_cards: { n: 2, kind: "monster" },
                random_cards: { n: 1, from: [89631139] },
              },
            ],
          },
          {
            button: "Sell up to 3 for 5 each",
            do: [{ trade_cards: { n: 3, up_to: true }, coins_per_card: 5 }],
          },
          {
            button: "Buy a Blue-Eyes for 40 coins",
            do: [{ pay: 40, cards: [89631139] }],
          },
          {
            button: "2 random cards for 500 LP",
            do: [{ pay_lp: 500, random_cards: { n: 2 } }],
          },
        ],
      },
    },
  },
};
const mod = {
  id: "t",
  manifest: { id: "t", name: "T", version: "1" },
  trusted: false,
  files: new Map(
    Object.entries(files).map(([k, v]) => [k, enc.encode(JSON.stringify(v))]),
  ),
};
const problems = [];
const campaign = patchCampaign(
  JSON.parse(fs.readFileSync(path.join(WEB, "campaign-files.json"), "utf8")),
  [mod],
  problems,
);
assert.deepEqual(problems, []);
for (const name of ["game/mod_shop_items.py", "game/mod_events.py"])
  campaign[name] = fs.readFileSync(path.join(ROOT, name), "utf8");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ygo-trade-"));
let out;
try {
  for (const [name, text] of Object.entries(campaign)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  fs.writeFileSync(
    path.join(dir, "_check.py"),
    `
import json,random,sys,os
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import campaign as g, mod_events, mod_hooks
g.RUNTIME.mkdir(parents=True, exist_ok=True)
out={}
run=g.new_run(0,random.Random(1),0,0)
run['stage']='shop';g.restock(run,random.Random(2))
out['shop']=[dict(name=x['name'],price=x['price'],menu=x.get('menu'),button=x.get('button')) for x in run['shop'] if x['kind']=='mod']
def attempt(fn):
  try:return dict(ok=fn())
  except ValueError as e:return dict(error=str(e))
idx=next(i for i,x in enumerate(run['shop']) if x.get('menu') and not x.get('button'))
out['buy_menu']=attempt(lambda:g.buy(run,idx))
deck=set(run['selected'])
spare=[i for i in range(len(run['pool'])) if i not in deck]
if len(spare)<4:
  run['pool']+= [40640057,40640057,46986414,55144522];spare=[i for i in range(len(run['pool'])) if i not in deck]
ref='menu:t:trader:'
def press(item,cards=None):
  return attempt(lambda:mod_events.reward(run,{'ref':ref+str(item),'action':0,**({'cards':cards} if cards is not None else {})},random.Random(4)))
gold=run['gold'];size=len(run['pool']);sold=run['pool'][spare[0]];deck_ids=[run['pool'][i] for i in run['selected']]
out['sell']=press(1,[spare[0]]);out['sell_gold']=run['gold']-gold;out['sell_size']=size-len(run['pool'])
out['deck_kept']=[run['pool'][i] for i in run['selected']]==deck_ids
out['sell_deck_card']=press(1,[sorted(deck)[0]])
out['sell_none']=press(1,[])
mons=[i for i in range(len(run['pool'])) if i not in set(run['selected']) and g.BY_ID[run['pool'][i]]['data']['type']&1]
spells=[i for i in range(len(run['pool'])) if i not in set(run['selected']) and g.BY_ID[run['pool'][i]]['data']['type']&2]
out['trade_spell']=press(2,mons[:1]+spells[:1]) if spells else dict(error='skip')
out['trade_mons']=press(2,mons[:2])
gold=run['gold'];out['up_to']=press(3,[i for i in range(len(run['pool'])) if i not in set(run['selected'])][:2]);out['up_to_gold']=run['gold']-gold
run['gold']=10;out['too_poor']=press(4)
run['gold']=100;size=len(run['pool']);out['buy_card']=press(4);out['buy_card_gold']=run['gold'];out['buy_card_last']=run['pool'][-1]
run['lp']=400;out['lp_short']=press(5)
run['lp']=2000;out['lp_ok']=press(5);out['lp_after']=run['lp']
print(json.dumps(out))
`,
  );
  out = JSON.parse(
    execFileSync(
      path.join(ROOT, "python/python.exe"),
      ["-B", path.join(dir, "_check.py"), dir],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .trim()
      .split("\n")
      .pop(),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

const shop = Object.fromEntries(out.shop.map((x) => [x.name, x]));
assert.equal(shop["Card trader"].price, 0, "a menu item is free");
assert.equal(shop["Card trader"].menu, "t:trader");
assert.equal(shop["Card trader"].button, false);
assert.equal(shop["Trade desk"].button, true, "a menu item can be a button");
assert.equal(shop["Tent"].price, 30, "a normal item still costs");
assert.match(
  out.buy_menu.error || "",
  /opens a menu/,
  "a menu item is opened, not bought",
);
assert.deepEqual(out.sell.ok?.traded?.length, 1);
assert.equal(out.sell_gold, 10, "10 coins for the card");
assert.equal(out.sell_size, 1, "the card left the card pool");
assert.ok(out.deck_kept, "the deck still holds the same cards");
assert.match(
  out.sell_deck_card.error || "",
  /cannot be traded/,
  "deck cards are not traded unless the button allows it",
);
assert.match(out.sell_none.error || "", /Pick 1 card/);
if (!out.trade_spell.error?.startsWith("skip"))
  assert.match(
    out.trade_spell.error || "",
    /cannot be traded/,
    "only monsters for that button",
  );
assert.deepEqual(
  out.trade_mons.ok?.cards,
  [89631139],
  "2 monsters gave the random card from its list",
);
assert.equal(out.up_to_gold, 10, "up to 3 cards: 2 cards, 5 coins each");
assert.match(out.too_poor.error || "", /costs 40 coins/);
assert.equal(out.buy_card_gold, 60);
assert.equal(out.buy_card_last, 89631139, "paid 40 coins for the card");
assert.match(out.lp_short.error || "", /costs 500 LP/);
assert.equal(out.lp_after, 1500);
assert.equal(out.lp_ok.ok?.cards?.length, 2, "500 LP for 2 random cards");
console.log(
  "PASS mod shop trade: free menu items and buttons, trades for coins and random cards, coin and LP costs, deck kept",
);
