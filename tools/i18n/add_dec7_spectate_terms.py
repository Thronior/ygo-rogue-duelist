"""Spectating online rooms (user, 2026-12-07: "add the ability to spectate online rooms for any gamemode. Joining full
rooms automatically makes you a spectator"), in every language:
- The room lists' Watch tag on full and running rooms (room-list.js).
- The spectator screen (spectate-ui.js): its title line, status lines between duels, the Watching tag with Leave during
  a duel, and its messages (room full, too many spectators, other version or mods, match over).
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
    "Watch": (
        "exact",
        "room-list.js tag on a full or running room (spectate it)",
        ("Zuschauen", "Ver", "Regarder", "Guarda", "Assistir", "観戦", "관전", "观战"),
    ),
    "Watching": (
        "exact",
        "spectate-ui.js spectator screen heading and the duel tag",
        (
            "Zuschauer",
            "Espectador",
            "Spectateur",
            "Spettatore",
            "Espectador",
            "観戦中",
            "관전 중",
            "观战中",
        ),
    ),
    "Leave": (
        "exact",
        "spectate-ui.js button that stops spectating",
        ("Verlassen", "Salir", "Quitter", "Esci", "Sair", "退出", "나가기", "离开"),
    ),
    "VS": (
        "exact",
        "spectate-ui.js between the two sides",
        ("VS", "VS", "VS", "VS", "VS", "VS", "VS", "VS"),
    ),
    "Room {0}": (
        "pattern",
        "spectate-ui.js header: the room code being watched",
        (
            "Raum {0}",
            "Sala {0}",
            "Salon {0}",
            "Stanza {0}",
            "Sala {0}",
            "ルーム {0}",
            "방 {0}",
            "房间 {0}",
        ),
    ),
    "This room is full. Watching it instead.": (
        "exact",
        "spectate-ui.js a join of a full or running room became spectating",
        (
            "Dieser Raum ist voll. Du schaust stattdessen zu.",
            "Esta sala está llena. La verás como espectador.",
            "Ce salon est complet. Vous le regardez en spectateur.",
            "Questa stanza è piena. La guardi da spettatore.",
            "Esta sala está cheia. Você vai assistir como espectador.",
            "このルームは満員です。観戦モードで参加します。",
            "이 방은 가득 찼습니다. 대신 관전합니다.",
            "该房间已满，改为观战。",
        ),
    ),
    "You are watching this match.": (
        "exact",
        "spectate-ui.js refusal when a spectator tries a player action",
        (
            "Du schaust diesem Match zu.",
            "Estás viendo esta partida como espectador.",
            "Vous regardez ce match en spectateur.",
            "Stai guardando questa partita da spettatore.",
            "Você está assistindo a esta partida.",
            "この試合を観戦中です。",
            "이 경기를 관전 중입니다.",
            "你正在观战这场比赛。",
        ),
    ),
    "Spectators see the field, not the players' hands.": (
        "exact",
        "spectate-ui.js note on the spectator screen",
        (
            "Zuschauer sehen das Spielfeld, nicht die Hände der Spieler.",
            "Los espectadores ven el campo, no las manos de los jugadores.",
            "Les spectateurs voient le terrain, pas les mains des joueurs.",
            "Gli spettatori vedono il terreno, non le mani dei giocatori.",
            "Os espectadores veem o campo, não as mãos dos jogadores.",
            "観戦者にはフィールドが見えますが、プレイヤーの手札は見えません。",
            "관전자는 필드를 볼 수 있지만 플레이어의 패는 볼 수 없습니다.",
            "观战者可以看到场地，但看不到玩家的手牌。",
        ),
    ),
    "This room already has the most spectators it can take. Try again later.": (
        "exact",
        "spectate-ui.js spectator cap reached",
        (
            "Dieser Raum hat schon die meisten Zuschauer, die er aufnehmen kann. Versuche es später erneut.",
            "Esta sala ya tiene el máximo de espectadores. Inténtalo más tarde.",
            "Ce salon a déjà le nombre maximal de spectateurs. Réessayez plus tard.",
            "Questa stanza ha già il numero massimo di spettatori. Riprova più tardi.",
            "Esta sala já tem o máximo de espectadores. Tente novamente mais tarde.",
            "このルームの観戦者は上限に達しています。しばらくしてからもう一度お試しください。",
            "이 방은 이미 관전자 수가 최대입니다. 나중에 다시 시도하세요.",
            "该房间的观战人数已满。请稍后再试。",
        ),
    ),
    "This room runs a different version of the game or different mods, so it cannot be watched here. Update or refresh the game, then try again.": (
        "exact",
        "spectate-ui.js the host plays another build or other mods",
        (
            "Dieser Raum läuft mit einer anderen Spielversion oder anderen Mods und kann hier nicht angesehen werden. Aktualisiere oder lade das Spiel neu und versuche es erneut.",
            "Esta sala usa otra versión del juego u otros mods, así que no se puede ver aquí. Actualiza o recarga el juego e inténtalo de nuevo.",
            "Ce salon utilise une autre version du jeu ou d'autres mods, il ne peut donc pas être regardé ici. Mettez à jour ou rechargez le jeu, puis réessayez.",
            "Questa stanza usa un'altra versione del gioco o altre mod, quindi non si può guardare qui. Aggiorna o ricarica il gioco, poi riprova.",
            "Esta sala usa outra versão do jogo ou outros mods, então não pode ser assistida aqui. Atualize ou recarregue o jogo e tente novamente.",
            "このルームは別のバージョンまたは別のMODで動いているため、ここでは観戦できません。ゲームを更新または再読み込みしてから、もう一度お試しください。",
            "이 방은 다른 게임 버전이나 다른 모드를 사용하므로 여기서 관전할 수 없습니다. 게임을 업데이트하거나 새로 고친 뒤 다시 시도하세요.",
            "该房间使用不同的游戏版本或模组，无法在此观战。请更新或刷新游戏后再试。",
        ),
    ),
    "This match has ended.": (
        "exact",
        "spectate-ui.js and rooms Worker: the watched match is over",
        (
            "Dieses Match ist beendet.",
            "Esta partida ha terminado.",
            "Ce match est terminé.",
            "Questa partita è finita.",
            "Esta partida terminou.",
            "この試合は終了しました。",
            "이 경기는 끝났습니다.",
            "这场比赛已结束。",
        ),
    ),
    "This duel cannot be shown here.": (
        "exact",
        "spectate-ui.js the duel could not be replayed",
        (
            "Dieses Duell kann hier nicht angezeigt werden.",
            "Este duelo no se puede mostrar aquí.",
            "Ce duel ne peut pas être affiché ici.",
            "Questo duello non può essere mostrato qui.",
            "Este duelo não pode ser exibido aqui.",
            "このデュエルはここでは表示できません。",
            "이 듀얼은 여기서 표시할 수 없습니다.",
            "无法在此显示这场决斗。",
        ),
    ),
    "Room unavailable.": (
        "exact",
        "spectate-ui.js and rooms Worker: the room is gone",
        (
            "Raum nicht verfügbar.",
            "Sala no disponible.",
            "Salon indisponible.",
            "Stanza non disponibile.",
            "Sala indisponível.",
            "ルームを利用できません。",
            "방을 사용할 수 없습니다.",
            "房间不可用。",
        ),
    ),
    "Connecting to the room…": (
        "exact",
        "spectate-ui.js status while the spectator connects",
        (
            "Verbindung zum Raum wird hergestellt…",
            "Conectando con la sala…",
            "Connexion au salon…",
            "Connessione alla stanza…",
            "Conectando à sala…",
            "ルームに接続中…",
            "방에 연결하는 중…",
            "正在连接房间…",
        ),
    ),
    "Waiting for the host to connect…": (
        "exact",
        "spectate-ui.js Tag status while the host is away",
        (
            "Warte auf die Verbindung des Gastgebers…",
            "Esperando a que se conecte el anfitrión…",
            "En attente de la connexion de l'hôte…",
            "In attesa che l'host si colleghi…",
            "Aguardando o anfitrião se conectar…",
            "ホストの接続を待っています…",
            "호스트의 연결을 기다리는 중…",
            "正在等待房主连接…",
        ),
    ),
    "The players are in the lobby.": (
        "exact",
        "spectate-ui.js Tag status between duels",
        (
            "Die Spieler sind in der Lobby.",
            "Los jugadores están en la sala de espera.",
            "Les joueurs sont dans le salon.",
            "I giocatori sono nella lobby.",
            "Os jogadores estão no saguão.",
            "プレイヤーはロビーにいます。",
            "플레이어들이 로비에 있습니다.",
            "玩家们正在大厅中。",
        ),
    ),
    "The players are in the shop.": (
        "exact",
        "spectate-ui.js Tag status between duels",
        (
            "Die Spieler sind im Laden.",
            "Los jugadores están en la tienda.",
            "Les joueurs sont dans la boutique.",
            "I giocatori sono nel negozio.",
            "Os jogadores estão na loja.",
            "プレイヤーはショップにいます。",
            "플레이어들이 상점에 있습니다.",
            "玩家们正在商店中。",
        ),
    ),
    "The players are choosing their next opponent.": (
        "exact",
        "spectate-ui.js Tag status between duels",
        (
            "Die Spieler wählen ihren nächsten Gegner.",
            "Los jugadores están eligiendo a su próximo rival.",
            "Les joueurs choisissent leur prochain adversaire.",
            "I giocatori stanno scegliendo il prossimo avversario.",
            "Os jogadores estão escolhendo o próximo oponente.",
            "プレイヤーは次の対戦相手を選んでいます。",
            "플레이어들이 다음 상대를 고르고 있습니다.",
            "玩家们正在选择下一个对手。",
        ),
    ),
    "The run is over.": (
        "exact",
        "spectate-ui.js Tag status at the end of the run",
        (
            "Der Durchlauf ist vorbei.",
            "La partida ha terminado.",
            "La partie est terminée.",
            "La partita è finita.",
            "A jornada acabou.",
            "ランは終了しました。",
            "런이 끝났습니다.",
            "冒险已结束。",
        ),
    ),
    "The players are between duels. The next duel will appear here.": (
        "exact",
        "spectate-ui.js Tag status between duels",
        (
            "Die Spieler sind zwischen zwei Duellen. Das nächste Duell erscheint hier.",
            "Los jugadores están entre duelos. El próximo duelo aparecerá aquí.",
            "Les joueurs sont entre deux duels. Le prochain duel apparaîtra ici.",
            "I giocatori sono tra un duello e l’altro. Il prossimo duello apparirà qui.",
            "Os jogadores estão entre duelos. O próximo duelo aparecerá aqui.",
            "プレイヤーはデュエルの合間です。次のデュエルはここに表示されます。",
            "플레이어들이 듀얼 사이에 있습니다. 다음 듀얼이 여기에 표시됩니다.",
            "玩家们正在两场决斗之间。下一场决斗将显示在这里。",
        ),
    ),
    "The players are getting ready.": (
        "exact",
        "spectate-ui.js Draft/Collector status in the lobby",
        (
            "Die Spieler machen sich bereit.",
            "Los jugadores se están preparando.",
            "Les joueurs se préparent.",
            "I giocatori si stanno preparando.",
            "Os jogadores estão se preparando.",
            "プレイヤーは準備中です。",
            "플레이어들이 준비하고 있습니다.",
            "玩家们正在准备。",
        ),
    ),
    "The players are building their decks.": (
        "exact",
        "spectate-ui.js Draft status while drafting",
        (
            "Die Spieler bauen ihre Decks.",
            "Los jugadores están construyendo sus mazos.",
            "Les joueurs construisent leurs decks.",
            "I giocatori stanno costruendo i loro mazzi.",
            "Os jogadores estão montando seus decks.",
            "プレイヤーはデッキを構築しています。",
            "플레이어들이 덱을 만들고 있습니다.",
            "玩家们正在构筑卡组。",
        ),
    ),
    "The players are choosing relics and packs.": (
        "exact",
        "spectate-ui.js Draft status while picking",
        (
            "Die Spieler wählen Relikte und Packs.",
            "Los jugadores están eligiendo reliquias y sobres.",
            "Les joueurs choisissent des reliques et des boosters.",
            "I giocatori stanno scegliendo reliquie e buste.",
            "Os jogadores estão escolhendo relíquias e pacotes.",
            "プレイヤーはレリックとパックを選んでいます。",
            "플레이어들이 유물과 팩을 고르고 있습니다.",
            "玩家们正在选择遗物和卡包。",
        ),
    ),
    "The players are getting ready for the next duel.": (
        "exact",
        "spectate-ui.js Draft/Collector status while siding",
        (
            "Die Spieler bereiten sich auf das nächste Duell vor.",
            "Los jugadores se preparan para el próximo duelo.",
            "Les joueurs se préparent pour le prochain duel.",
            "I giocatori si preparano per il prossimo duello.",
            "Os jogadores estão se preparando para o próximo duelo.",
            "プレイヤーは次のデュエルの準備をしています。",
            "플레이어들이 다음 듀얼을 준비하고 있습니다.",
            "玩家们正在为下一场决斗做准备。",
        ),
    ),
    "The match is decided. The players are choosing whether to go on.": (
        "exact",
        "spectate-ui.js Draft/Collector status after a decided match",
        (
            "Das Match ist entschieden. Die Spieler entscheiden, ob es weitergeht.",
            "La partida está decidida. Los jugadores eligen si continúan.",
            "Le match est joué. Les joueurs choisissent de continuer ou non.",
            "La partita è decisa. I giocatori scelgono se continuare.",
            "A partida está decidida. Os jogadores estão escolhendo se continuam.",
            "試合の勝敗が決まりました。プレイヤーは続けるかどうかを選んでいます。",
            "경기의 승패가 결정되었습니다. 플레이어들이 계속할지 고르고 있습니다.",
            "比赛胜负已定。玩家们正在选择是否继续。",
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
