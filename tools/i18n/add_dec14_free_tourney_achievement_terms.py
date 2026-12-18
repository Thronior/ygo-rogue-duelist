"""Dec 14 (free tourney achievements): Free Duels say they don't unlock achievements, except in Tournament mode, whose
duels now count (android/web/src/modes/sandbox-setup.js subtitles, android/web/src/replays/cpu-tournament.js size screen), in every language.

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
    "Build any deck and duel any opponent. Free Duels don't unlock achievements, except in Tournament mode.": (
        "Baue ein beliebiges Deck und duelliere jeden Gegner. Freie Duelle schalten keine Erfolge frei, außer im Turniermodus.",
        "Crea cualquier baraja y enfréntate a cualquier rival. Los Duelos libres no desbloquean logros, salvo en el modo Torneo.",
        "Construis n'importe quel deck et affronte n'importe quel adversaire. Les Duels libres ne débloquent pas de succès, sauf en mode Tournoi.",
        "Crea qualsiasi mazzo e sfida qualsiasi avversario. I Duelli liberi non sbloccano obiettivi, tranne in modalità Torneo.",
        "Monte qualquer deck e duele contra qualquer oponente. Duelos livres não desbloqueiam conquistas, exceto no modo Torneio.",
        "好きなデッキを組んで、好きな相手とデュエルできます。フリーデュエルでは実績は解除されません（トーナメントモードを除く）。",
        "원하는 덱을 만들어 원하는 상대와 듀얼하세요. 프리 듀얼에서는 업적이 해제되지 않습니다(토너먼트 모드 제외).",
        "组建任意卡组，与任意对手决斗。自由决斗不会解锁成就，锦标赛模式除外。",
        "組建任意牌組，與任意對手決鬥。自由決鬥不會解鎖成就，錦標賽模式除外。",
        "ابنِ أي مجموعة وبارز أي خصم. لا تفتح المبارزات الحرة الإنجازات، إلا في وضع البطولة.",
    ),
    "You and a CPU partner against two CPU opponents. Free Duels don't unlock achievements, except in Tournament mode.": (
        "Du und ein CPU-Partner gegen zwei CPU-Gegner. Freie Duelle schalten keine Erfolge frei, außer im Turniermodus.",
        "Tú y un compañero CPU contra dos rivales CPU. Los Duelos libres no desbloquean logros, salvo en el modo Torneo.",
        "Toi et un partenaire CPU contre deux adversaires CPU. Les Duels libres ne débloquent pas de succès, sauf en mode Tournoi.",
        "Tu e un compagno CPU contro due avversari CPU. I Duelli liberi non sbloccano obiettivi, tranne in modalità Torneo.",
        "Você e um parceiro CPU contra dois oponentes CPU. Duelos livres não desbloqueiam conquistas, exceto no modo Torneio.",
        "あなたとCPUパートナーで、2人のCPU相手と戦います。フリーデュエルでは実績は解除されません（トーナメントモードを除く）。",
        "당신과 CPU 파트너가 CPU 상대 둘과 맞붙습니다. 프리 듀얼에서는 업적이 해제되지 않습니다(토너먼트 모드 제외).",
        "你和一名电脑搭档对战两名电脑对手。自由决斗不会解锁成就，锦标赛模式除外。",
        "你和一名電腦搭檔對戰兩名電腦對手。自由決鬥不會解鎖成就，錦標賽模式除外。",
        "أنت وشريك من الكمبيوتر ضد خصمين من الكمبيوتر. لا تفتح المبارزات الحرة الإنجازات، إلا في وضع البطولة.",
    ),
    "The duels you play here count toward achievements.": (
        "Die Duelle, die du hier spielst, zählen für Erfolge.",
        "Los duelos que juegas aquí cuentan para los logros.",
        "Les duels que tu joues ici comptent pour les succès.",
        "I duelli che giochi qui contano per gli obiettivi.",
        "Os duelos que você joga aqui contam para as conquistas.",
        "ここで自分がプレイするデュエルは実績にカウントされます。",
        "여기서 직접 하는 듀얼은 업적에 반영됩니다.",
        "你在这里进行的决斗会计入成就。",
        "你在這裡進行的決鬥會計入成就。",
        "المبارزات التي تلعبها هنا تُحتسب في الإنجازات.",
    ),
}
CTX = "Dec 14 (free tourney achievements): Free Duels unlock achievements only in Tournament mode"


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
