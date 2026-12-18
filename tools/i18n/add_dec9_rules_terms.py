"""Dec 9 rules fixes, in the 9 game languages:
- Magician Staff and Immortal Dark Magic (Discord Dec 9, TimeLord): "Dark Magician" monsters of any Type gain the first
  bonus too, so the first sentence names them (artifact_text.py, relic_fusions.py).
- Final Hour (itch Dec 9, Voidmaster94): the "Final Countdown" comes from your Deck (artifact_expansion.py).
- The greyed Attack reasons (flag Dec 9 c26c782639, activation-reasons.js ATTACK_REASONS) and the Draft hand-over wait
  (Discord Dec 9, collector-ui.js HUB_HANDOVER_WAIT).
Each relic text builds on its existing translation (one clause replaced, asserted present), so the terms stay the same.
Existing translations are never overwritten; running it again changes nothing. Then rebuilds the language bundles.
"""

import json
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")

STAFF_OLD = 'Spellcaster monsters you control gain 300 ATK. "Dark Magician" monsters you control gain 300 more ATK.'
STAFF_NEW = 'Spellcaster and "Dark Magician" monsters you control gain 300 ATK. "Dark Magician" monsters you control gain 300 more ATK.'
DARK_OLD = "Spellcaster monsters you control gain 600 ATK. When you Normal Summon a Spellcaster monster:"
DARK_NEW = 'Spellcaster and "Dark Magician" monsters you control gain 600 ATK. When you Normal Summon a Spellcaster monster:'
HOUR_OLD = 'When acquired, add 1 "Final Countdown" to your card pool. At the start of each Duel, add 1 "Final Countdown" to your hand.'
HOUR_NEW = 'When acquired, add 1 "Final Countdown" to your card pool. At the start of each Duel, add 1 "Final Countdown" from your Deck to your hand.'
# The first sentence per language, {n} the ATK: (old, new).
FIRST = {
    "de": (
        "Alle Hexer-Monster, die du kontrollierst, erhalten {n} ATK.",
        "Alle Hexer- und „Dunkler Magier“-Monster, die du kontrollierst, erhalten {n} ATK.",
    ),
    "es": (
        "Los monstruos Lanzador de Conjuros que controles ganan {n} ATK.",
        'Los monstruos Lanzador de Conjuros y los monstruos "Mago Oscuro" que controles ganan {n} ATK.',
    ),
    "fr": (
        "Les monstres Magicien que vous contrôlez gagnent {n} ATK.",
        "Les monstres Magicien et les monstres « Magicien Sombre » que vous contrôlez gagnent {n} ATK.",
    ),
    "it": (
        "I mostri Incantatore che controlli guadagnano {n} ATK.",
        'I mostri Incantatore e i mostri "Mago Nero" che controlli guadagnano {n} ATK.',
    ),
    "pt": (
        "Os monstros Mago que você controla ganham {n} de ATK.",
        'Os monstros Mago e os monstros "Mago Negro" que você controla ganham {n} de ATK.',
    ),
    "ja": (
        "自分フィールドの魔法使い族モンスターの攻撃力は{n}アップする。",
        "自分フィールドの魔法使い族モンスター及び「ブラック・マジシャン」モンスターの攻撃力は{n}アップする。",
    ),
    "ko": (
        "자신 필드의 마법사족 몬스터의 공격력은 {n} 올린다.",
        '자신 필드의 마법사족 몬스터 및 "블랙 매지션" 몬스터의 공격력은 {n} 올린다.',
    ),
    "zh": (
        "自己场上的魔法师族怪兽的攻击力上升{n}。",
        "自己场上的魔法师族怪兽以及「黑魔术师」怪兽的攻击力上升{n}。",
    ),
}
# Arabic words the two texts differently.
AR_FIRST = {
    300: (
        "وحوش الساحر التي تتحكم بها تكسب 300 هجوم",
        'وحوش الساحر ووحوش "ساحر الظلام" التي تتحكم بها تكسب 300 هجوم',
    ),
    600: (
        "وحوش Spellcaster التي تتحكم فيها تكسب 600 هجوم",
        'وحوش Spellcaster ووحوش "ساحر الظلام" التي تتحكم فيها تكسب 600 هجوم',
    ),
}
HOUR = {
    "de": (
        "Füge deiner Hand 1 „Letzter Countdown“ hinzu.",
        "Füge deiner Hand 1 „Letzter Countdown“ von deinem Deck hinzu.",
    ),
    "es": (
        'añade 1 "Cuenta Atrás Final" a tu mano.',
        'añade a tu mano 1 "Cuenta Atrás Final" desde tu Deck.',
    ),
    "fr": (
        'ajoutez 1 "Compte à Rebours Final" à votre main.',
        'ajoutez 1 "Compte à Rebours Final" depuis votre Deck à votre main.',
    ),
    "it": (
        'aggiungi 1 "Conto alla Rovescia" alla tua mano.',
        'aggiungi alla tua mano 1 "Conto alla Rovescia" dal tuo Deck.',
    ),
    "pt": (
        'adicione 1 "Contagem Final" à sua mão.',
        'adicione 1 "Contagem Final" do seu Deck à sua mão.',
    ),
    "ja": (
        "「終焉のカウントダウン」1枚を自分の手札に加える。",
        "自分のデッキから「終焉のカウントダウン」1枚を手札に加える。",
    ),
    "ko": (
        "「종언의 카운트 다운」 1장을 자신의 패에 넣는다.",
        "덱에서 「종언의 카운트 다운」 1장을 패에 넣는다.",
    ),
    "zh": (
        "把1张「终焉的倒计时」加入自己手卡。",
        "从自己卡组把1张「终焉的倒计时」加入手卡。",
    ),
    "ar": (
        'أضف 1 "العد التنازلي النهائي" إلى يدك.',
        'أضف 1 "العد التنازلي النهائي" من مجموعتك إلى يدك.',
    ),
}
DEFENSE = "Monsters in Defense Position can’t attack."
NO_DIRECT = "{0}: monsters you control can’t attack directly, and your opponent controls no monsters."
WAIT = "Waiting for your opponent’s game to catch up. Try again in a moment."
GENERIC = "This monster can’t attack right now. It may have attacked already this turn, or a card, relic or curse stops it."
REASONS = {
    DEFENSE: {
        "de": "Monster in Verteidigungsposition können nicht angreifen.",
        "es": "Los monstruos en Posición de Defensa no pueden atacar.",
        "fr": "Les monstres en Position de Défense ne peuvent pas attaquer.",
        "it": "I mostri in Posizione di Difesa non possono attaccare.",
        "pt": "Monstros em Posição de Defesa não podem atacar.",
        "ja": "守備表示のモンスターは攻撃できません。",
        "ko": "수비 표시 몬스터는 공격할 수 없습니다.",
        "zh": "守备表示的怪兽不能攻击。",
        "ar": "لا يمكن للوحوش في وضع الدفاع أن تهاجم.",
    },
    NO_DIRECT: {
        "de": "{0}: Monster, die du kontrollierst, können nicht direkt angreifen, und dein Gegner kontrolliert keine Monster.",
        "es": "{0}: los monstruos que controlas no pueden atacar directamente y tu adversario no controla monstruos.",
        "fr": "{0} : les monstres que vous contrôlez ne peuvent pas attaquer directement, et votre adversaire ne contrôle aucun monstre.",
        "it": "{0}: i mostri che controlli non possono attaccare direttamente e il tuo avversario non controlla mostri.",
        "pt": "{0}: os monstros que você controla não podem atacar diretamente, e seu oponente não controla monstros.",
        "ja": "{0}：自分のモンスターは直接攻撃できず、相手フィールドにモンスターがいません。",
        "ko": "{0}: 자신 필드의 몬스터는 직접 공격할 수 없고, 상대 필드에 몬스터가 없습니다.",
        "zh": "{0}：自己场上的怪兽不能直接攻击，而对方场上没有怪兽。",
        "ar": "{0}: لا يمكن للوحوش التي تتحكم فيها أن تهاجم مباشرة، وخصمك لا يتحكم في أي وحوش.",
    },
    WAIT: {
        "de": "Warte, bis das Spiel deines Gegners aufgeholt hat. Versuche es gleich noch einmal.",
        "es": "Esperando a que la partida de tu adversario se ponga al día. Inténtalo de nuevo en un momento.",
        "fr": "En attente de la partie de votre adversaire. Réessayez dans un instant.",
        "it": "In attesa che la partita del tuo avversario si aggiorni. Riprova tra un momento.",
        "pt": "Aguardando o jogo do seu oponente se atualizar. Tente novamente em instantes.",
        "ja": "相手のゲームが追いつくのを待っています。少し待ってからもう一度お試しください。",
        "ko": "상대의 게임이 따라오기를 기다리는 중입니다. 잠시 후 다시 시도하세요.",
        "zh": "正在等待对手的游戏同步。请稍后再试。",
        "ar": "في انتظار أن تلحق لعبة خصمك. حاول مرة أخرى بعد لحظة.",
    },
    GENERIC: {
        "de": "Dieses Monster kann gerade nicht angreifen. Vielleicht hat es in diesem Spielzug schon angegriffen, oder eine Karte, ein Relikt oder ein Fluch hindert es daran.",
        "es": "Este monstruo no puede atacar ahora. Puede que ya haya atacado este turno, o que una carta, reliquia o maldición se lo impida.",
        "fr": "Ce monstre ne peut pas attaquer pour le moment. Il a peut-être déjà attaqué ce tour-ci, ou une carte, une relique ou une malédiction l’en empêche.",
        "it": "Questo mostro non può attaccare ora. Potrebbe aver già attaccato in questo turno, oppure una carta, una reliquia o una maledizione glielo impedisce.",
        "pt": "Este monstro não pode atacar agora. Ele pode já ter atacado neste turno, ou um card, relíquia ou maldição o impede.",
        "ja": "このモンスターは今は攻撃できません。このターンすでに攻撃したか、カード・レリック・呪いによって攻撃できません。",
        "ko": "이 몬스터는 지금 공격할 수 없습니다. 이번 턴에 이미 공격했거나, 카드, 유물 또는 저주가 막고 있습니다.",
        "zh": "这只怪兽现在不能攻击。它可能在这个回合已经攻击过，或者被卡片、遗物或诅咒阻止。",
        "ar": "لا يمكن لهذا الوحش الهجوم الآن. ربما هاجم بالفعل في هذا الدور، أو أن بطاقة أو أثرًا أو لعنة تمنعه.",
    },
}


def swap(text, old, new, what):
    assert text.count(old) == 1, (what, old)
    return text.replace(old, new, 1)


def main():
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        dark_key = next(k for k in table if k.startswith(DARK_OLD))
        dark_new_key = DARK_NEW + dark_key[len(DARK_OLD) :]
        first = (
            (lambda n: AR_FIRST[n])
            if lang == "ar"
            else (lambda n: tuple(x.replace("{n}", str(n)) for x in FIRST[lang]))
        )
        terms = {
            STAFF_NEW: swap(table[STAFF_OLD], *first(300), (lang, "Magician Staff")),
            dark_new_key: swap(
                table[dark_key], *first(600), (lang, "Immortal Dark Magic")
            ),
            HOUR_NEW: swap(table[HOUR_OLD], *HOUR[lang], (lang, "Final Hour")),
        }
        terms.update({en: values[lang] for en, values in REASONS.items()})
        count = 0
        for key, value in terms.items():
            if key not in table:
                table[key] = value
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    de = json.loads((ROOT / "data/i18n/ui/de.json").read_text(encoding="utf8"))
    dark_new_key = next(k for k in de if k.startswith(DARK_NEW))
    fresh = [
        {
            "group": "relic",
            "en": STAFF_NEW,
            "kind": "exact",
            "ctx": "Magician Staff relic text (artifact_text.py), Discord Dec 9",
        },
        {
            "group": "relic",
            "en": dark_new_key,
            "kind": "exact",
            "ctx": "Immortal Dark Magic fused relic text (relic_fusions.py), Discord Dec 9",
        },
        {
            "group": "relic",
            "en": HOUR_NEW,
            "kind": "exact",
            "ctx": "Final Hour relic text (artifact_expansion.py), itch Dec 9",
        },
        {
            "group": "ui",
            "en": DEFENSE,
            "kind": "exact",
            "ctx": "greyed Attack reason (activation-reasons.js), flag Dec 9",
        },
        {
            "group": "ui",
            "en": NO_DIRECT,
            "kind": "pattern",
            "ctx": "greyed Attack reason (activation-reasons.js), flag Dec 9; {0} is a relic",
        },
        {
            "group": "ui",
            "en": WAIT,
            "kind": "exact",
            "ctx": "Draft/Collector duel answer held for the hub (collector-ui.js HUB_HANDOVER_WAIT), Discord Dec 9",
        },
        {
            "group": "ui",
            "en": GENERIC,
            "kind": "exact",
            "ctx": "greyed Attack reason (activation-reasons.js), flag Dec 9",
        },
    ]
    fresh = [r for r in fresh if r["en"] not in known]
    rows.extend(fresh)
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    sys.path.insert(0, str(ROOT / "tools/i18n"))
    from build_bundles import build

    build()
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
