"""Dev tool: real shop relic odds for one run setup, by simulating many restocks (user, 2026-11-13).

  python/python.exe tools/relic_odds.py --character 0 --round 1 --gold 120 --shops 5000
  python/python.exe tools/relic_odds.py --character 6 --bias warrior --top 40 --json out.json

Each restock starts from the same run (no carried-over skips) unless --chain is given, which plays consecutive stocks
without buying, so the "skipped" rule shows. Prints, per relic, the chance it is offered in a shop and in the first two
(weighted) slots, plus how much of the offer goes to relics with and without weight givers. Never touches saves/.
"""

import argparse, copy, json, random, sys, tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
# A run with fewer selected cards than this gets its usual Deck built before the shops are simulated.
AUTO_DECK_BELOW = 20


# Command line (see the module docstring).
def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--character', type=int, default=0)
    parser.add_argument('--round', type=int, default=1)
    parser.add_argument('--gold', type=int, default=150)
    parser.add_argument('--shops', type=int, default=3000)
    parser.add_argument('--bias', default=None, help='shop category key chosen after the duel (favours its relics)')
    parser.add_argument('--artifacts', default='', help='comma-separated relics the run already owns')
    parser.add_argument('--reroll', action='store_true', help='simulate rerolls (general stock, no category favour)')
    parser.add_argument(
        '--chain', action='store_true', help='consecutive stocks without buying, so skipped relics stay damped'
    )
    parser.add_argument('--top', type=int, default=30)
    parser.add_argument('--seed', type=int, default=1)
    parser.add_argument('--json')
    args = parser.parse_args()
    import campaign as g, storage, archetype_relics as arc
    from content import ARTIFACTS, PLAYABLE_IDS

    (ROOT / 'temp').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='relic-odds-', dir=ROOT / 'temp') as tmp:
        base = Path(tmp)
        # The campaign saves into a temporary folder, so the player's saves are never read or written.
        storage.ROOT = base
        g.SAVE = base / 'run.json'
        g.RUNTIME = base / 'runtime'
        g.RUNTIME.mkdir()
        profile = storage.profile()
        profile['unlocked'] = list(PLAYABLE_IDS)
        storage.write(base / 'profile.json', profile)
        rng = random.Random(args.seed)
        run = g.new_run(args.character, rng)
        # Weights read the Deck only, so build the run's usual Deck first.
        if len(run.get('selected', [])) < AUTO_DECK_BELOW:
            g.auto_deck(run)
        run.update(
            stage='shop', round=args.round, gold=args.gold, artifacts=[key for key in args.artifacts.split(',') if key]
        )
        if args.bias:
            run['bias'] = args.bias
        offered, weighted, shops = Counter(), Counter(), 0
        current = copy.deepcopy(run)
        for _ in range(args.shops):
            stock_run = current if args.chain else copy.deepcopy(run)
            g.restock(stock_run, rng, general_stock=args.reroll)
            shops += 1
            relics = [item['id'] for item in stock_run['shop'] if item['kind'] == 'artifact']
            offered.update(relics)
            weighted.update(relics[: arc.WEIGHTED_SHOP_SLOTS])
        probe = offer_split(run, arc)
        rows = sorted(offered, key=lambda k: -offered[k])
        print(
            f"{shops} shops, character {args.character}, round {args.round}, {args.gold} coins, bias {args.bias or '-'}{', rerolls' if args.reroll else ''}"
        )
        print(f"{'relic':28} {'any slot':>9} {'slots 1-2':>9}  giver")
        for key in rows[: args.top]:
            print(
                f"{ARTIFACTS[key][0][:28]:28} {offered[key] / shops:9.1%} {weighted[key] / shops:9.1%}  {'yes' if probe.get(key) else ''}"
            )
        total = sum(offered.values())
        plain = sum(count for key, count in offered.items() if not probe.get(key))
        print(
            f"\n{len(offered)} different relics offered; relics without weight givers got {plain / total:.1%} of all relic slots "
            f"({sum(1 for key in offered if not probe.get(key))} of {len(offered)} relics)"
        )
        if args.json:
            Path(args.json).write_text(
                json.dumps({'shops': shops, 'offered': offered, 'weighted': weighted}, indent=1), encoding='utf8'
            )


def offer_split(run, arc):
    """{relic: has a weight giver} for every relic the shop could offer this run (falls back to all relics on old code)."""
    from content import ARTIFACTS

    if hasattr(arc, 'offer_weights'):
        return {key: offer[2] for key, offer in arc.offer_weights(list(ARTIFACTS), run).items()}
    import relic_affinity, shop_rewards

    mapped = set().union(*shop_rewards.CATEGORY_RELICS.values())
    return {
        key: (key in relic_affinity.RULES or arc.member_test(key, run) is not None or key in mapped)
        for key in ARTIFACTS
    }


if __name__ == '__main__':
    main()
