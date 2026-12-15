"""Dec 12 (survey reveal): the 50K survey results reveal and its Higher or Lower minigame (user, Dec 12: "work on a
higher or lower minigame based on the results of this survey for the next update as a part of the reveal of who won
what"): the "results are in" popup, the minigame's questions and score, the most asked-for things with my replies, and
the bell card (android/web/survey-50k-results.js, android/web/survey-50k.js), in every language. Arabic also gets the
results page lines the 10K reveal had in 8 languages only.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing."""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from safe_write import write_text  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ('de', 'es', 'fr', 'it', 'pt', 'ja', 'ko', 'zh', 'zh-tw', 'ar')
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    'The results are in!': (
        'Die Ergebnisse sind da!', '¡Ya están los resultados!', 'Les résultats sont là !', 'Ecco i risultati!',
        'Os resultados chegaram!', '結果発表！', '결과가 나왔습니다!', '结果出炉了！', '結果出爐了！', 'النتائج هنا!'),
    'Thank you to all 50K+ players!': (
        'Danke an alle 50K+ Spieler!', '¡Gracias a los más de 50K jugadores!', 'Merci à tous les 50K+ joueurs !',
        'Grazie a tutti gli oltre 50K giocatori!', 'Obrigado a todos os mais de 50K jogadores!',
        '5万人以上のプレイヤーの皆さん、ありがとう！', '5만 명이 넘는 모든 플레이어 여러분, 감사합니다!', '感谢全部5万多名玩家！',
        '感謝全部5萬多名玩家！', 'شكرًا لكل اللاعبين الذين تجاوز عددهم 50 ألفًا!'),
    'Results minigame': (
        'Ergebnis-Minispiel', 'Minijuego de resultados', 'Mini-jeu des résultats', 'Minigioco dei risultati',
        'Minijogo dos resultados', '結果ミニゲーム', '결과 미니게임', '结果小游戏', '結果小遊戲', 'لعبة النتائج المصغّرة'),
    'Skip to results': (
        'Direkt zu den Ergebnissen', 'Ir a los resultados', 'Passer aux résultats', 'Vai ai risultati',
        'Pular para os resultados', '結果へスキップ', '결과로 건너뛰기', '跳到结果', '跳到結果', 'تخطَّ إلى النتائج'),
    'Which character got more favourite votes?': (
        'Welcher Charakter bekam mehr Stimmen als Liebling?', '¿Qué personaje recibió más votos como favorito?',
        'Quel personnage a reçu plus de votes de favori ?', 'Quale personaggio ha ricevuto più voti come preferito?',
        'Qual personagem recebeu mais votos de favorito?', 'お気に入りの票が多いのはどっちのキャラクター？',
        '좋아하는 캐릭터 표를 더 많이 받은 쪽은?', '哪个角色获得的最喜欢票数更多？', '哪個角色獲得的最喜歡票數更多？',
        'أي شخصية نالت أصواتًا أكثر كمفضلة؟'),
    'Which character got more least favourite votes?': (
        'Welcher Charakter bekam mehr Stimmen als unbeliebtester?', '¿Qué personaje recibió más votos como menos favorito?',
        'Quel personnage a reçu plus de votes de moins aimé ?', 'Quale personaggio ha ricevuto più voti come meno amato?',
        'Qual personagem recebeu mais votos de menos favorito?', '苦手の票が多いのはどっちのキャラクター？',
        '가장 싫은 캐릭터 표를 더 많이 받은 쪽은?', '哪个角色获得的最不喜欢票数更多？', '哪個角色獲得的最不喜歡票數更多？',
        'أي شخصية نالت أصواتًا أكثر كأقل المفضلات؟'),
    'Which opponent got more favourite votes?': (
        'Welcher Gegner bekam mehr Stimmen als Liebling?', '¿Qué oponente recibió más votos como favorito?',
        'Quel adversaire a reçu plus de votes de favori ?', 'Quale avversario ha ricevuto più voti come preferito?',
        'Qual oponente recebeu mais votos de favorito?', 'お気に入りの票が多いのはどっちの対戦相手？',
        '좋아하는 상대 표를 더 많이 받은 쪽은?', '哪个对手获得的最喜欢票数更多？', '哪個對手獲得的最喜歡票數更多？',
        'أي خصم نال أصواتًا أكثر كمفضل؟'),
    'Which opponent got more least favourite votes?': (
        'Welcher Gegner bekam mehr Stimmen als unbeliebtester?', '¿Qué oponente recibió más votos como menos favorito?',
        'Quel adversaire a reçu plus de votes de moins aimé ?', 'Quale avversario ha ricevuto più voti come meno amato?',
        'Qual oponente recebeu mais votos de menos favorito?', '苦手の票が多いのはどっちの対戦相手？',
        '가장 싫은 상대 표를 더 많이 받은 쪽은?', '哪个对手获得的最不喜欢票数更多？', '哪個對手獲得的最不喜歡票數更多？',
        'أي خصم نال أصواتًا أكثر كأقل المفضلين؟'),
    'Which relic got more favourite votes?': (
        'Welches Relikt bekam mehr Stimmen als Liebling?', '¿Qué reliquia recibió más votos como favorita?',
        'Quelle relique a reçu plus de votes de favorite ?', 'Quale reliquia ha ricevuto più voti come preferita?',
        'Qual relíquia recebeu mais votos de favorita?', 'お気に入りの票が多いのはどっちのレリック？',
        '좋아하는 유물 표를 더 많이 받은 쪽은?', '哪个遗物获得的最喜欢票数更多？', '哪個遺物獲得的最喜歡票數更多？',
        'أي أثر نال أصواتًا أكثر كمفضل؟'),
    'Which shadow relic got more favourite votes?': (
        'Welches Schattenrelikt bekam mehr Stimmen als Liebling?', '¿Qué reliquia de las sombras recibió más votos como favorita?',
        "Quelle relique de l'ombre a reçu plus de votes de favorite ?", "Quale reliquia dell'ombra ha ricevuto più voti come preferita?",
        'Qual relíquia das sombras recebeu mais votos de favorita?', 'お気に入りの票が多いのはどっちの影のレリック？',
        '좋아하는 그림자 유물 표를 더 많이 받은 쪽은?', '哪个暗影遗物获得的最喜欢票数更多？', '哪個暗影遺物獲得的最喜歡票數更多？',
        'أي أثر ظل نال أصواتًا أكثر كمفضل؟'),
    'Which fused relic got more favourite votes?': (
        'Welches fusionierte Relikt bekam mehr Stimmen als Liebling?', '¿Qué reliquia fusionada recibió más votos como favorita?',
        'Quelle relique fusionnée a reçu plus de votes de favorite ?', 'Quale reliquia fusa ha ricevuto più voti come preferita?',
        'Qual relíquia fundida recebeu mais votos de favorita?', 'お気に入りの票が多いのはどっちの融合レリック？',
        '좋아하는 합성 유물 표를 더 많이 받은 쪽은?', '哪个融合遗物获得的最喜欢票数更多？', '哪個融合遺物獲得的最喜歡票數更多？',
        'أي أثر مدمج نال أصواتًا أكثر كمفضل؟'),
    'Which place has more players?': (
        'Welcher Ort hat mehr Spieler?', '¿Qué lugar tiene más jugadores?', 'Quel endroit compte plus de joueurs ?',
        'Quale luogo ha più giocatori?', 'Qual lugar tem mais jogadores?', 'プレイヤーが多いのはどっちの地域？',
        '플레이어가 더 많은 곳은?', '哪个地区的玩家更多？', '哪個地區的玩家更多？', 'أي مكان فيه لاعبون أكثر؟'),
    '{0} answers to sort': (
        '{0} Antworten zu sortieren', '{0} respuestas que ordenar', '{0} réponses à classer', '{0} risposte da ordinare',
        '{0} respostas para ordenar', '並べる回答：{0}件', '정렬할 답변 {0}개', '待排序的回答：{0}个', '待排序的回答：{0}個',
        '{0} إجابة للترتيب'),
    '{0} right in a row': (
        '{0} richtig in Folge', '{0} aciertos seguidos', "{0} bonnes réponses d'affilée", '{0} risposte giuste di fila',
        '{0} acertos seguidos', '{0}連続正解', '{0}연속 정답', '连续答对{0}个', '連續答對{0}個', '{0} إجابة صحيحة متتالية'),
    '{0} votes': ('{0} Stimmen', '{0} votos', '{0} votes', '{0} voti', '{0} votos', '{0}票', '{0}표', '{0}票', '{0}票', '{0} صوتًا'),
    '{0} vote': ('{0} Stimme', '{0} voto', '{0} vote', '{0} voto', '{0} voto', '{0}票', '{0}표', '{0}票', '{0}票', '{0} صوت'),
    'Wrong!': ('Falsch!', '¡Incorrecto!', 'Raté !', 'Sbagliato!', 'Errado!', '不正解！', '오답!', '答错了！', '答錯了！', 'خطأ!'),
    'You sorted them all!': (
        'Du hast alle sortiert!', '¡Los ordenaste todos!', 'Tu les as tous classés !', 'Li hai ordinati tutti!',
        'Você ordenou todos!', '全部並べ終えた！', '전부 맞혔습니다!', '全部排完了！', '全部排完了！', 'رتّبتها كلها!'),
    '{0} right in this question': (
        '{0} richtig bei dieser Frage', '{0} aciertos en esta pregunta', '{0} bonnes réponses à cette question',
        '{0} risposte giuste in questa domanda', '{0} acertos nesta pergunta', 'この問題の正解数：{0}', '이 문제에서 {0}개 정답',
        '本题答对{0}个', '本題答對{0}個', '{0} إجابة صحيحة في هذا السؤال'),
    'Next: question {0} of {1}': (
        'Als Nächstes: Frage {0} von {1}', 'Siguiente: pregunta {0} de {1}', 'Ensuite : question {0} sur {1}',
        'Prossima: domanda {0} di {1}', 'Próxima: pergunta {0} de {1}', '次：第{0}問（全{1}問）', '다음: {1}문제 중 {0}번',
        '下一题：第{0}题，共{1}题', '下一題：第{0}題，共{1}題', 'التالي: السؤال {0} من {1}'),
    'Skip this question': (
        'Diese Frage überspringen', 'Saltar esta pregunta', 'Passer cette question', 'Salta questa domanda',
        'Pular esta pergunta', 'この問題をスキップ', '이 문제 건너뛰기', '跳过此题', '跳過此題', 'تخطَّ هذا السؤال'),
    'Higher or Lower': (
        'Mehr oder weniger', 'Más o menos', 'Plus ou moins', 'Più o meno', 'Mais ou menos', 'ハイ＆ロー', '하이 오어 로우',
        '高还是低', '高還是低', 'أكثر أم أقل'),
    'Your best: {0}': (
        'Dein Bestwert: {0}', 'Tu mejor marca: {0}', 'Ton record : {0}', 'Il tuo record: {0}', 'Seu recorde: {0}',
        '自己ベスト：{0}', '최고 기록: {0}', '最佳成绩：{0}', '最佳成績：{0}', 'أفضل نتيجة لك: {0}'),
    'Right picks': (
        'Richtige Tipps', 'Aciertos', 'Bons choix', 'Scelte giuste', 'Acertos', '正解数', '정답 수', '答对次数', '答對次數',
        'الاختيارات الصحيحة'),
    'Your Higher or Lower score': (
        'Dein Ergebnis bei Mehr oder weniger', 'Tu puntuación en Más o menos', 'Ton score à Plus ou moins',
        'Il tuo punteggio a Più o meno', 'Sua pontuação no Mais ou menos', 'ハイ＆ローのスコア', '하이 오어 로우 점수',
        '你的高还是低得分', '你的高還是低得分', 'نتيجتك في أكثر أم أقل'),
    'Your Higher or Lower score: {0}': (
        'Dein Ergebnis bei Mehr oder weniger: {0}', 'Tu puntuación en Más o menos: {0}', 'Ton score à Plus ou moins : {0}',
        'Il tuo punteggio a Più o meno: {0}', 'Sua pontuação no Mais ou menos: {0}', 'ハイ＆ローのスコア：{0}',
        '하이 오어 로우 점수: {0}', '你的高还是低得分：{0}', '你的高還是低得分：{0}', 'نتيجتك في أكثر أم أقل: {0}'),
    '50K player survey results': (
        'Ergebnisse der 50K-Spielerumfrage', 'Resultados de la encuesta de 50K jugadores', 'Résultats du sondage des 50K joueurs',
        'Risultati del sondaggio dei 50K giocatori', 'Resultados da pesquisa dos 50K jogadores', '5万人プレイヤーアンケートの結果',
        '5만 플레이어 설문 결과', '5万玩家问卷结果', '5萬玩家問卷結果', 'نتائج استبيان الـ50 ألف لاعب'),
    'Most popular suggestions': (
        'Beliebteste Vorschläge', 'Sugerencias más populares', 'Suggestions les plus populaires', 'Suggerimenti più popolari',
        'Sugestões mais populares', '人気の要望', '가장 많은 제안', '最热门的建议', '最熱門的建議', 'أكثر الاقتراحات شيوعًا'),
    'The 6 things players asked for most, out of {0} survey answers': (
        'Die 6 meistgewünschten Dinge, aus {0} Umfrageantworten',
        'Las 6 cosas que más pidieron los jugadores, de {0} respuestas a la encuesta',
        'Les 6 choses les plus demandées par les joueurs, sur {0} réponses au sondage',
        'Le 6 cose più richieste dai giocatori, su {0} risposte al sondaggio',
        'As 6 coisas que os jogadores mais pediram, de {0} respostas da pesquisa',
        'アンケート回答{0}件の中で特に多かった要望6つ', '설문 답변 {0}개 중 플레이어가 가장 많이 요청한 6가지',
        '在{0}份问卷回答中，玩家最常要求的6件事', '在{0}份問卷回答中，玩家最常要求的6件事',
        'أكثر 6 أشياء طلبها اللاعبون، من بين {0} إجابة على الاستبيان'),
    '{0} answers asked for it': (
        '{0} Antworten wünschten sich das', '{0} respuestas lo pidieron', '{0} réponses le demandaient',
        '{0} risposte lo chiedevano', '{0} respostas pediram isso', '{0}件の回答がこれを要望', '{0}개의 답변이 이것을 요청',
        '{0}份回答提到了这一点', '{0}份回答提到了這一點', 'طلبته {0} إجابة'),
    'My reply': ('Meine Antwort', 'Mi respuesta', 'Ma réponse', 'La mia risposta', 'Minha resposta', '私からの返答',
                 '제 답변', '我的回复', '我的回覆', 'ردّي'),
    'Reply coming soon': (
        'Antwort folgt bald', 'Respuesta próximamente', 'Réponse bientôt', 'Risposta in arrivo', 'Resposta em breve',
        '返答は近日公開', '답변 곧 공개', '回复即将公布', '回覆即將公布', 'الرد قريبًا'),
    "GX, 5D's and later eras": (
        "GX, 5D's und spätere Ären", "GX, 5D's y eras posteriores", "GX, 5D's et les ères suivantes",
        "GX, 5D's e le ere successive", "GX, 5D's e eras seguintes", "GX・5D'sとそれ以降の時代", "GX, 5D's 이후 시대",
        "GX、5D's及之后的时代", "GX、5D's及之後的時代", "GX و5D's والحقب اللاحقة"),
    'Archetype and card support': (
        'Unterstützung für Archetypen und Karten', 'Apoyo para arquetipos y cartas', 'Soutien aux archétypes et aux cartes',
        'Supporto per archetipi e carte', 'Suporte a arquétipos e cartas', 'カテゴリとカードのサポート', '아키타입과 카드 지원',
        '字段与卡片支援', '字段與卡片支援', 'دعم الأنماط والبطاقات'),
    'More cards and packs': (
        'Mehr Karten und Packs', 'Más cartas y sobres', 'Plus de cartes et de paquets', 'Più carte e buste',
        'Mais cartas e pacotes', 'カードとパックの追加', '더 많은 카드와 팩', '更多卡片和卡包', '更多卡片和卡包',
        'المزيد من البطاقات والحزم'),
    'Balance, difficulty and luck': (
        'Balance, Schwierigkeit und Glück', 'Equilibrio, dificultad y suerte', 'Équilibrage, difficulté et chance',
        'Bilanciamento, difficoltà e fortuna', 'Balanceamento, dificuldade e sorte', 'バランス・難易度・運', '밸런스, 난이도, 운',
        '平衡、难度与运气', '平衡、難度與運氣', 'التوازن والصعوبة والحظ'),
    'More relics and relic ideas': (
        'Mehr Relikte und Relikt-Ideen', 'Más reliquias e ideas de reliquias', "Plus de reliques et d'idées de reliques",
        'Più reliquie e idee per reliquie', 'Mais relíquias e ideias de relíquias', 'レリックとそのアイデアの追加',
        '더 많은 유물과 유물 아이디어', '更多遗物与遗物点子', '更多遺物與遺物點子', 'المزيد من الآثار وأفكار الآثار'),
    'More playable characters': (
        'Mehr spielbare Charaktere', 'Más personajes jugables', 'Plus de personnages jouables', 'Più personaggi giocabili',
        'Mais personagens jogáveis', '使えるキャラクターの追加', '플레이 가능한 캐릭터 추가', '更多可玩角色', '更多可玩角色',
        'المزيد من الشخصيات القابلة للعب'),
    '1 player': ('1 Spieler', '1 jugador', '1 joueur', '1 giocatore', '1 jogador', 'プレイヤー1人', '플레이어 1명',
                 '1名玩家', '1名玩家', 'لاعب واحد'),
    'Play Higher or Lower again': (
        'Nochmal Mehr oder weniger spielen', 'Jugar otra vez a Más o menos', 'Rejouer à Plus ou moins',
        'Gioca di nuovo a Più o meno', 'Jogar Mais ou menos de novo', 'もう一度ハイ＆ローを遊ぶ', '하이 오어 로우 다시 하기',
        '再玩一次高还是低', '再玩一次高還是低', 'العب أكثر أم أقل مرة أخرى'),
    'Play Higher or Lower': (
        'Mehr oder weniger spielen', 'Jugar a Más o menos', 'Jouer à Plus ou moins', 'Gioca a Più o meno',
        'Jogar Mais ou menos', 'ハイ＆ローを遊ぶ', '하이 오어 로우 하기', '玩高还是低', '玩高還是低', 'العب أكثر أم أقل'),
    'See who won what, then test yourself in a game of Higher or Lower.': (
        'Sieh, wer was gewonnen hat, und teste dich dann bei Mehr oder weniger.',
        'Mira quién ganó qué y ponte a prueba en una partida de Más o menos.',
        'Découvre qui a gagné quoi, puis teste-toi à Plus ou moins.',
        'Scopri chi ha vinto cosa, poi mettiti alla prova a Più o meno.',
        'Veja quem ganhou o quê e depois se teste numa partida de Mais ou menos.',
        '誰が何で1位になったかを見て、ハイ＆ローで腕試し。', '누가 무엇을 차지했는지 보고, 하이 오어 로우로 실력을 시험해 보세요.',
        '看看谁赢得了什么，再来一局高还是低考考自己。', '看看誰贏得了什麼，再來一局高還是低考考自己。',
        'اعرف من فاز بماذا، ثم اختبر نفسك في لعبة أكثر أم أقل.'),
}
# The results page lines the 10K reveal already had in the 8 other languages: Arabic only.
ARABIC = {
    '{0} players answered': 'أجاب {0} لاعب',
    'Question {0} of {1}': 'السؤال {0} من {1}',
    'Favourite character': 'الشخصية المفضلة',
    'Least favourite character': 'الشخصية الأقل تفضيلًا',
    'Favourite opponent': 'الخصم المفضل',
    'Least favourite opponent': 'الخصم الأقل تفضيلًا',
    'Favourite normal relic': 'الأثر العادي المفضل',
    'Favourite shadow relic': 'أثر الظل المفضل',
    'Favourite fused relic': 'الأثر المدمج المفضل',
    'Where players are from': 'من أين اللاعبون',
    'Score': 'النقاط',
    'See your score': 'اطّلع على نتيجتك',
    'See results': 'عرض النتائج',
    'The score image could not be drawn.': 'تعذّر رسم صورة النتيجة.',
    '{0} players answered. Thank you!': 'أجاب {0} لاعب. شكرًا لكم!',
    'players answered': 'لاعبًا أجابوا',
    'places represented': 'مكانًا ممثَّلًا',
    'most loved character': 'الشخصية الأكثر حبًا',
    'favourite online mode': 'نمط اللعب عبر الإنترنت المفضل',
    'Characters: loved vs. disliked': 'الشخصيات: المحبوبة مقابل غير المحبوبة',
    'Favourite picks grow right, least favourite picks grow left.': 'تمتد اختيارات المفضل إلى اليمين، واختيارات الأقل تفضيلًا إلى اليسار.',
    'Opponents: loved vs. disliked': 'الخصوم: المحبوبون مقابل غير المحبوبين',
    'Who players enjoy facing, and who they dread.': 'من يستمتع اللاعبون بمواجهته، ومن يخشونه.',
    'Favourite relics': 'الآثار المفضلة',
    'Favourite online mode': 'نمط اللعب عبر الإنترنت المفضل',
    '{0} answers': '{0} إجابة',
    '{0} players told us': 'أخبرنا {0} لاعب',
    'World map of where players are from': 'خريطة العالم لأماكن اللاعبين',
    'No players': 'لا لاعبين',
    'Hover or tap a country. Scroll or pinch to zoom.': 'مرّر فوق دولة أو المسها. استخدم العجلة أو اقرص للتكبير.',
    '{0} players ({1}%)': '{0} لاعب ({1}%)',
    'Least favourite': 'الأقل تفضيلًا',
    'Favourite': 'المفضل',
    'Show top and bottom only': 'اعرض الأعلى والأدنى فقط',
    'Show all {0}': 'اعرض الكل ({0})',
    'Play again': 'العب مرة أخرى',
}
CTX = 'Dec 12 (survey reveal): 50K survey results popup, Higher or Lower minigame, most asked-for things, results page'


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f'data/i18n/ui/{lang}.json'
        table = json.loads(path.read_text(encoding='utf8'))
        fresh = {key: values[index] for key, values in TERMS.items() if key not in table}
        if lang == 'ar':
            fresh.update({key: value for key, value in ARABIC.items() if key not in table})
        if fresh:
            table.update(fresh)
            write_text(path, json.dumps(table, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
        added[lang] = len(fresh)
    catalog_path = ROOT / 'data/i18n/catalog.json'
    rows = json.loads(catalog_path.read_text(encoding='utf8'))
    known = {r['en'] for r in rows}
    fresh = [key for key in [*TERMS, *ARABIC] if key not in known]
    for key in fresh:
        rows.append({'group': 'ui', 'en': key, 'kind': 'pattern' if '{0}' in key else 'exact', 'ctx': CTX})
    if fresh:
        write_text(catalog_path, json.dumps(rows, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
    print('added', added, 'catalog rows', len(fresh))


if __name__ == '__main__':
    main()
