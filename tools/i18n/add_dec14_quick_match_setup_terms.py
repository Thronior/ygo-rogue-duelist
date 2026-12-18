"""Dec 14 (Quick Match setup): the Draft Quick Match window's note (android/web/src/multiplayer/quick-match.js HINT.draft). Draft Quick
Match is always 1v1 with relics, no starter relics, first to 3 wins (user: "Best of 5, no starting relics, relics on,
1v1"), in every language.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar). "Quick Match" and "starter relics" use each language's existing
# names for them.
TERMS = {
    "Quick Match is always 1v1 with relics, no starter relics, first to 3 wins.": (
        "Schnelles Spiel ist immer 1 gegen 1 mit Relikten, ohne Startrelikte, wer zuerst 3 Siege hat, gewinnt.",
        "La Partida rápida siempre es 1 contra 1 con reliquias, sin reliquias iniciales, gana quien llegue primero a 3 victorias.",
        "La Partie rapide se joue toujours en 1 contre 1 avec reliques, sans reliques de départ, le premier à 3 victoires gagne.",
        "La Partita rapida è sempre 1 contro 1 con reliquie, senza reliquie iniziali, vince chi arriva prima a 3 vittorie.",
        "A Partida rápida é sempre 1 contra 1 com relíquias, sem relíquias iniciais, vence quem chegar primeiro a 3 vitórias.",
        "クイックマッチは常に1対1、レリックあり、初期レリックなし、先に3勝した方の勝ちです。",
        "빠른 매치는 항상 1대1, 유물 사용, 시작 유물 없음, 먼저 3승하는 쪽이 이깁니다.",
        "快速匹配始终为1对1，有遗物，无初始遗物，先赢3场者获胜。",
        "快速配對一律為1對1，有遺物，無初始遺物，先贏3場者獲勝。",
        "المباراة السريعة دائمًا 1 ضد 1 مع الآثار، بلا آثار بداية، ومن يفوز بـ3 أولًا يربح.",
    ),
}
CTX = "Draft Quick Match window note: the fixed room setup (android/web/src/multiplayer/quick-match.js HINT.draft)"


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": CTX,
            }
        )
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
