"""Dec 10 (50K survey), committed Dec 15: the browser Fullscreen switch in Settings (mobile.js duelBackgroundSetting).

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.

  python tools/i18n/add_dec15_fullscreen_terms.py [game folder]"""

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
    "Fullscreen": (
        "Vollbild",
        "Pantalla completa",
        "Plein écran",
        "Schermo intero",
        "Tela cheia",
        "全画面表示",
        "전체 화면",
        "全屏",
        "全螢幕",
        "ملء الشاشة",
    ),
    "Hides the browser bars. F11 works too.": (
        "Blendet die Leisten des Browsers aus. F11 geht auch.",
        "Oculta las barras del navegador. F11 también funciona.",
        "Masque les barres du navigateur. F11 fonctionne aussi.",
        "Nasconde le barre del browser. Funziona anche F11.",
        "Oculta as barras do navegador. F11 também funciona.",
        "ブラウザのバーを隠します。F11キーでも切り替えられます。",
        "브라우저 표시줄을 숨깁니다. F11 키도 됩니다.",
        "隐藏浏览器栏。也可以按 F11。",
        "隱藏瀏覽器列。也可以按 F11。",
        "يخفي أشرطة المتصفح. يعمل F11 أيضًا.",
    ),
}
CTX = "Dec 10 (50K survey): the Fullscreen switch in Settings, browsers only (mobile.js fullscreenOffered)"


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
