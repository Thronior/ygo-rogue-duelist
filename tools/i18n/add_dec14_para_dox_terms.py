"""Adds Para and Dox, the two opponents placed on 2026-12-14 from Araw's Tag Force 1 Gate 4 decks (cpu-decks forum review;
user: "the para gate 4 and dox gate 4 decks are for para and dox", Tier 2): their theme texts in every language, with each
language's official card names from data/i18n/cards (Arabic keeps the English card names, as the other opponent themes
do), and their names in the languages that write them in their own script. Existing translations are never overwritten.
After this, run tools/i18n/build_bundles.py (or the release sync). Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TERMS = {
    "Kazejin and Whirlwind Prodigy lead a WIND Tribute deck, while Brain Control steals monsters and Messenger of Peace and Widespread Ruin hold off attackers.": (
        "Kazejin und Wirbelwind-Wunderkind führen ein WIND-Tribut-Deck an, während Gehirnkontrolle Monster stiehlt und Friedensbote und Umfassende Verwüstung Angreifer abwehren.",
        "Kazejin y Prodigio del Torbellino encabezan un deck de Sacrificios de VIENTO, mientras Control Cerebral roba monstruos y Mensajero de la Paz y Ruina Generalizada frenan a los atacantes.",
        "Kazejin et Prodige de l'Ouragan mènent un deck de Sacrifices VENT, pendant que Contrôle Cérébral vole des monstres et que Messager de Paix et Ruines Étendues repoussent les attaquants.",
        "Kazejin e Prodigio del Turbine guidano un Deck di Tributi VENTO, mentre Controllo della Mente ruba mostri e Messaggero di Pace e Rovine Diffuse fermano gli attaccanti.",
        "Kazejin e Prodígio do Remoinho de Vento lideram um deck de Tributos de VENTO, enquanto Controle Cerebral rouba monstros e Mensageiro da Paz e Ruína Generalizada seguram os atacantes.",
        "「風魔神－ヒューガ」と「暴風小僧」が率いる風属性のアドバンス召喚デッキ。「洗脳－ブレインコントロール」で相手のモンスターを奪い、「平和の使者」と「万能地雷グレイモヤ」で攻撃を防ぐ。",
        '"풍 마신－휴가"와 "폭풍 소승"이 이끄는 바람 속성 제물 소환 덱입니다. "세뇌－브레인 컨트롤－"로 몬스터를 빼앗고, "평화의 사자"와 "만능지뢰 회색안개"로 공격을 막습니다.',
        "「风魔神-修迦」和「暴风小僧」带领风属性上级召唤卡组，「洗脑」夺取对方怪兽，「和平使者」和「万能地雷 阔剑式」挡住攻击。",
        "「風魔神－胡卡」和「暴風小子」帶領風屬性升級召喚牌組，「洗腦」奪取對方怪獸，「和平使者」和「萬能地雷闊劍式」擋住攻擊。",
        "يقود Kazejin وWhirlwind Prodigy مجموعة استدعاء بالتضحية من الرياح، بينما يسرق Brain Control الوحوش ويصد Messenger of Peace وWidespread Ruin المهاجمين.",
    ),
    "Suijin and Sanga of the Thunder arrive through Tribute Doll and Unshaven Angler, Soul Exchange feeds them the opponent's monsters, and Messenger of Peace and Widespread Ruin hold off attackers.": (
        "Suijin und Sanga des Donners kommen mit Tributpuppe und Bärtiger Anglerfisch ins Spiel, Seelentausch opfert dafür die Monster des Gegners, und Friedensbote und Umfassende Verwüstung wehren Angreifer ab.",
        "Suijin y Sanga del Trueno llegan con Muñeco del Tributo y Pescador sin Afeitar, Intercambio de Almas sacrifica los monstruos del adversario, y Mensajero de la Paz y Ruina Generalizada frenan a los atacantes.",
        "Suijin et Sanga du Tonnerre arrivent grâce à Poupée de Sacrifice et Baudroie Barbue, Bourse des Âmes sacrifie les monstres adverses, et Messager de Paix et Ruines Étendues repoussent les attaquants.",
        "Suijin e Sanga del Tuono arrivano con Pupazzo da Tributo e Rana-Pescatrice Barbuta, Scambio di Anime offre come Tributo i mostri dell'avversario, e Messaggero di Pace e Rovine Diffuse fermano gli attaccanti.",
        "Suijin e Sanga do Trovão chegam com Boneca Tributo e Xarroco Barbudo, Troca de Almas oferece os monstros do oponente como Tributo, e Mensageiro da Paz e Ruína Generalizada seguram os atacantes.",
        "「水魔神－スーガ」と「雷魔神－サンガ」を「生け贄人形」と「ヒゲアンコウ」で呼び出し、「クロス・ソウル」で相手のモンスターをリリースし、「平和の使者」と「万能地雷グレイモヤ」で攻撃を防ぐ。",
        '"수 마신－스가"와 "번개 마신－썬가"를 "제물 인형"과 "수염 아귀"로 불러내고, "크로스 소울"로 상대 몬스터를 릴리스하며, "평화의 사자"와 "만능지뢰 회색안개"로 공격을 막습니다.',
        "「牲祭人偶」和「髭须鮟鱇」叫出「水魔神-斯迦」和「雷魔神-桑迦」，「灵魂交错」解放对方的怪兽，「和平使者」和「万能地雷 阔剑式」挡住攻击。",
        "「祭品人偶」和「髭嘴安康」叫出「水魔神－斯卡」和「雷魔神－桑卡」，「靈魂交換」解放對方的怪獸，「和平使者」和「萬能地雷闊劍式」擋住攻擊。",
        "يصل Suijin وSanga of the Thunder عبر Tribute Doll وUnshaven Angler، ويضحي Soul Exchange بوحوش الخصم، ويصد Messenger of Peace وWidespread Ruin المهاجمين.",
    ),
}
# Latin-script languages keep the names as they are (no entry needed).
NAMES = {
    "Para": (None, None, None, None, None, "パラ", "파라", "帕拉", "帕拉", "بارا"),
    "Dox": (
        None,
        None,
        None,
        None,
        None,
        "ドックス",
        "독스",
        "多克斯",
        "多克斯",
        "دوكس",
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
                + " added 2026-12-14 (Para and Dox)",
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
