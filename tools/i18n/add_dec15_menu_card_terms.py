"""Dec 15 (main menu cards drawn as card pictures): the new lines on the New Run and Tag Duels menu cards, in every
language. "Journey" follows each language's "Return to your saved journey." (Continue); "a friend" follows Draft
Duels' "Challenge a friend."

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
CTX = "Main menu card text (New Run, Tag Duels), drawn on the menu card picture"
TERMS = {
    "Start a new journey": (
        "Beginne eine neue Reise",
        "Empieza una nueva aventura",
        "Commencez un nouveau périple",
        "Inizia un nuovo viaggio",
        "Comece uma nova jornada",
        "新たな旅を始めよう",
        "새로운 여정을 시작하세요",
        "开始新的旅程",
        "開始新的冒險",
        "ابدأ رحلة جديدة",
    ),
    "Team up with a friend.": (
        "Bildet ein Team mit einem Freund.",
        "Forma equipo con un amigo.",
        "Faites équipe avec un ami.",
        "Fai squadra con un amico.",
        "Forme uma dupla com um amigo.",
        "フレンドとチームを組もう。",
        "친구와 팀을 이루세요.",
        "和好友组队。",
        "和好友組隊。",
        "كوّن فريقًا مع صديق.",
    ),
}


def main(base=ROOT):
    added = {}
    for index, lang in enumerate(LANGS):
        path = base / f"data/i18n/ui/{lang}.json"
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
    catalog_path = base / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
