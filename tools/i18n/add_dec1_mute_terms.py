"""User, 2026-12-01: native Android audio reverted; Settings › Sound gets "Mute all sounds" (title already translated),
whose description says other apps keep playing. Existing translations are never overwritten. Run once; running it again
changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Other apps' music and videos keep playing.": (
        "Musik und Videos anderer Apps laufen weiter.",
        "La música y los vídeos de otras apps siguen sonando.",
        "La musique et les vidéos des autres applis continuent.",
        "La musica e i video delle altre app continuano.",
        "Músicas e vídeos de outros apps continuam tocando.",
        "ほかのアプリの音楽や動画は止まりません。",
        "다른 앱의 음악과 동영상이 계속 재생됩니다.",
        "其他应用的音乐和视频会继续播放。",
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
                "ctx": "mobile.js Settings › Sound › Mute all sounds (2026-12-01)",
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
