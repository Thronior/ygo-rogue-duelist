"""Adds the main-game strings for the Shadow Betting minigame (user, 2026-11-29): its menu card, the achievement that
unlocks it (losing an Opening Duel; the description is only a hint) and the end-screen line. "Shadow Betting" stays the
English name in European languages, as the game's other mode names do; ja/ko/zh get a translated name. The minigame's own
screen is English-only and marked data-no-i18n. Existing translations are never overwritten. Run once; running it again
changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Shadow Betting": (
        "Shadow Betting",
        "Shadow Betting",
        "Shadow Betting",
        "Shadow Betting",
        "Shadow Betting",
        "シャドウ・ベッティング",
        "섀도 베팅",
        "暗影赌局",
    ),
    "Bet on CPU duels. Grow your winnings.": (
        "Wette auf CPU-Duelle. Lass deinen Gewinn wachsen.",
        "Apuesta en duelos de la CPU. Haz crecer tus ganancias.",
        "Pariez sur des duels de CPU. Faites fructifier vos gains.",
        "Scommetti sui duelli della CPU. Fai crescere le tue vincite.",
        "Aposte em duelos da CPU. Aumente seus ganhos.",
        "CPU同士のデュエルに賭けて、賞金を増やそう。",
        "CPU 듀얼에 베팅하고 상금을 불려 보세요.",
        "押注电脑对决，让你的奖金越滚越多。",
    ),
    "Lose to the weakest opponent in the game.": (
        "Verliere gegen den schwächsten Gegner des Spiels.",
        "Pierde contra el rival más débil del juego.",
        "Perdez contre l'adversaire le plus faible du jeu.",
        "Perdi contro l'avversario più debole del gioco.",
        "Perca para o oponente mais fraco do jogo.",
        "ゲームで一番弱い相手に負ける。",
        "게임에서 가장 약한 상대에게 패배하세요.",
        "输给游戏中最弱的对手。",
    ),
    "Unlock minigame": (
        "Minispiel freischalten",
        "Desbloquea un minijuego",
        "Débloque un mini-jeu",
        "Sblocca un minigioco",
        "Desbloqueia um minijogo",
        "ミニゲーム解放",
        "미니게임 해금",
        "解锁小游戏",
    ),
    "Unlocked Shadow Betting": (
        "Shadow Betting freigeschaltet",
        "Shadow Betting desbloqueado",
        "Shadow Betting débloqué",
        "Shadow Betting sbloccato",
        "Shadow Betting desbloqueado",
        "シャドウ・ベッティング解放",
        "섀도 베팅 해금",
        "已解锁暗影赌局",
    ),
    # Hover texts on the minigame's buttons (title attributes; the translation coverage check reads them).
    "Regress and skill tree": (
        "Neustart und Talentbaum",
        "Reinicio y árbol de habilidades",
        "Régression et arbre de talents",
        "Regressione e albero delle abilità",
        "Regressão e árvore de habilidades",
        "リグレスとスキルツリー",
        "회귀 및 스킬 트리",
        "重置与技能树",
    ),
    "CPU deck stats": (
        "CPU-Deckstatistiken",
        "Estadísticas de mazos de la CPU",
        "Statistiques des decks CPU",
        "Statistiche dei mazzi CPU",
        "Estatísticas de decks da CPU",
        "CPUデッキの統計",
        "CPU 덱 통계",
        "电脑卡组统计",
    ),
    "Income ×{0} · {1}s": (
        "Einkommen ×{0} · {1} s",
        "Ingresos ×{0} · {1} s",
        "Revenu ×{0} · {1} s",
        "Entrate ×{0} · {1} s",
        "Renda ×{0} · {1} s",
        "収入 ×{0}・{1}秒",
        "수입 ×{0} · {1}초",
        "收入 ×{0} · {1}秒",
    ),
    "Cheer {0}%": (
        "Jubel {0} %",
        "Ánimo {0} %",
        "Encouragements {0} %",
        "Tifo {0}%",
        "Torcida {0}%",
        "声援 {0}%",
        "응원 {0}%",
        "助威 {0}%",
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
                "kind": "exact",
                "ctx": "Shadow Betting minigame unlock, 2026-11-29",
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
