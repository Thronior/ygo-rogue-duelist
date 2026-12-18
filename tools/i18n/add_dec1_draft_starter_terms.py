"""Draft Duels "Starter relics" room option (2026-12-01), all 8 languages. Never overwrites an existing translation."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
import sys

sys.path.insert(0, str(ROOT / "tools"))
import safe_write  # Errno 22 on memory-mapped targets (memory errno-22-mapped-files)

safe_write.install()
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]
TERMS = {
    "Starter relics": (
        "Startrelikte",
        "Reliquias iniciales",
        "Reliques de départ",
        "Reliquie iniziali",
        "初期レリック",
        "시작 유물",
        "Relíquias iniciais",
        "初始遗物",
    ),
    "Starter relic": (
        "Startrelikt",
        "Reliquia inicial",
        "Relique de départ",
        "Reliquia iniziale",
        "初期レリック",
        "시작 유물",
        "Relíquia inicial",
        "初始遗物",
    ),
    "Random starter relic": (
        "Zufälliges Startrelikt",
        "Reliquia inicial aleatoria",
        "Relique de départ aléatoire",
        "Reliquia iniziale casuale",
        "ランダムな初期レリック",
        "무작위 시작 유물",
        "Relíquia inicial aleatória",
        "随机初始遗物",
    ),
    "Hosting only: each player also plays their duelist's starter relic.": (
        "Nur beim Hosten: Jeder Spieler spielt zusätzlich mit dem Startrelikt seines Duellanten.",
        "Solo al hospedar: cada jugador también juega con la reliquia inicial de su duelista.",
        "Hôte uniquement : chaque joueur joue aussi avec la relique de départ de son duelliste.",
        "Solo per chi ospita: ogni giocatore gioca anche con la reliquia iniziale del proprio duellante.",
        "ホスト時のみ：各プレイヤーはデュエリストの初期レリックも使用します。",
        "호스트 전용: 각 플레이어는 자기 듀얼리스트의 시작 유물도 사용합니다.",
        "Só ao hospedar: cada jogador também joga com a relíquia inicial do seu duelista.",
        "仅限房主：每位玩家还会使用其决斗者的初始遗物。",
    ),
    "Each player also plays their duelist’s starter relic.": (
        "Jeder Spieler spielt zusätzlich mit dem Startrelikt seines Duellanten.",
        "Cada jugador también juega con la reliquia inicial de su duelista.",
        "Chaque joueur joue aussi avec la relique de départ de son duelliste.",
        "Ogni giocatore gioca anche con la reliquia iniziale del proprio duellante.",
        "各プレイヤーはデュエリストの初期レリックも使用します。",
        "각 플레이어는 자기 듀얼리스트의 시작 유물도 사용합니다.",
        "Cada jogador também joga com a relíquia inicial do seu duelista.",
        "每位玩家还会使用其决斗者的初始遗物。",
    ),
    "With Starter relics, each player also plays their duelist’s starter relic in every duel. A starter relic that only works outside duels is replaced by a duel relic that suits the duelist.": (
        "Mit Startrelikten spielt jeder Spieler in jedem Duell zusätzlich mit dem Startrelikt seines Duellanten. Ein Startrelikt, das nur außerhalb von Duellen wirkt, wird durch ein passendes Duell-Relikt ersetzt.",
        "Con Reliquias iniciales, cada jugador también juega con la reliquia inicial de su duelista en cada duelo. Una reliquia inicial que solo funciona fuera de los duelos se sustituye por una reliquia de duelo acorde al duelista.",
        "Avec Reliques de départ, chaque joueur joue aussi avec la relique de départ de son duelliste à chaque duel. Une relique de départ qui n'agit qu'en dehors des duels est remplacée par une relique de duel adaptée au duelliste.",
        "Con Reliquie iniziali, ogni giocatore gioca anche con la reliquia iniziale del proprio duellante in ogni Duello. Una reliquia iniziale che funziona solo fuori dai Duelli viene sostituita da una reliquia da Duello adatta al duellante.",
        "初期レリックを有効にすると、各プレイヤーはすべてのデュエルでデュエリストの初期レリックも使用します。デュエル外でしか働かない初期レリックは、そのデュエリストに合ったデュエル用レリックに置き換わります。",
        "시작 유물을 켜면 각 플레이어는 모든 듀얼에서 자기 듀얼리스트의 시작 유물도 사용합니다. 듀얼 밖에서만 작동하는 시작 유물은 그 듀얼리스트에 어울리는 듀얼 유물로 바뀝니다.",
        "Com Relíquias iniciais, cada jogador também joga com a relíquia inicial do seu duelista em todo duelo. Uma relíquia inicial que só funciona fora dos duelos é trocada por uma relíquia de duelo que combina com o duelista.",
        "开启初始遗物后，每位玩家在每场决斗中还会使用其决斗者的初始遗物。只在决斗之外生效的初始遗物会换成适合该决斗者的决斗遗物。",
    ),
    "Fortune's Favorite: one of these relics, drawn when the draft starts.": (
        "Liebling des Glücks: eines dieser Relikte, gezogen beim Start des Drafts.",
        "Favorito de la Fortuna: una de estas reliquias, sorteada al empezar el draft.",
        "Favori de la Fortune : une de ces reliques, tirée au début du draft.",
        "Favorito dalla Fortuna: una di queste reliquie, estratta all’inizio del draft.",
        "幸運の寵児：ドラフト開始時に、これらのレリックから1つが選ばれます。",
        "행운의 총아: 드래프트가 시작될 때 이 유물 중 하나가 뽑힙니다.",
        "Favorito da Sorte: uma destas relíquias, sorteada quando o draft começa.",
        "幸运宠儿：轮抽开始时，从这些遗物中抽取一个。",
    ),
    "Starter relics are not available yet. This room plays without them.": (
        "Startrelikte sind noch nicht verfügbar. In diesem Raum wird ohne sie gespielt.",
        "Las reliquias iniciales aún no están disponibles. Esta sala se juega sin ellas.",
        "Les reliques de départ ne sont pas encore disponibles. Ce salon se joue sans elles.",
        "Le reliquie iniziali non sono ancora disponibili. In questa stanza si gioca senza.",
        "初期レリックはまだ利用できません。このルームは初期レリックなしで行われます。",
        "시작 유물은 아직 사용할 수 없습니다. 이 방은 시작 유물 없이 진행됩니다.",
        "As relíquias iniciais ainda não estão disponíveis. Esta sala é jogada sem elas.",
        "初始遗物暂不可用。此房间将不使用初始遗物。",
    ),
    "This room gives starter relics. Update or refresh the game to join it.": (
        "Dieser Raum vergibt Startrelikte. Aktualisiere das Spiel oder lade es neu, um beizutreten.",
        "Esta sala da reliquias iniciales. Actualiza o recarga el juego para unirte.",
        "Ce salon donne des reliques de départ. Mettez à jour ou actualisez le jeu pour le rejoindre.",
        "Questa stanza assegna reliquie iniziali. Aggiorna o ricarica il gioco per entrare.",
        "このルームでは初期レリックが付与されます。参加するにはゲームを更新するか再読み込みしてください。",
        "이 방은 시작 유물을 줍니다. 참가하려면 게임을 업데이트하거나 새로고침하세요.",
        "Esta sala dá relíquias iniciais. Atualize ou recarregue o jogo para entrar.",
        "此房间会提供初始遗物。请更新或刷新游戏后加入。",
    ),
}


def main():
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for en, values in TERMS.items():
            table.setdefault(en, values[i])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8-sig"))
    known = {r["en"] for r in catalog}
    for en in TERMS:
        if en not in known:
            catalog.append(
                {
                    "group": "ui",
                    "en": en,
                    "kind": "exact",
                    "ctx": "Draft Duels Starter relics room option (2026-12-01)",
                }
            )
    catalog_path.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )
    print("ok", len(TERMS))


if __name__ == "__main__":
    main()
