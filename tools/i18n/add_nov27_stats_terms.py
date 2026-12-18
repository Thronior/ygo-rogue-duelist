"""Nov 27 Stats screens in all 8 languages: the wins and losses behind a win rate, shown on hover and on tap
(global-stats.js winLossText; CITYDRIVER, Discord 2026-11-27). Never overwrites a translation.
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
    "Wins: {0} · Losses: {1}": t(
        "Siege: {0} · Niederlagen: {1}",
        "Victorias: {0} · Derrotas: {1}",
        "Victoires : {0} · Défaites : {1}",
        "Vittorie: {0} · Sconfitte: {1}",
        "勝利数：{0} · 敗北数：{1}",
        "승리: {0} · 패배: {1}",
        "Vitórias: {0} · Derrotas: {1}",
        "胜利：{0} · 败北：{1}",
    ),
    "CPU wins: {0} · CPU losses: {1}": t(
        "CPU-Siege: {0} · CPU-Niederlagen: {1}",
        "Victorias de la CPU: {0} · Derrotas de la CPU: {1}",
        "Victoires du CPU : {0} · Défaites du CPU : {1}",
        "Vittorie CPU: {0} · Sconfitte CPU: {1}",
        "CPUの勝利：{0} · CPUの敗北：{1}",
        "CPU 승리: {0} · CPU 패배: {1}",
        "Vitórias da CPU: {0} · Derrotas da CPU: {1}",
        "CPU胜：{0} · CPU负：{1}",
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
