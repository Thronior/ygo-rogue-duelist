"""Draft pack summaries after the Dec 13-15 pack changes (Yami Yugi LV cut, Bandit Keith rework, Rebecca clean-up and the
50K survey's Polymerization/Pandemonium moves), in every language. Each is made from a translated summary with the same
Support clause by swapping in the language's own Type and archetype words and the card count, as
add_nov26_loadout_pack_summaries.py does. Never overwrites a translation; a language missing a word is skipped and
reported (it then shows English)."""

import json
import re
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"]
PAT = re.compile(
    r"^Main monster types: (.+?)\. Archetypes: (.+?)\. (Support: .+?\.) (\{0\}|\d+) different cards\. Click to inspect\.$"
)
NEW = [
    "Main monster types: Spellcaster, Warrior, Rock. Archetypes: Chaos, Archfiend, Buster Blader, Dark Magician, Exodia, Magnet Warrior, Toon, Union. Support: Ritual Summoning, Fusion Summoning, removal and control, card draw, Equip Spells, Staples. {0} different cards. Click to inspect.",
    "Main monster types: Machine, Fiend, Rock. Archetypes: Toon, Union. Support: Ritual Summoning, Fusion Summoning, removal and control, card draw, Equip Spells, Staples. {0} different cards. Click to inspect.",
    "Main monster types: Dragon, Zombie, Fiend. Archetypes: Chaos, Gravekeeper. Support: Fusion Summoning, removal and control, LP recovery, card draw, Equip Spells, Staples. {0} different cards. Click to inspect.",
]


def main():
    bad = []
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        if not path.exists():
            continue
        raw = path.read_text(encoding="utf-8-sig")
        table = json.loads(raw)
        for text in NEW:
            if text in table:
                continue
            types, arch, support, count = PAT.match(text).groups()
            types, arch = types.split(", "), arch.split(", ")
            made = None
            for key, value in table.items():
                m = PAT.match(key)
                if not m or m.group(3) != support:
                    continue
                otypes, oarch, _, ocount = m.groups()
                otypes, oarch = otypes.split(", "), oarch.split(", ")
                word = lambda w: table.get(
                    w,
                    (
                        w
                        if lang in ("de", "es", "fr", "it", "pt")
                        and w in ("Horus LV", "Buster Blader")
                        else None
                    ),
                )
                if any(word(w) is None for w in types + arch + otypes + oarch):
                    continue
                sep = next(
                    (
                        s
                        for s in (", ", "、", "，", "، ")
                        if s.join(map(word, otypes)) in value
                    ),
                    None,
                )
                if sep is None:
                    continue
                ot, oa = sep.join(map(word, otypes)), sep.join(map(word, oarch))
                if (
                    value.count(ot) != 1
                    or value.count(oa) != 1
                    or (ocount != count and value.count(ocount) != 1)
                ):
                    continue
                made = (
                    value.replace(ot, sep.join(map(word, types)))
                    .replace(oa, sep.join(map(word, arch)))
                    .replace(ocount, count)
                    if ocount != count
                    else value.replace(ot, sep.join(map(word, types))).replace(
                        oa, sep.join(map(word, arch))
                    )
                )
                break
            if made:
                table[text] = made
            else:
                bad.append((lang, text[:60]))
        indent = 1 if '\n "' in raw[:300] else 2
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=indent) + "\n",
            encoding="utf8",
            newline="\n",
        )
    for b in bad:
        print("NOT MADE", *b)
    print("done", len(bad), "left")


if __name__ == "__main__":
    main()


# Yami Yugi's pack lost its LV monsters (bb5ff250): the new summary is the old one without "LV Monsters", so each language's
# old translation is reused with that one word and its separator taken out.
OLD_YAMI = NEW[0].replace(
    "Exodia, Magnet Warrior", "Exodia, LV Monsters, Magnet Warrior"
)


def yami():
    left = []
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        if not path.exists():
            continue
        raw = path.read_text(encoding="utf-8-sig")
        table = json.loads(raw)
        if NEW[0] in table:
            continue
        old, lv = table.get(OLD_YAMI), table.get("LV Monsters")
        done = False
        if old and lv:
            for sep in (", ", "、", "，", "، "):
                for piece in (sep + lv, lv + sep):
                    if old.count(piece) == 1:
                        table[NEW[0]] = old.replace(piece, "", 1)
                        done = True
                        break
                if done:
                    break
        if not done:
            left.append(lang)
            continue
        indent = 1 if '\n "' in raw[:300] else 2
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=indent) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("yami left:", left)


if __name__ == "__main__":
    yami()
