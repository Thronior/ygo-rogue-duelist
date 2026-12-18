"""Dec 12, Machine King's Coating keeps Metal Coating's starting-hand Metalmorph (user: "yes why not"), as Gadget Gadget keeps
Gadget Stronghold's: its relic text (relic_fusions.py) gains Metal Coating's sentence in front, in every language. Each
translation is Metal Coating's own sentence followed by the fused relic's earlier text in that language.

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
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    'Add 1 "Metalmorph" to your starting hand. Machine monsters you control gain 600 ATK. Once per turn, during your End Phase: You can target 1 face-up Machine monster you control; Special Summon 1 "Clone Token" with the same original ATK/DEF as that monster. Each time a Machine monster you control destroys an opponent\'s monster by battle: Special Summon 1 monster that mentions "Metalmorph" from your hand or Deck, ignoring its Summoning conditions.': (
        "Füge deiner Starthand 1 „Metallwandler“ hinzu. Alle Maschine-Monster, die du kontrollierst, erhalten 600 ATK. Einmal pro Spielzug, während deiner End Phase, kannst du 1 offenes Maschinen-Monster wählen, das du kontrollierst: Beschwöre 1 „Klon-Spielmarke“ als Spezialbeschwörung, deren Original-ATK/DEF denen jenes Monsters entsprechen. Jedes Mal, wenn ein Maschine-Monster, das du kontrollierst, ein Monster deines Gegners durch Kampf zerstört: Beschwöre 1 Monster, das „Metallwandler“ erwähnt, von deiner Hand oder deinem Deck als Spezialbeschwörung, wobei du seine Beschwörungsbedingungen ignorierst.",
        'Añade 1 "Metalmorph" a tu mano inicial. Los monstruos Máquina que controles ganan 600 ATK. Una vez por turno, durante tu End Phase, puedes seleccionar 1 monstruo Máquina boca arriba que controles: Invoca de Modo Especial 1 "Ficha Clon" con el ATK/DEF original de ese monstruo. Cada vez que un monstruo Máquina que controles destruya en batalla un monstruo de tu adversario: Invoca de Modo Especial 1 monstruo que mencione "Metalmorph" de tu mano o Deck, ignorando sus condiciones de Invocación.',
        "Ajoutez 1 \"Métalmorphe\" à votre main de départ. Les monstres Machine que vous contrôlez gagnent 600 ATK. Une fois par tour, durant votre End Phase, vous pouvez cibler 1 monstre Machine face recto que vous contrôlez : Invoquez Spécialement 1 « Jeton Clone » avec l'ATK/DEF d'origine de ce monstre. Chaque fois qu'un monstre Machine que vous contrôlez détruit un monstre de votre adversaire au combat : Invoquez Spécialement 1 monstre qui mentionne \"Métalmorphe\" depuis votre main ou Deck, en ignorant ses conditions d'Invocation.",
        'Aggiungi 1 "Metalmorph" alla tua mano iniziale. I mostri Macchina che controlli guadagnano 600 ATK. Una volta per turno, durante la tua End Phase, puoi scegliere come bersaglio 1 mostro Macchina scoperto che controlli: Evoca Specialmente 1 "Segna-Clone" con l\'ATK/DEF originale di quel mostro. Ogni volta che un mostro Macchina che controlli distrugge in battaglia un mostro del tuo avversario: Evoca Specialmente 1 mostro che menziona "Metalmorph" dalla tua mano o dal tuo Deck, ignorando le sue condizioni di Evocazione.',
        'Adicione 1 "Metalmorfo" à sua mão inicial. Os monstros Máquina que você controla ganham 600 de ATK. Uma vez por turno, durante sua Fase Final, você pode escolher 1 monstro Máquina com a face para cima que você controla como alvo: Invoque por Invocação-Especial 1 "Ficha de Clone" com o ATK/DEF original daquele monstro. Sempre que um monstro Máquina que você controla destruir um monstro do seu oponente em batalha: Invoque por Invocação-Especial 1 monstro que mencione "Metalmorfo" da sua mão ou Deck, ignorando as condições de Invocação dele.',
        "「メタル化・魔法反射装甲」1枚を初期手札に加える。自分フィールドの機械族モンスターの攻撃力は600アップする。1ターンに1度、自分エンドフェイズに、自分フィールドの表側表示の機械族モンスター1体を対象にできる。そのモンスターと同じ元々の攻撃力・守備力を持つ「クローントークン」1体を特殊召喚する。自分フィールドの機械族モンスターが戦闘で相手モンスターを破壊する度に、「メタル化・魔法反射装甲」のカード名が記されたモンスター1体を手札・デッキから召喚条件を無視して特殊召喚する。",
        '「메탈화 마법반사장갑」 1장을 자신의 첫 패에 넣는다. 자신 필드의 기계족 몬스터의 공격력은 600 올린다. 1턴에 1번, 자신 엔드 페이즈에, 자신 필드의 앞면 표시 기계족 몬스터 1장을 대상으로 할 수 있다. 그 몬스터와 같은 원래 공격력 / 수비력을 가진 "클론 토큰" 1장을 특수 소환한다. 자신 필드의 기계족 몬스터가 전투로 상대 몬스터를 파괴할 때마다, 「메탈화 마법반사장갑」의 카드명이 쓰여진 몬스터 1장을 패 / 덱에서 소환 조건을 무시하고 특수 소환한다.',
        "把1张「金属化·魔法反射装甲」加入自己的起手手卡。自己场上的机械族怪兽的攻击力上升600。1回合1次，自己结束阶段，可以以自己场上1只表侧表示的机械族怪兽为对象。把原本攻击力·守备力和那只怪兽相同的1只「克隆衍生物」特殊召唤。每次自己场上的机械族怪兽战斗破坏对方怪兽，从自己的手卡·卡组把1只有「金属化·魔法反射装甲」的卡名记述的怪兽无视召唤条件特殊召唤。",
        "把1張「金屬化・魔法反射裝甲」加入自己的起手手牌。自己場上的機械族怪獸的攻擊力上升600。1回合1次，自己結束階段，可以以自己場上1隻正面表示的機械族怪獸為對象。把原本攻擊力·守備力和那隻怪獸相同的1隻「克隆衍生物」特殊召喚。每次自己場上的機械族怪獸戰鬥破壞對方怪獸，從自己的手牌·牌組把1隻有「金屬化・魔法反射裝甲」的卡名記述的怪獸無視召喚條件特殊召喚。",
        'أضف 1 "التشكل المعدني" إلى يدك التي تبدأ بها. الوحوش الآلية التي تتحكم فيها تكسب 600 هجوم. مرة واحدة كل دور، خلال مرحلة النهاية: يمكنك استهداف وحش آلي واحد مكشوف تتحكم فيه؛ قم باستدعاء خاص 1 "رمز الاستنساخ" بنفس قوة الهجوم/الدفاع الأصلية لهذا الوحش. في كل مرة يقوم وحش آلي تتحكم فيه بتدمير وحش الخصم بالمعركة: قم باستدعاء وحش 1 بشكل خاص الذي يذكر "التشكل المعدني" من يدك أو مجموعتك، متجاهلاً شروط الاستدعاء الخاصة به.',
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "relic_fusions.py machine_kings_coating description (Dec 12: starting-hand Metalmorph)"


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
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
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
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
