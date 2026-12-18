"""Discord review 2026-12-07: the Collection's pack window line "30 / 105 cards unregistered · Odds per 9-card pack,
rounded" stayed English (joelyusj: the extractor took the "{0} / {1}" text for a path, fixed in extract_ui_strings.mjs).
i18n.js translates the line part by part at " · ". Existing translations are never overwritten. Run once; running it
again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "{0} / {1} cards unregistered": (
        "pattern",
        (
            "{0} / {1} Karten nicht registriert",
            "{0} / {1} cartas sin registrar",
            "{0} / {1} cartes non enregistrées",
            "{0} / {1} carte non registrate",
            "{0} / {1} cards não registrados",
            "{0} / {1} 枚が未登録",
            "{0} / {1}장 미등록",
            "{0} / {1} 种卡尚未登记",
        ),
    ),
    "Odds per 9-card pack, rounded": (
        "exact",
        (
            "Chancen pro 9-Karten-Pack, gerundet",
            "Probabilidades por sobre de 9 cartas, redondeadas",
            "Chances par paquet de 9 cartes, arrondies",
            "Probabilità per busta da 9 carte, arrotondate",
            "Chances por pacote de 9 cards, arredondadas",
            "9枚入りパックごとの確率（四捨五入）",
            "9장 팩 기준 확률, 반올림",
            "概率按每包 9 张计算，四舍五入",
        ),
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
        for key, (_, values) in TERMS.items():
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
                "kind": TERMS[key][0],
                "ctx": "mobile.js inspectPack registration line (Discord 2026-12-07)",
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
