"""Tag spectators see the players' hand cards (user, 2026-12-08: "Spectators in tag mode should also be able to see the
player hand cards"), in every language: the note on the Tag spectator screen (spectate-ui.js). Draft and Ultimate
Collector keep "Spectators see the field, not the players' hands." (add_dec7_spectate_terms.py).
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

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Spectators see the field and the players' hands.": (
        "exact",
        "spectate-ui.js note on the Tag spectator screen",
        (
            "Zuschauer sehen das Spielfeld und die Hände der Spieler.",
            "Los espectadores ven el campo y las manos de los jugadores.",
            "Les spectateurs voient le terrain et les mains des joueurs.",
            "Gli spettatori vedono il terreno e le mani dei giocatori.",
            "Os espectadores veem o campo e as mãos dos jogadores.",
            "観戦者にはフィールドとプレイヤーの手札が見えます。",
            "관전자는 필드와 플레이어의 패를 볼 수 있습니다.",
            "观战者可以看到场地和玩家的手牌。",
        ),
    ),
}


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, (_, _, values) in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": TERMS[key][0],
                "ctx": TERMS[key][1] + " (2026-12-08)",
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
