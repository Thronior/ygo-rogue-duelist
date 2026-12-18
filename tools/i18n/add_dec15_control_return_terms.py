"""Dec 15 (Nori, Discord Dec 14): the End Phase entry for a control change ending (Change of Heart) in the effect chooser
and the chain window label (android/web/src/duel/effect-chooser.js CONTROL_RETURN_HEAD / CONTROL_RETURN_TEXT, engine.js choices),
in every language.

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
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar). "End Phase" uses each language's existing term for it.
TERMS = {
    "Control returns": (
        "Kontrolle kehrt zurück",
        "Se devuelve el control",
        "Le contrôle revient",
        "Il controllo ritorna",
        "O controle retorna",
        "コントロールが戻る",
        "컨트롤이 돌아감",
        "控制权返还",
        "控制權返還",
        "تعود السيطرة",
    ),
    "The effect that took control of this card ends, and it goes back to its owner. Pick this or the card's End Phase effect to choose which happens first.": (
        "Der Effekt, der die Kontrolle über diese Karte übernommen hat, endet, und sie kehrt zu ihrem Besitzer zurück. "
        "Wähle dies oder den End Phase-Effekt der Karte, um festzulegen, was zuerst geschieht.",
        "El efecto que tomó el control de esta carta termina y vuelve a su dueño. "
        "Elige esto o el efecto de End Phase de la carta para decidir qué ocurre primero.",
        "L'effet qui a pris le contrôle de cette carte prend fin, et elle retourne à son propriétaire. "
        "Choisis ceci ou l'effet de End Phase de la carte pour décider ce qui se produit en premier.",
        "L'effetto che ha preso il controllo di questa carta termina e torna al suo proprietario. "
        "Scegli questo o l'effetto della End Phase della carta per decidere cosa accade prima.",
        "O efeito que tomou o controle deste card termina, e ele volta para o dono. "
        "Escolha isto ou o efeito de Fase Final do card para decidir o que acontece primeiro.",
        "このカードのコントロールを得た効果が終わり、持ち主に戻ります。"
        "これかカードのエンドフェイズの効果を選んで、どちらを先に行うかを決めます。",
        "이 카드의 컨트롤을 얻은 효과가 끝나고, 카드는 주인에게 돌아갑니다. "
        "이것 또는 카드의 엔드 페이즈 효과를 골라 어느 쪽이 먼저 일어날지 정하세요.",
        "获得这张卡控制权的效果结束，它回到持有者那边。选择这个或这张卡的结束阶段效果，决定哪一个先发生。",
        "獲得這張卡控制權的效果結束，它回到持有者那邊。選擇這個或這張卡的結束階段效果，決定哪一個先發生。",
        "ينتهي التأثير الذي سيطر على هذه البطاقة، وتعود إلى مالكها. "
        "اختر هذا أو تأثير البطاقة في مرحلة النهاية لتحديد أيهما يحدث أولاً.",
    ),
}
CTX = "Dec 15 (control return): End Phase chooser entry for a control change ending (Change of Heart)"


def add(lang, table):
    """The terms missing from one language's table, added in place. Returns how many."""
    index = LANGS.index(lang)
    fresh = {key: values[index] for key, values in TERMS.items() if key not in table}
    table.update(fresh)
    return len(fresh)


def main():
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        added[lang] = add(lang, table)
        if added[lang]:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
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
