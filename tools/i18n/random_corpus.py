"""Randomized card texts for the translation table of randomized cards (2026-11-29, android/web/src/cards/random-text.js).
Makes cards the way runs and Random Packs do (randomizer.make_card, a fresh deal every POOL cards, like a run's pool)
and writes their English texts: [{"desc", "normal"}] (normal: a Normal Monster, whose text is a real card's own).
  python/python.exe -B tools/i18n/random_corpus.py <cards> <out.json> [seed]
tools/i18n/random_units.mjs turns this into data/i18n/random/units.json."""

import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import randomizer as R

POOL = 1000


def corpus(count, seed):
    rng = random.Random(seed)
    out = []
    while len(out) < count:
        ids = iter(range(R.FIRST_ID, R.FIRST_ID + 9_000_000))
        used = set()
        made = 0
        while made < POOL and len(out) < count:
            batch = R.make_card(random.Random(rng.random()), lambda: next(ids), used)
            made += len(batch)
            for c in batch:
                out.append(
                    {
                        "desc": c.get("desc") or "",
                        "normal": c.get("kind") == "monster"
                        and c.get("frame") == "normal",
                        "label": (c.get("strings") or R._strings(c))[0],
                    }
                )
    return out


if __name__ == "__main__":
    count, path = int(sys.argv[1]), Path(sys.argv[2])
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 20261129
    path.write_text(
        json.dumps(corpus(count, seed), ensure_ascii=False), encoding="utf8"
    )
    print("wrote", count, "cards to", path)
