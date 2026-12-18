"""Dec 15: merges 冷到零度 C's Traditional Chinese pack 1.1.1 (Discord, #Traditional Chinese Language Pack, "Some fixes";
Thronior: "Thanks will merge") into the built-in zh-tw tables: its corrected and new UI texts, 33 card texts and 90
randomized-card clauses (LP healing wording 回覆 → 回復, 雲端存檔, 給予...).

  python tools/i18n/merge_zh_tw_pack_dec15.py <unzipped pack folder> [game folder]

The pack is data only (mod.json, i18n/zh-tw.json {ui, cards}, i18n/random/zh-tw.json {units}). Its texts win over the
game's; nothing else changes. After this, run tools/i18n/build_bundles.py. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)


def merge(pack, base=ROOT):
    pack, base = Path(pack), Path(base)
    read = lambda p: json.loads(p.read_text(encoding="utf-8-sig"))
    main, rand = read(pack / "i18n/zh-tw.json"), read(pack / "i18n/random/zh-tw.json")
    changed = {}
    for name, part, key in (
        ("ui", main.get("ui", {}), None),
        ("cards", main.get("cards", {}), None),
        ("random", rand.get("units", {}), "units"),
    ):
        path = base / f"data/i18n/{name}/zh-tw.json"
        table = read(path)
        rows = table[key] if key else table
        if name != "ui":
            part = {
                k: v for k, v in part.items() if k in rows
            }  # card ids and clauses the game has
        fresh = {k: v for k, v in part.items() if rows.get(k) != v}
        if fresh:
            rows.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        changed[name] = len(fresh)
    return changed


if __name__ == "__main__":
    print("changed", merge(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ROOT))
