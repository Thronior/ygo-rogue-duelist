"""Rex Raptor's rework (user, 2026-12-08): the Stampede, Mimicry and Cold Blood relics, the fused Pack of Tyrants and
Perfect Adaptation, and his Reptile loadout "Cold-Blooded Survivors". Name and text in all 8 languages, plus the catalog
rows. The English keys are read from variant_relics.py and relic_fusions.py, so they always match the game's text.
Never overwrites an existing translation."""

import json
import re
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
import relic_fusions
import variant_relics

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]
TEXT = {k: t for k, _, _, t, _, _ in variant_relics.ROWS} | {
    k: t for k, _, t, _, _ in relic_fusions.FUSED
}
NAME = {k: n for k, n, *_ in variant_relics.ROWS} | {
    k: n for k, n, *_ in relic_fusions.FUSED
}
LOADOUT = "Cold-Blooded Survivors"

BY_KEY = {
    "stampede": (
        (
            "Ansturm",
            "Estampida",
            "Ruée",
            "Carica",
            "スタンピード",
            "스탬피드",
            "Debandada",
            "狂奔",
        ),
        (
            "Einmal pro Spielzug, falls ein Dinosaurier-Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Es kann direkt hintereinander ein zweites Mal angreifen.",
            "Una vez por turno, si un monstruo Dinosaurio que controlas destruye en batalla un monstruo de tu adversario: Puede realizar un segundo ataque seguido.",
            "Une fois par tour, si un monstre Dinosaure que vous contrôlez détruit un monstre de votre adversaire au combat : Il peut effectuer une seconde attaque d'affilée.",
            "Una volta per turno, se un mostro Dinosauro che controlli distrugge in battaglia un mostro del tuo avversario: Può effettuare un secondo attacco consecutivo.",
            "1ターンに1度、自分フィールドの恐竜族モンスターが戦闘で相手モンスターを破壊した場合、そのモンスターはもう1度続けて攻撃できる。",
            "1턴에 1번, 자신 필드의 공룡족 몬스터가 전투로 상대 몬스터를 파괴했을 경우, 그 몬스터는 한 번 더 연속으로 공격할 수 있다.",
            "Uma vez por turno, se um monstro Dinossauro que você controla destruir um monstro do seu oponente em batalha: Ele pode realizar um segundo ataque seguido.",
            "1回合1次，自己场上的恐龙族怪兽战斗破坏对方怪兽的场合，那只怪兽可以再连续攻击1次。",
        ),
    ),
    "mimicry": (
        (
            "Mimikry",
            "Mimetismo",
            "Mimétisme",
            "Mimetismo",
            "擬態",
            "의태",
            "Mimetismo",
            "拟态",
        ),
        (
            "Einmal pro Spielzug: Du kannst 1 Reptil-Monster, das du kontrollierst, und 1 Monster in einem der beiden Friedhöfe wählen; bis zum Ende dieses Spielzugs werden Name und Original-ATK/DEF dieses Reptil-Monsters dieselben wie die jenes Monsters.",
            "Una vez por turno: Puedes seleccionar 1 monstruo Reptil que controles y 1 monstruo en cualquier Cementerio; hasta el final de este turno, el nombre y el ATK/DEF original de ese monstruo Reptil pasan a ser los mismos que los de ese monstruo.",
            "Une fois par tour : Vous pouvez cibler 1 monstre Reptile que vous contrôlez et 1 monstre dans l'un des Cimetières ; jusqu'à la fin de ce tour, le nom et l'ATK/DEF d'origine de ce monstre Reptile deviennent les mêmes que ceux de ce monstre.",
            "Una volta per turno: Puoi scegliere come bersaglio 1 mostro Rettile che controlli e 1 mostro in uno dei due Cimiteri; fino alla fine di questo turno, il nome e l'ATK/DEF originale di quel mostro Rettile diventano uguali a quelli di quel mostro.",
            "1ターンに1度、自分フィールドの爬虫類族モンスター1体とお互いの墓地のモンスター1体を対象として発動できる。このターン終了時まで、その爬虫類族モンスターのカード名と元々の攻撃力・守備力は、その墓地のモンスターと同じになる。",
            "1턴에 1번, 자신 필드의 파충류족 몬스터 1장과 서로의 묘지의 몬스터 1장을 대상으로 하고 발동할 수 있다. 이 턴 종료시까지, 그 파충류족 몬스터의 카드명과 원래 공격력 / 수비력은 그 묘지의 몬스터와 같아진다.",
            "Uma vez por turno: Você pode escolher como alvo 1 monstro Réptil que você controla e 1 monstro em qualquer Cemitério; até o final deste turno, o nome e o ATK/DEF original desse monstro Réptil se tornam iguais aos daquele monstro.",
            "1回合1次，以自己场上1只爬虫类族怪兽和双方墓地1只怪兽为对象才能发动。直到这个回合结束时，那只爬虫类族怪兽的卡名和原本攻击力·守备力变成和那只墓地的怪兽相同。",
        ),
    ),
    "cold_blood": (
        (
            "Kaltblütig",
            "Sangre Fría",
            "Sang-Froid",
            "Sangue Freddo",
            "コールド・ブラッド",
            "냉혈",
            "Sangue Frio",
            "冷血",
        ),
        (
            "Solange sich eine Spielfeldzauberkarte offen auf dem Spielfeld befindet, werden Reptil-Monster, die du kontrollierst, auch als jeder Typ behandelt, dem diese Spielfeldzauberkarte ATK/DEF gibt, und erhalten 300 ATK/DEF.",
            "Mientras haya una Carta Mágica de Campo boca arriba en el Campo, los monstruos Reptil que controles también se consideran de cada Tipo al que esa Carta Mágica de Campo da ATK/DEF, y ganan 300 ATK/DEF.",
            "Tant qu'une Magie de Terrain est face recto sur le Terrain, les monstres Reptile que vous contrôlez sont aussi considérés comme chaque Type auquel cette Magie de Terrain donne de l'ATK/DEF, et gagnent 300 ATK/DEF.",
            "Finché una Magia Terreno è scoperta sul Terreno, i mostri Rettile che controlli sono considerati anche di ogni Tipo a cui quella Magia Terreno dà ATK/DEF, e guadagnano 300 ATK/DEF.",
            "フィールド魔法カードが表側表示で存在する限り、自分フィールドの爬虫類族モンスターはそのフィールド魔法が攻撃力・守備力をアップする全ての種族としても扱い、攻撃力・守備力は300アップする。",
            "필드 마법 카드가 앞면 표시로 존재하는 한, 자신 필드의 파충류족 몬스터는 그 필드 마법이 공격력 / 수비력을 올리는 모든 종족으로도 취급하며, 공격력 / 수비력은 300 올린다.",
            "Enquanto um Card Mágico de Campo estiver com a face para cima no campo, os monstros Réptil que você controla também são tratados como cada Tipo ao qual esse Card Mágico de Campo concede ATK/DEF, e ganham 300 de ATK/DEF.",
            "只要场上有场地魔法卡表侧表示存在，自己场上的爬虫类族怪兽也当作那张场地魔法卡令攻击力·守备力上升的全部种族使用，攻击力·守备力上升300。",
        ),
    ),
    "pack_of_tyrants": (
        (
            "Rudel der Tyrannen",
            "Manada de Tiranos",
            "Meute de Tyrans",
            "Branco di Tiranni",
            "暴君の群れ",
            "폭군의 무리",
            "Bando de Tiranos",
            "暴君之群",
        ),
        (
            "Dinosaurier-Monster, die du kontrollierst, erhalten 600 ATK. Falls ein Dinosaurier-Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Du kannst 1 Dinosaurier-Monster der Stufe 4 oder niedriger als Spezialbeschwörung von deiner Hand beschwören. Einmal pro Spielzug, falls ein Dinosaurier-Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Es kann direkt hintereinander ein zweites Mal angreifen.",
            "Los monstruos Dinosaurio que controles ganan 600 ATK. Si un monstruo Dinosaurio que controlas destruye en batalla un monstruo de tu adversario: Puedes Invocar de Modo Especial 1 monstruo Dinosaurio de Nivel 4 o menor desde tu mano. Una vez por turno, si un monstruo Dinosaurio que controlas destruye en batalla un monstruo de tu adversario: Puede realizar un segundo ataque seguido.",
            "Les monstres Dinosaure que vous contrôlez gagnent 600 ATK. Si un monstre Dinosaure que vous contrôlez détruit un monstre de votre adversaire au combat : Vous pouvez Invoquer Spécialement 1 monstre Dinosaure de Niveau 4 ou moins depuis votre main. Une fois par tour, si un monstre Dinosaure que vous contrôlez détruit un monstre de votre adversaire au combat : Il peut effectuer une seconde attaque d'affilée.",
            "I mostri Dinosauro che controlli guadagnano 600 ATK. Se un mostro Dinosauro che controlli distrugge in battaglia un mostro del tuo avversario: Puoi Evocare Specialmente 1 mostro Dinosauro di Livello 4 o inferiore dalla tua mano. Una volta per turno, se un mostro Dinosauro che controlli distrugge in battaglia un mostro del tuo avversario: Può effettuare un secondo attacco consecutivo.",
            "自分フィールドの恐竜族モンスターの攻撃力は600アップする。自分フィールドの恐竜族モンスターが戦闘で相手モンスターを破壊した場合に発動できる。手札からレベル４以下の恐竜族モンスター１体を特殊召喚する。1ターンに1度、自分フィールドの恐竜族モンスターが戦闘で相手モンスターを破壊した場合、そのモンスターはもう1度続けて攻撃できる。",
            "자신 필드의 공룡족 몬스터의 공격력은 600 올린다. 자신 필드의 공룡족 몬스터가 전투로 상대 몬스터를 파괴했을 경우에 발동할 수 있다. 패에서 레벨 4 이하의 공룡족 몬스터 1장을 특수 소환한다. 1턴에 1번, 자신 필드의 공룡족 몬스터가 전투로 상대 몬스터를 파괴했을 경우, 그 몬스터는 한 번 더 연속으로 공격할 수 있다.",
            "Os monstros Dinossauro que você controla ganham 600 de ATK. Se um monstro Dinossauro que você controla destruir um monstro do seu oponente em batalha: Você pode Invocar por Invocação-Especial 1 monstro Dinossauro de Nível 4 ou menos da sua mão. Uma vez por turno, se um monstro Dinossauro que você controla destruir um monstro do seu oponente em batalha: Ele pode realizar um segundo ataque seguido.",
            "自己场上的恐龙族怪兽的攻击力上升600。自己场上的恐龙族怪兽战斗破坏对方怪兽的场合才能发动。从手卡把1只4星以下的恐龙族怪兽特殊召唤。1回合1次，自己场上的恐龙族怪兽战斗破坏对方怪兽的场合，那只怪兽可以再连续攻击1次。",
        ),
    ),
    "perfect_adaptation": (
        (
            "Perfekte Anpassung",
            "Adaptación Perfecta",
            "Adaptation Parfaite",
            "Adattamento Perfetto",
            "完全適応",
            "완전 적응",
            "Adaptação Perfeita",
            "完美适应",
        ),
        (
            "Reptil-Monster, die du kontrollierst, erhalten 600 ATK und werden auch als jeder Typ und jedes Attribut behandelt. Einmal pro Spielzug: Du kannst 1 Monster in einem der beiden Friedhöfe wählen; Name, Stufe und Original-ATK/DEF aller Reptil-Monster, die du kontrollierst, werden dieselben wie die jenes Monsters.",
            "Los monstruos Reptil que controles ganan 600 ATK y también se consideran de todos los Tipos y Atributos. Una vez por turno: Puedes seleccionar 1 monstruo en cualquier Cementerio; los nombres, Niveles y ATK/DEF originales de todos los monstruos Reptil que controles pasan a ser los mismos que los de ese monstruo.",
            "Les monstres Reptile que vous contrôlez gagnent 600 ATK, et sont aussi considérés comme de chaque Type et Attribut. Une fois par tour : Vous pouvez cibler 1 monstre dans l'un des Cimetières ; les noms, Niveaux et ATK/DEF d'origine de tous les monstres Reptile que vous contrôlez deviennent les mêmes que ceux de ce monstre.",
            "I mostri Rettile che controlli guadagnano 600 ATK, e sono considerati anche di ogni Tipo e Attributo. Una volta per turno: Puoi scegliere come bersaglio 1 mostro in uno dei due Cimiteri; i nomi, i Livelli e l'ATK/DEF originale di tutti i mostri Rettile che controlli diventano uguali a quelli di quel mostro.",
            "自分フィールドの爬虫類族モンスターの攻撃力は600アップし、全ての種族・属性としても扱う。1ターンに1度、お互いの墓地のモンスター1体を対象として発動できる。自分フィールドの全ての爬虫類族モンスターのカード名・レベル・元々の攻撃力・守備力は、そのモンスターと同じになる。",
            "자신 필드의 파충류족 몬스터의 공격력은 600 올리며, 모든 종족 / 속성으로도 취급한다. 1턴에 1번, 서로의 묘지의 몬스터 1장을 대상으로 하고 발동할 수 있다. 자신 필드의 모든 파충류족 몬스터의 카드명 / 레벨 / 원래 공격력 / 수비력은 그 몬스터와 같아진다.",
            "Os monstros Réptil que você controla ganham 600 de ATK e também são tratados como todos os Tipos e Atributos. Uma vez por turno: Você pode escolher como alvo 1 monstro em qualquer Cemitério; os nomes, Níveis e ATK/DEF originais de todos os monstros Réptil que você controla se tornam iguais aos daquele monstro.",
            "自己场上的爬虫类族怪兽攻击力上升600，也当作全部种族·属性使用。1回合1次，以双方墓地1只怪兽为对象才能发动。自己场上的全部爬虫类族怪兽的卡名·等级·原本攻击力·守备力变成和那只怪兽相同。",
        ),
    ),
}
TERMS = {
    LOADOUT: (
        "Kaltblütige Überlebende",
        "Supervivientes de Sangre Fría",
        "Survivants au Sang-Froid",
        "Sopravvissuti a Sangue Freddo",
        "冷血の生存者たち",
        "냉혈의 생존자들",
        "Sobreviventes de Sangue Frio",
        "冷血幸存者",
    )
}
for key, (names, texts) in BY_KEY.items():
    TERMS[NAME[key]] = names
    TERMS[TEXT[key]] = texts


def main():
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for en, values in TERMS.items():
            table.setdefault(en, values[i])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    have = {(r["group"], r["en"]) for r in rows}
    for key in BY_KEY:
        for en, ctx in (
            (NAME[key], f"relic name ({key})"),
            (TEXT[key], f"relic effect ({key})"),
        ):
            en = re.sub(r"\s+", " ", en).strip()
            if ("relic", en) not in have:
                rows.append({"group": "relic", "en": en, "kind": "exact", "ctx": ctx})
    if ("character", LOADOUT) not in have:
        rows.append(
            {
                "group": "character",
                "en": LOADOUT,
                "kind": "exact",
                "ctx": "variant title of Rex Raptor",
            }
        )
    path.write_text(
        json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


if __name__ == "__main__":
    main()
