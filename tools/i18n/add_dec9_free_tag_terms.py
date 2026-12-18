"""Free Duels Tag Duel and Random button (user, 2026-12-09): the Tag Duel switch, the Random button, the Tag setup's
subtitle, footer, team relics and deck check, and the partner's error toast. Every language, Arabic included; Arabic
also gets the three Free Duels setup lines it was still missing.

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

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]
TERMS = {
    "Tag Duel": (
        "Tag-Duell",
        "Duelo Tag",
        "Duel Tag",
        "Duello Tag",
        "タッグデュエル",
        "태그 듀얼",
        "Duelo Tag",
        "双打决斗",
    ),
    "Random opponents": (
        "Zufällige Gegner",
        "Adversarios al azar",
        "Adversaires au hasard",
        "Avversari casuali",
        "ランダムな相手",
        "무작위 상대",
        "Oponentes aleatórios",
        "随机对手",
    ),
    "You and a CPU partner against two CPU opponents. Nothing here changes your progress.": (
        "Du und ein CPU-Partner gegen zwei CPU-Gegner. Nichts hier verändert deinen Fortschritt.",
        "Tú y un compañero CPU contra dos adversarios CPU. Nada de aquí cambia tu progreso.",
        "Toi et un partenaire CPU contre deux adversaires CPU. Rien ici ne modifie ta progression.",
        "Tu e un compagno CPU contro due avversari CPU. Nulla qui cambia i tuoi progressi.",
        "あなたとCPUパートナーで、2人のCPU相手とデュエルします。ここでの結果は進行状況に影響しません。",
        "당신과 CPU 파트너가 CPU 상대 둘과 듀얼합니다. 여기서는 진행 상황이 바뀌지 않습니다.",
        "Você e um parceiro CPU contra dois oponentes CPU. Nada aqui altera seu progresso.",
        "你和一名电脑搭档对战两名电脑对手。这里的一切都不会改变你的进度。",
    ),
    "8,000 LP per team · Nothing is saved": (
        "Je Team 8.000 LP · Nichts wird gespeichert",
        "8000 LP por equipo · No se guarda nada",
        "8000 LP par équipe · Rien n'est sauvegardé",
        "8.000 LP per squadra · Non viene salvato nulla",
        "チームごとに8000LP · 何も保存されません",
        "팀당 8000 LP · 아무것도 저장되지 않습니다",
        "8.000 LP por equipe · Nada é salvo",
        "每队 8000 LP · 不会保存任何内容",
    ),
    "Team relics": (
        "Team-Relikte",
        "Reliquias del equipo",
        "Reliques de l'équipe",
        "Reliquie della squadra",
        "チームのレリック",
        "팀 유물",
        "Relíquias da equipe",
        "队伍遗物",
    ),
    "Every deck needs at least one Main Deck card.": (
        "Jedes Deck braucht mindestens eine Karte im Main Deck.",
        "Cada deck necesita al menos una carta en el Deck Principal.",
        "Chaque Deck doit avoir au moins une carte dans le Main Deck.",
        "Ogni Deck deve avere almeno una carta nel Main Deck.",
        "すべてのデッキにメインデッキのカードが1枚以上必要です。",
        "모든 덱에 메인 덱 카드가 1장 이상 필요합니다.",
        "Cada Deck precisa de pelo menos um card no Deck Principal.",
        "每副卡组的主卡组都至少需要 1 张卡。",
    ),
    "Partner paused:": (
        "Partner pausiert:",
        "Compañero en pausa:",
        "Le partenaire a mis en pause :",
        "Compagno in pausa:",
        "パートナーが一時停止中：",
        "파트너 일시정지:",
        "Parceiro pausou:",
        "队友已暂停：",
    ),
}
AR = {
    "Tag Duel": "مبارزة زوجية",
    "Random opponents": "خصوم عشوائيون",
    "You and a CPU partner against two CPU opponents. Nothing here changes your progress.": "أنت وشريك يتحكم فيه الحاسوب ضد خصمين يتحكم فيهما الحاسوب. لا شيء هنا يغيّر تقدّمك.",
    "8,000 LP per team · Nothing is saved": "8,000 نقاط الحياة لكل فريق · لا يُحفظ شيء",
    "Team relics": "آثار الفريق",
    "Every deck needs at least one Main Deck card.": "تحتاج كل مجموعة إلى بطاقة واحدة على الأقل في المجموعة الرئيسية.",
    "Partner paused:": "توقف الشريك:",
}
# Free Duels setup lines Arabic did not have yet (the same screen).
AR_SCREEN = {
    "8,000 LP each · Nothing is saved": "8,000 نقاط الحياة لكل منهما · لا يُحفظ شيء",
    "Build any deck and duel any opponent. Nothing here changes your progress.": "ابنِ أي مجموعة وبارز أي خصم. لا شيء هنا يغيّر تقدّمك.",
    "Both decks need at least one Main Deck card.": "تحتاج كلتا المجموعتين إلى بطاقة واحدة على الأقل في المجموعة الرئيسية.",
}
assert set(AR) == set(TERMS) and all(len(v) == len(LANGS) for v in TERMS.values())


def main():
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
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    path = ROOT / "data/i18n/ui/ar.json"
    table = json.loads(path.read_text(encoding="utf8"))
    fresh_ar = {
        key: text for key, text in {**AR, **AR_SCREEN}.items() if key not in table
    }
    if fresh_ar:
        table.update(fresh_ar)
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    added["ar"] = len(fresh_ar)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "Dec 9: Free Duels Tag Duel and Random (sandbox-setup.js, mobile.js)",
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
