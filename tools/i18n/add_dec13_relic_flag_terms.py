"""Dec 13 relic flags (fc040c92d1af): the forced-attack notice on the Battle Phase bar names the monsters that can still
attack (android/web/mobile.js forcedBattleNotice), in every language.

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
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    "{0} can still attack: monsters you control must attack, if able.": (
        "{0} kann noch angreifen: Monster, die du kontrollierst, müssen angreifen, falls möglich.",
        "{0} todavía puede atacar: los monstruos que controlas deben atacar, si pueden.",
        "{0} peut encore attaquer : les monstres que vous contrôlez doivent attaquer, si possible.",
        "{0} può ancora attaccare: i mostri che controlli devono attaccare, se possibile.",
        "{0} ainda pode atacar: os monstros que você controla devem atacar, se possível.",
        "{0}はまだ攻撃できる：自分フィールドのモンスターは可能な限り攻撃しなければならない。",
        "{0}은(는) 아직 공격할 수 있다: 자신 필드의 몬스터는 가능하면 공격해야 한다.",
        "{0}还能攻击：自己场上的怪兽在可以攻击的场合必须作出攻击。",
        "{0}還能攻擊：自己場上的怪獸在可以攻擊的場合必須作出攻擊。",
        "لا يزال بإمكان {0} الهجوم: يجب على الوحوش التي تتحكم فيها أن تهاجم، إن أمكن.",
    ),
}
CTX = "duel phase bar notice naming the monsters that can still attack (mobile.js forcedBattleNotice), flag fc040c92d1af, 2026-12-13"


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
