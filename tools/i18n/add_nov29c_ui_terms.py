"""Adds the 2026-11-29 (c) Discord/itch.io fix strings: the Display setting "Notch Space" (Hambone: keeping the top of
the screen free for phone notches is now optional) and the Shadow Betting achievement's new hint. The hint stays a
vague riddle: losing a run's first duel earns it, Copycat runs included (Voidmaster94), so "the weakest opponent" no
longer fit. Dueling Engine's "View deck" button reuses existing strings. Existing translations are never overwritten.
Running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Notch Space": (
        "Platz für die Notch",
        "Espacio para el notch",
        "Espace pour l'encoche",
        "Spazio per il notch",
        "Espaço para o entalhe",
        "ノッチ用の余白",
        "노치 여백",
        "刘海屏留白",
    ),
    "Keep buttons clear of a phone notch or camera cutout.": (
        "Hält Schaltflächen von der Notch oder Kameraaussparung des Handys fern.",
        "Aleja los botones del notch o del recorte de la cámara del móvil.",
        "Éloigne les boutons de l'encoche ou du découpage de la caméra du téléphone.",
        "Tiene i pulsanti lontani dal notch o dal foro della fotocamera del telefono.",
        "Mantém os botões longe do entalhe ou do recorte da câmera do celular.",
        "ボタンをスマホのノッチやカメラの切り欠きから離します。",
        "버튼이 휴대폰의 노치나 카메라 구멍에 가리지 않게 합니다.",
        "让按钮避开手机的刘海或摄像头挖孔。",
    ),
    "Fall at the very first hurdle.": (
        "Scheitere gleich an der allerersten Hürde.",
        "Tropieza en el primerísimo obstáculo.",
        "Trébuchez dès le tout premier obstacle.",
        "Inciampa al primissimo ostacolo.",
        "Tropece logo no primeiro obstáculo.",
        "最初の関門でつまずく。",
        "첫 관문에서 넘어지세요.",
        "在第一道关卡就栽跟头。",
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
                "ctx": "Notch Space setting and Shadow Betting hint, 2026-11-29",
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
