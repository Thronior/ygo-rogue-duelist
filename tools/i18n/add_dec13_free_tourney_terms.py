"""Dec 13 (free tourney): tournaments in Free Duels, where the player is in the bracket and plays their own matches
(android/web/src/replays/cpu-tournament.js player mode, android/web/src/replays/cpu-viewer.js, android/web/src/modes/sandbox-setup.js, the result window
and Options in android/web/mobile.js), in every language. Arabic also gets the Watch CPU duel tournament screen's
strings it lacked, since the same screen is shown here.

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
    "Quit tournament": (
        "Turnier verlassen",
        "Abandonar el torneo",
        "Quitter le tournoi",
        "Abbandona il torneo",
        "Sair do torneio",
        "トーナメントをやめる",
        "토너먼트 그만두기",
        "退出锦标赛",
        "退出錦標賽",
        "الانسحاب من البطولة",
    ),
    "Play my duel": (
        "Mein Duell spielen",
        "Jugar mi duelo",
        "Jouer mon duel",
        "Gioca il mio duello",
        "Jogar meu duelo",
        "自分のデュエルを始める",
        "내 듀얼 시작",
        "开始我的决斗",
        "開始我的決鬥",
        "العب مبارزتي",
    ),
    "Watch the match": (
        "Match ansehen",
        "Ver el enfrentamiento",
        "Voir le match",
        "Guarda l'incontro",
        "Assistir à partida",
        "試合を観戦",
        "매치 관전",
        "观看比赛",
        "觀看比賽",
        "شاهد المباراة",
    ),
    "Watch the duel": (
        "Duell ansehen",
        "Ver el duelo",
        "Voir le duel",
        "Guarda il duello",
        "Assistir ao duelo",
        "デュエルを観戦",
        "듀얼 관전",
        "观看决斗",
        "觀看決鬥",
        "شاهد المبارزة",
    ),
    "Finish the tournament": (
        "Turnier zu Ende spielen",
        "Terminar el torneo",
        "Terminer le tournoi",
        "Completa il torneo",
        "Terminar o torneio",
        "トーナメントを最後まで進める",
        "토너먼트 끝까지 진행",
        "完成锦标赛",
        "完成錦標賽",
        "أكمل البطولة",
    ),
    "Skip to my duel": (
        "Bis zu meinem Duell überspringen",
        "Saltar hasta mi duelo",
        "Passer jusqu'à mon duel",
        "Salta fino al mio duello",
        "Pular até meu duelo",
        "自分のデュエルまでスキップ",
        "내 듀얼까지 건너뛰기",
        "跳到我的决斗",
        "跳到我的決鬥",
        "تخطَّ إلى مبارزتي",
    ),
    "You are out of the tournament.": (
        "Du bist aus dem Turnier ausgeschieden.",
        "Has quedado eliminado del torneo.",
        "Tu es éliminé du tournoi.",
        "Sei fuori dal torneo.",
        "Você foi eliminado do torneio.",
        "あなたはトーナメントから敗退しました。",
        "토너먼트에서 탈락했습니다.",
        "你已被淘汰出锦标赛。",
        "你已被淘汰出錦標賽。",
        "لقد خرجت من البطولة.",
    ),
    "You win the tournament!": (
        "Du gewinnst das Turnier!",
        "¡Ganas el torneo!",
        "Tu remportes le tournoi !",
        "Vinci il torneo!",
        "Você venceu o torneio!",
        "あなたがトーナメント優勝！",
        "토너먼트 우승!",
        "你赢得了锦标赛！",
        "你贏得了錦標賽！",
        "لقد فزت بالبطولة!",
    ),
    "Back to the bracket": (
        "Zurück zum Turnierbaum",
        "Volver al cuadro",
        "Retour au tableau",
        "Torna al tabellone",
        "Voltar à chave",
        "トーナメント表に戻る",
        "대진표로 돌아가기",
        "返回对阵表",
        "返回對陣表",
        "العودة إلى جدول البطولة",
    ),
    "You take the first slot with your Free Duel deck. Choose your opponents or fill the slots at random.": (
        "Du nimmst den ersten Platz mit deinem Deck aus dem Freien Duell ein. Wähle deine Gegner oder fülle die Plätze zufällig.",
        "Ocupas el primer hueco con tu deck del Duelo libre. Elige a tus rivales o rellena los huecos al azar.",
        "Tu prends la première place avec ton Deck du Duel libre. Choisis tes adversaires ou remplis les places au hasard.",
        "Occupi il primo posto con il tuo Deck del Duello libero. Scegli i tuoi avversari o riempi i posti a caso.",
        "Você fica com a primeira vaga usando seu Deck do Duelo livre. Escolha seus oponentes ou preencha as vagas aleatoriamente.",
        "最初の枠にはフリーデュエルのデッキであなたが入ります。対戦相手を選ぶか、空き枠をランダムに埋めてください。",
        "첫 번째 자리는 프리 듀얼 덱을 든 당신입니다. 상대를 고르거나 빈자리를 무작위로 채우세요.",
        "你会带着自由决斗的卡组占据第一个位置。选择你的对手，或随机填满空位。",
        "你會帶著自由決鬥的牌組佔據第一個位置。選擇你的對手，或隨機填滿空位。",
        "تأخذ المكان الأول بمجموعة المبارزة الحرة الخاصة بك. اختر خصومك أو املأ الأماكن عشوائيًا.",
    ),
    "Match score: {0}–{1}": (
        "Match-Stand: {0}–{1}",
        "Marcador del enfrentamiento: {0}–{1}",
        "Score du match : {0}–{1}",
        "Punteggio dell'incontro: {0}–{1}",
        "Placar da partida: {0}–{1}",
        "試合スコア：{0}–{1}",
        "매치 스코어: {0}–{1}",
        "比赛比分：{0}–{1}",
        "比賽比分：{0}–{1}",
        "نتيجة المباراة: {0}–{1}",
    ),
    "You win the match and move on.": (
        "Du gewinnst das Match und kommst weiter.",
        "Ganas el enfrentamiento y avanzas.",
        "Tu gagnes le match et tu passes au tour suivant.",
        "Vinci l'incontro e passi il turno.",
        "Você venceu a partida e avança.",
        "試合に勝利し、勝ち上がりました。",
        "매치에서 이겨 다음 라운드로 올라갑니다.",
        "你赢下比赛，晋级了。",
        "你贏下比賽，晉級了。",
        "فزت بالمباراة وتأهلت.",
    ),
    "You drop to the losers' bracket.": (
        "Du rutschst in den Verlierer-Turnierbaum.",
        "Pasas al cuadro de perdedores.",
        "Tu passes dans le tableau des perdants.",
        "Scendi nel tabellone perdenti.",
        "Você cai para a chave dos perdedores.",
        "ルーザーズブラケットに回ります。",
        "패자조로 내려갑니다.",
        "你落入败者组。",
        "你落入敗者組。",
        "تنتقل إلى جدول الخاسرين.",
    ),
    "After {0} draws in one match, a coin toss sent you through.": (
        "Nach {0} Unentschieden in einem Match hat dich ein Münzwurf weitergebracht.",
        "Tras {0} empates en un enfrentamiento, una moneda te hizo avanzar.",
        "Après {0} nuls dans un match, un tirage à pile ou face t'a qualifié.",
        "Dopo {0} pareggi in un incontro, il lancio di una moneta ti ha fatto passare.",
        "Depois de {0} empates numa partida, um cara ou coroa levou você adiante.",
        "1試合で{0}回引き分けたため、コイントスであなたが勝ち上がりました。",
        "한 매치에서 {0}번 비겨서 동전 던지기로 당신이 올라갔습니다.",
        "同一场比赛平局{0}次后，掷硬币让你晋级。",
        "同一場比賽平手{0}次後，擲硬幣讓你晉級。",
        "بعد {0} تعادلات في مباراة واحدة، أهّلتك رمية عملة.",
    ),
    "You win on LP at the turn limit.": (
        "Du gewinnst am Spielzuglimit nach LP.",
        "Ganas por LP en el límite de turnos.",
        "Tu gagnes aux LP à la limite de tours.",
        "Vinci ai LP al limite di turni.",
        "Você vence por PV no limite de turnos.",
        "ターン制限でLPが多く、あなたの勝ち。",
        "턴 제한에서 LP가 더 많아 당신의 승리.",
        "到达回合上限，你以基本分获胜。",
        "到達回合上限，你以LP獲勝。",
        "تفوز بنقاط الحياة عند حد الأدوار.",
    ),
    "Playing the CPU matches… {0} left": (
        "CPU-Matches werden gespielt… noch {0}",
        "Jugando los enfrentamientos de la CPU… quedan {0}",
        "Matchs de la CPU en cours… encore {0}",
        "Incontri della CPU in corso… ne mancano {0}",
        "Jogando as partidas da CPU… faltam {0}",
        "CPUの試合を進行中… 残り{0}",
        "CPU 매치 진행 중… {0}개 남음",
        "CPU 比赛进行中… 还剩 {0} 场",
        "CPU 比賽進行中… 還剩 {0} 場",
        "تجري مباريات الحاسوب… بقي {0}",
    ),
    "Quit this tournament? Its bracket will be lost.": (
        "Dieses Turnier verlassen? Sein Turnierbaum geht verloren.",
        "¿Abandonar este torneo? Su cuadro se perderá.",
        "Quitter ce tournoi ? Son tableau sera perdu.",
        "Abbandonare questo torneo? Il suo tabellone andrà perso.",
        "Sair deste torneio? A chave será perdida.",
        "このトーナメントをやめますか？トーナメント表は失われます。",
        "이 토너먼트를 그만둘까요? 대진표가 사라집니다.",
        "退出这场锦标赛？对阵表将会丢失。",
        "退出這場錦標賽？對陣表將會遺失。",
        "هل تنسحب من هذه البطولة؟ سيضيع جدولها.",
    ),
    # Dec 13, later: random opponents (25% per tier), the player's own deck picker with My decks.
    "You take the first slot with your Free Duel deck.": (
        "Du nimmst den ersten Platz mit deinem Freies-Duell-Deck ein.",
        "Ocupas la primera plaza con tu baraja de Duelo libre.",
        "Tu prends la première place avec ton deck de Duel libre.",
        "Prendi il primo posto con il tuo mazzo del Duello libero.",
        "Você ocupa a primeira vaga com seu deck do Duelo livre.",
        "あなたはフリーデュエルのデッキで最初の枠に入ります。",
        "프리 듀얼 덱으로 첫 번째 자리에 들어갑니다.",
        "你以自由决斗的卡组占据第一个位置。",
        "你以自由決鬥的牌組佔據第一個位置。",
        "تأخذ المكان الأول بمجموعة المبارزة الحرة الخاصة بك.",
    ),
    "Opponents are drawn at random, each tier equally likely.": (
        "Die Gegner werden zufällig gezogen, jede Stufe gleich wahrscheinlich.",
        "Los rivales se eligen al azar, con la misma probabilidad para cada nivel.",
        "Les adversaires sont tirés au hasard, chaque palier avec la même chance.",
        "Gli avversari sono estratti a caso, ogni livello con la stessa probabilità.",
        "Os oponentes são sorteados ao acaso, cada nível com a mesma chance.",
        "対戦相手はランダムに選ばれ、各ティアの確率は同じです。",
        "상대는 무작위로 정해지며, 각 티어의 확률은 같습니다.",
        "对手随机抽取，每个等级的概率相同。",
        "對手隨機抽取，每個等級的機率相同。",
        "يُختار الخصوم عشوائيًا، ولكل مستوى الفرصة نفسها.",
    ),
    "Tap your own slot to change your deck, saved decks from My decks included.": (
        "Tippe auf deinen eigenen Platz, um dein Deck zu wechseln, auch gespeicherte Decks aus Meine Decks.",
        "Toca tu propia plaza para cambiar de baraja, incluidas las guardadas en Mis barajas.",
        "Touche ta propre place pour changer de deck, decks enregistrés de Mes decks compris.",
        "Tocca il tuo posto per cambiare mazzo, compresi quelli salvati in I miei mazzi.",
        "Toque na sua própria vaga para trocar de deck, incluindo os decks salvos em Meus decks.",
        "自分の枠をタップするとデッキを変更できます。マイデッキの保存デッキも選べます。",
        "내 자리를 탭하면 덱을 바꿀 수 있습니다. 내 덱에 저장된 덱도 포함됩니다.",
        "点击自己的位置即可更换卡组，包括“我的卡组”中保存的卡组。",
        "點擊自己的位置即可更換牌組，包括「我的牌組」中儲存的牌組。",
        "اضغط على مكانك لتغيير مجموعتك، بما فيها المجموعات المحفوظة في مجموعاتي.",
    ),
    "New opponents": (
        "Neue Gegner",
        "Nuevos rivales",
        "Nouveaux adversaires",
        "Nuovi avversari",
        "Novos oponentes",
        "対戦相手を選び直す",
        "상대 다시 뽑기",
        "重新抽取对手",
        "重新抽取對手",
        "خصوم جدد",
    ),
    "Choose your deck": (
        "Wähle dein Deck",
        "Elige tu baraja",
        "Choisis ton deck",
        "Scegli il tuo mazzo",
        "Escolha seu deck",
        "デッキを選ぶ",
        "덱 선택",
        "选择你的卡组",
        "選擇你的牌組",
        "اختر مجموعتك",
    ),
}
AR_ONLY = {
    "Champion": "البطل",
    "Change size": "تغيير الحجم",
    "Choose the bracket size": "اختر حجم الجدول",
    "Empty this slot": "أفرغ هذا المكان",
    "Every slot is filled.": "كل الأماكن ممتلئة.",
    "Fill empty slots": "املأ الأماكن الفارغة",
    "Final": "النهائي",
    "Free Duels": "المبارزات الحرة",
    "New tournament": "بطولة جديدة",
    "Quarterfinals": "ربع النهائي",
    "Round of {0}": "دور الـ{0}",
    "Semifinals": "نصف النهائي",
    "Skip duel": "تخطي المبارزة",
    "Start tournament": "ابدأ البطولة",
    "Stay on the bracket": "ابقَ على الجدول",
    "Tap a slot to choose a duelist.": "المس مكانًا لاختيار مبارز.",
    "That duel was a draw, so it is played again.": "انتهت تلك المبارزة بالتعادل، لذا تُعاد.",
    "The next duel starts in a moment…": "تبدأ المبارزة التالية بعد لحظة…",
    "Tournament": "البطولة",
    "Tournament Champion": "بطل البطولة",
    "View bracket": "عرض الجدول",
    "Watch next duel": "شاهد المبارزة التالية",
    "{0} duelists": "{0} مبارزين",
    "Tournament · {0} duelists": "البطولة · {0} مبارزين",
    "{0} wins the tournament!": "يفوز {0} بالبطولة!",
    "Playing the duel…": "تجري المبارزة…",
    "To be decided": "لم يُحدَّد بعد",
    "Restart duel": "إعادة المبارزة",
    "Leave Free Duels": "مغادرة المبارزات الحرة",
    "My decks": "مجموعاتي",
    "No saved decks yet. Build one in the Deck editor.": "لا توجد مجموعات محفوظة بعد. أنشئ واحدة في محرر المجموعات.",
    "Change setup": "تغيير الإعداد",
    "Rematch": "مبارزة ثأرية",
}
CTX = "Dec 13 (free tourney): Free Duels tournaments where the player is in the bracket"


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if lang == "ar":
            fresh.update(
                {key: value for key, value in AR_ONLY.items() if key not in table}
            )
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
