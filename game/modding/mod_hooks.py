"""Mod hooks (docs/modding/DESIGN.md, 2026-12-01).

The game's mod loader (android/web/src/mods/mod-loader.js) writes /game/mods/enabled.json and, for mods the player trusted, each
mod's Python files to /game/mods/<package>/. The campaign calls run(point, ...) at fixed points; a mod's hooks.py may
define on_<point>(**context) for any of them. With no mods (or in build tools) every call does nothing.

Points so far:
  content_loaded(content)   content.py finished building characters, packs and relics (the content module)
  cards_installed(game)     the card pool is built (game.CARDS, game.BY_ID, game.BY_NAME)
"""

import importlib
import json
import re
import sys
import traceback
import game_path

ROOT = game_path.ROOT
_enabled = None
_modules = None
problems = []


def enabled():
    global _enabled
    if _enabled is None:
        path = ROOT / "mods/enabled.json"
        _enabled = json.loads(path.read_text(encoding="utf8")) if path.exists() else []
    return _enabled


def _hook_modules():
    global _modules
    if _modules is None:
        _modules = []
        for mod in enabled():
            if (
                not mod.get("trusted")
                or not (ROOT / "mods" / mod["package"] / "hooks.py").exists()
            ):
                continue
            try:
                _modules.append(
                    (mod, importlib.import_module("mods." + mod["package"] + ".hooks"))
                )
            except Exception:
                problems.append(
                    f"{mod['name']}: hooks.py failed to load.\n{traceback.format_exc(limit=3)}"
                )
    return _modules


def run(point, **context):
    """Calls on_<point>(**context) in every trusted mod, in load order. A failing hook is reported, not fatal."""
    if not enabled():
        return
    for mod, module in _hook_modules():
        fn = getattr(module, "on_" + point, None)
        if fn is None:
            continue
        try:
            fn(**context)
        except Exception:
            problems.append(
                f"{mod['name']}: on_{point} failed.\n{traceback.format_exc(limit=3)}"
            )


# ---- Commands (code/python/commands.py of a trusted mod; user, 2026-12-11) -------------------------------------------
# A mod with screens of its own (a new game mode, like nguyendu's TCG Expansion modes) needs Python of its own and a save
# of its own. The page sends command('mod:<mod id>:<name>', value); this calls dispatch(name, value, save) in the mod's
# commands.py. save.read(default) and save.write(data) keep one JSON file, saves/mod-<mod id>.json, beside the game's
# save files (so it goes wherever the mods' save goes: the normal save, or the mods' own save). Nothing else of the
# game's save is handed over. A failing command is reported and answered with {"error": ...}; the game carries on.
MOD_SAVE_LIMIT = 2_000_000
_command_modules = {}


class ModSave:
    def __init__(self, mod_id):
        import storage

        self._storage = storage
        self.path = storage.ROOT / f"mod-{mod_id}.json"
        self.written = False

    def read(self, default=None):
        value = self._storage.read(self.path, None) if self.path.exists() else None
        return default if value is None else value

    def write(self, data):
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if len(text) > MOD_SAVE_LIMIT:
            raise ValueError(
                f"a mod save holds at most {MOD_SAVE_LIMIT // 1_000_000} MB"
            )
        self._storage.write(self.path, json.loads(text))
        self.written = True


def command(action, value):
    """'<mod id>:<name>' -> {'result': what dispatch returned, 'saved': whether the mod save was written}."""
    mod_id, _, name = str(action).partition(":")
    mod = next((m for m in enabled() if m.get("id") == mod_id), None)
    if not mod or not mod.get("trusted"):
        return {"result": {"error": f'no trusted mod "{mod_id}" is on'}, "saved": False}
    module = _command_modules.get(mod_id)
    if module is None:
        if not (ROOT / "mods" / mod["package"] / "commands.py").exists():
            return {
                "result": {"error": f"{mod['name']} has no code/python/commands.py"},
                "saved": False,
            }
        try:
            module = _command_modules[mod_id] = importlib.import_module(
                "mods." + mod["package"] + ".commands"
            )
        except Exception:
            problems.append(
                f"{mod['name']}: commands.py failed to load.\n{traceback.format_exc(limit=3)}"
            )
            return {
                "result": {"error": f"{mod['name']}: commands.py failed to load"},
                "saved": False,
            }
    save = ModSave(mod_id)
    try:
        result = module.dispatch(name, value, save)
        json.dumps(result)
    except Exception as error:
        problems.append(
            f"{mod['name']}: the command {name} failed.\n{traceback.format_exc(limit=3)}"
        )
        result = {"error": f"{mod['name']}: {name} failed ({error})"}
    return {"result": result, "saved": save.written}


# ---- Characters (characters.json in a mod) --------------------------------------------------------------------------
# mod-merge.js writes mods/characters.json: [{"mod": name, "data": {add, change, loadouts, roster}}] in load order. New
# characters come after every character and opponent of the game (ids follow CHARACTERS, as content.py requires), so
# mods name them by "key". Loadouts 3 and 4 go in c['extra_loadouts'] (character_variants.py).
ALWAYS_UNLOCKED = set()
CHARACTER_KEYS = {}
roster_order = None
SPECIAL_RELICS = ("random", "random_archetype", "random_pack_archetype", "none")
NOT_STORED = ("key", "unlock", "playable", "loadouts", "hide_loadouts")
LOADOUT_FIELDS = (
    "name",
    "cards",
    "starter_core",
    "starting_relic",
    "more_starting_relics",
    "supporting_packs",
    "starting_packs",
    "background_card",
)


def _character_ref(content, ref):
    """A character named by its id ("2", 2) or by the key a mod gave it."""
    ref = str(ref)
    if ref in CHARACTER_KEYS:
        return CHARACTER_KEYS[ref]
    if ref.isdigit() and int(ref) < len(content.CHARACTERS):
        return int(ref)
    raise ValueError(f'there is no character "{ref}"')


# The eight duel backdrops (android/web/src/cosmetics/opponent-backgrounds.js); any other value is a picture of the mod.
DUEL_SCENES = (
    "duel",
    "duel-summoning",
    "duel-glyphs",
    "duel-embers",
    "duel-stars",
    "duel-aurora",
    "duel-ripples",
    "duel-rays",
)
_DUEL_PICTURE = re.compile(r'^[^"\'\\()<>:\n\r]+\.(png|jpe?g|webp|gif|avif)$', re.I)


def _duel_background(value, where):
    value = str(value or "")
    if value in DUEL_SCENES:
        return value
    path = value[7:] if value.startswith("assets/") else value
    if _DUEL_PICTURE.match(path) and ".." not in path.split("/"):
        return path
    raise ValueError(
        f"{where}'s duel background \"{value}\" is neither one of the game's ({', '.join(DUEL_SCENES)}) "
        f"nor a picture of the mod (.png, .jpg, .webp)"
    )


def _check_packs(content, packs, where):
    missing = [p for p in packs if p not in content.PACK_BY_ID]
    if missing:
        raise ValueError(f"{where} names packs that do not exist: {', '.join(missing)}")


def _own_pack(packs, pack):
    """Starting packs may say "character" for the duelist's own character pack (the Mod Maker writes it, 2026-12-09), so
    a list stays right when the character pack changes."""
    return [pack if p == "character" else p for p in packs]


def _check_relic(content, relic, where):
    """Whether the relic exists. A missing one (mostly from a mod that is off) is a Mods-window problem, not a reason to
    leave the duelist out: a duelist left out moved every later mod duelist to another number, and saves keep duelists
    by number (Discord, Dec 12: a needed mod was off, every duelist of the Era mods "starts with the relic rder_gx_09,
    which does not exist", and progress showed on other duelists)."""
    if relic in SPECIAL_RELICS or relic in content.ART_INFO:
        return True
    problems.append(
        f'{where} starts with the relic "{relic}", which does not exist (is the mod that adds it on?)'
    )
    return False


def _starting_relics(content, row, where):
    """More than one starting relic (Dennis on Discord, Dec 11; user: "fair point will do"): "more_starting_relics" is a
    list of relics the run also starts with, and "starting_relic" may be a list too (its first is the starting relic).
    campaign_expansion.start gives them; random ones roll like the starting relic."""
    if isinstance(row.get("starting_relic"), list):
        relics = [str(r) for r in row["starting_relic"]]
        row["starting_relic"] = relics[0] if relics else "none"
        row["more_starting_relics"] = relics[1:] + list(
            row.get("more_starting_relics") or []
        )
    if "more_starting_relics" in row:
        if not isinstance(row["more_starting_relics"], list):
            raise ValueError(
                f'{where}: "more_starting_relics" must be a list of relics'
            )
        row["more_starting_relics"] = [
            str(r) for r in row["more_starting_relics"] if r and r != "none"
        ]
        row["more_starting_relics"] = [
            r for r in row["more_starting_relics"] if _check_relic(content, r, where)
        ]
    # A missing starting relic: a random one instead.
    if "starting_relic" in row and not _check_relic(
        content, row["starting_relic"], where
    ):
        row["starting_relic"] = "random"


def _add_character(content, raw):
    key = str(raw.get("key") or "")
    if not key or key in CHARACTER_KEYS:
        raise ValueError(
            f'a new character needs a "key" no other character uses (got "{key}")'
        )
    for field in ("name", "sprite"):
        if not raw.get(field):
            raise ValueError(f'the character "{key}" needs a "{field}"')
    # No character pack (Discord, Dec 11: "an alternate Grandpa" left it blank and the game looked for a pack named
    # "character"): the first pack its starting packs name is its character pack. Starting packs that only say "the
    # duelist's character pack" need one picked.
    pack = raw.get("pack") or next(
        (p for p in raw.get("starting_packs") or [] if p and p != "character"), None
    )
    if not pack:
        raise ValueError(
            f"{raw.get('name') or key} needs a Character pack: its starting packs open \"the duelist's "
            f'character pack". Pick one in the Mod Maker (Duelists, Character pack)'
        )
    raw = dict(raw, pack=pack)
    c = dict(
        name=raw["name"],
        pack=pack,
        sprite=raw["sprite"],
        race="",
        attribute="",
        cards=[],
        type=2,
        bonus="",
        color="#bcdff6",
        starting_packs=[pack] * 4,
        starting_relic="random",
        theme="",
        loadout_name="Standard",
    )
    c.update({k: v for k, v in raw.items() if k not in NOT_STORED})
    c.setdefault("background", "character-select-background.png")
    c["mod_key"] = key
    c["starting_packs"] = _own_pack(c["starting_packs"], pack)
    _check_packs(content, [c["pack"], *c["starting_packs"]], c["name"])
    _starting_relics(content, c, c["name"])
    content.normalize_pack_references(c)
    cid = len(content.CHARACTERS)
    content.CHARACTERS.append(c)
    CHARACTER_KEYS[key] = cid
    if raw.get("playable", True):
        content.PLAYABLE_IDS.append(cid)
    # As an opponent (step 5): one deck per tier, by name (data/decks/index.json) or .ydk file name.
    opponent = raw.get("opponent")
    if opponent:
        decks = list(opponent.get("decks") or [])
        if len(decks) != 3:
            raise ValueError(
                f"{c['name']} as an opponent needs 3 decks (tiers 1, 2 and 3)"
            )
        index = json.loads((ROOT / "data/decks/index.json").read_text(encoding="utf8"))
        missing = [
            d
            for d in decks
            if not (ROOT / "data/decks" / (index.get(d, d) + ".ydk")).exists()
        ]
        if missing:
            raise ValueError(
                f"{c['name']} names decks that do not exist: {', '.join(missing)}"
            )
        rows = [
            dict(character=cid, name=c["name"], tier=t + 1, deck=d)
            for t, d in enumerate(decks)
        ]
        content.FIXED_OPPONENTS[str(cid)] = rows
        content.GAME_DECKS[cid] = rows
    unlock = raw.get("unlock")
    if unlock:
        # {"metric", "target"} or {"achievement": id} (mod_unlocks.py: the duelist unlocks with that achievement).
        import mod_unlocks

        content.PROGRESSION["unlocks"][str(cid)] = mod_unlocks.character_rule(unlock)
        if unlock.get("achievement"):
            mod_unlocks.register("duelist", cid, c["name"], unlock)
    else:
        content.PROGRESSION["unlocks"][str(cid)] = dict(
            metric="runs", target=0, description="Available from the beginning"
        )
        ALWAYS_UNLOCKED.add(cid)
    if raw.get("loadouts"):
        _add_loadouts(content, cid, raw["loadouts"])
    return cid


def _add_loadouts(content, cid, rows):
    import character_variants

    c = content.CHARACTERS[cid]
    extra = c.setdefault("extra_loadouts", [])
    room = character_variants.MAX_LOADOUTS - 2 - len(extra)
    if len(rows) > room:
        raise ValueError(
            f"{c['name']} can have {character_variants.MAX_LOADOUTS} loadouts at most"
        )
    for raw in rows:
        if not raw.get("name"):
            raise ValueError(f'a loadout of {c["name"]} needs a "name"')
        row = dict(raw)
        row.setdefault(
            "starting_packs", [c["pack"]] * 2 + list(row.get("supporting_packs", []))
        )
        row["starting_packs"] = _own_pack(row["starting_packs"], c["pack"])
        if len(row["starting_packs"]) < 4:
            row["starting_packs"] = (row["starting_packs"] + [c["pack"]] * 4)[:4]
        _check_packs(
            content, row["starting_packs"], f"{c['name']}'s loadout {row['name']}"
        )
        _starting_relics(content, row, f"{c['name']}'s loadout {row['name']}")
        content.normalize_pack_references(row)
        extra.append(row)


_card_names = None


def _check_cards(names, where):
    """Signature cards are card names; the card pool is not built yet, so they are checked against the card database."""
    global _card_names
    if _card_names is None:
        try:
            _card_names = {
                c["name"]
                for name in ("era-cards", "custom-cards")
                for c in json.loads(
                    (ROOT / f"data/{name}.json").read_text(encoding="utf8")
                )
            }
        except (OSError, ValueError, KeyError, TypeError):
            _card_names = set()
    known = _card_names
    if not known:
        return
    missing = [n for n in names if n not in known]
    if missing:
        # Left out, and the rest of the change still applies (Spyroking on Discord, Dec 11: a mod could not be used
        # because of "unknown signature cards Speed Magician Girl"); a card renamed after it was picked is the usual cause.
        names[:] = [n for n in names if n in known]
        problems.append(
            f"{where}: unknown signature cards {', '.join(missing)} (left out: no card has that name; "
            "pick them again in the Mod Maker)"
        )


def _change_loadout(content, c, variant, row):
    """A game character's loadout changed by a mod ("change": {"<id>": {"loadouts": {"0" | "1" | "2" | "3": {...}}}}): its
    name, signature cards (names), starting relic and supporting packs (2) or all 4 starting packs.
    """
    unknown = [k for k in row if k not in LOADOUT_FIELDS]
    if unknown:
        raise ValueError(
            f"{c['name']}, loadout {variant + 1}: unknown fields {', '.join(unknown)}"
        )
    if variant == 0:
        target = c
        if "name" in row:
            row["loadout_name"] = row.pop("name")
    elif variant == 1:
        if not c.get("alternate"):
            raise ValueError(f"{c['name']} has no second loadout")
        target = c["alternate"]
    else:
        extra = c.get("extra_loadouts") or []
        if variant - 2 >= len(extra):
            raise ValueError(f"{c['name']} has no loadout {variant + 1}")
        target = extra[variant - 2]
    where = f"{c['name']}, loadout {variant + 1}"
    if "cards" in row:
        _check_cards(row["cards"], where)
    if "supporting_packs" in row and "starting_packs" not in row:
        row["starting_packs"] = [c["pack"]] * 2 + list(row["supporting_packs"])[:2]
    if "starting_packs" in row:
        row["starting_packs"] = _own_pack(row["starting_packs"], c["pack"])
        _check_packs(content, row["starting_packs"], where)
    _starting_relics(content, row, where)
    target.update(row)
    content.normalize_pack_references(target)


def _hide_loadouts(c, variants):
    """Loadouts a mod takes away (X0dia on Discord, Dec 10: "make it so that characters have only one loadout"): 1 is the
    alternate, 2 and 3 the extra loadouts; the main loadout (0) always stays. Variant numbers keep their meaning.
    """
    hide = {int(v) for v in variants}
    if 0 in hide:
        raise ValueError(f"{c['name']}: the main loadout cannot be hidden")
    if 1 in hide:
        c.pop("alternate", None)
    if c.get("extra_loadouts"):
        c["extra_loadouts"] = [
            row for i, row in enumerate(c["extra_loadouts"]) if i + 2 not in hide
        ]


def apply_characters(content):
    global roster_order
    path = ROOT / "mods/characters.json"
    if not path.exists():
        return
    for entry in json.loads(path.read_text(encoding="utf8")):
        mod, data = entry["mod"], entry["data"]

        def attempt(fn, *args):
            try:
                return fn(*args)
            except (ValueError, KeyError, TypeError) as error:
                problems.append(f"{mod}: {error}")

        for raw in data.get("add", []):
            attempt(_add_character, content, raw)
        for ref, change in (data.get("change") or {}).items():

            def change_character(ref=ref, change=change):
                cid = _character_ref(content, ref)
                c = content.CHARACTERS[cid]
                fields = {k: v for k, v in change.items() if k not in NOT_STORED}
                if "starting_packs" in fields:
                    fields["starting_packs"] = _own_pack(
                        fields["starting_packs"], fields.get("pack", c["pack"])
                    )
                if "starting_packs" in fields or "pack" in fields:
                    _check_packs(
                        content,
                        [
                            fields.get("pack", c["pack"]),
                            *fields.get("starting_packs", []),
                        ],
                        c["name"],
                    )
                _starting_relics(content, fields, c["name"])
                if "cards" in fields:
                    _check_cards(fields["cards"], c["name"])
                # A new character pack (user, 2026-12-09: "edit character packs of existing characters and loadouts")
                # takes the old one's places in every loadout's starting packs (2 of the 4 in the game's loadouts);
                # starting_packs given here or in "loadouts" below still win.
                old_pack, new_pack = c.get("pack"), fields.get("pack")
                if new_pack and new_pack != old_pack:
                    for row in [
                        c,
                        c.get("alternate") or {},
                        *(c.get("extra_loadouts") or []),
                    ]:
                        if row.get("starting_packs"):
                            row["starting_packs"] = [
                                new_pack if p == old_pack else p
                                for p in row["starting_packs"]
                            ]
                c.update(fields)
                for variant, row in (change.get("loadouts") or {}).items():
                    _change_loadout(content, c, int(variant), dict(row))
                if change.get("hide_loadouts"):
                    _hide_loadouts(c, change["hide_loadouts"])
                if change.get("unlock"):
                    import mod_unlocks

                    content.PROGRESSION["unlocks"][str(cid)] = (
                        mod_unlocks.character_rule(change["unlock"], mod)
                    )
                    if change["unlock"].get("achievement"):
                        mod_unlocks.register(
                            "duelist", cid, c["name"], change["unlock"], mod
                        )

            attempt(change_character)
        for ref, rows in (data.get("loadouts") or {}).items():
            attempt(
                lambda ref=ref, rows=rows: _add_loadouts(
                    content, _character_ref(content, ref), rows
                )
            )
        # Duel backgrounds of any opponent, the game's included (user, Dec 15): {"<id or key>": scene or picture}.
        for ref, value in (data.get("duel_backgrounds") or {}).items():

            def set_background(ref=ref, value=value):
                c = content.CHARACTERS[_character_ref(content, ref)]
                c["duel_background"] = _duel_background(value, c["name"])

            attempt(set_background)
        # This mod's new characters with their own (a bad one is reported and the game's backdrop is kept).
        for raw in data.get("add", []):
            cid = CHARACTER_KEYS.get(str(raw.get("key") or ""))
            if cid is not None and raw.get("duel_background"):

                def check_background(c=content.CHARACTERS[cid]):
                    try:
                        c["duel_background"] = _duel_background(
                            c.get("duel_background"), c["name"]
                        )
                    except ValueError:
                        c.pop("duel_background", None)
                        raise

                attempt(check_background)
        roster = data.get("roster") or {}
        if roster.get("one_loadout"):
            # Every duelist plays its main loadout only (the game's and the mods' added before this one).
            for c in content.CHARACTERS:
                attempt(_hide_loadouts, c, [1, 2, 3])
        for ref in roster.get("hide", []):

            def hide(ref=ref):
                cid = _character_ref(content, ref)
                if cid in (0, 1):
                    raise ValueError("the two starting characters cannot be hidden")
                if cid in content.PLAYABLE_IDS:
                    content.PLAYABLE_IDS.remove(cid)

            attempt(hide)
        if roster.get("order"):
            # Kept as ids now; the final order is made once every mod has added its characters (display_order).
            listed = attempt(
                lambda: [_character_ref(content, r) for r in roster["order"]]
            )
            if listed:
                roster_order = listed


def display_order(content):
    """The character screen's order: a mod's "roster.order" first (the last mod that sets one), then the rest."""
    if not roster_order:
        return content.PLAYABLE_IDS
    return [i for i in roster_order if i in content.PLAYABLE_IDS] + [
        i for i in content.PLAYABLE_IDS if i not in roster_order
    ]


def content_loaded(content):
    """Called at the end of content.py: characters from characters.json first, then mods' own hooks."""
    if not enabled():
        return
    try:
        apply_characters(content)
    except Exception:
        problems.append(
            "The characters of a mod could not be added.\n"
            + traceback.format_exc(limit=3)
        )
    # Mod duelists' progress follows them to this start's numbers (mod_saves.py).
    try:
        import mod_saves

        mod_saves.remap(content)
    except Exception:
        problems.append(
            "The progress of mod duelists could not be moved to their numbers.\n"
            + traceback.format_exc(limit=3)
        )
    try:
        curses_loaded(content)
    except Exception:
        problems.append(
            "The curses of a mod could not be added.\n" + traceback.format_exc(limit=3)
        )
    # Packs and loadouts locked behind achievements (mod_unlocks.py), and packs' own shop fields (mod_shop.py).
    try:
        import mod_shop
        import mod_unlocks

        mod_unlocks.content_loaded(content)
        mod_shop.packs_loaded(content)
    except Exception:
        problems.append(
            "The unlocks or packs of a mod could not be read.\n"
            + traceback.format_exc(limit=3)
        )
    # Challenge Level texts a mod rewrites (challenges.json); the screen gets them from ui_content_json.
    import challenge_levels

    # Levels after the game's last one are added in order; a gap gets a plain text (user 2026-12-07: levels past 6).
    texts = level_texts()
    for level in range(len(challenge_levels.DESCRIPTIONS), max(texts, default=0) + 1):
        challenge_levels.DESCRIPTIONS.append("No new modifiers")
    for level, text in texts.items():
        if 0 <= level < len(challenge_levels.DESCRIPTIONS):
            challenge_levels.DESCRIPTIONS[level] = text
    # Easy and Endless numbers from modes.json (mod_modes.py).
    try:
        import mod_modes

        mod_modes.content_loaded()
    except Exception:
        problems.append(
            "The modes of a mod could not be read.\n" + traceback.format_exc(limit=3)
        )
    run("content_loaded", content=content)


def profile_loaded(profile):
    """Characters a mod adds without an unlock rule are unlocked from the start (storage.profile)."""
    if ALWAYS_UNLOCKED:
        profile["unlocked"] = sorted(
            set(profile.get("unlocked", [0, 1])) | ALWAYS_UNLOCKED
        )
    # Things mods lock behind achievements (mod_unlocks.py): the screens read profile['mod_locks'].
    import mod_unlocks

    if mod_unlocks.LOCKS:
        profile["mod_locks"] = mod_unlocks.client_locks(profile)
    else:
        profile.pop("mod_locks", None)


# ---- Relics (relics.json) -------------------------------------------------------------------------------------------
# mods/relics.json: [{"mod", "data": {add, change, remove}, "lua": {key: text}}]. content.reload_tuning calls
# relics_reloaded at its end, so mod relics come after every game relic and survive each tuning reload. A mod relic uses
# an effect kind the game already has (atk, burn, standby, ...: passives.py, written as text by artifact_text.py) with
# its own amount and filter, or a Lua file (relics/<key>.lua, code) that runs in every duel while the player owns it.
RELIC_KEY = re.compile(r"^[a-z0-9_]{2,40}$")
MOD_RELICS = {}
CHANGED_RELICS = set()
# Changed game relics whose picture the mod sets; the others keep the game's (relic_ui).
ART_CHANGED = set()
REMOVED_RELICS = set()
RELIC_LUA = {}
MOD_RELIC_NO_ART = set()  # added relics that name no picture (relic_ui artAuto)
# Code a mod adds to a game relic ("change" with relics/<key>.lua or "blocks"): it runs beside the relic's own effect, or
# instead of it with "replace": true (the relic's effect kind becomes mod_lua).
EXTRA_RELIC_LUA = {}
# Relic blocks of new and changed relics: their moments outside duels (relic_moment) and their run-wide shop totals
# (relic_amount, {relic: {effect kind: amount}}).
RELIC_BLOCKS = {}
RELIC_PASSIVES = {}
# True when a Challenge Level's player blocks hold effects outside duels (shop blocks, after a duel...): _rule_files.
LEVEL_PASSIVES = False
# Shadow relics a mod adds (user 2026-12-07): keys start with "cursed_" like the game's own (the interface knows shadow
# relics by that prefix); cursed_relics.approved() offers them after bosses with the game's.
SHADOW_RELICS = set()
# Fused relics a mod adds: {key: (pieces, needed)}; relic_fusions fuses them like the game's own (install_fusions).
MOD_FUSIONS = {}
# A trusted mod's Python for a relic (relics/<key>.py): {key: namespace}. on_<moment>(run, info) at the moments outside
# duels (duel_won, shop_opened...: mod_relic_blocks.CAMPAIGN_WHENS) and amount(run, kind) for the run-wide totals.
RELIC_PY = {}
# Game relics whose own effect a mod replaced ("replace": true): approved_relics.has / copies no longer see them, so the
# game's shop and after-duel code for them stops too; the mod's code runs instead.
REPLACED_RELICS = set()
_relic_entries = None


def _relic_python(mod, key, source):
    """Runs a relic's Python (relics/<key>.py of a trusted mod) and keeps its functions."""
    namespace = {"__name__": f"mod_relic_{key}"}
    try:
        exec(compile(source, f"{mod}/relics/{key}.py", "exec"), namespace)
        RELIC_PY[key] = namespace
    except Exception:
        problems.append(
            f"{mod}: relics/{key}.py failed to load.\n{traceback.format_exc(limit=3)}"
        )


def install_fusions(content):
    """Mod fused relics into relic_fusions (their pieces fuse into them like the game's sets), after every relic exists."""
    if not MOD_FUSIONS:
        return
    import relic_fusions

    for key, (pieces, needed) in list(MOD_FUSIONS.items()):
        bad = [p for p in pieces if p not in content.ARTIFACTS or p == key]
        if bad or len(pieces) < 2:
            msg = (
                f'{MOD_RELICS.get(key, "A mod")}: the fused relic "{key}" needs 2 or more existing relics to fuse from'
                + (f" ({', '.join(bad)} do not exist)" if bad else "")
            )
            if msg not in problems:
                problems.append(msg)
            MOD_FUSIONS.pop(key)
            continue
        relic_fusions.RECIPES[key] = tuple(pieces)
        if needed and 2 <= int(needed) < len(pieces):
            relic_fusions.NEEDED[key] = int(needed)
        if key not in relic_fusions.ORDER:
            relic_fusions.ORDER.append(key)
    relic_fusions.KEYS = frozenset(relic_fusions.RECIPES)
    # A fused relic with no price of its own sells for its pieces' price, like the game's (relic_fusions.install).
    for key, (pieces, needed) in MOD_FUSIONS.items():
        name, price, text = content.ARTIFACTS[key]
        if price <= 0:
            costs = sorted(content.ARTIFACTS[p][1] for p in pieces)[
                : int(needed or len(pieces))
            ]
            content.ARTIFACTS[key] = (name, sum(costs), text)


def _relic_files():
    global _relic_entries
    if _relic_entries is None:
        path = ROOT / "mods/relics.json"
        _relic_entries = (
            json.loads(path.read_text(encoding="utf8"))
            if path.exists() and enabled()
            else []
        )
    return _relic_entries


def relics_reloaded(content):
    """Adds and changes mod relics (called at the end of content.reload_tuning, after the game's own relics)."""
    entries = _relic_files()
    if not entries:
        return
    from artifact_text import description

    effects = {
        v["effect"] for k, v in content.ART_INFO.items() if k not in MOD_RELICS
    } | {""}
    import approved_relics

    for entry in entries:
        mod, data, lua, python = (
            entry["mod"],
            entry.get("data") or {},
            entry.get("lua") or {},
            entry.get("python") or {},
        )
        for raw in data.get("add", []):
            try:
                key = str(raw.get("key", ""))
                if not RELIC_KEY.match(key):
                    raise ValueError(
                        f'a relic needs a "key" of 2-40 lowercase letters, digits or "_" (got "{key}")'
                    )
                if key in content.ARTIFACTS and key not in MOD_RELICS:
                    raise ValueError(
                        f'the relic "{key}" already exists; change it with "change" instead of "add"'
                    )
                if raw.get("shadow") and not key.startswith("cursed_"):
                    raise ValueError(
                        f'a shadow relic\'s key starts with "cursed_" (got "{key}")'
                    )
                pieces = raw.get("fused_from")
                if pieces is not None and (
                    not isinstance(pieces, list)
                    or not all(isinstance(p, str) for p in pieces)
                ):
                    raise ValueError(f'"fused_from" of "{key}" is a list of relic keys')
                if pieces and key.startswith("cursed_"):
                    raise ValueError(
                        f'"{key}" cannot be both a shadow relic and a fused relic'
                    )
                # Effects made of relic blocks (mod_relic_blocks.py): the game writes their Lua, so no code is needed.
                blocks = raw.get("blocks")
                effect = (
                    "mod_lua" if key in lua or blocks else str(raw.get("effect", ""))
                )
                if effect not in effects and effect != "mod_lua":
                    raise ValueError(
                        f'the relic "{key}" uses the effect "{effect}", which does not exist'
                    )
                if blocks:
                    import mod_relic_blocks

                    RELIC_LUA[key] = mod_relic_blocks.lua(blocks)
                    _keep_blocks(key, blocks)
                    raw = dict(
                        raw,
                        description=raw.get("description")
                        or mod_relic_blocks.text(blocks),
                    )
                elif effect == "mod_lua":
                    RELIC_LUA[key] = lua[key]
                if key in python:
                    _relic_python(mod, key, python[key])
                # Fused relics with no price take their pieces' (install_fusions); others default to 80.
                price = int(raw.get("price", 0 if pieces else 80))
                if not raw.get("art"):
                    MOD_RELIC_NO_ART.add(key)
                else:
                    MOD_RELIC_NO_ART.discard(key)
                # No picture: Time Wizard's art as the placeholder (user, Dec 14), unless the mod has assets/relics/<key>.png.
                info = dict(
                    art=raw.get("art") or "Time Wizard",
                    effect=effect,
                    amount=raw.get("amount", 0),
                    tag=str(raw.get("tag", "other")),
                    filter=str(raw.get("filter", "")),
                )
                content.artifact(
                    key, str(raw.get("name") or key), max(0, price), "", **info
                )
                content.ART_INFO[key]["parameters"] = dict(raw.get("parameters") or {})
                text = raw.get("description") or description(
                    key, content.ART_INFO[key], ""
                )
                if not text:
                    raise ValueError(
                        f'the relic "{key}" needs a "description" (its effect has no text of its own)'
                    )
                content.ARTIFACTS[key] = (
                    content.ARTIFACTS[key][0],
                    content.ARTIFACTS[key][1],
                    text,
                )
                MOD_RELICS[key] = mod
                if key.startswith("cursed_"):
                    SHADOW_RELICS.add(key)
                if pieces:
                    MOD_FUSIONS[key] = (list(dict.fromkeys(pieces)), raw.get("needed"))
            except (ValueError, TypeError) as error:
                if f"{mod}: {error}" not in problems:
                    problems.append(f"{mod}: {error}")
        # A game relic with only code (relics/<key>.lua or .py, nothing else changed) is a change too.
        added = {str(r.get("key", "")) for r in data.get("add", [])}
        changes = dict(data.get("change") or {})
        for key in [*lua, *python]:
            if (
                key not in changes
                and key not in added
                and key in content.ARTIFACTS
                and key not in MOD_RELICS
            ):
                changes[key] = {}
        for key, change in changes.items():
            if key not in content.ARTIFACTS:
                msg = f'{mod}: there is no relic "{key}" to change'
                if msg not in problems:
                    problems.append(msg)
                continue
            name, price, text = content.ARTIFACTS[key]
            info = content.ART_INFO[key]
            for field in ("art", "amount", "tag", "filter"):
                if field in change:
                    info[field] = change[field]
            if change.get("art"):
                ART_CHANGED.add(key)
            if "parameters" in change:
                info["parameters"] = {
                    **info.get("parameters", {}),
                    **change["parameters"],
                }
            if "effect" in change and change["effect"] in effects:
                info["effect"] = change["effect"]
            code = lua.get(key, "")
            if change.get("blocks"):
                import mod_relic_blocks

                try:
                    mod_relic_blocks.check(change["blocks"])
                    code = (code + "\n" if code else "") + mod_relic_blocks.lua(
                        change["blocks"]
                    )
                    _keep_blocks(key, change["blocks"])
                except ValueError as error:
                    problems.append(f"{mod}: {key}: {error}")
            if key in python:
                _relic_python(mod, key, python[key])
            # "replace": the mod's code (Lua, blocks or Python) instead of the game's effect, in duels and outside them.
            if change.get("replace") and (code or key in RELIC_PY):
                info["effect"] = "mod_lua"
                RELIC_LUA[key] = code
                REPLACED_RELICS.add(key)
                approved_relics.REPLACED.add(key)
            elif code:
                EXTRA_RELIC_LUA[key] = code
            if "description" in change:
                text = change["description"]
            elif any(f in change for f in ("amount", "filter", "effect")):
                text = description(key, info, text)
            content.ARTIFACTS[key] = (
                change.get("name", name),
                int(change.get("price", price)),
                text,
            )
            CHANGED_RELICS.add(key)
        REMOVED_RELICS.update(str(k) for k in data.get("remove", []))
    install_fusions(content)
    # Shop fields: rarity, never_for, unlock and levels (mod_shop.py).
    import mod_shop

    mod_shop.relics_loaded(content, entries)


def relic_lua(key):
    return RELIC_LUA.get(key, "")


def relic_block(owner, code):
    """A mod relic's Lua (its own, or code a mod adds to a game relic) inside its own do ... end, with `Relic` for that
    relic (Discord, Dec 12: a Lua relic "just happens", no trigger animation; its writer hard-coded another relic's hint):
      Relic.Flash()  its icon in the relic bar flashes, as a game relic's does when it acts (the first time, a relic whose
                     text says "once per duel" also shows its picture and is marked used)
      Relic.Show()   its picture appears over the field for half a second, as when a game relic asks something
      Relic.key      its key
      Relic.Forecast(function(c, how) return atk, def end)  what the relic will give c once it is Summoned (a boost its
                     code gives at Summon time), so a card in the hand shows it in its "On the field" stats
    The relic hints (passives.feedback) carry the relic's place in content.ART_INFO, which a mod relic's writer cannot
    know. Its Draw, Recover, Damage, SendtoHand... still flash it by themselves (passives.feedback).
    """
    if not code or not code.strip():
        return ""
    import content

    i = list(content.ART_INFO).index(owner)
    return (
        f'{STAT_TAGS}do local Effect=ShadowRelicEffect("{owner}") '
        f'local Relic={{key="{owner}",Flash=function() Duel.Hint(HINT_MESSAGE,0,{1800000000 + i}) end,'
        f'Show=function() Duel.Hint(HINT_MESSAGE,0,{1850000000 + i}) end,Forecast=ShadowForecast("{owner}")}}\n{code}\nend'
    )


# Stat sources of mod relics and curses (a modder's request, 2026-12-14: Atium, "Crew Member monsters gain 400 ATK", a
# Lua field effect, changed the stats but the monster's inspection window did not credit it). Every effect a mod relic's
# or curse's Lua (or blocks) creates is tagged with its key: the block's own `Effect` is this tagging copy, and Clone keeps
# the tag. When the player inspects a monster, engine.js relicStats asks the core which tagged EFFECT_UPDATE_ATTACK /
# EFFECT_UPDATE_DEFENSE effects apply to it (Card.IsHasEffect: target range, target function, condition, immunity) and
# what each value is, so the window shows the relic's icon and its exact amount with no code from the mod. Nothing runs
# per frame or in a duel without mod Lua; the tags are a weak table, so a reset effect is forgotten. One line, so script
# error line numbers in the relic's code stay as they were.
STAT_TAGS = (
    'if not ShadowRelicFx then ShadowRelicFx=setmetatable({},{__mode="k"}) local E,clone=Effect,Effect.Clone '
    "function ShadowRelicEffect(key) local function tag(e) if e then ShadowRelicFx[e]=key end return e end "
    "return setmetatable({GlobalEffect=function(...) return tag(E.GlobalEffect(...)) end,"
    "CreateEffect=function(...) return tag(E.CreateEffect(...)) end},{__index=E}) end "
    "E.Clone=function(e,...) local n=clone(e,...) if n and ShadowRelicFx[e] then ShadowRelicFx[n]=ShadowRelicFx[e] end "
    "return n end "
    # Relic.Forecast(f): f(c, how) -> ATK, DEF the relic will give c once it is Summoned ("how": normal, tribute,
    # special, fusion, ritual or flip), for the "On the field" stats of a card not on the field yet (engine.js
    # relicForecast). For boosts the relic's code gives at Summon time, which the core cannot be asked about.
    'ShadowRelicForecasts={} function ShadowForecast(key) return function(f) if type(f)=="function" then '
    "ShadowRelicForecasts[#ShadowRelicForecasts+1]={key=key,f=f} end end end end "
)


# ---- Curses (curses.json in a mod, user 2026-12-07) -----------------------------------------------------------------
# mod-merge.js writes mods/curses.json: [{"mod", "data": {"add": [{key, name, description, blocks}], "change": {key:
# {name, description, blocks}}, "remove": [keys]}, "lua": {key: code from curses/<key>.lua of a trusted mod}}].
# New curses join content.CURSES, so bosses and Challenge Level 6 draw them like the game's; their Lua (from the same
# blocks as relics, for the player as owner 0) runs in the duels they curse (passives.script). Changed game curses keep
# their effect; the mod's blocks or Lua run beside it.
CURSE_LUA = {}
MOD_CURSES = {}
# A curse's icon (user 2026-12-07): a picture in the mod's assets/curses/ ("storm.png") or the name of one of the game's
# curse icons ("reduce-life-points": assets/icons/yugipedia/genres-<name>.png). experience-ui.curseIconFile shows it.
CURSE_ICONS = {}
CURSE_ICON = re.compile(r"^[A-Za-z0-9_-]{1,60}(\.(png|jpe?g|webp|svg))?$")


def _curse_icon(key, icon):
    if icon in (None, ""):
        return
    if not isinstance(icon, str) or not CURSE_ICON.match(icon):
        raise ValueError(
            f'the curse "{key}": "icon" is a picture in assets/curses/ ("storm.png") or a game icon name'
        )
    CURSE_ICONS[key] = icon


REMOVED_CURSES = set()
CURSE_KEY = RELIC_KEY


def _curse_lua(key, blocks, code=""):
    import mod_relic_blocks

    if blocks:
        mod_relic_blocks.check(blocks)
        whens = {e["when"]["k"] for e in mod_relic_blocks.normalize(blocks)}
        acts = {b["k"] for e in blocks for b in e.get("do", [])}
        if whens & mod_relic_blocks.CAMPAIGN_WHENS or acts & set(
            mod_relic_blocks.PASSIVE_ACTIONS
        ):
            raise ValueError(
                "a curse lasts one duel: it takes no shop or after-duel blocks"
            )
        code = (code + "\n" if code else "") + mod_relic_blocks.lua(blocks, 0)
    return code


def curses_loaded(content):
    """New and changed curses from mods/curses.json (content_loaded)."""
    path = ROOT / "mods/curses.json"
    entries = json.loads(path.read_text(encoding="utf8")) if path.exists() else []
    import mod_relic_blocks

    for entry in entries:
        mod, data, lua = entry["mod"], entry.get("data") or {}, entry.get("lua") or {}
        for raw in data.get("add", []):
            try:
                key = str(raw.get("key", ""))
                if not CURSE_KEY.match(key):
                    raise ValueError(
                        f'a curse needs a "key" of 2-40 lowercase letters, digits or "_" (got "{key}")'
                    )
                if key in content.CURSES and key not in MOD_CURSES:
                    raise ValueError(
                        f'the curse "{key}" already exists; change it with "change" instead of "add"'
                    )
                blocks = raw.get("blocks")
                code = _curse_lua(key, blocks, lua.get(key, ""))
                if not code:
                    raise ValueError(
                        f'the curse "{key}" needs blocks, or curses/{key}.lua in a mod you trust'
                    )
                text = raw.get("description") or (
                    mod_relic_blocks.text(blocks) if blocks else ""
                )
                if not text:
                    raise ValueError(f'the curse "{key}" needs a "description"')
                _curse_icon(key, raw.get("icon"))
                content.CURSES[key] = (str(raw.get("name") or key), text)
                CURSE_LUA[key] = code
                MOD_CURSES[key] = mod
            except (ValueError, TypeError, KeyError) as error:
                if f"{mod}: {error}" not in problems:
                    problems.append(f"{mod}: {error}")
        # A game curse with only curses/<key>.lua is a change too.
        added = {str(r.get("key", "")) for r in data.get("add", [])}
        changes = dict(data.get("change") or {})
        for key in lua:
            if (
                key not in changes
                and key not in added
                and key in content.CURSES
                and key not in MOD_CURSES
            ):
                changes[key] = {}
        for key, change in changes.items():
            if key not in content.CURSES:
                problems.append(f'{mod}: there is no curse "{key}" to change')
                continue
            try:
                code = _curse_lua(key, change.get("blocks"), lua.get(key, ""))
            except (ValueError, TypeError, KeyError) as error:
                problems.append(f"{mod}: {key}: {error}")
                code = ""
            if code:
                CURSE_LUA[key] = (
                    CURSE_LUA[key] + "\n"
                    if key in CURSE_LUA and key in MOD_CURSES
                    else ""
                ) + code
            name, text = content.CURSES[key]
            content.CURSES[key] = (
                str(change.get("name") or name),
                str(change.get("description") or text),
            )
            try:
                _curse_icon(key, change.get("icon"))
            except ValueError as error:
                problems.append(f"{mod}: {error}")
        REMOVED_CURSES.update(
            str(k) for k in data.get("remove", []) if str(k) in content.CURSES
        )


def curse_lua(run):
    """Lua of the run's curses from mods (passives.script). Each in its own block whose effects carry "curse:<key>", so
    the inspection window credits the curse's ATK/DEF changes too (STAT_TAGS)."""
    return (
        [
            f'{STAT_TAGS}do local Effect=ShadowRelicEffect("curse:{c}") local Curse={{key="{c}",Forecast=ShadowForecast("curse:{c}")}}\n{CURSE_LUA[c]}\nend'
            for c in run.get("curses", [])
            if c in CURSE_LUA
        ]
        if CURSE_LUA
        else []
    )


def _keep_blocks(key, blocks):
    import mod_relic_blocks

    RELIC_BLOCKS[key] = blocks
    RELIC_PASSIVES[key] = mod_relic_blocks.passives(blocks)
    if not RELIC_PASSIVES[key]:
        del RELIC_PASSIVES[key]


def _owned(run):
    """The run's relics, the Mirror's copy included (once per copy, like campaign_expansion.amount)."""
    if run.get("challenge_level") == -1:
        return []
    return list(run.get("artifacts") or []) + (
        [run["mirror_copy"]] if run.get("mirror_copy") else []
    )


def _level_blocks(run):
    """The player's blocks (challenges.json "blocks") of the run's Challenge Level and the levels below it."""
    level = int(run.get("challenge_level") or 0)
    if not enabled():
        return []
    import mod_modes  # a mod mode's player blocks (modes.json) apply like a level's

    return [
        spec["effects"]
        for spec in _rule_files()["level_blocks"]
        if spec["owner"] == 0 and spec["level"] <= level
    ] + mod_modes.player_blocks(run)


def level_passives():
    """True when an enabled mod's Challenge Level gives the player shop blocks or lasting outside-duel effects."""
    if enabled():
        _rule_files()
    return LEVEL_PASSIVES


def relic_amount(run, kind):
    """campaign_expansion.amount: what the run's mod relics, and its Challenge Level's shop blocks, add to an effect total
    (discount, extra_artifact, gold...)."""
    total = (
        sum(RELIC_PASSIVES[a].get(kind, 0) for a in _owned(run) if a in RELIC_PASSIVES)
        if RELIC_PASSIVES
        else 0
    )
    for key in _owned(run) if RELIC_PY else ():
        fn = RELIC_PY.get(key, {}).get("amount")
        if fn:
            try:
                total += int(fn(run, kind) or 0)
            except Exception:
                _relic_py_failed(key, "amount")
    if level_passives():
        import mod_relic_blocks

        total += sum(
            mod_relic_blocks.passives(effects).get(kind, 0)
            for effects in _level_blocks(run)
        )
    return total


def _relic_py_failed(key, name):
    msg = f"{MOD_RELICS.get(key) or 'A mod'}: {name} of relics/{key}.py failed.\n{traceback.format_exc(limit=3)}"
    if msg not in problems:
        problems.append(msg)


def relic_moment(run, when, rng=None, only=None, item=None):
    """Coins and healing of mod relics' effects outside duels: after a duel, when the relic is got ("acquired", only for
    that relic), when a shop opens or is rerolled, when something is bought (item_bought, relic_bought...). A relic's
    Python (relics/<key>.py) gets on_<moment>(run, info) there too."""
    # Run rules at these moments (run.json "when": shop_opened, item_bought...; mod_events.moment, user 2026-12-09).
    if when in MOMENTS and enabled():
        import mod_events

        mod_events.moment(run, when, rng, item)
    if not RELIC_BLOCKS and not RELIC_PY and not level_passives():
        return
    import random

    import mod_relic_blocks

    rng = rng or random
    for key in [only] if only else _owned(run):
        if key in RELIC_BLOCKS:
            mod_relic_blocks.apply_campaign(RELIC_BLOCKS[key], when, run, rng)
        fn = RELIC_PY.get(key, {}).get("on_" + when)
        if fn:
            try:
                fn(run, dict(rng=rng, item=item, relic=key))
            except Exception:
                _relic_py_failed(key, "on_" + when)
    if level_passives() and when != "acquired":
        for effects in _level_blocks(run):
            mod_relic_blocks.apply_campaign(effects, when, run, rng)


def item_bought(run, item, rng=None):
    """campaign_expansion.buy: item_bought, then relic_bought / pack_bought / single_bought."""
    if RELIC_BLOCKS or RELIC_PY or level_passives() or enabled():
        relic_moment(run, "item_bought", rng, item=item)
        kind = {
            "artifact": "relic_bought",
            "pack": "pack_bought",
            "single": "single_bought",
        }.get(item.get("kind"))
        if kind:
            relic_moment(run, kind, rng, item=item)
        # A bought pack is opened at once (kind is 'pack_bought': this compared it with 'pack' and never fired; code
        # review, Dec 12). Like a reward pack (mod_events.apply_rewards), the packs its own rules give run their rules
        # one level deep, not on and on.
        if kind == "pack_bought":
            import mod_events

            mod_events._depth += 1
            try:
                relic_moment(run, "pack_opened", rng, item=item)
            finally:
                mod_events._depth -= 1


def relic_ui():
    """content.json's artifacts / artifactInfo entries for relics mods added or changed (art as a card id or file)."""
    import campaign as g
    import content

    out_a, out_i = {}, {}
    for key in list(MOD_RELICS) + sorted(CHANGED_RELICS - set(MOD_RELICS)):
        if key not in content.ARTIFACTS:
            continue
        info = dict(content.ART_INFO[key])
        # A changed game relic keeps the picture content.json gives it (most are drawn pictures, not the card named in
        # ART_INFO) unless the mod sets one (Dennis on Discord, Dec 11: after changing a relic's ATK value "the picture
        # dissapeared"); mod-loader.js merges the rest into the game's entry.
        if key not in MOD_RELICS and key not in ART_CHANGED:
            info.pop("art", None)
        else:
            art = info.get("art")
            # A picture written with its folder ("assets/relics/storm.png", "./relics/storm.png") is the same file
            # (user, Dec 12: added relics' pictures sometimes did not show).
            if isinstance(art, str):
                art = re.sub(
                    r"^(?:\./)?(?:assets/)?(?:relics/)?",
                    "",
                    art.strip().replace("\\", "/"),
                )
            if isinstance(art, str) and not re.search(
                r"\.(png|svg|jpe?g|webp|gif)$", art, re.I
            ):
                art = (
                    g.BY_NAME.get(art, g.BY_NAME["Time Wizard"])["id"]
                    if not art.isdigit()
                    else int(art)
                )
            info["art"] = art
        # mod: a relic a mod added (mobile.js shows its picture each time it acts). artAuto: it names no picture, so a
        # picture the mod has at assets/relics/<key>.png (any image type) is used (mod-loader.js modRelicArt).
        if key in MOD_RELICS:
            info["mod"] = True
            if key in MOD_RELIC_NO_ART:
                info["artAuto"] = True
        out_a[key], out_i[key] = list(content.ARTIFACTS[key]), info
    return out_a, out_i


# ---- Relic weights (weights.json) -----------------------------------------------------------------------------------
# {"categories": {"<id>": {"name", "relics": [keys], "multiplier"}},
#  "relics": {"<key>": number | {"weight": number, "deck": false}},
#  "rules": [{"relic" | "category" | "card_category" | "single", "character" (id or key), "loadout", "card" (+ "per_copy",
#             "max"), "multiplier"}]}   card_category / single rules weigh shop singles (card_factors).
# The deck weighting itself (card categories, relic themes, loadout relics, numbers) is mod_weights.py.
# The factor multiplies each relic's base weight at the end of archetype_relics.offer_weights. "deck": false drops the
# game's own boosts for that relic. A weight of 0 means (almost) never.
WEIGHT_FLOOR = 1e-6
_weights = None


def weight_rules():
    global _weights
    if _weights is None:
        _weights = dict(categories={}, relics={}, rules=[])
        path = ROOT / "mods/weights.json"
        for entry in (
            json.loads(path.read_text(encoding="utf8"))
            if path.exists() and enabled()
            else []
        ):
            data = entry["data"]
            for cid, cat in (data.get("categories") or {}).items():
                old = _weights["categories"].get(cid, dict(relics=[], multiplier=1))
                _weights["categories"][cid] = dict(
                    name=cat.get("name", cid),
                    relics=old["relics"] + list(cat.get("relics", [])),
                    multiplier=float(cat.get("multiplier", old["multiplier"])),
                )
            for key, spec in (data.get("relics") or {}).items():
                _weights["relics"][key] = (
                    spec if isinstance(spec, dict) else dict(weight=spec)
                )
            _weights["rules"].extend(
                dict(r, mod=entry["mod"]) for r in data.get("rules") or []
            )
    return _weights


def shop_categories(apply):
    """shop_rewards.py calls this once it is built: the mods' "shop_categories" and "shop_category_boost" (weights.json)
    change the game's shop categories (apply_mod_categories). Later mods win for names, relic lists and the boost.
    """
    path = ROOT / "mods/weights.json"
    for entry in (
        json.loads(path.read_text(encoding="utf8"))
        if path.exists() and enabled()
        else []
    ):
        data = entry["data"]
        try:
            apply(data.get("shop_categories"), data.get("shop_category_boost"))
        except (ValueError, TypeError, AttributeError) as error:
            problems.append(
                f"{entry['mod']}: its shop categories could not be read ({error})."
            )


def _rule_matches(rule, key, run, rules):
    if "relic" in rule and rule["relic"] != key:
        return False
    if "category" in rule and key not in rules["categories"].get(
        rule["category"], {}
    ).get("relics", []):
        return False
    if "relic" not in rule and "category" not in rule:
        return False
    return _rule_conditions(rule, run)


def _rule_conditions(rule, run):
    if "character" in rule:
        ref = str(rule["character"])
        if CHARACTER_KEYS.get(ref, int(ref) if ref.isdigit() else -1) != run.get(
            "character"
        ):
            return False
    if "loadout" in rule and int(rule["loadout"]) != int(run.get("variant") or 0):
        return False
    return True


def _rule_multiplier(rule, run):
    """The rule's multiplier, or None when its "card" condition fails (the card pool lacks the card)."""
    m = float(rule.get("multiplier", 1))
    if "card" in rule:
        copies = (run.get("pool") or []).count(int(rule["card"]))
        if not copies:
            return None
        if rule.get("per_copy"):
            m = 1 + (m - 1) * min(copies, int(rule.get("max", copies)))
    return m


def relic_factor(key, run):
    rules = weight_rules()
    spec = rules["relics"].get(key, {})
    factor = float(spec.get("weight", 1))
    for cat in rules["categories"].values():
        if key in cat["relics"]:
            factor *= cat["multiplier"]
    for rule in rules["rules"]:
        if not _rule_matches(rule, key, run, rules):
            continue
        m = _rule_multiplier(rule, run)
        if m is not None:
            factor *= m
    return max(WEIGHT_FLOOR, factor)


def card_factors(cards, run):
    """{card id: factor} for shop singles from the mods' rules that name a "card_category" (a weight category such as
    "race:Dragon" or "burn") or a "single" card, with the same character / loadout / card conditions as relic rules.
    """
    rules = [
        r for r in weight_rules()["rules"] if "card_category" in r or "single" in r
    ]
    if not rules:
        return {}
    import relic_affinity

    out = {}
    for rule in rules:
        if not _rule_conditions(rule, run):
            continue
        m = _rule_multiplier(rule, run)
        if m is None:
            continue
        for c in cards:
            if ("single" in rule and int(rule["single"]) == c["id"]) or (
                "card_category" in rule
                and rule["card_category"]
                in relic_affinity.card_weight_tags(c, raw=True)
            ):
                out[c["id"]] = max(WEIGHT_FLOOR, out.get(c["id"], 1.0) * m)
    return out


def relic_weights(weights, run):
    """archetype_relics.offer_weights' result ({key: (base, boost, giver)}) with the mods' weights applied."""
    rules = weight_rules()
    if not (rules["relics"] or rules["rules"] or rules["categories"]):
        return weights
    out = {}
    for key, (base, boost, giver) in weights.items():
        if rules["relics"].get(key, {}).get("deck") is False:
            boost, giver = 1.0, False
        out[key] = (base * relic_factor(key, run), boost, giver)
    return out


# ---- Run rules, progression, bosses, challenge levels, achievements -------------------------------------------------
# mods/rules.json (mod-merge.js): [{"mod", "run", "bosses", "challenges", "achievements", "lua": {path: text}}]; "lua"
# holds rules/*.lua and bosses/*.lua of trusted mods only. A rule is {"when", "if", "do"}:
#   when  run_start | duel_start | duel_won | duel_lost | boss_won | run_won | run_lost
#   if    character, loadout, challenge_level, duel, boss, loop, opponent, relic, chance (all must hold)
#   do    run_start: lp, coins, relics, cards; duel_start: lp, enemy_lp, hand, enemy_hand, atk, def, enemy_atk,
#         enemy_def, lua; duel_won / duel_lost / boss_won: coins, heal, lp, count; run_won / run_lost: count
# Numbers add; {"add": n}, {"set": n} or {"multiply": f} say how. "count" adds 1 to the profile counter "mod:<name>",
# which achievements and character unlocks read like the game's own counters.
# More moments (user 2026-12-09, mod_events.moment): the shop and the route. Their "do" takes coins, heal, lp, count and
# the rewards of mod_events.apply_rewards (relic, relic_choice, cards, pack, curse, remove_relic, remove_card).
MOMENTS = (
    "shop_opened",
    "shop_rerolled",
    "item_bought",
    "relic_bought",
    "pack_bought",
    "single_bought",
    "pack_opened",
    "shop_left",
    "opponent_chosen",
)
WHENS = (
    "run_start",
    "duel_start",
    "duel_won",
    "duel_lost",
    "boss_won",
    "run_won",
    "run_lost",
) + MOMENTS
_rules = None


def _rule_files():
    global _rules, LEVEL_PASSIVES
    if _rules is not None:
        return _rules
    _rules = dict(
        rules=[], duels={}, decks={}, achievements=[], levels={}, level_blocks=[]
    )
    path = ROOT / "mods/rules.json"
    for entry in (
        json.loads(path.read_text(encoding="utf8"))
        if path.exists() and enabled()
        else []
    ):
        mod, lua = entry["mod"], entry.get("lua") or {}

        def add(rule, extra_if=None):
            if rule.get("when") not in WHENS:
                problems.append(
                    f'{mod}: a rule has the unknown "when" "{rule.get("when")}"'
                )
                return
            do = rule.get("do") if isinstance(rule.get("do"), dict) else {}
            rule = dict(
                rule,
                mod=mod,
                lua_text=lua.get(do.get("lua")),
                py_text=lua.get(do.get("python")),
            )
            for key, text, name in (
                ("lua", "lua_text", "Lua"),
                ("python", "py_text", "Python"),
            ):
                if do.get(key) and rule[text] is None:
                    problems.append(
                        f"{mod}: the rule {name} {do[key]} is missing, or the mod is not trusted"
                    )
            if extra_if:
                rule["if"] = {**(rule.get("if") or {}), **extra_if}
            _rules["rules"].append(rule)

        # Keys starting with "_" are notes for people ("_guide"). A broken file is reported; the game still starts.
        def entries(value):
            return [
                (k, v)
                for k, v in (value or {}).items()
                if not str(k).startswith("_") and isinstance(v, dict)
            ]

        try:
            run_data = entry.get("run") or {}
            for rule in run_data.get("rules", []):
                if isinstance(rule, dict):
                    add(rule)
            for duel, spec in entries(run_data.get("duels")):
                _rules["duels"].setdefault(str(duel), []).append(dict(spec, mod=mod))
                for opponent, deck in (spec.get("decks") or {}).items():
                    _rules["decks"][(str(duel), str(opponent))] = deck
            for ref, boss in entries(entry.get("bosses")):
                condition = dict(
                    opponent=ref, **({"boss": True} if boss.get("only_boss") else {})
                )
                for when in WHENS[1:5]:
                    if isinstance(boss.get(when), dict):
                        add(dict(when=when, do=boss[when]), condition)
            for level, spec in entries((entry.get("challenges") or {}).get("levels")):
                if spec.get("description") or int(level) > 6:
                    _rules["levels"][int(level)] = str(
                        spec.get("description") or f"Level {int(level)}"
                    )
                # Codeless modifiers: relic blocks for the player ("blocks") or for the opponent as if it owned a relic
                # ("opponent_blocks"), in every duel at this level or higher (user 2026-12-07).
                import mod_relic_blocks

                for key, owner in (("blocks", 0), ("opponent_blocks", 1)):
                    if spec.get(key):
                        try:
                            mod_relic_blocks.check(spec[key])
                            _rules["level_blocks"].append(
                                dict(
                                    level=int(level),
                                    owner=owner,
                                    effects=spec[key],
                                    mod=mod,
                                )
                            )
                            if owner == 0 and any(
                                e["when"]["k"] in mod_relic_blocks.CAMPAIGN_WHENS
                                or mod_relic_blocks.passives([e])
                                for e in mod_relic_blocks.normalize(spec[key])
                            ):
                                LEVEL_PASSIVES = True
                        except ValueError as error:
                            problems.append(
                                f"{mod}: Challenge Level {level} {key}: {error}"
                            )
                for rule in spec.get("rules", []):
                    add(rule, {"challenge_level": {"min": int(level)}})
            for row in (entry.get("achievements") or {}).get("add", []):
                _rules["achievements"].append(dict(row, mod=mod))
        except (ValueError, TypeError, AttributeError) as error:
            problems.append(f"{mod}: its run rules could not be read ({error}).")
    # Modes (modes.json, mod_modes.py): each mode's rules ("if": {"mode": id}) and achievements join these.
    import mod_modes

    mod_modes.add_rules(_rules)
    # Run timelines (timeline.json, run_timeline.py): a duel stop's "start", "won" and "lost" are rules of that duel.
    import run_timeline

    _rules["rules"].extend(run_timeline.rules())
    return _rules


def _match_number(spec, value):
    if isinstance(spec, dict):
        return spec.get("min", value) <= value <= spec.get("max", value)
    if isinstance(spec, list):
        return value in spec
    return value == spec


def _ref_id(ref):
    ref = str(ref)
    return CHARACTER_KEYS.get(ref, int(ref) if ref.lstrip("-").isdigit() else None)


def _holds(rule, run, ctx, rng):
    cond = rule.get("if") or {}
    if "character" in cond:
        refs = (
            cond["character"]
            if isinstance(cond["character"], list)
            else [cond["character"]]
        )
        if run.get("character") not in [_ref_id(r) for r in refs]:
            return False
    if "opponent" in cond:
        refs = (
            cond["opponent"]
            if isinstance(cond["opponent"], list)
            else [cond["opponent"]]
        )
        if ctx.get("opponent", run.get("opponent")) not in [_ref_id(r) for r in refs]:
            return False
    checks = (
        ("loadout", int(run.get("variant") or 0)),
        ("challenge_level", int(run.get("challenge_level", 0) or 0)),
        ("duel", ctx.get("duel", int(run.get("round", 0)) + 1)),
        ("loop", int(run.get("loop", 0) or 0)),
    )
    for key, value in checks:
        if key in cond and not _match_number(cond[key], value):
            return False
    if "boss" in cond and bool(cond["boss"]) != bool(ctx.get("boss")):
        return False
    if "relic" in cond and cond["relic"] not in run.get("artifacts", []):
        return False
    # The card that dealt the final blow of the duel just won (duel_won / boss_won; duel.js "final_blow").
    # The Mod Maker leaves an empty {} when nothing is filled in: no condition then.
    spec = cond.get("final_blow")
    if isinstance(spec, dict):
        spec = {k: v for k, v in spec.items() if v not in (None, "", [])}
    if spec not in (None, "", [], {}):
        blow = ctx.get("final_blow") or {}
        if "battle" in (spec if isinstance(spec, dict) else {}) and bool(
            spec["battle"]
        ) != bool(blow.get("battle")):
            return False
        if not _card_matches(spec, blow.get("card")):
            return False
    if "timeline" in cond:  # the run timeline the run plays (run_timeline.py)
        import run_timeline

        if not run_timeline.matches(cond["timeline"], run):
            return False
    if "mode" in cond:  # "normal", "easy" or a mod mode's id (mod_modes.py)
        import mod_modes

        if not mod_modes.matches(cond["mode"], run):
            return False
    if "chance" in cond and rng.random() >= float(cond["chance"]):
        return False
    # card, deck_card, coins, lp, deck_size, easy, counter, achievement, option (mod_events.holds, user 2026-12-09).
    if cond.keys() & {
        "card",
        "deck_card",
        "coins",
        "lp",
        "deck_size",
        "easy",
        "counter",
        "achievement",
        "option",
        "var",
    }:
        import mod_events

        return mod_events.holds(cond, run, rule.get("mod"))
    return True


def _apply(value, spec):
    if isinstance(spec, dict):
        if "set" in spec:
            return spec["set"]
        if "multiply" in spec:
            return value * float(spec["multiply"])
        return value + spec.get("add", 0)
    return value + spec


_compiled = {}


def _code(rule, run, info):
    """A rule's own Python (do.python, rules/<name>.py of a trusted mod, user 2026-12-07): its apply(run, info) runs at
    the rule's trigger after the rule's fields. info holds the trigger ('when') and what the trigger knows; duel_start
    reads lp, enemy_lp, hand and enemy_hand back from it. A failing file is reported, not fatal.
    """
    if not rule.get("py_text"):
        return
    path = rule["do"]["python"]
    try:
        key = (rule["mod"], path)
        if key not in _compiled:
            scope = {"__name__": "mod_rule"}
            exec(compile(rule["py_text"], f"{rule['mod']}/{path}", "exec"), scope)
            _compiled[key] = scope.get("apply")
        if _compiled[key]:
            _compiled[key](run, info)
    except Exception:
        problems.append(
            f"{rule['mod']}: {path} failed.\n{traceback.format_exc(limit=3)}"
        )


def _matching(when, run, ctx=None, rng=None):
    import random

    rules = _rule_files()["rules"] if enabled() else []
    return [
        r
        for r in rules
        if r["when"] == when and _holds(r, run, ctx or {}, rng or random)
    ]


def run_started(run, rng=None):
    """new_run: lp, coins, relics and cards of matching run_start rules."""
    import content

    for rule in _matching("run_start", run, rng=rng):
        do = rule.get("do") or {}
        if "lp" in do:
            run["lp"] = max(1, int(_apply(run["lp"], do["lp"])))
        if "coins" in do:
            run["gold"] = max(0, int(_apply(run["gold"], do["coins"])))
        for key in do.get("relics", []):
            if key in content.ARTIFACTS and key not in run["artifacts"]:
                run["artifacts"].append(key)
        run["pool"].extend(int(c) for c in do.get("cards", []))
        if do.keys() & {
            "relic",
            "relic_choice",
            "pack",
            "curse",
            "remove_relic",
            "remove_card",
            "random_cards",
            "var",
        }:
            import mod_events

            mod_events.apply_rewards(
                run,
                do,
                rng,
                skip=("coins", "heal", "relics", "cards"),
                mod=rule.get("mod", ""),
            )
        _code(rule, run, {"when": "run_start"})


def duel_setup(run, lp, enemy_lp, hand0, hand1, rng=None):
    """prepare_duel: LP and opening hands of matching duel_start rules; their Lua is kept for passives.script."""
    import random

    rng = rng or random
    duel_number = int(run.get("round", 0)) + 1
    import content
    import run_timeline

    ctx = dict(
        duel=duel_number, boss=run_timeline.is_boss(run), opponent=run.get("opponent")
    )
    chosen = []
    for rule in _matching("duel_start", run, ctx, rng):
        do = rule.get("do") or {}
        lp = int(_apply(lp, do["lp"])) if "lp" in do else lp
        enemy_lp = (
            int(_apply(enemy_lp, do["enemy_lp"])) if "enemy_lp" in do else enemy_lp
        )
        hand0 = int(_apply(hand0, do["hand"])) if "hand" in do else hand0
        hand1 = int(_apply(hand1, do["enemy_hand"])) if "enemy_hand" in do else hand1
        if rule.get("py_text"):
            info = dict(
                ctx,
                when="duel_start",
                lp=lp,
                enemy_lp=enemy_lp,
                hand=hand0,
                enemy_hand=hand1,
            )
            _code(rule, run, info)
            lp, enemy_lp, hand0, hand1 = (
                int(info[k]) for k in ("lp", "enemy_lp", "hand", "enemy_hand")
            )
        chosen.append(rules_index(rule))
    if chosen:
        run["mod_duel_rules"] = chosen
    else:
        run.pop("mod_duel_rules", None)
    return max(1, lp), max(1, enemy_lp), max(0, min(60, hand0)), max(0, min(60, hand1))


def rules_index(rule):
    return _rule_files()["rules"].index(rule)


def _stat_lua(code, amount, mine):
    rng = "LOCATION_MZONE,0" if mine else "0,LOCATION_MZONE"
    return (
        f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange({rng}) "
        f"e:SetValue({int(amount)}) Duel.RegisterEffect(e,0) end"
    )


def duel_lua(run):
    """The Lua of this duel's duel_start rules (chosen in duel_setup) and of the Challenge Level blocks of mods, for
    passives.script."""
    if not enabled():
        return []
    rules = _rule_files()["rules"]
    lines = []
    level = int(run.get("challenge_level", 0) or 0)
    if level > 0:
        import mod_relic_blocks

        for spec in _rule_files()["level_blocks"]:
            if level >= spec["level"]:
                lines.append(
                    f"-- mod Challenge Level {spec['level']} ({spec['mod']})\n"
                    + mod_relic_blocks.lua(spec["effects"], spec["owner"])
                )
    import mod_modes  # the run's mod mode: its player and opponent blocks (modes.json)

    lines.extend(mod_modes.duel_lua(run))
    import mod_events  # in-duel events (events.json turn_start, lp_below, card_played, monster_destroyed)

    lines.extend(mod_events.duel_lua(run))
    for i in run.get("mod_duel_rules") or []:
        if i >= len(rules):
            continue
        rule = rules[i]
        do = rule.get("do") or {}
        for key, code, mine in (
            ("atk", "EFFECT_UPDATE_ATTACK", True),
            ("def", "EFFECT_UPDATE_DEFENSE", True),
            ("enemy_atk", "EFFECT_UPDATE_ATTACK", False),
            ("enemy_def", "EFFECT_UPDATE_DEFENSE", False),
        ):
            if key in do:
                lines.append(_stat_lua(code, do[key], mine))
        if rule.get("lua_text"):
            lines.append(f"-- mod rule ({rule['mod']})\n" + rule["lua_text"])
    return lines


def master_rule(run):
    """The Master Rule this duel's duel_start rules ask for (1 or 2), or None for the game's own (mobile_backend)."""
    if not enabled() or not run.get("mod_duel_rules"):
        return None
    rules, chosen = _rule_files()["rules"], None
    for i in run["mod_duel_rules"]:
        if i < len(rules) and (rules[i].get("do") or {}).get("master_rule") in (1, 2):
            chosen = rules[i]["do"]["master_rule"]
    return chosen


def duel_ended(run, won, boss, duel_number, opponent, rng=None, final_blow=None):
    """finish_duel: coins, healing, LP and counters of duel_won / duel_lost / boss_won rules. final_blow: the card that
    dealt the last damage ({"card": id, "battle": bool}), for the "final_blow" condition.
    """
    ctx = dict(duel=duel_number, boss=boss, opponent=opponent, final_blow=final_blow)
    whens = ["duel_won"] + (["boss_won"] if boss else []) if won else ["duel_lost"]
    for when in whens:
        relic_moment(run, when, rng)
        # Relics that level up with duels ("level_up", mod_shop.py).
        __import__("mod_shop").level_moment(run, when)
        for rule in _matching(when, run, ctx, rng):
            do = rule.get("do") or {}
            if "coins" in do:
                run["gold"] = max(0, int(_apply(run["gold"], do["coins"])))
            if "heal" in do:
                run["lp"] = int(run["lp"]) + max(0, int(do["heal"]))
            if "lp" in do:
                run["lp"] = max(0, int(_apply(run["lp"], do["lp"])))
            if do.get("count"):
                counts = run.setdefault("mod_counts", {})
                counts[str(do["count"])] = counts.get(str(do["count"]), 0) + 1
            if do.get("next_opponent"):
                set_next_opponents(run, do["next_opponent"], rule.get("mod", ""))
            if do.keys() & {
                "relic",
                "relics",
                "relic_choice",
                "cards",
                "pack",
                "curse",
                "remove_relic",
                "remove_card",
                "random_cards",
                "var",
            }:
                import mod_events  # rewards (user 2026-12-09): a relic, cards, a pack, a curse for the next boss...

                mod_events.apply_rewards(
                    run, do, rng, skip=("coins", "heal"), mod=rule.get("mod", "")
                )
            _code(rule, run, dict(ctx, when=when, won=won))


def run_over(run):
    """The run_won / run_lost moment: the run is complete or lost, and this loop has not had its moment yet.
    update_profile runs after every won duel and every purchase, so without this run_won fired after each duel win and
    run_lost after each purchase (GitHub PR #8 review, 2026-12-14; the once-per-loop guard follows gonferzika's PR #8).
    An Endless run has one moment per loop: the first of complete / game over in that loop.
    """
    return run.get("stage") in ("complete", "gameover") and run.get(
        "mod_run_over_loop"
    ) != run.get("loop", 0)


def run_ended(run, profile, won):
    """update_profile: run_won / run_lost counters, and the run's own counters, go into the profile ("mod:<name>").
    The counters of duel rules (duel_won, boss_won...) are written on every call; mode runs and wins and the run_won /
    run_lost rules only once per loop, when the run is over (run_over). won is the run's stage then, not the caller's
    flag: accepting the last reward updates the profile without it."""
    if run_over(run):
        run["mod_run_over_loop"] = run.get("loop", 0)
        won = run.get("stage") == "complete"
        import mod_modes

        mod_modes.count_run(run, won)  # mode_<id>_runs / mode_<id>_wins of a mod mode
        for rule in _matching("run_won" if won else "run_lost", run):
            if (rule.get("do") or {}).get("count"):
                counts = run.setdefault("mod_counts", {})
                counts[str(rule["do"]["count"])] = (
                    counts.get(str(rule["do"]["count"]), 0) + 1
                )
            _code(
                rule,
                run,
                {
                    "when": "run_won" if won else "run_lost",
                    "won": won,
                    "profile": profile,
                },
            )
    for name, n in (run.pop("mod_counts", None) or {}).items():
        profile["mod:" + name] = int(profile.get("mod:" + name, 0)) + int(n)


def route_override(run, choices, boss):
    """route_choices: the opponents a mod names for this duel ("duels": {"3": {"opponents" | "add" | "remove"}},
    "boss" for every boss duel). The game still keeps only opponents with a deck for this duel's tier.
    """
    if not enabled():
        return choices
    duels = _rule_files()["duels"]
    for spec in duels.get("all", []):
        choices = _route_spec(spec, choices)
    for spec in duels.get("boss", []) if boss else []:
        choices = _route_spec(spec, choices)
    for spec in duels.get(str(int(run.get("round", 0)) + 1), []):
        choices = _route_spec(spec, choices)
    import mod_modes  # the run's mod mode: its "duels" and fixed "order" (modes.json)
    import run_timeline

    choices = mod_modes.route_override(run, choices, boss)
    return run_timeline.route_override(
        run, choices
    )  # the run timeline's duel stop (timeline.json)


def _route_spec(spec, choices):
    if "opponents" in spec:
        choices = [i for i in (_ref_id(r) for r in spec["opponents"]) if i is not None]
    choices = choices + [
        i
        for i in (_ref_id(r) for r in spec.get("add", []))
        if i is not None and i not in choices
    ]
    gone = {_ref_id(r) for r in spec.get("remove", [])}
    return [i for i in choices if i not in gone]


# ---- The "choose your next opponent" screen (user, Dec 12: "always revealing, changing the number of opponents that can
# show up in it but also deciding exactly who can show during which duel and giving an option to tie that to an event
# as well. For example if a player used blue eyes to deal the final blow, the next opponent is kisara guaranteed", and
# "the card categories packs and relics that are guaranteed with each opponent ... allow players to hardcode it").
# run.json "duels" ("1"-"9", "boss", "all" for every duel) also take:
#   "count": how many opponents the screen offers (1-8; ordinary duels, a boss duel keeps its one boss)
#   "reveal": true, every opponent is shown without paying to reveal them
#   "fill": false, only the opponents the mod names: no random ones are added up to the screen's count
#   "rewards": {"<opponent>": {"category": key or name, "pack": id, "relic": key or "none"}} for that opponent
# A rule's do "next_opponent" (ref, list, or {"opponents": [...], "only": true}) puts them on the next screen.
# code/python/hooks.py on_routes(run, rng) runs after the screen is made: change run["routes"], "route_rewards",
# "revealed_opponents" and "route_curses" as you like.
ROUTE_COUNT_MAX = 8


def route_screen(run, boss):
    """This duel's screen settings from the mods' run.json duels ("all", then "boss", then the duel's own)."""
    out = {}
    if not enabled():
        return out
    duels = _rule_files()["duels"]
    import run_timeline

    boss = boss or run_timeline.is_boss(run) if run_timeline.journey(run) else boss
    for key in (
        ["all"] + (["boss"] if boss else []) + [str(int(run.get("round", 0)) + 1)]
    ):
        for spec in duels.get(key, []):
            if "count" in spec:
                try:
                    out["count"] = max(1, min(ROUTE_COUNT_MAX, int(spec["count"])))
                except (TypeError, ValueError):
                    problems.append(
                        f'{spec.get("mod")}: duels "{key}" count must be a number from 1 to {ROUTE_COUNT_MAX}'
                    )
            for flag in ("reveal", "fill"):
                if flag in spec:
                    out[flag] = bool(spec[flag])
            if isinstance(spec.get("rewards"), dict):
                for ref, reward in spec["rewards"].items():
                    if isinstance(reward, dict) and _ref_id(ref) is not None:
                        out.setdefault("rewards", {})[_ref_id(ref)] = dict(
                            out.get("rewards", {}).get(_ref_id(ref), {}),
                            **reward,
                            mod=spec.get("mod"),
                        )
    import run_timeline  # the run timeline's duel stop goes over run.json (timeline.json)

    return run_timeline.route_screen(run, out)


def next_opponents(run):
    """The opponents a rule put on the next screen (do "next_opponent"): {"opponents": [ids], "only": bool} or None."""
    forced = run.get("mod_next_opponents")
    if not isinstance(forced, dict) or not forced.get("opponents"):
        return None
    return forced


def set_next_opponents(run, value, mod=""):
    """A rule's do "next_opponent": an opponent (id or key), a list, or {"opponents": [...], "only": true}."""
    spec = value if isinstance(value, dict) else {"opponents": value}
    refs = spec.get("opponents", [])
    ids = []
    for ref in refs if isinstance(refs, list) else [refs]:
        i = _ref_id(ref)
        if i is None:
            problems.append(f'{mod}: next_opponent names "{ref}", which is no duelist')
        elif i not in ids:
            ids.append(i)
    if ids:
        old = next_opponents(run) or {"opponents": []}
        run["mod_next_opponents"] = {
            "opponents": old["opponents"]
            + [i for i in ids if i not in old["opponents"]],
            "only": bool(spec.get("only") or old.get("only")),
        }


def apply_route_rewards(run, screen):
    """The rewards a mod fixes for an opponent on this screen: its shop category, guaranteed pack and relic."""
    fixed = screen.get("rewards") or {}
    if not fixed:
        return
    import content
    import shop_rewards

    labels = {v.lower(): k for k, v in shop_rewards.LABELS.items()}
    packs = {p["id"] for p in content.PACKS}
    for opponent in run.get("routes") or []:
        spec = fixed.get(opponent)
        if not spec:
            continue
        mod, reward = (
            spec.get("mod") or "",
            dict((run.get("route_rewards") or {}).get(str(opponent)) or {}),
        )
        if spec.get("category"):
            key = (
                spec["category"]
                if spec["category"] in shop_rewards.LABELS
                else labels.get(str(spec["category"]).lower())
            )
            if key:
                reward.update(key=key, label=shop_rewards.LABELS[key])
            else:
                problems.append(
                    f'{mod}: the shop category "{spec["category"]}" does not exist'
                )
        if spec.get("pack"):
            if spec["pack"] in packs:
                reward["pack"] = spec["pack"]
            else:
                problems.append(f'{mod}: the pack "{spec["pack"]}" does not exist')
        if "relic" in spec:
            if spec["relic"] in (None, "", "none"):
                reward.pop("relic", None)
            elif spec["relic"] in content.ARTIFACTS:
                reward["relic"] = spec["relic"]
            else:
                problems.append(f'{mod}: the relic "{spec["relic"]}" does not exist')
        run.setdefault("route_rewards", {})[str(opponent)] = reward


def _card_matches(spec, code):
    """A final_blow condition: a card (id or exact name), a list of them, or {"card", "race", "attribute",
    "archetype", "battle"} (all given must hold; battle true: by battle damage, false: by an effect).
    """
    if code is None:
        return False
    import campaign as g

    card = g.BY_ID.get(int(code)) or {}
    if not isinstance(spec, dict):
        spec = {"card": spec}
    if spec.get("card") not in (None, "", []):
        import mod_events

        if int(code) not in mod_events._card_ids(
            spec["card"], "", "the final blow card"
        ):
            return False
    for key in ("race", "attribute"):
        wanted = spec.get(key)
        if wanted and str(card.get(key) or "").lower() not in [
            str(w).lower() for w in (wanted if isinstance(wanted, list) else [wanted])
        ]:
            return False
    if spec.get("archetype"):
        import mod_relic_blocks

        names, codes = (
            mod_relic_blocks.archetypes(),
            (card.get("data") or {}).get("setcodes") or [],
        )
        wanted = [
            names.get(str(a), a)
            for a in (
                spec["archetype"]
                if isinstance(spec["archetype"], list)
                else [spec["archetype"]]
            )
        ]

        def in_set(s, w):
            return isinstance(w, int) and (s & 0xFFF) == (w & 0xFFF) and (s & w) == w

        if not any(in_set(int(s), w) for s in codes for w in wanted):
            return False
    return True


def deck_override(round_index, opponent):
    """content.opponent_record: the deck a mod gives this opponent in this duel (duels.<n>.decks.<opponent>)."""
    if not enabled():
        return None
    decks = _rule_files()["decks"]
    for ref in (str(opponent),) + tuple(
        k for k, v in CHARACTER_KEYS.items() if v == opponent
    ):
        deck = decks.get((str(round_index + 1), ref)) or decks.get(("all", ref))
        if deck:
            return deck
    return None


def level_texts():
    return _rule_files()["levels"] if enabled() else {}


def achievements(profile):
    """Achievement rows (achievement_model.entries) for mods' achievements.json."""
    rows = []
    for row in _rule_files()["achievements"] if enabled() else []:
        metric, target = str(row.get("metric", "")), int(row.get("target", 1))
        if metric.startswith("won_as:"):
            value = int(_ref_id(metric[7:]) in profile.get("won_as", []))
        else:
            value = int(profile.get(metric, 0) or 0)
        rows.append(
            dict(
                id=f"mod:{row['mod']}:{row.get('id', row.get('name'))}",
                name=str(row.get("name", "Achievement")),
                reward=str(row.get("reward", "")),
                description=str(row.get("description", "")),
                value=min(value, target),
                target=target,
                done=value >= target,
                cumulative=bool(row.get("cumulative", True)),
                testing=False,
                image=str(row.get("image", "card-back.jpg")),
            )
        )
    # Unlocks tied to achievements (mod_unlocks.py): inline conditions get their own rows; rewards list what they unlock.
    import mod_unlocks

    return mod_unlocks.rows(rows, profile) if mod_unlocks.LOCKS else rows


# ---- Cards made from effect blocks (code-free) ----------------------------------------------------------------------
# A mod card with "effects" (the randomizer's block lists, data/randomizer/BLOCKS.md; the same shape as the game's
# real-card recreations) gets its Lua from randomizer._deal_script and, when it has no text, its English text from
# randomizer._deal_text. No code from the mod runs: the blocks are data, the Lua is the game's own block library.
SPELL_SLOTS = {
    "Normal": "s_normal",
    "Quick-Play": "s_quick",
    "Continuous": "s_cont",
    "Equip": "s_equip",
    "Field": "s_field",
    "Ritual": "s_ritual",
}
TRAP_SLOTS = {"Normal": "t_normal", "Continuous": "t_cont", "Counter": "t_counter"}
EFFECT_KEYS = ("conds", "costs", "acts", "limits", "others")
block_results = {}


def card_slot(card):
    if card["type"] == "Spell Card":
        return SPELL_SLOTS.get(card.get("race"), "s_normal")
    if card["type"] == "Trap Card":
        return TRAP_SLOTS.get(card.get("race"), "t_normal")
    return (
        "m_fusion"
        if "Fusion" in card["type"]
        else "m_ritual"
        if "Ritual" in card["type"]
        else "m_main"
    )


def block_problem(card, randomizer):
    """Why a block card cannot be built (an unknown block or effect kind), or None."""
    for n, effect in enumerate(card["effects"], 1):
        if effect.get("kind", "activated") not in ("activated", "continuous", "rule"):
            return f'effect {n} has an unknown kind "{effect.get("kind")}"'
        for key in EFFECT_KEYS:
            for piece in effect.get(key, []):
                if (
                    not isinstance(piece, dict)
                    or piece.get("k") not in randomizer.CATEGORIES[key]
                ):
                    return f"effect {n} uses an unknown {key[:-1]} block {piece.get('k') if isinstance(piece, dict) else piece!r}"
        problem = wrap_problem(effect, randomizer)
        if problem:
            return f"effect {n}: {problem}"
    return None


# Coin tosses and die rolls (user 2026-12-08: "blocks for dice rolls and coin tosses that then trigger a new effect
# block"): the randomizer's wrap pieces in "others". The effect's actions are what Heads (or a right call) does;
# "tails_acts" are what Tails (or a wrong call) does; a die's "bands" each run their own actions on a range of results
# ({"lo": 1, "hi": 3, "acts": [...]}). randomizer.lua runs them all; these checks keep a mod's card from breaking.
WRAPS = ("coin", "call", "dice_mult", "dice_branch")


def wrap_problem(effect, randomizer):
    wraps = [
        p
        for p in effect.get("others", [])
        if isinstance(p, dict) and p.get("k") in WRAPS
    ]
    if not wraps:
        return None
    if len(wraps) > 1:
        return "it has two coin tosses or die rolls"
    w = wraps[0]
    if effect.get("kind", "activated") != "activated":
        return "only an activated effect can toss a coin or roll a die"

    def acts_problem(acts, where):
        if not isinstance(acts, list):
            return f"{where} must be a list of action blocks"
        for a in acts:
            if not isinstance(a, dict) or a.get("k") not in randomizer.ACTS:
                return f"{where} uses an unknown action block {a.get('k') if isinstance(a, dict) else a!r}"
        return None

    def number(v, lo, hi):
        return isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi

    if w["k"] in ("coin", "call"):
        if w.get("coins") is not None and not number(w["coins"], 1, 5):
            return "a coin toss tosses 1 to 5 coins"
        if w.get("heads") is not None and not number(
            w["heads"], 1, w.get("coins") or 1
        ):
            return "the Heads needed must be between 1 and the number of coins"
        problem = acts_problem(w.get("tails_acts", []), "Tails")
        if problem:
            return problem
        if not effect.get("acts") and not w.get("tails_acts"):
            return "the coin toss has nothing to do"
    if w["k"] == "dice_branch" and w.get("bands") is not None:
        bands = w["bands"]
        if not isinstance(bands, list) or not bands:
            return "the die roll needs at least one range of results"
        for b in bands:
            if (
                not isinstance(b, dict)
                or not number(b.get("lo"), 1, 6)
                or not number(b.get("hi"), b.get("lo") or 1, 6)
            ):
                return "each range of the die needs a low and a high result from 1 to 6 (low first)"
            problem = acts_problem(b.get("acts", []), f"the die's {b['lo']}-{b['hi']}")
            if problem:
                return problem
            problem = band_extras_problem(
                b, randomizer, f"the die's {b['lo']}-{b['hi']}"
            )
            if problem:
                return problem
        seen = [d for b in bands for d in range(b["lo"], b["hi"] + 1)]
        if len(seen) != len(set(seen)):
            return "two ranges of the die share a result"
    elif w["k"] == "dice_branch" and len(effect.get("acts", [])) not in (1, 2):
        return "a die roll without ranges needs 1 or 2 actions (1-3 runs the first, 4-6 the second)"
    if w["k"] == "dice_mult" and not effect.get("acts"):
        return "the die has no action whose amount it multiplies"
    return None


def band_extras_problem(b, randomizer, where):
    """A die range's own costs and limits (Dec 8): only the costs that work while the effect resolves
    (randomizer.BAND_COSTS), and the limits once per turn/Duel and the three locks."""
    costs, limits = b.get("costs", []), b.get("limits", [])
    if not isinstance(costs, list) or not isinstance(limits, list):
        return f"{where}: its costs and limits must be lists of blocks"
    for p in costs:
        k = p.get("k") if isinstance(p, dict) else p
        if k not in randomizer.BAND_COSTS:
            return (
                f"{where} uses the cost {k!r}, which a die result cannot pay (it can: "
                + ", ".join(randomizer.BAND_COSTS)
                + ")"
            )
        if "{n}" in randomizer.COSTS[k].get("text", "") and not (
            isinstance(p.get("n"), int)
            and not isinstance(p.get("n"), bool)
            and p["n"] > 0
        ):
            return f"{where}: the cost {k!r} needs a number above 0"
    ks = [p.get("k") if isinstance(p, dict) else p for p in limits]
    allowed = {*randomizer.BAND_ONCE, *randomizer.BAND_LOCKS}
    for k in ks:
        if k not in allowed:
            return f"{where} uses the limit {k!r}; a die result can use: " + ", ".join(
                sorted(allowed)
            )
    if len(set(ks)) != len(ks) or sum(k in randomizer.BAND_ONCE for k in ks) > 1:
        return f"{where} repeats a limit or has both once per turn and once per Duel"
    return None


def band_acts(effect):
    """A die with ranges and no actions of its own: the effect's actions become the ranges' actions (each once). The
    game runs only the ranges' actions, but takes the effect's actions for its targets ("Target 1 monster ...; roll a
    six-sided die"), its categories and its text."""
    w = next(
        (
            p
            for p in effect.get("others", [])
            if isinstance(p, dict) and p.get("k") == "dice_branch" and p.get("bands")
        ),
        None,
    )
    if not w or effect.get("acts"):
        return effect
    acts = []
    for b in w["bands"]:
        for a in b.get("acts", []):
            if a not in acts:
                acts.append(a)
    return {**effect, "acts": acts}


def split_always_on(effects, randomizer):
    """An always-on block ("This card's effects cannot be negated.") put among an activated effect's actions becomes
    its own always-on effect (Deds on Discord, 2026-12-07: a Summon trigger with a draw and that block did nothing, and
    its text read "..., then This card's effects cannot be negated."). The game builds an effect as always-on or
    activated from its first action, so a mixed list either crashed or lost the activated part.
    """
    out = []
    for effect in effects:
        acts = effect.get("acts", [])
        always = [
            b for b in acts if isinstance(b, dict) and b.get("k") in randomizer.AURAS
        ]
        if (
            effect.get("kind", "activated") != "activated"
            or not always
            or len(always) == len(acts)
        ):
            out.append(effect)
            continue
        out.append({**effect, "acts": [b for b in acts if b not in always]})
        out.append(
            {"kind": "continuous", **{k: [] for k in EFFECT_KEYS}, "acts": always}
        )
    return out


def card_frame(card):
    """The frame a built mod card gets (randomizer.lua R.Build): a Fusion Monster with Fusion Materials gets its Fusion
    procedure, a Ritual Monster can only come back from the GY once properly Ritual Summoned (official rules).
    """
    kind = card.get("type") or ""
    if card.get("frame"):
        return card["frame"]
    if "Fusion" in kind and card.get("materials"):
        return "fusion"
    if "Ritual" in kind and kind != "Spell Card":
        return "ritual"
    return ""


def summon_spec(card, spec, game, randomizer):
    """Fusion Materials and a Ritual Spell's monster, as the Mod Maker sets them (user, Dec 10: "allow players to choose
    which materials or ritual spells have to be used to summon them"). Materials use words in the mod ({"k": "race", "v":
    "Dragon"}) and engine numbers in the script; each gets its card text, as randomized Fusions. Returns a problem or None.
    """
    if spec["frame"] == "fusion":
        mats = []
        for m in card.get("materials") or []:
            k, v = m.get("k"), m.get("v")
            if k == "code":
                found = game.BY_ID.get(int(v)) if str(v or "").isdigit() else None
                if not found:
                    return f"its Fusion Material {v!r} is not a card"
                mats.append(
                    {"k": "code", "v": int(found["id"]), "text": f'"{found["name"]}"'}
                )
            elif k == "race" and (v in randomizer.RACES or isinstance(v, int)):
                name = (
                    v
                    if isinstance(v, str)
                    else next(
                        (n for n, b in randomizer.RACES.items() if b == v), str(v)
                    )
                )
                mats.append(
                    {
                        "k": "race",
                        "v": randomizer.RACES.get(v, v),
                        "text": f"1 {name} monster",
                    }
                )
            elif k == "attr" and (v in randomizer.ATTRIBUTES or isinstance(v, int)):
                name = (
                    v
                    if isinstance(v, str)
                    else next(
                        (n for n, b in randomizer.ATTRIBUTES.items() if b == v), str(v)
                    )
                )
                mats.append(
                    {
                        "k": "attr",
                        "v": randomizer.ATTRIBUTES.get(v, v),
                        "text": f"1 {name} monster",
                    }
                )
            elif k in ("normal", "low", "high", "effect"):
                mats.append(
                    {
                        "k": k,
                        "text": {
                            "normal": "1 Normal Monster",
                            "low": "1 Level 4 or lower monster",
                            "high": "1 Level 5 or higher monster",
                            "effect": "1 Effect Monster",
                        }[k],
                    }
                )
            # An archetype and "a card, or a Fusion Monster that mentions it" (itch.io, Dec 11: "Elemental HERO Nova
            # Master" and the Neos Fusions). mod-merge.js normalizeCard gave the archetype its set code ("set").
            elif k == "arch" and str(v or "").strip() and isinstance(m.get("set"), int):
                mats.append(
                    {
                        "k": "arch",
                        "v": m["set"],
                        "text": f'1 "{str(v).strip()}" monster',
                    }
                )
            elif k == "mentions":
                found = game.BY_ID.get(int(v)) if str(v or "").isdigit() else None
                if not found:
                    return f"its Fusion Material {v!r} is not a card"
                mats.append(
                    {
                        "k": "mentions",
                        "v": int(found["id"]),
                        "text": f'"{found["name"]}" (or 1 Fusion Monster that mentions it)',
                    }
                )
            else:
                return f"its Fusion Material {m!r} is not one the game knows"
        if len(mats) < 2:
            return "a Fusion Monster needs at least 2 Fusion Materials"
        spec["materials"] = mats
    if card.get("type") == "Spell Card" and card.get("ritual_for"):
        monster = (
            game.BY_ID.get(int(card["ritual_for"]))
            if str(card["ritual_for"]).isdigit()
            else None
        )
        if not monster or "Ritual" not in (monster.get("type") or ""):
            return f"the Ritual Monster it summons ({card['ritual_for']}) is not a Ritual Monster"
        spec["ritual_for"], spec["ritual_level"], spec["ritual_monster"] = (
            int(monster["id"]),
            int(monster.get("level") or 0),
            monster,
        )
    return None


def resolve_boards(spec, game):
    """ "Must be Special Summoned by "<card>"" (the "summon_by" limit) reads its card as "board" (a code) and "board_name".
    Mod Makers before Dec 11 saved the name typed in the box as "board", so the text read "" and nothing could Summon the
    card (Leeeeecher on Discord, Dec 11). A name or ID becomes the card's code and name; None, or why it cannot.
    """
    lower = None

    def find(ref):
        nonlocal lower
        if isinstance(ref, bool):
            return None
        if isinstance(ref, int) or isinstance(ref, str) and ref.strip().isdigit():
            return game.BY_ID.get(int(ref))
        name = str(ref).strip().strip('"')
        if name in game.BY_NAME:
            return game.BY_NAME[name]
        if lower is None:
            lower = {k.lower(): v for k, v in game.BY_NAME.items()}
        return lower.get(name.lower())

    def walk(pieces):
        for piece in pieces or []:
            if not isinstance(piece, dict):
                continue
            if "board" in piece:
                card = find(piece["board"])
                if not card:
                    return f'no card is named "{piece["board"]}" (its "Special Summoned by" card)'
                piece["board"], piece["board_name"] = card["id"], card["name"]
            problem = walk(piece.get("tails_acts")) or next(
                (
                    x
                    for band in piece.get("bands") or []
                    if isinstance(band, dict)
                    for x in [walk(band.get("acts"))]
                    if x
                ),
                None,
            )
            if problem:
                return problem
        return None

    for effect in spec["effects"]:
        for key in EFFECT_KEYS:
            problem = walk(effect.get(key))
            if problem:
                return problem
    return None


def block_card_text(card, spec, randomizer):
    """The card's text when the mod leaves it empty: its Fusion Materials or Ritual line first, as the game's own cards."""
    lines = []
    if spec.get("materials"):
        lines.append(randomizer._materials_text(spec["materials"]))
    if spec.get("ritual_for"):
        first = spec["effects"][0] if spec["effects"] else {}
        parts = {c: first.get(c, []) for c in randomizer.CATEGORIES}
        lines.append(
            randomizer.ritual_text(
                {"parts": parts, "name": card["name"], "slot": spec["slot"]},
                spec["ritual_monster"],
            )
        )
        if len(spec["effects"]) > 1:
            lines.append(
                randomizer._deal_text({**spec, "effects": spec["effects"][1:]})
            )
    elif spec["effects"]:
        lines.append(randomizer._deal_text(spec))
    return "\n".join(x for x in lines if x)


def build_block_cards(game):
    path = ROOT / "mods/block-cards.json"
    ids = json.loads(path.read_text(encoding="utf8")) if path.exists() else []
    if not ids:
        return
    import randomizer

    for cid in ids:
        card = game.BY_ID.get(int(cid))
        if not card:
            continue
        spec = dict(
            name=card["name"],
            slot=card.get("slot") or card_slot(card),
            frame=card_frame(card),
            # An empty block ({} or no "k") is left out: an effect without conditions can always be activated (or
            # is always on), as the user asked on 2026-12-07; it is not a broken card.
            effects=[
                {
                    "kind": e.get("kind", "activated"),
                    **{
                        k: [
                            b
                            for b in e.get(k, [])
                            if not (isinstance(b, dict) and not b.get("k"))
                        ]
                        for k in EFFECT_KEYS
                    },
                }
                for e in card.get("effects") or []
            ],
        )
        spec["effects"] = [
            band_acts(e) for e in split_always_on(spec["effects"], randomizer)
        ]
        for key in ("monster_kind", "union"):
            if card.get(key):
                spec[key] = card[key]
        problem = (
            block_problem(spec, randomizer)
            or resolve_boards(spec, game)
            or summon_spec(card, spec, game, randomizer)
        )
        if problem:
            problems.append(
                f"{card['name']} ({cid}): {problem}. The card has no effect."
            )
            continue
        try:
            script = randomizer._deal_script(
                {k: v for k, v in spec.items() if k != "ritual_monster"}
            )
            text = card["desc"] or block_card_text(card, spec, randomizer)
        except Exception:
            problems.append(
                f"{card['name']} ({cid}): its effect blocks could not be built.\n{traceback.format_exc(limit=3)}"
            )
            continue
        card["desc"] = text
        block_results[str(cid)] = dict(script=script, desc=text)


def cards_installed(game):
    """Called by campaign_expansion.install once the card pool exists: block cards first, then mods' own hooks."""
    if not enabled():
        return
    try:
        build_block_cards(game)
    except Exception:
        problems.append(
            "Cards made from effect blocks could not be built.\n"
            + traceback.format_exc(limit=3)
        )
    # Signature cards of characters and loadouts a mod added must exist (new_run looks them up by name).
    import content

    for c in content.CHARACTERS:
        # Every duelist: a mod can also change a game duelist's loadouts (main and alternate) and their cards.
        rows = (
            [c]
            + ([c["alternate"]] if isinstance(c.get("alternate"), dict) else [])
            + list(c.get("extra_loadouts") or [])
        )
        for row in rows:
            missing = [n for n in row.get("cards", []) if n not in game.BY_NAME]
            if missing:
                # The duelist still plays, without them (Spyroking on Discord, Dec 11: a mod could not be used because of
                # "unknown signature cards Speed Magician Girl"); a card renamed after it was picked is the usual cause.
                row["cards"] = [n for n in row.get("cards", []) if n in game.BY_NAME]
                problems.append(
                    f"{c['name']}: unknown signature cards {', '.join(missing)} (left out: no card has that name; "
                    "pick them again in the Mod Maker)"
                )
            # starter_core (gonferzika, GitHub PR #7): more guaranteed starting cards after the signature cards.
            if "starter_core" not in row:
                continue
            core = row["starter_core"]
            if not isinstance(core, list) or not all(
                isinstance(name, str) for name in core
            ):
                problems.append(
                    f"{c['name']}: starter_core must be a list of card names"
                )
                row["starter_core"] = []
                continue
            missing = [name for name in core if name not in game.BY_NAME]
            if missing:
                problems.append(
                    f"{c['name']}: unknown starter_core cards {', '.join(missing)}"
                )
                row["starter_core"] = [name for name in core if name in game.BY_NAME]
    run("cards_installed", game=game)


def ui_content_json():
    """The parts of content.json Python builds, after mods changed them (tools/build_android.py makes the same keys)."""
    import content

    artifacts, artifact_info = relic_ui()
    import relic_fusions

    fusions = {
        k: dict(
            pieces=list(relic_fusions.RECIPES[k]),
            needed=relic_fusions.NEEDED.get(k, len(relic_fusions.RECIPES[k])),
        )
        for k in MOD_FUSIONS
        if k in relic_fusions.RECIPES
    }
    import mod_events  # in-duel events checked now; the mods' duel feats for the coin lists (user 2026-12-09)
    import mod_feats

    boss_intros = mod_events.ui_data()
    coin_rules = mod_feats.ui()
    return json.dumps(
        dict(
            characters=content.CHARACTERS,
            playable=display_order(content),
            packs=content.PACKS,
            modCoinRules=coin_rules,
            modBossIntros=boss_intros,
            modProblems=problems,
            blockCards=block_results,
            relicUi=dict(
                artifacts=artifacts, artifactInfo=artifact_info, fusions=fusions
            ),
            modCurses={k: list(v) for k, v in content.CURSES.items()},
            curseIcons=CURSE_ICONS,
            levelTexts={str(k): v for k, v in level_texts().items()},
            modModes=__import__("mod_modes").ui(),
        ),
        ensure_ascii=False,
    )
