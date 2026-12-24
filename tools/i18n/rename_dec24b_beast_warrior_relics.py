"""Dec 24b: Territory, Banner of the Vanguard and Apex Predator also count Beast-Warriors (user), so their texts change.

Moves the three relic texts to their new English keys in the catalog and all 12 languages, with new translations.
After this, run tools/i18n/build_bundles.py. Re-running changes nothing.
usage: rename_dec24b_beast_warrior_relics.py [root]   (root defaults to the repository)
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

TERRITORY = (
    "While you control 2 or more face-up Beast monsters, each monster your opponent Normal or Special Summons loses 500 ATK/DEF.",
    "While you control 2 or more face-up Beast and/or Beast-Warrior monsters, each monster your opponent Normal or Special Summons loses 500 ATK/DEF.",
)
BANNER = (
    "Warrior and Beast-Warrior monsters you control gain 500 ATK. Once per turn, when you Normal Summon a Warrior monster: You can Special Summon 1 Warrior monster from your hand.",
    "Warrior and Beast-Warrior monsters you control gain 500 ATK. Once per turn, when you Normal Summon a Warrior or Beast-Warrior monster: You can Special Summon 1 Warrior or Beast-Warrior monster from your hand.",
)
APEX = (
    "Beast and Beast-Warrior monsters you control gain 500 ATK. While you control a face-up Beast monster, each monster your opponent Normal or Special Summons loses 800 ATK/DEF. Once per turn, if a Beast monster you control destroys one of those monsters by battle: Gain LP equal to its original ATK.",
    "Beast and Beast-Warrior monsters you control gain 500 ATK. While you control a face-up Beast or Beast-Warrior monster, each monster your opponent Normal or Special Summons loses 800 ATK/DEF. Once per turn, if a Beast or Beast-Warrior monster you control destroys one of those monsters by battle: Gain LP equal to its original ATK.",
)
# language: (Territory, Banner of the Vanguard, Apex Predator)
TEXTS = {
    "de": (
        "Solange du 2 oder mehr offene Ungeheuer- und/oder Ungeheuer-Krieger-Monster kontrollierst, verliert jedes Monster, das dein Gegner als Normal- oder Spezialbeschwörung beschwört, 500 ATK/DEF.",
        "Krieger- und Ungeheuer-Krieger-Monster, die du kontrollierst, erhalten 500 ATK. Einmal pro Spielzug, wenn du ein Krieger- oder Ungeheuer-Krieger-Monster als Normalbeschwörung beschwörst: Du kannst 1 Krieger- oder Ungeheuer-Krieger-Monster als Spezialbeschwörung von deiner Hand beschwören.",
        "Ungeheuer- und Ungeheuer-Krieger-Monster, die du kontrollierst, erhalten 500 ATK. Solange du ein offenes Ungeheuer- oder Ungeheuer-Krieger-Monster kontrollierst, verliert jedes Monster, das dein Gegner als Normal- oder Spezialbeschwörung beschwört, 800 ATK/DEF. Einmal pro Spielzug, falls ein Ungeheuer- oder Ungeheuer-Krieger-Monster, das du kontrollierst, eines jener Monster durch Kampf zerstört: Du erhältst LP in Höhe seiner Grund-ATK.",
    ),
    "es": (
        "Mientras controles 2 o más monstruos Bestia y/o Guerrero-Bestia boca arriba, cada monstruo que tu adversario Invoque de Modo Normal o Especial pierde 500 ATK/DEF.",
        "Los monstruos Guerrero y Guerrero-Bestia que controlas ganan 500 ATK. Una vez por turno, cuando Invoques de Modo Normal un monstruo Guerrero o Guerrero-Bestia: puedes Invocar de Modo Especial 1 monstruo Guerrero o Guerrero-Bestia desde tu mano.",
        "Los monstruos Bestia y Guerrero-Bestia que controlas ganan 500 ATK. Mientras controles un monstruo Bestia o Guerrero-Bestia boca arriba, cada monstruo que tu adversario Invoque de Modo Normal o Especial pierde 800 ATK/DEF. Una vez por turno, si un monstruo Bestia o Guerrero-Bestia que controlas destruye en batalla uno de esos monstruos: ganas LP igual a su ATK original.",
    ),
    "fr": (
        "Tant que vous contrôlez 2 monstres Bête et/ou Bête-Guerrier face recto ou plus, chaque monstre que votre adversaire Invoque Normalement ou Spécialement perd 500 ATK/DEF.",
        "Les monstres Guerrier et Bête-Guerrier que vous contrôlez gagnent 500 ATK. Une fois par tour, lorsque vous Invoquez Normalement un monstre Guerrier ou Bête-Guerrier: vous pouvez Invoquer Spécialement 1 monstre Guerrier ou Bête-Guerrier depuis votre main.",
        "Les monstres Bête et Bête-Guerrier que vous contrôlez gagnent 500 ATK. Tant que vous contrôlez un monstre Bête ou Bête-Guerrier face recto, chaque monstre que votre adversaire Invoque Normalement ou Spécialement perd 800 ATK/DEF. Une fois par tour, si un monstre Bête ou Bête-Guerrier que vous contrôlez détruit l'un de ces monstres au combat: vous gagnez des LP égaux à son ATK d'origine.",
    ),
    "it": (
        "Finché controlli 2 o più mostri Bestia e/o Guerriero-Bestia scoperti, ogni mostro che il tuo avversario Evoca Normalmente o Specialmente perde 500 ATK/DEF.",
        "I mostri Guerriero e Guerriero-Bestia che controlli guadagnano 500 ATK. Una volta per turno, quando Evochi Normalmente un mostro Guerriero o Guerriero-Bestia: puoi Evocare Specialmente 1 mostro Guerriero o Guerriero-Bestia dalla tua mano.",
        "I mostri Bestia e Guerriero-Bestia che controlli guadagnano 500 ATK. Finché controlli un mostro Bestia o Guerriero-Bestia scoperto, ogni mostro che il tuo avversario Evoca Normalmente o Specialmente perde 800 ATK/DEF. Una volta per turno, se un mostro Bestia o Guerriero-Bestia che controlli distrugge in battaglia uno di quei mostri: guadagni LP pari al suo ATK originale.",
    ),
    "pt": (
        "Enquanto você controlar 2 ou mais monstros Besta e/ou Besta-Guerreira com a face para cima, cada monstro que seu oponente Invocar por Invocação-Normal ou -Especial perde 500 de ATK/DEF.",
        "Os monstros Guerreiro e Besta-Guerreira que você controla ganham 500 de ATK. Uma vez por turno, quando você Invocar por Invocação-Normal um monstro Guerreiro ou Besta-Guerreira: você pode Invocar por Invocação-Especial 1 monstro Guerreiro ou Besta-Guerreira da sua mão.",
        "Os monstros Besta e Besta-Guerreira que você controla ganham 500 de ATK. Enquanto você controlar um monstro Besta ou Besta-Guerreira com a face para cima, cada monstro que seu oponente Invocar por Invocação-Normal ou -Especial perde 800 de ATK/DEF. Uma vez por turno, se um monstro Besta ou Besta-Guerreira que você controla destruir um desses monstros em batalha: ganhe PV igual ao ATK original dele.",
    ),
    "ja": (
        "自分フィールドに表側表示の獣族・獣戦士族モンスターが合計２体以上存在する限り、相手が通常召喚・特殊召喚したモンスターの攻撃力・守備力は５００ダウンする。",
        "自分フィールドの戦士族・獣戦士族モンスターの攻撃力は５００アップする。１ターンに１度、自分が戦士族・獣戦士族モンスターを通常召喚した時に発動できる。手札から戦士族・獣戦士族モンスター１体を特殊召喚する。",
        "自分フィールドの獣族・獣戦士族モンスターの攻撃力は５００アップする。自分フィールドに表側表示の獣族・獣戦士族モンスターが存在する限り、相手が通常召喚・特殊召喚したモンスターの攻撃力・守備力は８００ダウンする。１ターンに１度、自分フィールドの獣族・獣戦士族モンスターがそのモンスターを戦闘で破壊した場合、そのモンスターの元々の攻撃力分だけ自分のＬＰを回復する。",
    ),
    "ko": (
        "자신 필드에 앞면 표시의 야수족 / 야수전사족 몬스터가 합계 2장 이상 존재하는 한, 상대가 일반 소환 / 특수 소환한 몬스터의 공격력 / 수비력은 500 내린다.",
        "자신 필드의 전사족 / 야수전사족 몬스터의 공격력은 500 올린다. 1턴에 1번, 자신이 전사족 / 야수전사족 몬스터를 일반 소환했을 때에 발동할 수 있다. 패에서 전사족 / 야수전사족 몬스터 1장을 특수 소환한다.",
        "자신 필드의 야수족 / 야수전사족 몬스터의 공격력은 500 올린다. 자신 필드에 앞면 표시의 야수족 / 야수전사족 몬스터가 존재하는 한, 상대가 일반 소환 / 특수 소환한 몬스터의 공격력 / 수비력은 800 내린다. 1턴에 1번, 자신 필드의 야수족 / 야수전사족 몬스터가 그 몬스터를 전투로 파괴했을 경우, 그 몬스터의 원래 공격력만큼 자신은 LP를 회복한다.",
    ),
    "zh": (
        "只要自己场上有合计2只以上表侧表示的兽族·兽战士族怪兽存在，对方通常召唤·特殊召唤的怪兽的攻击力·守备力下降500。",
        "自己场上的战士族·兽战士族怪兽的攻击力上升500。1回合1次，自己把战士族·兽战士族怪兽通常召唤时才能发动。从手卡把1只战士族·兽战士族怪兽特殊召唤。",
        "自己场上的兽族·兽战士族怪兽的攻击力上升500。只要自己场上有表侧表示的兽族·兽战士族怪兽存在，对方通常召唤·特殊召唤的怪兽的攻击力·守备力下降800。1回合1次，自己场上的兽族·兽战士族怪兽战斗破坏那些怪兽之一的场合，自己回复那只怪兽的原本攻击力数值的基本分。",
    ),
    "zh-tw": (
        "只要我方場上存在合計２隻以上的正面表示獸族・獸戰士族怪獸，對方通常召喚・特殊召喚的怪獸的攻擊力・守備力就降低５００。",
        "我方場上的戰士族・獸戰士族怪獸的攻擊力提升５００。１回合１次，可在我方通常召喚戰士族・獸戰士族怪獸成功時發動。從手牌特殊召喚１隻戰士族・獸戰士族怪獸。",
        "我方場上的獸族・獸戰士族怪獸的攻擊力提升５００。只要我方場上存在正面表示的獸族・獸戰士族怪獸，對方通常召喚・特殊召喚的怪獸的攻擊力・守備力就降低８００。１回合１次，在我方場上的獸族・獸戰士族怪獸因戰鬥破壞其中１隻該怪獸的狀況下，我方回復等同於該怪獸原本攻擊力數值的LP。",
    ),
    "ar": (
        "طالما أنك تتحكم في 2 أو أكثر من وحوش الحيوان و/أو الوحش المحارب المكشوفة، يخسر كل وحش يستدعيه خصمك استدعاءً عاديًا أو خاصًا 500 هجوم/دفاع.",
        "تكسب وحوش المحارب والوحش المحارب التي تتحكم فيها 500 هجوم. مرة واحدة في كل دور، عندما تقوم باستدعاء عادي لوحش من نوع المحارب أو الوحش المحارب: يمكنك استدعاء خاص لوحش 1 من نوع المحارب أو الوحش المحارب من يدك.",
        "تكسب وحوش الحيوان والحيوان المحارب التي تتحكم فيها 500 هجوم. طالما أنك تتحكم في وحش حيوان أو حيوان محارب مكشوف، يخسر كل وحش يستدعيه خصمك استدعاءً عاديًا أو خاصًا 800 هجوم/دفاع. مرة واحدة في كل دور، إذا دمر وحش حيوان أو حيوان محارب تتحكم فيه أحد تلك الوحوش بالمعركة: اكسب نقاط حياة تساوي هجومه الأصلي.",
    ),
    "tr": (
        "2 veya daha fazla açık Hayvan ve/veya Hayvan-Savaşçı canavarı kontrol ederken, rakibinin Normal veya Özel Çağırdığı her canavar 500 SLD/SVN kaybeder.",
        "Kontrol ettiğin Savaşçı ve Hayvan-Savaşçı canavarları 500 SLD kazanır. Tur başına bir kez, bir Savaşçı veya Hayvan-Savaşçı canavarını Normal Çağırdığında: Elinden 1 Savaşçı veya Hayvan-Savaşçı canavarı Özel Çağırabilirsin.",
        "Kontrol ettiğin Hayvan ve Hayvan-Savaşçı canavarları 500 SLD kazanır. Açık bir Hayvan veya Hayvan-Savaşçı canavarı kontrol ederken, rakibinin Normal veya Özel Çağırdığı her canavar 800 SLD/SVN kaybeder. Tur başına bir kez, kontrol ettiğin bir Hayvan veya Hayvan-Savaşçı canavarı savaşta o canavarlardan birini yok ederse: Orijinal SLD'si kadar CP kazan.",
    ),
    "id": (
        "Selama kamu mengontrol 2 atau lebih monster Beast dan/atau Beast-Warrior terbuka, setiap monster yang di-Normal Summon atau di-Special Summon lawanmu kehilangan 500 ATK/DEF.",
        "Monster Warrior dan Beast-Warrior yang kamu kontrol mendapatkan 500 ATK. Sekali per giliran, saat kamu me-Normal Summon monster Warrior atau Beast-Warrior: Kamu dapat men-Special Summon 1 monster Warrior atau Beast-Warrior dari tanganmu.",
        "Monster Beast dan Beast-Warrior yang kamu kontrol mendapatkan 500 ATK. Selama kamu mengontrol monster Beast atau Beast-Warrior terbuka, setiap monster yang di-Normal Summon atau di-Special Summon lawanmu kehilangan 800 ATK/DEF. Sekali per giliran, jika monster Beast atau Beast-Warrior yang kamu kontrol menghancurkan salah satu monster itu dalam battle: Dapatkan LP sebesar ATK aslinya.",
    ),
}


def save(path, value):
    write_text(
        path,
        json.dumps(value, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


def main(base=ROOT):
    data = base / "assets/data/i18n"
    for lang, texts in TEXTS.items():
        path = data / f"ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        renamed = {
            old: (new, text)
            for (old, new), text in zip((TERRITORY, BANNER, APEX), texts)
        }
        # Same place in the file, new key and text.
        save(path, dict(renamed.get(key, (key, value)) for key, value in table.items()))
    renames = dict((TERRITORY, BANNER, APEX))
    catalog = data / "catalog.json"
    rows = json.loads(catalog.read_text(encoding="utf8"))
    for row in rows:
        row["en"] = renames.get(row["en"], row["en"])
    save(catalog, rows)


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
