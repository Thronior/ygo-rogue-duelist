"""Nov 27 (second pass) in all 8 languages: Gadget Call is once per turn (Discord: the Gadgets chained into 5 summons in
one go). The old text keeps its translations. Never overwrites a translation."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
L = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]


def t(*values):
    return dict(zip(L, values))


TERMS = {
    'Once per turn, when a "Gadget" monster\'s effect would add another "Gadget" monster to your hand, Special Summon it instead, if you can.': t(
        "Einmal pro Spielzug, wenn der Effekt eines „Apparat“-Monsters ein anderes „Apparat“-Monster deiner Hand hinzufügen würde, beschwöre es stattdessen als Spezialbeschwörung, falls möglich.",
        'Una vez por turno, cuando el efecto de un monstruo "Artilugio" fuera a añadir otro monstruo "Artilugio" a tu mano, Invócalo de Modo Especial en su lugar, si puedes.',
        "Une fois par tour, lorsque l'effet d'un monstre « Gadget » ajouterait un autre monstre « Gadget » à votre main, Invoquez-le Spécialement à la place, si possible.",
        'Una volta per turno, quando l\'effetto di un mostro "Congegno" aggiungerebbe un altro mostro "Congegno" alla tua mano, invece Evocalo Specialmente, se puoi.',
        "1ターンに1度、「ガジェット」モンスターの効果で別の「ガジェット」モンスターが手札に加わる場合、可能なら代わりにそのモンスターを特殊召喚する。",
        '1턴에 1번, "가제트" 몬스터의 효과로 다른 "가제트" 몬스터가 패에 넣어질 경우, 가능하면 대신에 그 몬스터를 특수 소환한다.',
        'Uma vez por turno, quando o efeito de um monstro "Dispositivo" for adicionar outro monstro "Dispositivo" à sua mão, em vez disso, Invoque-o por Invocação-Especial, se puder.',
        "1回合1次，「零件」怪兽的效果让其他「零件」怪兽加入手卡的场合，可能的话，作为代替把那只怪兽特殊召唤。",
    ),
}


def main():
    for lang in L:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for en, tr in TERMS.items():
            table.setdefault(en, tr[lang])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )


if __name__ == "__main__":
    main()
