"""Dec 12 (tourney): the Watch CPU duel tournament settings (user, Dec 12: "Add a settings icon to the tournaments that
adds "tournament settings" ... single or double elimination and how many duels are in a match, Life points, a turn
limit, etc."): the settings window, the rules line, double elimination's match names, best-of and turn-limit notes
(android/web/cpu-tournament.js, android/web/cpu-viewer.js, the playback bar in android/web/mobile.js), in every language.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing."""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from safe_write import write_text  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ('de', 'es', 'fr', 'it', 'pt', 'ja', 'ko', 'zh', 'zh-tw', 'ar')
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    'Tournament settings': (
        'Turniereinstellungen', 'Ajustes del torneo', 'Paramètres du tournoi', 'Impostazioni del torneo',
        'Configurações do torneio', 'トーナメント設定', '토너먼트 설정', '锦标赛设置', '錦標賽設定', 'إعدادات البطولة'),
    'Single elimination': (
        'Einfaches K.-o.-System', 'Eliminación simple', 'Élimination simple', 'Eliminazione diretta', 'Eliminação simples',
        'シングルエリミネーション', '싱글 엘리미네이션', '单败淘汰', '單敗淘汰', 'إقصاء فردي'),
    'Double elimination': (
        'Doppeltes K.-o.-System', 'Doble eliminación', 'Double élimination', 'Doppia eliminazione', 'Eliminação dupla',
        'ダブルエリミネーション', '더블 엘리미네이션', '双败淘汰', '雙敗淘汰', 'إقصاء مزدوج'),
    'Best of {0}': (
        'Best of {0}', 'Al mejor de {0}', 'Au meilleur des {0}', 'Al meglio di {0}', 'Melhor de {0}',
        '{0}本勝負', '{0}판 승부', 'BO{0}', 'BO{0}', 'الأفضل من {0}'),
    'Starting LP: {0}': (
        'Start-LP: {0}', 'LP iniciales: {0}', 'LP de départ : {0}', 'LP iniziali: {0}', 'PV iniciais: {0}',
        '初期LP：{0}', '시작 LP: {0}', '初始基本分：{0}', '初始LP：{0}', 'نقاط الحياة الأولية: {0}'),
    'Turn limit: {0}': (
        'Spielzuglimit: {0}', 'Límite de turnos: {0}', 'Limite de tours : {0}', 'Limite di turni: {0}',
        'Limite de turnos: {0}', 'ターン制限：{0}', '턴 제한: {0}', '回合上限：{0}', '回合上限：{0}', 'حد الأدوار: {0}'),
    'Opening hand: {0}': (
        'Starthand: {0}', 'Mano inicial: {0}', 'Main de départ : {0}', 'Mano iniziale: {0}', 'Mão inicial: {0}',
        '初期手札：{0}', '시작 패: {0}', '起手手牌：{0}', '起手手牌：{0}', 'اليد الافتتاحية: {0}'),
    "This tournament has started, so its settings can't change. Start a new tournament to change them.": (
        'Dieses Turnier hat begonnen, daher können seine Einstellungen nicht geändert werden. Starte ein neues Turnier, um sie zu ändern.',
        'Este torneo ya ha empezado, así que sus ajustes no pueden cambiar. Empieza un torneo nuevo para cambiarlos.',
        'Ce tournoi a commencé, ses paramètres ne peuvent donc plus changer. Lance un nouveau tournoi pour les modifier.',
        'Questo torneo è iniziato, quindi le sue impostazioni non possono cambiare. Avvia un nuovo torneo per modificarle.',
        'Este torneio já começou, então as configurações não podem mudar. Comece um novo torneio para alterá-las.',
        'このトーナメントは開始済みのため、設定は変更できません。変更するには新しいトーナメントを始めてください。',
        '이 토너먼트는 이미 시작되어 설정을 바꿀 수 없습니다. 바꾸려면 새 토너먼트를 시작하세요.',
        '本锦标赛已开始，设置无法更改。如需更改，请开始新的锦标赛。',
        '本錦標賽已開始，設定無法變更。如需變更，請開始新的錦標賽。',
        'بدأت هذه البطولة، لذا لا يمكن تغيير إعداداتها. ابدأ بطولة جديدة لتغييرها.'),
    'Settings apply to the next tournament and are remembered on this device.': (
        'Die Einstellungen gelten für das nächste Turnier und werden auf diesem Gerät gespeichert.',
        'Los ajustes se aplican al próximo torneo y se guardan en este dispositivo.',
        "Les paramètres s'appliquent au prochain tournoi et sont mémorisés sur cet appareil.",
        'Le impostazioni valgono per il prossimo torneo e vengono ricordate su questo dispositivo.',
        'As configurações valem para o próximo torneio e ficam salvas neste dispositivo.',
        '設定は次のトーナメントに適用され、この端末に保存されます。',
        '설정은 다음 토너먼트에 적용되며 이 기기에 저장됩니다.',
        '设置将用于下一场锦标赛，并保存在此设备上。',
        '設定將用於下一場錦標賽，並儲存在此裝置上。',
        'تُطبَّق الإعدادات على البطولة التالية وتُحفظ على هذا الجهاز.'),
    'Format': ('Format', 'Formato', 'Format', 'Formato', 'Formato', '形式', '방식', '赛制', '賽制', 'النظام'),
    'Double elimination: a duelist is out after losing two matches.': (
        'Doppeltes K.-o.-System: Ein Duellant scheidet nach zwei verlorenen Matches aus.',
        'Doble eliminación: un duelista queda fuera tras perder dos enfrentamientos.',
        'Double élimination : un duelliste est éliminé après avoir perdu deux matchs.',
        'Doppia eliminazione: un duellante è eliminato dopo aver perso due incontri.',
        'Eliminação dupla: um duelista sai depois de perder duas partidas.',
        'ダブルエリミネーション：2試合負けたデュエリストが敗退します。',
        '더블 엘리미네이션: 매치에서 두 번 지면 탈락합니다.',
        '双败淘汰：决斗者输掉两场比赛后被淘汰。',
        '雙敗淘汰：決鬥者輸掉兩場比賽後被淘汰。',
        'الإقصاء المزدوج: يخرج المبارز بعد خسارة مباراتين.'),
    'Match length': (
        'Matchlänge', 'Duración del enfrentamiento', 'Durée du match', "Durata dell'incontro", 'Duração da partida',
        '試合の長さ', '매치 길이', '比赛局数', '比賽局數', 'طول المباراة'),
    'A drawn duel counts for neither duelist. After 3 draws in one match, a coin toss decides it.': (
        'Ein unentschiedenes Duell zählt für keinen Duellanten. Nach 3 Unentschieden in einem Match entscheidet ein Münzwurf.',
        'Un duelo empatado no cuenta para ningún duelista. Tras 3 empates en un enfrentamiento, lo decide una moneda.',
        'Un duel nul ne compte pour aucun duelliste. Après 3 nuls dans un match, un tirage à pile ou face tranche.',
        'Un duello in pareggio non conta per nessuno dei due. Dopo 3 pareggi in un incontro, decide il lancio di una moneta.',
        'Um duelo empatado não conta para nenhum duelista. Depois de 3 empates numa partida, um cara ou coroa decide.',
        '引き分けのデュエルはどちらの勝ちにも数えません。1試合で3回引き分けると、コイントスで決まります。',
        '무승부 듀얼은 누구의 승리로도 세지 않습니다. 한 매치에서 3번 비기면 동전 던지기로 정합니다.',
        '平局的决斗不计入任何一方。同一场比赛平局3次后，由掷硬币决定。',
        '平手的決鬥不計入任何一方。同一場比賽平手3次後，由擲硬幣決定。',
        'المبارزة المتعادلة لا تُحتسب لأي مبارز. بعد 3 تعادلات في مباراة واحدة، تحسمها رمية عملة.'),
    'Starting LP': (
        'Start-LP', 'LP iniciales', 'LP de départ', 'LP iniziali', 'PV iniciais', '初期LP', '시작 LP', '初始基本分', '初始LP',
        'نقاط الحياة الأولية'),
    'Turn limit': (
        'Spielzuglimit', 'Límite de turnos', 'Limite de tours', 'Limite di turni', 'Limite de turnos', 'ターン制限', '턴 제한',
        '回合上限', '回合上限', 'حد الأدوار'),
    'After turn {0}': (
        'Nach Spielzug {0}', 'Tras el turno {0}', 'Après le tour {0}', 'Dopo il turno {0}', 'Após o turno {0}',
        '{0}ターン後', '{0}턴 후', '第{0}回合后', '第{0}回合後', 'بعد الدور {0}'),
    'Turns count both duelists. At the limit, more LP wins; equal LP is a draw.': (
        'Gezählt werden die Spielzüge beider Duellanten. Am Limit gewinnt, wer mehr LP hat; bei gleichen LP ist es ein Unentschieden.',
        'Se cuentan los turnos de ambos duelistas. En el límite gana quien tenga más LP; con LP iguales es empate.',
        "Les tours des deux duellistes comptent. À la limite, le plus de LP gagne ; à LP égaux, c'est un match nul.",
        'Contano i turni di entrambi i duellanti. Al limite vince chi ha più LP; con LP pari è pareggio.',
        'Contam os turnos dos dois duelistas. No limite, vence quem tiver mais PV; PV iguais é empate.',
        'ターン数は両デュエリストの分を数えます。制限に達するとLPの多い方が勝ち、同じなら引き分けです。',
        '턴은 두 듀얼리스트의 턴을 모두 셉니다. 제한에 도달하면 LP가 많은 쪽이 이기고, 같으면 무승부입니다.',
        '回合数计算双方决斗者。到达上限时基本分多者获胜；基本分相同则为平局。',
        '回合數計算雙方決鬥者。到達上限時LP多者獲勝；LP相同則為平手。',
        'تُحتسب أدوار المبارزَين كليهما. عند بلوغ الحد يفوز صاحب نقاط الحياة الأكثر، وتساويها تعادل.'),
    'Opening hand': (
        'Starthand', 'Mano inicial', 'Main de départ', 'Mano iniziale', 'Mão inicial', '初期手札', '시작 패', '起手手牌', '起手手牌',
        'اليد الافتتاحية'),
    'Duel speed': (
        'Duellgeschwindigkeit', 'Velocidad del duelo', 'Vitesse des duels', 'Velocità dei duelli', 'Velocidade do duelo',
        'デュエル速度', '듀얼 속도', '决斗速度', '決鬥速度', 'سرعة المبارزة'),
    'The playback speed the tournament starts at.': (
        'Die Wiedergabegeschwindigkeit zu Beginn des Turniers.', 'La velocidad de reproducción al empezar el torneo.',
        'La vitesse de lecture au début du tournoi.', "La velocità di riproduzione all'inizio del torneo.",
        'A velocidade de reprodução no início do torneio.', 'トーナメント開始時の再生速度。', '토너먼트를 시작할 때의 재생 속도입니다.',
        '锦标赛开始时的播放速度。', '錦標賽開始時的播放速度。', 'سرعة التشغيل عند بدء البطولة.'),
    'Keep current': (
        'Aktuelle beibehalten', 'Mantener la actual', "Garder l'actuelle", "Mantieni l'attuale", 'Manter a atual',
        '現在のまま', '현재 유지', '保持当前', '保持目前', 'إبقاء الحالية'),
    'Shuffle the bracket at the start': (
        'Turnierbaum zu Beginn mischen', 'Mezclar el cuadro al empezar', 'Mélanger le tableau au départ',
        "Mescola il tabellone all'inizio", 'Embaralhar a chave no início', '開始時にトーナメント表をシャッフル',
        '시작할 때 대진표 섞기', '开始时打乱对阵表', '開始時打亂對陣表', 'خلط جدول البطولة عند البدء'),
    'Start the next duel by itself': (
        'Nächstes Duell automatisch starten', 'Empezar solo el siguiente duelo', 'Lancer le duel suivant tout seul',
        'Avvia da solo il duello successivo', 'Começar o próximo duelo sozinho', '次のデュエルを自動で開始', '다음 듀얼 자동 시작',
        '自动开始下一场决斗', '自動開始下一場決鬥', 'بدء المبارزة التالية تلقائيًا'),
    "Winners' final": (
        'Finale der Gewinner', 'Final de ganadores', 'Finale des gagnants', 'Finale vincenti', 'Final dos vencedores',
        'ウィナーズ決勝', '승자조 결승', '胜者组决赛', '勝者組決賽', 'نهائي الفائزين'),
    "Losers' final": (
        'Finale der Verlierer', 'Final de perdedores', 'Finale des perdants', 'Finale perdenti', 'Final dos perdedores',
        'ルーザーズ決勝', '패자조 결승', '败者组决赛', '敗者組決賽', 'نهائي الخاسرين'),
    "Losers' round {0}": (
        'Verliererrunde {0}', 'Ronda de perdedores {0}', 'Tour des perdants {0}', 'Turno perdenti {0}',
        'Rodada dos perdedores {0}', 'ルーザーズ第{0}回戦', '패자조 {0}라운드', '败者组第{0}轮', '敗者組第{0}輪', 'جولة الخاسرين {0}'),
    "Losers' bracket": (
        'Verlierer-Turnierbaum', 'Cuadro de perdedores', 'Tableau des perdants', 'Tabellone perdenti', 'Chave dos perdedores',
        'ルーザーズブラケット', '패자조', '败者组', '敗者組', 'جدول الخاسرين'),
    'Grand final': (
        'Großes Finale', 'Gran final', 'Grande finale', 'Gran finale', 'Grande final', 'グランドファイナル', '그랜드 파이널',
        '总决赛', '總決賽', 'النهائي الكبير'),
    'Bracket reset': (
        'Entscheidungsfinale', 'Final de desempate', 'Finale décisive', 'Finale decisiva', 'Final decisiva', 'リセットマッチ',
        '리셋 매치', '重置决赛', '重置決賽', 'نهائي الحسم'),
    'Skip match': (
        'Match überspringen', 'Saltar enfrentamiento', 'Passer le match', 'Salta incontro', 'Pular partida', '試合をスキップ',
        '매치 건너뛰기', '跳过比赛', '跳過比賽', 'تخطي المباراة'),
    'After {0} draws in one match, a coin toss sent {1} through.': (
        'Nach {0} Unentschieden in einem Match hat ein Münzwurf {1} weitergebracht.',
        'Tras {0} empates en un enfrentamiento, una moneda hizo avanzar a {1}.',
        'Après {0} nuls dans un match, un tirage à pile ou face a qualifié {1}.',
        'Dopo {0} pareggi in un incontro, il lancio di una moneta ha fatto passare {1}.',
        'Depois de {0} empates numa partida, um cara ou coroa levou {1} adiante.',
        '1試合で{0}回引き分けたため、コイントスで{1}が勝ち上がりました。',
        '한 매치에서 {0}번 비겨서 동전 던지기로 {1}이(가) 올라갔습니다.',
        '同一场比赛平局{0}次后，掷硬币让{1}晋级。',
        '同一場比賽平手{0}次後，擲硬幣讓{1}晉級。',
        'بعد {0} تعادلات في مباراة واحدة، أهّلت رمية عملة {1}.'),
    'Equal LP at the turn limit: a draw, so it is played again.': (
        'Gleiche LP am Spielzuglimit: Unentschieden, daher wird es wiederholt.',
        'LP iguales en el límite de turnos: empate, así que se juega de nuevo.',
        'LP égaux à la limite de tours : match nul, il est donc rejoué.',
        'LP pari al limite di turni: pareggio, quindi si gioca di nuovo.',
        'PV iguais no limite de turnos: empate, então é jogado de novo.',
        'ターン制限時にLPが同じため引き分け。もう一度行います。',
        '턴 제한에서 LP가 같아 무승부이므로 다시 합니다.',
        '到达回合上限时基本分相同：平局，将重新进行。',
        '到達回合上限時LP相同：平手，將重新進行。',
        'تساوت نقاط الحياة عند حد الأدوار: تعادل، لذا تُعاد المبارزة.'),
    'Equal LP at the turn limit: a draw.': (
        'Gleiche LP am Spielzuglimit: Unentschieden.', 'LP iguales en el límite de turnos: empate.',
        'LP égaux à la limite de tours : match nul.', 'LP pari al limite di turni: pareggio.',
        'PV iguais no limite de turnos: empate.', 'ターン制限時にLPが同じため引き分け。', '턴 제한에서 LP가 같아 무승부입니다.',
        '到达回合上限时基本分相同：平局。', '到達回合上限時LP相同：平手。', 'تساوت نقاط الحياة عند حد الأدوار: تعادل.'),
    '{0} wins on LP at the turn limit.': (
        '{0} gewinnt am Spielzuglimit nach LP.', '{0} gana por LP en el límite de turnos.',
        '{0} gagne aux LP à la limite de tours.', '{0} vince ai LP al limite di turni.',
        '{0} vence por PV no limite de turnos.', 'ターン制限でLPの多い{0}の勝ち。', '턴 제한에서 LP가 더 많은 {0}의 승리.',
        '到达回合上限，{0}以基本分获胜。', '到達回合上限，{0}以LP獲勝。', 'يفوز {0} بنقاط الحياة عند حد الأدوار.'),
    # Already translated in most languages; added where missing (Arabic lacked the tournament's match line).
    '{0}: {1} vs {2}': (
        '{0}: {1} gegen {2}', '{0}: {1} contra {2}', '{0} : {1} contre {2}', '{0}: {1} contro {2}', '{0}: {1} contra {2}',
        '{0}：{1} vs {2}', '{0}: {1} 대 {2}', '{0}：{1} 对 {2}', '{0}：{1} 對 {2}', '{0}: {1} ضد {2}'),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
assert all(all(f'{{{i}}}' in v for v in values for i in range(key.count('{'))) for key, values in TERMS.items())
CTX = 'Dec 12 (tourney): Watch CPU duel tournament settings, double elimination, best-of matches, turn limit'


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f'data/i18n/ui/{lang}.json'
        table = json.loads(path.read_text(encoding='utf8'))
        fresh = {key: values[index] for key, values in TERMS.items() if key not in table}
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
