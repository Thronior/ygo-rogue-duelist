"""Nov 28 behaviour-flag additions in all 8 languages: effect names the card database leaves blank (Second Goblin's
position change and Kiryu's direct attack, android/web/src/engine/engine.js EFFECT_TEXT). Never overwrites a translation.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
L = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]


def t(*values):
    return dict(zip(L, values))


TERMS = {
    "Change the equipped monster's battle position": t(
        "Ändere die Kampfposition des ausgerüsteten Monsters",
        "Cambia la posición de batalla del monstruo equipado",
        "Change la position de combat du monstre équipé",
        "Cambia la posizione di battaglia del mostro equipaggiato",
        "装備モンスターの表示形式を変更する",
        "장착 몬스터의 표시 형식을 변경",
        "Mude a posição de batalha do monstro equipado",
        "改变装备怪兽的表示形式",
    ),
    "Tribute this card: the equipped monster can attack directly this turn": t(
        "Biete diese Karte als Tribut an: Das ausgerüstete Monster kann in diesem Spielzug direkt angreifen",
        "Sacrifica esta carta: el monstruo equipado puede atacar directamente este turno",
        "Sacrifiez cette carte : le monstre équipé peut attaquer directement ce tour",
        "Offri questa carta come Tributo: il mostro equipaggiato può attaccare direttamente in questo turno",
        "このカードをリリースする：このターン、装備モンスターは直接攻撃できる",
        "이 카드를 릴리스: 이번 턴에 장착 몬스터는 직접 공격할 수 있다",
        "Ofereça esta carta como Tributo: o monstro equipado pode atacar diretamente neste turno",
        "解放这张卡：这个回合，装备怪兽可以直接攻击",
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
