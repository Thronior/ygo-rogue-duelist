"""Run end screen (user, 2026-11-29): looping is offered as "Endless Mode", a name players already know, after a
Discord player asked what loops are for. The texts and buttons go in every language, using each language's existing
word for a loop and its existing "Endless" wording. Existing translations are never overwritten. Run once; running it
again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
PATTERN = "pattern"
TERMS = {
    "Continue to Endless Mode": (
        "Weiter zum Endlosmodus",
        "Continuar al modo infinito",
        "Continuer en mode sans fin",
        "Continua in modalità infinita",
        "Continuar para o modo infinito",
        "エンドレスモードに進む",
        "무한 모드로 계속",
        "进入无尽模式",
    ),
    "Next Endless loop": (
        "Nächster Endlos-Zyklus",
        "Siguiente vuelta infinita",
        "Boucle sans fin suivante",
        "Prossimo ciclo infinito",
        "Próximo ciclo infinito",
        "エンドレスの次の周回へ",
        "다음 무한 루프",
        "下一个无尽周目",
    ),
    "You conquered the final Endless Mode loop.": (
        "Du hast den letzten Zyklus des Endlosmodus bezwungen.",
        "Has conquistado la última vuelta del modo infinito.",
        "Vous avez conquis la dernière boucle du mode sans fin.",
        "Hai conquistato l'ultimo ciclo della modalità infinita.",
        "Você conquistou o último ciclo do modo infinito.",
        "エンドレスモード最後の周回を制覇しました。",
        "무한 모드의 마지막 루프를 정복했습니다.",
        "你征服了无尽模式的最后一个周目。",
    ),
    "Continue to Endless Mode? Keep this deck, face {0} and take on harder and harder loops.": (
        "Weiter zum Endlosmodus? Behalte dieses Deck, tritt gegen {0} an und stelle dich immer schwereren Zyklen.",
        "¿Continuar al modo infinito? Quédate con este deck, enfréntate a {0} y supera vueltas cada vez más difíciles.",
        "Continuer en mode sans fin ? Gardez ce deck, affrontez {0} et relevez des boucles de plus en plus difficiles.",
        "Continuare in modalità infinita? Tieni questo Deck, affronta {0} e supera cicli sempre più difficili.",
        "Continuar para o modo infinito? Mantenha este deck, enfrente {0} e encare ciclos cada vez mais difíceis.",
        "エンドレスモードに進みますか？このデッキのまま{0}と対戦し、どんどん厳しくなる周回に挑みます。",
        "무한 모드로 계속할까요? 이 덱을 유지한 채 {0}와(과) 대결하고 점점 더 어려워지는 루프에 도전합니다.",
        "进入无尽模式？保留这套卡组，挑战{0}，迎接越来越难的周目。",
    ),
    "{0} defeated. Continue to the next Endless Mode loop? Keep your cards, coins and relics. Each loop adds 100 enemy ATK/DEF and 2,000 enemy LP.": (
        "{0} besiegt. Weiter zum nächsten Zyklus des Endlosmodus? Du behältst Karten, Münzen und Relikte. Jeder Zyklus gibt Gegnern 100 ATK/DEF und 2.000 LP mehr.",
        "{0} derrotado. ¿Continuar a la siguiente vuelta del modo infinito? Conservas tus cartas, monedas y reliquias. Cada vuelta da a los enemigos 100 ATK/DEF y 2.000 LP más.",
        "{0} vaincu. Continuer vers la boucle suivante du mode sans fin ? Gardez vos cartes, pièces et reliques. Chaque boucle donne 100 ATK/DEF et 2 000 LP de plus aux ennemis.",
        "{0} sconfitto. Continuare con il prossimo ciclo della modalità infinita? Tieni carte, monete e reliquie. Ogni ciclo dà ai nemici 100 ATK/DEF e 2.000 LP in più.",
        "{0} derrotado. Continuar para o próximo ciclo do modo infinito? Você mantém cartas, moedas e relíquias. Cada ciclo dá aos inimigos 100 ATK/DEF e 2.000 LP a mais.",
        "{0}を撃破。エンドレスモードの次の周回に進みますか？カード、コイン、レリックはそのまま。周回ごとに敵の攻撃力・守備力が100、LPが2,000増えます。",
        "{0} 격파. 무한 모드의 다음 루프로 계속할까요? 카드, 코인, 렐릭은 그대로 유지됩니다. 루프마다 적의 공격력/수비력이 100, LP가 2,000 늘어납니다.",
        "已击败{0}。进入无尽模式的下一个周目？卡牌、金币和遗物都会保留。每个周目敌人的攻击力/守备力+100，LP+2,000。",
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
                "group": "ui",
                "en": key,
                "kind": PATTERN if "{0}" in key else "exact",
                "ctx": "mobile.js run end: Endless Mode wording (2026-11-29)",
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
