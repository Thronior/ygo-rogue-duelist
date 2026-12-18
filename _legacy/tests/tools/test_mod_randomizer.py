"""Card randomizer mods (randomizer.json, mod_randomizer.py; user, 2026-12-09): a mod's settings reach the cards the game
makes, bad values are reported and the game keeps its own, and settings that break the randomizer are undone.

Each case merges a mod into the game's real campaign files with the real loader (android/web/mod-merge.js patchCampaign),
writes them to a temporary folder and runs the campaign's randomizer there (a fresh Python per case: settings are read once).

  python/python.exe -B tools/tests/test_mod_randomizer.py      (run tools/build_android.py --sync-only first)
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NODE = ROOT / "runtime/ai/node.exe"
PYTHON = ROOT / "python/python.exe"
SEVEN_LEVELS = 6  # an Effect Monster whose Tribute rule needs Level 5+ / 7+ may be raised above the mod's Level 7

MERGE = r"""
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [root,dir,modsFile]=process.argv.slice(1);
const {patchCampaign}=await import(pathToFileURL(path.join(root,'android/web/mod-merge.js')).href);
const enc=new TextEncoder(),problems=[];
const mods=JSON.parse(fs.readFileSync(modsFile,'utf8')).map((m,i)=>({id:'rnd'+i,manifest:{id:'rnd'+i,name:m.name,version:'1'},trusted:false,
 files:new Map(Object.entries(m.files).map(([p,v])=>[p,enc.encode(JSON.stringify(v))]))}));
const files=patchCampaign(JSON.parse(fs.readFileSync(path.join(root,'android/web/campaign-files.json'),'utf8')),mods,problems);
for(const [name,text] of Object.entries(files)){const p=path.join(dir,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,text)}
console.log(JSON.stringify({problems,randomizer:files['mods/randomizer.json']}));
"""

CHECK = r"""
import json, os, random, sys
os.chdir(sys.argv[1]); sys.path.insert(0, sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import mod_hooks, randomizer as R, random_cards as C, mod_randomizer as M
out = dict(problems=list(mod_hooks.problems))
cards = R.make_cards(4242, [(None, None)] * 60)
again = R.make_cards(4242, [(None, None)] * 60)
out['same'] = json.dumps([{k: v for k, v in c.items() if k != 'log'} for c in cards], sort_keys=True, default=str) == \
              json.dumps([{k: v for k, v in c.items() if k != 'log'} for c in again], sort_keys=True, default=str)
out['cards'] = [dict(kind=c['kind'], frame=c.get('frame'), level=c.get('level'), race=c.get('race'), name_from=c.get('name_from'),
                     art_from=c.get('art_from'), desc=c.get('desc', ''), mk=c.get('monster_kind'),
                     keys=sorted({p['k'] for e in (c.get('effects') or [c.get('parts') or {}]) for cat in R.CATEGORIES for p in e.get(cat, [])}))
                for c in cards]
out['booster'] = len(C.draft_booster(7, C.draft_first(0, 0)))
out['values'] = dict(pack=C.PACK_SIZE, pack_info=C.PACK_INFO['size'], shop=C.SHOP_CHANCE, pool=C.RANDOMIZER_POOL,
                     rolled=R.ROLLED_SHARE, deal=R.DEAL_MODE, kinds=dict(R.KIND_WEIGHTS), coin=R.COIN_AMOUNTS, off=sorted(R.BLOCKS_OFF),
                     tails=R.COIN_TAILS)
print(json.dumps(out))
"""


def run(mods):
    """The randomizer of the game with these mods ([{name, files}]): what CHECK prints, and the loader's problems."""
    tmp = Path(tempfile.mkdtemp(prefix="ygo-randomizer-"))
    try:
        (tmp / "mods.json").write_text(json.dumps(mods), encoding="utf8")
        merged = json.loads(
            subprocess.run(
                [
                    str(NODE),
                    "--input-type=module",
                    "-e",
                    MERGE,
                    str(ROOT),
                    str(tmp / "game"),
                    str(tmp / "mods.json"),
                ],
                capture_output=True,
                text=True,
                check=True,
                encoding="utf8",
            )
            .stdout.strip()
            .splitlines()[-1]
        )
        assert merged["problems"] == [], merged["problems"]
        assert json.loads(merged["randomizer"]), (
            "mod-merge.js writes mods/randomizer.json"
        )
        assert (tmp / "game/mod_randomizer.py").exists(), (
            "mod_randomizer.py ships with the campaign files (tools/build_android.py)"
        )
        done = subprocess.run(
            [str(PYTHON), "-B", "-c", CHECK, str(tmp / "game")],
            capture_output=True,
            text=True,
            encoding="utf8",
        )
        assert done.returncode == 0, done.stderr[-3000:]
        return json.loads(done.stdout.strip().splitlines()[-1])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


BEWD = 89631139
# 1. Dealt cards follow a mod's shapes: only Effect Monsters, Dragons, Level 7, no Spirit/Toon/Union, no draw, a name kept out.
shapes = run(
    [
        dict(
            name="Dragon Lords",
            files={
                "randomizer.json": {
                    "appearance": {
                        "pack_size": 5,
                        "shop_chance": 0.5,
                        "copycat_pool": 60,
                    },
                    "shapes": {
                        "kinds": {"spell": 0, "trap": 0},
                        "frames": {"normal": 0, "fusion": 0, "ritual": 0},
                        "types": {"Dragon": 100000},
                        "levels": {"effect": {"7": 100000}},
                        "monster_kinds": {"spirit": 0, "toon": 0, "union": 0},
                    },
                    "blocks": {"blocks": {"draw": 0}},
                    "names": {"exclude": [BEWD]},
                    "dealer": {"rolled_share": 0.5},
                }
            },
        )
    ]
)
assert shapes["problems"] == [], shapes["problems"]
assert shapes["same"], "the same seed still makes the same cards"
cards = shapes["cards"]
assert all(c["kind"] == "monster" for c in cards), [c["kind"] for c in cards]
assert all(c["frame"] in ("effect", "normal") for c in cards)
effect = [c for c in cards if c["frame"] == "effect"]
assert len(effect) >= 50, f"{len(effect)} of 60 are Effect Monsters"
assert sum(c["level"] == 7 for c in effect) >= len(effect) - SEVEN_LEVELS, [
    c["level"] for c in effect
]
assert sum(c["race"] == "Dragon" for c in cards) >= 54, [c["race"] for c in cards]
assert not any(c["mk"] for c in cards), "Spirit, Toon and Union turned off"
assert not any("draw" in c["keys"] for c in cards), (
    "a block turned off is never rolled or dealt"
)
assert not any(c["name_from"] == BEWD for c in cards), "an excluded name is never used"
v = shapes["values"]
assert (v["pack"], v["pack_info"], v["shop"], v["pool"], v["rolled"]) == (
    5,
    5,
    0.5,
    60,
    0.5,
), v
assert shapes["booster"] == 5, "Draft / Tag Random Packs hold the mod's pack size"

# 2. Rolled cards (no real-card deal) follow block weights, coin settings and a block's new wording; a later mod wins;
#    bad values are reported and the game keeps its own.
rolled = run(
    [
        dict(
            name="Burn Mod",
            files={
                "randomizer.json": {
                    "dealer": {"real_cards": False, "rolled_share": 0.2},
                    "blocks": {
                        "blocks": {"damage": 100},
                        "texts": {
                            "damage": "inflict {n} damage to your opponent with a loud bang"
                        },
                    },
                    "effects": {
                        "coin": {
                            "amounts": [1500],
                            "coin_tails": {"none": 0, "skip_turn": 0, "mill_opp_gy": 0},
                        }
                    },
                }
            },
        ),
        dict(
            name="Broken Mod",
            files={
                "randomizer.json": {
                    "appearance": {"pack_size": 99},
                    "shapes": {"kinds": {"monster": -1, "fish": 2}},
                    "blocks": {
                        "blocks": {"no_such_block": 2},
                        "texts": {"draw": "draw {zzz} cards"},
                    },
                    "dealer": {"rolled_share": 0.3, "warp_speed": 1},
                    "colours": {},
                }
            },
        ),
    ]
)
problems = "\n".join(rolled["problems"])
for needle in (
    "Broken Mod: randomizer.json appearance.pack_size",
    "shapes.kinds",
    "no_such_block",
    "{zzz}",
    "warp_speed",
    '"colours"',
):
    assert needle in problems, f"{needle!r} is reported:\n{problems}"
assert "Burn Mod" not in problems, problems
v = rolled["values"]
assert v["deal"] is False and v["rolled"] == 0.3, v
assert v["pack"] == 9, "a bad pack size keeps the game's"
assert v["coin"] == [1500] and v["tails"]["damage"] == 4 and v["tails"]["none"] == 0, v
burn = sum("damage" in c["keys"] for c in rolled["cards"])
assert burn >= 15, f"damage on {burn} of 60 rolled cards (x100 weight)"
assert any("with a loud bang" in c["desc"] for c in rolled["cards"]), (
    "the new wording is the card text"
)

# 3. Settings that together leave the randomizer nothing to make are undone and reported; the cards are the game's.
broken = run(
    [
        dict(
            name="Nothing Left",
            files={
                "randomizer.json": {
                    "shapes": {
                        "kinds": {"monster": 0, "spell": 0, "trap": 0},
                        "frames": {"fusion": 3},
                    }
                }
            },
        )
    ]
)
assert any("Nothing Left" in p or "Randomizer mods" in p for p in broken["problems"]), (
    broken["problems"]
)
assert broken["values"]["kinds"]["monster"] > 1000, "the game's card kinds are back"
assert any(c["kind"] != "monster" for c in broken["cards"])
assert sum(c["frame"] == "fusion" for c in broken["cards"]) < 15, (
    "every setting of the broken set is undone"
)

# 4. A reworded block's translation from the mod (i18n/random/<lang>.json) joins the game's clause table (mod-loader.js).
TRANSLATE = r"""
import path from 'node:path';import {pathToFileURL} from 'node:url';
const web=path.join(process.argv[1],'android/web'),load=f=>import(pathToFileURL(path.join(web,f)).href);
const {patchRandomTable}=await load('mod-randomizer.js'),{translateText}=await load('random-text.js');
const units={'Inflict {n1} damage to your opponent with a loud bang.':'Füge deinem Gegner mit lautem Knall {n1} Schaden zu.'};
const mods=[{files:new Map([['i18n/random/de.json',new TextEncoder().encode(JSON.stringify({units}))]])}];
const table=patchRandomTable({units:{'Draw {n1} cards.':'Ziehe {n1} Karten.'}},'de',mods);
console.log(JSON.stringify([translateText('Inflict 500 damage to your opponent with a loud bang. Draw 2 cards.',table,()=>undefined),
 patchRandomTable({units:{}},'fr',mods).units]));
"""
said, untouched = json.loads(
    subprocess.run(
        [str(NODE), "--input-type=module", "-e", TRANSLATE, str(ROOT)],
        capture_output=True,
        text=True,
        check=True,
        encoding="utf8",
    )
    .stdout.strip()
    .splitlines()[-1]
)
assert said == "Füge deinem Gegner mit lautem Knall 500 Schaden zu. Ziehe 2 Karten.", (
    said
)
assert untouched == {}, "another language keeps its own table"
print(
    f"mod randomizer: ok (Dragons {sum(c['race'] == 'Dragon' for c in cards)}/60, burn {burn}/60 rolled)"
)
