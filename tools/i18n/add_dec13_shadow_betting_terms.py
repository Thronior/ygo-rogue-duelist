"""Add the Shadow Betting "duels could not start" message (Dec 13 fix) to the catalog, every UI language and the web bundles."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_bytes,
)  # waits out Windows error 22 on files another process has mapped

EN = "The duels could not start."
CTX = "Shadow Betting minigame: duel engine failed to start (2026-12-13)"
TEXT = {
    "de": "Die Duelle konnten nicht starten.",
    "es": "No se pudieron iniciar los duelos.",
    "fr": "Les duels n'ont pas pu démarrer.",
    "it": "Non è stato possibile avviare i duelli.",
    "pt": "Não foi possível iniciar os duelos.",
    "ja": "デュエルを開始できませんでした。",
    "ko": "듀얼을 시작할 수 없습니다.",
    "zh": "无法开始决斗。",
    "zh-tw": "無法開始決鬥。",
    "ar": "تعذّر بدء المبارزات.",
}


def ui_text(text, lang):
    table = json.loads(text)
    table.setdefault(EN, TEXT[lang])
    return json.dumps(table, ensure_ascii=False, indent=1) + "\n"


def bundle_text(text, lang):
    bundle = json.loads(text)
    bundle["ui"].setdefault(EN, TEXT[lang])
    return json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))


def catalog_text(text):
    rows = json.loads(text)
    if EN not in {r["en"] for r in rows}:
        rows.append({"group": "ui", "en": EN, "kind": "exact", "ctx": CTX})
    return json.dumps(rows, ensure_ascii=False, indent=1) + "\n"


def edits():
    """(relative path, function from old text to new text) for every file this script changes."""
    out = [("data/i18n/catalog.json", catalog_text)]
    for lang in TEXT:
        out.append((f"data/i18n/ui/{lang}.json", lambda t, lang=lang: ui_text(t, lang)))
        out.append(
            (
                f"android/web/public/i18n/{lang}.json",
                lambda t, lang=lang: bundle_text(t, lang),
            )
        )
    return out


def main():
    for rel, fn in edits():
        path = ROOT / rel
        old = path.read_bytes().decode("utf8")
        new = fn(old)
        if new != old:
            write_bytes(path, new.encode("utf8"))
    print("added", EN, "in", len(TEXT), "languages")


if __name__ == "__main__":
    main()
