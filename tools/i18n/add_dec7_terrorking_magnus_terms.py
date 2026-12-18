"""User, 2026-12-07 (itch.io report, MarcelloMathsGuy): Terrorking Magnus also recovers twice the LP that Pandemonium saves
you, as its ingredient Demonic Pact recovered half. The relic's new text in 8 languages. Existing translations are never
overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    'Whenever you pay LP for an Archfiend card, recover twice the amount paid. If "Pandemonium" prevents an Archfiend monster’s Standby Phase cost, recover twice the prevented amount. Each Archfiend monster you control gains 400 ATK for each Archfiend monster you control, including itself.': (
        "Immer wenn du LP für eine Erzunterweltler-Karte zahlst, erhältst du das Doppelte des gezahlten Betrags. Falls „Pandämonium“ die Kosten eines Erzunterweltler-Monsters in der Standby Phase verhindert, erhältst du das Doppelte des verhinderten Betrags. Jedes Erzunterweltler-Monster, das du kontrollierst, erhält 400 ATK für jedes Erzunterweltler-Monster, das du kontrollierst, einschließlich sich selbst.",
        'Cada vez que pagues LP por una carta Archidemonio, recupera el doble de la cantidad pagada. Si "Pandemonium" evita el coste de la Standby Phase de un monstruo Archidemonio, recupera el doble de la cantidad evitada. Cada monstruo Archidemonio que controles gana 400 ATK por cada monstruo Archidemonio que controles, incluido él mismo.',
        'Chaque fois que vous payez des LP pour une carte Archdémon, regagnez le double du montant payé. Si "Pandémonium" empêche le coût de Standby Phase d\'un monstre Archdémon, regagnez le double du montant évité. Chaque monstre Archdémon que vous contrôlez gagne 400 ATK pour chaque monstre Archdémon que vous contrôlez, y compris lui-même.',
        'Ogni volta che paghi LP per una carta Arcidemone, recupera il doppio della somma pagata. Se "Pandemonio" impedisce il costo della Standby Phase di un mostro Arcidemone, recupera il doppio dell\'ammontare impedito. Ogni mostro Arcidemone che controlli guadagna 400 ATK per ogni mostro Arcidemone che controlli, incluso se stesso.',
        'Sempre que você pagar LP por um card Arquidemônio, recupere o dobro da quantia paga. Se "Pandemônio" impedir o custo da Fase de Apoio de um monstro Arquidemônio, recupere o dobro da quantidade impedida. Cada monstro Arquidemônio que você controla ganha 400 ATK para cada monstro Arquidemônio que você controla, incluindo ele mesmo.',
        "「デーモン」カードのためにLPを払う度に、払った数値の2倍のLPを回復する。「万魔殿－悪魔の巣窟－」によって「デーモン」モンスターのスタンバイフェイズのコストが払われなかった場合、払われなかった数値の2倍のLPを回復する。自分フィールドの「デーモン」モンスターの攻撃力は、それ自身を含む自分フィールドの「デーモン」モンスターの数×400アップする。",
        '"데몬" 카드를 위해 LP를 지불할 때마다, 지불한 수치의 2배만큼 LP를 회복한다. 「팬더모니엄－악마의 소굴－」로 "데몬" 몬스터의 스탠바이 페이즈 코스트를 지불하지 않게 된 경우, 그 지불하지 않은 수치의 2배만큼 LP를 회복한다. 자신 필드의 "데몬" 몬스터의 공격력은 그 자신을 포함한 자신 필드의 "데몬" 몬스터의 수 × 400 올린다.',
        "每次为「恶魔」卡支付基本分，回复支付数值2倍的基本分。「万魔殿-恶魔的巢窟-」让「恶魔」怪兽不用支付准备阶段的代价的场合，回复免除数值2倍的基本分。自己场上的「恶魔」怪兽的攻击力上升包括自身在内的自己场上的「恶魔」怪兽数量×400。",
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
        for key, values in TERMS.items():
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
                "group": "relic",
                "en": key,
                "kind": "exact",
                "ctx": "fused relic effect (terrorking_magnus), Pandemonium refund 2026-12-07",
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
