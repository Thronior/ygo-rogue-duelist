"""Dec 15 (Discord: LittleFadeleaf, Xaddgx): the CPU surrenders after 3 turns under a Yata-Garasu lock
(android/web/src/ai/yata-lock.js) and the hidden coin feat for it (duel_rewards.SECRET 'yata_lock'). The feat's label and hint
show only in the shop's Coin scorecard once found. Card names follow each language's card table.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.

  python tools/i18n/add_dec15_yata_lock_terms.py [game folder]"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TERMS = {
    "{0} surrenders.": (
        "{0} gibt auf.",
        "{0} se rinde.",
        "{0} abandonne.",
        "{0} si arrende.",
        "{0} se rende.",
        "{0}は降参した。",
        "{0}이(가) 항복했다.",
        "{0}投降了。",
        "{0}投降了。",
        "{0} يستسلم.",
    ),
    "Locked down": (
        "Abgeriegelt",
        "Bloqueo total",
        "Verrouillage total",
        "Blocco totale",
        "Bloqueio total",
        "完全ロック",
        "완전 봉쇄",
        "完全封锁",
        "完全封鎖",
        "إغلاق تام",
    ),
    'Make your opponent surrender by keeping them locked with "Yata-Garasu".': (
        "Bringe deinen Gegner zur Aufgabe, indem du ihn mit „Yata-Garasu“ blockierst.",
        'Haz que tu adversario se rinda manteniéndolo bloqueado con "Yata-Garasu".',
        "Pousse ton adversaire à abandonner en le bloquant avec « Yata-Garasu ».",
        'Fai arrendere il tuo avversario tenendolo bloccato con "Yata-Garasu".',
        'Faça seu oponente se render mantendo-o bloqueado com "Yata-Garasu".',
        "「八汰烏」で相手をロックし続けて降参させる。",
        "「야타 까마귀」로 상대를 계속 봉쇄해서 항복시킨다.",
        "用「八汰乌」持续封锁对手，使其投降。",
        "用「八汰烏」持續封鎖對手，使其投降。",
        'اجعل خصمك يستسلم بإبقائه مقيدًا بـ "غراب جارسو".',
    ),
}
CTX = "Dec 15: a toast when the CPU gives up a Yata-Garasu lock (mobile.js cpuGivesUp), and a hidden coin feat label and hint"


def main(base=ROOT):
    base = Path(base)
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
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT)
