"""New interface strings from the user's 2026-12-07 decisions, in every language:
- Collection › Relics counts fused relics ("Fused Relics · 3 / 11 discovered") and shows undiscovered ones as a
  silhouette titled "Not discovered yet".
- The new-run dialog: a small "Easy mode" button with its warning underneath, an "or" divider, "Start a normal run",
  and a confirmation before an Easy run.
Existing translations are never overwritten. Re-running changes nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "{0} / {1} discovered": (
        "pattern",
        "mobile.js Collection › Relics fused relic count",
        (
            "{0} / {1} entdeckt",
            "{0} / {1} descubiertas",
            "{0} / {1} découvertes",
            "{0} / {1} scoperte",
            "{0} / {1} descobertas",
            "{0} / {1} 発見済み",
            "{0} / {1} 발견",
            "已发现 {0} / {1}",
        ),
    ),
    "Not discovered yet": (
        "exact",
        "mobile.js Collection › Relics undiscovered fused relic (title)",
        (
            "Noch nicht entdeckt",
            "Aún no descubierta",
            "Pas encore découverte",
            "Non ancora scoperta",
            "Ainda não descoberta",
            "未発見",
            "아직 발견하지 않음",
            "尚未发现",
        ),
    ),
    "New run": (
        "exact",
        "mobile.js new-run dialog title",
        (
            "Neuer Durchlauf",
            "Nueva partida",
            "Nouvelle partie",
            "Nuova partita",
            "Nova jornada",
            "新しいラン",
            "새 런",
            "新冒险",
        ),
    ),
    "or": (
        "exact",
        "mobile.js new-run dialog divider between Easy mode and a normal run",
        ("oder", "o", "ou", "o", "ou", "または", "또는", "或"),
    ),
    "Start a normal run": (
        "exact",
        "mobile.js new-run dialog main button",
        (
            "Normalen Durchlauf starten",
            "Empezar una partida normal",
            "Lancer une partie normale",
            "Inizia una partita normale",
            "Iniciar uma jornada normal",
            "通常のランを開始",
            "일반 런 시작",
            "开始普通冒险",
        ),
    ),
    "Disables all unlocks and achievements": (
        "exact",
        "mobile.js new-run dialog line under Easy mode (shown in capitals)",
        (
            "Deaktiviert alle Freischaltungen und Erfolge",
            "Desactiva todos los desbloqueos y logros",
            "Désactive tous les déblocages et succès",
            "Disattiva tutti gli sblocchi e gli obiettivi",
            "Desativa todos os desbloqueios e conquistas",
            "すべてのアンロックと実績が無効になります",
            "모든 해금과 업적이 비활성화됩니다",
            "禁用所有解锁和成就",
        ),
    ),
    "You're about to play on Easy mode. All unlocks and achievements are disabled on Easy mode. Continue?": (
        "exact",
        "mobile.js Easy mode confirmation",
        (
            "Du spielst gleich im Leichten Modus. Im Leichten Modus sind alle Freischaltungen und Erfolge deaktiviert. Fortfahren?",
            "Vas a jugar en modo fácil. En el modo fácil se desactivan todos los desbloqueos y logros. ¿Continuar?",
            "Vous allez jouer en mode facile. Tous les déblocages et succès sont désactivés en mode facile. Continuer ?",
            "Stai per giocare in modalità facile. In modalità facile tutti gli sblocchi e gli obiettivi sono disattivati. Continuare?",
            "Você vai jogar no modo fácil. No modo fácil, todos os desbloqueios e conquistas ficam desativados. Continuar?",
            "イージーモードでプレイしようとしています。イージーモードではすべてのアンロックと実績が無効になります。続けますか？",
            "쉬움 모드로 플레이하려고 합니다. 쉬움 모드에서는 모든 해금과 업적이 비활성화됩니다. 계속할까요?",
            "你即将以简单模式游玩。简单模式下所有解锁和成就都将被禁用。继续吗？",
        ),
    ),
}


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, (_, _, values) in TERMS.items():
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
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": TERMS[key][0],
                "ctx": TERMS[key][1] + " (2026-12-07)",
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
