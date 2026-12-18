"""Card databases: EDOPro's official card databases (a git submodule) plus this game's own rows, combined at build time.

Where the databases come from:
- third_party/BabelCDB: ProjectIgnis/BabelCDB, untouched, pinned to one upstream commit (a git submodule;
  `git submodule status` shows which). It is the April 2025 EDOPro release the CardScripts submodule's first copy
  came from. After cloning the game, run `git submodule update --init --depth 1` once (this tool does it when the
  databases are missing): only the pinned commit, about 6 MB, where the full history is about 180 MB.
- data/custom-cards.json: this game's own cards. The ones in CUSTOM_ROWS also get a row in cards.cdb, so the tools
  that read cards.cdb know them.

What is generated (never edit it by hand; it is not in git):
- runtime/expansions/*.cdb: the upstream databases listed in DATABASES, with the custom rows added to cards.cdb.
  The game's tools read runtime/expansions/cards.cdb (tools/build_android.py, build_content.py, cache_tokens.py,
  archetype_names.py, export_mod_maker_data.py, sleeve_sort_table.py). Nothing reads the other databases at the
  moment; they are written so the folder stays the EDOPro release it always was.

To move to a newer EDOPro version: `git -C third_party/BabelCDB fetch --depth 1 origin <commit>`, check it out, run
this tool and the tools above, and look at what changed in the generated data (data/archetypes.json and the rest).

Usage: py -3 tools/card_databases.py   (writes runtime/expansions)
"""

import json
import shutil
import sqlite3
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = ROOT / "third_party/BabelCDB"
TARGET = ROOT / "runtime/expansions"
DATABASES = (
    "cards.cdb",
    "cards-rush.cdb",
    "cards-skills.cdb",
    "cards-skills-unofficial.cdb",
    "cards-unofficial.cdb",
    "cards-unofficial-new.cdb",
    "goat-entries.cdb",
)
# Custom cards that get a row in cards.cdb: Gate Guardian-F (v0.1.91), whose card picture and archetype the tools
# look up there.
CUSTOM_ROWS = (190000051,)
# OCG and TCG, as EDOPro marks a card legal in both.
OCG_AND_TCG = 3


def ensure_upstream():
    """Checks out the BabelCDB submodule if this clone has not done so yet."""
    if not (UPSTREAM / "cards.cdb").is_file():
        subprocess.run(
            [
                "git",
                "submodule",
                "update",
                "--init",
                "--depth",
                "1",
                "third_party/BabelCDB",
            ],
            cwd=ROOT,
            check=True,
        )


def custom_rows():
    """The (datas, texts) rows of the CUSTOM_ROWS cards, made from data/custom-cards.json."""
    cards = {
        card["id"]: card
        for card in json.loads(
            (ROOT / "data/custom-cards.json").read_text(encoding="utf8")
        )
    }
    rows = []
    for card_id in CUSTOM_ROWS:
        card = cards[card_id]
        data = card["data"]
        # EDOPro packs up to four 16-bit archetype codes into one number, and the Pendulum Scales above the Level.
        setcode = sum(
            code << (16 * index) for index, code in enumerate(data["setcodes"])
        )
        level = data["level"] | data["lscale"] << 24 | data["rscale"] << 16
        datas = (
            card_id,
            OCG_AND_TCG,
            data["alias"],
            setcode,
            data["type"],
            data["attack"],
            data["defense"],
            level,
            int(data["race"]),
            data["attribute"],
            0,
        )
        strings = (list(card["strings"]) + [""] * 16)[:16]
        texts = (card_id, card["name"], card["desc"], *strings)
        rows.append((datas, texts))
    return rows


def _database(name):
    """The bytes runtime/expansions/<name> should have."""
    source = UPSTREAM / name
    if name != "cards.cdb":
        return source.read_bytes()
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / name
        shutil.copyfile(source, path)
        with sqlite3.connect(path) as db:
            for datas, texts in custom_rows():
                db.execute(
                    "INSERT INTO datas VALUES (" + ",".join("?" * len(datas)) + ")",
                    datas,
                )
                db.execute(
                    "INSERT INTO texts VALUES (" + ",".join("?" * len(texts)) + ")",
                    texts,
                )
        db.close()
        return path.read_bytes()


def write():
    """Writes runtime/expansions, leaving unchanged files alone. Returns how many files were written."""
    ensure_upstream()
    TARGET.mkdir(parents=True, exist_ok=True)
    written = 0
    for name in DATABASES:
        content = _database(name)
        path = TARGET / name
        if not path.is_file() or path.read_bytes() != content:
            path.write_bytes(content)
            written += 1
    return written


if __name__ == "__main__":
    print(f"runtime/expansions: {write()} of {len(DATABASES)} databases written")
