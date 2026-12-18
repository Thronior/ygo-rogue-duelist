"""Free Duels tournament duels count toward achievements (user, Dec 14: "add an explanation to free duel that it doesn't
unlock achievements except in tournament mode and make it so that tournament mode unlocks achievements").

character_progression.free_tournament_duel credits a duel the player played in a Free Duels tournament like a run's
duel for the per-duel achievements: the "Win a duel with..." duelist unlocks, Duke Devlin's dice and coins and every card
sleeve's one-duel feats and per-duel counts. Run achievements, the no-damage streak, "lost early", hidden coin feats and
cheat-mode profiles stay out. The client sends it only from a finished tournament duel (android/web/mobile.js).
"""

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))  # tools/ helpers (source_text, ...)
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import storage

storage.ROOT = Path(tempfile.mkdtemp())
import achievement_model
import campaign as g
import character_progression as cp
import content
import sleeve_progress

checks = 0


def ok(value, message):
    global checks
    assert value, message
    checks += 1


def rule_char(metric):
    return next(i for i in content.PLAYABLE_IDS[2:] if g.unlock_rule(i)[0] == metric)


def done(p, aid):
    return next(x for x in achievement_model.entries(p) if x["id"] == aid)["done"]


# A 40-card Main Deck with no duplicates and only monsters of one Attribute (not six), no Level 5+ roster.
monsters = [
    c
    for c in g.BY_ID.values()
    if c["data"]["type"] & 1
    and not g.is_extra(c["id"])
    and c.get("attribute") == "EARTH"
    and 0 < c.get("level", 0) <= 4
]
main = [c["id"] for c in monsters[:40]]
opponent = next(i for i, c in enumerate(g.CHARACTERS) if c.get("name") == "Rex Raptor")
metrics = dict(
    kind="sleeve_metrics",
    draws=7,
    field=["Blue-Eyes Ultimate Dragon"],
    summons=3,
    damageTaken=1,
    turn=6,
)
singleton, lp10k = (
    "character:%d" % rule_char("singleton_win"),
    "character:%d" % rule_char("ten_thousand_lp"),
)


def duel(p, won=True, lp=12000, **extra):
    return cp.free_tournament_duel(
        g,
        p,
        dict(
            dict(won=won, lp=lp, events=[metrics], main=main, opponent=opponent),
            **extra,
        ),
    )


# --- A won duel: the "Win a duel with..." unlocks and the sleeve counts -----------------------------------------------
p = storage.profile()
ok(not done(p, singleton) and not done(p, lp10k), "a fresh profile has neither unlock")
r = duel(p)
ok(
    r["counted"] and p.get("singleton_win") == 1 and p.get("ten_thousand_lp") == 1,
    "a won tournament duel counts its one-duel feats",
)
ok(
    done(p, singleton)
    and done(p, lp10k)
    and rule_char("singleton_win") in p["unlocked"],
    "the duelists unlock",
)
ids = {x["id"] for x in r["completed"]}
ok(
    {singleton, lp10k} <= ids and all(not i.startswith("sleeve:") for i in ids),
    "the completed achievements are returned (sleeves toast on their own)",
)
ok(
    {singleton, lp10k} <= {n["id"] for n in p["achievement_notices"]},
    "and wait in the notices like a run's",
)
ok(p["sleeve_stats"].get("draws") == 7, "per-duel sleeve counts add up")
ok(
    not p.get("six_attributes")
    and not p.get("tribute_roster")
    and not p.get("sixty_win"),
    "feats the deck did not meet stay off",
)
beat = next(
    (
        s["rule"]["key"]
        for s in sleeve_progress.SLEEVES
        if s["rule"]["kind"] == "lifetime" and s["rule"]["key"] == "beat:Rex Raptor"
    ),
    None,
)
if beat:
    ok(
        p["sleeve_stats"].get(beat) == 1,
        'a win counts toward "Defeat <duelist>" sleeves',
    )
bueu = next(
    s["id"]
    for s in sleeve_progress.SLEEVES
    if s["rule"]["kind"] == "win_control"
    and s["rule"]["cards"] == ["Blue-Eyes Ultimate Dragon"]
)
ok(
    bueu in p["sleeves_earned"] and bueu in r["sleeves"],
    "a one-duel sleeve feat is earned",
)
before = dict(p["sleeve_stats"])
duel(p)
ok(p["sleeve_stats"].get("draws") == 14, "each duel counts once, never re-credited")

# --- Lost duels, run-only achievements, cheat mode ----------------------------------------------------------------------
q = storage.profile()
duel(q, won=False)
ok(
    not q.get("singleton_win")
    and not q.get("ten_thousand_lp")
    and q["sleeve_stats"].get("draws") == 7,
    "a lost duel counts its counts, not its win feats",
)
ok("lostEarly" not in q["sleeve_stats"], "a lost tournament duel is no run lost early")
ok(not any(k.startswith("boss") for k in q["sleeve_stats"]), "no boss counts")
duel(q, won=True, lp=300)
ok(
    not q.get("clutch_boss")
    and not q.get("champion_win")
    and not q.get("won_as")
    and q["wins"] == 0,
    "run achievements stay out (boss, champion, run wins)",
)
ok("secret_coin_feats" not in q, "hidden coin feats are not touched")
c = storage.profile()
c["cheat_mode"] = True
r = duel(c)
ok(
    r == dict(counted=False, completed=[])
    and not c.get("singleton_win")
    and not c.get("sleeve_stats"),
    "cheat mode: nothing counts",
)
junk = storage.profile()
r = cp.free_tournament_duel(
    g,
    junk,
    dict(won="yes", lp="x9", events="bad", main=[True, "a", None], opponent=True),
)
ok(
    r["counted"] and not junk.get("singleton_win") and not junk.get("ten_thousand_lp"),
    "bad input counts as a lost duel with nothing in it",
)

# --- Wiring: the backend action and the client ---------------------------------------------------------------------------
from source_text import has

backend = (ROOT / "android/mobile_backend.py").read_text(encoding="utf8")
ok(
    has(
        backend,
        "elif action=='free-tournament-duel':",
        "character_progression.free_tournament_duel(g,p,value)",
    ),
    "the backend action",
)
mobile = (ROOT / "android/web/mobile.js").read_text(encoding="utf8")
ok(
    "command('free-tournament-duel'," in mobile
    and mobile.count("command('free-tournament-duel'") == 1,
    "the client sends it from one place",
)
start = mobile.index("async function finishSandbox(winner)")
end = mobile.index("\n}", start)
body = mobile[start:end]
ok(
    "if(sandbox.setup.tournament){" in body
    and body.index("creditFreeTournamentDuel(winner)")
    > body.index("if(sandbox.setup.tournament){"),
    "only a tournament duel the player finished is credited",
)
ok(
    mobile.count("creditFreeTournamentDuel(") == 2,
    "nowhere else (ordinary Free Duels, watched CPU duels)",
)

# --- The explanation, in every language -----------------------------------------------------------------------------------
texts = [
    "Build any deck and duel any opponent. Free Duels don't unlock achievements, except in Tournament mode.",
    "You and a CPU partner against two CPU opponents. Free Duels don't unlock achievements, except in Tournament mode.",
    "The duels you play here count toward achievements.",
]
setup = (
    (ROOT / "android/web/sandbox-setup.js")
    .read_text(encoding="utf8")
    .replace("\\'", "'")
)
tourney = (ROOT / "android/web/cpu-tournament.js").read_text(encoding="utf8")
ok(
    texts[0] in setup
    and texts[1] in setup
    and "Nothing here changes your progress" not in setup,
    "the Free Duels screen says it, solo and Tag",
)
ok(
    f'<p class="t-player-note">{texts[2]}</p>' not in tourney,
    'the size screen has no notes (user, Dec 14: "remove all of this text"); the Free Duels screen says it',
)
for lang in ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"):
    ui = json.loads((ROOT / f"data/i18n/ui/{lang}.json").read_text(encoding="utf8"))
    bundle = json.loads(
        (ROOT / f"android/web/i18n/{lang}.json").read_text(encoding="utf8")
    )["ui"]
    for t in texts:
        ok(ui.get(t) and bundle.get(t) == ui[t], f"{lang}: {t}")
print(f"test_free_tournament_achievements_dec14: {checks} checks passed")
