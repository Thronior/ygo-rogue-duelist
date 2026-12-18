"""Nov 28 game-logic fixes in all 8 languages: Final Message's reworked text (Destiny Board to the hand, no destruction
protection; dev on Discord), the Copycat secret duel refusing to overwrite a saved run, Tag's reward deck hold in the
shop, and cloud save on its own device's code before the first upload. Never overwrites a translation.
"""

import json
import re
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
L = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]


def t(*values):
    return dict(zip(L, values))


FINAL_MESSAGE = (
    'At the start of each Duel, add 1 "Destiny Board" from your Deck to your hand. "Destiny Board" and "Spirit '
    'Message" cards you control cannot be targeted by card effects.'
)
TERMS = {
    FINAL_MESSAGE: t(
        "Füge zu Beginn jedes Duells 1 „Schicksalstafel“ von deinem Deck deiner Hand hinzu. „Schicksalstafel“- und „Geisternachricht“-Karten, die du kontrollierst, können nicht als Ziel für Karteneffekte gewählt werden.",
        'Al inicio de cada Duelo, añade a tu mano 1 "Tablero del Destino" de tu Deck. Las cartas "Tablero del Destino" y "Mensaje Espiritual" que controlas no pueden ser seleccionadas como objetivo por efectos de cartas.',
        "Au début de chaque Duel, ajoutez 1 « Tableau de la Destinée » depuis votre Deck à votre main. Les cartes « Tableau de la Destinée » et « Message Spirituel » que vous contrôlez ne peuvent pas être ciblées par des effets de carte.",
        'All\'inizio di ogni Duello, aggiungi 1 "Tavola del Destino" dal tuo Deck alla tua mano. Le carte "Tavola del Destino" e "Messaggio dello Spirito" che controlli non possono essere scelte come bersaglio dagli effetti delle carte.',
        "デュエル開始時、自分のデッキから「ウィジャ盤」1枚を手札に加える。自分フィールドの「ウィジャ盤」と「死のメッセージ」カードは、カードの効果の対象にならない。",
        '듀얼 개시시, 자신의 덱에서 "위저 보드" 1장을 패에 넣는다. 자신 필드의 "위저 보드"와 "죽음의 메시지" 카드는 카드의 효과의 대상이 되지 않는다.',
        'No início de cada Duelo, adicione 1 "Tábua do Destino" do seu Deck à sua mão. Os cards "Tábua do Destino" e "Mensagem do Espírito" que você controla não podem ser alvo de efeitos de card.',
        "每场决斗开始时，从自己卡组把1张「通灵盘」加入手卡。自己场上的「通灵盘」和「死之信息」卡不会成为卡的效果的对象。",
    ),
    "Every save slot holds a run. Free a save slot to play this secret duel.": t(
        "Jeder Speicherplatz enthält einen Durchlauf. Mache einen Speicherplatz frei, um dieses geheime Duell zu spielen.",
        "Todas las ranuras de guardado tienen una partida. Libera una ranura para jugar este duelo secreto.",
        "Chaque emplacement de sauvegarde contient une partie. Libérez un emplacement pour jouer ce duel secret.",
        "Ogni slot di salvataggio contiene una partita. Libera uno slot per giocare questo duello segreto.",
        "すべてのセーブスロットにランがあります。この秘密のデュエルを遊ぶには、セーブスロットを1つ空けてください。",
        "모든 세이브 슬롯에 런이 있습니다. 이 비밀 듀얼을 하려면 세이브 슬롯 하나를 비우세요.",
        "Todos os espaços de salvamento têm uma partida. Libere um espaço para jogar este duelo secreto.",
        "所有存档位都有进行中的冒险。请空出一个存档位来进行这场秘密决斗。",
    ),
    "Choose your reward deck first.": t(
        "Wähle zuerst dein Siegdeck.",
        "Elige primero tu deck de recompensa.",
        "Choisissez d'abord votre deck de récompense.",
        "Scegli prima il tuo Deck ricompensa.",
        "先に報酬のデッキを選んでください。",
        "먼저 보상 덱을 고르세요.",
        "Escolha primeiro seu deck de recompensa.",
        "请先选择你的奖励卡组。",
    ),
    "Choose your reward deck before starting the duel.": t(
        "Wähle dein Siegdeck, bevor du das Duell beginnst.",
        "Elige tu deck de recompensa antes de empezar el duelo.",
        "Choisissez votre deck de récompense avant de commencer le duel.",
        "Scegli il tuo Deck ricompensa prima di iniziare il Duello.",
        "デュエルを始める前に報酬のデッキを選んでください。",
        "듀얼을 시작하기 전에 보상 덱을 고르세요.",
        "Escolha seu deck de recompensa antes de começar o duelo.",
        "开始决斗前请先选择你的奖励卡组。",
    ),
    "This is this device's own code, and its save has not reached the cloud yet. Stay online for a minute, then try again.": t(
        "Das ist der Code dieses Geräts, und sein Speicherstand ist noch nicht in der Cloud. Bleib eine Minute online und versuche es dann erneut.",
        "Este es el código de este dispositivo y su guardado aún no ha llegado a la nube. Sigue en línea un minuto y vuelve a intentarlo.",
        "C'est le code de cet appareil, et sa sauvegarde n'a pas encore atteint le cloud. Restez en ligne une minute, puis réessayez.",
        "Questo è il codice di questo dispositivo e il suo salvataggio non è ancora arrivato nel cloud. Resta online per un minuto, poi riprova.",
        "これはこの端末のコードで、セーブデータはまだクラウドに届いていません。1分ほどオンラインのまま待ってから、もう一度お試しください。",
        "이 기기의 코드이며, 저장 데이터가 아직 클라우드에 올라가지 않았습니다. 1분 정도 온라인 상태로 기다린 뒤 다시 시도하세요.",
        "Este é o código deste dispositivo, e o salvamento dele ainda não chegou à nuvem. Fique online por um minuto e tente de novo.",
        "这是本设备自己的代码，它的存档还没有上传到云端。请保持在线一分钟后再试。",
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
    path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    have = {(r["group"], r["en"]) for r in rows}
    en = re.sub(r"\s+", " ", FINAL_MESSAGE).strip()
    if ("relic", en) not in have:
        rows.append(
            {
                "group": "relic",
                "en": en,
                "kind": "exact",
                "ctx": "relic effect (final_message)",
            }
        )
    path.write_text(
        json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


if __name__ == "__main__":
    main()
