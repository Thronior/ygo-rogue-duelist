"""Gaia's Bulwark's new text of 2026-12-10, in every language, Arabic included.

Discord (Raka): forcing the opponent to attack was too easy to get from two common relics. The user added the shadow relic
Barbarian's Rage to the recipe (relics_dec9.py), and the effect now takes Barbarian's Rage's first sentence instead of the
forced Battle Phase, plus a once-per-turn change of 1 Defense Position monster instead of all of them. Each translation
keeps the first two sentences of the old Gaia's Bulwark translation and Barbarian's Rage's first sentence.

The old English key keeps its old translation. After this, run tools/i18n/build_bundles.py. Existing translations are never
overwritten; re-running changes nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
BULWARK = (
    "EARTH monsters you control gain 400 ATK/DEF. Any battle damage your opponent takes from battles involving a Defense "
    "Position EARTH monster you control is doubled. Attack Position monsters your opponent controls must attack, if able. "
    "Once per turn, at the start of your opponent's Battle Phase, you can change 1 Defense Position monster your opponent "
    "controls to face-up Attack Position."
)
TEXTS = {
    BULWARK: (
        "ERDE-Monster, die du kontrollierst, erhalten 400 ATK/DEF. Jeglicher Kampfschaden, den dein Gegner aus Kämpfen erhält, an denen ein ERDE-Monster in Verteidigungsposition beteiligt ist, das du kontrollierst, wird verdoppelt. Monster in Angriffsposition, die dein Gegner kontrolliert, müssen angreifen, falls möglich. Einmal pro Spielzug, zu Beginn der Battle Phase deines Gegners, kannst du 1 Monster in Verteidigungsposition, das dein Gegner kontrolliert, in offene Angriffsposition ändern.",
        "Los monstruos de TIERRA que controlas ganan 400 ATK/DEF. Cualquier daño de batalla que recibe tu adversario de batallas en las que participa un monstruo de TIERRA en Posición de Defensa que controlas se duplica. Los monstruos en Posición de Ataque que controla tu adversario deben atacar, si pueden. Una vez por turno, al comienzo de la Battle Phase de tu adversario, puedes cambiar a Posición de Ataque boca arriba 1 monstruo en Posición de Defensa que controle tu adversario.",
        "Les monstres TERRE que vous contrôlez gagnent 400 ATK/DEF. Tous les dommages de combat que subit votre adversaire lors de combats impliquant un monstre TERRE en Position de Défense que vous contrôlez sont doublés. Les monstres en Position d'Attaque contrôlés par votre adversaire doivent attaquer, si possible. Une fois par tour, au début de la Battle Phase de votre adversaire, vous pouvez changer 1 monstre en Position de Défense contrôlé par votre adversaire en Position d'Attaque face recto.",
        "I mostri TERRA che controlli guadagnano 400 ATK/DEF. Qualsiasi danno da combattimento che il tuo avversario subisce da battaglie che coinvolgono un mostro TERRA in Posizione di Difesa che controlli viene raddoppiato. I mostri in Posizione di Attacco controllati dal tuo avversario devono attaccare, se possibile. Una volta per turno, all'inizio della Battle Phase del tuo avversario, puoi cambiare 1 mostro in Posizione di Difesa controllato dal tuo avversario in Posizione di Attacco scoperta.",
        "Os monstros de TERRA que você controla ganham 400 de ATK/DEF. Qualquer dano de batalha que seu oponente sofrer em batalhas envolvendo um monstro de TERRA em Posição de Defesa que você controla é dobrado. Os monstros em Posição de Ataque que seu oponente controla devem atacar, se possível. Uma vez por turno, no início da Battle Phase do seu oponente, você pode mudar 1 monstro em Posição de Defesa que seu oponente controla para Posição de Ataque com a face para cima.",
        "自分フィールドの地属性モンスターの攻撃力・守備力は400アップする。自分フィールドの守備表示の地属性モンスターが関わる戦闘で相手が受ける戦闘ダメージは倍になる。相手フィールドの攻撃表示モンスターは可能なら攻撃しなければならない。1ターンに1度、相手バトルフェイズ開始時に、相手フィールドの守備表示モンスター1体を表側攻撃表示にできる。",
        "자신 필드의 땅 속성 몬스터의 공격력 / 수비력은 400 올린다. 자신 필드의 수비 표시 땅 속성 몬스터가 관련된 전투로 상대가 받는 전투 데미지는 배가 된다. 상대 필드의 공격 표시 몬스터는 가능하면 공격해야 한다. 1턴에 1번, 상대 배틀 페이즈 개시시에, 상대 필드의 수비 표시 몬스터 1장을 앞면 공격 표시로 할 수 있다.",
        "自己场上的地属性怪兽的攻击力·守备力上升400。自己场上的守备表示的地属性怪兽进行战斗让对方受到的战斗伤害变成2倍。对方场上的攻击表示怪兽可能的话必须作出攻击。1回合1次，对方战斗阶段开始时，可以让对方场上1只守备表示怪兽变成表侧攻击表示。",
        "تكسب وحوش الأرض التي تتحكم فيها 400 هجوم/دفاع. يتضاعف أي ضرر معركة يتلقاه خصمك من المعارك التي يشارك فيها وحش أرض في وضع الدفاع تتحكم فيه. يجب على الوحوش في وضع الهجوم التي يتحكم فيها خصمك الهجوم إن أمكن. مرة واحدة في كل دور، في بداية مرحلة المعركة الخاصة بخصمك، يمكنك تغيير وحش واحد في وضع الدفاع يتحكم فيه خصمك إلى وضع الهجوم المكشوف.",
    )
}
assert all(len(v) == len(LANGS) for v in TEXTS.values())
CATALOG = [
    (
        BULWARK,
        "relic",
        "fused relic effect (gaias_bulwark), Dec 10: Barbarian's Rage joins the recipe",
    )
]


def main():
    import relics_dec9

    assert any(
        row[0] == "gaias_bulwark" and row[2] == BULWARK for row in relics_dec9.FUSED
    ), "relics_dec9.py text differs"
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        fresh = {en: values[index] for en, values in TEXTS.items() if en not in table}
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf-8-sig"))
    known = {(r["group"], r["en"]) for r in rows}
    fresh = [(en, group, ctx) for en, group, ctx in CATALOG if (group, en) not in known]
    for en, group, ctx in fresh:
        rows.append({"group": group, "en": en, "kind": "exact", "ctx": ctx})
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "game"))
    import game_path

    game_path.install()
    main()
