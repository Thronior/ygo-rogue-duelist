"""Adds the five opponents the user placed on 2026-11-30: Animal March (Tier 1, MAGIKYLE), The Chef (Tier 2, MAGIKYLE),
Mushroom Man (Tier 3, Araw), Relinquished (Tier 4, Araw) and Lava Golem (Tier 4, Yarashi Kaminato), plus Shadi's
opponent identity for Araw's Pacman deck (Tier 4, 2026-12-01). Their theme texts go in every language, with each language's official card names from data/i18n/cards (Japanese, Korean and Chinese use the
OCG names). Mushroom Man, Relinquished and Lava Golem are card names, which i18n.js already translates from the card
database (see add_nov19_character_names.py), so they get no entry. "The Chef" and "Animal March" are plain words and are
translated in all 8 languages; like every proper name they get no catalog row. The Vagabond's added Tier 2 deck uses his
existing theme. Existing translations are never overwritten. Run once; running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "A petting zoo of Beasts that rally behind The Big March of Animals, while Rescue Cat and Scapegoat call in more friends.": (
        "Ein Streichelzoo aus Ungeheuern, die sich hinter Der Große Marsch der Tiere sammeln, während Rettungskatze und Sündenbock weitere Freunde herbeirufen.",
        "Un zoológico de Bestias que se unen tras La Gran Marcha de los Animales, mientras Gato Rescatador y Scapegoat llaman a más amigos.",
        "Une ménagerie de Bêtes qui se rallient derrière La Marche Triomphale des Animaux, pendant que Chat Sauveteur et Bouc Émissaire appellent d'autres amis.",
        "Uno zoo di Bestie che si raccolgono dietro La Grande Marcia degli Animali, mentre Gatto da Soccorso e Capro Espiatorio chiamano altri amici.",
        "Um zoológico de Bestas que se reúnem atrás de A Grande Marcha dos Animais, enquanto Gato de Socorro e Bode Expiatório chamam mais amigos.",
        "「百獣大行進」の下に集う獣族のふれあい動物園。「レスキューキャット」と「スケープ・ゴート」がさらに仲間を呼ぶ。",
        '"백수 대행진" 아래 모이는 야수족 동물원입니다. "레스큐 캣"과 "희생양"이 친구들을 더 불러옵니다.',
        "聚集在「百兽大行进」之下的兽族动物园，「救援猫」和「替罪羊」还会呼唤更多伙伴。",
    ),
    "A kitchen Ritual deck that cooks up Hungry Burger with Hamburger Recipe and serves stolen monsters a Bad Reaction to Simochi.": (
        "Ein Küchen-Ritualdeck, das Hungriger Burger mit Hamburger-Rezept zubereitet und gestohlenen Monstern Simochi-Allergie serviert.",
        "Un deck de Rituales de cocina que prepara Hamburguesa Hambrienta con Receta de Hamburguesa y sirve a los monstruos robados una Mala Reacción de Simochi.",
        "Un deck Rituel de cuisine qui prépare Burger Affamé avec Recette de Hamburger et sert aux monstres volés des Effets Secondaires.",
        "Un Deck Rituale da cucina che prepara Hamburger Affamato con Ricetta dell'Hamburger e serve ai mostri rubati una Brutta Reazione a Simochi.",
        "Um deck de Rituais de cozinha que prepara Hambúrguer Esfomeado com Receita do Hambúrguer e serve aos monstros roubados uma Alergia ao Simochi.",
        "「ハンバーガーのレシピ」で「ハングリーバーガー」を調理し、奪ったモンスターに「シモッチによる副作用」を振る舞う、キッチンの儀式デッキ。",
        '"햄버거 요리법"으로 "헝그리 버거"를 요리하고, 빼앗은 몬스터에게 "시모치의 부작용"을 대접하는 주방 의식 덱입니다.',
        "用「汉堡的食谱」烹制「饥饿的汉堡」，再给夺来的怪兽端上「药物的副作用」的厨房仪式卡组。",
    ),
    "A burn lock deck that hands Mushroom Man #2 to the opponent while Kaiser Colosseum and Gravity Bind keep their monsters in check.": (
        "Ein Burn-Lock-Deck, das dem Gegner Pilzmann #2 überlässt, während Kolosseum des Kaisers und Schwerkraftbindung seine Monster in Schach halten.",
        "Un deck de daño y bloqueo que le pasa Hombre Seta #2 al adversario mientras Coliseo del Kaiser y Atar a la Gravedad mantienen a raya a sus monstruos.",
        "Un deck de dommages et de verrouillage qui donne Champihomme N°2 à l'adversaire pendant que Kaiser Colosseum et Filet Gravitationnel tiennent ses monstres en respect.",
        "Un Deck di danni e blocco che passa Uomo-Fungo #2 all'avversario mentre Colosseo Kaiser e Legame Gravitazionale tengono a bada i suoi mostri.",
        "Um deck de dano e bloqueio que entrega Homem Cogumelo Nº2 ao adversário enquanto Coliseu Kaiser e União Gravítica mantêm os monstros dele sob controle.",
        "「マタンゴ」を相手に押し付け、「カイザーコロシアム」と「グラヴィティ・バインド－超重力の網－」で相手のモンスターを封じるバーン・ロックデッキ。",
        '"머슈맨"을 상대에게 넘기고, "카이저 콜로세움"과 "그레비티 바인드"로 상대 몬스터를 묶어 두는 번 록 덱입니다.',
        "把「蘑菇怪人」塞给对手，再用「皇帝斗技场」和「超重力网」压制对方怪兽的烧血封锁卡组。",
    ),
    "A Ritual deck that calls Relinquished with Black Illusion Ritual and turns it into Thousand-Eyes Restrict, backed by Chaos Sorcerer.": (
        "Ein Ritualdeck, das Aufgegeben mit Schwarze-Illusion-Ritual beschwört und daraus Tausendäugiges Opfer macht, unterstützt von Chaos Hexer.",
        "Un deck de Rituales que invoca a Renunciado con Ritual de la Ilusión Negra y lo convierte en Límite de los Mil Ojos, con el apoyo de Hechicero del Caos.",
        "Un deck Rituel qui invoque Le Renoncé avec Rituel de la Noire Illusion et le change en Le Renoncé aux Milles Yeux, soutenu par Sorcier du Chaos.",
        "Un Deck Rituale che evoca Abbandono con Rito Illusione Nera e lo trasforma in Limite dei 1000 Occhi, con il supporto di Stregone del Chaos.",
        "Um deck de Rituais que invoca Renunciado com Ritual de Ilusão Negra e o transforma em Restrição dos Mil Olhos, com o apoio de Feiticeiro do Caos.",
        "「イリュージョンの儀式」で「サクリファイス」を呼び出して「サウザンド・アイズ・サクリファイス」へと変え、「カオス・ソーサラー」が支える儀式デッキ。",
        '"환술의 의식"으로 "새크리파이스"를 불러내 "사우전드 아이즈 새크리파이스"로 바꾸고, "카오스 소서러"가 뒤를 받치는 의식 덱입니다.',
        "用「幻想的仪式」召唤「纳祭之魔」，再将其化为「千眼纳祭神」，并由「混沌巫师」支援的仪式卡组。",
    ),
    "A burn deck that gives Lava Golem to the opponent and takes it back with Owner's Seal, while Mystic Tomato and Gravity Bind hold the line.": (
        "Ein Burn-Deck, das dem Gegner Lava-Golem gibt und ihn mit Siegel des Besitzes zurückholt, während Mystische Tomate und Schwerkraftbindung die Stellung halten.",
        "Un deck de daño que le da Golem de Lava al adversario y lo recupera con Sello del Propietario, mientras Tomate Místico y Atar a la Gravedad aguantan la línea.",
        "Un deck de dommages qui donne Golem de Lave à l'adversaire puis le reprend avec Sceau du Propriétaire, pendant que Tomate Mystique et Filet Gravitationnel tiennent bon.",
        "Un Deck di danni che dà Golem di Lava all'avversario e lo riprende con Sigillo del Padrone, mentre Pomodoro Mistico e Legame Gravitazionale tengono la linea.",
        "Um deck de dano que dá Golem de Lava ao adversário e o recupera com Selo do Dono, enquanto Tomate Místico e União Gravítica seguram a linha.",
        "「溶岩魔神ラヴァ・ゴーレム」を相手に送り込み、「所有者の刻印」で取り戻すバーンデッキ。「キラー・トマト」と「グラヴィティ・バインド－超重力の網－」が守りを固める。",
        '"용암 마신 라바 골렘"을 상대에게 보낸 뒤 "소유자의 각인"으로 되찾는 번 덱입니다. "킬러 토마토"와 "그레비티 바인드"가 전선을 지킵니다.',
        "把「熔岩魔神」送给对手，再用「所有者的刻印」夺回的烧血卡组，「杀人番茄」和「超重力网」负责守住阵线。",
    ),
    # Shadi's opponent identity (143, Tier 4 only, user 2026-12-01): Araw's Pacman deck. His name is already translated.
    "A flip lock deck whose Des Lacooda, Golem Sentry and Medusa Worm flip again and again, while Threatening Roar and Gravity Bind stop attacks.": (
        "Ein Flip-Lock-Deck, dessen Des Lacooda, Golem Wachposten und Medusawurm immer wieder umgedreht werden, während Angsteinjagendes Gebrüll und Schwerkraftbindung Angriffe stoppen.",
        "Un deck de volteo y bloqueo cuyos Des Lacooda, Golem Centinela y Gusano Medusa se voltean una y otra vez, mientras Rugido Amenazante y Atar a la Gravedad detienen los ataques.",
        "Un deck Flip de verrouillage dont Des Lacooda, Golem Sentinelle et Ver Méduse se retournent encore et encore, pendant que Rugissement Menaçant et Filet Gravitationnel arrêtent les attaques.",
        "Un Deck Scoperta e blocco i cui Des Lacooda, Golem Guardiano e Verme Medusa si scoprono ancora e ancora, mentre Ruggito Minaccioso e Legame Gravitazionale fermano gli attacchi.",
        "Um deck de Virar e bloqueio cujos Des Lacooda, Golem Sentinela e Verme Medusa viram de novo e de novo, enquanto Rugido Ameaçador e União Gravítica param os ataques.",
        "「デス・ラクーダ」「番兵ゴーレム」「メデューサ・ワーム」が何度もリバースを繰り返し、「威嚇する咆哮」と「グラヴィティ・バインド－超重力の網－」が攻撃を止めるリバース・ロックデッキ。",
        '"데스 낙타", "파수병 골렘", "메두사 웜"이 몇 번이고 리버스하고, "위협하는 포효"와 "그레비티 바인드"가 공격을 막는 리버스 록 덱입니다.',
        "「死亡骆驼」「番兵石人」「美杜莎蠕虫」一次又一次反转，「威吓之咆哮」和「超重力网」负责挡下攻击的反转封锁卡组。",
    ),
}
NAMES = {
    "The Chef": (
        "Der Koch",
        "El Chef",
        "Le Chef",
        "Lo Chef",
        "O Chef",
        "シェフ",
        "셰프",
        "大厨",
    ),
    "Animal March": (
        "Tiermarsch",
        "Marcha Animal",
        "Marche des Animaux",
        "Marcia degli Animali",
        "Marcha Animal",
        "アニマル・マーチ",
        "애니멀 마치",
        "动物进行曲",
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
                "ctx": "opponent theme added 2026-11-30 (new opponents)",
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
