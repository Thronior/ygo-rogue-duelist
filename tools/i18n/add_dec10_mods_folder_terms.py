"""Dec 10, mod loader (user): "allow players to choose in which directory their mods are installed". The Mods window's
folder buttons (android/web/src/mods/mod-manager.js): "Open mods folder" (never translated before), "Change mods folder…" and
"Default mods folder", in every language.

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

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, ar)
TERMS = {
    "Open mods folder": (
        "Mod-Ordner öffnen",
        "Abrir carpeta de mods",
        "Ouvrir le dossier des mods",
        "Apri la cartella delle mod",
        "Abrir pasta de mods",
        "MODフォルダーを開く",
        "모드 폴더 열기",
        "打开模组文件夹",
        "فتح مجلد التعديلات",
    ),
    "Change mods folder…": (
        "Mod-Ordner ändern…",
        "Cambiar carpeta de mods…",
        "Changer le dossier des mods…",
        "Cambia la cartella delle mod…",
        "Mudar pasta de mods…",
        "MODフォルダーを変更…",
        "모드 폴더 변경…",
        "更改模组文件夹…",
        "تغيير مجلد التعديلات…",
    ),
    "Default mods folder": (
        "Standard-Mod-Ordner",
        "Carpeta de mods predeterminada",
        "Dossier des mods par défaut",
        "Cartella delle mod predefinita",
        "Pasta de mods padrão",
        "標準のMODフォルダー",
        "기본 모드 폴더",
        "默认模组文件夹",
        "مجلد التعديلات الافتراضي",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "Dec 10, Mods window: the mods folder buttons"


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
    main()
