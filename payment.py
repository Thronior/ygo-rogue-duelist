"""Run purchases: coins, or LP with the Blood Toll shadow relic (10 LP per coin, after every discount; a booster
pack's refund comes off its price instead of being paid in coins, campaign_expansion.settle_lp_refunds).

Used by campaign_expansion (shop, rerolls, banishes) and boss_selection (boss rerolls, revealing an opponent). Prices
everywhere stay in coins; this module turns them into LP when needed."""

KEY = 'cursed_blood_toll'  # id of the Blood Toll relic in run['artifacts']
LP_PER_COIN = 10


def in_lp(run):
    """True when purchases are paid in LP: Blood Toll owned, and not in Tag (the team shares coins there)."""
    return KEY in run.get('artifacts', []) and run.get('history_mode') != 'tag'


def cost(run, coins):
    """The price as the player pays it: LP under Blood Toll, otherwise the same number of coins."""
    return coins * LP_PER_COIN if in_lp(run) else coins


def can_pay(run, coins):
    """Whether the run can afford `coins`; with LP payment at least 1 LP must be left (a purchase never kills)."""
    return coins <= 0 or (run['lp'] - coins * LP_PER_COIN >= 1 if in_lp(run) else run['gold'] >= coins)


def pay(run, coins, what='that'):
    """Charge a purchase; raises ValueError with the shortfall in the right currency."""
    if coins <= 0:
        return
    if not can_pay(run, coins):
        raise ValueError(
            f'Not enough LP for {what}: it costs {coins * LP_PER_COIN} LP and you must keep 1.'
            if in_lp(run)
            else f'Not enough coins for {what}.'
        )
    if in_lp(run):
        run['lp'] -= coins * LP_PER_COIN
        stats = run.setdefault('stats', {})
        stats['lp_spent'] = stats.get('lp_spent', 0) + coins * LP_PER_COIN
    else:
        run['gold'] -= coins
