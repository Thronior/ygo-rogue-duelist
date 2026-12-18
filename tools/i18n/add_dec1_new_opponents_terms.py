"""Adds the three Tier 3 opponents the user placed on 2026-12-01, all from Araw's reviewed Discord decks: Daedalus (new
duelist 144, "Deadalus Bomb", the user's picture), Rebecca Hawkins (opponent identity 145, Rescue Rabbits OTK) and Anubis
(opponent identity 146, Pyramid of Light / Skill Drain). Their theme texts go in every language, with each language's
official card names from data/i18n/cards (Japanese, Korean and Chinese use the OCG names). "Daedalus" is short for
Levia-Dragon - Daedalus, so it is not a card name i18n.js finds in the card database; it gets the short form of each
language's card name. Rebecca Hawkins and Anubis are already translated. Existing translations are never overwritten.
Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "A WATER deck whose Levia-Dragon - Daedalus sends A Legendary Ocean to wipe the field, while Fenrir, Aqua Spirit and Dimension Fusion bring it back.": (
        "Ein WASSER-Deck, dessen Leviadrache - Daedalus Ein Legendärer Ozean auf den Friedhof legt, um das Spielfeld zu leeren, während Fenrir, Wassergeist und Dimensionsfusion ihn zurückholen.",
        "Un deck de AGUA cuyo Levia-Dragón - Dédalo manda Un Océano Legendario al Cementerio para arrasar el campo, mientras Fenrir, Espíritu de Aqua y Fusión de Dimensión lo traen de vuelta.",
        "Un deck EAU dont Dragon-Levia - Dédale envoie Océan Légendaire au Cimetière pour raser le Terrain, pendant que Fenrir, L'Esprit de l'Eau et Fusion Dimensionnelle le ramènent.",
        "Un Deck ACQUA il cui Levia-Dragone - Dedalo manda Un Oceano Leggendario al Cimitero per spazzare via il Terreno, mentre Fenrir, Spirito Aqua e Fusione Dimensionale lo riportano indietro.",
        "Um deck de ÁGUA cujo Levia-Dragão - Daedalus envia Um Oceano Lendário ao Cemitério para limpar o campo, enquanto Fenrir, Espírito da Aqua e Fusão de Dimensões o trazem de volta.",
        "「海竜－ダイダロス」が「伝説の都 アトランティス」を墓地へ送ってフィールドを一掃し、「フェンリル」「水の精霊 アクエリア」「次元融合」が呼び戻す水属性デッキ。",
        '"해룡－다이달로스"가 "전설의 도시 아틀란티스"를 묘지로 보내 필드를 쓸어버리고, "펜리르", "물의 정령 아쿠에리어", "차원 융합"이 다시 불러오는 물 속성 덱입니다.',
        "「海龙-泰达路斯」把「传说之都 亚特兰蒂斯」送去墓地清空场地，再由「芬里尔」「水之精灵 阿库艾丽娅」「次元融合」把它召回的水属性卡组。",
    ),
    "A Beast OTK deck: Rescue Cat calls Milus Radiant and Gyaku-Gire Panda, and Last Will brings a second Rescue Cat for the finishing blow.": (
        "Ein Ungeheuer-OTK-Deck: Rettungskatze ruft Milus-Strahler und Gyaku-Gire-Panda, und Letzter Wille holt eine zweite Rettungskatze für den letzten Schlag.",
        "Un deck OTK de Bestias: Gato Rescatador llama a Milus Radiante y Panda Gyaku-Gire, y Última Voluntad trae un segundo Gato Rescatador para el golpe final.",
        "Un deck OTK de Bêtes : Chat Sauveteur appelle Milus Radieux et Panda Gyaku-Gire, et Dernière Volonté amène un second Chat Sauveteur pour le coup de grâce.",
        "Un Deck OTK di Bestie: Gatto da Soccorso chiama Milus il Raggiante e Panda Gyaku-Gire, e Ultimo Desiderio porta un secondo Gatto da Soccorso per il colpo finale.",
        "Um deck OTK de Bestas: Gato de Socorro chama Milus Radiante e Panda Gyaku-Gire, e Testamento traz um segundo Gato de Socorro para o golpe final.",
        "「レスキューキャット」が「ミリス・レディエント」と「逆ギレパンダ」を呼び、「遺言状」が2体目の「レスキューキャット」を連れてきてとどめを刺す獣族ワンキルデッキ。",
        '"레스큐 캣"이 "미리스 레디언트"와 "분노 팬더"를 부르고, "유언장"이 두 번째 "레스큐 캣"을 데려와 마무리하는 야수족 원킬 덱입니다.',
        "「救援猫」呼唤「金毛犼」和「反怒的熊猫」，再由「遗言状」带来第二只「救援猫」完成致命一击的兽族一回合击杀卡组。",
    ),
    "A Sphinx deck: Pyramid of Light calls Andro Sphinx and Sphinx Teleia, Skill Drain lets them attack at once, and A Cat of Ill Omen digs out the Pyramid.": (
        "Ein Sphinx-Deck: Lichtpyramide ruft Androsphinx und Teleia die Sphinx, Kräfte rauben lässt sie sofort angreifen, und Katze des Unglücks gräbt die Pyramide aus.",
        "Un deck de Esfinges: Pirámide de Luz llama a Andro Esfinge y Esfinge Teleia, Drenaje de Habilidad les deja atacar de inmediato y Un Gato de Mal Agüero desentierra la Pirámide.",
        "Un deck Sphinx : Pyramide de Lumière appelle Andro Sphinx et Sphinx Teleia, Absorption de Compétence les laisse attaquer aussitôt, et Un Chat de Mauvais Augure déterre la Pyramide.",
        "Un Deck Sfinge: Piramide di Luce chiama Andro-Sfinge e Sfinge Teleia, Risucchia Abilità le fa attaccare subito e Un Gatto della Sfortuna dissotterra la Piramide.",
        "Um deck de Esfinges: Pirâmide de Luz chama Androesfinge e Esfinge Teleia, Drenar Habilidades as deixa atacar de imediato, e Um Gato do Ill Omen desenterra a Pirâmide.",
        "「光のピラミッド」が「アンドロ・スフィンクス」と「スフィンクス・テーレイア」を呼び、「スキルドレイン」ですぐに攻撃させ、「不幸を告げる黒猫」がピラミッドを掘り出すスフィンクスデッキ。",
        '"빛의 피라미드"가 "안드로 스핑크스"와 "스핑크스 테레이아"를 부르고, "스킬 드레인"으로 바로 공격하게 하며, "불행을 알리는 검은고양이"가 피라미드를 찾아오는 스핑크스 덱입니다.',
        "「光之金字塔」呼唤「斯芬克斯·安德鲁」和「斯芬克斯·迪蕾雅」，「技能抽取」让它们立刻攻击，「告知不幸的黑猫」负责把金字塔挖出来的斯芬克斯卡组。",
    ),
}
NAMES = {
    "Daedalus": (
        "Daedalus",
        "Dédalo",
        "Dédale",
        "Dedalo",
        "Daedalus",
        "ダイダロス",
        "다이달로스",
        "泰达路斯",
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
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "opponent theme added 2026-12-01 (new Tier 3 opponents)",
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
