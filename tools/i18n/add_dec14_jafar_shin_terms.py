"""Adds Jafar Shin, the opponent placed on 2026-12-14 from Araw's "Satyr Spirit Caller Curry deck" (cpu-decks forum
review; the user's swaps, placed at Tier 1): his theme text in every language, with each language's official card names
from data/i18n/cards (Arabic keeps the English card names, as the other opponent themes do), and his name in the
languages that write it in their own script. Existing translations are never overwritten. After this, run
tools/i18n/build_bundles.py (or the release sync). Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TERMS = {
    "A curry stall deck: Mooyan Curry, Bean Soldier and Mystic Tomato hold the line while Final Flame, Just Desserts and Pineapple Blast wear the opponent down.": (
        "Ein Curry-Stall-Deck: Mooyan Curry, Bohnensoldat und Mystische Tomate halten die Stellung, während Ewige Flamme, Gerechte Nachspeisen und Explosionsgranate den Gegner zermürben.",
        "Un deck de bloqueo con curry: Mooyan Curry, Soldado judía y Tomate Místico aguantan mientras Llama Final, Sólo Postres y Piña Explosiva desgastan al adversario.",
        "Un deck de blocage au curry : Mooyan Curry, Soldat Haricot et Tomate Mystique tiennent bon pendant que Flamme Ultime, Desserts Seuls et Ananas Explosif usent l'adversaire.",
        "Un Deck di stallo al curry: Curry di Mooyan, Soldato a Fagiolo e Pomodoro Mistico tengono duro mentre Fiamme Finali, L'hai Voluto tu! e Ananas Esplosivo logorano l'avversario.",
        "Um deck de bloqueio com caril: Caril Mooyan, Soldado Feijão e Tomate Místico seguram a linha enquanto Chama Final, Apenas Sobremesas e Explosão do Ananás desgastam o oponente.",
        "カレーで粘るデッキ。「モウヤンのカレー」「ビーン・ソルジャー」「キラー・トマト」で守りを固め、「火あぶりの刑」「自業自得」「パイナップル爆弾」で相手をじわじわ削る。",
        '카레로 버티는 덱입니다. "모우얀의 카레", "빈 솔저", "킬러 토마토"로 버티는 동안 "화형", "자업자득", "파인애플 폭탄"이 상대를 조금씩 깎아냅니다.',
        "靠咖喱拖延的卡组：「魔族的咖喱」「豌豆战士」「杀人番茄」守住阵线，「火刑」「自业自得」「菠萝爆弹」一点点消耗对手。",
        "靠咖哩拖延的牌組：「魔族的咖哩」「豌豆士兵」「殺手番茄」守住陣線，「火刑」「自作自受」「鳳梨炸彈」一點一點消耗對手。",
        "مجموعة مماطلة بالكاري: تصمد Mooyan Curry وBean Soldier وMystic Tomato بينما تُنهك Final Flame وJust Desserts وPineapple Blast الخصم.",
    ),
}
# Latin-script languages keep the name as it is (no entry needed).
NAMES = {
    "Jafar Shin": (
        None,
        None,
        None,
        None,
        None,
        "ジャファー・シン",
        "자파 신",
        "贾法·辛",
        "賈法·辛",
        "جعفر شين",
    )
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
                + " added 2026-12-14 (Jafar Shin)",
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
