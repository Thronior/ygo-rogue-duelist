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
from game_types import Card, Profile, Rng, Run

ROOT = game_path.ROOT
# Caches: the mods/enabled.json list ([{name, package, trusted, ...}]) and the loaded hooks modules.
# Stack frames kept in the traceback of a mod problem (the Mods window shows these texts).
TRACE_FRAMES = 3
_enabled = None
_modules = None
# Texts of everything that went wrong while reading mods; shown in the Mods window (ui_content_json: modProblems).
problems = []


def enabled():
    """The enabled mods (mods/enabled.json), read once; an empty list when there are none."""
    global _enabled
    if _enabled is None:
        path = ROOT / "mods/enabled.json"
        _enabled = json.loads(path.read_text(encoding="utf8")) if path.exists() else []
    return _enabled


def _hook_modules():
    """[(mod entry, imported hooks module)] for every trusted mod that has a hooks.py; imported once."""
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
                    f"{mod['name']}: hooks.py failed to load.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
                )
    return _modules


def run(point, **context) -> None:
    """Calls on_<point>(**context) in every trusted mod, in load order. A failing hook is reported, not fatal."""
    if not enabled():
        return
    for mod, module in _hook_modules():
        hook = getattr(module, "on_" + point, None)
        if hook is None:
            continue
        try:
            hook(**context)
        except Exception:
            problems.append(
                f"{mod['name']}: on_{point} failed.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
            )


def vetoed(point, **context) -> bool:
    """True when a trusted mod's on_<point>(**context) returns False (a failing hook is reported and does not veto)."""
    if not enabled():
        return False
    for mod, module in _hook_modules():
        fn = getattr(module, "on_" + point, None)
        if fn is None:
            continue
        try:
            if fn(**context) is False:
                return True
        except Exception:
            note = f"{mod['name']}: on_{point} failed.\n{traceback.format_exc(limit=3)}"
            if note not in problems:
                problems.append(note)
    return False


# ---- Commands (code/python/commands.py of a trusted mod; user, 2026-12-11) -------------------------------------------
# A mod with screens of its own (a new game mode, like nguyendu's TCG Expansion modes) needs Python of its own and a save
# of its own. The page sends command('mod:<mod id>:<name>', value); this calls dispatch(name, value, save) in the mod's
# commands.py. save.read(default) and save.write(data) keep one JSON file, saves/mod-<mod id>.json, beside the game's
# save files (so it goes wherever the mods' save goes: the normal save, or the mods' own save). Nothing else of the
# game's save is handed over. A failing command is reported and answered with {"error": ...}; the game carries on.
# Largest mod save ModSave.write accepts, in characters of compact JSON (about 2 MB).
MOD_SAVE_LIMIT = 2_000_000
# Mod id -> its imported commands.py module (imported at its first command).
_command_modules = {}


class ModSave:
    """The save a mod's dispatch() gets: one JSON file, saves/mod-<mod id>.json (save data: the name must stay)."""

    def __init__(self, mod_id) -> None:
        import storage

        self._storage = storage
        self.path = storage.ROOT / f"mod-{mod_id}.json"
        self.written = False

    def read(self, default=None):
        """The saved value, or `default` while nothing is saved."""
        value = self._storage.read(self.path, None) if self.path.exists() else None
        return default if value is None else value

    def write(self, data):
        """Saves `data` (anything JSON holds); ValueError above MOD_SAVE_LIMIT. command() reports the write."""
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
    mod = next((entry for entry in enabled() if entry.get("id") == mod_id), None)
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
                f"{mod['name']}: commands.py failed to load.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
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
            f"{mod['name']}: the command {name} failed.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
        )
        result = {"error": f"{mod['name']}: {name} failed ({error})"}
    return {"result": result, "saved": save.written}


# ---- Characters (characters.json in a mod) --------------------------------------------------------------------------
# mod-merge.js writes mods/characters.json: [{"mod": name, "data": {add, change, loadouts, roster}}] in load order. New
# characters come after every character and opponent of the game (ids follow CHARACTERS, as content.py requires), so
# mods name them by "key". Loadouts 3 and 4 go in c['extra_loadouts'] (character_variants.py).
# Mod characters with no unlock rule (open from the start), the "key" a mod gave each new character -> its id, and the
# character order a mod asked for (see display_order).
ALWAYS_UNLOCKED = set()
CHARACTER_KEYS = {}
roster_order = None
# Values a starting_relic may take besides a relic id.
SPECIAL_RELICS = ("random", "random_archetype", "random_pack_archetype", "none")
# Fields of a character entry the mod loader reads itself and does not copy onto the character record.
NOT_STORED = ("key", "unlock", "playable", "loadouts", "hide_loadouts")
# Fields a mod may change in an existing loadout.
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
    """Raise ValueError if any pack id is not a pack of the game (or a mod's)."""
    missing = [pack for pack in packs if pack not in content.PACK_BY_ID]
    if missing:
        raise ValueError(f"{where} names packs that do not exist: {', '.join(missing)}")


def _own_pack(packs, pack):
    """Starting packs may say "character" for the duelist's own character pack (the Mod Maker writes it, 2026-12-09), so
    a list stays right when the character pack changes."""
    return [pack if listed == "character" else listed for listed in packs]


def _check_relic(content, relic, where) -> bool:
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
        relics = [str(relic_key) for relic_key in row["starting_relic"]]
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
            str(relic_key)
            for relic_key in row["more_starting_relics"]
            if relic_key and relic_key != "none"
        ]
        row["more_starting_relics"] = [
            relic_key
            for relic_key in row["more_starting_relics"]
            if _check_relic(content, relic_key, where)
        ]
    # A missing starting relic: a random one instead.
    if "starting_relic" in row and not _check_relic(
        content, row["starting_relic"], where
    ):
        row["starting_relic"] = "random"


def _add_character(content, raw):
    """Add one new character from a mod's characters.json "add" entry; returns its id (the next free index after CHARACTERS)."""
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
        (
            listed
            for listed in raw.get("starting_packs") or []
            if listed and listed != "character"
        ),
        None,
    )
    if not pack:
        raise ValueError(
            f"{raw.get('name') or key} needs a Character pack: its starting packs open \"the duelist's "
            f'character pack". Pick one in the Mod Maker (Duelists, Character pack)'
        )
    raw = dict(raw, pack=pack)
    character = dict(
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
    character.update(
        {
            entry_key: entry_value
            for entry_key, entry_value in raw.items()
            if entry_key not in NOT_STORED
        }
    )
    character.setdefault("background", "character-select-background.png")
    character["mod_key"] = key
    character["starting_packs"] = _own_pack(character["starting_packs"], pack)
    _check_packs(
        content, [character["pack"], *character["starting_packs"]], character["name"]
    )
    _starting_relics(content, character, character["name"])
    content.normalize_pack_references(character)
    character_id = len(content.CHARACTERS)
    content.CHARACTERS.append(character)
    CHARACTER_KEYS[key] = character_id
    if raw.get("playable", True):
        content.PLAYABLE_IDS.append(character_id)
    # As an opponent (step 5): one deck per tier, by name (data/decks/index.json) or .ydk file name.
    opponent = raw.get("opponent")
    if opponent:
        # Sairox's Mod Studio gives "deck_alternatives" (several decks per tier); the first of each tier is played.
        alternatives = opponent.get("deck_alternatives")
        decks = list(
            opponent.get("decks")
            or [g[0] for g in alternatives if isinstance(g, list) and g]
            if isinstance(alternatives, list)
            else opponent.get("decks") or []
        )
        if len(decks) != 3:
            raise ValueError(
                f"{character['name']} as an opponent needs 3 decks (tiers 1, 2 and 3)"
            )
        index = json.loads(
            (game_path.DATA / "decks/index.json").read_text(encoding="utf8")
        )
        missing = [
            deck
            for deck in decks
            if not (
                game_path.DATA / "decks" / (index.get(deck, deck) + ".ydk")
            ).exists()
        ]
        if missing:
            raise ValueError(
                f"{character['name']} names decks that do not exist: {', '.join(missing)}"
            )
        rows = [
            dict(
                character=character_id, name=character["name"], tier=tier + 1, deck=deck
            )
            for tier, deck in enumerate(decks)
        ]
        content.FIXED_OPPONENTS[str(character_id)] = rows
        content.GAME_DECKS[character_id] = rows
    unlock = raw.get("unlock")
    if unlock:
        # {"metric", "target"} or {"achievement": id} (mod_unlocks.py: the duelist unlocks with that achievement).
        import mod_unlocks

        content.PROGRESSION["unlocks"][str(character_id)] = mod_unlocks.character_rule(
            unlock
        )
        if unlock.get("achievement"):
            mod_unlocks.register("duelist", character_id, character["name"], unlock)
    else:
        content.PROGRESSION["unlocks"][str(character_id)] = dict(
            metric="runs", target=0, description="Available from the beginning"
        )
        ALWAYS_UNLOCKED.add(character_id)
    if raw.get("loadouts"):
        _add_loadouts(content, character_id, raw["loadouts"])
    return character_id


def _add_loadouts(content, cid: int, rows):
    """Add extra loadouts (variants 2 and 3) to character cid; at most character_variants.MAX_LOADOUTS in all."""
    import character_variants

    character = content.CHARACTERS[cid]
    extra = character.setdefault("extra_loadouts", [])
    room = character_variants.MAX_LOADOUTS - 2 - len(extra)
    if len(rows) > room:
        raise ValueError(
            f"{character['name']} can have {character_variants.MAX_LOADOUTS} loadouts at most"
        )
    for raw in rows:
        if not raw.get("name"):
            raise ValueError(f'a loadout of {character["name"]} needs a "name"')
        row = dict(raw)
        row.setdefault(
            "starting_packs",
            [character["pack"]] * 2 + list(row.get("supporting_packs", [])),
        )
        row["starting_packs"] = _own_pack(row["starting_packs"], character["pack"])
        if len(row["starting_packs"]) < 4:
            row["starting_packs"] = (row["starting_packs"] + [character["pack"]] * 4)[
                :4
            ]
        _check_packs(
            content,
            row["starting_packs"],
            f"{character['name']}'s loadout {row['name']}",
        )
        _starting_relics(content, row, f"{character['name']}'s loadout {row['name']}")
        content.normalize_pack_references(row)
        extra.append(row)


# Names of every card in the card database, read once by _check_cards.
_card_names = None


def _check_cards(names, where) -> None:
    """Signature cards are card names; the card pool is not built yet, so they are checked against the card database."""
    global _card_names
    if _card_names is None:
        try:
            _card_names = {
                card["name"]
                for name in ("era-cards", "custom-cards")
                for card in json.loads(
                    (game_path.DATA / f"{name}.json").read_text(encoding="utf8")
                )
            }
        except (OSError, ValueError, KeyError, TypeError):
            _card_names = set()
    known = _card_names
    if not known:
        return
    missing = [card_name for card_name in names if card_name not in known]
    if missing:
        # Left out, and the rest of the change still applies (Spyroking on Discord, Dec 11: a mod could not be used
        # because of "unknown signature cards Speed Magician Girl"); a card renamed after it was picked is the usual cause.
        names[:] = [card_name for card_name in names if card_name in known]
        problems.append(
            f"{where}: unknown signature cards {', '.join(missing)} (left out: no card has that name; "
            "pick them again in the Mod Maker)"
        )


def _change_loadout(content, c, variant, row):
    """A game character's loadout changed by a mod ("change": {"<id>": {"loadouts": {"0" | "1" | "2" | "3": {...}}}}): its
    name, signature cards (names), starting relic and supporting packs (2) or all 4 starting packs.
    """
    unknown = [field for field in row if field not in LOADOUT_FIELDS]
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
    hide = {int(variant) for variant in variants}
    if 0 in hide:
        raise ValueError(f"{c['name']}: the main loadout cannot be hidden")
    if 1 in hide:
        c.pop("alternate", None)
    if c.get("extra_loadouts"):
        c["extra_loadouts"] = [
            row for i, row in enumerate(c["extra_loadouts"]) if i + 2 not in hide
        ]


def apply_characters(content) -> None:
    """Apply mods/characters.json in load order: new characters, changes to existing ones, extra loadouts and roster hiding/order.
    A bad entry is added to `problems` and skipped."""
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

            def change_character(ref=ref, change=change) -> None:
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

            def set_background(ref=ref, value=value) -> None:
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


def content_loaded(content) -> None:
    """Called at the end of content.py: characters from characters.json first, then mods' own hooks."""
    if not enabled():
        return
    try:
        apply_characters(content)
    except Exception:
        problems.append(
            "The characters of a mod could not be added.\n"
            + traceback.format_exc(limit=TRACE_FRAMES)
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
            "The curses of a mod could not be added.\n"
            + traceback.format_exc(limit=TRACE_FRAMES)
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
            + traceback.format_exc(limit=TRACE_FRAMES)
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
            "The modes of a mod could not be read.\n"
            + traceback.format_exc(limit=TRACE_FRAMES)
        )
    run("content_loaded", content=content)


def profile_loaded(profile: Profile) -> None:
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
# Relics a mod added: key -> the name of the mod (named in its problem messages).
# Coins a new mod relic costs when it names no price (a fused one takes its pieces' price instead: install_fusions).
MOD_RELIC_PRICE = 80
MOD_RELICS = {}
# Relics a mod's "change" touched (or gave code to); relic_ui sends their changed entries to the page.
CHANGED_RELICS = set()
# Changed game relics whose picture the mod sets; the others keep the game's (relic_ui).
ART_CHANGED = set()
# Relic keys a mod's "remove" lists: never offered (campaign_expansion); saved runs keep theirs.
REMOVED_RELICS = set()
# Key -> duel Lua of a mod relic (relics/<key>.lua or made from its blocks), or of a game relic a mod replaced.
RELIC_LUA = {}
MOD_RELIC_NO_ART = set()  # added relics that name no picture (relic_ui artAuto)
# Code a mod adds to a game relic ("change" with relics/<key>.lua or "blocks"): it runs beside the relic's own effect, or
# instead of it with "replace": true (the relic's effect kind becomes mod_lua).
EXTRA_RELIC_LUA = {}
# Relic blocks of new and changed relics: their moments outside duels (relic_moment) and their run-wide shop totals
# (relic_amount, {relic: {effect kind: amount}}).
RELIC_BLOCKS = {}
# The run-wide totals those blocks give: {relic: {effect kind: amount}}, only relics that give any (_keep_blocks).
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


def _relic_python(mod, key: str, source) -> None:
    """Runs a relic's Python (relics/<key>.py of a trusted mod) and keeps its functions."""
    namespace = {"__name__": f"mod_relic_{key}"}
    try:
        exec(compile(source, f"{mod}/relics/{key}.py", "exec"), namespace)
        RELIC_PY[key] = namespace
    except Exception:
        problems.append(
            f"{mod}: relics/{key}.py failed to load.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
        )


def install_fusions(content) -> None:
    """Mod fused relics into relic_fusions (their pieces fuse into them like the game's sets), after every relic exists."""
    if not MOD_FUSIONS:
        return
    import relic_fusions

    for key, (pieces, needed) in list(MOD_FUSIONS.items()):
        bad = [
            piece for piece in pieces if piece not in content.ARTIFACTS or piece == key
        ]
        if bad or len(pieces) < 2:
            message = (
                f'{MOD_RELICS.get(key, "A mod")}: the fused relic "{key}" needs 2 or more existing relics to fuse from'
                + (f" ({', '.join(bad)} do not exist)" if bad else "")
            )
            if message not in problems:
                problems.append(message)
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
            costs = sorted(content.ARTIFACTS[piece][1] for piece in pieces)[
                : int(needed or len(pieces))
            ]
            content.ARTIFACTS[key] = (name, sum(costs), text)


def _relic_files():
    """The merged mods/relics.json entries, read once."""
    global _relic_entries
    if _relic_entries is None:
        path = ROOT / "mods/relics.json"
        _relic_entries = (
            json.loads(path.read_text(encoding="utf8"))
            if path.exists() and enabled()
            else []
        )
    return _relic_entries


# Sairox's Mod Studio relics (user, Dec 21): relics.json "studio_effects", [{"kind", "amount", "filter"}], up to 4. A kind
# is any of the game's relic effect kinds (artifact_effects.effect; "archetype_atk" takes an archetype code like "0xf" as
# filter), or the Studio's own "archetype_szone_atk": face-up monsters of the archetype gain `amount` ATK for each monster
# card of it face-up in your Spell & Trap Zone (Crystal Beasts). The game writes this Lua itself, so it needs no trust.
STUDIO_SZONE_ATK = (
    "do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode(EFFECT_UPDATE_ATTACK) "
    "e:SetTargetRange(LOCATION_MZONE,0) e:SetTarget(function(e,c) return c:IsFaceup() and c:IsSetCard({code}) end) "
    "e:SetValue(function(e,c) return {amount}*Duel.GetMatchingGroupCount(function(m) return m:IsFaceup() and "
    "m:IsSetCard({code}) and m:IsOriginalType(TYPE_MONSTER) end,c:GetControler(),LOCATION_SZONE,0,nil) end) "
    "Duel.RegisterEffect(e,0) end"
)


def studio_effects_lua(specs):
    if not specs:
        return ""
    if not isinstance(specs, list) or len(specs) > 4:
        raise ValueError(
            '"studio_effects" is a list of up to 4 {"kind", "amount", "filter"}'
        )
    out = []
    for spec in specs:
        if not isinstance(spec, dict):
            raise ValueError('each of "studio_effects" is {"kind", "amount", "filter"}')
        kind, code = str(spec.get("kind", "")), str(spec.get("filter", ""))
        amount = int(spec.get("amount", 0))
        if not 0 <= amount <= 10000:
            raise ValueError('a studio effect\'s "amount" is 0-10000')
        if kind in ("archetype_atk", "archetype_szone_atk"):
            try:
                n = int(code, 16) if code.lower().startswith("0x") else int(code)
            except ValueError:
                n = 0
            if not 0 < n <= 0xFFFF:
                raise ValueError(
                    f'"{kind}" needs an archetype code like "0xf" as "filter"'
                )
            code = "0x%x" % n
        if kind == "archetype_szone_atk":
            out.append(STUDIO_SZONE_ATK.format(code=code, amount=amount))
            continue
        from artifact_effects import effect

        lua = effect(kind, amount, code)
        if not lua:
            raise ValueError(f'there is no relic effect "{kind}"')
        out.append(lua)
    return "\n".join(out)


def relics_reloaded(content):
    """Adds and changes mod relics (called at the end of content.reload_tuning, after the game's own relics)."""
    entries = _relic_files()
    if not entries:
        return
    from artifact_text import description

    effects = {
        relic_info["effect"]
        for relic_key, relic_info in content.ART_INFO.items()
        if relic_key not in MOD_RELICS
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
                    or not all(isinstance(piece, str) for piece in pieces)
                ):
                    raise ValueError(f'"fused_from" of "{key}" is a list of relic keys')
                if pieces and key.startswith("cursed_"):
                    raise ValueError(
                        f'"{key}" cannot be both a shadow relic and a fused relic'
                    )
                # Effects made of relic blocks (mod_relic_blocks.py): the game writes their Lua, so no code is needed.
                blocks = raw.get("blocks")
                # Sairox's Mod Studio: "studio_effects" (game effect kinds beside the blocks); the game writes their Lua.
                studio = studio_effects_lua(raw.get("studio_effects"))
                effect = (
                    "mod_lua"
                    if key in lua or blocks or studio
                    else str(raw.get("effect", ""))
                )
                if effect not in effects and effect != "mod_lua":
                    raise ValueError(
                        f'the relic "{key}" uses the effect "{effect}", which does not exist'
                    )
                if blocks:
                    import mod_relic_blocks

                    RELIC_LUA[key] = mod_relic_blocks.lua(blocks) + (
                        "\n" + studio if studio else ""
                    )
                    _keep_blocks(key, blocks)
                    raw = dict(
                        raw,
                        description=raw.get("description")
                        or mod_relic_blocks.text(blocks),
                    )
                elif effect == "mod_lua":
                    RELIC_LUA[key] = "\n".join(
                        part for part in (lua.get(key, ""), studio) if part
                    )
                if key in python:
                    _relic_python(mod, key, python[key])
                # Fused relics with no price take their pieces' (install_fusions); others default to MOD_RELIC_PRICE.
                price = int(raw.get("price", 0 if pieces else MOD_RELIC_PRICE))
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
        added = {str(added_raw.get("key", "")) for added_raw in data.get("add", [])}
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
            elif any(
                changed_field in change
                for changed_field in ("amount", "filter", "effect")
            ):
                text = description(key, info, text)
            content.ARTIFACTS[key] = (
                change.get("name", name),
                int(change.get("price", price)),
                text,
            )
            CHANGED_RELICS.add(key)
        REMOVED_RELICS.update(str(relic_key) for relic_key in data.get("remove", []))
    install_fusions(content)
    # Shop fields: rarity, never_for, unlock and levels (mod_shop.py).
    import mod_shop

    mod_shop.relics_loaded(content, entries)


# Duel hints the page reads as relic cues (passives.py, duel.js): one of these plus the relic's place in ART_INFO.
RELIC_ACTED_HINT = 1800000000  # the relic acted: its icon flashes
RELIC_ASKS_HINT = 1850000000  # the relic is about to ask something: its picture shows


def relic_lua(key: str):
    """The mod's Lua code for relic `key`, or '' when it has none."""
    return RELIC_LUA.get(key, "")


def relic_block(owner, code) -> str:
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

    relic_index = list(content.ART_INFO).index(owner)
    return (
        f'{STAT_TAGS}do local Effect=ShadowRelicEffect("{owner}") '
        f'local Relic={{key="{owner}",Flash=function() Duel.Hint(HINT_MESSAGE,0,{RELIC_ACTED_HINT + relic_index}) end,'
        f'Show=function() Duel.Hint(HINT_MESSAGE,0,{RELIC_ASKS_HINT + relic_index}) end,Forecast=ShadowForecast("{owner}")}}\n{code}\nend'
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
# Curse key -> its Lua from mods (blocks and curses/<key>.lua), for new curses and game curses a mod changed.
CURSE_LUA = {}
# Curses a mod added: key -> the name of the mod.
MOD_CURSES = {}
# A curse's icon (user 2026-12-07): a picture in the mod's assets/curses/ ("storm.png") or the name of one of the game's
# curse icons ("reduce-life-points": assets/icons/yugipedia/genres-<name>.png). experience-ui.curseIconFile shows it.
CURSE_ICONS = {}
# A valid "icon" value: a picture file name or a game icon name (letters, digits, - and _).
CURSE_ICON = re.compile(r"^[A-Za-z0-9_-]{1,60}(\.(png|jpe?g|webp|svg))?$")


def _curse_icon(key: str, icon):
    """Check and remember a mod curse's icon (a picture file name or a game icon name); ValueError if the name is not valid."""
    if icon in (None, ""):
        return
    if not isinstance(icon, str) or not CURSE_ICON.match(icon):
        raise ValueError(
            f'the curse "{key}": "icon" is a picture in assets/curses/ ("storm.png") or a game icon name'
        )
    CURSE_ICONS[key] = icon


# Curses a mod removes (never drawn: feedback_update.draw_curses).
REMOVED_CURSES = set()
# Curse keys follow the relic key rule: 2-40 lowercase letters, digits or "_".
CURSE_KEY = RELIC_KEY


def _curse_lua(key: str, blocks, code=""):
    """The Lua of a mod curse: its own code plus the Lua made from its blocks; ValueError if the blocks need the shop or after-duel."""
    import mod_relic_blocks

    if blocks:
        mod_relic_blocks.check(blocks)
        whens = {effect["when"]["k"] for effect in mod_relic_blocks.normalize(blocks)}
        acts = {block["k"] for effect in blocks for block in effect.get("do", [])}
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
        added = {str(added_raw.get("key", "")) for added_raw in data.get("add", [])}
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
            str(removed_key)
            for removed_key in data.get("remove", [])
            if str(removed_key) in content.CURSES
        )


def curse_lua(run: Run):
    """Lua of the run's curses from mods (passives.script). Each in its own block whose effects carry "curse:<key>", so
    the inspection window credits the curse's ATK/DEF changes too (STAT_TAGS)."""
    return (
        [
            f'{STAT_TAGS}do local Effect=ShadowRelicEffect("curse:{curse}") local Curse={{key="{curse}",Forecast=ShadowForecast("curse:{curse}")}}\n{CURSE_LUA[curse]}\nend'
            for curse in run.get("curses", [])
            if curse in CURSE_LUA
        ]
        if CURSE_LUA
        else []
    )


def _keep_blocks(key: str, blocks) -> None:
    """Remember a relic's blocks and the run-wide amounts (passives) they give."""
    import mod_relic_blocks

    RELIC_BLOCKS[key] = blocks
    RELIC_PASSIVES[key] = mod_relic_blocks.passives(blocks)
    if not RELIC_PASSIVES[key]:
        del RELIC_PASSIVES[key]


def _owned(run: Run):
    """The run's relics, the Mirror's copy included (once per copy, like campaign_expansion.amount)."""
    if run.get("challenge_level") == -1:
        return []
    return list(run.get("artifacts") or []) + (
        [run["mirror_copy"]] if run.get("mirror_copy") else []
    )


def _level_blocks(run: Run):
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


def relic_amount(run: Run, kind):
    """campaign_expansion.amount: what the run's mod relics, and its Challenge Level's shop blocks, add to an effect total
    (discount, extra_artifact, gold...)."""
    total = (
        sum(
            RELIC_PASSIVES[relic].get(kind, 0)
            for relic in _owned(run)
            if relic in RELIC_PASSIVES
        )
        if RELIC_PASSIVES
        else 0
    )
    for key in _owned(run) if RELIC_PY else ():
        amount_hook = RELIC_PY.get(key, {}).get("amount")
        if amount_hook:
            try:
                total += int(amount_hook(run, kind) or 0)
            except Exception:
                _relic_py_failed(key, "amount")
    if level_passives():
        import mod_relic_blocks

        total += sum(
            mod_relic_blocks.passives(effects).get(kind, 0)
            for effects in _level_blocks(run)
        )
    return total


def _relic_py_failed(key: str, name) -> None:
    """Report that function `name` of relics/<key>.py raised (once per distinct message)."""
    message = f"{MOD_RELICS.get(key) or 'A mod'}: {name} of relics/{key}.py failed.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
    if message not in problems:
        problems.append(message)


def relic_moment(run: Run, when, rng: Rng | None = None, only=None, item=None) -> None:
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
        hook = RELIC_PY.get(key, {}).get("on_" + when)
        if hook:
            try:
                hook(run, dict(rng=rng, item=item, relic=key))
            except Exception:
                _relic_py_failed(key, "on_" + when)
    if level_passives() and when != "acquired":
        for effects in _level_blocks(run):
            mod_relic_blocks.apply_campaign(effects, when, run, rng)


def item_bought(run: Run, item, rng: Rng | None = None) -> None:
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

    artifacts, artifact_info = {}, {}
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
        # What the relic does to monster stats, read from its Lua once per mod load (relic_stats.py; user, Dec 22): the
        # deck builder counts it with no code from the mod. stats: an added relic's whole Lua; modStats: code a mod adds
        # to a game relic (the game's own effect keeps the game's numbers).
        try:
            import relic_stats

            found = (
                relic_stats.detect(relic_stats.relic_lua(key))
                if key in MOD_RELICS
                else (
                    relic_stats.detect(relic_block(key, EXTRA_RELIC_LUA[key]))
                    if EXTRA_RELIC_LUA.get(key)
                    else None
                )
            )
            if found:
                info["stats" if key in MOD_RELICS else "modStats"] = found
        except Exception:
            pass
        artifacts[key], artifact_info[key] = list(content.ARTIFACTS[key]), info
    return artifacts, artifact_info


# ---- Relic weights (weights.json) -----------------------------------------------------------------------------------
# {"categories": {"<id>": {"name", "relics": [keys], "multiplier"}},
#  "relics": {"<key>": number | {"weight": number, "deck": false}},
#  "rules": [{"relic" | "category" | "card_category" | "single", "character" (id or key), "loadout", "card" (+ "per_copy",
#             "max"), "multiplier"}]}   card_category / single rules weigh shop singles (card_factors).
# The deck weighting itself (card categories, relic themes, loadout relics, numbers) is mod_weights.py.
# The factor multiplies each relic's base weight at the end of archetype_relics.offer_weights. "deck": false drops the
# game's own boosts for that relic. A weight of 0 means (almost) never.
# Smallest weight a rule can give a relic: 0 would remove it from the draw entirely.
WEIGHT_FLOOR = 1e-6
# Cache of weight_rules().
_weights = None


def weight_rules():
    """All mods' weights.json merged: {'categories': {...}, 'relics': {key: spec}, 'rules': [...]}; read once."""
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
            for category_id, category in (data.get("categories") or {}).items():
                old = _weights["categories"].get(
                    category_id, dict(relics=[], multiplier=1)
                )
                _weights["categories"][category_id] = dict(
                    name=category.get("name", category_id),
                    relics=old["relics"] + list(category.get("relics", [])),
                    multiplier=float(category.get("multiplier", old["multiplier"])),
                )
            for key, spec in (data.get("relics") or {}).items():
                _weights["relics"][key] = (
                    spec if isinstance(spec, dict) else dict(weight=spec)
                )
            _weights["rules"].extend(
                dict(rule, mod=entry["mod"]) for rule in data.get("rules") or []
            )
    return _weights


def shop_categories(apply) -> None:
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


def _rule_matches(rule, key: str, run: Run, rules):
    """True when a weights.json rule names relic `key` (directly or through its category) and its conditions fit the run."""
    if "relic" in rule and rule["relic"] != key:
        return False
    if "category" in rule and key not in rules["categories"].get(
        rule["category"], {}
    ).get("relics", []):
        return False
    if "relic" not in rule and "category" not in rule:
        return False
    return _rule_conditions(rule, run)


def _rule_conditions(rule, run: Run) -> bool:
    """Check the rule's optional "character" and "loadout" conditions against the run."""
    if "character" in rule:
        ref = str(rule["character"])
        if CHARACTER_KEYS.get(ref, int(ref) if ref.isdigit() else -1) != run.get(
            "character"
        ):
            return False
    if "loadout" in rule and int(rule["loadout"]) != int(run.get("variant") or 0):
        return False
    return True


def _rule_multiplier(rule, run: Run):
    """The rule's multiplier, or None when its "card" condition fails (the card pool lacks the card)."""
    multiplier = float(rule.get("multiplier", 1))
    if "card" in rule:
        copies = (run.get("pool") or []).count(int(rule["card"]))
        if not copies:
            return None
        if rule.get("per_copy"):
            multiplier = 1 + (multiplier - 1) * min(
                copies, int(rule.get("max", copies))
            )
    return multiplier


def relic_factor(key: str, run: Run):
    """The factor mods' weights.json put on relic `key`'s weight for this run (1 when no rule applies)."""
    rules = weight_rules()
    spec = rules["relics"].get(key, {})
    factor = float(spec.get("weight", 1))
    for category in rules["categories"].values():
        if key in category["relics"]:
            factor *= category["multiplier"]
    for rule in rules["rules"]:
        if not _rule_matches(rule, key, run, rules):
            continue
        multiplier = _rule_multiplier(rule, run)
        if multiplier is not None:
            factor *= multiplier
    return max(WEIGHT_FLOOR, factor)


def card_factors(cards, run: Run):
    """{card id: factor} for shop singles from the mods' rules that name a "card_category" (a weight category such as
    "race:Dragon" or "burn") or a "single" card, with the same character / loadout / card conditions as relic rules.
    """
    rules = [
        weight_rule
        for weight_rule in weight_rules()["rules"]
        if "card_category" in weight_rule or "single" in weight_rule
    ]
    if not rules:
        return {}
    import relic_affinity

    out = {}
    for rule in rules:
        if not _rule_conditions(rule, run):
            continue
        multiplier = _rule_multiplier(rule, run)
        if multiplier is None:
            continue
        for card in cards:
            if ("single" in rule and int(rule["single"]) == card["id"]) or (
                "card_category" in rule
                and rule["card_category"]
                in relic_affinity.card_weight_tags(card, raw=True)
            ):
                out[card["id"]] = max(
                    WEIGHT_FLOOR, out.get(card["id"], 1.0) * multiplier
                )
    return out


def relic_weights(weights, run: Run):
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
# Triggers a rule's "when" may name (rules.json); the first ones are duel and run events, then MOMENTS.
# The game's own Challenge Levels end here; a mod level above it always gets a text (a plain one when it names none).
LAST_GAME_LEVEL = 6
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
    """All mods' rules.json merged and checked: {rules, duels, decks, achievements, levels, level_blocks}; read once."""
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

        def add(rule, extra_if=None) -> None:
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
                if spec.get("description") or int(level) > LAST_GAME_LEVEL:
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
                                effect["when"]["k"] in mod_relic_blocks.CAMPAIGN_WHENS
                                or mod_relic_blocks.passives([effect])
                                for effect in mod_relic_blocks.normalize(spec[key])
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
    """Match a number against a condition: {min, max}, a list of allowed values, or one exact value."""
    if isinstance(spec, dict):
        return spec.get("min", value) <= value <= spec.get("max", value)
    if isinstance(spec, list):
        return value in spec
    return value == spec


def _ref_id(ref):
    """A character reference (id or mod key) as an id; None when unknown."""
    ref = str(ref)
    return CHARACTER_KEYS.get(ref, int(ref) if ref.lstrip("-").isdigit() else None)


def _holds(rule, run: Run, ctx, rng: Rng):
    """True when every condition in the rule's "if" fits this run (ctx holds what the trigger knows: opponent, duel, boss)."""
    cond = rule.get("if") or {}
    if "character" in cond:
        refs = (
            cond["character"]
            if isinstance(cond["character"], list)
            else [cond["character"]]
        )
        if run.get("character") not in [_ref_id(ref) for ref in refs]:
            return False
    if "opponent" in cond:
        refs = (
            cond["opponent"]
            if isinstance(cond["opponent"], list)
            else [cond["opponent"]]
        )
        if ctx.get("opponent", run.get("opponent")) not in [
            _ref_id(ref) for ref in refs
        ]:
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
    """Change a number as a rule asks: {set}, {multiply}, {add}, or a plain number to add."""
    if isinstance(spec, dict):
        if "set" in spec:
            return spec["set"]
        if "multiply" in spec:
            return value * float(spec["multiply"])
        return value + spec.get("add", 0)
    return value + spec


# Compiled rule Python: {(mod, file): its apply function (or None)}.
_compiled = {}


def _code(rule, run: Run, info) -> None:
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
            f"{rule['mod']}: {path} failed.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
        )


def _matching(when, run: Run, ctx=None, rng: Rng | None = None):
    """The rules for trigger `when` whose conditions hold for this run."""
    import random

    rules = _rule_files()["rules"] if enabled() else []
    return [
        rule
        for rule in rules
        if rule["when"] == when and _holds(rule, run, ctx or {}, rng or random)
    ]


def run_started(run: Run, rng: Rng | None = None) -> None:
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
        run["pool"].extend(int(card) for card in do.get("cards", []))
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


# Most cards an opening hand may hold after mods' rules (a Deck's largest size).
MAX_OPENING_HAND = 60


def duel_setup(run: Run, lp, enemy_lp, hand0, hand1, rng: Rng | None = None):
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
                int(info[field]) for field in ("lp", "enemy_lp", "hand", "enemy_hand")
            )
        chosen.append(rules_index(rule))
    if chosen:
        run["mod_duel_rules"] = chosen
    else:
        run.pop("mod_duel_rules", None)
    return (
        max(1, lp),
        max(1, enemy_lp),
        max(0, min(MAX_OPENING_HAND, hand0)),
        max(0, min(MAX_OPENING_HAND, hand1)),
    )


def rules_index(rule):
    """Position of a rule in the merged rule list; saved in run["mod_duel_rules"] so the duel can find the rules that started it."""
    return _rule_files()["rules"].index(rule)


def _stat_lua(code, amount, mine) -> str:
    """Lua for a field effect with EDOPro effect code `code` (ATK or DEF update) adding `amount` to the player's (mine) or the opponent's monsters."""
    rng = "LOCATION_MZONE,0" if mine else "0,LOCATION_MZONE"
    return (
        f"do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD) e:SetCode({code}) e:SetTargetRange({rng}) "
        f"e:SetValue({int(amount)}) Duel.RegisterEffect(e,0) end"
    )


def duel_lua(run: Run):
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
    for rule_index in run.get("mod_duel_rules") or []:
        if rule_index >= len(rules):
            continue
        rule = rules[rule_index]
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


def master_rule(run: Run):
    """The Master Rule this duel's duel_start rules ask for (1 or 2), or None for the game's own (mobile_backend)."""
    if not enabled() or not run.get("mod_duel_rules"):
        return None
    rules, chosen = _rule_files()["rules"], None
    for rule_index in run["mod_duel_rules"]:
        if rule_index < len(rules) and (rules[rule_index].get("do") or {}).get(
            "master_rule"
        ) in (1, 2):
            chosen = rules[rule_index]["do"]["master_rule"]
    return chosen


def duel_ended(
    run: Run, won, boss, duel_number, opponent, rng: Rng | None = None, final_blow=None
) -> None:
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


def run_over(run: Run):
    """The run_won / run_lost moment: the run is complete or lost, and this loop has not had its moment yet.
    update_profile runs after every won duel and every purchase, so without this run_won fired after each duel win and
    run_lost after each purchase (GitHub PR #8 review, 2026-12-14; the once-per-loop guard follows gonferzika's PR #8).
    An Endless run has one moment per loop: the first of complete / game over in that loop.
    """
    return run.get("stage") in ("complete", "gameover") and run.get(
        "mod_run_over_loop"
    ) != run.get("loop", 0)


def run_ended(run: Run, profile: Profile, won) -> None:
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
    for name, count in (run.pop("mod_counts", None) or {}).items():
        profile["mod:" + name] = int(profile.get("mod:" + name, 0)) + int(count)


def _tiers_of(c):
    """A mod opponent's tiers: characters.json "tiers" (or Mod Studio's "studio_tiers"), else every tier."""
    tiers = c.get("tiers", c.get("studio_tiers"))
    if not isinstance(tiers, list):
        return None
    out = set()
    for t in tiers:
        try:
            out.add(int(t))
        except (TypeError, ValueError):
            pass
    return out or None


def opponent_filter(run: Run, ids, boss):
    """Who may come in this duel, before the screen is drawn (campaign_expansion.route_choices). A mod opponent keeps to
    its "tiers" (1-3; Mod Studio "studio_tiers") and "boss": false (Mod Studio "boss_allowed": false) keeps it out of
    boss duels. Then every trusted mod's on_opponents(run, ids, boss) may take ids out of the list (Sairox's eras, user
    Dec 21). An empty result keeps the list as it was, so a duel always has someone to face.
    """
    if not enabled() or not ids:
        return ids
    import content

    out = list(ids)
    if not run.get("loop"):
        tier = min(3, content.deck_round(run) // 3 + 1)
        kept = []
        for i in out:
            c = (
                content.CHARACTERS[i]
                if isinstance(i, int) and 0 <= i < len(content.CHARACTERS)
                else {}
            )
            if not c.get("mod_key"):
                kept.append(i)
                continue
            tiers = _tiers_of(c)
            if tiers is not None and tier not in tiers:
                continue
            if boss and (c.get("boss") is False or c.get("boss_allowed") is False):
                continue
            kept.append(i)
        out = kept or out
    before = list(out)
    run_hook = globals()["run"]
    run_hook("opponents", run=run, ids=out, boss=boss)
    return out or before


def route_override(run: Run, choices, boss):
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
    """Apply a route rule's "opponents", "add" and "remove" to the list of opponent ids offered."""
    if "opponents" in spec:
        choices = [
            opponent
            for opponent in (_ref_id(ref) for ref in spec["opponents"])
            if opponent is not None
        ]
    choices = choices + [
        opponent
        for opponent in (_ref_id(ref) for ref in spec.get("add", []))
        if opponent is not None and opponent not in choices
    ]
    gone = {_ref_id(ref) for ref in spec.get("remove", [])}
    return [opponent for opponent in choices if opponent not in gone]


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


def route_screen(run: Run, boss):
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


def next_opponents(run: Run):
    """The opponents a rule put on the next screen (do "next_opponent"): {"opponents": [ids], "only": bool} or None."""
    forced = run.get("mod_next_opponents")
    if not isinstance(forced, dict) or not forced.get("opponents"):
        return None
    return forced


def set_next_opponents(run: Run, value, mod="") -> None:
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


def apply_route_rewards(run: Run, screen) -> None:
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


def _card_matches(spec, code) -> bool:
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
        key for key, character_id in CHARACTER_KEYS.items() if character_id == opponent
    ):
        deck = decks.get((str(round_index + 1), ref)) or decks.get(("all", ref))
        if deck:
            return deck
    return None


def level_texts():
    """{Challenge Level: text} that mods rewrite or add (challenges.json)."""
    return _rule_files()["levels"] if enabled() else {}


def achievements(profile: Profile):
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
# Block cards: card kind -> the slot name the randomizer's block library uses for it.
SPELL_SLOTS = {
    "Normal": "s_normal",
    "Quick-Play": "s_quick",
    "Continuous": "s_cont",
    "Equip": "s_equip",
    "Field": "s_field",
    "Ritual": "s_ritual",
}
TRAP_SLOTS = {"Normal": "t_normal", "Continuous": "t_cont", "Counter": "t_counter"}
# Block lists an effect holds: conditions, costs, actions, limits and other blocks.
EFFECT_KEYS = ("conds", "costs", "acts", "limits", "others")
# Built block cards: {card id (str): {script: Lua, desc: text}}, sent to the page (blockCards).
block_results = {}


def card_slot(card: Card):
    """The randomizer slot of a card record: its Spell/Trap kind, or the monster slot (fusion, ritual or main)."""
    if card["type"] == "Spell Card":
        return SPELL_SLOTS.get(card.get("race"), "s_normal")
    if card["type"] == "Trap Card":
        return TRAP_SLOTS.get(card.get("race"), "t_normal")
    return (
        "m_fusion"
        if "Fusion" in card["type"]
        else "m_ritual" if "Ritual" in card["type"] else "m_main"
    )


def block_problem(card: Card, randomizer):
    """Why a block card cannot be built (an unknown block or effect kind), or None."""
    for number, effect in enumerate(card["effects"], 1):
        if effect.get("kind", "activated") not in ("activated", "continuous", "rule"):
            return f'effect {number} has an unknown kind "{effect.get("kind")}"'
        for key in EFFECT_KEYS:
            for piece in effect.get(key, []):
                if (
                    not isinstance(piece, dict)
                    or piece.get("k") not in randomizer.CATEGORIES[key]
                ):
                    return f"effect {number} uses an unknown {key[:-1]} block {piece.get('k') if isinstance(piece, dict) else piece!r}"
        problem = wrap_problem(effect, randomizer)
        if problem:
            return f"effect {number}: {problem}"
    return None


# Coin tosses and die rolls (user 2026-12-08: "blocks for dice rolls and coin tosses that then trigger a new effect
# block"): the randomizer's wrap pieces in "others". The effect's actions are what Heads (or a right call) does;
# "tails_acts" are what Tails (or a wrong call) does; a die's "bands" each run their own actions on a range of results
# ({"lo": 1, "hi": 3, "acts": [...]}). randomizer.lua runs them all; these checks keep a mod's card from breaking.
# Blocks that toss a coin or roll a die around an effect's actions.
WRAPS = ("coin", "call", "dice_mult", "dice_branch")


# A coin block tosses 1 to MOST_COINS coins; a die shows 1 to DIE_FACES.
MOST_COINS = 5
DIE_FACES = 6


def wrap_problem(effect, randomizer):
    """Why an effect's coin/die wrapper cannot be built, or None when it is fine or there is none."""
    wraps = [
        p
        for p in effect.get("others", [])
        if isinstance(p, dict) and p.get("k") in WRAPS
    ]
    if not wraps:
        return None
    if len(wraps) > 1:
        return "it has two coin tosses or die rolls"
    wrap = wraps[0]
    if effect.get("kind", "activated") != "activated":
        return "only an activated effect can toss a coin or roll a die"

    def acts_problem(acts, where):
        if not isinstance(acts, list):
            return f"{where} must be a list of action blocks"
        for act in acts:
            if not isinstance(act, dict) or act.get("k") not in randomizer.ACTS:
                return f"{where} uses an unknown action block {act.get('k') if isinstance(act, dict) else act!r}"
        return None

    def number(v, lo, hi):
        return isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi

    if wrap["k"] in ("coin", "call"):
        if wrap.get("coins") is not None and not number(wrap["coins"], 1, MOST_COINS):
            return "a coin toss tosses 1 to 5 coins"
        if wrap.get("heads") is not None and not number(
            wrap["heads"], 1, wrap.get("coins") or 1
        ):
            return "the Heads needed must be between 1 and the number of coins"
        problem = acts_problem(wrap.get("tails_acts", []), "Tails")
        if problem:
            return problem
        if not effect.get("acts") and not wrap.get("tails_acts"):
            return "the coin toss has nothing to do"
    if wrap["k"] == "dice_branch" and wrap.get("bands") is not None:
        bands = wrap["bands"]
        if not isinstance(bands, list) or not bands:
            return "the die roll needs at least one range of results"
        for band in bands:
            if (
                not isinstance(band, dict)
                or not number(band.get("lo"), 1, DIE_FACES)
                or not number(band.get("hi"), band.get("lo") or 1, DIE_FACES)
            ):
                return "each range of the die needs a low and a high result from 1 to 6 (low first)"
            problem = acts_problem(
                band.get("acts", []), f"the die's {band['lo']}-{band['hi']}"
            )
            if problem:
                return problem
            problem = band_extras_problem(
                band, randomizer, f"the die's {band['lo']}-{band['hi']}"
            )
            if problem:
                return problem
        seen = [
            result for band in bands for result in range(band["lo"], band["hi"] + 1)
        ]
        if len(seen) != len(set(seen)):
            return "two ranges of the die share a result"
    elif wrap["k"] == "dice_branch" and len(effect.get("acts", [])) not in (1, 2):
        return "a die roll without ranges needs 1 or 2 actions (1-3 runs the first, 4-6 the second)"
    if wrap["k"] == "dice_mult" and not effect.get("acts"):
        return "the die has no action whose amount it multiplies"
    return None


def band_extras_problem(b, randomizer, where):
    """A die range's own costs and limits (Dec 8): only the costs that work while the effect resolves
    (randomizer.BAND_COSTS), and the limits once per turn/Duel and the three locks."""
    costs, limits = b.get("costs", []), b.get("limits", [])
    if not isinstance(costs, list) or not isinstance(limits, list):
        return f"{where}: its costs and limits must be lists of blocks"
    for piece in costs:
        block_key = piece.get("k") if isinstance(piece, dict) else piece
        if block_key not in randomizer.BAND_COSTS:
            return (
                f"{where} uses the cost {block_key!r}, which a die result cannot pay (it can: "
                + ", ".join(randomizer.BAND_COSTS)
                + ")"
            )
        if "{n}" in randomizer.COSTS[block_key].get("text", "") and not (
            isinstance(piece.get("n"), int)
            and not isinstance(piece.get("n"), bool)
            and piece["n"] > 0
        ):
            return f"{where}: the cost {block_key!r} needs a number above 0"
    limit_keys = [
        piece.get("k") if isinstance(piece, dict) else piece for piece in limits
    ]
    allowed = {*randomizer.BAND_ONCE, *randomizer.BAND_LOCKS}
    for block_key in limit_keys:
        if block_key not in allowed:
            return (
                f"{where} uses the limit {block_key!r}; a die result can use: "
                + ", ".join(sorted(allowed))
            )
    if (
        len(set(limit_keys)) != len(limit_keys)
        or sum(block_key in randomizer.BAND_ONCE for block_key in limit_keys) > 1
    ):
        return f"{where} repeats a limit or has both once per turn and once per Duel"
    return None


def band_acts(effect):
    """A die with ranges and no actions of its own: the effect's actions become the ranges' actions (each once). The
    game runs only the ranges' actions, but takes the effect's actions for its targets ("Target 1 monster ...; roll a
    six-sided die"), its categories and its text."""
    wrap = next(
        (
            piece
            for piece in effect.get("others", [])
            if isinstance(piece, dict)
            and piece.get("k") == "dice_branch"
            and piece.get("bands")
        ),
        None,
    )
    if not wrap or effect.get("acts"):
        return effect
    acts = []
    for band in wrap["bands"]:
        for act in band.get("acts", []):
            if act not in acts:
                acts.append(act)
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
            block
            for block in acts
            if isinstance(block, dict) and block.get("k") in randomizer.AURAS
        ]
        if (
            effect.get("kind", "activated") != "activated"
            or not always
            or len(always) == len(acts)
        ):
            out.append(effect)
            continue
        out.append({**effect, "acts": [block for block in acts if block not in always]})
        out.append(
            {"kind": "continuous", **{key: [] for key in EFFECT_KEYS}, "acts": always}
        )
    return out


def card_frame(card: Card):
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


def summon_spec(card: Card, spec, game, randomizer):
    """Fusion Materials and a Ritual Spell's monster, as the Mod Maker sets them (user, Dec 10: "allow players to choose
    which materials or ritual spells have to be used to summon them"). Materials use words in the mod ({"k": "race", "v":
    "Dragon"}) and engine numbers in the script; each gets its card text, as randomized Fusions. Returns a problem or None.
    """
    if spec["frame"] == "fusion":
        materials = []
        for material in card.get("materials") or []:
            kind, value = material.get("k"), material.get("v")
            if kind == "code":
                found = (
                    game.BY_ID.get(int(value)) if str(value or "").isdigit() else None
                )
                if not found:
                    return f"its Fusion Material {value!r} is not a card"
                materials.append(
                    {"k": "code", "v": int(found["id"]), "text": f'"{found["name"]}"'}
                )
            elif kind == "race" and (
                value in randomizer.RACES or isinstance(value, int)
            ):
                name = (
                    value
                    if isinstance(value, str)
                    else next(
                        (
                            known_name
                            for known_name, bit in randomizer.RACES.items()
                            if bit == value
                        ),
                        str(value),
                    )
                )
                materials.append(
                    {
                        "k": "race",
                        "v": randomizer.RACES.get(value, value),
                        "text": f"1 {name} monster",
                    }
                )
            elif kind == "attr" and (
                value in randomizer.ATTRIBUTES or isinstance(value, int)
            ):
                name = (
                    value
                    if isinstance(value, str)
                    else next(
                        (
                            known_name
                            for known_name, bit in randomizer.ATTRIBUTES.items()
                            if bit == value
                        ),
                        str(value),
                    )
                )
                materials.append(
                    {
                        "k": "attr",
                        "v": randomizer.ATTRIBUTES.get(value, value),
                        "text": f"1 {name} monster",
                    }
                )
            elif kind in ("normal", "low", "high", "effect"):
                materials.append(
                    {
                        "k": kind,
                        "text": {
                            "normal": "1 Normal Monster",
                            "low": "1 Level 4 or lower monster",
                            "high": "1 Level 5 or higher monster",
                            "effect": "1 Effect Monster",
                        }[kind],
                    }
                )
            # An archetype and "a card, or a Fusion Monster that mentions it" (itch.io, Dec 11: "Elemental HERO Nova
            # Master" and the Neos Fusions). mod-merge.js normalizeCard gave the archetype its set code ("set").
            elif (
                kind == "arch"
                and str(value or "").strip()
                and isinstance(material.get("set"), int)
            ):
                materials.append(
                    {
                        "k": "arch",
                        "v": material["set"],
                        "text": f'1 "{str(value).strip()}" monster',
                    }
                )
            elif kind == "mentions":
                found = (
                    game.BY_ID.get(int(value)) if str(value or "").isdigit() else None
                )
                if not found:
                    return f"its Fusion Material {value!r} is not a card"
                materials.append(
                    {
                        "k": "mentions",
                        "v": int(found["id"]),
                        "text": f'"{found["name"]}" (or 1 Fusion Monster that mentions it)',
                    }
                )
            else:
                return f"its Fusion Material {material!r} is not one the game knows"
        if len(materials) < 2:
            return "a Fusion Monster needs at least 2 Fusion Materials"
        spec["materials"] = materials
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
                    band_problem
                    for band in piece.get("bands") or []
                    if isinstance(band, dict)
                    for band_problem in [walk(band.get("acts"))]
                    if band_problem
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


def block_card_text(card: Card, spec, randomizer):
    """The card's text when the mod leaves it empty: its Fusion Materials or Ritual line first, as the game's own cards."""
    lines = []
    if spec.get("materials"):
        lines.append(randomizer._materials_text(spec["materials"]))
    if spec.get("ritual_for"):
        first = spec["effects"][0] if spec["effects"] else {}
        parts = {
            category: first.get(category, []) for category in randomizer.CATEGORIES
        }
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
    return "\n".join(line for line in lines if line)


def build_block_cards(game) -> None:
    """Give every mod card listed in mods/block-cards.json its Lua and text from its effect blocks (no mod code runs);
    a card that cannot be built is reported in `problems` and gets no effect."""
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
                    "kind": effect.get("kind", "activated"),
                    **{
                        field: [
                            block
                            for block in effect.get(field, [])
                            if not (isinstance(block, dict) and not block.get("k"))
                        ]
                        for field in EFFECT_KEYS
                    },
                }
                for effect in card.get("effects") or []
            ],
        )
        spec["effects"] = [
            band_acts(effect) for effect in split_always_on(spec["effects"], randomizer)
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
                {
                    field: value
                    for field, value in spec.items()
                    if field != "ritual_monster"
                }
            )
            text = card["desc"] or block_card_text(card, spec, randomizer)
        except Exception:
            problems.append(
                f"{card['name']} ({cid}): its effect blocks could not be built.\n{traceback.format_exc(limit=TRACE_FRAMES)}"
            )
            continue
        card["desc"] = text
        block_results[str(cid)] = dict(script=script, desc=text)


def cards_installed(game) -> None:
    """Called by campaign_expansion.install once the card pool exists: block cards first, then mods' own hooks."""
    if not enabled():
        return
    try:
        build_block_cards(game)
    except Exception:
        problems.append(
            "Cards made from effect blocks could not be built.\n"
            + traceback.format_exc(limit=TRACE_FRAMES)
        )
    # Signature cards of characters and loadouts a mod added must exist (new_run looks them up by name).
    import content

    for character in content.CHARACTERS:
        # Every duelist: a mod can also change a game duelist's loadouts (main and alternate) and their cards.
        rows = (
            [character]
            + (
                [character["alternate"]]
                if isinstance(character.get("alternate"), dict)
                else []
            )
            + list(character.get("extra_loadouts") or [])
        )
        for row in rows:
            missing = [
                name for name in row.get("cards", []) if name not in game.BY_NAME
            ]
            if missing:
                # The duelist still plays, without them (Spyroking on Discord, Dec 11: a mod could not be used because of
                # "unknown signature cards Speed Magician Girl"); a card renamed after it was picked is the usual cause.
                row["cards"] = [
                    name for name in row.get("cards", []) if name in game.BY_NAME
                ]
                problems.append(
                    f"{character['name']}: unknown signature cards {', '.join(missing)} (left out: no card has that name; "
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
                    f"{character['name']}: starter_core must be a list of card names"
                )
                row["starter_core"] = []
                continue
            missing = [name for name in core if name not in game.BY_NAME]
            if missing:
                problems.append(
                    f"{character['name']}: unknown starter_core cards {', '.join(missing)}"
                )
                row["starter_core"] = [name for name in core if name in game.BY_NAME]
    run("cards_installed", game=game)


def ui_content_json():
    """The parts of content.json Python builds, after mods changed them (tools/build_android.py makes the same keys)."""
    import content

    artifacts, artifact_info = relic_ui()
    import relic_fusions

    fusions = {
        key: dict(
            pieces=list(relic_fusions.RECIPES[key]),
            needed=relic_fusions.NEEDED.get(key, len(relic_fusions.RECIPES[key])),
        )
        for key in MOD_FUSIONS
        if key in relic_fusions.RECIPES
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
            modCurses={key: list(value) for key, value in content.CURSES.items()},
            curseIcons=CURSE_ICONS,
            levelTexts={str(key): value for key, value in level_texts().items()},
            modModes=__import__("mod_modes").ui(),
        ),
        ensure_ascii=False,
    )
