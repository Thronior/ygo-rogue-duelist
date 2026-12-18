"""Host-authoritative two-player campaign. Isolated from the offline save/profile.

Transport messages carry commands, never client-supplied prices, card pools or rewards.

"""

from contextlib import contextmanager

# Coins for each starting relic lost because both players start with it.

TAG_DUPLICATE_RELIC_COINS = 50

import json
import random
import re
import uuid
from copy import deepcopy
from pathlib import Path

import approved_relics as ar
import campaign as game
import challenge_levels
import content
import cursed_relics
import easy_mode
import encounters
import mod_modes
import passives
import shop_rewards
import storage


class TagCampaign:
    def __init__(
        self,
        characters,
        profiles,
        level=0,
        seed=None,
        lobby=False,
        variants=(0, 0),
        easy=False,
        mode=None,
    ):

        if len(characters) != 2 or len(profiles) != 2:
            raise ValueError("Two players are required.")

        self.trade = self.new_trade()
        self.shopping = self.new_shopping()

        self.finale = {"votes": [False, False], "status": "available", "winner": None}
        self.loop_votes = [False, False]
        self.room_code = None
        self.rng = random.Random(seed)
        self.profiles = deepcopy(profiles)
        self.players = []
        self.revision = 0
        self.receipts = {}
        self.ready = [False, False]
        self.phase = "lobby" if lobby else "draft"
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
            and profiles[0].get("relicless_unlocked")
            or 0 <= level <= challenge_levels.unlocked(profiles[0], characters[0])
        ):
            raise ValueError("The host has not unlocked this level.")

        for seat, character in enumerate(characters):
            # Copycat's Randomizer is solo only: randomized cards are made on one device and not shared (random_cards.py).
            variant = (
                0
                if content.CHARACTERS[character].get("alternate", {}).get("randomized")
                else variants[seat]
            )
            with self.scope(seat):
                run = game.new_run(
                    character,
                    self.rng,
                    level if seat == 0 else 0,
                    variant,
                    easy=bool(easy),
                    mode=mode,
                )

            run["history_mode"] = "tag"
            run["history_partner"] = characters[1 - seat]
            run["tag_seat"] = seat

            run["challenge_level"] = level

            if level == -1:
                run["lp"] = 8000

                if (
                    run.get("starting_relic") == "final_hour"
                    and run["pool"][-1] == game.BY_NAME["Final Countdown"]["id"]
                ):
                    run["pool"].pop()

            challenge_levels.suppress(run)

            if level >= 4:
                run["lp"] = 4000

            self.players.append(run)

        # The team starts with the host's coins (40, or what a mod's run_start rules or mode give, like solo runs).
        self.shared = {
            "boss_rerolls": 0,
            "shop_rerolls": 0,
            "gold": self.players[0].get("gold", 40),
            "lp": max(r["lp"] for r in self.players),
            "artifacts": list(
                dict.fromkeys(a for r in self.players for a in r["artifacts"])
            ),
            "shop": [],
            "round": 0,
            "curses": [],
            "cursed_offer": None,
            "cursed_artifacts": [],
        }

        # The same starting relic is only kept once (same character or loadout twice); the team gets 50 coins for each copy

        # it gives up instead (user, Discord 2026-11-15).

        self.shared["gold"] += TAG_DUPLICATE_RELIC_COINS * (
            sum(len(r["artifacts"]) for r in self.players)
            - len(self.shared["artifacts"])
        )

        # Both starting relics together can already complete a set.

        import relic_fusions

        relic_fusions.fuse(self.shared)

        # Starting choice relics (choice_relics.start_choices) ask the player who brought them. Name Changer and the weighted
        # relics are team relics: one both players start with is kept once (50 coins above) and only the host chooses for it.
        import choice_relics

        for key in ("name_changer", *choice_relics.WEIGHTED):
            if all(key in r["artifacts"] for r in self.players):
                choice_relics.drop_pick(self.players[1], key)

        self.sync()
        self.routes()
        self.start_choices()

        if not lobby:
            for seat in (0, 1):
                with self.scope(seat):
                    storage.record_run_start(self.players[seat])

    @contextmanager
    def scope(self, seat):

        # Call the exact single-player rules without writing its run or profile.

        old_profile, old_write, old_runtime = (
            storage.profile,
            storage.write,
            game.RUNTIME,
        )

        storage.profile = lambda: deepcopy(self.profiles[seat])

        def capture(path, value):

            if Path(path).name == "profile.json":
                self.profiles[seat] = deepcopy(value)

        storage.write = capture
        game.RUNTIME = game.ROOT / "temp/tag-duel-preparation"
        game.RUNTIME.mkdir(parents=True, exist_ok=True)
        # The shared shop weighs relics and singles by both Decks (user, 2026-11-13): the teammate's live run rides along.
        import relic_affinity

        old_partner = relic_affinity.TAG_PARTNER
        players = getattr(self, "players", [])
        relic_affinity.TAG_PARTNER = players[1 - seat] if len(players) == 2 else None
        # The teammate's profile too, for checks keyed to what their character has beaten (random_cards.allowed; user 2026-12-07).
        old_partner_profile = relic_affinity.TAG_PARTNER_PROFILE
        relic_affinity.TAG_PARTNER_PROFILE = (
            self.profiles[1 - seat] if len(players) == 2 else None
        )

        try:
            yield

        finally:
            storage.profile, storage.write, game.RUNTIME = (
                old_profile,
                old_write,
                old_runtime,
            )
            relic_affinity.TAG_PARTNER = old_partner
            relic_affinity.TAG_PARTNER_PROFILE = old_partner_profile

    # A Relic Picker offer drawn when a player's run was made knew only that player's relics: it is drawn again for the
    # team, so it never offers the teammate's starting relic. A weighted relic that fused at the start has no face to choose.
    def start_choices(self):
        import choice_relics

        for seat, run in enumerate(self.players):
            if run.get("weight_picks"):
                run["weight_picks"] = [
                    k for k in run["weight_picks"] if k in run["artifacts"]
                ]
            with self.scope(seat):
                choice_relics.redraw_offer(run, self.rng)

    def leave_shop(self):

        self.shopping = self.new_shopping()

        self.phase = "draft"
        self.ready = [False, False]
        self.shared["fusion_events"] = []

        for r in self.players:
            r["stage"] = "draft"
            r["gold_leaving_shop"] = self.shared["gold"]

        self.routes()

    # Both players shop at once (user, 2026-11-08). Each keeps a cart the other can see, and Buy, Reroll and Next duel
    # happen only once both players lock in the same choice. Changing either cart cancels both Buy locks.
    @staticmethod
    def new_shopping():
        return dict(
            carts=[[], []], locks=[None, None], cart_rev=0, event=None, banishes=[]
        )

    def shopping_view(self):

        s = self.shopping
        return dict(
            carts=deepcopy(s["carts"]),
            locks=s["locks"][:],
            cartRev=s["cart_rev"],
            event=deepcopy(s["event"]),
            choosing=[self.choice_waiting(seat) for seat in (0, 1)],
            banishes=deepcopy(self.banish_requests()),
        )

    # Banish requests (Ago on Discord, user 2026-12-10): a banish spends team coins, so like Buy and Reroll it needs both
    # players. One player's banish only asks; it happens, and is paid at the price of that moment, when the teammate agrees.
    # Each entry is {index, id, seat}: the relic both screens showed and who asked. Entries whose slot no longer holds that relic
    # in stock are dropped, so a changed shop never blocks or banishes another item. Saves from before have none.
    def banish_requests(self):

        shop = self.shared.get("shop") or []
        live = []

        for r in self.shopping.get("banishes") or []:
            i = r.get("index")

            if (
                type(i) == int
                and 0 <= i < len(shop)
                and shop[i].get("kind") == "artifact"
                and not shop[i].get("sold")
                and shop[i].get("id") == r.get("id")
                and all(x["index"] != i for x in live)
            ):
                live.append(dict(index=i, id=r["id"], seat=r.get("seat")))

        self.shopping["banishes"] = live
        return live

    def banish_pending(self, index):
        return any(r["index"] == index for r in self.banish_requests())

    def choice_waiting(self, seat):

        from golden_cards import pending

        run = self.players[seat]

        import choice_relics
        import relics_dec9b

        return run.get("challenge_level") != -1 and bool(
            pending(run)
            or (
                "dna_rewrite" in run.get("artifacts", [])
                and not run.get("monster_type")
            )
            or relics_dec9b.pending_choice(run)
            or choice_relics.pending(run)
        )

    # A Dueling Engine's victory deck still to choose holds both players in the shop, like a golden card: leaving without it
    # left the choice pending, and the next duel then refused both players (IceRain on Discord, 2026-11-28).
    def reward_waiting(self, seat):

        offer = self.players[seat].get("reward_slots") or {}

        return (
            self.phase == "shop"
            and offer.get("kind") == "deck"
            and bool(offer.get("pending"))
        )

    def require_shop(self, run):

        if self.phase != "shop":
            raise ValueError("The shop is closed.")

        cursed_relics.require_choice(run)

    def cart_total(self, carts):

        shop = self.shared["shop"]
        return sum(
            shop[i]["price"] for cart in carts for i in cart if 0 <= i < len(shop)
        )

    def valid_cart(self, seat, value):

        items = value.get("items") if isinstance(value, dict) else None

        if (
            not isinstance(items, list)
            or len(items) > 60
            or any(type(i) != int for i in items)
            or len(set(items)) != len(items)
        ):
            raise ValueError("Invalid shopping cart.")

        shop = self.shared["shop"]
        character = content.CHARACTERS[self.players[seat]["character"]]
        other = self.shopping["carts"][1 - seat]

        for i in items:
            if not 0 <= i < len(shop) or shop[i].get("sold"):
                raise ValueError("That item is no longer for sale.")

            if i in other:
                raise ValueError("Your teammate already picked that item.")

            if self.banish_pending(i):
                raise ValueError("That relic is waiting for a banish answer.")

            if (character.get("copycat") or character.get("engine_deck")) and shop[i][
                "kind"
            ] != "artifact":
                raise ValueError("Your deck is fixed, so you can only pick relics.")

        if self.cart_total([items, other]) > self.shared["gold"]:
            raise ValueError("Not enough coins for both carts.")

        return items

    def shop_lock(self, seat, value):

        run = self.players[seat]
        self.require_shop(run)

        intent = value.get("intent") if isinstance(value, dict) else None

        if intent not in (None, "buy", "reroll", "next"):
            raise ValueError("Invalid shop choice.")

        locks = self.shopping["locks"]

        if intent == "buy":
            if value.get("cartRev") != self.shopping["cart_rev"]:
                raise ValueError("The carts changed. Check them and press Buy again.")

            if not any(self.shopping["carts"]):
                raise ValueError("Pick something to buy first.")

            if self.cart_total(self.shopping["carts"]) > self.shared["gold"]:
                raise ValueError("Not enough coins for both carts.")

        if intent == "reroll" and self.shared["gold"] < game.reroll_price(
            self.players[0]
        ):
            raise ValueError("Not enough coins to reroll the shop.")

        if intent == "next" and self.choice_waiting(seat):
            raise ValueError(
                "Finish your Golden Card Sleeve or DNA Rewrite choice first."
            )

        if intent == "next" and self.reward_waiting(seat):
            raise ValueError("Choose your reward deck first.")

        locks[seat] = intent

        if intent and locks[1 - seat] == intent:
            if intent == "buy":
                return self.buy_carts()

            if intent == "reroll":
                return self.reroll_together()

            if self.try_leave():
                return dict(kind="next")

        return dict(kind="locked", intent=intent)

    # A teammate still choosing a golden card holds both players in the shop; their choice completes the move.
    def try_leave(self):

        if (
            self.phase == "shop"
            and self.shopping["locks"] == ["next", "next"]
            and not any(
                self.choice_waiting(s) or self.reward_waiting(s) for s in (0, 1)
            )
        ):
            self.leave_shop()
            return True

        return False

    def buy_carts(self):

        carts = deepcopy(self.shopping["carts"])
        shop = self.shared["shop"]
        results = [[], []]

        # Indices are checked against the stock both players saw, in case a purchase changes the shelves.
        expected = [[(shop[i]["kind"], shop[i]["id"]) for i in cart] for cart in carts]

        for seat in (0, 1):
            if not carts[seat]:
                continue

            run = self.players[seat]

            if [
                (run["shop"][i]["kind"], run["shop"][i]["id"]) for i in carts[seat]
            ] != expected[seat]:
                raise ValueError("The shop changed. Pick your items again.")

            with self.scope(seat):
                results[seat] = game.buy_many(run, carts[seat], self.rng)

            # relic_locks too: buying a locked relic ends its lock (Discord 2026-11-29), and sync() copies the shared list back.
            for key in (
                "gold",
                "lp",
                "artifacts",
                "shop",
                "fusion_events",
                "greed_relic_taken",
                "relic_locks",
            ):
                self.shared[key] = deepcopy(run.get(key))

            self.sync()

        # A trade vote made before the purchase stays: trading can't run during a purchase, and new copies only join the end.
        event = dict(id=uuid.uuid4().hex, kind="buy", items=carts, results=results)

        self.shopping.update(
            carts=[[], []],
            locks=[None, None],
            cart_rev=self.shopping["cart_rev"] + 1,
            event=event,
        )

        return deepcopy(event)

    def reroll_together(self):

        # The host's run rolls the stock, as it rolled the shop's first stock in finish().
        run = self.players[0]

        with self.scope(0):
            price = game.reroll_shop(run, self.rng)

        for key in (
            "gold",
            "shop",
            "shop_rerolls",
            "jar_shop_used",
            "relic_locks",
            "relic_skips",
            "relic_banishes",
        ):
            self.shared[key] = deepcopy(run.get(key))

        self.sync()

        event = dict(id=uuid.uuid4().hex, kind="reroll", price=price)

        # A reroll clears waiting banish requests: their relics left the shelves (a locked one stays, and can be asked again).
        self.shopping.update(
            carts=[[], []],
            locks=[None, None],
            cart_rev=self.shopping["cart_rev"] + 1,
            event=event,
            banishes=[],
        )

        return deepcopy(event)

    def sync(self):

        self.shared["gold"] = min(self.shared["gold"], content.MAX_COINS)

        ar.reconcile_turn_order(self.shared)

        for run in self.players:
            # The team's loop (2026-11-12): Tag runs can loop after the final duel, like solo runs after the champion.
            run.update(
                loop=self.shared.get("loop", 0), encore_active=False, encore_won=False
            )

            for key, value in self.shared.items():
                run[key] = deepcopy(value)

            shop_rewards.normalize_run(run)

        # Bounty List is a team relic: both players see and complete the host's objective (bug report, 2026-11-14).
        # A guest who bought it holds the first objective until the host's run has one.
        owned = "bounty_list" in (self.shared.get("artifacts") or [])
        for key in ("bounty_objective", "last_bounty"):
            value = (
                next((r.get(key) for r in self.players if r.get(key)), None)
                if owned or key == "last_bounty"
                else None
            )
            for run in self.players:
                if value:
                    run[key] = deepcopy(value)
                else:
                    run.pop(key, None)

    def routes(self, avoid_curses=None):
        # avoid_curses: per seat, curses a boss reroll must not bring back (boss_selection.reroll_avoided_curses).
        avoid_curses = avoid_curses or [set(), set()]

        self.shared["revealed_opponents"] = []

        if self.shared["round"] >= content.RUN_LENGTH:
            for run in self.players:
                run["routes"] = []
                run["opponent"] = None

            return

        excluded = (
            {r["character"] for r in self.players}
            | set(self.players[0].get("defeated_opponents", []))
            | set(self.players[1].get("defeated_opponents", []))
        )

        boss = (self.shared["round"] + 1) % 3 == 0
        count = 1 if boss else 5

        # Both players share one opponent screen (user, 2026-11-08): five ordinary opponents drawn once, or one boss drawn
        # per seat, both shown to both players. Each player locks in a different one.
        shared = dict(routes=[], route_curses={}, tutorial_variants={})

        for seat, run in enumerate(self.players):
            if seat and not boss:
                break

            with self.scope(seat):
                game.routes(run, self.rng, avoid_curses=avoid_curses[seat])

            run["routes"] = [i for i in run["routes"] if i not in excluded]

            # Fill-ups follow the mods' duel rules too (run.json "duels", a mode's "duels"/"order": mod_hooks.route_override).
            import mod_hooks

            choices = [
                i
                for i in mod_hooks.route_override(
                    run, content.eligible_opponents(run["round"]), boss
                )
                if i in content.eligible_opponents(run["round"])
                and i not in excluded
                and i not in run["routes"]
            ]
            need = max(0, count - len(run["routes"]))
            if len(choices) < need:
                rest = [
                    i
                    for i in content.eligible_opponents(run["round"])
                    if i not in excluded and i not in run["routes"] and i not in choices
                ]
                choices += self.rng.sample(rest, min(need - len(choices), len(rest)))

            import stall_weights  # stall decks are drawn half as often (user, Dec 15)

            for opponent in stall_weights.sample(
                self.rng,
                choices,
                min(max(0, count - len(run["routes"])), len(choices)),
                stall_weights.tier(run),
            ):
                run["routes"].append(opponent)

                variant = (
                    content.TUTORIAL_OPPONENTS[opponent] if run["round"] == 0 else 0
                )

                if run["round"] == 0:
                    run.setdefault("tutorial_variants", {})[str(opponent)] = variant

                deck = game.opponent_deck(
                    run["round"],
                    random.Random(opponent + run["round"] * 101),
                    opponent,
                    variant,
                )

                # Easy's and a mod mode's curse count (mod_modes.curse_count), as in solo runs.
                curse_count = mod_modes.curse_count(
                    run,
                    (
                        1
                        if run.get("challenge_level", 0) >= 6
                        else min(3, (run["round"] + 1) // 3)
                    ),
                )
                if (
                    run.get("challenge_level") != -1
                    and curse_count > 0
                    and (
                        (run["round"] + 1) % 3 == 0
                        or run["round"] == 0
                        and run.get("challenge_level", 0) >= 6
                    )
                ):
                    from feedback_update import draw_curses, ritual_curse_block

                    run["route_curses"][str(opponent)] = draw_curses(
                        self.rng,
                        curse_count,
                        excluded=ritual_curse_block(deck, run.get("challenge_level", 0))
                        | set(avoid_curses[seat]),
                    )

            if len(run["routes"]) != count:
                raise ValueError("Not enough undefeated opponents remain.")

            shared["routes"] += run["routes"]
            shared["route_curses"].update(
                {
                    str(i): list((run.get("route_curses") or {}).get(str(i), []))
                    for i in run["routes"]
                }
            )

            shared["tutorial_variants"].update(
                {
                    str(i): v
                    for i, v in (run.get("tutorial_variants") or {}).items()
                    if int(i) in run["routes"]
                }
            )

            if boss:
                excluded.update(run["routes"])

        # Rebuild rewards so one screen never repeats a theme or a guaranteed pack. The host's unlocks pick the packs, as
        # they already pick the shop's stock.
        rewards = shop_rewards.route_rewards(
            shared["routes"], self.rng, self.profiles[0], self.players
        )

        for seat, run in enumerate(self.players):
            run["routes"] = shared["routes"][:]
            run["route_curses"] = deepcopy(shared["route_curses"])
            run["route_rewards"] = deepcopy(rewards)
            run["reward_rules"] = 5

            if shared["tutorial_variants"]:
                run["tutorial_variants"] = dict(shared["tutorial_variants"])

            else:
                run.pop("tutorial_variants", None)

            run["boss_curse"] = (
                (shared["route_curses"].get(str(shared["routes"][0])) or [None])[0]
                if shared["routes"]
                else None
            )

            run.pop("fallen_routes", None)
            run["opponent"] = None
            challenge_levels.suppress(run)

        self.plan_bosses()

    # Next-boss preview in Tag (Teq, Discord 2026-11-27): each seat's run plans its own seat's boss for this stretch, which
    # the boss round's game.routes() then uses. Seat 1's ordinary routes are never drawn, so its plan is kept here, and no
    # plan may be either duelist, a boss either player beat, or the other seat's planned boss (routes() above drops those).
    def plan_bosses(self):
        import boss_preview

        if (
            self.shared["round"] >= content.RUN_LENGTH
            or (self.shared["round"] + 1) % 3 == 0
        ):
            return
        base = (
            {r["character"] for r in self.players}
            | set(self.players[0].get("defeated_opponents", []))
            | set(self.players[1].get("defeated_opponents", []))
        )
        taken = set()
        for seat, run in enumerate(self.players):
            plan = boss_preview.planned(run)
            if plan and (plan["opponent"] in base or plan["opponent"] in taken):
                run.pop("next_boss", None)
            with self.scope(seat):
                boss_preview.ensure_opponent(
                    run,
                    self.rng,
                    game.route_choices,
                    avoid=base | taken | set(run.get("routes") or ()),
                )
                boss_preview.ensure_curses(run, self.rng, game.boss_curse_block)
            plan = boss_preview.planned(run)
            if plan:
                taken.add(plan["opponent"])

    def reroll_boss(self, old):
        """Replace one of the two shared bosses; the other stays. Returns the new boss."""

        routes = self.players[0]["routes"]
        curses = self.players[0].get("route_curses") or {}

        excluded = (
            {r["character"] for r in self.players}
            | set(self.players[0].get("defeated_opponents", []))
            | set(self.players[1].get("defeated_opponents", []))
            | set(routes)
        )

        candidate = deepcopy(self.players[0])

        # Through loop 1 a reroll never brings back a curse this boss just had (boss_selection.reroll_avoided_curses).
        avoid = set() if candidate.get("loop") else set(curses.get(str(old), []))

        with self.scope(0):
            game.routes(
                candidate, self.rng, exclude=sorted(excluded), avoid_curses=avoid
            )

        new = candidate["routes"][0]
        content.opponent_record(candidate["round"], new, candidate.get("loop", 0))

        others = [
            self.players[0]["route_rewards"].get(str(i)) or {}
            for i in routes
            if i != old
        ]

        reward = candidate["route_rewards"][str(new)]

        for _ in range(12):
            if all(
                reward["key"] != o.get("key")
                and reward["pack"] != o.get("pack")
                and (not reward.get("relic") or reward.get("relic") != o.get("relic"))
                for o in others
            ):
                break

            reward = shop_rewards.route_rewards(
                [new], self.rng, self.profiles[0], self.players
            )[str(new)]

        for run in self.players:
            run["routes"] = [new if i == old else i for i in run["routes"]]

            run.setdefault("route_curses", {}).pop(str(old), None)
            run["route_curses"][str(new)] = list(
                (candidate.get("route_curses") or {}).get(str(new), [])
            )

            run["route_rewards"].pop(str(old), None)
            run["route_rewards"][str(new)] = deepcopy(reward)

            run["boss_curse"] = (
                run["route_curses"].get(str(run["routes"][0])) or [None]
            )[0]

            if run.get("opponent") == old:
                run["opponent"] = None

            challenge_levels.suppress(run)

        return new

    def view(self, seat):

        run = deepcopy(self.players[seat])

        # Mods' deck rules (mod_deck_rules.py) for the Tag deck editor.
        __import__("mod_deck_rules").attach(run)

        # The run strip's boss preview lists both seats' planned bosses (Teq, Discord 2026-11-29; run-progress.js nextBosses).
        partner_boss = self.players[1 - seat].get("next_boss")
        if partner_boss:
            run["partner_next_boss"] = deepcopy(partner_boss)

        if self.duel and self.duel.get("mode") == "pvp":
            run["opponent"] = self.players[1 - seat]["character"]

            run["artifacts"] = deepcopy(
                self.finale.get("picks", [run["artifacts"], run["artifacts"]])[seat]
            )

        return dict(
            protocol=1,
            trade=self.trade_view(seat),
            shopping=self.shopping_view(),
            finale=deepcopy(self.finale),
            loopVotes=self.loop_votes[:],
            loop=self.shared.get("loop", 0),
            revision=self.revision,
            phase=self.phase,
            paused=self.paused,
            seat=seat,
            shopSeat=self.shop_seat,
            ready=self.ready[:],
            characters=[r["character"] for r in self.players],
            opponents=[r["opponent"] for r in self.players],
            modifiers=challenge_levels.active_modifiers(self.players[seat]),
            randomBoosters=[list(r.get("random_boosters") or []) for r in self.players],
            run=run,
            profile=deepcopy(self.profiles[seat]),
            duel=deepcopy(self.duel) if self.phase == "duel" and seat == 0 else None,
        )

    def checkpoint(self):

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
            status="idle",
            votes=[False, False],
            sent=[False, False],
            offers=[[], []],
            received=[[], []],
            ack=[False, False],
            requests=[[], []],
        )

    def trade_view(self, seat):

        t = self.trade

        view = dict(
            id=t["id"],
            status=t["status"],
            votes=t["votes"][:],
            sent=t["sent"][:],
            selected=t["offers"][seat][:],
            received=t["received"][seat][:],
            ack=t["ack"][:],
            available=not any(content.fixed_deck(r) for r in self.players),
        )
        # While both pick cards, each screen also gets the teammate's collection and deck, so it can show them and request copies.
        if t["status"] == "select":
            other = self.players[1 - seat]
            requests = self.trade_requests()
            view.update(
                partner=dict(
                    pool=other["pool"][:],
                    deck=other.get("selected", [])[:],
                    mods=sorted(int(i) for i in (other.get("card_mods") or {})),
                ),
                requested=requests[seat][:],
                requestedMine=requests[1 - seat][:],
            )
        return view

    def trade_requests(self):
        return self.trade.setdefault("requests", [[], []])

    def trade_command(self, seat, action, value):

        # Trading opens in the shop's deck editor too (user, 2026-11-23), from the first shop on. While a trade runs, shopping
        # waits (apply refuses every other action), so a purchase never renumbers a collection mid-trade.
        if self.phase not in ("shop", "draft") or self.shared.get("round", 0) < 1:
            raise ValueError(
                "Trading is available in the deck editor after your first duel."
            )

        t = self.trade

        if not isinstance(value, dict) or value.get("id") != t["id"]:
            raise ValueError("This trade has changed. Please try again.")

        if not self.trade_view(seat)["available"]:
            raise ValueError(
                "Borrowed and automatically replaced decks cannot trade cards."
            )

        if action == "trade-vote":
            if t["status"] != "idle" or type(value.get("ready")) != bool:
                raise ValueError("The trade has already started.")

            t["votes"][seat] = value["ready"]

            if all(t["votes"]):
                t["status"] = "select"
                self.ready = [False, False]

            return

        if action == "trade-send":
            if t["status"] != "select" or t["sent"][seat]:
                raise ValueError("Your cards have already been submitted.")

            selected = value.get("cards")

            if (
                not isinstance(selected, list)
                or any(
                    type(i) != int or not 0 <= i < len(self.players[seat]["pool"])
                    for i in selected
                )
                or len(set(selected)) != len(selected)
            ):
                raise ValueError("Choose valid, distinct copies from your collection.")

            t["offers"][seat] = selected[:]
            t["sent"][seat] = True

            if all(t["sent"]):
                self.complete_trade()

            return

        if action == "trade-request":
            if t["status"] != "select":
                raise ValueError("This trade has changed. Please try again.")
            if t["sent"][1 - seat]:
                raise ValueError("Your teammate has already sent their cards.")
            wanted = value.get("cards")
            size = len(self.players[1 - seat]["pool"])
            if (
                not isinstance(wanted, list)
                or any(type(i) != int or not 0 <= i < size for i in wanted)
                or len(set(wanted)) != len(wanted)
            ):
                raise ValueError(
                    "Choose valid, distinct copies from your teammate's collection."
                )
            self.trade_requests()[seat] = wanted[:]
            return
        # Either player can back out before the cards change hands: the window only had Send, so a trade opened by mistake
        # could not be left (Chinese-channel players on Discord, 2026-11-25). Nothing has moved yet, so both go back to the editor.
        if action == "trade-cancel":
            if t["status"] != "select":
                raise ValueError("This trade has changed. Please try again.")
            self.trade = self.new_trade()
            return
        if action == "trade-ack":
            if t["status"] != "received":
                raise ValueError("Wait until both players have sent their cards.")

            t["ack"][seat] = True

            if all(t["ack"]):
                self.trade = self.new_trade()

            return

        raise ValueError("Unknown trade operation.")

    def complete_trade(self):

        # Transfer physical pool copies atomically; preserve per-copy modifications and deck indices.

        t = self.trade
        outgoing = []

        for seat, run in enumerate(self.players):
            mods = run.setdefault("card_mods", {})

            if run.get("faulty"):
                for i, cid in enumerate(run["pool"]):
                    if str(cid) in run["faulty"]:
                        mods.setdefault(str(i), deepcopy(run["faulty"][str(cid)]))

                run.pop("faulty", None)

            outgoing.append(
                [
                    (run["pool"][i], deepcopy(mods.get(str(i))))
                    for i in t["offers"][seat]
                ]
            )

        for seat, run in enumerate(self.players):
            removed = set(t["offers"][seat])
            kept = [i for i in range(len(run["pool"])) if i not in removed]
            remap = {old: new for new, old in enumerate(kept)}

            mods = run.get("card_mods", {})
            run["card_mods"] = {
                str(remap[int(i)]): v for i, v in mods.items() if int(i) in remap
            }

            run["new_cards_from"] = sum(
                i < run.get("new_cards_from", len(run["pool"])) for i in kept
            )
            run["pool"] = [run["pool"][i] for i in kept]
            run["selected"] = [remap[i] for i in run["selected"] if i in remap]

            for cid, mod in outgoing[1 - seat]:
                if mod is not None:
                    run["card_mods"][str(len(run["pool"]))] = mod

                run["pool"].append(cid)

            if run.get("golden_card") not in run["pool"]:
                run.pop("golden_card", None)

            t["received"][seat] = [cid for cid, _ in outgoing[1 - seat]]

        t["status"] = "received"

    def receipt(self, seat, key):

        if seat not in (0, 1) or not isinstance(key, str):
            raise ValueError("Invalid receipt.")

        return deepcopy(self.receipts.get(str(seat) + ":" + key))

    def trim_journal(self, count):

        if self.phase != "duel" or self.duel is None:
            raise ValueError("No active tag duel.")

        self.duel["responses"] = self.duel["responses"][: int(count)]

    def journal(self, entry):

        if self.phase != "duel" or self.duel is None:
            raise ValueError("No active tag duel.")

        if entry.get("id") and self.receipt(entry["seat"], entry["id"]) is not None:
            return

        self.duel["responses"].append(deepcopy(entry))

        if entry.get("id"):
            # Keep response receipts after the duel ends too. Losing the victory receipt

            # must not turn a successful response into a second action after reconnecting.

            self.receipts[str(entry["seat"]) + ":" + entry["id"]] = {
                "result": {"ok": True}
            }

    @classmethod
    def restore(cls, data):

        if data.get("protocol") != 1:
            raise ValueError("Unsupported tag save.")

        self = cls.__new__(cls)

        self.trade = deepcopy(data.get("trade", self.new_trade()))

        self.shopping = deepcopy(data.get("shopping") or self.new_shopping())

        self.finale = deepcopy(
            data.get(
                "finale",
                {"votes": [False, False], "status": "available", "winner": None},
            )
        )
        self.loop_votes = list(data.get("loop_votes", [False, False]))

        for key in (
            "room_code",
            "players",
            "profiles",
            "shared",
            "revision",
            "receipts",
            "ready",
            "phase",
            "shop_seat",
            "duel",
            "paused",
        ):
            setattr(self, key, deepcopy(data[key]))

        def tuples(x):
            return tuple(tuples(v) for v in x) if isinstance(x, list) else x

        self.shared.setdefault("shop_rerolls", 0)
        self.shared.setdefault("cursed_offer", None)
        self.shared.setdefault("cursed_artifacts", [])

        self.rng = random.Random()
        self.rng.setstate(tuples(data["rng_state"]))

        for run in (self.shared, *self.players):
            ar.drop_removed(run)
        # Random Pack cards live in the runs as seeds (random_cards.tag_pack); rebuild them for this process.
        import random_cards

        for seat, run in enumerate(self.players):
            run.setdefault("tag_seat", seat)
        random_cards.install_tag(self.players)

        # Finale drafts index into the pool, so keep those indices on the same relics.

        pool = self.finale.get("pool", [])
        kept = [i for i, a in enumerate(pool) if a not in ar.REMOVED]

        if len(kept) < len(pool):
            self.finale.update(
                pool=[pool[i] for i in kept],
                remaining=[
                    kept.index(i) for i in self.finale.get("remaining", []) if i in kept
                ],
            )

        if "picks" in self.finale:
            self.finale["picks"] = [
                [a for a in picks if a not in ar.REMOVED]
                for picks in self.finale["picks"]
            ]

        self.sync()

        offer = self.shared.get("cursed_offer")

        if offer and any(k in ar.REMOVED for k in offer["options"]):
            with self.scope(0):
                cursed_relics.create_offer(self.players[0], self.rng)
            self.shared["cursed_offer"] = deepcopy(self.players[0].get("cursed_offer"))
            self.sync()

        # Saves from before the shared opponent screen hold a different list per player: draw one shared list again.
        if self.phase == "draft" and self.players[0].get("routes") != self.players[
            1
        ].get("routes"):
            self.ready = [False, False]
            self.routes()

        if self.phase == "draft" and any(
            run.get("reward_rules") != 5 for run in self.players
        ):
            rewards = shop_rewards.route_rewards(
                self.players[0]["routes"], self.rng, self.profiles[0], self.players
            )

            for run in self.players:
                run["route_rewards"] = deepcopy(rewards)
                run["reward_rules"] = 5

        return self

    def command(self, seat, request):

        if seat not in (0, 1):
            raise ValueError("Invalid seat.")

        key = str(seat) + ":" + str(request.get("id", ""))

        if not isinstance(request.get("id"), str) or not 1 <= len(request["id"]) <= 80:
            raise ValueError("Command needs a unique ID.")

        if key in self.receipts:
            return deepcopy(self.receipts[key])

        if self.paused:
            raise ValueError("Waiting for your teammate to reconnect.")

        revision = request.get("revision")

        # Each player's own victory rewards and opponent reveals don't depend on the teammate's; both screens are open at once.
        # The shop and the boss screen are shared too: carts, shop locks, boss rerolls and relic sales check their own state.
        independent = request.get("action") in (
            "mark",
            "marks",
            "deck-slots",
            "relic-lock",
            "relic-banish",
            "relic-banish-cancel",
            "deck",
            "auto",
            "choose",
            "ready",
            "unready",
            "golden-card",
            "relic-card",
            "relic-pick",
            "relic-pick-reroll",
            "card-pick",
            "name-change",
            "weight-pick",
            "choose-monster-type",
            "finale-vote",
            "finale-skip",
            "loop-vote",
            "finale-mode",
            "trade-vote",
            "trade-send",
            "trade-request",
            "trade-cancel",
            "trade-ack",
            "reward-reroll",
            "reward-accept",
            "reveal-opponent",
            "peek-deck",
            "shop-cart",
            "shop-lock",
            "boss-reroll",
            "sell-relic",
        )

        if (
            type(revision) != int
            or revision > self.revision
            or (revision != self.revision and not independent)
        ):
            raise ValueError("State changed. Refresh before trying again.")

        before = self.checkpoint()

        try:
            result = self.apply(seat, request["action"], request.get("value"))
            self.revision += 1

            receipt = {"revision": self.revision, "result": result}
            self.receipts[key] = receipt

            # Keep all purchase IDs for this run: reconnect retries must never buy twice.

            return deepcopy(receipt)

        except Exception:
            restored = self.restore(before)
            self.__dict__.update(restored.__dict__)
            raise

    def apply(self, seat, action, value):

        run = self.players[seat]

        # Saved decks (deck_slots.py, user 2026-11-27): this player's own 3 slots, kept in their run. Any phase, like card marks.
        if action == "deck-slots":
            import deck_slots

            run["deck_slots"] = deck_slots.clean(run, value)
            return

        # Card marks (user, 2026-11-16): Yes 1 / No -1 / Maybe 0 for one card of this player's run. They only feed the

        # weighting (relic_affinity.deck_cards), so they apply at once in any phase, even while the player is locked in.

        # A player's saved Character settings marks, sent once when the run starts (user, 2026-11-18). Marks already set in
        # this run win, so a resend never undoes a tap.
        if action == "marks":
            if not isinstance(value, dict):
                raise ValueError("Unknown card")

            marks = {}

            for cid, mark in list(value.items())[:5000]:
                try:
                    cid, mark = int(cid), int(mark)

                except (TypeError, ValueError):
                    continue

                if cid in game.BY_ID and mark in (-1, 1):
                    marks[str(cid)] = mark

            marks.update(run.get("card_marks") or {})
            run["card_marks"] = marks
            return

        if action == "mark":
            try:
                cid, mark = int(value[0]), int(value[1])

            except (TypeError, ValueError, IndexError, KeyError):
                raise ValueError("Unknown card")

            if cid not in game.BY_ID or mark not in (-1, 0, 1):
                raise ValueError("Unknown card")

            marks = dict(run.get("card_marks") or {})

            if mark:
                marks[str(cid)] = mark

            else:
                marks.pop(str(cid), None)

            run["card_marks"] = marks
            return

        # Absolute Random's free packs (2026-11-16): the client opened them.
        if action == "free-packs-seen":
            run["free_packs"] = []
            return

        if action == "reveal-opponent":
            import boss_selection

            if self.phase != "draft":
                raise ValueError("Reveal opponents before the duel.")

            cost = boss_selection.reveal(run, value)
            self.shared["gold"] = run["gold"]
            self.shared["revealed_opponents"] = run.get("revealed_opponents", [])[:]
            self.shared["jar_reveal_used"] = run.get("jar_reveal_used")
            self.sync()
            return cost

        if action == "boss-reroll":
            import boss_selection

            if self.phase != "draft" or (self.shared["round"] + 1) % 3:
                raise ValueError("Boss rerolls are only available before a boss duel.")

            # One boss at a time, by either player (user, 2026-11-08). The run's reroll price rises with each one.
            try:
                old = int(value)
            except (TypeError, ValueError):
                raise ValueError("Choose which boss to reroll.")

            if old not in self.players[0]["routes"]:
                raise ValueError("That boss has already changed.")

            if any(
                self.ready[s] and self.players[s]["opponent"] == old for s in (0, 1)
            ):
                raise ValueError("Unlock this boss before rerolling it.")

            cost = boss_selection.price(self.shared)

            if self.shared["gold"] < cost:
                raise ValueError("Not enough coins to reroll this boss.")

            new = self.reroll_boss(old)
            self.shared["gold"] -= cost

            if cost == 0:
                ar.use_free(self.shared, "boss")

            else:
                self.shared["boss_rerolls"] = self.shared.get("boss_rerolls", 0) + 1

            self.sync()
            return dict(cost=cost, old=old, new=new)

        if action == "peek-deck":
            if not ar.has(run, "deck_spyglass") or int(value) not in run["routes"]:
                raise ValueError("Deck Spyglass is required.")

            i = int(value)
            main = game.opponent_deck(
                run["round"],
                random.Random(i + run["round"] * 101),
                i,
                run.get("tutorial_variants", {}).get(str(i), 0),
            )
            import deck_view

            return deck_view.ordered(
                main
                + (
                    []
                    if run["round"] == 0
                    else content.opponent_record(run["round"], i)["extra"]
                ),
                game.BY_ID,
            )

        if action.startswith("trade-"):
            return self.trade_command(seat, action, value)

        if self.trade["status"] != "idle":
            raise ValueError("Finish the card trade before continuing.")

        if action == "loop-vote":
            # Only after the final 1v1 has been played (user, 2026-11-13): skipping it ends the run. Both players agree to loop.
            if self.phase != "complete" or self.finale["status"] != "finished":
                raise ValueError("Play the final 1v1 to unlock the next loop.")
            if not mod_modes.endless_allowed(self.players[0]):
                raise ValueError(
                    "This mode has no Endless Mode."
                )  # modes.json "endless": false
            self.loop_votes[seat] = (
                bool(value) if value is not None else not self.loop_votes[seat]
            )
            if all(self.loop_votes):
                self.next_loop()
            return
        if action in ("finale-vote", "finale-skip"):
            if self.phase != "complete" or self.finale["status"] != "available":
                raise ValueError("The optional final duel is not available.")

            if action == "finale-skip":
                self.finale["status"] = "skipped"
                self.finale["votes"] = [False, False]
                return

            if type(value) != bool:
                raise ValueError("Choose whether to play the final duel.")

            self.finale["votes"][seat] = value

            if all(self.finale["votes"]):
                self.finale.update(status="choosing", mode_votes=[None, None])

            return

        if action == "finale-mode":
            if self.phase != "complete" or self.finale["status"] != "choosing":
                raise ValueError("Choose a mode after both players agree to duel.")

            if value not in ("none", "draft", "all"):
                raise ValueError("Invalid relic mode.")

            self.finale["mode_votes"][seat] = value

            votes = self.finale["mode_votes"]

            if all(votes):
                if votes[0] == votes[1]:
                    self.choose_finale_mode(votes[0])

                else:
                    self.finale.update(status="resolving", mode=self.rng.choice(votes))

            return

        if action == "finale-resolve":
            if (
                seat != 0
                or self.phase != "complete"
                or self.finale["status"] != "resolving"
            ):
                raise ValueError("No mode roll is waiting to resolve.")

            self.choose_finale_mode(self.finale["mode"])

            return

        if action == "finale-pick":
            f = self.finale

            if (
                self.phase != "complete"
                or f["status"] != "drafting"
                or seat != f["turn"]
            ):
                raise ValueError("Wait for your relic draft turn.")

            if type(value) != int or value not in f["remaining"]:
                raise ValueError("That relic has already been picked.")

            f["picks"][seat].append(f["pool"][value])
            f["remaining"].remove(value)
            f["turn"] = 1 - seat

            if not f["remaining"]:
                self.prepare_finale()

            return

        if self.phase == "lobby":
            if action != "start" or seat != 0:
                raise ValueError("Only the host can start the run.")

            self.phase = "draft"

            for player in (0, 1):
                with self.scope(player):
                    storage.record_run_start(self.players[player])

            return

        if action in ("cursed-choose", "cursed-reroll", "cursed-skip"):
            if self.phase != "shop" or seat != 0:
                raise ValueError("The host chooses the shared boss relic.")

            with self.scope(seat):
                if action == "cursed-choose":
                    cursed_relics.choose(run, value, self.rng)

                elif action == "cursed-skip":
                    cursed_relics.skip(run, self.rng)

                else:
                    cursed_relics.reroll(run, self.rng)

            for field in (
                "artifacts",
                "cursed_artifacts",
                "cursed_offer",
                "shop",
                "fusion_events",
            ):
                self.shared[field] = deepcopy(run.get(field))

            self.sync()
            return

        if action in ("reward-reroll", "reward-accept"):
            import reward_slots

            if action == "reward-accept":
                reward_slots.accept(run, value)

                with self.scope(seat):
                    game.update_profile(run)

                # A teammate already waiting on Next duel moves on with this choice, as with a golden card.
                self.sync()
                self.try_leave()
                return

            if self.phase not in ("shop", "complete"):
                raise ValueError("No victory rewards are available.")

            result = reward_slots.reroll(run, value, self.rng)

            with self.scope(seat):
                game.update_profile(run)

            self.shared["gold"] = run["gold"]
            self.sync()
            return result

        if action == "sell-relic":
            if self.phase != "shop":
                raise ValueError("Relics can be sold in the shop.")
            with self.scope(seat):
                result = game.sell_relic(run, str(value))
            for key in ("gold", "artifacts"):
                self.shared[key] = deepcopy(run.get(key))
            if "monster_type" not in run:
                self.shared.pop("monster_type", None)
                for other in self.players:
                    other.pop("monster_type", None)
            self.sync()
            return result

        if action == "shop-cart":
            self.require_shop(run)
            self.shopping["carts"][seat] = self.valid_cart(seat, value)
            self.shopping["cart_rev"] += 1

            self.shopping["locks"] = [
                None if lock == "buy" else lock for lock in self.shopping["locks"]
            ]

            return dict(cartRev=self.shopping["cart_rev"])

        if action == "shop-lock":
            return self.shop_lock(seat, value)
        # Relic locks (user, 2026-11-13): either player can lock or unlock a relic in the shared shop; the host's run keeps it
        # through rerolls and into the next shop, like in solo play.
        if action == "relic-lock":
            self.require_shop(run)
            shop = self.shared["shop"]
            index = int(value)
            if (
                not 0 <= index < len(shop)
                or shop[index].get("kind") != "artifact"
                or shop[index].get("sold")
            ):
                raise ValueError("Only relics in stock can be locked.")
            locks = list(self.shared.get("relic_locks") or [])
            key = shop[index]["id"]
            if key in locks:
                locks.remove(key)
            else:
                locks.append(key)
            self.shared["relic_locks"] = locks
            self.sync()
            return {"locked": key in locks}
        # Relic banish (user, 2026-11-24): either player can banish a relic in the shared shop for team coins. The host's run keeps
        # the banish list, so neither player sees that relic again. Price (2026-11-25): 20, +10 per banish by either player this
        # run, at most 60 (one shared count, like the shared shop and coins). The slot is not rerolled; it becomes sold out, so it
        # leaves both carts and a waiting "buy" choice is cleared, like any cart change.
        # Since 2026-12-10 (user, Ago on Discord: "players can banish relics alone in tag games") a banish is a request: the first
        # relic-banish on a relic asks the teammate, and the teammate's relic-banish on it (their Banish button, or their own
        # cross) agrees and runs it. relic-banish-cancel withdraws one's own request or declines the teammate's. While a request
        # waits, the relic leaves both carts and cannot be picked; a reroll or leaving the shop clears requests.
        if action in ("relic-banish", "relic-banish-cancel"):
            # value = {index, id}: the relic the player saw, so a stale screen never banishes a different relic. The shop checks its
            # own state, so these are independent commands like relic-lock.
            self.require_shop(run)
            host = self.players[0]
            index = value.get("index") if isinstance(value, dict) else None
            index = index if type(index) == int else -1
            if not 0 <= index < len(self.shared["shop"]) or self.shared["shop"][
                index
            ].get("id") != value.get("id"):
                raise ValueError("The shop changed. Choose the relic again.")
            slot = self.shared["shop"][index]
            if slot.get("kind") != "artifact" or slot.get("sold"):
                raise ValueError("Only relics in stock can be banished.")
            requests = self.banish_requests()
            request = next((r for r in requests if r["index"] == index), None)
            if action == "relic-banish-cancel":
                if request is None:
                    raise ValueError("That banish request has already ended.")
                requests.remove(request)
                return {
                    "withdrawn" if request["seat"] == seat else "declined": slot["id"]
                }
            if request is None:
                # Checked again when the teammate agrees; asking already needs the price, with the shop's own message (coins or LP).
                import payment

                price = game.banish_price(host)
                if not payment.can_pay(host, price):
                    payment.pay(deepcopy(host), price, "a banish")
                requests.append(dict(index=index, id=slot["id"], seat=seat))
                self.shopping["carts"] = [
                    [i for i in cart if i != index] for cart in self.shopping["carts"]
                ]
                self.shopping["locks"] = [
                    None if lock == "buy" else lock for lock in self.shopping["locks"]
                ]
                self.shopping["cart_rev"] += 1
                return {"requested": slot["id"]}
            if request["seat"] == seat:
                raise ValueError(
                    "You already asked to banish this relic. Your teammate decides."
                )
            # The teammate agrees: the banish runs now, at the team's price of this moment (20, +10 per banish, at most 60).
            requests.remove(request)
            with self.scope(0):
                result = game.banish_relic(host, index, self.rng)
            for key in ("gold", "shop", "relic_locks", "relic_banishes"):
                self.shared[key] = deepcopy(host.get(key))
            self.shopping["carts"] = [
                [i for i in cart if i != index] for cart in self.shopping["carts"]
            ]
            self.shopping["locks"] = [
                None if lock == "buy" else lock for lock in self.shopping["locks"]
            ]
            self.shopping["cart_rev"] += 1
            self.sync()
            return result

        if action == "choose-monster-type":
            from feedback_update import choose_type

            if self.phase != "shop":
                raise ValueError("Choose a Type in the shop.")
            # One Type for the team: a partner answering after the other already chose keeps that Type (Discord 2026-11-22).
            if (
                "dna_rewrite" in run.get("artifacts", [])
                and self.shared.get("monster_type")
                and run.get("monster_type") == self.shared["monster_type"]
            ):
                return

            choose_type(run, value)
            self.shared["monster_type"] = run["monster_type"]
            self.sync()
            run.pop("golden_shop_waiting", None)
            self.try_leave()

            return

        if action == "golden-card":
            from golden_cards import choose

            choose(run, value)
            run.pop("golden_shop_waiting", None)
            self.try_leave()

            return

        # Lucky Loot's pick (relics_dec9b, 2026-12-09); Set It Up is never offered in Tag.
        if action == "relic-card":
            import relics_dec9b

            # Copycat Mirror's relic for the next Duel (relics_dec10_b, user Dec 11) comes the same way.
            if (value or {}).get("kind") == "copycat_mirror":
                __import__("relics_dec10_b").choose(run, value)
            else:
                relics_dec9b.choose(run, value)
            run.pop("golden_shop_waiting", None)
            self.try_leave()

            return

        # Relic Picker, Card Picker, Name Changer and weighted relic picks (choice_relics.py). Tag had no command for them, so a
        # starting Relic Picker's pick could not be answered and the first shop softlocked (KooriJoufu on Discord, Dec 14). The
        # player whose run holds the pick answers it. The picked relic is the team's, like a bought one, and its cards join the
        # picker's pool; a picked card joins the picker's pool; the archetype and the favoured face count for both players.
        if action in (
            "relic-pick",
            "relic-pick-reroll",
            "card-pick",
            "name-change",
            "weight-pick",
        ):
            import choice_relics

            other = self.players[1 - seat]

            with self.scope(seat):
                if action == "relic-pick":
                    key = choice_relics.choose_relic(run, str(value), self.rng)

                    for field in (
                        "gold",
                        "lp",
                        "artifacts",
                        "shop",
                        "fusion_events",
                        "greed_relic_taken",
                        "relic_locks",
                    ):
                        self.shared[field] = deepcopy(run.get(field))

                elif action == "relic-pick-reroll":
                    choice_relics.reroll_relic(run, self.rng)

                elif action == "card-pick":
                    choice_relics.pick_card(run, value)

                elif action == "name-change":
                    choice_relics.change_name(run, value)
                    other["name_changes"] = list(run["name_changes"])

                else:
                    field = (
                        choice_relics.WEIGHTED[run["weight_picks"][0]][0]
                        if run.get("weight_picks")
                        else None
                    )

                    choice_relics.choose_weight(run, value)
                    other[field] = run[field]

            self.sync()

            # The teammate's own Relic Picker offer never keeps a relic the team now has.
            if action == "relic-pick":
                with self.scope(1 - seat):
                    choice_relics.relic_gained(other, key, self.rng)

            self.try_leave()
            return

        # The deck editor opens from the shop as well (user, 2026-11-08). The duel uses the deck locked in at opponent select.
        if action == "deck" and self.phase == "shop":
            if content.fixed_deck(run):
                raise ValueError("This character uses a fixed deck.")

            if (
                not isinstance(value, list)
                or len(value) > 100
                or len(value) != len(set(value))
                or any(type(i) != int or not 0 <= i < len(run["pool"]) for i in value)
            ):
                raise ValueError("Invalid deck selection.")

            run["selected"] = value[:]
            return

        if self.phase != "draft":
            raise ValueError("Deck editing is not available now.")

        # Pressing another opponent's swords moves the lock-in there in one step.
        if self.ready[seat] and action not in ("unready", "ready"):
            raise ValueError("Unlock your selection before editing.")

        if action == "unready":
            self.ready[seat] = False
            return

        if action == "auto":
            game.auto_deck(run)
            return

        if action == "deck":
            if content.fixed_deck(run):
                raise ValueError("This character uses a fixed deck.")

            if (
                not isinstance(value, list)
                or len(value) > 100
                or len(value) != len(set(value))
                or any(type(i) != int or not 0 <= i < len(run["pool"]) for i in value)
            ):
                raise ValueError("Invalid deck selection.")

            run["selected"] = value[:]
            return

        if action == "choose":
            if value not in run["routes"]:
                raise ValueError("Choose an offered opponent.")

            run["opponent"] = value

            with self.scope(seat):
                if content.CHARACTERS[run["character"]].get("copycat"):
                    game.copy_deck(run, self.rng)

                if content.CHARACTERS[run["character"]].get("engine_deck"):
                    game.engine_deck(run, self.rng)

            return

        if action == "ready":
            # Commit the final local draft atomically; intermediate edits never travel.

            self.ready[seat] = False

            if value is not None:
                if not isinstance(value, dict):
                    raise ValueError("Invalid final deck.")

                self.apply(seat, "choose", value.get("opponent"))

                if not content.fixed_deck(run):
                    self.apply(seat, "deck", value.get("selected"))

            if run["opponent"] is None:
                raise ValueError("Choose an opponent first.")

            if (
                self.players[1 - seat]["opponent"] == run["opponent"]
                and self.ready[1 - seat]
            ):
                raise ValueError(
                    "Your teammate chose this opponent. Choose a different one."
                )

            error = game.validate(run)

            if error:
                raise ValueError(error)

            self.ready[seat] = True

            if all(self.ready):
                self.prepare()

            return

        raise ValueError("Unknown tag action.")

    def prepare(self):

        if self.shared["round"] >= content.RUN_LENGTH:
            raise ValueError("The multiplayer campaign is complete.")

        configurations = []

        import reward_slots

        for seat, run in enumerate(self.players):
            # A deck choice left open by an older room (saved before reward_waiting) takes the first offered deck, so the duel
            # starts instead of refusing both players.
            reward_slots.settle(run)

            with self.scope(seat):
                game.prepare_duel(run, self.rng)
                lua = (game.RUNTIME / "puzzles/shadow-run.lua").read_text(
                    encoding="utf8"
                )

            groups = {}

            for code, team, location in re.findall(
                r"Debug.AddCard\((\d+),(\d),\d,(LOCATION_\w+),", lua
            ):
                groups.setdefault((int(team), location), []).append(int(code))

            info = re.findall(r"Debug.SetPlayerInfo\((\d),(\d+),(\d+),1\)", lua)

            configurations.append(
                {
                    "teams": [
                        {
                            "main": groups.get((t, "LOCATION_DECK"), []),
                            "extra": groups.get((t, "LOCATION_EXTRA"), []),
                        }
                        for t in (0, 1)
                    ],
                    "lp": int(info[0][1]),
                    "enemyLP": int(info[1][1]),
                    "draw": int(info[0][2]),
                    "enemyDraw": int(info[1][2]),
                }
            )

        from collections import Counter

        # Both seats carry the same persistent curses (LVL 6); each seat adds its own boss's curses. Two bosses with the same
        # curse stack (Discord 2026-11-24: two Brittle Guards applied once), the shared ones count once. Non-stacking curses
        # (dedupe_curses) still apply once.
        from feedback_update import dedupe_curses

        level = self.players[0].get("challenge_level", 0)
        base = Counter(self.shared.get("persistent_curses", []) if level >= 6 else [])
        merged = list(base.elements()) + [
            c
            for seat in (0, 1)
            for c in (Counter(self.players[seat]["curses"]) - base).elements()
        ]
        combined = deepcopy(self.players[0])
        combined["curses"] = dedupe_curses(merged, level)

        self.shared["curses"] = combined["curses"]

        if combined.get("challenge_level", 0) >= 6:
            self.shared["persistent_curses"] = combined["curses"][:]

        self.shared["opponent_relic"] = combined.get("opponent_relic")
        self.shared["mirrored_relics"] = combined.get("mirrored_relics", [])
        self.sync()

        from challenge_levels import curse_opening_hand

        draw = curse_opening_hand(combined, max(c["draw"] for c in configurations))
        self.duel = {
            "teams": [[c["teams"][t] for c in configurations] for t in (0, 1)],
            "lp": min(c["lp"] for c in configurations),
            "enemyLP": max(c["enemyLP"] for c in configurations),
            "draw": draw,
            "enemyDraw": max(c["enemyDraw"] for c in configurations),
            "seed": self.rng.randrange(1, 2**31),
            "passives": passives.script(combined),
            "names": [
                [content.CHARACTERS[r[key]]["name"] for r in self.players]
                for key in ("character", "opponent")
            ],
            "responses": [],
        }

        self.phase = "duel"

    def choose_finale_mode(self, mode):

        pool = self.shared["artifacts"][:]

        self.finale.update(
            mode=mode,
            pool=pool,
            picks=[[], []],
            remaining=list(range(len(pool))),
            turn=0,
        )

        if mode == "draft" and pool:
            self.finale["status"] = "drafting"

        else:
            self.finale["picks"] = [pool[:], pool[:]] if mode == "all" else [[], []]

            self.prepare_finale()

    def next_loop(self):
        """Both players voted to loop: the same team run continues at duel 1 of the next loop (endless.next_loop's rules,
        without its champion requirement), with a fresh shop and opponents and the final duel offered again at the end.
        """
        self.shared.update(
            loop=self.shared.get("loop", 0) + 1, round=0, curses=[], cursed_offer=None
        )
        for seat, run in enumerate(self.players):
            run.update(
                round=0,
                encore_active=False,
                encore_won=False,
                profile_complete=False,
                stage="shop",
                boss_curse=None,
                curses=[],
                boss_cursed=[],
            )
            for key in ("encore_opponent", "variant_unlocked", "finished_at", "loss"):
                run.pop(key, None)
            run.setdefault("previous_loop_opponents", []).append(
                run.get("defeated_opponents", [])
            )
            run["defeated_opponents"] = []
        self.sync()
        host = self.players[0]
        with self.scope(0):
            game.restock(host, self.rng)
        for key in (
            "shop",
            "shop_rerolls",
            "relic_locks",
            "relic_skips",
            "relic_banishes",
        ):
            self.shared[key] = deepcopy(host.get(key))
        self.sync()
        self.routes()
        self.phase = "shop"
        self.shop_seat = 0
        self.shopping = self.new_shopping()
        self.ready = [False, False]
        self.duel = None
        self.finale = {"votes": [False, False], "status": "available", "winner": None}
        self.loop_votes = [False, False]

    def prepare_finale(self):

        decks = []
        runs = deepcopy(self.players)

        for run in runs:
            pairs = [(i, run["pool"][i]) for i in sorted(run["selected"])]

            main = [x for x in pairs if not game.is_extra(x[1])]
            extra = [x for x in pairs if game.is_extra(x[1])]

            if not main:
                raise ValueError("Both players need a main deck for the final duel.")

            self.rng.shuffle(main)

            decks.append(
                {"main": [cid for _, cid in main], "extra": [cid for _, cid in extra]}
            )

            run["duel_modifications"] = []

            for location, items in [("DECK", main), ("EXTRA", extra)]:
                for sequence, (i, cid) in enumerate(items):
                    if str(i) in run.get("card_mods", {}):
                        mod = run["card_mods"][str(i)]
                        a, d = mod[:2]
                        card = game.BY_ID[cid]

                        run["duel_modifications"].append(
                            dict(
                                location=location,
                                sequence=sequence,
                                atk=max(0, card["atk"] + a),
                                defense=max(0, card["defense"] + d),
                                race=(
                                    mod[2]
                                    if len(mod) > 2
                                    else int(card["data"]["race"])
                                ),
                                attribute=(
                                    mod[3]
                                    if len(mod) > 3
                                    else card["data"]["attribute"]
                                ),
                            )
                        )

        originals = deepcopy(decks)

        for seat, run in enumerate(runs):
            if content.CHARACTERS[run["character"]].get("copycat"):
                decks[seat] = deepcopy(originals[1 - seat])
                decks[seat]["main"].append(game.BY_NAME["Copycat"]["id"])
                self.rng.shuffle(decks[seat]["main"])
                run["duel_modifications"] = []

        scripts = []
        draws = []
        seen = []

        for seat, run in enumerate(runs):
            artifacts = self.finale.get(
                "picks", [self.shared["artifacts"][:], self.shared["artifacts"][:]]
            )[seat][:]

            # Copycat Mirror (relics_dec10_b) copies a random relic here too: the finale has no shop to ask in.
            others = [
                a
                for a in artifacts
                if a not in ("magic_mirror", "blank_relic", "copycat_mirror")
            ]

            mirror = (
                self.rng.choice(others)
                if ("magic_mirror" in artifacts or "copycat_mirror" in artifacts)
                and others
                else None
            )

            info = [content.ART_INFO[a] for a in artifacts if a != "magic_mirror"] + (
                [content.ART_INFO[mirror]] if mirror else []
            )

            opening = (
                1
                if any(a["effect"] == "rulebook" for a in info)
                else 5
                + sum(a["amount"] for a in info if a["effect"] == "opening")
                + 2 * info.count(content.ART_INFO.get("destiny_draw"))
            )

            draws.append(
                ar.opening({"artifacts": artifacts, "mirror_copy": mirror}, opening)
            )
            seen.append(
                (artifacts, mirror, any(a["effect"] == "rulebook" for a in info))
            )

            run.update(
                artifacts=artifacts,
                curses=[],
                loop=0,
                first_player=0,
                mirror_copy=mirror,
                challenge_level=0,
            )

            scripts.append(passives.multiplayer_script(run, seat))

        # Broke Man's Rulebook: both players open with 1 card, whichever human owns it (2026-11-22, as in the campaign).
        if any(r for _, _, r in seen):
            draws = [
                ar.opening({"artifacts": a, "mirror_copy": m}, 1) for a, m, _ in seen
            ]
        self.duel = {
            "mode": "pvp",
            "teams": [[decks[0]], [decks[1]]],
            "lp": 8000,
            "enemyLP": 8000,
            "draw": draws[0],
            "enemyDraw": draws[1],
            "seed": self.rng.randrange(1, 2**31),
            "passives": "\n".join(scripts),
            "names": [[content.CHARACTERS[r["character"]]["name"]] for r in runs],
            "responses": [],
        }

        self.finale["status"] = "playing"
        self.phase = "duel"
        self.ready = [False, False]

    def admin(self, action):
        """Room tool (tools/room-admin) on the host: team coins, LP, relics and curses, or cards for one seat's pool.
        Host engine only; a remote player can never send this."""
        kind = (action or {}).get("kind")
        shared = self.shared
        if kind == "coins":
            shared["gold"] = max(0, int(shared["gold"]) + int(action["amount"]))
        elif kind == "run-lp":
            shared["lp"] = max(1, int(shared["lp"]) + int(action["amount"]))
        elif kind in ("relic-add", "relic-remove"):
            key = action.get("key")
            if key not in content.ART_INFO:
                raise ValueError("Unknown relic.")
            if kind == "relic-add":
                if key in shared["artifacts"]:
                    raise ValueError("The team already has this relic.")
                shared["artifacts"].append(key)
                import relic_fusions

                relic_fusions.fuse(shared)
            else:
                if key not in shared["artifacts"]:
                    raise ValueError("The team does not have this relic.")
                shared["artifacts"].remove(key)
        elif kind in ("curse-add", "curse-remove"):
            key = action.get("key")
            if key not in content.CURSES:
                raise ValueError("Unknown curse.")
            if kind == "curse-add":
                shared["curses"].append(key)
            else:
                if key not in shared["curses"]:
                    raise ValueError("The team does not have this curse.")
                shared["curses"].remove(key)
            # Duel preparation rebuilds the team's curses from both runs, so both runs carry the change.
            for run in self.players:
                run["curses"] = list(shared["curses"])
        elif kind == "pool":
            seat, cid, count = (
                action.get("side"),
                action.get("code"),
                action.get("count", 1),
            )
            if seat not in (0, 1):
                raise ValueError("Seat must be 0 or 1.")
            if cid not in game.BY_ID:
                raise ValueError("Unknown card.")
            if type(count) != int or not 1 <= count <= 3:
                raise ValueError("Copies must be 1-3.")
            self.players[seat]["pool"].extend([cid] * count)
        else:
            raise ValueError("Unknown room tool action.")
        self.sync()
        self.revision += 1
        return dict(
            coins=shared["gold"],
            lp=shared["lp"],
            relics=shared["artifacts"][:],
            curses=shared["curses"][:],
        )

    def finish(self, winner, lp, events, reason=0):
        """Host engine only. Never exposed as an action a remote player may submit."""

        if self.phase != "duel":
            raise ValueError("No active tag duel.")

        if self.duel and self.duel.get("mode") == "pvp":
            self.finale.update(
                status="finished", winner=winner if winner in (0, 1) else None
            )

            self.phase = "complete"
            self.duel = None
            self.ready = [False, False]
            self.revision += 1
            return

        # Snapshot both chosen rewards before either completion advances its routes.

        rewards = [
            shop_rewards.normalize_reward(
                r.get("route_rewards", {}).get(
                    str(r["opponent"]), shop_rewards.reward_for(r["opponent"])
                )
            )
            for r in self.players
        ]

        pack_character = self.players[self.shared["round"] % 2]["character"]

        # Both character packs in every Tag shop (ATM on Discord, user 2026-11-21): this round's player first, then the teammate's.
        team_packs = [
            pack_character,
            self.players[(self.shared["round"] + 1) % 2]["character"],
        ]
        for run in self.players:
            run["tag_shop_rewards"] = deepcopy(rewards)
            run["shop_pack_character"] = pack_character
            run["shop_pack_characters"] = list(team_packs)

        burden_allowed = all(
            ar.eligible(
                dict(r, round=r["round"] + 1, blocked_cursed=[]),
                "cursed_collectors_burden",
            )
            for r in self.players
        )

        for seat, run in enumerate(self.players):
            run["blocked_cursed"] = (
                [] if burden_allowed else ["cursed_collectors_burden"]
            )

            result = {
                "protocol": 1,
                "id": run["duel"]["id"],
                "winner": winner,
                "lp": lp,
                "events": events,
                "reason": reason,
                "phoenix_signal": False,
            }

            with self.scope(seat):
                game.finish_duel(run, result, self.rng)

        host = self.players[0]

        # One team reward and healing, not a duplicate payout per connected player.

        for key in (
            "gold",
            "lp",
            "artifacts",
            "shop",
            "round",
            "curses",
            "cursed_offer",
            "cursed_artifacts",
            "shop_rerolls",
            "relic_locks",
            "relic_skips",
            "relic_banishes",
        ):
            self.shared[key] = deepcopy(host.get(key))

        defeated = sorted(
            set(x for r in self.players for x in r.get("defeated_opponents", []))
        )

        for run in self.players:
            run["defeated_opponents"] = defeated[:]
            run["last_rewards"] = deepcopy(host["last_rewards"])
            run["last_reward_notes"] = deepcopy(host.get("last_reward_notes") or {})
            run["last_gold"] = host["last_gold"]

        self.sync()
        self.phase = host["stage"]
        self.shop_seat = 0
        self.shopping = self.new_shopping()
        self.ready = [False, False]
        self.duel = None
        self.revision += 1

        # finish_duel saved each player's history row before the team's coins, LP and relics came from the host.

        if self.phase in ("complete", "gameover"):
            for seat, run in enumerate(self.players):
                with self.scope(seat):
                    storage.archive_run(run)
