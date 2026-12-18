"""Figgy, Discord 2026-12-01: Shadow Betting's Settings › Sound gets a "Cheer music" switch, whose hint says a full cheer
bar then no longer interrupts the music. Words follow the existing cheer bar translations. Existing translations are
never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Cheer music": (
        "Jubelmusik",
        "Música de ánimo",
        "Musique d'encouragement",
        "Musica del tifo",
        "Música da torcida",
        "応援BGM",
        "응원 음악",
        "欢呼音乐",
    ),
    "When off, a full cheer bar no longer interrupts the music.": (
        "Wenn aus, unterbricht eine volle Jubelleiste die Musik nicht mehr.",
        "Desactivada, la barra de ánimo llena ya no interrumpe la música.",
        "Désactivée, une jauge d'encouragement pleine n'interrompt plus la musique.",
        "Se disattivata, la barra del tifo piena non interrompe più la musica.",
        "Desligada, a barra de torcida cheia não interrompe mais a música.",
        "オフにすると、応援ゲージが満タンになっても音楽が切り替わりません。",
        "끄면 응원 게이지가 가득 차도 음악이 바뀌지 않습니다.",
        "关闭后，欢呼条满时不再打断音乐。",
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
                "ctx": "idle-bets.js Shadow Betting Settings › Sound › Cheer music (2026-12-01)",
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
