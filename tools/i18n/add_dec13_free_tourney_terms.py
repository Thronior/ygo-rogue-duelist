"""Dec 13 (free tourney): tournaments in Free Duels, where the player is in the bracket and plays their own matches
(android/web/cpu-tournament.js player mode, android/web/cpu-viewer.js, android/web/sandbox-setup.js, the result window
and Options in android/web/mobile.js), in every language. Arabic also gets the Watch CPU duel tournament screen's
strings it lacked, since the same screen is shown here.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing."""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from safe_write import write_text  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ('de', 'es', 'fr', 'it', 'pt', 'ja', 'ko', 'zh', 'zh-tw', 'ar')
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    'Quit tournament': (
        'Turnier verlassen', 'Abandonar el torneo', 'Quitter le tournoi', 'Abbandona il torneo', 'Sair do torneio',
        'トーナメントをやめる', '토너먼트 그만두기', '退出锦标赛', '退出錦標賽', 'الانسحاب من البطولة'),
    'Play my duel': (
        'Mein Duell spielen', 'Jugar mi duelo', 'Jouer mon duel', 'Gioca il mio duello', 'Jogar meu duelo',
        '自分のデュエルを始める', '내 듀얼 시작', '开始我的决斗', '開始我的決鬥', 'العب مبارزتي'),
    'Watch the match': (
        'Match ansehen', 'Ver el enfrentamiento', 'Voir le match', "Guarda l'incontro", 'Assistir à partida',
        '試合を観戦', '매치 관전', '观看比赛', '觀看比賽', 'شاهد المباراة'),
    'Watch the duel': (
        'Duell ansehen', 'Ver el duelo', 'Voir le duel', 'Guarda il duello', 'Assistir ao duelo',
        'デュエルを観戦', '듀얼 관전', '观看决斗', '觀看決鬥', 'شاهد المبارزة'),
    'Finish the tournament': (
        'Turnier zu Ende spielen', 'Terminar el torneo', 'Terminer le tournoi', 'Completa il torneo', 'Terminar o torneio',
        'トーナメントを最後まで進める', '토너먼트 끝까지 진행', '完成锦标赛', '完成錦標賽', 'أكمل البطولة'),
    'Skip to my duel': (
        'Bis zu meinem Duell überspringen', 'Saltar hasta mi duelo', "Passer jusqu'à mon duel", 'Salta fino al mio duello',
        'Pular até meu duelo', '自分のデュエルまでスキップ', '내 듀얼까지 건너뛰기', '跳到我的决斗', '跳到我的決鬥', 'تخطَّ إلى مبارزتي'),
    'You are out of the tournament.': (
        'Du bist aus dem Turnier ausgeschieden.', 'Has quedado eliminado del torneo.', 'Tu es éliminé du tournoi.',
        'Sei fuori dal torneo.', 'Você foi eliminado do torneio.', 'あなたはトーナメントから敗退しました。',
        '토너먼트에서 탈락했습니다.', '你已被淘汰出锦标赛。', '你已被淘汰出錦標賽。', 'لقد خرجت من البطولة.'),
    'You win the tournament!': (
        'Du gewinnst das Turnier!', '¡Ganas el torneo!', 'Tu remportes le tournoi !', 'Vinci il torneo!',
        'Você venceu o torneio!', 'あなたがトーナメント優勝！', '토너먼트 우승!', '你赢得了锦标赛！', '你贏得了錦標賽！',
        'لقد فزت بالبطولة!'),
    'Back to the bracket': (
        'Zurück zum Turnierbaum', 'Volver al cuadro', 'Retour au tableau', 'Torna al tabellone', 'Voltar à chave',
        'トーナメント表に戻る', '대진표로 돌아가기', '返回对阵表', '返回對陣表', 'العودة إلى جدول البطولة'),
    'You take the first slot with your Free Duel deck. Choose your opponents or fill the slots at random.': (
        'Du nimmst den ersten Platz mit deinem Deck aus dem Freien Duell ein. Wähle deine Gegner oder fülle die Plätze zufällig.',
        'Ocupas el primer hueco con tu deck del Duelo libre. Elige a tus rivales o rellena los huecos al azar.',
        'Tu prends la première place avec ton Deck du Duel libre. Choisis tes adversaires ou remplis les places au hasard.',
        'Occupi il primo posto con il tuo Deck del Duello libero. Scegli i tuoi avversari o riempi i posti a caso.',
        'Você fica com a primeira vaga usando seu Deck do Duelo livre. Escolha seus oponentes ou preencha as vagas aleatoriamente.',
        '最初の枠にはフリーデュエルのデッキであなたが入ります。対戦相手を選ぶか、空き枠をランダムに埋めてください。',
        '첫 번째 자리는 프리 듀얼 덱을 든 당신입니다. 상대를 고르거나 빈자리를 무작위로 채우세요.',
        '你会带着自由决斗的卡组占据第一个位置。选择你的对手，或随机填满空位。',
        '你會帶著自由決鬥的牌組佔據第一個位置。選擇你的對手，或隨機填滿空位。',
        'تأخذ المكان الأول بمجموعة المبارزة الحرة الخاصة بك. اختر خصومك أو املأ الأماكن عشوائيًا.'),
    'Match score: {0}–{1}': (
        'Match-Stand: {0}–{1}', 'Marcador del enfrentamiento: {0}–{1}', 'Score du match : {0}–{1}',
        "Punteggio dell'incontro: {0}–{1}", 'Placar da partida: {0}–{1}', '試合スコア：{0}–{1}', '매치 스코어: {0}–{1}',
        '比赛比分：{0}–{1}', '比賽比分：{0}–{1}', 'نتيجة المباراة: {0}–{1}'),
    'You win the match and move on.': (
        'Du gewinnst das Match und kommst weiter.', 'Ganas el enfrentamiento y avanzas.',
        'Tu gagnes le match et tu passes au tour suivant.', "Vinci l'incontro e passi il turno.",
        'Você venceu a partida e avança.', '試合に勝利し、勝ち上がりました。', '매치에서 이겨 다음 라운드로 올라갑니다.',
        '你赢下比赛，晋级了。', '你贏下比賽，晉級了。', 'فزت بالمباراة وتأهلت.'),
    "You drop to the losers' bracket.": (
        'Du rutschst in den Verlierer-Turnierbaum.', 'Pasas al cuadro de perdedores.', 'Tu passes dans le tableau des perdants.',
        'Scendi nel tabellone perdenti.', 'Você cai para a chave dos perdedores.', 'ルーザーズブラケットに回ります。',
        '패자조로 내려갑니다.', '你落入败者组。', '你落入敗者組。', 'تنتقل إلى جدول الخاسرين.'),
    'After {0} draws in one match, a coin toss sent you through.': (
        'Nach {0} Unentschieden in einem Match hat dich ein Münzwurf weitergebracht.',
        'Tras {0} empates en un enfrentamiento, una moneda te hizo avanzar.',
        "Après {0} nuls dans un match, un tirage à pile ou face t'a qualifié.",
        'Dopo {0} pareggi in un incontro, il lancio di una moneta ti ha fatto passare.',
        'Depois de {0} empates numa partida, um cara ou coroa levou você adiante.',
        '1試合で{0}回引き分けたため、コイントスであなたが勝ち上がりました。',
        '한 매치에서 {0}번 비겨서 동전 던지기로 당신이 올라갔습니다.',
        '同一场比赛平局{0}次后，掷硬币让你晋级。', '同一場比賽平手{0}次後，擲硬幣讓你晉級。',
        'بعد {0} تعادلات في مباراة واحدة، أهّلتك رمية عملة.'),
    'You win on LP at the turn limit.': (
        'Du gewinnst am Spielzuglimit nach LP.', 'Ganas por LP en el límite de turnos.', 'Tu gagnes aux LP à la limite de tours.',
        'Vinci ai LP al limite di turni.', 'Você vence por PV no limite de turnos.', 'ターン制限でLPが多く、あなたの勝ち。',
        '턴 제한에서 LP가 더 많아 당신의 승리.', '到达回合上限，你以基本分获胜。', '到達回合上限，你以LP獲勝。',
        'تفوز بنقاط الحياة عند حد الأدوار.'),
    'Playing the CPU matches… {0} left': (
        'CPU-Matches werden gespielt… noch {0}', 'Jugando los enfrentamientos de la CPU… quedan {0}',
        'Matchs de la CPU en cours… encore {0}', 'Incontri della CPU in corso… ne mancano {0}',
        'Jogando as partidas da CPU… faltam {0}', 'CPUの試合を進行中… 残り{0}', 'CPU 매치 진행 중… {0}개 남음',
        'CPU 比赛进行中… 还剩 {0} 场', 'CPU 比賽進行中… 還剩 {0} 場', 'تجري مباريات الحاسوب… بقي {0}'),
    'Quit this tournament? Its bracket will be lost.': (
        'Dieses Turnier verlassen? Sein Turnierbaum geht verloren.', '¿Abandonar este torneo? Su cuadro se perderá.',
        'Quitter ce tournoi ? Son tableau sera perdu.', 'Abbandonare questo torneo? Il suo tabellone andrà perso.',
        'Sair deste torneio? A chave será perdida.', 'このトーナメントをやめますか？トーナメント表は失われます。',
        '이 토너먼트를 그만둘까요? 대진표가 사라집니다.', '退出这场锦标赛？对阵表将会丢失。', '退出這場錦標賽？對陣表將會遺失。',
        'هل تنسحب من هذه البطولة؟ سيضيع جدولها.'),
}
# The tournament screen's existing strings Arabic had no entry for (shown again in Free Duels tournaments).
AR_ONLY = {
    'Champion': 'البطل', 'Change size': 'تغيير الحجم', 'Choose the bracket size': 'اختر حجم الجدول',
    'Empty this slot': 'أفرغ هذا المكان', 'Every slot is filled.': 'كل الأماكن ممتلئة.',
    'Fill empty slots': 'املأ الأماكن الفارغة', 'Final': 'النهائي', 'Free Duels': 'المبارزات الحرة',
    'New tournament': 'بطولة جديدة', 'Quarterfinals': 'ربع النهائي', 'Round of {0}': 'دور الـ{0}',
    'Semifinals': 'نصف النهائي', 'Skip duel': 'تخطي المبارزة', 'Start tournament': 'ابدأ البطولة',
    'Stay on the bracket': 'ابقَ على الجدول', 'Tap a slot to choose a duelist.': 'المس مكانًا لاختيار مبارز.',
    'That duel was a draw, so it is played again.': 'انتهت تلك المبارزة بالتعادل، لذا تُعاد.',
    'The next duel starts in a moment…': 'تبدأ المبارزة التالية بعد لحظة…', 'Tournament': 'البطولة',
    'Tournament Champion': 'بطل البطولة', 'View bracket': 'عرض الجدول', 'Watch next duel': 'شاهد المبارزة التالية',
    '{0} duelists': '{0} مبارزين', 'Tournament · {0} duelists': 'البطولة · {0} مبارزين',
    '{0} wins the tournament!': 'يفوز {0} بالبطولة!', 'Playing the duel…': 'تجري المبارزة…',
    'To be decided': 'لم يُحدَّد بعد', 'Restart duel': 'إعادة المبارزة', 'Leave Free Duels': 'مغادرة المبارزات الحرة',
    'My decks': 'مجموعاتي', 'Change setup': 'تغيير الإعداد', 'Rematch': 'مبارزة ثأرية',
}
CTX = 'Dec 13 (free tourney): Free Duels tournaments where the player is in the bracket'


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f'data/i18n/ui/{lang}.json'
        table = json.loads(path.read_text(encoding='utf8'))
        fresh = {key: values[index] for key, values in TERMS.items() if key not in table}
        if lang == 'ar':
            fresh.update({key: value for key, value in AR_ONLY.items() if key not in table})
        if fresh:
            table.update(fresh)
            write_text(path, json.dumps(table, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
        added[lang] = len(fresh)
    catalog_path = ROOT / 'data/i18n/catalog.json'
    rows = json.loads(catalog_path.read_text(encoding='utf8'))
    known = {r['en'] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append({'group': 'ui', 'en': key, 'kind': 'pattern' if '{0}' in key else 'exact', 'ctx': CTX})
    if fresh:
        write_text(catalog_path, json.dumps(rows, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
    print('added', added, 'catalog rows', len(fresh))


if __name__ == '__main__':
    main()
