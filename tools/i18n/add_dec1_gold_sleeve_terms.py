"""The Solid Gold card sleeve (user, 2026-12-01: "Add a full gold sleeve and lock it behind making 100T in shadowbetting"):
its name and unlock text in the 8 game languages. "100T" is Shadow Betting's own number format (idle-bets-model.js fmt),
kept as it is. Shadow Betting's name follows add_nov29b_shadow_betting_terms.py (シャドウ・ベッティング, 섀도 베팅, 暗影赌局).
The debug Infinite money option is deliberately not translated: only the secret cheat mode shows it. Existing translations
are never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Solid Gold": (
        "Massives Gold",
        "Oro macizo",
        "Or massif",
        "Oro massiccio",
        "Ouro maciço",
        "純金",
        "순금",
        "纯金",
    ),
    "Earn 100T in Shadow Betting.": (
        "Verdiene 100T in Shadow Betting.",
        "Gana 100T en Shadow Betting.",
        "Gagnez 100T dans Shadow Betting.",
        "Guadagna 100T in Shadow Betting.",
        "Ganhe 100T no Shadow Betting.",
        "シャドウ・ベッティングで100Tを稼ぐ。",
        "섀도 베팅에서 100T를 번다.",
        "在暗影赌局中赚到100T。",
    ),
}


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, values in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "Solid Gold card sleeve (Cosmetics, Gallery, Achievements), 2026-12-01",
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
