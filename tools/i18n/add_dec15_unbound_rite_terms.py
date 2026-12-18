"""Dec 15, Unbound Rite's new text (user: "make unbound rite ritual summon still and don't make it in place of normal summons.
Essentially change it to: You can ritual summon ritual monsters without their ritual spell from your hand or extra deck. Any
ritual spell can summon any ritual monster from your deck or extra deck without tributing any cards for the ritual summon.").
The catalog's relic effect row for unbound_rite gets the new English (relics_dec9b.FUSED), and every language gets its
translation, worded as Silent Rite's and Ritual Archive's texts already are in that language.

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

OLD = (
    "Once per turn, in place of your Normal Summon or Set, you can Special Summon 1 Ritual Monster from your hand by Tributing "
    "the monsters a Normal Summon of its Level would need. Ritual Spell Cards you activate can Ritual Summon any Ritual "
    "Monster from your hand or Deck."
)
NEW = (
    "You can Ritual Summon 1 Ritual Monster from your hand or Extra Deck without a Ritual Spell Card, by Tributing monsters "
    "from your hand or field whose total Levels equal or exceed its Level. Ritual Spell Cards you activate can Ritual Summon "
    "any Ritual Monster from your hand, Deck or Extra Deck, without Tributing."
)
CTX = "relic effect (unbound_rite)"
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
TEXT = (
    "Du kannst 1 Ritualmonster ohne Ritualzauberkarte als Ritualbeschwörung von deiner Hand oder deinem Extra Deck beschwören, indem du Monster von deiner Hand oder deinem Spielfeld als Tribut anbietest, deren Stufen zusammen gleich oder höher als seine Stufe sind. Ritualzauberkarten, die du aktivierst, können jedes beliebige Ritualmonster von deiner Hand, deinem Deck oder deinem Extra Deck als Ritualbeschwörung beschwören, ohne Monster als Tribut anzubieten.",
    "Puedes Invocar por Ritual 1 Monstruo de Ritual desde tu mano o Deck Extra sin una Carta Mágica de Ritual, Sacrificando monstruos de tu mano o Campo cuyos Niveles sumen igual o más que su Nivel. Las Cartas Mágicas de Ritual que actives pueden Invocar por Ritual cualquier Monstruo de Ritual desde tu mano, Deck o Deck Extra, sin Sacrificar monstruos.",
    "Vous pouvez Invoquer par Rituel 1 Monstre Rituel depuis votre main ou Extra Deck sans Carte Magie Rituelle, en Sacrifiant des monstres depuis votre main ou Terrain dont la somme des Niveaux est égale ou supérieure à son Niveau. Les Cartes Magie Rituelle que vous activez peuvent Invoquer par Rituel n'importe quel Monstre Rituel depuis votre main, Deck ou Extra Deck, sans Sacrifier de monstres.",
    "Puoi Evocare tramite Rituale 1 Mostro Rituale dalla tua mano o dal tuo Extra Deck senza una Carta Magia Rituale, offrendo come Tributo mostri dalla tua mano o dal Terreno i cui Livelli totali siano uguali o superiori al suo Livello. Le Carte Magia Rituale che attivi possono Evocare tramite Rituale qualsiasi Mostro Rituale dalla tua mano, dal tuo Deck o dal tuo Extra Deck, senza offrire mostri come Tributo.",
    "Você pode Invocar por Invocação-Ritual 1 Monstro de Ritual da sua mão ou Deck Adicional sem um Card de Magia de Ritual, oferecendo como Tributo monstros da sua mão ou campo cuja soma dos Níveis seja igual ou maior que o Nível dele. Os Cards de Magia de Ritual que você ativar podem Invocar por Invocação-Ritual qualquer Monstro de Ritual da sua mão, Deck ou Deck Adicional, sem oferecer monstros como Tributo.",
    "自分は儀式魔法カードを使わずに、レベルの合計が儀式召喚するモンスターのレベル以上になるように手札・自分フィールドのモンスターをリリースし、手札・エクストラデッキから儀式モンスター1体を儀式召喚できる。自分が発動した儀式魔法カードは、モンスターをリリースせずに、手札・デッキ・エクストラデッキから任意の儀式モンスターを儀式召喚できる。",
    "자신은 의식 마법 카드를 사용하지 않고, 레벨의 합계가 의식 소환할 몬스터의 레벨 이상이 되도록 패 / 자신 필드의 몬스터를 릴리스하고, 패 / 엑스트라 덱에서 의식 몬스터 1장을 의식 소환할 수 있다. 자신이 발동한 의식 마법 카드는, 몬스터를 릴리스하지 않고, 패 / 덱 / 엑스트라 덱에서 아무 의식 몬스터나 의식 소환할 수 있다.",
    "自己可以不使用仪式魔法卡，从自己的手卡·场上把等级合计直到仪式召唤的怪兽的等级以上的怪兽解放，从手卡·额外卡组把1只仪式怪兽仪式召唤。自己发动的仪式魔法卡可以不把怪兽解放，从手卡·卡组·额外卡组把任意仪式怪兽仪式召唤。",
    "自己可以不使用儀式魔法卡，從自己的手牌·場上把等級合計直到儀式召喚的怪獸的等級以上的怪獸解放，從手牌·額外牌組把1隻儀式怪獸儀式召喚。自己發動的儀式魔法卡可以不把怪獸解放，從手牌·牌組·額外牌組把任意儀式怪獸儀式召喚。",
    "يمكنك القيام باستدعاء طقوس لوحش طقوس واحد من يدك أو مجموعتك الإضافية دون بطاقة سحر طقوس، بتقديم وحوش من يدك أو ميدانك كقرابين يساوي مجموع مستوياتها مستواه أو يتجاوزه. يمكن لبطاقات سحر الطقوس التي تفعّلها القيام باستدعاء طقوس لأي وحش طقوس من يدك أو مجموعتك أو مجموعتك الإضافية، دون تقديم وحوش كقرابين.",
)
assert len(TEXT) == len(LANGS)


def update_table(table, lang):
    """Adds the translation to one language table (a dict keyed by English); returns True if it changed."""
    if NEW in table:
        return False
    table[NEW] = TEXT[LANGS.index(lang)]
    return True


def update_catalog(rows):
    """Points the unbound_rite effect row at the new English; returns True if it changed."""
    changed = False
    for row in rows:
        if row.get("ctx") == CTX and row.get("en") == OLD:
            row["en"] = NEW
            changed = True
    if not any(row.get("en") == NEW for row in rows):
        rows.append({"group": "relic", "en": NEW, "kind": "exact", "ctx": CTX})
        changed = True
    return changed


def dump(data):
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


def main():
    import relics_dec9b

    assert [row[2] for row in relics_dec9b.FUSED if row[0] == "unbound_rite"] == [
        NEW
    ], "relics_dec9b.FUSED text differs"
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        if update_table(table, lang):
            write_text(path, dump(table), encoding="utf8", newline="\n")
            added[lang] = 1
    path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(path.read_text(encoding="utf8"))
    catalog = update_catalog(rows)
    if catalog:
        write_text(path, dump(rows), encoding="utf8", newline="\n")
    print("added", added, "catalog changed", catalog)


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "game"))
    import game_path

    game_path.install()
    main()
