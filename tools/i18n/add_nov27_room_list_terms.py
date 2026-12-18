"""Room list (android/web/src/multiplayer/room-list.js, 2026-11-27, for the release after v0.2.47) in all 8 languages: the host's
"Show in room list" option and name box, and the open rooms on every Join screen. Never overwrites a translation.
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
    "Show in room list": t(
        "In der Raumliste zeigen",
        "Mostrar en la lista de salas",
        "Afficher dans la liste des salons",
        "Mostra nell'elenco delle stanze",
        "ルーム一覧に表示",
        "방 목록에 표시",
        "Mostrar na lista de salas",
        "显示在房间列表中",
    ),
    "Room name": t(
        "Raumname",
        "Nombre de la sala",
        "Nom du salon",
        "Nome della stanza",
        "ルーム名",
        "방 이름",
        "Nome da sala",
        "房间名称",
    ),
    "Open rooms": t(
        "Offene Räume",
        "Salas abiertas",
        "Salons ouverts",
        "Stanze aperte",
        "参加できるルーム",
        "참가 가능한 방",
        "Salas abertas",
        "开放的房间",
    ),
    "Loading open rooms…": t(
        "Offene Räume werden geladen…",
        "Cargando salas abiertas…",
        "Chargement des salons ouverts…",
        "Caricamento delle stanze aperte…",
        "参加できるルームを読み込み中…",
        "참가 가능한 방을 불러오는 중…",
        "Carregando salas abertas…",
        "正在加载开放的房间…",
    ),
    "The room list is not available right now.": t(
        "Die Raumliste ist gerade nicht verfügbar.",
        "La lista de salas no está disponible ahora mismo.",
        "La liste des salons n'est pas disponible pour le moment.",
        "L'elenco delle stanze non è disponibile al momento.",
        "ルーム一覧は現在利用できません。",
        "지금은 방 목록을 볼 수 없습니다.",
        "A lista de salas não está disponível agora.",
        "房间列表暂时无法使用。",
    ),
    "No open rooms right now. Host one, or enter a code below.": t(
        "Gerade keine offenen Räume. Eröffne einen oder gib unten einen Code ein.",
        "Ahora no hay salas abiertas. Crea una o introduce un código abajo.",
        "Aucun salon ouvert pour le moment. Héberge-en un ou saisis un code ci-dessous.",
        "Al momento non ci sono stanze aperte. Creane una o inserisci un codice qui sotto.",
        "今は参加できるルームがありません。ルームを作成するか、下にコードを入力してください。",
        "지금은 참가 가능한 방이 없습니다. 방을 만들거나 아래에 코드를 입력하세요.",
        "Nenhuma sala aberta agora. Crie uma ou digite um código abaixo.",
        "目前没有开放的房间。创建一个，或在下方输入房间代码。",
    ),
    "Good connection": t(
        "Gute Verbindung",
        "Buena conexión",
        "Bonne connexion",
        "Buona connessione",
        "良好な接続",
        "연결 양호",
        "Boa conexão",
        "连接良好",
    ),
    "Fair connection": t(
        "Mittlere Verbindung",
        "Conexión regular",
        "Connexion moyenne",
        "Connessione discreta",
        "普通の接続",
        "연결 보통",
        "Conexão razoável",
        "连接一般",
    ),
    "Weak connection": t(
        "Schwache Verbindung",
        "Conexión débil",
        "Connexion faible",
        "Connessione debole",
        "弱い接続",
        "연결 약함",
        "Conexão fraca",
        "连接较差",
    ),
    "Connection unknown": t(
        "Verbindung unbekannt",
        "Conexión desconocida",
        "Connexion inconnue",
        "Connessione sconosciuta",
        "接続状況不明",
        "연결 상태 알 수 없음",
        "Conexão desconhecida",
        "连接状况未知",
    ),
    "Previous page": t(
        "Vorherige Seite",
        "Página anterior",
        "Page précédente",
        "Pagina precedente",
        "前のページ",
        "이전 페이지",
        "Página anterior",
        "上一页",
    ),
    "Next page": t(
        "Nächste Seite",
        "Página siguiente",
        "Page suivante",
        "Pagina successiva",
        "次のページ",
        "다음 페이지",
        "Próxima página",
        "下一页",
    ),
    "LVL": t("LVL", "NV", "NIV", "LIV", "LV", "LV", "NV", "等级"),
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
