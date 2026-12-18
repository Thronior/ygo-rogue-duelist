"""Dec 10, Quick Match (user: "introducing matchmaking for Draft duels, Ultimate collector and tag duels, add it as a
third option next to host and join"). The button and the searching window of android/web/src/multiplayer/quick-match.js, the Tag
"all slots full" window (tag-ui.js), in every language.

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

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, ar)
TERMS = {
    "Quick Match": (
        "Schnelles Spiel",
        "Partida rápida",
        "Partie rapide",
        "Partita rapida",
        "Partida rápida",
        "クイックマッチ",
        "빠른 매치",
        "快速匹配",
        "مباراة سريعة",
    ),
    "Searching for players…": (
        "Suche nach Spielern…",
        "Buscando jugadores…",
        "Recherche de joueurs…",
        "Ricerca di giocatori…",
        "Procurando jogadores…",
        "プレイヤーを探しています…",
        "플레이어를 찾는 중…",
        "正在寻找玩家…",
        "جارٍ البحث عن لاعبين…",
    ),
    "Nobody found yet. Still searching…": (
        "Noch niemand gefunden. Suche läuft weiter…",
        "Aún no se encontró a nadie. Seguimos buscando…",
        "Personne trouvé pour l'instant. Recherche en cours…",
        "Ancora nessuno trovato. La ricerca continua…",
        "Ninguém encontrado ainda. Continuando a procurar…",
        "まだ見つかりません。探し続けています…",
        "아직 아무도 찾지 못했습니다. 계속 찾는 중…",
        "暂时还没找到。继续寻找中…",
        "لم يُعثر على أحد بعد. ما زال البحث جاريًا…",
    ),
    "Match found!": (
        "Spiel gefunden!",
        "¡Partida encontrada!",
        "Partie trouvée !",
        "Partita trovata!",
        "Partida encontrada!",
        "マッチが見つかりました！",
        "매치를 찾았습니다!",
        "已找到对局！",
        "تم العثور على مباراة!",
    ),
    "Waiting for the room…": (
        "Warte auf den Raum…",
        "Esperando la sala…",
        "En attente du salon…",
        "In attesa della stanza…",
        "Aguardando a sala…",
        "ルームを待っています…",
        "방을 기다리는 중…",
        "正在等待房间…",
        "بانتظار الغرفة…",
    ),
    "Waiting for the other players…": (
        "Warte auf die anderen Spieler…",
        "Esperando a los demás jugadores…",
        "En attente des autres joueurs…",
        "In attesa degli altri giocatori…",
        "Aguardando os outros jogadores…",
        "他のプレイヤーを待っています…",
        "다른 플레이어를 기다리는 중…",
        "正在等待其他玩家…",
        "بانتظار اللاعبين الآخرين…",
    ),
    "Opening the room…": (
        "Raum wird eröffnet…",
        "Abriendo la sala…",
        "Ouverture du salon…",
        "Apertura della stanza…",
        "Abrindo a sala…",
        "ルームを作成しています…",
        "방을 여는 중…",
        "正在开设房间…",
        "جارٍ فتح الغرفة…",
    ),
    "Joining the room…": (
        "Raum wird betreten…",
        "Entrando en la sala…",
        "Connexion au salon…",
        "Ingresso nella stanza…",
        "Entrando na sala…",
        "ルームに参加しています…",
        "방에 참가하는 중…",
        "正在加入房间…",
        "جارٍ الانضمام إلى الغرفة…",
    ),
    "The other player left. Searching again…": (
        "Der andere Spieler ist gegangen. Neue Suche…",
        "El otro jugador se fue. Buscando de nuevo…",
        "L'autre joueur est parti. Nouvelle recherche…",
        "L'altro giocatore se n'è andato. Nuova ricerca…",
        "O outro jogador saiu. Procurando de novo…",
        "相手が抜けました。もう一度探しています…",
        "상대 플레이어가 나갔습니다. 다시 찾는 중…",
        "另一位玩家离开了。重新寻找中…",
        "غادر اللاعب الآخر. جارٍ البحث مجددًا…",
    ),
    "Connection lost. Reconnecting…": (
        "Verbindung verloren. Verbinde neu…",
        "Conexión perdida. Reconectando…",
        "Connexion perdue. Reconnexion…",
        "Connessione persa. Riconnessione…",
        "Conexão perdida. Reconectando…",
        "接続が切れました。再接続しています…",
        "연결이 끊겼습니다. 다시 연결하는 중…",
        "连接中断。正在重新连接…",
        "انقطع الاتصال. جارٍ إعادة الاتصال…",
    ),
    "Nobody came to the room. Searching again…": (
        "Niemand kam in den Raum. Neue Suche…",
        "Nadie llegó a la sala. Buscando de nuevo…",
        "Personne n'est venu dans le salon. Nouvelle recherche…",
        "Nessuno è entrato nella stanza. Nuova ricerca…",
        "Ninguém entrou na sala. Procurando de novo…",
        "誰もルームに来ませんでした。もう一度探しています…",
        "아무도 방에 오지 않았습니다. 다시 찾는 중…",
        "没有人进入房间。重新寻找中…",
        "لم يأتِ أحد إلى الغرفة. جارٍ البحث مجددًا…",
    ),
    "The room could not be joined. Searching again…": (
        "Dem Raum konnte nicht beigetreten werden. Neue Suche…",
        "No se pudo entrar en la sala. Buscando de nuevo…",
        "Impossible de rejoindre le salon. Nouvelle recherche…",
        "Impossibile entrare nella stanza. Nuova ricerca…",
        "Não foi possível entrar na sala. Procurando de novo…",
        "ルームに参加できませんでした。もう一度探しています…",
        "방에 참가할 수 없었습니다. 다시 찾는 중…",
        "无法加入房间。重新寻找中…",
        "تعذّر الانضمام إلى الغرفة. جارٍ البحث مجددًا…",
    ),
    "Nobody found in 10 minutes. Try again, or host a room for others to join.": (
        "In 10 Minuten wurde niemand gefunden. Versuche es erneut oder hoste einen Raum, dem andere beitreten können.",
        "No se encontró a nadie en 10 minutos. Inténtalo de nuevo o crea una sala para que otros se unan.",
        "Personne trouvé en 10 minutes. Réessaie, ou héberge un salon que d'autres pourront rejoindre.",
        "Nessuno trovato in 10 minuti. Riprova, oppure ospita una stanza in cui altri possano entrare.",
        "Ninguém encontrado em 10 minutos. Tente de novo ou crie uma sala para outros entrarem.",
        "10分間で誰も見つかりませんでした。もう一度試すか、ルームをホストして参加を待ちましょう。",
        "10분 동안 아무도 찾지 못했습니다. 다시 시도하거나 다른 사람이 참가할 방을 호스트하세요.",
        "10分钟内没有找到玩家。请重试，或者开设房间等待别人加入。",
        "لم يُعثر على أحد خلال 10 دقائق. حاول مجددًا، أو استضف غرفة لينضم إليها الآخرون.",
    ),
    "Quick Match is busy right now. Try again in a minute.": (
        "Schnelles Spiel ist gerade ausgelastet. Versuche es in einer Minute erneut.",
        "La partida rápida está saturada ahora mismo. Inténtalo de nuevo en un minuto.",
        "La partie rapide est saturée pour le moment. Réessaie dans une minute.",
        "La partita rapida è sovraccarica al momento. Riprova tra un minuto.",
        "A partida rápida está ocupada agora. Tente de novo em um minuto.",
        "クイックマッチは現在混み合っています。1分後にもう一度お試しください。",
        "빠른 매치가 지금 혼잡합니다. 1분 뒤에 다시 시도하세요.",
        "快速匹配当前繁忙。请一分钟后重试。",
        "المباراة السريعة مزدحمة الآن. حاول مجددًا بعد دقيقة.",
    ),
    "Quick Match was opened somewhere else.": (
        "Schnelles Spiel wurde an anderer Stelle geöffnet.",
        "La partida rápida se abrió en otro lugar.",
        "La partie rapide a été ouverte ailleurs.",
        "La partita rapida è stata aperta altrove.",
        "A partida rápida foi aberta em outro lugar.",
        "クイックマッチが別の場所で開かれました。",
        "빠른 매치가 다른 곳에서 열렸습니다.",
        "快速匹配已在其他地方打开。",
        "فُتحت المباراة السريعة في مكان آخر.",
    ),
    "The room could not be opened. Try again.": (
        "Der Raum konnte nicht eröffnet werden. Versuche es erneut.",
        "No se pudo abrir la sala. Inténtalo de nuevo.",
        "Impossible d'ouvrir le salon. Réessaie.",
        "Impossibile aprire la stanza. Riprova.",
        "Não foi possível abrir a sala. Tente de novo.",
        "ルームを作成できませんでした。もう一度お試しください。",
        "방을 열 수 없었습니다. 다시 시도하세요.",
        "无法开设房间。请重试。",
        "تعذّر فتح الغرفة. حاول مجددًا.",
    ),
    "The room could not be joined. Try again.": (
        "Dem Raum konnte nicht beigetreten werden. Versuche es erneut.",
        "No se pudo entrar en la sala. Inténtalo de nuevo.",
        "Impossible de rejoindre le salon. Réessaie.",
        "Impossibile entrare nella stanza. Riprova.",
        "Não foi possível entrar na sala. Tente de novo.",
        "ルームに参加できませんでした。もう一度お試しください。",
        "방에 참가할 수 없었습니다. 다시 시도하세요.",
        "无法加入房间。请重试。",
        "تعذّر الانضمام إلى الغرفة. حاول مجددًا.",
    ),
    "Quick Match is not available right now.": (
        "Schnelles Spiel ist gerade nicht verfügbar.",
        "La partida rápida no está disponible ahora mismo.",
        "La partie rapide n'est pas disponible pour le moment.",
        "La partita rapida non è disponibile al momento.",
        "A partida rápida não está disponível agora.",
        "クイックマッチは現在利用できません。",
        "빠른 매치를 지금 사용할 수 없습니다.",
        "快速匹配当前不可用。",
        "المباراة السريعة غير متاحة الآن.",
    ),
    "Search again": (
        "Erneut suchen",
        "Buscar de nuevo",
        "Chercher à nouveau",
        "Cerca di nuovo",
        "Procurar de novo",
        "もう一度探す",
        "다시 찾기",
        "重新寻找",
        "ابحث مجددًا",
    ),
    "Easy only meets Easy. Otherwise the room plays the lower of both LVLs.": (
        "Leicht trifft nur auf Leicht. Sonst spielt der Raum das niedrigere der beiden LVL.",
        "Fácil solo se empareja con Fácil. Si no, la sala usa el NVL más bajo de los dos.",
        "Facile ne rencontre que Facile. Sinon, le salon joue le plus bas des deux NIV.",
        "Facile incontra solo Facile. Altrimenti la stanza usa il LVL più basso dei due.",
        "Fácil só encontra Fácil. Caso contrário, a sala usa o menor dos dois NV.",
        "イージーはイージー同士でのみマッチします。それ以外は、2人のうち低い方のLVLで遊びます。",
        "쉬움은 쉬움끼리만 매칭됩니다. 그 외에는 두 LVL 중 낮은 쪽으로 진행합니다.",
        "简单只会匹配简单。其他情况下，房间使用两人中较低的LVL。",
        "السهل يلتقي بالسهل فقط. وإلا فتُلعب الغرفة بالمستوى الأدنى من الاثنين.",
    ),
    "No relics and Starter relics are on only if every player ticked them.": (
        "Keine Relikte und Startrelikte gelten nur, wenn jeder Spieler sie angehakt hat.",
        "Sin reliquias y Reliquias iniciales solo se activan si todos los jugadores las marcaron.",
        "Aucune relique et Reliques de départ ne s'appliquent que si chaque joueur les a cochées.",
        "Nessuna reliquia e Reliquie iniziali valgono solo se ogni giocatore le ha spuntate.",
        "Sem relíquias e Relíquias iniciais só valem se todos os jogadores as marcaram.",
        "レリックなしと初期レリックは、全員がチェックした場合のみ有効になります。",
        "유물 없음과 시작 유물은 모든 플레이어가 체크했을 때만 적용됩니다.",
        "只有所有玩家都勾选时，无遗物和初始遗物才会生效。",
        "لا الآثار وآثار البداية تُفعَّل فقط إذا حددها جميع اللاعبين.",
    ),
    "All three Tag save slots are full. Choose the one to overwrite if you end up hosting.": (
        "Alle drei Tag-Speicherplätze sind belegt. Wähle den, der überschrieben wird, falls du hostest.",
        "Las tres ranuras de guardado Tag están llenas. Elige cuál sobrescribir si acabas siendo el anfitrión.",
        "Les trois emplacements de sauvegarde Tag sont pleins. Choisis celui à écraser si c'est toi qui héberges.",
        "Tutti e tre gli slot di salvataggio Tag sono pieni. Scegli quale sovrascrivere se sarai tu a ospitare.",
        "Os três espaços de salvamento Tag estão cheios. Escolha qual substituir caso você seja o anfitrião.",
        "タッグのセーブスロットが3つとも埋まっています。あなたがホストになった場合に上書きするスロットを選んでください。",
        "태그 저장 슬롯 3개가 모두 찼습니다. 호스트가 될 경우 덮어쓸 슬롯을 고르세요.",
        "三个双打存档位都已占用。请选择当你成为主机时要覆盖的存档位。",
        "جميع خانات حفظ الزوجي الثلاث ممتلئة. اختر الخانة التي ستُستبدل إن أصبحت أنت المضيف.",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "Dec 10, Quick Match window and button (android/web/src/multiplayer/quick-match.js, tag-ui.js, draft-character-select.js, collector-ui.js)"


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
