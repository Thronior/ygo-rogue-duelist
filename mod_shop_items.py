"""The shop itself in mods (shop.json, user 2026-12-10: "allow for modding the shop itself, adding new options to it,
etc. this will be mostly with code but add some code free functions especially for UI changes").

mod-merge.js writes mods/shop.json: [{"mod": name, "id": mod id, "data": shop.json}] in load order. Code free:
  "items": [{"id": "tent", "name": "Healer's tent", "text": "Gain 1000 LP.", "price": 30, "icon": "assets/shop/tent.png",
             "chance": 1, "characters": [2, "aria"], "unlock": {...}, "limit": 1,
             "gives": {"lp": 1000, "coins": 0, "lose_lp": 0, "cards": [ids], "random_cards": {"from": [ids], "n": 1},
                       "relic": "key", "reset_rerolls": true}}]
      new things to buy, in a "Specials" row of the shop (kind "mod" in run['shop']). "chance" (0-1) is how often a
      stock has it, "limit" how often one run can buy it. An item with no "gives" does what the mod's code does.
      "menu": "<menus.json id>" makes it free: it opens that menu of the mod instead of being bought, as often as the
      player likes; "button": true shows it as a button beside Coin scorecard instead of a tile (user, Dec 11: "added
      items in the shop can also open a menu and be free to access ... a button to the shop that lets them trade cards
      for money or random other cards"). The menu's buttons give and cost things (mod_events.reward, _pay).
  "prices": {"single": 1, "pack": 1, "deck": 1, "relic": 1, "reroll": 1}   price multipliers (several mods multiply)
  "ui": {...}   looks only, read by the game's shop screen (android/web/mod-shop-ui.js)
Code (hooks.py of a trusted mod, mod_hooks.run):
  on_shop_stocked(run, items, rng)          a new stock was made: change, add or remove items (dicts) in place
  on_shop_item_bought(run, item, rng, obtained)   any item was bought; obtained is the list of card ids it gave
"""

import json
import random
from pathlib import Path

ROOT = Path(__file__).parent
# Shop sections a mod's "prices" can scale (a mod's "artifact" is the old name for "relic").
KINDS = ('single', 'pack', 'deck', 'relic', 'reroll')
_loaded = None  # cache of _load(): read mods/shop.json once per session
DEFAULT_ITEM_PRICE = 30  # coins for a shop item whose mod gives no "price"


def _problem(text):
    # Reports a mod mistake once, in the mod problems list shown to the player.
    import mod_hooks

    if text not in mod_hooks.problems:
        mod_hooks.problems.append(text)


def _load():
    """{'items': [...], 'prices': {kind: factor}} from mods/shop.json; checked once."""
    global _loaded
    if _loaded is not None:
        return _loaded
    _loaded = dict(items=[], prices={})
    path = ROOT / 'mods/shop.json'
    if not path.exists():
        return _loaded
    try:
        rows = json.loads(path.read_text(encoding='utf8'))
    except ValueError:
        return _loaded
    import mod_unlocks
    from mod_shop import _refs

    for row in rows:
        data, mod_name, mod_id = row.get('data') or {}, row.get('mod', ''), row.get('id', '')
        for kind, factor in (data.get('prices') or {}).items():
            kind = 'relic' if kind == 'artifact' else kind
            try:
                factor = float(factor)
            except (TypeError, ValueError):
                _problem(f'{mod_name}: shop.json price "{kind}" is a number (1 = the game\'s price)')
                continue
            if kind in KINDS and factor >= 0:
                _loaded['prices'][kind] = _loaded['prices'].get(kind, 1) * factor
        for raw in data.get('items') or []:
            if not isinstance(raw, dict) or not raw.get('id') or not raw.get('name'):
                _problem(f'{mod_name}: a shop item needs an "id" and a "name"')
                continue
            # key is unique across mods: the mod's id and the item's id; it is the shop item's id and the key of run['mod_shop_bought'].
            item = dict(raw, key=f'{mod_id}:{raw["id"]}', mod=mod_name)
            try:
                item['price'] = max(0, int(raw.get('price', DEFAULT_ITEM_PRICE)))
                item['chance'] = max(0.0, min(1.0, float(raw.get('chance', 1))))
            except (TypeError, ValueError):
                _problem(f'{mod_name}: shop item "{raw["id"]}" needs a whole-number "price" and a "chance" from 0 to 1')
                continue
            if raw.get('menu'):
                menu = str(raw['menu'])
                item.update(price=0, menu=menu if ':' in menu else f'{mod_id}:{menu}', button=bool(raw.get('button')))
                item.pop('limit', None)
            if raw.get('characters'):
                item['only'] = _refs(raw['characters'], f'{mod_name}: shop item "{raw["id"]}"')
            if raw.get('unlock'):
                mod_unlocks.register('shop_item', item['key'], raw['name'], raw['unlock'], mod_name)
            _loaded['items'].append(item)
    return _loaded


def price_factor(kind):
    """All mods' price multipliers for one shop section multiplied together (1 when none)."""
    return _load()['prices'].get('relic' if kind == 'artifact' else kind, 1)


def reroll_price(price):
    # Rounded half up like the shop screen (experience-ui.js shopRerollPrice reads run['mod_reroll_factor']).
    factor = price_factor('reroll')
    return price if factor == 1 else max(0, int(price * factor + 0.5))


def _offered(run, item, rng):
    # Whether this stock includes the mod item: right duelist, under its buy limit, unlocked, and its chance came up.
    import mod_unlocks

    if item.get('only') and run.get('character') not in item['only']:
        return False
    if item.get('limit') is not None and (run.get('mod_shop_bought') or {}).get(item['key'], 0) >= int(item['limit']):
        return False
    if not mod_unlocks.available('shop_item', item['key']):
        return False
    return item['chance'] >= 1 or rng.random() < item['chance']


def stock(run, items, rng=random, modifier=1.0):
    """campaign_expansion.restock: the game's stock is made; mods' prices, items and hooks change it in place."""
    import mod_hooks

    if not mod_hooks.enabled():
        return
    shop = _load()
    if price_factor('reroll') != 1:
        run['mod_reroll_factor'] = price_factor('reroll')
    else:
        run.pop('mod_reroll_factor', None)
    # Price multipliers apply to the game's own items; a price never drops below 1 coin.
    for item in items:
        factor = price_factor(item.get('kind'))
        if factor != 1:
            item['price'] = max(1, round(item['price'] * factor))
    # Tag shops draw items their own way (tag-ui.js): mods' items are not sold there yet; prices and hooks still apply.
    for spec in [] if run.get('history_mode') == 'tag' else shop['items']:
        if _offered(run, spec, rng):
            row = dict(
                kind='mod',
                id=spec['key'],
                name=spec['name'],
                text=spec.get('text', ''),
                icon=spec.get('icon', ''),
                price=max(0, round(spec['price'] * modifier)),
                sold=False,
            )
            if spec.get('menu'):
                row.update(price=0, menu=spec['menu'], button=spec['button'])
            items.append(row)
    mod_hooks.run('shop_stocked', run=run, items=items, rng=rng)


def buy(run, item, rng=random):
    """A "mod" item is bought: its gives (the code does the rest in on_shop_item_bought). Returns the card ids it gave."""
    spec = next((entry for entry in _load()['items'] if entry['key'] == item.get('id')), None)
    if spec is None and not item.get('code'):
        raise ValueError('This item is no longer sold (its mod is off).')
    if (spec or {}).get('menu'):
        raise ValueError('This opens a menu: tap it instead of buying it.')
    gives = (spec or {}).get('gives') or {}
    import campaign as g

    obtained = []
    run['gold'] = int(run.get('gold', 0)) + int(gives.get('coins', 0) or 0)
    if gives.get('lp'):
        run['lp'] = int(run.get('lp', 0)) + int(gives['lp'])
    if gives.get('lose_lp'):
        run['lp'] = max(1, int(run.get('lp', 0)) - int(gives['lose_lp']))
    obtained += [int(cid) for cid in gives.get('cards') or [] if int(cid) in g.BY_ID]
    pick = gives.get('random_cards')
    if isinstance(pick, dict) and (pick.get('from') or pick.get('n')):
        pool = [int(cid) for cid in pick.get('from') or [] if int(cid) in g.BY_ID] or [card['id'] for card in g.CARDS]
        obtained += [rng.choice(pool) for _ in range(max(0, int(pick.get('n', 1))))]
    if gives.get('reset_rerolls'):
        run['shop_rerolls'] = 0
    if gives.get('relic'):
        if gives['relic'] not in g.ARTIFACTS:
            raise ValueError(f'The relic "{gives["relic"]}" does not exist.')
        obtained += g.acquire_relic(run, gives['relic'], rng) or []
    if spec:
        bought = run.setdefault('mod_shop_bought', {})
        bought[spec['key']] = bought.get(spec['key'], 0) + 1
    return obtained


def bought(run, item, rng, obtained):
    """Tells the mods' on_shop_item_bought hooks that any shop item was bought."""
    import mod_hooks

    if mod_hooks.enabled():
        mod_hooks.run('shop_item_bought', run=run, item=item, rng=rng, obtained=obtained)
