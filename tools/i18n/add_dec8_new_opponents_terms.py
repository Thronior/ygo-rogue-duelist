"""Adds the opponents placed on 2026-12-08 from the Discord decks reviewed that day (Xaddgx's Dandylion, Cats Chasing a
Bird and D.D. Warrior Lady, AngelSad's The Creator): their theme texts in every language, with each
language's official card names from data/i18n/cards (Japanese, Korean and Chinese use the OCG names). Dandylion,
D.D. Warrior Lady and The Creator are card names, which i18n.js translates from the card database; "Cats
Chasing a Bird" is not, so it gets its own translations. Existing translations are never overwritten. After this, run
tools/i18n/build_bundles.py (or the release sync). Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "A Plant deck whose Dandylion and Scapegoat Tokens feed Horn of Heaven, Share the Pain and Creature Swap, while The World Tree grows.": (
        "Ein Pflanzen-Deck, dessen Spielmarken von Löwenzahn-Löwe und Sündenbock Horn des Himmels, Schmerzen teilen und Kreaturentausch füttern, während Der Weltbaum wächst.",
        "Un deck de Plantas cuyos Tokens de Diente de León y Scapegoat alimentan Cuerno de los Cielos, Compartir el Dolor e Intercambio de Criatura, mientras crece El Árbol del Mundo.",
        "Un deck Plante dont les Jetons de Dandelion et de Bouc Émissaire nourrissent Corne du Paradis, Partagez la Douleur et Permutation de Créature, pendant que L'Arbre du Monde grandit.",
        "Un Deck Pianta le cui Pedine di Dente di Leone e Capro Espiatorio alimentano Corno del Paradiso, Dividi la Sofferenza e Scambio-Creature, mentre L'Albero del Mondo cresce.",
        "Um deck de Plantas cujas Fichas de Dente-de-leão e Bode Expiatório alimentam Corneta Celestial, Compartilhar a Dor e Troca de Criaturas, enquanto A Árvore do Mundo cresce.",
        "「ダンディライオン」と「スケープ・ゴート」のトークンが「昇天の角笛」「痛み分け」「強制転移」の糧になり、「世界樹」が育っていく植物族デッキ。",
        '"댄디라이언"과 "희생양"의 토큰이 "승천의 뿔피리", "고통 분담", "강제전이"의 재료가 되고, "세계수"가 자라나는 식물족 덱입니다.',
        "「蒲公英狮」和「替罪羊」的衍生物成为「升天之角笛」「分担痛苦」「强制转移」的养料，「世界树」不断成长的植物族卡组。",
    ),
    "Rescue Cat and Last Will fetch Hand of Nephthys to call Sacred Phoenix of Nephthys, while The Seal of Orichalcos clears the field around it.": (
        "Rettungskatze und Letzter Wille holen Nephthys Butlerin, um Heiliger Phönix von Nephthys zu rufen, während Das Siegel von Orichalcos das Spielfeld um ihn herum leert.",
        "Gato Rescatador y Última Voluntad traen a Mayordoma de Nephtys para llamar a Fénix Sagrado de Nephtys, mientras El Sello de Oricalcos despeja el campo a su alrededor.",
        "Chat Sauveteur et Dernière Volonté amènent Serviteur de Nephtys pour appeler Phœnix Sacré de Nephtys, pendant que Le Sceau d'Orichalque nettoie le Terrain autour de lui.",
        "Gatto da Soccorso e Ultimo Desiderio portano Arcidiacono di Nephtys per chiamare Fenice Sacra di Nephtys, mentre Il Sigillo di Orichalcos ripulisce il Terreno attorno a essa.",
        "Gato de Socorro e Testamento trazem Mão de Nephthys para chamar Fênix Sagrada de Nephthys, enquanto O Selo de Orichalcos limpa o campo ao redor dela.",
        "「レスキューキャット」と「遺言状」が「ネフティスの導き手」を連れてきて「ネフティスの鳳凰神」を呼び、「オレイカルコスの結界」がその周りのフィールドを一掃するデッキ。",
        '"레스큐 캣"과 "유언장"이 "네프티스의 인도하는 손"을 데려와 "네프티스의 봉황신"을 부르고, "오리컬코스의 결계"가 그 주변 필드를 쓸어버리는 덱입니다.',
        "「救援猫」和「遗言状」带来「奈芙提斯之引导者」呼唤「奈芙提斯之凤凰神」，「山铜结界」清理它周围场地的卡组。",
    ),
    "A banishing deck: D.D. Warrior Lady, Bottomless Trap Hole and Nobleman of Crossout remove monsters, Soul Absorption gains LP from it, and Dimension Fusion brings the banished back.": (
        "Ein Verbannungs-Deck: D.D. Kriegerin, Bodenlose Fallgrube und Adliger der Auslöschung entfernen Monster, Seelenübernahme bringt LP dafür, und Dimensionsfusion holt die Verbannten zurück.",
        "Un deck de destierro: D.D. Dama Guerrera, Agujero Trampa Sin Fondo y Noble de Crossout quitan monstruos, Absorción del Alma gana LP con ello y Fusión de Dimensión trae de vuelta a los desterrados.",
        "Un deck de bannissement : Dame Guerrière D.D., Trappe sans Fond et Seigneur de la Suppression retirent des monstres, Absorption de l'Âme en tire des LP, et Fusion Dimensionnelle ramène les bannis.",
        "Un Deck di bandi: Signora Guerriera D.D., Buco Trappola Senza Fine e Nobiluomo dello Scambio rimuovono mostri, Assorbi Anime ne guadagna LP e Fusione Dimensionale riporta indietro i banditi.",
        "Um deck de banir: D.D. Lady Guerreira, Buraco Armadilha Sem Fundo e O Nobre de Crossout removem monstros, Absorção de Alma ganha PV com isso e Fusão de Dimensões traz de volta os banidos.",
        "「異次元の女戦士」「奈落の落とし穴」「抹殺の使徒」がモンスターを除外し、「魂吸収」でLPを得て、「次元融合」が除外されたモンスターを呼び戻す除外デッキ。",
        '"이차원의 여전사", "나락의 함정 속으로", "말살의 사도"가 몬스터를 제외하고, "영혼 흡수"로 LP를 얻으며, "차원 융합"이 제외된 몬스터를 불러오는 제외 덱입니다.',
        "「异次元的女战士」「奈落的落穴」「抹杀之使徒」把怪兽除外，「魂吸收」借此回复基本分，「次元融合」再把被除外的怪兽召回的除外卡组。",
    ),
    "The Creator and The Creator Incarnate bring fallen monsters back, while Metamorphosis turns Fusilier Dragon into Twin-Headed Thunder Dragon.": (
        "Der Schöpfer und Inkarnation des Schöpfers holen gefallene Monster zurück, während Metamorphose Fusilier-Drache, die Doppelmodus-Bestie in Doppelköpfiger Donnerdrache verwandelt.",
        "El Creador y El Creador Encarnado traen de vuelta a los monstruos caídos, mientras Metamorfosis convierte a Dragón Fusilero, la Bestia de Modo Dual en Dragón de Trueno de Cabezas Gemelas.",
        "Le Créateur et Le Créateur Incarné ramènent les monstres tombés, pendant que Métamorphose change Dragon Fusilier, la Bête Bi-Modale en Dragon du Tonnerre à Deux Têtes.",
        "Il Creatore e Il Creatore Incarnato riportano indietro i mostri caduti, mentre Metamorfosi trasforma Drago Fuciliere, la Bestia Versatile in Drago di Tuono Bifronte.",
        "O Criador e Materialização Do Criador trazem de volta os monstros caídos, enquanto Metamorfose transforma Dragão Fuzileiro, a Besta de Dois Modos em Dragão do Trovão de Duas Cabeças.",
        "「創世神」と「創世者の化身」が倒れたモンスターを呼び戻し、「突然変異」が「可変機獣 ガンナードラゴン」を「双頭の雷龍」に変えるデッキ。",
        '"창세신"과 "창세자의 화신"이 쓰러진 몬스터를 다시 불러오고, "돌연변이"가 "가변기수 간나드래곤"을 "두 머리의 썬더 드래곤"으로 바꾸는 덱입니다.',
        "「创世神」和「创世者的化身」把倒下的怪兽带回来，「突然变异」把「可变机兽 炮手龙」变成「双头雷龙」的卡组。",
    ),
}
NAMES = {
    "Cats Chasing a Bird": (
        "Katzen jagen einen Vogel",
        "Gatos persiguiendo a un pájaro",
        "Chats à la poursuite d'un oiseau",
        "Gatti a caccia di un uccello",
        "Gatos perseguindo um pássaro",
        "鳥を追う猫たち",
        "새를 쫓는 고양이들",
        "追鸟的猫群",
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
    fresh = [key for key in (*TERMS, *NAMES) if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "opponent "
                + ("name" if key in NAMES else "theme")
                + " added 2026-12-08 (new opponents)",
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
