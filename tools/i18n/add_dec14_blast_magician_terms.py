"""Adds Blast Magician, the opponent placed on 2026-12-14 from Xaddgx's Blast Magician deck (cpu-decks forum review; user:
"move blast magician to T2"): its theme text in every language, with each language's official card names from
data/i18n/cards (Arabic keeps the English card names, as the other opponent themes do). The opponent's name is a card
name, which i18n.js translates from the card database. Existing translations are never overwritten. After this, run
tools/i18n/build_bundles.py (or the release sync). Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TERMS = {
    "Blast Magician gathers a Spell Counter for every Spell, while Messenger of Peace and Spell Absorption keep it safe and Giant Trunade sends the Spells back to be played again.": (
        "Thaumaturgist der Qualen sammelt für jeden Zauber eine Zaubermarke, während Friedensbote und Zauberabsorbtion ihn schützen und Riesen-Trunade die Zauber zurückholt, um sie erneut zu spielen.",
        "Taumaturgo del Tormento acumula un Contador de Hechizo por cada Hechizo, mientras Mensajero de la Paz y Absorción de Hechizo lo protegen y Tornado Gigante devuelve los Hechizos para jugarlos otra vez.",
        "Le Magicien du Tourment gagne un Compteur Magie pour chaque Magie, pendant que Messager de Paix et Absorption de Magie le protègent et que Tornade Géante renvoie les Magies pour les rejouer.",
        "Mago del Sangue raccoglie un Segnalino Magia per ogni Magia, mentre Messaggero di Pace e Assorbimento Magico lo proteggono e Ritorno Totale riporta le Magie in mano per giocarle di nuovo.",
        "Mago do Sangue junta um Marcador de Magia para cada Magia, enquanto Mensageiro da Paz e Absorção de Magia o protegem e Tornado Gigante devolve as Magias para jogá-las de novo.",
        "「ブラッド・マジシャン－煉獄の魔術師－」は魔法カードが発動するたびに魔力カウンターを貯め、「平和の使者」と「魔法吸収」が守り、「ハリケーン」で魔法カードを手札に戻してもう一度発動する。",
        '"블러드 매지션－연옥의 마술사－"는 마법 카드가 발동할 때마다 마력 카운터를 모으고, "평화의 사자"와 "마법 흡수"가 지키며, "허리케인"으로 마법 카드를 패로 되돌려 다시 발동합니다.',
        "「血魔术师-炼狱的魔术师-」每有魔法卡发动就积累魔力指示物，「和平使者」和「魔法吸收」保护它，「飓风」把魔法卡弹回手卡再发动一次。",
        "「血魔導－煉獄的魔術師－」每有魔法卡發動就累積魔力指示物，「和平使者」和「魔法吸收」保護它，「颶風」把魔法卡彈回手牌再發動一次。",
        "يجمع Blast Magician عداد سحر مع كل بطاقة سحر، بينما يحميه Messenger of Peace وSpell Absorption ويعيد Giant Trunade بطاقات السحر لتُلعب من جديد.",
    ),
}
NAMES = {}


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
        for key, values in (*TERMS.items(), *NAMES.items()):
            if values[index] is not None and key not in table:
                table[key] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in (*TERMS, *NAMES) if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "opponent "
                + ("name" if key in NAMES else "theme")
                + " added 2026-12-14 (Blast Magician)",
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
