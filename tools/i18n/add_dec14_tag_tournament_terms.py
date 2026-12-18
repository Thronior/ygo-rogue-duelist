"""Dec 14 (Tag tournaments): the size screen's Tag Duel switch, team counts, the team picker's seat switch and the notes of
android/web/src/replays/cpu-tournament.js, in every language.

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
    "{0} teams": (
        "{0} Teams",
        "{0} equipos",
        "{0} équipes",
        "{0} squadre",
        "{0} equipes",
        "{0}チーム",
        "{0}팀",
        "{0} 支队伍",
        "{0} 支隊伍",
        "{0} فرق",
    ),
    "Tournament · {0} teams": (
        "Turnier · {0} Teams",
        "Torneo · {0} equipos",
        "Tournoi · {0} équipes",
        "Torneo · {0} squadre",
        "Torneio · {0} equipes",
        "トーナメント · {0}チーム",
        "토너먼트 · {0}팀",
        "锦标赛 · {0} 支队伍",
        "錦標賽 · {0} 支隊伍",
        "البطولة · {0} فرق",
    ),
    "Teams of two share their LP.": (
        "Zweierteams teilen sich ihre LP.",
        "Los equipos de dos comparten sus LP.",
        "Les équipes de deux partagent leurs LP.",
        "Le squadre da due condividono i LP.",
        "Equipes de dois compartilham seus LP.",
        "2人1組のチームはLPを共有します。",
        "2인 팀은 LP를 공유합니다.",
        "两人一队，共享 LP。",
        "兩人一隊，共享 LP。",
        "تتشارك الفرق الثنائية نقاط الحياة.",
    ),
    "Teams of two share their LP. A CPU partner duels beside you.": (
        "Zweierteams teilen sich ihre LP. Ein CPU-Partner duelliert sich an deiner Seite.",
        "Los equipos de dos comparten sus LP. Un compañero CPU se bate a tu lado.",
        "Les équipes de deux partagent leurs LP. Un partenaire CPU se bat à tes côtés.",
        "Le squadre da due condividono i LP. Un compagno CPU duella al tuo fianco.",
        "Equipes de dois compartilham seus LP. Um parceiro CPU duela ao seu lado.",
        "2人1組のチームはLPを共有します。CPUパートナーがあなたと一緒にデュエルします。",
        "2인 팀은 LP를 공유합니다. CPU 파트너가 함께 듀얼합니다.",
        "两人一队，共享 LP。电脑搭档与你并肩决斗。",
        "兩人一隊，共享 LP。電腦搭檔與你並肩決鬥。",
        "تتشارك الفرق الثنائية نقاط الحياة. يبارز شريك من الكمبيوتر إلى جانبك.",
    ),
    "Tap your own slot to change your deck or your partner.": (
        "Tippe auf deinen Platz, um dein Deck oder deinen Partner zu ändern.",
        "Toca tu casilla para cambiar tu baraja o tu compañero.",
        "Touche ton emplacement pour changer ton deck ou ton partenaire.",
        "Tocca il tuo slot per cambiare il tuo mazzo o il tuo compagno.",
        "Toque no seu espaço para mudar seu deck ou seu parceiro.",
        "自分の枠をタップすると、デッキやパートナーを変更できます。",
        "내 자리를 탭해 덱이나 파트너를 바꾸세요.",
        "点击你的位置以更换卡组或搭档。",
        "點擊你的位置以更換牌組或搭檔。",
        "اضغط على خانتك لتغيير مجموعتك أو شريكك.",
    ),
    "Duelist 1": (
        "Duellant 1",
        "Duelista 1",
        "Duelliste 1",
        "Duellante 1",
        "Duelista 1",
        "デュエリスト1",
        "듀얼리스트 1",
        "决斗者 1",
        "決鬥者 1",
        "المبارز 1",
    ),
    "Duelist 2": (
        "Duellant 2",
        "Duelista 2",
        "Duelliste 2",
        "Duellante 2",
        "Duelista 2",
        "デュエリスト2",
        "듀얼리스트 2",
        "决斗者 2",
        "決鬥者 2",
        "المبارز 2",
    ),
    "Your partner": (
        "Dein Partner",
        "Tu compañero",
        "Ton partenaire",
        "Il tuo compagno",
        "Seu parceiro",
        "あなたのパートナー",
        "내 파트너",
        "你的搭档",
        "你的搭檔",
        "شريكك",
    ),
}
CTX = "Dec 14 (Tag tournaments): Watch CPU duel and Free Duels tournaments of two-duelist teams"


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
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": CTX,
            }
        )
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
