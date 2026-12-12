"""Host-authoritative two-player campaign. Isolated from the offline save/profile.

Transport messages carry commands, never client-supplied prices, card pools or rewards.

One TagCampaign is a whole two-player (Tag) run: two solo-style runs, one per seat (self.players), plus the state the
team shares (self.shared: coins, LP, relics, shop, curses). The host's device runs it (android/mobile_backend.py,
the 'tag-*' actions); the guest sends commands through the room and gets view(seat) back. Seat 0 is the host, seat 1 the
guest. Everything is checkpointed with checkpoint() and rebuilt with restore(), so a reload or reconnect continues the
same run. It reuses the solo rules (campaign.py and its helpers) by running them on one seat's run inside scope().

phase: 'lobby' (waiting for the guest), 'draft' (deck editing and opponent choice), 'shop', 'duel', then 'complete'
or 'gameover'. revision goes up with every command, so a screen working from old state is refused.
"""

from contextlib import contextmanager

# Coins for each starting relic lost because both players start with it.

TAG_DUPLICATE_RELIC_COINS = 50

from copy import deepcopy

from pathlib import Path

import json, random, re, uuid

import campaign as game, storage, content, passives, challenge_levels, shop_rewards, encounters, easy_mode, mod_modes

import cursed_relics, approved_relics as ar

STARTING_LP = 8000  # a duelist's LP at the start of a run (Level -1) and of the final 1v1
HALF_LP_LEVEL = 4  # from this Challenge Level, runs start with HALF_LP
HALF_LP = 4000
STARTING_GOLD = 40  # the team's coins when the host's run has none set
PERSISTENT_CURSE_LEVEL = 6  # from this Challenge Level, curses start at the first duel and persist
BOSS_EVERY_N_DUELS = 3  # every third duel is a boss duel (content.BOSS_EVERY)
ROUTE_CHOICES = 5  # ordinary opponents offered on the shared screen
MAX_BOSS_CURSES = 3  # a boss's curses: one per boss so far, at most this many
OPPONENT_DECK_SEED_STEP = 101  # an opponent's deck seed is its id + round * this (routes and Deck Spyglass)
REWARD_RULES_VERSION = 5  # run['reward_rules'] of route rewards drawn by the current rules; older saves draw again
BOSS_REWARD_TRIES = 12  # draws for a rerolled boss's reward that repeats no other route's
MAX_CART_ITEMS = 60
MAX_COMMAND_ID_LENGTH = 80
MAX_CARD_MARKS = 5000  # card marks read from one 'marks' command
MAX_DECK_INDICES = 100  # pool indices one deck selection may hold
DUEL_SEED_LIMIT = 2**31  # duel seeds are drawn from 1 up to this (exclusive)
OPENING_HAND = 5  # the final 1v1's opening hand before relics
RULEBOOK_OPENING_HAND = 1  # Broke Man's Rulebook's opening hand
DESTINY_DRAW_EXTRA_CARDS = 2  # extra opening cards per Destiny Draw
ROOM_TOOL_MAX_COPIES = 3  # copies of one card the room tool adds at once


class TagCampaign:
    """The state and rules of one Tag run (see the module docstring). Rules raise ValueError with a player-facing message."""

    def __init__(self, characters, profiles, level=0, seed=None, lobby=False, variants=(0, 0), easy=False, mode=None):

        if len(characters) != 2 or len(profiles) != 2:
            raise ValueError('Two players are required.')

        self.trade = self.new_trade()
        self.shopping = self.new_shopping()

        self.finale = {'votes': [False, False], 'status': 'available', 'winner': None}
        self.loop_votes = [False, False]
        self.room_code = None
        self.rng = random.Random(seed)
        self.profiles = deepcopy(profiles)
        self.players = []
        self.revision = 0
        self.receipts = {}
        self.ready = [False, False]
        self.phase = 'lobby' if lobby else 'draft'
        self.shop_seat = 0
        self.duel = None
        self.paused = False

        # A mod mode (modes.json, mod_modes.py) plays in Tag like in solo runs; "easy" is Easy. A mode's fixed level needs no unlock.
        import mod_modes

        modded_easy, mode = mod_modes.check_new(mode)
        easy = easy or modded_easy
        if mode and mod_modes.fixed_level(mode, None) is not None:
            level = mod_modes.fixed_level(mode, None)
        # Easy (easy_mode.py) plays by Level 0 rules, so it needs no unlocked level.
        if easy:
            level = 0
        if not (mode and mod_modes.fixed_level(mode, None) is not None) and not (
            level == -1
            and profiles[0].get('relicless_unlocked')
            or 0 <= level <= challenge_levels.unlocked(profiles[0], characters[0])
        ):
            raise ValueError('The host has not unlocked this level.')

        for seat, character in enumerate(characters):
            # Copycat's Randomizer is solo only: randomized cards are made on one device and not shared (random_cards.py).
            variant = 0 if content.CHARACTERS[character].get('alternate', {}).get('randomized') else variants[seat]
            with self.scope(seat):
                run = game.new_run(character, self.rng, level if seat == 0 else 0, variant, easy=bool(easy), mode=mode)

            run['history_mode'] = 'tag'
            run['history_partner'] = characters[1 - seat]
            run['tag_seat'] = seat

            run['challenge_level'] = level

            if level == -1:
                run['lp'] = STARTING_LP

                if (
                    run.get('starting_relic') == 'final_hour'
                    and run['pool'][-1] == game.BY_NAME['Final Countdown']['id']
                ):
                    run['pool'].pop()

            challenge_levels.suppress(run)

            if level >= HALF_LP_LEVEL:
                run['lp'] = HALF_LP

            self.players.append(run)

        # self.shared holds what both players own together; sync() copies it into both runs after every change.
        # The team starts with the host's coins (40, or what a mod's run_start rules or mode give, like solo runs).
        self.shared = {
            'boss_rerolls': 0,
            'shop_rerolls': 0,
            'gold': self.players[0].get('gold', STARTING_GOLD),
            'lp': max(player['lp'] for player in self.players),
            'artifacts': list(dict.fromkeys(key for player in self.players for key in player['artifacts'])),
            'shop': [],
            'round': 0,
            'curses': [],
            'cursed_offer': None,
            'cursed_artifacts': [],
        }

        # The same starting relic is only kept once (same character or loadout twice); the team gets 50 coins for each copy

        # it gives up instead (user, Discord 2026-11-15).

        self.shared['gold'] += TAG_DUPLICATE_RELIC_COINS * (
            sum(len(player['artifacts']) for player in self.players) - len(self.shared['artifacts'])
        )

        # Both starting relics together can already complete a set.

        import relic_fusions

        relic_fusions.fuse(self.shared)

        self.sync()
        self.routes()

        if not lobby:
            for seat in (0, 1):
                with self.scope(seat):
                    storage.record_run_start(self.players[seat])

    @contextmanager
    def scope(self, seat):
        """Run the solo game's code for one seat: its profile is that seat's copy, writes stay in memory and the
        teammate's run and profile are made available to the shop's weighting. Everything is restored on exit."""

        # Call the exact single-player rules without writing its run or profile.

        old_profile, old_write, old_runtime = storage.profile, storage.write, game.RUNTIME

        storage.profile = lambda: deepcopy(self.profiles[seat])

        def capture(path, value):

            if Path(path).name == 'profile.json':
                self.profiles[seat] = deepcopy(value)

        storage.write = capture
        game.RUNTIME = game.ROOT / 'temp/tag-duel-preparation'
        game.RUNTIME.mkdir(parents=True, exist_ok=True)
        # The shared shop weighs relics and singles by both Decks (user, 2026-11-13): the teammate's live run rides along.
        import relic_affinity

        old_partner = relic_affinity.TAG_PARTNER
        players = getattr(self, 'players', [])
        relic_affinity.TAG_PARTNER = players[1 - seat] if len(players) == 2 else None
        # The teammate's profile too, for checks keyed to what their character has beaten (random_cards.allowed; user 2026-12-07).
        old_partner_profile = relic_affinity.TAG_PARTNER_PROFILE
        relic_affinity.TAG_PARTNER_PROFILE = self.profiles[1 - seat] if len(players) == 2 else None

        try:
            yield

        finally:
            storage.profile, storage.write, game.RUNTIME = old_profile, old_write, old_runtime
            relic_affinity.TAG_PARTNER = old_partner
            relic_affinity.TAG_PARTNER_PROFILE = old_partner_profile

    def leave_shop(self):
        # Both players pressed Next duel: back to the draft phase (deck and opponent choice) with fresh routes.

        self.shopping = self.new_shopping()

        self.phase = 'draft'
        self.ready = [False, False]
        self.shared['fusion_events'] = []

        for run in self.players:
            run['stage'] = 'draft'
            run['gold_leaving_shop'] = self.shared['gold']

        self.routes()

    # Both players shop at once (user, 2026-11-08). Each keeps a cart the other can see, and Buy, Reroll and Next duel
    # happen only once both players lock in the same choice. Changing either cart cancels both Buy locks.
    @staticmethod
    def new_shopping():
        return dict(carts=[[], []], locks=[None, None], cart_rev=0, event=None, banishes=[])

    def shopping_view(self):

        shopping = self.shopping
        return dict(
            carts=deepcopy(shopping['carts']),
            locks=shopping['locks'][:],
            cartRev=shopping['cart_rev'],
            event=deepcopy(shopping['event']),
            choosing=[self.choice_waiting(seat) for seat in (0, 1)],
            banishes=deepcopy(self.banish_requests()),
        )

    # Banish requests (Ago on Discord, user 2026-12-10): a banish spends team coins, so like Buy and Reroll it needs both
    # players. One player's banish only asks; it happens, and is paid at the price of that moment, when the teammate agrees.
    # Each entry is {index, id, seat}: the relic both screens showed and who asked. Entries whose slot no longer holds that relic
    # in stock are dropped, so a changed shop never blocks or banishes another item. Saves from before have none.
    def banish_requests(self):

        shop = self.shared.get('shop') or []
        live = []

        for request in self.shopping.get('banishes') or []:
            index = request.get('index')

            if (
                type(index) == int
                and 0 <= index < len(shop)
                and shop[index].get('kind') == 'artifact'
                and not shop[index].get('sold')
                and shop[index].get('id') == request.get('id')
                and all(entry['index'] != index for entry in live)
            ):
                live.append(dict(index=index, id=request['id'], seat=request.get('seat')))

        self.shopping['banishes'] = live
        return live

    def banish_pending(self, index):
        return any(request['index'] == index for request in self.banish_requests())

    def choice_waiting(self, seat):
        # True while this seat still owes a choice that holds the team in the shop (golden card, DNA Rewrite Type, a Dec 9 relic pick).

        from golden_cards import pending

        run = self.players[seat]

        import relics_dec9b

        return run.get('challenge_level') != -1 and bool(
            pending(run)
            or ('dna_rewrite' in run.get('artifacts', []) and not run.get('monster_type'))
            or relics_dec9b.pending_choice(run)
        )

    # A Dueling Engine's victory deck still to choose holds both players in the shop, like a golden card: leaving without it
    # left the choice pending, and the next duel then refused both players (IceRain on Discord, 2026-11-28).
    def reward_waiting(self, seat):

        offer = self.players[seat].get('reward_slots') or {}

        return self.phase == 'shop' and offer.get('kind') == 'deck' and bool(offer.get('pending'))

    def require_shop(self, run):

        if self.phase != 'shop':
            raise ValueError('The shop is closed.')

        cursed_relics.require_choice(run)

    def cart_total(self, carts):

        shop = self.shared['shop']
        return sum(shop[i]['price'] for cart in carts for i in cart if 0 <= i < len(shop))

    def valid_cart(self, seat, value):
        # Checks the shop items one player wants (indices into the shared shop); the two carts must not overlap or cost more than the team's coins.

        items = value.get('items') if isinstance(value, dict) else None

        if (
            not isinstance(items, list)
            or len(items) > MAX_CART_ITEMS
            or any(type(index) != int for index in items)
            or len(set(items)) != len(items)
        ):
            raise ValueError('Invalid shopping cart.')

        shop = self.shared['shop']
        character = content.CHARACTERS[self.players[seat]['character']]
        other = self.shopping['carts'][1 - seat]

        for index in items:
            if not 0 <= index < len(shop) or shop[index].get('sold'):
                raise ValueError('That item is no longer for sale.')

            if index in other:
                raise ValueError('Your teammate already picked that item.')

            if self.banish_pending(index):
                raise ValueError('That relic is waiting for a banish answer.')

            if (character.get('copycat') or character.get('engine_deck')) and shop[index]['kind'] != 'artifact':
                raise ValueError('Your deck is fixed, so you can only pick relics.')

        if self.cart_total([items, other]) > self.shared['gold']:
            raise ValueError('Not enough coins for both carts.')

        return items

    def shop_lock(self, seat, value):
        # A player's Buy / Reroll / Next duel press. The action happens only once both players have the same intent locked.

        run = self.players[seat]
        self.require_shop(run)

        intent = value.get('intent') if isinstance(value, dict) else None

        if intent not in (None, 'buy', 'reroll', 'next'):
            raise ValueError('Invalid shop choice.')

        locks = self.shopping['locks']

        if intent == 'buy':
            if value.get('cartRev') != self.shopping['cart_rev']:
                raise ValueError('The carts changed. Check them and press Buy again.')

            if not any(self.shopping['carts']):
                raise ValueError('Pick something to buy first.')

            if self.cart_total(self.shopping['carts']) > self.shared['gold']:
                raise ValueError('Not enough coins for both carts.')

        if intent == 'reroll' and self.shared['gold'] < game.reroll_price(self.players[0]):
            raise ValueError('Not enough coins to reroll the shop.')

        if intent == 'next' and self.choice_waiting(seat):
            raise ValueError('Finish your Golden Card Sleeve or DNA Rewrite choice first.')

        if intent == 'next' and self.reward_waiting(seat):
            raise ValueError('Choose your reward deck first.')

        locks[seat] = intent

        if intent and locks[1 - seat] == intent:
            if intent == 'buy':
                return self.buy_carts()

            if intent == 'reroll':
                return self.reroll_together()

            if self.try_leave():
                return dict(kind='next')

        return dict(kind='locked', intent=intent)

    # A teammate still choosing a golden card holds both players in the shop; their choice completes the move.
    def try_leave(self):

        if (
            self.phase == 'shop'
            and self.shopping['locks'] == ['next', 'next']
            and not any(self.choice_waiting(seat) or self.reward_waiting(seat) for seat in (0, 1))
        ):
            self.leave_shop()
            return True

        return False

    def buy_carts(self):
        # Buys both carts through the solo shop code, one seat at a time, and copies the result into the shared state.

        carts = deepcopy(self.shopping['carts'])
        shop = self.shared['shop']
        results = [[], []]

        # Indices are checked against the stock both players saw, in case a purchase changes the shelves.
        expected = [[(shop[i]['kind'], shop[i]['id']) for i in cart] for cart in carts]

        for seat in (0, 1):
            if not carts[seat]:
                continue

            run = self.players[seat]

            if [(run['shop'][i]['kind'], run['shop'][i]['id']) for i in carts[seat]] != expected[seat]:
                raise ValueError('The shop changed. Pick your items again.')

            with self.scope(seat):
                results[seat] = game.buy_many(run, carts[seat], self.rng)

            # relic_locks too: buying a locked relic ends its lock (Discord 2026-11-29), and sync() copies the shared list back.
            for key in ('gold', 'lp', 'artifacts', 'shop', 'fusion_events', 'greed_relic_taken', 'relic_locks'):
                self.shared[key] = deepcopy(run.get(key))

            self.sync()

        # A trade vote made before the purchase stays: trading can't run during a purchase, and new copies only join the end.
        event = dict(id=uuid.uuid4().hex, kind='buy', items=carts, results=results)

        self.shopping.update(carts=[[], []], locks=[None, None], cart_rev=self.shopping['cart_rev'] + 1, event=event)

        return deepcopy(event)

    def reroll_together(self):

        # The host's run rolls the stock, as it rolled the shop's first stock in finish().
        run = self.players[0]

        with self.scope(0):
            price = game.reroll_shop(run, self.rng)

        for key in ('gold', 'shop', 'shop_rerolls', 'jar_shop_used', 'relic_locks', 'relic_skips', 'relic_banishes'):
            self.shared[key] = deepcopy(run.get(key))

        self.sync()

        event = dict(id=uuid.uuid4().hex, kind='reroll', price=price)

        # A reroll clears waiting banish requests: their relics left the shelves (a locked one stays, and can be asked again).
        self.shopping.update(
            carts=[[], []], locks=[None, None], cart_rev=self.shopping['cart_rev'] + 1, event=event, banishes=[]
        )

        return deepcopy(event)

    def sync(self):
        # Makes both runs agree with self.shared (coins, LP, relics, shop, curses...). Call after changing either.

        self.shared['gold'] = min(self.shared['gold'], content.MAX_COINS)

        ar.reconcile_turn_order(self.shared)

        for run in self.players:
            # The team's loop (2026-11-12): Tag runs can loop after the final duel, like solo runs after the champion.
            run.update(loop=self.shared.get('loop', 0), encore_active=False, encore_won=False)

            for key, value in self.shared.items():
                run[key] = deepcopy(value)

            shop_rewards.normalize_run(run)

        # Bounty List is a team relic: both players see and complete the host's objective (bug report, 2026-11-14).
        # A guest who bought it holds the first objective until the host's run has one.
        owned = 'bounty_list' in (self.shared.get('artifacts') or [])
        for key in ('bounty_objective', 'last_bounty'):
            value = (
                next((player.get(key) for player in self.players if player.get(key)), None)
                if owned or key == 'last_bounty'
                else None
            )
            for run in self.players:
                if value:
                    run[key] = deepcopy(value)
                else:
                    run.pop(key, None)

    def routes(self, avoid_curses=None):
        # Draws the opponent choices both players see: 5 ordinary opponents, or one boss per seat every third duel.
        # avoid_curses: per seat, curses a boss reroll must not bring back (boss_selection.reroll_avoided_curses).
        avoid_curses = avoid_curses or [set(), set()]

        self.shared['revealed_opponents'] = []

        if self.shared['round'] >= content.RUN_LENGTH:
            for run in self.players:
                run['routes'] = []
                run['opponent'] = None

            return

        excluded = (
            {player['character'] for player in self.players}
            | set(self.players[0].get('defeated_opponents', []))
            | set(self.players[1].get('defeated_opponents', []))
        )

        boss = (
            self.shared['round'] + 1
        ) % BOSS_EVERY_N_DUELS == 0  # every third duel is a boss duel (duel numbers 3, 6, 9)
        count = 1 if boss else ROUTE_CHOICES

        # Both players share one opponent screen (user, 2026-11-08): five ordinary opponents drawn once, or one boss drawn
        # per seat, both shown to both players. Each player locks in a different one.
        shared = dict(routes=[], route_curses={}, tutorial_variants={})

        for seat, run in enumerate(self.players):
            if seat and not boss:
                break

            with self.scope(seat):
                game.routes(run, self.rng, avoid_curses=avoid_curses[seat])

            run['routes'] = [route for route in run['routes'] if route not in excluded]

            # Fill-ups follow the mods' duel rules too (run.json "duels", a mode's "duels"/"order": mod_hooks.route_override).
            import mod_hooks

            choices = [
                route
                for route in mod_hooks.route_override(run, content.eligible_opponents(run['round']), boss)
                if route in content.eligible_opponents(run['round'])
                and route not in excluded
                and route not in run['routes']
            ]
            need = max(0, count - len(run['routes']))
            if len(choices) < need:
                rest = [
                    route
                    for route in content.eligible_opponents(run['round'])
                    if route not in excluded and route not in run['routes'] and route not in choices
                ]
                choices += self.rng.sample(rest, min(need - len(choices), len(rest)))

            for opponent in self.rng.sample(choices, min(max(0, count - len(run['routes'])), len(choices))):
                run['routes'].append(opponent)

                variant = content.TUTORIAL_OPPONENTS[opponent] if run['round'] == 0 else 0

                if run['round'] == 0:
                    run.setdefault('tutorial_variants', {})[str(opponent)] = variant

                deck = game.opponent_deck(
                    run['round'], random.Random(opponent + run['round'] * OPPONENT_DECK_SEED_STEP), opponent, variant
                )

                # Easy's and a mod mode's curse count (mod_modes.curse_count), as in solo runs.
                curse_count = mod_modes.curse_count(
                    run,
                    1
                    if run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL
                    else min(MAX_BOSS_CURSES, (run['round'] + 1) // BOSS_EVERY_N_DUELS),
                )
                if (
                    run.get('challenge_level') != -1
                    and curse_count > 0
                    and (
                        (run['round'] + 1) % BOSS_EVERY_N_DUELS == 0
                        or run['round'] == 0
                        and run.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL
                    )
                ):
                    from feedback_update import draw_curses, ritual_curse_block

                    run['route_curses'][str(opponent)] = draw_curses(
                        self.rng,
                        curse_count,
                        excluded=ritual_curse_block(deck, run.get('challenge_level', 0)) | set(avoid_curses[seat]),
                    )

            if len(run['routes']) != count:
                raise ValueError('Not enough undefeated opponents remain.')

            shared['routes'] += run['routes']
            shared['route_curses'].update(
                {str(route): list((run.get('route_curses') or {}).get(str(route), [])) for route in run['routes']}
            )

            shared['tutorial_variants'].update(
                {
                    str(route): variant_index
                    for route, variant_index in (run.get('tutorial_variants') or {}).items()
                    if int(route) in run['routes']
                }
            )

            if boss:
                excluded.update(run['routes'])

        # Rebuild rewards so one screen never repeats a theme or a guaranteed pack. The host's unlocks pick the packs, as
        # they already pick the shop's stock.
        rewards = shop_rewards.route_rewards(shared['routes'], self.rng, self.profiles[0], self.players)

        for seat, run in enumerate(self.players):
            run['routes'] = shared['routes'][:]
            run['route_curses'] = deepcopy(shared['route_curses'])
            run['route_rewards'] = deepcopy(rewards)
            run['reward_rules'] = REWARD_RULES_VERSION

            if shared['tutorial_variants']:
                run['tutorial_variants'] = dict(shared['tutorial_variants'])

            else:
                run.pop('tutorial_variants', None)

            run['boss_curse'] = (
                (shared['route_curses'].get(str(shared['routes'][0])) or [None])[0] if shared['routes'] else None
            )

            run.pop('fallen_routes', None)
            run['opponent'] = None
            challenge_levels.suppress(run)

        self.plan_bosses()

    # Next-boss preview in Tag (Teq, Discord 2026-11-27): each seat's run plans its own seat's boss for this stretch, which
    # the boss round's game.routes() then uses. Seat 1's ordinary routes are never drawn, so its plan is kept here, and no
    # plan may be either duelist, a boss either player beat, or the other seat's planned boss (routes() above drops those).
    def plan_bosses(self):
        import boss_preview

        if self.shared['round'] >= content.RUN_LENGTH or (self.shared['round'] + 1) % BOSS_EVERY_N_DUELS == 0:
            return
        base = (
            {player['character'] for player in self.players}
            | set(self.players[0].get('defeated_opponents', []))
            | set(self.players[1].get('defeated_opponents', []))
        )
        taken = set()
        for seat, run in enumerate(self.players):
            plan = boss_preview.planned(run)
            if plan and (plan['opponent'] in base or plan['opponent'] in taken):
                run.pop('next_boss', None)
            with self.scope(seat):
                boss_preview.ensure_opponent(
                    run, self.rng, game.route_choices, avoid=base | taken | set(run.get('routes') or ())
                )
                boss_preview.ensure_curses(run, self.rng, game.boss_curse_block)
            plan = boss_preview.planned(run)
            if plan:
                taken.add(plan['opponent'])

    def reroll_boss(self, old):
        """Replace one of the two shared bosses; the other stays. Returns the new boss."""

        routes = self.players[0]['routes']
        curses = self.players[0].get('route_curses') or {}

        excluded = (
            {player['character'] for player in self.players}
            | set(self.players[0].get('defeated_opponents', []))
            | set(self.players[1].get('defeated_opponents', []))
            | set(routes)
        )

        candidate = deepcopy(self.players[0])

        # Through loop 1 a reroll never brings back a curse this boss just had (boss_selection.reroll_avoided_curses).
        avoid = set() if candidate.get('loop') else set(curses.get(str(old), []))

        with self.scope(0):
            game.routes(candidate, self.rng, exclude=sorted(excluded), avoid_curses=avoid)

        new = candidate['routes'][0]
        content.opponent_record(candidate['round'], new, candidate.get('loop', 0))

        others = [self.players[0]['route_rewards'].get(str(i)) or {} for i in routes if i != old]

        reward = candidate['route_rewards'][str(new)]

        for _ in range(BOSS_REWARD_TRIES):
            if all(
                reward['key'] != other_reward.get('key')
                and reward['pack'] != other_reward.get('pack')
                and (not reward.get('relic') or reward.get('relic') != other_reward.get('relic'))
                for other_reward in others
            ):
                break

            reward = shop_rewards.route_rewards([new], self.rng, self.profiles[0], self.players)[str(new)]

        for run in self.players:
            run['routes'] = [new if i == old else i for i in run['routes']]

            run.setdefault('route_curses', {}).pop(str(old), None)
            run['route_curses'][str(new)] = list((candidate.get('route_curses') or {}).get(str(new), []))

            run['route_rewards'].pop(str(old), None)
            run['route_rewards'][str(new)] = deepcopy(reward)

            run['boss_curse'] = (run['route_curses'].get(str(run['routes'][0])) or [None])[0]

            if run.get('opponent') == old:
                run['opponent'] = None

            challenge_levels.suppress(run)

        return new

    def view(self, seat):
        # What one player's screen gets: their own run and profile, the shared shop, trade, finale and room state.

        run = deepcopy(self.players[seat])

        # Mods' deck rules (mod_deck_rules.py) for the Tag deck editor.
        __import__('mod_deck_rules').attach(run)

        # The run strip's boss preview lists both seats' planned bosses (Teq, Discord 2026-11-29; run-progress.js nextBosses).
        partner_boss = self.players[1 - seat].get('next_boss')
        if partner_boss:
            run['partner_next_boss'] = deepcopy(partner_boss)

        if self.duel and self.duel.get('mode') == 'pvp':
            run['opponent'] = self.players[1 - seat]['character']

            run['artifacts'] = deepcopy(self.finale.get('picks', [run['artifacts'], run['artifacts']])[seat])

        return dict(
            protocol=1,
            trade=self.trade_view(seat),
            shopping=self.shopping_view(),
            finale=deepcopy(self.finale),
            loopVotes=self.loop_votes[:],
            loop=self.shared.get('loop', 0),
            revision=self.revision,
            phase=self.phase,
            paused=self.paused,
            seat=seat,
            shopSeat=self.shop_seat,
            ready=self.ready[:],
            characters=[player['character'] for player in self.players],
            opponents=[player['opponent'] for player in self.players],
            modifiers=challenge_levels.active_modifiers(self.players[seat]),
            randomBoosters=[list(player.get('random_boosters') or []) for player in self.players],
            run=run,
            profile=deepcopy(self.profiles[seat]),
            duel=deepcopy(self.duel) if self.phase == 'duel' and seat == 0 else None,
        )

    def checkpoint(self):
        # A copy of everything needed to rebuild this run with restore(), including the random generator's state.
        # Field names are the save format of Tag slots and rooms.

        return deepcopy(
            dict(
                protocol=1,
                trade=self.trade,
                shopping=self.shopping,
                finale=self.finale,
                loop_votes=self.loop_votes,
                room_code=self.room_code,
                players=self.players,
                profiles=self.profiles,
                shared=self.shared,
                revision=self.revision,
                receipts=self.receipts,
                ready=self.ready,
                phase=self.phase,
                shop_seat=self.shop_seat,
                duel=self.duel,
                paused=self.paused,
                rng_state=self.rng.getstate(),
            )
        )

    @staticmethod

    # requests[seat]: copies (indices into the teammate's pool) that seat asked for (Nemu on Discord, user 2026-11-20). Only a
    # wish list: the owner still picks what to send. Checkpoints saved before it have no 'requests' (trade_requests).
    def new_trade():
        return dict(
            id=uuid.uuid4().hex,
            status='idle',
            votes=[False, False],
            sent=[False, False],
            offers=[[], []],
            received=[[], []],
            ack=[False, False],
            requests=[[], []],
        )

    def trade_view(self, seat):

        trade = self.trade

        view = dict(
            id=trade['id'],
            status=trade['status'],
            votes=trade['votes'][:],
            sent=trade['sent'][:],
            selected=trade['offers'][seat][:],
            received=trade['received'][seat][:],
            ack=trade['ack'][:],
            available=not any(content.fixed_deck(player) for player in self.players),
        )
        # While both pick cards, each screen also gets the teammate's collection and deck, so it can show them and request copies.
        if trade['status'] == 'select':
            other = self.players[1 - seat]
            requests = self.trade_requests()
            view.update(
                partner=dict(
                    pool=other['pool'][:],
                    deck=other.get('selected', [])[:],
                    mods=sorted(int(i) for i in (other.get('card_mods') or {})),
                ),
                requested=requests[seat][:],
                requestedMine=requests[1 - seat][:],
            )
        return view

    def trade_requests(self):
        return self.trade.setdefault('requests', [[], []])

    def trade_command(self, seat, action, value):
        # The card trade between the two players: both vote, each sends cards, both get the other's, both acknowledge.
        # trade['status'] goes idle -> select -> received -> idle; trade-cancel is only possible while selecting.

        # Trading opens in the shop's deck editor too (user, 2026-11-23), from the first shop on. While a trade runs, shopping
        # waits (apply refuses every other action), so a purchase never renumbers a collection mid-trade.
        if self.phase not in ('shop', 'draft') or self.shared.get('round', 0) < 1:
            raise ValueError('Trading is available in the deck editor after your first duel.')

        trade = self.trade

        if not isinstance(value, dict) or value.get('id') != trade['id']:
            raise ValueError('This trade has changed. Please try again.')

        if not self.trade_view(seat)['available']:
            raise ValueError('Borrowed and automatically replaced decks cannot trade cards.')

        if action == 'trade-vote':
            if trade['status'] != 'idle' or type(value.get('ready')) != bool:
                raise ValueError('The trade has already started.')

            trade['votes'][seat] = value['ready']

            if all(trade['votes']):
                trade['status'] = 'select'
                self.ready = [False, False]

            return

        if action == 'trade-send':
            if trade['status'] != 'select' or trade['sent'][seat]:
                raise ValueError('Your cards have already been submitted.')

            selected = value.get('cards')

            if (
                not isinstance(selected, list)
                or any(type(i) != int or not 0 <= i < len(self.players[seat]['pool']) for i in selected)
                or len(set(selected)) != len(selected)
            ):
                raise ValueError('Choose valid, distinct copies from your collection.')

            trade['offers'][seat] = selected[:]
            trade['sent'][seat] = True

            if all(trade['sent']):
                self.complete_trade()

            return

        if action == 'trade-request':
            if trade['status'] != 'select':
                raise ValueError('This trade has changed. Please try again.')
            if trade['sent'][1 - seat]:
                raise ValueError('Your teammate has already sent their cards.')
            wanted = value.get('cards')
            size = len(self.players[1 - seat]['pool'])
            if (
                not isinstance(wanted, list)
                or any(type(i) != int or not 0 <= i < size for i in wanted)
                or len(set(wanted)) != len(wanted)
            ):
                raise ValueError("Choose valid, distinct copies from your teammate's collection.")
            self.trade_requests()[seat] = wanted[:]
            return
        # Either player can back out before the cards change hands: the window only had Send, so a trade opened by mistake
        # could not be left (Chinese-channel players on Discord, 2026-11-25). Nothing has moved yet, so both go back to the editor.
        if action == 'trade-cancel':
            if trade['status'] != 'select':
                raise ValueError('This trade has changed. Please try again.')
            self.trade = self.new_trade()
            return
        if action == 'trade-ack':
            if trade['status'] != 'received':
                raise ValueError('Wait until both players have sent their cards.')

            trade['ack'][seat] = True

            if all(trade['ack']):
                self.trade = self.new_trade()

            return

        raise ValueError('Unknown trade operation.')

    def complete_trade(self):
        # Swaps the offered pool copies between the players; deck selection and per-copy card mods follow the cards.

        # Transfer physical pool copies atomically; preserve per-copy modifications and deck indices.

        trade = self.trade
        outgoing = []

        for seat, run in enumerate(self.players):
            mods = run.setdefault('card_mods', {})

            if run.get('faulty'):
                for i, cid in enumerate(run['pool']):
                    if str(cid) in run['faulty']:
                        mods.setdefault(str(i), deepcopy(run['faulty'][str(cid)]))

                run.pop('faulty', None)

            outgoing.append([(run['pool'][i], deepcopy(mods.get(str(i)))) for i in trade['offers'][seat]])

        for seat, run in enumerate(self.players):
            removed = set(trade['offers'][seat])
            kept = [i for i in range(len(run['pool'])) if i not in removed]
            remap = {old: new for new, old in enumerate(kept)}

            mods = run.get('card_mods', {})
            run['card_mods'] = {str(remap[int(i)]): v for i, v in mods.items() if int(i) in remap}

            run['new_cards_from'] = sum(i < run.get('new_cards_from', len(run['pool'])) for i in kept)
            run['pool'] = [run['pool'][i] for i in kept]
            run['selected'] = [remap[i] for i in run['selected'] if i in remap]

            for cid, mod in outgoing[1 - seat]:
                if mod is not None:
                    run['card_mods'][str(len(run['pool']))] = mod

                run['pool'].append(cid)

            if run.get('golden_card') not in run['pool']:
                run.pop('golden_card', None)

            trade['received'][seat] = [cid for cid, _ in outgoing[1 - seat]]

        trade['status'] = 'received'

    def receipt(self, seat, key):
        # The stored answer to a command id already handled (so a retry after reconnecting never repeats it), or None.

        if seat not in (0, 1) or not isinstance(key, str):
            raise ValueError('Invalid receipt.')

        return deepcopy(self.receipts.get(str(seat) + ':' + key))

    def trim_journal(self, count):
        # Keeps only the first `count` recorded duel responses (the duel's journal is replayed from them on reconnect).

        if self.phase != 'duel' or self.duel is None:
            raise ValueError('No active tag duel.')

        self.duel['responses'] = self.duel['responses'][: int(count)]

    def journal(self, entry):
        # Records one player's duel response so the duel can be replayed to a reconnecting player; a repeated id is ignored.

        if self.phase != 'duel' or self.duel is None:
            raise ValueError('No active tag duel.')

        if entry.get('id') and self.receipt(entry['seat'], entry['id']) is not None:
            return

        self.duel['responses'].append(deepcopy(entry))

        if entry.get('id'):
            # Keep response receipts after the duel ends too. Losing the victory receipt

            # must not turn a successful response into a second action after reconnecting.

            self.receipts[str(entry['seat']) + ':' + entry['id']] = {'result': {'ok': True}}

    @classmethod
    def restore(cls, data):
        # Rebuilds a TagCampaign from checkpoint() data, and repairs saves from older versions (removed relics, an old
        # opponent screen, old reward rules).

        if data.get('protocol') != 1:
            raise ValueError('Unsupported tag save.')

        self = cls.__new__(cls)

        self.trade = deepcopy(data.get('trade', self.new_trade()))

        self.shopping = deepcopy(data.get('shopping') or self.new_shopping())

        self.finale = deepcopy(data.get('finale', {'votes': [False, False], 'status': 'available', 'winner': None}))
        self.loop_votes = list(data.get('loop_votes', [False, False]))

        for key in (
            'room_code',
            'players',
            'profiles',
            'shared',
            'revision',
            'receipts',
            'ready',
            'phase',
            'shop_seat',
            'duel',
            'paused',
        ):
            setattr(self, key, deepcopy(data[key]))

        def tuples(x):
            return tuple(tuples(v) for v in x) if isinstance(x, list) else x

        self.shared.setdefault('shop_rerolls', 0)
        self.shared.setdefault('cursed_offer', None)
        self.shared.setdefault('cursed_artifacts', [])

        self.rng = random.Random()
        self.rng.setstate(tuples(data['rng_state']))

        for run in (self.shared, *self.players):
            ar.drop_removed(run)
        # Random Pack cards live in the runs as seeds (random_cards.tag_pack); rebuild them for this process.
        import random_cards

        for seat, run in enumerate(self.players):
            run.setdefault('tag_seat', seat)
        random_cards.install_tag(self.players)

        # Finale drafts index into the pool, so keep those indices on the same relics.

        pool = self.finale.get('pool', [])
        kept = [i for i, relic in enumerate(pool) if relic not in ar.REMOVED]

        if len(kept) < len(pool):
            self.finale.update(
                pool=[pool[i] for i in kept],
                remaining=[kept.index(i) for i in self.finale.get('remaining', []) if i in kept],
            )

        if 'picks' in self.finale:
            self.finale['picks'] = [
                [relic for relic in picks if relic not in ar.REMOVED] for picks in self.finale['picks']
            ]

        self.sync()

        offer = self.shared.get('cursed_offer')

        if offer and any(option in ar.REMOVED for option in offer['options']):
            with self.scope(0):
                cursed_relics.create_offer(self.players[0], self.rng)
            self.shared['cursed_offer'] = deepcopy(self.players[0].get('cursed_offer'))
            self.sync()

        # Saves from before the shared opponent screen hold a different list per player: draw one shared list again.
        if self.phase == 'draft' and self.players[0].get('routes') != self.players[1].get('routes'):
            self.ready = [False, False]
            self.routes()

        if self.phase == 'draft' and any(run.get('reward_rules') != REWARD_RULES_VERSION for run in self.players):
            rewards = shop_rewards.route_rewards(self.players[0]['routes'], self.rng, self.profiles[0], self.players)

            for run in self.players:
                run['route_rewards'] = deepcopy(rewards)
                run['reward_rules'] = REWARD_RULES_VERSION

        return self

    def command(self, seat, request):
        """Handles one player's request {id, revision, action, value}. Returns the receipt {revision, result}; a repeated id
        returns the earlier receipt. A failed command leaves the run exactly as it was."""

        if seat not in (0, 1):
            raise ValueError('Invalid seat.')

        key = str(seat) + ':' + str(request.get('id', ''))

        if not isinstance(request.get('id'), str) or not 1 <= len(request['id']) <= MAX_COMMAND_ID_LENGTH:
            raise ValueError('Command needs a unique ID.')

        if key in self.receipts:
            return deepcopy(self.receipts[key])

        if self.paused:
            raise ValueError('Waiting for your teammate to reconnect.')

        revision = request.get('revision')

        # independent: actions that may arrive with an older revision, because they only touch the sender's own run or
        # check their own state (the other actions must come from the current revision).
        # Each player's own victory rewards and opponent reveals don't depend on the teammate's; both screens are open at once.
        # The shop and the boss screen are shared too: carts, shop locks, boss rerolls and relic sales check their own state.
        independent = request.get('action') in (
            'mark',
            'marks',
            'deck-slots',
            'relic-lock',
            'relic-banish',
            'relic-banish-cancel',
            'deck',
            'auto',
            'choose',
            'ready',
            'unready',
            'golden-card',
            'relic-card',
            'choose-monster-type',
            'finale-vote',
            'finale-skip',
            'loop-vote',
            'finale-mode',
            'trade-vote',
            'trade-send',
            'trade-request',
            'trade-cancel',
            'trade-ack',
            'reward-reroll',
            'reward-accept',
            'reveal-opponent',
            'peek-deck',
            'shop-cart',
            'shop-lock',
            'boss-reroll',
            'sell-relic',
        )

        if type(revision) != int or revision > self.revision or (revision != self.revision and not independent):
            raise ValueError('State changed. Refresh before trying again.')

        before = self.checkpoint()

        try:
            result = self.apply(seat, request['action'], request.get('value'))
            self.revision += 1

            receipt = {'revision': self.revision, 'result': result}
            self.receipts[key] = receipt

            # Keep all purchase IDs for this run: reconnect retries must never buy twice.

            return deepcopy(receipt)

        except Exception:
            restored = self.restore(before)
            self.__dict__.update(restored.__dict__)
            raise

    def apply(self, seat, action, value):
        # Does the action for this seat; one branch per action name sent by the client (tag-ui.js).

        run = self.players[seat]

        # Saved decks (deck_slots.py, user 2026-11-27): this player's own 3 slots, kept in their run. Any phase, like card marks.
        if action == 'deck-slots':
            import deck_slots

            run['deck_slots'] = deck_slots.clean(run, value)
            return

        # Card marks (user, 2026-11-16): Yes 1 / No -1 / Maybe 0 for one card of this player's run. They only feed the

        # weighting (relic_affinity.deck_cards), so they apply at once in any phase, even while the player is locked in.

        # A player's saved Character settings marks, sent once when the run starts (user, 2026-11-18). Marks already set in
        # this run win, so a resend never undoes a tap.
        if action == 'marks':
            if not isinstance(value, dict):
                raise ValueError('Unknown card')

            marks = {}

            for cid, mark in list(value.items())[:MAX_CARD_MARKS]:
                try:
                    cid, mark = int(cid), int(mark)

                except (TypeError, ValueError):
                    continue

                if cid in game.BY_ID and mark in (-1, 1):
                    marks[str(cid)] = mark

            marks.update(run.get('card_marks') or {})
            run['card_marks'] = marks
            return

        if action == 'mark':
            try:
                cid, mark = int(value[0]), int(value[1])

            except (TypeError, ValueError, IndexError, KeyError):
                raise ValueError('Unknown card')

            if cid not in game.BY_ID or mark not in (-1, 0, 1):
                raise ValueError('Unknown card')

            marks = dict(run.get('card_marks') or {})

            if mark:
                marks[str(cid)] = mark

            else:
                marks.pop(str(cid), None)

            run['card_marks'] = marks
            return

        # Absolute Random's free packs (2026-11-16): the client opened them.
        if action == 'free-packs-seen':
            run['free_packs'] = []
            return

        if action == 'reveal-opponent':
            import boss_selection

            if self.phase != 'draft':
                raise ValueError('Reveal opponents before the duel.')

            cost = boss_selection.reveal(run, value)
            self.shared['gold'] = run['gold']
            self.shared['revealed_opponents'] = run.get('revealed_opponents', [])[:]
            self.shared['jar_reveal_used'] = run.get('jar_reveal_used')
            self.sync()
            return cost

        if action == 'boss-reroll':
            import boss_selection

            if self.phase != 'draft' or (self.shared['round'] + 1) % BOSS_EVERY_N_DUELS:
                raise ValueError('Boss rerolls are only available before a boss duel.')

            # One boss at a time, by either player (user, 2026-11-08). The run's reroll price rises with each one.
            try:
                old = int(value)
            except (TypeError, ValueError):
                raise ValueError('Choose which boss to reroll.')

            if old not in self.players[0]['routes']:
                raise ValueError('That boss has already changed.')

            if any(self.ready[each_seat] and self.players[each_seat]['opponent'] == old for each_seat in (0, 1)):
                raise ValueError('Unlock this boss before rerolling it.')

            cost = boss_selection.price(self.shared)

            if self.shared['gold'] < cost:
                raise ValueError('Not enough coins to reroll this boss.')

            new = self.reroll_boss(old)
            self.shared['gold'] -= cost

            if cost == 0:
                ar.use_free(self.shared, 'boss')

            else:
                self.shared['boss_rerolls'] = self.shared.get('boss_rerolls', 0) + 1

            self.sync()
            return dict(cost=cost, old=old, new=new)

        if action == 'peek-deck':
            if not ar.has(run, 'deck_spyglass') or int(value) not in run['routes']:
                raise ValueError('Deck Spyglass is required.')

            opponent = int(value)
            main = game.opponent_deck(
                run['round'],
                random.Random(opponent + run['round'] * OPPONENT_DECK_SEED_STEP),
                opponent,
                run.get('tutorial_variants', {}).get(str(opponent), 0),
            )
            import deck_view

            return deck_view.ordered(
                main + ([] if run['round'] == 0 else content.opponent_record(run['round'], opponent)['extra']),
                game.BY_ID,
            )

        if action.startswith('trade-'):
            return self.trade_command(seat, action, value)

        if self.trade['status'] != 'idle':
            raise ValueError('Finish the card trade before continuing.')

        if action == 'loop-vote':
            # Only after the final 1v1 has been played (user, 2026-11-13): skipping it ends the run. Both players agree to loop.
            if self.phase != 'complete' or self.finale['status'] != 'finished':
                raise ValueError('Play the final 1v1 to unlock the next loop.')
            if not mod_modes.endless_allowed(self.players[0]):
                raise ValueError('This mode has no Endless Mode.')  # modes.json "endless": false
            self.loop_votes[seat] = bool(value) if value is not None else not self.loop_votes[seat]
            if all(self.loop_votes):
                self.next_loop()
            return
        if action in ('finale-vote', 'finale-skip'):
            if self.phase != 'complete' or self.finale['status'] != 'available':
                raise ValueError('The optional final duel is not available.')

            if action == 'finale-skip':
                self.finale['status'] = 'skipped'
                self.finale['votes'] = [False, False]
                return

            if type(value) != bool:
                raise ValueError('Choose whether to play the final duel.')

            self.finale['votes'][seat] = value

            if all(self.finale['votes']):
                self.finale.update(status='choosing', mode_votes=[None, None])

            return

        if action == 'finale-mode':
            if self.phase != 'complete' or self.finale['status'] != 'choosing':
                raise ValueError('Choose a mode after both players agree to duel.')

            if value not in ('none', 'draft', 'all'):
                raise ValueError('Invalid relic mode.')

            self.finale['mode_votes'][seat] = value

            votes = self.finale['mode_votes']

            if all(votes):
                if votes[0] == votes[1]:
                    self.choose_finale_mode(votes[0])

                else:
                    self.finale.update(status='resolving', mode=self.rng.choice(votes))

            return

        if action == 'finale-resolve':
            if seat != 0 or self.phase != 'complete' or self.finale['status'] != 'resolving':
                raise ValueError('No mode roll is waiting to resolve.')

            self.choose_finale_mode(self.finale['mode'])

            return

        if action == 'finale-pick':
            finale = self.finale

            if self.phase != 'complete' or finale['status'] != 'drafting' or seat != finale['turn']:
                raise ValueError('Wait for your relic draft turn.')

            if type(value) != int or value not in finale['remaining']:
                raise ValueError('That relic has already been picked.')

            finale['picks'][seat].append(finale['pool'][value])
            finale['remaining'].remove(value)
            finale['turn'] = 1 - seat

            if not finale['remaining']:
                self.prepare_finale()

            return

        if self.phase == 'lobby':
            if action != 'start' or seat != 0:
                raise ValueError('Only the host can start the run.')

            self.phase = 'draft'

            for player in (0, 1):
                with self.scope(player):
                    storage.record_run_start(self.players[player])

            return

        if action in ('cursed-choose', 'cursed-reroll', 'cursed-skip'):
            if self.phase != 'shop' or seat != 0:
                raise ValueError('The host chooses the shared boss relic.')

            with self.scope(seat):
                if action == 'cursed-choose':
                    cursed_relics.choose(run, value, self.rng)

                elif action == 'cursed-skip':
                    cursed_relics.skip(run, self.rng)

                else:
                    cursed_relics.reroll(run, self.rng)

            for field in ('artifacts', 'cursed_artifacts', 'cursed_offer', 'shop', 'fusion_events'):
                self.shared[field] = deepcopy(run.get(field))

            self.sync()
            return

        if action in ('reward-reroll', 'reward-accept'):
            import reward_slots

            if action == 'reward-accept':
                reward_slots.accept(run, value)

                with self.scope(seat):
                    game.update_profile(run)

                # A teammate already waiting on Next duel moves on with this choice, as with a golden card.
                self.sync()
                self.try_leave()
                return

            if self.phase not in ('shop', 'complete'):
                raise ValueError('No victory rewards are available.')

            result = reward_slots.reroll(run, value, self.rng)

            with self.scope(seat):
                game.update_profile(run)

            self.shared['gold'] = run['gold']
            self.sync()
            return result

        if action == 'sell-relic':
            if self.phase != 'shop':
                raise ValueError('Relics can be sold in the shop.')
            with self.scope(seat):
                result = game.sell_relic(run, str(value))
            for key in ('gold', 'artifacts'):
                self.shared[key] = deepcopy(run.get(key))
            if 'monster_type' not in run:
                self.shared.pop('monster_type', None)
                for other in self.players:
                    other.pop('monster_type', None)
            self.sync()
            return result

        if action == 'shop-cart':
            self.require_shop(run)
            self.shopping['carts'][seat] = self.valid_cart(seat, value)
            self.shopping['cart_rev'] += 1

            self.shopping['locks'] = [None if lock == 'buy' else lock for lock in self.shopping['locks']]

            return dict(cartRev=self.shopping['cart_rev'])

        if action == 'shop-lock':
            return self.shop_lock(seat, value)
        # Relic locks (user, 2026-11-13): either player can lock or unlock a relic in the shared shop; the host's run keeps it
        # through rerolls and into the next shop, like in solo play.
        if action == 'relic-lock':
            self.require_shop(run)
            shop = self.shared['shop']
            index = int(value)
            if not 0 <= index < len(shop) or shop[index].get('kind') != 'artifact' or shop[index].get('sold'):
                raise ValueError('Only relics in stock can be locked.')
            locks = list(self.shared.get('relic_locks') or [])
            key = shop[index]['id']
            if key in locks:
                locks.remove(key)
            else:
                locks.append(key)
            self.shared['relic_locks'] = locks
            self.sync()
            return {'locked': key in locks}
        # Relic banish (user, 2026-11-24): either player can banish a relic in the shared shop for team coins. The host's run keeps
        # the banish list, so neither player sees that relic again. Price (2026-11-25): 20, +10 per banish by either player this
        # run, at most 60 (one shared count, like the shared shop and coins). The slot is not rerolled; it becomes sold out, so it
        # leaves both carts and a waiting "buy" choice is cleared, like any cart change.
        # Since 2026-12-10 (user, Ago on Discord: "players can banish relics alone in tag games") a banish is a request: the first
        # relic-banish on a relic asks the teammate, and the teammate's relic-banish on it (their Banish button, or their own
        # cross) agrees and runs it. relic-banish-cancel withdraws one's own request or declines the teammate's. While a request
        # waits, the relic leaves both carts and cannot be picked; a reroll or leaving the shop clears requests.
        if action in ('relic-banish', 'relic-banish-cancel'):
            # value = {index, id}: the relic the player saw, so a stale screen never banishes a different relic. The shop checks its
            # own state, so these are independent commands like relic-lock.
            self.require_shop(run)
            host = self.players[0]
            index = value.get('index') if isinstance(value, dict) else None
            index = index if type(index) == int else -1
            if not 0 <= index < len(self.shared['shop']) or self.shared['shop'][index].get('id') != value.get('id'):
                raise ValueError('The shop changed. Choose the relic again.')
            slot = self.shared['shop'][index]
            if slot.get('kind') != 'artifact' or slot.get('sold'):
                raise ValueError('Only relics in stock can be banished.')
            requests = self.banish_requests()
            request = next((entry for entry in requests if entry['index'] == index), None)
            if action == 'relic-banish-cancel':
                if request is None:
                    raise ValueError('That banish request has already ended.')
                requests.remove(request)
                return {'withdrawn' if request['seat'] == seat else 'declined': slot['id']}
            if request is None:
                # Checked again when the teammate agrees; asking already needs the price, with the shop's own message (coins or LP).
                import payment

                price = game.banish_price(host)
                if not payment.can_pay(host, price):
                    payment.pay(deepcopy(host), price, 'a banish')
                requests.append(dict(index=index, id=slot['id'], seat=seat))
                self.shopping['carts'] = [[i for i in cart if i != index] for cart in self.shopping['carts']]
                self.shopping['locks'] = [None if lock == 'buy' else lock for lock in self.shopping['locks']]
                self.shopping['cart_rev'] += 1
                return {'requested': slot['id']}
            if request['seat'] == seat:
                raise ValueError('You already asked to banish this relic. Your teammate decides.')
            # The teammate agrees: the banish runs now, at the team's price of this moment (20, +10 per banish, at most 60).
            requests.remove(request)
            with self.scope(0):
                result = game.banish_relic(host, index, self.rng)
            for key in ('gold', 'shop', 'relic_locks', 'relic_banishes'):
                self.shared[key] = deepcopy(host.get(key))
            self.shopping['carts'] = [[i for i in cart if i != index] for cart in self.shopping['carts']]
            self.shopping['locks'] = [None if lock == 'buy' else lock for lock in self.shopping['locks']]
            self.shopping['cart_rev'] += 1
            self.sync()
            return result

        if action == 'choose-monster-type':
            from feedback_update import choose_type

            if self.phase != 'shop':
                raise ValueError('Choose a Type in the shop.')
            # One Type for the team: a partner answering after the other already chose keeps that Type (Discord 2026-11-22).
            if (
                'dna_rewrite' in run.get('artifacts', [])
                and self.shared.get('monster_type')
                and run.get('monster_type') == self.shared['monster_type']
            ):
                return

            choose_type(run, value)
            self.shared['monster_type'] = run['monster_type']
            self.sync()
            run.pop('golden_shop_waiting', None)
            self.try_leave()

            return

        if action == 'golden-card':
            from golden_cards import choose

            choose(run, value)
            run.pop('golden_shop_waiting', None)
            self.try_leave()

            return

        # Lucky Loot's pick (relics_dec9b, 2026-12-09); Set It Up is never offered in Tag.
        if action == 'relic-card':
            import relics_dec9b

            # Copycat Mirror's relic for the next Duel (relics_dec10_b, user Dec 11) comes the same way.
            if (value or {}).get('kind') == 'copycat_mirror':
                __import__('relics_dec10_b').choose(run, value)
            else:
                relics_dec9b.choose(run, value)
            run.pop('golden_shop_waiting', None)
            self.try_leave()

            return

        # The deck editor opens from the shop as well (user, 2026-11-08). The duel uses the deck locked in at opponent select.
        if action == 'deck' and self.phase == 'shop':
            if content.fixed_deck(run):
                raise ValueError('This character uses a fixed deck.')

            if (
                not isinstance(value, list)
                or len(value) > MAX_DECK_INDICES
                or len(value) != len(set(value))
                or any(type(i) != int or not 0 <= i < len(run['pool']) for i in value)
            ):
                raise ValueError('Invalid deck selection.')

            run['selected'] = value[:]
            return

        if self.phase != 'draft':
            raise ValueError('Deck editing is not available now.')

        # Pressing another opponent's swords moves the lock-in there in one step.
        if self.ready[seat] and action not in ('unready', 'ready'):
            raise ValueError('Unlock your selection before editing.')

        if action == 'unready':
            self.ready[seat] = False
            return

        if action == 'auto':
            game.auto_deck(run)
            return

        if action == 'deck':
            if content.fixed_deck(run):
                raise ValueError('This character uses a fixed deck.')

            if (
                not isinstance(value, list)
                or len(value) > MAX_DECK_INDICES
                or len(value) != len(set(value))
                or any(type(i) != int or not 0 <= i < len(run['pool']) for i in value)
            ):
                raise ValueError('Invalid deck selection.')

            run['selected'] = value[:]
            return

        if action == 'choose':
            if value not in run['routes']:
                raise ValueError('Choose an offered opponent.')

            run['opponent'] = value

            with self.scope(seat):
                if content.CHARACTERS[run['character']].get('copycat'):
                    game.copy_deck(run, self.rng)

                if content.CHARACTERS[run['character']].get('engine_deck'):
                    game.engine_deck(run, self.rng)

            return

        if action == 'ready':
            # Commit the final local draft atomically; intermediate edits never travel.

            self.ready[seat] = False

            if value is not None:
                if not isinstance(value, dict):
                    raise ValueError('Invalid final deck.')

                self.apply(seat, 'choose', value.get('opponent'))

                if not content.fixed_deck(run):
                    self.apply(seat, 'deck', value.get('selected'))

            if run['opponent'] is None:
                raise ValueError('Choose an opponent first.')

            if self.players[1 - seat]['opponent'] == run['opponent'] and self.ready[1 - seat]:
                raise ValueError('Your teammate chose this opponent. Choose a different one.')

            error = game.validate(run)

            if error:
                raise ValueError(error)

            self.ready[seat] = True

            if all(self.ready):
                self.prepare()

            return

        raise ValueError('Unknown tag action.')

    def prepare(self):
        # Starts a normal team duel: prepares each seat's duel with the solo code, then merges the two into one duel
        # setup (the lower LP and the higher opponent LP and draws, both seats' curses together) for the host's engine.

        if self.shared['round'] >= content.RUN_LENGTH:
            raise ValueError('The multiplayer campaign is complete.')

        configurations = []

        import reward_slots

        for seat, run in enumerate(self.players):
            # A deck choice left open by an older room (saved before reward_waiting) takes the first offered deck, so the duel
            # starts instead of refusing both players.
            reward_slots.settle(run)

            with self.scope(seat):
                game.prepare_duel(run, self.rng)
                lua = (game.RUNTIME / 'puzzles/shadow-run.lua').read_text(encoding='utf8')

            groups = {}

            # Reads the solo duel's generated Lua puzzle back into card lists: Debug.AddCard(code, owner, ..., location, ...).
            for code, team, location in re.findall(r'Debug.AddCard\((\d+),(\d),\d,(LOCATION_\w+),', lua):
                groups.setdefault((int(team), location), []).append(int(code))

            info = re.findall(r'Debug.SetPlayerInfo\((\d),(\d+),(\d+),1\)', lua)

            configurations.append(
                {
                    'teams': [
                        {
                            'main': groups.get((side, 'LOCATION_DECK'), []),
                            'extra': groups.get((side, 'LOCATION_EXTRA'), []),
                        }
                        for side in (0, 1)
                    ],
                    'lp': int(info[0][1]),
                    'enemyLP': int(info[1][1]),
                    'draw': int(info[0][2]),
                    'enemyDraw': int(info[1][2]),
                }
            )

        from collections import Counter

        # Both seats carry the same persistent curses (LVL 6); each seat adds its own boss's curses. Two bosses with the same
        # curse stack (Discord 2026-11-24: two Brittle Guards applied once), the shared ones count once. Non-stacking curses
        # (dedupe_curses) still apply once.
        from feedback_update import dedupe_curses

        level = self.players[0].get('challenge_level', 0)
        base = Counter(self.shared.get('persistent_curses', []) if level >= PERSISTENT_CURSE_LEVEL else [])
        merged = list(base.elements()) + [
            curse for seat in (0, 1) for curse in (Counter(self.players[seat]['curses']) - base).elements()
        ]
        combined = deepcopy(self.players[0])
        combined["curses"] = dedupe_curses(merged, level)

        self.shared['curses'] = combined['curses']

        if combined.get('challenge_level', 0) >= PERSISTENT_CURSE_LEVEL:
            self.shared['persistent_curses'] = combined['curses'][:]

        self.shared['opponent_relic'] = combined.get('opponent_relic')
        self.shared['mirrored_relics'] = combined.get('mirrored_relics', [])
        self.sync()

        self.duel = {
            'teams': [[configuration['teams'][side] for configuration in configurations] for side in (0, 1)],
            'lp': min(configuration['lp'] for configuration in configurations),
            'enemyLP': max(configuration['enemyLP'] for configuration in configurations),
            'draw': max(configuration['draw'] for configuration in configurations),
            'enemyDraw': max(configuration['enemyDraw'] for configuration in configurations),
            'seed': self.rng.randrange(1, DUEL_SEED_LIMIT),
            'passives': passives.script(combined),
            'names': [
                [content.CHARACTERS[player[key]]['name'] for player in self.players]
                for key in ('character', 'opponent')
            ],
            'responses': [],
        }

        self.phase = 'duel'

    def choose_finale_mode(self, mode):
        # The optional final duel between the two players: they choose how relics are shared ('all' or 'draft' picks).

        pool = self.shared['artifacts'][:]

        self.finale.update(mode=mode, pool=pool, picks=[[], []], remaining=list(range(len(pool))), turn=0)

        if mode == 'draft' and pool:
            self.finale['status'] = 'drafting'

        else:
            self.finale['picks'] = [pool[:], pool[:]] if mode == 'all' else [[], []]

            self.prepare_finale()

    def next_loop(self):
        """Both players voted to loop: the same team run continues at duel 1 of the next loop (endless.next_loop's rules,
        without its champion requirement), with a fresh shop and opponents and the final duel offered again at the end."""
        self.shared.update(loop=self.shared.get('loop', 0) + 1, round=0, curses=[], cursed_offer=None)
        for seat, run in enumerate(self.players):
            run.update(
                round=0,
                encore_active=False,
                encore_won=False,
                profile_complete=False,
                stage='shop',
                boss_curse=None,
                curses=[],
                boss_cursed=[],
            )
            for key in ('encore_opponent', 'variant_unlocked', 'finished_at', 'loss'):
                run.pop(key, None)
            run.setdefault('previous_loop_opponents', []).append(run.get('defeated_opponents', []))
            run['defeated_opponents'] = []
        self.sync()
        host = self.players[0]
        with self.scope(0):
            game.restock(host, self.rng)
        for key in ('shop', 'shop_rerolls', 'relic_locks', 'relic_skips', 'relic_banishes'):
            self.shared[key] = deepcopy(host.get(key))
        self.sync()
        self.routes()
        self.phase = 'shop'
        self.shop_seat = 0
        self.shopping = self.new_shopping()
        self.ready = [False, False]
        self.duel = None
        self.finale = {'votes': [False, False], 'status': 'available', 'winner': None}
        self.loop_votes = [False, False]

    def prepare_finale(self):
        # Sets up the player-versus-player final duel (self.duel['mode'] == 'pvp') from both players' chosen decks and relics.

        decks = []
        runs = deepcopy(self.players)

        for run in runs:
            pairs = [(i, run['pool'][i]) for i in sorted(run['selected'])]

            main = [entry for entry in pairs if not game.is_extra(entry[1])]
            extra = [entry for entry in pairs if game.is_extra(entry[1])]

            if not main:
                raise ValueError('Both players need a main deck for the final duel.')

            self.rng.shuffle(main)

            decks.append({'main': [cid for _, cid in main], 'extra': [cid for _, cid in extra]})

            run['duel_modifications'] = []

            for location, items in [('DECK', main), ('EXTRA', extra)]:
                for sequence, (i, cid) in enumerate(items):
                    if str(i) in run.get('card_mods', {}):
                        mod = run['card_mods'][str(i)]
                        atk_change, def_change = mod[:2]
                        card = game.BY_ID[cid]

                        run['duel_modifications'].append(
                            dict(
                                location=location,
                                sequence=sequence,
                                atk=max(0, card['atk'] + atk_change),
                                defense=max(0, card['defense'] + def_change),
                                race=mod[2] if len(mod) > 2 else int(card['data']['race']),
                                attribute=mod[3] if len(mod) > 3 else card['data']['attribute'],
                            )
                        )

        originals = deepcopy(decks)

        for seat, run in enumerate(runs):
            if content.CHARACTERS[run['character']].get('copycat'):
                decks[seat] = deepcopy(originals[1 - seat])
                decks[seat]['main'].append(game.BY_NAME['Copycat']['id'])
                self.rng.shuffle(decks[seat]['main'])
                run['duel_modifications'] = []

        scripts = []
        draws = []
        seen = []

        for seat, run in enumerate(runs):
            artifacts = self.finale.get('picks', [self.shared['artifacts'][:], self.shared['artifacts'][:]])[seat][:]

            # Copycat Mirror (relics_dec10_b) copies a random relic here too: the finale has no shop to ask in.
            others = [key for key in artifacts if key not in ('magic_mirror', 'blank_relic', 'copycat_mirror')]

            mirror = (
                self.rng.choice(others)
                if ('magic_mirror' in artifacts or 'copycat_mirror' in artifacts) and others
                else None
            )

            info = [content.ART_INFO[key] for key in artifacts if key != 'magic_mirror'] + (
                [content.ART_INFO[mirror]] if mirror else []
            )

            opening = (
                RULEBOOK_OPENING_HAND
                if any(relic_info['effect'] == 'rulebook' for relic_info in info)
                else OPENING_HAND
                + sum(relic_info['amount'] for relic_info in info if relic_info['effect'] == 'opening')
                + DESTINY_DRAW_EXTRA_CARDS * info.count(content.ART_INFO.get('destiny_draw'))
            )

            draws.append(ar.opening({'artifacts': artifacts, 'mirror_copy': mirror}, opening))
            seen.append((artifacts, mirror, any(relic_info['effect'] == 'rulebook' for relic_info in info)))

            run.update(artifacts=artifacts, curses=[], loop=0, first_player=0, mirror_copy=mirror, challenge_level=0)

            scripts.append(passives.multiplayer_script(run, seat))

        # Broke Man's Rulebook: both players open with 1 card, whichever human owns it (2026-11-22, as in the campaign).
        if any(has_rulebook for _, _, has_rulebook in seen):
            draws = [ar.opening({'artifacts': relics, 'mirror_copy': copied}, 1) for relics, copied, _ in seen]
        self.duel = {
            'mode': 'pvp',
            'teams': [[decks[0]], [decks[1]]],
            'lp': STARTING_LP,
            'enemyLP': STARTING_LP,
            'draw': draws[0],
            'enemyDraw': draws[1],
            'seed': self.rng.randrange(1, DUEL_SEED_LIMIT),
            'passives': '\n'.join(scripts),
            'names': [[content.CHARACTERS[r['character']]['name']] for r in runs],
            'responses': [],
        }

        self.finale['status'] = 'playing'
        self.phase = 'duel'
        self.ready = [False, False]

    def admin(self, action):
        """Room tool (tools/room-admin) on the host: team coins, LP, relics and curses, or cards for one seat's pool.
        Host engine only; a remote player can never send this."""
        kind = (action or {}).get('kind')
        shared = self.shared
        if kind == 'coins':
            shared['gold'] = max(0, int(shared['gold']) + int(action['amount']))
        elif kind == 'run-lp':
            shared['lp'] = max(1, int(shared['lp']) + int(action['amount']))
        elif kind in ('relic-add', 'relic-remove'):
            key = action.get('key')
            if key not in content.ART_INFO:
                raise ValueError('Unknown relic.')
            if kind == 'relic-add':
                if key in shared['artifacts']:
                    raise ValueError('The team already has this relic.')
                shared['artifacts'].append(key)
                import relic_fusions

                relic_fusions.fuse(shared)
            else:
                if key not in shared['artifacts']:
                    raise ValueError('The team does not have this relic.')
                shared['artifacts'].remove(key)
        elif kind in ('curse-add', 'curse-remove'):
            key = action.get('key')
            if key not in content.CURSES:
                raise ValueError('Unknown curse.')
            if kind == 'curse-add':
                shared['curses'].append(key)
            else:
                if key not in shared['curses']:
                    raise ValueError('The team does not have this curse.')
                shared['curses'].remove(key)
            # Duel preparation rebuilds the team's curses from both runs, so both runs carry the change.
            for run in self.players:
                run['curses'] = list(shared['curses'])
        elif kind == 'pool':
            seat, cid, count = action.get('side'), action.get('code'), action.get('count', 1)
            if seat not in (0, 1):
                raise ValueError('Seat must be 0 or 1.')
            if cid not in game.BY_ID:
                raise ValueError('Unknown card.')
            if type(count) != int or not 1 <= count <= ROOM_TOOL_MAX_COPIES:
                raise ValueError('Copies must be 1-3.')
            self.players[seat]['pool'].extend([cid] * count)
        else:
            raise ValueError('Unknown room tool action.')
        self.sync()
        self.revision += 1
        return dict(coins=shared['gold'], lp=shared['lp'], relics=shared['artifacts'][:], curses=shared['curses'][:])

    def finish(self, winner, lp, events, reason=0):
        """Host engine only. Never exposed as an action a remote player may submit."""

        if self.phase != 'duel':
            raise ValueError('No active tag duel.')

        if self.duel and self.duel.get('mode') == 'pvp':
            self.finale.update(status='finished', winner=winner if winner in (0, 1) else None)

            self.phase = 'complete'
            self.duel = None
            self.ready = [False, False]
            self.revision += 1
            return

        # Snapshot both chosen rewards before either completion advances its routes.

        rewards = [
            shop_rewards.normalize_reward(
                player.get('route_rewards', {}).get(
                    str(player['opponent']), shop_rewards.reward_for(player['opponent'])
                )
            )
            for player in self.players
        ]

        pack_character = self.players[self.shared['round'] % 2]['character']

        # Both character packs in every Tag shop (ATM on Discord, user 2026-11-21): this round's player first, then the teammate's.
        team_packs = [pack_character, self.players[(self.shared['round'] + 1) % 2]['character']]
        for run in self.players:
            run['tag_shop_rewards'] = deepcopy(rewards)
            run['shop_pack_character'] = pack_character
            run['shop_pack_characters'] = list(team_packs)

        burden_allowed = all(
            ar.eligible(dict(player, round=player['round'] + 1, blocked_cursed=[]), 'cursed_collectors_burden')
            for player in self.players
        )

        for seat, run in enumerate(self.players):
            run['blocked_cursed'] = [] if burden_allowed else ['cursed_collectors_burden']

            result = {
                'protocol': 1,
                'id': run['duel']['id'],
                'winner': winner,
                'lp': lp,
                'events': events,
                'reason': reason,
                'phoenix_signal': False,
            }

            with self.scope(seat):
                game.finish_duel(run, result, self.rng)

        host = self.players[0]

        # One team reward and healing, not a duplicate payout per connected player.

        for key in (
            'gold',
            'lp',
            'artifacts',
            'shop',
            'round',
            'curses',
            'cursed_offer',
            'cursed_artifacts',
            'shop_rerolls',
            'relic_locks',
            'relic_skips',
            'relic_banishes',
        ):
            self.shared[key] = deepcopy(host.get(key))

        defeated = sorted(set(opponent for player in self.players for opponent in player.get('defeated_opponents', [])))

        for run in self.players:
            run['defeated_opponents'] = defeated[:]
            run['last_rewards'] = deepcopy(host['last_rewards'])
            run['last_reward_notes'] = deepcopy(host.get('last_reward_notes') or {})
            run['last_gold'] = host['last_gold']

        self.sync()
        self.phase = host['stage']
        self.shop_seat = 0
        self.shopping = self.new_shopping()
        self.ready = [False, False]
        self.duel = None
        self.revision += 1

        # finish_duel saved each player's history row before the team's coins, LP and relics came from the host.

        if self.phase in ('complete', 'gameover'):
            for seat, run in enumerate(self.players):
                with self.scope(seat):
                    storage.archive_run(run)
